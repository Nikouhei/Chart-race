/* ===== クリスマステーマ(競馬風) =====
   雪の夜のコース。降る雪は snowT(描画ごとに dt を足す)だけで位置が決まるので、
   一時停止中は止まり、書き出しでも毎回同じ動きになる */
let snowT=0;
const rnd01=n=>{const v=Math.sin(n*12.9898)*43758.5453;return v-Math.floor(v);};
const wrapX=(x,span)=>((x%span)+span)%span;
/* 芝のコース(競馬場テーマ)。引数の ctx/W/H は外側の同名の変数を隠す。
   本番のキャンバスでもテーマ選びのサムネイルでも、同じ関数で描けるようにするため */
function drawTurfCourse(ctx,W,H,camX,R){
  // 空
  const sky=ctx.createLinearGradient(0,0,0,H*0.4);
  sky.addColorStop(0,"#a8d4e8");sky.addColorStop(1,"#dceef4");
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H*0.4);
  // 観客席(パララックス)
  drawStands(ctx,W,H,camX*0.4);
  // 芝
  const turf=ctx.createLinearGradient(0,H*0.42,0,H);
  turf.addColorStop(0,"#3f9457");turf.addColorStop(1,"#2a6e3d");
  ctx.fillStyle=turf;ctx.fillRect(0,H*0.42,W,H);
  // 芝の刈り模様
  ctx.fillStyle="rgba(255,255,255,.05)";
  for(let i=-1;i<10;i++){
    const x=((i*300-(camX%600))+600)%(W+600)-300;
    ctx.fillRect(x,H*0.42,150,H);
  }
  // ラチ(内柵)
  ctx.fillStyle="#f5f5f0";
  ctx.fillRect(0,H*0.435,W,6);
  for(let i=0;i<20;i++){
    const x=((i*140-(camX%140))+140)%(W+140)-70;
    ctx.fillRect(x,H*0.40,5,H*0.045);
  }
  // ハロン棒的な距離マーク&ゴール板
  if(R){
    const goalX=COURSE-camX;
    if(goalX>-100&&goalX<W+100){
      ctx.fillStyle="#d8d8d8";ctx.fillRect(goalX,H*0.30,8,H*0.62);
      ctx.font="bold 30px sans-serif";ctx.textAlign="center";
      ctx.save();ctx.translate(goalX+4,H*0.29);
      ctx.fillStyle="#fff";roundRect(ctx,-52,-40,104,38,5);ctx.fill();
      ctx.fillStyle="#b3402e";ctx.fillText("GOAL",0,-12);ctx.restore();
      // ゴール線
      ctx.fillStyle="rgba(255,255,255,.85)";
      for(let y=H*0.46;y<H*0.95;y+=24)ctx.fillRect(goalX,y,8,12);
    }
  }
}
function drawSnowNightCourse(ctx,W,H,camX,R){
  // 夜空と星
  const sky=ctx.createLinearGradient(0,0,0,H*0.42);
  sky.addColorStop(0,"#0f1b3d");sky.addColorStop(1,"#40598f");
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H*0.42);
  for(let i=0;i<46;i++){
    ctx.fillStyle=`rgba(255,255,240,${0.35+0.45*(0.5+0.5*Math.sin(snowT*2+i*1.7))})`;
    ctx.beginPath();ctx.arc(rnd01(i+1)*W,H*0.06+rnd01(i+50)*H*0.24,0.8+rnd01(i+99)*1.2,0,7);ctx.fill();
  }
  // 月
  const mr=H/720;
  ctx.fillStyle="rgba(255,248,220,.18)";ctx.beginPath();ctx.arc(W*0.84,H*0.15,46*mr,0,7);ctx.fill();
  ctx.fillStyle="#fff6d8";ctx.beginPath();ctx.arc(W*0.84,H*0.15,28*mr,0,7);ctx.fill();
  // 遠くの雪山(ゆっくり流れる)
  const off=camX*0.4;
  ctx.fillStyle="#c3d1e6";
  ctx.beginPath();ctx.moveTo(0,H*0.42);
  for(let x=0;x<=W+20;x+=20){
    const u=(x+off*0.5)/160;
    ctx.lineTo(x,H*0.31+Math.sin(u)*H*0.025+Math.sin(u*2.3)*H*0.012);
  }
  ctx.lineTo(W,H*0.42);ctx.closePath();ctx.fill();
  // もみの木の並木(観客席の代わり)。電飾がまたたく
  const span=96, total=Math.ceil(W/span)+2;
  const first=Math.floor(off/span);
  for(let k=0;k<total;k++){
    const idx=first+k;
    const x=idx*span-off+span*0.5;
    const h=H*(0.09+rnd01(idx*3.1+7)*0.05), base=H*0.425, w=h*0.62;
    for(let tier=0;tier<3;tier++){
      const ty=base-h*(tier*0.3), tw=w*(1-tier*0.25), th=h*0.48;
      ctx.fillStyle=tier%2?"#1f6b42":"#185a37";
      ctx.beginPath();ctx.moveTo(x-tw/2,ty);ctx.lineTo(x,ty-th);ctx.lineTo(x+tw/2,ty);ctx.closePath();ctx.fill();
      ctx.fillStyle="rgba(255,255,255,.9)";   // 枝に積もった雪
      ctx.beginPath();ctx.moveTo(x-tw*0.18,ty-th*0.64);ctx.lineTo(x,ty-th);ctx.lineTo(x+tw*0.18,ty-th*0.64);
      ctx.quadraticCurveTo(x,ty-th*0.56,x-tw*0.18,ty-th*0.64);ctx.fill();
    }
    const bulbs=["#ff4d4d","#ffd23f","#4dd0ff","#7cff6b","#ff8ad8"];
    for(let b=0;b<5;b++){
      const by=base-h*(0.12+b*0.15), bx=x+(b%2?1:-1)*w*(0.28-b*0.045);
      const on=Math.sin(snowT*3+idx*1.3+b*2.1)>-0.3;
      ctx.fillStyle=on?bulbs[(idx+b)%5]:"rgba(80,80,80,.6)";
      ctx.beginPath();ctx.arc(bx,by,2.6,0,7);ctx.fill();
    }
    if(idx%3===0){   // 星飾り
      ctx.fillStyle="#ffd84a";ctx.save();ctx.translate(x,base-h*0.96);ctx.beginPath();
      for(let p=0;p<10;p++){const r=p%2?2.6:6.5,a=-Math.PI/2+p*Math.PI/5;ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}
      ctx.closePath();ctx.fill();ctx.restore();
    }
  }
  // 雪のコース
  const snow=ctx.createLinearGradient(0,H*0.42,0,H);
  snow.addColorStop(0,"#eef4fb");snow.addColorStop(1,"#c9d7e8");
  ctx.fillStyle=snow;ctx.fillRect(0,H*0.42,W,H);
  ctx.fillStyle="rgba(110,140,185,.07)";   // そりの跡のような帯
  for(let i=-1;i<10;i++){
    const x=((i*300-(camX%600))+600)%(W+600)-300;
    ctx.fillRect(x,H*0.42,150,H);
  }
  // キャンディケインの柵
  ctx.fillStyle="#fff";ctx.fillRect(0,H*0.435,W,6);
  ctx.fillStyle="#d42a2a";
  for(let x=-(camX%16);x<W;x+=16)ctx.fillRect(x,H*0.435,7,6);
  for(let i=0;i<20;i++){
    const x=((i*140-(camX%140))+140)%(W+140)-70;
    ctx.fillStyle="#fff";ctx.fillRect(x,H*0.40,5,H*0.045);
    ctx.fillStyle="#d42a2a";
    for(let y=H*0.40;y<H*0.445;y+=8)ctx.fillRect(x,y,5,4);
  }
  // ゴール(キャンディケインの柱)
  if(R){
    const goalX=COURSE-camX;
    if(goalX>-100&&goalX<W+100){
      ctx.fillStyle="#fff";ctx.fillRect(goalX,H*0.30,8,H*0.62);
      ctx.fillStyle="#d42a2a";
      for(let y=H*0.30;y<H*0.92;y+=14)ctx.fillRect(goalX,y,8,7);
      ctx.font="bold 30px sans-serif";ctx.textAlign="center";
      ctx.save();ctx.translate(goalX+4,H*0.29);
      ctx.fillStyle="#fff";roundRect(ctx,-52,-40,104,38,5);ctx.fill();
      ctx.strokeStyle="#1e7a3c";ctx.lineWidth=3;roundRect(ctx,-52,-40,104,38,5);ctx.stroke();
      ctx.fillStyle="#c0262b";ctx.fillText("GOAL",0,-12);ctx.restore();
      ctx.fillStyle="rgba(212,42,42,.8)";
      for(let y=H*0.46;y<H*0.95;y+=24)ctx.fillRect(goalX,y,8,12);
    }
  }
}
// 降る雪。大きい粒ほど手前にあるので、カメラに合わせて速く流れる
function drawSnowfall(ctx,W,H,camX){
  ctx.fillStyle="rgba(255,255,255,.85)";
  // 本番のキャンバス(どの画面サイズでも高さ720以上)はそのまま。テーマ選びの小さなサムネイルだけ、粒を細かく少なくする
  const small=H<500, zk=small?0.4:1, n=small?28:110;
  for(let i=0;i<n;i++){
    const r=(0.9+rnd01(i+300)*2.6)*zk, depth=r/(3.5*zk);
    const sp=24+depth*55;
    const y=wrapX(rnd01(i+400)*(H+20)+snowT*sp,H+20)-10;
    const x=wrapX(rnd01(i+500)*(W+40)-camX*(0.15+depth*0.5)+Math.sin(snowT*0.9+i)*12,W+40)-20;
    ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();
  }
}
function drawStands(ctx,W,H,off){
  ctx.fillStyle="#c9c2b4";
  ctx.fillRect(0,H*0.30,W,H*0.12);
  ctx.fillStyle="#9a938a";
  for(let i=0;i<40;i++){
    const x=((i*80-(off%80))+80)%(W+80)-40;
    ctx.fillRect(x,H*0.31,50,H*0.10);
  }
  // 観客ドット
  for(let r=0;r<3;r++){
    for(let i=0;i<60;i++){
      const x=((i*40+r*13-(off%40))+40)%(W+40)-20;
      ctx.fillStyle=["#d9534f","#5bc0de","#f0ad4e","#eee","#333"][(i+r)%5];
      ctx.beginPath();ctx.arc(x,H*(0.325+r*0.028),3.2,0,7);ctx.fill();
    }
  }
}
function drawResults(R){
  const el=Math.min(1,(clockNow()-R.doneAt)/600);
  ctx.save();ctx.globalAlpha=el;
  ctx.fillStyle="rgba(8,20,12,.88)";
  const bw=560,n=R.horses.length;
  // 頭数が多い(最大16頭)場合、横型(16:9)など縦寸の狭いアスペクトでボードが画面をはみ出さないよう行間とアイコンを縮小
  const k=Math.min(1,(H*0.88-90)/(n*52));
  const rowH=52*k;
  const bh=90+n*rowH;
  const bx=W/2-bw/2,by=H/2-bh/2;
  roundRect(ctx,bx,by,bw,bh,14);ctx.fill();
  ctx.strokeStyle="#c9a227";ctx.lineWidth=3;
  roundRect(ctx,bx,by,bw,bh,14);ctx.stroke();
  const B=R.board||{title:_t("結果発表"),color:true,image:true,margin:true};
  ctx.fillStyle="#c9a227";ctx.font="bold 28px 'Hiragino Kaku Gothic ProN',sans-serif";
  ctx.textAlign="center";ctx.fillText(`― ${B.title} ―`,W/2,by+48);
  // 1〜3着は文字色と大きさで区別(金・銀・銅)。4着以下は従来どおり白24px
  const TOP3=[{c:"#ffd75e",s:30},{c:"#d7dee8",s:27},{c:"#e6a171",s:25}];
  R.horses.forEach((h,i)=>{
    const y=by+90+i*rowH;
    const top=i<3?TOP3[i]:null;
    const fc=top?top.c:"#fff",fs=(top?top.s:24)*k;
    ctx.textAlign="left";
    ctx.fillStyle=fc;
    ctx.font=`bold ${fs}px 'Hiragino Kaku Gothic ProN',sans-serif`;
    ctx.fillText(_t(`${i+1}着`),bx+40,y);
    let x=bx+118;
    if(B.color){
      ctx.fillStyle=h.color;
      ctx.beginPath();ctx.arc(x+12*k,y-9,12*k,0,7);ctx.fill();
      x+=34*k;
    }
    if(B.image&&h.imgCache&&h.imgCache.ok){
      const s=36*k;
      ctx.save();
      ctx.beginPath();ctx.arc(x+s/2,y-9,s/2,0,7);ctx.clip();
      ctx.drawImage(h.imgCache.el,x,y-9-s/2,s,s);
      ctx.restore();
      x+=s+10;
    }
    ctx.fillStyle=fc;
    ctx.font=`bold ${fs}px 'Hiragino Kaku Gothic ProN',sans-serif`;
    ctx.fillText(h.name,x,y);
    /* 着差(前の馬とのタイム差から競馬式表記)。
       閾値は「秒」ではなく「馬身」で持つ。以前は秒で直接切っていて、
       0.05秒=37px を「ハナ」と呼んでいた。画面の馬は体長120pxなので
       実際には1/3馬身あり、見た目より何段も小さく表記されていた
       (掲示板がハナとアタマだけで埋まっていた原因)。
       いまは画面上の間隔を馬体長で割った実数で判定する */
    if(B.margin&&i>0&&h.goalTime!=null){
      const HORSE_LEN=120;   // drawHorse の尻(-38)〜鼻先(77)。scale込みで約120px
      const d=(h.goalTime-R.horses[i-1].goalTime)*BASE_SPEED/HORSE_LEN;  // 馬身
      let m;
      if(d<0.08)m="ハナ";else if(d<0.18)m="アタマ";else if(d<0.35)m="クビ";
      else if(d<0.63)m="1/2馬身";else if(d<0.88)m="3/4馬身";
      else if(d<1.25)m="1馬身";else if(d<1.75)m="1.1/2馬身";
      else if(d<2.25)m="2馬身";else if(d<2.75)m="2.1/2馬身";
      else if(d<10)m=Math.round(d)+"馬身";
      else m="大差";
      ctx.font="14px 'Hiragino Kaku Gothic ProN',sans-serif";
      ctx.fillStyle="rgba(255,255,255,.6)";
      ctx.textAlign="right";
      ctx.fillText(_t(m),bx+bw-36,y);
    }
  });
  ctx.restore();
}

