/* ---- 馬のギャロップ描画(サラブレッド体型・3関節脚・砂埃付き) ---- */
/* ===== トナカイ(クリスマステーマ・フラットイラスト風) =====
   首を立てて跳ねるように走る細身の体。影も含めてベタ塗りで、グラデーションは鼻の光だけ。
   体は茶色の数色から馬ごとに選び、馬ごとの色(結果発表の色と同じ)はマフラーに回して見分けられるようにする */
const REINDEER_BODY=["#cf7b3d","#c06f34","#d68a4c","#b9682f","#c87a45"];
function reindeerBody(hex){
  let n=0;for(const c of String(hex))n=(n*31+c.charCodeAt(0))>>>0;
  return REINDEER_BODY[n%REINDEER_BODY.length];
}
function drawReindeer(g,x,y,scale,phase,accent,name,img,imgCache,iconScale){
  g.save();g.translate(x,y);g.scale(scale,scale);
  const t=phase*Math.PI*2;
  const body=reindeerBody(accent), far=shade(body,-42), near=shade(body,-16), cream="#f4e2c4";

  // 雪の上の影と、後脚で蹴り上げる雪煙
  const airborne=Math.sin(t)*0.5+0.5;
  g.fillStyle=`rgba(40,60,100,${0.22-airborne*0.08})`;
  g.beginPath();g.ellipse(4,37,40-airborne*8,6-airborne*2,0,0,7);g.fill();
  const kick=Math.max(0,Math.sin(t+2.6));
  if(kick>0.3){
    g.fillStyle=`rgba(255,255,255,${kick*0.8})`;
    for(let i=0;i<3;i++){g.beginPath();g.arc(-40-i*11-kick*10,30-i*4-kick*6,4+i*3+kick*3,0,7);g.fill();}
  }

  // 跳ねる動き(馬より上下動とピッチを大きく)
  g.translate(0,Math.sin(t)*5.5);g.rotate(Math.sin(t+0.7)*0.09);
  g.lineCap="round";g.lineJoin="round";

  /* 細長い3関節の脚。振りの式は馬と同じで、太さと長さだけ変える */
  const leg=(px,py,ph,front,col)=>{
    const s=t+ph;
    let a1,a2,a3;
    if(front){ a1=0.5+Math.sin(s)*1.0; a2=a1+0.35+Math.max(0,Math.sin(s+1.1))*1.2; a3=a2-0.15+Math.sin(s+1.8)*0.45; }
    else{ a1=-0.5+Math.sin(s)*1.1; a2=a1-0.3-Math.max(0,Math.sin(s+1.0))*1.3; a3=a2+0.2+Math.sin(s+1.7)*0.4; }
    const L1=front?15:16,L2=front?15:16,L3=8;
    const j1x=px+Math.sin(a1)*L1, j1y=py+Math.cos(a1)*L1;
    const j2x=j1x+Math.sin(a2)*L2, j2y=j1y+Math.cos(a2)*L2;
    const j3x=j2x+Math.sin(a3)*L3, j3y=j2y+Math.cos(a3)*L3;
    g.strokeStyle=col;
    g.lineWidth=front?7:8.5;g.beginPath();g.moveTo(px,py);g.lineTo(j1x,j1y);g.stroke();
    g.lineWidth=4.6;g.beginPath();g.moveTo(j1x,j1y);g.lineTo(j2x,j2y);g.stroke();
    g.lineWidth=3.6;g.beginPath();g.moveTo(j2x,j2y);g.lineTo(j3x,j3y);g.stroke();
    g.fillStyle="#3a2416";g.beginPath();g.ellipse(j3x,j3y+1,3.2,2.2,a3*0.4,0,7);g.fill();   // 蹄
  };

  // 奥側の脚
  leg(-24,-2,Math.PI*0.92,false,far);
  leg(20,0,Math.PI*0.42,true,far);

  // 上を向いた短い尻尾(ぴょこぴょこ揺れる)
  g.save();g.translate(-32,-16);g.rotate(Math.sin(t*2)*0.18);
  g.fillStyle=near;
  g.beginPath();g.moveTo(0,0);g.bezierCurveTo(-10,-5,-12,-15,-7,-20);g.bezierCurveTo(-4,-12,0,-7,5,-3);g.closePath();g.fill();
  g.restore();

  // 胴(丸みのある細身のシルエット)
  g.fillStyle=body;
  g.beginPath();
  g.moveTo(-34,-14);
  g.bezierCurveTo(-26,-30,18,-32,28,-24);
  g.bezierCurveTo(36,-18,34,1,22,4);
  g.bezierCurveTo(4,8,-18,8,-30,2);
  g.bezierCurveTo(-38,-2,-38,-10,-34,-14);
  g.closePath();g.fill();
  // 腹側の少し暗い面(ベタ塗りの2トーン)
  g.fillStyle=near;
  g.beginPath();g.moveTo(-30,0);g.bezierCurveTo(-16,7,6,7,22,3);g.bezierCurveTo(10,2,-12,2,-30,0);g.fill();
  // 背中の斑点
  g.fillStyle=shade(body,-30);
  [[-16,-22],[-8,-25],[0,-26],[8,-25],[-12,-17],[-4,-19],[4,-19],[12,-19]].forEach(([sx,sy])=>{g.beginPath();g.arc(sx,sy,1.5,0,7);g.fill();});

  // 首(立てる)とクリーム色の喉
  g.fillStyle=body;
  g.beginPath();g.moveTo(12,-22);g.bezierCurveTo(18,-40,28,-54,38,-62);g.lineTo(50,-55);
  g.bezierCurveTo(42,-44,35,-28,31,-6);g.closePath();g.fill();
  g.fillStyle=cream;
  g.beginPath();g.moveTo(29,-10);g.bezierCurveTo(32,-27,39,-41,46,-51);g.lineTo(50,-49);
  g.bezierCurveTo(44,-39,37,-25,34,-8);g.closePath();g.fill();

  // 頭(頷くように少し揺れる)
  g.save();g.translate(44,-62);g.rotate(Math.sin(t+0.4)*0.04);
  // 角(頭より奥。2本目は暗くして奥行きを出す)
  const antler=(dx,col)=>{
    g.strokeStyle=col;g.lineWidth=2.4;
    g.beginPath();g.moveTo(-1+dx,-8);g.bezierCurveTo(-5+dx,-19,-13+dx,-27,-22+dx,-31);g.stroke();
    g.lineWidth=1.9;
    g.beginPath();g.moveTo(-6+dx,-19);g.lineTo(0+dx,-30);g.stroke();
    g.beginPath();g.moveTo(-13+dx,-26);g.lineTo(-15+dx,-37);g.stroke();
    g.beginPath();g.moveTo(-18+dx,-29);g.lineTo(-27+dx,-28);g.stroke();
  };
  antler(5,"#b89a6e");
  antler(0,"#e0c9a0");
  // 耳
  g.fillStyle=near;
  g.beginPath();g.moveTo(-5,-6);g.bezierCurveTo(-12,-11,-15,-15,-13,-17);g.bezierCurveTo(-9,-15,-5,-11,-2,-8);g.closePath();g.fill();
  // 顔(丸い額から細い鼻先へ)
  g.fillStyle=body;
  g.beginPath();g.moveTo(-6,-2);g.bezierCurveTo(0,-11,14,-11,20,-3);g.lineTo(31,3);
  g.bezierCurveTo(31,9,22,11,12,9);g.bezierCurveTo(2,9,-6,6,-6,-2);g.closePath();g.fill();
  g.fillStyle=cream;   // 口元
  g.beginPath();g.moveTo(16,7);g.bezierCurveTo(22,10,28,9,31,5);g.lineTo(31,7);g.bezierCurveTo(26,12,20,12,16,9);g.closePath();g.fill();
  g.fillStyle="#2a190e";g.beginPath();g.arc(10,-2,1.7,0,7);g.fill();   // 目
  // 光る赤い鼻
  const glow=g.createRadialGradient(32,4,0,32,4,10);
  glow.addColorStop(0,`rgba(255,90,70,${0.5+Math.sin(t*2)*0.15})`);glow.addColorStop(1,"rgba(255,90,70,0)");
  g.fillStyle=glow;g.beginPath();g.arc(32,4,10,0,7);g.fill();
  g.fillStyle="#d8302c";g.beginPath();g.arc(32,4,3.8,0,7);g.fill();
  g.fillStyle="rgba(255,255,255,.7)";g.beginPath();g.arc(31,2.6,1.1,0,7);g.fill();
  g.restore();

  // マフラー(馬ごとの色)。巻いた部分と、うしろへなびく端。端には房
  const wob=Math.sin(t*2)*2.5;
  g.fillStyle=accent;
  g.beginPath();g.moveTo(15,-29);g.lineTo(31,-41);g.lineTo(37,-31);g.lineTo(21,-19);g.closePath();g.fill();
  g.beginPath();g.moveTo(20,-28);g.bezierCurveTo(8,-30+wob,-2,-26+wob,-12,-30+wob*1.6);
  g.lineTo(-11,-23+wob*1.6);g.bezierCurveTo(-1,-19+wob,9,-22+wob,21,-21);g.closePath();g.fill();
  g.fillStyle="rgba(255,255,255,.35)";   // 編み目の線
  g.beginPath();g.moveTo(19,-28);g.lineTo(33,-38.5);g.lineTo(34.5,-36);g.lineTo(20.5,-25.5);g.closePath();g.fill();
  g.fillStyle="rgba(0,0,0,.18)";
  for(let k=0;k<3;k++){const fx=-4-k*3;g.fillRect(fx,-28+wob*1.3,1.4,6);}
  g.strokeStyle=accent;g.lineWidth=1.4;   // 房
  for(let k=0;k<4;k++){const fy=-29.5+k*2+wob*1.6;g.beginPath();g.moveTo(-11.5,fy);g.lineTo(-16,fy+1+wob*0.3);g.stroke();}
  // マフラーの縁(白い服やごく淡い色でも雪の上で見えるように)
  g.strokeStyle="rgba(0,0,0,.25)";g.lineWidth=1;
  g.beginPath();g.moveTo(15,-29);g.lineTo(31,-41);g.lineTo(37,-31);g.lineTo(21,-19);g.closePath();g.stroke();

  // 手前の脚
  leg(-22,0,Math.PI*0.5,false,near);
  leg(23,2,0,true,near);

  // 背中のアイコン画像
  if(img&&imgCache.ok){
    const r=18*(iconScale||1);
    g.save();g.beginPath();g.arc(2,-40,r,0,7);g.closePath();g.clip();
    g.drawImage(imgCache.el,2-r,-40-r,r*2,r*2);g.restore();
    g.strokeStyle="#fff";g.lineWidth=3;g.beginPath();g.arc(2,-40,r,0,7);g.stroke();
  }
  // 名前ラベル(角の上に出す)
  if(name&&name.trim().length>0){
    g.font="bold 15px 'Hiragino Kaku Gothic ProN',sans-serif";
    const w=g.measureText(name).width;
    g.fillStyle="rgba(0,0,0,.55)";
    roundRect(g,10-w/2-7,-122,w+14,20,5);g.fill();
    g.fillStyle="#fff";g.textAlign="center";g.fillText(name,10,-107);
  }
  g.restore();
}
function drawHorse(g,x,y,scale,phase,color,name,img,imgCache,iconScale){
  g.save();g.translate(x,y);g.scale(scale,scale);
  const t=phase*Math.PI*2;

  // 地面の影(滞空時は小さく薄く)
  const airborne=Math.sin(t)*0.5+0.5;
  g.fillStyle=`rgba(0,0,0,${0.28-airborne*0.1})`;
  g.beginPath();g.ellipse(2,36,44-airborne*8,7-airborne*2,0,0,7);g.fill();

  // 砂埃(後脚の蹴り出しタイミングで発生)
  const kick=Math.max(0,Math.sin(t+2.6));
  if(kick>0.3){
    g.fillStyle=`rgba(180,160,120,${kick*0.35})`;
    for(let i=0;i<3;i++){
      const dx=-46-i*12-kick*10,dy=30-i*4-kick*6;
      g.beginPath();g.arc(dx,dy,5+i*3+kick*4,0,7);g.fill();
    }
  }

  // ギャロップの上下動+体幹ピッチ(伸びで前下がり、収縮で起き上がる)
  const bounce=Math.sin(t)*4;
  const pitch=Math.sin(t+0.7)*0.07;
  g.translate(0,bounce);g.rotate(pitch);

  const dark=shade(color,-38),mid=shade(color,-18),lite=shade(color,26);
  g.lineCap="round";g.lineJoin="round";

  /* 3関節脚: 付け根→膝/飛節→球節→蹄。角度をキーフレーム的に合成 */
  const leg=(px,py,ph,front,back9)=>{
    const s=t+ph;
    let a1,a2,a3;
    if(front){
      a1= 0.45+Math.sin(s)*0.95;                    // 肩からの振り
      a2= a1+0.35+Math.max(0,Math.sin(s+1.1))*1.15; // 膝の折り
      a3= a2-0.15+Math.sin(s+1.8)*0.45;             // 球節のしなり
    }else{
      a1=-0.5+Math.sin(s)*1.05;                     // 股関節:大きく後方へ
      a2= a1-0.3-Math.max(0,Math.sin(s+1.0))*1.25;  // 飛節は逆向きに折れる
      a3= a2+0.2+Math.sin(s+1.7)*0.4;
    }
    const L1=front?15:17,L2=front?14:15,L3=7;
    const j1x=px+Math.sin(a1)*L1, j1y=py+Math.cos(a1)*L1;
    const j2x=j1x+Math.sin(a2)*L2, j2y=j1y+Math.cos(a2)*L2;
    const j3x=j2x+Math.sin(a3)*L3, j3y=j2y+Math.cos(a3)*L3;
    const c=back9?shade(color,-48):dark;
    g.strokeStyle=c;
    g.lineWidth=front?7.5:9.5;                      // 太→細のテーパー
    g.beginPath();g.moveTo(px,py);g.lineTo(j1x,j1y);g.stroke();
    g.lineWidth=5;
    g.beginPath();g.moveTo(j1x,j1y);g.lineTo(j2x,j2y);g.stroke();
    g.strokeStyle=back9?shade(color,-30):mid;
    g.lineWidth=4;
    g.beginPath();g.moveTo(j2x,j2y);g.lineTo(j3x,j3y);g.stroke();
    // 蹄(台形)
    g.fillStyle="#241c14";
    g.save();g.translate(j3x,j3y);g.rotate(a3*0.4);
    g.beginPath();g.moveTo(-3.5,-2);g.lineTo(3.5,-2);g.lineTo(4.2,3);g.lineTo(-4.2,3);g.closePath();g.fill();
    g.restore();
  };

  // ── 奥側の脚(暗く・先に描く) ──
  leg(-26,4,Math.PI*0.92,false,true);
  leg(22,6,Math.PI*0.42,true,true);

  // ── 尻尾(流線・3本ストランド) ──
  for(let i=0;i<3;i++){
    g.strokeStyle=shade(color,-46+i*6);g.lineWidth=4-i*0.8;
    g.beginPath();g.moveTo(-38,-14+i*2);
    g.quadraticCurveTo(-52,-12+Math.sin(t*2+i)*3+i*3,-64,-4+Math.sin(t*2+1+i)*5+i*4);
    g.stroke();
  }

  // ── 胴体シルエット(サラブレッドのライン) ──
  const body=new Path2D();
  body.moveTo(-36,-20);                              // 尻(croup)上端
  body.bezierCurveTo(-26,-27,-8,-25, 6,-23);         // 背中→キ甲
  body.bezierCurveTo(14,-24,20,-27,26,-30);          // キ甲→首の付け根
  body.bezierCurveTo(34,-34,44,-38,52,-37);          // 首上ライン(前傾)
  body.lineTo(56,-30);
  body.bezierCurveTo(48,-24,40,-16,34,-8);           // 喉〜胸前
  body.bezierCurveTo(30,-2,26,2,20,4);               // 胸下
  body.bezierCurveTo(8,8,-6,8,-16,4);                // 腹の巻き上がり
  body.bezierCurveTo(-26,1,-34,-6,-38,-12);          // 後躯下
  body.closePath();
  const bg=g.createLinearGradient(0,-38,0,10);
  bg.addColorStop(0,lite);bg.addColorStop(0.45,color);bg.addColorStop(1,dark);
  g.fillStyle=bg;g.fill(body);

  // 筋肉の陰影
  g.fillStyle="rgba(255,255,255,.10)";
  g.beginPath();g.ellipse(-22,-12,13,10,-.3,0,7);g.fill(); // 後躯の丸み
  g.beginPath();g.ellipse(22,-14,10,8,.4,0,7);g.fill();    // 肩
  g.fillStyle="rgba(0,0,0,.12)";
  g.beginPath();g.ellipse(0,-4,16,7,0,0,7);g.fill();       // 腹側の影

  // ── 頭部 ──
  g.save();
  g.translate(56,-33);g.rotate(0.5+Math.sin(t+0.4)*0.03);  // 低い頭+微揺れ
  const hg=g.createLinearGradient(0,-8,0,8);
  hg.addColorStop(0,lite);hg.addColorStop(1,mid);
  g.fillStyle=hg;
  g.beginPath();
  g.moveTo(-4,-6);
  g.bezierCurveTo(6,-8,14,-6,20,-1);   // 鼻梁
  g.lineTo(21,3);
  g.bezierCurveTo(15,6,6,7,-2,6);      // 顎ライン
  g.closePath();g.fill();
  g.fillStyle="#241c14";g.beginPath();g.ellipse(18,1,1.6,2,0,0,7);g.fill(); // 鼻孔
  g.strokeStyle="rgba(0,0,0,.4)";g.lineWidth=1;
  g.beginPath();g.moveTo(20,4);g.lineTo(15,5);g.stroke();  // 口
  g.fillStyle="#fff";g.beginPath();g.ellipse(3,-3,2.6,2.2,0,0,7);g.fill();
  g.fillStyle="#181310";g.beginPath();g.arc(3.8,-3,1.5,0,7);g.fill();      // 目
  g.fillStyle=mid;
  g.beginPath();g.moveTo(-3,-6);g.quadraticCurveTo(-9,-13,-11,-15);g.lineTo(-6,-8);g.closePath();g.fill();
  g.fillStyle=dark;
  g.beginPath();g.moveTo(-6,-5);g.quadraticCurveTo(-12,-11,-14,-13);g.lineTo(-9,-6);g.closePath();g.fill(); // 耳2枚
  g.fillStyle="rgba(255,255,255,.85)";
  g.beginPath();g.moveTo(2,-6);g.lineTo(9,-4);g.lineTo(10,-2);g.lineTo(3,-4);g.closePath();g.fill(); // 流星
  g.restore();

  // ── たてがみ(なびく4ストランド) ──
  for(let i=0;i<4;i++){
    g.strokeStyle=shade(color,-50+i*5);g.lineWidth=3.4-i*0.5;
    const wob=Math.sin(t*2+i*0.9)*2.5;
    g.beginPath();g.moveTo(52-i*2,-35+i*1.5);
    g.quadraticCurveTo(40-i*3,-34+wob,28-i*4,-26+wob*1.4+i*2);
    g.stroke();
  }

  // ── 手前側の脚 ──
  leg(-24,6,Math.PI*0.5,false,false);
  leg(25,8,0,true,false);

  // ゼッケン(騎手位置に画像 or 番号丸)。大きさは設定パネルの「馬上アイコンの大きさ」(iconScale)で調整
  if(img&&imgCache.ok){
    // ゼッケン画像(鞍の位置に騎手アイコン風)。中心(4,-34)を基準に拡大縮小する
    const r=20*(iconScale||1);
    g.save();
    g.beginPath();g.arc(4,-34,r,0,7);g.closePath();g.clip();
    g.drawImage(imgCache.el,4-r,-34-r,r*2,r*2);
    g.restore();
    g.strokeStyle="#fff";g.lineWidth=3;
    g.beginPath();g.arc(4,-34,r,0,7);g.stroke();
  }
  // 名前ラベル(名前が1文字も無ければ、黒背景ごと何も描かない)
  if(name&&name.trim().length>0){
    g.font="bold 15px 'Hiragino Kaku Gothic ProN',sans-serif";
    const w=g.measureText(name).width;
    g.fillStyle="rgba(0,0,0,.55)";
    roundRect(g,-w/2-7,-72,w+14,20,5);g.fill();
    g.fillStyle="#fff";g.textAlign="center";g.fillText(name,0,-57);
  }
  g.restore();
}
function shade(hex,amt){
  const n=parseInt(hex.slice(1),16);
  let r=(n>>16)+amt,gg=((n>>8)&255)+amt,b=(n&255)+amt;
  r=Math.max(0,Math.min(255,r));gg=Math.max(0,Math.min(255,gg));b=Math.max(0,Math.min(255,b));
  return `rgb(${r},${gg},${b})`;
}
function roundRect(g,x,y,w,h,r){
  g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);
  g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();
}

