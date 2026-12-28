import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { getPreviewProducts } from '../src/catalog-data.js';
import { createProduct } from '../src/database.js';
import { getPrismaClient, disconnectPostgres } from '../src/prisma.js';

config({ path: fileURLToPath(new URL('../../../.env.test', import.meta.url)), quiet: true });

test('PostgreSQL checkout and account lifecycle', { timeout: 60000 }, async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL in the environment or root .env.test to a dedicated local test database.');
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
  assert.match(url.pathname, /^\/thebeebasket_(test|audit)_[a-z0-9_]+$/);
  assert.equal(url.search, '');
  process.env.DATABASE_URL = url.href;
  const db = getPrismaClient();
  t.after(disconnectPostgres);
  const [identity] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(identity.name, url.pathname.slice(1));

  const run = randomUUID().slice(0, 10);
  const password = randomUUID() + 'Aa1!';
  const adminEmail = 'admin@example.invalid';
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    env: {
      ...process.env, EMAIL_PROVIDER: 'console', NODE_ENV: 'test', API_HOST: '127.0.0.1', API_PORT: '0',
      ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: password,
      RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', RAZORPAY_WEBHOOK_SECRET: '', GOOGLE_CLIENT_ID: '',
    },
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  t.after(() => { child.kill(); });
  const output = createInterface({ input: child.stdout });
  let origin = '';
  for await (const line of output) {
    const match = line.match(/listening at (http:\/\/127\.0\.0\.1:\d+)/);
    if (match) { origin = match[1]; break; }
  }
  assert.ok(origin);
  const api = origin + '/api/v1';
  const request = async (path: string, headers: Record<string, string> = {}, body?: unknown, method = body ? 'POST' : 'GET') => {
    const response = await fetch(api + path, {
      method, headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = response.status === 204 ? {} : await response.json();
    return { status: response.status, data: result.data, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  assert.equal((await fetch(origin + '/health')).status, 200);
  const malformed = await fetch(api + '/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error.code, 'INVALID_REQUEST');
  const signup = { name: 'Test Customer', email: run + '@example.invalid', password };
  const account = '/auth/customer';
  const orders = '/orders/customer';
  assert.equal((await request(account + '/signup', {}, { ...signup, password: 'weak' })).status, 400);
  assert.equal((await request(account + '/signup', {}, signup)).status, 201);
  assert.equal((await request(account + '/signup', {}, { ...signup, email: signup.email.toUpperCase() })).status, 409);
  assert.equal((await request(account + '/login', {}, { ...signup, password: 'invalid' })).status, 401);
  const login = await request(account + '/login', {}, signup);
  assert.equal(login.status, 200);
  assert.equal(await db.welcomeEmail.count({ where: { email: signup.email, kind: 'account' } }), 1);
  const customer = { cookie: login.cookie };
  assert.ok((await request(account + '/session', customer)).data.customer);
  assert.equal((await request(account + '/session', { cookie: 'thebeebasket_customer=%' })).data.customer, null);
  assert.equal((await request(account + '/google', {}, {})).status, 503);
  assert.equal((await request('/orders/admin', customer)).status, 401);
  assert.equal((await request('/catalog/products?includeDrafts=true', customer)).status, 401);
  assert.equal((await request(orders)).status, 401);
  const adminLogin = await request('/auth/admin/login', {}, { email: adminEmail, password });
  assert.equal(adminLogin.status, 200);
  const admin = { authorization: 'Bearer ' + adminLogin.data.token };
  assert.equal((await request(orders, admin)).status, 401);
  assert.equal((await request('/inventory/summary', admin)).status, 200);
  assert.equal((await request(orders + '/razorpay', customer, {})).status, 503);
  const newsletter = () => request('/newsletter/subscribe', {}, { email: signup.email, source: 'footer' });
  const responses = await Promise.all([newsletter(), newsletter()]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 201]);
  t.diagnostic('Authentication, permissions, malformed JSON, missing providers and concurrent subscriptions passed');

  const products = getPreviewProducts();
  const draft = await request('/catalog/products', admin, { ...products[0], visibility: 'draft' });
  assert.equal(draft.status, 201);
  const draftPath = '/catalog/products/' + draft.data.id;
  assert.equal((await request(draftPath, customer)).status, 401);
  const packs = products[0].variants.map((item) => ({
    ...item, id: draft.data.id + '-' + item.packSize, sku: 'draft-' + run + item.packSize,
    onHand: 1, lowStockThreshold: 1,
  }));
  const published = await request(draftPath, admin, { ...products[0], variants: packs }, 'PUT');
  assert.equal(published.status, 200);
  assert.equal(published.data.variants.length, 3);
  assert.equal((await request(draftPath, customer)).status, 200);
  for (const product of products) {
    product.id += '-' + run;
    for (const variant of product.variants) {
      variant.id = product.id + '-' + variant.packSize;
      variant.sku += '-' + run;
    }
    await createProduct(product);
    const saved = await request('/catalog/products/' + product.id);
    assert.deepEqual(saved.data.variants, product.variants);
  }
  const product = products[0];
  const [small, medium, large] = product.variants;
  // Verify COD creation endpoint has been removed.
  assert.equal((await request(orders, customer, {
    phone: '9000000000',
    shippingAddress: { line1: 'Test Address', city: 'Madurai', state: 'Tamil Nadu', postalCode: '625014', countryCode: 'IN' },
    lines: [{ variantId: small.id, quantity: 1 }],
  })).status, 404);
  // Seed a paid Razorpay order to verify order history, tracking, catalog locks, fulfillment, and cancellation.
  const orderId = randomUUID();
  const trackingToken = randomUUID();
  const orderNumber = 'TB-TEST-' + run.toUpperCase();
  const now = new Date();
  await db.order.create({
    data: {
      id: orderId,
      orderNumber,
      trackingToken,
      customerId: login.data.customer.id,
      customerName: signup.name,
      customerEmail: signup.email,
      customerPhone: '9000000000',
      shippingLine1: 'Test Address',
      shippingCity: 'Madurai',
      shippingState: 'Tamil Nadu',
      shippingPostalCode: '625014',
      shippingCountryCode: 'IN',
      subtotal: 1037,
      currency: 'INR',
      paymentMethod: 'razorpay',
      paymentStatus: 'paid',
      status: 'confirmed',
      createdAt: now,
      lines: {
        create: [
          { productId: product.id, variantId: small.id, productName: product.name, sku: small.sku, packSize: 'g250', quantity: 2, unitPrice: small.price, position: 0 },
          { productId: product.id, variantId: medium.id, productName: product.name, sku: medium.sku, packSize: 'g500', quantity: 1, unitPrice: medium.price, position: 1 },
        ],
      },
      statusHistory: {
        create: [{ status: 'confirmed', occurredAt: now, note: 'Paid test order.', position: 0 }],
      },
    },
  });
  await db.productVariant.update({ where: { id: small.id }, data: { stockReserved: 2, stockAvailable: small.stock.onHand - 2 } });
  await db.productVariant.update({ where: { id: medium.id }, data: { stockReserved: 1, stockAvailable: medium.stock.onHand - 1 } });
  await db.inventoryMovement.createMany({
    data: [
      { id: randomUUID(), productId: product.id, variantId: small.id, type: 'reservation', quantity: -2, previousStock: small.stock.onHand, newStock: small.stock.onHand - 2, reason: 'Reserved test order', actorId: login.data.customer.id, orderId, createdAt: now },
      { id: randomUUID(), productId: product.id, variantId: medium.id, type: 'reservation', quantity: -1, previousStock: medium.stock.onHand, newStock: medium.stock.onHand - 1, reason: 'Reserved test order', actorId: login.data.customer.id, orderId, createdAt: now },
    ],
  });
  const stock = (id: string) => db.productVariant.findUniqueOrThrow({ where: { id } });
  assert.equal((await stock(small.id)).stockReserved, 2);
  const history = await request(orders, customer);
  assert.equal(history.data.length, 1);
  const other = await request(account + '/signup', {}, { ...signup, email: 'other' + signup.email });
  assert.equal(other.status, 201);
  assert.equal((await request(orders, { cookie: other.cookie })).data.length, 0);

  // Verify customer profile update (including +91 phone normalization) and validation.
  const badProfile = await request(account + '/profile', customer, { name: 'Updated Customer', phone: '12345' }, 'PATCH');
  assert.equal(badProfile.status, 400);
  const updatedProfile = await request(account + '/profile', customer, { name: 'Updated Customer', phone: '+91 98765 43210' }, 'PATCH');
  assert.equal(updatedProfile.status, 200);
  assert.equal(updatedProfile.data.customer.name, 'Updated Customer');
  assert.equal(updatedProfile.data.customer.phone, '9876543210');

  // Verify saved addresses CRUD, default promotion on delete, and cross-customer isolation.
  assert.equal((await request('/addresses')).status, 401);
  const badAddress = await request('/addresses', customer, {
    label: 'Home', fullName: 'Updated Customer', phone: '9876543210',
    line1: '12 Hive Lane', city: 'Madurai', state: 'Tamil Nadu', postalCode: '000000', countryCode: 'IN',
  });
  assert.equal(badAddress.status, 400);
  const addr1 = await request('/addresses', customer, {
    label: 'Home', fullName: 'Updated Customer', phone: '+91 98765 43210',
    line1: '12 Hive Lane', city: 'Madurai', state: 'Tamil Nadu', postalCode: '625014', countryCode: 'IN',
  });
  assert.equal(addr1.status, 201);
  assert.equal(addr1.data.isDefault, true);
  assert.equal(addr1.data.phone, '9876543210');
  const addr2 = await request('/addresses', customer, {
    label: 'Office', fullName: 'Updated Customer', phone: '9876543211',
    line1: '44 Bazaar Road', landmark: 'Near Temple', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600001', countryCode: 'IN',
  });
  assert.equal(addr2.status, 201);
  assert.equal(addr2.data.isDefault, false);
  // Cross-customer isolation: `other` cannot read, edit, set default, or delete `customer`'s address.
  assert.equal((await request('/addresses', { cookie: other.cookie })).data.length, 0);
  assert.equal((await request('/addresses/' + addr1.data.id, { cookie: other.cookie }, {
    label: 'Hijack', fullName: 'Other', phone: '9876543210',
    line1: '99 Street', city: 'Madurai', state: 'Tamil Nadu', postalCode: '625014', countryCode: 'IN',
  }, 'PUT')).status, 404);
  assert.equal((await request('/addresses/' + addr1.data.id + '/default', { cookie: other.cookie }, {}, 'PATCH')).status, 404);
  assert.equal((await request('/addresses/' + addr1.data.id, { cookie: other.cookie }, undefined, 'DELETE')).status, 404);
  // Edit, switch default, and delete default (promoting remaining address).
  const editedAddr2 = await request('/addresses/' + addr2.data.id, customer, {
    label: 'Studio', fullName: 'Updated Customer', phone: '9876543211',
    line1: '45 Bazaar Road', landmark: 'Near Temple', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600001', countryCode: 'IN',
  }, 'PUT');
  assert.equal(editedAddr2.status, 200);
  assert.equal(editedAddr2.data.label, 'Studio');
  assert.equal((await request('/addresses/' + addr2.data.id + '/default', customer, {}, 'PATCH')).data.isDefault, true);
  assert.equal((await request('/addresses/' + addr2.data.id, customer, undefined, 'DELETE')).status, 204);
  const remainingAddresses = await request('/addresses', customer);
  assert.equal(remainingAddresses.data.length, 1);
  assert.equal(remainingAddresses.data[0].id, addr1.data.id);
  assert.equal(remainingAddresses.data[0].isDefault, true);
  const tracking = await request('/orders/track/' + trackingToken);
  assert.equal(tracking.status, 200);
  assert.deepEqual(Object.keys(tracking.data.customer), ['name']);
  const order = await db.order.findUniqueOrThrow({ where: { orderNumber } });
  const status = (id: string, value: string) => request('/orders/admin/' + id + '/status', admin, {
    status: value, note: 'Synthetic admin status update', courierName: 'Test Courier', trackingNumber: 'TEST',
  }, 'PATCH');
  assert.equal((await status(order.id, 'delivered')).status, 409);
  const variants = product.variants.map((item) => ({ ...item, onHand: item.stock.onHand, lowStockThreshold: 10 }));
  const update = (items: typeof variants) => request('/catalog/products/' + product.id, admin, { ...product, variants: items }, 'PUT');
  assert.equal((await update(variants.slice(1))).status, 409);
  assert.equal((await update(variants.map((item) => ({ ...item, id: item.id + '-new' })))).status, 409);
  assert.equal((await update(variants)).status, 200);
  assert.equal((await stock(small.id)).stockReserved, 2);
  t.diagnostic('All 12 variants, COD removal, order ownership and catalog edits passed');

  // Simulate inconsistent stock on the second line after the first line is reserved.
  await db.productVariant.update({ where: { id: medium.id }, data: { stockReserved: 0, stockAvailable: medium.stock.onHand } });
  assert.equal((await status(order.id, 'shipped')).status, 409);
  assert.equal((await stock(small.id)).stockReserved, 2);
  assert.equal((await stock(small.id)).stockOnHand, 8);
  assert.equal(await db.inventoryMovement.count({ where: { orderId: order.id, type: 'stockOut' } }), 0);
  await db.productVariant.update({ where: { id: medium.id }, data: { stockReserved: 1, stockAvailable: medium.stock.onHand - 1 } });
  assert.equal((await status(order.id, 'shipped')).status, 200);
  // Verify admin can set and then clear trackingUrl.
  const withUrl = await request('/orders/admin/' + order.id + '/status', admin, {
    status: 'shipped', courierName: 'Test Courier', trackingNumber: 'TEST', trackingUrl: 'https://track.example.invalid/TEST',
  }, 'PATCH');
  assert.equal(withUrl.status, 200);
  assert.equal(withUrl.data.shipment?.trackingUrl, 'https://track.example.invalid/TEST');
  const clearedUrl = await request('/orders/admin/' + order.id + '/status', admin, {
    status: 'shipped', courierName: 'Test Courier', trackingNumber: 'TEST', trackingUrl: '',
  }, 'PATCH');
  assert.equal(clearedUrl.status, 200);
  assert.equal(clearedUrl.data.shipment?.trackingUrl, undefined);
  assert.equal((await status(order.id, 'cancelled')).status, 409);
  assert.equal((await status(order.id, 'delivered')).status, 200);
  assert.equal((await stock(small.id)).stockOnHand, 6);
  assert.equal((await stock(small.id)).stockReserved, 0);
  const pendingOrderId = randomUUID();
  await db.order.create({
    data: {
      id: pendingOrderId,
      orderNumber: 'TB-PENDING-' + run.toUpperCase(),
      trackingToken: randomUUID(),
      customerId: login.data.customer.id,
      customerName: signup.name,
      customerEmail: signup.email,
      customerPhone: '9000000000',
      shippingLine1: 'Test Address',
      shippingCity: 'Madurai',
      shippingState: 'Tamil Nadu',
      shippingPostalCode: '625014',
      shippingCountryCode: 'IN',
      subtotal: large.price * 2,
      currency: 'INR',
      paymentMethod: 'razorpay',
      paymentStatus: 'pending',
      status: 'orderPlaced',
      createdAt: now,
      lines: { create: [{ productId: product.id, variantId: large.id, productName: product.name, sku: large.sku, packSize: 'kg1', quantity: 2, unitPrice: large.price, position: 0 }] },
      statusHistory: { create: [{ status: 'orderPlaced', occurredAt: now, note: 'Pending Razorpay payment.', position: 0 }] },
    },
  });
  await db.productVariant.update({ where: { id: large.id }, data: { stockReserved: 2, stockAvailable: 0 } });
  await db.inventoryMovement.create({
    data: { id: randomUUID(), productId: product.id, variantId: large.id, type: 'reservation', quantity: -2, previousStock: 2, newStock: 0, reason: 'Reserved pending order', actorId: login.data.customer.id, orderId: pendingOrderId, createdAt: now },
  });
  assert.equal((await status(pendingOrderId, 'shipped')).status, 409);
  assert.equal((await status(pendingOrderId, 'cancelled')).status, 200);
  assert.equal((await stock(large.id)).stockAvailable, 2);
  // Verify customer change-password validates current password and rotates session cookie.
  const changedPassword = password + 'Changed1';
  assert.equal((await request(account + '/change-password', customer, { currentPassword: 'wrongPassword1', newPassword: changedPassword })).status, 401);
  assert.equal((await request(account + '/change-password', customer, { currentPassword: password, newPassword: password })).status, 400);
  const pwChange = await request(account + '/change-password', customer, { currentPassword: password, newPassword: changedPassword });
  assert.equal(pwChange.status, 200);
  assert.ok(pwChange.cookie);
  assert.equal((await request(orders, customer)).status, 401);
  const rotatedCustomer = { cookie: pwChange.cookie };
  assert.equal((await request(orders, rotatedCustomer)).status, 200);
  assert.equal((await request(account + '/login', {}, signup)).status, 401);
  const relogin = await request(account + '/login', {}, { ...signup, password: changedPassword });
  assert.equal(relogin.status, 200);
  const activeCustomer = { cookie: relogin.cookie };
  assert.equal((await request(account + '/logout', activeCustomer, {})).status, 204);
  assert.equal((await request(orders, activeCustomer)).status, 401);
  const resetPath = '/auth/admin/customers/' + login.data.customer.id + '/password-reset';
  assert.equal((await request(resetPath, customer, {})).status, 401);
  const reset = await request(resetPath, admin, {});
  assert.equal(reset.status, 201);
  const token = new URLSearchParams(new URL(reset.data.resetUrl).hash.split('?')[1]).get('token');
  const resetInput = { token, password: password + 'new' };
  assert.equal((await request(account + '/reset-password', {}, resetInput)).status, 200);
  assert.equal((await request(account + '/reset-password', {}, resetInput)).status, 400);
  assert.equal((await request(account + '/login', {}, signup)).status, 401);
  assert.equal((await request(account + '/login', {}, { ...signup, password: resetInput.password })).status, 200);
  assert.equal((await request('/auth/admin/logout', admin, {})).status, 204);
  assert.equal((await request('/orders/admin', admin)).status, 401);
  t.diagnostic('Partial rollback, concurrent last pack checkout, shipping, cancellation and logout passed');
});
