import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import { test } from 'node:test';
import { config } from 'dotenv';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { ordersRouter, releaseExpiredRazorpayOrders } from '../src/orders.js';
import { authRouter } from '../src/auth.js';
import { getPrismaClient, disconnectPostgres } from '../src/prisma.js';
import { createProduct } from '../src/database.js';
import { getPreviewProducts } from '../src/catalog-data.js';
import { processPaymentWork, processRefund, serial, reserveRefund, applyProviderRefund } from '../src/payment-lifecycle.js';
import { paise, refundableBalance, validateRefundAmount, PaymentError, assertCaptured } from '../src/payment-rules.js';
import { testCredentials, type ProviderPayment, type ProviderRefund } from '../src/razorpay.js';

test('integer pricing and refund reservations', () => {
  assert.equal(paise('10.01'), 1001); assert.equal(paise('0.29'), 29);
  for (const value of ['-1', '1.001', 'NaN', '99999999999999999999']) assert.throws(() => paise(value));
  assert.equal(refundableBalance(1000, [{ amountPaise: 300, status: 'processed' }, { amountPaise: 200, status: 'unknown' }, { amountPaise: 100, status: 'failed' }]), 500);
  for (const amount of [0, -1, 1, 99, 100.5, NaN, Infinity, 1001]) assert.throws(() => validateRefundAmount(amount, 1000));
  validateRefundAmount(1000, 1000);
});

test('Test Mode guard rejects live credentials', () => {
  const old = process.env.RAZORPAY_KEY_ID;
  process.env.RAZORPAY_KEY_ID = 'rzp_live_fake'; process.env.RAZORPAY_KEY_SECRET = 'synthetic';
  assert.throws(testCredentials, /Test Mode/); process.env.RAZORPAY_KEY_ID = old;
});

test('PostgreSQL + HTTP payment lifecycle with controlled Razorpay faults (MOCK PROVIDER)', { timeout: 120000 }, async t => {
  config({ path: fileURLToPath(new URL('../../../.env.lifecycle', import.meta.url)), quiet: true, override: true });
  const url = new URL(process.env.TEST_DATABASE_URL!);
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
  assert.match(url.pathname, /^\/thebeebasket_test_payments_\d+$/);
  process.env.DATABASE_URL = url.href;
  process.env.EMAIL_PROVIDER = 'console';
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_EMAIL = 'admin@example.invalid';
  process.env.ADMIN_PASSWORD = randomUUID() + 'Aa1!';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_synthetic';
  process.env.RAZORPAY_KEY_SECRET = 'synthetic-only-secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'synthetic-only-webhook';
  const db = getPrismaClient(); t.after(disconnectPostgres);
  const identity = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(identity[0].name, url.pathname.slice(1));
  const providerOrders = new Map<string, { id: string; amount: number; currency: string }>();
  const payments = new Map<string, ProviderPayment>();
  const refunds = new Map<string, ProviderRefund>();
  let fault = '', refundPosts = 0;
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const text = String(input);
    if (!text.startsWith('https://api.razorpay.com/v1/')) return originalFetch(input, init);
    if (fault === 'offline') throw new Error('Injected network failure');
    const path = new URL(text).pathname.replace('/v1', '');
    let data: unknown;
    if (path === '/orders' && init?.method === 'POST') {
      const input = JSON.parse(String(init.body)); const id = 'order_' + randomUUID().replaceAll('-', '');
      data = { id, amount: input.amount, currency: input.currency }; providerOrders.set(id, data as never);
    } else if (/^\/orders\/[^/]+\/payments$/.test(path)) {
      data = { items: [...payments.values()].filter(p => p.order_id === path.split('/')[2]) };
    } else if (/^\/payments\/[^/]+\/refunds$/.test(path)) {
      data = { items: [...refunds.values()].filter(r => r.payment_id === path.split('/')[2]) };
    } else if (/^\/payments\/[^/]+\/refund$/.test(path)) {
      refundPosts++;
      const input = JSON.parse(String(init!.body));
      const paymentId = path.split('/')[2];
      assert.equal(new Headers(init?.headers).get('X-Refund-Idempotency'), input.receipt);
      const total = [...refunds.values()].filter(r => r.payment_id === paymentId && r.status !== 'failed').reduce((n, r) => n + r.amount, 0);
      assert.ok(total + input.amount <= payments.get(paymentId)!.amount, 'provider overspend');
      const remote: ProviderRefund = { id: 'rfnd_' + randomUUID().replaceAll('-', ''), payment_id: paymentId, amount: input.amount, currency: 'INR', receipt: input.receipt, status: fault === 'pending' ? 'pending' : 'processed' };
      refunds.set(remote.id, remote); data = remote;
      if (fault === 'accepted-timeout') { fault = ''; throw new Error('Injected response loss after provider acceptance'); }
    } else if (/^\/payments\/[^/]+$/.test(path)) data = payments.get(path.split('/')[2]);
    else if (/^\/refunds\/[^/]+$/.test(path)) data = refunds.get(path.split('/')[2]);
    else throw new Error('Unhandled mock provider path ' + path);
    return new Response(JSON.stringify(data ?? {}), { status: data ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
  });
  const app = express();
  app.use(express.json({ verify: (req, _res, raw) => { (req as typeof req & { rawBody: Buffer }).rawBody = raw; } }));
  app.use('/auth', authRouter); app.use('/orders', ordersRouter);
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof PaymentError) return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    const e = error as { code?: string; name?: string };
    return res.status(e.code === 'P2034' || e.code === 'P2002' ? 409 : e.name === 'ZodError' ? 400 : 500).json({ error: { code: e.code ?? e.name } });
  });
  const server = app.listen(0, '127.0.0.1'); t.after(() => server.close());
  await new Promise<void>(resolve => server.once('listening', resolve));
  const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  const req = async (path: string, body?: unknown, headers: Record<string, string> = {}, method = body ? 'POST' : 'GET') => {
    const response = await originalFetch(origin + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const run = randomUUID().slice(0, 8);
  const signup = { name: 'Synthetic Payment Customer', email: run + '@example.invalid', password: randomUUID() + 'Aa1!' };
  const registered = await req('/auth/customer/signup', signup); assert.equal(registered.status, 201);
  const login = await req('/auth/customer/login', signup); const customer = { cookie: login.cookie };
  const adminLogin = await req('/auth/admin/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  const admin = { authorization: 'Bearer ' + adminLogin.body.data.token };
  const product = getPreviewProducts()[0]; product.id += '-' + run;
  for (const variant of product.variants) { variant.id = product.id + '-' + variant.packSize; variant.sku += '-' + run; variant.stock.onHand = 500; variant.stock.available = 500; }
  await createProduct(product);
  const variant = product.variants[0];
  const input = { phone: '9000000000', shippingAddress: { line1: 'Synthetic Test Address', city: 'Madurai', state: 'Tamil Nadu', postalCode: '625014', countryCode: 'IN' }, lines: [{ variantId: variant.id, quantity: 1 }] };
  const checkout = async () => {
    const key = randomUUID();
    const created = await req('/orders/customer/razorpay', input, { ...customer, 'Idempotency-Key': key });
    assert.ok([200, 201].includes(created.status), JSON.stringify(created.body));
    const order = await db.order.findUniqueOrThrow({ where: { razorpayOrderId: created.body.data.razorpayOrderId } });
    return { ...created.body.data, id: order.id, key } as { razorpayOrderId: string; orderNumber: string; id: string; key: string; amountPaise: number };
  };
  const capture = async (order: Awaited<ReturnType<typeof checkout>>, status = 'captured') => {
    const payment: ProviderPayment = { id: 'pay_' + randomUUID().replaceAll('-', ''), order_id: order.razorpayOrderId, amount: order.amountPaise, currency: 'INR', status, captured: status === 'captured' };
    payments.set(payment.id, payment);
    const proof = { razorpayOrderId: order.razorpayOrderId, razorpayPaymentId: payment.id, razorpaySignature: createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!).update(order.razorpayOrderId + '|' + payment.id).digest('hex') };
    return { payment, proof, response: await req('/orders/customer/razorpay/verify', proof, customer) };
  };
  const refund = (order: { id: string }, amountPaise: number | 'remaining', key = randomUUID()) => req('/orders/admin/' + order.id + '/refunds', { amountPaise, requestKey: key, reason: 'Approved synthetic admin exception' }, admin);
  const webhook = async (event: string, entity: unknown, id = randomUUID(), signature?: string) => {
    const body = { event, payload: entity }; const raw = JSON.stringify(body);
    return req('/orders/customer/razorpay/webhook', body, { 'x-razorpay-event-id': id, 'x-razorpay-signature': signature ?? createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!).update(raw).digest('hex') });
  };

  await t.test('capture is required; ownership, signatures, retries and fingerprint enforced', async () => {
    const order = await checkout();
    const repeat = await req('/orders/customer/razorpay', input, { ...customer, 'Idempotency-Key': order.key }); assert.equal(repeat.body.data.razorpayOrderId, order.razorpayOrderId);
    assert.equal((await req('/orders/customer/razorpay', { ...input, phone: '9111111111' }, { ...customer, 'Idempotency-Key': order.key })).status, 409);
    const p = await capture(order, 'authorized'); assert.equal(p.response.status, 409);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'pending');
    assert.equal((await req('/orders/customer/razorpay/verify', { ...p.proof, razorpaySignature: 'a'.repeat(64) }, customer)).status, 400);
    assert.equal((await req('/orders/customer/razorpay/verify', p.proof)).status, 401);
    p.payment.status = 'captured'; p.payment.captured = true;
    assert.equal((await req('/orders/customer/razorpay/verify', p.proof, customer)).status, 200);
    assert.equal((await req('/orders/customer/razorpay/verify', p.proof, customer)).status, 200);
    assert.equal(await db.orderStatusEvent.count({ where: { orderId: order.id, status: 'confirmed' } }), 1);
    assert.equal((await req('/orders/customer/' + order.orderNumber + '/cancel', { reason: 'Change of mind' }, customer)).status, 409);
    assert.equal((await req('/orders/admin/' + order.id + '/refunds', { amountPaise: 100 }, customer)).status, 401);
    assert.equal((await refund(order, 0)).status, 400); assert.equal((await refund(order, order.amountPaise + 1)).status, 409);
    assert.equal((await refund(order, 1.5)).status, 400);
  });
  await t.test('partial + partial + remaining refunds; repeat key does not duplicate', async () => {
    const order = await checkout(); await capture(order);
    const key = randomUUID(); assert.equal((await refund(order, 100, key)).status, 200);
    const before = refundPosts; assert.equal((await refund(order, 100, key)).status, 200); assert.equal(refundPosts, before);
    assert.equal((await refund(order, 200)).status, 200);
    assert.equal((await refund(order, 'remaining')).status, 200);
    const records = await db.paymentRefund.findMany({ where: { orderId: order.id } });
    assert.equal(records.reduce((n, r) => n + r.amountPaise, 0), order.amountPaise); assert.equal(records.length, 3);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'refunded');
  });
  await t.test('accepted refund timeout reconciles without second submission', async () => {
    const order = await checkout(); await capture(order); fault = 'accepted-timeout';
    const result = await refund(order, 'remaining'); assert.equal(result.status, 202); assert.equal(result.body.data.status, 'unknown');
    const before = refundPosts; assert.equal((await processRefund(result.body.data.id)).status, 'processed'); assert.equal(refundPosts, before);
  });
  await t.test('pending, delayed, failed and recovered refunds retain correct balance', async () => {
    const order = await checkout(); await capture(order); fault = 'pending';
    const result = await refund(order, 'remaining'); fault = ''; assert.equal(result.body.data.status, 'pending');
    assert.equal((await refund(order, 100)).status, 409);
    const remote = refunds.get(result.body.data.providerId)!; remote.status = 'failed';
    await applyProviderRefund(order.id, remote.payment_id, remote);
    await applyProviderRefund(order.id, remote.payment_id, { ...remote, status: 'pending' });
    assert.equal((await db.paymentRefund.findUniqueOrThrow({ where: { id: result.body.data.id } })).status, 'failed');
    assert.equal((await refund(order, 'remaining')).status, 200);
  });
  await t.test('concurrent full refunds reserve once', async () => {
    const order = await checkout(); await capture(order);
    const results = await Promise.all([refund(order, 'remaining'), refund(order, 'remaining')]);
    assert.equal(results.filter(r => r.status === 200).length, 1);
    assert.equal(await db.paymentRefund.count({ where: { orderId: order.id } }), 1);
  });
  await t.test('admin cancellation restores inventory once and reserves full refund', async () => {
    const order = await checkout(); await capture(order);
    const route = '/orders/admin/' + order.id + '/status';
    assert.equal((await req(route, { status: 'cancelled' }, admin, 'PATCH')).status, 400);
    const cancel = () => req(route, { status: 'cancelled', note: 'Approved synthetic merchant cancellation' }, admin, 'PATCH');
    await Promise.all([cancel(), cancel()]); assert.equal((await cancel()).status, 200);
    assert.equal(await db.inventoryMovement.count({ where: { orderId: order.id, type: 'reservationRelease' } }), 1);
    const records = await db.paymentRefund.findMany({ where: { orderId: order.id } }); assert.equal(records.length, 1);
    await processRefund(records[0].id);
    const saved = await db.order.findUniqueOrThrow({ where: { id: order.id } }); assert.equal(saved.status, 'cancelled'); assert.equal(saved.paymentStatus, 'refunded');
  });
  await t.test('unpaid cancellation creates no refund; late capture never fulfills', async () => {
    const order = await checkout(); const before = refundPosts;
    const route = '/orders/customer/' + order.orderNumber + '/cancel';
    assert.equal((await req(route, { reason: 'Unpaid test cancellation' }, customer)).status, 200);
    assert.equal((await req(route, { reason: 'Repeated cancellation' }, customer)).status, 200);
    assert.equal(refundPosts, before);
    await capture(order);
    const saved = await db.order.findUniqueOrThrow({ where: { id: order.id } }); assert.equal(saved.status, 'cancelled'); assert.equal(saved.paymentStatus, 'paid'); assert.ok(saved.paymentReview);
    assert.equal(await db.inventoryMovement.count({ where: { orderId: order.id, type: 'reservationRelease' } }), 1);
  });
  await t.test('verified durable webhooks deduplicate; out-of-order events fetch current state', async () => {
    const order = await checkout(); const { payment } = await capture(order, 'authorized');
    payment.status = 'captured'; payment.captured = true;
    const payload = { payment: { entity: { id: payment.id, order_id: payment.order_id } } }; const eventId = randomUUID();
    assert.equal((await webhook('payment.captured', payload, eventId, 'bad')).status, 400);
    assert.equal((await webhook('payment.captured', payload, eventId)).status, 200);
    assert.equal((await webhook('payment.captured', payload, eventId)).status, 200);
    await webhook('payment.failed', payload);
    await processPaymentWork();
    for (let i = 0; i < 20; i++) { if ((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus === 'paid') break; await new Promise(r => setTimeout(r, 50)); }
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'paid');
    assert.equal(await db.paymentWebhook.count({ where: { id: eventId } }), 1);
    assert.equal(await db.orderStatusEvent.count({ where: { orderId: order.id, status: 'confirmed' } }), 1);
  });
  await t.test('expiry reconciles captured payment and network failure preserves stock hold', async () => {
    const order = await checkout(); const { payment } = await capture(order, 'authorized');
    await db.order.update({ where: { id: order.id }, data: { paymentExpiresAt: new Date(0) } });
    fault = 'offline'; await releaseExpiredRazorpayOrders(); fault = '';
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status, 'orderPlaced');
    payment.status = 'captured'; payment.captured = true; await releaseExpiredRazorpayOrders();
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status, 'confirmed');
  });
  await t.test('mismatched provider amount/currency/order cannot confirm', () => {
    const order = { razorpayOrderId: 'order_test', subtotal: '10', currency: 'INR' };
    for (const fields of [{ amount: 999 }, { currency: 'USD' }, { order_id: 'order_other' }, { status: 'authorized' }]) assert.throws(() => assertCaptured({ id: 'pay_test', order_id: 'order_test', amount: 1000, currency: 'INR', status: 'captured', ...fields }, order));
  });
  await t.test('failed payment retries on the same order without duplicate capture', async () => {
    const order = await checkout(); const failed = await capture(order, 'failed'); assert.equal(failed.response.status, 409);
    const retry = await capture(order); assert.equal(retry.response.status, 200);
    assert.equal(await db.orderStatusEvent.count({ where: { orderId: order.id, status: 'confirmed' } }), 1);
    assert.equal((await req('/orders/admin/' + order.id + '/status', { status: 'cancelled', note: 'Synthetic retry cancellation' }, admin, 'PATCH')).status, 200);
    const saved = await db.paymentRefund.findFirstOrThrow({ where: { orderId: order.id } }); await processRefund(saved.id);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus, 'refunded');
  });
  await t.test('cancellation races fulfillment: one terminal inventory effect', async () => {
    const order = await checkout(); await capture(order);
    const path = '/orders/admin/' + order.id + '/status';
    await Promise.all([
      req(path, { status: 'shipped', courierName: 'Synthetic Courier', trackingNumber: 'SYNTHETIC' }, admin, 'PATCH'),
      req(path, { status: 'cancelled', note: 'Synthetic cancellation race' }, admin, 'PATCH'),
    ]);
    const saved = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    assert.ok(['shipped', 'cancelled'].includes(saved.status));
    const stockOut = await db.inventoryMovement.count({ where: { orderId: order.id, type: 'stockOut' } });
    const released = await db.inventoryMovement.count({ where: { orderId: order.id, type: 'reservationRelease' } });
    assert.equal(stockOut + released, 1);
    assert.equal(await db.paymentRefund.count({ where: { orderId: order.id } }), saved.status === 'cancelled' ? 1 : 0);
  });
  await t.test('another customer cannot read, reconcile or cancel an order', async () => {
    const other = { name: 'Other Synthetic', email: randomUUID() + '@example.invalid', password: randomUUID() + 'Aa1!' };
    await req('/auth/customer/signup', other); const auth = { cookie: (await req('/auth/customer/login', other)).cookie };
    const order = await checkout(); await capture(order);
    for (const suffix of ['payments', 'reconcile', 'cancel']) {
      const response = await req('/orders/customer/' + order.orderNumber + '/' + suffix, suffix === 'payments' ? undefined : { reason: 'Synthetic unauthorized' }, auth);
      assert.equal(response.status, 404);
    }
  });
  await t.test('database rollback leaves no refund intent', async () => {
    const order = await checkout(); await capture(order);
    await assert.rejects(serial(async tx => { await reserveRefund(tx, order.id, 100, randomUUID(), 'Synthetic rollback case', 'test'); throw new Error('Injected transaction failure'); }));
    assert.equal(await db.paymentRefund.count({ where: { orderId: order.id } }), 0);
  });
});
