# 月井蒼 Portfolio

公開サイト: https://tukii2aoi-rgb.github.io/portfolio/

既存の静的ページと画像をそのまま使い、Stripeサンドボックス専用のローカル決済サーバーを追加しています。

```sh
npm ci
stripe login
npm run dev:stripe
```

テストページ: http://127.0.0.1:4242/payments/test.html

Node.js 24以上が必要です。Stripe CLIをサンドボックスのtestモードで認証してから起動してください。
CLIがPATHにない場合は `STRIPE_CLI_PATH` に実行ファイルの絶対パスを設定します。

- [実装計画・起動方法・秘密キーの管理](docs/stripe/implementation.md)
- [サンドボックスでの検証結果と未検証項目](docs/stripe/verification.md)
- [Issue #4：初回販売条件・費用・本番前の残課題](docs/stripe/first-sale-readiness.md)
- [Issue #4：利用権と返金の実測結果](docs/stripe/issue-4-verification.md)

IQ Boostの提供検証は、認可済みのWeb版を `node payments/stage-iq.mjs <index.htmlのパス>` でローカルに準備してから再起動し、
`http://127.0.0.1:4242/sales/iq-boost.html` を開きます。アプリ原本はGit管理外に置きます。

山本との共同開発では `stripe/test-payments-setup` ブランチでレビューします。
テストには実カードを使わず、秘密キーをGitHubやチャットに貼らないでください。

`npm test` で自動検証します。`git config core.hooksPath .githooks` でコミット前の秘密キー検出を有効にできます。
