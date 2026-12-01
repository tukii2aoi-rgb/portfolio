# Stripe Payments テスト実装

2026-12-01 JST。共同開発ブランチ `stripe/test-payments-setup`。

## 確定した計画

Stripe CLIでTUKIIAOIStudioサンドボックスへの認証を確認。許可モードはtestのみ。
MCPツールはチャットに公開されなかったため、Stripe公式スキルのCLI代替経路 `stripe tools plan` を使用。
ガイド `iguide_61Vr5oUAO89oW3ScH410JHu5LqlTR` は `out_of_box_hosted` を選択し `status: accepted` を確認した。
推奨はブラウザー向けホスト型Checkout、一回払い、Webhookによる支払い確認。

静的GitHub Pagesではサーバー秘密情報を扱えないため、既存HTML・画像をローカルサーバーで再利用し、独立したテストページを追加した。公開index.htmlや既存のココナラ・note導線は変更しない。
Payment Linksは静的ページと相性がよい代案だが、注文状態・署名・再送処理を共同開発で検証できるCheckoutを採用。
本番販売対象・価格は未確定。100 JPYの「テスト専用商品（納品なし・実請求なし）」のみを作成する。
JPYはテスト用の仮定であり、実商品の価格や事業者登録国の確定を意味しない。
Managed PaymentsやStripe Tax、有料ホスティング等の契約・追加サービスは有効化していない。

## ローカル起動

Node.js 24以上とStripe CLIを使用。

```powershell
npm ci
stripe login
stripe whoami --format json
# testモードのサンドボックスを選択してから実行
npm run dev:stripe
```

CLIがPATHにない場合、`$env:STRIPE_CLI_PATH` に stripe.exe の絶対パスを指定する。
`http://127.0.0.1:4242/payments/test.html` を開く。
CLIのOAuth認証を使うdev起動では、アプリにAPIキーをコピーしない。
署名用秘密情報はlistener出力からメモリー内で受け取り、表示・ファイル保存しない。
CLIアダプターはローカル開発専用。ネットワーク公開や本番利用はしない。

APIキーを使うSDK経路は、必要最小限の権限を持つサンドボックス制限付きキーを推奨。
`STRIPE_SECRET_KEY` と `STRIPE_WEBHOOK_SECRET` をサーバープロセスの環境変数に設定して `npm start`。
別ターミナルで `stripe listen --forward-to http://127.0.0.1:4242/webhook` を実行し、その署名シークレットを使用する。
Checkoutの作成に必要な権限を与え、403の場合は要求ログを確認して必要な権限だけ追加する。
本番キーはサーバーの起動時に拒否する。`.env`、SQLite DB、node_modulesはGit管理外。
`.env.example` は空欄の変数名だけを含む。実キーをソース・Issue・PR・チャットに貼らない。

## 支払い状態と境界

- クライアントは商品IDとUUIDのみ送信。金額・通貨・戻り先URLはサーバーで固定。余分なフィールドを拒否。
- 同じ注文UUIDには同じStripe冪等キーを使い、同時実行をまとめる。新規セッション作成は1分5件まで。
- localhostのHostとOriginを確認し、127.0.0.1だけで待ち受ける。
- 生のリクエスト本文でStripe署名を検証する。署名不正・本番イベント・注文金額不一致を拒否。
- `checkout.session.completed` と `checkout.session.async_payment_succeeded` のpaidのみで完了にする。
- async_payment_failedとexpiredを処理。paidの注文を遅れて届いた失敗通知で巻き戻さない。
- SQLiteのトランザクション内でイベント重複排除と状態更新を行う。アプリ再起動後も注文を保持。
- 成功ページへのアクセスだけでは完了にしない。納品・メール送信などの副作用は実装しない。
- 静的ファイルを許可リストで配信し、DBや環境変数ファイルを配信しない。

## 検証方法

`npm test` で金額改ざん、クロスOrigin、同時再送、署名不正、遅延決済、重複通知、状態巻き戻し、秘密ファイルの配信拒否を検証。
ブラウザーではStripeのテストカード4242 4242 4242 4242、未来の有効期限、任意の3桁CVCを使用する。実カードを使用しない。
失敗カード4000 0000 0000 0002、キャンセル・期限切れ、通知遅延も検証する。
実測結果は `verification.md` に記録する。未実施の項目を成功扱いにしない。

コミット前には `git config core.hooksPath .githooks` を実行して同梱の秘密キー検出フックを有効化する。
フックはstagedファイルだけを検査し、疑わしい値は表示せずファイル名だけを報告する。

## 山本とのレビュー・本番前に決めること

対象商品・金額・通貨、サービス内容・納品方法、返品返金条件、事業者表示、税の扱いを決める。
本番バックエンド・認証・共有DB・監視・HTTPS・リスクイベント処理は別途設計が必要。
公開運用ではプラットフォームのシークレット保管機能に制限付きキーを置き、開発・CI・本番の環境を分離する。
このローカル専用実装をそのままインターネットへ公開しない。追加費用の契約は別途ユーザー判断が必要。

参考: https://docs.stripe.com/api/checkout/sessions/create 、https://docs.stripe.com/webhooks
