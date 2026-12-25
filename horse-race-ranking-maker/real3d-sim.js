/* =====================================================================
   格付けダービー「リアル競馬風」(3D) のレース計算
   ---------------------------------------------------------------------
   展開(脚質・着差)、進路取り(横位置)、時間配分(スロー・ゴール時刻)。
   DOM・キャンバス・THREE・ツールの状態を参照しないので、単体で動かせる。
   画面側は real3d.js。このファイルを先に読み込む。

     const race=Real3DSim.create({order,gates,styles,seed,algo,raceLen,speed,gateSec,introSec});
       order  … 出走馬ごとの着順(1始まり)。省略時は並び順(先頭が1着)
       gates  … 出走馬ごとの馬番。省略時は並び順
       styles … "auto" | "oonige" | "nige" | "senko" | "sashi" | "oikomi"
       algo   … "drama"(波乱) | "real"(リアル)
       raceLen / speed … コースの距離[m]と速度[m/s]。COURSE_PRESETS から渡す
     race.progress(i,t) … レース時刻t(先頭は t=0.96 でゴール)の進行度(1でゴール線)
     race.lanes(t)      … 全馬の横位置[m](正が内側)
     race.goalSec(i)    … 馬iがゴールする時刻[秒](動画の先頭から)

   乱数はすべて seed から作る。同じ入力なら、同じレースになる。
   © GraphRace Studio. 無断複製・転載・改変配布を禁じます。
   ===================================================================== */
(function(global){
"use strict";

const FPS = 30;
const RESULT_SEC = 2;   // 結果発表の秒数

/* 走路の半幅[m]。全長24mはJRAの芝コース(20〜30m)の実寸レンジ。
   16頭のゲート(1.35m×16=21.6m)が収まる幅から決めている。
   ラチ・距離標・スタンド位置・走行レーンの内外clampは全てここから導出する */
const TRACK_HALF = 12;

const GATE_LANE_W = 1.35;   // ゲート1房の幅 = 発走直後の馬間隔[m]


/* ================= コースプリセット =================
   「コースを選ぶ = レース距離と尺が決まる」方式。
   馬の速度は実測ベースで固定し、動画の長さはそこから逆算する
   (距離が短いほど平均速度が速いのも実際どおり)。

   straight/radius はオーバルの実寸[m]。raceLen との組み合わせで
   スタート地点が決まる = どのコーナーから走り出すかが決まる。 */
const COURSE_PRESETS = {
  short: { label:"ショート", raceLen:469,  straight:210, radius:64,  runOut:60,  speed:17.5,
           note:"向正面から118mの助走→ワンターン→最終直線150m。ゴール後も60mの直線が残る" },
  local: { label:"小回り",   raceLen:1000, straight:299, radius:64,  runOut:110, speed:17.4,
           note:"1周1000mをちょうど1周。地方競馬場サイズ。助走→1〜2角→向正面→3〜4角→最終直線189m" },
  tokyo: { label:"広い",     raceLen:2400, straight:600, radius:167, runOut:150, speed:16.7,
           note:"東京競馬場に近い構成 (1周2249m)。スタンド前から助走300m、2コーナーを回って最終直線450m" },
};

/* ---------- 乱数 (シード付き・決定論) ---------- */
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;
  let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;
  return((t^t>>>14)>>>0)/4294967296;}}

function smoothstep(a,b,x){
  const t=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

/* ---------- レース展開エンジン ----------
   着順は保証しつつ、道中はノイズで入れ替わる。ゴール接近でノイズ減衰 */
class RacePlan {
  constructor(numHorses, finishOrder, seed, styleOverrides, algo){
    // finishOrder[i] = 馬iの着順(1始まり)
    // styleOverrides[i] = "auto" | "oonige" | "nige" | "senko" | "sashi" | "oikomi"
    // algo = "drama"(波乱: 演出重視) | "real"(リアル: 実戦シミュレーション)
    this.n = numHorses;
    this.algo = algo || "drama";
    const rng = mulberry32(seed);
    this.horses = [];

    /* ============ 脚質の割り当て ============
       大逃げ: 逃げのうち、2番手以下を大きく引き離して単騎で行く
       逃げ:   道中先頭を引っ張る
       先行:   好位2〜4番手
       差し:   中団待機から伸びる
       追込:   最後方待機からの末脚
       手動指定された馬はそれを尊重し、「自動」の馬だけシードで抽選。
       自動枠には最低1頭の逃げを保証 (手動で逃げがいる場合は不要)

       [波乱] 見せ場ブースト(kick)と叩き合い(duel)で山場を演出。
              仕掛けは短く鋭く、直線でドラマが起きる
       [リアル] kickなし。各馬はスタートからゴールまで役割を一貫遂行し、
              仕掛け窓を広く取った持続的なロングスパートで
              自然に順位が入れ替わる。人工的な山は作らない */
    const STYLE_SETS={
      drama:{
        /* 大逃げは逃げの延長線上。道中の位置を大きく前に取り、
           見せ場ブーストも逃げより早く・大きくして後続を突き放す。
           着順どおりに決着させる仕組みは他の脚質とまったく同じなので、
           1着なら逃げ切り、下位なら失速して飲み込まれる形になる */
        oonige:{name:"大逃げ",earlyM:[ 32.0,4.0], moveM:[200, 30], kick:{atM:330,widthM:90,amp:3.0}},
        nige:  {name:"逃げ", earlyM:[ 16.0,3.0], moveM:[160, 30], kick:{atM:270,widthM:70,amp:2.0}},
        senko: {name:"先行", earlyM:[  6.0,4.0], moveM:[300,130], kick:null},
        sashi: {name:"差し", earlyM:[ -6.0,4.5], moveM:[260, 70], kick:{atM:200,widthM:60,amp:0.9}},
        oikomi:{name:"追込", earlyM:[-16.0,5.0], moveM:[180, 35], kick:{atM:110,widthM:45,amp:1.3}},
      },
      real:{
        /* 実戦の隊列: 逃げが単騎で前、後ろは脚質ごとの「団子(集団)」を作る。
           earlyM = [基準となる前後位置(m), そこからのばらつき(±m)]
           脚質どうしは大きく離し、同じ脚質の中はほどよくばらけさせることで、
           中継で見る「いくつかの塊が間隔を空けて連なる」隊列になる。
           以前は全体が17mほどしかなく、16頭では1頭あたり1.1m間隔=横一線に
           見えていた。実際の中盤は先頭から最後尾まで40〜60mある。
           moveM = [仕掛け開始, 仕掛け完了] の残り距離(m)

           逃げ:   スタートからゴールまで先頭。前に行かせない勝負根性。
                   スタミナ型なので早めから粘り、最後まで渋太い
           大逃げ: 逃げのさらに前。テンから飛ばして単騎で大きく離し、
                   後続とは常に馬群ひとつぶんの差を空けて走る。
                   離した脚は使ってしまっているので、仕掛けどころで
                   後続が押し上げてくると差は急速に詰まっていく
           先行:   3〜4番手の好位。直線で一気に先頭に立って押し切る
           差し:   中団〜後方待機。3〜4コーナーからロングスパート
           追込:   後方・最後尾で待機。直線で脚を爆発、ゴール寸前で決着 */
        oonige:{name:"大逃げ",earlyM:[ 40.0,3.0], moveM:[520, 45], kick:null, ten:[3.5,1.0]},
        nige:  {name:"逃げ", earlyM:[ 20.0,2.5], moveM:[420, 30], kick:null, ten:[2.0,0.8]},
        senko: {name:"先行", earlyM:[  8.0,4.0], moveM:[330, 60], kick:null, ten:[0.7,0.4]},
        sashi: {name:"差し", earlyM:[ -7.0,5.0], moveM:[620,110], kick:null, ten:null},
        oikomi:{name:"追込", earlyM:[-20.0,6.0], moveM:[240, 15], kick:null, ten:null},
      },
    };
    const STYLES=STYLE_SETS[this.algo] || STYLE_SETS.drama;
    const ov = styleOverrides || [];
    const styleKeys = new Array(numHorses).fill(null);
    const autoIdx = [];
    let manualNige = 0, manualOonige = 0;
    for(let i=0;i<numHorses;i++){
      const v = ov[i];
      if(v && v!=="auto" && STYLES[v]){
        styleKeys[i]=v;
        // 大逃げも「前に行く馬」なので、逃げの保証数にはこちらも数える
        if(v==="nige"||v==="oonige") manualNige++;
        if(v==="oonige") manualOonige++;
      } else autoIdx.push(i);
    }
    // 自動枠の抽選プール: 逃げの保証数を確保してから残りを配分
    const pool=[];
    const nigeNeed=Math.max(0, (numHorses>=13?3:numHorses>=8?2:1) - manualNige);
    for(let k=0;k<Math.min(nigeNeed, autoIdx.length);k++) pool.push("nige");
    /* 自動枠の逃げのうち1頭だけを、たまに大逃げへ格上げする。
       ・「2番手以下を大きく引き離す」脚質なので、複数いると成立しない。
         だから自動で作るのは最大1頭
       ・手動で大逃げを指定した馬がいるなら、自動では作らない (指定を優先)
       抽選は本流とは別の乱数列で引く。こうすると大逃げが出なかった回は
       乱数の消費が増えず、同じシードで以前とまったく同じ展開が再現される */
    const OONIGE_CHANCE=0.30;
    if(!manualOonige && pool.length && mulberry32((seed>>>0)^0x5f3a7b1)()<OONIGE_CHANCE){
      pool[0]="oonige";
    }
    while(pool.length<autoIdx.length){
      const r=rng();
      pool.push(r<0.40?"senko" : r<0.72?"sashi" : "oikomi");
    }
    // プールをシャッフルして自動枠に割り当て
    for(let k=pool.length-1;k>0;k--){
      const j=(rng()*(k+1))|0;[pool[k],pool[j]]=[pool[j],pool[k]];}
    autoIdx.forEach((horse,p)=>{ styleKeys[horse]=pool[p]; });
    this.styleNames = styleKeys.map(k=>STYLES[k].name);

    /* --- ゴールの着差を抽選 ---
       表記はJRA成績表と同じ書式 (「馬身」は付けず、端数は 1.1/2 のドット表記)。
       数値は 1馬身 = 2.4m 換算 */
    const MARGINS=[
      ["ハナ",0.10],["アタマ",0.25],["クビ",0.45],["1/2",1.2],
      ["3/4",1.8],["1",2.4],["1.1/2",3.6],["2",4.8],
      ["2.1/2",6.0],["3",7.2],["4",9.6],["5",12.0],
      ["7",16.8],["大差",24.0],
    ];
    const cumMeters=[0];
    this.marginNames=[];
    for(let r=2;r<=numHorses;r++){
      const k=(rng()*MARGINS.length)|0;
      cumMeters.push(cumMeters[r-2]+MARGINS[k][1]);
      this.marginNames.push(MARGINS[k][0]);
    }
    this.cumMeters=cumMeters;

    for(let i=0;i<numHorses;i++){
      const rank = finishOrder[i];
      const st = STYLES[styleKeys[i]];
      // 道中の位置: 脚質の基準位置 + ばらつき (m)
      const earlyMeters = st.earlyM[0] + (rng()-0.5)*2*st.earlyM[1];
      // 仕掛けのタイミング: 脚質基準に個体差
      // (リアルは役割を一貫させるため個体差を小さく取る)
      const jitW = this.algo==="real" ? 14 : 40;
      const jit=()=> (rng()-0.5)*jitW;
      const moveStartM = st.moveM[0]+jit();
      const moveEndM   = Math.max(12, st.moveM[1]+jit()*0.5);
      // 見せ場ブースト: 仕掛け中に一瞬だけ余計に伸びる山 (m)
      const kick = st.kick
        ? {atM:st.kick.atM+jit()*0.5, widthM:st.kick.widthM,
           amp:st.kick.amp*(0.7+rng()*0.6)}
        : null;
      const finalMeters = cumMeters[rank-1];
      // テンの主張 (リアル): ハナを取りに行く序盤の一時加速
      const tenMeters = st.ten ? st.ten[0]+(rng()-0.5)*2*st.ten[1] : 0;
      /* 道中の位置取り変化 (リアルのみ・約1〜2割の馬):
         中盤以降にじわりと押し上げる / 少し控える。
         それ以外の馬は役割どおりの位置を一定に保つ */
      let driftMeters=0, driftWin=null;
      const isFront = styleKeys[i]==="nige" || styleKeys[i]==="oonige";
      if(this.algo==="real" && !isFront && rng()<0.15){
        const advance = earlyMeters < -5 ? true : rng()<0.5; // 後方は押し上げのみ
        driftMeters = advance ? 1.8+rng()*2.4 : -(1.5+rng()*1.8);
        const start = 0.38+rng()*0.14;          // レースの38〜52%地点から
        driftWin = [start, Math.min(0.80, start+0.26+rng()*0.10)];
      }
      // 道中の微揺れ
      const waves=[];
      for(let w=0;w<2;w++){
        waves.push({ f:3+rng()*3, ph:rng()*Math.PI*2, amp:0.0012+rng()*0.0015 });
      }
      // 叩き合い: 波乱モードのみ・1-2着がクビ以内のときだけ
      // (リアルモードでは人工的な揺れを加えず、僅差でも滑らかに決着する)
      const gap12=cumMeters[1]??99;
      const duel = (this.algo==="drama" && rank<=2 && gap12<=0.5)
        ? {amp:Math.min(0.0022, gap12*0.004+0.0008), ph:(rank===1?0:Math.PI)}
        : null;
      this.horses.push({ rank, earlyMeters, moveStartM, moveEndM, kick,
                         finalMeters, tenMeters, driftMeters, driftWin,
                         waves, duel });
    }
  }
  /* コース長確定後、メートル指定を進行度に換算。
     各馬が自分のタイミングで「道中位置 → 最終着差位置」へ遷移する */
  bindCourse(raceLen){
    this.raceLen=raceLen;
    /* 戦術パラメータの距離補正
       ------------------------------------------------------------
       仕掛けどころ(残り600m前後)は実戦では距離に依らずほぼ絶対値。
       なので基準1200m以上ではそのまま使い、短いコースでのみ比率で縮める。
       こうしないと「残り620mから仕掛け」が469mのコースで進行度マイナスになり、
       スタート時点で全馬が全開 = 脚質の描き分けが消える。

       縮めるのは「レースのどのタイミングか」を表す量だけ。
       着差・隊列の間隔・ブーストの伸び幅は物理距離なので据え置く。 */
    const k = Math.min(1, raceLen/1200);
    this.tacticK = k;
    const m=(x)=>1-x*k/raceLen; // 残りx[m](距離補正込み) → 進行度
    for(const h of this.horses){
      h.earlyOffset = h.earlyMeters/raceLen;
      h.finalOffset = -h.finalMeters/raceLen;
      /* --- 仕掛けの完了を「その馬自身のゴール」に合わせて後ろへ延ばす ---
         進行度は base(先頭基準の時計) + offset で、offset が定数になった時点で
         全馬の間隔が凍る = 順位が動かなくなる。従来は全馬が同じ地点で
         凍っていたため、1着がゴールする数秒前から最後尾まで並びが固定され、
         後方の決着も「もう決まった隊列がただ流れてくる」だけになっていた。

         その馬が線を越えるのは base = 1 + 着差/raceLen (= finishBase)。
         そこから SETTLE_M 手前までは動き続けてよい。
         後ろの馬ほど finishBase が大きいので、上位が入線した後も
         下位はまだ動いている = 後方の攻防が最後まで続く。

         最終着順は崩れない: 各馬は自分のゴール手前 SETTLE_M で
         必ず finalOffset に収束し、そこから線までは一定の間隔で走る。
         進行度は単調増加を保証してあるので、収束点より前に線を越えることもない */
      const SETTLE_M = 12;
      h.finishBase = 1 + h.finalMeters/raceLen;
      h.move=[m(h.moveStartM),
              Math.max(m(h.moveEndM), h.finishBase - SETTLE_M/raceLen)];
      h.tenOffset = h.tenMeters/raceLen;
      h.driftOffset = h.driftMeters/raceLen;
      if(h.kick){
        h.kickCenter=m(h.kick.atM);
        h.kickSigma=h.kick.widthM*k/raceLen;
        h.kickAmp=h.kick.amp/raceLen;
      }
    }
    /* --- 進行度の単調性を保証する ---
       「道中の位置 → 最終着差の位置」への遷移が、着差の大きさに対して
       窓が狭すぎると d(進行度)/d(時刻) が負になり、馬が後ろ向きに滑る。
       歩容は走行距離で駆動しているので、同時に脚のコマも止まって見える。
       (着差の合計が大きい回 × 短いコース で顕著に出ていた)

       遷移窓の最大傾きは 1.5/幅 なので、必要な幅を逆算して前へ広げる。
       広げきれない場合もあるが、そのぶん傾きは緩和される。
       BUDGET_* = 先頭のペースに対して各項が食ってよい速度の割合 */
    const BUDGET_MOVE = 0.45, BUDGET_KICK = 0.12;
    for(const h of this.horses){
      const dOff = Math.abs(h.finalOffset - h.earlyOffset)
                 + Math.abs(h.driftOffset || 0);
      const need = dOff*1.5/BUDGET_MOVE;
      if(h.move[1]-h.move[0] < need) h.move[0] = Math.max(0, h.move[1]-need);
      if(h.kick){
        // ガウス山の最大傾きは 0.858*amp/sigma。同じ制約に収める
        const minSigma = 0.858*Math.abs(h.kickAmp)/BUDGET_KICK;
        if(h.kickSigma < minSigma) h.kickSigma = minSigma;
      }
    }
    // ノイズ減衰と叩き合いの窓 (残り距離基準)
    this.calmStart=m(320);      // 残り320mで道中の微揺れが消え始める
    this.duelRise=[m(200), m(150)];
    this.duelFade=[m(55),  m(12)];
    /* リアルモードの道中フェーズ:
       テン:     序盤の先行争い。短く収束して隊列が固まる
       押し上げ: 残り600m→350m。勝負どころで隊列が詰まる
                 (道中は動かさない: 3〜4コーナーからの押し上げに限定) */
    this.tenCenter = Math.min(0.18, 130*k/raceLen);
    this.tenSigma  = 90*k/raceLen;
    this.squeeze   = [m(600), m(350)];
  }
  // 時刻t(0..1) → 馬iの進行度
  /* 隊列の広がり具合 (0..1)。
     実戦では、発走後しばらくは全馬が固まって走り、ペースが落ち着くにつれて
     脚質どおりの位置に散って縦長になっていく。
     以前は発走90mで隊列が完成し、そのまま最後まで同じ縦長を保っていたので、
     序盤から後方勢が離れすぎていた。

     ここが返すのは「脚質による前後差」に掛ける倍率。
     最終着差(finalOffset)には掛けないので、ゴールの着差は影響を受けない */
  spreadGrow(base){
    const START=0.30;   // 発走直後の広がり (完成形の30%)
    return START + (1-START)*smoothstep(120/this.raceLen, 0.50, base);
  }

  progress(i, t){
    const h = this.horses[i];
    const base = t / 0.96;   // 先頭基準: t=0.96で進行度1.0
    const grow = this.spreadGrow(base);
    let offset;
    if(this.algo==="real"){
      /* --- リアル: 実戦のレース運び ---
         1. テン: 逃げ・先行がハナを主張して飛び出す (一時的な加速)
         2. 道中: 縦長の隊列をほぼ保つ。約3割の馬だけ、
            ゆっくり押し上げる/控える位置取りの変化をする
         3. 3〜4角: 残り850mから隊列が圧縮 (後方勢の押し上げ)
         4. 直線: ロングスパートで各馬の役割どおりに決着へ */
      let e0 = h.earlyOffset;
      if(h.driftWin){ // 道中の位置取り変化 (数百mかけて緩やかに)
        e0 += h.driftOffset * smoothstep(h.driftWin[0], h.driftWin[1], base);
      }
      const sq = smoothstep(this.squeeze[0], this.squeeze[1], base);
      // 序盤は密→中盤以降に縦長へ。勝負どころではやや圧縮
      const effEarly = e0 * grow * (1 - 0.28*sq);
      const s = smoothstep(h.move[0], h.move[1], base);
      offset = effEarly + (h.finalOffset - effEarly)*s;
      if(h.tenOffset){ // テンの主張: 出して行って、折り合って落ち着く
        const d=(base-this.tenCenter)/this.tenSigma;
        offset += h.tenOffset*Math.exp(-d*d);
      }
    } else {
      /* --- 波乱: 演出重視 (従来) --- */
      const s = smoothstep(h.move[0], h.move[1], base);
      const e0 = h.earlyOffset * grow;   // 序盤は密→中盤以降に縦長へ
      offset = e0 + (h.finalOffset - e0)*s;
      // 見せ場ブースト: ガウス山 (逃げの突き放し / 差し・追込の急伸)
      if(h.kick){
        const d=(base-h.kickCenter)/h.kickSigma;
        offset += h.kickAmp*Math.exp(-d*d);
      }
      // 叩き合い: 1-2着僅差のときだけ、ゴール前で鼻面の出し入れ
      if(h.duel){
        const win = smoothstep(this.duelRise[0],this.duelRise[1],base)
                  *(1-smoothstep(this.duelFade[0],this.duelFade[1],base));
        offset += Math.sin(base*46 + h.duel.ph) * h.duel.amp * win;
      }
    }
    /* 道中の微揺れ。残り320mでいったん静まるが、完全には消さず
       LATE_LEVEL だけ残して自分のゴール直前まで持たせる。
       これで上位が入線した後も、後方では馬体を併せる動きが続く。
       自分のゴール手前 (SETTLE_M と同じ幅) で必ず0になるので着順は動かない */
    const LATE_LEVEL = 0.5;
    const mid  = 1-smoothstep(this.calmStart, this.calmStart+120/this.raceLen, base);
    const own  = 1-smoothstep(h.finishBase-30/this.raceLen, h.finishBase-12/this.raceLen, base);
    const calm = Math.max(mid, LATE_LEVEL) * own;
    const noiseGain = this.algo==="real" ? 0.22 : 1;
    let noise=0;
    for(const w of h.waves) noise += Math.sin(base*w.f*Math.PI*2+w.ph)*w.amp;
    offset += noise * calm * noiseGain * Math.min(1, base*6);
    /* ゲート発走: スタート時点は全馬横一線 (offset=0)。
       最初の90mで脚質どおりの隊列が形成される */
    const rampIn = smoothstep(0, 90/this.raceLen, base);
    return Math.max(0, base + offset*rampIn);
  }
}
/* 1レースぶんの進路取り。積分結果のキャッシュはレースごとに持つ。
   cfg は { n, raceLen, speed, gates }、plan は RacePlan */
function createLanes(cfg, plan){
  /* ================= レーンの前進積分 =================
     進路取りは「前が塞がれたら外へ、空いたら内へ、ただし併走中の馬の進路は
     横切らない」という逐次的なルールなので、前のステップの結果が必要になる。
     そこでレース開始からのレーン状態を固定グリッド上に積み上げてキャッシュする。

     グリッドはフレームではなくレース時刻の等間隔なので、
     frame → 同じ step → 同じ値。再生位置をどこへ動かしても結果は同一で、
     書き出しの決定論も保たれる。設定やシードを変えた時だけ捨てる */
  let laneTrace=null, laneDtT=0, laneDtSec=0, laneSideMem=null;
  const LANE_CLEAR=0.9;    // 併走とみなす横の間隔 (レーン単位)
  const LANE_SIDE=2.6;     // 馬体が並んでいるとみなす前後の間隔 [m]
  const LANE_OUT=1.45;     // 進路を変える速さ [レーン単位/秒]
  const LANE_RET=0.55;     // 内へ戻す速さ
  const LANE_STEP=-1.35, LANE_IN=TRACK_HALF-1.7;   // 内ラチ沿いを基準に、外へ広がる
  const LANE_INNER=TRACK_HALF-1.55, LANE_OUTER=-(TRACK_HALF-0.5);
  const LGAP=1.05;            // 保証する横間隔[m]
  const LONG0=2.5, LONG1=3.4; // 前後この範囲で馬体が重なり得る
  /* 【重要】横方向の最大速度[m/s]。押し分け(接触)ぶんも含めた上限。
     全速で走る馬が横へ動ける速さは実際にはせいぜい1〜2m/s。

     以前は押し分けを毎フレームゼロから解き直しており、上限が無かった。
     8反復の緩和は入力にわずかな変化があると解が大きく動くため、
     接触した瞬間に1フレームで最大1.15m(=34m/s。前進速度より速い)横へ飛んでいた。
     ここを積分に載せて上限をかけるのが、横ズレを止める要。 */
  const LAT_MAX=2.5;

  /* 1グリッド分の横位置を解く。
       1. 各馬が行きたい横位置(target)へ、上限速度の範囲で寄せる
       2. その配置で押し分けを解く(8反復)
       3. 押し分けを含めた1ステップの総移動量を、もう一度上限で抑える ← 飛びを止める要
     3で抑えた結果すれ違いが残っても、次のステップで押し分けが効き続けるので
     0.2〜0.4秒かけて解消する。実際の馬も瞬間的に真横へは動けない */
  function laneSolveStep(n, P, target, Lprev, dt){
    const cap=LAT_MAX*dt;
    const clampLane=(v)=>Math.min(LANE_INNER, Math.max(LANE_OUTER, v));
    const rate=(from,to)=>from+Math.max(-cap, Math.min(cap, to-from));
    const L=new Array(n);
    for(let i=0;i<n;i++) L[i]=rate(Lprev[i], target[i]);

    for(let it=0; it<8; it++){
      for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
        const dp=(P[i]-P[j])*cfg.raceLen;
        const along=1-smoothstep(LONG0, LONG1, Math.abs(dp));
        if(along<=0) continue;
        const dl=L[i]-L[j];
        const need=LGAP-Math.abs(dl);
        if(need<=0) continue;
        /* 押し分ける向き:
           離れている間は実際の左右、重なりかけたら接触前の左右(laneSideMem)を使う。
           これが無いと重なった瞬間に符号が反転し、相手をすり抜けて反対側へ飛ぶ */
        const trust=smoothstep(0.35, 1.05, Math.abs(dl));
        const dir=trust*Math.tanh(dl/0.30)
                + (1-trust)*Math.tanh(laneSideMem[i][j]/0.45);
        const wI=1/(1+Math.exp(dp/0.5));   // iが後ろ→1。後ろの馬が多めに避ける
        const push=need*along*0.34;
        L[i]=clampLane(L[i]+dir*push*(0.30+0.55*wI));
        L[j]=clampLane(L[j]-dir*push*(0.30+0.55*(1-wI)));
      }
    }
    for(let i=0;i<n;i++) L[i]=clampLane(rate(Lprev[i], L[i]));
    return L;
  }

  /* 各馬が行きたい横位置[m]。混雑度(U)から決まる隊列 + 発走直後の枠なり */
  function laneTargets(n, U, mlS, tb){
    const toPack=smoothstep(0, 140/cfg.raceLen, tb);
    const out=new Array(n);
    for(let i=0;i<n;i++){
      // 完全に並んだ場合の重なり回避 (馬ごとの微小な定位置バイアス)
      const bias=(((i*0.618034)%1)-0.5)*0.45;
      const dyn=LANE_IN+(Math.min(mlS,U[i])+bias)*LANE_STEP;
      /* 発走直後はゲートの枠順どおりに横一線。
         最初の140mで内ラチ沿いの隊列へ収束する (実戦の枠なり〜内へ寄せる動き)。
         laneは正が内側。馬番1が最内になるよう内→外の順に並べる */
      const gate=((n-1)/2-(cfg.gates[i]-1))*GATE_LANE_W;
      out[i]=gate+(dyn-gate)*toPack;
    }
    return out;
  }

  /* ペアごとの「最後に前後が十分離れていたときの左右関係」を更新する。
     接触中はこの値が更新されないので、押し分けの向きが反転しない。
     毎ステップ前向きに更新するだけなので、過去へ遡る探索は不要 */
  function laneUpdateSideMem(n, P, L){
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)
      if(Math.abs((P[i]-P[j])*cfg.raceLen)>LONG1) laneSideMem[i][j]=L[i]-L[j]+0.02;
  }

  function laneBuildTo(tNow){
    const n=cfg.n;
    if(!laneTrace){
      const raceSec=cfg.raceLen/cfg.speed;
      /* 積分の時間刻み[秒]。接触の解消はここの粒度で進むので、
         レーン判断だけだった頃の0.3秒(=9フレーム)では粗すぎる */
      laneDtSec=0.1;
      laneDtT=laneDtSec/raceSec;
      const P0=new Array(n), U0=new Array(n).fill(0);
      for(let i=0;i<n;i++) P0[i]=plan.progress(i,0);
      laneSideMem=[]; for(let i=0;i<n;i++) laneSideMem.push(new Array(n).fill(0));
      const L0=laneTargets(n, U0, 3.0, 0);
      laneUpdateSideMem(n, P0, L0);
      laneTrace=[{P:P0, U:U0, L:L0}];
    }
    const K=Math.floor(tNow/laneDtT);
    /* K+2 まで積む。Catmull-Rom 補間が前後1点ずつ余分に要る。
       先が無いと、順再生(まだ積んでいない)と巻き戻し(既に積んである)で
       値が変わってしまうため、必ず先まで積んでから読む */
    for(let k=laneTrace.length; k<=K+2; k++){
      const prev=laneTrace[k-1], U=prev.U, P=new Array(n);
      const ts=Math.min(1.005, k*laneDtT);
      for(let i=0;i<n;i++) P[i]=plan.progress(i,ts);
      // 直線に近いほど前を広く見て、外への持ち出しも許す
      const tb=Math.min(1.005, ts/0.96);
      const stg=smoothstep(1-420/cfg.raceLen, 1-200/cfg.raceLen, tb);
      const gapS=5.0+7.0*stg;
      const mlS=Math.min(12, 3.0+5.0*stg+Math.max(0,n-10)*0.3);
      const next=U.slice();
      for(let i=0;i<n;i++){
        let blocked=false;
        for(let j=0;j<n && !blocked;j++){
          if(j===i) continue;
          const d=(P[j]-P[i])*cfg.raceLen;               // +なら j が前
          if(d<=0 || d>gapS) continue;
          if(Math.abs(U[j]-U[i])<LANE_CLEAR) blocked=true; // 真正面が塞がっている
        }
        /* 移動先の可否は「行こうとしている側」だけを見る。
           今ふさいでいる馬(同じレーンの前方)は、まさに避けようとしている
           相手なので判定から外す。ここを両側で見ると、真後ろについた馬が
           外へ動き出せず縦一列のまま抜き合うことになる */
        const canMove=(target,outward)=>{
          for(let j=0;j<n;j++){
            if(j===i) continue;
            if(Math.abs((P[j]-P[i])*cfg.raceLen)>LANE_SIDE) continue; // 馬体が並んでいない
            if(outward ? (U[j]<=U[i]) : (U[j]>=U[i])) continue;       // 進行方向の側にいない
            if(Math.abs(U[j]-target)<LANE_CLEAR) return false;         // 併走中の馬の進路を横切る
          }
          return true;
        };
        if(blocked){
          /* 基本は外へ回る。外も併走馬で塞がっている時に限り、
             内が空いていれば内へ潜る (実戦の「内を突く」)。
             外を優先するのは、内は空いていても詰まるリスクが高いため */
          const outT=Math.min(mlS, U[i]+LANE_OUT*laneDtSec);
          if(canMove(outT,true)) next[i]=outT;
          else if(U[i]>0){
            const inT=Math.max(0, U[i]-LANE_OUT*laneDtSec);
            if(canMove(inT,false)) next[i]=inT;
          }
        }else if(U[i]>0){
          // 直線では自分の進路を保つ (内へ切り込まない)
          const tgt=Math.max(0, U[i]-LANE_RET*(1-stg)*laneDtSec);
          if(canMove(tgt,false)) next[i]=tgt;
        }
      }
      // 横位置は「上限速度つきの状態」として前向きに積む
      const L=laneSolveStep(n, P, laneTargets(n, next, mlS, tb), prev.L, laneDtSec);
      laneUpdateSideMem(n, P, L);
      laneTrace.push({P, U:next, L});
    }
  }

  /* 各馬の横位置[m]。正が内側。
     グリッド間は Catmull-Rom で補間する。線形だと継ぎ目で横速度が不連続になり、
     そこがカクつきとして残るため。前後1点ずつ余分に使うので K-1〜K+2 を参照する */
  function laneLateralAt(tNow){
    laneBuildTo(tNow);
    const n=cfg.n, K=Math.floor(tNow/laneDtT), last=laneTrace.length-1;
    const at=(k)=>laneTrace[Math.max(0,Math.min(k,last))].L;
    const p0=at(K-1), p1=at(K), p2=at(K+1), p3=at(K+2);
    const w=Math.max(0,Math.min(1,(tNow-K*laneDtT)/laneDtT));
    const w2=w*w, w3=w2*w;
    const h00=2*w3-3*w2+1, h10=w3-2*w2+w, h01=-2*w3+3*w2, h11=w3-w2;
    const out=new Array(n);
    for(let i=0;i<n;i++){
      const a=p1[i], b=p2[i];
      const m0=0.5*(b-p0[i]), m1=0.5*(p3[i]-a);
      // Catmull-Rom はわずかに行き過ぎることがあるので、ラチの内側へ収め直す
      out[i]=Math.min(LANE_INNER, Math.max(LANE_OUTER,
        h00*a + h10*m0 + h01*b + h11*m1));
    }
    return out;
  }
  return laneLateralAt;
}

/* ---------- 時間配分 (フレーム番号 ⇔ レース時刻) ----------
   cfg は { n, raceLen, speed }、plan は RacePlan */
function createTimeline(cfg, plan, gateSec, introSec){
  /* 時間配分: ゲート待機 → レース → 最後尾がゴール → 結果発表
     ------------------------------------------------------------
     以前は総尺を先に決めて逆算していたが、それだと着差の合計が大きい回に
     最後尾のゴールが総尺をはみ出し、結果発表が出ないまま動画が終わっていた。
     レース区間 t∈[0,1] に収まる後続の遅れは raceLen の約4%分しかなく、
     実速度化でこの4%が秒数として短くなったため頻発するようになった。

     そこで順序を逆にして、レース尺 → 最後尾のゴール → 結果発表 の順に
     積み上げ、総尺は最後に確定させる。着差が大きい回はそのぶん動画が伸びる
     (実際の中継も後続がゴールするまで映すので、挙動としても自然) */
  const resultSec=RESULT_SEC;
  const introFrames=Math.round(introSec*FPS);
  const gateFrames=introFrames+Math.round(gateSec*FPS);
  const raceFrames=Math.round((cfg.raceLen/cfg.speed)*FPS); // t∈[0,1] にあてるフレーム数

  /* --- ゴール瞬間のスローモーション (タイムリマップ) ---
     1着がゴールする LEAD_M 手前から、3着が線を越えた TAIL_M 後まで。

     倍率を固定していたが、実速度化で破綻したので秒数指定に変えた。
     以前は「1200mを16.8秒」= 71m/s だったので16mの通過が0.22秒しかなく、
     7.7倍に伸ばして約1.7秒に収まっていた。実速度(17m/s)では同じ16mに
     0.9秒かかるため、同じ倍率だと7秒近い間延びしたスローになる。

     そこで「スロー区間が何秒に見えるか」を先に決め、倍率はそこから逆算する。
     着差が大きい回は等倍のままにする(伸ばす必要がない)。
     フレーム→レース時刻の写像は単調・決定論なので書き出し互換 */
  let timeWarp=null;
  {
    const SLOW_SEC = 3.0;   // スロー区間の見かけの長さ[秒]
    const LEAD_M   = 8;     // 1着ゴールの何m手前から入るか
    const TAIL_M   = 2;     // 最終対象馬がゴールした何m後まで続けるか

    // 3着まで映す (3頭に満たない場合は最下位まで)
    const lastIdx = Math.min(cfg.n, 3) - 1;
    const gTop = plan.cumMeters[lastIdx] || 0;   // 1着から3着までの実距離[m]

    const tA = 0.96*(1 - LEAD_M/cfg.raceLen);
    const tB = 0.96*(1 + (gTop+TAIL_M)/cfg.raceLen);
    const naturalSec = (LEAD_M + gTop + TAIL_M)/cfg.speed; // 等倍なら何秒か
    const k = Math.max(1, SLOW_SEC/naturalSec);            // 等倍より速くはしない
    const w = tB-tA;
    const Rn = raceFrames/(1-w + w*k); // 通常区間の実効フレームレート係数
    timeWarp = { tA, tB, k, Rn,
      fA: tA*Rn, fB: tA*Rn + w*k*Rn };
  }

  /* 最後尾がゴールする時刻を求め、その直後に結果を出す。
     総尺はここから確定するので、何頭でどんな着差でも必ず全馬のゴールが映る。

     以前は「gateFrames+raceFrames」を下限に置いていた。これは進行度t=1
     (先頭が線の4%先まで走り切る)に対応する時刻で、着差が小さい回では
     こちらが効いてしまい、最後尾が通過してから数秒間、
     誰も走っていない決勝線を映し続けることになっていた。
     下限をやめ、最後尾の入線を基準に決める */
  const lastGap = plan.cumMeters[cfg.n-1]/cfg.raceLen;
  const allGoalFrame = gateFrames + Math.ceil(frameOfRaceT(0.96*(1+lastGap)));
  const resultsStartFrame = allGoalFrame + Math.round(FPS*0.6);   // 入線の余韻 0.6秒
  const totalFrames = resultsStartFrame + Math.round(resultSec*FPS);

  /* フレーム番号 → レース時刻t (スロー区間で進みが遅くなる単調写像) */
  function raceTOfFrame(f){
    if(!timeWarp) return f/raceFrames;
    const {tA,tB,k,Rn,fA,fB}=timeWarp;
    if(f<fA)  return f/Rn;
    if(f<fB)  return tA + (f-fA)/(k*Rn);
    return tB + (f-fB)/Rn;
  }
  /* レース時刻t → フレーム番号 (逆写像) */
  function frameOfRaceT(t){
    if(!timeWarp) return t*raceFrames;
    const {tA,tB,k,Rn,fA,fB}=timeWarp;
    if(t<tA) return t*Rn;
    if(t<tB) return fA + (t-tA)*k*Rn;
    return fB + (t-tB)*Rn;
  }
  return { introFrames, gateFrames, raceFrames, timeWarp, resultsStartFrame, totalFrames,
           raceTOfFrame, frameOfRaceT };
}

/* 1レースを組み立てる。入力はファイル先頭のコメントを参照 */
function create(input){
  const { seed=0, algo="drama", raceLen, speed, gateSec=0, introSec=0 } = input;
  const n = input.order ? input.order.length : input.n;
  const order = input.order || Array.from({length:n},(_,i)=>i+1);
  const gates = input.gates || Array.from({length:n},(_,i)=>i+1);
  const cfg = { n, raceLen, speed, gates };
  const plan = new RacePlan(n, order, seed, input.styles, algo);
  plan.bindCourse(raceLen);
  const tl = createTimeline(cfg, plan, gateSec, introSec);
  /* 先頭は t=0.96 で進行度1。後ろの馬は着差ぶんだけ遅れて線を越える */
  const goalT = (i)=> 0.96*(1 + plan.cumMeters[order[i]-1]/raceLen);
  return Object.assign(tl, {
    n, order, gates, plan,
    progress: (i,t)=>plan.progress(i,t),
    lanes: createLanes(cfg, plan),
    goalT,
    goalSec: (i)=>(tl.gateFrames + tl.frameOfRaceT(goalT(i)))/FPS,
  });
}

global.Real3DSim={ FPS, RESULT_SEC, TRACK_HALF, GATE_LANE_W, COURSE_PRESETS,
  mulberry32, smoothstep, create };
})(typeof window!=="undefined" ? window : globalThis);
