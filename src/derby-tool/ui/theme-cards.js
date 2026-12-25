/* ===== テーマ選びのカード =====
   サムネイルは本番と同じコース・キャラの描画関数で描く(絵の素材を別に用意しない)。
   論理サイズ 240x160 を実寸 720x480(3倍)で描くので、高解像度の画面でもにじまない。
   キャラは本番と同じ大きさ(scale 1)で、カードの幅の半分ほどを占める */
function themeInSeason(t,now=new Date()){
  if(!t.season)return false;
  const md=String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0");
  const {from,to}=t.season;
  return from<=to?(md>=from&&md<=to):(md>=from||md<=to);   // 年をまたぐ期間(12-20〜01-10など)にも対応
}
function paintThemeThumb(cv,t){
  const LW=240,LH=160,g=cv.getContext("2d");
  g.setTransform(cv.width/LW,0,0,cv.height/LH,0,0);
  const course=COURSES[t.course];
  course.back(g,LW,LH,0,null);
  RUNNERS[t.runner](g,LW*0.46,LH*0.74,1.0,0.18,t.thumbColor,"",null,{},1);
  if(course.front)course.front(g,LW,LH,0);
}
function buildThemeCards(){
  const box=document.getElementById("themeCards");
  if(!box)return;
  // 季節のテーマを先頭に。それ以外はテーマ表の順
  const list=[...THEMES].sort((a,b)=>themeInSeason(b)-themeInSeason(a));
  box.innerHTML="";
  list.forEach(t=>{
    /* <button> にすると shared/analytics.js がクリックを自動で tool_ui_click にして二重になる
       (しかも切り替え前のテーマが付く)。計測は select の change 側の1回だけにしたいので、
       ボタンではなく role="radio" の要素にしてキーボード操作は自前で付ける */
    const b=document.createElement("div");
    b.className="theme-card";b.dataset.theme=t.id;
    b.setAttribute("role","radio");
    const cv=document.createElement("canvas");
    cv.className="theme-thumb";cv.width=720;cv.height=480;cv.setAttribute("aria-hidden","true");
    const name=document.createElement("span");name.className="theme-name";
    const label=document.createElement("span");label.textContent=t.label;name.appendChild(label);
    if(themeInSeason(t)){const s=document.createElement("span");s.className="theme-badge";s.textContent="季節";name.appendChild(s);}
    b.append(cv,name);
    b.addEventListener("click",()=>chooseTheme(t.id));
    b.addEventListener("keydown",e=>{
      if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseTheme(t.id);return;}
      // 矢印キーで隣のカードへ(ラジオボタンと同じ操作)
      const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
      if(!d)return;
      e.preventDefault();
      const cards=[...box.querySelectorAll(".theme-card")];
      const next=cards[(cards.indexOf(b)+d+cards.length)%cards.length];
      chooseTheme(next.dataset.theme);next.focus();
    });
    box.appendChild(b);
    paintThemeThumb(cv,t);
  });
  syncThemeCards();
}
function chooseTheme(id){
  const sel=document.getElementById("theme");
  if(sel.value===id)return;
  sel.value=id;
  sel.dispatchEvent(new Event("change",{bubbles:true}));   // 保存・計測・レース名の入れ替えは select 側で行う
}
function syncThemeCards(){
  const id=themeNow();
  document.querySelectorAll("#themeCards .theme-card").forEach(b=>{
    const on=b.dataset.theme===id;
    b.setAttribute("aria-checked",on?"true":"false");
    b.tabIndex=on?0:-1;
  });
}

