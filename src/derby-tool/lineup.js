/* レース前の出走表(イベントモードの本番・リハーサル・体験版)。画面(tool.js)とは次の窓口だけでつなぐ。
   ・show(box, data) … スタート待ちの間、何度呼んでもよい(中身が変わったときだけ作り直す)
   ・hide()          … スタートしたら消す
   ・skip()          … 登場の演出の途中なら一覧まで飛ばして true
   ・busy()          … 登場の演出の途中かどうか
   ・reset()         … 本番を終えた
   data = {style:"program"|"ticker"|"parade", en, title, sub, kicker, runners:[{no,name,bg,fg}], crest, onIntro, onStep}
   番組表は、日本語は縦書きの出馬表、英語は横書きの Official Program(英語圏の番組表は上から下へ1頭1行)。 */
const Lineup=(()=>{
  let root=null,area=null,timers=[],key="",stageKey="",busy=false,finishNow=null,observer=null,refit=null;
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
  const wait=(ms,fn)=>timers.push(setTimeout(fn,ms));
  const stop=()=>{timers.forEach(clearTimeout);timers=[];busy=false;finishNow=null;refit=null;};

  function mount(box){
    if(root)return;
    root=el("div","lineup");root.hidden=true;
    area=el("div","lu-area");
    root.appendChild(area);
    box.insertBefore(root,box.firstChild);   // 札・スタート・操作バー・確認の窓より下に敷く
    root.addEventListener("click",()=>{if(busy&&finishNow)finishNow();});
    if(window.ResizeObserver){observer=new ResizeObserver(()=>{if(refit)refit();});observer.observe(area);}
  }

  /* 縦組みの中の短い数字(2桁まで、「1/3」のような組)は、横に並べて1字分にする */
  function vtext(node,text){
    String(text).split(/(\d{1,2}\/\d{1,2}|\d+)/).forEach((part,i)=>{
      if(!part)return;
      const short=i%2&&(part.length===2||part.indexOf("/")>0);
      node.appendChild(short?el("span","lu-tcy",part):document.createTextNode(part));
    });
    return node;
  }

  function plate(r){
    const p=el("div","lu-no",String(r.no));
    p.style.background=r.bg;p.style.color=r.fg;
    return p;
  }
  /* 枠に収まるまで文字を小さくする。max は CSS が決めた大きさ */
  function fit(node,vertical){
    node.style.fontSize="";
    let s=parseFloat(getComputedStyle(node).fontSize)||16;
    const over=()=>vertical?node.scrollHeight>node.clientHeight+1:node.scrollWidth>node.clientWidth+1;
    for(let i=0;i<60&&s>8&&over();i++){s-=Math.max(.5,s*.04);node.style.fontSize=s+"px";}
  }
  function fitAll(list){
    refit=()=>list.forEach(([n,v])=>fit(n,v));
    refit();
  }

  function titleCard(d){
    const t=el("div","lu-title");
    if(d.crest){const img=el("img","lu-crest");img.src=d.crest;img.alt="";t.appendChild(img);}
    const big=el("div","lu-big",d.title);
    t.append(el("div","lu-kicker",d.kicker),el("div","lu-rule"),big,el("div","lu-rule"));
    if(d.sub)t.appendChild(el("div","lu-kicker lu-sub",d.sub));
    area.appendChild(t);
    fit(big,false);
    return t;
  }

  /* 番組表(日本語): 縦書き。右の1番から左へ */
  function programJa(d,instant){
    const paper=el("div","lu-paper"),spine=el("div","lu-spine"),cols=el("div","lu-cols");
    const head=el("div","lu-v lu-heat",d.title.replace(/\s+/g,""));
    spine.append(head,vtext(el("div","lu-v lu-spine-sub"),[d.kicker,d.sub].filter(Boolean).join("　")));
    const n=d.runners.length;
    cols.style.setProperty("--n",n);cols.style.setProperty("--n-narrow",n>8?Math.ceil(n/2):n);
    paper.classList.toggle("is-few",n<=8);
    const names=d.runners.map((r,i)=>{
      const c=el("div","lu-col");c.style.animationDelay=(instant?0:.55+i*.09)+"s";
      const nm=vtext(el("div","lu-vname"),r.name.replace(/ +/g,"　"));
      if(/^[\x20-\x7e]+$/.test(r.name))nm.classList.add("is-latin");   // 英字だけの名前は、寝かせて組む
      c.append(plate(r),nm);cols.appendChild(c);return nm;
    });
    paper.append(spine,cols);area.appendChild(paper);
    fitAll([[head,true],...names.map(x=>[x,true])]);
    return 700+n*90+500;
  }

  /* 番組表(英語): 横書きの Official Program。左の列の上から下へ、次に右の列 */
  function programEn(d,instant){
    const card=el("div","lu-card"),head=el("header"),grid=el("div","lu-rows");
    const n=d.runners.length,per=n>8?Math.ceil(n/2):n;
    const h=el("div","lu-card-title",d.title);
    const meta=el("div","lu-card-meta");
    meta.append(el("span",null,d.kicker),el("span",null,n+" Runners"));
    head.append(el("div","lu-card-brand","Official Program"+(d.sub?" · "+d.sub:"")),h,meta);
    grid.style.setProperty("--per",per);
    grid.classList.toggle("is-single",n<=8);
    const names=d.runners.map((r,i)=>{
      const row=el("div","lu-line");row.style.animationDelay=(instant?0:.45+i*.07)+"s";
      const nm=el("div","lu-ename",r.name);
      row.append(plate(r),nm);grid.appendChild(row);return nm;
    });
    card.append(head,grid);area.appendChild(card);
    fitAll([[h,false],...names.map(x=>[x,false])]);
    return 500+n*70+600;
  }

  /* 中継テロップ */
  function ticker(d,instant){
    const tv=el("div","lu-tv"),head=el("header"),grid=el("div","lu-grid");
    const n=d.runners.length,per=n>8?Math.ceil(n/2):n;
    const h=el("div","lu-tv-title",d.en?d.title+" — The Field":d.title+"　出走表");
    head.append(h,el("div","lu-tv-meta",[d.single?"":d.kicker,d.sub].filter(Boolean).join(d.en?" · ":"　")));
    grid.style.setProperty("--per",per);
    grid.classList.toggle("is-single",n<=8);
    const names=d.runners.map((r,i)=>{
      const row=el("div","lu-row");row.style.animationDelay=(instant?0:.3+i*.09)+"s";
      const nm=el("div","lu-hname",r.name);
      row.append(plate(r),nm);grid.appendChild(row);return nm;
    });
    tv.append(head,grid);
    if(!instant)tv.appendChild(el("div","lu-sheen"));
    area.appendChild(tv);
    fitAll([[h,false],...names.map(x=>[x,false])]);
    return 400+n*90+800;
  }

  /* 1頭ずつ紹介: 大きく紹介してから、中継テロップの一覧にまとめる */
  function parade(d){
    const solo=el("div","lu-solo"),band=el("div","lu-band"),one=el("div","lu-one"),chips=el("div","lu-chips");
    if(d.en)solo.appendChild(el("div","lu-parade-head","Post Parade"));
    solo.append(band,one);area.append(solo,chips);
    const n=d.runners.length,step=n>8?1500:1800;
    const toList=()=>{stop();area.textContent="";ticker(d,false);};
    finishNow=toList;busy=true;
    d.runners.forEach((r,i)=>wait(i*step,()=>{
      one.textContent="";
      const who=el("div","lu-who"),nm=el("div","lu-who-name",r.name);
      who.append(el("div","lu-who-no",d.en?"No. "+r.no:r.no+"番"),nm);
      one.append(plate(r),who);
      refit=()=>fit(nm,false);refit();
      if(d.onStep)d.onStep();
      wait(step-450,()=>{const c=el("div","lu-chip");c.append(plate(r),el("span",null,r.name));chips.appendChild(c);});
    }));
    wait(n*step+700,toList);
  }

  function body(d,instant){
    area.textContent="";
    if(d.style==="parade"){if(instant)ticker(d,true);else parade(d);return;}
    const ms=d.style==="ticker"?ticker(d,instant):d.en?programEn(d,instant):programJa(d,instant);
    if(instant)return;
    busy=true;finishNow=()=>{stop();body(d,true);};
    wait(ms,()=>{busy=false;finishNow=null;});
  }

  function show(box,d){
    mount(box);
    const stage=d.style+"|"+d.title+"|"+d.sub;
    const next=stage+"|"+d.en+"|"+d.kicker+"|"+d.runners.map(r=>r.no+":"+r.name+":"+r.bg).join(",");
    const visible=!root.hidden&&!root.classList.contains("is-out");
    if(visible&&next===key)return false;
    const instant=stage===stageKey;   // 同じレースを出し直すとき(欠席者の除外・やり直し)は、登場の演出を省く
    stop();key=next;stageKey=stage;
    root.hidden=false;root.classList.remove("is-out");
    root.classList.toggle("is-instant",instant);
    root.dataset.style=d.style;
    if(instant){body(d,true);return true;}
    area.textContent="";
    const card=titleCard(d);
    if(d.onIntro)d.onIntro();
    refit=()=>{const b=card.querySelector(".lu-big");if(b)fit(b,false);};
    busy=true;finishNow=()=>{stop();body(d,true);};
    wait(2100,()=>card.classList.add("is-out"));
    wait(2500,()=>{stop();body(d,false);});
    return true;
  }
  function hide(){
    if(!root||root.hidden||root.classList.contains("is-out"))return;
    stop();root.classList.add("is-out");
    wait(500,()=>{root.hidden=true;area.textContent="";key="";});
  }
  function skip(){
    if(!busy||!finishNow)return false;
    finishNow();return true;
  }
  function reset(){
    stop();key="";stageKey="";
    if(root){root.hidden=true;area.textContent="";}
  }
  return{show,hide,skip,reset,busy:()=>busy};
})();
