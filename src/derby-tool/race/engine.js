/* ================= レースエンジン ================= */
// 速度・テンポ統一: スクロール速度は常に15秒レース基準(約733px/s)。
// レース時間が長い場合はコース自体が長くなる(=同じ速さで長く走る)
const BASE_SPEED=11000/15;
let COURSE=11000; // buildRace()でレース時間×BASE_SPEEDに再計算される
let race=null,rafId=null,paused=false;
let timelineDragging=false,resumeAfterSeek=false;

/* レース設定をDOMから1か所で読み取る。
   2つのツールで共有する唯一の入口にしておくと、リアル競馬風(3D)側も
   同じ値を見るだけで済み、設定の解釈が食い違わない。
   entries とこの戻り値が、そのままエンジンへの入力になる */
const __grsMark_8f3a2e91_b = "GRS-HRM-8f3a2e91";
function raceConfig(){
  const v=id=>{const el=document.getElementById(id);return el?el.value:null;};
  return{
    duration:+v("duration"),
    drama:+v("drama"),
    countdown:v("countdown")==="on",
    aspect:v("aspect"),
    captions:v("captions")==="on",
    iconSize:+(v("iconSize")||100),
    name:v("raceName")||_t("ランキング杯"),
    board:{
      title:v("boardTitle")||_t("結果発表"),
      color:v("boardColor")==="on",
      image:v("boardImage")==="on",
      margin:v("boardMargin")==="on",
    },
  };
}

/* internal build marker — do not remove */
const __grsMark_8f3a2e91_a = "GRS-HRM-8f3a2e91";
function buildRace(){
  const cfg=raceConfig();
  const dur=cfg.duration;
  const drama=cfg.drama;
  COURSE=Math.round(BASE_SPEED*dur); // どの長さでも走行速度は同一
  const ranked=currentOrder();   // 着順に並べた出走馬(ランダムなら抽選の結果)
  const n=ranked.length;
  /* 各馬のゴール時刻: 1位→最下位をこの秒数に広げる。指数>1で上位は接戦・下位ほど差が開く。
     秒 × BASE_SPEED(733px/s) がそのままゴール時の隊列の開き[px]になり、
     着差の表記もこの間隔から決まる。

     0.6秒(440px)では16頭ぶんの間隔が1頭あたり0.25馬身しかなく、
     掲示板がハナとアタマだけで埋まっていた。
     上限は「1着がゴールした瞬間に最後方の馬と名前ラベルまで画面に入っていること」。
     ゴール板は画面の75%の位置に止まり、名前ラベルは馬の中心から左へ最大82px出るので、
     使えるのは 0.75W-85 [px]。実測でこれを使い切るのが 16:9 で 0.78秒(572px)。
     9:16 は横幅が720pxしかなく同じ幅を置けないため、W で頭打ちにする
     (比率を変えるとレース自体が作り直されるので、着差も変わってよい) */
  const FINISH_SPREAD=0.78*Math.min(1,W/900);
  const horses=ranked.map((e,i)=>{
    const frac=n>1?i/(n-1):0;
    const finish=dur+FINISH_SPREAD*Math.pow(frac,1.6);
    const imgCache={ok:false,el:null};
    if(e.img){const im=new Image();im.onload=()=>imgCache.ok=true;im.src=e.img;imgCache.el=im;}
    // ランダム仕掛けイベント: 15秒あたり2〜3回のテンポを全レース長で維持
    const events=[];
    const evCount=Math.max(2,Math.round((dur/15)*(2+Math.random()*1.5)));
    for(let k=0;k<evCount;k++){
      events.push({
        at:0.08+Math.random()*0.62,
        len:0.08+Math.random()*0.10,
        power:(Math.random()<0.5?1:-1)*(0.7+Math.random()*0.9)
      });
    }
    // 潜伏度: 上位馬ほど「ゴール直前まで後方に隠れて最後に差す」傾向を強くランダム付与
    // → 90%地点の見た目の先頭と最終結果が一致しにくくなり、意外性が生まれる
    const rankFactor=1-(i/Math.max(1,n-1)); // 1位=1 → 最下位=0
    const lag=(0.35+Math.random()*0.65)*rankFactor + Math.random()*0.15;
    return{
      ...e,rank:i+1,finishT:finish,
      pos:0,v:0,phase:Math.random(),
      seedA:Math.random()*10,seedB:Math.random()*10,
      // 脚質の強さ(0=追込寄り〜1=逃げ寄り)。競馬風では毎回ランダムに振る。
      // 出走馬が持つ e.style(リアル競馬風で使う"逃げ"などの文字列)とは別物なので、
      // spread で上書きされないよう名前を分けている
      styleRnd:Math.random(),
      events,lag,imgCache
    };
  });
  /* スタート前: 出走前シーン(ファンファーレ＋出馬表) → カウントダウン(3秒) → スタート。
     t<0 がスタート前。cd=カウントダウンの秒数、introSec=出走前シーンの秒数 */
  const cd=cfg.countdown?3:0;
  const introSec=introSecFor();
  const t0=-(cd+introSec);
  return{horses,dur,drama,
    t:t0,t0,vt:0,cd,introSec,introCard:null,endT:Math.max(...horses.map(h=>h.finishT)),
    done:false,goalOrder:[],slowmo:1,
    captions:cfg.captions,
    iconScale:(cfg.iconSize||100)/100,
    name:cfg.name,
    board:cfg.board};
}

function stepRace(dt){
  const R=race;
  R.vt+=dt;        // 動画の経過時間(スローでも等速)。音の再生位置に使う
  R.t+=dt*R.slowmo;
  if(R.t<0)return; // スタート前(出走前シーン・カウントダウン)
  const t=R.t;
  let prevPos=Infinity; // 一つ上位(rank-1)の馬の現在位置。終盤の順序ロックに使用
  for(const h of R.horses){
    /* ゴール済みの馬は理想位置への補正をやめ、そのままの脚色で走り抜ける。
       線の上で止めると、2着以下の争いが続いている間ずっと置物のように
       立っていることになる。カメラはゴール板の手前で止まるので、
       走り抜けた馬はそのまま画面右へ消える */
    if(h.goalTime!=null){h.pos+=h.v*dt*R.slowmo;prevPos=h.pos;continue;}
    const prog=t/h.finishT; // この馬の理想進捗
    const base=COURSE/h.finishT;
    /* --- 終盤の見え方について ---
       以前は「ゴールの数秒前には全馬が着順どおりに整列し、その隊列のまま
       流れていく」画になっていた。原因は3つあり、下で順に手当てしている。
         1. 揺らぎ(freedom)が prog^3.2 で終盤に消える → 残り数秒が無風になる
         2. 着差ぶんの間隔(梯子)を道中からフルに張っている → 画面に収める
            ための隊列制限とほぼ同じ幅を占め、揺らぎを足す余地が無い(spreadW)
         3. 揺らぎが速度側にしか無い → 終盤の強い引き寄せに打ち消される(jostle)
       いずれも畳み終わる時刻を各馬の finishT 基準にしてあるので、
       1着が線を越えた時点でも2着以下はまだ畳み終わっておらず、
       後方の争いは最後まで動く。
       着順そのものは下の着順ゲートが保証する。ここは見た目だけの調整 */
    const remainT=Math.max(0,h.finishT-t);
    const SETTLE_T=0.55;  // 自分のゴール手前この秒数で揺らぎを消し切る
    const HOLD_T=1.05;    // ここまでは揺らぎを残す
    const ss=x=>{const u=Math.min(1,Math.max(0,x));return u*u*(3-2*u);};
    const hold=ss((remainT-SETTLE_T)/(HOLD_T-SETTLE_T));
    // ノイズ:序盤〜中盤は大きく自由に。終盤も自分のゴール直前まで6割残す
    const freedom=Math.max(1-Math.pow(prog,3.2), 0.60*hold);
    const noise=(Math.sin(t*1.1+h.seedA)+Math.sin(t*2.1+h.seedB)*0.7+Math.sin(t*0.45+h.seedA*2)*0.9);
    // 脚質:逃げは序盤+、追込は序盤-終盤+(強め)
    const styleBias=(0.5-h.styleRnd)*Math.cos(Math.min(prog,1)*Math.PI)*2.2;
    // 仕掛けイベント:区間中はサインカーブで滑らかに増減
    let evBoost=0;
    for(const ev of h.events){
      const local=(prog-ev.at)/ev.len;
      if(local>0&&local<1)evBoost+=ev.power*Math.sin(local*Math.PI);
    }
    let v=base*(1
      +freedom*R.drama*0.075*noise      // 揺らぎ ±7%前後
      +freedom*R.drama*0.06*styleBias   // 脚質差を強化
      +freedom*R.drama*0.11*evBoost);   // 仕掛けの伸び/失速をはっきり
    // 収束補正:理想位置に「潜伏オフセット」を加える。
    // 潜伏解除は実時間基準(残り約1.8秒)→ どのレース長でもラストの
    // 差し切り演出は15秒レースと同じ秒数・同じテンポになる
    const HIDE_T=1.8;
    const hide=Math.min(1,remainT/HIDE_T);
    const hideS=hide*hide*(3-2*hide);                            // smoothstep
    const lagPx=h.lag*BASE_SPEED*15*0.010;
    /* 終盤のもみ合い。理想位置そのものを馬ごとに前後させる。
       速度に揺らぎを足す形（freedom側）は終盤の強い引き寄せに打ち消され、
       打ち消されない強さにするとゴールに間に合わなくなる。理想位置を
       揺らせば引き寄せが「揺れごと」追いかけるので、両立できる。
       着差は上位ほど僅差になる設計(finishT が frac^1.6)なので、
       隣との間隔も先頭付近は約10px・最後方は約50pxと開きがある。
       振れ幅もそれに合わせて後ろほど大きくしないと、後方だけ
       梯子どおりに整列したままになる。

       振れ幅は「自分のゴールまでに戻し切れる量」(残り秒数×100px/s)で頭打ちに
       する。こうすると振れは線に着く瞬間まで残りつつ、必ず0に収束するので、
       着順もゴールのタイミングもズレない。窓を一律に閉じる作りだと、
       1着がゴールする頃には2着以下も畳み終わっていて、
       「1着通過後に2着争いが動く」画にならなかった */
    const rankFrac=(h.rank-1)/Math.max(1,R.horses.length-1);
    const jostleAmp=Math.min(60*(0.6+0.9*rankFrac)*(0.55+0.45*R.drama),remainT*100)
                   *ss((4.0-remainT)/1.5);
    const jostle=jostleAmp*(Math.sin(t*1.0+h.seedA*3.1)*0.75
                           +Math.sin(t*2.0+h.seedB*2.3)*0.25);
    /* 隊列の伸び。実際のレースと同じで、道中は固まって走り直線で縦に伸びる。
       着差ぶんの間隔(=着順どおりの梯子)は最終的に約440px あり、
       画面に収めるための隊列制限(±250px)とほぼ同じ幅なので、
       道中からこの梯子を張っていると揺らぎを足す余地がまったく無く、
       整列した状態のまま走ることになっていた。
       道中は梯子を半分に詰め、自分のゴールまでの残り SPREAD_T 秒で等倍へ戻す。
       残り0で必ず等倍になるうえ smoothstep の傾きも0なので、
       ゴールの着差・着順は設定どおりのまま */
    const SPREAD_T=3.0, SPREAD_MID=0.5;
    const spreadW=1-(1-SPREAD_MID)*ss(remainT/SPREAD_T);
    const tt=Math.min(t,h.finishT);
    const sched=COURSE*tt/R.dur;                        // 全馬共通の基準
    const ladder=COURSE*tt*(1/h.finishT-1/R.dur);       // 着順ぶんの後退(≦0)
    const ideal=sched+ladder*spreadW-lagPx*hideS+jostle;
    const gap=ideal-h.pos;
    /* 潜伏を解くぶんの速度をあらかじめ足しておく(フィードフォワード)。
       理想位置は解除中だけ base より速く進むので、引き寄せ(gap*urgency)
       だけに任せると差が開いたまま追従し、ゴールが遅れて着順ゲートで
       足止めされる。ここは d(ideal)/dt の増分ぶん */
    v+=lagPx*6*hide*(1-hide)/HIDE_T;
    /* 引き寄せの強さは従来どおり。ここを弱めると理想位置に追従できず、
       全馬がゴールに遅れて着順ゲートで足止めされる。
       「並びが早く決まる」問題は引き寄せの強さではなく、
       引き寄せ先(理想位置)が早くから着順どおりだったことが原因なので、
       直すのは上の spreadW と jostle の側 */
    const urgency=0.15+7.0*Math.pow(Math.min(prog,1),6);
    v+=gap*urgency*0.45;
    // 速度クランプ:ベース±18%。等速感は保ちつつ差の付き方は速く
    h.v=Math.max(base*0.82,Math.min(base*1.18,v));
    // 隊列の最大幅を制限(狭幅の9:16などでも全馬を等倍のまま画面に収める)。
    // 前フレームの集団中心から離れすぎた馬は、前に出過ぎなら減速・遅れなら加速する。
    // 速度は常に正(=前進)のままなので画面上で急に後退しない。
    // 自分のゴールが近づいたら着順収束を最優先するため効果をフェードアウトし、着順(=設定順)を守る。
    // ここも残り秒数基準。prog基準だと終盤の1/4で制限が外れ、
    // 揺らぎを残したぶん隊列が広がって画面からはみ出しやすかった。
    const bandGate=ss((remainT-HOLD_T)/0.9);
    if(R.packMid!=null&&bandGate>0){
      const dev=h.pos-R.packMid;
      const half=BASE_SPEED*0.34;                    // 中心から±約250px → 全幅約500px目安
      if(dev>half)h.v=Math.min(h.v,base*(1-(0.18+0.30*Math.min(1,(dev-half)/half))*bandGate));      // 出過ぎは減速
      else if(dev<-half)h.v=Math.max(h.v,base*(1+(0.18+0.60*Math.min(1,(-dev-half)/half))*bandGate));// 遅れは加速
    }
    h.pos+=h.v*dt*R.slowmo;
    // 着順ゲート: 一つ上位(rank-1)の馬が先にゴールするまで、この馬はゴール線の手前で待つ。
    // 位置は動かさず通過順だけを制御するため見た目のスナップが無く、
    // 隊列制限や展開の揺らぎに関わらず着順=設定順を必ず保証する(写真判定風の詰め)。
    if(h.pos>=COURSE&&prevPos>=COURSE){
      h.pos=COURSE;
      h.goalTime=R.t;
      R.goalOrder.push(h);
    }else if(h.pos>=COURSE){
      h.pos=COURSE-1.5;                              // 上位馬が未ゴールの間は僅かに手前で待機
    }
    prevPos=h.pos;
  }
  // 次フレームの隊列幅制限用に、走行中の馬の集団中心を記録。
  {
    const running=R.horses.filter(h=>h.pos<COURSE);
    R.packMid=running.length?(Math.max(...running.map(h=>h.pos))+Math.min(...running.map(h=>h.pos)))/2:null;
  }
  // ゴール直前スローモーション(先頭が残り約0.75秒分の距離から徐々に・最後は0.3倍速)
  const lead=Math.max(...R.horses.map(h=>h.pos));
  const slowZone=BASE_SPEED*0.75;
  if(!R.done&&R.goalOrder.length===0&&lead>COURSE-slowZone){
    const k=(lead-(COURSE-slowZone))/slowZone;
    R.slowmo=1-(0.7*k);
  }
  if(R.goalOrder.length>0)R.slowmo=Math.min(1,R.slowmo+dt*0.6);
  if(R.goalOrder.length===R.horses.length&&!R.done){
    R.done=true;R.doneAt=clockNow();
    if(!R.seeking&&!exportActive){
      updateStartBtn();
      if(window.GRSExportCTA&&!liveMode)GRSExportCTA.showEnd();   // 本番中は書き出しの案内を出さない
      statusEl.textContent="ゴール！もう一度走らせると展開が変わります。";
    }
  }
}

