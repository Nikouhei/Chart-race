/* 抽選（着順をランダムに決める部分）。ツール本体（tool.js）とは次の窓口だけでつなぐ。
   ・draw(ids)           … 出走馬の id を渡すと、着順（先頭が1着）と抽選番号を返す
   ・isValid(d, ids)     … 保存してある抽選が、いまの出走馬と合っているか
   ・orderEntries(list,d)… 抽選の着順に出走馬を並べ替えた新しい配列（元は触らない）
   名簿の貼り付け・組分け・連続抽選などは、この上に載せる（tool.js には直接書かない）。
   ビルド時に tool.js の前へ連結して埋め込む（build/legacy-tool.mjs）。 */
const Lottery=(()=>{
  /* 0〜n-1 の整数。crypto.getRandomValues を使い、偏りが出ないよう端数は引き直す。
     使えない環境では Math.random に落とす */
  function secureInt(n){
    if(n<=1)return 0;
    const c=typeof crypto!=="undefined"&&crypto.getRandomValues?crypto:null;
    if(!c)return Math.floor(Math.random()*n);
    const buf=new Uint32Array(1);
    const limit=Math.floor(0x100000000/n)*n;
    do{c.getRandomValues(buf);}while(buf[0]>=limit);
    return buf[0]%n;
  }
  // Fisher–Yates。元の配列は変えない
  function shuffle(arr){
    const a=arr.slice();
    for(let i=a.length-1;i>0;i--){
      const j=secureInt(i+1);
      const t=a[i];a[i]=a[j];a[j]=t;
    }
    return a;
  }
  /* 抽選。number は画面に出す抽選番号（1〜99999。3D の展開シードにも使う）。
     着順は number から計算せず、独立に引く（番号の種類が少なくても着順の公平さが落ちない）。
     結果は保存して再現するので、番号はラベルとして使う */
  function draw(ids){
    return {order:shuffle(ids),number:1+secureInt(99999),at:Date.now()};
  }
  // 保存済みの抽選が、いまの出走馬（id の集まり）と同じ顔ぶれか
  function isValid(d,ids){
    if(!d||!Array.isArray(d.order)||d.order.length!==ids.length)return false;
    const have=new Set(ids);
    return d.order.every(id=>have.has(id))&&new Set(d.order).size===ids.length;
  }
  // 出走馬を抽選の着順に並べる（先頭が1着）
  function orderEntries(list,d){
    const by=new Map(list.map(e=>[e.id,e]));
    return d.order.map(id=>by.get(id));
  }
  // 保存データから読み戻した抽選の形を整える（不正なら null）
  function restore(raw){
    if(!raw||!Array.isArray(raw.order)||!raw.order.every(x=>typeof x==="string"))return null;
    const number=Number.isInteger(raw.number)&&raw.number>=1&&raw.number<=99999?raw.number:1;
    return {order:raw.order.slice(0,64),number,at:Number.isFinite(raw.at)?raw.at:0};
  }
  return {secureInt,shuffle,draw,isValid,orderEntries,restore};
})();
