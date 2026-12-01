# Stripe 導入前リポジトリ確認

確認日: 2026-12-01（JST）
対象ブランチ: stripe/test-payments-setup
基準コミット: 07a90d4ebbb60954b525f9d50c42d38c8893a3c2

Git clone で作業ブランチを取得し、git ls-files で全追跡ファイルを確認した。ファイルは index.html、.nojekyll、画像3点、先行の導入記録のみ。package.json、決済バックエンド、Stripe SDK、Webhook処理は存在しない。既存Stripe実装の改善レビューではなく新規導入となる。

Stripe agent スキルはCodexに追加された。現チャットのMCPツール一覧にはStripeツールがまだ現れないため、公式スキルの代替経路であるCLIプランナーを準備した。Stripe CLI 1.55.17 に tools プラグイン 0.21.0 を導入し、stripe tools plan --help で draft → decision leaves → accept のフローを確認済み。

事業URL、静的GitHub Pages、Payments、テスト先行、有料契約なし、秘密キーGitHub保存禁止、山本との共同開発という条件をCLIプランナーへ渡したが、API keys未設定のため計画は生成されなかった。CLI認証を再試行中。承認完了はwhoamiの結果で判定し、ブラウザーの表示だけでは完了扱いにしない。認証用URL・コード・APIキーはこの記録に保存しない。

現時点でプランナーのdraft生成・accept、決済コード実装、Stripe実決済テストは未完了。指定手順を維持し、認証が完了してから計画を確定する。テストの販売対象・価格は未確定のため、既存ココナラ価格を転用しない。
