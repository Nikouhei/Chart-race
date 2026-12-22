/* ================= 実況テロップ ================= */
function commentary(R){
  if(R.t<0)return "まもなくスタート!";
  const sorted=[...R.horses].sort((a,b)=>b.pos-a.pos);
  const lead=sorted[0];
  const p=lead.pos/COURSE;
  if(p<0.05)return "各馬一斉にスタート!";
  if(p<0.3)return `先頭は${lead.name}!${sorted[1].name}が続く!`;
  if(p<0.55)return `${lead.name}がレースを引っ張る展開!`;
  if(p<0.8)return `第4コーナーを回った!先頭${lead.name}!`;
  if(p<0.97)return `最後の直線!${lead.name}か!?${sorted[1].name}が迫る!`;
  return "ゴール前!接戦だーッ!!";
}

/* ================= 描画ループ ================= */
let lastTs=null;
let wmX=null; // 透かしのスクロール位置(nullなら右端から開始)
function loop(ts){
  rafId=requestAnimationFrame(loop);
  if(exportActive){lastTs=null;return;} // 書き出し中はコマを書き出し側が描く
  if(lastTs==null)lastTs=ts;
  const dt=Math.min(0.05,Math.max(0,(ts-lastTs)/1000)||0);lastTs=ts;
  if(race&&!race.done&&!paused)stepRace(dt);
  draw(paused?0:dt); // 一時停止中はカメラ・脚・透かしも完全に静止させる
  // 3D(real)のタイムラインは Real3D の frame イベントが書く。ここで書くと、
  // 先に流した2Dレースの時刻で毎コマ上書きしてしまう
  if(toolMode==="classic"&&race&&!timelineDragging)syncTimeline();
  if(toolMode==="classic")
    Sound.sync({marks:race&&race.marks,running:!!race&&!race.done&&!paused,sec:race?race.vt:0,ended:!!race&&race.done});
}
// シーク時も再生時と同じ式でカメラを積分する(draw内から切り出し)
function updateCam(R,dt){
  if(R.cam==null){R.cam=0;R.camV=COURSE/R.dur;}
  if(R.t>=0&&!R.done){
    R.cam+=R.camV*dt*R.slowmo;                       // 等速前進
    const packMid=(Math.max(...R.horses.map(h=>h.pos))+Math.min(...R.horses.map(h=>h.pos)))/2;
    const target=packMid-W*0.42;                     // 集団中心を画面42%に(後方に余白を確保)
    R.cam+=(target-R.cam)*Math.min(1,dt*1.1);        // 追従を少し強めてカメラのドリフトを抑制
  }
}
function draw(dt){
  const R=race;
  // カメラ:一定速で流れるパン(TV中継のトラッキングカメラ)。
  // 基本は平均ベース速度で等速前進し、集団中心とのズレだけを
  // ごくゆるやかに補正 → スクロール速度はほぼ一定に見える
  let camX=0;
  if(R){
    updateCam(R,dt);
    camX=Math.max(0,Math.min(R.cam,COURSE-W*0.75));
  }
  const theme=currentTheme(), course=COURSES[theme.course];
  snowT+=dt;
  course.back(ctx,W,H,camX,R);
  // 馬(レーンは枠順=gateで決まる。リスト順は最終着順)
  if(R){
    const lanes=R.horses.length;
    const drawOrder=[...R.horses].sort((a,b)=>(a.gate||0)-(b.gate||0)); // 奥→手前
    drawOrder.forEach(h=>{
      const lane=(h.gate??1)-1;
      const laneY=H*0.52+((lane+0.5)/lanes)*H*0.40;
      const scale=0.96+((lane+0.5)/lanes)*0.08;
      const x=h.pos-camX;
      const running=h.goalTime==null&&R.t>=0;   // 走り抜けている馬も脚を回し続ける
      // ケイデンスほぼ一定:全馬同じピッチで脚を回し、速度差はストライド(位置)の差として現れる。
      // 速度連動は1割だけ残して微妙な脚色の違いを表現
      if(running){
        const base=COURSE/h.finishT;
        const cadence=3.4*(0.88+0.12*(h.v/base));
        h.phase=(h.phase+dt*R.slowmo*cadence)%1;
      }
      RUNNERS[theme.runner](ctx,x,laneY,scale,h.phase,h.color,h.name,h.img,h.imgCache,R.iconScale);
    });
  }
  if(course.front)course.front(ctx,W,H,camX);
  // 上部バー(レース名)
  ctx.fillStyle=course.bar;
  ctx.fillRect(0,0,W,52);
  ctx.fillStyle="#c9a227";ctx.fillRect(0,52,W,3);
  ctx.font="bold 24px 'Hiragino Kaku Gothic ProN',sans-serif";
  ctx.fillStyle="#f2ecd9";ctx.textAlign="left";
  ctx.fillText(R?R.name:_t("格付けダービー"),20,35,W-40);
  // 透かし(右下から左へ流れ続ける。動画にも焼き込まれる。書き出し画面で「なし」なら描かない)
  if(!(exportNoMark===null?previewNoMark():exportNoMark)){
  ctx.save();
  // 画面録画で持ち出されても消しにくいよう、3D版と同じく大きめ・はっきりめにする
  ctx.font="bold 52px 'Hiragino Kaku Gothic ProN',sans-serif";
  const wmText=_t("GraphRace Studio 格付けダービー");
  const wmW=ctx.measureText(wmText).width;
  if(wmX==null)wmX=W;
  wmX-=dt*90;
  if(wmX<-wmW)wmX=W;
  ctx.globalAlpha=.5;
  ctx.textAlign="left";ctx.lineJoin="round";
  ctx.lineWidth=7;ctx.strokeStyle="rgba(0,0,0,.6)";
  ctx.strokeText(wmText,wmX,H-26);
  ctx.fillStyle="#fff";
  ctx.fillText(wmText,wmX,H-26);
  ctx.restore();
  }
  // 実況テロップ(設定で非表示にできる)。出走前シーンのあいだは出馬表を見せるので出さない
  if(R&&!R.done&&R.captions&&R.t>=-R.cd){
    const msg=_t(commentary(R));
    ctx.font="bold 26px 'Hiragino Kaku Gothic ProN',sans-serif";
    const w=ctx.measureText(msg).width;
    ctx.fillStyle="rgba(0,0,0,.6)";
    roundRect(ctx,W/2-w/2-18,H-64,w+36,44,8);ctx.fill();
    ctx.fillStyle="#fff";ctx.textAlign="center";ctx.fillText(msg,W/2,H-33);
  }
  // 出走前シーン: レース名と出馬表。頭0.6秒で出て、最後の0.5秒で消える
  if(R&&R.introSec>0&&R.t<-R.cd){
    const cw=Math.round(W*PX),ch=Math.round(H*PX);
    if(!R.introCard||R.introCard.width!==cw||R.introCard.height!==ch){
      const c=document.createElement("canvas");c.width=cw;c.height=ch;
      const g=c.getContext("2d");g.scale(PX,PX);
      paintIntroCard(g,W,H);
      R.introCard=c;
    }
    const u=R.t-R.t0, left=-R.cd-R.t;
    ctx.save();
    ctx.globalAlpha=Math.max(0,Math.min(1,u/0.6,left/0.5));
    ctx.drawImage(R.introCard,0,0,W,H);
    ctx.restore();
  }
  // カウントダウン
  if(R&&R.t<0&&R.t>=-R.cd){
    ctx.fillStyle="rgba(0,0,0,.35)";ctx.fillRect(0,0,W,H);
    ctx.font="bold 130px sans-serif";ctx.textAlign="center";
    ctx.fillStyle="#fff";
    const c=Math.ceil(-R.t);
    ctx.fillText(c>0?c:"GO!",W/2,H/2+40);
  }
  // 結果掲示板
  if(R&&R.done&&!boardHidden())drawResults(R);
}
