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
