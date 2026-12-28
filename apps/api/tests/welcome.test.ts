import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendAccountWelcome, sendWelcomeEmail } from '../src/email.js';

test('welcome emails use the stored recipient and distinguish acceptance from failure', async (t) => {
  process.env.EMAIL_PROVIDER = 'resend';
  process.env.RESEND_API_KEY = 'test-only';
  process.env.STOREFRONT_URL = 'https://store.example.invalid';
  const calls: RequestInit[] = [];
  let response = new Response('{"id":"provider-example"}');
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    calls.push(init);
    return response;
  });
  const result = await sendAccountWelcome('customer@example.invalid', 'Meera <K>', 'account/demo');
  assert.equal(result.messageId, 'provider-example');
  const body = JSON.parse(String(calls[0].body));
  assert.deepEqual(body.to, ['customer@example.invalid']);
  assert.match(body.html, /Meera &lt;K&gt;/);
  assert.ok(body.html.includes('https://store.example.invalid/#/shop'));
  assert.ok(!body.html.includes('Unsubscribe in one click'));
  assert.equal(new Headers(calls[0].headers).get('Idempotency-Key'), 'account/demo');
  response = new Response('{"message":"Try again"}', { status: 429 });
  assert.equal((await sendWelcomeEmail({ to: 'hive@example.invalid', unsubscribeUrl: 'https://example.invalid/unsubscribe' })).delivered, false);
  assert.match(JSON.parse(String(calls[1].body)).html, /Unsubscribe in one click/);
});
