/*!
 * export-plan.js — 書き出しの無料／有料の判定と、有料化に向けたアンケート
 *
 * 全ツール共通。動画を書き出す前に、次の2つをこのファイルに聞く。
 *   GRSPlan.canUse('hd_max')         … 最高画質（2倍）を使えるか
 *   （MP4 はスマホで再生できる唯一の形式なので、有料化後も無料のまま）
 *   GRSPlan.canUse('no_watermark')   … 透かしを消せるか
 *
 * ── 有料化スイッチ ─────────────────────────────────────
 *   CONFIG.paywallEnabled = false（いま）
 *     透かしなしは全員が使える（有料予定のラベルは出さない）。最高画質は選択肢に出さない。
 *     透かしの有無は export_start の watermark で GA4 に残る。
 *   CONFIG.paywallEnabled = true（販売開始後）
 *     有料機能は誰でも選べる（プレビューも止めない）。「書き出す」を押したとき、
 *     GRSPlan.gate(使われている機能の配列) で判定し、有料パスが無い人には
 *     購入案内を1回だけ出す。使われている有料機能はまとめて一覧表示する。
 *       ・購入する（価格ページへ） ・有料機能を外して書き出す（標準の形に戻す） ・閉じる
 *     止めたときは export_blocked（plan_feature＝機能名をカンマ区切り）を GA4 に送る。
 *     購入ボタンのあとは、決済画面を別タブで開けたら checkout_open、開けなかったら checkout_error
 *     （error_message＝popup_blocked / tab_closed / network / http_502 など / bad_response）。
 *     何も選ばずに案内を閉じたら upgrade_dismiss（via＝close_button / backdrop。先に購入ボタンを押していれば plan も付く）。
 *     パスの確認は CONFIG.licenseEndpoint（自前の /api/license。Stripe の支払い完了通知で
 *     発行したキーを Cloudflare D1 と照合する）に POST する。未実装なら空のままにしておく。
 *
 * ── アンケート（charts_v3 / derby_v3 / ranking_v2）────────────────
 *   書き出しのエンコード待ちの間に出す1〜3問。1ブラウザにつき回答は1回。
 *   スキップした人には、そのあと3回書き出したら1回だけもう一度出す（合計2回まで）。
 *   送るイベント:
 *     survey_view     アンケートを表示した（回答率の分母）
 *     survey_submit   回答した  survey_id / use_case / no_buy_reason / audience_size / wanted_features / survey_comment（出た質問の分だけ）
 *     survey_dismiss  スキップした
 *   値はすべて英語のコード（下の QUICK_SURVEYS の value）。カンマ区切りで複数選択を表す。
 */
(function () {
  "use strict";
  if (window.GRSPlan) return;

  var CONFIG = {
    paywallEnabled: true,
    // 価格ページ（言語ごと）。価格ページの公開と同時に paywallEnabled を true にした（2026-11）
    pricingUrls: { ja: "/pricing", en: "/en/pricing" },
    // パス確認のサーバー側エンドポイント（worker/license-api.js。キーを D1 と照合する）
    licenseEndpoint: "/api/license",
    // ライセンスを一度確認したら、次に確認しなおすまでの日数
    licenseRecheckDays: 7,
    // 決済画面を作る API（worker/checkout.js）。購入案内の「7日パスで書き出す」から直接呼ぶ
    checkoutEndpoint: "/api/checkout",
    pass7: {
      lookup: "grs_pass7",
      price: { ja: "¥980", en: "$7.99" },
      salePrice: { bf: { ja: "¥686", en: "$5.59" }, cw: { ja: "¥784", en: "$6.39" }, ye: { ja: "¥784", en: "$6.39" }, ny: { ja: "¥882", en: "$7.19" } }
    },
    // イベントパス（30日・1回払い・自動更新なし。イベントモードが使える。年始セールのみ15%OFF）
    event30: {
      lookup: "grs_event30",
      price: { ja: "¥1,980", en: "$16.99" },
      salePrice: { ny: { ja: "¥1,683", en: "$14.44" } }
    },
    // 年額（価格は src/components/PricingPage.astro と同じ。変えるときはそろえる）
    yearly: {
      lookup: "grs_yearly",
      price: { ja: "¥3,480", en: "$29.99" },
      salePrice: { bf: { ja: "¥2,436", en: "$20.99" }, cw: { ja: "¥2,784", en: "$23.99" }, ye: { ja: "¥2,436", en: "$20.99" }, ny: { ja: "¥2,784", en: "$23.99" } },
      perMonth: { ja: "¥290", en: "$2.50" },
      salePerMonth: { bf: { ja: "¥203", en: "$1.75" }, cw: { ja: "¥232", en: "$2.00" }, ye: { ja: "¥203", en: "$1.75" }, ny: { ja: "¥232", en: "$2.00" } }
    },
    // 購入案内で7日パスと年額を並べるツール（続けて動画を作る人が多いチャート系。2026-12 決定）
    yearlyTools: ["bar-chart-race", "regular-chart", "pie-chart-race"],
    // セール（worker/sale.js の SALES・src/components/PricingPage.astro と同じ id・期間。変えるときは3か所そろえる）
    sales: [
      { id: "bf", start: Date.parse("2026-11-22T00:00:00+09:00"), end: Date.parse("2026-12-01T00:00:00+09:00"), off: "30%OFF", note: "ブラックフライデー価格・11/30まで" },
      // 日本時間 12/1 0:00 〜 米国太平洋時間 12/7 23:59
      { id: "cw", start: Date.parse("2026-12-01T00:00:00+09:00"), end: Date.parse("2026-12-08T00:00:00-08:00"), off: "20%OFF", note: "サイバーウィーク価格・日本時間 12/8 16:59まで" },
      // 日本時間 12/24 18:00 〜 日本時間 12/31 23:59
      { id: "ye", start: Date.parse("2026-12-24T18:00:00+09:00"), end: Date.parse("2027-01-01T00:00:00+09:00"), off: "最大30%OFF", offByPlan: { pass7: "20%OFF", yearly: "30%OFF" }, note: "年末セール・12/31まで" },
      // 日本時間 1/1 0:00 〜 米国太平洋時間 1/11 23:59
      { id: "ny", start: Date.parse("2027-01-01T00:00:00+09:00"), end: Date.parse("2027-01-12T00:00:00-08:00"), off: "最大20%OFF", offByPlan: { pass7: "10%OFF", event30: "15%OFF", yearly: "20%OFF" }, note: "年始セール・日本時間 1/12 16:59まで" }
    ]
  };

  // 有料予定の機能と表示名
  // 書き出しボタンを押したとき、使われていて、かつパスが無ければ止める機能
  var FEATURES = {
    hd_max: "最高画質",
    hd_1080: "高画質（1080p）",
    no_watermark: "透かしなし",
    transparent_export: "透過書き出し",
    background_image: "背景画像",
    custom_logo: "自分のロゴ",
    premium_font: "デザインフォント",
    rounded_bar: "角丸バー",
    image_right: "画像の位置：バーの外",
    derby_fanfare: "ファンファーレ",
    derby_sound: "サウンド（歓声・蹄の音）",
    bgm: "BGM（有料の曲）"
  };

  // イベントパス限定の機能（標準プラン＝7日・月額・年額 では使えない）。canUse は hasEvent() で判定する
  // 無料・標準プランの人が使えるのは、制限つきのランダム（プレビューのみ）まで
  var EVENT_FEATURES = {
    random_export: "ランダムな結果の書き出し",
    random_unlimited: "ランダムの抽選回数の制限なし",
    event_mode: "イベントモード"
  };
  Object.keys(EVENT_FEATURES).forEach(function (k) { FEATURES[k] = EVENT_FEATURES[k]; });
  function isEventFeature(f) { return !!EVENT_FEATURES[f]; }

  var LS_LICENSE = "grs_license_v1";
  var LS_EXPORTS = "grs_export_count";

  function lsGet(key) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function lsSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function track(name, params) {
    try { if (typeof window.grsTrack === "function") window.grsTrack(name, params || {}); } catch (e) {}
  }

  // ── ライセンス ─────────────────────────────────────────
  // 1回払い（自動更新なし）のプランは期限が延びないので、保存済みの期限をクライアントでも見る。
  // 会場が圏外でも、期限内ならキャッシュしたライセンスで動き、期限が過ぎたら（再確認を待たずに）使えなくなる。
  // 定期課金は更新で期限が延びるので、ここでは見ない（サーバーへの再確認に任せる）
  var ONE_SHOT = { pass7: true, event30: true };
  function getLicense() {
    var lic = lsGet(LS_LICENSE);
    if (!(lic && lic.key && lic.valid)) return null;
    if (ONE_SHOT[lic.plan] && lic.expiresAt && lic.expiresAt * 1000 <= Date.now()) return null;
    return lic;
  }
  function isPro() { return !!getLicense(); }
  // イベントパスか（plan が無い古いライセンスは標準プラン扱い）
  function hasEvent() {
    if (!CONFIG.paywallEnabled) return true;
    var lic = getLicense();
    return !!lic && lic.plan === "event30";
  }
  // free=ライセンスなし / standard=7日・月額・年額 / event=イベントパス
  function tier() {
    var lic = getLicense();
    return !lic ? "free" : (lic.plan === "event30" ? "event" : "standard");
  }

  function canUse(feature) {
    if (!FEATURES[feature]) return true;
    if (!CONFIG.paywallEnabled) return true;
    if (isEventFeature(feature)) return hasEvent();
    return isPro();
  }

  // 機能に付けるラベル。空文字なら何も付けない
  function badgeText(feature) {
    if (!FEATURES[feature]) return "";
    if (!CONFIG.paywallEnabled) return "";
    if (isEventFeature(feature)) return hasEvent() ? "" : "イベントパス";
    return isPro() ? "" : "有料";
  }

  // 有料機能の印（金の冠）。書き出し画面と設定パネルで共通
  var CROWN_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="#E8A317" stroke="#B07700" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  function crownHtml() {
    return '<span class="grs-crown" role="img" aria-label="有料機能">' + CROWN_SVG + "</span>";
  }

  // 設定パネルの有料機能（data-paid-feature="機能名" を付けた要素）に冠を付け、
  // ホバーで「プレビューは無料」と出す。パスがあれば何も付けない
  function decoratePaid(root) {
    if (!CONFIG.paywallEnabled || isPro()) return;
    injectCrownCss();
    var els = (root || document).querySelectorAll("[data-paid-feature]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!FEATURES[el.getAttribute("data-paid-feature")] || el.querySelector(".grs-crown") || el.hasAttribute("data-paid-crowned")) continue;
      // <option> の中には画像もホバーも置けないので、語尾に絵文字の冠だけ付ける
      if (el.tagName === "OPTION") {
        el.setAttribute("data-paid-crowned", "");
        el.textContent = el.textContent + " 👑";
        continue;
      }
      el.classList.add("grs-paid");
      el.insertAdjacentHTML("beforeend", crownHtml() + '<span class="grs-paid-tip">有料機能・プレビューは無料です</span>');
    }
  }
  function clearPaid() {
    var els = document.querySelectorAll(".grs-crown, .grs-paid-tip");
    for (var i = 0; i < els.length; i++) els[i].remove();
    var opts = document.querySelectorAll("option[data-paid-crowned]");
    for (var j = 0; j < opts.length; j++) {
      opts[j].textContent = opts[j].textContent.replace(/ 👑$/, "");
      opts[j].removeAttribute("data-paid-crowned");
    }
  }
  function injectCrownCss() {
    if (document.getElementById("grsCrownCss")) return;
    var el = document.createElement("style");
    el.id = "grsCrownCss";
    el.textContent =
      ".grs-crown{display:inline-block;margin-left:3px;line-height:0;vertical-align:-2px}" +
      ".grs-paid{position:relative}" +
      ".grs-paid-tip{display:none;position:absolute;right:0;bottom:calc(100% + 8px);z-index:50;padding:6px 10px;border-radius:6px;" +
        "background:#2d2a3a;color:#fff;font-size:12px;font-weight:600;line-height:1.4;white-space:nowrap;pointer-events:none;text-transform:none;letter-spacing:normal}" +
      ".grs-paid-tip:after{content:\"\";position:absolute;top:100%;right:14px;border:5px solid transparent;border-top-color:#2d2a3a}" +
      ".grs-paid:hover .grs-paid-tip,.grs-paid:focus-visible .grs-paid-tip{display:block}";
    document.head.appendChild(el);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { decoratePaid(); });
  else decoratePaid();

  async function activateLicense(key) {
    key = String(key || "").trim();
    if (!key) return { ok: false, message: "ライセンスキーを入力してください" };
    if (!CONFIG.licenseEndpoint) {
      return { ok: false, message: "ライセンスの販売はまだ始まっていません" };
    }
    try {
      var res = await fetch(CONFIG.licenseEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ license_key: key })
      });
      var body = await res.json().catch(function () { return {}; });
      if (res.ok && body && body.valid) {
        lsSet(LS_LICENSE, { key: key, valid: true, checkedAt: Date.now(), plan: body.plan, expiresAt: body.expires_at });
        wasTier = tier();
        clearPaid();
        notifyChange();
        track("license_activate", { license_result: "ok" });
        return { ok: true };
      }
      track("license_activate", { license_result: "invalid" });
      return { ok: false, message: (body && body.message) || "このライセンスキーは使えません" };
    } catch (e) {
      track("license_activate", { license_result: "error" });
      return { ok: false, message: "通信に失敗しました。時間をおいて試してください" };
    }
  }

  // 保存済みライセンスを定期的に確認しなおす（失効・返金に追従するため）
  function recheckLicense() {
    var lic = lsGet(LS_LICENSE);
    if (!lic || !lic.key || !CONFIG.licenseEndpoint) return;
    if (Date.now() - (lic.checkedAt || 0) < CONFIG.licenseRecheckDays * 864e5) return;
    fetch(CONFIG.licenseEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ license_key: lic.key })
    }).then(function (r) { return r.json(); }).then(function (b) {
      lsSet(LS_LICENSE, { key: lic.key, valid: !!(b && b.valid), checkedAt: Date.now(), plan: b && b.plan, expiresAt: b && b.expires_at });
      try { if (window.grsRefreshTier) window.grsRefreshTier(); } catch (e) {}
    }).catch(function () {}); // 通信できないときは前回の結果のまま
  }
  recheckLicense();

  // ── 別タブでの購入・有効化を反映する ──────────────────────
  // 書き出し画面から「プランを見る」で別タブを開いて購入すると、/thanks がキーを保存する。
  // 判定（canUse）は毎回 localStorage を読むので次の書き出しは通るが、開いたままの購入案内や冠は古いまま。
  // storage イベント（別タブの変更）と、タブに戻ったとき（visibilitychange）に確認して画面を更新する。
  // 書き出しは自動で再開しない（ユーザーがもう一度ボタンを押す）
  var wasTier = tier();
  function notifyChange() {
    try { window.dispatchEvent(new CustomEvent("grs-license-change", { detail: { pro: isPro(), event: hasEvent(), tier: tier() } })); } catch (e) {}
  }
  function syncLicense() {
    var now = tier();
    if (now === wasTier) return;
    wasTier = now;
    if (now !== "free") {
      var open = document.querySelectorAll(".grsp-backdrop");
      for (var i = 0; i < open.length; i++) if (open[i]._grspClose) open[i]._grspClose("cancel");
      clearPaid();
      toast(now === "event" ? "✅ イベントパスが有効になりました。イベントモードを使えます" : "✅ 有料プランが有効になりました。そのまま書き出せます");
      track("license_activate", { license_result: "other_tab" });
    }
    notifyChange();
  }
  window.addEventListener("storage", function (e) { if (e.key === null || e.key === LS_LICENSE) syncLicense(); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") syncLicense(); });

  function toast(text) {
    ensureStyles();
    var el = document.createElement("div");
    el.className = "grsp-toast";
    el.setAttribute("role", "status");
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(function () { el.classList.add("is-out"); }, 5000);
    setTimeout(function () { el.remove(); }, 5600);
  }

  // 有料プランの状態（書き出し画面に出す一行）。有効でなければ空文字
  function statusHtml() {
    var lic = getLicense();
    if (!lic || !CONFIG.paywallEnabled) return "";
    ensureStyles();
    injectCrownCss();
    var until = "";
    if (lic.expiresAt) {
      try {
        var d = new Date(lic.expiresAt * 1000);
        until = "（" + (d.getMonth() + 1) + "月" + d.getDate() + "日まで）";
      } catch (e) {}
    }
    // 英語表示では shared/i18n/en/common.js の辞書・パターンで置き換わる
    return '<p class="grsp-status">' + crownHtml() + "<span>" + esc("有料プラン有効" + until) + "</span></p>";
  }

  // ── 購入案内（paywallEnabled のときだけ使う）────────────────
  function lockedOf(features) {
    return (features || []).filter(function (f, i, a) { return FEATURES[f] && a.indexOf(f) === i && !canUse(f); });
  }
  function pricingUrl() {
    var lang = (document.documentElement.lang || "ja").slice(0, 2);
    return CONFIG.pricingUrls[lang] || CONFIG.pricingUrls.ja;
  }

  function uiLang() {
    return (document.documentElement.lang || "ja").slice(0, 2) === "en" ? "en" : "ja";
  }
  // 購入元のツール名（/bar-chart-race/app/ → bar-chart-race）。決済のメタデータに入れて、どのツールから買われたかを見分ける
  function pageSource() {
    var seg = location.pathname.replace(/^\/[a-z]{2}(?=\/|$)/, "").split("/")[1] || "";
    seg = seg.replace(/\.html$/, "");
    return /^[a-z0-9-]{1,40}$/.test(seg) ? seg : "";
  }
  // いま開催中のセール（無ければ null）。preview・localhost では ?sale=bf / ?sale=cw（?sale=1 は最後のセール）で期間外でも試せる
  function forcedSaleId() {
    var h = location.hostname;
    if (!(h === "localhost" || h === "127.0.0.1" || h.indexOf("preview-") === 0)) return "";
    var m = location.search.match(/[?&]sale=([a-z0-9]+)(&|$)/);
    if (!m) return "";
    return m[1] === "1" ? CONFIG.sales[CONFIG.sales.length - 1].id : m[1];
  }
  function activeSale() {
    var f = forcedSaleId(), now = Date.now();
    return CONFIG.sales.filter(function (s) { return f ? s.id === f : (now >= s.start && now < s.end); })[0] || null;
  }
  function saleOffFor(sale, planKey) {
    if (!sale) return "";
    if (sale.offByPlan) return sale.offByPlan[planKey] || "";
    return planKey === "event30" ? "" : (sale.off || "");
  }
  function planPriceHtml(p) {
    var lang = uiLang();
    p = p || CONFIG.pass7;
    var sale = activeSale();
    if (sale && p.salePrice && p.salePrice[sale.id]) {
      return '<s class="grsp-was">' + esc(p.price[lang]) + '</s>' + esc(p.salePrice[sale.id][lang]);
    }
    return esc(p.price[lang]);
  }
  // 7日パスの決済画面を別タブで開く。元のタブは動かさない（作業中のデータが消えないように）。
  // 購入が済むと /thanks がキーを保存し、このタブには storage イベントで伝わる（syncLicense）
  function startCheckout(btn, msgEl, featureKeys, from, plan) {
    plan = plan === "yearly" ? "yearly" : plan === "event30" ? "event30" : "pass7";
    var tab = null;
    // fetch のあとに開くとポップアップとして止められるので、先に空のタブを開く
    try { tab = window.open("", "_blank"); if (tab) tab.opener = null; } catch (e) { tab = null; }
    btn.disabled = true;
    msgEl.style.color = "";
    msgEl.textContent = "決済画面を開いています…";
    // 計測（失敗の理由は決まった短い語だけ。エラー全文は送らない）
    var trackCheckout = function (name, reason) {
      track(name, { plan: plan, plan_feature: featureKeys, upgrade_from: from || "export_gate", error_message: reason });
    };
    var status = 0, okStatus = false; // 失敗の種類を分けるため（0＝応答なし）
    trackCheckout("checkout_start");
    fetch(CONFIG.checkoutEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lookup_key: CONFIG[plan].lookup, lang: uiLang(), source: pageSource(), force_sale: forcedSaleId() || undefined })
    })
      .then(function (res) {
        status = res.status; okStatus = res.ok;
        return res.json().then(function (d) { return { ok: res.ok, d: d }; });
      })
      .then(function (r) {
        if (!(r.ok && r.d && r.d.url)) throw new Error("checkout_failed");
        btn.disabled = false;
        if (tab) {
          var closed = tab.closed; // 待っているあいだに閉じられた
          tab.location.href = r.d.url;
          msgEl.textContent = "別のタブで決済画面を開きました";
          if (closed) trackCheckout("checkout_error", "tab_closed");
          else trackCheckout("checkout_open");
        } else {
          msgEl.innerHTML = '<a target="_blank" rel="noopener" href="' + esc(r.d.url) + '">決済画面を開く</a>';
          trackCheckout("checkout_error", "popup_blocked");
          // 止められたあと、リンクから開けたら checkout_open（何度押しても1回）
          msgEl.querySelector("a").addEventListener("click", function () { trackCheckout("checkout_open"); }, { once: true });
        }
      })
      .catch(function () {
        try { if (tab) tab.close(); } catch (e) {}
        btn.disabled = false;
        msgEl.style.color = "#b42318";
        msgEl.textContent = "決済画面を開けませんでした。しばらくしてからもう一度お試しください";
        trackCheckout("checkout_error", !status ? "network" : okStatus ? "bad_response" : "http_" + status);
      });
  }

  // features … 機能キーの配列（1つでも可）。複数ならまとめて一覧で1回だけ出す
  // opts.from … 計測用の表示元／opts.allowStrip … 「有料機能を外して書き出す」を出すか
  // opts.onClose(result) … result は "bought"（パスが有効になった）／ "strip" ／ "cancel"
  function openUpgrade(features, opts) {
    opts = opts || {};
    var list = (Array.isArray(features) ? features : [features]).filter(function (f) { return FEATURES[f]; });
    var featureKeys = list.join(",");
    var sale = activeSale();
    // イベントパス限定の機能が含まれるときは、イベントパスだけを案内する（7日・月額・年額では使えないため）
    var needEvent = list.some(isEventFeature);
    var withYearly = !needEvent && CONFIG.yearlyTools.indexOf(pageSource()) !== -1;
    ensureStyles();
    var back = document.createElement("div");
    back.className = "grsp-backdrop";
    var lang = uiLang(), y = CONFIG.yearly;
    var perMonth = sale ? y.salePerMonth[sale.id][lang] : y.perMonth[lang];
    var pass7Off = saleOffFor(sale, "pass7"), yearlyOff = saleOffFor(sale, "yearly"), eventOff = saleOffFor(sale, "event30");
    var plansHtml = withYearly
      ? (sale ? '<p class="grsp-sale-note grsp-sale-top"><span class="grsp-off">' + esc(sale.off) + '</span> <span>' + esc(sale.note) + '</span></p>' : "") +
        '<div class="grsp-plans">' +
          '<div class="grsp-card">' +
            '<p class="grsp-plan-name">7日パス' + (pass7Off ? ' <span class="grsp-off">' + esc(pass7Off) + '</span>' : '') + '</p>' +
            '<p class="grsp-plan-note">今回だけ使う・自動更新なし</p>' +
            '<p class="grsp-plan-price">' + planPriceHtml(CONFIG.pass7) + '</p>' +
            '<p class="grsp-plan-note">7日間</p>' +
            '<button type="button" class="grsp-btn grsp-outline grsp-buy" data-plan="pass7">7日パスで書き出す</button>' +
          '</div>' +
          '<div class="grsp-card grsp-card-best">' +
            '<span class="grsp-best">いちばんお得</span>' +
            '<p class="grsp-plan-name">年額プラン' + (yearlyOff ? ' <span class="grsp-off">' + esc(yearlyOff) + '</span>' : '') + '</p>' +
            '<p class="grsp-plan-note">動画を続けて作る方に</p>' +
            '<p class="grsp-plan-price">' + planPriceHtml(y) + '</p>' +
            '<p class="grsp-plan-note"><span>月あたり約' + esc(perMonth) + '</span>・<span>7日パス約3.5回分</span></p>' +
            '<button type="button" class="grsp-btn grsp-primary grsp-buy" data-plan="yearly">年額で書き出す</button>' +
          '</div>' +
        '</div>' +
        '<p class="grsp-msg grsp-buymsg" aria-live="polite"></p>' +
        '<p class="grsp-more"><a target="_blank" rel="noopener" href="' + esc(pricingUrl()) + '" data-track="upgrade_click" data-track-plan-feature="' + esc(featureKeys) + '" data-track-upgrade-from="' + esc(opts.from || "export_gate") + '">月額プラン・くわしい比較を見る</a></p>'
      : null;
    if (needEvent) {
      plansHtml =
        '<div class="grsp-plan">' +
          '<div class="grsp-plan-head"><span class="grsp-plan-left"><span class="grsp-plan-name">イベントパス</span>' + (eventOff ? '<span class="grsp-off">' + esc(eventOff) + '</span>' : '') + '</span><span class="grsp-plan-price">' + planPriceHtml(CONFIG.event30) + '</span></div>' +
          (eventOff ? '<p class="grsp-sale-note">' + esc(sale.note) + '</p>' : '') +
          '<p class="grsp-plan-note">30日間・1回払い・自動更新なし</p>' +
          '<p class="grsp-plan-note">イベントモードと、ランダムな結果の書き出しが使えます。標準プランの機能もすべて含みます</p>' +
          '<button type="button" class="grsp-btn grsp-primary grsp-buy" data-plan="event30">イベントパスを購入</button>' +
          '<p class="grsp-msg grsp-buymsg" aria-live="polite"></p>' +
          '<p class="grsp-more"><a target="_blank" rel="noopener" href="' + esc(pricingUrl()) + '#event-pass" data-track="upgrade_click" data-track-plan-feature="' + esc(featureKeys) + '" data-track-upgrade-from="' + esc(opts.from || "event_gate") + '">くわしい比較を見る</a></p>' +
        '</div>' +
        '<p class="grsp-plan-note">7日パス・月額・年額のプランでは使えません</p>';
    }
    back.innerHTML =
      '<div class="grsp-modal' + (withYearly ? ' grsp-wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="grspUpTitle">' +
        '<h3 id="grspUpTitle">' + esc(opts.title || (needEvent ? "イベントパスが必要な機能です" : "有料パスが必要な機能が使われています")) + '</h3>' +
        (opts.lead ? '<p class="grsp-lead">' + esc(opts.lead) + '</p>' : "") +
        '<ul class="grsp-list">' + list.map(function (f) { return "<li>" + esc(FEATURES[f]) + "</li>"; }).join("") + "</ul>" +
        (plansHtml ||
        '<div class="grsp-plan">' +
          '<div class="grsp-plan-head"><span class="grsp-plan-left"><span class="grsp-plan-name">7日パス</span>' + (pass7Off ? '<span class="grsp-off">' + esc(pass7Off) + '</span>' : "") + '</span><span class="grsp-plan-price">' + planPriceHtml() + '</span></div>' +
          (pass7Off ? '<p class="grsp-sale-note">' + esc(sale.note) + '</p>' : "") +
          '<p class="grsp-plan-note">イベントなど単発の利用に。自動更新なし</p>' +
          '<button type="button" class="grsp-btn grsp-primary grsp-buy">7日パスで書き出す</button>' +
          '<p class="grsp-msg grsp-buymsg" aria-live="polite"></p>' +
          '<p class="grsp-more"><a target="_blank" rel="noopener" href="' + esc(pricingUrl()) + '" data-track="upgrade_click" data-track-plan-feature="' + esc(featureKeys) + '" data-track-upgrade-from="export_gate">月額・年額プランを見る</a></p>' +
        '</div>') +
        (opts.allowStrip && !needEvent ? '<button type="button" class="grsp-btn grsp-ghost grsp-block grsp-strip">有料機能を外して書き出す</button>' : "") +
        '<p class="grsp-trust">登録不要・決済はStripe（Link）で安全に処理されます</p>' +
        '<details class="grsp-license"><summary>ライセンスキーをお持ちの方</summary>' +
          '<div class="grsp-row"><input type="text" class="grsp-input" placeholder="GRS-XXXX-XXXX-XXXX" autocomplete="off">' +
          '<button type="button" class="grsp-btn grsp-primary grsp-activate">有効にする</button></div>' +
          '<p class="grsp-msg" aria-live="polite"></p>' +
        '</details>' +
        '<div class="grsp-actions"><button type="button" class="grsp-btn grsp-ghost grsp-close">閉じる</button></div>' +
      '</div>';
    document.body.appendChild(back);
    back._grspClose = close;
    var triedPlan; // この案内で最後に購入ボタンを押したプラン
    // 何も選ばずに閉じたとき（閉じるボタン・背景）。「外して書き出す」や、購入・キーで有効になって閉じるときは送らない
    function dismiss(via) {
      if (!back.parentNode) return;
      close("cancel");
      track("upgrade_dismiss", { plan_feature: featureKeys, upgrade_from: opts.from || "export_gate", via: via, plan: triedPlan });
    }
    function close(result) {
      if (!back.parentNode) return;
      back.remove();
      if (opts.onClose) opts.onClose(result);
    }
    back.querySelector(".grsp-close").addEventListener("click", function () { dismiss("close_button"); });
    back.addEventListener("click", function (e) { if (e.target === back) dismiss("backdrop"); });
    var strip = back.querySelector(".grsp-strip");
    if (strip) strip.addEventListener("click", function () { close("strip"); });
    Array.prototype.forEach.call(back.querySelectorAll(".grsp-buy"), function (buy) {
      buy.addEventListener("click", function () {
        triedPlan = buy.getAttribute("data-plan") || "pass7";
        startCheckout(buy, back.querySelector(".grsp-buymsg"), featureKeys, opts.from, buy.getAttribute("data-plan"));
      });
    });
    back.querySelector(".grsp-activate").addEventListener("click", async function () {
      var msg = back.querySelector(".grsp-msg");
      msg.textContent = "確認中…";
      var r = await activateLicense(back.querySelector(".grsp-input").value);
      if (r.ok && needEvent && !hasEvent()) { msg.textContent = "このライセンスキーはイベントパスではないため、この機能は使えません"; }
      else if (r.ok) { msg.textContent = "有効になりました"; setTimeout(function () { close("bought"); }, 600); }
      else msg.textContent = r.message;
    });
  }

  // 書き出しボタンを押したときの判定。features … 使われている機能キーの配列
  // 戻り値: Promise<"ok" | "strip" | "cancel">
  //   ok     … そのまま書き出してよい（有料機能が無い／パスが有効／paywall が無効）
  //   strip  … 有料機能を標準に戻して書き出す（呼び出し側が戻す）
  //   cancel … 書き出さない
  function gate(features, opts) {
    opts = opts || {};
    var locked = lockedOf(features);
    if (!locked.length) return Promise.resolve("ok");
    track("export_blocked", { plan_feature: locked.join(","), upgrade_from: opts.from || "export_gate" });
    return new Promise(function (resolve) {
      openUpgrade(locked, {
        from: opts.from || "export_gate",
        // イベント機能（ランダムの書き出しなど）は標準に戻して書き出す、という逃げ道を出さない
        allowStrip: opts.allowStrip !== false && !locked.some(isEventFeature),
        title: opts.title,
        lead: opts.lead,
        // 買った・有効にしたあとも、まだ足りない機能（標準プランのキーでイベント機能など）があれば進めない
        onClose: function (r) { resolve(r === "bought" ? (lockedOf(features).length ? "cancel" : "ok") : r); }
      });
    });
  }

  // ── アンケート ─────────────────────────────────────────
  function countExport() {
    var n = (lsGet(LS_EXPORTS) || 0) + 1;
    lsSet(LS_EXPORTS, n);
    return n;
  }

  // ── 書き出し待ちのアンケート（charts_v3：グラフ3ツール / derby_v3：格付けダービー / ranking_v2：ランキング動画）──
  // どれもタップで答えるだけ。1問目は用途（1つ選択）。「ほしい機能」だけ複数選択。
  // 複数選択の質問があるときは、全部答えると「送信する」が押せる（「その他」を選ぶと1行の入力欄が出る・任意）。
  // 複数選択が無いとき（ランキング動画）は、選んだ時点で送信する。
  //   charts_v3 は質問を出し分ける：
  //     use_case（全員）→ no_buy_reason（有料パスが無い人だけ：有料にしなかった理由）→ wanted_features（全員）
  //   derby_v3 は use_case → wanted_features → audience_size（本番で見る人数）
  //   ranking_v2 は use_case だけ
  //   survey_submit  survey_id / use_case・no_buy_reason・audience_size・wanted_features（カンマ区切り）/ survey_comment
  // 表示のルール：回答したら出さない。スキップは、そのあと3回書き出したら1回だけ再表示（合計2回まで）。
  // 記録は survey_id ごとに持つので、前の版に答えた人にも新しい版は1回出る。
  // 見出しの「N問だけ」は質問の数から自動で作る。
  var CHART_WANTED = [
    ["templates", "デザインのテンプレート"], ["samples", "すぐ使えるサンプルデータ集"],
    ["ai_fetch", "AIでデータを取得する機能"], ["captions", "字幕・ナレーション"], ["other", "その他"]
  ];
  var QUICK_SURVEYS = {
    charts_v3: {
      questions: function (opts) {
        var qs = [{ key: "use_case", label: "何に使う予定ですか？", options: [
          ["sns", "YouTube・SNS"], ["event", "イベント"], ["teaching", "教材・資料"],
          ["presentation", "プレゼン・発表"], ["personal", "個人で楽しむ"], ["other", "その他"]
        ] }];
        if (!canUse("no_watermark")) {
          qs.push({ key: "no_buy_reason", label: "有料プラン（透かしなし）にしなかった理由は？", options: [
            ["no_need", "透かしがあっても困らない"], ["price", "値段が高い"], ["one_time", "1回しか使わない"],
            ["unaware", "有料プランがあると知らなかった"], ["payment", "支払いが面倒・不安"], ["trying", "まだ試しているだけ"]
          ] });
        }
        qs.push({ key: "wanted_features", label: "ほしい機能は？（いくつでも）", multi: true, options: opts.features || CHART_WANTED });
        return qs;
      }
    },
    derby_v3: {
      questions: [
        { key: "use_case", label: "何に使う予定ですか？", options: [
          ["event_work", "忘年会・社内イベント"], ["party", "結婚式・パーティー"], ["school", "学校・子ども会"],
          ["lottery", "抽選・景品の発表"], ["sns", "YouTube・SNS"], ["personal", "個人で楽しむ"], ["other", "その他"]
        ] },
        { key: "wanted_features", label: "ほしい機能は？（いくつでも）", multi: true, options: [
          ["commentary", "実況の音声"], ["photo", "3Dの馬に画像追加"], ["more_horses", "出走頭数を増やす"],
          ["odds_mode", "オッズから競馬を楽しむモード"], ["jockey", "騎手の追加"], ["other", "その他"]
        ] },
        { key: "audience_size", label: "本番は何人くらいで見ますか？", options: [
          ["1_16", "1〜16人"], ["17_50", "17〜50人"], ["51_100", "51〜100人"], ["101_plus", "101人以上"], ["online", "配信・動画として公開"]
        ] }
      ]
    },
    // ランキング動画メーカー（無料ツール）。用途だけ（選んだ時点で送信）
    ranking_v2: {
      questions: [
        { key: "use_case", label: "何に使う予定ですか？", options: [
          ["sns", "YouTube・SNS"], ["school", "学校・授業"], ["work", "仕事・プレゼン"],
          ["event", "イベント・パーティー"], ["personal", "個人で楽しむ"], ["other", "その他"]
        ] }
      ]
    }
  };

  function shouldShowFor(lsKey) {
    var s = lsGet(lsKey);
    if (!s) return true;
    if (s.status === "answered") return false;
    if ((s.dismissCount || 0) >= 2) return false;
    var exportsNow = lsGet(LS_EXPORTS) || 0;
    return exportsNow - (s.exportsAtDismiss || 0) >= 3;
  }
  function finishFor(lsKey, status) {
    var s = lsGet(lsKey) || {};
    if (status === "answered") { s.status = "answered"; s.answeredAt = Date.now(); }
    else {
      s.status = "dismissed";
      s.dismissCount = (s.dismissCount || 0) + 1;
      s.exportsAtDismiss = lsGet(LS_EXPORTS) || 0;
    }
    lsSet(lsKey, s);
  }

  function makeQuickSurvey(id) {
    var def = QUICK_SURVEYS[id];
    var lsKey = "grs_survey_" + id;
    function render(container, opts) {
      opts = opts || {};
      ensureStyles();
      var questions = typeof def.questions === "function" ? def.questions(opts) : def.questions;
      var hasMulti = questions.some(function (q) { return q.multi; });
      container.innerHTML =
        '<div class="grsp-survey grsp-quick">' +
          '<div class="grsp-survey-head"><b>' + esc("書き出しを待つあいだに、" + questions.length + "問だけ教えてください") + '</b><span>' +
            (hasMulti ? "選んで送信するだけです。" : "タップするだけで送信されます。") + "答えなくても書き出しは止まりません。</span></div>" +
          questions.map(function (q) {
            return '<fieldset class="grsp-q" data-q="' + q.key + '"><legend>' + esc(q.label) + '</legend><div class="grsp-chips">' +
              q.options.map(function (o) {
                return '<label class="grsp-chip"><input type="' + (q.multi ? "checkbox" : "radio") + '" name="grspq_' + q.key + '" value="' + esc(o[0]) + '"><span>' + esc(o[1]) + "</span></label>";
              }).join("") + "</div></fieldset>";
          }).join("") +
          (hasMulti ? '<label class="grsp-q grsp-comment grsp-other" hidden><span>どんな機能ですか？（任意）</span><input type="text" maxlength="60" placeholder="ひとことで教えてください"></label>' : "") +
          '<div class="grsp-actions"><button type="button" class="grsp-btn grsp-ghost grsp-skip" id="grspSkipBtn">今回はスキップ</button>' +
            (hasMulti ? '<button type="button" class="grsp-btn grsp-primary grsp-submit" id="grspSubmitBtn" disabled>送信する</button>' : "") +
          "</div>" +
        "</div>";
      var root = container.querySelector(".grsp-survey");
      var submitBtn = root.querySelector(".grsp-submit");
      var otherBox = root.querySelector(".grsp-other");
      var sent = false;
      // 全問答えていれば { survey_id, 質問key: 値 } を返す（複数選択はカンマ区切り）。未回答があれば null
      function collect() {
        var p = { survey_id: id };
        for (var i = 0; i < questions.length; i++) {
          var q = questions[i];
          var vals = Array.prototype.map.call(root.querySelectorAll('[data-q="' + q.key + '"] input:checked'), function (el) { return el.value; });
          if (!vals.length) return null;
          p[q.key] = vals.join(",");
        }
        return p;
      }
      function send(p) {
        if (sent || !p) return;
        sent = true;
        if (otherBox && !otherBox.hidden) {
          var comment = otherBox.querySelector("input").value.replace(/\s+/g, " ").trim().slice(0, 60);
          if (comment) p.survey_comment = comment;
        }
        var ctx = opts.context || {};
        for (var k in ctx) if (p[k] === undefined) p[k] = ctx[k];
        track("survey_submit", p);
        root.innerHTML = '<p class="grsp-thanks">ご協力ありがとうございました！</p>';
        finishFor(lsKey, "answered");
        if (opts.onDone) opts.onDone("answered");
      }
      root.addEventListener("change", function () {
        if (sent) return;
        // 複数選択の質問で「その他」を選んだら、1行の入力欄を出す
        if (otherBox) otherBox.hidden = !root.querySelector('input[type="checkbox"][value="other"]:checked');
        var p = collect();
        if (submitBtn) submitBtn.disabled = !p;
        else send(p);
      });
      if (submitBtn) submitBtn.addEventListener("click", function () { send(collect()); });
      root.querySelector(".grsp-skip").addEventListener("click", function () {
        track("survey_dismiss", { survey_id: id });
        container.innerHTML = "";
        finishFor(lsKey, "dismissed");
        if (opts.onDone) opts.onDone("dismissed");
      });
      track("survey_view", { survey_id: id });
    }
    return { id: id, shouldShow: function () { return shouldShowFor(lsKey); }, render: render };
  }
  var SURVEYS = {};
  for (var qid in QUICK_SURVEYS) SURVEYS[qid] = makeQuickSurvey(qid);

  // ── 見た目 ───────────────────────────────────────────
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var stylesAdded = false;
  function ensureStyles() {
    if (stylesAdded) return;
    stylesAdded = true;
    var css =
      ".grsp-backdrop{position:fixed;inset:0;z-index:6000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.62);padding:16px}" +
      ".grsp-modal{width:min(440px,100%);background:#fff;color:#1b1f27;border-radius:10px;padding:22px;box-shadow:0 18px 60px rgba(0,0,0,.45);font-size:14px;line-height:1.6}" +
      // 画面より背が高いときは、背景ごとスクロールさせて見出しから「閉じる」まで届くようにする。
      // 中央寄せは margin:auto で行う（align-items:center だと、はみ出した上側に届かない）。収まる画面では見た目は変わらない
      ".grsp-backdrop{align-items:flex-start;overflow-y:auto;overscroll-behavior:contain}.grsp-backdrop>.grsp-modal{margin:auto}" +
      ".grsp-modal h3{margin:0 0 10px;font-size:17px}.grsp-modal p{margin:0 0 10px;color:#444}" +
      ".grsp-price{font-size:20px;font-weight:700;color:#1b1f27!important}" +
      ".grsp-btn{display:inline-flex;align-items:center;justify-content:center;width:auto;min-width:96px;margin:0;padding:10px 14px;border:none;border-radius:6px;font-weight:700;font-size:14px;cursor:pointer;text-decoration:none}" +
      ".grsp-primary{background:var(--accent,#6E62F0);color:#fff}.grsp-primary:disabled{background:#c9c9d6;color:#fff;cursor:not-allowed}" +
      ".grsp-ghost{background:#eceef3;color:#333}" +
      ".grsp-cta{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}" +
      ".grsp-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}" +
      ".grsp-license{margin-top:12px}.grsp-license summary{cursor:pointer;color:#555}" +
      ".grsp-lead{margin:8px 0 0!important;font-size:13px;color:#444!important}" +
      ".grsp-plan{border:1px solid #cfd4dc;border-radius:8px;padding:12px 14px;margin-top:12px}" +
      ".grsp-plan-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px}" +
      ".grsp-plan-left{display:flex;align-items:baseline;gap:6px}" +
      ".grsp-off{background:#fde8e8;color:#b42318;font-size:11px;font-weight:700;padding:1px 6px;border-radius:4px}" +
      ".grsp-sale-note{margin:2px 0 4px!important;font-size:12px;font-weight:700;color:#b42318!important}" +
      ".grsp-plan-name{font-weight:700}.grsp-plan-price{font-size:20px;font-weight:700}" +
      ".grsp-was{font-size:13px;font-weight:400;color:#777;margin-right:6px}" +
      ".grsp-plan-note{margin:2px 0 10px!important;font-size:12px;color:#555!important}" +
      ".grsp-plan .grsp-buy{display:flex;width:100%}" +
      ".grsp-modal.grsp-wide{width:min(500px,100%)}" +
      ".grsp-sale-top{margin:12px 0 0!important}" +
      ".grsp-plans{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}" +
      ".grsp-card{position:relative;display:flex;flex-direction:column;border:1px solid #cfd4dc;border-radius:10px;padding:14px 12px}" +
      ".grsp-card p{margin:0!important}.grsp-card .grsp-plan-note{margin:2px 0 8px!important}" +
      ".grsp-card-best{border:2px solid var(--accent,#6E62F0);padding:13px 11px}" +
      ".grsp-best{position:absolute;top:-10px;right:10px;background:#eeedfe;color:#3c3489;font-size:11px;font-weight:700;padding:1px 8px;border-radius:6px}" +
      ".grsp-card .grsp-buy{display:flex;width:100%;min-width:0;margin-top:auto;padding:10px 8px}" +
      ".grsp-outline{background:#fff;color:var(--accent,#6E62F0);border:1px solid var(--accent,#6E62F0)}" +
      ".grsp-card .grsp-plan-note span{white-space:nowrap}" +
      "@media (max-width:420px){.grsp-plans{grid-template-columns:1fr;gap:14px}.grsp-card-best{order:-1}}" +
      ".grsp-buymsg{min-height:0;margin:8px 0 0!important}.grsp-buymsg:empty{display:none}.grsp-buymsg a{color:var(--accent,#6E62F0);text-decoration:underline}" +
      ".grsp-more{margin:10px 0 0!important;text-align:center;font-size:13px}.grsp-more a{color:var(--accent,#6E62F0);text-decoration:underline}" +
      ".grsp-block{display:flex;width:100%;margin-top:10px;background:#fff;border:1px solid #cfd4dc}" +
      ".grsp-trust{margin:10px 0 0!important;font-size:12px;color:#777!important;text-align:center}" +
      ".grsp-row{display:flex;gap:8px;margin-top:8px}.grsp-input{flex:1;min-width:0;padding:9px 10px;border:1px solid #cfd4dc;border-radius:6px;font-size:14px}" +
      ".grsp-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:7000;max-width:calc(100% - 32px);padding:12px 18px;border-radius:10px;background:#14532d;color:#fff;font-size:14px;font-weight:700;box-shadow:0 10px 30px rgba(0,0,0,.3);transition:opacity .5s}.grsp-toast.is-out{opacity:0}" +
      ".grsp-status{display:flex;align-items:center;gap:6px;margin:0 0 10px;font-size:13px;font-weight:700;color:#7a5200}" +
      ".grsp-msg{min-height:1.4em;font-size:12px;margin:6px 0 0!important}" +
      ".grsp-survey{color:#1b1f27;font-size:13px;line-height:1.5}" +
      ".grsp-survey-head{display:flex;flex-direction:column;gap:2px;margin-bottom:10px}.grsp-survey-head span{color:#666;font-size:12px}" +
      ".grsp-q{border:none;margin:0 0 10px;padding:0;display:block}.grsp-q legend,.grsp-comment>span{font-weight:700;margin-bottom:6px;padding:0;display:block}" +
      ".grsp-chips{display:flex;flex-wrap:wrap;gap:6px}" +
      ".grsp-chip{position:relative;display:inline-flex;cursor:pointer;user-select:none;margin:0;padding:0;font-weight:400}" +
      ".grsp-chip input{position:absolute;opacity:0;pointer-events:none}" +
      ".grsp-chip span{padding:6px 10px;border:1px solid #d3d8e0;border-radius:999px;background:#fff;color:#333;font-size:12.5px;transition:.15s}" +
      ".grsp-chip input:checked+span{background:var(--accent,#6E62F0);border-color:var(--accent,#6E62F0);color:#fff}" +
      ".grsp-chip input:focus-visible+span{outline:2px solid var(--accent,#6E62F0);outline-offset:2px}" +
      ".grsp-chip.is-disabled span{opacity:.4;cursor:not-allowed}" +
      ".grsp-other[hidden]{display:none}.grsp-comment input,.grsp-comment textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #d3d8e0;border-radius:6px;font:inherit;resize:vertical}" +
      ".grsp-thanks{margin:8px 0;font-weight:700;color:#16794c}" +
      ".grsp-modal,.grsp-modal *,.grsp-survey,.grsp-survey *{text-transform:none;letter-spacing:normal}";
    var el = document.createElement("style");
    el.textContent = css;
    document.head.appendChild(el);
  }

  window.GRSPlan = {
    config: CONFIG,
    features: FEATURES,
    isPro: isPro,
    hasEvent: hasEvent,
    tier: tier,
    isEventFeature: isEventFeature,
    canUse: canUse,
    badgeText: badgeText,
    crownHtml: crownHtml,
    decoratePaid: decoratePaid,
    openUpgrade: openUpgrade,
    // 書き出し画面の見本を「透かしあり・なし」で並べるツール（shared/video-export.js）。グラフ3ツール
    hasExportUpsell: function () { return CONFIG.yearlyTools.indexOf(pageSource()) !== -1; },
    gate: gate,
    lockedOf: lockedOf,
    activateLicense: activateLicense,
    statusHtml: statusHtml,
    countExport: countExport,
    survey: SURVEYS.charts_v3, // surveyId を指定しないツール（グラフ3ツール）が使う
    surveys: SURVEYS,
    esc: esc
  };
})();
