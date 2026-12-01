// Capability hashes and payment state only; no email, card data or quiz history.
export function salesStore(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS sale_orders (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, session TEXT UNIQUE,
    url TEXT, payment_intent TEXT, state TEXT NOT NULL DEFAULT 'pending');
    CREATE TABLE IF NOT EXISTS sale_events (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS sale_refunds (payment_intent TEXT PRIMARY KEY, amount INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sale_owner ON sale_orders(owner);`);
  const get = id => db.prepare('SELECT * FROM sale_orders WHERE id=?').get(id);
  return {
    get,
    latest(owner) { return db.prepare('SELECT * FROM sale_orders WHERE owner=? ORDER BY rowid DESC LIMIT 1').get(owner); },
    reserve(id, owner) { db.prepare('INSERT INTO sale_orders(id,owner) VALUES(?,?)').run(id, owner); },
    attach(id, s) { db.prepare('UPDATE sale_orders SET session=?,url=? WHERE id=?').run(s.id, s.url, id); },
    active(owner) { return db.prepare("SELECT id FROM sale_orders WHERE owner=? AND state='active'").get(owner); },
    event(e) {
      if (!e.type.startsWith('checkout.session.') && e.type !== 'charge.refunded') return;
      const s = e.data.object;
      if (e.livemode !== false || s.livemode !== false) throw Error('Test only');
      let order, intent, refund = 0;
      if (e.type === 'charge.refunded') {
        intent = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id;
        if (!intent || s.currency !== 'jpy' || !Number.isSafeInteger(s.amount_refunded) || s.amount_refunded < 1) return;
        refund = s.amount_refunded;
      } else {
        order = get(s.client_reference_id);
        if (!order || order.session !== s.id) return;
        if (s.amount_total !== 980 || s.currency !== 'jpy' || s.mode !== 'payment' || s.metadata?.product_id !== 'iq-boost-web-preview') throw Error('Sale mismatch');
        intent = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id;
      }
      db.exec('BEGIN IMMEDIATE');
      try {
        if (!db.prepare('SELECT id FROM sale_events WHERE id=?').get(e.id)) {
          if (refund) {
            db.prepare('INSERT INTO sale_refunds(payment_intent,amount) VALUES(?,?) ON CONFLICT(payment_intent) DO UPDATE SET amount=MAX(amount,excluded.amount)').run(intent, refund);
            db.prepare("UPDATE sale_orders SET state='revoked' WHERE payment_intent=?").run(intent);
          } else {
            const refunded = intent && db.prepare('SELECT amount FROM sale_refunds WHERE payment_intent=?').get(intent);
            const paid = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(e.type) && s.payment_status === 'paid';
            if (paid && !intent) throw Error('Missing payment intent');
            const next = refunded ? 'revoked' : paid ? 'active' : e.type.endsWith('async_payment_failed') ? 'failed' : e.type.endsWith('expired') ? 'expired' : 'pending';
            db.prepare("UPDATE sale_orders SET state=CASE WHEN state='revoked' THEN state WHEN state='active' AND ?!='revoked' THEN state ELSE ? END, payment_intent=COALESCE(?,payment_intent) WHERE id=?").run(next, next, intent || null, order.id);
          }
          db.prepare('INSERT INTO sale_events(id) VALUES(?)').run(e.id);
        }
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    }
  };
}
