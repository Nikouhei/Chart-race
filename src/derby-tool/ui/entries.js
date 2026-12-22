const MIN_ENTRIES=2,MAX_ENTRIES=16;
const addEntryBtn=document.getElementById("addEntry");
/* 脚質。道中の並びを決める設定で、使うのはリアル競馬風(3D)だけ。
   競馬風(2D)は展開を毎回ランダムに作るので参照しないが、値は共通で保持する */
const STYLES=[["auto","自動"],["oonige","大逃げ"],["nige","逃げ"],
  ["senko","先行"],["sashi","差し"],["oikomi","追込"]];
const STYLE_VALUES=STYLES.map(s=>s[0]);
/* 毛色(リアル競馬風の「リアル」パターン専用)。
   馬体色 e.color は競馬風とリアルの「カラー」パターンが共有する自由色で、
   4毛色はそれとは別軸なので e.coat に分けて持つ。こうしておくと
   毛色を選んでも競馬風で決めた色が壊れない。
   選択肢の実体(色と名前)は real3d.js の COATS が持っているので、
   読み込み後に refreshCoatUI() で流し込む(テーブルを二重管理しないため) */
const COAT_FALLBACK="#702918";   // 鹿毛。real3d.js 未読み込み時の暫定値
const entriesEl=document.getElementById("entries");
let entries=[];
let dragIdx=null;
/* 追加する馬の既定の名前と色は「まだ使われていないもの」から選ぶ。
   位置だけで決めると、途中の馬を消してから追加したときに同じ名前・同じ色が
   2頭並んでしまう(16頭を見分けるのが目的なので、色の重複は特に困る) */
function unusedDefault(list,used,fallback){
  const taken=new Set(used);
  return list.find(v=>!taken.has(v)) || fallback;
}
/* 出走馬の識別子。抽選の結果(着順)は並び順ではなく id で持つので、
   名前や色を直しても同じ馬として扱え、足す・消すと顔ぶれが変わったと分かる */
function newEntryId(){
  return "e"+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
}
function addEntry(name){
  if(entries.length>=MAX_ENTRIES)return;
  const e={
    id:newEntryId(),
    name:name||unusedDefault(DEFAULT_NAMES,entries.map(x=>x.name),nameFor(entries.length)),
    color:unusedDefault(DEFAULT_COLORS,entries.map(x=>x.color),DEFAULT_COLORS[entries.length%DEFAULT_COLORS.length]),
    img:null,gate:entries.length+1,style:"auto",coat:null};
  entries.push(e);render();
}
function normalizeGates(){
  // 欠番を詰めて1..nに正規化(削除後など)
  const sorted=[...entries].sort((a,b)=>a.gate-b.gate);
  sorted.forEach((e,i)=>e.gate=i+1);
}
// 属性値に差し込む文字列の無害化（貼り付け名やlocalStorage復元値がHTMLとして解釈されるのを防ぐ）
function escAttrHR(v){
  return String(v ?? "").replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}
function render(){
  normalizeGates();
  entriesEl.innerHTML="";
  entries.forEach((e,i)=>{
    const row=document.createElement("div");row.className="entry";
    // 枠番は数字だけ。「◯枠」だと16頭ぶんの行が横に入りきらない(意味は見出しのiで補足)
    const gateOpts=entries.map((_,g)=>`<option value="${g+1}" ${e.gate===g+1?"selected":""}>${g+1}</option>`).join("");
    const styleOpts=STYLES.map(([v,label])=>`<option value="${v}" ${e.style===v?"selected":""}>${label}</option>`).join("");
    // ランダムのときは順位が抽選で決まる。結果が見えないよう「?」にして、並べ替えもできなくする
    const rnd=isRandomOrder();
    row.innerHTML=`<div class="grip${rnd?" locked":""}" title="${rnd?"順位はランダムで決まるので、並べ替えはできません":"ドラッグで最終順位を入れ替え"}">⠿</div>
      <div class="rank">${rnd?"?":i+1}</div>
      <div class="avatar" title="アイコン画像を設定">${e.img?"":"<svg viewBox=\"0 0 24 24\" width=\"1.3em\" height=\"1.3em\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3.5\" y=\"5\" width=\"17\" height=\"14\" rx=\"2\"/><circle cx=\"8.5\" cy=\"10\" r=\"1.5\"/><path d=\"M20.5 15.5l-4.5-4.5-7.5 8\"/></svg>"}</div>
      <input type="text" value="${escAttrHR(e.name)}" maxlength="10">
      <input type="color" value="${escAttrHR(e.color)}" title="馬体色">
      <select class="coat" title="毛色"></select>
      <select class="gate" title="出走枠">${gateOpts}</select>
      <select class="style" title="脚質">${styleOpts}</select>
      <button class="del" title="削除">✕</button>`;
    fillCoatSelect(row.querySelector(".coat"),e,i);
    const av=row.querySelector(".avatar");
    if(e.img)av.style.backgroundImage=`url("${String(e.img).replace(/["\\]/g,"")}")`;
    av.onclick=()=>{
      const f=document.createElement("input");f.type="file";f.accept="image/*";
      f.onchange=()=>{const r=new FileReader();r.onload=()=>{e.img=r.result;e.imgEl=null;render();};r.readAsDataURL(f.files[0]);};
      f.click();
    };
    const nameInput=row.querySelector("input[type=text]");
    nameInput.oninput=ev=>{e.name=ev.target.value;saveState();};
    nameInput.onfocus=()=>row.classList.add("name-editing");
    nameInput.onblur=()=>row.classList.remove("name-editing");
    row.querySelector("input[type=color]").oninput=ev=>{e.color=ev.target.value;saveState();};
    row.querySelector(".coat").onchange=ev=>{
      e.coat=ev.target.value;
      paintCoatSwatch(ev.target);
      saveState();
      pushCoatsToReal();   // 見た目だけの変更なのでレースは作り直さない
    };
    row.querySelector(".gate").onchange=ev=>{
      // 選んだ枠を持っている馬と入れ替え
      const g=+ev.target.value;
      const other=entries.find(x=>x!==e&&x.gate===g);
      if(other)other.gate=e.gate;
      e.gate=g;render();
    };
    row.querySelector(".style").onchange=ev=>{e.style=ev.target.value;saveState();};
    const del=row.querySelector(".del");
    del.disabled=entries.length<=MIN_ENTRIES;
    if(del.disabled)del.title=`出走馬は${MIN_ENTRIES}頭以上必要です`;
    del.onclick=()=>{
      if(entries.length<=MIN_ENTRIES)return;
      entries.splice(i,1);render();
    };
    // ── グリップのドラッグで最終順位を入れ替え(Pointer Eventsでマウス/タッチ両対応) ──
    row.querySelector(".grip").addEventListener("pointerdown",ev=>{
      if(rnd)return;   // ランダムの間は順位を動かさない
      ev.preventDefault();
      const pid=ev.pointerId;
      dragIdx=[...entriesEl.children].indexOf(row);
      row.classList.add("dragging");
      document.body.classList.add("umarace-grabbing");
      const startY=ev.clientY;
      const startOffsetTop=row.offsetTop;
      /* 設定列は高さが固定でスクロールする。掴んだまま端に寄せたら
         列を自動でスクロールさせないと、画面外の順位(16位→1位など)へ運べない。
         スクロールした分だけ座標がずれるので、開始時の位置を控えて差し引く */
      const scroller=row.closest(".side-steps");
      const startScroll=scroller?scroller.scrollTop:0;
      const EDGE=48;      // 端からこの距離に入ったらスクロールを始める[px]
      const SPEED=14;     // 1フレームあたりの最大スクロール量[px]
      // insertBeforeで行を移動するとgripのpointer captureが失われることがあるため、
      // captureに頼らずwindowでpointermoveを受け、rAFでフレーム毎にまとめて処理する
      let lastY=startY,raf=null,autoScrolling=false;
      const autoScroll=()=>{
        if(!scroller)return 0;
        const b=scroller.getBoundingClientRect();
        let d=0;
        if(lastY<b.top+EDGE)         d=-SPEED*Math.min(1,(b.top+EDGE-lastY)/EDGE);
        else if(lastY>b.bottom-EDGE) d= SPEED*Math.min(1,(lastY-(b.bottom-EDGE))/EDGE);
        if(!d)return 0;
        const before=scroller.scrollTop;
        scroller.scrollTop=before+d;
        return scroller.scrollTop-before;   // 端で止まったら0
      };
      const update=()=>{
        raf=null;
        if(dragIdx===null)return;
        const moved=autoScroll();
        // 端に留まっている間はスクロールし続けたいので、動いたら次フレームも回す
        autoScrolling=moved!==0;
        /* 掴んだ行の目標位置(静的レイアウト座標)。判定・追従ともtransformの影響を受けないoffsetTop基準にする。
           リストの外へ出さないよう必ず挟み込む。transform はスクロール領域を押し広げるので、
           制限しないと「行が下へ伸びる→さらにスクロールできる」の繰り返しで自動スクロールが止まらなくなる */
        const scrolled=(scroller?scroller.scrollTop:0)-startScroll;
        const maxTop=Math.max(0,entriesEl.offsetHeight-row.offsetHeight);
        const desiredTop=Math.max(0,Math.min(maxTop,startOffsetTop+(lastY-startY)+scrolled));
        const center=desiredTop+row.offsetHeight/2;
        const rows=[...entriesEl.children];
        let to=0;
        rows.forEach((r,j)=>{
          if(r===row)return;
          if(center>r.offsetTop+r.offsetHeight/2)to=j<dragIdx?j+1:j;
        });
        if(to!==dragIdx){
          // FLIP: 押しのけられる行の現在の見た目位置を記録し、DOM移動後にスライドさせる
          const prev=new Map(rows.map(r=>[r,r.getBoundingClientRect().top]));
          const moved=entries.splice(dragIdx,1)[0];
          entries.splice(to,0,moved);
          entriesEl.insertBefore(row,entriesEl.children[to+(to>dragIdx?1:0)]||null);
          dragIdx=to;
          [...entriesEl.children].forEach((r,j)=>r.querySelector(".rank").textContent=j+1);
          [...entriesEl.children].forEach(r=>{
            if(r===row)return;
            r.style.transition="none";r.style.transform="";
            const dy=prev.get(r)-r.getBoundingClientRect().top;
            if(dy){
              r.style.transform=`translateY(${dy}px)`;
              r.offsetHeight;
              r.style.transition="";r.style.transform="";
            }else{
              r.style.transition="";
            }
          });
        }
        // 掴んだ行はスロットが変わっても指に貼り付いたまま
        row.style.transform=`translateY(${desiredTop-row.offsetTop}px) scale(1.02)`;
        // 指を止めたままでも端に寄せている間はスクロールを続ける
        if(autoScrolling&&raf===null)raf=requestAnimationFrame(update);
      };
      const onMove=mv=>{
        if(mv.pointerId!==pid)return;
        lastY=mv.clientY;
        if(raf===null)raf=requestAnimationFrame(update);
      };
      const onUp=mv=>{
        if(mv.pointerId!==pid)return;
        window.removeEventListener("pointermove",onMove);
        window.removeEventListener("pointerup",onUp);
        window.removeEventListener("pointercancel",onUp);
        if(raf!==null){cancelAnimationFrame(raf);raf=null;}
        document.body.classList.remove("umarace-grabbing");
        row.style.transform="";
        dragIdx=null;render();
      };
      window.addEventListener("pointermove",onMove);
      window.addEventListener("pointerup",onUp);
      window.addEventListener("pointercancel",onUp);
    });
    entriesEl.appendChild(row);
  });
  // 上限はボタンの文言で説明せず、押せなくなることで伝える(頭数の範囲は見出しのiに記載)
  addEntryBtn.disabled=entries.length>=MAX_ENTRIES;
  addEntryBtn.title=addEntryBtn.disabled?`出走馬は${MAX_ENTRIES}頭までです`:"";
  syncOrderUI();
  saveState();
}
addEntryBtn.onclick=()=>addEntry();

