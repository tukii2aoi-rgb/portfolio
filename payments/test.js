const button = document.querySelector('#pay');
const status = document.querySelector('#status');
const params = new URLSearchParams(location.search);
let orderId = params.get('order') || sessionStorage.getItem('test-order') || crypto.randomUUID();
sessionStorage.setItem('test-order', orderId);
async function refresh() {
  const result = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
  if (!result.ok) return;
  const order = await result.json();
  status.textContent = order.state === 'paid' ? 'テスト決済完了：署名検証済みの通知を受信しました。納品はありません。' : order.state === 'failed' ? 'テスト決済が失敗しました。' : order.state === 'expired' ? 'セッションの期限が切れました。再読み込みで新しく開始できます。' : '支払い通知を確認しています。画面への復帰だけでは完了になりません。';
  if (['paid', 'failed', 'expired'].includes(order.state)) { button.disabled = true; sessionStorage.removeItem('test-order'); return true; }
}
button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    const response = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId: 'sandbox-demo', orderId }) });
    if (!response.ok) throw Error();
    const data = await response.json();
    location.assign(data.url);
  } catch { status.textContent = '接続できませんでした。同じ注文で再試行してください。'; button.disabled = false; }
});
fetch('/api/product').then(r => { if (!r.ok) throw Error(); return r.json(); }).then(async () => {
  button.disabled = false;
  status.textContent = params.has('cancelled') ? 'キャンセルしました。支払い完了にはなっていません。' : 'サンドボックスで検証できます。';
  if (params.has('order') && !params.has('cancelled')) {
    button.disabled = true;
    for (let i = 0; i < 30; i++) { if (await refresh()) break; await new Promise(r => setTimeout(r, 2000)); }
  }
}).catch(() => { status.textContent = 'ローカルのテストサーバーから開いてください。'; });
