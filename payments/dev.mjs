// Local-only CLI OAuth adapter. Credentials remain in Stripe CLI's secure store.
import { spawn } from 'node:child_process';
import { cli } from './gateway.mjs';
import { app } from './server.mjs';
const executable = process.env.STRIPE_CLI_PATH || 'stripe';
const port = Number(process.env.PORT || 4242);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local port');
try {
  const auth = await cli(executable, ['whoami', '--format', 'json']);
  if (!auth.authorized || auth.mode !== 'test') throw Error();
  const listener = spawn(executable, ['listen', '--events', 'checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,charge.refunded', '--forward-to', `http://127.0.0.1:${port}/webhook`], { windowsHide: true });
  let output = '', started = false;
  async function receive(chunk) {
    output = (output + chunk.toString()).slice(-20000);
    const secret = output.match(/whsec_[A-Za-z0-9]+/)?.[0];
    if (!secret || started) return;
    started = true;
    try {
      const { server } = await app({ env: { ...process.env, PORT: String(port), STRIPE_AUTH_MODE: 'cli', STRIPE_CLI_PATH: executable, STRIPE_WEBHOOK_SECRET: secret } });
      server.listen(port, '127.0.0.1', () => console.log(`Sandbox ready: http://127.0.0.1:${port}/sales/iq-boost.html`));
      const stop = () => { listener.kill(); server.close(); };
      process.on('SIGINT', stop); process.on('SIGTERM', stop);
      listener.on('exit', () => server.close());
    } catch { listener.kill(); console.error('Sandbox server could not start.'); process.exitCode = 1; }
  }
  listener.stdout.on('data', receive); listener.stderr.on('data', receive);
  listener.on('error', () => { console.error('Stripe listener unavailable.'); process.exitCode = 1; });
  listener.on('exit', () => { if (!started) { console.error('Listener stopped before initialization.'); process.exitCode = 1; } });
} catch { console.error('Select an authenticated Stripe sandbox and set STRIPE_CLI_PATH.'); process.exitCode = 1; }
