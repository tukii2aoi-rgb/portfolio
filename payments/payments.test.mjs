import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Stripe from 'stripe';
import { app } from './server.mjs';
import { openStore } from './store.mjs';
import { gateway } from './gateway.mjs';
const secret = 'whsec_local_test_fixture';
const signer = new Stripe('unused-test-signing-client');

test('reject live credentials and unsigned setup', async () => {
  assert.throws(() => gateway({ STRIPE_SECRET_KEY: 'invalid' }));
  await assert.rejects(app({ env: {} }));
});

test('orders and deduplication survive database reopen', () => {
  const folder = mkdtempSync(join(tmpdir(), 'portfolio-payments-'));
  const path = join(folder, 'test.sqlite');
  let store = openStore(path);
  try {
    const id = randomUUID();
    store.reserve(id); store.attach(id, { id: 'cs_test_persist', url: 'https://checkout.stripe.com/test' });
    const event = { id: 'evt_persist', livemode: false, type: 'checkout.session.completed', data: { object: { id: 'cs_test_persist', client_reference_id: id, amount_total: 100, currency: 'jpy', mode: 'payment', livemode: false, payment_status: 'paid' } } };
    store.event(event); store.db.close(); store = openStore(path); store.event(event);
    assert.equal(store.order(id).state, 'paid');
    assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM events').get().n, 1);
  } finally { store.db.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('checkout boundary, signatures, delayed payment, duplicates and persistence', async () => {
  const store = openStore(':memory:');
  let calls = 0, captured;
  const fake = { async check() {}, async create(params) {
    calls++; captured = params;
    await new Promise(r => setTimeout(r, 30));
    return { id: `cs_test_${params.client_reference_id}`, url: 'https://checkout.stripe.com/c/pay/test', livemode: false };
  } };
  const { server } = await app({ env: { PORT: '4243', STRIPE_WEBHOOK_SECRET: secret }, store, payments: fake });
  await new Promise(r => server.listen(4243, '127.0.0.1', r));
  const base = 'http://127.0.0.1:4243';
  const post = data => fetch(base + '/api/checkout', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  try {
    const id = randomUUID(), data = { productId: 'sandbox-demo', orderId: id };
    assert.equal((await post({ ...data, amount: 1 })).status, 400);
    assert.equal((await fetch(base + '/api/checkout', { method: 'POST', body: '{}' })).status, 403);
    const results = await Promise.all([post(data), post(data)]);
    assert.ok(results.every(r => r.status === 200));
    assert.equal(calls, 1);
    await post(data); assert.equal(calls, 1);
    assert.equal(captured.line_items[0].price_data.unit_amount, 100);
    assert.equal(captured.payment_method_types, undefined);
    assert.match(captured.integration_identifier, /_[a-z]{8}$/);
    assert.equal(store.order(id).state, 'pending');
    const session = { id: `cs_test_${id}`, client_reference_id: id, mode: 'payment', livemode: false, amount_total: 100, currency: 'jpy', payment_status: 'unpaid' };
    async function webhook(type, s = session, extra = {}) {
      const payload = JSON.stringify({ id: extra.id || `evt_${randomUUID()}`, type, livemode: false, data: { object: s }, ...extra });
      const signature = signer.webhooks.generateTestHeaderString({ payload, secret });
      return fetch(base + '/webhook', { method: 'POST', headers: { 'stripe-signature': signature }, body: payload });
    }
    assert.equal((await fetch(base + '/webhook', { method: 'POST', body: '{}' })).status, 400);
    assert.equal((await webhook('checkout.session.completed')).status, 200);
    assert.equal(store.order(id).state, 'pending');
    assert.equal((await webhook('checkout.session.async_payment_succeeded', { ...session, amount_total: 1, payment_status: 'paid' })).status, 400);
    assert.equal((await webhook('checkout.session.completed', { ...session, livemode: true })).status, 400);
    const paid = { ...session, payment_status: 'paid' };
    await webhook('checkout.session.async_payment_succeeded', paid, { id: 'evt_same' });
    await webhook('checkout.session.async_payment_succeeded', paid, { id: 'evt_same' });
    assert.equal(store.order(id).state, 'paid');
    await webhook('checkout.session.async_payment_failed');
    assert.equal(store.order(id).state, 'paid');
    assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM events WHERE id='evt_same'").get().n, 1);
    const failed = randomUUID(); await post({ productId: 'sandbox-demo', orderId: failed });
    await webhook('checkout.session.async_payment_failed', { ...session, id: `cs_test_${failed}`, client_reference_id: failed });
    assert.equal(store.order(failed).state, 'failed');
    assert.equal((await fetch(base + '/.env')).status, 404);
    assert.equal((await fetch(base + '/.local/orders.sqlite')).status, 404);
    assert.equal((await fetch(base + '/payments/test.html?order=' + id)).status, 200);
  } finally { await new Promise(r => server.close(r)); store.db.close(); }
});
