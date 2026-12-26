# analytics — GA4 / Search Console 自動取得

Google 公式の無料API（GA4 Data API・Search Console API）を直接呼び出し、
`analytics/data/` に CSV と分析レポート（`report.md`）を保存する。依存パッケージなし（Node 18 以上）。

```bash
cd ~/Desktop/Chart-Tool
node analytics/fetch-reports.mjs            # 直近28日
node analytics/fetch-reports.mjs --days 7   # 直近7日
```

- `analytics/data/latest/report.md` … ツール別ファネル・判断ラインとの照合・伸びしろクエリなど
- `analytics/data/latest/*.csv` … 生データ（ga4_* / gsc_*）
- `analytics/data/YYYY-MM-DD/` … 実行日ごとのスナップショット

`analytics/` はデプロイ対象外（.assetsignore / build.js で除外）、`analytics/data/` は git 管理外。ログイン情報・クライアントJSONはリポジトリ外の `~/.config/graphrace-studio/` に置く。

---

## 初回セットアップ（10分・すべて無料）

自分の Google アカウントで1回ログインして許可する方式（OAuth）。
GA4・Search Console を普段見ているアカウントでログインすれば、権限の追加は不要。
同じログインで WordPress ブログ側のデータも取れる。

> サービスアカウントの鍵は、組織ポリシー（iam.disableServiceAccountKeyCreation）で作成が禁止されているため使わない。

### 1. Google Cloud の準備（プロジェクト `graphrace-analytics`）

1. 次の3つの API を有効にする（各リンクで「有効にする」）
   - https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com
   - https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com
   - https://console.cloud.google.com/apis/library/searchconsole.googleapis.com
2. OAuth 同意画面を作る: https://console.cloud.google.com/auth/overview
   - 「開始」→ アプリ名 `analytics-reporter`、サポートメールは自分 → 対象「**外部**」→ 連絡先メール → 作成
3. **アプリを公開する**: https://console.cloud.google.com/auth/audience
   - 「アプリを公開」→ 確認。「テスト」のままだとログインが7日で切れるため
   - （審査は不要。自分しか使わないので「未確認のアプリ」の警告が出るだけ）
4. OAuth クライアントを作る: https://console.cloud.google.com/auth/clients/create
   - アプリケーションの種類「**デスクトップ アプリ**」、名前 `analytics-reporter` → 作成
   - 表示されたダイアログの「JSON をダウンロード」
5. ダウンロードした JSON を所定の場所に置く（ターミナル）

```bash
mkdir -p ~/.config/graphrace-studio
mv ~/Downloads/client_secret_*.json ~/.config/graphrace-studio/oauth-client.json
chmod 600 ~/.config/graphrace-studio/oauth-client.json
```

### 2. ログイン（初回だけ）

```bash
cd ~/Desktop/Chart-Tool
node analytics/fetch-reports.mjs --login
```

ブラウザが開くので、GA4 を管理している Google アカウントを選ぶ。
「Google はこのアプリを確認していません」と出たら「詳細」→「analytics-reporter（安全ではないページ）に移動」→
アクセス項目にすべてチェックして「続行」。ログイン情報は `~/.config/graphrace-studio/token.json` に保存される。

### 3. 接続確認とカスタムディメンション登録（初回だけ）

```bash
node analytics/fetch-reports.mjs --check              # プロパティとサイトが自動検出されればOK
node analytics/fetch-reports.mjs --setup-dimensions   # ボタンIDなどを GA4 の集計軸に登録
```

カスタムディメンションは登録した時点以降のデータにだけ効く（過去分には付かない）。反映まで最大24〜48時間。

ユーザー単位の `plan_tier`（free / pass7 / monthly / yearly / expired。`shared/analytics.js` が user property として送る）は USER スコープで登録される。イベント単位の上限（50）には数えない。GA4 の探索・API では `customUser:plan_tier`。

---

## 計測しているイベント（shared/analytics.js）

| イベント | いつ送られるか |
|---|---|
| tool_open | ツール画面（/app/・単体ツールページ）を開いた |
| tool_engaged | ツール画面で最初に操作した（1表示につき1回） |
| tool_link_click | LP・ブログ・トップからツールへのリンクを押した |
| ai_guide_copy | 使い方ガイドの「AIに聞く」でコピーした（`file_kind`=AI資料のID、`via`=`text`／`url`。`page_type` は `guide`） |
| preview_start | 再生プレビュー／レース開始 |
| export_start | 書き出し・録画ボタン |
| export_complete | 動画・画像ファイルが実際に保存された |
| file_save / data_download | CSV・Excel・バックアップの保存 |
| file_import | CSV・Excel・画像の読み込み（AIの返事の貼り付けは via=ai_paste） |
| ai_helper_open | 「AIでデータを作る」を開いた（via=tool：データ欄「AIで作る」タブのボタン／file_tab：データ欄「ファイル」タブ下の「AIでデータを作る」／lp：LPの「AIで作る」リンク＝?ai=1／skill：スキルを入れたAIが案内したリンク＝?ai=1&ref=skill）。スキルのダウンロードは file_save（file_ext=zip・md） |
| ai_prompt_copy | AIへの頼む文をコピーした（via は同上） |
| project_save / project_backup / project_import | 保存・バックアップ |
| share_link_copy / share_link_open / share_link_error | 共有リンク（グラフ3ツール）。copy＝「共有リンクをコピー」ボタン。open＝リンクを開いた結果（share_result=loaded / loaded_ai＝AI が作った #p= のリンク / loaded_text＝#t= の軽い形 / cancelled / redirect）。error＝作れない・開けない（share_result=broken / too_large / invalid / newer / unsupported / expired / too_large_create / create_failed）。リンクの中身は送らない。`#` 以降は page_location にも入れない（各ツール画面の gtag config で page_location を固定） |
| stock_fetch | 株価レースで株価を取得 |
| tool_ui_click | 上記以外のツール内ボタン（button_id / button_label 付き） |
| js_error | サイトのスクリプトエラー（1表示3件まで） |
| upgrade_click | 有料機能（透かしなし・MP4）を選んで購入案内が出た（有料化スイッチ ON のときだけ） plan_feature 付き |
| upsell_view | 書き出し画面の見本が「透かしあり・なし」の2枚で出た（グラフ3ツールの無料の人。upgrade_from=export_dialog）／透かし入りで保存した完了画面の小さなリンクが出た（全ツール。upgrade_from=export_done。押すと upgrade_click）。2026-12-26 から |
| checkout_start | 価格ページ（/pricing, /en/pricing）の購入ボタンを押して Stripe の決済画面へ移った。plan（pass7 / monthly / yearly）付き |
| checkout_open | 決済画面を開けた（購入案内は別タブ、価格ページは同じタブ）。plan 付き。購入案内では plan_feature / upgrade_from も付く |
| checkout_error | 決済画面を開けなかった。error_message = popup_blocked（別タブを止められた。このあとリンクから開けたら checkout_open も出る）/ tab_closed / network / http_502 など / bad_response |
| upgrade_dismiss | 購入案内を何も選ばずに閉じた。via = close_button / backdrop。plan_feature（止まった機能）付き。先に購入ボタンを押していれば plan も付く。「有料機能を外して書き出す」や、購入・キーで有効になったときは出ない |
| purchase_complete | 購入完了ページ（/thanks, /en/thanks）にキーが表示された。plan 付き。同じ購入のリロードでは1回だけ |
| license_activate | ライセンスキーの確認（license_result = ok / invalid / error） |
| survey_view | 有料化アンケートを表示した（回答率の分母） |
| survey_submit | アンケートに回答（use_case / wanted_features / no_buy_reason / audience_size / survey_comment） |
| survey_dismiss | アンケートをスキップした |
| lineup_program / lineup_ticker / lineup_parade | 格付けダービー（イベントモード）でレース前の出走表を表示した（番組表／中継テロップ／1頭ずつ紹介）。見せ方はイベント名で分ける |

バーチャート・線グラフの動画書き出し（`shared/video-export.js`）では、ダイアログの「書き出す」で
`export_start` に `export_format`（webm/mp4）・`watermark`（on/off）・`export_scale`・`export_fps` が付く。
有料化スイッチ（`shared/export-plan.js` の `paywallEnabled`）が OFF の間は、`watermark=off` と
`export_format=mp4` の件数が「有料でも欲しい人」の目安になる。

今後「透かしなしで書き出す」ボタンなどを足すときは、HTML に `data-track` を付けるだけで計測される:

```html
<button data-track="upgrade_click" data-track-plan="lifetime">透かしなしで書き出す</button>
```

JS から送る場合は `window.grsTrack('survey_submit', { price: '1980' })`。

本番（graphrace-studio.com）以外では送信されず、ブラウザのコンソールに `[grs-analytics]` として出るだけ。
本番で GA4 の DebugView に流して確認したいときは、URL に `?grs_debug=1` を付けて開く（`?grs_debug=0` で解除）。

## 設定を固定したいとき

自動検出がうまくいかない場合は `analytics/config.json` を作る:

```json
{ "propertyId": "123456789", "siteUrl": "sc-domain:graphrace-studio.com" }
```
