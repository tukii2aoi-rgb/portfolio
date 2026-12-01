import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import Stripe from 'stripe';
import { openStore } from './store.mjs';
import { gateway } from './gateway.mjs';
import { sales } from './sales.mjs';

export const product = { id: 'sandbox-demo', name: 'テスト専用商品（納品なし・実請求なし）', amount: 100, currency: 'jpy' };
const root = fileURLToPath(new URL('../', import.meta.url));
export async function app({ env = process.env, store, payments, saleRoot = root } = {}) {
  if (!env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_')) throw Error('Webhook signing secret required');
  payments ||= gateway(env);
  await payments.check();
  if (!store) { mkdirSync(resolve(root, '.local'), { recursive: true }); store = openStore(resolve(root, '.local/orders.sqlite')); }
  const port = Number(env.PORT || 4242);
  const origin = `http://127.0.0.1:${port}`;
  const sale = sales({ db: store.db, payments, origin, root: saleRoot });
  const inflight = new Map();
  const rate = [];
  const verifier = new Stripe('unused-webhook-verifier');
  const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
  async function body(req) {
    let buffer = Buffer.alloc(0);
    for await (const chunk of req) { buffer = Buffer.concat([buffer, chunk]); if (buffer.length > 262144) throw Error('Body too large'); }
    return buffer;
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (req.headers.host !== `127.0.0.1:${port}`) return json(res, 403, { error: 'Invalid host' });
    try {
      const path = new URL(req.url, origin).pathname;
      if (req.method === 'POST' && path === '/webhook') {
        let event;
        try { event = verifier.webhooks.constructEvent(await body(req), req.headers['stripe-signature'], env.STRIPE_WEBHOOK_SECRET); }
        catch { return json(res, 400, { error: 'Invalid webhook signature' }); }
        try { store.event(event); sale.store.event(event); } catch { return json(res, 400, { error: 'Invalid test order event' }); }
        return json(res, 200, { received: true });
      }
      if (await sale.route(req, res, path, body, json)) return;
      if (req.method === 'GET' && path === '/api/product') return json(res, 200, product);
      if (req.method === 'POST' && path === '/api/checkout') {
        if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return json(res, 403, { error: 'Same-origin JSON required' });
        let input;
        try { input = JSON.parse((await body(req)).toString()); } catch { return json(res, 400, { error: 'Invalid JSON' }); }
        if (Object.keys(input).sort().join(',') !== 'orderId,productId' || input.productId !== product.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.orderId)) return json(res, 400, { error: 'Invalid order' });
        const id = input.orderId;
        const existing = store.order(id);
        if (existing?.url) return json(res, 200, { url: existing.url, orderId: id });
        if (!inflight.has(id)) {
          while (rate.length && rate[0] < Date.now() - 60000) rate.shift();
          if (rate.length >= 5) return json(res, 429, { error: 'Please wait a minute' });
          rate.push(Date.now());
          store.reserve(id);
          const work = payments.create({ mode: 'payment', ui_mode: 'hosted_page', locale: 'ja', client_reference_id: id,
            integration_identifier: `portfolio_test_${id.replaceAll('-', '').slice(0, 8).replace(/[0-9a-f]/g, c => String.fromCharCode(97 + parseInt(c, 16)))}`,
            line_items: [{ price_data: { currency: product.currency, unit_amount: product.amount, product_data: { name: product.name } }, quantity: 1 }],
            success_url: `${origin}/payments/test.html?order=${id}`, cancel_url: `${origin}/payments/test.html?cancelled=1&order=${id}`
          }, `portfolio-${id}`).then(s => {
            if (s.livemode !== false || !s.id?.startsWith('cs_test_') || !s.url?.startsWith('https://checkout.stripe.com/')) throw Error('Test session required');
            store.attach(id, s); return s;
          }).finally(() => inflight.delete(id));
          inflight.set(id, work);
        }
        const s = await inflight.get(id);
        return json(res, 200, { url: s.url, orderId: id });
      }
      if (req.method === 'GET' && path.startsWith('/api/orders/')) {
        const order = store.order(path.slice('/api/orders/'.length));
        return json(res, order ? 200 : 404, order ? { state: order.state } : { error: 'Unknown order' });
      }
      const files = { '/': 'index.html', '/index.html': 'index.html', '/sales/iq-boost.html': 'sales/iq-boost.html', '/sales/iq-boost.js': 'sales/iq-boost.js', '/payments/test.html': 'payments/test.html', '/payments/test.js': 'payments/test.js', '/assets/haru-design.jpg': 'assets/haru-design.jpg', '/assets/digital-detox.jpg': 'assets/digital-detox.jpg', '/assets/sun-tarot.jpg': 'assets/sun-tarot.jpg' };
      if (req.method === 'GET' && files[path]) {
        const type = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.jpg') ? 'image/jpeg' : 'text/html';
        res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` }); return res.end(readFileSync(resolve(root, files[path])));
      }
      json(res, 404, { error: 'Not found' });
    } catch { json(res, 502, { error: 'Payment service unavailable. Retry using the same order.' }); }
  });
  return { server, store, origin, port };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { const { server, port, origin } = await app(); server.listen(port, '127.0.0.1', () => console.log(`Test checkout: ${origin}/payments/test.html`)); }
  catch { console.error('Cannot start: check sandbox credentials and webhook signing secret.'); process.exitCode = 1; }
}
