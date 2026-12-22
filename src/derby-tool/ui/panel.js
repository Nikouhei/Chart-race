/* ================= 設定の2段階展開 =================
   左のアイコン列で項目を選ぶと、その項目の設定パネルだけを出す。中身の部品(入力欄・イベント・保存)は
   そのままで、表示を切り替えるだけ。「再生・保存」は列の外に固定してあるので常に押せる。 */
{
  const side=document.getElementById("umaraceSide");
  const btns=[...side.querySelectorAll(".rail-btn")];
  const secs=[...side.querySelectorAll("details[data-step]")];
  const show=step=>{
    btns.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.step===step)));
    secs.forEach(d=>{
      const on=d.dataset.step===step;
      d.hidden=!on;
      if(on)d.open=true;
    });
    const box=document.getElementById("sideSteps");
    if(box)box.scrollTop=0;
  };
  btns.forEach(b=>b.addEventListener("click",()=>show(b.dataset.step)));
  // 見出しを押しても畳まない(1項目ずつ表示するので)
  secs.forEach(d=>d.querySelector("summary").addEventListener("click",ev=>{if(!ev.target.closest(".info-tip"))ev.preventDefault();}));
  show("entries");
}

