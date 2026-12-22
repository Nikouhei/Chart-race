---
id: chart-race-ai-link
title: AI が作る共有リンク（バー・線・円グラフレース）
bundles: [chart-race]
version: 2026-12-22
draft: false
watch:
  - shared/share-link.js
---

### AI が共有リンクを作る（バー・線・円グラフレース）
データと設定を入れた「開くだけのリンク」を、AI が会話の中で作ってユーザーに渡せます。開いた人の画面には同じグラフが再現され、書き出し（MP4・GIF）はその人がブラウザで行います。サーバーには何も送られず、保存もされません（内容はリンクの `#` 以降に入り、`#` 以降はサーバーへ送られません）。無料です。

#### 作る前の約束（必ず守る）
- 数値は出典のあるデータを使う。推測値は `出典` の欄に「AIによる推測値（公式データではありません）」と書く。出典と数値を確かめるようユーザーに伝える（リンクを開くと、画面にも同じ注意が出ます）
- レースになるデータにする。毎期間に複数の項目が競っていること（1項目だけの推移は不可）
- 画像は、使ってよいものだけ（国旗は `https://flagcdn.com/w320/<小文字の国コード>.png`）。分からない画像 URL は空欄にする
- 背景画像・ロゴ・アップロードした画像・自分の音楽・ライセンスキーはリンクに入らない
- 作った後に、いまの日付とリンクの 30 日の期限（下記）を伝える

#### 形式A：`#p=`（コードを動かせる AI 向け。全設定を渡せる）
リンクの形: `{{SITE}}/<tool>/app/#p=1.<base64url(zlib(JSON))>`（英語表示にするなら `/app/?lang=en#p=1.…`）
- `<tool>`: `bar-chart-race`（バー）／ `regular-chart`（線）／ `pie-chart-race`（円）
- 圧縮は zlib 形式（Python の `zlib.compress`、Node の `zlib.deflateSync`）。base64url はパディング（`=`）なし
- リンク全体は 8,000 字以内を目安にする（長いとチャットやメッセージアプリで途中で切れる）。目安は 20 項目 × 20 期間まで。60,000 字を超えるものは開けない。展開後 1MB・2,000 行・400 列・10 万セルまで
- 壊れたリンク（途中で切れた・書き換わった）は画面に「リンクが壊れています」と出る

JSON の形（最小）:
```json
{"version":1,"tool":"bar-chart-race","src":"ai","name":"主要国のGDP","exp":1790000000,
 "data":{"columns":["A","B","C","D","E"],
  "rows":[{"A":"項目名","B":"画像URL","C":"2000","D":"2001","E":"2002"},
          {"A":"日本","B":"https://flagcdn.com/w320/jp.png","C":"4968","D":"4374","E":"4182"}]},
 "settings":{"titleInput":"主要国のGDP","sourceInput":"出典: 世界銀行","valueSuffix":" 億ドル","aspectRatioPreset":"16:9"}}
```
- `data.columns` は列の名前で、`A,B,C,…,Z,AA,…` と付ける。`rows` の**最初の1行が見出し**（期間の見出しは `2000` のような数字だけ。年は文字列）。値はすべて文字列にし、不明は空文字 `""`
- 列の並び: 項目名 →（カテゴリ）→ 画像URL → 期間…。カテゴリ列を使うときは見出し B を `カテゴリ` にし、`settings` に `"useCategoryColumn":true` を入れる。画像列は初期値で使う設定。画像列を使わない（期間の列が B から始まる）ときは `"useImageColumn":false`。この2つを書き間違えると、期間の列が飛ぶ
- `version`: 1 固定。`exp`: 期限（作った時刻＋30日の UNIX 秒）。時計が分からなければ省略してよい（期限なしで開く）。`src`: `"ai"`（利用の集計に使う。入れてください）。`name`: 保存データの名前（80字まで）
- `settings`: 下の表のキーだけを書く。**書かなかった設定は初期値**になる。値の型は、チェックボックスは `true/false`、数値は数値、色は `"#rrggbb"`（小文字7桁）、選択肢は表の値の文字列そのまま。範囲外や選択肢にない値は、その項目が空になるので使わない
- `aspectRatioPreset`（`16:9 9:16 1:1 4:5 3:4 4:3`）だけ書けば、キャンバスの大きさと文字の大きさはその縦横比の初期値になる（`canvasWidth` などは書かない）。幅と高さの数値は指定できない
- settings の外に置けるキー: `customBarColors`（`{"項目名":"#ff0000"}` 項目ごとの色。`barColorMode` を `custom` にすると使う）、`customCategoryColors`（`{"カテゴリ名":"#00aa00"}`。`barColorMode` が `category` のとき）、`telops`（バーのみ。期間に一言を出す。`[{"from":"2001","fromIndex":1,"to":"2002","toIndex":2,"text":"ここで逆転"}]`。`from`/`to` は期間の見出し、`fromIndex`/`toIndex` は期間の番号（0 から）、`text` は60字まで）

スクリプト（Python。CSV の文字列と設定から、リンクを返す）:
```python
import base64, csv, io, json, re, time, zlib
def make_link(csv_text, tool, settings, name="", lang=""):
    table = [r for r in csv.reader(io.StringIO(csv_text)) if any(c.strip() for c in r)]
    cols = []
    for i in range(max(map(len, table))):          # A, B, ... Z, AA
        n, s = i + 1, ""
        while n:
            n, r = divmod(n - 1, 26); s = chr(65 + r) + s
        cols.append(s)
    rows = [{c: (r[i].strip() if i < len(r) else "") for i, c in enumerate(cols)} for r in table]
    head = table[0]
    cat = bool(re.fullmatch(r"(?i)category|カテゴリ|カテゴリー", head[1].strip()))
    img = not re.match(r"\s*\d", head[2 if cat else 1])      # 画像列があるか（期間の見出しは数字で始まる）
    st = {"useCategoryColumn": cat, "useImageColumn": img}
    if cat: st.update({"barColorMode": "category", "showCategoryLegend": True})
    st.update(settings)
    obj = {"version": 1, "tool": tool, "src": "ai", "name": name or st.get("titleInput", ""),
           "exp": int(time.time()) + 30 * 86400, "data": {"columns": cols, "rows": rows}, "settings": st}
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    token = base64.urlsafe_b64encode(zlib.compress(raw, 9)).rstrip(b"=").decode()
    return "https://graphrace-studio.com/%s/app/%s#p=1.%s" % (tool, "?lang=en" if lang == "en" else "", token)
```
スクリプト（Node。`telops` などを足すときは `obj` に直接足す）:
```js
import zlib from 'node:zlib';
export function makeLink(csvText, tool, settings = {}, name = '', lang = '') {
  const table = []; let row = [], cell = '', q = false;          // CSV を読む（"..." と "" に対応）
  for (let i = 0; i < csvText.length; i++) {
    const c = csvText[i];
    if (q) { if (c === '"' && csvText[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && csvText[i + 1] === '\n') i++; row.push(cell); cell = ''; table.push(row); row = []; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); table.push(row); }
  const data = table.map(r => r.map(c => c.trim())).filter(r => r.some(c => c));
  const colName = i => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const cols = Array.from({ length: Math.max(...data.map(r => r.length)) }, (_, i) => colName(i));
  const rows = data.map(r => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? ''])));
  const cat = /^(category|カテゴリ|カテゴリー)$/i.test(data[0][1]);
  const img = !/^\s*\d/.test(data[0][cat ? 2 : 1]);
  const st = { useCategoryColumn: cat, useImageColumn: img, ...(cat ? { barColorMode: 'category', showCategoryLegend: true } : {}), ...settings };
  const obj = { version: 1, tool, src: 'ai', name: name || st.titleInput || '', exp: Math.floor(Date.now() / 1000) + 30 * 86400, data: { columns: cols, rows }, settings: st };
  const token = zlib.deflateSync(Buffer.from(JSON.stringify(obj), 'utf8'), { level: 9 }).toString('base64url');
  return `https://graphrace-studio.com/${tool}/app/${lang === 'en' ? '?lang=en' : ''}#p=1.${token}`;
}
```
CSV の形は `項目名,[カテゴリ,]画像URL,2000,2001,…`（見出しの行つき）。Claude のスキル（{{SITE}}/ai/graphrace-studio-data.zip）には、コマンドで使えるスクリプト（`make_link.py` / `make_link.mjs`）が入っています。

**8,000 字を超えるときは、HTML のページで渡す**: チャットはリンクを途中で切ることがあるので、長いリンクは文字で貼らず、「開く」ボタンつきの 1 枚の HTML ファイルにして渡す。スクリプトに `--html page.html` を付けると作れる（上のスクリプトを使うときは、`url` を `<a href="（url）">GraphRace Studio で開く</a>` にした HTML ファイルを書けばよい。URL は HTML のエスケープをする）。ファイルをダウンロードさせるか、HTML/アーティファクトとして見せ、念のため同じリンクを返事にも書く。HTML でも 60,000 字を超えると開けない

#### 形式B：`#t=`（コードを動かせない AI 向け。主な設定だけ）
リンクの形: `{{SITE}}/<tool>/app/#t=<行>&title=…&source=…&unit=…&ratio=16:9&palette=vivid&top=10`
- `<行>`: CSV の行を `%0A` でつなぎ（`~` でも読めるが、チャットの表示で取り消し線に化けることがあるので `%0A` を勧める）、セルを `,` でつなぐ。各セルは URL エンコード（`encodeURIComponent`。空白は `%20`、カンマは `%2C`、`&` は `%26`、`~` は `%7E`、`#` は `%23`）。日本語はそのまま書いてもよい。1行目が見出し
- 列の並びは形式Aの CSV と同じ（`項目名,[カテゴリ,]画像URL,2000,2001,…`）。カテゴリ列・画像列は中身から見分ける
- 使えるパラメータ: `title`（タイトル）・`source`（出典）・`unit`（数字の後ろの単位。例 `%20億ドル`）・`prefix`（数字の前）・`ratio`（縦横比）・`palette`（`standard light dark vivid pastel earth ocean sunset forest mono`）・`top`（表示する項目数）・`decimals`（小数の桁 0〜8）・`name`・`tool`（`bar`/`line`/`pie`）。ほかの設定は初期値
- 例: `{{SITE}}/bar-chart-race/app/#t=項目名,画像URL,2000,2001%0A日本,,100,120%0A米国,,200,230&title=GDP&unit=%20億ドル&ratio=16:9`
- 注意: 期限は付かない。長いデータは URL が切れやすい（目安: 15 項目 × 15 期間まで）。リンクは **コードブロックの中に URL だけを1行で**書く（途中で改行しない・`…` で省略しない・`[文字](URL)` にしない）。長い URL をチャットが無効扱いにする・途中で切る・Markdown で壊すのを避けられ、コピーボタンも使える。作れないとき（15項目×15期間より大きいなど）は、「リンクは作りませんでした（理由：…）」と1行書いて CSV を返す。リンクが無効と表示されたら、CSV を画面の「AIでデータを作る」の3の欄に貼ってもらう。細かい色・テロップなどが要るときは形式Aを使う

#### 主な設定キー（形式Aの `settings`）
共通（3ツール）:
- `titleInput` タイトル／`sourceInput` 出典／`titleSize` 0.5〜10（初期 5）／`titleColor`／`sourceSize` 0.5〜10／`sourceColor`
- `valueSuffix` 数字の後ろ（例 `" 億ドル"`）／`valuePrefix` 前（例 `"$"`）／`decimalPlaces` 0〜8／`negativeStyle` `minus` `parentheses`
- `aspectRatioPreset` 縦横比（初期 `9:16`）／`layoutBackgroundColor` 背景色（初期 `#ffffff`）／`layoutTextColor` 文字色／`mainFont`（下）
- `barColorMode`: `pattern`（色の組み合わせ）`single`（単色。円グラフはなし）`custom` `category`／`barColorPalette`: `standard light dark vivid pastel earth ocean sunset forest mono`／`singleBarColor`
- `showCategoryLegend` カテゴリ凡例／`categoryLegendPosition` `top-right top-left bottom-right bottom-left`
- `playbackLengthMode`: `auto`（1期間 1.2秒）`15` `30` `60` `custom`（`playbackCustomSeconds` 3〜3600）
- `showTimeCounter` 年の表示／`showTotalCounter` 合計値（バー・線）／`labelFontSize` 項目名の文字（px）／`showNameLabels` `showValueLabels` `labelBold`
- バーだけ: `barOrientation` `horizontal`（横棒・初期）`vertical`（縦棒レース。10本前後か `16:9` が読みやすい）
`mainFont`（値は文字列そのまま）: 初期 `"'Helvetica Neue', Arial, sans-serif"`、日本語向け `"'Noto Sans JP', sans-serif"` `"'M PLUS Rounded 1c', sans-serif"` `"'Zen Kaku Gothic New', sans-serif"` `"'BIZ UDPGothic', sans-serif"` `"'Noto Serif JP', serif"`、英字 `"Montserrat, sans-serif"` `"Poppins, sans-serif"` `"Georgia, serif"`。`'Dela Gothic One'` `'Yusei Magic'` `'DotGothic16'` `'Yuji Syuku'` `'Bebas Neue'` `Pacifico` `'Press Start 2P'` `Lobster` は有料のフォント（プレビューは無料。書き出しは有料プラン）。頼まれない限り使わない

バーチャートレース（`bar-chart-race`）:
- `topN` 表示する本数（1〜、初期 10）／`sortMode` `desc asc data`／`chartStyle` `score`（数値を見せる）`ranking`（順位）／`barSpacing` 0〜80／`barCornerRadius` 0〜100／`imageShape` `rectangle circle`／`imageSizing` `fill fit stretch`
- `overtakeSpeed` 100〜1200（小さいほど速く入れ替わる）／`axisScaleMode` `dynamic fixed`（`fixed` は `axisFixedMax` に最大値）／`emptyCellMode` `skip connect`（空欄の年を出さない／つなぐ）
- `telopPosition` `top bottom`／`telopSize` 1.5〜10／`telopColor`／`bgmTrack`（BGM。一部は有料。頼まれない限り入れない）

線グラフレース（`regular-chart`）:
- `lineCount` 表示する線の数（初期 10）／`lineWidth` 0.5〜40／`lineCurve` `straight curved`／`lineDash` `solid dashed dotted`／`showPointMarkers` `lineGlow`／`lineRaceXMode` `full`（全期間を固定）`grow`（軸も伸びる）
- `seriesLabelMode` / `valueLabelMode` `label legend both none`／`legendPosition` `top bottom`／`showEndLabel`／`axisScaleMode` `dynamic fixed`

円グラフレース（`pie-chart-race`）:
- `pieType` `pie donut`（初期 `donut`）／`donutHoleRatio` 10〜90／`pieMaxItems` 表示する項目数（残りは「その他」。初期 8。`pieGroupOthers` `pieOthersLabel`）／`pieOrder` `data`（固定）`desc`（入れ替わる）
- `pieValueDisplay` `percent value both`／`pieLabelPosition` `inside outside`／`pieShowLegend` `pieLegendPosition` `auto bottom right`／`pieTimePosition` `center corner none`／`pieShowTotal`

#### リンクを開いたときの動き・できないこと
- 編集中のデータがあれば「置き換えますか」の確認が出ます。書かれていない設定は初期値になります
- 作った後にリンクの中身は変わりません。直すときは新しいリンクを作ります
- 他人の作ったリンクの中身は洗浄してから読みます。`javascript:` などの URL は空にされ、画像は読み込むだけです
- 書き出し（MP4 など）・有料機能（透かしなし・高画質など）は、リンクを開いた人の環境で、そのツールの通常の手順で行います。リンクにライセンスキーは入りません
