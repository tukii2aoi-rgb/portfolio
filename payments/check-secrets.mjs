import { execFileSync } from 'node:child_process';
const files = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
let failed = false;
for (const file of files) {
  if (/(^|\/)\.env($|\.)/.test(file) && !file.endsWith('.env.example') || /(^|\/)\.local\//.test(file)) {
    console.error(`Private file staged: ${file}`); failed = true; continue;
  }
  const content = execFileSync('git', ['show', `:${file}`], { maxBuffer: 20_000_000 }).toString();
  if (/\b(?:[sr]k_(?:live|test)_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9]{16,})\b/.test(content)) {
    console.error(`Possible Stripe secret in: ${file}`); failed = true;
  }
}
if (failed) process.exitCode = 1;
else console.log('Staged Stripe secret scan passed.');
