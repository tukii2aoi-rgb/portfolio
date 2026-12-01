import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import Stripe from 'stripe';
import { app } from './server.mjs';
import { openStore } from './store.mjs';
import { salesStore } from './sales-store.mjs';

test('sale access: unpaid denied, owner bound, duplicate safe, refund revoked', async () => {
  const root = mkdtempSync(join(tmpdir(), 'iq-sale-'));
  mkdirSync(join(root, '.local'));
  const html = '<html><title>Private test fixture</title><script>document.title="fixture"</script></html>';
  writeFileSync(join(root, '.local/iq-boost-web.html'), html);
  writeFileSync(join(root, '.local/iq-boost-manifest.json'), JSON.stringify({ sha256: createHash('sha256').update(html).digest('hex') }));
  const store = openStore(':memory:'), secret = 'whsec_sale_test_fixture';
  const signer = new Stripe('unused-fixture');
  let calls = 0, params;
  const payments = { async check() {}, async create(p) {
    params = p; calls++;
    return { id: `cs_test_sale_${calls}`, livemode: false, url: 'https://checkout.stripe.com/c/pay/test' };
  } };
  const { server } = await app({ env: { PORT: '4244', STRIPE_WEBHOOK_SECRET: secret }, store, payments, saleRoot: root });
  await new Promise(r => server.listen(4244, '127.0.0.1', r));
  const base = 'http://127.0.0.1:4244';
  const post = (cookie, input = {}) => fetch(base + '/api/sales/checkout', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(input) });
  const get = (path, cookie = '') => fetch(base + path, { headers: { Cookie: cookie } });
  let n = 0;
  async function event(type, object, id = `evt_sale_${++n}`, valid = true) {
    const payload = JSON.stringify({ id, type, livemode: false, data: { object } });
    return fetch(base + '/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': valid ? signer.webhooks.generateTestHeaderString({ payload, secret }) : 'invalid' } });
  }
  try {
    assert.equal((await get('/library/iq-boost')).status, 403);
    assert.equal((await post('', { amount: 1 })).status, 400);
    const created = await post('');
    const cookie = created.headers.get('set-cookie').split(';')[0];
    assert.match(created.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    const { orderId } = await created.json();
    const s = { id: 'cs_test_sale_1', client_reference_id: orderId, metadata: { product_id: 'iq-boost-web-preview' }, mode: 'payment', amount_total: 980, currency: 'jpy', livemode: false, payment_status: 'unpaid', payment_intent: 'pi_sale_fixture' };
    assert.equal(params.line_items[0].price_data.unit_amount, 980);
    assert.equal((await post(cookie)).status, 200); assert.equal(calls, 1);
    assert.equal((await get('/api/sales/orders/' + orderId)).status, 404);
    assert.equal((await get('/library/iq-boost', cookie)).status, 403);
    assert.equal((await event('checkout.session.completed', { ...s, payment_status: 'paid' }, undefined, false)).status, 400);
    await event('checkout.session.completed', s);
    assert.equal((await get('/library/iq-boost', cookie)).status, 403);
    assert.equal((await event('checkout.session.completed', { ...s, amount_total: 1, payment_status: 'paid' })).status, 400);
    await event('checkout.session.async_payment_succeeded', { ...s, payment_status: 'paid' }, 'evt_paid');
    await event('checkout.session.async_payment_succeeded', { ...s, payment_status: 'paid' }, 'evt_paid');
    assert.equal((await get('/library/iq-boost', cookie)).status, 200);
    assert.equal((await get('/library/iq-boost', 'iq_access=' + 'b'.repeat(64))).status, 403);
    assert.equal((await get('/api/sales/access', cookie)).headers.get('cache-control'), 'no-store');
    await event('charge.refunded', { livemode: false, payment_intent: 'pi_sale_fixture', currency: 'jpy', amount_refunded: 200 }, 'evt_refund');
    await event('charge.refunded', { livemode: false, payment_intent: 'pi_sale_fixture', currency: 'jpy', amount_refunded: 200 }, 'evt_refund');
    await event('checkout.session.completed', { ...s, payment_status: 'paid' });
    assert.equal((await get('/library/iq-boost', cookie)).status, 403);
    assert.equal((await (await get('/api/sales/orders/' + orderId, cookie)).json()).state, 'revoked');
    assert.equal((await get('/.local/iq-boost-web.html', cookie)).status, 404);
    assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM sale_events WHERE id=?').get('evt_paid').n, 1);
    assert.equal(store.db.prepare('SELECT owner FROM sale_orders').get().owner.includes(cookie.split('=')[1]), false);
  } finally { await new Promise(r => server.close(r)); store.db.close(); rmSync(root, { recursive: true, force: true }); }
});

test('refund arriving before success prevents grant, including after DB reopen', () => {
  const root = mkdtempSync(join(tmpdir(), 'iq-sale-db-')), path = join(root, 'sale.sqlite');
  let base = openStore(path), sales = salesStore(base.db);
  try {
    sales.reserve('order-before-refund', 'owner-hash'); sales.attach('order-before-refund', { id: 'cs_test_race', url: 'test' });
    sales.event({ id: 'evt_early_refund', type: 'charge.refunded', livemode: false, data: { object: { livemode: false, payment_intent: 'pi_race', currency: 'jpy', amount_refunded: 980 } } });
    base.db.close(); base = openStore(path); sales = salesStore(base.db);
    sales.event({ id: 'evt_late_paid', type: 'checkout.session.completed', livemode: false, data: { object: { id: 'cs_test_race', client_reference_id: 'order-before-refund', metadata: { product_id: 'iq-boost-web-preview' }, livemode: false, mode: 'payment', amount_total: 980, currency: 'jpy', payment_status: 'paid', payment_intent: 'pi_race' } } });
    assert.equal(sales.get('order-before-refund').state, 'revoked'); assert.equal(sales.active('owner-hash'), undefined);
  } finally { base.db.close(); rmSync(root, { recursive: true, force: true }); }
});

test('checkout fails closed without a staged private artifact', async () => {
  const base = openStore(':memory:'), root = mkdtempSync(join(tmpdir(), 'iq-missing-'));
  const { server } = await app({ env: { PORT: '4245', STRIPE_WEBHOOK_SECRET: 'whsec_sale_test_fixture' }, store: base, payments: { async check() {}, async create() { throw Error('must not reach Stripe'); } }, saleRoot: root });
  await new Promise(r => server.listen(4245, '127.0.0.1', r));
  try {
    const response = await fetch('http://127.0.0.1:4245/api/sales/checkout', { method: 'POST', headers: { Origin: 'http://127.0.0.1:4245', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(response.status, 503);
  } finally { await new Promise(r => server.close(r)); base.db.close(); rmSync(root, { recursive: true, force: true }); }
});
