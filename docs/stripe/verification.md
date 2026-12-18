# Stripe サンドボックス検証結果

2026-12-01 JST。Stripe CLI 1.55.17 / tools 0.21.0 / Node.js 24.22.3 / Stripe Node SDK 23.2.0。

## 認証確認

CLI承認完了を確認。`whoami --format json` は authorized=true、mode=test。
対象はTUKIIAOIStudioサンドボックス。許可されたモードはtestのみ。

## 実際のCheckoutテスト

ローカルのテストページからStripeホスト型Checkoutへ遷移し、100 JPYのテスト商品名とサンドボックス表示を確認。
架空のテスト連絡先と公式テストカード4242を使用して成功を確認した。
戻り画面に「テスト決済完了：署名検証済みの通知を受信しました。納品はありません。」と表示された。
SQLite内の注文はpaid、処理済み通知は1件であった。
成功セッション: cs_test_a0HB4PFquAsuloFfq6QPOhVn8sQTLsTUEa7FcKapT3Tut1mLRVPk6aGOXW

別注文で拒否用公式テストカード末尾0002を使用し、Stripe上にカード拒否メッセージが表示された。
その後「戻る」を選ぶとローカルにキャンセル表示が出た。DBの状態はpendingのままでpaidになっていない。
カード拒否はCheckout内で再試行できるため、これを遅延決済のasync_payment_failed通知と混同しない。
失敗・キャンセル検証セッション: cs_test_a0TTvQe1SoWBvuiqCjBHAVRdQGfrH1iPA0k1bLTvFCv1Hx2ci00SF8igCe

## 自動検証

`node --test payments/*.test.mjs` で、キー・署名必須、金額改ざん拒否、Origin拒否、同時作成の冪等性、
動的決済手段、署名不正拒否、未払い通知で完了しないこと、金額不一致・本番イベント拒否、
遅延成功、通知の重複排除、paidを遅延失敗で巻き戻さないこと、遅延失敗処理、秘密ファイル配信拒否を確認。
DBを閉じて再オープンする永続化・通知重複排除テストも通過。最終結果は3テスト成功・失敗0。
制限環境ではlocalhost接続がEACCESで拒否されたため、接続許可付きの実行で検証した。

## 残る検証と制約

SDK経路を実際の制限付きAPIキーで呼ぶ検証、3DS、実際の遅延決済方法、期限切れイベントのStripe実配信、
スマートフォン実機での表示は未実施。遅延決済の状態処理は署名付きテストイベントで自動検証した。
Webhookを使った実商品の納品は未実装。100 JPYは本番価格ではない。
GitHub Actionsの結果は別途確認が必要。ローカル自動テストと同一のテストを実行する構成。
本番決済、有料契約、公開サイトの導線切り替えは行っていない。
認証・署名シークレットはGitHubへ保存しない。
