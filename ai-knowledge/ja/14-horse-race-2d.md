---
id: horse-race-2d
title: 格付けダービー 2D（競馬風）だけの機能
bundles: [horse-race-2d]
version: 2026-12-23
draft: false
watch:
  - src/derby-tool/tool.html
  - src/derby-tool/config.js
  - src/derby-tool/ui/entries.js
  - src/derby-tool/ui/draw-state.js
  - src/derby-tool/ui/order.js
  - src/derby-tool/ui/coat.js
  - src/derby-tool/ui/settings-store.js
  - src/derby-tool/draw/canvas.js
  - src/derby-tool/draw/runners.js
  - src/derby-tool/race/pace-curves.js
  - src/derby-tool/race/sim.js
  - src/derby-tool/ui/race-engine.js
  - src/derby-tool/draw/scene.js
  - src/derby-tool/ui/theme-cards.js
  - src/derby-tool/draw/themes.js
  - src/derby-tool/audio/settings.js
  - src/derby-tool/draw/intro-card.js
  - src/derby-tool/audio/sound.js
  - src/derby-tool/ui/playback.js
  - src/derby-tool/ui/real3d-bridge.js
  - src/derby-tool/ui/panel.js
  - src/derby-tool/ui/announce.js
  - src/derby-tool/ui/roster.js
  - src/derby-tool/ui/prize.js
  - src/derby-tool/ui/result-log.js
  - src/derby-tool/ui/event-resume.js
  - src/derby-tool/ui/event-setup.js
  - src/derby-tool/ui/live.js
  - src/derby-tool/ui/export.js
  - src/derby-tool/init.js
---

### 2D（競馬風）とは
- 軽快な2Dの横スクロールで、キャラクターが走るタイプです。スマホ・タブレットでも使いやすい軽さです
- ページ: {{SITE}}/horse-race-2d-ranking-maker/

### テーマ
- 場所: 左のアイコン列 > [[テーマ]]
- 選べるテーマ: 競馬場（馬が芝のコースを走ります）／クリスマス（トナカイが雪の夜のコースを走ります）。11月15日〜12月31日は、クリスマスのカードに「季節」の印が出ます（期間外でも選べます）
- 見た目だけが変わり、展開や着順は変わりません

### レース時間と展開の派手さ
- 場所: [[レース]] > [[レース時間]]・[[展開の派手さ]]
- レース時間: ショート 約15秒／スタンダード 約25秒（初期値）／ロング 約40秒
- 展開の派手さ: おだやか（順位どおりの順当な流れ）／ふつう（初期値。ほどよく順位が入れ替わります）／波乱（仕掛け合いが増え、道中の変動が大きくなります）／大波乱（大逃げ・大まくり・失速、なんでもあり）
- どれを選んでも、ゴールの着順は設定した順位どおりです
- 3D のコース・回り・展開シードの設定はありません

### 画面・表示
- 場所: [[画面]]
- [[実況テロップ]]: 表示する（初期値）／表示しない
- [[馬上アイコンの大きさ]]: 80〜130%（初期値100%）。馬の背に乗せた丸いアイコン画像の大きさです。名前ラベルの大きさは変わりません
- 画面サイズは 16:9・3:4（縦長）・9:16 です

### アイコン画像
- 出走馬の丸いアイコンに画像を設定すると、馬の背と結果掲示板に出ます。結果掲示板に出すかどうかは、[[結果]] > [[アイコン画像]]（表示する／表示しない）で選べます
- 画像を設定していない馬は、名前だけが出ます

### BGM（2D）
- 場所: [[演出・音]] > [[レース中のBGM]]
- なし／明るいポップロック 1・2（無料）／疾走ギャロップ 1・2・コミカル 1・2（有料）。[[▶ 試聴]]は無料です

### 動画の長さ
- 動画の長さは、選んだレース時間に、ゴール後の結果掲示板（約2.5秒）が加わります

### 2D でできないこと
- 脚質（最後尾から追い込む、など）の指定はできません。道中の動きはレースのたびにランダムに変わり（逃げ・先行・差し・追込の走り方が自動で割り当てられます）、ゴールの着順だけが設定どおりになります。「1位を最後尾から差してゴールさせたい」は、3D（脚質を追込にする）で行います
- 3D のようなリアルな馬・コースの設定（毛色・コース・回り・展開シード・コースマップ・隊列パネル）はありません
- 画面サイズに 1:1 はありません
