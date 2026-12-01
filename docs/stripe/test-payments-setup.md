# Stripe Payments テスト導入・共同開発記録

更新日: 2026-12-01 (JST)
共同開発: 月井蒼・山本
対象: https://tukii2aoi-rgb.github.io/portfolio/
作業ブランチ: stripe/test-payments-setup

## 目的と制約
既存 portfolio に Payments を導入し、まずテスト環境で実装・検証する。
追加費用が発生する契約はしない。秘密APIキーはGitHub、フロントエンド、ログに保存しない。
本番決済・有料ホスティング契約・既存の販売導線変更は未実施。

## 現状調査
GitHub main の index.html (blob SHA: 4829eb3cd062d5834281a702807b389df446ab97) を確認。
漫画・イラスト、電子出版、デジタル商品等の8分野を紹介する静的HTML。
タロット文章鑑定はココナラへの既存リンク（1テーマ1,000円）がある。
この価格をStripe用の商品価格として流用する承認は得ていない。
Stripeのコード・APIサーバーは index.html 内に存在しない。
リポジトリ全体の既存決済コード探索は未完了。
ローカル portfolio-site はGit作業ツリーではなく、GitHub main と内容が異なるため、上書きしない。

## 指定された導入手順と結果
1. npm install -g @stripe/cli: 成功。stripe version 1.55.17。
   npm 自体がPATHになく、既存の .tools/package/bin/npm-cli.js を node で実行。
   global prefix は作業領域内の .tools/stripe-cli、cache は .tools/npm-cache。
   制限環境のDNS解決失敗後、ネットワーク許可付きでインストール成功。
2. stripe agent setup: 実行済み。ただし自動設定は未完了。
   Cursor向け手動操作が案内された。
   stripe agent setup --client codex --yes: Codex CLI未検出。
   --status --json でも Codex plugin installed=false を確認。
   ドキュメント記載の --skills はこの実機バージョンでは unknown flag。
3. stripe_implementation_planner MCP: 未実行。
   現セッションにStripe MCPツールがなく、Stripeプラグインは未インストール。
   プランナーの出力を取得したと偽って代替計画を作成しない。
   指定順序を守り、決済実装・Stripe API呼出しはまだ開始していない。

## 再開手順
1. CodexアプリでStripeプラグインをインストールし、必要な接続を完了する。
2. Stripe MCPの stripe_implementation_planner に下記コンテキストを渡す。
3. リポジトリ全体を調査し、プランと既存実装を照合する。
4. テスト用キーを端末の環境変数またはGit管理外ファイルで設定する。
   チャットやIssueに秘密キーを貼らない。キー値を表示・記録しない。
   STRIPE_SECRET_KEY と署名検証用 STRIPE_WEBHOOK_SECRET をサーバー側のみに保持する。
5. プランに従いテスト専用の決済導線と必要なバックエンドを実装する。
   GitHub Pagesは静的配信のため秘密キーを実行できない。サーバーはまずローカルで検証し、有料契約はしない。
6. 成功・失敗・キャンセル、金額改ざん拒否、署名不正、Webhook再送の重複処理防止を検証する。
7. 実測した結果と残課題をこのブランチに追加し、山本とレビューする。

## プランナーへ渡すコンテキスト
Business URL: https://tukii2aoi-rgb.github.io/portfolio/
Products: Stripe Payments
Business: 月井蒼の個人クリエイターポートフォリオ。漫画・イラスト、電子出版、デジタル商品、
アプリ開発、SNS、AI・業務効率化、タロット、演劇を紹介。
Platform: GitHub Pages上の静的HTML。既存portfolioリポジトリを活用。
Requirements: テスト環境を先行。追加費用の契約なし。秘密APIキーをGitHubに保存しない。
山本との共同開発のためコード・検証記録をGitHubに残す。
Unknowns: Stripeで販売する対象、価格・通貨、納品方法、返金条件、テストアカウント・APIキー。
既存の外部販売導線をStripeへ移行するとは決めていない。
Output requested: この条件に合う推奨構成、実装手順、セキュリティ、Webhook・注文状態、
テスト項目、既存実装との照合項目。未確定事項は仮定として明示。

## 検証状況
- CLI起動: 成功
- エージェント自動設定: 未完了
- プランナー: 未実行
- Stripeテスト決済: 未実施
- 本番決済・契約: 未実施
- GitHubへ書き込むこの記録に秘密キー値は含まれない

## 参考
- https://docs.stripe.com/agents
- https://docs.stripe.com/cli
- https://docs.stripe.com/cli/agent/setup
