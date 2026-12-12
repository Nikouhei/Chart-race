/*!
 * stock.js — 株価データ取得ハンドラ（Yahoo Finance 非公式APIのプロキシ）
 *
 * ブラウザから Yahoo を直接叩くと CORS で弾かれるため、同一オリジンの /api/stock/* で中継する。
 * Cloudflare Workers / Pages Functions / ローカル Node のいずれからも呼べるよう、
 * 標準の Request/Response だけに依存した 1 関数として実装している。
 *
 * エンドポイント:
 *   GET /api/stock/search?q=トヨタ
 *     -> { quotes: [{ symbol, name, exchange, type }] }
 *   GET /api/stock/chart?symbols=7203.T,NVDA&range=5y&interval=1wk
 *   GET /api/stock/chart?symbols=...&from=2020-09-01&to=2025-09-01&interval=1wk
 *     -> { series: [{ symbol, name, currency, points: [{ d: "2020-09-07", c: 1234.5 }] }], errors: [...] }
 *
 * ※ Yahoo Finance API は非公式。商用提供する場合は別プロバイダへ差し替える前提で、
 *   取得部分（fetchSearch / fetchChart）だけを置き換えれば済むように切り出してある。
 */

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36';
const MAX_SYMBOLS = 12;
const VALID_INTERVALS = new Set(['1d', '1wk', '1mo']);
const VALID_RANGES = new Set(['1mo', '3mo', '6mo', '1y', '2y', '5y', '10y', 'ytd', 'max']);

function json(body, status = 200, cacheSeconds = 0) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheSeconds > 0
      ? `public, max-age=${cacheSeconds}`
      : 'no-store'
  };
  return new Response(JSON.stringify(body), { status, headers });
}

function ymd(epochSeconds) {
  return new Date(epochSeconds * 1000).toISOString().slice(0, 10);
}

/* ---------- セッション（Cookie + crumb） ----------
 * Yahoo は Cookie の無いリクエストを 429 で弾くようになっている。
 * fc.yahoo.com で Cookie を取り、その Cookie で crumb を発行してもらってから本番の API を叩く。
 * 取れた組は使い回す（毎回取り直すとリクエストが3倍になるため）。
 */

const SESSION_TTL_MS = 30 * 60 * 1000;
let session = null;

function readSetCookies(res) {
  if (typeof res.headers.getSetCookie === 'function') {
    return res.headers.getSetCookie();
  }
  const raw = res.headers.get('set-cookie');
  return raw ? [raw] : [];
}

async function fetchCookie() {
  // A1 が無い Cookie だと 429 で弾かれる。A1 が揃う所を優先し、足りなければ次の候補を試す。
  const candidates = [
    'https://finance.yahoo.com/',
    'https://guce.yahoo.com/consent',
    'https://fc.yahoo.com/'
  ];

  let fallback = '';
  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*', 'Accept-Language': 'ja,en;q=0.8' },
        redirect: 'manual'
      });
      const pairs = readSetCookies(res)
        .map(c => c.split(';')[0].trim())
        .filter(c => c && !c.endsWith('='));
      if (!pairs.length) continue;

      const cookie = pairs.join('; ');
      if (pairs.some(c => c.startsWith('A1='))) return cookie;
      if (!fallback) fallback = cookie;
    } catch (_) { /* 次の候補へ */ }
  }
  return fallback;
}

async function getSession(forceRefresh = false) {
  if (!forceRefresh && session && Date.now() - session.at < SESSION_TTL_MS) return session;

  const cookie = await fetchCookie();
  let crumb = '';
  if (cookie) {
    try {
      const res = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
        headers: { 'User-Agent': UA, 'Accept': 'text/plain,*/*', 'Cookie': cookie }
      });
      if (res.ok) {
        const text = (await res.text()).trim();
        // エラー時に HTML が返ることがあるので、crumb らしい短い文字列のときだけ採用する
        if (text && text.length < 40 && !text.includes('<')) crumb = text;
      }
    } catch (_) { /* crumb 無しでも chart は通ることがあるので続行 */ }
  }

  session = { cookie, crumb, at: Date.now() };
  return session;
}

async function yahooFetch(rawUrl, attempt = 0) {
  // 重要: User-Agent を付けると Yahoo 側に 429 で弾かれる。
  // ブラウザを騙るヘッダーを付けない素のリクエストが一番安定して通る（実測で確認済み）。
  // 将来また弾かれ始めたときのために、失敗時だけ Cookie + crumb を付けて再試行する。
  const url = new URL(rawUrl);
  const options = {};

  if (attempt > 0) {
    const { cookie, crumb } = await getSession(attempt > 1);
    if (crumb) url.searchParams.set('crumb', crumb);
    if (cookie) options.headers = { Cookie: cookie };
  }

  const res = await fetch(url.toString(), options);

  if (!res.ok) {
    if (attempt < 2 && [401, 403, 429].includes(res.status)) {
      return yahooFetch(rawUrl, attempt + 1);
    }
    throw new Error(`Yahoo API ${res.status}`);
  }
  return res.json();
}

/* ---------- 銘柄検索 ---------- */

// Yahoo の検索は2系統あり、使い分けが必要:
//   v1/finance/search      … 日本語・繁体字のクエリは 400（Invalid Search Query）で弾かれる。英字のみ。
//   v6/finance/autocomplete … 日本語で引けて、銘柄名も日本語で返る。こちらを主に使う。
const QUOTE_TYPES = { S: 'EQUITY', E: 'ETF', I: 'INDEX', M: 'MUTUALFUND', C: 'CURRENCY' };

// autocomplete はロケール依存で、同じ語でも lang/region が合わないと0件になる
//   例: 「ソニー」は ja でしか出ず、「台積電」は zh-Hant-TW でしか出ない
// そのため主要ロケールを並行して引き、結果を統合する。
const SEARCH_LOCALES = [
  ['ja', 'JP'],
  ['zh-Hant-TW', 'TW'],
  ['en-US', 'US']
];

async function searchByAutocomplete(q) {
  const lists = await Promise.all(SEARCH_LOCALES.map(async ([lang, region]) => {
    const api = new URL('https://query1.finance.yahoo.com/v6/finance/autocomplete');
    api.searchParams.set('lang', lang);
    api.searchParams.set('region', region);
    api.searchParams.set('query', q);
    try {
      const data = await yahooFetch(api.toString());
      return data?.ResultSet?.Result || [];
    } catch (_) {
      return [];
    }
  }));

  return lists.flat()
    .filter(item => item.symbol && item.type !== 'F')
    .map(item => ({
      symbol: item.symbol,
      name: item.name || item.symbol,
      exchange: item.exchDisp || item.exch || '',
      type: QUOTE_TYPES[item.type] || item.type || ''
    }));
}

async function searchByQuery(q) {
  const api = new URL('https://query2.finance.yahoo.com/v1/finance/search');
  api.searchParams.set('q', q);
  api.searchParams.set('quotesCount', '12');
  api.searchParams.set('newsCount', '0');

  const data = await yahooFetch(api.toString());
  return (data.quotes || [])
    .filter(item => item.symbol)
    .map(item => ({
      symbol: item.symbol,
      name: item.longname || item.shortname || item.symbol,
      exchange: item.exchDisp || item.exchange || '',
      type: item.quoteType || ''
    }));
}

async function handleSearch(url) {
  const q = (url.searchParams.get('q') || '').trim();
  if (!q) return json({ quotes: [] });

  let quotes = [];
  try {
    quotes = await searchByAutocomplete(q);
  } catch (_) { /* 下の検索にフォールバック */ }

  if (!quotes.length && /^[\x20-\x7E]+$/.test(q)) {
    try {
      quotes = await searchByQuery(q);
    } catch (_) { /* 結果なしとして返す */ }
  }

  // 同じ会社が複数市場で出ることがあるので、シンボル単位で重複を除く
  const seen = new Set();
  quotes = quotes.filter(item => !seen.has(item.symbol) && seen.add(item.symbol)).slice(0, 12);

  return json({ quotes }, 200, 3600);
}

/* ---------- チャート取得 ---------- */

async function fetchChart(symbol, params) {
  const api = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
  api.searchParams.set('interval', params.interval);
  if (params.period1 && params.period2) {
    api.searchParams.set('period1', String(params.period1));
    api.searchParams.set('period2', String(params.period2));
  } else {
    api.searchParams.set('range', params.range);
  }
  api.searchParams.set('includeAdjustedClose', 'true');
  api.searchParams.set('events', '');

  const data = await yahooFetch(api.toString());
  const result = data?.chart?.result?.[0];
  if (!result) {
    const msg = data?.chart?.error?.description || 'データが見つかりません';
    throw new Error(msg);
  }

  const timestamps = result.timestamp || [];
  // 配当・分割の影響を除いた比較をしたいので、取れるなら調整後終値を優先する
  const adjClose = result.indicators?.adjclose?.[0]?.adjclose;
  const close = result.indicators?.quote?.[0]?.close || [];
  const values = Array.isArray(adjClose) && adjClose.length === timestamps.length ? adjClose : close;

  // c: 配当調整後の終値（配当を再投資した場合に相当）/ p: 通常の終値（値上がりのみ）
  const points = [];
  for (let i = 0; i < timestamps.length; i++) {
    const v = values[i];
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    const raw = close[i];
    const point = { d: ymd(timestamps[i]), c: Math.round(v * 10000) / 10000 };
    if (Number.isFinite(raw)) point.p = Math.round(raw * 10000) / 10000;
    points.push(point);
  }

  return {
    // Yahoo は USDJPY=X を JPY=X と返すなど、要求した記号と違う名前で返すことがあるので両方返す
    requested: symbol,
    symbol: result.meta?.symbol || symbol,
    name: result.meta?.longName || result.meta?.shortName || result.meta?.symbol || symbol,
    currency: result.meta?.currency || '',
    points
  };
}

async function handleChart(url) {
  const raw = (url.searchParams.get('symbols') || '').trim();
  const symbols = [...new Set(raw.split(',').map(s => s.trim()).filter(Boolean))].slice(0, MAX_SYMBOLS);
  if (!symbols.length) {
    return json({ error: 'symbols が指定されていません' }, 400);
  }

  const interval = VALID_INTERVALS.has(url.searchParams.get('interval'))
    ? url.searchParams.get('interval')
    : '1wk';

  const params = { interval };
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (from && to) {
    const p1 = Math.floor(Date.parse(`${from}T00:00:00Z`) / 1000);
    const p2 = Math.floor(Date.parse(`${to}T23:59:59Z`) / 1000);
    if (!Number.isFinite(p1) || !Number.isFinite(p2) || p1 >= p2) {
      return json({ error: '期間の指定が不正です' }, 400);
    }
    params.period1 = p1;
    params.period2 = p2;
  } else {
    params.range = VALID_RANGES.has(url.searchParams.get('range'))
      ? url.searchParams.get('range')
      : '5y';
  }

  const settled = await Promise.all(symbols.map(async symbol => {
    try {
      return { ok: true, value: await fetchChart(symbol, params) };
    } catch (err) {
      return { ok: false, symbol, message: err.message || String(err) };
    }
  }));

  const series = settled.filter(s => s.ok).map(s => s.value);
  const errors = settled.filter(s => !s.ok).map(s => ({ symbol: s.symbol, message: s.message }));

  if (!series.length) {
    return json({ error: '株価データを取得できませんでした', errors }, 502);
  }

  // 同じ条件の再取得は多いので、エッジ側で6時間キャッシュして Yahoo へのリクエストを減らす
  return json({ series, errors }, 200, 21600);
}

/* ---------- 疎通確認 ----------
 * Yahoo 側の仕様変更で動かなくなったとき、どの段階で落ちているかを切り分けるための診断用。
 */

async function handleDiag() {
  const steps = {};
  const note = (k, v) => { steps[k] = v; };

  // 1. Cookie を配っているエンドポイントを順に試し、どれが何を返すか記録する
  const cookieCandidates = ['https://finance.yahoo.com/', 'https://guce.yahoo.com/consent', 'https://fc.yahoo.com/'];
  for (const url of cookieCandidates) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*', 'Accept-Language': 'ja,en;q=0.8' },
        redirect: 'manual'
      });
      const names = readSetCookies(res).map(c => c.split('=')[0]);
      note(`cookie:${new URL(url).hostname}`, `status=${res.status} cookies=[${names.join(',')}]`);
    } catch (err) {
      note(`cookie:${new URL(url).hostname}`, `NG: ${err.message}`);
    }
  }
  const cookie = await fetchCookie();
  note('cookieUsed', cookie ? `${cookie.split('; ').length}個 / ${cookie.length}文字` : '(なし)');

  // 2. crumb 発行（query1 / query2 の両方を試す）
  let crumb = '';
  for (const host of ['query1', 'query2']) {
    try {
      const res = await fetch(`https://${host}.finance.yahoo.com/v1/test/getcrumb`, {
        headers: {
          'User-Agent': UA,
          'Accept': 'text/plain,*/*',
          'Accept-Language': 'ja,en;q=0.8',
          'Referer': 'https://finance.yahoo.com/',
          ...(cookie ? { Cookie: cookie } : {})
        }
      });
      const body = (await res.text()).trim();
      note(`crumb:${host}`, `status=${res.status} body=${JSON.stringify(body.slice(0, 80))}`);
      if (!crumb && res.ok && body && body.length < 40 && !body.includes('<')) crumb = body;
    } catch (err) {
      note(`crumb:${host}`, `NG: ${err.message}`);
    }
  }
  note('crumbUsed', crumb ? `${crumb.length}文字` : '(なし)');

  // 3. chart を「cookieなし / cookieのみ / cookie+crumb」で比較し、何が足りないか切り分ける
  const base = 'https://query1.finance.yahoo.com/v8/finance/chart/AAPL?range=5d&interval=1d';
  const variants = [
    ['cookieなし', base, false],
    ['cookieのみ', base, true],
    ['cookie+crumb', crumb ? `${base}&crumb=${encodeURIComponent(crumb)}` : null, true]
  ];
  for (const [label, url, withCookie] of variants) {
    if (!url) { note(`chart:${label}`, 'スキップ（crumbなし）'); continue; }
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': UA,
          'Accept': 'application/json,text/plain,*/*',
          'Accept-Language': 'ja,en;q=0.8',
          'Referer': 'https://finance.yahoo.com/',
          ...(withCookie && cookie ? { Cookie: cookie } : {})
        }
      });
      const body = (await res.text()).slice(0, 160);
      note(`chart:${label}`, `status=${res.status} body=${JSON.stringify(body)}`);
    } catch (err) {
      note(`chart:${label}`, `NG: ${err.message}`);
    }
  }

  return json({ steps }, 200);
}



/* ---------- ルーター ---------- */

export async function handleStockRequest(request) {
  if (request.method !== 'GET') {
    return json({ error: 'GET のみ対応しています' }, 405);
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/^.*\/api\/stock/, '') || '/';

  try {
    if (path === '/search' || path === '/search/') return await handleSearch(url);
    if (path === '/chart' || path === '/chart/') return await handleChart(url);
    if (path === '/diag' || path === '/diag/') return await handleDiag();
    return json({ error: 'not found' }, 404);
  } catch (err) {
    return json({ error: err.message || String(err) }, 502);
  }
}

export default { fetch: handleStockRequest };
