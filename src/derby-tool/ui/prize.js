/* ---- 景品リスト(連続抽選)・結果記録・ゴールのリプレイ ---- */
function prizeList(){return Heats.parsePrizes(rosterData.prizesText||"");}
function prizePool(){
  return rosterActive()?rosterList().map(r=>({id:r.id,name:r.name})):entries.map(e=>({id:e.id,name:e.name}));
}
function heatsActive(){return rosterActive()&&planNow().n>=2;}
/* 景品リストの読み取り。mode: none / series(景品ごとにレース) / rank(1レースの順位で配る)。
   rank の ranks は 1位・2位…の景品名。「景品名 × 人数」でも、組分け(17人以上など)があるときは決勝の順位で上から順に配る(rank 扱い)。
   issue は、いまの参加者・組分けと合わないときの文章 */
let prizeFixHeat=-1;   // 予選の組の景品が、組の人数を超えているとき、その組の番号(-1=なし)
let prizeFixK=0;   // 景品が決勝の人数を超えているとき、「各組の上位◯人」の直し案(0=なし)
function prizeSpec(){
  prizeFixK=0;prizeFixHeat=-1;
  const text=rosterData.prizesText||"";
  const rk=Heats.parseRankPrizes(text);
  const hv=heatsActive(),pool=prizePool().length;
  const fin=hv?Heats.check(rosterList(),planNow()).finalists:0;
  const rankIssue=(ranks,fromSeries)=>{
    const n=ranks.length;
    if(n>Heats.MAX_RANK_PRIZES)return L("景品は最大"+Heats.MAX_RANK_PRIZES+"位までです","Prizes go up to rank "+Heats.MAX_RANK_PRIZES+" at most");
    if(hv&&planNow().k<1){   // 決勝がないとき、決勝の景品は使わない(予選の組ごとの景品だけ)
      return fromSeries?L("組分けがあるときの「景品ごとにレース」は、決勝で行います。決勝に進む人数（各組の上位◯人）を決めるか、「順位ごとに配る」にしてください","With heats, \"one race per prize\" is run in the final. Set how many from each heat go to the final, or switch to \"by place\"."):"";
    }
    const cap=hv?fin:pool;
    if(hv&&n>cap){   // 各組の上位の人数を増やせば足りるか調べて、直し方を出す
      let fixK=0;
      for(let k=planNow().k+1;k<=Heats.MAX_K;k++){const f=Heats.check(rosterList(),{...planNow(),k}).finalists;if(f>=n&&f<=Heats.MAX_HEAT){fixK=k;break;}}
      const base=L("景品の人数（"+n+"人）が決勝の人数（"+cap+"人）を超えています","The number of winners ("+n+") exceeds the final's size ("+cap+")");
      if(fixK){prizeFixK=fixK;return base+L("。各組の上位を"+fixK+"人にすれば足ります",". Sending the top "+fixK+" from each heat would be enough");}
      return base+L("。組の数を変えるか、景品を減らしてください（決勝は16人までです）",". Change the number of heats or reduce the prizes (the final holds up to 16)");
    }
    if(n>cap)return L("景品の人数（"+n+"人）が"+(hv?"決勝":"参加者")+"の人数（"+cap+"人）を超えています","The number of winners ("+n+") exceeds the "+(hv?"final":"people")+" count ("+cap+")");
    return "";
  };
  const hpIssue=()=>{
    if(!hv)return "";
    const g=Heats.groups(rosterList(),planNow()).g;
    for(let i=0;i<g.length;i++){const n=((rosterData.heatPrizes&&rosterData.heatPrizes[i])||[]).length;if(n>g[i].length){prizeFixHeat=i;const nf=noFinal();return L((nf?"":"予選")+Heats.name(i)+"組の景品（"+n+"人ぶん）が、組の人数（"+g[i].length+"人）を超えています",(nf?"Group ":"Heat ")+Heats.name(i)+" has "+n+" prizes for "+g[i].length+" people");}}
    return "";
  };
  if(rk.count&&hv&&planNow().k<1)return{mode:"none",issue:hpIssue()};   // 決勝がないときは、決勝の景品は使わない
  if(rk.count){
    if(rk.bad)return{mode:"rank",ranks:rk.names,issue:L("順位つきの景品は「1位: 景品名」の形で、同じ順位を2回書かないでください（他の書き方とは混ぜられません。順位は1〜"+Heats.MAX_RANK_PRIZES+"位）","Write rank prizes as \"1st: Prize\" and do not repeat a rank (do not mix with other formats; ranks 1 to "+Heats.MAX_RANK_PRIZES+")")};
    return{mode:"rank",ranks:rk.names,issue:rankIssue(rk.names)||hpIssue()};
  }
  const ser=Heats.parsePrizes(text);
  if(!ser.length)return{mode:"none",issue:hpIssue()};
  if(hv){   // 決勝の順位に沿って、景品を上から順に配る
    const ranks=[];
    ser.forEach(p=>{for(let i=0;i<p.w;i++)ranks.push(p.name);});
    return{mode:"rank",ranks,fromSeries:true,issue:rankIssue(ranks,true)};
  }
  let issue="";
  const win=ser.reduce((a,p)=>a+p.w,0);
  if(pool>Heats.MAX_HEAT)issue=L("連続抽選の参加者は16人以下です（いま"+pool+"人）","A prize series needs 16 or fewer people (now "+pool+")");
  else if(win>pool-1)issue=L("当選人数の合計（"+win+"人）が参加者（"+pool+"人）に対して多すぎます。参加者より1人以上少なくしてください","Total winners ("+win+") is too many for "+pool+" people; keep it at least 1 below the number of people");
  return{mode:"series",items:ser,issue};
}
function prizeIssue(){return prizeSpec().issue||"";}
/* 17人以上は組分けになるので、「景品ごとにレース」(全員で1レースずつ)は選べない */
function seriesBlocked(){return rosterActive()&&rosterList().length>Heats.MAX_HEAT;}
/* 配り方を切り替えるときの、景品欄の引き継ぎ。
   景品ごと→順位ごと: 当選人数の数だけ、同じ景品を上から並べる(16位まで。超えた分は lost)
   順位ごと→景品ごと: 景品のある順位を、1つずつ(1名)にする */
function convertPrizeRows(rows,from,to){
  if(from===to)return{rows,lost:0};
  const named=rows.filter(r=>r.name.trim());
  if(to==="rank"){
    const all=[];
    named.forEach(r=>{for(let i=0;i<Math.max(1,r.w||1);i++)all.push({name:r.name,w:1});});
    const out=all.slice(0,Heats.MAX_RANK_PRIZES);
    return{rows:out.length?out:[{name:"",w:1},{name:"",w:1},{name:"",w:1}],lost:all.length-out.length};
  }
  const out=named.slice(0,Heats.MAX_PRIZES).map(r=>({name:r.name,w:1}));
  return{rows:out.length?out:[{name:"",w:1},{name:"",w:1},{name:"",w:1}],lost:0};
}
function prizeCount(ranks){return (ranks||[]).filter(Boolean).length;}   // 景品のある順位の数(空欄の順位は数えない)
/* 景品がある設定か。結果の発表が「なし」だと景品は画面に出ないので、その案内を出すかどうかに使う */
function prizesShown(){
  if(demoActive)return !!(demoRankPrizes||demoHeatRanks.length||demoPartPrize||(hs&&hs.mode==="prize"));
  if(!isEventTier())return false;
  if(prizeSpec().mode!=="none")return true;
  if(heatsActive()&&Object.values(rosterData.heatPrizes||{}).some(a=>prizeCount(a)))return true;
  return heatsActive()&&!!String(rosterData.partPrize||"").trim();
}
/* 参加賞(rosterData.partPrize)を受け取る人。
   ・決勝がある組分け: 予選で敗退した人(各組の上位◯人より下)。決勝に進んだ人は、決勝の順位の景品で決まるので、決勝では配らない
   ・決勝がない組分け: 各組で、景品のある順位より下の全員
   ・1レース: 景品のある順位より下の全員 */
function partPrizeHere(){
  if(hs&&hs.mode==="prize")return "";
  const heatStage=!!hs&&hs.plan.n>=2;
  if(heatStage&&hs.races[hs.idx].kind==="final")return "";
  if(demoActive)return demoPartPrize;
  if(!isEventTier())return "";
  if(heatStage&&hs.races[hs.idx].kind==="heat"&&rosterData.heatPartOff&&rosterData.heatPartOff[hs.idx])return "";   // この組は、参加賞でまとめない設定
  const sp=prizeSpec();
  if(sp.mode==="series"||sp.issue)return "";
  if(sp.mode!=="rank"&&!heatStage)return "";   // 1レースのときは、順位の景品があるときだけ。組分けのときは、参加賞だけでも使える
  return String(rosterData.partPrize||"").trim().slice(0,24);
}
/* いまのステージの順位ごとの景品(1位・2位…の配列)。
   ・1レース: 順位ごとの景品。組分けの決勝: 決勝の順位の景品
   ・組分けの予選: 決勝がないときだけ、組ごとに決めた景品。決勝があるときは、予選の景品はない
     (勝ち上がる人は決勝で景品が決まる。参加賞があれば、上位◯人は「決勝進出」、それより下の人に参加賞) */
function rankPrizesHere(){
  if(hs&&hs.mode==="prize")return null;
  if(hs&&hs.plan.n>=2&&hs.races[hs.idx].kind!=="final"){
    const part=partPrizeHere();
    if(hs.plan.k>=1){   // 決勝がある: 勝ち上がった人には「決勝進出」など、決めた言葉を出す(参加賞か、言葉を決めているときだけ)
      const own=!demoActive&&isEventTier();
      const adv=own?String(rosterData.advanceLabel||"").trim().slice(0,24):"";
      const names=own?((rosterData.heatPrizes&&rosterData.heatPrizes[hs.idx])||[]).slice(hs.plan.k):[];   // 決勝に進めなかった人の、組ごとの景品(k+1位から)
      return Array(hs.plan.k).fill(adv||L("決勝進出","To the final")).concat(names);
    }
    if(demoActive)return demoHeatRanks.length?demoHeatRanks:(part?[]:null);
    if(!isEventTier())return null;
    const sp=prizeSpec();
    if(sp.mode==="series"||sp.issue)return null;
    const names=(rosterData.heatPrizes&&rosterData.heatPrizes[hs.idx])||[];
    return names.length?names:(part?[]:null);
  }
  if(demoActive)return demoRankPrizes;
  if(!isEventTier())return null;
  const sp=prizeSpec();
  return sp.mode==="rank"&&!sp.issue?sp.ranks:null;
}
function makePrizeRun(pool,prizes){
  return{mode:"prize",roster:pool,prizes,plan:{n:1,k:0},races:[{kind:"prize",members:pool.slice()}],idx:0,rec:[],finalMade:false};
}
/* 景品の入力欄(1行1景品)。中身は rosterData.prizesText の文字(「1位: 旅行券」「商品券 × 2」)に直して保存する */
function prizeTextFromUI(){
  if(prizeUI.mode==="rank")   // 空欄の順位は「景品なし」。行の位置が順位なので、詰めない
    return prizeUI.rows.slice(0,Heats.MAX_RANK_PRIZES).map((r,i)=>r.name.trim()?(i+1)+"位: "+r.name.trim():"").filter(Boolean).join("\n");
  return prizeUI.rows.filter(r=>r.name.trim()).slice(0,Heats.MAX_PRIZES).map(r=>r.name.trim()+" × "+r.w).join("\n");
}
/* 順位の景品の配列(空欄の順位は "")から、後ろの空欄を取り除く */
function trimRanks(a){a=a.slice(0,Heats.MAX_RANK_PRIZES);while(a.length&&!a[a.length-1])a.pop();return a;}
function prizeUIFromText(){
  if(prizeStage!=="final")return;   // 予選の組を編集している間は、入力欄をそのままにする
  const t=rosterData.prizesText||"";
  if(t===prizeTextFromUI())return;   // いまの入力欄と同じ(自分で入力した直後など)
  const rk=Heats.parseRankPrizes(t);
  if(rk.count&&!rk.bad){prizeUI.mode="rank";prizeUI.rows=rk.names.map(n=>({name:n,w:1}));}
  else{
    const ser=Heats.parsePrizes(t);
    if(ser.length){prizeUI.mode="series";prizeUI.rows=ser.map(x=>({name:x.name,w:x.w}));}
    else if(!t.trim()){prizeUI.rows=[{name:"",w:1},{name:"",w:1},{name:"",w:1}];}
  }
}
function prizeSave(){
  if(prizeUI.mode==="rank"&&prizeStage!=="final"){
    if(!rosterData.heatPrizes)rosterData.heatPrizes={};
    rosterData.heatPrizes[prizeStage]=trimRanks(Array(prizeOff()).fill("").concat(prizeUI.rows.map(r=>r.name.trim())));
  }else rosterData.prizesText=prizeTextFromUI();
  saveRoster();
  renderPrizeStages();renderPrizeSummary();renderCheck();renderEventSummary();
}
function noFinal(){return heatsActive()&&planNow().k<1;}
/* 予選の組を編集しているとき、決勝があれば上位◯人は決勝進出。景品の入力欄は(◯+1)位から始まる(その数) */
/* 「個別に発表する人数」の説明。{hide:欄を隠す, text:説明}。null=説明なし */
function annAutoInfo(){
  if(!isEventTier())return null;
  const hv=heatsActive(),k=hv?planNow().k:0,sp=prizeSpec();
  if(sp.mode==="series")return{hide:true,text:L("人数は、景品ごとに決めた「当選人数」で決まります。","The number comes from each prize's winner count.")};
  if(hv&&k>=1)return{hide:false,text:L("予選は、決勝に進む上位"+k+"人を1人ずつ発表します（この人数は使いません）。ここで選ぶ人数は、決勝で使います。それ以外の人は、まとめて同時に発表します。","Each heat reveals the top "+k+" going to the final one by one (this number is not used there). The number chosen here is used for the final. Everyone else is shown together at the end.")};
  const hasPrize=(sp.mode==="rank"&&!sp.issue)||(hv&&(String(rosterData.partPrize||"").trim()||Object.values(rosterData.heatPrizes||{}).some(x=>prizeCount(x))));
  if(hasPrize)return{hide:false,text:L("ここで選んだ人数を1人ずつ発表し、それ以外の景品・参加賞の人は、まとめて同時に発表します。","The number chosen here is revealed one by one; everyone else with a prize is shown together at the end.")};
  return null;
}
/* 決勝があるとき、予選の組タブの1行目に「決勝に進む人に出す言葉」を出す */
function advRowOn(){return prizeUI.mode==="rank"&&heatsActive()&&!noFinal()&&prizeStage!=="final";}
function prizeOff(){return prizeStage!=="final"&&heatsActive()&&!noFinal()?planNow().k:0;}
function stageLabel(st){return st==="final"?(heatsActive()?L("決勝","Final"):L("景品","Prizes")):noFinal()?L(Heats.name(+st)+"組","Group "+Heats.name(+st)):L("予選 "+Heats.name(+st)+"組","Heat "+Heats.name(+st));}
function stagePrizeNames(st){
  if(st==="final"){const rk=Heats.parseRankPrizes(rosterData.prizesText||"");return rk.count&&!rk.bad?rk.names:[];}
  return (rosterData.heatPrizes&&rosterData.heatPrizes[st])||[];
}
function setPrizeStage(st){
  prizeStage=st;
  const names=stagePrizeNames(st).slice(prizeOff());
  prizeUI.rows=names.length?names.map(n=>({name:n,w:1})):(prizeOff()?[{name:"",w:1}]:[{name:"",w:1},{name:"",w:1},{name:"",w:1}]);
  buildPrizeRows();renderPrizeStages();renderPrizeSummary();
}
function renderPrizeStages(){
  const wrap=document.getElementById("prizeStagesWrap"),tabs=document.getElementById("prizeStageTabs");
  if(!wrap)return;
  const on=prizeUI.mode==="rank"&&heatsActive();
  wrap.hidden=!on;
  const cp=document.getElementById("prizeCopyAll");
  cp.hidden=!on||prizeStage==="final";   // 決勝の景品は、予選の組へコピーしない
  if(!on)return;
  cp.textContent=noFinal()?L("この組の景品を、ほかの組にコピー","Copy this group's prizes to the other groups"):L("この組の景品を、ほかの予選の組にコピー","Copy this heat's prizes to the other heats");
  {const hint=document.getElementById("prizeStageHint"),k=planNow().k;
   if(noFinal()){hint.hidden=true;}
   else{
     hint.hidden=false;
     hint.textContent=prizeStage==="final"?L("決勝に進んだ人の景品です。1位から、順位ごとに決めます。","Prizes for the finalists, by rank in the final.")
       :L("各組の上位"+k+"人は決勝に進みます。決勝に進めなかった人の景品を、"+(k+1)+"位から決めます。","The top "+k+" of each heat go to the final. Set prizes for those who don't, from rank "+(k+1)+".");
   }}
  tabs.textContent="";
  const p=planNow(),ids=[];
  for(let i=0;i<p.n;i++)ids.push(String(i));
  if(!noFinal())ids.push("final");   // 決勝がないときは、決勝のタブも出さない
  ids.forEach(st=>{
    const b=document.createElement("button");b.type="button";b.className="prize-stage-tab";b.setAttribute("role","tab");
    b.setAttribute("aria-selected",String(st===prizeStage));
    b.textContent=stageLabel(st);
    const n=st===prizeStage?prizeUI.rows.filter(r=>r.name.trim()).length:prizeCount(stagePrizeNames(st));
    if(n){const sm=document.createElement("small");sm.textContent=n+L("件","");b.appendChild(sm);}
    b.disabled=!isEventTier();
    b.addEventListener("click",()=>{if(st!==prizeStage)setPrizeStage(st);});
    tabs.appendChild(b);
  });
}
function buildPrizeRows(){
  const box=document.getElementById("prizeRows");
  box.textContent="";
  const rank=prizeUI.mode==="rank";
  if(advRowOn()){   // 1〜◯位: 決勝に進む人に出す言葉(景品は決勝の順位で決まる)
    const k=planNow().k,row=document.createElement("div");row.className="prize-row adv";
    const no=document.createElement("span");no.className="prize-no";
    no.textContent=IS_I18N?(k===1?"#1":"#1–"+k):(k===1?"1位":"1〜"+k+"位");
    const inp=document.createElement("input");inp.type="text";inp.maxLength=24;inp.value=rosterData.advanceLabel||"";
    inp.placeholder=L("決勝進出","To the final");
    inp.setAttribute("aria-label",L("決勝に進む人に出す言葉","Text for those going to the final"));
    inp.disabled=!isEventTier();
    inp.addEventListener("input",()=>{rosterData.advanceLabel=inp.value.slice(0,24);saveRoster();renderPrizeSummary();renderCheck();renderEventSummary();});
    const sp=document.createElement("span");sp.className="prize-spacer";
    row.append(no,inp,sp);box.appendChild(row);
    const note=document.createElement("small");note.className="prize-row-note";
    note.textContent=L("決勝に進む人に出す言葉です（「重賞確定」などに変えられます）。景品は決勝の順位で決まります。","Shown for those going to the final (you can change it). Their prizes are decided by final rank.");
    box.appendChild(note);
  }
  prizeUI.rows.forEach((r,i)=>{
    const row=document.createElement("div");row.className="prize-row";
    const no=document.createElement("span");no.className="prize-no";no.textContent=rank?(IS_I18N?"#"+(i+1+prizeOff()):(i+1+prizeOff())+"位"):String(i+1);
    const inp=document.createElement("input");inp.type="text";inp.maxLength=24;inp.value=r.name;
    inp.placeholder=rank?L("例: 旅行券","e.g. Travel voucher"):L("例: 商品券","e.g. Gift card");
    inp.setAttribute("aria-label",L((i+1)+"つ目の景品名","Prize name "+(i+1)));
    inp.disabled=!isEventTier();
    inp.addEventListener("input",()=>{r.name=inp.value;prizeSave();});
    row.append(no,inp);
    if(!rank){
      const sel=document.createElement("select");
      for(let k=1;k<=Heats.MAX_WIN;k++)sel.add(new Option(L(k+"名",k+(k===1?" winner":" winners")),String(k)));
      sel.value=String(r.w);
      sel.setAttribute("aria-label",L("当選人数","Number of winners"));
      sel.disabled=!isEventTier();
      sel.addEventListener("change",()=>{r.w=+sel.value;prizeSave();});
      row.append(sel);
    }
    const del=document.createElement("button");del.type="button";del.className="btn btn-text prize-del";del.textContent="✕";
    del.setAttribute("aria-label",L("この景品を消す","Remove this prize"));
    del.disabled=!isEventTier();
    del.addEventListener("click",()=>{prizeUI.rows.splice(i,1);if(!prizeUI.rows.length)prizeUI.rows.push({name:"",w:1});buildPrizeRows();prizeSave();});
    row.append(del);
    box.appendChild(row);
  });
  const max=rank?Heats.MAX_RANK_PRIZES-prizeOff():Heats.MAX_PRIZES;
  const add=document.getElementById("prizeAdd");add.hidden=false;add.disabled=prizeUI.rows.length>=max||!isEventTier();
}
function syncPartPrize(){
  const box=document.getElementById("partPrizeBox"),inp=document.getElementById("partPrize");
  if(!box||!inp)return;
  const hv=heatsActive(),nf=noFinal();
  box.hidden=!(prizeUI.mode==="rank"&&!hv);   // 組分けがあるときは、組のタブの「それ以外」の行に出す
  const lab=box.querySelector("label"),sm=box.querySelector("small");
  if(!box.dataset.defLabel){box.dataset.defLabel=lab.textContent;box.dataset.defSmall=sm.textContent;}
  lab.textContent=box.dataset.defLabel;sm.textContent=box.dataset.defSmall;
  {const row=document.getElementById("heatPartBox"),on=document.getElementById("heatPartOn"),pin=document.getElementById("partPrizeInline");
   const show=prizeUI.mode==="rank"&&hv&&prizeStage!=="final";
   row.hidden=!show;
   if(show){
     const off=!!(rosterData.heatPartOff&&rosterData.heatPartOff[prizeStage]),tier=isEventTier();
     document.getElementById("heatPartNo").textContent=L("それ以外","Others");
     document.getElementById("heatPartNote").textContent=L("景品を決めていない順位の人に出します。チェックを外すと、この組では何も出しません。名前は全組共通です。","Given to everyone whose rank has no prize. Uncheck to give nothing in this heat. The name is shared by all heats.");
     pin.placeholder=L("例: 参加賞（お菓子）","e.g. Participation prize");
     on.checked=!off;on.disabled=!tier;pin.disabled=!tier||off;
     if(document.activeElement!==pin)pin.value=rosterData.partPrize||"";
   }}
  inp.disabled=!isEventTier();
  if(document.activeElement!==inp)inp.value=rosterData.partPrize||"";
}
/* 決勝があるとき、全員に景品(決勝の順位の景品か参加賞)があるか。決勝の全順位に景品があり、参加賞も入っていれば「全員」 */
function prizeCoverage(){
  if(!heatsActive()||noFinal())return null;
  const sp=prizeSpec();
  if(sp.mode!=="rank"||sp.issue)return null;
  const f=Heats.check(rosterList(),planNow()).finalists,part=String(rosterData.partPrize||"").trim(),k=planNow().k;
  let gap=0;
  for(let i=0;i<f;i++){if(!sp.ranks[i]){gap=i+1;break;}}
  const g=Heats.groups(rosterList(),planNow()).g,bare=[];   // 景品のない人がいる予選の組
  g.forEach((l,i)=>{
    const names=(rosterData.heatPrizes&&rosterData.heatPrizes[i])||[],off=!!(rosterData.heatPartOff&&rosterData.heatPartOff[i]);
    for(let r=k;r<l.length;r++){if(!names[r]&&!(part&&!off)){bare.push(Heats.name(i));break;}}
  });
  if(!gap&&!bare.length)return{all:true,text:L("全員に景品があります（決勝に進んだ人は決勝の順位の景品、予選で敗退した人は組ごとの景品か「"+part+"」）","Everyone gets a prize (finalists by final rank, the rest by their heat prize or \""+part+"\")")};
  const miss=[];
  if(gap)miss.push(L("決勝の"+gap+"位に景品がありません","Final rank "+gap+" has no prize"));
  if(bare.length===g.length&&!part)miss.push(L("予選で敗退した人に配る景品（参加賞）が未設定です","No prize is set for those out in the heats"));
  else if(bare.length)miss.push(L("予選"+bare.join("・")+"組に、景品のない人がいます","Heat "+bare.join(", ")+" has people without a prize"));
  return{all:false,text:L("全員には景品が行きません: ","Not everyone gets a prize: ")+miss.join(L("・","; "))};
}
document.getElementById("prizeFixHeat").addEventListener("click",()=>{
  const i=prizeFixHeat;if(i<0)return;
  const sz=Heats.groups(rosterList(),planNow()).g[i].length;
  rosterData.heatPrizes[i]=trimRanks((rosterData.heatPrizes[i]||[]).slice(0,sz));
  saveRoster();setPrizeStage(prizeStage);renderCheck();renderEventSummary();
});
document.getElementById("prizeFixK").addEventListener("click",()=>{
  if(!prizeFixK)return;
  const p=planNow();p.k=prizeFixK;savePlan(p);renderHeat();
  renderPrize();renderCheck();renderEventSummary();
});
document.getElementById("heatPartOn").addEventListener("change",e=>{
  if(!rosterData.heatPartOff)rosterData.heatPartOff={};
  if(e.target.checked)delete rosterData.heatPartOff[prizeStage];else rosterData.heatPartOff[prizeStage]=true;
  saveRoster();renderPrizeSummary();renderCheck();renderEventSummary();
});
document.getElementById("partPrizeInline").addEventListener("input",e=>{
  rosterData.partPrize=e.target.value.slice(0,24);saveRoster();
  renderPrizeSummary();renderCheck();renderEventSummary();
});
document.getElementById("partPrize").addEventListener("input",e=>{
  rosterData.partPrize=e.target.value.slice(0,24);saveRoster();
  renderPrizeSummary();renderCheck();renderEventSummary();
});
function renderPrizeSummary(){
  const q=id=>document.getElementById(id);
  syncPartPrize();
  const sp=prizeSpec(),iss=sp.issue;
  let t;
  if(sp.mode==="none")t=L("景品を入れなくても、イベントモードは使えます（景品なしで、1レースまたは組分けで走ります）。","You can run Event Mode without prizes (one race, or heats).");
  else if(sp.mode==="rank")t=L("順位ごとの景品 "+prizeCount(sp.ranks)+"件（1位〜"+sp.ranks.length+"位）"+(rosterData.partPrize&&rosterData.partPrize.trim()?(heatsActive()?"と、予選で敗退した人に参加賞":"と、それ以外の全員に参加賞"):"")+(heatsActive()?"。決勝の順位で配ります":"。1レースで配ります"),"Rank prizes: "+prizeCount(sp.ranks)+(rosterData.partPrize&&rosterData.partPrize.trim()?(heatsActive()?" + a participation prize for those out in the heats":" + a participation prize for everyone else"):"")+(heatsActive()?" (awarded by the final's order)":" (one race)"));
  else t=L("景品 "+sp.items.length+"件・当選 "+sp.items.reduce((a,p)=>a+p.w,0)+"人 / 参加者 "+prizePool().length+"人","Prizes: "+sp.items.length+" · winners: "+sp.items.reduce((a,p)=>a+p.w,0)+" / people: "+prizePool().length);
  if(noFinal()&&prizeUI.mode==="rank")t=L("決勝がないので、組ごとに順位の景品を配ります。"+(rosterData.partPrize&&rosterData.partPrize.trim()?"それより下の人には参加賞です。":""),"No final: place prizes are awarded within each heat."+(rosterData.partPrize&&rosterData.partPrize.trim()?" Everyone below gets the participation prize.":""));
  if(heatsActive()&&prizeUI.mode==="rank"){   // 組ごとの景品の件数
    const parts=[];
    for(let i=0;i<planNow().n;i++){const n=prizeCount(rosterData.heatPrizes&&rosterData.heatPrizes[i]);if(n)parts.push(Heats.name(i)+L("組 "+n+"件"," "+n));}
    if(parts.length)t+=L("　各組の景品: "+parts.join("・"),"  Prizes by group: "+parts.join(", "));
  }
  const cov=prizeCoverage();
  if(cov&&!iss)t+="　"+(cov.all?"✓ ":"❗ ")+cov.text;
  q("prizeSummary").textContent=t+(iss?"　⚠ "+iss:"");
  const fix=q("prizeFixK");
  fix.hidden=!(iss&&prizeFixK);
  if(!fix.hidden)fix.textContent=L("各組の上位を"+prizeFixK+"人にする","Send the top "+prizeFixK+" from each heat");
  const fixH=q("prizeFixHeat");
  fixH.hidden=!(iss&&prizeFixHeat>=0);
  if(!fixH.hidden){const sz=Heats.groups(rosterList(),planNow()).g[prizeFixHeat].length;fixH.textContent=noFinal()?L(Heats.name(prizeFixHeat)+"組の景品を、"+sz+"位までに減らす","Trim Group "+Heats.name(prizeFixHeat)+" prizes to "+sz):L("予選"+Heats.name(prizeFixHeat)+"組の景品を、"+sz+"位までに減らす","Trim Heat "+Heats.name(prizeFixHeat)+" prizes to "+sz);}
  q("prizeNote").textContent=prizeUI.mode==="rank"&&heatsActive()&&!noFinal()
    ?L("決勝があるので、決勝に進んだ人の景品は、決勝の順位で決まります。上のタブの予選の組では、決勝に進めなかった人の景品を決められます。","With a final, finalists get prizes by final rank. In the heat tabs above, set prizes for those who miss the final.")
    :prizeUI.mode==="rank"&&noFinal()
    ?L("決勝がないので、上のタブで、組ごとに順位の景品を決めます。空の組には景品を配りません。","No final: use the tabs above to set place prizes for each heat. A heat left empty gets none.")
    :prizeUI.mode==="rank"
    ?L("1レースで、上位の人に順番に景品を配ります（最大"+Heats.MAX_RANK_PRIZES+"位）。空欄の順位は、景品なしです。","One race; prizes go down the finishing order (up to "+Heats.MAX_RANK_PRIZES+"). A blank rank gets no prize.")+(heatsActive()?L("　組分けがあるときは、上のタブで、予選の組ごと・決勝ごとに景品を決められます。予選の景品をもらった人も、決勝で勝てば決勝の景品ももらえます。","  With heats, use the tabs above to set prizes for each heat and the final. Someone who wins a heat prize can also win a final prize."):"")
    :L("景品を1つずつ、全員でレースします（16人まで）。上位の人がその景品を取って抜け、残りの人で次の景品のレース。例: 景品A（2名）・景品B（1名）なら、全員で走って上位2名がA。その2人を除いて走り直し、1位がB。","One race per prize, with everyone (up to 16). The top finishers take the prize and leave; the rest race for the next one. Example: prize A (2 winners), prize B (1 winner): everyone races and the top 2 win A; those 2 leave and the rest race again, and 1st wins B.")+(heatsActive()?L("　組分けがあるときは、決勝の順位で上から順に配ります（A・A・B）。組ごとに景品を配りたいときは「順位ごとに配る」を選び、組のタブで決めます。","  With heats, prizes are given down the final's order (A, A, B). To give prizes in each heat, choose \"by place\" and use the heat tabs."):"");
  renderPrizeIndiv();
}
/* 景品の画面の「発表のしかた」: 何位まで1人ずつ発表するか。値は announceCount(全体で1つ)に入れ、景品の件数を上限にして見せる */
function renderPrizeIndiv(){
  const q=id=>document.getElementById(id),box=q("prizeIndivBox");
  if(!box)return;
  box.hidden=true;
  if(!isEventTier())return;
  const sel=q("prizeIndiv"),row=q("prizeIndivRow"),note=q("prizeIndivNote");
  const tpl=annTplNow();
  const adv=prizeUI.mode==="rank"&&advRowOn()?planNow().k:0;
  let last=-1;
  (prizeUI.rows||[]).forEach((r,i)=>{if(String(r.name||"").trim())last=i;});
  const lines=[];
  row.hidden=true;
  if(prizeUI.mode==="series"){
    if(last<0)return;
    lines.push(L("人数は、景品ごとに決めた「当選人数」で決まります。","The number comes from each prize's winner count."));
  }else if(adv){
    lines.push(L("決勝に進む上位"+adv+"人を、1人ずつ発表します（人数は「各組の上位」で決まります）。それ以外の景品・参加賞の人は、まとめて同時に発表します。","The top "+adv+" who advance are revealed one by one (set by \"top per heat\"). Everyone else with a prize or a participation prize is shown together."));
  }else{
    if(last<0)return;
    const cap=last+1,max=Math.min(6,cap);
    const cur=Math.max(1,Math.min(max,+q("announceCount").value||3));
    row.hidden=false;
    sel.innerHTML="";
    for(let i=1;i<=max;i++){const o=document.createElement("option");o.value=String(i);o.textContent=L(i+"位まで","Top "+i);sel.appendChild(o);}
    sel.value=String(cur);
    const part=!heatsActive()||noFinal()?(String(rosterData.partPrize||"").trim()&&!(rosterData.heatPartOff&&rosterData.heatPartOff[prizeStage])):false;
    const ind=cur===1?L("1位","#1"):L("1〜"+cur+"位","#1–"+cur);
    const sim=[];
    if(cap>cur)sim.push((cur+1===cap?L((cur+1)+"位","#"+(cur+1)):L((cur+1)+"〜"+cap+"位","#"+(cur+1)+"–"+cap))+L("（景品ごと）"," (by prize)"));
    if(part)sim.push(L("参加賞","participation prize"));
    lines.push(L("いま: 1人ずつ＝"+ind+(sim.length?"　／　同時＝"+sim.join("＋"):""),"Now: one by one = "+ind+(sim.length?"  /  together = "+sim.join(" + "):"")));
    if(tpl==="podium"&&cur===1)lines.push(L("表彰台は、1人だけのときは当選カードで出ます。","The podium becomes a winner card when only one person is revealed."));
    if(tpl==="podium"&&cur>5)lines.push(L("表彰台は5人までです（6人目は、同時発表に回ります）。","The podium holds 5 (the 6th is shown with the group)."));
  }
  if(tpl==="board")lines.push(L("いまは「結果の発表」が「なし」なので、演出は出ません（結果掲示板のみ）。","Reveal is set to None, so only the results board is shown."));
  note.textContent=lines.join(" ");
  box.hidden=false;
}
document.getElementById("prizeIndiv").addEventListener("change",e=>{
  const a=document.getElementById("announceCount");
  a.value=e.target.value;
  a.dispatchEvent(new Event("change",{bubbles:true}));
  renderPrizeIndiv();
});
document.getElementById("announceTpl").addEventListener("change",()=>renderPrizeIndiv());
function renderPrize(){
  if(!isEventTier())return;   // 無料・標準プランでは鍵つきの表示だけ(中身は syncEventPanel が出す)
  const q=id=>document.getElementById(id);
  if(!q("prizeBox"))return;
  const stageOk=prizeUI.mode==="rank"&&heatsActive()&&(prizeStage==="final"||+prizeStage<planNow().n);
  if(!stageOk&&prizeStage!=="final"){prizeStage="final";prizeUI.rows=[{name:"",w:1},{name:"",w:1},{name:"",w:1}];}
  if(prizeUI.mode==="rank"&&noFinal()&&prizeStage==="final"){   // 決勝がないなら、最初の組から
    prizeStage="0";const nm=stagePrizeNames("0");
    prizeUI.rows=nm.length?nm.map(n=>({name:n,w:1})):[{name:"",w:1},{name:"",w:1},{name:"",w:1}];
    buildPrizeRows();
  }
  prizeUIFromText();
  const blocked=seriesBlocked();
  q("prizeModeSeries").disabled=blocked;
  const note=q("seriesBlockNote");
  note.hidden=!blocked;
  note.previousElementSibling.hidden=blocked;
  if(blocked){
    note.textContent=L("16人までです（17人以上は、順位ごとに配ります）","Up to 16 people (with 17+, prizes go by rank)");
    if(prizeUI.mode==="series"){   // 人数が増えて、景品ごとのままになっていたら、順位ごとに直す
      const cv=convertPrizeRows(prizeUI.rows,"series","rank");
      prizeUI.rows=cv.rows;prizeUI.mode="rank";prizeSave();
    }
  }
  q(prizeUI.mode==="rank"?"prizeModeRank":"prizeModeSeries").checked=true;
  if(!q("prizeRows").contains(document.activeElement))buildPrizeRows();
  renderPrizeStages();
  renderPrizeSummary();
}
document.querySelectorAll('input[name="prizeMode"]').forEach(el=>el.addEventListener("change",()=>{
  if(!el.checked)return;
  const to=el.value,from=prizeUI.mode;
  if(to==="series"&&seriesBlocked()){document.getElementById("prizeModeRank").checked=true;return;}
  if(from!==to&&prizeStage==="final"){
    const cv=convertPrizeRows(prizeUI.rows,from,to);
    if(cv.lost>0&&!confirm(L("景品が"+(cv.lost+Heats.MAX_RANK_PRIZES)+"件あります。順位ごとの景品は"+Heats.MAX_RANK_PRIZES+"位までなので、"+(Heats.MAX_RANK_PRIZES+1)+"件目からは消えます。よろしいですか？","You have "+(cv.lost+Heats.MAX_RANK_PRIZES)+" prizes. Rank prizes go up to "+Heats.MAX_RANK_PRIZES+", so the rest will be removed. Continue?"))){
      document.getElementById("prizeModeSeries").checked=true;return;
    }
    prizeUI.rows=cv.rows;
  }
  prizeUI.mode=to;
  if(prizeStage!=="final"){prizeStage="final";const nm=stagePrizeNames("final");prizeUI.rows=nm.length?nm.map(n=>({name:n,w:1})):[{name:"",w:1},{name:"",w:1},{name:"",w:1}];}
  buildPrizeRows();prizeSave();renderPrizeStages();
}));
document.getElementById("prizeCopyAll").addEventListener("click",()=>{
  if(prizeStage==="final")return;
  const cur=+prizeStage,n=planNow().n,off=prizeOff();
  const names=trimRanks(Array(off).fill("").concat(prizeUI.rows.map(r=>r.name.trim())));
  const others=[];for(let i=0;i<n;i++)if(i!==cur)others.push(i);
  if(!others.length)return;
  const to=others.map(i=>stageLabel(String(i))).join(L("・",", "));
  if(!confirm(L("この組（"+stageLabel(prizeStage)+"）の景品（"+prizeCount(names)+"件）を、"+to+"にコピーします。コピー先の景品は上書きされます。よろしいですか？","Copy these "+prizeCount(names)+" prizes from "+stageLabel(prizeStage)+" to "+to+"? Prizes already set there will be overwritten.")))return;
  if(!rosterData.heatPrizes)rosterData.heatPrizes={};
  if(!rosterData.heatPartOff)rosterData.heatPartOff={};
  const partOff=!!rosterData.heatPartOff[cur];
  others.forEach(i=>{rosterData.heatPrizes[i]=names.slice();if(partOff)rosterData.heatPartOff[i]=true;else delete rosterData.heatPartOff[i];});
  saveRoster();setPrizeStage(prizeStage);renderCheck();renderEventSummary();
});
document.getElementById("prizeAdd").addEventListener("click",()=>{
  const max=prizeUI.mode==="rank"?Heats.MAX_RANK_PRIZES-prizeOff():Heats.MAX_PRIZES;
  if(prizeUI.rows.length>=max)return;
  prizeUI.rows.push({name:"",w:1});buildPrizeRows();prizeSave();
  const ins=document.querySelectorAll("#prizeRows .prize-row input[type=text]");if(ins.length)ins[ins.length-1].focus();
});
