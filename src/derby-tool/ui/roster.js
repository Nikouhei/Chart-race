/* ---- 名簿と組分け(イベントパス) ----
   名簿は 2D と 3D で共有する(別のキー grs_derby_roster_v1)。名簿があるときの本番は、組ごとに順番に走らせ、
   各組の上位を決勝へ進める。名簿が無いときは、いままでどおり出走馬で1レース。 */
function L(ja,en){return IS_I18N?en:ja;}
const ROSTER_KEY="grs_derby_roster_v1";
var prizeUI={mode:"rank",rows:[{name:"",w:1},{name:"",w:1},{name:"",w:1}]};
var prizeStage="final";   // 景品を編集しているレース("final"=決勝・1レース / "0","1"…=予選の組)
/* 組ごとの景品は「組の番号 → 景品名のリスト」だけ通す(壊れたファイルや保存データで、画面が止まらないように) */
function cleanHeatPrizes(h){
  const out={};
  if(!h||typeof h!=="object"||Array.isArray(h))return out;
  Object.keys(h).slice(0,40).forEach(k=>{
    if(!Array.isArray(h[k]))return;
    out[k]=h[k].slice(0,16).map(x=>typeof x==="string"?x.slice(0,24):"");
  });
  return out;
}
/* 組ごとの「景品のない順位の人は参加賞にする」を外した組の番号(外したものだけ true。初期は全部オン) */
function cleanPartOff(h){
  const out={};
  if(!h||typeof h!=="object"||Array.isArray(h))return out;
  Object.keys(h).slice(0,40).forEach(k=>{if(h[k]===true)out[k]=true;});
  return out;
}
let rosterData={roster:[],heats:null,prizesText:"",looks:{},heatPrizes:{},heatPartOff:{},partPrize:"",advanceLabel:""};
try{
  const r=JSON.parse(localStorage.getItem(ROSTER_KEY)||"null");
  if(r&&Array.isArray(r.roster))rosterData={roster:r.roster.filter(x=>x&&x.id&&typeof x.name==="string").slice(0,Heats.MAX_ROSTER),heats:r.heats||null,prizesText:typeof r.prizesText==="string"?r.prizesText:"",looks:r.looks&&typeof r.looks==="object"?r.looks:{},heatPrizes:cleanHeatPrizes(r.heatPrizes),heatPartOff:cleanPartOff(r.heatPartOff),partPrize:typeof r.partPrize==="string"?r.partPrize.slice(0,24):"",advanceLabel:typeof r.advanceLabel==="string"?r.advanceLabel.slice(0,24):""};
}catch(_){}
function saveRoster(){try{localStorage.setItem(ROSTER_KEY,JSON.stringify(rosterData));}catch(_){}}
function rosterList(){return rosterData.roster;}
function rosterActive(){return isEventTier()&&rosterList().length>=MIN_ENTRIES;}
/* 保存された組分けを、いまの名簿に合わせて整えて返す(足りなければ初期値) */
function planNow(){
  const r=rosterList();
  let p=rosterData.heats;
  if(!p||typeof p!=="object"){
    const d=Heats.defaultPlan(r.length);
    p={n:d.n,k:d.k,assign:Heats.autoAssign(r.map(x=>x.id),d.n)};
  }
  return{n:Math.max(1,Math.min(Heats.MAX_N,+p.n||1)),k:Math.max(0,Math.min(Heats.MAX_K,+p.k||0)),assign:p.assign&&typeof p.assign==="object"?p.assign:{}};
}
function savePlan(p){rosterData.heats=p;saveRoster();try{renderEntFromRoster();}catch(_){}}
function planText(){
  const p=planNow();
  if(p.n===1)return L("1レース","1 race");
  return L(p.n+"組"+(p.k>0?"（各組の上位"+p.k+"人が決勝）":"（決勝なし）"),p.n+" heats"+(p.k>0?" (top "+p.k+" of each go to the final)":" (no final)"));
}
function issueText(it){
  const nm=Heats.name(it.i||0);
  if(it.t==="un")return L("未割り当てが"+it.n+"人います","There are "+it.n+" unassigned people");
  if(it.t==="big")return L(nm+"組が"+it.n+"人です(最大"+Heats.MAX_HEAT+"人)。組を増やすか、移してください","Group "+nm+" has "+it.n+" (max "+Heats.MAX_HEAT+"). Add heats or move people");
  if(it.t==="small")return L(nm+"組が"+it.n+"人です(2人以上必要)",nm+" has "+it.n+" (needs at least 2)");
  return L("決勝が"+it.n+"人になります(2〜"+Heats.MAX_HEAT+"人にしてください)","The final would have "+it.n+" people (must be 2–"+Heats.MAX_HEAT+")");
}
function renderRoster(){
  if(!isEventTier())return;   // 無料・標準プランでは鍵つきの表示だけ(中身は syncEventPanel が出す)
  const q=id=>document.getElementById(id);
  if(!q("rosterBox"))return;
  const r=rosterList(),ta=q("rosterText");
  if(document.activeElement!==ta)ta.value=r.map(x=>x.name).join("\n");
  q("heatOpen").disabled=r.length<MIN_ENTRIES;q("rosterClear").disabled=!r.length;
  q("heatOpen").hidden=r.length<MIN_ENTRIES;
  q("heatOpen").classList.toggle("btn-attn",r.length>=MIN_ENTRIES&&!Heats.check(r,planNow()).ok);
  let t;
  if(r.length<MIN_ENTRIES)t=L("名簿がないときは、出走馬（"+entries.length+"頭）で走ります。","With no roster, the race uses your horses ("+entries.length+").");
  else{
    const ck=Heats.check(r,planNow());
    t=L("名簿 "+r.length+"人 → ","Roster: "+r.length+" people → ")+planText()+(ck.ok?"":L("　⚠ 組分けを確認してください","  ⚠ Check the heat split"));
  }
  q("rosterSummary").textContent=t;
  rosterLive();renderEventSummary();
  try{renderEntFromRoster();}catch(_){}
}
function loadRoster(auto){
  const q=id=>document.getElementById(id);
  const res=Heats.parseRoster(q("rosterText").value);
  if(res.list.length<MIN_ENTRIES){
    if(!auto)q("rosterSummary").textContent=L("名簿は2人以上必要です。1行に1人ずつ入れてください。","A roster needs at least 2 people, one per line.");
    return;
  }
  // 同じ名前の人は前の id を引き継ぐ(名簿を直しても、組分けが消えないように)
  const old=rosterList().slice(),used=[];
  const list=res.list.map(x=>{
    const k=old.findIndex(o=>o.name===x.name&&used.indexOf(o.id)<0);
    if(k>=0){used.push(old[k].id);return{id:old[k].id,name:x.name};}
    return x;
  });
  const unchanged=list.length===old.length&&used.length===list.length;
  if(!old.length&&typeof window.grsTrack==="function")window.grsTrack("roster_loaded",{});
  rosterData.roster=list;
  if(!unchanged||!rosterData.heats){
    const d=Heats.defaultPlan(list.length),prev=rosterData.heats;
    if(prev&&prev.n>=d.n){   // 組の数を保ち、前からいる人はそのまま・新しい人は人数の少ない組へ
      const keep={},cnt=Array.from({length:prev.n},()=>0);
      list.forEach(x=>{const a=prev.assign&&prev.assign[x.id];if(Number.isInteger(a)&&a>=0&&a<prev.n){keep[x.id]=a;cnt[a]++;}});
      list.forEach(x=>{if(keep[x.id]==null){let m=0;cnt.forEach((c,i)=>{if(c<cnt[m])m=i;});keep[x.id]=m;cnt[m]++;}});
      rosterData.heats={n:prev.n,k:prev.n===1?0:prev.k,assign:keep};
    }else rosterData.heats={n:d.n,k:d.k,assign:Heats.autoAssign(list.map(x=>x.id),d.n)};
  }
  saveRoster();
  renderRoster();
  const notes=[];
  if(res.dup.length)notes.push(L("同じ名前があります: "+res.dup.join("、"),"Duplicate names: "+res.dup.join(", ")));
  if(res.truncated)notes.push(L(res.truncated+"人の名前を"+Heats.NAME_LEN+"文字に切りました",res.truncated+" name(s) cut to "+Heats.NAME_LEN+" characters"));
  if(res.over)notes.push(L(res.over+"人は上限("+Heats.MAX_ROSTER+"人)を超えたので読み込みません",res.over+" over the limit ("+Heats.MAX_ROSTER+") were skipped"));
  if(notes.length)q("rosterSummary").textContent+="　"+notes.join(" / ");
  renderCheck();renderEventSummary();rosterLive();
  try{renderPrize();}catch(_){}
}
/* 入力しているあいだの人数と重複を、その場で見せる */
function rosterLive(){
  const q=id=>document.getElementById(id);
  const el=q("rosterLive"),ta=q("rosterText");
  if(!el)return;
  const res=Heats.parseRoster(ta.value),cur=rosterList().map(x=>x.name).join("\n"),now=res.list.map(x=>x.name).join("\n");
  if(!ta.value.trim()){el.textContent="";el.className="roster-live";return;}
  let t=L("いま "+res.list.length+"人","Now "+res.list.length+(res.list.length===1?" person":" people"));
  if(res.dup.length)t+=L("　⚠ 同じ名前: "+res.dup.join("、"),"  ⚠ Duplicate names: "+res.dup.join(", "));
  if(res.list.length<MIN_ENTRIES)t+=L("　（2人以上必要です）"," (needs at least 2)");
  else t+=(now===cur)?L("　✓ 名簿に登録済み（自動で保存されます）","  ✓ Saved as the roster (automatic)"):L("　入力が終わると、自動で名簿に登録します…","  Saving automatically when you stop typing…");
  el.textContent=t;
  el.className="roster-live"+(res.dup.length?" warn":"");
}
let rosterTimer=0;
// ---- 組分けの盤面 ----
let heatSel=null;   // 選んでいる名前(タップ → 移したい組のボタン)
function openHeatDlg(){
  if(rosterList().length<MIN_ENTRIES)return;
  const q=id=>document.getElementById(id);
  const nS=q("heatN"),kS=q("heatK");
  if(!nS.options.length){
    for(let i=1;i<=Heats.MAX_N;i++)nS.add(new Option(L(i+"組",i+(i===1?" heat":" heats")),String(i)));
    kS.add(new Option(L("なし","none"),"0"));
    for(let i=1;i<=Heats.MAX_K;i++)kS.add(new Option(L(i+"人",String(i)),String(i)));
  }
  heatSel=null;q("heatDlg").hidden=false;renderHeat();
}
function closeHeatDlg(){document.getElementById("heatDlg").hidden=true;renderRoster();renderCheck();}
function heatMove(id,idx){
  const p=planNow();
  if(idx<0)delete p.assign[id];else p.assign[id]=idx;
  savePlan(p);heatSel=null;renderHeat();
}
function renderHeat(){
  const q=id=>document.getElementById(id);
  const r=rosterList(),p=planNow(),{g,un}=Heats.groups(r,p),ck=Heats.check(r,p);
  q("heatN").value=String(p.n);q("heatK").value=String(p.n>=2?p.k:0);q("heatK").disabled=p.n<2;
  const msg=q("heatMsg");
  msg.className="hint heat-msg "+(ck.ok?"ok":"warn");
  msg.textContent=ck.ok?L("✅ 組分けは完了です"+(ck.finalists?"（決勝 "+ck.finalists+"人）":""),"✅ Heat split is ready"+(ck.finalists?" (final: "+ck.finalists+")":""))
                       :"⚠ "+ck.issues.map(issueText).join(" / ");
  const board=q("heatBoard");board.textContent="";
  const cols=[{idx:-1,title:L("未割り当て","Unassigned"),list:un}].concat(g.map((l,i)=>({idx:i,title:L(Heats.name(i)+"組","Group "+Heats.name(i)),list:l})));
  cols.forEach(c=>{
    const col=document.createElement("div");col.className="heat-col"+(c.idx<0?" tray":"");
    const hd=document.createElement("div");hd.className="heat-h";
    const over=c.idx>=0&&c.list.length>Heats.MAX_HEAT;
    hd.innerHTML="<b></b><span></span>";
    hd.firstChild.textContent=c.title;
    hd.lastChild.textContent=L(c.list.length+"人",String(c.list.length));
    if(over)hd.lastChild.className="over";
    col.appendChild(hd);
    if(heatSel){
      const cur=p.assign[heatSel];const here=(Number.isInteger(cur)&&cur>=0&&cur<p.n?cur:-1)===c.idx;
      if(!here){
        const b=document.createElement("button");b.type="button";b.className="btn heat-here";
        b.textContent=c.idx<0?L("未割り当てに戻す","Unassign"):L("ここへ入れる","Move here");
        b.addEventListener("click",()=>heatMove(heatSel,c.idx));
        col.appendChild(b);
      }
    }
    const chips=document.createElement("div");chips.className="heat-chips";
    c.list.forEach(m=>{
      const chip=document.createElement("button");chip.type="button";chip.className="heat-chip"+(heatSel===m.id?" sel":"");
      chip.textContent=m.name;chip.draggable=true;
      chip.addEventListener("click",()=>{heatSel=heatSel===m.id?null:m.id;renderHeat();});
      chip.addEventListener("dragstart",ev=>{ev.dataTransfer.setData("text/plain",m.id);ev.dataTransfer.effectAllowed="move";});
      chips.appendChild(chip);
    });
    col.appendChild(chips);
    col.addEventListener("dragover",ev=>{ev.preventDefault();col.classList.add("drop");});
    col.addEventListener("dragleave",()=>col.classList.remove("drop"));
    col.addEventListener("drop",ev=>{ev.preventDefault();col.classList.remove("drop");const id=ev.dataTransfer.getData("text/plain");if(id&&r.some(x=>x.id===id))heatMove(id,c.idx);});
    board.appendChild(col);
  });
}
document.getElementById("rosterText").addEventListener("input",()=>{rosterUndoClear();rosterLive();clearTimeout(rosterTimer);rosterTimer=setTimeout(()=>{loadRoster(true);rosterLive();},700);});
document.getElementById("rosterText").addEventListener("change",()=>loadRoster(true));   // 入力欄を離れたら、そのまま反映する(押し忘れ防止)
/* 名簿を置き換える操作(出走馬の名前・例・クリア)の直前の状態を1つだけ覚えておき、「元に戻す」で戻せるようにする */
let rosterUndo=null;
function rosterUndoSave(nextText){
  const box=document.getElementById("rosterText");
  if(!box.value.trim()||box.value===nextText)return;   // 空のとき・同じ中身のときは、覚えない
  rosterUndo={text:box.value,roster:JSON.parse(JSON.stringify(rosterData.roster)),heats:rosterData.heats?JSON.parse(JSON.stringify(rosterData.heats)):null};
  document.getElementById("rosterUndo").hidden=false;
}
function rosterUndoClear(){rosterUndo=null;document.getElementById("rosterUndo").hidden=true;}
document.getElementById("rosterUndo").addEventListener("click",()=>{
  if(!rosterUndo)return;
  const u=rosterUndo;
  document.getElementById("rosterText").value=u.text;
  rosterData.roster=u.roster;rosterData.heats=u.heats;saveRoster();
  rosterUndoClear();
  renderRoster();renderCheck();renderEventSummary();rosterLive();
  try{renderEntFromRoster();}catch(_){}
});
document.getElementById("rosterFromEntries").addEventListener("click",()=>{
  const t=entries.map(e=>e.name).join("\n");
  rosterUndoSave(t);
  document.getElementById("rosterText").value=t;loadRoster(true);rosterLive();
});
document.getElementById("rosterSample").addEventListener("click",()=>{
  const names=IS_I18N?["Alex","Sam","Jordan","Taylor","Morgan","Casey","Riley","Jamie","Avery","Quinn","Drew","Blake"]:["田中","鈴木","佐藤","高橋","伊藤","渡辺","山本","中村","小林","加藤","吉田","山田"];
  rosterUndoSave(names.join("\n"));
  document.getElementById("rosterText").value=names.join("\n");loadRoster(true);rosterLive();
});
document.getElementById("heatOpen").addEventListener("click",openHeatDlg);
document.getElementById("heatClose").addEventListener("click",closeHeatDlg);
document.getElementById("rosterClear").addEventListener("click",()=>{
  if(!confirm("名簿と組分けを消します。よろしいですか？"))return;
  rosterUndoSave("");
  rosterData.roster=[];rosterData.heats=null;saveRoster();document.getElementById("rosterText").value="";renderRoster();renderCheck();renderEventSummary();rosterLive();
});
document.getElementById("heatN").addEventListener("change",ev=>{
  const p=planNow(),n=+ev.target.value;
  Object.keys(p.assign).forEach(id=>{if(p.assign[id]>=n)delete p.assign[id];});   // なくなる組の人は未割り当てへ
  p.n=n;if(n===1)p.k=0;else if(!p.k)p.k=Math.min(2,Math.floor(Heats.MAX_HEAT/n));
  savePlan(p);renderHeat();
});
document.getElementById("heatK").addEventListener("change",ev=>{const p=planNow();p.k=+ev.target.value;savePlan(p);renderHeat();});
document.getElementById("heatRandom").addEventListener("click",()=>{const p=planNow();p.assign=Heats.autoAssign(rosterList().map(x=>x.id),p.n);savePlan(p);heatSel=null;renderHeat();});
document.getElementById("heatClear").addEventListener("click",()=>{const p=planNow();p.assign={};savePlan(p);heatSel=null;renderHeat();});
document.addEventListener("keydown",ev=>{
  if(ev.key==="Escape"&&!document.getElementById("heatDlg").hidden){ev.preventDefault();closeHeatDlg();}
});
/* ---- 組分けつきの本番: 組ごとに走らせ、各組の上位を決勝へ ---- */
let hs=null,liveEndedAt=0;
function makeHeatRun(roster,plan){
  const{g}=Heats.groups(roster,plan);
  return{roster,plan:{n:plan.n,k:plan.n>=2?plan.k:0},races:g.map(m=>({kind:"heat",members:m})),idx:0,rec:[],finalMade:false};
}
function stageTitle(i){
  if(!hs)return "";
  if(hs.mode==="prize"){const pz=hs.prizes[i],t=(i+1)+"/"+hs.prizes.length+": "+pz.name;return L("景品 "+t,"Prize "+t);}
  const r=hs.races[i];
  if(r.kind==="final")return L("決勝","Final");
  if(hs.plan.n===1)return "";
  const nm=Heats.name(i),pos=" ("+(i+1)+"/"+hs.plan.n+")";
  return hs.plan.k>0?L("予選 "+nm+"組"+pos,"Heat "+nm+pos):L(nm+"組"+pos,"Group "+nm+pos);
}
function nextLabel(){
  if(!hs)return "";
  if(hs.mode==="prize"){   // 当選者を除いて2人以上残るときだけ次の景品へ
    return hs.idx<hs.prizes.length-1&&prizeNextMembers().length>=2?stageTitle(hs.idx+1):"";
  }
  if(hs.idx<hs.races.length-1)return stageTitle(hs.idx+1);
  if(!hs.finalMade&&hs.plan.k>0&&hs.plan.n>=2&&hs.idx===hs.plan.n-1)return L("決勝","Final");
  return "";
}
function resetStage(){
  realDirty=true;classicDirty=true;
  render();
  if(toolMode==="real"){if(real3dReady){Real3D.pause();applyRealRace();}}
  else{race=null;paused=false;}
  if(window.GRSExportCTA)GRSExportCTA.hideEnd();
}
/* 名前が同じ人は、出走馬タブで決めた見た目(色・画像・脚質・毛色)を使う。いまの出走馬 → 名簿から読み込んだときに覚えた見た目 → 自動 の順 */
function lookOf(name){
  if(demoActive)return null;
  const cur=((liveBackup&&liveBackup.entries)||entries).find(e=>e.name===name);
  if(cur)return cur;
  return (rosterData.looks&&rosterData.looks[name])||null;
}
function stageEntries(i){
  return hs.races[i].members.map((r,j)=>{
    const lk=lookOf(r.name)||{};
    return{id:r.id,name:r.name,color:lk.color||DEFAULT_COLORS[j%DEFAULT_COLORS.length],img:typeof lk.img==="string"?lk.img:null,gate:j+1,style:lk.style||"auto",coat:lk.coat||null};
  });
}
/* いまの出走馬の見た目を、名前をキーにして覚える(別の組を読み込んでも消えない) */
function rememberLooks(list){
  if(!rosterData.looks||typeof rosterData.looks!=="object")rosterData.looks={};
  list.forEach(e=>{
    if(!e.name)return;
    rosterData.looks[e.name]={color:e.color,style:e.style,coat:e.coat,img:(typeof e.img==="string"&&e.img.length<40000)?e.img:null};
  });
  const keys=Object.keys(rosterData.looks);
  if(keys.length>Heats.MAX_ROSTER)keys.slice(0,keys.length-Heats.MAX_ROSTER).forEach(k=>delete rosterData.looks[k]);
  if(JSON.stringify(rosterData.looks).length>300000)Object.keys(rosterData.looks).forEach(k=>{rosterData.looks[k].img=null;});
}
function loadGroupToEntries(members,label){
  if(!members.length||members.length>MAX_ENTRIES)return;
  if(!confirm(L("いまの出走馬を、"+label+"の"+members.length+"人に置き換えます。よろしいですか？\n（いまの出走馬の見た目は、名前ごとに覚えておきます）","Replace the current horses with "+label+" ("+members.length+" people)?\n(The current horses' looks are remembered by name.)")))return;
  rememberLooks(entries);saveRoster();
  entries=members.map((m,j)=>{
    const lk=(rosterData.looks&&rosterData.looks[m.name])||{};
    return{id:newEntryId(),name:m.name,color:lk.color||DEFAULT_COLORS[j%DEFAULT_COLORS.length],img:typeof lk.img==="string"?lk.img:null,gate:j+1,style:lk.style||"auto",coat:lk.coat||null};
  });
  render();
  if(typeof window.grsTrack==="function")window.grsTrack("roster_to_entries",{});
  const st=document.getElementById("status");if(st)st.textContent=L(label+"の"+members.length+"人を出走馬に読み込みました。色や画像を決めると、本番で同じ名前の人に使われます。",label+": loaded "+members.length+" people as horses. Looks you set are used for the same names in the live event.");
}
/* 出走馬タブの「名簿から出走馬を作る」 */
function renderEntFromRoster(){
  const box=document.getElementById("entFromRoster");
  if(!box)return;
  const q=id=>document.getElementById(id);
  const ev=isEventTier();
  box.hidden=!ev;   // イベントパス以外には出さない(案内はイベントパネル側にある)
  if(!ev)return;
  box.classList.remove("is-locked");
  box.querySelector(".lock-chip").hidden=true;
  const hint=q("entFromRosterHint"),btns=q("entFromRosterBtns");
  btns.textContent="";
  setTimeout(()=>{hint.hidden=!hint.textContent;},0);
  const add=(text,fn,dis)=>{const b=document.createElement("button");b.type="button";b.className="btn btn-sm";b.textContent=text;b.disabled=!!dis||!ev;b.addEventListener("click",fn);btns.appendChild(b);};
  if(!ev){hint.textContent=L("イベントモードの参加者を、このリストに入れられます。","Put your Event Mode people into this list.");return;}
  if(!rosterActive()){
    hint.textContent=L("イベントモードで参加者を入れると、ここから入れられます。","Add people in Event Mode, then put them into this list from here.");
    add(L("参加者を入れる","Add people"),()=>setupOpen(1));
    return;
  }
  const r=rosterList(),p=planNow(),gr=Heats.groups(r,p);
  hint.textContent="";
  if(p.n>=2){
    gr.g.forEach((m,i)=>{
      const nm=Heats.name(i),lab=L(nm+"組","Group "+nm);
      add(L("＋ "+lab+"（"+m.length+"人）","+ "+lab+" ("+m.length+")"),()=>loadGroupToEntries(m,lab),!m.length||m.length>MAX_ENTRIES);
    });
  }
  if(r.length<=MAX_ENTRIES)add(L("＋ 全員（"+r.length+"人）","+ Everyone ("+r.length+")"),()=>loadGroupToEntries(r,L("全員","everyone")));
  else if(p.n<2){
    hint.textContent+=L("　"+(MAX_ENTRIES+1)+"人以上は、組に分けると入れられます。"," Over "+MAX_ENTRIES+": split into heats first.");
    add(L("組分けする","Make heats"),()=>openHeatDlg());
  }
}
function loadStage(i){
  hs.idx=i;hs.rec[i]=null;
  entries=stageEntries(i);
  demoDraw=null;drawNote="";liveFresh=true;
  stopAnnounce();
  resetStage();
  syncLiveBadge();liveTick();
}
/* 景品ごとにレース: 次の景品のレースに出る人。当選者は出ない(欠席者は、そのレースの前に外してあるので、ここには入らない) */
function prizeNextMembers(){
  const rec=hs.rec[hs.idx],mem=hs.races[hs.idx].members;
  if(!rec)return mem.slice(hs.prizes[hs.idx].w);
  const win=rec.slice(0,hs.prizes[hs.idx].w);
  return mem.filter(m=>!win.includes(m.id));
}
function liveNextAction(){
  if(!hs||liveState()!=="ended")return;
  if(!hs.rec[hs.idx])liveTick();   // ゴール直後(次の見回りの前)でも、このレースの結果を記録してから進む
  if(!nextLabel())return;
  if(hs.mode==="prize"){   // 当選者を除いた参加者で、次の景品のレース
    hs.races[hs.idx+1]={kind:"prize",members:prizeNextMembers()};
  }else if(hs.idx===hs.races.length-1){   // 最後の予選が終わった → 決勝を作る
    const adv=Heats.advancers(hs.roster,hs.plan,hs.rec);
    hs.races.push({kind:"final",members:adv});hs.finalMade=true;
  }
  loadStage(hs.idx+1);
}
function syncLiveBadge(){
  const reh=rehearsal,demo=demoActive;
  const stage=stageTitle(hs?hs.idx:0);
  const note=reh?_t(demo?"サンプルの名前・結果は保存されません":"結果は本番とは別に保存されます"):(demo?_t("体験版（サンプルの名前）"):"");
  const rest=[note,stage].filter(Boolean).join(" ・ ");
  liveEl.badge.textContent="";
  liveEl.badge.classList.toggle("is-reh",!!reh);
  if(reh){const tg=document.createElement("span");tg.className="reh-tag";tg.textContent="🎬 "+_t("リハーサル");liveEl.badge.appendChild(tg);}
  if(rest)liveEl.badge.appendChild(document.createTextNode(rest));
  liveEl.badge.hidden=!liveEl.badge.childNodes.length;
  document.getElementById("annStage").textContent=stage;
}
function makeDemoRoster(n){
  return Array.from({length:n},(_,i)=>({id:"d"+(i+1),name:IS_I18N?"Sample "+(i+1):"サンプル"+(i+1)}));
}
