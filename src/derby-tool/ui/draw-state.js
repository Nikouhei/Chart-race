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
