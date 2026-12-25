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
