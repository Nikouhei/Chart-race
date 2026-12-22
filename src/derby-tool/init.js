/* 旧版の保存データを、一度だけ新しい決め方に移す。
   旧: 順位ごとの景品があると「個別に発表する人数」の欄は使われず、景品のある順位まで(最大5人)を1人ずつ発表していた。
   新: 景品タブの「1人ずつ発表する順位」(announceCount)で決まる。旧データのままだと、触っていない初期値「1」で
       1位だけの発表になってしまうので、旧の見え方になるよう値を入れ直す(新しく使い始めた人・景品なしは触らない) */
function annCountFromOldData(){
  let top=Heats.parseRankPrizes(rosterData.prizesText||"").names.length;
  const noFin=!(rosterData.heats&&rosterData.heats.k>=1);
  if(noFin)Object.keys(rosterData.heatPrizes||{}).forEach(h=>{
    let l=0;(rosterData.heatPrizes[h]||[]).forEach((n,i)=>{if(String(n||"").trim())l=i+1;});
    top=Math.max(top,l);
  });
  return top>0?Math.max(1,Math.min(5,top)):0;
}
/* 旧版の「決勝＋参加賞」を移す。旧版は決勝で景品のない順位の全員に参加賞を配っていたが、新版は決勝では順位ごとの景品だけ。
   旧と同じ人が同じものをもらえるよう、決勝の空いている順位(決勝の人数まで)に参加賞の名前を入れる。景品タブで見えて、直せる */
function fillOldFinalPartPrize(){
  const part=String(rosterData.partPrize||"").trim().slice(0,24);
  if(!part||!rosterData.heats||!(rosterData.heats.k>=1)||rosterList().length<MIN_ENTRIES)return false;
  const rk=Heats.parseRankPrizes(rosterData.prizesText||"");
  if(rk.bad||!rk.count||rk.other||!rk.names.length)return false;   // 順位ごとの景品があるときだけ(景品ごと・景品なしは旧も参加賞なし)
  const fin=Heats.check(rosterList(),planNow()).finalists;
  if(!(fin>rk.names.length)&&!rk.names.some((n,i)=>!n&&i<fin))return false;
  const lines=[];
  for(let i=0;i<Math.min(fin,Heats.MAX_RANK_PRIZES);i++){const n=rk.names[i]||part;lines.push((i+1)+"位: "+n);}
  rosterData.prizesText=lines.join("\n");
  return true;
}
(function migrateAnnounceV2(){
  if(extras.annV===2)return;
  extras.annV=2;
  if(!firstVisit){
    const n=annCountFromOldData(),el=document.getElementById("announceCount");
    if(n&&el&&[...el.options].some(o=>o.value===String(n))){el.value=String(n);el.dispatchEvent(new Event("change",{bubbles:true}));}
    if(fillOldFinalPartPrize()){saveRoster();renderPrize();renderCheck();renderEventSummary();}
  }
  saveState(true);
})();
