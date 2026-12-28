// Real Razorpay Test Mode + isolated database. No production environment is loaded.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse } from 'dotenv';
import express from 'express';
import { ordersRouter } from '../src/orders.js';
import { authRouter } from '../src/auth.js';
import { getPrismaClient, disconnectPostgres } from '../src/prisma.js';
import { createProduct } from '../src/database.js';
import { getPreviewProducts } from '../src/catalog-data.js';
import { PaymentError } from '../src/payment-rules.js';
import { processRefund } from '../src/payment-lifecycle.js';
import { testCredentials, razorpay, type ProviderPayment, type ProviderRefund } from '../src/razorpay.js';
const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/lokes/AppData/Local/nvm/v20.20.0/node_modules/@playwright/cli/node_modules/playwright-core');
const isolated = parse(readFileSync(new URL('../../../.env.lifecycle', import.meta.url)));
const url = new URL(isolated.TEST_DATABASE_URL);
assert.equal(url.hostname, '127.0.0.1'); assert.match(url.pathname, /^\/thebeebasket_test_payments_\d+$/);
const credentials = parse(readFileSync(process.env.RAZORPAY_TEST_ENV_FILE || 'E:/Thebeebasket/.env'));
process.env.DATABASE_URL = url.href;
process.env.RAZORPAY_KEY_ID = credentials.RAZORPAY_KEY_ID;
process.env.RAZORPAY_KEY_SECRET = credentials.RAZORPAY_KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = '';
process.env.EMAIL_PROVIDER = 'console'; process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@example.invalid'; process.env.ADMIN_PASSWORD = randomUUID() + 'Aa1!';
testCredentials();
const db = getPrismaClient();
const app = express(); app.use(express.json()); app.use('/auth', authRouter); app.use('/orders', ordersRouter);
app.use((e: unknown, _q: express.Request, r: express.Response, _n: express.NextFunction) => r.status(e instanceof PaymentError ? e.status : 500).json({ error: { message: e instanceof PaymentError ? e.message : 'Request failed' } }));
app.get('/orders/provider-test-harness', (_q, r) => r.type('html').send('<!doctype html><title>Test Mode checkout</title><h1>Synthetic Test Mode checkout</h1>'));
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(r => server.once('listening', r));
const origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
const req = async (path: string, body?: unknown, headers: Record<string, string> = {}, method = body ? 'POST' : 'GET') => {
  const response = await fetch(origin + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] || '' };
};
const evidence: unknown[] = [];
let browser: any;
try {
  const run = randomUUID().slice(0, 8);
  const signup = { name: 'Synthetic Test Buyer', email: run + '@example.invalid', password: randomUUID() + 'Aa1!' };
  assert.equal((await req('/auth/customer/signup', signup)).status, 201);
  const customer = { cookie: (await req('/auth/customer/login', signup)).cookie };
  const admin = { authorization: 'Bearer ' + (await req('/auth/admin/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })).body.data.token };
  const product = getPreviewProducts()[0]; product.id += '-real-' + run;
  for (const v of product.variants) { v.id = product.id + '-' + v.packSize; v.sku += '-real-' + run; v.price = 10; v.stock.onHand = 100; v.stock.available = 100; }
  await createProduct(product);
  browser = await chromium.launch({ executablePath: 'C:/Users/lokes/AppData/Local/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-win64/chrome-headless-shell.exe' });
  const create = async () => {
    const result = await req('/orders/customer/razorpay', { phone: '9000000000', shippingAddress: { line1: 'Synthetic Test Address', city: 'Madurai', state: 'Tamil Nadu', postalCode: '625014', countryCode: 'IN' }, lines: [{ variantId: product.variants[0].id, quantity: 1 }] }, { ...customer, 'Idempotency-Key': randomUUID() });
    assert.equal(result.status, 201, JSON.stringify(result.body));
    const order = await db.order.findUniqueOrThrow({ where: { razorpayOrderId: result.body.data.razorpayOrderId } });
    return { ...result.body.data, id: order.id };
  };
  const pay = async (order: any, failFirst = false) => {
    const context = await browser.newContext(); const page = await context.newPage(); page.setDefaultTimeout(20000);
    try {
      await page.addInitScript('window.__name = (fn) => fn;');
      await page.goto(origin + '/orders/provider-test-harness');
      await page.addScriptTag({ url: 'https://checkout.razorpay.com/v1/checkout.js' });
      await page.evaluate((order: any) => {
        const w = window as any;
        const r = new w.Razorpay({ key: order.keyId, order_id: order.razorpayOrderId, amount: order.amountPaise, currency: 'INR', name: 'Synthetic lifecycle test', prefill: { name: 'Synthetic Test Buyer', email: 'payments@example.invalid', contact: '9000000000' }, handler: (p: any) => { w.paymentProof = p; }, config: { display: { blocks: { banks: { name: 'Test netbanking', instruments: [{ method: 'netbanking' }] } }, sequence: ['block.banks'], preferences: { show_default_blocks: false } } } }); r.on('payment.failed', () => { w.paymentFailed = true; }); r.open();
      }, order);
      const frame = page.frameLocator('iframe.razorpay-checkout-frame');
      await frame.getByText(/Netbanking/i).first().click();
      await frame.getByText(/ICICI/i).first().click();
      const popupPromise = context.waitForEvent('page', { timeout: 25000 });
      await frame.getByRole('button', { name: /^Pay|Continue|Proceed/i }).last().click();
      const bank = await popupPromise; await bank.waitForLoadState('domcontentloaded');
      await bank.getByRole('button', { name: failFirst ? 'Failure' : 'Success', exact: true }).click();
      if (failFirst) {
        await page.waitForFunction(() => (window as any).paymentFailed, { timeout: 30000 });
        evidence.push({ stage: 'failed-payment', status: 'observed' });
        await context.close(); return pay(order, false);
      }
      await page.waitForFunction(() => (window as any).paymentProof, { timeout: 30000 });
      const proof = await page.evaluate(() => (window as any).paymentProof);
      const result = await req('/orders/customer/razorpay/verify', { razorpayOrderId: proof.razorpay_order_id, razorpayPaymentId: proof.razorpay_payment_id, razorpaySignature: proof.razorpay_signature }, customer);
      assert.equal(result.status, 200, JSON.stringify(result.body));
      const payment = await razorpay<ProviderPayment>('/payments/' + proof.razorpay_payment_id);
      assert.equal(payment.status, 'captured');
      evidence.push({ stage: 'capture', order: order.orderNumber, providerPayment: payment.id, amountPaise: payment.amount, status: payment.status });
    } catch (error) {
      // UI labels are diagnostic only; never print requests, credentials or signatures.
      for (const frame of page.frames()) { try { console.log('Hosted Checkout UI:', (await frame.locator('body').innerText()).slice(0, 3500)); } catch {} }
      throw error;
    } finally { await context.close(); }
  };
  const refund = async (order: any, amountPaise: number | 'remaining', key = randomUUID()) => {
    const result = await req('/orders/admin/' + order.id + '/refunds', { amountPaise, requestKey: key, reason: 'Authorized synthetic Test Mode exception' }, admin);
    assert.ok([200, 202].includes(result.status), JSON.stringify(result.body));
    let local = result.body.data;
    for (let i = 0; i < 8 && !['processed', 'failed'].includes(local.status); i++) { await new Promise(r => setTimeout(r, 1000)); local = await processRefund(local.id); }
    const remote = local.providerId ? await razorpay<ProviderRefund>('/refunds/' + local.providerId) : null;
    evidence.push({ stage: 'refund', order: order.orderNumber, amountPaise: local.amountPaise, localStatus: local.status, providerStatus: remote?.status ?? 'unknown', providerRefund: local.providerId });
    assert.equal(remote?.amount, local.amountPaise); assert.equal(remote?.status, local.status);
    return local;
  };
  const unpaid = await create();
  assert.equal((await req('/orders/customer/' + unpaid.orderNumber + '/cancel', { reason: 'Synthetic unpaid cancellation' }, customer)).status, 200);
  assert.equal(await db.paymentRefund.count({ where: { orderId: unpaid.id } }), 0);
  evidence.push({ workflow: 6, status: 'passed', order: unpaid.orderNumber, refunds: 0 });
  const first = await create(); await pay(first);
  assert.equal((await req('/orders/admin/' + first.id + '/status', { status: 'cancelled', note: 'Authorized Test Mode merchant cancellation' }, admin, 'PATCH')).status, 200);
  const queued = await db.paymentRefund.findFirstOrThrow({ where: { orderId: first.id } }); await processRefund(queued.id);
  evidence.push({ workflow: 1, cancellation: 'admin exception', status: (await db.paymentRefund.findUniqueOrThrow({ where: { id: queued.id } })).status });
  const second = await create(); await pay(second); await refund(second, 200); await refund(second, 300); await refund(second, 'remaining');
  evidence.push({ workflow: 2, status: 'passed' });
  const third = await create(); await pay(third, true); await refund(third, 'remaining');
  evidence.push({ workflow: 3, status: 'payment retry and refund completed; cancellation covered separately' });
} catch (error) {
  evidence.push({ status: 'blocked-or-failed', error: error instanceof Error ? error.message.slice(0, 400) : 'Unknown failure' });
  process.exitCode = 1;
} finally {
  await browser?.close(); server.close(); await disconnectPostgres();
  writeFileSync(new URL('../../../provider-evidence.json', import.meta.url), JSON.stringify({ mode: 'Razorpay Test Mode', realWebhook: 'blocked: no configured webhook secret or public endpoint', evidence }, null, 2));
  console.log(JSON.stringify(evidence));
}
