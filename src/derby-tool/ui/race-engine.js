/* ================= レースエンジン(画面とのつなぎ) =================
   計算は race/sim.js の RaceSim。ここでは設定の読み取り・画像・ゴール時の画面の更新だけを行う */
const BASE_SPEED=RaceSim.BASE_SPEED;   // 描画でも使う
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
  /* スタート前: 出走前シーン(ファンファーレ＋出馬表) → カウントダウン(3秒) → スタート。
     t<0 がスタート前。cd=カウントダウンの秒数、introSec=出走前シーンの秒数 */
  const cd=cfg.countdown?3:0;
  const introSec=introSecFor();
  const R=RaceSim.create({
    ranked:currentOrder(),   // 着順に並べた出走馬(ランダムなら抽選の結果)
    duration:cfg.duration,drama:cfg.drama,width:W,preRoll:cd+introSec,
  });
  COURSE=R.course;
  for(const h of R.horses){
    const imgCache={ok:false,el:null};
    if(h.img){const im=new Image();im.onload=()=>imgCache.ok=true;im.src=h.img;imgCache.el=im;}
    h.imgCache=imgCache;
  }
  return Object.assign(R,{cd,introSec,introCard:null,
    captions:cfg.captions,
    iconScale:(cfg.iconSize||100)/100,
    name:cfg.name,
    board:cfg.board});
}

/* 同じレースをスタート前に戻す(シーク・尺の計測) */
function resetRace(R){
  RaceSim.reset(R);
  R.doneAt=null;R.cam=null;
}

function stepRace(dt){
  const R=race;
  if(!RaceSim.step(R,dt))return;
  // ここから、全馬がゴールした瞬間の画面の更新
  R.doneAt=clockNow();
  if(!R.seeking&&!exportActive){
    updateStartBtn();
    if(window.GRSExportCTA&&!liveMode)GRSExportCTA.showEnd();   // 本番中は書き出しの案内を出さない
    statusEl.textContent="ゴール！もう一度走らせると展開が変わります。";
  }
}
