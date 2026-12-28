const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('C:/Users/lokes/AppData/Local/nvm/v20.20.0/node_modules/@playwright/cli/node_modules/playwright-core');

(async () => {
  const root = path.resolve(__dirname, '..');
  const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')));
  const server = await createServer({ root: path.join(root, 'apps/storefront'), server: { host: '127.0.0.1', port: 5188, strictPort: true } });
  const harnessPath = path.join(root, 'apps/storefront/payment-ui-test.html');
  fs.writeFileSync(harnessPath, `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Payment UI test</title></head><body><main id="root"></main><script type="module">import React from 'react'; import {createRoot} from 'react-dom/client'; import PaymentPanel from '/src/components/PaymentPanel.tsx';createRoot(document.getElementById('root')).render(React.createElement(PaymentPanel,{base:'/mock/orders/test',admin:new URLSearchParams(location.search).has('admin')}));</script></body></html>`);
  await server.listen();
  const adminServer = await createServer({ root: path.join(root, 'apps/admin'), server: { host: '127.0.0.1', port: 5189, strictPort: true } });
  await adminServer.listen();
  const browser = await chromium.launch({ executablePath: 'C:/Users/lokes/AppData/Local/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-win64/chrome-headless-shell.exe' });
  const results = [];
  try {
    for (const width of [390, 1366]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage(); page.setDefaultTimeout(15000);
      const errors = []; page.on('pageerror', e => { errors.push(e.message); console.log('Page error:', e.message); }); page.on('console', m => { if(m.type() === 'error') console.log('Browser console:', m.text()); });
      let mode = 'customer', offline = false, submits = 0;
      let data = { status: 'orderPlaced', paymentStatus: 'pending', totalPaise: 1000, remainingPaise: 1000, canCancel: true, policy: 'Paid customer cancellations require policy review.', timeline: 'Provider processing does not confirm bank credit.', refunds: [] };
      await page.route('**/mock/orders/test/**', async route => {
        const url = route.request().url();
        if (url.endsWith('/payments')) return route.fulfill({ json: { data } });
        if (offline) return route.fulfill({ status: 503, json: { error: { message: 'Status check unavailable. Try again shortly.' } } });
        if (url.endsWith('/cancel')) { assert.equal(mode, 'customer'); submits++; data.status = 'cancelled'; data.paymentStatus = 'failed'; data.canCancel = false; return route.fulfill({ json: { data: { cancelled: true } } }); }
        if (url.endsWith('/refunds')) { const body = route.request().postDataJSON(); assert.equal(body.amountPaise, 400); assert.ok(body.reason.length >= 10); assert.ok(body.requestKey); submits++; data.remainingPaise = 600; data.refunds = [{ id: 'local-synthetic', amountPaise: 400, status: 'pending', providerId: 'rfnd_synthetic', createdAt: new Date().toISOString() }]; return route.fulfill({ status: 202, json: { data: data.refunds[0] } }); }
        return route.fulfill({ json: { data: { reconciled: true } } });
      });
      await page.goto('http://127.0.0.1:5188/payment-ui-test.html');
      console.log('Loaded UI test:', await page.title());
      await page.getByRole('button', { name: 'Cancel unpaid order' }).click();
      const dialog = page.getByRole('dialog'); await dialog.waitFor();
      assert.equal(await page.evaluate(() => document.activeElement.tagName), 'TEXTAREA');
      await page.keyboard.press('Escape'); assert.equal(await dialog.count(), 0);
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel unpaid order');
      await page.getByRole('button', { name: 'Cancel unpaid order' }).click();
      await page.getByLabel('Cancellation reason').fill('Synthetic cancellation');
      await page.getByRole('button', { name: 'Confirm cancellation', exact: true }).click();
      await page.getByText('Order cancelled.', { exact: false }).waitFor(); assert.equal(submits, 1);
      assert.equal(data.refunds.length, 0);
      mode = 'admin'; data.status = 'confirmed'; data.paymentStatus = 'paid'; data.canCancel = false;
      await page.goto('http://127.0.0.1:5188/payment-ui-test.html?admin');
      await page.getByRole('button', { name: 'Issue refund exception' }).click();
      await page.getByLabel('Refund amount (INR)').fill('10.001');
      await page.getByLabel('Approval / exception reason').fill('Approved synthetic exception');
      await page.getByRole('button', { name: 'Confirm refund', exact: true }).click();
      await dialog.getByRole('alert').waitFor(); assert.equal(submits, 1);
      await page.getByLabel('Refund amount (INR)').fill('4.00');
      await page.getByRole('button', { name: 'Confirm refund', exact: true }).click();
      await page.getByText('rfnd_synthetic', { exact: false }).waitFor(); assert.equal(submits, 2);
      assert.ok(await page.getByText('Provider processing does not confirm bank credit.').first().isVisible());
      offline = true; await page.getByRole('button', { name: 'Check payment status' }).click();
      await page.getByRole('alert').waitFor();
      offline = false; await page.getByRole('button', { name: 'Check payment status' }).click();
      await page.getByText('Payment and refund status checked.').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: path.join(root, `payment-ui-${width}.png`), fullPage: true });
      // Exercise integration in the actual customer account screen, with mock API responses.
      await page.route('**/api/v1/**', route => {
        const url = route.request().url();
        if (url.includes('/auth/customer/session')) return route.fulfill({ json: { data: { customer: { id: 'synthetic', name: 'Synthetic Buyer', email: 'buyer@example.invalid', phone: '9000000000' } } } });
        if (url.endsWith('/orders/customer')) return route.fulfill({ json: { data: [{ orderNumber: 'TB-SYNTHETIC', trackingToken: 'synthetic', status: 'confirmed', paymentStatus: 'paid', subtotal: 10, createdAt: new Date().toISOString(), lines: [{ productName: 'Synthetic Honey', packSize: '250g', quantity: 1, unitPrice: 10 }] }] } });
        if (url.endsWith('/payments')) return route.fulfill({ json: { data } });
        return route.fulfill({ json: { data: [] } });
      });
      await page.goto('http://127.0.0.1:5188/#/account', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'View details for TB-SYNTHETIC' }).click();
      await page.getByRole('heading', { name: 'Payment & refunds' }).waitFor();
      await page.getByText('rfnd_synthetic', { exact: false }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Issue refund exception' }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Cancel unpaid order' }).count(), 0);
      await page.screenshot({ path: path.join(root, `account-payments-${width}.png`), fullPage: true });
      // Full application checkout with a mocked hosted SDK and API: close, refresh, failure, pending verification, recovery.
      require('tsx/cjs');
      const { getPreviewProducts } = require('../apps/api/src/catalog-data.ts');
      await page.route('**/api/v1/catalog/products', route => route.fulfill({ json: { data: getPreviewProducts() } }));
      await page.route('https://checkout.razorpay.com/v1/checkout.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.Razorpay=class { constructor(options){window.testCheckout=options;} on(name,callback){window.testFailed=callback;} open(){} };' }));
      const keys = []; let verificationPending = true; let cancellationCalls = 0;
      const confirmed = { orderNumber: 'TB-CHECKOUT', trackingToken: 'checkout-synthetic', status: 'confirmed', paymentStatus: 'paid', paymentMethod: 'razorpay', subtotal: 269, currency: 'INR', customer: { name: 'Synthetic Buyer' }, lines: [{ productName: 'Raw Honey', packSize: '250g', quantity: 1, unitPrice: 269 }], statusHistory: [] };
      await page.route('**/api/v1/orders/customer/razorpay', route => { keys.push(route.request().headers()['idempotency-key']); return route.fulfill({ status: 201, json: { data: { orderNumber: 'TB-CHECKOUT', razorpayOrderId: 'order_synthetic', amountPaise: 26900, currency: 'INR', keyId: 'rzp_test_synthetic' } } }); });
      await page.route('**/api/v1/orders/customer/razorpay/cancel', route => { cancellationCalls++; return route.fulfill({ json: { data: { cancelled: true } } }); });
      await page.route('**/api/v1/orders/customer/razorpay/verify', route => route.fulfill(verificationPending ? { status: 409, json: { error: { code: 'PAYMENT_PENDING', message: 'Payment is not captured yet. Retry verification.' } } } : { json: { data: confirmed } }));
      await page.route('**/api/v1/orders/track/checkout-synthetic', route => route.fulfill({ json: { data: confirmed } }));
      await page.evaluate(() => localStorage.setItem('thebeebasket-preview-cart', JSON.stringify({ 'raw-honey::250g': 1 })));
      await page.goto('http://127.0.0.1:5188/#/checkout', { waitUntil: 'domcontentloaded' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('#co-line1').fill('14 Synthetic Street');
      await page.locator('#co-city').fill('Madurai'); await page.locator('#co-postalCode').fill('625014');
      await page.locator('.co-submit-btn').click(); await page.locator('.co-submit-btn').click();
      await page.waitForFunction(() => !!window.testCheckout);
      await page.evaluate(() => window.testCheckout.modal.ondismiss());
      await page.getByText('Checkout closed.', { exact: false }).waitFor(); assert.equal(cancellationCalls, 0);
      await page.reload({ waitUntil: 'domcontentloaded' });
      assert.equal(await page.locator('#co-line1').inputValue(), '14 Synthetic Street');
      await page.locator('.co-submit-btn').click(); await page.locator('.co-submit-btn').click();
      await page.waitForFunction(() => !!window.testCheckout); assert.equal(keys[0], keys[1]);
      await page.evaluate(() => window.testFailed({ error: { description: 'Synthetic payment failure' } }));
      await page.getByText('Synthetic payment failure', { exact: false }).waitFor();
      await page.evaluate(() => window.testCheckout.handler({ razorpay_order_id: 'order_synthetic', razorpay_payment_id: 'pay_synthetic', razorpay_signature: 'synthetic-proof' }));
      await page.getByText('Payment is not captured yet.', { exact: false }).waitFor();
      await page.reload({ waitUntil: 'domcontentloaded' });
      verificationPending = false;
      await page.getByRole('button', { name: /Retry verification/i }).click();
      await page.waitForURL('**/#/order/checkout-synthetic');
      assert.equal(await page.evaluate(() => sessionStorage.getItem('beebasket-payment-proof')), null);
      assert.equal(await page.evaluate(() => localStorage.getItem('thebeebasket-preview-cart')), '{}');
      assert.equal(cancellationCalls, 0);
      // Open payment controls through the real admin orders screen.
      await page.addInitScript(() => sessionStorage.setItem('thebeebasket-admin-session', 'synthetic-token'));
      await page.route('**/api/v1/orders/admin', route => route.fulfill({ json: { data: [{ id: 'synthetic-admin-order', orderNumber: 'TB-ADMIN-SYNTHETIC', customer: { name: 'Synthetic Buyer', phone: '9000000000' }, status: 'confirmed', paymentStatus: 'paid', subtotal: 10, createdAt: new Date().toISOString(), lines: [{ productName: 'Synthetic Honey', packSize: '250g', quantity: 1 }] }] } }));
      await page.goto('http://127.0.0.1:5189/', { waitUntil: 'domcontentloaded' });
      if (width < 800) await page.getByRole('button', { name: 'Open navigation' }).click();
      await page.locator('nav').getByRole('button', { name: /Orders/ }).click();
      await page.getByRole('button', { name: 'Payment details' }).click();
      await page.getByRole('button', { name: 'Issue refund exception' }).click();
      await page.getByRole('dialog', { name: 'Confirm refund exception' }).waitFor();
      assert.equal(await page.getByRole('dialog').evaluate(e => e.scrollWidth > e.clientWidth), false, 'Refund dialog must wrap inside table cells');
      await page.screenshot({ path: path.join(root, `admin-refund-${width}.png`), fullPage: true });
      await page.keyboard.press('Escape');
      assert.deepEqual(errors, []); results.push({ width, status: 'passed', checks: ['cancel confirmation', 'Escape and focus restoration', 'invalid decimal', 'partial refund', 'refund history', 'network error/recovery', 'no horizontal overflow', 'no uncaught page errors', 'actual customer order history', 'actual admin refund dialog', 'checkout dismissal without cancellation', 'address and idempotency survive refresh', 'failed payment retry', 'pending verification survives refresh and recovers'] });
      await context.close();
    }
  } finally { await browser.close(); await server.close(); await adminServer.close(); fs.unlinkSync(harnessPath); fs.writeFileSync(path.join(root, 'browser-evidence.json'), JSON.stringify({ provider: 'mocked HTTP responses', results }, null, 2)); }
  console.log(JSON.stringify(results));
})().catch(e => { console.error(e); process.exitCode = 1; });
