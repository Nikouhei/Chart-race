#!/usr/bin/env node
/*
 * google-analytics-mcp — GA4 / Search Console を Claude から直接問い合わせる MCP サーバー（依存パッケージなし）
 * ---------------------------------------------------------------------------
 * Claude デスクトップアプリ（または Claude Code）に登録すると、チャットで
 * 「graphrace-studio.com の先週の検索クエリを分析して」のように頼むだけで、Claude がこのサーバー経由で
 * GA4 Data API / Search Console API を呼び出す。
 *
 * 認証は analytics/fetch-reports.mjs --login で保存したログイン情報を共用する:
 *   ~/.config/graphrace-studio/oauth-client.json
 *   ~/.config/graphrace-studio/token.json
 *
 * Stripe（stripe_sales / stripe_balance）は「読み取り専用の制限付きキー（rk_live_…）」だけを使う。キーは次のファイルに1行で保存:
 *   ~/.config/graphrace-studio/stripe-key.txt   （または環境変数 GRS_STRIPE_KEY）
 *   sk_ で始まる通常のシークレットキーは、書き込みもできてしまうので受け付けない。
 *
 * 登録: node analytics/install-mcp.mjs  （Claude デスクトップアプリの設定に追記）→ アプリを再起動
 * stdout は MCP の通信専用。ログは stderr に出す。
 */

import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const CONF_DIR = join(homedir(), ".config", "graphrace-studio");
const CLIENT_FILE = process.env.GRS_OAUTH_CLIENT || join(CONF_DIR, "oauth-client.json");
const TOKEN_FILE = process.env.GRS_TOKEN_FILE || join(CONF_DIR, "token.json");
const log = (...a) => process.stderr.write(a.join(" ") + "\n");

// ── 認証 ─────────────────────────────────────────────────────
let cachedToken = null; // { value, exp }
async function accessToken() {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.value;
  if (!existsSync(CLIENT_FILE) || !existsSync(TOKEN_FILE)) {
    throw new Error("Google にログインしていません。ターミナルで `node ~/Desktop/Chart-Tool/analytics/fetch-reports.mjs --login` を実行してください。");
  }
  const j = JSON.parse(readFileSync(CLIENT_FILE, "utf8"));
  const c = j.installed || j.web || j;
  const { refresh_token } = JSON.parse(readFileSync(TOKEN_FILE, "utf8"));
  const res = await fetch(c.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token, client_id: c.client_id, client_secret: c.client_secret }),
  });
  const json = await res.json();
  if (!res.ok) {
    if (json.error === "invalid_grant") throw new Error("ログインの有効期限が切れています。ターミナルで `node ~/Desktop/Chart-Tool/analytics/fetch-reports.mjs --login` を再実行してください。");
    throw new Error(`アクセストークン更新に失敗: ${JSON.stringify(json)}`);
  }
  cachedToken = { value: json.access_token, exp: Date.now() + (json.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

async function api(method, url, body) {
  const token = await accessToken();
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  if (!res.ok) throw new Error(`${res.status} ${json?.error?.message || text}`);
  return json;
}

// ── Stripe（読み取り専用）────────────────────────────────────────
const STRIPE_KEY_FILE = process.env.GRS_STRIPE_KEY_FILE || join(CONF_DIR, "stripe-key.txt");
function stripeKey() {
  const k = (process.env.GRS_STRIPE_KEY || (existsSync(STRIPE_KEY_FILE) ? readFileSync(STRIPE_KEY_FILE, "utf8") : "")).trim();
  if (!k) throw new Error(`Stripe のキーがありません。読み取り専用の制限付きキー（rk_live_…）を ${STRIPE_KEY_FILE} に保存してください。`);
  if (!k.startsWith("rk_")) throw new Error("Stripe のキーが制限付きキー（rk_…）ではありません。安全のため、読み取り専用の制限付きキーだけを使います。");
  return k;
}
async function stripeGet(path, params) {
  const url = new URL(`https://api.stripe.com/v1${path}`);
  for (const [k, v] of Object.entries(params || {})) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(`${k}[]`, x));
    else if (v !== undefined && v !== null && v !== "") url.searchParams.append(k, String(v));
  }
  const res = await fetch(url, { headers: { Authorization: `Bearer ${stripeKey()}` } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = json?.error?.message || res.status;
    if (res.status === 403) throw new Error(`Stripe の制限付きキーに ${path} の読み取り権限がありません（${m}）`);
    throw new Error(`Stripe ${res.status}: ${m}`);
  }
  return json;
}
// created の範囲で全件たどる（100件ずつ）。上限 maxPages ページ
async function stripeAll(path, params, maxPages = 30) {
  const out = []; let after;
  for (let i = 0; i < maxPages; i++) {
    const j = await stripeGet(path, { ...params, limit: 100, starting_after: after });
    out.push(...(j.data || []));
    if (!j.has_more || !j.data?.length) return { data: out, truncated: false };
    after = j.data[j.data.length - 1].id;
  }
  return { data: out, truncated: true };
}
// テスト購入などを集計から外す。1行に1つ: Checkout ID（cs_…）・顧客 ID（cus_…）・メールアドレス。# 以降はコメント
const STRIPE_EXCLUDE_FILE = process.env.GRS_STRIPE_EXCLUDE_FILE || join(CONF_DIR, "stripe-exclude.txt");
function stripeExcludeList() {
  if (!existsSync(STRIPE_EXCLUDE_FILE)) return new Set();
  return new Set(readFileSync(STRIPE_EXCLUDE_FILE, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim().toLowerCase()).filter(Boolean));
}
// 除外対象の Checkout から、顧客・PaymentIntent・サブスクの ID を集める（返金・更新・有効サブスクの除外に使う）
async function stripeExclusions() {
  const list = stripeExcludeList();
  const ex = { sessions: new Set(), customers: new Set(), pis: new Set(), subs: new Set(), emails: new Set([...list].filter((x) => x.includes("@"))), count: list.size };
  if (!list.size) return ex;
  for (const x of list) if (x.startsWith("cus_")) ex.customers.add(x);
  const all = await stripeAll("/checkout/sessions", { status: "complete" });
  for (const s of all.data) {
    const email = (s.customer_details?.email || "").toLowerCase();
    const hit = list.has(s.id.toLowerCase()) || (s.customer && list.has(s.customer.toLowerCase())) || (email && ex.emails.has(email));
    if (!hit) continue;
    ex.sessions.add(s.id);
    if (s.customer) ex.customers.add(s.customer.toLowerCase());
    if (s.payment_intent) ex.pis.add(s.payment_intent);
    if (s.subscription) ex.subs.add(s.subscription);
    if (s.invoice) {
      const inv = await stripeGet(`/invoices/${s.invoice}`, { expand: ["payments"] });
      if (inv.payment_intent) ex.pis.add(inv.payment_intent);
      for (const p of inv.payments?.data || []) if (p.payment?.payment_intent) ex.pis.add(p.payment.payment_intent);
    }
  }
  return ex;
}
const ZERO_DECIMAL = new Set(["jpy", "krw", "vnd", "clp", "pyg", "ugx", "xof", "xaf", "bif", "djf", "gnf", "kmf", "mga", "rwf", "vuv", "xpf"]);
const major = (amount, cur) => (amount == null ? null : ZERO_DECIMAL.has(String(cur).toLowerCase()) ? amount : amount / 100);
// tz の暦日 YYYY-MM-DD 0:00 を UNIX 秒に
function tzOffsetMs(tz, t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t;
}
function dayStartSec(ymd, tz) {
  const [y, m, d] = ymd.split("-").map(Number), guess = Date.UTC(y, m - 1, d);
  return Math.floor((guess - tzOffsetMs(tz, guess)) / 1000);
}
const dayOf = (sec, tz) => new Date(sec * 1000).toLocaleDateString("en-CA", { timeZone: tz });

// ── プロパティ／サイトの解決（数字ID・測定ID・ドメインのどれでも指定できる）────────
let propertyCache = null;
async function listProperties() {
  if (propertyCache) return propertyCache;
  const sums = await api("GET", "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200");
  const out = [];
  for (const a of sums.accountSummaries || []) {
    for (const p of a.propertySummaries || []) {
      const id = p.property.split("/")[1];
      let streams = [];
      try {
        const ds = await api("GET", `https://analyticsadmin.googleapis.com/v1beta/${p.property}/dataStreams`);
        streams = (ds.dataStreams || []).filter((s) => s.webStreamData).map((s) => ({ measurementId: s.webStreamData.measurementId, url: s.webStreamData.defaultUri }));
      } catch { /* 権限なし */ }
      out.push({ propertyId: id, name: p.displayName, account: a.displayName, streams });
    }
  }
  propertyCache = out;
  return out;
}

async function resolveProperty(input) {
  const s = String(input || "").trim();
  if (/^\d+$/.test(s)) return s;
  const props = await listProperties();
  const norm = (x) => String(x || "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  const hit = props.find((p) => p.streams.some((st) => st.measurementId === s))
    || props.find((p) => p.streams.some((st) => norm(st.url) === norm(s)))
    || props.find((p) => p.streams.some((st) => norm(st.url).includes(norm(s))) || p.name.toLowerCase().includes(s.toLowerCase()));
  if (!hit) throw new Error(`GA4 プロパティ「${s}」が見つかりません。候補: ${props.map((p) => `${p.name}(${p.propertyId}: ${p.streams.map((x) => x.url).join(",")})`).join(" / ")}`);
  return hit.propertyId;
}

let siteCache = null;
async function resolveSite(input) {
  const s = String(input || "").trim();
  if (!siteCache) {
    const json = await api("GET", "https://searchconsole.googleapis.com/webmasters/v3/sites");
    siteCache = (json.siteEntry || []).filter((x) => x.permissionLevel !== "siteUnverifiedUser").map((x) => x.siteUrl);
  }
  if (siteCache.includes(s)) return s;
  const d = s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  const hit = siteCache.find((x) => x === `sc-domain:${d}`) || siteCache.find((x) => x.toLowerCase().includes(d));
  if (!hit) throw new Error(`Search Console のサイト「${s}」が見つかりません。候補: ${siteCache.join(", ")}`);
  return hit;
}

// ── 日付 ─────────────────────────────────────────────────────
// GA4 は "7daysAgo" "yesterday" "today" を直接受け付ける。GSC 用に YYYY-MM-DD へ変換する
function toYmd(v, fallbackDaysAgo) {
  const d = new Date();
  const s = String(v || "").trim();
  let n = fallbackDaysAgo;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (s === "today") n = 0;
  else if (s === "yesterday") n = 1;
  else if (/^(\d+)daysAgo$/.test(s)) n = Number(RegExp.$1);
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
}

// ── GA4 フィルター（簡易表記 → API 形式）────────────────────────────
// [{ field:"pagePath", op:"contains", value:"/blog/" }, ...]  op: exact|contains|begins_with|ends_with|regex|in|not_contains|not_exact
function buildFilter(list) {
  if (!list || !list.length) return undefined;
  const one = (f) => {
    const op = (f.op || "exact").toLowerCase();
    let filter;
    if (op === "in") filter = { fieldName: f.field, inListFilter: { values: [].concat(f.value).map(String) } };
    else {
      const base = op.replace(/^not_/, "");
      const matchType = { exact: "EXACT", contains: "CONTAINS", begins_with: "BEGINS_WITH", ends_with: "ENDS_WITH", regex: "FULL_REGEXP" }[base] || "EXACT";
      filter = { fieldName: f.field, stringFilter: { value: String(f.value), matchType, caseSensitive: false } };
    }
    return op.startsWith("not_") ? { notExpression: { filter } } : { filter };
  };
  return list.length === 1 ? one(list[0]) : { andGroup: { expressions: list.map(one) } };
}

function rowsFromGa4(json, dims, mets) {
  return (json.rows || []).map((r) => {
    const o = {};
    dims.forEach((d, i) => { o[d] = r.dimensionValues[i].value; });
    mets.forEach((m, i) => { o[m] = Number(r.metricValues[i].value); });
    return o;
  });
}

// ── ツール定義 ──────────────────────────────────────────────────
const TOOLS = [
  {
    name: "list_sites",
    description: "ログイン中の Google アカウントで見られる GA4 プロパティ（ID・名前・計測URL・測定ID）と Search Console のサイト一覧を返す。どのサイトを分析できるか分からないときに最初に呼ぶ。",
    inputSchema: { type: "object", properties: {} },
    run: async () => {
      const props = await listProperties();
      let sites = [];
      try { await resolveSite("__none__"); } catch { /* 一覧取得のため */ }
      sites = siteCache || [];
      return { ga4_properties: props, search_console_sites: sites };
    },
  },
  {
    name: "ga4_report",
    description: [
      "GA4 Data API の runReport を実行する。任意のディメンション×指標で集計できる。",
      "property: 数字のプロパティID / 測定ID(G-XXXX) / ドメイン（例 graphrace-studio.com, nikou-in-taiwan.com）のどれでも可。",
      "日付は YYYY-MM-DD / today / yesterday / NdaysAgo。",
      "よく使うディメンション: date, pagePath, landingPage, eventName, sessionDefaultChannelGroup, sessionSource, sessionMedium, deviceCategory, country, pageTitle, firstUserSource。",
      "よく使う指標: activeUsers, newUsers, sessions, engagedSessions, engagementRate, screenPageViews, eventCount, totalUsers, userEngagementDuration, averageSessionDuration, bounceRate, keyEvents。",
      "カスタムイベントのパラメータは customEvent:<param>（例 customEvent:tool_name, customEvent:button_id。GA4 側でカスタムディメンション登録済みのもののみ）。",
      "GraphRace Studio の主なイベント: tool_open, tool_engaged, tool_ui_click, tool_link_click, preview_start, export_start, export_complete, file_save, file_import, data_download, project_save, stock_fetch, upgrade_click, js_error。",
    ].join("\n"),
    inputSchema: {
      type: "object",
      properties: {
        property: { type: "string", description: "プロパティID / 測定ID / ドメイン" },
        start_date: { type: "string", default: "28daysAgo" },
        end_date: { type: "string", default: "yesterday" },
        dimensions: { type: "array", items: { type: "string" }, default: [] },
        metrics: { type: "array", items: { type: "string" }, default: ["activeUsers"] },
        filters: {
          type: "array",
          description: "ディメンションの絞り込み（AND）。例 [{field:'eventName',op:'exact',value:'export_complete'},{field:'pagePath',op:'contains',value:'/blog/'}]。op: exact|contains|begins_with|ends_with|regex|in|not_exact|not_contains",
          items: { type: "object", properties: { field: { type: "string" }, op: { type: "string" }, value: {} }, required: ["field", "value"] },
        },
        order_by: { type: "string", description: "降順に並べる指標名（省略時は先頭の指標）。ディメンション名なら昇順" },
        limit: { type: "integer", default: 100, description: "最大 10000" },
        compare_previous: { type: "boolean", default: false, description: "true なら同じ長さの直前期間も取得して比較列を付ける" },
      },
      required: ["property"],
    },
    run: async (a) => {
      const propertyId = await resolveProperty(a.property);
      const dims = a.dimensions || [];
      const mets = a.metrics && a.metrics.length ? a.metrics : ["activeUsers"];
      const start = a.start_date || "28daysAgo", end = a.end_date || "yesterday";
      const ranges = [{ startDate: start, endDate: end, name: "current" }];
      if (a.compare_previous) {
        const s = new Date(toYmd(start, 28)), e = new Date(toYmd(end, 1));
        const len = Math.round((e - s) / 86400000) + 1;
        const pe = new Date(s); pe.setDate(pe.getDate() - 1);
        const ps = new Date(pe); ps.setDate(ps.getDate() - (len - 1));
        ranges.push({ startDate: ps.toISOString().slice(0, 10), endDate: pe.toISOString().slice(0, 10), name: "previous" });
      }
      const ob = a.order_by || mets[0];
      const body = {
        dateRanges: ranges,
        dimensions: dims.map((name) => ({ name })),
        metrics: mets.map((name) => ({ name })),
        limit: Math.min(a.limit || 100, 10000),
        metricAggregations: ["TOTAL"],
        orderBys: [mets.includes(ob) ? { metric: { metricName: ob }, desc: true } : { dimension: { dimensionName: ob } }],
      };
      const f = buildFilter(a.filters);
      if (f) body.dimensionFilter = f;
      const json = await api("POST", `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`, body);
      const dimsOut = a.compare_previous ? [...dims, "dateRange"] : dims;
      const rows = rowsFromGa4(json, dimsOut, mets);
      const totals = (json.totals || []).map((t) => {
        const o = {};
        if (a.compare_previous) o.dateRange = t.dimensionValues?.find((x) => x.value)?.value;
        mets.forEach((m, i) => { o[m] = Number(t.metricValues[i].value); });
        return o;
      });
      return { propertyId, dateRanges: ranges, rowCount: json.rowCount || 0, totals, rows };
    },
  },
  {
    name: "ga4_realtime",
    description: "GA4 のリアルタイムレポート（直近30分）。例 dimensions:['unifiedScreenName'] metrics:['activeUsers']、dimensions:['eventName'] metrics:['eventCount']。",
    inputSchema: {
      type: "object",
      properties: {
        property: { type: "string" },
        dimensions: { type: "array", items: { type: "string" }, default: ["unifiedScreenName"] },
        metrics: { type: "array", items: { type: "string" }, default: ["activeUsers"] },
        limit: { type: "integer", default: 50 },
      },
      required: ["property"],
    },
    run: async (a) => {
      const propertyId = await resolveProperty(a.property);
      const dims = a.dimensions || ["unifiedScreenName"], mets = a.metrics || ["activeUsers"];
      const json = await api("POST", `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runRealtimeReport`, {
        dimensions: dims.map((name) => ({ name })), metrics: mets.map((name) => ({ name })), limit: a.limit || 50,
      });
      return { propertyId, rows: rowsFromGa4(json, dims, mets) };
    },
  },
  {
    name: "gsc_query",
    description: [
      "Search Console の検索パフォーマンス（clicks, impressions, ctr, position）を取得する。",
      "site: ドメイン（graphrace-studio.com / nikou-in-taiwan.com）または sc-domain:… / https://… 形式。",
      "dimensions: query, page, date, country, device, searchAppearance の組み合わせ。",
      "データは2〜3日遅れで確定するため end_date の既定は 3daysAgo。日付は YYYY-MM-DD / NdaysAgo。",
      "scope:'generativeAi' で Google の AI 機能（AI Overview・AI Mode・Discover の AI）経由だけに絞れる（2026-05-18 以降。clicks/impressions/ctr のみ、position と query は取れない。search_type は web|webMultimodal|discover）。",
      "filters 例: [{dimension:'page',op:'contains',value:'/blog/'}, {dimension:'query',op:'notContains',value:'graphrace'}]。op: equals|contains|notContains|notEquals|includingRegex|excludingRegex",
    ].join("\n"),
    inputSchema: {
      type: "object",
      properties: {
        site: { type: "string" },
        start_date: { type: "string", default: "30daysAgo" },
        end_date: { type: "string", default: "3daysAgo" },
        dimensions: { type: "array", items: { type: "string" }, default: ["query"] },
        filters: { type: "array", items: { type: "object", properties: { dimension: { type: "string" }, op: { type: "string" }, value: { type: "string" } }, required: ["dimension", "value"] } },
        search_type: { type: "string", default: "web", description: "web|image|video|news|discover|googleNews" },
        scope: { type: "string", description: "generativeAi（AI Overview・AI Mode のみ）。省略で通常の検索" },
        row_limit: { type: "integer", default: 100, description: "最大 25000" },
        order_by: { type: "string", default: "clicks", description: "clicks|impressions|ctr|position（position は昇順）" },
      },
      required: ["site"],
    },
    run: async (a) => {
      const siteUrl = await resolveSite(a.site);
      const startDate = toYmd(a.start_date || "30daysAgo", 30), endDate = toYmd(a.end_date || "3daysAgo", 3);
      const dims = a.dimensions && a.dimensions.length ? a.dimensions : ["query"];
      const body = { startDate, endDate, dimensions: dims, rowLimit: Math.min(a.row_limit || 100, 25000), type: a.search_type || "web", dataState: "all" };
      if (a.scope) body.scope = a.scope;
      if (a.filters && a.filters.length) {
        body.dimensionFilterGroups = [{ groupType: "and", filters: a.filters.map((f) => ({ dimension: f.dimension, operator: f.op || "equals", expression: f.value })) }];
      }
      const json = await api("POST", `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, body);
      let rows = (json.rows || []).map((r) => {
        const o = {};
        dims.forEach((d, i) => { o[d] = r.keys[i]; });
        o.clicks = r.clicks; o.impressions = r.impressions;
        o.ctr = Math.round(r.ctr * 10000) / 100; o.position = r.position == null ? null : Math.round(r.position * 10) / 10;
        return o;
      });
      const ob = a.order_by || "clicks";
      rows.sort((x, y) => (ob === "position" ? x[ob] - y[ob] : y[ob] - x[ob]));
      const totals = { clicks: rows.reduce((s, r) => s + r.clicks, 0), impressions: rows.reduce((s, r) => s + r.impressions, 0) };
      return { siteUrl, startDate, endDate, scope: a.scope || null, rowCount: rows.length, totals_of_returned_rows: totals, rows };
    },
  },
  {
    name: "gsc_inspect_url",
    description: "Search Console の URL 検査。指定 URL のインデックス状況・最終クロール日・正規URL・モバイル対応などを返す。",
    inputSchema: { type: "object", properties: { site: { type: "string" }, url: { type: "string" } }, required: ["site", "url"] },
    run: async (a) => {
      const siteUrl = await resolveSite(a.site);
      const json = await api("POST", "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", { inspectionUrl: a.url, siteUrl, languageCode: "ja" });
      return json.inspectionResult || json;
    },
  },
  {
    name: "stripe_sales",
    description: [
      "GraphRace Studio の Stripe（本番）の実際の購入・継続課金・返金・サブスク数を、読み取り専用キーで取得する（書き込みはしない）。",
      "purchases: 完了した Checkout（初回購入）。plan=pass7|monthly|yearly, lang=ja|en, source=購入前に見ていたツールのslug, promo=セール経由ならコード, amount=支払総額（通貨の通常単位）。",
      "purchases[].refunded/refund_amount: その購入が返金されたか（期間後の返金も含む）。renewals: サブスクの自動更新で支払われた請求。refunds: 返金（plan・purchase_date＝対応する購入）。subscriptions: 現在有効なサブスクの数（プラン別、解約予約を含む）。",
      "日付は tz（既定 Asia/Tokyo）の暦日。個人情報（メール・氏名）は返さない。",
      "~/.config/graphrace-studio/stripe-exclude.txt に書いたテスト購入（cs_/cus_/メール）は、購入・返金・更新・サブスク数のすべてから除外する（excluded_sessions に除外件数）。",
    ].join("\n"),
    inputSchema: {
      type: "object",
      properties: {
        start_date: { type: "string", description: "YYYY-MM-DD（tz の暦日）" },
        end_date: { type: "string", description: "YYYY-MM-DD（この日を含む）。省略時は今日" },
        tz: { type: "string", default: "Asia/Tokyo" },
      },
      required: ["start_date"],
    },
    run: async (a) => {
      const tz = a.tz || "Asia/Tokyo";
      const end = a.end_date && /^\d{4}-\d{2}-\d{2}$/.test(a.end_date) ? a.end_date : new Date().toLocaleDateString("en-CA", { timeZone: tz });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.start_date || "")) throw new Error("start_date は YYYY-MM-DD で指定してください");
      const endNext = new Date(Date.UTC(...end.split("-").map((v, i) => (i === 1 ? v - 1 : +v))) + 864e5).toISOString().slice(0, 10);
      const created = { "created[gte]": dayStartSec(a.start_date, tz), "created[lt]": dayStartSec(endNext, tz) };
      const [cs, inv, rf, subs, ex] = await Promise.all([
        stripeAll("/checkout/sessions", { ...created, status: "complete" }),
        stripeAll("/invoices", { ...created, status: "paid" }),
        stripeAll("/refunds", { "created[gte]": created["created[gte]"] }),   // 期間内の購入が後から返金された分も拾うため、終了日で切らない
        stripeAll("/subscriptions", { status: "active" }),
        stripeExclusions(),
      ]);
      const exCus = (c) => !!c && ex.customers.has(String(c).toLowerCase());
      cs.data = cs.data.filter((s) => !ex.sessions.has(s.id));
      inv.data = inv.data.filter((i) => !exCus(i.customer) && !ex.emails.has((i.customer_email || "").toLowerCase()));
      rf.data = rf.data.filter((r) => !ex.pis.has(r.payment_intent));
      subs.data = subs.data.filter((s) => !ex.subs.has(s.id) && !exCus(s.customer));
      // 返金と購入の対応づけ（payment_intent）。サブスクは Checkout に payment_intent が無いので、最初の請求書から引く
      const piOfInv = new Map();
      for (const i of inv.data) { const pi = i.payment_intent || (i.payments?.data || []).map((p) => p.payment?.payment_intent).find(Boolean); if (pi) piOfInv.set(i.id, pi); }
      const piOfSession = (s) => s.payment_intent || (s.invoice && piOfInv.get(typeof s.invoice === "string" ? s.invoice : s.invoice.id)) || "";
      const okRefunds = rf.data.filter((r) => r.status === "succeeded" || r.status === "pending");
      const refundedBy = new Map();
      for (const r of okRefunds) if (r.payment_intent) refundedBy.set(r.payment_intent, (refundedBy.get(r.payment_intent) || 0) + r.amount);
      const purchaseOfPi = new Map();
      const purchases = cs.data.filter((s) => s.livemode && (s.payment_status === "paid" || s.payment_status === "no_payment_required")).map((s) => ({
        date: dayOf(s.created, tz), plan: s.metadata?.plan || s.client_reference_id || "(unknown)", lang: s.metadata?.lang || "", source: s.metadata?.source || "",
        promo: s.metadata?.promo || "", mode: s.mode, currency: (s.currency || "").toLowerCase(), amount: major(s.amount_total, s.currency),
        pi: piOfSession(s),
      })).map((p) => {
        const r = p.pi ? refundedBy.get(p.pi) || 0 : 0;
        const out = { ...p, refunded: r > 0, refund_amount: r > 0 ? major(r, p.currency) : 0 };
        if (p.pi) purchaseOfPi.set(p.pi, out);
        delete out.pi;
        return out;
      });
      const renewals = inv.data.filter((i) => i.livemode && i.billing_reason === "subscription_cycle" && i.amount_paid > 0).map((i) => ({
        date: dayOf(i.created, tz), plan: i.subscription_details?.metadata?.plan || i.parent?.subscription_details?.metadata?.plan || "(unknown)",
        currency: (i.currency || "").toLowerCase(), amount: major(i.amount_paid, i.currency),
      }));
      const endSec = created["created[lt]"];
      const refunds = okRefunds.filter((r) => r.created < endSec).map((r) => {
        const p = r.payment_intent ? purchaseOfPi.get(r.payment_intent) : null;
        return { date: dayOf(r.created, tz), status: r.status, currency: (r.currency || "").toLowerCase(), amount: major(r.amount, r.currency),
          plan: p ? p.plan : "", purchase_date: p ? p.date : "" };
      });
      const active = {};
      for (const s of subs.data.filter((x) => x.livemode)) {
        const k = s.metadata?.plan || "(unknown)";
        active[k] = active[k] || { active: 0, cancel_scheduled: 0 };
        active[k].active++;
        if (s.cancel_at_period_end || s.cancel_at) active[k].cancel_scheduled++;
      }
      return { tz, start_date: a.start_date, end_date: end, purchases, renewals, refunds, subscriptions: active, excluded_sessions: ex.sessions.size,
        truncated: cs.truncated || inv.truncated || rf.truncated || subs.truncated };
    },
  },
  {
    name: "stripe_balance",
    description: [
      "GraphRace Studio の Stripe（本番）のお金の動きを、決済した月ごとに集計する（読み取り専用）。収支の記録用。",
      "months[YYYY-MM]: sales=売上（支払総額）, refunds=返金（マイナス）, fees=Stripe の手数料（マイナス。Managed Payments の手数料・税の代行分を含む）, net=手取り（sales+refunds+fees+その他）。",
      "by_type: 取引の種類ごとの件数と金額（内訳の確認用）。test: stripe-exclude.txt のテスト購入の分（売上には入れず、実際にかかった手数料などの差引額だけ test.net に出す）。",
      "balance: 今の残高（available=引き出せる額, pending=受け取り予定）。payouts: 最近の銀行への入金（arrival_date=着金日）。",
      "月は tz（既定 Asia/Tokyo）の暦月。個人情報は返さない。",
    ].join("\n"),
    inputSchema: {
      type: "object",
      properties: {
        start_month: { type: "string", description: "YYYY-MM（この月から）" },
        end_month: { type: "string", description: "YYYY-MM（この月まで）。省略時は今月" },
        tz: { type: "string", default: "Asia/Tokyo" },
      },
      required: ["start_month"],
    },
    run: async (a) => {
      const tz = a.tz || "Asia/Tokyo";
      if (!/^\d{4}-\d{2}$/.test(a.start_month || "")) throw new Error("start_month は YYYY-MM で指定してください");
      const end = /^\d{4}-\d{2}$/.test(a.end_month || "") ? a.end_month : new Date().toLocaleDateString("en-CA", { timeZone: tz }).slice(0, 7);
      const [ey, em] = end.split("-").map(Number);
      const after = em === 12 ? `${ey + 1}-01-01` : `${ey}-${String(em + 1).padStart(2, "0")}-01`;
      const created = { "created[gte]": dayStartSec(`${a.start_month}-01`, tz), "created[lt]": dayStartSec(after, tz) };
      const safe = (p) => p.catch((e) => ({ error: e.message }));
      const [bt, bal, po, ex, chs, rfs] = await Promise.all([
        stripeAll("/balance_transactions", created),
        safe(stripeGet("/balance")),
        safe(stripeGet("/payouts", { limit: 10 })),
        stripeExclusions(),
        safe(stripeAll("/charges", created)),
        safe(stripeAll("/refunds", created)),
      ]);
      // 取引の元（ch_ / re_ / py_）→ PaymentIntent の対応表（テスト購入の除外用）
      const piOf = new Map();
      for (const c of chs.data || []) if (c.payment_intent) piOf.set(c.id, c.payment_intent);
      for (const r of rfs.data || []) if (r.payment_intent) piOf.set(r.id, r.payment_intent);
      const SALE = new Set(["charge", "payment"]), REFUND = new Set(["refund", "payment_refund"]), SKIP = new Set(["payout", "payout_cancel", "payout_failure", "transfer", "transfer_cancel"]);
      const months = {};
      for (const t of bt.data) {
        if (t.type && SKIP.has(t.type)) continue;
        const m = dayOf(t.created, tz).slice(0, 7);
        const cur = (t.currency || "").toLowerCase();
        const M = (months[m] = months[m] || { currency: cur, sales: 0, refunds: 0, fees: 0, other: 0, net: 0, count: 0, by_type: {}, fee_details: {}, test: { count: 0, net: 0 } });
        const pi = typeof t.source === "string" ? piOf.get(t.source) || null : null;
        const amt = major(t.amount, cur), fee = major(t.fee, cur), net = major(t.net, cur);
        if (pi && ex.pis.has(pi)) { M.test.count++; M.test.net += net; continue; }
        const T = (M.by_type[t.type] = M.by_type[t.type] || { count: 0, amount: 0, fee: 0, net: 0 });
        T.count++; T.amount += amt; T.fee += fee; T.net += net;
        for (const f of t.fee_details || []) M.fee_details[f.type] = (M.fee_details[f.type] || 0) + major(f.amount, f.currency || cur);
        if (SALE.has(t.type)) { M.sales += amt; M.count++; }
        else if (REFUND.has(t.type)) M.refunds += amt;
        else if (/fee/.test(t.type)) M.fees += amt;
        else M.other += amt;
        M.fees -= fee;
        M.net += net;
      }
      const sum = (arr) => (arr || []).map((x) => ({ currency: x.currency, amount: major(x.amount, x.currency) }));
      return {
        tz, start_month: a.start_month, end_month: end, months,
        balance: bal.error ? { error: bal.error } : { available: sum(bal.available), pending: sum(bal.pending) },
        payouts: po.error ? { error: po.error } : (po.data || []).map((p) => ({ arrival_date: dayOf(p.arrival_date, tz), status: p.status, method: p.method, currency: p.currency, amount: major(p.amount, p.currency) })),
        test_match: chs.error || rfs.error ? `テスト購入を見分けられませんでした（${chs.error || rfs.error}）` : "ok",
        truncated: bt.truncated,
      };
    },
  },
];

// ── MCP（JSON-RPC over stdio）────────────────────────────────────
function send(msg) { process.stdout.write(JSON.stringify(msg) + "\n"); }

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // 通知（notifications/initialized など）は応答不要
  try {
    if (method === "initialize") {
      return send({ jsonrpc: "2.0", id, result: {
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "google-analytics", version: "1.0.0" },
        instructions: "GA4 と Search Console をログイン中の Google アカウント権限で問い合わせる。サイトはドメイン名（graphrace-studio.com / nikou-in-taiwan.com）で指定できる。分からなければ list_sites を呼ぶ。",
      } });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") {
      return send({ jsonrpc: "2.0", id, result: { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) } });
    }
    if (method === "tools/call") {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return send({ jsonrpc: "2.0", id, error: { code: -32602, message: `unknown tool: ${params?.name}` } });
      try {
        const result = await tool.run(params.arguments || {});
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result) }] } });
      } catch (e) {
        log(`[${tool.name}] ${e.message}`);
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `エラー: ${e.message}` }], isError: true } });
      }
    }
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } });
  } catch (e) {
    send({ jsonrpc: "2.0", id, error: { code: -32603, message: e.message } });
  }
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  handle(msg);
});
log("google-analytics MCP server started");
