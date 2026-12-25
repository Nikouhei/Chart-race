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
