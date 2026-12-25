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
  "real3d-sim.js?v=2026122501",   // レース計算(画面に依存しない)。real3d.js より先に読む
  "real3d.js?v=2026122501",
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

