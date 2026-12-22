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
const MIN_ENTRIES=2,MAX_ENTRIES=16;
const addEntryBtn=document.getElementById("addEntry");
/* 脚質。道中の並びを決める設定で、使うのはリアル競馬風(3D)だけ。
   競馬風(2D)は展開を毎回ランダムに作るので参照しないが、値は共通で保持する */
const STYLES=[["auto","自動"],["oonige","大逃げ"],["nige","逃げ"],
  ["senko","先行"],["sashi","差し"],["oikomi","追込"]];
const STYLE_VALUES=STYLES.map(s=>s[0]);
/* 毛色(リアル競馬風の「リアル」パターン専用)。
   馬体色 e.color は競馬風とリアルの「カラー」パターンが共有する自由色で、
   4毛色はそれとは別軸なので e.coat に分けて持つ。こうしておくと
   毛色を選んでも競馬風で決めた色が壊れない。
   選択肢の実体(色と名前)は real3d.js の COATS が持っているので、
   読み込み後に refreshCoatUI() で流し込む(テーブルを二重管理しないため) */
const COAT_FALLBACK="#702918";   // 鹿毛。real3d.js 未読み込み時の暫定値
const entriesEl=document.getElementById("entries");
let entries=[];
let dragIdx=null;
/* 追加する馬の既定の名前と色は「まだ使われていないもの」から選ぶ。
   位置だけで決めると、途中の馬を消してから追加したときに同じ名前・同じ色が
   2頭並んでしまう(16頭を見分けるのが目的なので、色の重複は特に困る) */
function unusedDefault(list,used,fallback){
  const taken=new Set(used);
  return list.find(v=>!taken.has(v)) || fallback;
}
/* 出走馬の識別子。抽選の結果(着順)は並び順ではなく id で持つので、
   名前や色を直しても同じ馬として扱え、足す・消すと顔ぶれが変わったと分かる */
function newEntryId(){
  return "e"+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
}
function addEntry(name){
  if(entries.length>=MAX_ENTRIES)return;
  const e={
    id:newEntryId(),
    name:name||unusedDefault(DEFAULT_NAMES,entries.map(x=>x.name),nameFor(entries.length)),
    color:unusedDefault(DEFAULT_COLORS,entries.map(x=>x.color),DEFAULT_COLORS[entries.length%DEFAULT_COLORS.length]),
    img:null,gate:entries.length+1,style:"auto",coat:null};
  entries.push(e);render();
}
function normalizeGates(){
  // 欠番を詰めて1..nに正規化(削除後など)
  const sorted=[...entries].sort((a,b)=>a.gate-b.gate);
  sorted.forEach((e,i)=>e.gate=i+1);
}
// 属性値に差し込む文字列の無害化（貼り付け名やlocalStorage復元値がHTMLとして解釈されるのを防ぐ）
function escAttrHR(v){
  return String(v ?? "").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}
function render(){
  normalizeGates();
  entriesEl.innerHTML="";
  entries.forEach((e,i)=>{
    const row=document.createElement("div");row.className="entry";
    // 枠番は数字だけ。「◯枠」だと16頭ぶんの行が横に入りきらない(意味は見出しのiで補足)
    const gateOpts=entries.map((_,g)=>`<option value="${g+1}" ${e.gate===g+1?"selected":""}>${g+1}</option>`).join("");
    const styleOpts=STYLES.map(([v,label])=>`<option value="${v}" ${e.style===v?"selected":""}>${label}</option>`).join("");
    // ランダムのときは順位が抽選で決まる。結果が見えないよう「?」にして、並べ替えもできなくする
    const rnd=isRandomOrder();
    row.innerHTML=`<div class="grip${rnd?" locked":""}" title="${rnd?"順位はランダムで決まるので、並べ替えはできません":"ドラッグで最終順位を入れ替え"}">⠿</div>
      <div class="rank">${rnd?"?":i+1}</div>
      <div class="avatar" title="アイコン画像を設定">${e.img?"":"<svg viewBox=\"0 0 24 24\" width=\"1.3em\" height=\"1.3em\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"14\" rx=\"2\"/><circle cx=\"8.5\" cy=\"10\" r=\"1.5\"/><path d=\"M20.5 15.5l-4.5-4.5-7.5 8\"/></svg>"}</div>
      <input type="text" value="${escAttrHR(e.name)}" maxlength="10">
      <input type="color" value="${escAttrHR(e.color)}" title="馬体色">
      <select class="coat" title="毛色"></select>
      <select class="gate" title="出走枠">${gateOpts}</select>
      <select class="style" title="脚質">${styleOpts}</select>
      <button class="del" title="削除">✕</button>`;
    fillCoatSelect(row.querySelector(".coat"),e,i);
    const av=row.querySelector(".avatar");
    if(e.img)av.style.backgroundImage=`url("${String(e.img).replace(/["\\]/g,"")}")`;
    av.onclick=()=>{
      const f=document.createElement("input");f.type="file";f.accept="image/*";
      f.onchange=()=>{const r=new FileReader();r.onload=()=>{e.img=r.result;e.imgEl=null;render();};r.readAsDataURL(f.files[0]);};
      f.click();
    };
    const nameInput=row.querySelector("input[type=text]");
    nameInput.oninput=ev=>{e.name=ev.target.value;saveState();};
    nameInput.onfocus=()=>row.classList.add("name-editing");
    nameInput.onblur=()=>row.classList.remove("name-editing");
    row.querySelector("input[type=color]").oninput=ev=>{e.color=ev.target.value;saveState();};
    row.querySelector(".coat").onchange=ev=>{
      e.coat=ev.target.value;
      paintCoatSwatch(ev.target);
      saveState();
      pushCoatsToReal();   // 見た目だけの変更なのでレースは作り直さない
    };
    row.querySelector(".gate").onchange=ev=>{
      // 選んだ枠を持っている馬と入れ替え
      const g=+ev.target.value;
      const other=entries.find(x=>x!==e&&x.gate===g);
      if(other)other.gate=e.gate;
      e.gate=g;render();
    };
    row.querySelector(".style").onchange=ev=>{e.style=ev.target.value;saveState();};
    const del=row.querySelector(".del");
    del.disabled=entries.length<=MIN_ENTRIES;
    if(del.disabled)del.title=`出走馬は${MIN_ENTRIES}頭以上必要です`;
    del.onclick=()=>{
      if(entries.length<=MIN_ENTRIES)return;
      entries.splice(i,1);render();
    };
    // ── グリップのドラッグで最終順位を入れ替え(Pointer Eventsでマウス/タッチ両対応) ──
    row.querySelector(".grip").addEventListener("pointerdown",ev=>{
      if(rnd)return;   // ランダムの間は順位を動かさない
      ev.preventDefault();
      const pid=ev.pointerId;
      dragIdx=[...entriesEl.children].indexOf(row);
      row.classList.add("dragging");
      document.body.classList.add("umarace-grabbing");
      const startY=ev.clientY;
      const startOffsetTop=row.offsetTop;
      /* 設定列は高さが固定でスクロールする。掴んだまま端に寄せたら
         列を自動でスクロールさせないと、画面外の順位(16位→1位など)へ運べない。
         スクロールした分だけ座標がずれるので、開始時の位置を控えて差し引く */
      const scroller=row.closest(".side-steps");
      const startScroll=scroller?scroller.scrollTop:0;
      const EDGE=48;      // 端からこの距離に入ったらスクロールを始める[px]
      const SPEED=14;     // 1フレームあたりの最大スクロール量[px]
      // insertBeforeで行を移動するとgripのpointer captureが失われることがあるため、
      // captureに頼らずwindowでpointermoveを受け、rAFでフレーム毎にまとめて処理する
      let lastY=startY,raf=null,autoScrolling=false;
      const autoScroll=()=>{
        if(!scroller)return 0;
        const b=scroller.getBoundingClientRect();
        let d=0;
        if(lastY<b.top+EDGE)         d=-SPEED*Math.min(1,(b.top+EDGE-lastY)/EDGE);
        else if(lastY>b.bottom-EDGE) d= SPEED*Math.min(1,(lastY-(b.bottom-EDGE))/EDGE);
        if(!d)return 0;
        const before=scroller.scrollTop;
        scroller.scrollTop=before+d;
        return scroller.scrollTop-before;   // 端で止まったら0
      };
      const update=()=>{
        raf=null;
        if(dragIdx===null)return;
        const moved=autoScroll();
        // 端に留まっている間はスクロールし続けたいので、動いたら次フレームも回す
        autoScrolling=moved!==0;
        /* 掴んだ行の目標位置(静的レイアウト座標)。判定・追従ともtransformの影響を受けないoffsetTop基準にする。
           リストの外へ出さないよう必ず挟み込む。transform はスクロール領域を押し広げるので、
           制限しないと「行が下へ伸びる→さらにスクロールできる」の繰り返しで自動スクロールが止まらなくなる */
        const scrolled=(scroller?scroller.scrollTop:0)-startScroll;
        const maxTop=Math.max(0,entriesEl.offsetHeight-row.offsetHeight);
        const desiredTop=Math.max(0,Math.min(maxTop,startOffsetTop+(lastY-startY)+scrolled));
        const center=desiredTop+row.offsetHeight/2;
        const rows=[...entriesEl.children];
        let to=0;
        rows.forEach((r,j)=>{
          if(r===row)return;
          if(center>r.offsetTop+r.offsetHeight/2)to=j<dragIdx?j+1:j;
        });
        if(to!==dragIdx){
          // FLIP: 押しのけられる行の現在の見た目位置を記録し、DOM移動後にスライドさせる
          const prev=new Map(rows.map(r=>[r,r.getBoundingClientRect().top]));
          const moved=entries.splice(dragIdx,1)[0];
          entries.splice(to,0,moved);
          entriesEl.insertBefore(row,entriesEl.children[to+(to>dragIdx?1:0)]||null);
          dragIdx=to;
          [...entriesEl.children].forEach((r,j)=>r.querySelector(".rank").textContent=j+1);
          [...entriesEl.children].forEach(r=>{
            if(r===row)return;
            r.style.transition="none";r.style.transform="";
            const dy=prev.get(r)-r.getBoundingClientRect().top;
            if(dy){
              r.style.transform=`translateY(${dy}px)`;
              r.offsetHeight;
              r.style.transition="";r.style.transform="";
            }else{
              r.style.transition="";
            }
          });
        }
        // 掴んだ行はスロットが変わっても指に貼り付いたまま
        row.style.transform=`translateY(${desiredTop-row.offsetTop}px) scale(1.02)`;
        // 指を止めたままでも端に寄せている間はスクロールを続ける
        if(autoScrolling&&raf===null)raf=requestAnimationFrame(update);
      };
      const onMove=mv=>{
        if(mv.pointerId!==pid)return;
        lastY=mv.clientY;
        if(raf===null)raf=requestAnimationFrame(update);
      };
      const onUp=mv=>{
        if(mv.pointerId!==pid)return;
        window.removeEventListener("pointermove",onMove);
        window.removeEventListener("pointerup",onUp);
        window.removeEventListener("pointercancel",onUp);
        if(raf!==null){cancelAnimationFrame(raf);raf=null;}
        document.body.classList.remove("umarace-grabbing");
        row.style.transform="";
        dragIdx=null;render();
      };
      window.addEventListener("pointermove",onMove);
      window.addEventListener("pointerup",onUp);
      window.addEventListener("pointercancel",onUp);
    });
    entriesEl.appendChild(row);
  });
  // 上限はボタンの文言で説明せず、押せなくなることで伝える(頭数の範囲は見出しのiに記載)
  addEntryBtn.disabled=entries.length>=MAX_ENTRIES;
  addEntryBtn.title=addEntryBtn.disabled?`出走馬は${MAX_ENTRIES}頭までです`:"";
  syncOrderUI();
  saveState();
}
addEntryBtn.onclick=()=>addEntry();

/* ================= 順位の決め方(入力どおり／ランダム) =================
   ランダムのときの着順は、出走馬の並び(entries)ではなく抽選の結果が持つ。
   entries には触らないので、「入力どおり」に戻せば元の順位に戻る。
   抽選の中身は lottery.js(Lottery)。ここは tool.js 側の窓口。
   ・イベントパス: 結果を保存して固定する(extras.draw)。決まるのは最初にスタート(プレビュー・書き出し)したとき(commitDraw)。
     変わるのは「もう一度抽選」を押したときと、出走馬の顔ぶれが変わってやり直すときだけ
   ・無料・標準プラン: スタートのたびに新しく抽選する(メモリだけ・保存しない)。プレビューのみで、1日 FREE_DRAWS_PER_DAY 回まで。
     画面には大きなロゴが出る。書き出し・「もう一度抽選」・結果の固定は使えない(イベントパスの機能) */
const FREE_DRAWS_PER_DAY=5;
const DRAWS_KEY="grs_derby_draws_v1";   // 無料・標準プランの「今日の抽選回数」(端末ごと)
let shuffledMark=false;   // 「シャッフル」を押したあと、順位が決まっている間だけ「シャッフルしました」を出す
let drawNote="";   // やり直したときの一言(抽選番号の横に出す)
let liveDraw=null; // 無料・標準プランの抽選結果(保存しない)
function isRandomOrder(){
  const el=document.getElementById("orderMode");
  return !!el&&el.value==="random";
}
/* イベントパスか。購入や期限切れは shared/export-plan.js(GRSPlan)が見る。読み込み前は false */
function isEventTier(){
  return !!(window.GRSPlan&&typeof GRSPlan.hasEvent==="function"&&GRSPlan.hasEvent());
}
function todayKey(){
  const d=new Date();
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function drawsUsed(){
  try{const o=JSON.parse(localStorage.getItem(DRAWS_KEY));return o&&o.day===todayKey()?(+o.n||0):0;}catch(_){return 0;}
}
function drawsLeft(){return Math.max(0,FREE_DRAWS_PER_DAY-drawsUsed());}
function countDraw(){
  try{localStorage.setItem(DRAWS_KEY,JSON.stringify({day:todayKey(),n:drawsUsed()+1}));}catch(_){}
}
let demoActive=false;   // 体験版(サンプルの名前)の最中。出走馬は一時データで、何も保存しない
let rehearsal=false;    // リハーサル(自分の名前で通しの練習)の最中。抽選結果は一時データで、何も保存しない
let heatRun=false;      // 組分けつきの本番の最中。出走馬は組ごとの一時データで、何も保存しない
/* 体験版の景品名(例) */
function demoPrizeNames(){return [L("旅行券","Travel voucher"),L("商品券","Gift card"),L("図書カード","Book voucher")];}
/* 体験版「決勝あり」: 決勝の9人(3組の上位3人)全員に景品がある例 */
function demoFinalPrizeNames(){return demoPrizeNames().concat([L("お菓子セット","Snack set"),L("文房具セット","Stationery set"),L("ジュース券","Drink ticket"),L("ハンドタオル","Hand towel"),L("入浴剤セット","Bath salts set"),L("ボールペン","Ballpoint pen")]);}
let demoRankPrizes=null; // 体験版「順位ごとの景品」の景品名(1位・2位…)
let demoHeatRanks=[];     // 体験版「決勝なし」: 各組の順位ごとの景品名(それより下は参加賞)
let demoPartPrize="";     // 体験版: 参加賞(決勝があれば予選で敗退した人、なければ各組の景品のない順位の人)
function isTemp(){return demoActive||rehearsal||heatRun;}
let demoDraw=null;      // 体験版の抽選結果(メモリのみ。イベントパスと同じく固定する)
let liveMode=false;     // 本番(全画面)の最中
/* 結果を固定する側か(イベントパス・体験版)。無料・標準プランはスタートのたびにやり直す */
function fixedDraw(){return isTemp()||isEventTier();}
function savedDraw(){return isTemp()?demoDraw:(isEventTier()?extras.draw:liveDraw);}
/* いまの出走馬に合っている抽選の結果。無い・合わない場合は null */
function validDraw(){
  const d=Lottery.restore(savedDraw());
  return d&&Lottery.isValid(d,entries.map(e=>e.id))?d:null;
}
/* 着順(先頭が1着)に並べた出走馬。ランダムで未抽選のときは入力順を仮に返す
   (スタート前の画面を組むだけで、結果は決めない) */
/* 順位は走った結果そのまま。欠席の人は、レースの前に「欠席者を除外」で外す(レース後の辞退・繰り上げはしない) */
function effOrder(){return currentOrder();}
function currentOrder(){
  if(!isRandomOrder())return entries;
  const d=validDraw();
  return d?Lottery.orderEntries(entries,d):entries;
}
/* 3Dの展開シード。ランダムのときは抽選番号を使う(同じ抽選なら同じレース) */
function currentSeed(){
  const d=isRandomOrder()?validDraw():null;
  return d?d.number:(+document.getElementById("seed").value|0);
}
/* ランダムで、結果がまだ無い(または出走馬が変わって合わない)なら抽選する。
   kind="redraw" は結果があってもやり直す。新しく引いたら true */
function commitDraw(kind){
  if(!isRandomOrder()||entries.length<MIN_ENTRIES)return false;
  const ev=isEventTier()&&!isTemp(),redraw=kind==="redraw";   // ev … 結果を保存する(体験版は保存しない)
  if(!redraw&&validDraw())return false;
  const prev=savedDraw();
  const d=Lottery.draw(entries.map(e=>e.id));
  if(isTemp())demoDraw=d;else if(ev)extras.draw=d;else liveDraw=d;
  drawNote=(!redraw&&(ev||isTemp())&&prev)?"出走馬が変わったので、順位を決め直しました":"";   // 結果はあったが、出走馬が変わって合わなくなっていた
  realDirty=true;classicDirty=true;   // 次のスタートでこの着順のレースを組み直す
  if(ev)saveState(true);
  if(!redraw&&typeof window.grsTrack==="function")window.grsTrack("lottery_draw",{});
  syncOrderUI();
  return true;
}
/* 新しいレースを最初から走らせるとき(スタート・ゴール後の再スタート)に呼ぶ。進めてよければ true。
   無料・標準プランは今日の回数が尽きていたら止めて、購入案内を出す */
function beginRace(){
  if(!isRandomOrder())return true;
  if(fixedDraw()){commitDraw();return true;}
  if(drawsLeft()<=0){showDrawLimit();return false;}
  countDraw();
  commitDraw("redraw");   // スタートのたびに新しく引く
  if(typeof window.grsTrack==="function")window.grsTrack("lottery_draw",{});
  return true;
}
function showDrawLimit(){
  syncOrderUI();
  if(typeof statusEl!=="undefined")statusEl.textContent="今日の無料のランダムは使い切りました。";
  if(typeof window.grsTrack==="function")window.grsTrack("random_limit_reached",{});
  if(window.GRSPlan&&typeof GRSPlan.openUpgrade==="function"){
    GRSPlan.openUpgrade(["random_unlimited"],{
      from:"random_limit",
      title:"今日の無料のランダムは終わりました",
      lead:"無料・標準プランのランダムは、1日"+FREE_DRAWS_PER_DAY+"回まで使えます。イベントパスなら回数の制限なく使えます。",
      allowStrip:false,
      onClose:()=>syncOrderUI()
    });
  }
}
/* 順位の決め方に応じて、見出し・抽選の行・「?」表示・制限の案内を合わせる */
/* ボタン式の選択。もとの select は隠して値を持たせ、ボタンはそれを映す(プログラムからの value 変更にも追従) */
const segSyncs=[];
function makeSeg(id){
  const sel=document.getElementById(id);
  if(!sel||sel.dataset.seg)return;
  sel.dataset.seg="1";sel.classList.add("seg-src");
  const wrap=document.createElement("div");wrap.className="seg";wrap.setAttribute("role","radiogroup");
  const lab=document.querySelector('label[for="'+id+'"]');
  if(lab)wrap.setAttribute("aria-label",lab.firstChild?String(lab.firstChild.textContent).trim():"");
  const btns=[...sel.options].map(o=>{
    const b=document.createElement("button");b.type="button";b.className="seg-btn";b.setAttribute("role","radio");
    b.addEventListener("click",()=>{if(sel.value===o.value)return;sel.value=o.value;sel.dispatchEvent(new Event("change",{bubbles:true}));});
    wrap.appendChild(b);return b;
  });
  sel.insertAdjacentElement("afterend",wrap);
  const sync=()=>[...sel.options].forEach((o,i)=>{
    btns[i].textContent=o.textContent.replace(/\s*👑/g,"").trim();
    const on=sel.value===o.value;btns[i].setAttribute("aria-checked",String(on));btns[i].classList.toggle("on",on);btns[i].disabled=o.disabled;
  });
  const d=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value");
  Object.defineProperty(sel,"value",{get(){return d.get.call(this);},set(v){d.set.call(this,v);sync();},configurable:true});
  sel.addEventListener("change",sync);
  segSyncs.push(sync);sync();
}
makeSeg("orderMode");makeSeg("palette");
[300,1200,3000].forEach(t=>setTimeout(()=>segSyncs.forEach(f=>f()),t));   // 英語表示では、あとから翻訳された文字に合わせる
function syncOrderUI(){
  segSyncs.forEach(f=>f());
  const rnd=isRandomOrder(),ev=fixedDraw();
  syncEventPanel();
  const title=document.getElementById("entriesTitle");
  if(title)title.textContent=rnd?"出走馬(順位はランダムで決まります)":"出走馬(上から最終順位)";
  const row=document.getElementById("drawRow"),no=document.getElementById("drawNo");
  if(!row||!no)return;
  row.hidden=!rnd;
  const redrawBtn=document.getElementById("redrawBtn");
  if(redrawBtn)redrawBtn.hidden=!ev;   // 「もう一度抽選」・結果の固定はイベントパスだけ
  // 無料・標準プランのランダム中だけ、制限の案内と大きなロゴを出す
  const limited=rnd&&!ev;
  const limitNote=document.getElementById("drawLimit"),mark=document.getElementById("randomMark");
  if(limitNote)limitNote.hidden=!limited;
  if(mark)mark.hidden=!limited;
  // 3D の展開シードは、ランダムの間は結果番号が使われる(入力欄ごと隠して、迷わせない)
  const seedField=document.getElementById("seedField");
  if(seedField)seedField.hidden=rnd;
  const entPanel=document.querySelector('details[data-step="entries"]');
  if(entPanel)entPanel.classList.toggle("order-random",rnd);
  if(!rnd)return;
  if(limited){
    no.textContent="今日のランダム あと"+drawsLeft()+"回（1日"+FREE_DRAWS_PER_DAY+"回まで）";
    return;
  }
  const d=validDraw();
  let text;
  if(d)text=drawNote||(shuffledMark?"✓ シャッフルしました":"");
  else if(extras.draw){shuffledMark=false;text="出走馬が変わったので、スタートで順位を決め直します";}
  else{shuffledMark=false;text="まだ順位が決まっていません（スタートで決まります）";}
  no.textContent=text;
}
/* レース中に表示する一言。ランダムなら「抽選で決まった順位」 */
function goalStatusText(){
  return isRandomOrder()?"レース中…ランダムで決まった順位でゴールします。":"レース中…設定した順位でゴールします。";
}
document.getElementById("orderMode").addEventListener("change",()=>{
  drawNote="";
  // 切り替えたら、途中のレースは捨てて最初に戻す。残すと「再開」で、2D は前の着順のまま流れ、3D は回数を数えずに抽選される
  if(toolMode==="real"){
    if(real3dReady){
      Real3D.pause();
      applyRealRace();
      Real3D.seekFrame(0);
      timeline.value=0;
      if(window.GRSExportCTA)GRSExportCTA.hideEnd();
      updateStartBtnReal();
    }
  }else if(race){
    race=null;paused=false;
    timeline.disabled=true;timeline.value=0;
    timelineTime.textContent="0.0s / 0.0s";
    if(window.GRSExportCTA)GRSExportCTA.hideEnd();
    updateStartBtn();
  }
  render();   // 「?」表示・並べ替えの可否を切り替える
  if(typeof updateStartBtn==="function"&&typeof statusEl!=="undefined"){
    statusEl.textContent=isRandomOrder()?"順位は「レース開始」を押したときにランダムで決まります。":"順位を設定して「レース開始」を押してください。";
  }
});
/* 新しく抽選して、最初から走らせる状態に戻す(「もう一度抽選」・本番の「次の抽選」) */
function redrawNow(){
  // 走っているレースは止めて、新しい結果で最初から走らせる準備をする
  if(toolMode==="real"){
    if(real3dReady&&Real3D.state().playing)Real3D.pause();
  }else{
    race=null;paused=false;
    timeline.value=0;
  }
  if(window.GRSExportCTA)GRSExportCTA.hideEnd();
  commitDraw("redraw");
  if(toolMode==="real"){
    if(real3dReady)applyRealRace();
    updateStartBtnReal();
  }else{
    updateStartBtn();
  }
}
document.getElementById("redrawBtn").addEventListener("click",()=>{
  if(!isRandomOrder()||!fixedDraw())return;
  shuffledMark=true;
  redrawNow();
  statusEl.textContent="シャッフルしました。「レース開始」で走ります。";
});
// 制限の案内から、イベントパスの案内を開く
document.getElementById("drawLimitMore").addEventListener("click",ev=>{
  ev.preventDefault();
  if(window.GRSPlan&&typeof GRSPlan.openUpgrade==="function")
    GRSPlan.openUpgrade(["random_unlimited","random_export"],{from:"random_info",allowStrip:false});
});
// プランの読み込み(deferred)・購入・期限切れで表示を合わせ直す
document.addEventListener("DOMContentLoaded",syncOrderUI);
window.addEventListener("grs-license-change",syncOrderUI);
window.addEventListener("grs-license-change",()=>{try{if(toolMode==="real"&&real3dReady&&!exportActive)Real3D.setView(realViewConfig());}catch(_){}});

/* ================= 毛色(リアル競馬風の「リアル」パターン専用) =================
   選択肢の実体(色と名前)を持っているのは real3d.js の COATS だけ。
   ここで同じ表を持つと片方だけ直したときに食い違うので、読み込み後に流し込む。
   3Dが未読み込みのうちは中身が空だが、そもそもリアル競馬風に入るまで表示されない */
function coatList(){ return (window.Real3D&&Real3D.COATS)||null; }
/* 毛色が未設定・不正なときの初期値。
   プロトタイプの既定と同じく、4毛色を上から順に均等に振り分ける
   (鹿毛→芦毛→青鹿毛→青毛→鹿毛…)。同じ毛色が偏らず見分けがつく */
function defaultCoatOf(i){
  const list=coatList();
  return list ? list[i%list.length].hex : COAT_FALLBACK;
}
function paintCoatSwatch(sel){
  sel.style.backgroundColor=sel.value;
  const opt=sel.selectedOptions[0];
  sel.title="毛色: "+(opt?opt.textContent:"");
}
/* その馬に使う毛色。ユーザーが選んでいなければ既定の均等割りを返す。
   【重要】ここで e.coat に書き戻さないこと。書き戻すと自動で決まっただけの値が
   「ユーザーの指定」として保存され、頭数や並びを変えても、既定の決め方を
   変えても、二度と割り当て直されなくなる */
function coatOf(e,i){
  const list=coatList();
  return (list&&list.some(c=>c.hex===e.coat)) ? e.coat : defaultCoatOf(i);
}
function fillCoatSelect(sel,e,i){
  const list=coatList();
  if(!list)return;
  sel.innerHTML=list.map(c=>`<option value="${c.hex}">${c.label}</option>`).join("");
  sel.value=coatOf(e,i);
  paintCoatSwatch(sel);
}
/* real3d.js を読み込んだ直後に呼ぶ。全行に選択肢と表示値を入れる */
function refreshCoatUI(){
  [...entriesEl.children].forEach((row,i)=>{
    const sel=row.querySelector(".coat");
    if(sel&&entries[i])fillCoatSelect(sel,entries[i],i);
  });
}
/* エンジンへ渡す色。パターンが「リアル」なら4毛色、「カラー」なら共通の馬体色。
   カラー側で競馬風と同じ値を使うので、そのまま色の互換になる */
function coatColors(){
  const useCoat=document.getElementById("palette").value==="real";
  return entries.map((e,i)=>useCoat?coatOf(e,i):e.color);
}
/* 毛色は展開にも尺にも影響しないので、レースを作り直さず即座に反映する */
function pushCoatsToReal(){
  if(toolMode!=="real"||!real3dReady)return;
  Real3D.setCoats({colors:coatColors(),marks:entries.map(e=>e.color),coatMode:document.getElementById("palette").value});
}
/* 毛色パターンに応じて、行に出すのを色ピッカーにするか4択にするか切り替える */
function syncCoatMode(){
  document.getElementById("tool").dataset.coatMode=document.getElementById("palette").value;
}

/* ================= 設定の保存・復元(2ツール共通) =================
   格付けダービーは「競馬風」(2D Canvas) と「リアル競馬風」(3D) の2エンジンを持つ。
   描画は完全に別物だが、出走馬と設定の大半は同じ意味を持つので、
   保存データを1つにまとめてツールを切り替えても設定が消えないようにする。

     common  … 両方が同じ意味で使う値
     classic … 競馬風にしか無い値
     real    … リアル競馬風にしか無い値

   どちらのパネルも常にDOMにあり、表示だけを切り替えている。
   したがって片方にしか無い値も相手のツールを使っている間そのまま残り、
   戻ってくれば元どおりになる。
   レース時間(競馬風=秒で指定)とコース(リアル=距離で決まり尺は逆算)は
   尺の決め方が根本から違うので、あえて共通化せず両方を持ち続ける。 */
/* 動画の書き出し中の状態(書き出しの本体はファイル末尾の setupVideoExport)。
   saveState() から触るので、状態の復元(loadState)より前に宣言しておく */
let exportActive=false;   // 書き出し中は通常の描画ループとシークを止める
/* 発表の演出は、掲示板か、ほかの5つのうち1つだけ(2つを重ねて出さない)。
   イベントモードで掲示板以外を選んでいるあいだは、ゴール後の画面に掲示板を出さず、最後のフレームの上に発表を重ねる。
   通常のプレビューと書き出す動画は、発表の演出が出ないので、最後に掲示板を映す */
let boardHideSent=false;
/* 結果の発表の種類。「景品つきカード」は廃止した。前に選んでいた人の保存データが残っていても、当選カードに読み替える */
function annTplNow(){const s=document.getElementById("announceTpl");if(s&&!s.value)s.value="card";return s?s.value:"board";}
function boardHidden(){return liveMode&&!exportActive&&annTplNow()!=="board";}
function syncBoardHide(){
  const h=boardHidden();
  if(h===boardHideSent)return;
  /* 3D の読み込みが終わる前に送ると、あとから送り直されず、掲示板が出たままになる。送れたときだけ「送った」と覚える */
  try{if(typeof real3dReady!=="undefined"&&real3dReady&&window.Real3D){Real3D.setView({hideBoard:h});boardHideSent=h;}}catch(_){}
}
let exportNoMark=null;   // 書き出し中だけ true/false(透かしを消すか)。null は、ふだんのプレビューの決まり(有料なら出さない)
let exportClockMs=0;      // 書き出し中の仮想時計。掲示板のフェードを実時間ではなくこれで進める
let classicDirty=true;    // 競馬風: 最後にレースを組んだあと設定が変わったか
const clockNow=()=>exportActive?exportClockMs:performance.now();
/* レース中のBGMの曲表(説明はファイル後半の「レース中のBGM」)。
   設定の復元(loadState → syncSfxField → bgmId)で使うので、loadState より前に宣言しておく。
   後ろに置くと、歓声を「入れない」で保存した人が開き直したときに初期化前の参照エラーでページ全体が止まる */
const BGMS={
  "2d-pop-1":{gain:0.76,end:58.5},"2d-pop-2":{gain:0.91,end:58},
  "2d-gallop-1":{gain:1.12,end:58.5},"2d-gallop-2":{gain:0.76,end:58},
  "2d-comical-1":{gain:0.98,end:58},"2d-comical-2":{gain:0.77,end:58},
  "3d-epic-1":{gain:0.62,end:140},"3d-epic-2":{gain:0.63,end:145},
  "3d-orchestral-1":{gain:0.65,end:145},"3d-orchestral-2":{gain:0.76,end:145},
  "3d-hybrid-1":{gain:0.59,end:144},"3d-hybrid-2":{gain:0.61,end:146},
};
const BGM_FREE={"2d-pop-1":true,"2d-pop-2":true,"3d-epic-1":true};
const BGM_LEVEL=0.55;   // 歓声・蹄の音に対するBGMの大きさ(BGMの音量100%のとき)
/* 2D と 3D は別ページ（2026-12 に分割）。ページの data-tool-mode で固定し、実行中は切り替わらない。
   保存データ:
     出走馬（名前・色・順位・枠・脚質・アイコン画像）… 2D と 3D で共有。umarace-state-v2 の entries に置く
     設定（テーマ・コース・BGM・画面サイズなど）… ページごと
       3D … umarace-state-v2（分割前から使っているキーをそのまま引き継ぐ）
       2D … umarace-2d-state-v1（初めて開いたとき、v2 の設定を1度だけコピーして始める。以後は独立。出走馬は持たない） */
const PAGE_MODE=document.getElementById("tool").dataset.toolMode==="real"?"real":"classic";
const STATE_KEY=PAGE_MODE==="real"?"umarace-state-v2":"umarace-2d-state-v1";
const SEED_STATE_KEY="umarace-state-v2";   // 2D が初回に写し取る元（分割前の共通データ）
const LEGACY_KEY="umarace-state-v1";   // 競馬風だけだった頃の保存データ
const SETTING_GROUPS={
  common :["orderMode","raceName","countdown","aspect","boardTitle","boardColor","boardImage","boardMargin","announceTpl","announceCount","lineupStyle","lineupSfx","lineupVolume","fanfare","fanfareVolume","sfx","sfxVolume","volume","bgmVolume","annSfx","annSfxVolume"],
  classic:["duration","drama","captions","iconSize","bgm2d","theme"],
  real   :["coursePreset","handed","algo","seed","palette","showMap","showField","bgm3d"],
};
let toolMode=PAGE_MODE;   // "classic"=競馬風(2Dページ) / "real"=リアル競馬風(3Dページ)。ページで固定
/* 計測：どのモードで起きたイベントか分かるよう、全イベントに tool_mode（2d=競馬風 / 3d=リアル競馬風）を付ける。
   shared/analytics.js が送信のたびに呼ぶ。GA4 のカスタムディメンション tool_mode は登録済みなので枠は増えない */
/* theme は競馬風(2D)の見た目のテーマ(テーマ表 THEMES の id)。3Dにはテーマが無いので付けない */
/* order_mode … 順位の決め方(manual=入力どおり / random=ランダム) */
window.grsDefaultParams=()=>{
  const p=toolMode==="real"?{tool_mode:"3d"}:{tool_mode:"2d",theme:themeNow()};
  p.order_mode=isRandomOrder()?"random":"manual";
  return p;
};
function themeNow(){ const el=document.getElementById("theme"); return el&&THEME_BY_ID[el.value]?el.value:"standard"; }
function currentTheme(){ return THEME_BY_ID[themeNow()]; }
let stateLoaded=false;    // 復元完了前の保存を抑止
let firstVisit=false;     // 保存データが無かった = このブラウザでは初めて開いた
/* DOMの入力欄に紐づかない覚え書き。
   いまは「そのモードでしか選べないアスペクト比」を記憶するのに使っている */
let extras={aspectMemo:{}};

/* DOMに無いidは飛ばす。パネルが未読み込みでも保存が壊れないようにするため */
function readGroup(ids){
  const o={};
  for(const id of ids){const el=document.getElementById(id);if(el)o[id]=el.value;}
  return o;
}
function applyGroup(ids,values){
  if(!values)return;
  for(const id of ids){
    const el=document.getElementById(id);
    if(!el||values[id]==null)continue;
    el.value=values[id];
    if(el.tagName==="SELECT"&&el.selectedIndex===-1)el.selectedIndex=0; // 不正値はデフォルトへ
  }
  syncSfxField();
}
/* 歓声・蹄の音を「入れない」にしたら、音量の欄を隠す */
function syncSfxField(){
  const sfx=document.getElementById("sfx"), field=document.getElementById("volumeField");
  // 全体の音量は歓声・蹄の音かBGMのどちらかがあるときに出す
  if(sfx&&field)field.hidden=sfx.value==="off"&&!bgmId();
  const sw=document.getElementById("sfxVolumeWrap");
  if(sfx&&sw)sw.hidden=sfx.value==="off";
}
/* keepRace=true は音量など、レースの中身に関係しない設定。組み直すと競馬風では
   展開が変わってしまう(プレビューと違うレースが書き出される)ので、印を付けない */
function saveState(keepRace){
  if(!stateLoaded||isTemp())return;   // 体験版・リハーサルの間は何も保存しない(普段の出走馬を壊さない)
  if(keepRace!==true){
    // 設定が動いた = リアル競馬風は次の開始でレースを組み直す
    realDirty=true;
    classicDirty=true;   // 競馬風も、書き出し時は今の設定でレースを組み直す
  }
  const state={
    version:2,
    mode:toolMode,
    entries:entriesSnapshot(),
    common :readGroup(SETTING_GROUPS.common),
    classic:readGroup(SETTING_GROUPS.classic),
    real   :readGroup(SETTING_GROUPS.real),
    extras,
  };
  const persist=()=>{
    const shared=entriesToSave(state.entries);
    if(PAGE_MODE==="real"){
      state.entries=shared;
      localStorage.setItem(STATE_KEY,JSON.stringify(state));
    }else{
      // 2D: 設定は自分のキー、出走馬は 3D と共有する v2 の entries へ(v2 の他の中身は触らない)
      localStorage.setItem(STATE_KEY,JSON.stringify(Object.assign({},state,{entries:[]})));
      writeSharedEntries(shared);
    }
  };
  try{
    persist();
  }catch(_){
    // quota超過(画像dataURLが大きい)時は画像を除いて再保存
    try{
      state.entries.forEach(e=>e.img=null);
      persist();
    }catch(_2){}
  }
}
/* ---- 出走馬の共有(2D と 3D)。共有の置き場は umarace-state-v2 の entries ---- */
let sharedEntriesJson="";   // この画面が最後に保存した出走馬(JSON)。空 = まだ保存していない
function readShared(){
  try{
    const s=JSON.parse(localStorage.getItem(SEED_STATE_KEY));
    return s&&typeof s==="object"&&Array.isArray(s.entries)&&s.entries.length?s:null;
  }catch(_){return null;}
}
function writeSharedEntries(list){
  let v2=null;
  try{v2=JSON.parse(localStorage.getItem(SEED_STATE_KEY));}catch(_){}
  if(!v2||typeof v2!=="object")v2={version:2,mode:"real",common:{},classic:{},real:{},extras:{aspectMemo:{}}};
  v2.entries=list;
  localStorage.setItem(SEED_STATE_KEY,JSON.stringify(v2));
}
/* 保存する出走馬を決める。この画面で変えていなければ、他のタブで直した最新のほうを残す
   (別タブで開きっぱなしの古い内容が、直したばかりの名前を上書きしないように) */
function entriesToSave(mine){
  const mj=JSON.stringify(mine);
  if(mj===sharedEntriesJson){const s=readShared();if(s)return s.entries;}
  sharedEntriesJson=mj;
  return mine;
}
/* 別のタブで出走馬が直されたら、この画面にも反映する */
addEventListener("storage",ev=>{
  if(ev.key!==SEED_STATE_KEY||!stateLoaded||isTemp()||!ev.newValue)return;
  let s=null;
  try{s=JSON.parse(ev.newValue);}catch(_){return;}
  if(!s||!Array.isArray(s.entries)||!s.entries.length)return;
  if(JSON.stringify(s.entries)===JSON.stringify(entriesSnapshot()))return;
  entries=normalizeEntries(s.entries);
  sharedEntriesJson=JSON.stringify(entriesSnapshot());
  realDirty=true;classicDirty=true;
  render();
});
function entriesSnapshot(){
  return entries.map(e=>({id:e.id,name:e.name,color:e.color,img:e.img,gate:e.gate,style:e.style,coat:e.coat}));
}
/* 競馬風だけだった頃の保存データ。設定が settings に平置きされていたので振り分ける */
function migrateLegacyState(){
  let old=null;
  try{old=JSON.parse(localStorage.getItem(LEGACY_KEY));}catch(_){}
  if(!old||!Array.isArray(old.entries)||!old.entries.length)return null;
  const s=old.settings||{};
  const pick=ids=>Object.fromEntries(ids.filter(id=>s[id]!=null).map(id=>[id,s[id]]));
  return{version:2,mode:"classic",entries:old.entries,
    common:pick(SETTING_GROUPS.common),classic:pick(SETTING_GROUPS.classic),real:{}};
}
/* 保存データの出走馬を、画面で使う形に整える(不正値は既定に戻す。下限の頭数まで補う) */
function normalizeEntries(raw){
  const list=raw.slice(0,MAX_ENTRIES).map((e,i)=>({
    id:typeof e.id==="string"&&e.id?e.id:newEntryId(),
    name:String(e.name||nameFor(i)).slice(0,10),
    color:/^#[0-9a-fA-F]{6}$/.test(e.color)?e.color:DEFAULT_COLORS[i],
    img:typeof e.img==="string"?e.img:null,
    gate:e.gate,
    style:STYLE_VALUES.includes(e.style)?e.style:"auto",
    // 毛色は「ユーザーが明示的に選んだとき」だけ入る。妥当性は毛色表が読めてから coatOf() が見る
    coat:/^#[0-9a-fA-F]{6}$/.test(e.coat)?e.coat:null,
  }));
  // 保存データが1頭以下でも、必ず下限まで補ってレースが組める状態にする
  while(list.length<MIN_ENTRIES)
    list.push({
      id:newEntryId(),
      name:unusedDefault(DEFAULT_NAMES,list.map(x=>x.name),nameFor(list.length)),
      color:unusedDefault(DEFAULT_COLORS,list.map(x=>x.color),DEFAULT_COLORS[list.length]),
      img:null,gate:list.length+1,style:"auto",coat:null});
  return list;
}
/* 出走表ができる前に本番の準備をした人かどうか(名簿・景品・結果の記録・途中の本番のどれかが残っている)。
   loadState は各キーの定数より先に動くので、キー名を直接書く */
function hasEventData(){
  const read=k=>{try{return JSON.parse(localStorage.getItem(k));}catch(_){return null;}};
  const ro=read("grs_derby_roster_v1");
  if(ro&&((ro.roster&&ro.roster.length)||ro.prizesText))return true;
  return ["grs_derby_log_v1","grs_derby_log_reh_v1"].some(k=>{const l=read(k);return !!(l&&l.length);})||!!read("grs_derby_live_v1");
}
function loadState(){
  let state=null;
  try{state=JSON.parse(localStorage.getItem(STATE_KEY));}catch(_){}
  // 2D ページを初めて開いたときは、分割前の共通データ(出走馬・設定)を写し取って始める
  if(!state&&STATE_KEY!==SEED_STATE_KEY){
    try{state=JSON.parse(localStorage.getItem(SEED_STATE_KEY));}catch(_){}
  }
  // 出走馬は 2D と 3D で共有(v2 の entries)。2D は自分のキーの設定に、共有の出走馬を載せる
  if(state&&PAGE_MODE==="classic"){
    const shared=readShared();
    if(shared)state=Object.assign({},state,{entries:shared.entries});
  }
  let migrated=false;
  if(!state||typeof state!=="object"){
    state=migrateLegacyState();
    migrated=!!state;
  }
  if(state&&Array.isArray(state.entries)&&state.entries.length){
    entries=normalizeEntries(state.entries);
    if(state.extras&&typeof state.extras==="object")
      extras=Object.assign({aspectMemo:{}},state.extras);
    /* 自動で決めただけの毛色まで保存していた時期のデータを一度だけ捨てる。
       それらはユーザーが選んだ値ではないので、残っていると4毛色の均等割りに戻らない */
    if(!extras.coatCleared){
      entries.forEach(e=>e.coat=null);
      extras.coatCleared=true;
    }
    /* 既定の馬体色を入れ替えたときの移行。
       「その位置の過去の既定色そのまま」の馬だけ新しい既定色に差し替える。
       自分で色を選んでいた馬はどの既定とも一致しないので、そのまま残る */
    if(extras.colorPalette!==COLOR_PALETTE_VERSION){
      entries.forEach((e,i)=>{
        if(LEGACY_DEFAULT_COLORS.some(pal=>pal[i]===e.color))e.color=DEFAULT_COLORS[i];
      });
      extras.colorPalette=COLOR_PALETTE_VERSION;
    }
    /* 11頭目以降が「ホース11」のような仮名だった頃の移行。
       その位置の仮名とぴったり同じものだけ、新しい既定名に差し替える。
       自分で名前を付けていた馬は一致しないので、そのまま残る */
    if(!extras.namedDefaults){
      entries.forEach((e,i)=>{ if(e.name==="ホース"+(i+1))e.name=nameFor(i); });
      extras.namedDefaults=true;
    }
    // モードはページで決まる(保存データの mode は見ない)
    // 保存された比率を入れる前に選択肢をそのモードのものに揃える。
    // 順番を逆にすると、そのモード専用の比率(3:4 / 1:1)が弾かれて失われる
    setAspectOptions(toolMode);
    /* どのグループに属するかは後から変わりうる(展開の派手さを共通からclassicへ移した等)。
       読み戻すときは3つのバケツを畳んでから配るので、古い保存データでも値が落ちない */
    const saved=Object.assign({},state.common,state.classic,state.real);
    applyGroup(SETTING_GROUPS.common,saved);
    applyGroup(SETTING_GROUPS.classic,saved);
    applyGroup(SETTING_GROUPS.real,saved);
    // 出走表の前から準備していた人は、これまでどおりの流れにする(出走表は出さない)。一度保存したら、その値に従う
    if(saved.lineupStyle==null&&hasEventData())document.getElementById("lineupStyle").value="off";
    // ファンファーレを入れる前に保存したデータには値がない → 言語の既定にする
    if(saved.fanfare==null)document.getElementById("fanfare").value=IS_I18N?"bugle-1":"grade-1";
    localizeUntouchedDefaults();
    render();
  }else{
    firstVisit=true;
    for(let i=0;i<10;i++)addEntry();   // 初期の出走馬は10頭
    // 英語圏の中継はラッパの招集合図がなじみ深いので、英語版の既定はラッパにする
    document.getElementById("fanfare").value=IS_I18N?"bugle-1":"grade-1";
  }
  stateLoaded=true;
  sharedEntriesJson="";   // 読み込み時の移行で直した分も、最初の保存で書き戻す
  saveState();
  // v2で保存し直せたら旧データは用済み。画像dataURLを二重に抱えないよう消す
  if(migrated){try{localStorage.removeItem(LEGACY_KEY);}catch(_){}}
}
document.getElementById("resetState").onclick=ev=>{
  ev.preventDefault();
  if(!confirm("保存された設定を消して初期状態に戻します。出走馬は2D・3Dで共通のため、どちらも初期状態に戻ります。よろしいですか？"))return;
  // 旧キーが残っていると次回の起動で移行されて復活してしまうので、両方消す
  try{localStorage.removeItem(STATE_KEY);localStorage.removeItem(SEED_STATE_KEY);localStorage.removeItem(LEGACY_KEY);}catch(_){}
  location.reload();
};

/* ================= 描画基盤 ================= */
const cv=document.getElementById("cv"),ctx=cv.getContext("2d");
let W=cv.width,H=cv.height;
/* 書き出しの画質。描画は W×H の座標のまま、キャンバスの実寸だけ PX 倍にする
   (書き出し中だけ。プレビューは常に1倍) */
let PX=1;
function setCanvasScale(s){
  PX=s;
  cv.width=Math.round(W*s);cv.height=Math.round(H*s);
  ctx.setTransform(s,0,0,s,0,0);
}
const ASPECT_SIZES={"16:9":[1280,720],"3:4":[960,1280],"9:16":[720,1280]};
const stageEl=document.querySelector(".umarace .stage");
const aspectEl=document.getElementById("aspect");
const statusEl=document.getElementById("status");
let real3dReady=false;   // real3d.js を読み込んで init() まで終わったか
/* 設定が変わったので次の「レース開始」で組み直す必要がある、という印。
   3Dのレース生成はコースも馬も作り直すので、入力のたびに走らせると重い */
let realDirty=false;
const isOn=id=>document.getElementById(id).value==="on";

/* アスペクト比は2つのツールで選択肢が食い違う。
   3:4 は競馬風だけ、1:1 はリアル競馬風だけが出せる。
   相手側に無い比率を選んでいた場合は 16:9 へ逃がすが、
   選んでいた値は extras.aspectMemo に覚えておいて、戻ってきたら復元する。
   → どちらのツールでも「前に選んだ画面サイズ」がそのまま残る */
const ASPECT_LABELS={
  "16:9":"16:9 横長",
  "3:4" :"3:4 縦長",
  "1:1" :"1:1 正方形",
  "9:16":"9:16 縦長",
};
const ASPECT_OPTIONS={classic:["16:9","3:4","9:16"], real:["16:9","1:1","9:16"]};
function setAspectOptions(mode,prevMode){
  const allowed=ASPECT_OPTIONS[mode];
  const cur=aspectEl.value;
  if(prevMode&&!allowed.includes(cur))extras.aspectMemo[prevMode]=cur;
  aspectEl.innerHTML=allowed
    .map(v=>`<option value="${v}">${ASPECT_LABELS[v]}</option>`).join("");
  const memo=extras.aspectMemo[mode];
  aspectEl.value=allowed.includes(cur) ? cur
    : (memo&&allowed.includes(memo) ? memo : "16:9");
}
/* 選ばれた比率をステージと描画側の両方に反映する。
   レースの破棄はここでは行わない(初期化時にも呼ぶため) */
function applyAspect(){
  const v=aspectEl.value;
  stageEl.dataset.aspect=v;
  if(toolMode==="real"){
    // リアル側は再生位置を保ったまま比率だけ変えられる
    if(real3dReady)Real3D.setView({aspect:v});
  }else{
    const [w,h]=ASPECT_SIZES[v]||ASPECT_SIZES["16:9"];
    cv.width=W=w;cv.height=H=h;
  }
}
aspectEl.onchange=()=>{
  applyAspect();
  if(toolMode==="classic"){
    race=null; // キャンバスの寸法が変わるのでレースは作り直し
    statusEl.textContent="画面サイズを変更しました。「レース開始」を押してください。";
  }
  saveState();
};

/* 音まわりがまだ使えないビルドでは、選択肢は残したまま操作できなくする。
   「何が増えるのか」が見えるようにしておきたいので、項目ごと隠しはしない */
function lockSoundUI(){
  if(SOUND_READY)return;
  const soon=_t("（準備中）");
  // スタート前の演出: ファンファーレだけ選べない(なし・カウントダウンは今までどおり)
  const cd=document.getElementById("countdown");
  const fan=[...cd.options].find(o=>o.value==="fanfare");
  if(fan){fan.disabled=true;fan.textContent+=soon;}
  if(cd.value==="fanfare")cd.value="on";
  document.getElementById("fanfareField").hidden=true;
  // サウンド: パネルごと操作できなくする。音が鳴らない状態と表示を合わせる
  const sfx=document.getElementById("sfx");
  sfx.value="off";sfx.disabled=true;
  const vol=document.getElementById("volume");
  vol.value=0;vol.disabled=true;
  const volVal=document.getElementById("volumeValue");
  if(volVal)volVal.textContent="0%";
  // パネルは演出と同居しているので、見出しではなく「歓声・蹄の音」の項目名に（準備中）を付ける
  const sfxLabel=sfx.closest(".field")?.querySelector("label");
  if(sfxLabel)sfxLabel.textContent+=soon;
  // 音が鳴らないので「音はプレビューでも流れ…」の説明は出さない
  const hint=document.getElementById("soundHint");
  if(hint)hint.hidden=true;
  const listen=document.getElementById("fanfareListen");
  if(listen)listen.disabled=true;
  // BGM も選べなくする
  ["bgm2d","bgm3d"].forEach(n=>{const el=document.getElementById(n);if(el){el.value="none";el.disabled=true;}});
}

// 前回の設定を復元し、以後は設定変更のたびに自動保存
// (アスペクト比の選択肢は loadState の中でモードに合わせて組み直される)
loadState();
lockSoundUI();
// 自動保存。テキストは打つたび、それ以外は変更時。aspect だけはステージの
// 作り直しが要るので上の onchange で個別に扱っている
{
  const watched=[...SETTING_GROUPS.common,...SETTING_GROUPS.classic,...SETTING_GROUPS.real];
  watched.forEach(id=>{
    const el=document.getElementById(id);
    if(!el||id==="aspect")return;
    const isText=el.tagName==="INPUT"&&(el.type==="text"||el.type==="number");
    // 音量・歓声の有無は展開に関係しない。ファンファーレはスタート前の長さだけが変わるので、
    // 競馬風は今のレースのまま前置きだけ付け替える(下の Sound の設定を参照)
    // 馬上アイコンの大きさも見た目だけなので、レースは組み直さず下で今のレースに直接反映する
    const keep=(id==="annSfx"||id==="annSfxVolume"||id==="volume"||id==="fanfareVolume"||id==="bgm2d"||id==="bgm3d"||id==="bgmVolume"||id==="sfxVolume"||id==="sfx"||id==="fanfare"||id==="countdown"||id==="lineupStyle"||id==="lineupSfx"||id==="lineupVolume"||id==="iconSize"||id==="theme");
    el.addEventListener(isText?"input":"change",()=>saveState(keep));
  });
  /* アイコンサイズはドラッグ中もリアルタイムに反映する。
     大きさはレースを作るときに race.iconScale へ写されるので、表示中のレースにも直接入れる
     (毎コマ描き直しているので、一時停止中・ゴール後でもすぐ見た目が変わる) */
  const iconSizeEl=document.getElementById("iconSize");
  const iconSizeValueEl=document.getElementById("iconSizeValue");
  if(iconSizeEl&&iconSizeValueEl){
    const syncIconSizeLabel=()=>{iconSizeValueEl.textContent=iconSizeEl.value+"%";};
    // race は下のほうで let 宣言しているので、読み込み中(syncIconSizeLabel の初回)には触らない
    iconSizeEl.addEventListener("input",()=>{
      syncIconSizeLabel();
      if(race)race.iconScale=(+iconSizeEl.value||100)/100;
    });
    syncIconSizeLabel();
  }
  /* テーマは見た目だけ。描画は毎コマ currentTheme() を見るので、レースは組み直さない。
     レース名がどれかのテーマの既定のままなら、新しいテーマの既定に入れ替える(自分で付けた名前は触らない) */
  document.getElementById("theme").addEventListener("change",e=>{
    const t=currentTheme();
    const rn=document.getElementById("raceName");
    const defaults=THEMES.flatMap(x=>x.raceName);
    const want=t.raceName[IS_I18N?1:0];
    const next=defaults.includes(rn.value)&&rn.value!==want?want:null;
    syncThemeCards();
    if(next){
      rn.value=next;
      if(race){race.name=next;race.introCard=null;}   // 展開は変えずに名前だけ差し替える
      saveState(true);
    }
    window.grsTrack?.("tool_ui_click",{button_id:"theme",button_label:e.target.value});
  });
  // 描画に使う定数(snowT・REINDEER_BODY など)はこのあとで宣言されるので、スクリプトを読み終えてから描く
  queueMicrotask(buildThemeCards);
  // コース(秒数)を選び直したら計測する（テーマと同じ tool_ui_click。button_label=選んだ値）
  ["duration","coursePreset"].forEach(id=>{
    document.getElementById(id)?.addEventListener("change",e=>{
      window.grsTrack?.("tool_ui_click",{button_id:id,button_label:e.target.value});
    });
  });
  // 見た目だけの設定はレースを組み直さず即座に反映する
  ["showMap","showField"].forEach(id=>{
    document.getElementById(id).addEventListener("change",()=>{
      if(toolMode==="real"&&real3dReady)
        Real3D.setView(realViewConfig());
    });
  });
  /* 毛色パターンも見た目だけの切り替え。
     行のUI(自由な色ピッカー ⇔ 毛色4択)と馬の毛色を同時に入れ替える */
  document.getElementById("palette").addEventListener("change",()=>{
    syncCoatMode();
    pushCoatsToReal();
  });
  syncCoatMode();
}

/* ---- 馬のギャロップ描画(サラブレッド体型・3関節脚・砂埃付き) ---- */
/* ===== トナカイ(クリスマステーマ・フラットイラスト風) =====
   首を立てて跳ねるように走る細身の体。影も含めてベタ塗りで、グラデーションは鼻の光だけ。
   体は茶色の数色から馬ごとに選び、馬ごとの色(結果発表の色と同じ)はマフラーに回して見分けられるようにする */
const REINDEER_BODY=["#cf7b3d","#c06f34","#d68a4c","#b9682f","#c87a45"];
function reindeerBody(hex){
  let n=0;for(const c of String(hex))n=(n*31+c.charCodeAt(0))>>>0;
  return REINDEER_BODY[n%REINDEER_BODY.length];
}
function drawReindeer(g,x,y,scale,phase,accent,name,img,imgCache,iconScale){
  g.save();g.translate(x,y);g.scale(scale,scale);
  const t=phase*Math.PI*2;
  const body=reindeerBody(accent), far=shade(body,-42), near=shade(body,-16), cream="#f4e2c4";

  // 雪の上の影と、後脚で蹴り上げる雪煙
  const airborne=Math.sin(t)*0.5+0.5;
  g.fillStyle=`rgba(40,60,100,${0.22-airborne*0.08})`;
  g.beginPath();g.ellipse(4,37,40-airborne*8,6-airborne*2,0,0,7);g.fill();
  const kick=Math.max(0,Math.sin(t+2.6));
  if(kick>0.3){
    g.fillStyle=`rgba(255,255,255,${kick*0.8})`;
    for(let i=0;i<3;i++){g.beginPath();g.arc(-40-i*11-kick*10,30-i*4-kick*6,4+i*3+kick*3,0,7);g.fill();}
  }

  // 跳ねる動き(馬より上下動とピッチを大きく)
  g.translate(0,Math.sin(t)*5.5);g.rotate(Math.sin(t+0.7)*0.09);
  g.lineCap="round";g.lineJoin="round";

  /* 細長い3関節の脚。振りの式は馬と同じで、太さと長さだけ変える */
  const leg=(px,py,ph,front,col)=>{
    const s=t+ph;
    let a1,a2,a3;
    if(front){ a1=0.5+Math.sin(s)*1.0; a2=a1+0.35+Math.max(0,Math.sin(s+1.1))*1.2; a3=a2-0.15+Math.sin(s+1.8)*0.45; }
    else{ a1=-0.5+Math.sin(s)*1.1; a2=a1-0.3-Math.max(0,Math.sin(s+1.0))*1.3; a3=a2+0.2+Math.sin(s+1.7)*0.4; }
    const L1=front?15:16,L2=front?15:16,L3=8;
    const j1x=px+Math.sin(a1)*L1, j1y=py+Math.cos(a1)*L1;
    const j2x=j1x+Math.sin(a2)*L2, j2y=j1y+Math.cos(a2)*L2;
    const j3x=j2x+Math.sin(a3)*L3, j3y=j2y+Math.cos(a3)*L3;
    g.strokeStyle=col;
    g.lineWidth=front?7:8.5;g.beginPath();g.moveTo(px,py);g.lineTo(j1x,j1y);g.stroke();
    g.lineWidth=4.6;g.beginPath();g.moveTo(j1x,j1y);g.lineTo(j2x,j2y);g.stroke();
    g.lineWidth=3.6;g.beginPath();g.moveTo(j2x,j2y);g.lineTo(j3x,j3y);g.stroke();
    g.fillStyle="#3a2416";g.beginPath();g.ellipse(j3x,j3y+1,3.2,2.2,a3*0.4,0,7);g.fill();   // 蹄
  };

  // 奥側の脚
  leg(-24,-2,Math.PI*0.92,false,far);
  leg(20,0,Math.PI*0.42,true,far);

  // 上を向いた短い尻尾(ぴょこぴょこ揺れる)
  g.save();g.translate(-32,-16);g.rotate(Math.sin(t*2)*0.18);
  g.fillStyle=near;
  g.beginPath();g.moveTo(0,0);g.bezierCurveTo(-10,-5,-12,-15,-7,-20);g.bezierCurveTo(-4,-12,0,-7,5,-3);g.closePath();g.fill();
  g.restore();

  // 胴(丸みのある細身のシルエット)
  g.fillStyle=body;
  g.beginPath();
  g.moveTo(-34,-14);
  g.bezierCurveTo(-26,-30,18,-32,28,-24);
  g.bezierCurveTo(36,-18,34,1,22,4);
  g.bezierCurveTo(4,8,-18,8,-30,2);
  g.bezierCurveTo(-38,-2,-38,-10,-34,-14);
  g.closePath();g.fill();
  // 腹側の少し暗い面(ベタ塗りの2トーン)
  g.fillStyle=near;
  g.beginPath();g.moveTo(-30,0);g.bezierCurveTo(-16,7,6,7,22,3);g.bezierCurveTo(10,2,-12,2,-30,0);g.fill();
  // 背中の斑点
  g.fillStyle=shade(body,-30);
  [[-16,-22],[-8,-25],[0,-26],[8,-25],[-12,-17],[-4,-19],[4,-19],[12,-19]].forEach(([sx,sy])=>{g.beginPath();g.arc(sx,sy,1.5,0,7);g.fill();});

  // 首(立てる)とクリーム色の喉
  g.fillStyle=body;
  g.beginPath();g.moveTo(12,-22);g.bezierCurveTo(18,-40,28,-54,38,-62);g.lineTo(50,-55);
  g.bezierCurveTo(42,-44,35,-28,31,-6);g.closePath();g.fill();
  g.fillStyle=cream;
  g.beginPath();g.moveTo(29,-10);g.bezierCurveTo(32,-27,39,-41,46,-51);g.lineTo(50,-49);
  g.bezierCurveTo(44,-39,37,-25,34,-8);g.closePath();g.fill();

  // 頭(頷くように少し揺れる)
  g.save();g.translate(44,-62);g.rotate(Math.sin(t+0.4)*0.04);
  // 角(頭より奥。2本目は暗くして奥行きを出す)
  const antler=(dx,col)=>{
    g.strokeStyle=col;g.lineWidth=2.4;
    g.beginPath();g.moveTo(-1+dx,-8);g.bezierCurveTo(-5+dx,-19,-13+dx,-27,-22+dx,-31);g.stroke();
    g.lineWidth=1.9;
    g.beginPath();g.moveTo(-6+dx,-19);g.lineTo(0+dx,-30);g.stroke();
    g.beginPath();g.moveTo(-13+dx,-26);g.lineTo(-15+dx,-37);g.stroke();
    g.beginPath();g.moveTo(-18+dx,-29);g.lineTo(-27+dx,-28);g.stroke();
  };
  antler(5,"#b89a6e");
  antler(0,"#e0c9a0");
  // 耳
  g.fillStyle=near;
  g.beginPath();g.moveTo(-5,-6);g.bezierCurveTo(-12,-11,-15,-15,-13,-17);g.bezierCurveTo(-9,-15,-5,-11,-2,-8);g.closePath();g.fill();
  // 顔(丸い額から細い鼻先へ)
  g.fillStyle=body;
  g.beginPath();g.moveTo(-6,-2);g.bezierCurveTo(0,-11,14,-11,20,-3);g.lineTo(31,3);
  g.bezierCurveTo(31,9,22,11,12,9);g.bezierCurveTo(2,9,-6,6,-6,-2);g.closePath();g.fill();
  g.fillStyle=cream;   // 口元
  g.beginPath();g.moveTo(16,7);g.bezierCurveTo(22,10,28,9,31,5);g.lineTo(31,7);g.bezierCurveTo(26,12,20,12,16,9);g.closePath();g.fill();
  g.fillStyle="#2a190e";g.beginPath();g.arc(10,-2,1.7,0,7);g.fill();   // 目
  // 光る赤い鼻
  const glow=g.createRadialGradient(32,4,0,32,4,10);
  glow.addColorStop(0,`rgba(255,90,70,${0.5+Math.sin(t*2)*0.15})`);glow.addColorStop(1,"rgba(255,90,70,0)");
  g.fillStyle=glow;g.beginPath();g.arc(32,4,10,0,7);g.fill();
  g.fillStyle="#d8302c";g.beginPath();g.arc(32,4,3.8,0,7);g.fill();
  g.fillStyle="rgba(255,255,255,.7)";g.beginPath();g.arc(31,2.6,1.1,0,7);g.fill();
  g.restore();

  // マフラー(馬ごとの色)。巻いた部分と、うしろへなびく端。端には房
  const wob=Math.sin(t*2)*2.5;
  g.fillStyle=accent;
  g.beginPath();g.moveTo(15,-29);g.lineTo(31,-41);g.lineTo(37,-31);g.lineTo(21,-19);g.closePath();g.fill();
  g.beginPath();g.moveTo(20,-28);g.bezierCurveTo(8,-30+wob,-2,-26+wob,-12,-30+wob*1.6);
  g.lineTo(-11,-23+wob*1.6);g.bezierCurveTo(-1,-19+wob,9,-22+wob,21,-21);g.closePath();g.fill();
  g.fillStyle="rgba(255,255,255,.35)";   // 編み目の線
  g.beginPath();g.moveTo(19,-28);g.lineTo(33,-38.5);g.lineTo(34.5,-36);g.lineTo(20.5,-25.5);g.closePath();g.fill();
  g.fillStyle="rgba(0,0,0,.18)";
  for(let k=0;k<3;k++){const fx=-4-k*3;g.fillRect(fx,-28+wob*1.3,1.4,6);}
  g.strokeStyle=accent;g.lineWidth=1.4;   // 房
  for(let k=0;k<4;k++){const fy=-29.5+k*2+wob*1.6;g.beginPath();g.moveTo(-11.5,fy);g.lineTo(-16,fy+1+wob*0.3);g.stroke();}
  // マフラーの縁(白い服やごく淡い色でも雪の上で見えるように)
  g.strokeStyle="rgba(0,0,0,.25)";g.lineWidth=1;
  g.beginPath();g.moveTo(15,-29);g.lineTo(31,-41);g.lineTo(37,-31);g.lineTo(21,-19);g.closePath();g.stroke();

  // 手前の脚
  leg(-22,0,Math.PI*0.5,false,near);
  leg(23,2,0,true,near);

  // 背中のアイコン画像
  if(img&&imgCache.ok){
    const r=18*(iconScale||1);
    g.save();g.beginPath();g.arc(2,-40,r,0,7);g.closePath();g.clip();
    g.drawImage(imgCache.el,2-r,-40-r,r*2,r*2);g.restore();
    g.strokeStyle="#fff";g.lineWidth=3;g.beginPath();g.arc(2,-40,r,0,7);g.stroke();
  }
  // 名前ラベル(角の上に出す)
  if(name&&name.trim().length>0){
    g.font="bold 15px 'Hiragino Kaku Gothic ProN',sans-serif";
    const w=g.measureText(name).width;
    g.fillStyle="rgba(0,0,0,.55)";
    roundRect(g,10-w/2-7,-122,w+14,20,5);g.fill();
    g.fillStyle="#fff";g.textAlign="center";g.fillText(name,10,-107);
  }
  g.restore();
}
function drawHorse(g,x,y,scale,phase,color,name,img,imgCache,iconScale){
  g.save();g.translate(x,y);g.scale(scale,scale);
  const t=phase*Math.PI*2;

  // 地面の影(滞空時は小さく薄く)
  const airborne=Math.sin(t)*0.5+0.5;
  g.fillStyle=`rgba(0,0,0,${0.28-airborne*0.1})`;
  g.beginPath();g.ellipse(2,36,44-airborne*8,7-airborne*2,0,0,7);g.fill();

  // 砂埃(後脚の蹴り出しタイミングで発生)
  const kick=Math.max(0,Math.sin(t+2.6));
  if(kick>0.3){
    g.fillStyle=`rgba(180,160,120,${kick*0.35})`;
    for(let i=0;i<3;i++){
      const dx=-46-i*12-kick*10,dy=30-i*4-kick*6;
      g.beginPath();g.arc(dx,dy,5+i*3+kick*4,0,7);g.fill();
    }
  }

  // ギャロップの上下動+体幹ピッチ(伸びで前下がり、収縮で起き上がる)
  const bounce=Math.sin(t)*4;
  const pitch=Math.sin(t+0.7)*0.07;
  g.translate(0,bounce);g.rotate(pitch);

  const dark=shade(color,-38),mid=shade(color,-18),lite=shade(color,26);
  g.lineCap="round";g.lineJoin="round";

  /* 3関節脚: 付け根→膝/飛節→球節→蹄。角度をキーフレーム的に合成 */
  const leg=(px,py,ph,front,back9)=>{
    const s=t+ph;
    let a1,a2,a3;
    if(front){
      a1= 0.45+Math.sin(s)*0.95;                    // 肩からの振り
      a2= a1+0.35+Math.max(0,Math.sin(s+1.1))*1.15; // 膝の折り
      a3= a2-0.15+Math.sin(s+1.8)*0.45;             // 球節のしなり
    }else{
      a1=-0.5+Math.sin(s)*1.05;                     // 股関節:大きく後方へ
      a2= a1-0.3-Math.max(0,Math.sin(s+1.0))*1.25;  // 飛節は逆向きに折れる
      a3= a2+0.2+Math.sin(s+1.7)*0.4;
    }
    const L1=front?15:17,L2=front?14:15,L3=7;
    const j1x=px+Math.sin(a1)*L1, j1y=py+Math.cos(a1)*L1;
    const j2x=j1x+Math.sin(a2)*L2, j2y=j1y+Math.cos(a2)*L2;
    const j3x=j2x+Math.sin(a3)*L3, j3y=j2y+Math.cos(a3)*L3;
    const c=back9?shade(color,-48):dark;
    g.strokeStyle=c;
    g.lineWidth=front?7.5:9.5;                      // 太→細のテーパー
    g.beginPath();g.moveTo(px,py);g.lineTo(j1x,j1y);g.stroke();
    g.lineWidth=5;
    g.beginPath();g.moveTo(j1x,j1y);g.lineTo(j2x,j2y);g.stroke();
    g.strokeStyle=back9?shade(color,-30):mid;
    g.lineWidth=4;
    g.beginPath();g.moveTo(j2x,j2y);g.lineTo(j3x,j3y);g.stroke();
    // 蹄(台形)
    g.fillStyle="#241c14";
    g.save();g.translate(j3x,j3y);g.rotate(a3*0.4);
    g.beginPath();g.moveTo(-3.5,-2);g.lineTo(3.5,-2);g.lineTo(4.2,3);g.lineTo(-4.2,3);g.closePath();g.fill();
    g.restore();
  };

  // ── 奥側の脚(暗く・先に描く) ──
  leg(-26,4,Math.PI*0.92,false,true);
  leg(22,6,Math.PI*0.42,true,true);

  // ── 尻尾(流線・3本ストランド) ──
  for(let i=0;i<3;i++){
    g.strokeStyle=shade(color,-46+i*6);g.lineWidth=4-i*0.8;
    g.beginPath();g.moveTo(-38,-14+i*2);
    g.quadraticCurveTo(-52,-12+Math.sin(t*2+i)*3+i*3,-64,-4+Math.sin(t*2+1+i)*5+i*4);
    g.stroke();
  }

  // ── 胴体シルエット(サラブレッドのライン) ──
  const body=new Path2D();
  body.moveTo(-36,-20);                              // 尻(croup)上端
  body.bezierCurveTo(-26,-27,-8,-25, 6,-23);         // 背中→キ甲
  body.bezierCurveTo(14,-24,20,-27,26,-30);          // キ甲→首の付け根
  body.bezierCurveTo(34,-34,44,-38,52,-37);          // 首上ライン(前傾)
  body.lineTo(56,-30);
  body.bezierCurveTo(48,-24,40,-16,34,-8);           // 喉〜胸前
  body.bezierCurveTo(30,-2,26,2,20,4);               // 胸下
  body.bezierCurveTo(8,8,-6,8,-16,4);                // 腹の巻き上がり
  body.bezierCurveTo(-26,1,-34,-6,-38,-12);          // 後躯下
  body.closePath();
  const bg=g.createLinearGradient(0,-38,0,10);
  bg.addColorStop(0,lite);bg.addColorStop(0.45,color);bg.addColorStop(1,dark);
  g.fillStyle=bg;g.fill(body);

  // 筋肉の陰影
  g.fillStyle="rgba(255,255,255,.10)";
  g.beginPath();g.ellipse(-22,-12,13,10,-.3,0,7);g.fill(); // 後躯の丸み
  g.beginPath();g.ellipse(22,-14,10,8,.4,0,7);g.fill();    // 肩
  g.fillStyle="rgba(0,0,0,.12)";
  g.beginPath();g.ellipse(0,-4,16,7,0,0,7);g.fill();       // 腹側の影

  // ── 頭部 ──
  g.save();
  g.translate(56,-33);g.rotate(0.5+Math.sin(t+0.4)*0.03);  // 低い頭+微揺れ
  const hg=g.createLinearGradient(0,-8,0,8);
  hg.addColorStop(0,lite);hg.addColorStop(1,mid);
  g.fillStyle=hg;
  g.beginPath();
  g.moveTo(-4,-6);
  g.bezierCurveTo(6,-8,14,-6,20,-1);   // 鼻梁
  g.lineTo(21,3);
  g.bezierCurveTo(15,6,6,7,-2,6);      // 顎ライン
  g.closePath();g.fill();
  g.fillStyle="#241c14";g.beginPath();g.ellipse(18,1,1.6,2,0,0,7);g.fill(); // 鼻孔
  g.strokeStyle="rgba(0,0,0,.4)";g.lineWidth=1;
  g.beginPath();g.moveTo(20,4);g.lineTo(15,5);g.stroke();  // 口
  g.fillStyle="#fff";g.beginPath();g.ellipse(3,-3,2.6,2.2,0,0,7);g.fill();
  g.fillStyle="#181310";g.beginPath();g.arc(3.8,-3,1.5,0,7);g.fill();      // 目
  g.fillStyle=mid;
  g.beginPath();g.moveTo(-3,-6);g.quadraticCurveTo(-9,-13,-11,-15);g.lineTo(-6,-8);g.closePath();g.fill();
  g.fillStyle=dark;
  g.beginPath();g.moveTo(-6,-5);g.quadraticCurveTo(-12,-11,-14,-13);g.lineTo(-9,-6);g.closePath();g.fill(); // 耳2枚
  g.fillStyle="rgba(255,255,255,.85)";
  g.beginPath();g.moveTo(2,-6);g.lineTo(9,-4);g.lineTo(10,-2);g.lineTo(3,-4);g.closePath();g.fill(); // 流星
  g.restore();

  // ── たてがみ(なびく4ストランド) ──
  for(let i=0;i<4;i++){
    g.strokeStyle=shade(color,-50+i*5);g.lineWidth=3.4-i*0.5;
    const wob=Math.sin(t*2+i*0.9)*2.5;
    g.beginPath();g.moveTo(52-i*2,-35+i*1.5);
    g.quadraticCurveTo(40-i*3,-34+wob,28-i*4,-26+wob*1.4+i*2);
    g.stroke();
  }

  // ── 手前側の脚 ──
  leg(-24,6,Math.PI*0.5,false,false);
  leg(25,8,0,true,false);

  // ゼッケン(騎手位置に画像 or 番号丸)。大きさは設定パネルの「馬上アイコンの大きさ」(iconScale)で調整
  if(img&&imgCache.ok){
    // ゼッケン画像(鞍の位置に騎手アイコン風)。中心(4,-34)を基準に拡大縮小する
    const r=20*(iconScale||1);
    g.save();
    g.beginPath();g.arc(4,-34,r,0,7);g.closePath();g.clip();
    g.drawImage(imgCache.el,4-r,-34-r,r*2,r*2);
    g.restore();
    g.strokeStyle="#fff";g.lineWidth=3;
    g.beginPath();g.arc(4,-34,r,0,7);g.stroke();
  }
  // 名前ラベル(名前が1文字も無ければ、黒背景ごと何も描かない)
  if(name&&name.trim().length>0){
    g.font="bold 15px 'Hiragino Kaku Gothic ProN',sans-serif";
    const w=g.measureText(name).width;
    g.fillStyle="rgba(0,0,0,.55)";
    roundRect(g,-w/2-7,-72,w+14,20,5);g.fill();
    g.fillStyle="#fff";g.textAlign="center";g.fillText(name,0,-57);
  }
  g.restore();
}
function shade(hex,amt){
  const n=parseInt(hex.slice(1),16);
  let r=(n>>16)+amt,gg=((n>>8)&255)+amt,b=(n&255)+amt;
  r=Math.max(0,Math.min(255,r));gg=Math.max(0,Math.min(255,gg));b=Math.max(0,Math.min(255,b));
  return `rgb(${r},${gg},${b})`;
}
function roundRect(g,x,y,w,h,r){
  g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);
  g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();
}

/* ================= レースエンジン ================= */
// 速度・テンポ統一: スクロール速度は常に15秒レース基準(約733px/s)。
// レース時間が長い場合はコース自体が長くなる(=同じ速さで長く走る)
const BASE_SPEED=11000/15;
let COURSE=11000; // buildRace()でレース時間×BASE_SPEEDに再計算される
let race=null,rafId=null,paused=false;
let timelineDragging=false,resumeAfterSeek=false;

/* レース設定をDOMから1か所で読み取る。
   2つのツールで共有する唯一の入口にしておくと、リアル競馬風(3D)側も
   同じ値を見るだけで済み、設定の解釈が食い違わない。
   entries とこの戻り値が、そのままエンジンへの入力になる */
const __grsMark_8f3a2e91_b = "GRS-HRM-8f3a2e91";
function raceConfig(){
  const v=id=>{const el=document.getElementById(id);return el?el.value:null;};
  return{
    duration:+v("duration"),
    drama:+v("drama"),
    countdown:v("countdown")==="on",
    aspect:v("aspect"),
    captions:v("captions")==="on",
    iconSize:+(v("iconSize")||100),
    name:v("raceName")||_t("ランキング杯"),
    board:{
      title:v("boardTitle")||_t("結果発表"),
      color:v("boardColor")==="on",
      image:v("boardImage")==="on",
      margin:v("boardMargin")==="on",
    },
  };
}

/* internal build marker — do not remove */
const __grsMark_8f3a2e91_a = "GRS-HRM-8f3a2e91";
function buildRace(){
  const cfg=raceConfig();
  const dur=cfg.duration;
  const drama=cfg.drama;
  COURSE=Math.round(BASE_SPEED*dur); // どの長さでも走行速度は同一
  const ranked=currentOrder();   // 着順に並べた出走馬(ランダムなら抽選の結果)
  const n=ranked.length;
  /* 各馬のゴール時刻: 1位→最下位をこの秒数に広げる。指数>1で上位は接戦・下位ほど差が開く。
     秒 × BASE_SPEED(733px/s) がそのままゴール時の隊列の開き[px]になり、
     着差の表記もこの間隔から決まる。

     0.6秒(440px)では16頭ぶんの間隔が1頭あたり0.25馬身しかなく、
     掲示板がハナとアタマだけで埋まっていた。
     上限は「1着がゴールした瞬間に最後方の馬と名前ラベルまで画面に入っていること」。
     ゴール板は画面の75%の位置に止まり、名前ラベルは馬の中心から左へ最大82px出るので、
     使えるのは 0.75W-85 [px]。実測でこれを使い切るのが 16:9 で 0.78秒(572px)。
     9:16 は横幅が720pxしかなく同じ幅を置けないため、W で頭打ちにする
     (比率を変えるとレース自体が作り直されるので、着差も変わってよい) */
  const FINISH_SPREAD=0.78*Math.min(1,W/900);
  const horses=ranked.map((e,i)=>{
    const frac=n>1?i/(n-1):0;
    const finish=dur+FINISH_SPREAD*Math.pow(frac,1.6);
    const imgCache={ok:false,el:null};
    if(e.img){const im=new Image();im.onload=()=>imgCache.ok=true;im.src=e.img;imgCache.el=im;}
    // ランダム仕掛けイベント: 15秒あたり2〜3回のテンポを全レース長で維持
    const events=[];
    const evCount=Math.max(2,Math.round((dur/15)*(2+Math.random()*1.5)));
    for(let k=0;k<evCount;k++){
      events.push({
        at:0.08+Math.random()*0.62,
        len:0.08+Math.random()*0.10,
        power:(Math.random()<0.5?1:-1)*(0.7+Math.random()*0.9)
      });
    }
    // 潜伏度: 上位馬ほど「ゴール直前まで後方に隠れて最後に差す」傾向を強くランダム付与
    // → 90%地点の見た目の先頭と最終結果が一致しにくくなり、意外性が生まれる
    const rankFactor=1-(i/Math.max(1,n-1)); // 1位=1 → 最下位=0
    const lag=(0.35+Math.random()*0.65)*rankFactor + Math.random()*0.15;
    return{
      ...e,rank:i+1,finishT:finish,
      pos:0,v:0,phase:Math.random(),
      seedA:Math.random()*10,seedB:Math.random()*10,
      // 脚質の強さ(0=追込寄り〜1=逃げ寄り)。競馬風では毎回ランダムに振る。
      // 出走馬が持つ e.style(リアル競馬風で使う"逃げ"などの文字列)とは別物なので、
      // spread で上書きされないよう名前を分けている
      styleRnd:Math.random(),
      events,lag,imgCache
    };
  });
  /* スタート前: 出走前シーン(ファンファーレ＋出馬表) → カウントダウン(3秒) → スタート。
     t<0 がスタート前。cd=カウントダウンの秒数、introSec=出走前シーンの秒数 */
  const cd=cfg.countdown?3:0;
  const introSec=introSecFor();
  const t0=-(cd+introSec);
  return{horses,dur,drama,
    t:t0,t0,vt:0,cd,introSec,introCard:null,endT:Math.max(...horses.map(h=>h.finishT)),
    done:false,goalOrder:[],slowmo:1,
    captions:cfg.captions,
    iconScale:(cfg.iconSize||100)/100,
    name:cfg.name,
    board:cfg.board};
}

function stepRace(dt){
  const R=race;
  R.vt+=dt;        // 動画の経過時間(スローでも等速)。音の再生位置に使う
  R.t+=dt*R.slowmo;
  if(R.t<0)return; // スタート前(出走前シーン・カウントダウン)
  const t=R.t;
  let prevPos=Infinity; // 一つ上位(rank-1)の馬の現在位置。終盤の順序ロックに使用
  for(const h of R.horses){
    /* ゴール済みの馬は理想位置への補正をやめ、そのままの脚色で走り抜ける。
       線の上で止めると、2着以下の争いが続いている間ずっと置物のように
       立っていることになる。カメラはゴール板の手前で止まるので、
       走り抜けた馬はそのまま画面右へ消える */
    if(h.goalTime!=null){h.pos+=h.v*dt*R.slowmo;prevPos=h.pos;continue;}
    const prog=t/h.finishT; // この馬の理想進捗
    const base=COURSE/h.finishT;
    /* --- 終盤の見え方について ---
       以前は「ゴールの数秒前には全馬が着順どおりに整列し、その隊列のまま
       流れていく」画になっていた。原因は3つあり、下で順に手当てしている。
         1. 揺らぎ(freedom)が prog^3.2 で終盤に消える → 残り数秒が無風になる
         2. 着差ぶんの間隔(梯子)を道中からフルに張っている → 画面に収める
            ための隊列制限とほぼ同じ幅を占め、揺らぎを足す余地が無い(spreadW)
         3. 揺らぎが速度側にしか無い → 終盤の強い引き寄せに打ち消される(jostle)
       いずれも畳み終わる時刻を各馬の finishT 基準にしてあるので、
       1着が線を越えた時点でも2着以下はまだ畳み終わっておらず、
       後方の争いは最後まで動く。
       着順そのものは下の着順ゲートが保証する。ここは見た目だけの調整 */
    const remainT=Math.max(0,h.finishT-t);
    const SETTLE_T=0.55;  // 自分のゴール手前この秒数で揺らぎを消し切る
    const HOLD_T=1.05;    // ここまでは揺らぎを残す
    const ss=x=>{const u=Math.min(1,Math.max(0,x));return u*u*(3-2*u);};
    const hold=ss((remainT-SETTLE_T)/(HOLD_T-SETTLE_T));
    // ノイズ:序盤〜中盤は大きく自由に。終盤も自分のゴール直前まで6割残す
    const freedom=Math.max(1-Math.pow(prog,3.2), 0.60*hold);
    const noise=(Math.sin(t*1.1+h.seedA)+Math.sin(t*2.1+h.seedB)*0.7+Math.sin(t*0.45+h.seedA*2)*0.9);
    // 脚質:逃げは序盤+、追込は序盤-終盤+(強め)
    const styleBias=(0.5-h.styleRnd)*Math.cos(Math.min(prog,1)*Math.PI)*2.2;
    // 仕掛けイベント:区間中はサインカーブで滑らかに増減
    let evBoost=0;
    for(const ev of h.events){
      const local=(prog-ev.at)/ev.len;
      if(local>0&&local<1)evBoost+=ev.power*Math.sin(local*Math.PI);
    }
    let v=base*(1
      +freedom*R.drama*0.075*noise      // 揺らぎ ±7%前後
      +freedom*R.drama*0.06*styleBias   // 脚質差を強化
      +freedom*R.drama*0.11*evBoost);   // 仕掛けの伸び/失速をはっきり
    // 収束補正:理想位置に「潜伏オフセット」を加える。
    // 潜伏解除は実時間基準(残り約1.8秒)→ どのレース長でもラストの
    // 差し切り演出は15秒レースと同じ秒数・同じテンポになる
    const HIDE_T=1.8;
    const hide=Math.min(1,remainT/HIDE_T);
    const hideS=hide*hide*(3-2*hide);                            // smoothstep
    const lagPx=h.lag*BASE_SPEED*15*0.010;
    /* 終盤のもみ合い。理想位置そのものを馬ごとに前後させる。
       速度に揺らぎを足す形（freedom側）は終盤の強い引き寄せに打ち消され、
       打ち消されない強さにするとゴールに間に合わなくなる。理想位置を
       揺らせば引き寄せが「揺れごと」追いかけるので、両立できる。
       着差は上位ほど僅差になる設計(finishT が frac^1.6)なので、
       隣との間隔も先頭付近は約10px・最後方は約50pxと開きがある。
       振れ幅もそれに合わせて後ろほど大きくしないと、後方だけ
       梯子どおりに整列したままになる。

       振れ幅は「自分のゴールまでに戻し切れる量」(残り秒数×100px/s)で頭打ちに
       する。こうすると振れは線に着く瞬間まで残りつつ、必ず0に収束するので、
       着順もゴールのタイミングもズレない。窓を一律に閉じる作りだと、
       1着がゴールする頃には2着以下も畳み終わっていて、
       「1着通過後に2着争いが動く」画にならなかった */
    const rankFrac=(h.rank-1)/Math.max(1,R.horses.length-1);
    const jostleAmp=Math.min(60*(0.6+0.9*rankFrac)*(0.55+0.45*R.drama),remainT*100)
                   *ss((4.0-remainT)/1.5);
    const jostle=jostleAmp*(Math.sin(t*1.0+h.seedA*3.1)*0.75
                           +Math.sin(t*2.0+h.seedB*2.3)*0.25);
    /* 隊列の伸び。実際のレースと同じで、道中は固まって走り直線で縦に伸びる。
       着差ぶんの間隔(=着順どおりの梯子)は最終的に約440px あり、
       画面に収めるための隊列制限(±250px)とほぼ同じ幅なので、
       道中からこの梯子を張っていると揺らぎを足す余地がまったく無く、
       整列した状態のまま走ることになっていた。
       道中は梯子を半分に詰め、自分のゴールまでの残り SPREAD_T 秒で等倍へ戻す。
       残り0で必ず等倍になるうえ smoothstep の傾きも0なので、
       ゴールの着差・着順は設定どおりのまま */
    const SPREAD_T=3.0, SPREAD_MID=0.5;
    const spreadW=1-(1-SPREAD_MID)*ss(remainT/SPREAD_T);
    const tt=Math.min(t,h.finishT);
    const sched=COURSE*tt/R.dur;                        // 全馬共通の基準
    const ladder=COURSE*tt*(1/h.finishT-1/R.dur);       // 着順ぶんの後退(≦0)
    const ideal=sched+ladder*spreadW-lagPx*hideS+jostle;
    const gap=ideal-h.pos;
    /* 潜伏を解くぶんの速度をあらかじめ足しておく(フィードフォワード)。
       理想位置は解除中だけ base より速く進むので、引き寄せ(gap*urgency)
       だけに任せると差が開いたまま追従し、ゴールが遅れて着順ゲートで
       足止めされる。ここは d(ideal)/dt の増分ぶん */
    v+=lagPx*6*hide*(1-hide)/HIDE_T;
    /* 引き寄せの強さは従来どおり。ここを弱めると理想位置に追従できず、
       全馬がゴールに遅れて着順ゲートで足止めされる。
       「並びが早く決まる」問題は引き寄せの強さではなく、
       引き寄せ先(理想位置)が早くから着順どおりだったことが原因なので、
       直すのは上の spreadW と jostle の側 */
    const urgency=0.15+7.0*Math.pow(Math.min(prog,1),6);
    v+=gap*urgency*0.45;
    // 速度クランプ:ベース±18%。等速感は保ちつつ差の付き方は速く
    h.v=Math.max(base*0.82,Math.min(base*1.18,v));
    // 隊列の最大幅を制限(狭幅の9:16などでも全馬を等倍のまま画面に収める)。
    // 前フレームの集団中心から離れすぎた馬は、前に出過ぎなら減速・遅れなら加速する。
    // 速度は常に正(=前進)のままなので画面上で急に後退しない。
    // 自分のゴールが近づいたら着順収束を最優先するため効果をフェードアウトし、着順(=設定順)を守る。
    // ここも残り秒数基準。prog基準だと終盤の1/4で制限が外れ、
    // 揺らぎを残したぶん隊列が広がって画面からはみ出しやすかった。
    const bandGate=ss((remainT-HOLD_T)/0.9);
    if(R.packMid!=null&&bandGate>0){
      const dev=h.pos-R.packMid;
      const half=BASE_SPEED*0.34;                    // 中心から±約250px → 全幅約500px目安
      if(dev>half)h.v=Math.min(h.v,base*(1-(0.18+0.30*Math.min(1,(dev-half)/half))*bandGate));      // 出過ぎは減速
      else if(dev<-half)h.v=Math.max(h.v,base*(1+(0.18+0.60*Math.min(1,(-dev-half)/half))*bandGate));// 遅れは加速
    }
    h.pos+=h.v*dt*R.slowmo;
    // 着順ゲート: 一つ上位(rank-1)の馬が先にゴールするまで、この馬はゴール線の手前で待つ。
    // 位置は動かさず通過順だけを制御するため見た目のスナップが無く、
    // 隊列制限や展開の揺らぎに関わらず着順=設定順を必ず保証する(写真判定風の詰め)。
    if(h.pos>=COURSE&&prevPos>=COURSE){
      h.pos=COURSE;
      h.goalTime=R.t;
      R.goalOrder.push(h);
    }else if(h.pos>=COURSE){
      h.pos=COURSE-1.5;                              // 上位馬が未ゴールの間は僅かに手前で待機
    }
    prevPos=h.pos;
  }
  // 次フレームの隊列幅制限用に、走行中の馬の集団中心を記録。
  {
    const running=R.horses.filter(h=>h.pos<COURSE);
    R.packMid=running.length?(Math.max(...running.map(h=>h.pos))+Math.min(...running.map(h=>h.pos)))/2:null;
  }
  // ゴール直前スローモーション(先頭が残り約0.75秒分の距離から徐々に・最後は0.3倍速)
  const lead=Math.max(...R.horses.map(h=>h.pos));
  const slowZone=BASE_SPEED*0.75;
  if(!R.done&&R.goalOrder.length===0&&lead>COURSE-slowZone){
    const k=(lead-(COURSE-slowZone))/slowZone;
    R.slowmo=1-(0.7*k);
  }
  if(R.goalOrder.length>0)R.slowmo=Math.min(1,R.slowmo+dt*0.6);
  if(R.goalOrder.length===R.horses.length&&!R.done){
    R.done=true;R.doneAt=clockNow();
    if(!R.seeking&&!exportActive){
      updateStartBtn();
      if(window.GRSExportCTA&&!liveMode)GRSExportCTA.showEnd();   // 本番中は書き出しの案内を出さない
      statusEl.textContent="ゴール！もう一度走らせると展開が変わります。";
    }
  }
}

/* ================= 実況テロップ ================= */
function commentary(R){
  if(R.t<0)return "まもなくスタート!";
  const sorted=[...R.horses].sort((a,b)=>b.pos-a.pos);
  const lead=sorted[0];
  const p=lead.pos/COURSE;
  if(p<0.05)return "各馬一斉にスタート!";
  if(p<0.3)return `先頭は${lead.name}!${sorted[1].name}が続く!`;
  if(p<0.55)return `${lead.name}がレースを引っ張る展開!`;
  if(p<0.8)return `第4コーナーを回った!先頭${lead.name}!`;
  if(p<0.97)return `最後の直線!${lead.name}か!?${sorted[1].name}が迫る!`;
  return "ゴール前!接戦だーッ!!";
}

/* ================= 描画ループ ================= */
let lastTs=null;
let wmX=null; // 透かしのスクロール位置(nullなら右端から開始)
function loop(ts){
  rafId=requestAnimationFrame(loop);
  if(exportActive){lastTs=null;return;} // 書き出し中はコマを書き出し側が描く
  if(lastTs==null)lastTs=ts;
  const dt=Math.min(0.05,Math.max(0,(ts-lastTs)/1000)||0);lastTs=ts;
  if(race&&!race.done&&!paused)stepRace(dt);
  draw(paused?0:dt); // 一時停止中はカメラ・脚・透かしも完全に静止させる
  // 3D(real)のタイムラインは Real3D の frame イベントが書く。ここで書くと、
  // 先に流した2Dレースの時刻で毎コマ上書きしてしまう
  if(toolMode==="classic"&&race&&!timelineDragging)syncTimeline();
  if(toolMode==="classic")
    Sound.sync({marks:race&&race.marks,running:!!race&&!race.done&&!paused,sec:race?race.vt:0,ended:!!race&&race.done});
}
// シーク時も再生時と同じ式でカメラを積分する(draw内から切り出し)
function updateCam(R,dt){
  if(R.cam==null){R.cam=0;R.camV=COURSE/R.dur;}
  if(R.t>=0&&!R.done){
    R.cam+=R.camV*dt*R.slowmo;                       // 等速前進
    const packMid=(Math.max(...R.horses.map(h=>h.pos))+Math.min(...R.horses.map(h=>h.pos)))/2;
    const target=packMid-W*0.42;                     // 集団中心を画面42%に(後方に余白を確保)
    R.cam+=(target-R.cam)*Math.min(1,dt*1.1);        // 追従を少し強めてカメラのドリフトを抑制
  }
}
function draw(dt){
  const R=race;
  // カメラ:一定速で流れるパン(TV中継のトラッキングカメラ)。
  // 基本は平均ベース速度で等速前進し、集団中心とのズレだけを
  // ごくゆるやかに補正 → スクロール速度はほぼ一定に見える
  let camX=0;
  if(R){
    updateCam(R,dt);
    camX=Math.max(0,Math.min(R.cam,COURSE-W*0.75));
  }
  const theme=currentTheme(), course=COURSES[theme.course];
  snowT+=dt;
  course.back(ctx,W,H,camX,R);
  // 馬(レーンは枠順=gateで決まる。リスト順は最終着順)
  if(R){
    const lanes=R.horses.length;
    const drawOrder=[...R.horses].sort((a,b)=>(a.gate||0)-(b.gate||0)); // 奥→手前
    drawOrder.forEach(h=>{
      const lane=(h.gate??1)-1;
      const laneY=H*0.52+((lane+0.5)/lanes)*H*0.40;
      const scale=0.96+((lane+0.5)/lanes)*0.08;
      const x=h.pos-camX;
      const running=h.goalTime==null&&R.t>=0;   // 走り抜けている馬も脚を回し続ける
      // ケイデンスほぼ一定:全馬同じピッチで脚を回し、速度差はストライド(位置)の差として現れる。
      // 速度連動は1割だけ残して微妙な脚色の違いを表現
      if(running){
        const base=COURSE/h.finishT;
        const cadence=3.4*(0.88+0.12*(h.v/base));
        h.phase=(h.phase+dt*R.slowmo*cadence)%1;
      }
      RUNNERS[theme.runner](ctx,x,laneY,scale,h.phase,h.color,h.name,h.img,h.imgCache,R.iconScale);
    });
  }
  if(course.front)course.front(ctx,W,H,camX);
  // 上部バー(レース名)
  ctx.fillStyle=course.bar;
  ctx.fillRect(0,0,W,52);
  ctx.fillStyle="#c9a227";ctx.fillRect(0,52,W,3);
  ctx.font="bold 24px 'Hiragino Kaku Gothic ProN',sans-serif";
  ctx.fillStyle="#f2ecd9";ctx.textAlign="left";
  ctx.fillText(R?R.name:_t("格付けダービー"),20,35,W-40);
  // 透かし(右下から左へ流れ続ける。動画にも焼き込まれる。書き出し画面で「なし」なら描かない)
  if(!(exportNoMark===null?previewNoMark():exportNoMark)){
  ctx.save();
  // 画面録画で持ち出されても消しにくいよう、3D版と同じく大きめ・はっきりめにする
  ctx.font="bold 52px 'Hiragino Kaku Gothic ProN',sans-serif";
  const wmText=_t("GraphRace Studio 格付けダービー");
  const wmW=ctx.measureText(wmText).width;
  if(wmX==null)wmX=W;
  wmX-=dt*90;
  if(wmX<-wmW)wmX=W;
  ctx.globalAlpha=.5;
  ctx.textAlign="left";ctx.lineJoin="round";
  ctx.lineWidth=7;ctx.strokeStyle="rgba(0,0,0,.6)";
  ctx.strokeText(wmText,wmX,H-26);
  ctx.fillStyle="#fff";
  ctx.fillText(wmText,wmX,H-26);
  ctx.restore();
  }
  // 実況テロップ(設定で非表示にできる)。出走前シーンのあいだは出馬表を見せるので出さない
  if(R&&!R.done&&R.captions&&R.t>=-R.cd){
    const msg=_t(commentary(R));
    ctx.font="bold 26px 'Hiragino Kaku Gothic ProN',sans-serif";
    const w=ctx.measureText(msg).width;
    ctx.fillStyle="rgba(0,0,0,.6)";
    roundRect(ctx,W/2-w/2-18,H-64,w+36,44,8);ctx.fill();
    ctx.fillStyle="#fff";ctx.textAlign="center";ctx.fillText(msg,W/2,H-33);
  }
  // 出走前シーン: レース名と出馬表。頭0.6秒で出て、最後の0.5秒で消える
  if(R&&R.introSec>0&&R.t<-R.cd){
    const cw=Math.round(W*PX),ch=Math.round(H*PX);
    if(!R.introCard||R.introCard.width!==cw||R.introCard.height!==ch){
      const c=document.createElement("canvas");c.width=cw;c.height=ch;
      const g=c.getContext("2d");g.scale(PX,PX);
      paintIntroCard(g,W,H);
      R.introCard=c;
    }
    const u=R.t-R.t0, left=-R.cd-R.t;
    ctx.save();
    ctx.globalAlpha=Math.max(0,Math.min(1,u/0.6,left/0.5));
    ctx.drawImage(R.introCard,0,0,W,H);
    ctx.restore();
  }
  // カウントダウン
  if(R&&R.t<0&&R.t>=-R.cd){
    ctx.fillStyle="rgba(0,0,0,.35)";ctx.fillRect(0,0,W,H);
    ctx.font="bold 130px sans-serif";ctx.textAlign="center";
    ctx.fillStyle="#fff";
    const c=Math.ceil(-R.t);
    ctx.fillText(c>0?c:"GO!",W/2,H/2+40);
  }
  // 結果掲示板
  if(R&&R.done&&!boardHidden())drawResults(R);
}
/* ===== テーマ選びのカード =====
   サムネイルは本番と同じコース・キャラの描画関数で描く(絵の素材を別に用意しない)。
   論理サイズ 240x160 を実寸 720x480(3倍)で描くので、高解像度の画面でもにじまない。
   キャラは本番と同じ大きさ(scale 1)で、カードの幅の半分ほどを占める */
function themeInSeason(t,now=new Date()){
  if(!t.season)return false;
  const md=String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
  const {from,to}=t.season;
  return from<=to?(md>=from&&md<=to):(md>=from||md<=to);   // 年をまたぐ期間(12-20〜01-10など)にも対応
}
function paintThemeThumb(cv,t){
  const LW=240,LH=160,g=cv.getContext("2d");
  g.setTransform(cv.width/LW,0,0,cv.height/LH,0,0);
  const course=COURSES[t.course];
  course.back(g,LW,LH,0,null);
  RUNNERS[t.runner](g,LW*0.46,LH*0.74,1.0,0.18,t.thumbColor,"",null,{},1);
  if(course.front)course.front(g,LW,LH,0);
}
function buildThemeCards(){
  const box=document.getElementById("themeCards");
  if(!box)return;
  // 季節のテーマを先頭に。それ以外はテーマ表の順
  const list=[...THEMES].sort((a,b)=>themeInSeason(b)-themeInSeason(a));
  box.innerHTML="";
  list.forEach(t=>{
    /* <button> にすると shared/analytics.js がクリックを自動で tool_ui_click にして二重になる
       (しかも切り替え前のテーマが付く)。計測は select の change 側の1回だけにしたいので、
       ボタンではなく role="radio" の要素にしてキーボード操作は自前で付ける */
    const b=document.createElement("div");
    b.className="theme-card";b.dataset.theme=t.id;
    b.setAttribute("role","radio");
    const cv=document.createElement("canvas");
    cv.className="theme-thumb";cv.width=720;cv.height=480;cv.setAttribute("aria-hidden","true");
    const name=document.createElement("span");name.className="theme-name";
    const label=document.createElement("span");label.textContent=t.label;name.appendChild(label);
    if(themeInSeason(t)){const s=document.createElement("span");s.className="theme-badge";s.textContent="季節";name.appendChild(s);}
    b.append(cv,name);
    b.addEventListener("click",()=>chooseTheme(t.id));
    b.addEventListener("keydown",e=>{
      if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseTheme(t.id);return;}
      // 矢印キーで隣のカードへ(ラジオボタンと同じ操作)
      const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
      if(!d)return;
      e.preventDefault();
      const cards=[...box.querySelectorAll(".theme-card")];
      const next=cards[(cards.indexOf(b)+d+cards.length)%cards.length];
      chooseTheme(next.dataset.theme);next.focus();
    });
    box.appendChild(b);
    paintThemeThumb(cv,t);
  });
  syncThemeCards();
}
function chooseTheme(id){
  const sel=document.getElementById("theme");
  if(sel.value===id)return;
  sel.value=id;
  sel.dispatchEvent(new Event("change",{bubbles:true}));   // 保存・計測・レース名の入れ替えは select 側で行う
}
function syncThemeCards(){
  const id=themeNow();
  document.querySelectorAll("#themeCards .theme-card").forEach(b=>{
    const on=b.dataset.theme===id;
    b.setAttribute("aria-checked",on?"true":"false");
    b.tabIndex=on?0:-1;
  });
}

/* ===== クリスマステーマ(競馬風) =====
   雪の夜のコース。降る雪は snowT(描画ごとに dt を足す)だけで位置が決まるので、
   一時停止中は止まり、書き出しでも毎回同じ動きになる */
let snowT=0;
const rnd01=n=>{const v=Math.sin(n*12.9898)*43758.5453;return v-Math.floor(v);};
const wrapX=(x,span)=>((x%span)+span)%span;
/* 芝のコース(競馬場テーマ)。引数の ctx/W/H は外側の同名の変数を隠す。
   本番のキャンバスでもテーマ選びのサムネイルでも、同じ関数で描けるようにするため */
function drawTurfCourse(ctx,W,H,camX,R){
  // 空
  const sky=ctx.createLinearGradient(0,0,0,H*0.4);
  sky.addColorStop(0,"#a8d4e8");sky.addColorStop(1,"#dceef4");
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H*0.4);
  // 観客席(パララックス)
  drawStands(ctx,W,H,camX*0.4);
  // 芝
  const turf=ctx.createLinearGradient(0,H*0.42,0,H);
  turf.addColorStop(0,"#3f9457");turf.addColorStop(1,"#2a6e3d");
  ctx.fillStyle=turf;ctx.fillRect(0,H*0.42,W,H);
  // 芝の刈り模様
  ctx.fillStyle="rgba(255,255,255,.05)";
  for(let i=-1;i<10;i++){
    const x=((i*300-(camX%600))+600)%(W+600)-300;
    ctx.fillRect(x,H*0.42,150,H);
  }
  // ラチ(内柵)
  ctx.fillStyle="#f5f5f0";
  ctx.fillRect(0,H*0.435,W,6);
  for(let i=0;i<20;i++){
    const x=((i*140-(camX%140))+140)%(W+140)-70;
    ctx.fillRect(x,H*0.40,5,H*0.045);
  }
  // ハロン棒的な距離マーク&ゴール板
  if(R){
    const goalX=COURSE-camX;
    if(goalX>-100&&goalX<W+100){
      ctx.fillStyle="#d8d8d8";ctx.fillRect(goalX,H*0.30,8,H*0.62);
      ctx.font="bold 30px sans-serif";ctx.textAlign="center";
      ctx.save();ctx.translate(goalX+4,H*0.29);
      ctx.fillStyle="#fff";roundRect(ctx,-52,-40,104,38,5);ctx.fill();
      ctx.fillStyle="#b3402e";ctx.fillText("GOAL",0,-12);ctx.restore();
      // ゴール線
      ctx.fillStyle="rgba(255,255,255,.85)";
      for(let y=H*0.46;y<H*0.95;y+=24)ctx.fillRect(goalX,y,8,12);
    }
  }
}
function drawSnowNightCourse(ctx,W,H,camX,R){
  // 夜空と星
  const sky=ctx.createLinearGradient(0,0,0,H*0.42);
  sky.addColorStop(0,"#0f1b3d");sky.addColorStop(1,"#40598f");
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H*0.42);
  for(let i=0;i<46;i++){
    ctx.fillStyle=`rgba(255,255,240,${0.35+0.45*(0.5+0.5*Math.sin(snowT*2+i*1.7))})`;
    ctx.beginPath();ctx.arc(rnd01(i+1)*W,H*0.06+rnd01(i+50)*H*0.24,0.8+rnd01(i+99)*1.2,0,7);ctx.fill();
  }
  // 月
  const mr=H/720;
  ctx.fillStyle="rgba(255,248,220,.18)";ctx.beginPath();ctx.arc(W*0.84,H*0.15,46*mr,0,7);ctx.fill();
  ctx.fillStyle="#fff6d8";ctx.beginPath();ctx.arc(W*0.84,H*0.15,28*mr,0,7);ctx.fill();
  // 遠くの雪山(ゆっくり流れる)
  const off=camX*0.4;
  ctx.fillStyle="#c3d1e6";
  ctx.beginPath();ctx.moveTo(0,H*0.42);
  for(let x=0;x<=W+20;x+=20){
    const u=(x+off*0.5)/160;
    ctx.lineTo(x,H*0.31+Math.sin(u)*H*0.025+Math.sin(u*2.3)*H*0.012);
  }
  ctx.lineTo(W,H*0.42);ctx.closePath();ctx.fill();
  // もみの木の並木(観客席の代わり)。電飾がまたたく
  const span=96, total=Math.ceil(W/span)+2;
  const first=Math.floor(off/span);
  for(let k=0;k<total;k++){
    const idx=first+k;
    const x=idx*span-off+span*0.5;
    const h=H*(0.09+rnd01(idx*3.1+7)*0.05), base=H*0.425, w=h*0.62;
    for(let tier=0;tier<3;tier++){
      const ty=base-h*(tier*0.3), tw=w*(1-tier*0.25), th=h*0.48;
      ctx.fillStyle=tier%2?"#1f6b42":"#185a37";
      ctx.beginPath();ctx.moveTo(x-tw/2,ty);ctx.lineTo(x,ty-th);ctx.lineTo(x+tw/2,ty);ctx.closePath();ctx.fill();
      ctx.fillStyle="rgba(255,255,255,.9)";   // 枝に積もった雪
      ctx.beginPath();ctx.moveTo(x-tw*0.18,ty-th*0.64);ctx.lineTo(x,ty-th);ctx.lineTo(x+tw*0.18,ty-th*0.64);
      ctx.quadraticCurveTo(x,ty-th*0.56,x-tw*0.18,ty-th*0.64);ctx.fill();
    }
    const bulbs=["#ff4d4d","#ffd23f","#4dd0ff","#7cff6b","#ff8ad8"];
    for(let b=0;b<5;b++){
      const by=base-h*(0.12+b*0.15), bx=x+(b%2?1:-1)*w*(0.28-b*0.045);
      const on=Math.sin(snowT*3+idx*1.3+b*2.1)>-0.3;
      ctx.fillStyle=on?bulbs[(idx+b)%5]:"rgba(80,80,80,.6)";
      ctx.beginPath();ctx.arc(bx,by,2.6,0,7);ctx.fill();
    }
    if(idx%3===0){   // 星飾り
      ctx.fillStyle="#ffd84a";ctx.save();ctx.translate(x,base-h*0.96);ctx.beginPath();
      for(let p=0;p<10;p++){const r=p%2?2.6:6.5,a=-Math.PI/2+p*Math.PI/5;ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}
      ctx.closePath();ctx.fill();ctx.restore();
    }
  }
  // 雪のコース
  const snow=ctx.createLinearGradient(0,H*0.42,0,H);
  snow.addColorStop(0,"#eef4fb");snow.addColorStop(1,"#c9d7e8");
  ctx.fillStyle=snow;ctx.fillRect(0,H*0.42,W,H);
  ctx.fillStyle="rgba(110,140,185,.07)";   // そりの跡のような帯
  for(let i=-1;i<10;i++){
    const x=((i*300-(camX%600))+600)%(W+600)-300;
    ctx.fillRect(x,H*0.42,150,H);
  }
  // キャンディケインの柵
  ctx.fillStyle="#fff";ctx.fillRect(0,H*0.435,W,6);
  ctx.fillStyle="#d42a2a";
  for(let x=-(camX%16);x<W;x+=16)ctx.fillRect(x,H*0.435,7,6);
  for(let i=0;i<20;i++){
    const x=((i*140-(camX%140))+140)%(W+140)-70;
    ctx.fillStyle="#fff";ctx.fillRect(x,H*0.40,5,H*0.045);
    ctx.fillStyle="#d42a2a";
    for(let y=H*0.40;y<H*0.445;y+=8)ctx.fillRect(x,y,5,4);
  }
  // ゴール(キャンディケインの柱)
  if(R){
    const goalX=COURSE-camX;
    if(goalX>-100&&goalX<W+100){
      ctx.fillStyle="#fff";ctx.fillRect(goalX,H*0.30,8,H*0.62);
      ctx.fillStyle="#d42a2a";
      for(let y=H*0.30;y<H*0.92;y+=14)ctx.fillRect(goalX,y,8,7);
      ctx.font="bold 30px sans-serif";ctx.textAlign="center";
      ctx.save();ctx.translate(goalX+4,H*0.29);
      ctx.fillStyle="#fff";roundRect(ctx,-52,-40,104,38,5);ctx.fill();
      ctx.strokeStyle="#1e7a3c";ctx.lineWidth=3;roundRect(ctx,-52,-40,104,38,5);ctx.stroke();
      ctx.fillStyle="#c0262b";ctx.fillText("GOAL",0,-12);ctx.restore();
      ctx.fillStyle="rgba(212,42,42,.8)";
      for(let y=H*0.46;y<H*0.95;y+=24)ctx.fillRect(goalX,y,8,12);
    }
  }
}
// 降る雪。大きい粒ほど手前にあるので、カメラに合わせて速く流れる
function drawSnowfall(ctx,W,H,camX){
  ctx.fillStyle="rgba(255,255,255,.85)";
  // 本番のキャンバス(どの画面サイズでも高さ720以上)はそのまま。テーマ選びの小さなサムネイルだけ、粒を細かく少なくする
  const small=H<500, zk=small?0.4:1, n=small?28:110;
  for(let i=0;i<n;i++){
    const r=(0.9+rnd01(i+300)*2.6)*zk, depth=r/(3.5*zk);
    const sp=24+depth*55;
    const y=wrapX(rnd01(i+400)*(H+20)+snowT*sp,H+20)-10;
    const x=wrapX(rnd01(i+500)*(W+40)-camX*(0.15+depth*0.5)+Math.sin(snowT*0.9+i)*12,W+40)-20;
    ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();
  }
}
function drawStands(ctx,W,H,off){
  ctx.fillStyle="#c9c2b4";
  ctx.fillRect(0,H*0.30,W,H*0.12);
  ctx.fillStyle="#9a938a";
  for(let i=0;i<40;i++){
    const x=((i*80-(off%80))+80)%(W+80)-40;
    ctx.fillRect(x,H*0.31,50,H*0.10);
  }
  // 観客ドット
  for(let r=0;r<3;r++){
    for(let i=0;i<60;i++){
      const x=((i*40+r*13-(off%40))+40)%(W+40)-20;
      ctx.fillStyle=["#d9534f","#5bc0de","#f0ad4e","#eee","#333"][(i+r)%5];
      ctx.beginPath();ctx.arc(x,H*(0.325+r*0.028),3.2,0,7);ctx.fill();
    }
  }
}
function drawResults(R){
  const el=Math.min(1,(clockNow()-R.doneAt)/600);
  ctx.save();ctx.globalAlpha=el;
  ctx.fillStyle="rgba(8,20,12,.88)";
  const bw=560,n=R.horses.length;
  // 頭数が多い(最大16頭)場合、横型(16:9)など縦寸の狭いアスペクトでボードが画面をはみ出さないよう行間とアイコンを縮小
  const k=Math.min(1,(H*0.88-90)/(n*52));
  const rowH=52*k;
  const bh=90+n*rowH;
  const bx=W/2-bw/2,by=H/2-bh/2;
  roundRect(ctx,bx,by,bw,bh,14);ctx.fill();
  ctx.strokeStyle="#c9a227";ctx.lineWidth=3;
  roundRect(ctx,bx,by,bw,bh,14);ctx.stroke();
  const B=R.board||{title:_t("結果発表"),color:true,image:true,margin:true};
  ctx.fillStyle="#c9a227";ctx.font="bold 28px 'Hiragino Kaku Gothic ProN',sans-serif";
  ctx.textAlign="center";ctx.fillText(`― ${B.title} ―`,W/2,by+48);
  // 1〜3着は文字色と大きさで区別(金・銀・銅)。4着以下は従来どおり白24px
  const TOP3=[{c:"#ffd75e",s:30},{c:"#d7dee8",s:27},{c:"#e6a171",s:25}];
  R.horses.forEach((h,i)=>{
    const y=by+90+i*rowH;
    const top=i<3?TOP3[i]:null;
    const fc=top?top.c:"#fff",fs=(top?top.s:24)*k;
    ctx.textAlign="left";
    ctx.fillStyle=fc;
    ctx.font=`bold ${fs}px 'Hiragino Kaku Gothic ProN',sans-serif`;
    ctx.fillText(_t(`${i+1}着`),bx+40,y);
    let x=bx+118;
    if(B.color){
      ctx.fillStyle=h.color;
      ctx.beginPath();ctx.arc(x+12*k,y-9,12*k,0,7);ctx.fill();
      x+=34*k;
    }
    if(B.image&&h.imgCache&&h.imgCache.ok){
      const s=36*k;
      ctx.save();
      ctx.beginPath();ctx.arc(x+s/2,y-9,s/2,0,7);ctx.clip();
      ctx.drawImage(h.imgCache.el,x,y-9-s/2,s,s);
      ctx.restore();
      x+=s+10;
    }
    ctx.fillStyle=fc;
    ctx.font=`bold ${fs}px 'Hiragino Kaku Gothic ProN',sans-serif`;
    ctx.fillText(h.name,x,y);
    /* 着差(前の馬とのタイム差から競馬式表記)。
       閾値は「秒」ではなく「馬身」で持つ。以前は秒で直接切っていて、
       0.05秒=37px を「ハナ」と呼んでいた。画面の馬は体長120pxなので
       実際には1/3馬身あり、見た目より何段も小さく表記されていた
       (掲示板がハナとアタマだけで埋まっていた原因)。
       いまは画面上の間隔を馬体長で割った実数で判定する */
    if(B.margin&&i>0&&h.goalTime!=null){
      const HORSE_LEN=120;   // drawHorse の尻(-38)〜鼻先(77)。scale込みで約120px
      const d=(h.goalTime-R.horses[i-1].goalTime)*BASE_SPEED/HORSE_LEN;  // 馬身
      let m;
      if(d<0.08)m="ハナ";else if(d<0.18)m="アタマ";else if(d<0.35)m="クビ";
      else if(d<0.63)m="1/2馬身";else if(d<0.88)m="3/4馬身";
      else if(d<1.25)m="1馬身";else if(d<1.75)m="1.1/2馬身";
      else if(d<2.25)m="2馬身";else if(d<2.75)m="2.1/2馬身";
      else if(d<10)m=Math.round(d)+"馬身";
      else m="大差";
      ctx.font="14px 'Hiragino Kaku Gothic ProN',sans-serif";
      ctx.fillStyle="rgba(255,255,255,.6)";
      ctx.textAlign="right";
      ctx.fillText(_t(m),bx+bw-36,y);
    }
  });
  ctx.restore();
}

/* ================= サウンド(ファンファーレ・歓声・蹄の音) =================
   音は「動画の時刻表(marks)」から1本の音声に組み立てる(OfflineAudioContext)。
   プレビューはその音声を再生位置に合わせて流し、書き出しは同じ音声を動画に入れる。
   そのため、どちらでも同じ音が同じタイミングで鳴る。
   marks = { intro:出馬表の終わり, start:ゲートが開く, firstGoal:1着の入線, thirdGoal:3頭目の入線(2頭のときは最後の馬),
             allGoal:最後の馬の入線, slowA/slowB:ゴール前スロー, total:動画の長さ } [秒] */
const SOUND_BASE="assets/audio/";
/* ファンファーレの長さ[秒]。出走前シーンの長さをこれで決める(レースを組む時点で
   音声を読み込み終えている必要がないよう、ファイルの実測値を持っておく) */
const FANFARES={
  "grade-1":14.21,"grade-2":13.92,"grade-3":12.59,
  "normal-1":9.43,"normal-2":9.12,"normal-3":8.62,
  "bugle-1":9.17,"bugle-2":8.75,"bugle-3":9.22,"bugle-4":9.69,
};
const FANFARE_TAIL=1.3;      // ファンファーレが終わってからゲートが開くまでの静けさ
const CLASSIC_BOARD_HOLD=2.5; // 競馬風: 全馬ゴール後に結果掲示板を映す秒数(書き出し)
/* スタート前の演出は「なし / カウントダウン / ファンファーレ」から1つ(#countdown)。
   ファンファーレとカウントダウンは重ねない */
function fanfareId(){
  if(!SOUND_READY)return null;
  if(document.getElementById("countdown").value!=="fanfare")return null;
  const v=document.getElementById("fanfare").value;
  return FANFARES[v]?v:null;
}
/* 出走前シーンの秒数。ファンファーレでなければ0 */
function introSecFor(){
  const id=fanfareId();
  return id?FANFARES[id]+FANFARE_TAIL:0;
}
function soundVolume(){ return Math.max(0,Math.min(1,(+document.getElementById("volume").value||0)/100)); }
/* ファンファーレだけの音量。歓声や蹄の音に対する大きさを決める。
   100%でそのまま、150%まで上げられる(この音が鳴るのは歓声が小さい出走前なので割れにくい) */
function fanfareVolume(){ return Math.max(0,Math.min(1.5,(+document.getElementById("fanfareVolume").value||0)/100)); }
function sfxOn(){ return SOUND_READY && document.getElementById("sfx").value==="on"; }
/* 歓声・蹄の音だけの音量(ざわめき・ゲート・蹄・盛り上がり・入線の歓声をまとめて)。100%でそのまま、150%まで */
function sfxVolume(){ const el=document.getElementById("sfxVolume"); return el?Math.max(0,Math.min(1.5,(+el.value||0)/100)):1; }
function soundActive(){ return soundVolume()>0&&(fanfareId()||sfxOn()||bgmId()); }

/* ---- レース中のBGM ----
   ゲートが開いてから3頭目の入線まで流す(入線で歓声に渡すようにフェードアウト)。
   曲は Eleven Music で生成(2026-11-28)。元の mp3 とプロンプトは horse-race-ranking-maker/競馬風音声/bgm/、
   配信用は assets/audio/bgm-<id>.m4a(AAC 128kbps)。
   gain: 曲ごとの大きさをそろえる倍率(平均の大きさ -18dBFS 相当に合わせた値)
   end : くり返しに使う範囲の終わり[秒]。生成した曲は最後が自然に消えていくので、その手前まで。
         レースがこれより長いときは頭からつないで(端を重ねて)流す
   無料の曲は data-paid-feature を付けていない option(BGM_FREE と合わせること) */
/* BGMS・BGM_FREE・BGM_LEVEL は設定の復元(loadState)より前に置いてある(下の「描画基盤」の前を参照) */
function bgmSelect(){ return document.getElementById(toolMode==="real"?"bgm3d":"bgm2d"); }
function bgmId(){
  if(!SOUND_READY)return null;
  const el=bgmSelect(); const v=el&&el.value;
  return BGMS[v]?v:null;
}
function bgmVolume(){ const el=document.getElementById("bgmVolume"); return el?Math.max(0,Math.min(1.5,(+el.value||0)/100)):1; }
function bgmPaid(){ const id=bgmId(); return !!id&&!BGM_FREE[id]; }

/* ---- 出走前シーンの装飾画像 ----
   冠飾りと月桂樹は Canvas では出せない質感なので画像で持つ。
   動画書き出しは new VideoFrame(canvas) でキャンバスを直接読むため、別オリジンの
   画像を1枚でも描くとキャンバスが汚染されて書き出しごと失敗する。
   必ず同じサイトの assets/ から読むこと(外部URL・CDNは不可) */
const DECOR_SRC={
  crest  :"assets/decor/crest.webp",
  laurelL:"assets/decor/laurel-left.webp",
  laurelR:"assets/decor/laurel-right.webp",
};
const decorImgs={};
let decorLoading=null;
/* 読めた画像だけ返す。まだ/読めなければ null で、呼び出し側が Canvas 描画に下げる */
function decorImg(key){
  const im=decorImgs[key];
  return (im&&im.complete&&im.naturalWidth)?im:null;
}
/* ファンファーレを選んでいるときだけ要る絵なので、音の先読みと同じ時機に呼ぶ */
function prefetchDecor(){
  if(decorLoading)return decorLoading;
  decorLoading=Promise.all(Object.keys(DECOR_SRC).map(key=>new Promise(res=>{
    const im=new Image();
    im.onload=()=>{decorImgs[key]=im;res();};
    im.onerror=()=>res();            // 1枚落ちても残りは使う
    im.src=DECOR_SRC[key];
  }))).then(()=>{
    /* 板は1回描いて使い回すので、後から絵が届いたぶんは描き直させる。
       競馬風は R.introCard、リアル競馬風は real3d.js 側のテクスチャ */
    if(race)race.introCard=null;
    if(real3dReady&&window.Real3D&&Real3D.invalidateIntro)Real3D.invalidateIntro();
  });
  return decorLoading;
}

/* ---- 金のメタリック。上が光って中央で濃く落ち、下でまた明るくなる ----
   JRAの重賞タイトルロゴの金はどれもこの折り返しを持っている */
function goldGrad(g,y0,y1){
  const gr=g.createLinearGradient(0,y0,0,y1);
  gr.addColorStop(0.00,"#fffdf0");
  gr.addColorStop(0.16,"#f8e7ad");
  gr.addColorStop(0.40,"#e0b954");
  gr.addColorStop(0.50,"#9d6c16");   // 中央の濃い折り返し
  gr.addColorStop(0.58,"#d8a93c");
  gr.addColorStop(0.80,"#faeec1");
  gr.addColorStop(1.00,"#bb8a22");
  return gr;
}
/* 細い金。帯や罫線のように面積が小さいところ用(文字と同じ段数だと潰れる) */
function goldLine(g,y0,y1){
  const gr=g.createLinearGradient(0,y0,0,y1);
  gr.addColorStop(0,"#f3dc93");gr.addColorStop(.5,"#c9a227");gr.addColorStop(1,"#8a6414");
  return gr;
}

/* ---- 多重縁取りの金文字 ----
   外側から 墨 → 濃金 → 明金 の順に細くしながら重ね、最後に金グラデで塗る。
   書体を太くするのではなく縁取りで太らせるので、フォントを足さずに重さが出る */
function goldText(g,text,x,y,fs,font){
  g.save();
  g.font=font(fs);
  g.textAlign="center";g.textBaseline="middle";
  g.lineJoin="round";g.miterLimit=2;
  const strokes=[[fs*0.23,"#140d03"],[fs*0.145,"#5b3d0b"],[fs*0.060,"#f6e3a4"]];
  // 影は一番外の縁にだけ乗せる(全部に乗せると輪郭がにじむ)
  g.shadowColor="rgba(0,0,0,.8)";g.shadowBlur=fs*0.26;g.shadowOffsetY=fs*0.07;
  for(let i=0;i<strokes.length;i++){
    g.lineWidth=strokes[i][0];g.strokeStyle=strokes[i][1];
    g.strokeText(text,x,y);
    if(i===0){g.shadowColor="transparent";g.shadowBlur=0;g.shadowOffsetY=0;}
  }
  g.fillStyle=goldGrad(g,y-fs*0.64,y+fs*0.64);
  g.fillText(text,x,y);
  // 上半分だけに白をうっすら重ねて、金属のハイライトにする
  g.save();
  g.beginPath();g.rect(x-fs*12,y-fs*0.70,fs*24,fs*0.46);g.clip();
  const hi=g.createLinearGradient(0,y-fs*0.70,0,y-fs*0.24);
  hi.addColorStop(0,"rgba(255,255,255,.62)");hi.addColorStop(1,"rgba(255,255,255,0)");
  g.fillStyle=hi;g.fillText(text,x,y);
  g.restore();
  g.restore();
}

/* ---- 月桂樹の枝 ----
   dir=-1 で左、1 で右。タイトルの脇に沿って立ち上がる枝に、
   先の尖った葉を交互に付ける。画像を足さない(= 読み込みを増やさない)ための
   Canvas 描画で、幅 r・高さ 2r ほどの範囲に収まる */
function laurel(g,cx,cy,r,dir){
  // 枝は内側の下から外へふくらみ、内側の上へ戻る二次曲線
  const P0=[r*0.10, r*0.90], P1=[r*1.05, r*0.02], P2=[r*0.16,-r*0.92];
  const at=t=>{
    const u=1-t;
    return [u*u*P0[0]+2*u*t*P1[0]+t*t*P2[0], u*u*P0[1]+2*u*t*P1[1]+t*t*P2[1]];
  };
  const tangent=t=>{
    const x=2*(1-t)*(P1[0]-P0[0])+2*t*(P2[0]-P1[0]);
    const y=2*(1-t)*(P1[1]-P0[1])+2*t*(P2[1]-P1[1]);
    return Math.atan2(y,x);
  };
  /* 先の尖った葉。両端が尖った木の葉形を原点から len だけ伸ばす */
  const leaf=(len,wid)=>{
    g.beginPath();
    g.moveTo(0,0);
    g.quadraticCurveTo(len*0.40,-wid,len,0);
    g.quadraticCurveTo(len*0.40, wid,0,0);
    g.closePath();
  };
  g.save();
  g.translate(cx,cy);g.scale(dir,1);
  // 枝
  g.save();
  g.shadowColor="rgba(0,0,0,.5)";g.shadowBlur=r*0.09;g.shadowOffsetY=r*0.025;
  g.beginPath();
  g.moveTo(P0[0],P0[1]);g.quadraticCurveTo(P1[0],P1[1],P2[0],P2[1]);
  g.strokeStyle="#a87c1c";g.lineWidth=Math.max(1.1,r*0.055);g.lineCap="round";g.stroke();
  g.restore();
  // 葉。枝の接線に対して外向きに開く角度で、上へ行くほど小さくする
  const N=11;
  for(let i=0;i<N;i++){
    const t=0.05+0.92*(i/(N-1));
    const [px,py]=at(t);
    const ang=tangent(t);
    const side=i%2?1:-1;                 // 枝の外側と内側に交互に出す
    const len=r*(0.72-0.30*t)*(side>0?1:0.84);
    const wid=len*0.34;
    g.save();
    g.translate(px,py);
    g.rotate(ang+side*0.62);
    const lg=g.createLinearGradient(0,-wid,len*0.5,wid);
    lg.addColorStop(0,"#fff6d4");lg.addColorStop(.45,"#dcae3d");lg.addColorStop(1,"#7e5309");
    g.fillStyle=lg;
    leaf(len,wid);g.fill();
    g.strokeStyle="rgba(52,32,3,.45)";g.lineWidth=Math.max(.7,r*0.012);g.stroke();
    // 葉脈
    g.beginPath();g.moveTo(len*0.08,0);g.lineTo(len*0.88,0);
    g.strokeStyle="rgba(255,246,212,.45)";g.lineWidth=Math.max(.6,r*0.008);g.stroke();
    g.restore();
  }
  // 根元の実
  const [bx,by]=at(0.02);
  g.beginPath();g.arc(bx,by,r*0.055,0,Math.PI*2);
  g.fillStyle="#f3dc93";g.fill();
  g.restore();
}

/* ---- 「出馬表」の細い金帯 ---- */
function goldRibbon(g,cx,y,halfW,fs,label,font){
  g.save();
  g.strokeStyle=goldLine(g,y-1,y+1);
  g.lineWidth=Math.max(1,fs*0.07);
  g.font=font(fs);g.textAlign="center";g.textBaseline="middle";
  const tw=g.measureText(label).width, gap=tw/2+fs*0.95;
  for(const s of [-1,1]){
    g.beginPath();
    g.moveTo(cx+s*gap,y);g.lineTo(cx+s*halfW,y);g.stroke();
    // 線の端の小さなひし形
    const d=fs*0.22, dx=cx+s*halfW;
    g.beginPath();g.moveTo(dx,y-d);g.lineTo(dx+s*d,y);g.lineTo(dx,y+d);g.lineTo(dx-s*d,y);
    g.closePath();g.fillStyle=goldLine(g,y-d,y+d);g.fill();
  }
  g.shadowColor="rgba(0,0,0,.7)";g.shadowBlur=fs*0.3;
  g.lineJoin="round";g.lineWidth=fs*0.22;g.strokeStyle="#140d03";
  g.strokeText(label,cx,y);
  g.shadowColor="transparent";g.shadowBlur=0;
  g.fillStyle=goldGrad(g,y-fs*0.6,y+fs*0.6);
  g.fillText(label,cx,y);
  g.restore();
}

/* ---- 四隅の飾り ---- */
function cornerMark(g,x,y,s,sx,sy){
  g.save();
  g.translate(x,y);g.scale(sx,sy);
  g.strokeStyle=goldLine(g,0,s);g.lineWidth=Math.max(1,s*0.10);g.lineCap="round";
  g.beginPath();g.moveTo(0,s);g.lineTo(0,s*0.3);g.quadraticCurveTo(0,0,s*0.3,0);g.lineTo(s,0);
  g.stroke();
  g.restore();
}

/* =====================================================================
   出馬表の板
   並びは着順ではなく馬番順(結果がばれないように)。
   place="bottom" で下寄せ。リアル競馬風はゲートの正面から馬の顔を映すので、
   板を中央に置くと顔の列にちょうど重なってしまう
   ===================================================================== */
function paintIntroCard(g,w,h,place){
  const k=Math.min(w,h)/720;
  const font=(px)=>`bold ${Math.round(px)}px 'Hiragino Kaku Gothic ProN','Noto Sans JP',sans-serif`;
  const list=entries.map((e,i)=>({gate:+e.gate||(i+1),name:e.name||nameFor(i),color:e.color||"#888"}))
    .sort((a,b)=>a.gate-b.gate);
  const n=list.length;
  const cols=(n>8&&w>=h)?2:1;
  const rows=Math.ceil(n/cols);
  const gap=16*k, headH=42*k;
  const crestImg=decorImg("crest");       // タイトルの上に置く冠飾り
  const lL=decorImg("laurelL"), lR=decorImg("laurelR");   // タイトルの左右の月桂樹

  /* レース名と装飾は板の外(上)に置く。参考にしたJRAの重賞タイトルも、
     ロゴは中継映像の上に直接浮いていて枠には入っていない。

     主役はレース名なので、まず文字の大きさを決め、装飾をそれに合わせる。
     基準の大きさは画面の短辺(k)で決まり、横にはみ出すぶんだけ縮める。
     同じ文字数でも 16:9 は横に余裕があるぶん 9:16 より大きく出る */
  const title=document.getElementById("raceName").value||_t("ランキング杯");
  const LAUREL_H=1.18;                    // 月桂樹の高さ = 文字の大きさの何倍か
  const blockWidth=(size)=>{
    g.font=font(size);
    const t=g.measureText(title).width, lh=size*LAUREL_H, pad=size*0.26;
    const wl=lL?lh*lL.width/lL.height+pad:0;
    const wr=lR?lh*lR.width/lR.height+pad:0;
    return t+wl+wr;
  };
  let fs=62*k;
  while(fs>16*k&&blockWidth(fs)>w*0.92)fs-=k;
  g.font=font(fs);
  const tw=g.measureText(title).width;
  const lh=fs*LAUREL_H, pad=fs*0.26;
  const lwL=lL?lh*lL.width/lL.height:0, lwR=lR?lh*lR.width/lR.height:0;
  const titleH=Math.max(fs*1.5,lh);       // タイトル行の高さ(月桂樹も入る)

  /* 冠飾りは横2.9:縦1。幅を広げると高さも増えて出馬表の行を押しつぶすので、
     高さを画面の22%までに抑える。幅はタイトルの広がりに合わせる */
  const crestAR=crestImg?crestImg.height/crestImg.width:0;
  const crestW=crestImg
    ?Math.min(Math.max((tw+lwL+lwR)*0.92,w*0.26),w*0.72,h*0.22/crestAR)
    :0;
  const crestH=crestW*crestAR;
  const crestOverlap=-fs*0.10;            // 冠飾りとタイトルの間の空き(負=重ねない)
  const headBlockH=(crestImg?crestH-crestOverlap:0)+titleH;

  const maxRowH=46*k;
  const rowH=Math.min(maxRowH,(h*0.90-headBlockH-gap-headH-30*k)/rows);
  const colW=cols===2?Math.min(w*0.42,470*k):Math.min(w*0.84,520*k);
  const bw=colW*cols+(cols===2?30*k:0)+60*k;
  const bh=headH+rows*rowH+30*k;
  const bx=(w-bw)/2;
  // 装飾・タイトル・板はひとまとまりとして置く(下寄せもこのまとまりごと動かす)
  const totalH=headBlockH+gap+bh;
  const topY=place==="bottom" ? Math.max((h-totalH)/2, h-totalH-26*k) : (h-totalH)/2;
  const by=topY+headBlockH+gap;
  const ty=topY+(crestImg?crestH-crestOverlap:0)+titleH*0.52;   // タイトルの中心

  g.save();
  /* 背景(レースの映像)は暗くしない。板も半透明にして、後ろの馬が透けて見えるようにする。
     上を少し濃くして、タイトルの金が沈まないようにしている */
  const bg=g.createLinearGradient(0,by,0,by+bh);
  bg.addColorStop(0,"rgba(8,14,10,.66)");
  bg.addColorStop(.38,"rgba(6,16,11,.52)");
  bg.addColorStop(1,"rgba(5,12,8,.56)");
  g.fillStyle=bg;
  roundRect(g,bx,by,bw,bh,14*k);g.fill();
  // 金の二重枠。外は太く、内は細い髪の毛線
  g.strokeStyle=goldLine(g,by,by+bh);g.lineWidth=3*k;
  roundRect(g,bx,by,bw,bh,14*k);g.stroke();
  g.strokeStyle="rgba(255,240,196,.34)";g.lineWidth=1*k;
  roundRect(g,bx+5*k,by+5*k,bw-10*k,bh-10*k,10*k);g.stroke();
  // 四隅
  const cs=16*k, ci=11*k;
  cornerMark(g,bx+ci,by+ci,cs, 1, 1);
  cornerMark(g,bx+bw-ci,by+ci,cs,-1, 1);
  cornerMark(g,bx+ci,by+bh-ci,cs, 1,-1);
  cornerMark(g,bx+bw-ci,by+bh-ci,cs,-1,-1);

  // ---- 冠飾り(タイトルの上) ----
  if(crestImg)g.drawImage(crestImg,(w-crestW)/2,topY,crestW,crestH);

  // ---- 月桂樹(タイトルの左右)。画像が落ちていたら Canvas 描画に下げる ----
  if(lL)g.drawImage(lL,w/2-tw/2-pad-lwL,ty-lh/2,lwL,lh);
  else laurel(g,w/2-tw/2-pad-fs*0.34,ty,fs*0.56,-1);
  if(lR)g.drawImage(lR,w/2+tw/2+pad,ty-lh/2,lwR,lh);
  else laurel(g,w/2+tw/2+pad+fs*0.34,ty,fs*0.56, 1);

  // ---- レース名(ユーザーが入れた文字なので訳さない。大きさは上で決めてある) ----
  goldText(g,title,w/2,ty,fs,font);

  // ---- 「出馬表」 ----
  goldRibbon(g,w/2,by+headH*0.46,bw*0.30,22*k,_t("出馬表"),font);

  // ---- 各馬: 馬番(馬体色の札)＋馬名 ----
  const top=by+headH;
  // 板をタイトルに合わせて広げたぶん、馬名の列は板の中で改めて中央に置く
  const listX=bx+(bw-(colW*cols+(cols===2?30*k:0)))/2;
  list.forEach((e,i)=>{
    const c=cols===2?Math.floor(i/rows):0, r=cols===2?i%rows:i;
    const x0=listX+c*(colW+30*k), y=top+r*rowH+rowH/2;
    const bs=Math.min(rowH*0.78,34*k);
    // 馬番札。枠色の面に金の細縁を付けて、板の金と馬体色をつなぐ
    g.save();
    g.shadowColor="rgba(0,0,0,.55)";g.shadowBlur=3*k;g.shadowOffsetY=1*k;
    g.fillStyle=e.color;
    roundRect(g,x0,y-bs/2,bs,bs,5*k);g.fill();
    g.restore();
    g.strokeStyle="rgba(240,214,140,.72)";g.lineWidth=Math.max(1,1.2*k);
    roundRect(g,x0+.5,y-bs/2+.5,bs-1,bs-1,5*k);g.stroke();
    const hex=e.color.replace("#","");
    const lum=(parseInt(hex.slice(0,2),16)*299+parseInt(hex.slice(2,4),16)*587+parseInt(hex.slice(4,6),16)*114)/1000;
    g.fillStyle=lum>150?"#111":"#fff";
    g.font=font(bs*0.56);g.textAlign="center";g.textBaseline="middle";
    g.fillText(String(e.gate),x0+bs/2,y+1);
    // 馬名。白より少し生成りに寄せると金枠と喧嘩しない
    g.textAlign="left";
    let nf=Math.min(26*k,rowH*0.6);g.font=font(nf);
    const maxW=colW-bs-18*k;
    while(nf>12*k&&g.measureText(e.name).width>maxW){nf-=1;g.font=font(nf);}
    g.save();
    g.shadowColor="rgba(0,0,0,.8)";g.shadowBlur=4*k;g.shadowOffsetY=1*k;
    g.lineJoin="round";g.lineWidth=nf*0.16;g.strokeStyle="rgba(10,8,4,.85)";
    g.strokeText(e.name,x0+bs+14*k,y+1);
    g.restore();
    g.fillStyle="#f7f1df";
    g.fillText(e.name,x0+bs+14*k,y+1);
    if(r<rows-1&&rowH>24*k){
      const ly=y+rowH/2;
      const lg=g.createLinearGradient(x0,0,x0+colW,0);
      lg.addColorStop(0,"rgba(201,162,39,.05)");
      lg.addColorStop(.5,"rgba(233,202,110,.42)");
      lg.addColorStop(1,"rgba(201,162,39,.05)");
      g.strokeStyle=lg;g.lineWidth=1;
      g.beginPath();g.moveTo(x0,ly);g.lineTo(x0+colW,ly);g.stroke();
    }
  });
  g.restore();
}
const Sound=(()=>{
  const RATE=48000;
  const files={};          // 名前 → Promise<AudioBuffer>
  let decoder=null;        // デコード専用。ユーザー操作の前でも使える
  let ac=null, master=null;
  const live={src:null,t0:0,buf:null,key:null,building:null,buildingKey:null,failedKey:null};
  let listen=null;         // 試聴中の音

  function load(name){
    if(!files[name]){
      files[name]=fetch(SOUND_BASE+name+(name.startsWith("bgm-")?".m4a":".mp3"))
        .then(r=>{if(!r.ok)throw new Error(name+": "+r.status);return r.arrayBuffer();})
        .then(ab=>{
          if(!decoder)decoder=new OfflineAudioContext(2,1,RATE);
          return decoder.decodeAudioData(ab);
        })
        .catch(e=>{delete files[name];throw e;});
    }
    return files[name];
  }
  function liveCtx(){
    if(!ac){
      const C=window.AudioContext||window.webkitAudioContext;
      if(!C)return null;
      ac=new C();
      master=ac.createGain();master.connect(ac.destination);
    }
    master.gain.value=soundVolume();
    if(ac.state==="suspended")ac.resume().catch(()=>{});
    return ac;
  }
  /* 今の設定で要る音を先に読んでおく(ツールに触れたときに呼ぶ) */
  function prefetch(){
    const f=fanfareId();
    if(f)load("fanfare-"+f).catch(()=>{});
    if(sfxOn())["crowd-ambient-loop","gate","hooves-loop","crowd-rise","crowd-finish"].forEach(n=>load(n).catch(()=>{}));
    const b=bgmId();
    if(b)load("bgm-"+b).catch(()=>{});
  }

  /* つなぎ目が鳴らないよう、ループ素材は端を少し重ねて並べる */
  function loopTo(oc,buf,from,to,dest,len){
    const XF=0.35,L=Math.min(len||buf.duration,buf.duration);
    let t=from,first=true;
    while(t<to-0.05){
      const end=Math.min(to,t+L);
      const s=oc.createBufferSource();s.buffer=buf;
      const g=oc.createGain();s.connect(g);g.connect(dest);
      g.gain.setValueAtTime(first?1:0,t);
      if(!first)g.gain.linearRampToValueAtTime(1,t+XF);
      g.gain.setValueAtTime(1,Math.max(t+XF,end-XF));
      g.gain.linearRampToValueAtTime(0,end);
      s.start(t);s.stop(end+0.02);
      if(end>=to)break;
      first=false;t=end-XF;
    }
  }
  function one(oc,buf,at,dest,gain,offset){
    if(at<0){offset=(offset||0)-at;at=0;}
    if(offset>=buf.duration)return null;
    const s=oc.createBufferSource();s.buffer=buf;
    const g=oc.createGain();g.gain.value=gain;
    s.connect(g);g.connect(dest);s.start(at,offset||0);
    return g;
  }
  /* 時刻表から1本の音声を作る。vol は書き出し用(プレビューは再生側の音量で鳴らす) */
  async function mix(m,opt){
    const f=opt.fanfare, sfx=opt.sfx;
    const need={};
    if(f&&m.intro>0)need.fan=load("fanfare-"+f);
    if(sfx){
      need.amb=load("crowd-ambient-loop");need.gate=load("gate");need.hoof=load("hooves-loop");
      need.rise=load("crowd-rise");need.fin=load("crowd-finish");
    }
    if(opt.bgm&&BGMS[opt.bgm])need.bgm=load("bgm-"+opt.bgm);
    const B={};
    for(const k in need)B[k]=await need[k];
    const T=Math.max(0.5,m.total);
    const oc=new OfflineAudioContext(2,Math.ceil(T*RATE),RATE);
    const out=oc.createGain();out.connect(oc.destination);
    const vol=opt.vol==null?1:opt.vol;
    out.gain.setValueAtTime(vol,0);
    out.gain.setValueAtTime(vol,Math.max(0,T-0.8));
    out.gain.linearRampToValueAtTime(0,T);   // 最後は静かに終わる
    if(B.fan)one(oc,B.fan,0.15,out,opt.fanVol==null?1:opt.fanVol);
    if(B.bgm){
      // レース中のBGM: ゲートが開く直前にふわっと入り、3頭目の入線で歓声に渡すように消える(2頭のレースは最後の馬)
      const S=m.start, G=m.thirdGoal!=null?m.thirdGoal:(m.firstGoal!=null?m.firstGoal:S+10);
      const lv=BGM_LEVEL*BGMS[opt.bgm].gain*(opt.bgmVol==null?1:opt.bgmVol);
      const from=Math.max(0,S-0.15), to=Math.min(T,Math.max(from+0.6,G+1.2));
      const bg=oc.createGain();bg.connect(out);
      bg.gain.setValueAtTime(0,from);
      bg.gain.linearRampToValueAtTime(lv,from+0.3);
      bg.gain.setValueAtTime(lv,Math.max(from+0.3,G-0.1));
      bg.gain.linearRampToValueAtTime(0,to);
      loopTo(oc,B.bgm,from,to,bg,BGMS[opt.bgm].end);
    }
    if(sfx){
      const sx=oc.createGain();sx.gain.value=opt.sfxVol==null?1:opt.sfxVol;sx.connect(out);
      const S=m.start, G=m.firstGoal!=null?m.firstGoal:S+10, A=m.allGoal!=null?m.allGoal:G+1;
      // スタンドのざわめき: ファンファーレ中は控えめ、レースが進むほど大きく
      const amb=oc.createGain();amb.connect(sx);
      amb.gain.setValueAtTime(m.intro>0?0.22:0.32,0);
      amb.gain.setValueAtTime(m.intro>0?0.22:0.32,Math.max(0,S-1));
      amb.gain.linearRampToValueAtTime(0.42,S+0.3);
      amb.gain.linearRampToValueAtTime(0.55,Math.max(S+0.4,G-1));
      amb.gain.linearRampToValueAtTime(0.4,G+4);
      loopTo(oc,B.amb,0,T,amb);
      // ゲートが開く音
      one(oc,B.gate,S-0.12,sx,0.9);
      // 蹄の音: ゴール前スローのあいだは低くこもらせる
      const lp=oc.createBiquadFilter();lp.type="lowpass";lp.frequency.setValueAtTime(16000,0);
      const hoof=oc.createGain();lp.connect(hoof);hoof.connect(sx);
      hoof.gain.setValueAtTime(0,0);
      hoof.gain.setValueAtTime(0,S);
      hoof.gain.linearRampToValueAtTime(0.75,S+0.5);
      hoof.gain.setValueAtTime(0.75,Math.max(S+0.5,G-3));
      hoof.gain.linearRampToValueAtTime(0.9,Math.max(S+0.6,G-0.5));
      hoof.gain.setValueAtTime(0.9,Math.max(S+0.7,A));
      hoof.gain.linearRampToValueAtTime(0,Math.max(S+0.8,A)+1.5);
      if(m.slowA!=null&&m.slowB!=null&&m.slowB>m.slowA){
        lp.frequency.setValueAtTime(16000,m.slowA);
        lp.frequency.exponentialRampToValueAtTime(700,m.slowA+0.4);
        lp.frequency.setValueAtTime(700,Math.max(m.slowA+0.4,m.slowB));
        lp.frequency.exponentialRampToValueAtTime(16000,Math.max(m.slowA+0.5,m.slowB+0.5));
      }
      loopTo(oc,B.hoof,Math.max(0,S-0.05),Math.min(T,Math.max(S+0.8,A)+1.6),lp);
      // 直線での盛り上がり: 素材の終わり(ピーク)が1着の入線に来るように置く
      const riseAt=G-B.rise.duration+0.4;
      const from=Math.max(S+1,riseAt);
      const rg=one(oc,B.rise,from,sx,0.85,from-riseAt);
      if(rg){
        // 素材の途中から入るとき(短いレース)は、いきなり大きくならないようにふわっと入れる
        if(from>riseAt+0.1){rg.gain.setValueAtTime(0,from);rg.gain.linearRampToValueAtTime(0.85,Math.min(G,from+1.5));}
        rg.gain.setValueAtTime(0.85,G);rg.gain.linearRampToValueAtTime(0,G+0.6);
      }
      // 入線の大歓声
      one(oc,B.fin,G-0.05,sx,1.0);
    }
    return oc.startRendering();
  }
  function keyOf(m){
    const r=x=>x==null?null:Math.round(x*100)/100;
    return JSON.stringify([r(m.intro),r(m.start),r(m.firstGoal),r(m.thirdGoal),r(m.allGoal),r(m.slowA),r(m.slowB),r(m.total),
      fanfareId(),fanfareVolume(),sfxOn(),sfxVolume(),bgmId(),bgmVolume()]);
  }
  function stop(){
    if(live.src){try{live.src.stop();}catch(_){} live.src.disconnect();live.src=null;}
  }
  function ensureMix(m){
    const key=keyOf(m);
    if(live.key===key&&live.buf)return live.buf;
    if(live.failedKey===key)return null;   // 読み込めなかった設定は、設定が変わるまで再挑戦しない
    if(live.buildingKey!==key){
      live.buildingKey=key;
      live.building=mix(m,{fanfare:fanfareId(),sfx:sfxOn(),vol:1,fanVol:fanfareVolume(),sfxVol:sfxVolume(),bgm:bgmId(),bgmVol:bgmVolume()}).then(b=>{
        if(live.buildingKey===key){live.buf=b;live.key=key;}
      }).catch(e=>{console.warn("[格付けダービー] 音を用意できませんでした",e);
        if(live.buildingKey===key){live.buildingKey=null;live.failedKey=key;}});
      if(live.key!==key)live.buf=null;
    }
    return null;
  }
  /* プレビューの再生位置に音を合わせる。毎フレーム呼ばれる。
     running=動画が進んでいる / ended=最後まで再生した(余韻はそのまま流す) */
  function sync(o){
    if(!o.marks||!soundActive()){stop();return;}
    if(!o.running){ if(!o.ended)stop(); return; }
    const c=liveCtx(); if(!c)return;
    const buf=ensureMix(o.marks);
    if(!buf){stop();return;}
    const pos=c.currentTime-live.t0;
    if(live.src&&live.src.buffer===buf&&Math.abs(pos-o.sec)<0.15)return;
    stop();
    if(o.sec>=buf.duration)return;
    const s=c.createBufferSource();s.buffer=buf;s.connect(master);
    s.start(0,Math.max(0,o.sec));
    live.src=s;live.t0=c.currentTime-o.sec;
  }
  function setVolume(){ if(master)master.gain.value=soundVolume(); }
  /* 試聴。kind="fanfare"=ファンファーレ / "bgm"=レース中のBGM。もう一度押すと止まる。
     別の試聴ボタンを押したときは、鳴っているほうを止めてから鳴らす */
  let listenBtn=null;
  function resetListen(){
    if(listen){try{listen.stop();}catch(_){} listen=null;}
    if(listenBtn){listenBtn.classList.remove("playing");listenBtn.textContent=_t("▶ 試聴");listenBtn=null;}
  }
  async function toggleListen(btn,kind){
    const same=listenBtn===btn;
    resetListen();
    if(same)return;
    const isBgm=kind==="bgm";
    const id=isBgm?bgmId():fanfareId(); if(!id)return;
    const c=liveCtx(); if(!c)return;
    btn.classList.add("playing");btn.textContent=_t("■ 停止");listenBtn=btn;
    try{
      const buf=await load((isBgm?"bgm-":"fanfare-")+id);
      if(listenBtn!==btn)return;
      const s=c.createBufferSource();s.buffer=buf;
      // 本番と同じ大きさで聴けるように
      const g=c.createGain();g.gain.value=isBgm?BGM_LEVEL*BGMS[id].gain*bgmVolume():fanfareVolume();
      s.connect(g);g.connect(master);s.start();
      listen=s;
      s.onended=()=>{if(listen===s)resetListen();};
    }catch(e){
      resetListen();
      statusEl.textContent=_t("音を読み込めませんでした。通信環境をご確認ください。");
    }
  }
  return {load,prefetch,mix,sync,stop,setVolume,toggleListen,stopListen:resetListen,RATE};
})();
{
  const volEl=document.getElementById("volume"), volVal=document.getElementById("volumeValue");
  const fanEl=document.getElementById("fanfare"), listenBtn=document.getElementById("fanfareListen");
  const syncVol=()=>{volVal.textContent=volEl.value+"%";Sound.setVolume();};
  volEl.addEventListener("input",syncVol);syncVol();
  // ファンファーレの音量。尺は変わらないので、表示を直すだけでよい
  const fanVolEl=document.getElementById("fanfareVolume"), fanVolVal=document.getElementById("fanfareVolumeValue");
  const syncFanVol=()=>{fanVolVal.textContent=fanVolEl.value+"%";};
  fanVolEl.addEventListener("input",syncFanVol);syncFanVol();
  const cdEl=document.getElementById("countdown"), fanField=document.getElementById("fanfareField");
  const syncFan=()=>{
    fanField.hidden=cdEl.value!=="fanfare";   // 種類はファンファーレを選んだときだけ出す
    listenBtn.setAttribute("data-track-sound",fanEl.value);
  };
  const retime=()=>{
    syncFan();Sound.prefetch();prefetchDecor();
    realDirty=true;   // 3Dは次の再生で組み直す(展開はシードで決まるので同じになる)
    if(race){
      // 競馬風: 展開はそのままに、スタート前の長さだけ付け替えて測り直す
      race.cd=cdEl.value==="on"?3:0;
      race.introSec=introSecFor();
      race.t0=-(race.cd+race.introSec);
      race.introCard=null;
      measureClassic(race);
      updateStartBtn();
    }
  };
  fanEl.addEventListener("change",retime);
  cdEl.addEventListener("change",retime);
  document.getElementById("sfx").addEventListener("change",()=>{syncSfxField();Sound.prefetch();});
  syncSfxField();
  syncFan();
  listenBtn.addEventListener("click",()=>Sound.toggleListen(listenBtn,"fanfare"));
  // レース中のBGM。曲を変えても展開は変わらないので、組み直さずに音だけ作り直す(Sound.sync が設定の変化で作り直す)
  const bgmListen=document.getElementById("bgmListen");
  const bgmVolEl=document.getElementById("bgmVolume"), bgmVolVal=document.getElementById("bgmVolumeValue");
  const syncBgm=()=>{
    const id=bgmId();
    document.getElementById("bgmVolumeWrap").hidden=!id;
    bgmListen.disabled=!id;
    bgmListen.setAttribute("data-track-sound","bgm-"+(id||"none"));
    syncSfxField();
  };
  ["bgm2d","bgm3d"].forEach(n=>document.getElementById(n).addEventListener("change",e=>{
    Sound.stopListen();syncBgm();Sound.prefetch();
    // 計測: チャートレースと同じ bgm_select(sound=曲ID)。「なし」は送らない
    if(e.target.value!=="none")window.grsTrack?.("bgm_select",{sound:"bgm-"+e.target.value});
  }));
  bgmVolEl.addEventListener("input",()=>{bgmVolVal.textContent=bgmVolEl.value+"%";});
  const sfxVolEl=document.getElementById("sfxVolume"), sfxVolVal=document.getElementById("sfxVolumeValue");
  const syncSfxVol=()=>{sfxVolVal.textContent=sfxVolEl.value+"%";};
  sfxVolEl.addEventListener("input",syncSfxVol);syncSfxVol();
  bgmVolVal.textContent=bgmVolEl.value+"%";
  bgmListen.addEventListener("click",()=>Sound.toggleListen(bgmListen,"bgm"));
  window.grsSyncBgm=syncBgm;   // モード切替(switchMode)で、表示するBGMの欄が変わったときに呼ぶ
  syncBgm();
  // ツールに触れたら、今の設定で鳴らす音を先に読み込んでおく(初期表示は軽いまま)
  document.getElementById("tool").addEventListener("pointerdown",()=>{Sound.prefetch();prefetchDecor();},{once:true});
}
/* 競馬風: レースを頭から最後まで流して、音の時刻表と書き出しの尺を測る。
   乱数は buildRace() の時点で決まっているので、何度流しても同じになる */
function measureClassic(R){
  const prevT=R.t;
  R.t=R.t0;R.vt=0;R.goalOrder=[];R.slowmo=1;R.done=false;R.doneAt=null;R.cam=null;
  for(const h of R.horses){h.pos=0;h.v=0;delete h.goalTime;}
  const dt=1/30;let sec=0;
  const m={intro:R.introSec,start:-R.t0,firstGoal:null,thirdGoal:null,allGoal:null,slowA:null,slowB:null,total:0};
  R.seeking=true;
  while(!R.done&&sec<600){
    stepRace(dt);sec+=dt;
    if(m.slowA==null&&R.slowmo<0.999)m.slowA=sec;
    if(m.firstGoal==null&&R.goalOrder.length)m.firstGoal=sec;
    if(m.thirdGoal==null&&R.goalOrder.length>=Math.min(3,R.horses.length))m.thirdGoal=sec;
    if(m.slowA!=null&&m.slowB==null&&R.goalOrder.length&&R.slowmo>=0.999)m.slowB=sec;
  }
  R.seeking=false;
  m.allGoal=sec;
  if(m.slowA!=null&&m.slowB==null)m.slowB=sec;
  m.total=sec+CLASSIC_BOARD_HOLD;
  R.exportSec=sec;
  R.marks=m;
  seekTo(prevT);
  if(R.t<=R.t0+1e-9){
    R.t=R.t0;R.vt=0;R.goalOrder=[];R.slowmo=1;R.done=false;R.doneAt=null;R.cam=null;
    for(const h of R.horses){h.pos=0;h.v=0;delete h.goalTime;}
  }
  return m;
}

/* ================= 開始・録画 ================= */
function startRace(){
  if(entries.length<2){statusEl.textContent="出走馬は2頭以上必要です。";return null;}
  if(!beginRace())return null;   // ランダム: 抽選して着順を決める(無料は今日の回数が尽きていたら止める)
  race=buildRace();
  measureClassic(race);   // 音の時刻表を先に作っておく
  classicDirty=false;
  paused=false;
  timeline.disabled=false;
  if(window.GRSExportCTA)GRSExportCTA.hideEnd();
  updateStartBtn();
  statusEl.textContent=goalStatusText();
  return race;
}
const startBtn=document.getElementById("startBtn");
const playOverlay=document.getElementById("playOverlay");
function updateStartBtn(){
  if(toolMode==="real"){updateStartBtnReal();return;}
  const running=race&&!race.done;
  startBtn.textContent = !running ? "▶ レース開始" : (paused ? "▶ 再開" : "⏸ 一時停止");
  // 未スタート時と一時停止中はYouTube風にプレビューを暗くして再生マークを表示
  // (ゴール後は結果掲示板を見せるため表示しない)
  playOverlay.classList.toggle("visible", !race || (running&&paused&&!timelineDragging));
}
updateStartBtn();
// レース開始ボタンとプレビューのクリック/タップで再生・一時停止を兼用
function togglePlay(){
  if(toolMode==="real"){togglePlayReal();return;}
  if(race&&!race.done){
    paused=!paused;
    statusEl.textContent=paused?"一時停止中。クリックで再開します。":goalStatusText();
    updateStartBtn();
  }else{
    startRace();
  }
}
startBtn.onclick=togglePlay;
cv.addEventListener("click",()=>{if(liveMode)liveTap();else togglePlay();});   // 本番中は誤クリックで止めない
cv.style.cursor="pointer";
// 3D側もプレビューのクリックで再生/一時停止できるようにする
document.getElementById("stage3d").addEventListener("click",()=>{if(liveMode)liveTap();else togglePlay();});
document.getElementById("stage3d").style.cursor="pointer";
// スペースキーでも再生/一時停止（入力欄・ボタン操作中は除外）
document.addEventListener("keydown",e=>{
  if(liveMode||e.code!=="Space"||e.repeat)return;   // 本番中のキーは下の「イベントモード」が受ける
  const t=e.target;
  if(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))return;
  e.preventDefault();
  togglePlay();
});
/* ================= 再生タイムライン(シーク) ================= */
// 乱数はbuildRace()時にシード済みなので、固定dtで頭から再ステップすれば
// 同じ展開が決定的に再現される。シークはこの再シミュレーション方式。
const timeline=document.getElementById("timeline");
const timelineTime=document.getElementById("timelineTime");
function seekTo(targetT){
  const R=race;
  if(!R)return;
  if(exportActive)return;
  R.seeking=true;
  R.t=R.t0;R.vt=0;R.goalOrder=[];R.slowmo=1;R.done=false;R.doneAt=null;R.cam=null;
  for(const h of R.horses){h.pos=0;h.v=0;delete h.goalTime;}
  const dt=1/60;
  // 終端シーク時はゴール判定を確実に越えるまで少し余分に進める(掲示板表示のため)
  if(targetT>=R.endT-1e-9)targetT=R.endT+0.6;
  const target=Math.max(R.t0,Math.min(targetT,R.endT+0.6));
  while(R.t<target){stepRace(dt);updateCam(R,dt);}
  R.seeking=false;
  if(R.done)R.doneAt=clockNow(); // 掲示板フェードを今からやり直す
  updateStartBtn();
}
function syncTimeline(){
  const R=race;
  const ratio=(R.t-R.t0)/(R.endT-R.t0);
  timeline.value=Math.round(Math.max(0,Math.min(1,ratio))*1000);
  timelineTime.textContent=`${Math.max(0,R.t).toFixed(1)}s / ${R.endT.toFixed(1)}s`;
}
timeline.addEventListener("input",()=>{
  if(toolMode==="real"){seekRealFromTimeline();return;}
  if(!race)return;
  if(!timelineDragging){
    timelineDragging=true;
    resumeAfterSeek=!paused&&!race.done;
    paused=true;
  }
  seekTo(race.t0+(timeline.value/1000)*(race.endT-race.t0));
  timelineTime.textContent=`${Math.max(0,race.t).toFixed(1)}s / ${race.endT.toFixed(1)}s`;
});
timeline.addEventListener("change",()=>{
  if(toolMode==="real")return;
  timelineDragging=false;
  if(race&&resumeAfterSeek&&!race.done)paused=false;
  resumeAfterSeek=false;
  updateStartBtn();
});
requestAnimationFrame(loop);

/* ================= 「i」の説明吹き出し =================
   設定列は overflow-y:auto でスクロールするため、横方向も切り取られてしまう
   (CSSでは overflow-y だけを auto にして overflow-x を visible には保てない)。
   そこで吹き出しは position:fixed で枠の外に出し、位置をここで計算する。
   画面の端に寄ったときは内側へ、下に入らないときは上へ回す */
{
  const MARGIN=8, GAP=8;
  let activeTip=null;
  const place=tip=>{
    const bubble=tip.querySelector(".info-bubble");
    if(!bubble)return;
    const r=tip.getBoundingClientRect();
    const w=bubble.offsetWidth,h=bubble.offsetHeight;
    const cx=r.left+r.width/2;
    const x=Math.max(MARGIN,Math.min(cx-w/2,innerWidth-w-MARGIN));
    const below=r.bottom+GAP;
    const above=below+h>innerHeight-MARGIN && r.top-h-GAP>=MARGIN;
    bubble.classList.toggle("above",above);
    bubble.style.left=x+"px";
    bubble.style.top=(above?r.top-h-GAP:below)+"px";
    // 三角は「i」の中心へ。ただし角丸に乗らないよう吹き出しの中に収める
    bubble.style.setProperty("--arrow-x",
      Math.max(12,Math.min(cx-x,w-12))+"px");
  };
  document.querySelectorAll(".umarace .info-tip").forEach(tip=>{
    const show=()=>{activeTip=tip;place(tip);};
    const hide=()=>{if(activeTip===tip)activeTip=null;};
    tip.addEventListener("pointerenter",show);
    tip.addEventListener("focus",show);
    tip.addEventListener("pointerleave",hide);
    tip.addEventListener("blur",hide);
    // 開閉する見出し(summary)の中にあるiマークは、押してもパネルを開閉させない
    if(tip.closest("summary"))tip.addEventListener("click",e=>e.preventDefault());
  });
  // 列のスクロールや画面サイズの変化に追従させる(captureで内側の要素も拾う)
  addEventListener("scroll",()=>{if(activeTip)place(activeTip);},true);
  addEventListener("resize",()=>{if(activeTip)place(activeTip);});
}

/* =====================================================================
   ツールの切り替え(競馬風 ⇔ リアル競馬風)
   ---------------------------------------------------------------------
   3Dは three.js(600KB) + エンジン(200KB) + 馬モデル(3.8MB)を使う。
   初期表示の速さを守るため、これらは「リアル競馬風」を選んだ瞬間に
   はじめて読み込む。既定は常に軽いほうの競馬風。
   ===================================================================== */
const REAL3D_SCRIPTS=[
  // 依存順に読む。GLTFLoader と SkeletonUtils は THREE を先に必要とする
  "vendor/three.r128.min.js",
  "vendor/GLTFLoader.js",
  "vendor/SkeletonUtils.js",
  "real3d.js?v=2026122103",
];
const loading3d=document.getElementById("loading3d");
const loading3dText=document.getElementById("loading3dText");
const tabs={classic:document.getElementById("tabClassic"),real:document.getElementById("tabReal")};   // 別ページへのリンク
let real3dLoading=null;   // 読み込み中のPromise(二重ロード防止)

function loadScriptOnce(src){
  return new Promise((res,rej)=>{
    const s=document.createElement("script");
    s.src=src;
    s.onload=()=>res();
    s.onerror=()=>rej(new Error("読み込みに失敗しました: "+src));
    document.head.appendChild(s);
  });
}
function webglAvailable(){
  try{
    const c=document.createElement("canvas");
    const gl=c.getContext("webgl2")||c.getContext("webgl")||c.getContext("experimental-webgl");
    if(gl){gl.getExtension("WEBGL_lose_context")?.loseContext();return true;}
  }catch(_){}
  return false;
}
function ensureReal3D(){
  if(real3dLoading)return real3dLoading;
  real3dLoading=(async()=>{
    // WebGL が使えない端末(古いGPU・ハードウェアアクセラレーション無効など)では
    // real3d.js の読み込み中に Uncaught Error になるので、先に調べて止める
    if(!webglAvailable()){const e=new Error("WebGL unavailable");e.noWebGL=true;throw e;}
    for(let i=0;i<REAL3D_SCRIPTS.length;i++){
      loading3dText.textContent=`3Dエンジンを読み込んでいます… (${i+1}/${REAL3D_SCRIPTS.length+1})`;
      await loadScriptOnce(REAL3D_SCRIPTS[i]);
    }
    loading3dText.textContent="3Dの馬を読み込んでいます…";
    const r=await Real3D.init({viewport:document.getElementById("stage3d"),
                               assetsBase:"assets"});
    real3dReady=true;
    bindReal3DEvents();
    refreshCoatUI();   // 毛色4択の中身はここではじめて入る(表は real3d.js が持つ)
    if(r.fallback){
      console.warn("[格付けダービー] 3Dモデルを読めなかったため簡易表示で続行:",r.reason);
      statusEl.textContent="3Dモデルを読み込めませんでした。簡易表示で続けます。";
    }
    return r;
  })().catch(err=>{
    real3dLoading=null;     // 失敗したら次回やり直せるようにする
    throw err;
  });
  return real3dLoading;
}

/* 共通ストアの内容を、リアル競馬風エンジンが受け取る形に詰め替える。
   出走馬の並び=着順・枠番・脚質の意味は2つのツールで同じなので、
   ここでの変換は「どのキーを渡すか」だけで、値の作り替えはしていない */
function buildRealInput(){
  const colors=coatColors();   // パターンに応じて毛色4択 or 共通の馬体色
  return {
    // 3D は horses の並びがそのまま着順(先頭が1着)。色は entries の並びで作ってあるので id で引く
    // color は馬体の色(毛色)、mark は馬番の色(出馬表・出走表と同じ、出走馬の色)
    horses:currentOrder().map(e=>({name:e.name,color:colors[entries.indexOf(e)],mark:e.color,gate:e.gate,style:e.style})),
    coursePreset:document.getElementById("coursePreset").value,
    handed:document.getElementById("handed").value,
    // 展開はリアル競馬風だけの設定。競馬風の「展開の派手さ」とは仕組みが
    // 別物なので変換はせず、専用のセレクトの値をそのまま渡す
    algo:document.getElementById("algo").value,
    seed:currentSeed(),
    coatMode:document.getElementById("palette").value,
    countdown:document.getElementById("countdown").value==="on",
    // 出走前シーン(ファンファーレ＋出馬表)。板の描き方は競馬風と共通
    intro:(()=>{const sec=introSecFor();
      return sec>0?{sec,paint:(g,w,h)=>paintIntroCard(g,w,h,"bottom")}:null;})(),
    /* 結果発表の見せ方は競馬風と共通。raceConfig() と同じ値を渡すので、
       どちらのツールでも同じ掲示板の設定が効く。
       アイコン画像(boardImage)だけは3Dの馬に貼れないため渡さない */
    board:{
      title:raceConfig().board.title,
      margin:isOn("boardMargin"),
    },
  };
}
/* 見せ方だけの設定。
   透かしの有無は書き出し画面だけで選ぶので、プレビューでは常に出す
   (競馬風の流れる透かしと同じ扱い)。将来「有料ユーザーのみ・都度課金」に
   するときも、ここ一箇所を見ればよい */
/* 有料(標準プラン・イベントパス)の人は、プレビューの透かしを出さない(ふだんの画面も本番・リハーサルも)。
   無料の人は常に出す。書き出しの透かしの有無は、これまでどおり書き出し画面で選ぶ */
function previewNoMark(){
  return isEventTier()||!!(window.GRSPlan&&typeof GRSPlan.isPro==="function"&&GRSPlan.isPro());
}
function realViewConfig(){
  return {
    showMap  : isOn("showMap"),
    showField: isOn("showField"),
    showMark : !previewNoMark(),
  };
}
function applyRealRace(){
  Real3D.setView({aspect:aspectEl.value,...realViewConfig()});
  Real3D.applyConfig(buildRealInput());
  if(Real3D.invalidateIntro)Real3D.invalidateIntro();
  document.getElementById("courseInfo").textContent=Real3D.courseInfo();
  realDirty=false;
}
function bindReal3DEvents(){
  Real3D.on("frame",f=>{
    if(toolMode!=="real")return;
    if(!timelineDragging){
      timeline.value=Math.round((f.frame/Math.max(1,f.totalFrames))*1000);
    }
    timelineTime.textContent=`${f.sec.toFixed(1)}s / ${f.duration.toFixed(1)}s`;
    syncRealSound();
  });
  Real3D.on("playing",()=>{ if(toolMode==="real"){updateStartBtnReal();syncRealSound();} });
  Real3D.on("ended",()=>{
    if(toolMode!=="real")return;
    updateStartBtnReal();
    if(window.GRSExportCTA&&!liveMode)GRSExportCTA.showEnd();   // 本番中は書き出しの案内を出さない
    statusEl.textContent=isRandomOrder()?"ゴール！「シャッフル」で順位が変わります。":"ゴール！シードを変えると展開が変わります。";
  });
}
function syncRealSound(){
  if(toolMode!=="real"||exportActive)return;
  const s=Real3D.state();
  Sound.sync({marks:s.ready?Real3D.audioMarks():null,running:s.playing,sec:s.frame/Real3D.FPS,
    ended:s.ready&&s.frame>=s.totalFrames});
}
function updateStartBtnReal(){
  const s=real3dReady?Real3D.state():{playing:false,frame:0,totalFrames:0,ready:false};
  const atEnd=s.ready&&s.frame>=s.totalFrames;
  // 頭出しの状態(まだ走っていない)なら「レース開始」、途中で止めていれば「再開」
  const atStart=!s.ready||s.frame===0||atEnd;
  startBtn.textContent=s.playing?"⏸ 一時停止":(atStart?"▶ レース開始":"▶ 再開");
  // 未スタート時と一時停止中はプレビューを暗くして再生マークを出す
  // (ゴール後は結果発表を見せるため表示しない)
  playOverlay.classList.toggle("visible", !s.playing && !atEnd);
}
function togglePlayReal(){
  if(!real3dReady)return;
  const s=Real3D.state();
  if(s.playing){
    Real3D.pause();
    statusEl.textContent="一時停止中。クリックで再開します。";
    return;
  }
  /* 頭から流すときは、いま画面にある設定でレースを組み直してから再生する
     (競馬風で「レース開始」を押すたびに buildRace() し直すのと同じ考え方)。
     途中で止めていた場合はそのまま続きから流す */
  // 最初から走らせるとき(頭出し・ゴール後)は新しいレースの抽選。途中の再開は同じ結果のまま
  if(!s.ready||s.frame===0||s.frame>=s.totalFrames){if(!beginRace())return;}
  else commitDraw();
  if(!s.ready||realDirty||s.frame>=s.totalFrames)applyRealRace();
  timeline.disabled=false;
  if(window.GRSExportCTA)GRSExportCTA.hideEnd();
  Real3D.play();
  statusEl.textContent=goalStatusText();
}
function seekRealFromTimeline(){
  if(!real3dReady)return;
  if(exportActive)return;
  const s=Real3D.state();
  if(!s.ready)return;
  Real3D.seekFrame((timeline.value/1000)*s.totalFrames);
  updateStartBtnReal();
}

async function switchMode(next){
  if(next===toolMode)return;
  const prev=toolMode;
  // 切り替え前に、今動いているほうを止める
  if(prev==="classic"){paused=true;}
  else if(real3dReady){Real3D.pause();}
  Sound.stop();

  toolMode=next;
  document.getElementById("tool").dataset.toolMode=next;
  Sound.stopListen();
  if(window.grsSyncBgm)window.grsSyncBgm();   // BGMの曲は2Dと3Dで別の欄
  setAspectOptions(next,prev);
  applyAspect();
  saveState();

  if(next==="real"){
    loading3d.classList.add("visible");
    try{
      await ensureReal3D();
      applyRealRace();
      timeline.disabled=false;
      statusEl.textContent="「レース開始」を押すと走り出します。";
    }catch(err){
      console.error("[格付けダービー] 3Dの読み込みに失敗:",err);
      if(err&&err.noWebGL)window.grsTrack?.("js_error",{error_message:"WebGL unavailable",error_source:"horse-race-3d"});
      loading3d.classList.remove("visible");
      // 2D と 3D は別ページなので、2D へは戻さない。案内だけ出す(上の「競馬風」から2Dのページへ移れる)
      statusEl.textContent=err&&err.noWebGL
        ?"この端末・ブラウザでは3D表示(WebGL)が使えないため、リアル競馬風を開けません。ブラウザの設定で「ハードウェアアクセラレーション」を有効にするか、別のブラウザでお試しください。3Dを使わない「競馬風」は、上の「競馬風」から開けます。"
        :"3Dツールを読み込めませんでした。通信環境をご確認ください。";
      return;
    }
    loading3d.classList.remove("visible");
  }else{
    race=null;
    timeline.disabled=true;
    timeline.value=0;
    timelineTime.textContent="0.0s / 0.0s";
    statusEl.textContent="出走馬を設定して「レース開始」を押してください。";
  }
  updateStartBtn();
}
/* 起動時のモード決定。
   モードはページで決まる(2D = /horse-race-2d-ranking-maker/、3D = /horse-race-ranking-maker/)。
   分割前の共有リンク ?mode=classic / ?mode=real は、違うほうのページなら移動させる。

   HTMLは競馬風の状態で組んでいるものとして扱い、いったんその状態に揃えてから
   3D のページだけ switchMode("real") で移る。3D の読み込みや画面の入れ替えが
   分割前にタブを押したときとまったく同じ経路を通る */
{
  const wanted=new URLSearchParams(location.search).get("mode");
  if((wanted==="real"||wanted==="classic")&&wanted!==PAGE_MODE){
    const to=new URL(tabs[wanted].href);
    location.replace(to.pathname+location.hash);
  }
  const target=PAGE_MODE;
  toolMode="classic";
  // 3D のページは、保存されていたリアル用の比率を退避させてから既定に戻す(switchMode が復元する)
  setAspectOptions("classic", PAGE_MODE==="real"?"real":null);
  applyAspect();
  updateStartBtn();
  if(target==="real")switchMode("real");
}

/* ================= 設定の2段階展開 =================
   左のアイコン列で項目を選ぶと、その項目の設定パネルだけを出す。中身の部品(入力欄・イベント・保存)は
   そのままで、表示を切り替えるだけ。「再生・保存」は列の外に固定してあるので常に押せる。 */
{
  const side=document.getElementById("umaraceSide");
  const btns=[...side.querySelectorAll(".rail-btn")];
  const secs=[...side.querySelectorAll("details[data-step]")];
  const show=step=>{
    btns.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.step===step)));
    secs.forEach(d=>{
      const on=d.dataset.step===step;
      d.hidden=!on;
      if(on)d.open=true;
    });
    const box=document.getElementById("sideSteps");
    if(box)box.scrollTop=0;
  };
  btns.forEach(b=>b.addEventListener("click",()=>show(b.dataset.step)));
  // 見出しを押しても畳まない(1項目ずつ表示するので)
  secs.forEach(d=>d.querySelector("summary").addEventListener("click",ev=>{if(!ev.target.closest(".info-tip"))ev.preventDefault();}));
  show("entries");
}

/* ================= イベントモード(準備・本番・体験版) =================
   景品の抽選や発表会を、会場の大きな画面でそのまま進めるモード。
   ・本番: ステージを全画面にして、設定パネルを隠す(ブラウザの全画面＋画面を覆う表示。iPhone など全画面APIが使えない端末は後者だけ)。
     操作は下の操作バー(タップ・マウス移動で出て、数秒で隠れる)と、スペース/Enter/→/PageDown(スタート)・R(次の抽選)・Esc(終了)。
     走っている間は一時停止しない。ゴール後のキーは無視する(リモコンの押しすぎでやり直さない)。
     結果はイベントパスと同じく固定。「次の抽選」は走り出したあとなら確認を出す
   ・体験版(無料・標準プラン): サンプルの名前(一時データ)で本番まで体験できる。出走馬・保存データには触れず、書き出しはできない
   ・イベントパス: いまの出走馬で本番を始める(順位の決め方は本番の間だけランダムにして、終わったら戻す)
   画面スリープは wakeLock で防ぐ。リハーサル・名簿・組分けはこの上に足していく */
const stageWrap=document.getElementById("stageWrap");
const liveEl={
  ui:document.getElementById("liveUi"),start:document.getElementById("liveStart"),bar:document.getElementById("liveBar"),
  restartConfirm:document.getElementById("liveRestartConfirm"),restartYes:document.getElementById("liveRestartYes"),restartNo:document.getElementById("liveRestartNo"),
  again:document.getElementById("liveAgain"),pause:document.getElementById("livePause"),skip:document.getElementById("liveSkip"),restart:document.getElementById("liveRestart"),redraw:document.getElementById("liveRedraw"),exit:document.getElementById("liveExit"),
  info:document.getElementById("liveInfo"),badge:document.getElementById("liveBadge"),
  next:document.getElementById("liveNext"),replay:document.getElementById("liveReplay"),guide:document.getElementById("liveGuide"),confirm:document.getElementById("liveConfirm"),yes:document.getElementById("liveConfirmYes"),no:document.getElementById("liveConfirmNo"),
};
let guideDone={};   // リハーサルの操作案内で、できたこと
let liveBackup=null,liveTimer=null,liveLastTouch=0,liveFsEntered=false,liveWake=null,liveFresh=true;   // liveFresh … 本番に入ってからまだ走らせていない
/* ---- 結果の発表(重ね表示): 当選カード・ドラムロール・景品つきカード ----
   ゴール後(全画面のとき)に、キャンバスの上へ DOM で重ねる。2D・3D・全画面で共通。
   掲示板(標準)のときは何もしない(いままでの掲示板のまま)。
   発表するのは currentOrder() の上位◯名(1〜5)。 */
const annEl={root:document.getElementById("announce"),body:document.getElementById("annBody"),cf:document.getElementById("annConfetti")};
const ann={shown:false,pending:0,timers:[],raf:0,srcs:[],ac:null};
/* 結果発表のタイトル。既定の「結果発表」のままなら空(各演出の決まった言葉を使う)、変えていればその言葉を見出しに使う */
function annTitle(){
  const t=document.getElementById("boardTitle").value.trim();
  return (!t||t==="結果発表"||t==="Results")?"":t;
}
function annCfg(){
  const q=id=>document.getElementById(id);
  const c={tpl:annTplNow(),n:Math.max(1,Math.min(6,+q("announceCount").value||3)),prize:""};
  /* 「なし（結果掲示板のみ）」を選んでいるときは、景品があっても演出を出さない(選んでいない演出を勝手に出さない)。
     景品の名前・人数を使うのは、当選カード・ドラムロール・表彰台のどれかを選んだときだけ */
  if(c.tpl==="board")return c;
  const rp=rankPrizesHere();
  if(rp){   // 順位ごとの景品: 上位◯人に、それぞれの景品名をつけて出す(6人以上はドラムロール)
    const all=effOrder().length,part=partPrizeHere();
    c.ranks=rp;c.part=part&&all>rp.length?part:"";
    /* 個別に1人ずつ発表するのは、決勝がある予選なら「決勝に進む上位◯人」、それ以外は「個別に発表する人数」。残りは、あとでまとめて同時に出す */
    const adv=hs&&hs.plan.n>=2&&hs.plan.k>=1&&hs.races[hs.idx].kind!=="final"?hs.plan.k:0;
    c.n=Math.max(1,Math.min(adv?Math.min(6,adv):c.n,rp.length||1,all||1));
    if(!rp.slice(0,c.n).some(Boolean)){c.tpl="drum";c.listOnly=true;}   // 個別に出す順位に景品が1つもないときだけは、下の一覧だけを出す
    else if(c.tpl==="prize")c.tpl=c.n>=2?"podium":"card";
  }else if(hs&&hs.mode==="prize"){   // 景品ごとにレース: 演出を選んでいるときは、景品ごとの名前と当選人数を入れる(当選カードは景品つきカードにする)
    const pz=hs.prizes[hs.idx];
    c.n=pz.w;c.prize=pz.name;
    if(c.tpl==="card")c.tpl="prize";
  }
  return c;
}
function syncAnnounceUI(){
  /* 個別に発表する人数は「景品」の画面で決める(announceCount は値の入れ物として隠したまま) */
  const f=document.getElementById("announceCountField");
  if(f)f.hidden=true;
  syncShowPicks();
}
/* 「③ 発表」の見本(ラジオ)とスイッチを、値の入れ物(隠した select)に合わせる。
   出走表を出さない・発表が「なし」のときは、その音の行を出さない */
function syncShowPicks(){
  const q=id=>document.getElementById(id);
  document.querySelectorAll("#setupDlg .pick").forEach(g=>{
    const s=q(g.dataset.for);
    g.querySelectorAll("input").forEach(r=>{r.checked=r.value===s.value;});
  });
  document.querySelectorAll("#setupDlg .sw input").forEach(c=>{
    const s=q(c.dataset.for);c.checked=s.value!=="off";c.disabled=s.disabled;
  });
  const style=q("lineupStyle").value,board=q("announceTpl").value==="board";
  q("lineupSoundRow").hidden=style==="off";
  q("annSoundBox").hidden=board;
  q("annNoteBoard").hidden=!board;
  q("annNotePick").hidden=board;
  const vol=q("lineupVolume").value,off=q("lineupSfx").value==="off";
  q("lineupVolumeValue").textContent=q("lineupVolumeValueL").textContent=vol+"%";
  q("lineupVolWrap").classList.toggle("is-off",off);q("lineupVolume").disabled=off;
  q("lineupVolWrapL").hidden=off||style==="off";
  q("lineupListen").disabled=off||!SOUND_READY;
  q("annSfxWrap").classList.toggle("is-off",q("annSfx").value==="off");
}
document.querySelectorAll("#setupDlg .pick input").forEach(r=>r.addEventListener("change",()=>{
  const s=document.getElementById(r.closest(".pick").dataset.for);
  s.value=r.value;s.dispatchEvent(new Event("change",{bubbles:true}));
}));
document.querySelectorAll("#setupDlg .sw input").forEach(c=>c.addEventListener("change",()=>{
  const s=document.getElementById(c.dataset.for);
  s.value=c.checked?"on":"off";s.dispatchEvent(new Event("change",{bubbles:true}));
}));
document.getElementById("announceTpl").addEventListener("change",()=>{syncAnnounceUI();if(typeof renderEventSummary==="function")renderEventSummary();});
document.getElementById("announceCount").addEventListener("change",()=>{if(typeof renderEventSummary==="function")renderEventSummary();});
["lineupStyle","lineupSfx"].forEach(id=>document.getElementById(id).addEventListener("change",()=>{syncLineupSfx();syncShowPicks();if(typeof renderEventSummary==="function")renderEventSummary();}));
syncLineupSfx();
syncShowPicks();
document.getElementById("lineupVolume").addEventListener("input",()=>syncShowPicks());
document.getElementById("lineupListen").addEventListener("click",()=>{
  if(lineupVol()<=0){document.getElementById("setupMsg").textContent=L("いまは音が出ない設定です（太鼓の音量と全体の音量を上げてください）","Sound is off right now (raise the drum volume and the master volume)");return;}
  annCtx();annPreload();
  const play=()=>annPlay("hit",0,0,.9,.3,lineupVol());
  const d=ANN_SFX.hit;
  if(d.buf)play();else if(d.p)d.p.then(play);
});
document.addEventListener("DOMContentLoaded",syncEventCrowns);   // export-plan.js は defer なので、読み込みのあとで付ける
window.addEventListener("grs-license-change",syncEventCrowns);
/* 発表の設定は、イベントの準備(ポップアップ③)と、左のパネル(結果発表・演出・サウンド)の両方から変えられる。
   値は元の部品(announceTpl など)が持ち、左のパネルの部品は、変えると元の部品へ写して、元が変わると写し直す */
function mirrorControl(srcId,dstId){
  const s=document.getElementById(srcId),d=document.getElementById(dstId);
  if(!s||!d)return;
  const toD=()=>{d.value=s.value;};
  ["input","change"].forEach(t=>{
    d.addEventListener(t,ev=>{s.value=d.value;s.dispatchEvent(new Event(ev.type,{bubbles:true}));});
    s.addEventListener(t,toD);
  });
  toD();
}
["announceTpl:annTplL","announceCount:annCountL","annSfx:annSfxL","annSfxVolume:annSfxVolumeL","lineupStyle:lineupStyleL","lineupSfx:lineupSfxL","lineupVolume:lineupVolumeL"].forEach(p=>{const a=p.split(":");mirrorControl(a[0],a[1]);});
syncAnnounceUI();
/* 発表の音: 効果音の入り切り・音量・試聴(ポップアップ③。左の「演出・サウンド」と同じ値) */
{
  const q=id=>document.getElementById(id);
  const sv=q("annSfxVolume"),sl=q("annSfxVolumeValue"),se=q("annSfx"),wrap=q("annSfxWrap");
  const slL=q("annSfxVolumeValueL"),wrapL=q("annSfxWrapL");
  const syncA=()=>{sl.textContent=slL.textContent=sv.value+"%";wrapL.hidden=se.value==="off";sv.disabled=se.value==="off";q("annListen").disabled=q("annListenL").disabled=se.value==="off";};
  sv.addEventListener("input",syncA);
  se.addEventListener("change",()=>{syncA();syncShowPicks();if(se.value!=="off")annPreload();if(typeof renderEventSummary==="function")renderEventSummary();});
  window.syncAnnSound=syncA;
  const listen=msgEl=>{
    stopAnnounce();
    if(annSfxVol()<=0){msgEl.textContent=L("いまは音が出ない設定です（効果音を「入れる」にして、音量を上げてください）","Sound is off right now (turn the effect on and raise the volume)");return;}
    annRoll(1.2);annT(()=>annTop(),1300);
  };
  q("annListen").addEventListener("click",()=>listen(q("setupMsg")));
  q("annListenL").addEventListener("click",()=>listen(statusEl));
  syncA();
}
function annT(fn,ms){ann.timers.push(setTimeout(fn,ms));}
function annEl_(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function annCrown(){   // 1位のカードの名前の上に置く、細い線の王冠
  const cr=annEl_("div","ann-crown");
  cr.innerHTML='<svg viewBox="0 0 32 24" aria-hidden="true"><path d="M3.5 19.5 5.5 7l6.5 6.5L16 4l4 9.5L26.5 7l2 12.5Z"/><path d="M4.5 23h23"/></svg>';
  return cr;
}
function annCard(e,i,n,big,pz){
  const c=annEl_("div","ann-card"+(big?" big":""));
  c.style.setProperty("--c",e.color||"#6c5ce7");
  if(n>1)c.appendChild(annEl_("div","ann-rank",IS_I18N?"#"+(i+1):(i+1)+"位"));
  if(e.img&&PAGE_MODE==="classic"){   // 画像を設定した馬だけ丸いアイコンを出す(画像がなければ名前だけ。馬の色はカード下の線で示す)。画像は2Dの出走馬で設定するもので、3Dには設定する場所がないので出さない
    const av=annEl_("div","ann-av");
    av.style.backgroundImage=`url("${String(e.img).replace(/["\\]/g,"")}")`;
    c.appendChild(av);
  }
  c.appendChild(annEl_("div","ann-name",e.name));
  if(pz)c.appendChild(annEl_("div","ann-pz",pz));
  return c;
}
/* 発表の効果音の大きさ: 全体の音量 × 発表の効果音の音量(「入れない」なら 0) */
function annSfxVol(){
  const q=id=>document.getElementById(id);
  if(!q("annSfx")||q("annSfx").value==="off")return 0;
  return soundVolume()*Math.max(0,Math.min(1.5,(+q("annSfxVolume").value||0)/100));
}
/* 効果音: ボタンを押した操作の中で作った AudioContext を使う(スマホは操作なしでは鳴らせない) */
function annCtx(){
  if(!ann.ac){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;ann.ac=new C();}
  if(ann.ac.state==="suspended")ann.ac.resume().catch(()=>{});
  return ann.ac;
}
function annNoise(ac,sec){
  const b=ac.createBuffer(1,Math.ceil(ac.sampleRate*sec),ac.sampleRate),d=b.getChannelData(0);
  for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  return b;
}
/* 発表の効果音は、ElevenLabs で作った音源(assets/audio/announce-*.mp3)。読み込めたらそれを鳴らし、
   読み込み前・失敗したときは、従来の合成音で鳴らす(無音にはしない)。各音源の最後の1秒は使わない。 */
const ANN_SFX={roll:{file:"announce-drumroll",gain:.9},hit:{file:"announce-timpani",gain:1},fan:{file:"announce-cymbal",gain:.85}};
const ANN_CUT=1;
function annPreload(){
  Object.keys(ANN_SFX).forEach(k=>{
    const d=ANN_SFX[k];
    if(d.p)return;
    d.p=fetch(SOUND_BASE+d.file+".mp3")
      .then(r=>{if(!r.ok)throw new Error(d.file+": "+r.status);return r.arrayBuffer();})
      .then(ab=>new OfflineAudioContext(2,1,48000).decodeAudioData(ab))
      .then(buf=>{
        const sr=buf.sampleRate,len=Math.max(.2,buf.duration-ANN_CUT),n=Math.floor(len*sr);
        let peak=0,last=0;
        for(let c=0;c<buf.numberOfChannels;c++){const a=buf.getChannelData(c);for(let i=0;i<n;i++){const v=Math.abs(a[i]);if(v>peak)peak=v;}}
        for(let c=0;c<buf.numberOfChannels;c++){const a=buf.getChannelData(c);for(let i=n-1;i>last;i--){if(Math.abs(a[i])>peak*.06){last=i;break;}}}
        d.len=len;d.peak=peak||1;d.end=Math.min(len,last/sr+.06);d.buf=buf;   // end: 音が実際に鳴っている最後(ロールの最後の打ちを、一打に合わせるため)
      })
      .catch(()=>{d.p=null;});   // 失敗したら合成音のまま。次の機会にもう一度読む
  });
}
function annOut(ac){   // 音源が重なって割れないよう、リミッターを通す
  if(!ann.out||ann.out.ctx!==ac){
    const c=ac.createDynamicsCompressor();
    c.threshold.value=-4;c.knee.value=3;c.ratio.value=14;c.attack.value=.002;c.release.value=.2;
    c.connect(ac.destination);c.ctx=ac;ann.out=c;
  }
  return ann.out;
}
/* 音源を鳴らす。鳴らした(または音量0で鳴らさない)なら true、音源がまだなければ false(合成音で代わりに鳴らす) */
function annPlay(k,when,off,dur,fade,volume){
  const d=ANN_SFX[k];
  if(!d||!d.buf)return false;
  const ac=annCtx(),vol=volume==null?annSfxVol():volume;
  if(!ac||vol<=0)return true;
  const t=ac.currentTime+(when||0),o=off||0,L=Math.max(.05,Math.min(d.len-o,dur||d.len-o)),f=Math.min(fade==null?.12:fade,L/2);
  const src=ac.createBufferSource(),g=ac.createGain(),v=d.gain*vol/d.peak;
  src.buffer=d.buf;
  g.gain.setValueAtTime(v,t);g.gain.setValueAtTime(v,t+L-f);g.gain.linearRampToValueAtTime(0,t+L);
  src.connect(g);g.connect(annOut(ac));src.start(t,o,L);
  ann.srcs.push(src);
  return true;
}
setTimeout(()=>{const e=document.getElementById("annSfx");if(e&&e.value!=="off")annPreload();},1500);   // ふだんは使わない人の読み込みは増やさない(効果音が「入れない」なら読まない)
function annRoll(sec){
  const d=ANN_SFX.roll;
  if(d.buf){   // ロールの最後の打ちが、ちょうど次の一打に重なるようにそろえる
    if(sec<=d.end)annPlay("roll",0,d.end-sec,sec,.05);else annPlay("roll",sec-d.end,0,d.end,.05);
    return;
  }
  const ac=annCtx(),vol=annSfxVol();
  if(!ac||vol<=0)return;
  const t=ac.currentTime,src=ac.createBufferSource(),bp=ac.createBiquadFilter(),g=ac.createGain();
  src.buffer=annNoise(ac,sec);bp.type="bandpass";bp.frequency.value=1000;bp.Q.value=.9;
  g.gain.setValueAtTime(.03,t);g.gain.linearRampToValueAtTime(.22*vol,t+sec);
  const lfo=ac.createOscillator(),lg=ac.createGain();   // 音量を細かく揺らして「ロール」に聞かせる
  lfo.frequency.value=24;lg.gain.value=.12*vol;lfo.connect(lg);lg.connect(g.gain);
  src.connect(bp);bp.connect(g);g.connect(ac.destination);
  src.start(t);src.stop(t+sec);lfo.start(t);lfo.stop(t+sec);
  ann.srcs.push(src,lfo);
}
function annHit(){   // 低くやわらかい一打(ティンパニ)。音源がなければ合成音
  if(annPlay("hit"))return;
  const ac=annCtx(),vol=annSfxVol();
  if(!ac||vol<=0)return;
  const t=ac.currentTime,o=ac.createOscillator(),og=ac.createGain(),src=ac.createBufferSource(),lp=ac.createBiquadFilter(),ng=ac.createGain();
  o.type="sine";o.frequency.setValueAtTime(116,t);o.frequency.exponentialRampToValueAtTime(74,t+.5);
  og.gain.setValueAtTime(0,t);og.gain.linearRampToValueAtTime(.5*vol,t+.012);og.gain.exponentialRampToValueAtTime(.001,t+1.5);
  o.connect(og);og.connect(ac.destination);o.start(t);o.stop(t+1.55);
  src.buffer=annNoise(ac,.3);lp.type="lowpass";lp.frequency.value=420;
  ng.gain.setValueAtTime(.16*vol,t);ng.gain.exponentialRampToValueAtTime(.001,t+.28);
  src.connect(lp);lp.connect(ng);ng.connect(ac.destination);src.start(t);src.stop(t+.3);
  ann.srcs.push(src,o);
}
/* 1位の発表の音。大太鼓＋シンバルの音源が1つで一打を兼ねるので、ティンパニは重ねない。
   音源がなければ、ティンパニ＋ゆっくり立ち上がる和音の合成音 */
function annTop(){
  if(ANN_SFX.fan.buf){annPlay("fan");return;}
  annHit();annFan();
}
function annFan(){   // 1位の発表の和音(合成音。音源がないときの代わり)
  if(annPlay("fan"))return;
  const ac=annCtx(),vol=annSfxVol();
  if(!ac||vol<=0)return;
  const t=ac.currentTime,lp=ac.createBiquadFilter();
  lp.type="lowpass";lp.frequency.value=2600;lp.connect(ac.destination);
  [[196,.13],[261.63,.12],[392,.1],[523.25,.1],[659.25,.07],[1046.5,.025]].forEach(([f,a],i)=>{
    const o=ac.createOscillator(),g=ac.createGain(),st=t+i*.07;
    o.type=f<600?"triangle":"sine";o.frequency.value=f;
    g.gain.setValueAtTime(0,st);g.gain.linearRampToValueAtTime(a*vol,st+.12);g.gain.exponentialRampToValueAtTime(.001,st+3.2);
    o.connect(g);g.connect(lp);o.start(st);o.stop(st+3.3);
    ann.srcs.push(o);
  });
}
function annFinale(){annEl.root.classList.add("lit");annConfetti();}
function annConfetti(){
  if(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const cv=annEl.cf,r=annEl.root.getBoundingClientRect();
  cv.width=Math.max(1,Math.round(r.width));cv.height=Math.max(1,Math.round(r.height));
  const W=cv.width,H=cv.height,cx=cv.getContext("2d"),cols=["#d8c48f","#efe2b8","#a38d55","#f6f1e4"];
  const k=Math.max(.6,Math.min(1.6,H/700));
  const ps=Array.from({length:56},()=>({x:Math.random()*W,y:-20-Math.random()*H*.7,vy:(.9+Math.random()*1.5)*k,
    sw:Math.random()*6.28,sv:.015+Math.random()*.02,sa:(.4+Math.random()*.9)*k,
    w:(4+Math.random()*5)*k,h:(7+Math.random()*7)*k,rot:Math.random()*6,vr:(Math.random()-.5)*.05,fl:Math.random()*6.28,c:cols[Math.floor(Math.random()*cols.length)]}));
  cancelAnimationFrame(ann.raf);
  const t0=performance.now(),DUR=9000;
  const loop=now=>{
    const el=now-t0,fade=el>DUR-1800?Math.max(0,(DUR-el)/1800):1;
    cx.clearRect(0,0,W,H);
    let alive=0;
    for(const p of ps){
      p.y+=p.vy;p.sw+=p.sv;p.x+=Math.sin(p.sw)*p.sa;p.rot+=p.vr;p.fl+=.07;
      if(p.y<H+20)alive++;
      cx.save();cx.globalAlpha=fade*(.55+.45*Math.abs(Math.cos(p.fl)));
      cx.translate(p.x,p.y);cx.rotate(p.rot);cx.scale(1,Math.max(.15,Math.abs(Math.cos(p.fl))));
      cx.fillStyle=p.c;cx.fillRect(-p.w/2,-p.h/2,p.w,p.h);cx.restore();
    }
    if(alive&&el<DUR)ann.raf=requestAnimationFrame(loop);else cx.clearRect(0,0,W,H);
  };
  ann.raf=requestAnimationFrame(loop);
}
function startAnnounce(){
  const cfg=annCfg();
  if(cfg.tpl==="board"||ann.shown)return;
  if(annSfxVol()>0)annPreload();
  if(cfg.tpl==="podium")cfg.n=Math.min(cfg.n,5);   // 表彰台は5位まで
  const top=effOrder().slice(0,cfg.n),n=top.length,rk=cfg.ranks||null;
  const partLab=rk?partPrizeHere():"";
  if(!n)return;
  if(cfg.tpl==="podium"&&n===1)cfg.tpl="card";   // 1名のときは台が1つで寂しいので、当選カードで出す
  ann.shown=true;syncBoardHide();
  if(typeof window.grsTrack==="function")window.grsTrack("announce_show",{announce_template:cfg.tpl});
  annEl.body.textContent="";
  annEl.root.classList.remove("lit");
  annEl.root.hidden=false;
  annEl.root.dataset.n=String(n);
  annEl.root.dataset.tpl=cfg.tpl;
  /* 6位以下の景品と参加賞は、上位の発表が終わったあと、下に小さく出す(場所は最初から空けておき、あとで薄く出す) */
  const rankLab=k=>IS_I18N?"#"+(k+1):(k+1)+"位";
  let restBox=null;
  {
    /* 景品名を見出しにして、その景品の人を札で並べる。同じ景品が続く人は1つにまとめる(参加賞など) */
    const allE=effOrder(),groups=[];
    const add=(prize,r,n)=>{
      const g=groups[groups.length-1];
      if(g&&g.prize===prize)g.items.push({r,n});else groups.push({prize,items:[{r,n}]});
    };
    if(rk){
      const partNames=[];
      for(let k=cfg.listOnly?0:cfg.n;k<rk.length&&k<allE.length;k++){
        if(rk[k])add(rk[k],rankLab(k),allE[k].name);
        else if(partLab)partNames.push(allE[k].name);   // 景品を決めていない順位の人は、参加賞
      }
      if(cfg.part)allE.slice(Math.max(rk.length,cfg.listOnly?0:cfg.n)).forEach(e=>partNames.push(e.name));
      partNames.forEach(n=>add(partLab||cfg.part,"",n));
    }
    if(groups.length){
      restBox=annEl_("div","ann-rest");
      const total=groups.reduce((a,g)=>a+g.items.length,0);
      restBox.classList.add(total<=6?"d1":total<=12?"d2":total<=20?"d3":"d4");   // 人数が多いほど文字を小さく
      const mkGrp=g=>{
        const gr=annEl_("div","ann-rest-grp"+(g.items.length>2?" wide":"")),hd=annEl_("div","ann-rest-hd");
        hd.appendChild(annEl_("span","ann-rest-g",g.prize));
        if(g.items.length>1)hd.appendChild(annEl_("span","ann-rest-c",L(g.items.length+"人",g.items.length+" players")));
        const ch=annEl_("div","ann-rest-chips");
        g.items.forEach(it=>{
          const c=annEl_("span","ann-rest-chip");
          if(it.r)c.appendChild(annEl_("span","ann-rest-r",it.r));
          c.appendChild(annEl_("span","ann-rest-n",it.n));
          ch.appendChild(c);
        });
        gr.append(hd,ch);return gr;
      };
      const isPart=g=>!!partLab&&g.prize===partLab;
      groups.filter(g=>!isPart(g)).forEach(g=>restBox.appendChild(mkGrp(g)));
      const pg=groups.filter(isPart);
      if(pg.length){   // 参加賞は、枠のいちばん下に分けて置く
        const row=annEl_("div","ann-rest-part"+(groups.length>pg.length?" sep":""));
        pg.forEach(g=>row.appendChild(mkGrp(g)));restBox.appendChild(row);
      }
    }
  }
  const showRest=()=>{if(restBox)restBox.classList.add("show");};
  annEl.body.classList.toggle("has-rest",!!restBox);
  clearInterval(ann.fit);ann.fit=setInterval(annFitAll,300);setTimeout(annFitAll,30);   // 下の一覧の場所を空けるため、ほかの部分を少し小さく詰める
  if(cfg.tpl==="drum"){
    const cap=annEl_("div","ann-cap");
    annEl.body.append(annEl_("div","ann-title ann-title-s",annTitle()||_t("当選")));
    annEl.body.append(cap);
    const L2=annBuildLay(top,cfg,rk,partLab,true);
    if(!cfg.listOnly)annEl.body.append(L2.lay);
    if(restBox)annEl.body.append(restBox);
    // 個別の人を、下の順位から1人ずつ(その人の場所でドラムロール)。1位のあと、同時発表の一覧を出す
    const order=cfg.listOnly?[]:top.map((_,k)=>k).reverse();
    const step=i=>{
      const k=order[i],last=i===order.length-1,dur=last?2.2:1.5,sl=L2.slots[k];
      cap.textContent=_t(last?"当選者":"第"+(k+1)+"位");
      sl.slot.classList.add("rolling");
      annRoll(dur);
      annT(()=>{
        sl.slot.classList.remove("rolling");
        if(last)annTop();else annHit();
        sl.card.classList.add("show");
        if(last){cap.textContent="";annT(()=>{annFinale();showRest();},300);return;}
        annT(()=>step(i+1),1500);
      },dur*1000);
    };
    if(!order.length){annT(()=>{annTop();annFinale();showRest();},400);return;}
    annT(()=>step(0),400);
    return;
  }
  if(cfg.tpl==="podium"){
    // 表彰台: 1位を中央に、左右へ2位・3位…と並べる。下の順位の台から順にせり上がり、最後に1位(ロール→紙吹雪)
    const layouts={1:[0],2:[1,0],3:[1,0,2],4:[3,1,0,2],5:[3,1,0,2,4]},hs=[1,.78,.62,.5,.4];
    const title=document.getElementById("boardTitle").value.trim()||_t("結果発表");
    const pod=annEl_("div","ann-podium"),cols=[];
    layouts[n].forEach(i=>{
      const col=annEl_("div","ann-pcol r"+(i+1));
      col.style.setProperty("--k",String(hs[i]));
      const card=annCard(top[i],i,1,false,rk&&rk[i]);
      if(i===0){   // 1位のカードだけ、名前の上に細い線の王冠を置く
        card.insertBefore(annCrown(),card.firstChild);
      }
      col.appendChild(card);
      col.appendChild(annEl_("div","ann-pblock",String(i+1)));
      pod.appendChild(col);cols[i]=col;
    });
    annEl.body.append(annEl_("div","ann-title ann-title-s",title),pod);
    if(restBox)annEl.body.append(restBox);
    let t=300;
    for(let i=n-1;i>=1;i--){const c=cols[i];annT(()=>{c.classList.add("show");annHit();},t);t+=1400;}
    annT(()=>annRoll(2),t);t+=2100;
    annT(()=>{cols[0].classList.add("show");annTop();annFinale();showRest();},t);
    return;
  }
  // 当選カード・景品つきカード: 下の順位から順に出し、最後(1位)で紙吹雪
  const head=annEl_("div","ann-head");
  if(cfg.tpl==="prize"){
    head.appendChild(annEl_("div","ann-sub",annTitle()||_t("景品")));
    head.appendChild(annEl_("div","ann-prize",cfg.prize||_t("景品")));
    const cards=annEl_("div","ann-cards");
    const els=top.map((e,i)=>{const c=annCard(e,i,n,n===1,rk&&rk[i]);cards.appendChild(c);return c;});
    annEl.body.append(head,cards);
    if(restBox)annEl.body.append(restBox);
    els.slice().reverse().forEach((c,j)=>{
      annT(()=>{
        c.classList.add("show");
        if(c===els[0]){annTop();annFinale();showRest();}else annHit();
      },300+j*1300);
    });
    return;
  }
  head.appendChild(annEl_("div","ann-title",annTitle()||_t("当選")));
  const LY=annBuildLay(top,cfg,rk,partLab,false);
  annEl.body.append(head);
  if(!cfg.listOnly)annEl.body.append(LY.lay);
  if(restBox)annEl.body.append(restBox);
  const els=cfg.listOnly?[]:LY.slots.map(x=>x.card);
  if(!els.length){annT(()=>{annTop();annFinale();showRest();},400);return;}
  els.slice().reverse().forEach((c,j)=>{
    annT(()=>{
      c.classList.add("show");
      if(c===els[0]){annTop();annFinale();showRest();}else annHit();
    },300+j*1300);
  });
}
/* 発表の画面が小さい(スマホ・横向きなど)と、中身が入りきらず上下が切れる。はみ出すときだけ、全体を縮めて収める。
   大きな画面では何もしない(縮尺は 1 のまま)。 */
/* 発表の配置: 1位を上に大きく、2〜3位をその下、4位以降はさらに下の小さなカード。同時発表の一覧は、このあとに続く。
   場所は最初から空けておき、カードは下の順位から順に浮かび上がる */
function annBuildLay(top,cfg,rk,partLab,roll){
  const ph=(annEl.root.clientWidth||800)<640,n=top.length,lay=annEl_("div","ann-lay"),slots=[];
  const mk=k=>{
    const slot=annEl_("div","ann-slot");
    const pz=(rk&&rk[k])||(rk&&partLab)||"";
    const c=annCard(top[k],k,n,false,pz);
    c.dataset.tier=k===0?"1":k<3?"2":"3";
    if(k===0)c.insertBefore(annCrown(),c.firstChild);
    slot.appendChild(c);
    if(roll)slot.appendChild(annEl_("div","ann-dots ann-sdots","●●●"));
    slots[k]={slot,card:c};
    return slot;
  };
  const hero=annEl_("div","ann-hero");hero.appendChild(mk(0));lay.appendChild(hero);
  if(n>1){
    const g=annEl_("div","ann-t2");g.style.gridTemplateColumns="repeat("+Math.min(2,n-1)+",1fr)";
    for(let k=1;k<Math.min(3,n);k++)g.appendChild(mk(k));
    lay.appendChild(g);
  }
  if(n>3){
    const g=annEl_("div","ann-t3");g.style.gridTemplateColumns="repeat("+(ph?2:Math.min(n-3,3))+",1fr)";
    for(let k=3;k<n;k++)g.appendChild(mk(k));
    lay.appendChild(g);
  }
  return{lay,slots};
}
/* 名前の長さがばらばらでも、カードの横幅に収まるまで文字を小さくする(それでも入らなければ折り返す) */
function annFitNames(){
  if(annEl.root.hidden)return;
  const W=annEl.root.clientWidth,ph=W<640;
  const mx=ph?{1:W*.085,2:W*.058,3:W*.05}:{1:W*.05,2:W*.03,3:W*.023};
  const lim={1:[28,84],2:[18,46],3:[15,34]};
  const pzmx=ph?{1:W*.045,2:W*.035,3:W*.032}:{1:W*.024,2:W*.018,3:W*.014},pzlim={1:[14,32],2:[12,24],3:[11,18]};
  annEl.body.querySelectorAll(".ann-lay .ann-card").forEach(c=>{
    const t=c.dataset.tier,cs=getComputedStyle(c),avail=c.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0);
    [[".ann-name",mx,lim],[".ann-pz",pzmx,pzlim]].forEach(a=>{
      const e=c.querySelector(a[0]);if(!e)return;
      let sz=Math.max(a[2][t][0],Math.min(a[2][t][1],a[1][t])),mn=sz*.55;
      e.style.maxWidth="100%";e.style.whiteSpace="nowrap";e.style.fontSize=sz+"px";
      while(e.scrollWidth>avail+1&&sz>mn){sz*=.94;e.style.fontSize=sz+"px";}
      if(e.scrollWidth>avail+1)e.style.whiteSpace="normal";
    });
  });
  /* 表彰台・景品ごとのカード: 決まった大きさ(CSS)から、1行に収まるまで縮める。名前が長くても2行にしない */
  annEl.body.querySelectorAll(".ann-pcol .ann-card, .ann-cards .ann-card").forEach(c=>{
    const cs=getComputedStyle(c),avail=c.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0);
    [".ann-name",".ann-pz"].forEach(sl=>{
      const e=c.querySelector(sl);if(!e)return;
      e.style.fontSize="";e.style.whiteSpace="nowrap";e.style.maxWidth="100%";
      let sz=parseFloat(getComputedStyle(e).fontSize)||16;const mn=Math.max(9,sz*.4);
      while(e.scrollWidth>avail+1&&sz>mn){sz*=.94;e.style.fontSize=sz+"px";}
      if(e.scrollWidth>avail+1)e.style.whiteSpace="normal";
    });
  });
}
function annFitAll(){annFitReset();annFitNames();annFit();}
function annFitReset(){const b=annEl.body;b.style.transform=b.style.width=b.style.height=b.style.left=b.style.top=b.style.right=b.style.bottom="";}
function annFit(){
  if(annEl.root.hidden)return;
  const b=annEl.body;annFitReset();
  const R=annEl.root.getBoundingClientRect(),cs=getComputedStyle(b);
  const kids=[...b.children].filter(e=>e.getBoundingClientRect().height>0);
  if(!kids.length||!R.height)return;
  let top=1e9,bot=-1e9;
  kids.forEach(e=>{const r=e.getBoundingClientRect();top=Math.min(top,r.top);bot=Math.max(bot,r.bottom);});
  const need=bot-top,avail=R.height-(parseFloat(cs.paddingTop)||0)-(parseFloat(cs.paddingBottom)||0);
  if(need<=avail+1||avail<40)return;
  const k=Math.max(0.4,avail/need);
  b.style.right="auto";b.style.bottom="auto";b.style.left="50%";b.style.top="50%";
  b.style.width=(100/k)+"%";b.style.height=(100/k)+"%";
  b.style.transform="translate(-50%,-50%) scale("+k+")";
}
function stopAnnounce(){
  clearInterval(ann.fit);ann.fit=0;annFitReset();
  clearTimeout(ann.pending);ann.pending=0;
  ann.timers.forEach(clearTimeout);ann.timers=[];
  cancelAnimationFrame(ann.raf);
  ann.srcs.forEach(x=>{try{x.stop();}catch(_){}});ann.srcs=[];
  ann.shown=false;
  annEl.root.hidden=true;annEl.root.classList.remove("lit");
  annEl.body.textContent="";
  const cx=annEl.cf.getContext("2d");cx.clearRect(0,0,annEl.cf.width,annEl.cf.height);
}
/* 掲示板が出る瞬間(全馬ゴール)に、選んだ発表の演出をすぐ出す(掲示板 → 演出の2段階にしない)。
   2D は race.done、3D は全馬ゴール+入線の余韻(0.6秒)で掲示板に入る。走り直し・やり直し・終了で消す */
function annBoardReached(){
  if(toolMode==="real"){
    if(!real3dReady)return false;
    const s=Real3D.state(),m=Real3D.audioMarks&&Real3D.audioMarks();
    return !!(s.ready&&m&&m.allGoal!=null&&s.frame/Real3D.FPS>=m.allGoal+0.5);
  }
  return !!race&&race.done;
}
/* 発表の演出はイベントモード専用(本番・リハーサル・体験版)。通常のプレビューは結果掲示板のまま。
   掲示板の表示は、イベントモードの出入りに合わせて見回って切り替える */
setInterval(syncBoardHide,200);
function annTick(st){
  const reached=st==="ended"||(st==="running"&&annBoardReached());
  if(reached){
    if(!ann.shown&&!ann.pending&&annCfg().tpl!=="board")startAnnounce();
  }else if(ann.shown||ann.pending)stopAnnounce();
}
/* ---- 名簿と組分け(イベントパス) ----
   名簿は 2D と 3D で共有する(別のキー grs_derby_roster_v1)。名簿があるときの本番は、組ごとに順番に走らせ、
   各組の上位を決勝へ進める。名簿が無いときは、いままでどおり出走馬で1レース。 */
function L(ja,en){return IS_I18N?en:ja;}
const ROSTER_KEY="grs_derby_roster_v1";
var prizeUI={mode:"rank",rows:[{name:"",w:1},{name:"",w:1},{name:"",w:1}]};
var prizeStage="final";   // 景品を編集しているレース("final"=決勝・1レース / "0","1"…=予選の組)
/* 組ごとの景品は「組の番号 → 景品名のリスト」だけ通す(壊れたファイルや保存データで、画面が止まらないように) */
function cleanHeatPrizes(h){
  const out={};
  if(!h||typeof h!=="object"||Array.isArray(h))return out;
  Object.keys(h).slice(0,40).forEach(k=>{
    if(!Array.isArray(h[k]))return;
    out[k]=h[k].slice(0,16).map(x=>typeof x==="string"?x.slice(0,24):"");
  });
  return out;
}
/* 組ごとの「景品のない順位の人は参加賞にする」を外した組の番号(外したものだけ true。初期は全部オン) */
function cleanPartOff(h){
  const out={};
  if(!h||typeof h!=="object"||Array.isArray(h))return out;
  Object.keys(h).slice(0,40).forEach(k=>{if(h[k]===true)out[k]=true;});
  return out;
}
let rosterData={roster:[],heats:null,prizesText:"",looks:{},heatPrizes:{},heatPartOff:{},partPrize:"",advanceLabel:""};
try{
  const r=JSON.parse(localStorage.getItem(ROSTER_KEY)||"null");
  if(r&&Array.isArray(r.roster))rosterData={roster:r.roster.filter(x=>x&&x.id&&typeof x.name==="string").slice(0,Heats.MAX_ROSTER),heats:r.heats||null,prizesText:typeof r.prizesText==="string"?r.prizesText:"",looks:r.looks&&typeof r.looks==="object"?r.looks:{},heatPrizes:cleanHeatPrizes(r.heatPrizes),heatPartOff:cleanPartOff(r.heatPartOff),partPrize:typeof r.partPrize==="string"?r.partPrize.slice(0,24):"",advanceLabel:typeof r.advanceLabel==="string"?r.advanceLabel.slice(0,24):""};
}catch(_){}
function saveRoster(){try{localStorage.setItem(ROSTER_KEY,JSON.stringify(rosterData));}catch(_){}}
function rosterList(){return rosterData.roster;}
function rosterActive(){return isEventTier()&&rosterList().length>=MIN_ENTRIES;}
/* 保存された組分けを、いまの名簿に合わせて整えて返す(足りなければ初期値) */
function planNow(){
  const r=rosterList();
  let p=rosterData.heats;
  if(!p||typeof p!=="object"){
    const d=Heats.defaultPlan(r.length);
    p={n:d.n,k:d.k,assign:Heats.autoAssign(r.map(x=>x.id),d.n)};
  }
  return{n:Math.max(1,Math.min(Heats.MAX_N,+p.n||1)),k:Math.max(0,Math.min(Heats.MAX_K,+p.k||0)),assign:p.assign&&typeof p.assign==="object"?p.assign:{}};
}
function savePlan(p){rosterData.heats=p;saveRoster();try{renderEntFromRoster();}catch(_){}}
function planText(){
  const p=planNow();
  if(p.n===1)return L("1レース","1 race");
  return L(p.n+"組"+(p.k>0?"（各組の上位"+p.k+"人が決勝）":"（決勝なし）"),p.n+" heats"+(p.k>0?" (top "+p.k+" of each go to the final)":" (no final)"));
}
function issueText(it){
  const nm=Heats.name(it.i||0);
  if(it.t==="un")return L("未割り当てが"+it.n+"人います","There are "+it.n+" unassigned people");
  if(it.t==="big")return L(nm+"組が"+it.n+"人です(最大"+Heats.MAX_HEAT+"人)。組を増やすか、移してください","Group "+nm+" has "+it.n+" (max "+Heats.MAX_HEAT+"). Add heats or move people");
  if(it.t==="small")return L(nm+"組が"+it.n+"人です(2人以上必要)",nm+" has "+it.n+" (needs at least 2)");
  return L("決勝が"+it.n+"人になります(2〜"+Heats.MAX_HEAT+"人にしてください)","The final would have "+it.n+" people (must be 2–"+Heats.MAX_HEAT+")");
}
function renderRoster(){
  if(!isEventTier())return;   // 無料・標準プランでは鍵つきの表示だけ(中身は syncEventPanel が出す)
  const q=id=>document.getElementById(id);
  if(!q("rosterBox"))return;
  const r=rosterList(),ta=q("rosterText");
  if(document.activeElement!==ta)ta.value=r.map(x=>x.name).join("\n");
  q("heatOpen").disabled=r.length<MIN_ENTRIES;q("rosterClear").disabled=!r.length;
  q("heatOpen").hidden=r.length<MIN_ENTRIES;
  q("heatOpen").classList.toggle("btn-attn",r.length>=MIN_ENTRIES&&!Heats.check(r,planNow()).ok);
  let t;
  if(r.length<MIN_ENTRIES)t=L("名簿がないときは、出走馬（"+entries.length+"頭）で走ります。","With no roster, the race uses your horses ("+entries.length+").");
  else{
    const ck=Heats.check(r,planNow());
    t=L("名簿 "+r.length+"人 → ","Roster: "+r.length+" people → ")+planText()+(ck.ok?"":L("　⚠ 組分けを確認してください","  ⚠ Check the heat split"));
  }
  q("rosterSummary").textContent=t;
  rosterLive();renderEventSummary();
  try{renderEntFromRoster();}catch(_){}
}
function loadRoster(auto){
  const q=id=>document.getElementById(id);
  const res=Heats.parseRoster(q("rosterText").value);
  if(res.list.length<MIN_ENTRIES){
    if(!auto)q("rosterSummary").textContent=L("名簿は2人以上必要です。1行に1人ずつ入れてください。","A roster needs at least 2 people, one per line.");
    return;
  }
  // 同じ名前の人は前の id を引き継ぐ(名簿を直しても、組分けが消えないように)
  const old=rosterList().slice(),used=[];
  const list=res.list.map(x=>{
    const k=old.findIndex(o=>o.name===x.name&&used.indexOf(o.id)<0);
    if(k>=0){used.push(old[k].id);return{id:old[k].id,name:x.name};}
    return x;
  });
  const unchanged=list.length===old.length&&used.length===list.length;
  if(!old.length&&typeof window.grsTrack==="function")window.grsTrack("roster_loaded",{});
  rosterData.roster=list;
  if(!unchanged||!rosterData.heats){
    const d=Heats.defaultPlan(list.length),prev=rosterData.heats;
    if(prev&&prev.n>=d.n){   // 組の数を保ち、前からいる人はそのまま・新しい人は人数の少ない組へ
      const keep={},cnt=Array.from({length:prev.n},()=>0);
      list.forEach(x=>{const a=prev.assign&&prev.assign[x.id];if(Number.isInteger(a)&&a>=0&&a<prev.n){keep[x.id]=a;cnt[a]++;}});
      list.forEach(x=>{if(keep[x.id]==null){let m=0;cnt.forEach((c,i)=>{if(c<cnt[m])m=i;});keep[x.id]=m;cnt[m]++;}});
      rosterData.heats={n:prev.n,k:prev.n===1?0:prev.k,assign:keep};
    }else rosterData.heats={n:d.n,k:d.k,assign:Heats.autoAssign(list.map(x=>x.id),d.n)};
  }
  saveRoster();
  renderRoster();
  const notes=[];
  if(res.dup.length)notes.push(L("同じ名前があります: "+res.dup.join("、"),"Duplicate names: "+res.dup.join(", ")));
  if(res.truncated)notes.push(L(res.truncated+"人の名前を"+Heats.NAME_LEN+"文字に切りました",res.truncated+" name(s) cut to "+Heats.NAME_LEN+" characters"));
  if(res.over)notes.push(L(res.over+"人は上限("+Heats.MAX_ROSTER+"人)を超えたので読み込みません",res.over+" over the limit ("+Heats.MAX_ROSTER+") were skipped"));
  if(notes.length)q("rosterSummary").textContent+="　"+notes.join(" / ");
  renderCheck();renderEventSummary();rosterLive();
  try{renderPrize();}catch(_){}
}
/* 入力しているあいだの人数と重複を、その場で見せる */
function rosterLive(){
  const q=id=>document.getElementById(id);
  const el=q("rosterLive"),ta=q("rosterText");
  if(!el)return;
  const res=Heats.parseRoster(ta.value),cur=rosterList().map(x=>x.name).join("\n"),now=res.list.map(x=>x.name).join("\n");
  if(!ta.value.trim()){el.textContent="";el.className="roster-live";return;}
  let t=L("いま "+res.list.length+"人","Now "+res.list.length+(res.list.length===1?" person":" people"));
  if(res.dup.length)t+=L("　⚠ 同じ名前: "+res.dup.join("、"),"  ⚠ Duplicate names: "+res.dup.join(", "));
  if(res.list.length<MIN_ENTRIES)t+=L("　（2人以上必要です）"," (needs at least 2)");
  else t+=(now===cur)?L("　✓ 名簿に登録済み（自動で保存されます）","  ✓ Saved as the roster (automatic)"):L("　入力が終わると、自動で名簿に登録します…","  Saving automatically when you stop typing…");
  el.textContent=t;
  el.className="roster-live"+(res.dup.length?" warn":"");
}
let rosterTimer=0;
// ---- 組分けの盤面 ----
let heatSel=null;   // 選んでいる名前(タップ → 移したい組のボタン)
function openHeatDlg(){
  if(rosterList().length<MIN_ENTRIES)return;
  const q=id=>document.getElementById(id);
  const nS=q("heatN"),kS=q("heatK");
  if(!nS.options.length){
    for(let i=1;i<=Heats.MAX_N;i++)nS.add(new Option(L(i+"組",i+(i===1?" heat":" heats")),String(i)));
    kS.add(new Option(L("なし","none"),"0"));
    for(let i=1;i<=Heats.MAX_K;i++)kS.add(new Option(L(i+"人",String(i)),String(i)));
  }
  heatSel=null;q("heatDlg").hidden=false;renderHeat();
}
function closeHeatDlg(){document.getElementById("heatDlg").hidden=true;renderRoster();renderCheck();}
function heatMove(id,idx){
  const p=planNow();
  if(idx<0)delete p.assign[id];else p.assign[id]=idx;
  savePlan(p);heatSel=null;renderHeat();
}
function renderHeat(){
  const q=id=>document.getElementById(id);
  const r=rosterList(),p=planNow(),{g,un}=Heats.groups(r,p),ck=Heats.check(r,p);
  q("heatN").value=String(p.n);q("heatK").value=String(p.n>=2?p.k:0);q("heatK").disabled=p.n<2;
  const msg=q("heatMsg");
  msg.className="hint heat-msg "+(ck.ok?"ok":"warn");
  msg.textContent=ck.ok?L("✅ 組分けは完了です"+(ck.finalists?"（決勝 "+ck.finalists+"人）":""),"✅ Heat split is ready"+(ck.finalists?" (final: "+ck.finalists+")":""))
                       :"⚠ "+ck.issues.map(issueText).join(" / ");
  const board=q("heatBoard");board.textContent="";
  const cols=[{idx:-1,title:L("未割り当て","Unassigned"),list:un}].concat(g.map((l,i)=>({idx:i,title:L(Heats.name(i)+"組","Group "+Heats.name(i)),list:l})));
  cols.forEach(c=>{
    const col=document.createElement("div");col.className="heat-col"+(c.idx<0?" tray":"");
    const hd=document.createElement("div");hd.className="heat-h";
    const over=c.idx>=0&&c.list.length>Heats.MAX_HEAT;
    hd.innerHTML="<b></b><span></span>";
    hd.firstChild.textContent=c.title;
    hd.lastChild.textContent=L(c.list.length+"人",String(c.list.length));
    if(over)hd.lastChild.className="over";
    col.appendChild(hd);
    if(heatSel){
      const cur=p.assign[heatSel];const here=(Number.isInteger(cur)&&cur>=0&&cur<p.n?cur:-1)===c.idx;
      if(!here){
        const b=document.createElement("button");b.type="button";b.className="btn heat-here";
        b.textContent=c.idx<0?L("未割り当てに戻す","Unassign"):L("ここへ入れる","Move here");
        b.addEventListener("click",()=>heatMove(heatSel,c.idx));
        col.appendChild(b);
      }
    }
    const chips=document.createElement("div");chips.className="heat-chips";
    c.list.forEach(m=>{
      const chip=document.createElement("button");chip.type="button";chip.className="heat-chip"+(heatSel===m.id?" sel":"");
      chip.textContent=m.name;chip.draggable=true;
      chip.addEventListener("click",()=>{heatSel=heatSel===m.id?null:m.id;renderHeat();});
      chip.addEventListener("dragstart",ev=>{ev.dataTransfer.setData("text/plain",m.id);ev.dataTransfer.effectAllowed="move";});
      chips.appendChild(chip);
    });
    col.appendChild(chips);
    col.addEventListener("dragover",ev=>{ev.preventDefault();col.classList.add("drop");});
    col.addEventListener("dragleave",()=>col.classList.remove("drop"));
    col.addEventListener("drop",ev=>{ev.preventDefault();col.classList.remove("drop");const id=ev.dataTransfer.getData("text/plain");if(id&&r.some(x=>x.id===id))heatMove(id,c.idx);});
    board.appendChild(col);
  });
}
document.getElementById("rosterText").addEventListener("input",()=>{rosterUndoClear();rosterLive();clearTimeout(rosterTimer);rosterTimer=setTimeout(()=>{loadRoster(true);rosterLive();},700);});
document.getElementById("rosterText").addEventListener("change",()=>loadRoster(true));   // 入力欄を離れたら、そのまま反映する(押し忘れ防止)
/* 名簿を置き換える操作(出走馬の名前・例・クリア)の直前の状態を1つだけ覚えておき、「元に戻す」で戻せるようにする */
let rosterUndo=null;
function rosterUndoSave(nextText){
  const box=document.getElementById("rosterText");
  if(!box.value.trim()||box.value===nextText)return;   // 空のとき・同じ中身のときは、覚えない
  rosterUndo={text:box.value,roster:JSON.parse(JSON.stringify(rosterData.roster)),heats:rosterData.heats?JSON.parse(JSON.stringify(rosterData.heats)):null};
  document.getElementById("rosterUndo").hidden=false;
}
function rosterUndoClear(){rosterUndo=null;document.getElementById("rosterUndo").hidden=true;}
document.getElementById("rosterUndo").addEventListener("click",()=>{
  if(!rosterUndo)return;
  const u=rosterUndo;
  document.getElementById("rosterText").value=u.text;
  rosterData.roster=u.roster;rosterData.heats=u.heats;saveRoster();
  rosterUndoClear();
  renderRoster();renderCheck();renderEventSummary();rosterLive();
  try{renderEntFromRoster();}catch(_){}
});
document.getElementById("rosterFromEntries").addEventListener("click",()=>{
  const t=entries.map(e=>e.name).join("\n");
  rosterUndoSave(t);
  document.getElementById("rosterText").value=t;loadRoster(true);rosterLive();
});
document.getElementById("rosterSample").addEventListener("click",()=>{
  const names=IS_I18N?["Alex","Sam","Jordan","Taylor","Morgan","Casey","Riley","Jamie","Avery","Quinn","Drew","Blake"]:["田中","鈴木","佐藤","高橋","伊藤","渡辺","山本","中村","小林","加藤","吉田","山田"];
  rosterUndoSave(names.join("\n"));
  document.getElementById("rosterText").value=names.join("\n");loadRoster(true);rosterLive();
});
document.getElementById("heatOpen").addEventListener("click",openHeatDlg);
document.getElementById("heatClose").addEventListener("click",closeHeatDlg);
document.getElementById("rosterClear").addEventListener("click",()=>{
  if(!confirm("名簿と組分けを消します。よろしいですか？"))return;
  rosterUndoSave("");
  rosterData.roster=[];rosterData.heats=null;saveRoster();document.getElementById("rosterText").value="";renderRoster();renderCheck();renderEventSummary();rosterLive();
});
document.getElementById("heatN").addEventListener("change",ev=>{
  const p=planNow(),n=+ev.target.value;
  Object.keys(p.assign).forEach(id=>{if(p.assign[id]>=n)delete p.assign[id];});   // なくなる組の人は未割り当てへ
  p.n=n;if(n===1)p.k=0;else if(!p.k)p.k=Math.min(2,Math.floor(Heats.MAX_HEAT/n));
  savePlan(p);renderHeat();
});
document.getElementById("heatK").addEventListener("change",ev=>{const p=planNow();p.k=+ev.target.value;savePlan(p);renderHeat();});
document.getElementById("heatRandom").addEventListener("click",()=>{const p=planNow();p.assign=Heats.autoAssign(rosterList().map(x=>x.id),p.n);savePlan(p);heatSel=null;renderHeat();});
document.getElementById("heatClear").addEventListener("click",()=>{const p=planNow();p.assign={};savePlan(p);heatSel=null;renderHeat();});
document.addEventListener("keydown",ev=>{
  if(ev.key==="Escape"&&!document.getElementById("heatDlg").hidden){ev.preventDefault();closeHeatDlg();}
});
/* ---- 組分けつきの本番: 組ごとに走らせ、各組の上位を決勝へ ---- */
let hs=null,liveEndedAt=0;
function makeHeatRun(roster,plan){
  const{g}=Heats.groups(roster,plan);
  return{roster,plan:{n:plan.n,k:plan.n>=2?plan.k:0},races:g.map(m=>({kind:"heat",members:m})),idx:0,rec:[],finalMade:false};
}
function stageTitle(i){
  if(!hs)return "";
  if(hs.mode==="prize"){const pz=hs.prizes[i],t=(i+1)+"/"+hs.prizes.length+": "+pz.name;return L("景品 "+t,"Prize "+t);}
  const r=hs.races[i];
  if(r.kind==="final")return L("決勝","Final");
  if(hs.plan.n===1)return "";
  const nm=Heats.name(i),pos=" ("+(i+1)+"/"+hs.plan.n+")";
  return hs.plan.k>0?L("予選 "+nm+"組"+pos,"Heat "+nm+pos):L(nm+"組"+pos,"Group "+nm+pos);
}
function nextLabel(){
  if(!hs)return "";
  if(hs.mode==="prize"){   // 当選者を除いて2人以上残るときだけ次の景品へ
    return hs.idx<hs.prizes.length-1&&prizeNextMembers().length>=2?stageTitle(hs.idx+1):"";
  }
  if(hs.idx<hs.races.length-1)return stageTitle(hs.idx+1);
  if(!hs.finalMade&&hs.plan.k>0&&hs.plan.n>=2&&hs.idx===hs.plan.n-1)return L("決勝","Final");
  return "";
}
function resetStage(){
  realDirty=true;classicDirty=true;
  render();
  if(toolMode==="real"){if(real3dReady){Real3D.pause();applyRealRace();}}
  else{race=null;paused=false;}
  if(window.GRSExportCTA)GRSExportCTA.hideEnd();
}
/* 名前が同じ人は、出走馬タブで決めた見た目(色・画像・脚質・毛色)を使う。いまの出走馬 → 名簿から読み込んだときに覚えた見た目 → 自動 の順 */
function lookOf(name){
  if(demoActive)return null;
  const cur=((liveBackup&&liveBackup.entries)||entries).find(e=>e.name===name);
  if(cur)return cur;
  return (rosterData.looks&&rosterData.looks[name])||null;
}
function stageEntries(i){
  return hs.races[i].members.map((r,j)=>{
    const lk=lookOf(r.name)||{};
    return{id:r.id,name:r.name,color:lk.color||DEFAULT_COLORS[j%DEFAULT_COLORS.length],img:typeof lk.img==="string"?lk.img:null,gate:j+1,style:lk.style||"auto",coat:lk.coat||null};
  });
}
/* いまの出走馬の見た目を、名前をキーにして覚える(別の組を読み込んでも消えない) */
function rememberLooks(list){
  if(!rosterData.looks||typeof rosterData.looks!=="object")rosterData.looks={};
  list.forEach(e=>{
    if(!e.name)return;
    rosterData.looks[e.name]={color:e.color,style:e.style,coat:e.coat,img:(typeof e.img==="string"&&e.img.length<40000)?e.img:null};
  });
  const keys=Object.keys(rosterData.looks);
  if(keys.length>Heats.MAX_ROSTER)keys.slice(0,keys.length-Heats.MAX_ROSTER).forEach(k=>delete rosterData.looks[k]);
  if(JSON.stringify(rosterData.looks).length>300000)Object.keys(rosterData.looks).forEach(k=>{rosterData.looks[k].img=null;});
}
function loadGroupToEntries(members,label){
  if(!members.length||members.length>MAX_ENTRIES)return;
  if(!confirm(L("いまの出走馬を、"+label+"の"+members.length+"人に置き換えます。よろしいですか？\n（いまの出走馬の見た目は、名前ごとに覚えておきます）","Replace the current horses with "+label+" ("+members.length+" people)?\n(The current horses' looks are remembered by name.)")))return;
  rememberLooks(entries);saveRoster();
  entries=members.map((m,j)=>{
    const lk=(rosterData.looks&&rosterData.looks[m.name])||{};
    return{id:newEntryId(),name:m.name,color:lk.color||DEFAULT_COLORS[j%DEFAULT_COLORS.length],img:typeof lk.img==="string"?lk.img:null,gate:j+1,style:lk.style||"auto",coat:lk.coat||null};
  });
  render();
  if(typeof window.grsTrack==="function")window.grsTrack("roster_to_entries",{});
  const st=document.getElementById("status");if(st)st.textContent=L(label+"の"+members.length+"人を出走馬に読み込みました。色や画像を決めると、本番で同じ名前の人に使われます。",label+": loaded "+members.length+" people as horses. Looks you set are used for the same names in the live event.");
}
/* 出走馬タブの「名簿から出走馬を作る」 */
function renderEntFromRoster(){
  const box=document.getElementById("entFromRoster");
  if(!box)return;
  const q=id=>document.getElementById(id);
  const ev=isEventTier();
  box.hidden=!ev;   // イベントパス以外には出さない(案内はイベントパネル側にある)
  if(!ev)return;
  box.classList.remove("is-locked");
  box.querySelector(".lock-chip").hidden=true;
  const hint=q("entFromRosterHint"),btns=q("entFromRosterBtns");
  btns.textContent="";
  setTimeout(()=>{hint.hidden=!hint.textContent;},0);
  const add=(text,fn,dis)=>{const b=document.createElement("button");b.type="button";b.className="btn btn-sm";b.textContent=text;b.disabled=!!dis||!ev;b.addEventListener("click",fn);btns.appendChild(b);};
  if(!ev){hint.textContent=L("イベントモードの参加者を、このリストに入れられます。","Put your Event Mode people into this list.");return;}
  if(!rosterActive()){
    hint.textContent=L("イベントモードで参加者を入れると、ここから入れられます。","Add people in Event Mode, then put them into this list from here.");
    add(L("参加者を入れる","Add people"),()=>setupOpen(1));
    return;
  }
  const r=rosterList(),p=planNow(),gr=Heats.groups(r,p);
  hint.textContent="";
  if(p.n>=2){
    gr.g.forEach((m,i)=>{
      const nm=Heats.name(i),lab=L(nm+"組","Group "+nm);
      add(L("＋ "+lab+"（"+m.length+"人）","+ "+lab+" ("+m.length+")"),()=>loadGroupToEntries(m,lab),!m.length||m.length>MAX_ENTRIES);
    });
  }
  if(r.length<=MAX_ENTRIES)add(L("＋ 全員（"+r.length+"人）","+ Everyone ("+r.length+")"),()=>loadGroupToEntries(r,L("全員","everyone")));
  else if(p.n<2){
    hint.textContent+=L("　"+(MAX_ENTRIES+1)+"人以上は、組に分けると入れられます。"," Over "+MAX_ENTRIES+": split into heats first.");
    add(L("組分けする","Make heats"),()=>openHeatDlg());
  }
}
function loadStage(i){
  hs.idx=i;hs.rec[i]=null;
  entries=stageEntries(i);
  demoDraw=null;drawNote="";liveFresh=true;
  stopAnnounce();
  resetStage();
  syncLiveBadge();liveTick();
}
/* 景品ごとにレース: 次の景品のレースに出る人。当選者は出ない(欠席者は、そのレースの前に外してあるので、ここには入らない) */
function prizeNextMembers(){
  const rec=hs.rec[hs.idx],mem=hs.races[hs.idx].members;
  if(!rec)return mem.slice(hs.prizes[hs.idx].w);
  const win=rec.slice(0,hs.prizes[hs.idx].w);
  return mem.filter(m=>!win.includes(m.id));
}
function liveNextAction(){
  if(!hs||liveState()!=="ended")return;
  if(!hs.rec[hs.idx])liveTick();   // ゴール直後(次の見回りの前)でも、このレースの結果を記録してから進む
  if(!nextLabel())return;
  if(hs.mode==="prize"){   // 当選者を除いた参加者で、次の景品のレース
    hs.races[hs.idx+1]={kind:"prize",members:prizeNextMembers()};
  }else if(hs.idx===hs.races.length-1){   // 最後の予選が終わった → 決勝を作る
    const adv=Heats.advancers(hs.roster,hs.plan,hs.rec);
    hs.races.push({kind:"final",members:adv});hs.finalMade=true;
  }
  loadStage(hs.idx+1);
}
function syncLiveBadge(){
  const reh=rehearsal,demo=demoActive;
  const stage=stageTitle(hs?hs.idx:0);
  const note=reh?_t(demo?"サンプルの名前・結果は保存されません":"結果は本番とは別に保存されます"):(demo?_t("体験版（サンプルの名前）"):"");
  const rest=[note,stage].filter(Boolean).join(" ・ ");
  liveEl.badge.textContent="";
  liveEl.badge.classList.toggle("is-reh",!!reh);
  if(reh){const tg=document.createElement("span");tg.className="reh-tag";tg.textContent="🎬 "+_t("リハーサル");liveEl.badge.appendChild(tg);}
  if(rest)liveEl.badge.appendChild(document.createTextNode(rest));
  liveEl.badge.hidden=!liveEl.badge.childNodes.length;
  document.getElementById("annStage").textContent=stage;
}
function makeDemoRoster(n){
  return Array.from({length:n},(_,i)=>({id:"d"+(i+1),name:IS_I18N?"Sample "+(i+1):"サンプル"+(i+1)}));
}
/* ---- 景品リスト(連続抽選)・結果記録・ゴールのリプレイ ---- */
function prizeList(){return Heats.parsePrizes(rosterData.prizesText||"");}
function prizePool(){
  return rosterActive()?rosterList().map(r=>({id:r.id,name:r.name})):entries.map(e=>({id:e.id,name:e.name}));
}
function heatsActive(){return rosterActive()&&planNow().n>=2;}
/* 景品リストの読み取り。mode: none / series(景品ごとにレース) / rank(1レースの順位で配る)。
   rank の ranks は 1位・2位…の景品名。「景品名 × 人数」でも、組分け(17人以上など)があるときは決勝の順位で上から順に配る(rank 扱い)。
   issue は、いまの参加者・組分けと合わないときの文章 */
let prizeFixHeat=-1;   // 予選の組の景品が、組の人数を超えているとき、その組の番号(-1=なし)
let prizeFixK=0;   // 景品が決勝の人数を超えているとき、「各組の上位◯人」の直し案(0=なし)
function prizeSpec(){
  prizeFixK=0;prizeFixHeat=-1;
  const text=rosterData.prizesText||"";
  const rk=Heats.parseRankPrizes(text);
  const hv=heatsActive(),pool=prizePool().length;
  const fin=hv?Heats.check(rosterList(),planNow()).finalists:0;
  const rankIssue=(ranks,fromSeries)=>{
    const n=ranks.length;
    if(n>Heats.MAX_RANK_PRIZES)return L("景品は最大"+Heats.MAX_RANK_PRIZES+"位までです","Prizes go up to rank "+Heats.MAX_RANK_PRIZES+" at most");
    if(hv&&planNow().k<1){   // 決勝がないとき、決勝の景品は使わない(予選の組ごとの景品だけ)
      return fromSeries?L("組分けがあるときの「景品ごとにレース」は、決勝で行います。決勝に進む人数（各組の上位◯人）を決めるか、「順位ごとに配る」にしてください","With heats, \"one race per prize\" is run in the final. Set how many from each heat go to the final, or switch to \"by place\"."):"";
    }
    const cap=hv?fin:pool;
    if(hv&&n>cap){   // 各組の上位の人数を増やせば足りるか調べて、直し方を出す
      let fixK=0;
      for(let k=planNow().k+1;k<=Heats.MAX_K;k++){const f=Heats.check(rosterList(),{...planNow(),k}).finalists;if(f>=n&&f<=Heats.MAX_HEAT){fixK=k;break;}}
      const base=L("景品の人数（"+n+"人）が決勝の人数（"+cap+"人）を超えています","The number of winners ("+n+") exceeds the final's size ("+cap+")");
      if(fixK){prizeFixK=fixK;return base+L("。各組の上位を"+fixK+"人にすれば足ります",". Sending the top "+fixK+" from each heat would be enough");}
      return base+L("。組の数を変えるか、景品を減らしてください（決勝は16人までです）",". Change the number of heats or reduce the prizes (the final holds up to 16)");
    }
    if(n>cap)return L("景品の人数（"+n+"人）が"+(hv?"決勝":"参加者")+"の人数（"+cap+"人）を超えています","The number of winners ("+n+") exceeds the "+(hv?"final":"people")+" count ("+cap+")");
    return "";
  };
  const hpIssue=()=>{
    if(!hv)return "";
    const g=Heats.groups(rosterList(),planNow()).g;
    for(let i=0;i<g.length;i++){const n=((rosterData.heatPrizes&&rosterData.heatPrizes[i])||[]).length;if(n>g[i].length){prizeFixHeat=i;const nf=noFinal();return L((nf?"":"予選")+Heats.name(i)+"組の景品（"+n+"人ぶん）が、組の人数（"+g[i].length+"人）を超えています",(nf?"Group ":"Heat ")+Heats.name(i)+" has "+n+" prizes for "+g[i].length+" people");}}
    return "";
  };
  if(rk.count&&hv&&planNow().k<1)return{mode:"none",issue:hpIssue()};   // 決勝がないときは、決勝の景品は使わない
  if(rk.count){
    if(rk.bad)return{mode:"rank",ranks:rk.names,issue:L("順位つきの景品は「1位: 景品名」の形で、同じ順位を2回書かないでください（他の書き方とは混ぜられません。順位は1〜"+Heats.MAX_RANK_PRIZES+"位）","Write rank prizes as \"1st: Prize\" and do not repeat a rank (do not mix with other formats; ranks 1 to "+Heats.MAX_RANK_PRIZES+")")};
    return{mode:"rank",ranks:rk.names,issue:rankIssue(rk.names)||hpIssue()};
  }
  const ser=Heats.parsePrizes(text);
  if(!ser.length)return{mode:"none",issue:hpIssue()};
  if(hv){   // 決勝の順位に沿って、景品を上から順に配る
    const ranks=[];
    ser.forEach(p=>{for(let i=0;i<p.w;i++)ranks.push(p.name);});
    return{mode:"rank",ranks,fromSeries:true,issue:rankIssue(ranks,true)};
  }
  let issue="";
  const win=ser.reduce((a,p)=>a+p.w,0);
  if(pool>Heats.MAX_HEAT)issue=L("連続抽選の参加者は16人以下です（いま"+pool+"人）","A prize series needs 16 or fewer people (now "+pool+")");
  else if(win>pool-1)issue=L("当選人数の合計（"+win+"人）が参加者（"+pool+"人）に対して多すぎます。参加者より1人以上少なくしてください","Total winners ("+win+") is too many for "+pool+" people; keep it at least 1 below the number of people");
  return{mode:"series",items:ser,issue};
}
function prizeIssue(){return prizeSpec().issue||"";}
/* 17人以上は組分けになるので、「景品ごとにレース」(全員で1レースずつ)は選べない */
function seriesBlocked(){return rosterActive()&&rosterList().length>Heats.MAX_HEAT;}
/* 配り方を切り替えるときの、景品欄の引き継ぎ。
   景品ごと→順位ごと: 当選人数の数だけ、同じ景品を上から並べる(16位まで。超えた分は lost)
   順位ごと→景品ごと: 景品のある順位を、1つずつ(1名)にする */
function convertPrizeRows(rows,from,to){
  if(from===to)return{rows,lost:0};
  const named=rows.filter(r=>r.name.trim());
  if(to==="rank"){
    const all=[];
    named.forEach(r=>{for(let i=0;i<Math.max(1,r.w||1);i++)all.push({name:r.name,w:1});});
    const out=all.slice(0,Heats.MAX_RANK_PRIZES);
    return{rows:out.length?out:[{name:"",w:1},{name:"",w:1},{name:"",w:1}],lost:all.length-out.length};
  }
  const out=named.slice(0,Heats.MAX_PRIZES).map(r=>({name:r.name,w:1}));
  return{rows:out.length?out:[{name:"",w:1},{name:"",w:1},{name:"",w:1}],lost:0};
}
function prizeCount(ranks){return (ranks||[]).filter(Boolean).length;}   // 景品のある順位の数(空欄の順位は数えない)
/* 景品がある設定か。結果の発表が「なし」だと景品は画面に出ないので、その案内を出すかどうかに使う */
function prizesShown(){
  if(demoActive)return !!(demoRankPrizes||demoHeatRanks.length||demoPartPrize||(hs&&hs.mode==="prize"));
  if(!isEventTier())return false;
  if(prizeSpec().mode!=="none")return true;
  if(heatsActive()&&Object.values(rosterData.heatPrizes||{}).some(a=>prizeCount(a)))return true;
  return heatsActive()&&!!String(rosterData.partPrize||"").trim();
}
/* 参加賞(rosterData.partPrize)を受け取る人。
   ・決勝がある組分け: 予選で敗退した人(各組の上位◯人より下)。決勝に進んだ人は、決勝の順位の景品で決まるので、決勝では配らない
   ・決勝がない組分け: 各組で、景品のある順位より下の全員
   ・1レース: 景品のある順位より下の全員 */
function partPrizeHere(){
  if(hs&&hs.mode==="prize")return "";
  const heatStage=!!hs&&hs.plan.n>=2;
  if(heatStage&&hs.races[hs.idx].kind==="final")return "";
  if(demoActive)return demoPartPrize;
  if(!isEventTier())return "";
  if(heatStage&&hs.races[hs.idx].kind==="heat"&&rosterData.heatPartOff&&rosterData.heatPartOff[hs.idx])return "";   // この組は、参加賞でまとめない設定
  const sp=prizeSpec();
  if(sp.mode==="series"||sp.issue)return "";
  if(sp.mode!=="rank"&&!heatStage)return "";   // 1レースのときは、順位の景品があるときだけ。組分けのときは、参加賞だけでも使える
  return String(rosterData.partPrize||"").trim().slice(0,24);
}
/* いまのステージの順位ごとの景品(1位・2位…の配列)。
   ・1レース: 順位ごとの景品。組分けの決勝: 決勝の順位の景品
   ・組分けの予選: 決勝がないときだけ、組ごとに決めた景品。決勝があるときは、予選の景品はない
     (勝ち上がる人は決勝で景品が決まる。参加賞があれば、上位◯人は「決勝進出」、それより下の人に参加賞) */
function rankPrizesHere(){
  if(hs&&hs.mode==="prize")return null;
  if(hs&&hs.plan.n>=2&&hs.races[hs.idx].kind!=="final"){
    const part=partPrizeHere();
    if(hs.plan.k>=1){   // 決勝がある: 勝ち上がった人には「決勝進出」など、決めた言葉を出す(参加賞か、言葉を決めているときだけ)
      const own=!demoActive&&isEventTier();
      const adv=own?String(rosterData.advanceLabel||"").trim().slice(0,24):"";
      const names=own?((rosterData.heatPrizes&&rosterData.heatPrizes[hs.idx])||[]).slice(hs.plan.k):[];   // 決勝に進めなかった人の、組ごとの景品(k+1位から)
      return Array(hs.plan.k).fill(adv||L("決勝進出","To the final")).concat(names);
    }
    if(demoActive)return demoHeatRanks.length?demoHeatRanks:(part?[]:null);
    if(!isEventTier())return null;
    const sp=prizeSpec();
    if(sp.mode==="series"||sp.issue)return null;
    const names=(rosterData.heatPrizes&&rosterData.heatPrizes[hs.idx])||[];
    return names.length?names:(part?[]:null);
  }
  if(demoActive)return demoRankPrizes;
  if(!isEventTier())return null;
  const sp=prizeSpec();
  return sp.mode==="rank"&&!sp.issue?sp.ranks:null;
}
function makePrizeRun(pool,prizes){
  return{mode:"prize",roster:pool,prizes,plan:{n:1,k:0},races:[{kind:"prize",members:pool.slice()}],idx:0,rec:[],finalMade:false};
}
/* 景品の入力欄(1行1景品)。中身は rosterData.prizesText の文字(「1位: 旅行券」「商品券 × 2」)に直して保存する */
function prizeTextFromUI(){
  if(prizeUI.mode==="rank")   // 空欄の順位は「景品なし」。行の位置が順位なので、詰めない
    return prizeUI.rows.slice(0,Heats.MAX_RANK_PRIZES).map((r,i)=>r.name.trim()?(i+1)+"位: "+r.name.trim():"").filter(Boolean).join("\n");
  return prizeUI.rows.filter(r=>r.name.trim()).slice(0,Heats.MAX_PRIZES).map(r=>r.name.trim()+" × "+r.w).join("\n");
}
/* 順位の景品の配列(空欄の順位は "")から、後ろの空欄を取り除く */
function trimRanks(a){a=a.slice(0,Heats.MAX_RANK_PRIZES);while(a.length&&!a[a.length-1])a.pop();return a;}
function prizeUIFromText(){
  if(prizeStage!=="final")return;   // 予選の組を編集している間は、入力欄をそのままにする
  const t=rosterData.prizesText||"";
  if(t===prizeTextFromUI())return;   // いまの入力欄と同じ(自分で入力した直後など)
  const rk=Heats.parseRankPrizes(t);
  if(rk.count&&!rk.bad){prizeUI.mode="rank";prizeUI.rows=rk.names.map(n=>({name:n,w:1}));}
  else{
    const ser=Heats.parsePrizes(t);
    if(ser.length){prizeUI.mode="series";prizeUI.rows=ser.map(x=>({name:x.name,w:x.w}));}
    else if(!t.trim()){prizeUI.rows=[{name:"",w:1},{name:"",w:1},{name:"",w:1}];}
  }
}
function prizeSave(){
  if(prizeUI.mode==="rank"&&prizeStage!=="final"){
    if(!rosterData.heatPrizes)rosterData.heatPrizes={};
    rosterData.heatPrizes[prizeStage]=trimRanks(Array(prizeOff()).fill("").concat(prizeUI.rows.map(r=>r.name.trim())));
  }else rosterData.prizesText=prizeTextFromUI();
  saveRoster();
  renderPrizeStages();renderPrizeSummary();renderCheck();renderEventSummary();
}
function noFinal(){return heatsActive()&&planNow().k<1;}
/* 予選の組を編集しているとき、決勝があれば上位◯人は決勝進出。景品の入力欄は(◯+1)位から始まる(その数) */
/* 「個別に発表する人数」の説明。{hide:欄を隠す, text:説明}。null=説明なし */
function annAutoInfo(){
  if(!isEventTier())return null;
  const hv=heatsActive(),k=hv?planNow().k:0,sp=prizeSpec();
  if(sp.mode==="series")return{hide:true,text:L("人数は、景品ごとに決めた「当選人数」で決まります。","The number comes from each prize's winner count.")};
  if(hv&&k>=1)return{hide:false,text:L("予選は、決勝に進む上位"+k+"人を1人ずつ発表します（この人数は使いません）。ここで選ぶ人数は、決勝で使います。それ以外の人は、まとめて同時に発表します。","Each heat reveals the top "+k+" going to the final one by one (this number is not used there). The number chosen here is used for the final. Everyone else is shown together at the end.")};
  const hasPrize=(sp.mode==="rank"&&!sp.issue)||(hv&&(String(rosterData.partPrize||"").trim()||Object.values(rosterData.heatPrizes||{}).some(x=>prizeCount(x))));
  if(hasPrize)return{hide:false,text:L("ここで選んだ人数を1人ずつ発表し、それ以外の景品・参加賞の人は、まとめて同時に発表します。","The number chosen here is revealed one by one; everyone else with a prize is shown together at the end.")};
  return null;
}
/* 決勝があるとき、予選の組タブの1行目に「決勝に進む人に出す言葉」を出す */
function advRowOn(){return prizeUI.mode==="rank"&&heatsActive()&&!noFinal()&&prizeStage!=="final";}
function prizeOff(){return prizeStage!=="final"&&heatsActive()&&!noFinal()?planNow().k:0;}
function stageLabel(st){return st==="final"?(heatsActive()?L("決勝","Final"):L("景品","Prizes")):noFinal()?L(Heats.name(+st)+"組","Group "+Heats.name(+st)):L("予選 "+Heats.name(+st)+"組","Heat "+Heats.name(+st));}
function stagePrizeNames(st){
  if(st==="final"){const rk=Heats.parseRankPrizes(rosterData.prizesText||"");return rk.count&&!rk.bad?rk.names:[];}
  return (rosterData.heatPrizes&&rosterData.heatPrizes[st])||[];
}
function setPrizeStage(st){
  prizeStage=st;
  const names=stagePrizeNames(st).slice(prizeOff());
  prizeUI.rows=names.length?names.map(n=>({name:n,w:1})):(prizeOff()?[{name:"",w:1}]:[{name:"",w:1},{name:"",w:1},{name:"",w:1}]);
  buildPrizeRows();renderPrizeStages();renderPrizeSummary();
}
function renderPrizeStages(){
  const wrap=document.getElementById("prizeStagesWrap"),tabs=document.getElementById("prizeStageTabs");
  if(!wrap)return;
  const on=prizeUI.mode==="rank"&&heatsActive();
  wrap.hidden=!on;
  const cp=document.getElementById("prizeCopyAll");
  cp.hidden=!on||prizeStage==="final";   // 決勝の景品は、予選の組へコピーしない
  if(!on)return;
  cp.textContent=noFinal()?L("この組の景品を、ほかの組にコピー","Copy this group's prizes to the other groups"):L("この組の景品を、ほかの予選の組にコピー","Copy this heat's prizes to the other heats");
  {const hint=document.getElementById("prizeStageHint"),k=planNow().k;
   if(noFinal()){hint.hidden=true;}
   else{
     hint.hidden=false;
     hint.textContent=prizeStage==="final"?L("決勝に進んだ人の景品です。1位から、順位ごとに決めます。","Prizes for the finalists, by rank in the final.")
       :L("各組の上位"+k+"人は決勝に進みます。決勝に進めなかった人の景品を、"+(k+1)+"位から決めます。","The top "+k+" of each heat go to the final. Set prizes for those who don't, from rank "+(k+1)+".");
   }}
  tabs.textContent="";
  const p=planNow(),ids=[];
  for(let i=0;i<p.n;i++)ids.push(String(i));
  if(!noFinal())ids.push("final");   // 決勝がないときは、決勝のタブも出さない
  ids.forEach(st=>{
    const b=document.createElement("button");b.type="button";b.className="prize-stage-tab";b.setAttribute("role","tab");
    b.setAttribute("aria-selected",String(st===prizeStage));
    b.textContent=stageLabel(st);
    const n=st===prizeStage?prizeUI.rows.filter(r=>r.name.trim()).length:prizeCount(stagePrizeNames(st));
    if(n){const sm=document.createElement("small");sm.textContent=n+L("件","");b.appendChild(sm);}
    b.disabled=!isEventTier();
    b.addEventListener("click",()=>{if(st!==prizeStage)setPrizeStage(st);});
    tabs.appendChild(b);
  });
}
function buildPrizeRows(){
  const box=document.getElementById("prizeRows");
  box.textContent="";
  const rank=prizeUI.mode==="rank";
  if(advRowOn()){   // 1〜◯位: 決勝に進む人に出す言葉(景品は決勝の順位で決まる)
    const k=planNow().k,row=document.createElement("div");row.className="prize-row adv";
    const no=document.createElement("span");no.className="prize-no";
    no.textContent=IS_I18N?(k===1?"#1":"#1–"+k):(k===1?"1位":"1〜"+k+"位");
    const inp=document.createElement("input");inp.type="text";inp.maxLength=24;inp.value=rosterData.advanceLabel||"";
    inp.placeholder=L("決勝進出","To the final");
    inp.setAttribute("aria-label",L("決勝に進む人に出す言葉","Text for those going to the final"));
    inp.disabled=!isEventTier();
    inp.addEventListener("input",()=>{rosterData.advanceLabel=inp.value.slice(0,24);saveRoster();renderPrizeSummary();renderCheck();renderEventSummary();});
    const sp=document.createElement("span");sp.className="prize-spacer";
    row.append(no,inp,sp);box.appendChild(row);
    const note=document.createElement("small");note.className="prize-row-note";
    note.textContent=L("決勝に進む人に出す言葉です（「重賞確定」などに変えられます）。景品は決勝の順位で決まります。","Shown for those going to the final (you can change it). Their prizes are decided by final rank.");
    box.appendChild(note);
  }
  prizeUI.rows.forEach((r,i)=>{
    const row=document.createElement("div");row.className="prize-row";
    const no=document.createElement("span");no.className="prize-no";no.textContent=rank?(IS_I18N?"#"+(i+1+prizeOff()):(i+1+prizeOff())+"位"):String(i+1);
    const inp=document.createElement("input");inp.type="text";inp.maxLength=24;inp.value=r.name;
    inp.placeholder=rank?L("例: 旅行券","e.g. Travel voucher"):L("例: 商品券","e.g. Gift card");
    inp.setAttribute("aria-label",L((i+1)+"つ目の景品名","Prize name "+(i+1)));
    inp.disabled=!isEventTier();
    inp.addEventListener("input",()=>{r.name=inp.value;prizeSave();});
    row.append(no,inp);
    if(!rank){
      const sel=document.createElement("select");
      for(let k=1;k<=Heats.MAX_WIN;k++)sel.add(new Option(L(k+"名",k+(k===1?" winner":" winners")),String(k)));
      sel.value=String(r.w);
      sel.setAttribute("aria-label",L("当選人数","Number of winners"));
      sel.disabled=!isEventTier();
      sel.addEventListener("change",()=>{r.w=+sel.value;prizeSave();});
      row.append(sel);
    }
    const del=document.createElement("button");del.type="button";del.className="btn btn-text prize-del";del.textContent="✕";
    del.setAttribute("aria-label",L("この景品を消す","Remove this prize"));
    del.disabled=!isEventTier();
    del.addEventListener("click",()=>{prizeUI.rows.splice(i,1);if(!prizeUI.rows.length)prizeUI.rows.push({name:"",w:1});buildPrizeRows();prizeSave();});
    row.append(del);
    box.appendChild(row);
  });
  const max=rank?Heats.MAX_RANK_PRIZES-prizeOff():Heats.MAX_PRIZES;
  const add=document.getElementById("prizeAdd");add.hidden=false;add.disabled=prizeUI.rows.length>=max||!isEventTier();
}
function syncPartPrize(){
  const box=document.getElementById("partPrizeBox"),inp=document.getElementById("partPrize");
  if(!box||!inp)return;
  const hv=heatsActive(),nf=noFinal();
  box.hidden=!(prizeUI.mode==="rank"&&!hv);   // 組分けがあるときは、組のタブの「それ以外」の行に出す
  const lab=box.querySelector("label"),sm=box.querySelector("small");
  if(!box.dataset.defLabel){box.dataset.defLabel=lab.textContent;box.dataset.defSmall=sm.textContent;}
  lab.textContent=box.dataset.defLabel;sm.textContent=box.dataset.defSmall;
  {const row=document.getElementById("heatPartBox"),on=document.getElementById("heatPartOn"),pin=document.getElementById("partPrizeInline");
   const show=prizeUI.mode==="rank"&&hv&&prizeStage!=="final";
   row.hidden=!show;
   if(show){
     const off=!!(rosterData.heatPartOff&&rosterData.heatPartOff[prizeStage]),tier=isEventTier();
     document.getElementById("heatPartNo").textContent=L("それ以外","Others");
     document.getElementById("heatPartNote").textContent=L("景品を決めていない順位の人に出します。チェックを外すと、この組では何も出しません。名前は全組共通です。","Given to everyone whose rank has no prize. Uncheck to give nothing in this heat. The name is shared by all heats.");
     pin.placeholder=L("例: 参加賞（お菓子）","e.g. Participation prize");
     on.checked=!off;on.disabled=!tier;pin.disabled=!tier||off;
     if(document.activeElement!==pin)pin.value=rosterData.partPrize||"";
   }}
  inp.disabled=!isEventTier();
  if(document.activeElement!==inp)inp.value=rosterData.partPrize||"";
}
/* 決勝があるとき、全員に景品(決勝の順位の景品か参加賞)があるか。決勝の全順位に景品があり、参加賞も入っていれば「全員」 */
function prizeCoverage(){
  if(!heatsActive()||noFinal())return null;
  const sp=prizeSpec();
  if(sp.mode!=="rank"||sp.issue)return null;
  const f=Heats.check(rosterList(),planNow()).finalists,part=String(rosterData.partPrize||"").trim(),k=planNow().k;
  let gap=0;
  for(let i=0;i<f;i++){if(!sp.ranks[i]){gap=i+1;break;}}
  const g=Heats.groups(rosterList(),planNow()).g,bare=[];   // 景品のない人がいる予選の組
  g.forEach((l,i)=>{
    const names=(rosterData.heatPrizes&&rosterData.heatPrizes[i])||[],off=!!(rosterData.heatPartOff&&rosterData.heatPartOff[i]);
    for(let r=k;r<l.length;r++){if(!names[r]&&!(part&&!off)){bare.push(Heats.name(i));break;}}
  });
  if(!gap&&!bare.length)return{all:true,text:L("全員に景品があります（決勝に進んだ人は決勝の順位の景品、予選で敗退した人は組ごとの景品か「"+part+"」）","Everyone gets a prize (finalists by final rank, the rest by their heat prize or \""+part+"\")")};
  const miss=[];
  if(gap)miss.push(L("決勝の"+gap+"位に景品がありません","Final rank "+gap+" has no prize"));
  if(bare.length===g.length&&!part)miss.push(L("予選で敗退した人に配る景品（参加賞）が未設定です","No prize is set for those out in the heats"));
  else if(bare.length)miss.push(L("予選"+bare.join("・")+"組に、景品のない人がいます","Heat "+bare.join(", ")+" has people without a prize"));
  return{all:false,text:L("全員には景品が行きません: ","Not everyone gets a prize: ")+miss.join(L("・","; "))};
}
document.getElementById("prizeFixHeat").addEventListener("click",()=>{
  const i=prizeFixHeat;if(i<0)return;
  const sz=Heats.groups(rosterList(),planNow()).g[i].length;
  rosterData.heatPrizes[i]=trimRanks((rosterData.heatPrizes[i]||[]).slice(0,sz));
  saveRoster();setPrizeStage(prizeStage);renderCheck();renderEventSummary();
});
document.getElementById("prizeFixK").addEventListener("click",()=>{
  if(!prizeFixK)return;
  const p=planNow();p.k=prizeFixK;savePlan(p);renderHeat();
  renderPrize();renderCheck();renderEventSummary();
});
document.getElementById("heatPartOn").addEventListener("change",e=>{
  if(!rosterData.heatPartOff)rosterData.heatPartOff={};
  if(e.target.checked)delete rosterData.heatPartOff[prizeStage];else rosterData.heatPartOff[prizeStage]=true;
  saveRoster();renderPrizeSummary();renderCheck();renderEventSummary();
});
document.getElementById("partPrizeInline").addEventListener("input",e=>{
  rosterData.partPrize=e.target.value.slice(0,24);saveRoster();
  renderPrizeSummary();renderCheck();renderEventSummary();
});
document.getElementById("partPrize").addEventListener("input",e=>{
  rosterData.partPrize=e.target.value.slice(0,24);saveRoster();
  renderPrizeSummary();renderCheck();renderEventSummary();
});
function renderPrizeSummary(){
  const q=id=>document.getElementById(id);
  syncPartPrize();
  const sp=prizeSpec(),iss=sp.issue;
  let t;
  if(sp.mode==="none")t=L("景品を入れなくても、イベントモードは使えます（景品なしで、1レースまたは組分けで走ります）。","You can run Event Mode without prizes (one race, or heats).");
  else if(sp.mode==="rank")t=L("順位ごとの景品 "+prizeCount(sp.ranks)+"件（1位〜"+sp.ranks.length+"位）"+(rosterData.partPrize&&rosterData.partPrize.trim()?(heatsActive()?"と、予選で敗退した人に参加賞":"と、それ以外の全員に参加賞"):"")+(heatsActive()?"。決勝の順位で配ります":"。1レースで配ります"),"Rank prizes: "+prizeCount(sp.ranks)+(rosterData.partPrize&&rosterData.partPrize.trim()?(heatsActive()?" + a participation prize for those out in the heats":" + a participation prize for everyone else"):"")+(heatsActive()?" (awarded by the final's order)":" (one race)"));
  else t=L("景品 "+sp.items.length+"件・当選 "+sp.items.reduce((a,p)=>a+p.w,0)+"人 / 参加者 "+prizePool().length+"人","Prizes: "+sp.items.length+" · winners: "+sp.items.reduce((a,p)=>a+p.w,0)+" / people: "+prizePool().length);
  if(noFinal()&&prizeUI.mode==="rank")t=L("決勝がないので、組ごとに順位の景品を配ります。"+(rosterData.partPrize&&rosterData.partPrize.trim()?"それより下の人には参加賞です。":""),"No final: place prizes are awarded within each heat."+(rosterData.partPrize&&rosterData.partPrize.trim()?" Everyone below gets the participation prize.":""));
  if(heatsActive()&&prizeUI.mode==="rank"){   // 組ごとの景品の件数
    const parts=[];
    for(let i=0;i<planNow().n;i++){const n=prizeCount(rosterData.heatPrizes&&rosterData.heatPrizes[i]);if(n)parts.push(Heats.name(i)+L("組 "+n+"件"," "+n));}
    if(parts.length)t+=L("　各組の景品: "+parts.join("・"),"  Prizes by group: "+parts.join(", "));
  }
  const cov=prizeCoverage();
  if(cov&&!iss)t+="　"+(cov.all?"✓ ":"❗ ")+cov.text;
  q("prizeSummary").textContent=t+(iss?"　⚠ "+iss:"");
  const fix=q("prizeFixK");
  fix.hidden=!(iss&&prizeFixK);
  if(!fix.hidden)fix.textContent=L("各組の上位を"+prizeFixK+"人にする","Send the top "+prizeFixK+" from each heat");
  const fixH=q("prizeFixHeat");
  fixH.hidden=!(iss&&prizeFixHeat>=0);
  if(!fixH.hidden){const sz=Heats.groups(rosterList(),planNow()).g[prizeFixHeat].length;fixH.textContent=noFinal()?L(Heats.name(prizeFixHeat)+"組の景品を、"+sz+"位までに減らす","Trim Group "+Heats.name(prizeFixHeat)+" prizes to "+sz):L("予選"+Heats.name(prizeFixHeat)+"組の景品を、"+sz+"位までに減らす","Trim Heat "+Heats.name(prizeFixHeat)+" prizes to "+sz);}
  q("prizeNote").textContent=prizeUI.mode==="rank"&&heatsActive()&&!noFinal()
    ?L("決勝があるので、決勝に進んだ人の景品は、決勝の順位で決まります。上のタブの予選の組では、決勝に進めなかった人の景品を決められます。","With a final, finalists get prizes by final rank. In the heat tabs above, set prizes for those who miss the final.")
    :prizeUI.mode==="rank"&&noFinal()
    ?L("決勝がないので、上のタブで、組ごとに順位の景品を決めます。空の組には景品を配りません。","No final: use the tabs above to set place prizes for each heat. A heat left empty gets none.")
    :prizeUI.mode==="rank"
    ?L("1レースで、上位の人に順番に景品を配ります（最大"+Heats.MAX_RANK_PRIZES+"位）。空欄の順位は、景品なしです。","One race; prizes go down the finishing order (up to "+Heats.MAX_RANK_PRIZES+"). A blank rank gets no prize.")+(heatsActive()?L("　組分けがあるときは、上のタブで、予選の組ごと・決勝ごとに景品を決められます。予選の景品をもらった人も、決勝で勝てば決勝の景品ももらえます。","  With heats, use the tabs above to set prizes for each heat and the final. Someone who wins a heat prize can also win a final prize."):"")
    :L("景品を1つずつ、全員でレースします（16人まで）。上位の人がその景品を取って抜け、残りの人で次の景品のレース。例: 景品A（2名）・景品B（1名）なら、全員で走って上位2名がA。その2人を除いて走り直し、1位がB。","One race per prize, with everyone (up to 16). The top finishers take the prize and leave; the rest race for the next one. Example: prize A (2 winners), prize B (1 winner): everyone races and the top 2 win A; those 2 leave and the rest race again, and 1st wins B.")+(heatsActive()?L("　組分けがあるときは、決勝の順位で上から順に配ります（A・A・B）。組ごとに景品を配りたいときは「順位ごとに配る」を選び、組のタブで決めます。","  With heats, prizes are given down the final's order (A, A, B). To give prizes in each heat, choose \"by place\" and use the heat tabs."):"");
  renderPrizeIndiv();
}
/* 景品の画面の「発表のしかた」: 何位まで1人ずつ発表するか。値は announceCount(全体で1つ)に入れ、景品の件数を上限にして見せる */
function renderPrizeIndiv(){
  const q=id=>document.getElementById(id),box=q("prizeIndivBox");
  if(!box)return;
  box.hidden=true;
  if(!isEventTier())return;
  const sel=q("prizeIndiv"),row=q("prizeIndivRow"),note=q("prizeIndivNote");
  const tpl=annTplNow();
  const adv=prizeUI.mode==="rank"&&advRowOn()?planNow().k:0;
  let last=-1;
  (prizeUI.rows||[]).forEach((r,i)=>{if(String(r.name||"").trim())last=i;});
  const lines=[];
  row.hidden=true;
  if(prizeUI.mode==="series"){
    if(last<0)return;
    lines.push(L("人数は、景品ごとに決めた「当選人数」で決まります。","The number comes from each prize's winner count."));
  }else if(adv){
    lines.push(L("決勝に進む上位"+adv+"人を、1人ずつ発表します（人数は「各組の上位」で決まります）。それ以外の景品・参加賞の人は、まとめて同時に発表します。","The top "+adv+" who advance are revealed one by one (set by \"top per heat\"). Everyone else with a prize or a participation prize is shown together."));
  }else{
    if(last<0)return;
    const cap=last+1,max=Math.min(6,cap);
    const cur=Math.max(1,Math.min(max,+q("announceCount").value||3));
    row.hidden=false;
    sel.innerHTML="";
    for(let i=1;i<=max;i++){const o=document.createElement("option");o.value=String(i);o.textContent=L(i+"位まで","Top "+i);sel.appendChild(o);}
    sel.value=String(cur);
    const part=!heatsActive()||noFinal()?(String(rosterData.partPrize||"").trim()&&!(rosterData.heatPartOff&&rosterData.heatPartOff[prizeStage])):false;
    const ind=cur===1?L("1位","#1"):L("1〜"+cur+"位","#1–"+cur);
    const sim=[];
    if(cap>cur)sim.push((cur+1===cap?L((cur+1)+"位","#"+(cur+1)):L((cur+1)+"〜"+cap+"位","#"+(cur+1)+"–"+cap))+L("（景品ごと）"," (by prize)"));
    if(part)sim.push(L("参加賞","participation prize"));
    lines.push(L("いま: 1人ずつ＝"+ind+(sim.length?"　／　同時＝"+sim.join("＋"):""),"Now: one by one = "+ind+(sim.length?"  /  together = "+sim.join(" + "):"")));
    if(tpl==="podium"&&cur===1)lines.push(L("表彰台は、1人だけのときは当選カードで出ます。","The podium becomes a winner card when only one person is revealed."));
    if(tpl==="podium"&&cur>5)lines.push(L("表彰台は5人までです（6人目は、同時発表に回ります）。","The podium holds 5 (the 6th is shown with the group)."));
  }
  if(tpl==="board")lines.push(L("いまは「結果の発表」が「なし」なので、演出は出ません（結果掲示板のみ）。","Reveal is set to None, so only the results board is shown."));
  note.textContent=lines.join(" ");
  box.hidden=false;
}
document.getElementById("prizeIndiv").addEventListener("change",e=>{
  const a=document.getElementById("announceCount");
  a.value=e.target.value;
  a.dispatchEvent(new Event("change",{bubbles:true}));
  renderPrizeIndiv();
});
document.getElementById("announceTpl").addEventListener("change",()=>renderPrizeIndiv());
function renderPrize(){
  if(!isEventTier())return;   // 無料・標準プランでは鍵つきの表示だけ(中身は syncEventPanel が出す)
  const q=id=>document.getElementById(id);
  if(!q("prizeBox"))return;
  const stageOk=prizeUI.mode==="rank"&&heatsActive()&&(prizeStage==="final"||+prizeStage<planNow().n);
  if(!stageOk&&prizeStage!=="final"){prizeStage="final";prizeUI.rows=[{name:"",w:1},{name:"",w:1},{name:"",w:1}];}
  if(prizeUI.mode==="rank"&&noFinal()&&prizeStage==="final"){   // 決勝がないなら、最初の組から
    prizeStage="0";const nm=stagePrizeNames("0");
    prizeUI.rows=nm.length?nm.map(n=>({name:n,w:1})):[{name:"",w:1},{name:"",w:1},{name:"",w:1}];
    buildPrizeRows();
  }
  prizeUIFromText();
  const blocked=seriesBlocked();
  q("prizeModeSeries").disabled=blocked;
  const note=q("seriesBlockNote");
  note.hidden=!blocked;
  note.previousElementSibling.hidden=blocked;
  if(blocked){
    note.textContent=L("16人までです（17人以上は、順位ごとに配ります）","Up to 16 people (with 17+, prizes go by rank)");
    if(prizeUI.mode==="series"){   // 人数が増えて、景品ごとのままになっていたら、順位ごとに直す
      const cv=convertPrizeRows(prizeUI.rows,"series","rank");
      prizeUI.rows=cv.rows;prizeUI.mode="rank";prizeSave();
    }
  }
  q(prizeUI.mode==="rank"?"prizeModeRank":"prizeModeSeries").checked=true;
  if(!q("prizeRows").contains(document.activeElement))buildPrizeRows();
  renderPrizeStages();
  renderPrizeSummary();
}
document.querySelectorAll('input[name="prizeMode"]').forEach(el=>el.addEventListener("change",()=>{
  if(!el.checked)return;
  const to=el.value,from=prizeUI.mode;
  if(to==="series"&&seriesBlocked()){document.getElementById("prizeModeRank").checked=true;return;}
  if(from!==to&&prizeStage==="final"){
    const cv=convertPrizeRows(prizeUI.rows,from,to);
    if(cv.lost>0&&!confirm(L("景品が"+(cv.lost+Heats.MAX_RANK_PRIZES)+"件あります。順位ごとの景品は"+Heats.MAX_RANK_PRIZES+"位までなので、"+(Heats.MAX_RANK_PRIZES+1)+"件目からは消えます。よろしいですか？","You have "+(cv.lost+Heats.MAX_RANK_PRIZES)+" prizes. Rank prizes go up to "+Heats.MAX_RANK_PRIZES+", so the rest will be removed. Continue?"))){
      document.getElementById("prizeModeSeries").checked=true;return;
    }
    prizeUI.rows=cv.rows;
  }
  prizeUI.mode=to;
  if(prizeStage!=="final"){prizeStage="final";const nm=stagePrizeNames("final");prizeUI.rows=nm.length?nm.map(n=>({name:n,w:1})):[{name:"",w:1},{name:"",w:1},{name:"",w:1}];}
  buildPrizeRows();prizeSave();renderPrizeStages();
}));
document.getElementById("prizeCopyAll").addEventListener("click",()=>{
  if(prizeStage==="final")return;
  const cur=+prizeStage,n=planNow().n,off=prizeOff();
  const names=trimRanks(Array(off).fill("").concat(prizeUI.rows.map(r=>r.name.trim())));
  const others=[];for(let i=0;i<n;i++)if(i!==cur)others.push(i);
  if(!others.length)return;
  const to=others.map(i=>stageLabel(String(i))).join(L("・",", "));
  if(!confirm(L("この組（"+stageLabel(prizeStage)+"）の景品（"+prizeCount(names)+"件）を、"+to+"にコピーします。コピー先の景品は上書きされます。よろしいですか？","Copy these "+prizeCount(names)+" prizes from "+stageLabel(prizeStage)+" to "+to+"? Prizes already set there will be overwritten.")))return;
  if(!rosterData.heatPrizes)rosterData.heatPrizes={};
  if(!rosterData.heatPartOff)rosterData.heatPartOff={};
  const partOff=!!rosterData.heatPartOff[cur];
  others.forEach(i=>{rosterData.heatPrizes[i]=names.slice();if(partOff)rosterData.heatPartOff[i]=true;else delete rosterData.heatPartOff[i];});
  saveRoster();setPrizeStage(prizeStage);renderCheck();renderEventSummary();
});
document.getElementById("prizeAdd").addEventListener("click",()=>{
  const max=prizeUI.mode==="rank"?Heats.MAX_RANK_PRIZES-prizeOff():Heats.MAX_PRIZES;
  if(prizeUI.rows.length>=max)return;
  prizeUI.rows.push({name:"",w:1});buildPrizeRows();prizeSave();
  const ins=document.querySelectorAll("#prizeRows .prize-row input[type=text]");if(ins.length)ins[ins.length-1].focus();
});
// ---- 結果記録(本番と、自分の名前でのリハーサルを、別々に残す。体験版(サンプルの名前)は残さない) ----
const LOG_KEY="grs_derby_log_v1",REH_LOG_KEY="grs_derby_log_reh_v1";
let liveLog=[],rehLog=[],logSess=0,logKey="",logTab="live";
try{const l=JSON.parse(localStorage.getItem(LOG_KEY)||"[]");if(Array.isArray(l))liveLog=l.slice(-300);}catch(_){}
try{const l=JSON.parse(localStorage.getItem(REH_LOG_KEY)||"[]");if(Array.isArray(l))rehLog=l.slice(-100);}catch(_){}
function saveLog(){try{localStorage.setItem(LOG_KEY,JSON.stringify(liveLog));localStorage.setItem(REH_LOG_KEY,JSON.stringify(rehLog));}catch(_){}}
function curLog(){return logTab==="reh"?rehLog:liveLog;}
/* 結果記録に残す、順位ごとの景品(参加賞は、景品のある順位より下の全員に付ける) */
function logRanks(){
  const rk=rankPrizesHere();
  if(!rk)return rk;
  const out=rk.slice(),part=partPrizeHere(),n=effOrder().length;
  if(part)for(let i=0;i<n;i++)if(!out[i])out[i]=part;
  return out;
}
function logResult(){
  const d=validDraw();if(!d)return;
  const reh=rehearsal,arr=reh?rehLog:liveLog;
  const idx=hs?hs.idx:0,key=(reh?"r":"")+logSess+":"+idx+":"+d.number;
  if(logKey===key||arr.some(r=>r.sess===logSess&&r.stage===idx&&r.number===d.number))return;   // 同じ結果を見直しているだけ(もう一度走らせる・リプレイ)なら、増やさない
  logKey=key;
  arr.forEach(r=>{if(r.sess===logSess&&r.stage===idx)r.disc=true;});   // やり直す前の結果には印を付ける
  const pz=hs&&hs.mode==="prize"?hs.prizes[idx]:null;
  arr.push({sess:logSess,stage:idx,at:Date.now(),label:hs?stageTitle(idx):"",prize:pz?pz.name:"",w:pz?pz.w:0,number:d.number,names:effOrder().map(e=>e.name),rk:logRanks(),abs:absentNames(idx),disc:false});
  if(reh){if(rehLog.length>100)rehLog=rehLog.slice(-100);}
  else if(liveLog.length>300)liveLog=liveLog.slice(-300);
  saveLog();renderLog();
}
/* そのレースの前に「欠席者を除外」で外した人の名前 */
function absentNames(i){
  const r=hs&&hs.races[i];
  if(!r||!r.abs||!r.abs.length)return [];
  return (r.all||[]).filter(m=>r.abs.includes(m.id)).map(m=>m.name);
}
function fmtTime(t){const d=new Date(t),p=n=>String(n).padStart(2,"0");return (d.getMonth()+1)+"/"+d.getDate()+" "+p(d.getHours())+":"+p(d.getMinutes());}
function rankStr(i){return IS_I18N?"#"+i:i+"位";}
function logTitle(r){return r.label||L("結果","Result");}
function logText(){
  const reh=logTab==="reh";
  const lines=[(reh?L("【結果記録・リハーサル（練習）】本番の結果ではありません","[Results · REHEARSAL (practice)] Not the live results ")
                  :L("【結果記録・本番】","[Results · Live] "))+" "+fmtTime(Date.now())];
  curLog().forEach(r=>{
    lines.push("");
    lines.push("■ "+logTitle(r)+"（"+fmtTime(r.at)+"）"+(r.disc?" "+L("【やり直し前】","[before redraw]"):""));
    r.names.forEach((n,i)=>lines.push(rankStr(i+1)+" "+n+(r.w&&i<r.w?" ★":"")+(r.rk&&r.rk[i]?"  🎁 "+r.rk[i]:"")));
    if(r.abs&&r.abs.length)lines.push(L("除外: ","Excluded: ")+r.abs.join(L("、",", ")));
  });
  return lines.join("\n");
}
function csvCell(v){v=String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
function logCsv(){
  const reh=logTab==="reh";
  const kind=reh?L("リハーサル","rehearsal"):L("本番","live");
  const rows=[[L("区分","type"),L("日時","time"),L("ステージ","stage"),L("景品","prize"),L("結果番号","result no."),L("順位","rank"),L("名前","name"),L("当選","winner"),L("状態","status")]];
  curLog().forEach(r=>(r.abs||[]).forEach(n=>rows.push([kind,fmtTime(r.at),logTitle(r),"",r.number,"",n,"",L("除外","excluded")])));
  curLog().forEach(r=>r.names.forEach((n,i)=>rows.push([kind,fmtTime(r.at),logTitle(r),(r.rk&&r.rk[i])||r.prize,r.number,i+1,n,(r.w&&i<r.w)||(r.rk&&r.rk[i])?"★":"",r.disc?L("やり直し前","before redraw"):""])));
  return "﻿"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n");
}
function downloadBlob(blob,name){
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function logImage(){
  const recs=curLog().filter(r=>!r.disc),reh=logTab==="reh";
  const W=1080,pad=44,rowH=44,font='"Hiragino Sans","Noto Sans JP",system-ui,sans-serif',top=reh?90:0;
  let H=pad*2+90+top;
  recs.forEach(r=>{H+=70+Math.ceil(r.names.length/2)*rowH+30;});
  const cv=document.createElement("canvas");cv.width=W;cv.height=Math.max(H,300);
  const cx=cv.getContext("2d");
  cx.fillStyle="#fff";cx.fillRect(0,0,W,cv.height);
  cx.textBaseline="top";
  if(reh){   // リハーサルの画像は、本番の結果と間違えないよう、大きな印を付ける
    cx.fillStyle="#f59e0b";cx.fillRect(0,0,W,70);
    cx.fillStyle="#fff";cx.font="900 38px "+font;
    cx.fillText(L("🎬 リハーサル（練習）— 本番の結果ではありません","🎬 REHEARSAL (practice) — not the live results"),pad,16);
    cx.strokeStyle="#f59e0b";cx.lineWidth=10;cx.strokeRect(5,5,W-10,cv.height-10);
  }
  cx.fillStyle="#1d1f27";cx.font="900 44px "+font;
  cx.fillText(reh?L("結果記録（リハーサル）","Results (rehearsal)"):L("結果記録","Results"),pad,pad+top);
  cx.font="500 22px "+font;cx.fillStyle="#666";cx.fillText(fmtTime(Date.now()),pad,pad+top+56);
  let y=pad+top+100;
  recs.forEach(r=>{
    cx.fillStyle="#6c5ce7";cx.font="800 30px "+font;
    cx.fillText(logTitle(r)+"  ("+fmtTime(r.at)+")",pad,y);y+=56;
    cx.font="600 28px "+font;
    r.names.forEach((n,i)=>{
      const x=pad+(i%2)*((W-pad*2)/2),yy=y+Math.floor(i/2)*rowH;
      cx.fillStyle=(r.w&&i<r.w)||(r.rk&&r.rk[i])?"#b45309":"#1d1f27";
      cx.fillText(rankStr(i+1)+"  "+n+(r.w&&i<r.w?" ★":"")+(r.rk&&r.rk[i]?"  ("+r.rk[i]+")":""),x,yy);
    });
    y+=Math.ceil(r.names.length/2)*rowH+44;
  });
  cv.toBlob(b=>{if(b)downloadBlob(b,reh?"derby-rehearsal-results.png":"derby-results.png");},"image/png");
}
function logFlash(t){
  const m=document.getElementById("logMsg");m.textContent=t;
  setTimeout(()=>{if(m.textContent===t)m.textContent="";},2500);
}
function renderLog(){
  if(!isEventTier())return;   // 無料・標準プランでは鍵つきの表示だけ(中身は syncEventPanel が出す)
  const q=id=>document.getElementById(id);
  if(!q("logBox"))return;
  const n=liveLog.length,m=rehLog.length,cur=curLog().length;
  q("logSummary").textContent=(n||m)?L("本番 "+n+"件・リハーサル "+m+"件。「結果を見る・保存する」で、画面で確認できます。リハーサルの結果は、本番とは別に保管されます。","Live: "+n+", rehearsal: "+m+". Open them to review and save. Rehearsal results are kept separately from the live ones.")
              :L("まだ記録がありません。レースが終わるたびに、着順を残します（本番とリハーサルは別々に保管します）。","No records yet. The order of each finished race is recorded (live and rehearsal are kept separately).");
  ["logCopy","logImg","logCsv","logClear"].forEach(id=>{q(id).disabled=!cur;});
  q("logTabLive").textContent=L("本番（"+n+"）","Live ("+n+")");
  q("logTabReh").textContent=L("🎬 リハーサル（"+m+"）","🎬 Rehearsal ("+m+")");
  if(!q("logDlg").hidden)renderLogList();
}
function syncLogTabs(){
  document.getElementById("logTabLive").setAttribute("aria-selected",String(logTab==="live"));
  document.getElementById("logTabReh").setAttribute("aria-selected",String(logTab==="reh"));
}
/* 結果の一覧: 本番(またはリハーサル)ごとにまとめ、新しいものを上に。各レースは「当選・上位」を大きく、全員の順位は開くと見える */
function renderLogList(){
  const box=document.getElementById("logList");if(!box)return;
  const reh=logTab==="reh",arr=curLog();
  const hasDisc=arr.some(r=>r.disc),showDisc=document.getElementById("logShowDisc").checked;
  document.getElementById("logDiscWrap").hidden=!hasDisc;
  const bn=document.getElementById("logBanner");
  bn.classList.toggle("is-reh",reh);
  bn.textContent=reh
    ?L("🎬 リハーサルの結果です（練習用）。本番の記録とは別に保管されます。本番では、この結果は引き継がれず、順位は新しく決まります。","🎬 These are rehearsal results (practice only). They are kept apart from the live records. The live event does not reuse them: the order is decided anew.")
    :L("本番の記録です。リハーサルの結果は混ざりません。新しい結果が上に出ます。","These are the live records. Rehearsal results are not mixed in. Newest first.");
  box.textContent="";
  const recs=arr.filter(r=>showDisc||!r.disc);
  if(!recs.length){
    const p=document.createElement("p");p.className="log-empty";
    p.textContent=reh?L("まだリハーサルの記録がありません。リハーサルでレースが終わると、ここに着順が残ります。","No rehearsal records yet. Finished rehearsal races will appear here.")
                     :L("まだ本番の記録がありません。本番でレースが終わると、ここに着順が残ります。","No live records yet. Finished live races will appear here.");
    box.appendChild(p);return;
  }
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
  const bySess=new Map();
  recs.forEach(r=>{if(!bySess.has(r.sess))bySess.set(r.sess,[]);bySess.get(r.sess).push(r);});
  [...bySess.keys()].sort((x,y)=>y-x).forEach(s=>{
    const grp=bySess.get(s);
    const sh=el("div","log-sess"+(reh?" is-reh":""));
    sh.appendChild(el("span",null,reh?L(fmtTime(s)+" からのリハーサル","Rehearsal · started "+fmtTime(s)):L(fmtTime(s)+" からの本番","Live event · started "+fmtTime(s))));
    const sdel=el("button","log-del",L("この回をまとめて消す","Delete this session"));sdel.type="button";
    sdel.addEventListener("click",()=>{
      if(!confirm(L("この回の記録（"+arr.filter(r=>r.sess===s).length+"件）をまとめて消します。よろしいですか？","Delete all records of this session ("+arr.filter(r=>r.sess===s).length+")?")))return;
      const rest=arr.filter(r=>r.sess!==s);arr.length=0;rest.forEach(r=>arr.push(r));
      saveLog();renderLog();
    });
    sh.appendChild(sdel);box.appendChild(sh);
    grp.sort((x,y)=>x.at-y.at).forEach(r=>{
      const card=el("div","log-card"+(r.disc?" is-disc":"")+(reh?" is-reh":""));
      const top=el("div","log-top");
      if(reh)top.appendChild(el("span","log-badge reh",L("🎬 リハーサル","🎬 Rehearsal")));
      top.appendChild(el("span","log-title",logTitle(r)));
      if(r.disc)top.appendChild(el("span","log-badge",L("やり直し前","Before redo")));
      top.appendChild(el("span","log-meta",fmtTime(r.at)));
      const del=el("button","log-del",L("削除","Delete"));del.type="button";
      del.setAttribute("aria-label",L("この記録を消す","Delete this record"));
      del.addEventListener("click",()=>{
        if(!confirm(L("この記録を消します。よろしいですか？","Delete this record?")))return;
        const i=arr.indexOf(r);if(i>=0)arr.splice(i,1);
        saveLog();renderLog();
      });
      top.appendChild(del);
      card.appendChild(top);
      if(r.prize&&logTitle(r).indexOf(r.prize)<0)card.appendChild(el("span","log-prize","🎁 "+r.prize));
      if(r.abs&&r.abs.length)card.appendChild(el("span","log-prize","⚠ "+L("除外: ","Excluded: ")+r.abs.join(L("、",", "))));
      // 上に大きく出すもの: 順位ごとの景品 → 景品ごとの当選者 → 上位3名
      const win=[];
      r.names.forEach((n,i)=>{
        if(r.rk&&r.rk.some(x=>x)){if(r.rk[i])win.push({i,n,gift:r.rk[i],w:true});}
        else if(r.w){if(i<r.w)win.push({i,n,w:true});}
        else if(i<3)win.push({i,n,w:false});
      });
      const ul=el("ul","log-win");
      win.forEach(x=>{
        const li=el("li");
        li.appendChild(el("span","log-rk"+(x.w?" is-win":""),x.w&&r.w&&!r.rk?L("当選","Winner"):rankStr(x.i+1)));
        li.appendChild(el("span",null,x.n));
        if(x.gift)li.appendChild(el("span","log-gift","🎁 "+x.gift));
        ul.appendChild(li);
      });
      card.appendChild(ul);
      if(r.names.length>win.length){
        const det=el("details","log-all");
        det.appendChild(el("summary",null,L("全員の順位を見る（"+r.names.length+"人）","See all ranks ("+r.names.length+")")));
        const ol=el("ol");
        r.names.forEach((n,i)=>{const li=el("li");li.appendChild(el("b",null,rankStr(i+1)));li.appendChild(document.createTextNode(" "+n));ol.appendChild(li);});
        det.appendChild(ol);card.appendChild(det);
      }
      box.appendChild(card);
    });
  });
}
let logOnClose=null;
function openLogDlg(note,tab,onClose){
  const d=document.getElementById("logDlg"),nt=document.getElementById("logNote");
  logOnClose=onClose||null;
  logTab=tab||((liveLog.length||!rehLog.length)?"live":"reh");
  nt.hidden=!note;nt.textContent=note||"";
  document.getElementById("logMsg").textContent="";
  syncLogTabs();
  d.hidden=false;renderLog();renderLogList();
  document.querySelector("#logDlg .setup-body").scrollTop=0;
  document.getElementById("logDlgClose").focus();
}
function closeLogDlg(){
  document.getElementById("logDlg").hidden=true;
  const f=logOnClose;logOnClose=null;if(f)f();
}
["live","reh"].forEach(t=>document.getElementById(t==="live"?"logTabLive":"logTabReh").addEventListener("click",()=>{
  logTab=t;syncLogTabs();document.getElementById("logMsg").textContent="";renderLog();renderLogList();
  document.querySelector("#logDlg .setup-body").scrollTop=0;
}));
document.getElementById("logOpen").addEventListener("click",()=>openLogDlg());
document.getElementById("logDlgClose").addEventListener("click",closeLogDlg);
document.getElementById("logDlg").addEventListener("click",ev=>{if(ev.target.id==="logDlg")closeLogDlg();});
document.getElementById("logShowDisc").addEventListener("change",renderLogList);
document.addEventListener("keydown",ev=>{
  if(ev.key==="Escape"&&!document.getElementById("logDlg").hidden&&!liveMode){ev.preventDefault();closeLogDlg();}
});
document.getElementById("logCopy").addEventListener("click",()=>{
  const t=logText();
  const done=()=>logFlash(L("コピーしました","Copied"));
  const fail=()=>logFlash(L("コピーできませんでした","Could not copy"));
  const legacy=()=>{   // clipboard API が使えない・断られたとき
    const ta=document.createElement("textarea");ta.value=t;ta.style.cssText="position:fixed;left:-9999px";
    document.body.appendChild(ta);ta.select();
    let ok=false;try{ok=document.execCommand("copy");}catch(_){}
    ta.remove();ok?done():fail();
  };
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(done,legacy);
  else legacy();
});
document.getElementById("logImg").addEventListener("click",logImage);
document.getElementById("logCsv").addEventListener("click",()=>downloadBlob(new Blob([logCsv()],{type:"text/csv;charset=utf-8"}),logTab==="reh"?"derby-rehearsal-results.csv":"derby-results.csv"));
document.getElementById("logClear").addEventListener("click",()=>{
  const reh=logTab==="reh";
  if(!confirm(reh?"リハーサルの結果記録を消します。よろしいですか？（本番の記録は消えません）":"本番の結果記録を消します。よろしいですか？（リハーサルの記録は消えません）"))return;
  if(reh)rehLog=[];else liveLog=[];
  saveLog();renderLog();
});
// ---- ゴールのリプレイ: 1着がゴールする少し前へ戻して、もう一度見せる ----
function liveReplayAction(){
  if(liveState()!=="ended")return;
  stopAnnounce();liveLastTouch=Date.now();
  if(toolMode==="real"){
    const m=Real3D.audioMarks();
    if(!m)return;
    Real3D.seekFrame(Math.max(0,Math.floor((m.firstGoal-4)*Real3D.FPS)));
    Real3D.play();
  }else{
    const R=race;
    if(!R)return;
    const ts=R.horses.map(h=>h.goalTime).filter(t=>t!=null);
    if(!ts.length)return;
    seekTo(Math.max(R.t0,Math.min(...ts)-3.5));
    paused=false;
  }
  setTimeout(liveTick,60);
}
/* ---- 本番の途中復帰: 組分け・連続抽選の進み具合を保存し、再読み込みしたら続きから ----
   保存するのは、組ごとの本番(hs)と、いまのレースの抽選(demoDraw)。体験版・リハーサルは保存しない。
   再開すると、そのレースの最初(スタート待ち)から。抽選は保存したものを使うので、再読み込みでやり直せない。 */
const LIVE_KEY="grs_derby_live_v1";
let liveSaveKey="";
function saveLiveProgress(){
  if(!hs||demoActive||rehearsal)return;
  const key=hs.idx+"|"+hs.races.length+"|"+hs.rec.map(r=>r?r.length:0).join(",")+"|"+(demoDraw?demoDraw.number:"");
  if(key===liveSaveKey)return;
  liveSaveKey=key;
  try{localStorage.setItem(LIVE_KEY,JSON.stringify({v:1,at:Date.now(),sess:logSess,hs,draw:demoDraw}));}catch(_){}
}
function clearLiveProgress(){liveSaveKey="";try{localStorage.removeItem(LIVE_KEY);}catch(_){}}
function savedLiveProgress(){
  try{
    const sv=JSON.parse(localStorage.getItem(LIVE_KEY)||"null");
    if(sv&&sv.v===1&&sv.hs&&Array.isArray(sv.hs.races)&&Array.isArray(sv.hs.rec||[])&&Date.now()-sv.at<48*3600*1000){sv.hs.rec=sv.hs.rec||[];return sv;}
  }catch(_){}
  return null;
}
function renderResume(){
  const q=id=>document.getElementById(id);
  if(!q("resumeBox"))return;
  const sv=savedLiveProgress();
  q("resumeBox").hidden=!(sv&&isEventTier());
  if(!sv)return;
  const keep=hs;hs=sv.hs;const t=stageTitle(sv.hs.idx);hs=keep;
  q("resumeSummary").textContent=L((t||"結果")+" まで進んでいます（"+fmtTime(sv.at)+"）。続きから再開すると、そのレースの最初から走らせます。抽選結果は前回のものを使います。","Progress was saved at: "+(t||"result")+" ("+fmtTime(sv.at)+"). Resuming restarts that race with the same draw.");
}
document.getElementById("resumeGo").addEventListener("click",()=>{const sv=savedLiveProgress();if(sv)enterLive(false,false,sv);});
document.getElementById("resumeDrop").addEventListener("click",()=>{if(confirm("前回の続きを破棄します。よろしいですか？")){clearLiveProgress();renderResume();}});
function announceLabel(){
  const q=id=>document.getElementById(id);
  const t=q("announceTpl"),o=t.options[t.selectedIndex];
  let x=o?o.textContent:"";
  if(t.value!=="board"){const info=annAutoInfo();x+=info&&info.hide?L("・人数は自動",", number set automatically"):"・"+q("announceCount").value+L("名まで個別"," one by one");}
  return IS_I18N&&window.I18N?I18N.translate(x):x;
}
/* パネルの要約(いまの設定)。押すと準備のポップアップが開く */
function renderEventSummary(){
  const box=document.getElementById("eventSummary");
  if(!box)return;
  syncAnnounceUI();
  const ev=isEventTier();
  const rows=[],tr=x=>IS_I18N&&window.I18N?I18N.translate(x):x;
  let status;
  if(ev){
    const r=rosterActive()?rosterList():null;
    rows.push([L("参加者","People"),r?L("名簿 "+r.length+"人 → ","Roster "+r.length+" → ")+planText():L("出走馬 "+entries.length+"頭","Horses: "+entries.length)]);
    const sp=prizeSpec();
    rows.push([L("景品","Prizes"),sp.mode==="none"?L("なし","None"):sp.mode==="rank"?L("順位ごと "+prizeCount(sp.ranks)+"件"+(rosterData.partPrize&&rosterData.partPrize.trim()?"＋参加賞":""),"By rank: "+prizeCount(sp.ranks)+(rosterData.partPrize&&rosterData.partPrize.trim()?" + participation":"")):L("連続抽選 "+sp.items.length+"件","In sequence: "+sp.items.length)]);
    rows.push([L("発表","Reveal"),announceLabel()]);
    const warn=checkItems().filter(i=>i.lv==="warn").length;
    status=warn?{cls:"warn",t:L("⚠ 確認が必要です（"+warn+"件）","⚠ Needs attention ("+warn+")")}:{cls:"ok",t:L("✓ 準備OK","✓ Ready")};
  }else{
    rows.push([L("参加者","People"),L("サンプル（体験版）","Sample (demo)")]);
    rows.push([L("景品","Prizes"),"—"]);
    rows.push([L("発表","Reveal"),announceLabel()]);
    status={cls:"lock",t:L("好きな名前・景品を使うにはイベントパス","Using your own names and prizes needs the Event Pass")};
  }
  box.textContent="";
  rows.forEach(r=>{
    const row=document.createElement("div");row.className="es-row";
    const k=document.createElement("span");k.className="es-k";k.textContent=r[0];
    const v=document.createElement("span");v.className="es-v";v.textContent=r[1];
    row.append(k,v);box.appendChild(row);
  });
  const st=document.createElement("div");st.className="es-status "+status.cls;st.textContent=status.t;box.appendChild(st);
  const op=document.createElement("div");op.className="es-open";op.textContent=L("参加者・景品・発表を設定する ›","Set up people, prizes & reveal ›");box.appendChild(op);
}
function syncEventPanel(){
  const q=id=>document.getElementById(id);
  if(!q("eventStartBtn"))return;
  const ev=isEventTier();
  // 名簿・景品・結果記録は全員に見せる。イベントパス以外は鍵つき(薄く表示・触れない・押すと購入案内)
  ["rosterBox","prizeBox","logBox"].forEach(id=>{
    const b=q(id);
    b.hidden=false;b.classList.toggle("is-locked",!ev);
    b.querySelectorAll("textarea,button,input").forEach(x=>{x.disabled=!ev;});
    const c=b.querySelector(".lock-chip");if(c)c.hidden=ev;
  });
  if(ev){renderRoster();renderPrize();renderLog();}
  else{
    q("rosterSummary").textContent=L("参加者の名簿を貼り付けて、組分けや景品の抽選に使えます。","Paste a roster of participants to use for heats and prize draws.");
    q("prizeSummary").textContent=L("景品は、順位ごとに配ることも、景品ごとにレースして連続で抽選することもできます。","Hand out prizes by rank, or draw them one race at a time.");
    q("prizeNote").textContent="";
    q("rosterLive").textContent="";
    q("logSummary").textContent=L("本番の結果（着順）を残して、画面で見返したり、コピー・画像・CSVで保存できます。","Keep the results of live races, review them on screen, or save them as text, an image or CSV.");
    if(prizeUI&&!document.getElementById("prizeRows").childElementCount){prizeUI.mode="rank";buildPrizeRows();}
    q("heatOpen").hidden=true;
  }
  renderResume();
  q("demoCountField").hidden=ev;q("eventPassMore").hidden=ev;
  q("rehearsalBox").hidden=!ev;
  q("setupFileBtns").querySelectorAll("button").forEach(x=>{x.disabled=!ev;});
  q("setupSaved").hidden=!ev;q("setupSaveNote").hidden=!ev;
  syncAnnounceUI();
  if(ev)renderCheck();
  renderEventSummary();
  try{renderEntFromRoster();}catch(_){}
  // 2つのボタン: リハーサル(準備のポップアップを開く)／本番(イベントパス)
  q("eventStartBtn").classList.toggle("is-locked",!ev);
  q("eventStartBtn").textContent=ev?"▶ 本番（全画面）":"🔒 本番（全画面）";
  q("setupLiveBtn").classList.toggle("is-locked",!ev);
  q("setupLiveBtn").textContent=ev?"▶ 本番（全画面）":"🔒 本番（全画面）";
  q("setupRehBtn").textContent=ev?"▶ リハーサル開始":"▶ サンプルでリハーサル";
  q("setupRehBtn").dataset.track=ev?"event_rehearsal_start":"event_demo_start";
  q("rehHint").textContent=ev
    ?L("「リハーサル」で設定と練習ができます。設定は自動で保存され、本番で利用できます。","Set up and practise with “Rehearsal”. Settings are saved automatically and used in the live event.")
    :L("サンプルの名前で、本番の流れを練習できます。好きな名前・景品で使うにはイベントパスが必要です。","Practise the flow with sample names. Using your own names and prizes needs the Event Pass.");
  q("setupFlow").textContent=ev
    ?L("リハーサルは入れた名前のままで、操作の説明つきです。結果は本番とは別に「結果記録」の「リハーサル」に残り、本番には影響しません。準備ができたら「本番」へ。","Rehearsal uses your own names with an on-screen guide. Draws are not saved and do not affect the live event. When you are ready, start the live event.")
    :L("サンプルの名前で、操作の説明つきの通し練習ができます。結果は保存されません。","Practise the whole flow with sample names and an on-screen guide. Nothing is saved.");
}
/* ④確認: いまのレースの設定(左のパネルの設定)を一覧にして、「変更」で該当の設定へ移る */
function renderRaceSummary(){
  const box=document.getElementById("raceSummary");
  if(!box)return;
  const tr=x=>IS_I18N&&window.I18N?I18N.translate(x):x;
  const sel=id=>{const el=document.getElementById(id);if(!el||!el.options)return null;const o=el.options[el.selectedIndex];return o?o.textContent.replace(/\s*👑/g,"").trim():null;};
  const vis=id=>{const el=document.getElementById(id);if(!el)return false;const f=el.closest(".mode-real,.mode-classic");if(!f)return true;return f.classList.contains("mode-real")?toolMode==="real":toolMode==="classic";};
  const v=id=>vis(id)?sel(id):null;
  const volEl=document.getElementById("volume");
  const real=toolMode==="real";
  /* 左のパネルのどの項目に移るか(その設定が入っている項目) */
  const stepOf=id=>{const el=document.getElementById(id),d=el&&el.closest("details[data-step]");return d?d.dataset.step:"race";};
  const join=(a,sep)=>a.filter(Boolean).join(sep||"・");
  const onoff=id=>{const x=sel(id);return x;};
  /* 画像を設定した馬(名簿の同じ名前の人に使われる) */
  const names=(rosterActive()?rosterList():entries).map(x=>x.name);
  const withImg=names.filter(n=>{const l=lookOf(n);return l&&typeof l.img==="string"&&l.img;});
  const imgText=withImg.length?(withImg.slice(0,3).join("、")+(withImg.length>3?L("ほか"+(withImg.length-3)+"頭"," +"+(withImg.length-3)):"")+L("（"+withImg.length+"頭）"," ("+withImg.length+")")):L("なし","None");
  const rows=[
    [null,"レース"],
    [stepOf("raceName"),"レース名",(document.getElementById("raceName").value||"").trim()||null],
    [stepOf(real?"coursePreset":"duration"),"コース",real?join([v("coursePreset"),v("handed")]):v("duration")],
    [stepOf(real?"algo":"drama"),"展開",real?v("algo"):v("drama")],
    [null,"馬"],
    [stepOf("theme"),"テーマ",toolMode==="classic"?sel("theme"):null],
    [stepOf("palette"),"毛色",v("palette")],
    ["entries","馬の画像",real?null:imgText],
    [null,"画面"],
    [stepOf("aspect"),"画面サイズ",v("aspect")],
    [stepOf("captions"),"実況テロップ",v("captions")],
    [stepOf("showMap"),"表示パネル",real?join([L("マップ ","Map ")+(sel("showMap")||""),L("隊列 ","Field ")+(sel("showField")||"")]):null],
    [null,"音"],
    [stepOf("countdown"),"スタート前の演出",v("countdown")],
    [stepOf("sfx"),"歓声・蹄の音",v("sfx")],
    [stepOf("bgm3d"),"レース中のBGM",sel(real?"bgm3d":"bgm2d")],
    [stepOf("volume"),"全体の音量",volEl?volEl.value+"%":null],
    [null,"発表"],
    /* 発表の4行は、準備のポップアップ「③ 発表」の該当するカードに移る("setup3:値の入れ物の id") */
    ["setup3:lineupStyle","レース前の出走表",sel("lineupStyle")],
    ["setup3:lineupStyle","出走表の音",lineupStyle()==="off"?null:document.getElementById("lineupSfx").value==="off"?L("入れない","Off"):L("入れる","On")+" "+document.getElementById("lineupVolume").value+"%"],
    ["setup3:announceTpl","結果の発表",sel("announceTpl")],
    ["setup3:announceTpl","発表の効果音",document.getElementById("annSfx").value==="off"?L("入れない","Off"):L("入れる","On")+" "+document.getElementById("annSfxVolume").value+"%"]
  ];
  /* 項目の見出しだけが残らないよう、中身のない見出しは出さない */
  const shown=[];
  rows.forEach((r,i)=>{
    if(r[0]===null){shown.push(r);return;}
    if(r[2])shown.push(r);
  });
  const rowsOut=shown.filter((r,i)=>r[0]!==null||(shown[i+1]&&shown[i+1][0]!==null));
  box.textContent="";
  rowsOut.forEach(r=>{
    if(r[0]===null){const h=document.createElement("div");h.className="rs-sec";h.textContent=tr(r[1]);box.appendChild(h);return;}
    const row=document.createElement("div");row.className="rs-row";
    const k=document.createElement("span");k.className="rs-k";k.textContent=tr(r[1]);
    const val=document.createElement("span");val.className="rs-v";val.textContent=r[2];
    const go=document.createElement("button");go.type="button";go.className="btn btn-sm btn-text accent rs-go";go.textContent=L("変更 ›","Change ›");
    go.addEventListener("click",()=>{
      if(r[0].indexOf("setup3:")===0){
        setupOpen(3);
        const pick=document.querySelector('#setupDlg .pick[data-for="'+r[0].slice(7)+'"]');
        if(pick)pick.closest(".show-card").scrollIntoView({block:"nearest"});
        return;
      }
      setupClose();
      const b=document.getElementById("stepBtn_"+r[0]);if(b)b.click();
      const side=document.getElementById("umaraceSide");if(side&&side.scrollIntoView)side.scrollIntoView({block:"start"});
    });
    row.append(k,val,go);box.appendChild(row);
  });
}
/* ---- イベントの準備(ポップアップ) ---- */
let setupStep=1;
function setupGo(n){
  setupStep=n;
  document.querySelectorAll("#setupDlg .setup-tab").forEach(t=>t.setAttribute("aria-selected",String(+t.dataset.s===n)));
  document.querySelectorAll("#setupDlg .setup-pane").forEach(p=>p.hidden=+p.dataset.s!==n);
  if(n===3){syncAnnounceUI();if(window.syncAnnSound)window.syncAnnSound();}
  if(n===4){if(isEventTier())renderCheck();renderRaceSummary();}
  if(n===2&&isEventTier())renderPrize();
  const b=document.querySelector("#setupDlg .setup-body");if(b)b.scrollTop=0;
}
function setupOpen(step){
  const d=document.getElementById("setupDlg");
  syncEventPanel();
  const ev=isEventTier(),has=rosterList().length>=MIN_ENTRIES||prizeSpec().mode!=="none";
  d.hidden=false;
  document.getElementById("setupMsg").textContent="";document.getElementById("setupMsg").classList.remove("is-warn");
  setupGo(step||(ev&&!has?1:4));
  if(ev){renderRoster();renderPrize();}
  const f=d.querySelector(".setup-pane:not([hidden]) textarea, .setup-pane:not([hidden]) input[type=text]");
  if(f&&!f.disabled&&step===1)f.focus();
}
function setupClose(){
  if(isEventTier()&&document.getElementById("rosterBox")&&Heats.parseRoster(document.getElementById("rosterText").value).list.length>=MIN_ENTRIES)loadRoster(true);   // 入力欄を離れずに閉じても、名簿を反映する
  document.getElementById("setupDlg").hidden=true;renderEventSummary();
}
function setupIsOpen(){return !document.getElementById("setupDlg").hidden;}
document.querySelectorAll("#setupDlg .setup-tab").forEach(t=>t.addEventListener("click",()=>setupGo(+t.dataset.s)));
document.querySelectorAll("#setupDlg [data-go]").forEach(b=>b.addEventListener("click",()=>setupGo(+b.dataset.go)));
document.getElementById("setupClose").addEventListener("click",setupClose);
document.getElementById("setupDlg").addEventListener("click",ev=>{if(ev.target.id==="setupDlg")setupClose();});
document.addEventListener("keydown",ev=>{
  if(ev.key==="Escape"&&setupIsOpen()&&document.getElementById("heatDlg").hidden&&!liveMode){ev.preventDefault();setupClose();}
});
document.getElementById("rehStartBtn").addEventListener("click",()=>setupOpen());
document.getElementById("eventSummary").addEventListener("click",()=>setupOpen(1));
document.getElementById("eventSummary").addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();setupOpen(1);}});
document.getElementById("setupRehBtn").addEventListener("click",()=>{if(startBlocked())return;setupClose();enterLive(!isEventTier(),true);});   // 無料・標準はサンプルの名前でリハーサル
/* 本番・リハーサルを始められない理由(組分け未完了・景品の人数の超過 など)があれば、準備の確認(④)を開いて、理由を見せる。
   これがないと、ボタンを押しても何も起きないように見える */
function startBlocked(){
  if(!isEventTier())return false;
  const b=checkItems().find(i=>i.block);
  if(!b)return false;
  setupOpen(4);
  const m=document.getElementById("setupMsg");
  if(m){m.textContent="⚠ "+(IS_I18N&&window.I18N?I18N.translate(b.text):b.text);m.classList.add("is-warn");}
  return true;
}
/* 本番を始める前の確認: 本番を止めるほどではない注意(名前の重複・期限が近い など)があれば、一度たずねる */
function startLiveChecked(){
  if(startBlocked())return;
  if(isEventTier()){
    const w=checkItems().filter(i=>i.lv==="warn"&&!i.block);
    if(w.length&&!confirm(L("本番の前に、次の注意があります。\n\n・"+w.map(i=>i.text).join("\n・")+"\n\nこのまま本番を始めますか？\n（「キャンセル」で、準備の確認に戻ります）","Before the live event, please check:\n\n- "+w.map(i=>(IS_I18N&&window.I18N?I18N.translate(i.text):i.text)).join("\n- ")+"\n\nStart the live event anyway?\n(Cancel returns to the setup check.)"))){
      setupOpen(4);return;
    }
  }
  enterLive(false);
}
document.getElementById("setupLiveBtn").addEventListener("click",()=>{if(startBlocked())return;setupClose();startLiveChecked();});
// 設定のファイル保存・読み込み(当日、別のパソコンで本番をするとき用)
/* レース設定(コース・テーマ・展開・音・BGMなど)もファイルに入れる。入れないもの:
   順位の決め方(イベントモードは常にランダム)、馬の見た目、記録、イベントパス */
const RACE_FILE_SKIP=["orderMode"];
function raceSettingsForFile(){
  const pick=ids=>{const o=readGroup(ids.filter(id=>!RACE_FILE_SKIP.includes(id)));Object.keys(o).forEach(k=>{if(String(o[k]).length>200)delete o[k];});return o;};
  return{page:PAGE_MODE,common:pick(SETTING_GROUPS.common),classic:pick(SETTING_GROUPS.classic),real:pick(SETTING_GROUPS.real)};
}
/* 読み込み: 選択肢にない値や長すぎる値は無視する。2Dの設定は2Dページだけ、3Dの設定は3Dページだけに入れる */
function applyRaceSettingsFromFile(r){
  if(!r||typeof r!=="object")return false;
  setAspectOptions(toolMode);
  const groups=[["common",SETTING_GROUPS.common],[PAGE_MODE,SETTING_GROUPS[PAGE_MODE]]];
  let n=0;
  groups.forEach(([key,ids])=>{
    const g=r[key];if(!g||typeof g!=="object")return;
    ids.forEach(id=>{
      if(RACE_FILE_SKIP.includes(id))return;
      const el=document.getElementById(id),v=g[id];
      if(!el||v==null||String(v).length>200)return;
      if(el.tagName==="SELECT"){if(![...el.options].some(o=>o.value===String(v)))return;}
      el.value=String(v);el.dispatchEvent(new Event("change",{bubbles:true}));n++;
    });
  });
  syncSfxField();saveState();
  return n>0;
}
document.getElementById("setupExport").addEventListener("click",()=>{
  const q=id=>document.getElementById(id);
  const data={app:"grs-derby-event",v:1,annV:2,roster:rosterData.roster,heats:rosterData.heats,prizesText:rosterData.prizesText||"",heatPrizes:rosterData.heatPrizes||{},heatPartOff:rosterData.heatPartOff||{},partPrize:rosterData.partPrize||"",advanceLabel:rosterData.advanceLabel||"",announce:{tpl:q("announceTpl").value,count:q("announceCount").value,sfx:q("annSfx").value,sfxVol:q("annSfxVolume").value},race:raceSettingsForFile()};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,1)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="derby-event-setup.json";document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  q("setupMsg").textContent=L("設定をファイルに保存しました（馬の見た目・記録・イベントパスは入りません）","Saved the setup to a file (horse looks, results and the Event Pass are not included)");
});
document.getElementById("setupImport").addEventListener("click",()=>document.getElementById("setupFile").click());
document.getElementById("setupFile").addEventListener("change",ev=>{
  const f=ev.target.files&&ev.target.files[0];ev.target.value="";
  const msg=document.getElementById("setupMsg");
  if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{
    try{
      const d=JSON.parse(String(rd.result));
      if(!d||d.app!=="grs-derby-event"||!Array.isArray(d.roster))throw new Error("format");
      rosterData.roster=d.roster.filter(x=>x&&typeof x.id==="string"&&typeof x.name==="string").slice(0,Heats.MAX_ROSTER).map(x=>({id:x.id.slice(0,40),name:x.name.slice(0,Heats.NAME_LEN)}));
      rosterData.heats=d.heats&&typeof d.heats==="object"?d.heats:null;
      if(!rosterData.heats&&rosterData.roster.length>=MIN_ENTRIES){const dp=Heats.defaultPlan(rosterData.roster.length);rosterData.heats={n:dp.n,k:dp.k,assign:Heats.autoAssign(rosterData.roster.map(x=>x.id),dp.n)};}
      rosterData.prizesText=typeof d.prizesText==="string"?d.prizesText.slice(0,2000):"";
      rosterData.heatPrizes=cleanHeatPrizes(d.heatPrizes);
      rosterData.heatPartOff=cleanPartOff(d.heatPartOff);
      rosterData.partPrize=typeof d.partPrize==="string"?d.partPrize.slice(0,24):"";
      rosterData.advanceLabel=typeof d.advanceLabel==="string"?d.advanceLabel.slice(0,24):"";
      const oldN=d.annV!==2?annCountFromOldData():0;   // 旧版のファイル: 人数は参加賞を入れる前の景品数から決める
      if(d.annV!==2)fillOldFinalPartPrize();
      saveRoster();
      const an=d.announce||{},set=(id,v)=>{const el=document.getElementById(id);if(el&&v!=null){if(el.tagName==="SELECT"){if([...el.options].some(o=>o.value===String(v)))el.value=String(v);}else el.value=String(v).slice(0,24);el.dispatchEvent(new Event("change",{bubbles:true}));}};
      set("announceTpl",an.tpl);set("announceCount",d.annV===2?an.count:(oldN||an.count));set("annSfx",an.sfx);set("annSfxVolume",an.sfxVol);if(window.syncAnnSound)window.syncAnnSound();
      document.getElementById("rosterText").value=rosterData.roster.map(x=>x.name).join("\n");
      const raceOk=applyRaceSettingsFromFile(d.race);
      if(!(d.race&&d.race.common&&d.race.common.lineupStyle))set("lineupStyle","off");   // 出走表の前に保存したファイルは、出さない
      if(oldN)set("announceCount",oldN);   // 旧版のファイル: レース設定の中の人数(未操作の初期値)で上書きされるので、旧の見え方になる値を入れ直す
      renderRoster();renderPrize();renderCheck();renderEventSummary();
      msg.textContent=raceOk?L("設定を読み込みました（レース設定も含みます）","Loaded the setup (including race settings)"):L("設定を読み込みました（レース設定は入っていないファイルです）","Loaded the setup (this file has no race settings)");
    }catch(_){msg.textContent=L("読み込めませんでした。このツールで保存したファイルを選んでください。","Could not read the file. Choose a file saved by this tool.");}
  };
  rd.readAsText(f);
});
// 鍵つきの欄を押したら、イベントパスの案内を出す
["rosterBox","prizeBox","logBox","entFromRoster"].forEach(id=>document.getElementById(id).addEventListener("click",()=>{
  if(!isEventTier()&&window.GRSPlan)GRSPlan.openUpgrade(["event_mode"],{from:"event_panel",allowStrip:false});
}));
/* ---- 準備チェック(イベントパス): 本番の前に、人数・名前・音・全画面・期限を確かめる ---- */
let soundChecked=false;
function planDaysLeft(){
  try{
    const l=JSON.parse(localStorage.getItem("grs_license_v1")||"null");
    if(l&&l.expiresAt)return Math.ceil((l.expiresAt*1000-Date.now())/86400000);
  }catch(_){}
  return null;
}
function checkItems(){
  const out=[];   // {lv:"ok"|"warn"|"info", text}
  const rost=rosterActive()?rosterList():null,list=rost||entries;
  if(rost){
    const ck=Heats.check(rost,planNow());
    out.push(ck.ok?{lv:"ok",text:L("名簿 "+rost.length+"人 → "+planText(),"Roster: "+rost.length+" people → "+planText())}
                   :{lv:"warn",block:true,text:L("組分けが未完了です: "+issueText(ck.issues[0])+"。「組分け」で確認してください","The heat split is not finished: "+issueText(ck.issues[0])+". Open \"Heats\" to check it")});
  }else out.push(entries.length<MIN_ENTRIES?{lv:"warn",block:true,text:L("出走馬は2頭以上必要です","At least 2 horses are needed")}:{lv:"ok",text:"出走馬 "+entries.length+"頭（"+MIN_ENTRIES+"〜"+MAX_ENTRIES+"頭）"});
  {
    const sp=prizeSpec();
    if(sp.mode==="none"&&sp.issue)out.push({lv:"warn",block:true,text:sp.issue});   // 決勝がないときの、予選の景品の問題(組の人数より多いなど)も、本番を止める
    else if(sp.mode!=="none")out.push(sp.issue?{lv:"warn",block:true,text:sp.issue}:
      sp.mode==="rank"?{lv:"ok",text:L("順位ごとの景品 "+prizeCount(sp.ranks)+"件"+(rosterData.partPrize&&rosterData.partPrize.trim()?"＋参加賞":"")+"（"+(heatsActive()?"決勝の順位で配ります":"1レースで配ります")+"）","Rank prizes: "+prizeCount(sp.ranks)+(rosterData.partPrize&&rosterData.partPrize.trim()?" + participation prize":"")+" ("+(heatsActive()?"awarded by the final's order":"one race")+")")}
      :{lv:"ok",text:L("景品 "+sp.items.length+"件の連続抽選（当選した人は次の景品から除きます）","Prize series: "+sp.items.length+" prizes (winners are removed for the next prize)")});
  }
  if(heatsActive()&&prizeUI.mode==="rank"){
    const parts=[];
    for(let i=0;i<planNow().n;i++){const n=prizeCount(rosterData.heatPrizes&&rosterData.heatPrizes[i]);if(n)parts.push(Heats.name(i)+L("組 "+n+"件"," "+n));}
    if(parts.length)out.push({lv:"ok",text:L("各組の景品: "+parts.join("・"),"Prizes by group: "+parts.join(", "))});
  }
  if(heatsActive()&&rosterData.partPrize&&rosterData.partPrize.trim())out.push({lv:"ok",text:noFinal()?L("参加賞: 各組の景品のない順位の人に配ります","Participation prize: for everyone without a prize in each group"):L("参加賞: 予選で敗退した人に配ります（決勝に進んだ人は決勝の順位の景品）","Participation prize: for people out in the heats (finalists get prizes by final rank)")});
  {const cov=prizeCoverage();if(cov)out.push({lv:cov.all?"ok":"note",text:cov.text});}
  if(prizesShown()&&announceTpl.value==="board")out.push({lv:"warn",text:L("景品がありますが、結果の発表が「なし」です。景品は画面に出ません（結果記録には残ります）。「③ 発表」で、当選カード・ドラムロール・表彰台のどれかを選んでください","There are prizes, but the result announcement is \"None\", so prizes will not appear on screen (they stay in the results log). Pick Winner cards, Drumroll or Podium in \"③ Reveal\"")});
  const seen={},dup=[];
  list.forEach(e=>{const n=e.name.trim();if(seen[n]&&!dup.includes(n))dup.push(n);seen[n]=true;});
  out.push(dup.length?{lv:"warn",text:"同じ名前があります: "+dup.join("、")+"。どちらが当たったか分かりにくくなるので、直してください"}
                     :{lv:"ok",text:"名前の重複はありません"});
  const long=list.filter(e=>e.name.trim().length>=9).map(e=>e.name);
  if(long.length)out.push({lv:"info",text:"名前が長めです（"+long.slice(0,3).join("、")+(long.length>3?"など":"")+"）。リハーサルで画面に収まるか見てください"});
  out.push(soundChecked?{lv:"ok",text:"音を確認しました（聞こえなかったら、音量と、iPhone・iPad は消音スイッチを確認）"}
                       :{lv:"info",text:"音はまだ確認していません。「🔊 音を確認」で鳴らしてください（iPhone・iPad は消音スイッチを切る）"});
  const fs=!!(document.fullscreenEnabled||document.webkitFullscreenEnabled);
  out.push(fs?{lv:"ok",text:"このブラウザは全画面にできます"}
              :{lv:"info",text:"このブラウザは全画面APIがありません。画面を覆う表示で進めます（ブラウザのアドレスバーは、Safariなら「ホーム画面に追加」で消せます）"});
  const d=planDaysLeft();
  if(d!==null)out.push(d<=3?{lv:"warn",text:"イベントパスの期限まで あと"+Math.max(d,0)+"日です。当日に切れないか確認してください"}
                           :{lv:"ok",text:"イベントパスは あと"+d+"日 使えます"});
  const sd=!rost&&extras.draw&&Lottery.isValid(extras.draw,entries.map(e=>e.id))?extras.draw:null;
  if(sd)out.push({lv:"info",text:"前回の結果が保存されています。本番は最初にこの結果で走ります（新しくするなら このレースをやり直す）"});
  return out;
}
function renderCheck(){
  syncAnnounceUI();
  const ul=document.getElementById("rehCheck");
  if(!ul)return;
  {const m=document.getElementById("setupMsg");   // 本番を止めた警告は、直したらすぐ消え、別の問題になったら文言が変わる
   if(m&&m.classList.contains("is-warn")){const b=checkItems().find(i=>i.block);if(b)m.textContent="⚠ "+(IS_I18N&&window.I18N?I18N.translate(b.text):b.text);else{m.textContent="";m.classList.remove("is-warn");}}}
  const mark={ok:"✅",warn:"⚠️",note:"❗",info:"ℹ️"};
  ul.textContent="";
  checkItems().forEach(it=>{
    const li=document.createElement("li");
    li.className="reh-"+it.lv;
    li.textContent=mark[it.lv]+" "+(IS_I18N&&window.I18N?I18N.translate(it.text):it.text);
    ul.appendChild(li);
  });
}
function soundTest(){
  try{
    const C=window.AudioContext||window.webkitAudioContext;
    const ac=new C();   // ボタンを押した操作の中で作る(スマホで音を出すため)
    const t=ac.currentTime;
    [523.25,659.25,783.99].forEach((f,i)=>{
      const o=ac.createOscillator(),g=ac.createGain();
      o.type="sine";o.frequency.value=f;
      g.gain.setValueAtTime(0,t+i*.18);
      g.gain.linearRampToValueAtTime(.35,t+i*.18+.02);
      g.gain.exponentialRampToValueAtTime(.001,t+i*.18+.3);
      o.connect(g);g.connect(ac.destination);
      o.start(t+i*.18);o.stop(t+i*.18+.32);
    });
    setTimeout(()=>{try{ac.close();}catch(_){}},1200);
  }catch(_){}
  soundChecked=true;renderCheck();
}
function makeDemoEntries(n){
  return Array.from({length:n},(_,i)=>({
    id:newEntryId(),name:IS_I18N?"Sample "+(i+1):"サンプル"+(i+1),
    color:DEFAULT_COLORS[i%DEFAULT_COLORS.length],img:null,gate:i+1,style:"auto",coat:null}));
}
function liveState(){
  if(toolMode==="real"){
    if(!real3dReady)return "loading";
    const s=Real3D.state();
    if(s.playing)return "running";
    if(s.ready&&s.totalFrames>0&&s.frame>=s.totalFrames)return "ended";
    return s.ready&&s.frame>0?"paused":"idle";   // 途中で止めている
  }
  if(!race)return "idle";
  if(race.done)return "ended";
  return paused?"paused":"running";
}
async function liveLockScreen(){
  try{
    if(navigator.wakeLock){
      liveWake=await navigator.wakeLock.request("screen");
      liveWake.addEventListener("release",()=>{liveWake=null;});
    }
  }catch(_){}
}
function liveEnterFullscreen(){
  if(liveFsElement()){liveFsEntered=true;return;}   // 最初からやり直すときは、全画面のまま
  liveFsEntered=false;
  try{
    const r=stageWrap.requestFullscreen?stageWrap.requestFullscreen({navigationUI:"hide"}):(stageWrap.webkitRequestFullscreen&&stageWrap.webkitRequestFullscreen());
    if(r&&r.catch)r.catch(()=>{});   // 使えない・断られたときは、画面を覆う表示だけで続ける
  }catch(_){}
}
function liveFsElement(){return document.fullscreenElement||document.webkitFullscreenElement||null;}
function enterLive(demo,reh,resume){
  if(liveMode)return;
  if(!demo&&!(window.GRSPlan&&GRSPlan.canUse("event_mode"))){
    if(window.GRSPlan)GRSPlan.openUpgrade(["event_mode"],{from:"event_mode",allowStrip:false});
    return;
  }
  // 名簿があれば組ごとの本番。体験版は「36人」を選ぶと、3組→決勝を体験できる
  let heatPlan=null,heatRoster=null,prizeRun=null,resumeHs=null;
  const demoVal=document.getElementById("demoCount").value,demoN=(demoVal==="heatprize"||demoVal==="heatnofinal")?36:(+demoVal||12);
  const spec=(demo||resume)?{mode:"none",issue:""}:prizeSpec();
  if(!demo&&!reh&&!resume&&savedLiveProgress()&&!confirm("前回の続きがあります。破棄して、新しく始めますか？"))return;
  if(demo&&!resume&&(demoVal==="heatprize"||demoVal==="heatnofinal")){   // 体験版: 36人・3組。決勝あり=決勝の9人全員に景品・予選で敗退した人に参加賞 / 決勝なし=各組の1・2位に景品A・B、それ以外に参加賞
    if(demoVal==="heatprize")demoRankPrizes=demoFinalPrizeNames();
    else demoHeatRanks=demoPrizeNames().slice(0,2);
    demoPartPrize=L("参加賞","Participation prize");
  }
  if(resume){
    resumeHs=resume.hs;
  }else if(demo&&demoVal==="rank"){   // 体験版: 12人で、上位3人に景品A・B・C
    demoRankPrizes=demoPrizeNames();
  }else if(demo&&demoVal==="prize"){   // 体験版: 12人で景品3つ(旅行券×1・商品券×2・図書カード×1)
    prizeRun=makePrizeRun(makeDemoRoster(12),[{name:demoPrizeNames()[0],w:1},{name:demoPrizeNames()[1],w:2},{name:demoPrizeNames()[2],w:1}]);
  }else if(!demo&&spec.issue){
    statusEl.textContent=spec.issue;return;
  }else if(!demo&&spec.mode==="series"){
    if(prizePool().length<MIN_ENTRIES){statusEl.textContent="出走馬は2頭以上必要です。";return;}
    prizeRun=makePrizeRun(prizePool(),spec.items);
  }else if(demo&&demoN>Heats.MAX_HEAT){
    heatRoster=makeDemoRoster(demoN);
    heatPlan={n:3,k:demoVal==="heatnofinal"?0:3,assign:Heats.autoAssign(heatRoster.map(x=>x.id),3)};
  }else if(!demo&&rosterActive()){
    heatRoster=rosterList();heatPlan=planNow();
    const ck=Heats.check(heatRoster,heatPlan);
    if(!ck.ok){statusEl.textContent=L("組分けを確認してください: ","Check the heat split: ")+issueText(ck.issues[0]);openHeatDlg();return;}
  }else if(!demo&&entries.length<MIN_ENTRIES){statusEl.textContent="出走馬は2頭以上必要です。";return;}
  const orderEl=document.getElementById("orderMode");
  liveBackup={entries,orderMode:orderEl.value};
  if(reh){rehearsal=true;demoDraw=null;guideDone={};}   // リハーサル: 出走馬はそのまま、抽選結果だけ一時データ
  if(demo){
    demoActive=true;demoDraw=null;
    if(!heatPlan&&!prizeRun)entries=makeDemoEntries(demoN);
  }
  if(heatPlan){heatRun=true;demoDraw=null;hs=makeHeatRun(heatRoster,heatPlan);entries=stageEntries(0);}
  else if(prizeRun){heatRun=true;demoDraw=null;hs=prizeRun;entries=stageEntries(0);}
  else if(resumeHs){   // 前回の続き: そのレースの最初から。抽選は保存してあるものを使う
    heatRun=true;hs=resumeHs;hs.rec[hs.idx]=null;entries=stageEntries(hs.idx);
    demoDraw=resume.draw&&Lottery.isValid(resume.draw,entries.map(e=>e.id))?resume.draw:null;
  }
  orderEl.value="random";   // 本番はランダム。終わったら元に戻す
  drawNote="";
  resetStage();   // 走り出す前の状態から始める
  liveMode=true;liveFresh=true;liveEndedAt=0;logSess=resume?resume.sess:Date.now();logKey="";liveSaveKey="";
  if(toolMode==="real"&&real3dReady)Real3D.setView({showMark:!previewNoMark()});
  stageWrap.classList.add("is-live");
  stageWrap.classList.toggle("is-rehearsal",!!reh);
  document.documentElement.classList.add("live-lock");
  syncLiveBadge();
  liveEl.guide.hidden=!reh;
  liveLastTouch=Date.now();
  liveEnterFullscreen();
  liveLockScreen();
  if(lineupOn()&&lineupSoundOn()){annCtx();annPreload();}   // 出走表の音は、この操作の中で使えるようにしておく
  clearInterval(liveTimer);
  liveTimer=setInterval(liveTick,250);
  liveTick();
}
function exitLive(opt){
  opt=opt||{};
  if(!liveMode)return;
  const finished=!!hs&&liveState()==="ended"&&!nextLabel();   // 最後のレースまで終わった
  liveMode=false;
  stopAnnounce();
  clearInterval(liveTimer);liveTimer=null;
  liveEl.confirm.hidden=true;
  if(toolMode==="real"){if(real3dReady&&Real3D.state().playing)Real3D.pause();}
  else{race=null;paused=false;}
  try{Sound.stop();}catch(_){}
  stageWrap.classList.remove("is-live","cursor-hide","is-rehearsal","has-lineup","has-badge");
  Lineup.reset();
  document.documentElement.classList.remove("live-lock");
  if(liveFsElement()&&!opt.restart){try{(document.exitFullscreen||document.webkitExitFullscreen).call(document);}catch(_){}}
  if(liveWake){try{liveWake.release();}catch(_){}liveWake=null;}
  // 体験版は一時データを捨て、普段の出走馬と設定に戻す
  const wasDemo=demoActive;
  if(finished&&!demoActive&&!rehearsal)clearLiveProgress();
  demoRankPrizes=null;demoHeatRanks=[];demoPartPrize="";
  if(demoActive||heatRun){demoActive=false;heatRun=false;hs=null;demoDraw=null;entries=liveBackup.entries;}
  liveEl.next.hidden=true;
  const wasReh=rehearsal;
  if(rehearsal){rehearsal=false;demoDraw=null;}   // リハーサルの抽選結果は捨てる(本番は保存済みの結果か、新しい抽選から)
  liveEl.guide.hidden=true;
  document.getElementById("orderMode").value=liveBackup.orderMode;
  liveBackup=null;
  realDirty=true;classicDirty=true;
  render();   // 設定を元に戻して保存(体験版の間は保存を止めていた)
  if(toolMode==="real"){if(real3dReady)applyRealRace();updateStartBtnReal();}
  else updateStartBtn();
  if(opt.restart)return;
  statusEl.textContent=wasReh?(wasDemo?"リハーサルを終了しました。結果は保存していません。":"リハーサルを終了しました。結果は「結果記録」の「リハーサル」で見られます。"):"イベントモードを終了しました。";
  // 自分の名前でのリハーサルを終えたら、準備の確認(④)へ戻る: 直す → もう一度リハーサル or 本番
  if(wasReh&&!wasDemo&&isEventTier()){
    // リハーサルを終えたら、まず結果を見せる(本番と同じ)。閉じたら、準備の確認(④)へ戻る: 直す → もう一度リハーサル or 本番
    const backToSetup=()=>setTimeout(()=>{
      setupOpen(4);
      const m=document.getElementById("setupMsg");
      if(m)m.textContent=L("リハーサルを終えました。結果は「結果記録」の「リハーサル」に残っています（本番とは別です）。直したいところを直して、準備ができたら本番へ。","Rehearsal finished. Its results are in the Result log under “Rehearsal” (separate from the live ones). Adjust anything you like, then start the live event when ready.");
    },200);
    if(rehLog.some(r=>r.sess===logSess))
      setTimeout(()=>openLogDlg(L("リハーサルおつかれさまでした。結果はここで確認できます（本番の記録とは別です）。閉じると、準備の確認に戻ります。","Rehearsal done! You can review the results here (kept apart from the live records). Close this to go back to the setup check."),"reh",backToSetup),300);
    else backToSetup();
  }else if(!wasReh&&!wasDemo&&isEventTier()&&liveLog.some(r=>r.sess===logSess)){
    // 本番を終えたら、結果記録を開く(コピー・画像・CSVで持ち出せる)
    setTimeout(()=>openLogDlg(L("本番おつかれさまでした。結果はここで確認・保存できます。","Well done! You can review and save the results here.")),300);
  }
}
/* ---- レース前の出走表(lineup.js)。本番・リハーサル・体験版の、スタート待ちの間だけ出す ---- */
function lineupStyle(){const e=document.getElementById("lineupStyle");return e?e.value:"off";}
function lineupOn(){return liveMode&&lineupStyle()!=="off";}
/* 「出さない」のときは、出走表の音は選べない */
function syncLineupSfx(){
  const off=lineupStyle()==="off"||!SOUND_READY;
  ["lineupSfx","lineupSfxL"].forEach(id=>{const e=document.getElementById(id);if(e)e.disabled=off;});
}
/* 出走表とゴール後の発表はイベントモード(イベントパス)の機能。持っていないときは、見出しに王冠を付ける */
function syncEventCrowns(){
  if(!window.GRSPlan||!GRSPlan.crownHtml)return;
  document.querySelectorAll("[data-event-only]").forEach(head=>{
    let mark=head.querySelector(".lineup-crown");
    if(isEventTier()){if(mark)mark.remove();return;}
    if(mark)return;
    mark=document.createElement("span");mark.className="lineup-crown";mark.innerHTML=GRSPlan.crownHtml();
    mark.title=L("イベントパスの機能です（体験版で試せます）","Event Pass feature (you can try it in the demo)");
    head.insertBefore(mark,head.querySelector(".scope-tag"));
  });
}
/* 出走表の音(太鼓の一打)。「出走表の音」で入り切りし、大きさは「太鼓の音量」×「全体の音量」 */
function lineupVol(){return soundVolume()*.8*Math.max(0,Math.min(1.5,(+document.getElementById("lineupVolume").value||0)/100));}
function lineupSoundOn(){const e=document.getElementById("lineupSfx");return SOUND_READY&&!!e&&e.value!=="off";}
function lineupHit(){
  if(!lineupSoundOn()||!liveMode)return;
  annPreload();
  const play=()=>{if(liveMode&&liveState()==="idle")annPlay("hit",0,0,.9,.3,lineupVol());};
  const d=ANN_SFX.hit;
  if(d.buf)play();else if(d.p)d.p.then(play);   // 読み込みの途中なら、読めてから鳴らす
}
function lineupData(style){
  let title=hs?stageTitle(hs.idx):"",sub="";
  let m=title.match(/^(?:景品|Prize) (\d+\/\d+): (.*)$/);
  if(m){title=m[2];sub=L("景品 "+m[1],"Prize "+m[1]);}
  else if((m=title.match(/^(.*) \((\d+\/\d+)\)$/))){title=m[1];sub=m[2];}
  const raceName=document.getElementById("raceName").value||_t("ランキング杯");
  const list=entries.map((e,i)=>({gate:+e.gate||(i+1),name:e.name||nameFor(i),color:e.color||"#888888"})).sort((a,b)=>a.gate-b.gate);
  return{
    style,en:IS_I18N,sub,crest:DECOR_SRC.crest,
    title:title||raceName,
    single:!title,
    kicker:title?raceName:L("出走表","Race card"),
    // 馬番の色は、出馬表やレース中の名札と同じ出走馬の色
    runners:list.map(r=>({no:r.gate,name:r.name,bg:r.color,fg:textOn(r.color)})),
    onIntro:lineupHit,onStep:lineupHit,
  };
}
function textOn(c){
  const h=String(c).replace("#","");
  if(h.length!==6)return"#ffffff";
  return (parseInt(h.slice(0,2),16)*299+parseInt(h.slice(2,4),16)*587+parseInt(h.slice(4,6),16)*114)/1000>150?"#111111":"#ffffff";
}
function lineupSync(st){
  const style=lineupStyle(),show=st==="idle"&&style!=="off";
  stageWrap.classList.toggle("has-lineup",show);
  /* 体験版・リハーサルの札は、狭い画面では2行になる。実際の高さの下から出走表を始める */
  const badge=liveEl.badge;
  if(show&&!badge.hidden&&badge.offsetHeight)stageWrap.style.setProperty("--lu-top",(badge.offsetTop+badge.offsetHeight+8)+"px");
  else stageWrap.style.removeProperty("--lu-top");
  stageWrap.classList.toggle("has-badge",show&&(rehearsal||demoActive));   // 体験版・リハーサルの札は残し、表を少し下げる
  if(!show){Lineup.hide();return;}
  if(Lineup.show(liveEl.ui,lineupData(style))&&typeof window.grsTrack==="function")window.grsTrack("lineup_"+style,{});   // 見せ方ごとに別のイベント名(GA4のカスタムディメンションを使わない)
}
function liveTap(){liveLastTouch=Date.now();liveTick();}
function liveTick(){
  if(!liveMode)return;
  const st=liveState();
  annTick(st);
  liveEl.start.hidden=st!=="idle"&&st!=="loading"&&st!=="paused";
  liveEl.start.disabled=st==="loading";
  lineupSync(st);
  if(Lineup.busy()&&!rehearsal)liveEl.start.hidden=true;
  liveEl.start.textContent=st==="paused"?L("▶ 再開","▶ Resume"):(Lineup.busy()?L("一覧を表示 ›","Show all ›"):L("▶ スタート","▶ Start"));
  liveEl.pause.hidden=st!=="running";
  liveEl.skip.hidden=!(rehearsal&&(st==="running"||st==="paused"));   // リハーサルだけ: ゴールまで飛ばす
  liveEl.restart.hidden=!rehearsal;
  liveEl.again.hidden=st!=="ended";
  {
    const ab=document.getElementById("liveAbsent"),n=hs?absentNames(hs.idx).length:0;
    ab.hidden=!(st==="idle"&&hs&&isEventTier());   // レースの前(スタート待ち)だけ: 来ていない人を外す
    const lab=n?L("除外中（"+n+"人）を変更","Change exclusions ("+n+")"):L("欠席者を除外","Exclude absent people");
    if(ab.textContent!==lab)ab.textContent=lab;
  }
  liveEl.replay.hidden=st!=="ended";
  if(st==="ended"&&!demoActive&&isEventTier())logResult();   // 本番とリハーサル(自分の名前)の結果を、別々に記録する(体験版は記録しない)
  liveEl.redraw.hidden=!redrawAvailable(st);
  if(hs){
    if(st==="ended"&&!hs.rec[hs.idx]){hs.rec[hs.idx]=currentOrder().map(e=>e.id);liveEndedAt=Date.now();}
    else if(st!=="ended"&&st!=="loading")hs.rec[hs.idx]=null;   // 走り直し・やり直しで記録を取り消す
    saveLiveProgress();
    const nl=nextLabel();
    liveEl.next.hidden=!(st==="ended"&&nl);
    liveEl.next.textContent="▶ "+L("次へ: ","Next: ")+nl;
  }
  liveEl.exit.classList.toggle("live-primary",st==="ended"&&!nextLabel());   // すべてのレースが終わったら、「終了」を青くして次の一手を示す
  const d=validDraw();
  // 本番に入った直後に前の結果が残っているときは、それが使われると伝える(新しくしたいときは このレースをやり直す)
  const infoParts=[];
  if(st==="paused")infoParts.push(L("⏸ 一時停止中","⏸ Paused"));
  if(hs&&stageTitle(hs.idx))infoParts.push(stageTitle(hs.idx));
  if(hs){const an=absentNames(hs.idx);if(an.length)infoParts.push(L("除外: ","Excluded: ")+an.join(L("、",", ")));}
  if(d&&st==="idle"&&liveFresh)infoParts.push(L("前回の結果で走ります","Will run with the previous result"));
  liveEl.info.textContent=infoParts.join(" ・ ");
  if(hs&&hs.mode==="prize"&&st==="ended"&&hs.rec[hs.idx]){
    const names=hs.rec[hs.idx].slice(0,hs.prizes[hs.idx].w).map(id=>(hs.races[hs.idx].members.find(r=>r.id===id)||{}).name).filter(Boolean);
    liveEl.info.textContent+=(liveEl.info.textContent?" ・ ":"")+L("当選: ","Winners: ")+names.join(L("、",", "));
  }
  if(hs&&hs.mode!=="prize"&&st==="ended"&&hs.plan.k>0&&hs.races[hs.idx].kind==="heat"&&hs.rec[hs.idx]){
    const names=hs.rec[hs.idx].slice(0,hs.plan.k).map(id=>(hs.roster.find(r=>r.id===id)||{}).name).filter(Boolean);
    liveEl.info.textContent+=(liveEl.info.textContent?" ・ ":"")+L("決勝進出: ","To the final: ")+names.join(L("、",", "));
  }
  // 走っている間は操作バーを隠す(触ったら3秒だけ出す)。待機中・ゴール後は出したまま
  const show=st!=="running"||Date.now()-liveLastTouch<3000;   // 止めている間(paused)も出したまま
  liveEl.bar.classList.toggle("is-hidden",!show);
  if(rehearsal){
    if(st==="ended")guideDone.goal=true;
    liveEl.guide.classList.remove("is-hidden");   // 操作ガイドは走っている間も出したままにする
    liveEl.guide.querySelectorAll("li").forEach(li=>li.classList.toggle("done",!!guideDone[li.dataset.g]));
    const pn=document.getElementById("liveGuidePrize");
    if(pn)pn.hidden=!(prizesShown()&&annTplNow()==="board");   // 景品があるのに発表が「なし」なら、景品が出ないことを知らせる
  }
  stageWrap.classList.toggle("cursor-hide",st==="running"&&Date.now()-liveLastTouch>2500);
}
function liveStartAction(){
  const st0=liveState();
  // 組分けつきの本番: ゴール後のキーは、発表を見せる3秒のあとだけ「次へ」になる(押しすぎで飛ばさない)
  if(st0==="ended"){if(hs&&!hs.rec[hs.idx])liveTick();else if(hs&&nextLabel()&&Date.now()-liveEndedAt>3000)liveNextAction();return;}
  if(st0==="paused"){livePauseToggle();return;}
  if(st0!=="idle")return;
  annCtx();   // 発表の効果音のため、この操作の中で音を使えるようにしておく
  if(Lineup.skip()){liveLastTouch=Date.now();liveTick();return;}   // 出走表の登場の途中なら、まず一覧まで進める
  Lineup.hide();
  liveLastTouch=0;liveFresh=false;guideDone.start=true;liveLastStartAt=Date.now();
  togglePlay();
  setTimeout(liveTick,50);
}
/* 一時停止/再開。走っている間だけ止められる(ゴール後・待機中は何もしない)。本番もリハーサルも同じ */
/* 欠席者の除外(レースの前)。名前を押すと除外(もう一度押すと取り消し)。決めた人は、このレースを走らない。
   間違えて除外しないよう、決めたあとに「次の人を除外します」と確かめる。何も選ばずに閉じれば、全員が走る。
   景品ごとにレースでは、次の景品のレースにも出ない(その人を除いた顔ぶれで続く) */
let absDraft=new Set();
function absNeed(){return hs&&hs.mode==="prize"?hs.prizes[hs.idx].w+1:2;}   // 残ってほしい最低人数(景品ごとにレースは、当選人数より多く)
function absStage(){return hs.races[hs.idx];}
function absShow(confirmView){
  document.getElementById("liveAbsMain").hidden=!!confirmView;
  document.getElementById("liveAbsConfirm").hidden=!confirmView;
}
function absClose(){document.getElementById("liveAbs").hidden=true;absShow(false);}
function absChanged(){const r=absStage(),cur=new Set(r.abs||[]);return absDraft.size!==cur.size||[...absDraft].some(id=>!cur.has(id));}
function absRender(){
  const r=absStage(),all=r.all||r.members;
  const box=document.getElementById("liveAbsList");
  box.textContent="";
  box.style.setProperty("--abs-label",JSON.stringify(L("除外","Out")));
  all.forEach(m=>{
    const b=document.createElement("button");b.type="button";b.className="live-abs-item"+(absDraft.has(m.id)?" is-abs":"");
    b.textContent=m.name;
    b.addEventListener("click",()=>{if(absDraft.has(m.id))absDraft.delete(m.id);else absDraft.add(m.id);absRender();});
    box.appendChild(b);
  });
  const remain=all.length-absDraft.size,need=absNeed(),ok=remain>=need,ch=absChanged();
  const msg=document.getElementById("liveAbsMsg");
  msg.textContent=ok?L("走る人: "+remain+"人（全員で"+all.length+"人）","Running: "+remain+" of "+all.length):L("残る人が少なすぎます（"+need+"人以上にしてください）","Too few people left (keep at least "+need+")");
  msg.classList.toggle("is-warn",!ok);
  const ap=document.getElementById("liveAbsApply");
  ap.disabled=!ok||!ch;
  ap.textContent=absDraft.size?L("除外する（"+absDraft.size+"人）","Exclude ("+absDraft.size+")"):L("全員を走らせる","Let everyone run");
}
document.getElementById("liveAbsent").addEventListener("click",ev=>{
  ev.stopPropagation();
  if(!hs||liveState()!=="idle")return;
  absDraft=new Set(absStage().abs||[]);absShow(false);absRender();document.getElementById("liveAbs").hidden=false;
});
document.getElementById("liveAbsCancel").addEventListener("click",ev=>{ev.stopPropagation();absClose();});
function absCommit(){
  const r=absStage(),all=r.all||r.members;
  if(all.length-absDraft.size<absNeed())return;
  r.all=all;r.abs=all.filter(m=>absDraft.has(m.id)).map(m=>m.id);
  r.members=all.filter(m=>!absDraft.has(m.id));
  absClose();
  loadStage(hs.idx);   // 残った人で、このレースを組み直す(順位の抽選も新しくなる)
  liveSaveKey="";saveLiveProgress();   // 除外は、レースを始める前でも必ず保存する(再読み込みしても消えないように)
}
document.getElementById("liveAbsApply").addEventListener("click",ev=>{
  ev.stopPropagation();
  if(!absDraft.size){absCommit();return;}   // 全員を走らせる(除外を取り消す)ときは、確かめなくてよい
  const all=absStage().all||absStage().members,names=all.filter(m=>absDraft.has(m.id)).map(m=>m.name);
  document.getElementById("liveAbsAsk").textContent=L("次の"+names.length+"人を、このレースから除外します","Exclude these "+names.length+" from this race");
  const shown=names.slice(0,14).join(L("、",", "))+(names.length>14?L("　ほか"+(names.length-14)+"人","  and "+(names.length-14)+" more"):"");
  document.getElementById("liveAbsNames").textContent=shown;
  absShow(true);
});
document.getElementById("liveAbsBack").addEventListener("click",ev=>{ev.stopPropagation();absShow(false);});
document.getElementById("liveAbsYes").addEventListener("click",ev=>{ev.stopPropagation();absCommit();});
let livePausedAt=0;
function livePauseToggle(){
  const st=liveState();
  if(st==="running"){
    if(Date.now()-liveLastStartAt<1200)return;   // クリッカーの押しすぎで、走り出してすぐ止まらないように
    togglePlay();livePausedAt=Date.now();guideDone.pause=true;
  }else if(st==="paused"){
    togglePlay();liveLastTouch=0;
  }else return;
  setTimeout(liveTick,50);
}
let liveLastStartAt=0;
/* リハーサルだけ: ゴールまで飛ばして、結果の発表・次へ進む流れを早く確かめる */
function liveSkipAction(){
  if(!liveMode||!rehearsal)return;
  const st=liveState();
  if(st!=="running"&&st!=="paused")return;
  guideDone.start=true;
  if(toolMode==="real"){
    if(!real3dReady)return;
    const m=Real3D.audioMarks&&Real3D.audioMarks();
    // 1着の入線の3秒前から続きを再生する(入線の時刻が分からないときは、いままでどおり最後へ)
    if(m&&m.firstGoal!=null){
      Real3D.seekFrame(Math.max(0,Math.floor((m.firstGoal-3)*Real3D.FPS)));
      Real3D.play();   // シークは一時停止するので、続きを再生する
    }else Real3D.seekFrame(Real3D.state().totalFrames);
  }else if(race){
    const t1=Math.min(...race.horses.map(h=>h.finishT));
    seekTo(Number.isFinite(t1)?Math.max(race.t0,t1-3):race.endT);paused=false;
  }
  liveLastTouch=Date.now();
  setTimeout(liveTick,50);
}
function liveRestartAction(){
  if(!liveMode||!rehearsal)return;
  const st=liveState();
  if(st==="running"||st==="loading"){return;}
  liveEl.restartConfirm.hidden=false;liveEl.restartYes.focus();
}
function doRestartRehearsal(){
  liveEl.restartConfirm.hidden=true;
  const demo=demoActive;
  stopAnnounce();
  exitLive({restart:true});
  enterLive(demo,true);
}
/* 「やり直す」を出す場面。ゴール後(結果を見たあと)と、組分けのない1レースの待機中(前回の抽選の結果が残っているとき)。
   組分け・景品の連続抽選の待機中は、まだ誰にも結果を見せていないのでやり直しても同じこと → 出さない */
function redrawAvailable(st){return st==="ended"||(st==="idle"&&!hs);}
function liveRedrawAction(){
  const st=liveState();
  if(!redrawAvailable(st))return;
  // 走り出したあと(見せた結果がある)なら確認する。全画面中でも出るよう、ブラウザの confirm は使わない
  if(st==="ended"){liveEl.confirm.hidden=false;liveEl.yes.focus();return;}
  doLiveRedraw();
}
function doLiveRedraw(){
  liveEl.confirm.hidden=true;guideDone.redraw=true;stopAnnounce();
  redrawNow();
  liveLastTouch=Date.now();
  liveTick();
}
liveEl.replay.addEventListener("click",ev=>{ev.stopPropagation();liveReplayAction();});
liveEl.next.addEventListener("click",ev=>{ev.stopPropagation();liveNextAction();});
liveEl.start.addEventListener("click",ev=>{ev.stopPropagation();liveStartAction();liveEl.start.blur();});
liveEl.again.addEventListener("click",ev=>{ev.stopPropagation();if(liveState()==="ended"){liveLastTouch=0;togglePlay();setTimeout(liveTick,50);}liveEl.again.blur();});
liveEl.redraw.addEventListener("click",ev=>{ev.stopPropagation();liveRedrawAction();});
liveEl.exit.addEventListener("click",ev=>{ev.stopPropagation();exitLive();});
liveEl.pause.addEventListener("click",ev=>{ev.stopPropagation();livePauseToggle();liveEl.pause.blur();});
liveEl.skip.addEventListener("click",ev=>{ev.stopPropagation();liveSkipAction();liveEl.skip.blur();});
liveEl.restart.addEventListener("click",ev=>{ev.stopPropagation();liveRestartAction();});
liveEl.restartYes.addEventListener("click",ev=>{ev.stopPropagation();doRestartRehearsal();});
liveEl.restartNo.addEventListener("click",ev=>{ev.stopPropagation();liveEl.restartConfirm.hidden=true;});
liveEl.yes.addEventListener("click",ev=>{ev.stopPropagation();doLiveRedraw();});
liveEl.no.addEventListener("click",ev=>{ev.stopPropagation();liveEl.confirm.hidden=true;});
liveEl.ui.addEventListener("pointermove",()=>{if(liveMode)liveLastTouch=Date.now();});
liveEl.ui.addEventListener("click",()=>{if(liveMode)liveTap();});
// 「再生・保存」の「イベントモード」ボタン: 左の「イベント」パネルを開く(準備チェック・本番・体験版はそこ)
document.getElementById("eventOpenBtn").addEventListener("click",()=>{
  document.getElementById("stepBtn_event").click();
  document.getElementById("umaraceSide").scrollIntoView({block:"nearest"});
});
document.getElementById("eventStartBtn").addEventListener("click",startLiveChecked);

document.getElementById("rehSound").addEventListener("click",soundTest);
document.getElementById("eventPassMore").addEventListener("click",ev=>{
  ev.preventDefault();
  if(window.GRSPlan)GRSPlan.openUpgrade(["event_mode"],{from:"event_panel",allowStrip:false});
});
// ブラウザの全画面から Esc などで抜けたら、本番も終わらせる
function onFsChange(){
  if(liveFsElement()){liveFsEntered=true;return;}
  if(liveMode&&liveFsEntered)exitLive();
}
document.addEventListener("fullscreenchange",onFsChange);
document.addEventListener("webkitfullscreenchange",onFsChange);
document.addEventListener("visibilitychange",()=>{if(liveMode&&document.visibilityState==="visible"&&!liveWake)liveLockScreen();});
// 本番中のキー。リモコン(PageDown・→)・Space・Enter でスタート。ゴール後・走行中は何もしない
document.addEventListener("keydown",ev=>{
  if(!liveMode)return;
  const k=ev.key;
  const startKeys=k===" "||k==="Enter"||k==="ArrowRight"||k==="PageDown";
  if(!document.getElementById("liveAbs").hidden){
    if(k==="Escape"){ev.preventDefault();ev.stopImmediatePropagation();if(!document.getElementById("liveAbsConfirm").hidden)absShow(false);else absClose();}
    else if(startKeys||k==="r"||k==="R"||k==="s"||k==="S"||k==="p"||k==="P"){ev.preventDefault();ev.stopImmediatePropagation();}   // 開いている間は、レースを動かさない
    return;
  }
  if(!liveEl.restartConfirm.hidden){
    if(k==="Escape"){ev.preventDefault();ev.stopImmediatePropagation();liveEl.restartConfirm.hidden=true;}
    else if(k==="Enter"){ev.preventDefault();ev.stopImmediatePropagation();doRestartRehearsal();}
    return;
  }
  if(!liveEl.confirm.hidden){
    if(k==="Escape"){ev.preventDefault();ev.stopImmediatePropagation();liveEl.confirm.hidden=true;}
    else if(k==="Enter"){ev.preventDefault();ev.stopImmediatePropagation();doLiveRedraw();}
    return;
  }
  if((k==="R")&&ev.shiftKey){ev.preventDefault();ev.stopImmediatePropagation();liveRestartAction();}
  else if((k==="s"||k==="S")&&!ev.shiftKey&&rehearsal){ev.preventDefault();ev.stopImmediatePropagation();liveSkipAction();}
  else if(k==="p"||k==="P"){ev.preventDefault();ev.stopImmediatePropagation();if(!ev.repeat)livePauseToggle();}
  else if(startKeys){ev.preventDefault();ev.stopImmediatePropagation();if(!ev.repeat){if(liveState()==="running")livePauseToggle();else liveStartAction();}}
  else if(k==="r"||k==="R"){ev.preventDefault();ev.stopImmediatePropagation();liveRedrawAction();}
  else if(k==="Escape"){ev.preventDefault();ev.stopImmediatePropagation();exitLive();}
},true);

/* ================= 動画の書き出し(shared/video-export.js) =================
   以前はキャンバスを captureStream で実時間に録画していたため、端末が重いと
   コマ落ちがそのまま動画に残り、形式も WebM だけだった。
   いまはバーチャートレースと同じく「時刻を1コマずつ進めて描く → WebCodecs で
   エンコード」する。実時間に追われないので、遅い端末でもカクつかない。
   - 競馬風(2D): レースの乱数は buildRace() の時点で決まっているので、
     頭から固定の刻みで進めれば同じ展開になる。最後に結果掲示板を2.5秒映す(以前の録画と同じ)。
   - リアル競馬風(3D): real3d.js はフレーム番号で絵が決まるので、renderAtFrame(f) で任意のコマを描ける。
   透かしはツール自身のもの(競馬風=流れる文字、リアル=ロゴ)を使い、有無は書き出し画面の選択に従う。 */
(function setupVideoExport(){
  const EXPORT_FPS=30;
  const BOARD_HOLD_SEC=CLASSIC_BOARD_HOLD;
  const btn=document.getElementById("exportVideoBtn");
  const isReal=()=>toolMode==="real";
  let saved=null;

  function resetClassic(R){
    R.t=R.t0;R.vt=0;R.goalOrder=[];R.slowmo=1;R.done=false;R.doneAt=null;R.cam=null;
    for(const h of R.horses){h.pos=0;h.v=0;delete h.goalTime;}
  }
  /* 競馬風のレースを用意して、頭から最後まで走らせたときの実時間[秒]を返す。
     設定が変わっていれば今の設定で組み直す(プレビューした直後なら同じレース)。
     測るためにいったん走らせるので、終わったら元の再生位置に戻す */
  function prepareClassic(){
    commitDraw();   // 結果を決める前に書き出したときも、ここで抽選して固定する
    if(!race||classicDirty){
      race=buildRace();classicDirty=false;paused=true; // 組んだだけでは走らせない
      timeline.disabled=false;updateStartBtn();
    }
    const R=race;
    if(R.exportSec==null)measureClassic(R);
    return R.exportSec;
  }
  function ensureReal(){
    commitDraw();
    const s=Real3D.state();
    if(!s.ready||realDirty)applyRealRace();
    return Real3D.state();
  }

  const adapter={
    /* 有料化後、書き出しボタンを押したときに使われている有料機能を申告する(shared/export-plan.js の gate) */
    getPaidFeatures(){
      const used=[];
      if(fanfareId())used.push("derby_fanfare");
      if(sfxOn()&&soundVolume()>0&&sfxVolume()>0)used.push("derby_sound");
      if(bgmPaid()&&soundVolume()>0&&bgmVolume()>0)used.push("bgm");
      // ランダムな結果の書き出しはイベントパスだけ(7日・月額・年額では使えない)。標準に戻す選択肢は出ない
      if(isRandomOrder())used.push("random_export");
      return used;
    },
    /* 「有料機能を外して書き出す」を選んだとき、ファンファーレはカウントダウンに戻し、歓声・蹄の音は切る */
    stripPaidFeatures(locked){
      if(locked.includes("derby_fanfare")){
        const cd=document.getElementById("countdown"); cd.value="on"; cd.dispatchEvent(new Event("change",{bubbles:true}));
      }
      if(locked.includes("derby_sound")){
        const sfx=document.getElementById("sfx"); sfx.value="off"; sfx.dispatchEvent(new Event("change",{bubbles:true}));
      }
      // 有料のBGMは「なし」にする(無料の曲に勝手に差し替えない)
      if(locked.includes("bgm")){
        const el=bgmSelect(); el.value="none"; el.dispatchEvent(new Event("change",{bubbles:true}));
      }
    },
    ownWatermark:true,
    isReady(){ return isReal()?real3dReady:entries.length>=2; },
    getStage(){ return isReal()?Real3D.canvas():cv; },
    getSize(){ return isReal()?Real3D.exportSize():{width:W,height:H}; },
    /* 動画に入れる音。プレビューと同じ時刻表から作る(長さだけ書き出しの尺に合わせる) */
    async getAudio(sec){
      if(!soundActive())return null;
      let m;
      if(isReal()){ensureReal();m=Real3D.audioMarks();}
      else{prepareClassic();m=race.marks;}
      if(!m)return null;
      Sound.stop();
      return Sound.mix(Object.assign({},m,{total:sec}),
        {fanfare:fanfareId(),sfx:sfxOn(),vol:soundVolume(),fanVol:fanfareVolume(),sfxVol:sfxVolume(),bgm:bgmId(),bgmVol:bgmVolume()});
    },
    getDurationMs(){
      if(isReal()){const s=ensureReal();return Math.max(0,s.totalFrames-1)/Real3D.FPS*1000;}
      return (prepareClassic()+BOARD_HOLD_SEC)*1000;
    },
    beginExport(opts){
      if(isReal()){
        const s=ensureReal();
        saved={frame:s.frame};
        Real3D.pause();
        exportActive=true;
        boardHideSent=false;
        Real3D.setView({showMark:!!opts.watermark,hideBoard:false});
        Real3D.setExportMode(true,opts.size);
        Real3D.renderAtFrame(0);
      }else{
        prepareClassic();
        saved={t:race.t};
        exportActive=true;
        paused=true;
        resetClassic(race);
        setCanvasScale(opts.size.width/W);
        exportNoMark=!opts.watermark;
        exportClockMs=0;
        wmX=null;
      }
      if(window.GRSExportCTA)GRSExportCTA.hideEnd();
      statusEl.textContent="動画を書き出しています…";
    },
    renderAt(tMs,dtMs){
      if(isReal()){Real3D.renderAtFrame(tMs/1000*Real3D.FPS);return;}
      const dt=dtMs/1000;
      exportClockMs=tMs;
      if(dt>0&&race&&!race.done)stepRace(dt);
      draw(dt);
    },
    paintFrame(g,w,h,opts){
      if(opts&&opts.preview){
        // 書き出し画面の見本: 今のコマを、選んだ透かしの有無で描いてから元に戻す
        if(isReal()){
          Real3D.setView({showMark:!!opts.watermark});
          g.drawImage(Real3D.canvas(),0,0,w,h);
          Real3D.setView(realViewConfig());
        }else{
          const keep=exportNoMark;
          exportNoMark=!opts.watermark;
          draw(0);
          g.drawImage(cv,0,0,w,h);
          exportNoMark=keep;
          draw(0);
        }
        return;
      }
      g.drawImage(isReal()?Real3D.canvas():cv,0,0,w,h);
    },
    endExport(){
      if(isReal()){
        Real3D.setExportMode(false);
        Real3D.setView(realViewConfig());
        exportActive=false;
        syncBoardHide();
        if(saved)Real3D.seekFrame(saved.frame);
        updateStartBtnReal();
      }else{
        exportActive=false;
        exportNoMark=null;
        setCanvasScale(1);
        if(saved&&race)seekTo(saved.t);
        paused=true;
        updateStartBtn();
        if(race)syncTimeline();
      }
      statusEl.textContent="書き出しが終わりました。";
      saved=null;
    }
  };

  const attach=()=>{
    if(!window.GRSVideoExport)return;
    const cfg={
      button:btn,
      adapter,
      fileBase:"kakuzuke-derby",
      scales:[0.75,1.5],   // 標準(540p)・高画質(1080p)。描画解像度ごと変える。プレビューは常に720p
      paidScales:[1.5],    // 有料化後は高画質(1080p)が有料。パスなしは標準に戻す
      fpsOptions:[EXPORT_FPS],
      previewMark:false,   // 透かしはツール自身が描く
      surveyId:"derby_v3", // 3問だけの短いアンケート
      // 音の設定。ファンファーレの種類(none=ファンファーレなし)。歓声なしは -nosfx、音量0は mute、BGMは +bgm-曲ID
      trackParams:()=>({sound:soundVolume()===0?"mute":((fanfareId()||"none")+(sfxOn()&&sfxVolume()>0?"":"-nosfx")+(bgmId()?"+bgm-"+bgmId():""))}),
      onNotReady:()=>{
        statusEl.textContent=isReal()?"3Dの読み込みが終わってから書き出してください。":"出走馬は2頭以上必要です。";
      }
    };
    GRSVideoExport.attach(cfg);
    // レースが終わったときに出す「この動画を保存」カード(shared/export-cta.js)
    if(window.GRSExportCTA){
      GRSExportCTA.init({cardHost:stageEl}).forEach(b=>GRSVideoExport.attach(Object.assign({},cfg,{button:b})));
    }
  };
  if(window.GRSVideoExport)attach();
  else document.addEventListener("DOMContentLoaded",attach,{once:true});
})();

/* 旧版の保存データを、一度だけ新しい決め方に移す。
   旧: 順位ごとの景品があると「個別に発表する人数」の欄は使われず、景品のある順位まで(最大5人)を1人ずつ発表していた。
   新: 景品タブの「1人ずつ発表する順位」(announceCount)で決まる。旧データのままだと、触っていない初期値「1」で
       1位だけの発表になってしまうので、旧の見え方になるよう値を入れ直す(新しく使い始めた人・景品なしは触らない) */
function annCountFromOldData(){
  let top=Heats.parseRankPrizes(rosterData.prizesText||"").names.length;
  const noFin=!(rosterData.heats&&rosterData.heats.k>=1);
  if(noFin)Object.keys(rosterData.heatPrizes||{}).forEach(h=>{
    let l=0;(rosterData.heatPrizes[h]||[]).forEach((n,i)=>{if(String(n||"").trim())l=i+1;});
    top=Math.max(top,l);
  });
  return top>0?Math.max(1,Math.min(5,top)):0;
}
/* 旧版の「決勝＋参加賞」を移す。旧版は決勝で景品のない順位の全員に参加賞を配っていたが、新版は決勝では順位ごとの景品だけ。
   旧と同じ人が同じものをもらえるよう、決勝の空いている順位(決勝の人数まで)に参加賞の名前を入れる。景品タブで見えて、直せる */
function fillOldFinalPartPrize(){
  const part=String(rosterData.partPrize||"").trim().slice(0,24);
  if(!part||!rosterData.heats||!(rosterData.heats.k>=1)||rosterList().length<MIN_ENTRIES)return false;
  const rk=Heats.parseRankPrizes(rosterData.prizesText||"");
  if(rk.bad||!rk.count||rk.other||!rk.names.length)return false;   // 順位ごとの景品があるときだけ(景品ごと・景品なしは旧も参加賞なし)
  const fin=Heats.check(rosterList(),planNow()).finalists;
  if(!(fin>rk.names.length)&&!rk.names.some((n,i)=>!n&&i<fin))return false;
  const lines=[];
  for(let i=0;i<Math.min(fin,Heats.MAX_RANK_PRIZES);i++){const n=rk.names[i]||part;lines.push((i+1)+"位: "+n);}
  rosterData.prizesText=lines.join("\n");
  return true;
}
(function migrateAnnounceV2(){
  if(extras.annV===2)return;
  extras.annV=2;
  if(!firstVisit){
    const n=annCountFromOldData(),el=document.getElementById("announceCount");
    if(n&&el&&[...el.options].some(o=>o.value===String(n))){el.value=String(n);el.dispatchEvent(new Event("change",{bubbles:true}));}
    if(fillOldFinalPartPrize()){saveRoster();renderPrize();renderCheck();renderEventSummary();}
  }
  saveState(true);
})();
