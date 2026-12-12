# Stripe 決済＋ライセンスキー 実装ブリーフ（2026-11-14）

出典: プロジェクト資料 roadmap-i18n-stripe.md / stripe-sandbox-setup.md から実装に必要な部分だけ抜粋。
※ APIキー・whsec_ はこのファイルに書かない（.dev.vars と Cloudflare secret のみ）。

## 1. 決済方針
- Stripe Managed Payments（Stripe が販売者=MoR）。Stripe-hosted Checkout（リダイレクト）のみ。独自ドメイン不可
- 7日パス = `mode=payment` / 月額・年額 = `mode=subscription`。どちらも `managed_payments[enabled]=true`
- フラット料金、トライアルなし、失敗時の回収は Smart Retries
- Customer Portal は作らない（解約・支払い方法変更は Managed Payments では Link（link.com）側）
- 支払い方法は Stripe が自動決定。お客さんの名前・請求先住所は必須
- 通貨: 日本語ページ=JPY、英語ページ=USD（同じ price に両方登録済み）
- Stripe API バージョンは 2025-03-31.basil 以降

## 2. サンドボックス作成済みリソース（テストモード）
| プラン | product | price | lookup_key | JPY | USD |
|---|---|---|---|---|---|
| 7日パス（1回払い・自動更新なし） | prod_Vcs44UM5AbPsmd | price_1UbcKYImloi9DwhOOOsSSbJ7 | grs_pass7 | 980 | 5.99 |
| 月額 | prod_Vcs4jk6J6LSmId | price_1UbcKZImloi9DwhO5z5pp60Z | grs_monthly | 1,580 | 12.99 |
| 年額 | prod_Vcs4RoNjXgkbLt | price_1UbcKaImloi9DwhOJHFxS2D6 | grs_yearly | 3,480 | 29.99 |
- tax_code `txcd_10103000`、tax_behavior inclusive（JPY・USD とも）
- **価格IDはコードに直書きせず、lookup_key から取得する**（本番は別IDになるため）
- 検証済み: payment/subscription とも managed_payments 付きセッション作成OK、currency=usd もOK

## 3. ライセンスキー設計（自前発行）
流れ: Stripe webhook → Cloudflare Functions でキー生成（例 `GRS-XXXX-XXXX-XXXX`）→ D1 に保存 → 購入完了ページ＋メール（Resend）で渡す
- D1 項目: key, email, plan, status, expires_at, subscription_id, customer_id, session_id（＋作成日時）
- ツール側: キー入力 → `/api/license` で D1 照会 → 有効なら有料機能を解放。数日ごとに再確認
- 端末数の制限は当面なし
- 簡単な管理画面（メールでキー検索・再送・無効化）。返金時の手動停止用
- 秘密の鍵（Stripe・Resend）は Cloudflare の設定に直接登録（チャットに貼らない）

## 4. Webhook の処理
- `checkout.session.completed` / `checkout.session.async_payment_succeeded`: キー発行＋メール送信。7日パスは支払い完了時に「7日後」を期限にする
- `checkout.session.async_payment_failed`: キー発行しない
- `invoice.paid`（サブスク更新）: 有効期限を現在の期間の終わりまで延ばす
- `invoice.payment_failed`: 猶予期間のあと失効
- `customer.subscription.deleted`: 期限（または猶予）で失効
- `customer.subscription.updated`: 期間・状態の同期
- `charge.refunded`: **そのキーを自動で即停止**（Stripe が独自判断で返金する場合があるため、手動停止だけに頼らない。購入から60日以内の返金あり）
- 署名検証必須、イベントIDで冪等化（二重発行防止）。success_url だけで発行しない

## 5. 既存コードとの接点（Chart-Tool、preview ブランチの作業ツリー・未コミット）
- `shared/export-plan.js`: `GRSPlan.gate(機能の配列)` / `lockedOf`、購入案内（機能の一覧・プランを見る・有料機能を外して書き出す・ライセンスキー入力）、`export_blocked` 計測、機能キー（hd_max / no_watermark / transparent_export / rounded_bar / image_right / derby_fanfare）、価格ページURL（言語別）
- `shared/video-export.js`: 書き出し押下時に判定
- `paywallEnabled=false` の間は誰でも使える。**実装中は false のまま**。切り替えは販売開始時
- 有料機能の判定は「書き出しを押したとき」にまとめて判定（購入案内は1回）

## 6. 計測（GA4）
- 実装済み: `export_blocked`（機能名は `plan_feature` にカンマ区切り）、購入手続きのプランは `plan`
- 追加する: 購入手続き開始・購入完了のイベント（登録済みディメンションを使い、新しい枠を増やさない）

## 7. 未確認（本番前に確認）
- Stripe Billing の追加手数料（約0.7%）
- 決済画面でのクーポン適用（`allow_promotion_codes=true` はセッション作成のみ確認）
- Managed Payments での返金・解約時の Webhook 挙動
- Adaptive Pricing 有効時に手動 USD 金額が優先されること

## 8. このあとの作業（別セッション推奨）
価格ページ（/pricing, /en/pricing）、特商法・返金ポリシー・利用規約、FAQ（自動更新・解約・更新日・カード明細は `LINK.COM*`、領収書は Link から届く）、テスト購入→本番少額購入→日英同時に有料化

## 9. 制約
- git commit / push はユーザーの指示があるまでしない
- ファイルは丸ごと読む前に grep。変更は差分だけ見せる。広い調査はサブエージェントに任せ要約だけ持ち帰る
