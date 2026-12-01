import Stripe from 'stripe';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
export const version = '2026-11-18.endive';

export async function cli(executable, args) {
  const { stdout } = await exec(executable, args, { timeout: 60000, maxBuffer: 2_000_000, windowsHide: true });
  const value = JSON.parse(stdout);
  if (value.error) throw Error('Stripe request rejected');
  return value;
}
function fields(value, prefix = '') {
  return Object.entries(value).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}[${k}]` : k;
    return typeof v === 'object' && v !== null ? fields(v, key) : ['-d', `${key}=${v}`];
  });
}
export function gateway(env) {
  if (env.STRIPE_AUTH_MODE === 'cli') {
    if (!env.STRIPE_CLI_PATH) throw Error('STRIPE_CLI_PATH required');
    return {
      async check() {
        const auth = await cli(env.STRIPE_CLI_PATH, ['whoami', '--format', 'json']);
        if (!auth.authorized || auth.mode !== 'test') throw Error('CLI must select a sandbox');
      },
      create(params, key) {
        return cli(env.STRIPE_CLI_PATH, ['post', '/v1/checkout/sessions', '--stripe-version', version, '--idempotency', key, ...fields(params)]);
      }
    };
  }
  if (!/^(rk|sk)_test_/.test(env.STRIPE_SECRET_KEY || '')) throw Error('Sandbox API key required');
  const client = new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: version });
  return { async check() {}, create: (params, key) => client.checkout.sessions.create(params, { idempotencyKey: key }) };
}
