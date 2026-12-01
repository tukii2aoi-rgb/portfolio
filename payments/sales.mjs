import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { salesStore } from './sales-store.mjs';

export const saleProduct = { id: 'iq-boost-web-preview', amount: 980, currency: 'jpy', name: 'IQ Boost Web版・提供準備テスト（仮価格・実請求なし）' };
const hash = s => createHash('sha256').update(s).digest('hex');
export function sales({ db, payments, origin, root }) {
  const store = salesStore(db), pending = new Map(), rate = [];
  let artifact;
  try {
    const manifest = JSON.parse(readFileSync(resolve(root, '.local/iq-boost-manifest.json')));
    const html = readFileSync(resolve(root, '.local/iq-boost-web.html'));
    if (hash(html) !== manifest.sha256) throw Error('Artifact mismatch');
    artifact = html;
  } catch { /* The checkout endpoint fails closed until a local artifact is staged. */ }
  return {
    store,
    async route(req, res, path, body, json) {
      if (!path.startsWith('/api/sales/') && path !== '/library/iq-boost') return false;
      let token = /(?:^|;\s*)iq_access=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
      const owner = token ? hash(token) : null;
      if (req.method === 'GET' && path === '/api/sales/access') {
        json(res, 200, { active: Boolean(owner && store.active(owner)) }); return true;
      }
      if (req.method === 'GET' && path.startsWith('/api/sales/orders/')) {
        const order = store.get(path.slice('/api/sales/orders/'.length));
        json(res, owner && order?.owner === owner ? 200 : 404, owner && order?.owner === owner ? { state: order.state } : { error: 'Not found' }); return true;
      }
      if (req.method === 'GET' && path === '/library/iq-boost') {
        if (!owner || !store.active(owner)) { json(res, 403, { error: 'Paid access required' }); return true; }
        if (!artifact) { json(res, 503, { error: 'Artifact unavailable' }); return true; }
        // Private source is never placed in public assets or committed to portfolio.
        const hashes = [...artifact.toString().matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
        res.setHeader('Content-Security-Policy', `default-src 'none'; script-src ${hashes.join(' ')}; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(artifact); return true;
      }
      if (req.method !== 'POST' || path !== '/api/sales/checkout') { json(res, 404, { error: 'Not found' }); return true; }
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') { json(res, 403, { error: 'Same origin required' }); return true; }
      let input;
      try { input = JSON.parse((await body(req)).toString()); } catch { json(res, 400, { error: 'Invalid JSON' }); return true; }
      if (!input || Array.isArray(input) || Object.keys(input).length) { json(res, 400, { error: 'Price is server owned' }); return true; }
      if (!artifact) { json(res, 503, { error: 'Artifact unavailable' }); return true; }
      let key = owner;
      if (!key) {
        token = randomBytes(32).toString('hex'); key = hash(token);
        res.setHeader('Set-Cookie', `iq_access=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`);
      }
      if (store.active(key)) { json(res, 200, { access: '/library/iq-boost' }); return true; }
      if (!pending.has(key)) {
        const existing = store.latest(key);
        if (existing?.state === 'pending' && existing.url) { json(res, 200, { url: existing.url, orderId: existing.id }); return true; }
        while (rate.length && rate[0] < Date.now() - 60000) rate.shift();
        if (rate.length >= 5) { json(res, 429, { error: 'Please wait' }); return true; }
        rate.push(Date.now());
        const id = existing?.state === 'pending' ? existing.id : randomUUID();
        if (id !== existing?.id) store.reserve(id, key);
        pending.set(key, payments.create({ mode: 'payment', ui_mode: 'hosted_page', locale: 'ja', client_reference_id: id,
          integration_identifier: `iqboost_test_${id.replaceAll('-', '').slice(0, 8).replace(/[0-9a-f]/g, c => String.fromCharCode(97 + parseInt(c, 16)))}`,
          metadata: { product_id: saleProduct.id },
          line_items: [{ price_data: { currency: 'jpy', unit_amount: 980, product_data: { name: saleProduct.name } }, quantity: 1 }],
          success_url: `${origin}/sales/iq-boost.html?order=${id}`, cancel_url: `${origin}/sales/iq-boost.html?cancelled=1&order=${id}`
        }, `iqboost-${id}`).then(s => {
          if (s.livemode !== false || !s.id?.startsWith('cs_test_') || !s.url?.startsWith('https://checkout.stripe.com/')) throw Error('Test session required');
          store.attach(id, s); return { url: s.url, orderId: id };
        }).finally(() => pending.delete(key)));
      }
      json(res, 200, await pending.get(key)); return true;
    }
  };
}
