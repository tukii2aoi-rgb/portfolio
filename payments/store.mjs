import { DatabaseSync } from 'node:sqlite';

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, session TEXT UNIQUE, url TEXT, state TEXT NOT NULL DEFAULT 'pending');
    CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY);`);
  return {
    db,
    order(id) { return db.prepare('SELECT * FROM orders WHERE id=?').get(id); },
    reserve(id) { db.prepare('INSERT OR IGNORE INTO orders(id) VALUES(?)').run(id); },
    attach(id, session) { db.prepare('UPDATE orders SET session=?,url=? WHERE id=?').run(session.id, session.url, id); },
    event(event) {
      const s = event.data.object;
      const types = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired'];
      if (!types.includes(event.type)) return;
      if (event.livemode !== false || s.livemode !== false) throw Error('Test events only');
      const order = this.order(s.client_reference_id);
      if (!order || order.session !== s.id) return;
      if (s.amount_total !== 100 || s.currency !== 'jpy' || s.mode !== 'payment') throw Error('Order mismatch');
      const paid = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type) && s.payment_status === 'paid';
      const state = paid ? 'paid' : event.type.endsWith('async_payment_failed') ? 'failed' : event.type.endsWith('expired') ? 'expired' : 'pending';
      db.exec('BEGIN IMMEDIATE');
      try {
        if (!db.prepare('SELECT id FROM events WHERE id=?').get(event.id)) {
          db.prepare("UPDATE orders SET state=? WHERE id=? AND state != 'paid'").run(state, order.id);
          db.prepare('INSERT INTO events(id) VALUES(?)').run(event.id);
        }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
}
