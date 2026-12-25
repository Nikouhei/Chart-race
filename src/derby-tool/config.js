"use strict";
/* 表示言語。日本語のときは _t() は何もしない。英語版（/en/…）では辞書で訳す。
   キャンバスに描く文字は自動翻訳の対象外なので、描く直前に _t() を通す */
const IS_I18N=!!(window.I18N&&!window.I18N.isDefault());
const _t=s=>IS_I18N?window.I18N.translate(s):s;
/* 音まわり(ファンファーレ・歓声・蹄の音)を使えるか。
   有料プランの公開に合わせて出すので、本番では選択肢だけ残して選べなくする。
   値は head の <meta name="grs-sound-ready">(preview ブランチと開発サーバーだけ "1")。
   メタが無いときは「まだ出さない」側に倒す */
const SOUND_READY=(document.querySelector('meta[name="grs-sound-ready"]')||{}).content==="1";
// 設定パネルの文言・入力欄の初期値を、スクリプトが読む前に訳しておく
if(IS_I18N&&window.I18N.translateTree)window.I18N.translateTree(document.getElementById("tool"));
/* -----------------------------------------------------------------
   © 2026 Koh — GraphRace Studio (https://graphrace-studio.com/)
   格付けダービー（競馬風ランキング動画メーカー）
   本ソースコードの無断複製・転載・改変配布を禁じます。
   利用規約: https://graphrace-studio.com/terms.html
   Fingerprint: GRS-HRM-8f3a2e91
   ----------------------------------------------------------------- */
/* ================= 出走馬管理 ================= */
/* 出走馬の既定の馬体色。リアル競馬風の毛色パターン「カラー」でも同じ値を使う。
   この配列が唯一の持ち主で、「カラー」パターンは e.color をそのまま馬体に乗せる。

   16頭を見分けさせるための配色なので、次の条件で選んでいる:
   ・芝(黄緑)と競合する緑系は入れない
   ・リアル競馬風は白い毛並みに色を乗算するぶん暗く沈むので、彩度を高く取る
   ・同系色は明度で離す(赤↔えんじ / 紫↔濃紫 / 青↔空色)
   ・馬本来の毛色と紛らわしい茶系は避け、代わりに白・銀・黒で明度差を作る */
const DEFAULT_COLORS=["#ff2020","#1464ff","#ffffff","#ffd200","#b93cff",
  "#ff8000","#00e0e8","#ff5ab4","#1e1e1e","#7a5cff","#a00d0d","#8fa0b0",
  "#00a6ff","#e2009c","#5426b4","#00909e"];
/* 出走馬の既定名。16頭ぶん用意し、追加した馬にも架空の競走馬らしい名前が付くようにする
   (以前は11頭目以降が「ホース11」のような仮名になっていた)。
   入力欄の maxlength に合わせて、いずれも10文字以内 */
const DEFAULT_NAMES_JA=[
  "サクラチヨノオー","タイムトラベラー","ミドリノダイチ","ヨルノテイオー",
  "アカツキボンバー","コガネノカゼ","シロガネヒカル","ハルウララッシュ",
  "クロヒョウナミ","ベニノハヤテ","アオバノキセキ","ホシゾラギンガ",
  "カミナリオトシ","ユキノジョオウ","ダイヤモンドダスト","カゼノオクリモノ",
];
// 英語表示（/en/horse-race-ranking-maker/）の既定名。入力欄に合わせて10文字以内
const DEFAULT_NAMES_EN=[
  "Star Dash","Night King","Gold Rush","Blue Comet",
  "Iron Lady","Red Arrow","Lucky Joe","Sky Racer",
  "Moonlight","Wild Card","Firestorm","Snow Queen",
  "Big Ben","Sea Breeze","Jet Lag","Dark Horse",
];
const DEFAULT_NAMES=IS_I18N?DEFAULT_NAMES_EN:DEFAULT_NAMES_JA;
/* 設定は日本語版と英語版で共通に保存される。
   既定のまま（ユーザーが変えていない）の馬名・レース名・掲示板タイトルだけ、開いた言語の既定に入れ替える */
/* ===== テーマ表(競馬風2Dの見た目) =====
   1テーマ = 走るキャラ(runner: RUNNERS のキー) + コース(course: COURSES のキー)の組み合わせ。
   新しいテーマはここに1件、絵が新しければ RUNNERS / COURSES に部品を1つ足す。
   ・id は GA4 の theme パラメータの値になるので、一度決めたら変えない
   ・raceName はそのテーマの既定のレース名[日本語, 英語]。既定のままなら切り替え時に入れ替わる
   ・season の期間中はカードの先頭に「季節」の印つきで出す(期間外でも選べる)
   ・thumbColor はサムネイルで走るキャラの色(馬は体、トナカイはマフラー)
   ・label の英語は shared/i18n/en/horse-race.js に足す */
const THEMES=[
  {id:"standard",label:"競馬場",runner:"horse",course:"turf",
   raceName:["第1回 ランキング杯","The 1st Ranking Cup"],season:null,thumbColor:"#8b5a2b"},
  {id:"xmas",label:"クリスマス",runner:"reindeer",course:"snowNight",
   raceName:["クリスマス杯","The Christmas Cup"],season:{from:"11-15",to:"12-31"},thumbColor:"#d42a2a"},
];
const THEME_BY_ID=Object.fromEntries(THEMES.map(t=>[t.id,t]));
/* 走るキャラ。どれも (g,x,y,scale,phase,色,名前,画像,画像キャッシュ,アイコン倍率) で描く */
const RUNNERS={horse:drawHorse,reindeer:drawReindeer};
/* コース。back=キャラより奥(空・背景・柵・ゴール)、front=キャラより手前(降る雪など)、bar=上部のレース名の帯の色。
   どれも (ctx,W,H,camX,R) で描く。R が null のときはゴールを描かない(サムネイル) */
const COURSES={
  turf:{back:drawTurfCourse,front:null,bar:"rgba(10,25,15,.82)"},
  snowNight:{back:drawSnowNightCourse,front:drawSnowfall,bar:"rgba(120,18,24,.9)"},
};
// 保存・復元は隠した select#theme を通すので、選択肢はテーマ表から作る
document.getElementById("theme").innerHTML=THEMES.map(t=>`<option value="${t.id}">${t.label}</option>`).join("");
const LANG_DEFAULT_TEXTS=[
  ...THEMES.map(t=>["raceName",...t.raceName]),
  ["boardTitle","結果発表","Results"],
];
function localizeUntouchedDefaults(){
  /* 並べ替え・削除で位置がずれていても入れ替わるよう、位置ではなく名前で対応を取る */
  entries.forEach(e=>{
    let j=DEFAULT_NAMES_JA.indexOf(e.name);
    if(j<0)j=DEFAULT_NAMES_EN.indexOf(e.name);
    if(j>=0)e.name=DEFAULT_NAMES[j];
  });
  LANG_DEFAULT_TEXTS.forEach(([id,ja,en])=>{
    const el=document.getElementById(id);
    if(el&&(el.value===ja||el.value===en))el.value=IS_I18N?en:ja;
  });
}
const nameFor=i=>DEFAULT_NAMES[i]||(_t("ホース")+(i+1));
/* 過去の既定色。「既定のままの馬」だけを新しい配色へ移すのに使う。
   ユーザーが自分で選んだ色は一致しないので巻き込まれない */
const LEGACY_DEFAULT_COLORS=[
  ["#8a4b2e","#3d3d3d","#a5762c","#5b3b6e","#2e5f8a","#7a2e2e","#3f6b3a","#6b5a2e",
   "#444c66","#8a2e5f","#2e7a5f","#8a5c2e","#4a2e6e","#6e7a2e","#2e6e7a","#7a3e2e"],
  ["#e6194b","#2f6fd8","#f2efe6","#ffc21e","#9932cc","#ff6a00","#00c2d4","#f05fb0",
   "#232323","#6b4ae0","#8f2020","#a9b2ba","#0090d8","#b5651d","#ff3d7f","#4a2f7a"],
];
/* 配色を変えたらここを上げる。上げた回だけ移行が走る */
const COLOR_PALETTE_VERSION=3;
/* 頭数の下限は2。1頭ではレースにならず、リアル競馬風(3D)側も2頭からしか組めない */
