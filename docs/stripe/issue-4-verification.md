# Issue #4 検証記録

2026-12-01 JST。テスト環境のみ。

## 自動テスト

Node.js 24.22.3 / Stripe SDK 23.2.0。`node --test payments/*.test.mjs`：6件成功、失敗0。
従来の3件に、利用権の所有者照合・不正署名・未払い・価格改ざん・重複通知・部分返金・返金後の遅延成功、
返金先着とDB再開、提供データ未準備でCheckoutを拒否するテストを追加。

## Stripeサンドボックスとブラウザー

TUKIIAOIStudioサンドボックス、testモードのみをCLI whoamiで確認。
1. 未払いで `/library/iq-boost` を直接開くと403「Paid access required」。
2. 販売準備ページの条件確認後、980 JPYのテストCheckoutを作成。
3. 公式テストカード4242と架空のテスト連絡先で支払い成功。
4. 署名検証済み通知で利用権がactiveとなり、同じブラウザーに利用開始リンクが表示された。
5. リンクから既存IQ Boost Prototype 05を起動。「今日のチャレンジ」で1/10問の表示を確認。
6. その支払いのみをサンドボックスで980 JPY全額返金。Stripe返金ステータスsucceeded。
7. 本物の署名付きcharge.refunded通知で利用権revoked。利用ページ再読込は403、販売ページに「返金を確認したため利用権を停止しました。」と表示。

セッション: cs_test_a08jkDjDWrZFVJIi2GhoferkY1hjcQHMOwJxbOlLie7H75LpFl5fYUQaKQ
返金: re_3UhiDA0JHu5LqlTR0VjQFcmK
これらはテストの参照IDであり、秘密キー・Cookie値・署名値は記録しない。

## 表示検証

デスクトップブラウザーで販売条件・利用権状態・提供アプリを確認。
390×844px相当でも目視確認。documentElement.scrollWidth=375、innerWidth=390で横はみ出しなし。
実機スマートフォンの確認ではなくブラウザーの幅変更による確認。実機・3DS・実遅延決済は未実施。
決済後すでに表示済みのHTMLは返金によって回収できないことを販売準備ページにも明示。

## データと公開範囲

既存iq-boostのソースを変更していない。提供HTML・注文DBは `.local/` にのみ保持し、Git管理外。
本番キーは扱わず、CLI OAuthとテスト環境を使用。公開portfolioトップ・KDP導線を変更していない。
新規ホスティング契約・本番課金・公開切替は未実施。
CIとレビュー結果はPRの実際のチェック結果を参照。
