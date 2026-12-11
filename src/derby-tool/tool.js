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
function addEntry(name){
  if(entries.length>=MAX_ENTRIES)return;
  const e={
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
    row.innerHTML=`<div class="grip" title="ドラッグで最終順位を入れ替え">⠿</div>
      <div class="rank">${i+1}</div>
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
  saveState();
}
addEntryBtn.onclick=()=>addEntry();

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
  Real3D.setCoats({colors:coatColors(),coatMode:document.getElementById("palette").value});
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
let exportNoMark=false;   // 競馬風の透かし(流れる文字)を書き出しで消すか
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
  common :["raceName","countdown","aspect","boardTitle","boardColor","boardImage","boardMargin","fanfare","fanfareVolume","sfx","sfxVolume","volume","bgmVolume"],
  classic:["duration","drama","captions","iconSize","bgm2d","theme"],
  real   :["coursePreset","handed","algo","seed","palette","showMap","showField","bgm3d"],
};
let toolMode=PAGE_MODE;   // "classic"=競馬風(2Dページ) / "real"=リアル競馬風(3Dページ)。ページで固定
/* 計測：どのモードで起きたイベントか分かるよう、全イベントに tool_mode（2d=競馬風 / 3d=リアル競馬風）を付ける。
   shared/analytics.js が送信のたびに呼ぶ。GA4 のカスタムディメンション tool_mode は登録済みなので枠は増えない */
/* theme は競馬風(2D)の見た目のテーマ(テーマ表 THEMES の id)。3Dにはテーマが無いので付けない */
window.grsDefaultParams=()=>toolMode==="real"?{tool_mode:"3d"}:{tool_mode:"2d",theme:themeNow()};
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
  if(!stateLoaded)return;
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
  if(ev.key!==SEED_STATE_KEY||!stateLoaded||!ev.newValue)return;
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
  return entries.map(e=>({name:e.name,color:e.color,img:e.img,gate:e.gate,style:e.style,coat:e.coat}));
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
      name:unusedDefault(DEFAULT_NAMES,list.map(x=>x.name),nameFor(list.length)),
      color:unusedDefault(DEFAULT_COLORS,list.map(x=>x.color),DEFAULT_COLORS[list.length]),
      img:null,gate:list.length+1,style:"auto",coat:null});
  return list;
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
    const keep=(id==="volume"||id==="fanfareVolume"||id==="bgm2d"||id==="bgm3d"||id==="bgmVolume"||id==="sfxVolume"||id==="sfx"||id==="fanfare"||id==="countdown"||id==="iconSize"||id==="theme");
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
  const n=entries.length;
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
  const horses=entries.map((e,i)=>{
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
    const rankFactor=1-(i/Math.max(1,entries.length-1)); // 1位=1 → 最下位=0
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
      if(window.GRSExportCTA)GRSExportCTA.showEnd();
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
  if(!exportNoMark){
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
  if(R&&R.done)drawResults(R);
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
   marks = { intro:出馬表の終わり, start:ゲートが開く, firstGoal:1着の入線,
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
   ゲートが開いてから1着の入線まで流す(入線で歓声に渡すようにフェードアウト)。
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
      // レース中のBGM: ゲートが開く直前にふわっと入り、1着の入線から歓声に渡すように消える
      const S=m.start, G=m.firstGoal!=null?m.firstGoal:S+10;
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
    return JSON.stringify([r(m.intro),r(m.start),r(m.firstGoal),r(m.allGoal),r(m.slowA),r(m.slowB),r(m.total),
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
  const m={intro:R.introSec,start:-R.t0,firstGoal:null,allGoal:null,slowA:null,slowB:null,total:0};
  R.seeking=true;
  while(!R.done&&sec<600){
    stepRace(dt);sec+=dt;
    if(m.slowA==null&&R.slowmo<0.999)m.slowA=sec;
    if(m.firstGoal==null&&R.goalOrder.length)m.firstGoal=sec;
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
  race=buildRace();
  measureClassic(race);   // 音の時刻表を先に作っておく
  classicDirty=false;
  paused=false;
  timeline.disabled=false;
  if(window.GRSExportCTA)GRSExportCTA.hideEnd();
  updateStartBtn();
  statusEl.textContent="レース中…設定した順位でゴールします。";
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
    statusEl.textContent=paused?"一時停止中。クリックで再開します。":"レース中…設定した順位でゴールします。";
    updateStartBtn();
  }else{
    startRace();
  }
}
startBtn.onclick=togglePlay;
cv.addEventListener("click",togglePlay);
cv.style.cursor="pointer";
// 3D側もプレビューのクリックで再生/一時停止できるようにする
document.getElementById("stage3d").addEventListener("click",togglePlay);
document.getElementById("stage3d").style.cursor="pointer";
// スペースキーでも再生/一時停止（入力欄・ボタン操作中は除外）
document.addEventListener("keydown",e=>{
  if(e.code!=="Space"||e.repeat)return;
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
  "real3d.js?v=2026112801",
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
    horses:entries.map((e,i)=>({name:e.name,color:colors[i],gate:e.gate,style:e.style})),
    coursePreset:document.getElementById("coursePreset").value,
    handed:document.getElementById("handed").value,
    // 展開はリアル競馬風だけの設定。競馬風の「展開の派手さ」とは仕組みが
    // 別物なので変換はせず、専用のセレクトの値をそのまま渡す
    algo:document.getElementById("algo").value,
    seed:+document.getElementById("seed").value|0,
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
      color:isOn("boardColor"),
      margin:isOn("boardMargin"),
    },
  };
}
/* 見せ方だけの設定。
   透かしの有無は書き出し画面だけで選ぶので、プレビューでは常に出す
   (競馬風の流れる透かしと同じ扱い)。将来「有料ユーザーのみ・都度課金」に
   するときも、ここ一箇所を見ればよい */
function realViewConfig(){
  return {
    showMap  : isOn("showMap"),
    showField: isOn("showField"),
    showMark : true,
  };
}
function applyRealRace(){
  Real3D.setView({aspect:aspectEl.value,...realViewConfig()});
  Real3D.applyConfig(buildRealInput());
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
    if(window.GRSExportCTA)GRSExportCTA.showEnd();
    statusEl.textContent="ゴール！シードを変えると展開が変わります。";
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
  if(!s.ready||realDirty||s.frame>=s.totalFrames)applyRealRace();
  timeline.disabled=false;
  if(window.GRSExportCTA)GRSExportCTA.hideEnd();
  Real3D.play();
  statusEl.textContent="レース中…設定した順位でゴールします。";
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
    if(!race||classicDirty){
      race=buildRace();classicDirty=false;paused=true; // 組んだだけでは走らせない
      timeline.disabled=false;updateStartBtn();
    }
    const R=race;
    if(R.exportSec==null)measureClassic(R);
    return R.exportSec;
  }
  function ensureReal(){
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
        Real3D.setView({showMark:!!opts.watermark});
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
        if(saved)Real3D.seekFrame(saved.frame);
        updateStartBtnReal();
      }else{
        exportActive=false;
        exportNoMark=false;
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
      surveyId:"derby_v2", // 2問だけの短いアンケート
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
