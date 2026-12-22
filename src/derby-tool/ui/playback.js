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

