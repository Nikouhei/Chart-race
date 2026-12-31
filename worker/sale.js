// 期間限定セール。期間中は Checkout にクーポンを自動で付ける（お客さんのコード入力は不要）。
// クーポンは Stripe 側に同じ ID で作っておく（サンドボックスと本番の両方。有効期限は付けず、期間はここで判定する）。
// 期間・割引を変えるときは src/components/PricingPage.astro の SALES と shared/export-plan.js の CONFIG.sales もそろえる（3か所）。
export const SALES = [
  {
    id: 'bf', // ブラックフライデー
    coupon: 'BF2026', // 30%OFF・duration once（月額/年額は初回の支払いだけ割引）
    promo: 'bf2026', // metadata に入れて、セール経由の購入を見分ける
    start: Date.parse('2026-11-22T00:00:00+09:00'),
    end: Date.parse('2026-12-01T00:00:00+09:00'), // 11/30 23:59:59 JST まで（Stripe のクーポン BF2026 の有効期限 11/30 と合わせる）
  },
  {
    id: 'cw', // サイバーウィーク
    coupon: 'CW2026', // 20%OFF・duration once・有効期限なし
    promo: 'cw2026',
    start: Date.parse('2026-12-01T00:00:00+09:00'), // 日本時間 12/1 0:00 から
    end: Date.parse('2026-12-08T00:00:00-08:00'), // 米国太平洋時間 12/7 23:59:59 まで（日本時間 12/8 16:59:59）
  },
  {
    id: 'ye', // 年末セール（クリスマス・個人制作・年の瀬）
    coupons: {
      pass7: 'YE2026_20', // 20%OFF・duration once・有効期限なし
      monthly: 'YE2026_30', // 30%OFF（初回のみ）
      yearly: 'YE2026_30', // 30%OFF（初回のみ）
    },
    promo: 'ye2026',
    start: Date.parse('2026-12-24T18:00:00+09:00'), // 日本時間 12/24 18:00 から
    end: Date.parse('2027-01-01T00:00:00+09:00'), // 日本時間 12/31 23:59:59 まで
  },
  {
    id: 'ny', // 年始セール（お正月・新年会・2027年スタート）
    coupons: {
      pass7: 'NY2027_10', // 10%OFF・duration once・有効期限なし（英語用）
      event30: 'NY2027_15', // 15%OFF（英語用）
      monthly: 'NY2027_20', // 20%OFF（初回のみ・英語用）
      yearly: 'NY2027_20', // 20%OFF（初回のみ・英語用）
    },
    couponsByLang: {
      ja: {
        pass7: 'NY2027_JPY_100', // ¥980 → ¥880（duration once・有効期限なし）
        event30: 'NY2027_JPY_300', // ¥1,980 → ¥1,680
        monthly: 'NY2027_JPY_320', // ¥1,580 → ¥1,260（初回のみ）
        yearly: 'NY2027_JPY_1000', // ¥4,980 → ¥3,980（初回のみ）
      },
    },
    promo: 'ny2027',
    start: Date.parse('2027-01-01T00:00:00+09:00'), // 日本時間 1/1 0:00 から
    end: Date.parse('2027-01-12T00:00:00-08:00'), // 米国太平洋時間 1/11 23:59:59 まで（日本時間 1/12 16:59:59）
  },
];

// そのプランに適用するクーポン ID（対象外なら null）
export function saleCoupon(sale, plan, lang) {
  if (!sale) return null;
  if (lang && sale.couponsByLang && sale.couponsByLang[lang] && sale.couponsByLang[lang][plan]) {
    return sale.couponsByLang[lang][plan];
  }
  if (sale.coupons) return sale.coupons[plan] || null;
  return plan === 'event30' ? null : (sale.coupon || null);
}

// いま開催中のセール（無ければ null）
export function activeSale(now = Date.now()) {
  return SALES.find((s) => now >= s.start && now < s.end) || null;
}

// preview・localhost で期間外に試すとき用。true なら最後のセール、文字列なら同じ id のセール
export function saleById(id) {
  if (id === true) return SALES[SALES.length - 1];
  return SALES.find((s) => s.id === id) || null;
}
