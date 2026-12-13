/* 名簿と組分け（予選の組に分ける部分）。画面（tool.js）とは次の窓口だけでつなぐ。
   ・parseRoster(text)         … 貼り付けた文字から名簿を作る（1行1人。タブ・カンマ区切りは先頭の列だけ）
   ・defaultPlan(人数)         … 組の数と「各組の上位◯人が決勝」の初期値
   ・autoAssign(ids, n)        … ランダムに n 組へ均等に振り分ける（Lottery.shuffle を使う）
   ・groups(roster, plan)      … 組ごとの名前の配列と、未割り当ての配列
   ・check(roster, plan)       … 組分けに問題がないか（issues が空なら ok）
   ・advancers(roster, plan, rec) … 各組の結果（rec[i] ＝組 i の id を着順に並べた配列）から決勝の出走者を作る
   plan = {n: 組の数(1〜10), k: 各組の上位◯人が決勝へ(0＝決勝なし), assign: {名簿の id: 組の番号}}
   n が 1 のときは分けずに1レースで走らせる（人数は MAX_HEAT まで）。
   ビルド時に lottery.js の後・tool.js の前へ連結して埋め込む（build/legacy-tool.mjs）。 */
const Heats=(()=>{
  const MAX_ROSTER=160,MAX_HEAT=16,MAX_N=10,MAX_K=5,NAME_LEN=10;
  function newId(){return "r"+Date.now().toString(36)+Math.random().toString(36).slice(2,8);}
  function parseRoster(text){
    const list=[],dup=[],seen={};
    let truncated=0,over=0;
    String(text||"").split(/\r?\n/).forEach(line=>{
      let name=line.split(/[\t,，、]/)[0].trim();
      if(!name)return;
      if(list.length>=MAX_ROSTER){over++;return;}
      if(name.length>NAME_LEN){name=name.slice(0,NAME_LEN);truncated++;}
      if(seen[name]&&!dup.includes(name))dup.push(name);
      seen[name]=true;
      list.push({id:newId(),name});
    });
    return{list,dup,truncated,over};
  }
  function defaultPlan(len){
    const n=len<=MAX_HEAT?1:Math.min(MAX_N,Math.ceil(len/8));
    const k=n>=2?Math.min(2,Math.floor(MAX_HEAT/n)):0;
    return{n,k};
  }
  function autoAssign(ids,n){
    const a={};
    Lottery.shuffle(ids).forEach((id,i)=>{a[id]=i%n;});
    return a;
  }
  function groups(roster,plan){
    const g=Array.from({length:plan.n},()=>[]),un=[];
    roster.forEach(r=>{
      const a=plan.assign&&plan.assign[r.id];
      if(Number.isInteger(a)&&a>=0&&a<plan.n)g[a].push(r);else un.push(r);
    });
    return{g,un};
  }
  function check(roster,plan){
    const{g,un}=groups(roster,plan),issues=[];
    if(un.length)issues.push({t:"un",n:un.length});
    g.forEach((l,i)=>{
      if(l.length>MAX_HEAT)issues.push({t:"big",i,n:l.length});
      else if(l.length<2)issues.push({t:"small",i,n:l.length});
    });
    let finalists=0;
    if(plan.n>=2&&plan.k>0){
      finalists=g.reduce((s,l)=>s+Math.min(plan.k,l.length),0);
      if(finalists<2||finalists>MAX_HEAT)issues.push({t:"final",n:finalists});
    }
    return{ok:!issues.length,issues,finalists};
  }
  function advancers(roster,plan,rec){
    const by={};roster.forEach(r=>{by[r.id]=r;});
    const out=[];
    for(let i=0;i<plan.n;i++)(rec[i]||[]).slice(0,plan.k).forEach(id=>{if(by[id])out.push(by[id]);});
    return out;
  }
  /* 景品リスト（連続抽選）。1行に1つ。「景品名 × 人数」「景品名 x2」人数は省略すると1、1〜5 */
  const MAX_PRIZES=30,MAX_WIN=5,PRIZE_LEN=24;
  function parsePrizes(text){
    const out=[];
    String(text||"").split(/\r?\n/).forEach(line=>{
      line=line.trim();
      if(!line||out.length>=MAX_PRIZES)return;
      let name=line,w=1;
      const m=line.match(/^(.*?)\s*[×xX＊*]\s*(\d+)\s*(?:人|名)?$/);
      if(m&&m[1].trim()){name=m[1].trim();w=Math.max(1,Math.min(MAX_WIN,+m[2]||1));}
      out.push({name:name.slice(0,PRIZE_LEN),w});
    });
    return out;
  }
  /* 順位ごとの景品。「1位: 旅行券」「2着 商品券」「3: お菓子」「1st: Gift」。1位から連続して書く（最大 MAX_RANK_PRIZES 位）。
     names は 1位・2位… の景品名（景品のない順位は ""）。count は順位つきの行の数、other はそれ以外の行の数。同じ順位を2回書いたり、他の書き方と混ぜたりしたら bad（順位を飛ばすのは「その順位は景品なし」） */
  const MAX_RANK_PRIZES=16;
  function parseRankPrizes(text){
    const byRank={};
    let count=0,other=0,bad=false;
    String(text||"").split(/\r?\n/).forEach(line=>{
      line=line.trim();
      if(!line)return;
      const m=line.match(/^(\d{1,2})\s*(?:位|着|st|nd|rd|th)\s*[:：]?\s*(.+)$/i)||line.match(/^(\d{1,2})\s*[:：]\s*(.+)$/);
      if(!m){other++;return;}
      count++;
      const r=+m[1];
      if(r<1||r>MAX_RANK_PRIZES||byRank[r])bad=true;else byRank[r]=m[2].trim().slice(0,PRIZE_LEN);
    });
    const names=[];
    let top=0;
    for(const k in byRank)top=Math.max(top,+k);
    for(let i=1;i<=top;i++)names.push(byRank[i]||"");
    if(count&&other)bad=true;
    return{count,other,bad,names};
  }
  function name(i){return String.fromCharCode(65+i);}
  return{MAX_ROSTER,MAX_HEAT,MAX_N,MAX_K,NAME_LEN,MAX_PRIZES,MAX_WIN,MAX_RANK_PRIZES,parsePrizes,parseRankPrizes,parseRoster,defaultPlan,autoAssign,groups,check,advancers,name};
})();
