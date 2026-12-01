const buy = document.querySelector('#buy'), confirm = document.querySelector('#confirm');
const status = document.querySelector('#status'), access = document.querySelector('#access');
const params = new URLSearchParams(location.search);
let busy = false, active = false;
confirm.addEventListener('change', () => { buy.disabled = busy || active || !confirm.checked; });
async function refresh() {
  const response = await fetch('/api/sales/access');
  if (!response.ok) throw Error();
  active = (await response.json()).active;
  access.hidden = !active;
  buy.disabled = busy || active || !confirm.checked;
  if (active) status.textContent = 'テスト支払いを確認しました。利用ページを開けます。';
  else if (params.get('order')) {
    const r = await fetch('/api/sales/orders/' + encodeURIComponent(params.get('order')));
    const order = r.ok ? await r.json() : null;
    status.textContent = order?.state === 'revoked' ? '返金を確認したため利用権を停止しました。' : params.has('cancelled') ? 'キャンセルしました。利用権は付与されていません。' : '利用権はまだありません。署名検証済みの支払い通知を待っています。';
  } else status.textContent = 'テスト環境です。利用権はまだありません。';
  return active;
}
buy.addEventListener('click', async () => {
  if (!confirm.checked || busy) return;
  busy = true; buy.disabled = true;
  try {
    const response = await fetch('/api/sales/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!response.ok) throw Error();
    const value = await response.json(); location.assign(value.access || value.url);
  } catch { status.textContent = '決済を開始できませんでした。提供データとサーバーの準備状態を確認してください。'; busy = false; buy.disabled = !confirm.checked; }
});
document.querySelector('#refresh').addEventListener('click', () => refresh().catch(() => { status.textContent = '状態を取得できませんでした。'; }));
async function init() {
  for (let i = 0; i < (params.has('order') && !params.has('cancelled') ? 20 : 1); i++) {
    if (await refresh()) return;
    if (i < 19 && params.has('order') && !params.has('cancelled')) await new Promise(r => setTimeout(r, 1500));
  }
}
init().catch(() => { status.textContent = 'ローカルテストサーバーから開いてください。'; });
