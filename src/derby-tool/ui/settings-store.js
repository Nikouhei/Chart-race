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

