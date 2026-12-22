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

