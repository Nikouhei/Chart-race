---
id: horse-race-3d
title: 格付けダービー 3D（リアル競馬風）だけの機能
bundles: [horse-race-3d]
version: 2026-12-21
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

### 3D（リアル競馬風）とは
- 3DCGの馬が、実際の競馬場のようなコースを走るタイプです。カメラワークは自動です
- ページ: {{SITE}}/horse-race-ranking-maker/

### コースと回り
- 場所: [[レース]] > [[コース]]・[[回り]]
- コース（距離で動画の長さが決まります）: ショート 469m・約30秒（初期値）／小回り 1000m・約61秒／広い 2400m・約2分27秒
- 回り: 右回り（初期値）／左回り
- 2D のような「レース時間」の秒数指定はありません。長さはコースの距離で決まります

### 展開と展開シード
- 場所: [[レース]] > [[展開]]・[[展開シード]]
- 展開: [[波乱]]（初期値。見せ場を作る仕掛けや叩き合いを入れて、直線でドラマが起きるようにします）／[[リアル]]（人工的な山を作らず、各馬が脚質どおりの役割を最後まで貫きます）
- 展開シード（0〜99999、初期値1）: 同じ着順のまま、道中の展開だけを変えたいときに数字を変えます。同じ数字なら、何度でも同じレースが再現されます
- どの設定でも、ゴールの着順は設定した順位どおりです

### 脚質（3D の出走馬の行にある選択）
- 場所: [[出走馬]] の各行の脚質（自動・大逃げ・逃げ・先行・差し・追込）。道中の位置取りを決めます。ゴールの着順は変わりません
- 自動: ランダムに決まります。大逃げは自動では出ても1頭だけです
- 大逃げ: 逃げのさらに前に出て、2番手以下を大きく引き離します。着順が1位なら逃げ切り、下位なら失速して後続に飲み込まれます
- 逃げ: スタートから先頭に立ちます
- 先行: 3〜4番手の好位につけ、直線で先頭に立ちます
- 差し: 中団〜後方で待ち、3〜4コーナーあたりから上がっていきます
- 追込: 後方・最後尾で待ち、直線で一気に追い込みます
- 例: 「決めた着順で、1位の馬を最後尾から差してゴールさせたい」なら、1位の馬の脚質を[[追込]]（または差し）にします。[[展開]]を[[リアル]]にすると、各馬が脚質どおりの役割を最後まで貫きます。[[波乱]]は、見せ場を作る仕掛けが入ります
- 2D には脚質の設定がありません

### 毛色
- 場所: [[出走馬]] > [[毛色]]
- リアル（初期値）: 鹿毛・芦毛・青鹿毛・青毛の4種から、馬ごとに選びます
- カラー: 白い毛並みに馬体色を乗せます。16頭すべて見分けやすくなります。2D の「競馬風」で決めた色がそのまま使われます
- どちらを選んでも、もう一方の設定は消えません
- 馬番の色は、どちらの毛色でも出走馬ごとの色です（名札・隊列・掲示板）

### 画面・表示
- 場所: [[画面]]
- [[コースマップ]]と[[隊列パネル]]を、表示する／表示しないで選べます。表示した内容は、そのまま動画にも記録されます
- 画面サイズは 16:9・1:1（正方形）・9:16 です

### BGM（3D）
- 場所: [[演出・音]] > [[レース中のBGM]]
- なし／壮大 1（無料）／壮大 2・中継風オーケストラ 1・2・スポーツハイライト風 1・2（有料）。[[▶ 試聴]]は無料です

### 3D でできないこと
- 馬の背にアイコン画像を貼ることはできません（アイコン画像の設定は2Dの機能です。結果掲示板のアイコン画像の表示も2Dだけです）
- テーマの切り替えはありません（2D の機能です）
- 画面サイズに 3:4 はありません
