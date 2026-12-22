/* ================= 毛色(リアル競馬風の「リアル」パターン専用) =================
   選択肢の実体(色と名前)を持っているのは real3d.js の COATS だけ。
   ここで同じ表を持つと片方だけ直したときに食い違うので、読み込み後に流し込む。
   3Dが未読み込みのうちは中身が空だが、そもそもリアル競馬風に入るまで表示されない */
function coatList(){ return (window.Real3D&&Real3D.COATS)||null; }
/* 毛色が未設定・不正なときの初期値。
   プロトタイプの既定と同じく、4毛色を上から順に均等に振り分ける
   (鹿毛→芦毛→青鹿毛→青毛→鹿毛…)。同じ毛色が偏らず見分けがつく */
function defaultCoatOf(i){
  const list=coatList();
  return list ? list[i%list.length].hex : COAT_FALLBACK;
}
function paintCoatSwatch(sel){
  sel.style.backgroundColor=sel.value;
  const opt=sel.selectedOptions[0];
  sel.title="毛色: "+(opt?opt.textContent:"");
}
/* その馬に使う毛色。ユーザーが選んでいなければ既定の均等割りを返す。
   【重要】ここで e.coat に書き戻さないこと。書き戻すと自動で決まっただけの値が
   「ユーザーの指定」として保存され、頭数や並びを変えても、既定の決め方を
   変えても、二度と割り当て直されなくなる */
function coatOf(e,i){
  const list=coatList();
  return (list&&list.some(c=>c.hex===e.coat)) ? e.coat : defaultCoatOf(i);
}
function fillCoatSelect(sel,e,i){
  const list=coatList();
  if(!list)return;
  sel.innerHTML=list.map(c=>`<option value="${c.hex}">${c.label}</option>`).join("");
  sel.value=coatOf(e,i);
  paintCoatSwatch(sel);
}
/* real3d.js を読み込んだ直後に呼ぶ。全行に選択肢と表示値を入れる */
function refreshCoatUI(){
  [...entriesEl.children].forEach((row,i)=>{
    const sel=row.querySelector(".coat");
    if(sel&&entries[i])fillCoatSelect(sel,entries[i],i);
  });
}
/* エンジンへ渡す色。パターンが「リアル」なら4毛色、「カラー」なら共通の馬体色。
   カラー側で競馬風と同じ値を使うので、そのまま色の互換になる */
function coatColors(){
  const useCoat=document.getElementById("palette").value==="real";
  return entries.map((e,i)=>useCoat?coatOf(e,i):e.color);
}
/* 毛色は展開にも尺にも影響しないので、レースを作り直さず即座に反映する */
function pushCoatsToReal(){
  if(toolMode!=="real"||!real3dReady)return;
  Real3D.setCoats({colors:coatColors(),marks:entries.map(e=>e.color),coatMode:document.getElementById("palette").value});
}
/* 毛色パターンに応じて、行に出すのを色ピッカーにするか4択にするか切り替える */
function syncCoatMode(){
  document.getElementById("tool").dataset.coatMode=document.getElementById("palette").value;
}

