/* ---- 出走前シーンの装飾画像 ----
   冠飾りと月桂樹は Canvas では出せない質感なので画像で持つ。
   動画書き出しは new VideoFrame(canvas) でキャンバスを直接読むため、別オリジンの
   画像を1枚でも描くとキャンバスが汚染されて書き出しごと失敗する。
   必ず同じサイトの assets/ から読むこと(外部URL・CDNは不可) */
const DECOR_SRC={
  crest  :"assets/decor/crest.webp",
  laurelL:"assets/decor/laurel-left.webp",
  laurelR:"assets/decor/laurel-right.webp",
};
const decorImgs={};
let decorLoading=null;
/* 読めた画像だけ返す。まだ/読めなければ null で、呼び出し側が Canvas 描画に下げる */
function decorImg(key){
  const im=decorImgs[key];
  return (im&&im.complete&&im.naturalWidth)?im:null;
}
/* ファンファーレを選んでいるときだけ要る絵なので、音の先読みと同じ時機に呼ぶ */
function prefetchDecor(){
  if(decorLoading)return decorLoading;
  decorLoading=Promise.all(Object.keys(DECOR_SRC).map(key=>new Promise(res=>{
    const im=new Image();
    im.onload=()=>{decorImgs[key]=im;res();};
    im.onerror=()=>res();            // 1枚落ちても残りは使う
    im.src=DECOR_SRC[key];
  }))).then(()=>{
    /* 板は1回描いて使い回すので、後から絵が届いたぶんは描き直させる。
       競馬風は R.introCard、リアル競馬風は real3d.js 側のテクスチャ */
    if(race)race.introCard=null;
    if(real3dReady&&window.Real3D&&Real3D.invalidateIntro)Real3D.invalidateIntro();
  });
  return decorLoading;
}

/* ---- 金のメタリック。上が光って中央で濃く落ち、下でまた明るくなる ----
   JRAの重賞タイトルロゴの金はどれもこの折り返しを持っている */
function goldGrad(g,y0,y1){
  const gr=g.createLinearGradient(0,y0,0,y1);
  gr.addColorStop(0.00,"#fffdf0");
  gr.addColorStop(0.16,"#f8e7ad");
  gr.addColorStop(0.40,"#e0b954");
  gr.addColorStop(0.50,"#9d6c16");   // 中央の濃い折り返し
  gr.addColorStop(0.58,"#d8a93c");
  gr.addColorStop(0.80,"#faeec1");
  gr.addColorStop(1.00,"#bb8a22");
  return gr;
}
/* 細い金。帯や罫線のように面積が小さいところ用(文字と同じ段数だと潰れる) */
function goldLine(g,y0,y1){
  const gr=g.createLinearGradient(0,y0,0,y1);
  gr.addColorStop(0,"#f3dc93");gr.addColorStop(.5,"#c9a227");gr.addColorStop(1,"#8a6414");
  return gr;
}

/* ---- 多重縁取りの金文字 ----
   外側から 墨 → 濃金 → 明金 の順に細くしながら重ね、最後に金グラデで塗る。
   書体を太くするのではなく縁取りで太らせるので、フォントを足さずに重さが出る */
function goldText(g,text,x,y,fs,font){
  g.save();
  g.font=font(fs);
  g.textAlign="center";g.textBaseline="middle";
  g.lineJoin="round";g.miterLimit=2;
  const strokes=[[fs*0.23,"#140d03"],[fs*0.145,"#5b3d0b"],[fs*0.060,"#f6e3a4"]];
  // 影は一番外の縁にだけ乗せる(全部に乗せると輪郭がにじむ)
  g.shadowColor="rgba(0,0,0,.8)";g.shadowBlur=fs*0.26;g.shadowOffsetY=fs*0.07;
  for(let i=0;i<strokes.length;i++){
    g.lineWidth=strokes[i][0];g.strokeStyle=strokes[i][1];
    g.strokeText(text,x,y);
    if(i===0){g.shadowColor="transparent";g.shadowBlur=0;g.shadowOffsetY=0;}
  }
  g.fillStyle=goldGrad(g,y-fs*0.64,y+fs*0.64);
  g.fillText(text,x,y);
  // 上半分だけに白をうっすら重ねて、金属のハイライトにする
  g.save();
  g.beginPath();g.rect(x-fs*12,y-fs*0.70,fs*24,fs*0.46);g.clip();
  const hi=g.createLinearGradient(0,y-fs*0.70,0,y-fs*0.24);
  hi.addColorStop(0,"rgba(255,255,255,.62)");hi.addColorStop(1,"rgba(255,255,255,0)");
  g.fillStyle=hi;g.fillText(text,x,y);
  g.restore();
  g.restore();
}

/* ---- 月桂樹の枝 ----
   dir=-1 で左、1 で右。タイトルの脇に沿って立ち上がる枝に、
   先の尖った葉を交互に付ける。画像を足さない(= 読み込みを増やさない)ための
   Canvas 描画で、幅 r・高さ 2r ほどの範囲に収まる */
function laurel(g,cx,cy,r,dir){
  // 枝は内側の下から外へふくらみ、内側の上へ戻る二次曲線
  const P0=[r*0.10, r*0.90], P1=[r*1.05, r*0.02], P2=[r*0.16,-r*0.92];
  const at=t=>{
    const u=1-t;
    return [u*u*P0[0]+2*u*t*P1[0]+t*t*P2[0], u*u*P0[1]+2*u*t*P1[1]+t*t*P2[1]];
  };
  const tangent=t=>{
    const x=2*(1-t)*(P1[0]-P0[0])+2*t*(P2[0]-P1[0]);
    const y=2*(1-t)*(P1[1]-P0[1])+2*t*(P2[1]-P1[1]);
    return Math.atan2(y,x);
  };
  /* 先の尖った葉。両端が尖った木の葉形を原点から len だけ伸ばす */
  const leaf=(len,wid)=>{
    g.beginPath();
    g.moveTo(0,0);
    g.quadraticCurveTo(len*0.40,-wid,len,0);
    g.quadraticCurveTo(len*0.40, wid,0,0);
    g.closePath();
  };
  g.save();
  g.translate(cx,cy);g.scale(dir,1);
  // 枝
  g.save();
  g.shadowColor="rgba(0,0,0,.5)";g.shadowBlur=r*0.09;g.shadowOffsetY=r*0.025;
  g.beginPath();
  g.moveTo(P0[0],P0[1]);g.quadraticCurveTo(P1[0],P1[1],P2[0],P2[1]);
  g.strokeStyle="#a87c1c";g.lineWidth=Math.max(1.1,r*0.055);g.lineCap="round";g.stroke();
  g.restore();
  // 葉。枝の接線に対して外向きに開く角度で、上へ行くほど小さくする
  const N=11;
  for(let i=0;i<N;i++){
    const t=0.05+0.92*(i/(N-1));
    const [px,py]=at(t);
    const ang=tangent(t);
    const side=i%2?1:-1;                 // 枝の外側と内側に交互に出す
    const len=r*(0.72-0.30*t)*(side>0?1:0.84);
    const wid=len*0.34;
    g.save();
    g.translate(px,py);
    g.rotate(ang+side*0.62);
    const lg=g.createLinearGradient(0,-wid,len*0.5,wid);
    lg.addColorStop(0,"#fff6d4");lg.addColorStop(.45,"#dcae3d");lg.addColorStop(1,"#7e5309");
    g.fillStyle=lg;
    leaf(len,wid);g.fill();
    g.strokeStyle="rgba(52,32,3,.45)";g.lineWidth=Math.max(.7,r*0.012);g.stroke();
    // 葉脈
    g.beginPath();g.moveTo(len*0.08,0);g.lineTo(len*0.88,0);
    g.strokeStyle="rgba(255,246,212,.45)";g.lineWidth=Math.max(.6,r*0.008);g.stroke();
    g.restore();
  }
  // 根元の実
  const [bx,by]=at(0.02);
  g.beginPath();g.arc(bx,by,r*0.055,0,Math.PI*2);
  g.fillStyle="#f3dc93";g.fill();
  g.restore();
}

/* ---- 「出馬表」の細い金帯 ---- */
function goldRibbon(g,cx,y,halfW,fs,label,font){
  g.save();
  g.strokeStyle=goldLine(g,y-1,y+1);
  g.lineWidth=Math.max(1,fs*0.07);
  g.font=font(fs);g.textAlign="center";g.textBaseline="middle";
  const tw=g.measureText(label).width, gap=tw/2+fs*0.95;
  for(const s of [-1,1]){
    g.beginPath();
    g.moveTo(cx+s*gap,y);g.lineTo(cx+s*halfW,y);g.stroke();
    // 線の端の小さなひし形
    const d=fs*0.22, dx=cx+s*halfW;
    g.beginPath();g.moveTo(dx,y-d);g.lineTo(dx+s*d,y);g.lineTo(dx,y+d);g.lineTo(dx-s*d,y);
    g.closePath();g.fillStyle=goldLine(g,y-d,y+d);g.fill();
  }
  g.shadowColor="rgba(0,0,0,.7)";g.shadowBlur=fs*0.3;
  g.lineJoin="round";g.lineWidth=fs*0.22;g.strokeStyle="#140d03";
  g.strokeText(label,cx,y);
  g.shadowColor="transparent";g.shadowBlur=0;
  g.fillStyle=goldGrad(g,y-fs*0.6,y+fs*0.6);
  g.fillText(label,cx,y);
  g.restore();
}

/* ---- 四隅の飾り ---- */
function cornerMark(g,x,y,s,sx,sy){
  g.save();
  g.translate(x,y);g.scale(sx,sy);
  g.strokeStyle=goldLine(g,0,s);g.lineWidth=Math.max(1,s*0.10);g.lineCap="round";
  g.beginPath();g.moveTo(0,s);g.lineTo(0,s*0.3);g.quadraticCurveTo(0,0,s*0.3,0);g.lineTo(s,0);
  g.stroke();
  g.restore();
}

/* =====================================================================
   出馬表の板
   並びは着順ではなく馬番順(結果がばれないように)。
   place="bottom" で下寄せ。リアル競馬風はゲートの正面から馬の顔を映すので、
   板を中央に置くと顔の列にちょうど重なってしまう
   ===================================================================== */
function paintIntroCard(g,w,h,place){
  const k=Math.min(w,h)/720;
  const font=(px)=>`bold ${Math.round(px)}px 'Hiragino Kaku Gothic ProN','Noto Sans JP',sans-serif`;
  const list=entries.map((e,i)=>({gate:+e.gate||(i+1),name:e.name||nameFor(i),color:e.color||"#888"}))
    .sort((a,b)=>a.gate-b.gate);
  const n=list.length;
  const cols=(n>8&&w>=h)?2:1;
  const rows=Math.ceil(n/cols);
  const gap=16*k, headH=42*k;
  const crestImg=decorImg("crest");       // タイトルの上に置く冠飾り
  const lL=decorImg("laurelL"), lR=decorImg("laurelR");   // タイトルの左右の月桂樹

  /* レース名と装飾は板の外(上)に置く。参考にしたJRAの重賞タイトルも、
     ロゴは中継映像の上に直接浮いていて枠には入っていない。

     主役はレース名なので、まず文字の大きさを決め、装飾をそれに合わせる。
     基準の大きさは画面の短辺(k)で決まり、横にはみ出すぶんだけ縮める。
     同じ文字数でも 16:9 は横に余裕があるぶん 9:16 より大きく出る */
  const title=document.getElementById("raceName").value||_t("ランキング杯");
  const LAUREL_H=1.18;                    // 月桂樹の高さ = 文字の大きさの何倍か
  const blockWidth=(size)=>{
    g.font=font(size);
    const t=g.measureText(title).width, lh=size*LAUREL_H, pad=size*0.26;
    const wl=lL?lh*lL.width/lL.height+pad:0;
    const wr=lR?lh*lR.width/lR.height+pad:0;
    return t+wl+wr;
  };
  let fs=62*k;
  while(fs>16*k&&blockWidth(fs)>w*0.92)fs-=k;
  g.font=font(fs);
  const tw=g.measureText(title).width;
  const lh=fs*LAUREL_H, pad=fs*0.26;
  const lwL=lL?lh*lL.width/lL.height:0, lwR=lR?lh*lR.width/lR.height:0;
  const titleH=Math.max(fs*1.5,lh);       // タイトル行の高さ(月桂樹も入る)

  /* 冠飾りは横2.9:縦1。幅を広げると高さも増えて出馬表の行を押しつぶすので、
     高さを画面の22%までに抑える。幅はタイトルの広がりに合わせる */
  const crestAR=crestImg?crestImg.height/crestImg.width:0;
  const crestW=crestImg
    ?Math.min(Math.max((tw+lwL+lwR)*0.92,w*0.26),w*0.72,h*0.22/crestAR)
    :0;
  const crestH=crestW*crestAR;
  const crestOverlap=-fs*0.10;            // 冠飾りとタイトルの間の空き(負=重ねない)
  const headBlockH=(crestImg?crestH-crestOverlap:0)+titleH;

  const maxRowH=46*k;
  const rowH=Math.min(maxRowH,(h*0.90-headBlockH-gap-headH-30*k)/rows);
  const colW=cols===2?Math.min(w*0.42,470*k):Math.min(w*0.84,520*k);
  const bw=colW*cols+(cols===2?30*k:0)+60*k;
  const bh=headH+rows*rowH+30*k;
  const bx=(w-bw)/2;
  // 装飾・タイトル・板はひとまとまりとして置く(下寄せもこのまとまりごと動かす)
  const totalH=headBlockH+gap+bh;
  const topY=place==="bottom" ? Math.max((h-totalH)/2, h-totalH-26*k) : (h-totalH)/2;
  const by=topY+headBlockH+gap;
  const ty=topY+(crestImg?crestH-crestOverlap:0)+titleH*0.52;   // タイトルの中心

  g.save();
  /* 背景(レースの映像)は暗くしない。板も半透明にして、後ろの馬が透けて見えるようにする。
     上を少し濃くして、タイトルの金が沈まないようにしている */
  const bg=g.createLinearGradient(0,by,0,by+bh);
  bg.addColorStop(0,"rgba(8,14,10,.66)");
  bg.addColorStop(.38,"rgba(6,16,11,.52)");
  bg.addColorStop(1,"rgba(5,12,8,.56)");
  g.fillStyle=bg;
  roundRect(g,bx,by,bw,bh,14*k);g.fill();
  // 金の二重枠。外は太く、内は細い髪の毛線
  g.strokeStyle=goldLine(g,by,by+bh);g.lineWidth=3*k;
  roundRect(g,bx,by,bw,bh,14*k);g.stroke();
  g.strokeStyle="rgba(255,240,196,.34)";g.lineWidth=1*k;
  roundRect(g,bx+5*k,by+5*k,bw-10*k,bh-10*k,10*k);g.stroke();
  // 四隅
  const cs=16*k, ci=11*k;
  cornerMark(g,bx+ci,by+ci,cs, 1, 1);
  cornerMark(g,bx+bw-ci,by+ci,cs,-1, 1);
  cornerMark(g,bx+ci,by+bh-ci,cs, 1,-1);
  cornerMark(g,bx+bw-ci,by+bh-ci,cs,-1,-1);

  // ---- 冠飾り(タイトルの上) ----
  if(crestImg)g.drawImage(crestImg,(w-crestW)/2,topY,crestW,crestH);

  // ---- 月桂樹(タイトルの左右)。画像が落ちていたら Canvas 描画に下げる ----
  if(lL)g.drawImage(lL,w/2-tw/2-pad-lwL,ty-lh/2,lwL,lh);
  else laurel(g,w/2-tw/2-pad-fs*0.34,ty,fs*0.56,-1);
  if(lR)g.drawImage(lR,w/2+tw/2+pad,ty-lh/2,lwR,lh);
  else laurel(g,w/2+tw/2+pad+fs*0.34,ty,fs*0.56, 1);

  // ---- レース名(ユーザーが入れた文字なので訳さない。大きさは上で決めてある) ----
  goldText(g,title,w/2,ty,fs,font);

  // ---- 「出馬表」 ----
  goldRibbon(g,w/2,by+headH*0.46,bw*0.30,22*k,_t("出馬表"),font);

  // ---- 各馬: 馬番(馬体色の札)＋馬名 ----
  const top=by+headH;
  // 板をタイトルに合わせて広げたぶん、馬名の列は板の中で改めて中央に置く
  const listX=bx+(bw-(colW*cols+(cols===2?30*k:0)))/2;
  list.forEach((e,i)=>{
    const c=cols===2?Math.floor(i/rows):0, r=cols===2?i%rows:i;
    const x0=listX+c*(colW+30*k), y=top+r*rowH+rowH/2;
    const bs=Math.min(rowH*0.78,34*k);
    // 馬番札。枠色の面に金の細縁を付けて、板の金と馬体色をつなぐ
    g.save();
    g.shadowColor="rgba(0,0,0,.55)";g.shadowBlur=3*k;g.shadowOffsetY=1*k;
    g.fillStyle=e.color;
    roundRect(g,x0,y-bs/2,bs,bs,5*k);g.fill();
    g.restore();
    g.strokeStyle="rgba(240,214,140,.72)";g.lineWidth=Math.max(1,1.2*k);
    roundRect(g,x0+.5,y-bs/2+.5,bs-1,bs-1,5*k);g.stroke();
    const hex=e.color.replace("#","");
    const lum=(parseInt(hex.slice(0,2),16)*299+parseInt(hex.slice(2,4),16)*587+parseInt(hex.slice(4,6),16)*114)/1000;
    g.fillStyle=lum>150?"#111":"#fff";
    g.font=font(bs*0.56);g.textAlign="center";g.textBaseline="middle";
    g.fillText(String(e.gate),x0+bs/2,y+1);
    // 馬名。白より少し生成りに寄せると金枠と喧嘩しない
    g.textAlign="left";
    let nf=Math.min(26*k,rowH*0.6);g.font=font(nf);
    const maxW=colW-bs-18*k;
    while(nf>12*k&&g.measureText(e.name).width>maxW){nf-=1;g.font=font(nf);}
    g.save();
    g.shadowColor="rgba(0,0,0,.8)";g.shadowBlur=4*k;g.shadowOffsetY=1*k;
    g.lineJoin="round";g.lineWidth=nf*0.16;g.strokeStyle="rgba(10,8,4,.85)";
    g.strokeText(e.name,x0+bs+14*k,y+1);
    g.restore();
    g.fillStyle="#f7f1df";
    g.fillText(e.name,x0+bs+14*k,y+1);
    if(r<rows-1&&rowH>24*k){
      const ly=y+rowH/2;
      const lg=g.createLinearGradient(x0,0,x0+colW,0);
      lg.addColorStop(0,"rgba(201,162,39,.05)");
      lg.addColorStop(.5,"rgba(233,202,110,.42)");
      lg.addColorStop(1,"rgba(201,162,39,.05)");
      g.strokeStyle=lg;g.lineWidth=1;
      g.beginPath();g.moveTo(x0,ly);g.lineTo(x0+colW,ly);g.stroke();
    }
  });
  g.restore();
}
