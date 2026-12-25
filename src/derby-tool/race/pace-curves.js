/* ================= 脚質×距離の速度カーブ(データと読み出し) =================
   画面に依存しない。2D の RaceSim が使う(3D からも同じ名前 PaceCurves で読める)。
   いまの数値は手調整の仮の値。集計値に差し替えるときは、下の speed の表だけを入れ替える。

   speed[距離][脚質] … レースを等分した区間ごとの速さ(前半→終盤)。全体の平均に対する差[%]。
                       区間の数はいくつでもよい。平均との差に直して使うので、合計が 0 でなくてよい。
                       どの馬もゴール地点ではずれが 0 になるので、着順とゴール時刻は変わらない。 */
const PaceCurves=(()=>{
  const speed={
    // 短距離: 前半から速く、脚質の差がはっきり出る
    sprint:{nige:[5,3,0,-3,-5], senko:[2,1.5,0,-1.5,-2], sashi:[-2,-1,0,1,2],    oikomi:[-4.5,-3,0,3,4.5]},
    // 中距離: 逃げは中盤で息を入れ、追込は終盤に一気に脚を使う
    middle:{nige:[5,2,-1,-2,-4], senko:[2,1,0,-1,-2],     sashi:[-2,-1,-0.5,1,2.5], oikomi:[-4,-3,-1,2,6]},
    // 長距離: 全体にゆったりで、差は小さめ
    long:  {nige:[4,1,-1.5,-1,-2.5], senko:[1.5,0.8,0,-0.8,-1.5], sashi:[-1.5,-1,0,1.2,1.3], oikomi:[-3.5,-2.5,-0.5,2,4.5]},
  };
  /* share … 出走馬に割り当てる割合 / lag … 終盤まで後ろに控える演出の強さ(前に行く馬は弱める) */
  const styles={
    nige:  {share:0.15,lag:0.25},
    senko: {share:0.35,lag:0.6},
    sashi: {share:0.30,lag:1},
    oikomi:{share:0.20,lag:1},
  };
  const REF_COURSE=11000;   // ずれ[px]に直すときの基準の長さ(レース時間が変わっても隊列の開きは同じ)

  /* レース時間[秒] → 距離の区分 */
  const distanceFor=duration=>duration<=15?"sprint":duration<=25?"middle":"long";

  /* 進み具合 prog(0〜1)の時点で、平均的な馬より何 px 前にいるか(負は後ろ) */
  function offset(distance,style,prog){
    const a=speed[distance][style],n=a.length;
    const mean=a.reduce((s,x)=>s+x,0)/n;
    const p=Math.min(1,Math.max(0,prog))*n;
    let sum=0;
    for(let i=0;i<n&&i<p;i++)sum+=(a[i]-mean)*Math.min(1,p-i);
    return sum/n/100*REF_COURSE;
  }

  /* 頭数ぶんの脚質を割り当てる。割合どおりの枚数(逃げは最低1頭)を混ぜて配るので、着順とは無関係 */
  function assign(n,random){
    const keys=Object.keys(styles),deck=[];
    const want=keys.map(k=>styles[k].share*n);
    const count=want.map((w,i)=>Math.max(keys[i]==="nige"?1:0,Math.floor(w)));
    // 端数は、足りていない分が大きい脚質から。同じなら乱数で決める
    const tie=keys.map(()=>random());
    while(count.reduce((s,x)=>s+x,0)<n){
      let best=0;
      for(let i=1;i<keys.length;i++){const d=(want[i]-count[i])-(want[best]-count[best]);if(d>1e-9||(Math.abs(d)<=1e-9&&tie[i]>tie[best]))best=i;}
      count[best]++;
    }
    keys.forEach((k,i)=>{for(let j=0;j<count[i];j++)deck.push(k);});
    deck.length=n;
    for(let i=n-1;i>0;i--){const j=Math.floor(random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
    return deck;
  }

  return{speed,styles,distanceFor,offset,assign};
})();
