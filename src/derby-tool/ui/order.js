function showDrawLimit(){
  syncOrderUI();
  if(typeof statusEl!=="undefined")statusEl.textContent="今日の無料のランダムは使い切りました。";
  if(typeof window.grsTrack==="function")window.grsTrack("random_limit_reached",{});
  if(window.GRSPlan&&typeof GRSPlan.openUpgrade==="function"){
    GRSPlan.openUpgrade(["random_unlimited"],{
      from:"random_limit",
      title:"今日の無料のランダムは終わりました",
      lead:"無料・標準プランのランダムは、1日"+FREE_DRAWS_PER_DAY+"回まで使えます。イベントパスなら回数の制限なく使えます。",
      allowStrip:false,
      onClose:()=>syncOrderUI()
    });
  }
}
/* 順位の決め方に応じて、見出し・抽選の行・「?」表示・制限の案内を合わせる */
/* ボタン式の選択。もとの select は隠して値を持たせ、ボタンはそれを映す(プログラムからの value 変更にも追従) */
const segSyncs=[];
function makeSeg(id){
  const sel=document.getElementById(id);
  if(!sel||sel.dataset.seg)return;
  sel.dataset.seg="1";sel.classList.add("seg-src");
  const wrap=document.createElement("div");wrap.className="seg";wrap.setAttribute("role","radiogroup");
  const lab=document.querySelector('label[for="'+id+'"]');
  if(lab)wrap.setAttribute("aria-label",lab.firstChild?String(lab.firstChild.textContent).trim():"");
  const btns=[...sel.options].map(o=>{
    const b=document.createElement("button");b.type="button";b.className="seg-btn";b.setAttribute("role","radio");
    b.addEventListener("click",()=>{if(sel.value===o.value)return;sel.value=o.value;sel.dispatchEvent(new Event("change",{bubbles:true}));});
    wrap.appendChild(b);return b;
  });
  sel.insertAdjacentElement("afterend",wrap);
  const sync=()=>[...sel.options].forEach((o,i)=>{
    btns[i].textContent=o.textContent.replace(/\s*👑/g,"").trim();
    const on=sel.value===o.value;btns[i].setAttribute("aria-checked",String(on));btns[i].classList.toggle("on",on);btns[i].disabled=o.disabled;
  });
  const d=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value");
  Object.defineProperty(sel,"value",{get(){return d.get.call(this);},set(v){d.set.call(this,v);sync();},configurable:true});
  sel.addEventListener("change",sync);
  segSyncs.push(sync);sync();
}
makeSeg("orderMode");makeSeg("palette");
[300,1200,3000].forEach(t=>setTimeout(()=>segSyncs.forEach(f=>f()),t));   // 英語表示では、あとから翻訳された文字に合わせる
function syncOrderUI(){
  segSyncs.forEach(f=>f());
  const rnd=isRandomOrder(),ev=fixedDraw();
  syncEventPanel();
  const title=document.getElementById("entriesTitle");
  if(title)title.textContent=rnd?"出走馬(順位はランダムで決まります)":"出走馬(上から最終順位)";
  const row=document.getElementById("drawRow"),no=document.getElementById("drawNo");
  if(!row||!no)return;
  row.hidden=!rnd;
  const redrawBtn=document.getElementById("redrawBtn");
  if(redrawBtn)redrawBtn.hidden=!ev;   // 「もう一度抽選」・結果の固定はイベントパスだけ
  // 無料・標準プランのランダム中だけ、制限の案内と大きなロゴを出す
  const limited=rnd&&!ev;
  const limitNote=document.getElementById("drawLimit"),mark=document.getElementById("randomMark");
  if(limitNote)limitNote.hidden=!limited;
  if(mark)mark.hidden=!limited;
  // 3D の展開シードは、ランダムの間は結果番号が使われる(入力欄ごと隠して、迷わせない)
  const seedField=document.getElementById("seedField");
  if(seedField)seedField.hidden=rnd;
  const entPanel=document.querySelector('details[data-step="entries"]');
  if(entPanel)entPanel.classList.toggle("order-random",rnd);
  if(!rnd)return;
  if(limited){
    no.textContent="今日のランダム あと"+drawsLeft()+"回（1日"+FREE_DRAWS_PER_DAY+"回まで）";
    return;
  }
  const d=validDraw();
  let text;
  if(d)text=drawNote||(shuffledMark?"✓ シャッフルしました":"");
  else if(extras.draw){shuffledMark=false;text="出走馬が変わったので、スタートで順位を決め直します";}
  else{shuffledMark=false;text="まだ順位が決まっていません（スタートで決まります）";}
  no.textContent=text;
}
/* レース中に表示する一言。ランダムなら「抽選で決まった順位」 */
function goalStatusText(){
  return isRandomOrder()?"レース中…ランダムで決まった順位でゴールします。":"レース中…設定した順位でゴールします。";
}
document.getElementById("orderMode").addEventListener("change",()=>{
  drawNote="";
  // 切り替えたら、途中のレースは捨てて最初に戻す。残すと「再開」で、2D は前の着順のまま流れ、3D は回数を数えずに抽選される
  if(toolMode==="real"){
    if(real3dReady){
      Real3D.pause();
      applyRealRace();
      Real3D.seekFrame(0);
      timeline.value=0;
      if(window.GRSExportCTA)GRSExportCTA.hideEnd();
      updateStartBtnReal();
    }
  }else if(race){
    race=null;paused=false;
    timeline.disabled=true;timeline.value=0;
    timelineTime.textContent="0.0s / 0.0s";
    if(window.GRSExportCTA)GRSExportCTA.hideEnd();
    updateStartBtn();
  }
  render();   // 「?」表示・並べ替えの可否を切り替える
  if(typeof updateStartBtn==="function"&&typeof statusEl!=="undefined"){
    statusEl.textContent=isRandomOrder()?"順位は「レース開始」を押したときにランダムで決まります。":"順位を設定して「レース開始」を押してください。";
  }
});
/* 新しく抽選して、最初から走らせる状態に戻す(「もう一度抽選」・本番の「次の抽選」) */
function redrawNow(){
  // 走っているレースは止めて、新しい結果で最初から走らせる準備をする
  if(toolMode==="real"){
    if(real3dReady&&Real3D.state().playing)Real3D.pause();
  }else{
    race=null;paused=false;
    timeline.value=0;
  }
  if(window.GRSExportCTA)GRSExportCTA.hideEnd();
  commitDraw("redraw");
  if(toolMode==="real"){
    if(real3dReady)applyRealRace();
    updateStartBtnReal();
  }else{
    updateStartBtn();
  }
}
document.getElementById("redrawBtn").addEventListener("click",()=>{
  if(!isRandomOrder()||!fixedDraw())return;
  shuffledMark=true;
  redrawNow();
  statusEl.textContent="シャッフルしました。「レース開始」で走ります。";
});
// 制限の案内から、イベントパスの案内を開く
document.getElementById("drawLimitMore").addEventListener("click",ev=>{
  ev.preventDefault();
  if(window.GRSPlan&&typeof GRSPlan.openUpgrade==="function")
    GRSPlan.openUpgrade(["random_unlimited","random_export"],{from:"random_info",allowStrip:false});
});
// プランの読み込み(deferred)・購入・期限切れで表示を合わせ直す
document.addEventListener("DOMContentLoaded",syncOrderUI);
window.addEventListener("grs-license-change",syncOrderUI);
window.addEventListener("grs-license-change",()=>{try{if(toolMode==="real"&&real3dReady&&!exportActive)Real3D.setView(realViewConfig());}catch(_){}});

