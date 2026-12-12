
    /* =========================================================================
     * 株価データ取得（stock-race 専用）
     *
     * /api/stock/* 経由で Yahoo Finance から終値を取得し、
     * 既存の applyLoadedData(rows, columns) が受け取れる表形式へ変換する。
     *   A列: 銘柄名 / B列: 画像URL(空) / C列以降: 日付ごとの数値
     * ========================================================================= */
    (function initStockPanel() {
      const API_BASE = '/api/stock';
      const MAX_SYMBOLS = 12;

      const els = {
        query: document.getElementById('stockQuery'),
        searchBtn: document.getElementById('stockSearchBtn'),
        results: document.getElementById('stockResults'),
        presets: document.getElementById('stockPresets'),
        selected: document.getElementById('stockSelected'),
        count: document.getElementById('stockSelectedCount'),
        rangePreset: document.getElementById('stockRangePreset'),
        customRange: document.getElementById('stockCustomRange'),
        from: document.getElementById('stockFrom'),
        to: document.getElementById('stockTo'),
        interval: document.getElementById('stockInterval'),
        modeInputs: [...document.querySelectorAll('input[name="stockMode"]')],
        modeHint: document.getElementById('stockModeHint'),
        investOptions: document.getElementById('stockInvestOptions'),
        amount: document.getElementById('stockInvestAmount'),
        amountPresets: [...document.querySelectorAll('.stock-amount-presets button')],
        fetchBtn: document.getElementById('stockFetchBtn'),
        status: document.getElementById('stockStatus')
      };
      if (!els.fetchBtn) return;

      // グラフの「スタンダード」配色と同じ順（選んだ順＝表の行順に色が付く）
      const CHIP_COLORS = ['#2563EB', '#EA580C', '#16A34A', '#9333EA', '#DC2626', '#0891B2',
                           '#DB2777', '#A16207', '#4F46E5', '#0D9488'];

      const MODE_HINTS = {
        index: '各銘柄の開始日を100として、何倍になったかを比べます。株価の水準が違う銘柄どうしでも比較できます。',
        pct: '開始日からの上昇・下落を％で表します。マイナスもそのまま表示されます。',
        price: '取得した終値をそのまま使います。通貨や株価水準が違う銘柄を混ぜると比較しづらくなります。',
        invest: '開始日に指定した金額で買っていた場合の評価額（円）の推移を表示します。「X年前」は期間の設定で決まります。'
      };

      const getMode = () => els.modeInputs.find(input => input.checked)?.value || 'index';
      const getRadio = name => document.querySelector(`input[name="${name}"]:checked`)?.value;
      const getAmountYen = () => {
        const man = parseFloat(els.amount?.value);
        return Number.isFinite(man) && man > 0 ? Math.round(man * 10000) : 1000000;
      };

      // 為替: 通貨ごとの Yahoo の為替記号。ペンス建て(GBp)などは 1/100 の補正が要る
      const FX_SYMBOLS = {
        GBp: { symbol: 'GBPJPY=X', factor: 0.01 },
        ZAc: { symbol: 'ZARJPY=X', factor: 0.01 },
        ILA: { symbol: 'ILSJPY=X', factor: 0.01 }
      };
      const fxInfoFor = currency => FX_SYMBOLS[currency] || { symbol: `${currency}JPY=X`, factor: 1 };

      let selected = [];   // [{ symbol, name }]
      let lastResults = [];

      /* ---------- 選択中の銘柄 ---------- */

      function renderSelected() {
        els.count.textContent = `${selected.length} / ${MAX_SYMBOLS}`;
        if (!selected.length) {
          els.selected.innerHTML = '<span class="stock-empty">まだ選ばれていません。</span>';
          return;
        }
        els.selected.innerHTML = selected.map((item, index) => `
          <span class="stock-chip" title="${escapeHtml(item.symbol)}">
            <span class="stock-chip-dot" style="background:${CHIP_COLORS[index % CHIP_COLORS.length]}"></span>
            <span class="stock-chip-label">${escapeHtml(item.name)}</span>
            <button type="button" data-remove="${escapeHtml(item.symbol)}" aria-label="削除">×</button>
          </span>
        `).join('');
      }

      function addSymbol(symbol, name) {
        if (!symbol) return false;
        if (selected.some(item => item.symbol === symbol)) return false;
        if (selected.length >= MAX_SYMBOLS) {
          setStatus(`銘柄は最大${MAX_SYMBOLS}件までです。`, true);
          return false;
        }
        selected.push({ symbol, name: name || symbol });
        renderSelected();
        renderResults();
        return true;
      }

      function removeSymbol(symbol) {
        selected = selected.filter(item => item.symbol !== symbol);
        renderSelected();
        renderResults();
      }

      /* ---------- 検索 ---------- */

      function renderResults() {
        if (!lastResults.length) { els.results.innerHTML = ''; return; }
        els.results.innerHTML = lastResults.map(quote => {
          const added = selected.some(item => item.symbol === quote.symbol);
          return `
            <div class="stock-result${added ? ' is-added' : ''}" data-symbol="${escapeHtml(quote.symbol)}" data-name="${escapeHtml(quote.name)}">
              <span class="stock-result-name">${escapeHtml(quote.name)}${quote.exchange ? ` <span style="color:#888;">(${escapeHtml(quote.exchange)})</span>` : ''}</span>
              <span class="stock-result-symbol">${escapeHtml(quote.symbol)}${added ? ' ✓' : ''}</span>
            </div>
          `;
        }).join('');
      }

      async function runSearch() {
        const q = els.query.value.trim();
        if (!q) return;
        setStatus('検索中…');
        try {
          const res = await fetch(`${API_BASE}/search?q=${encodeURIComponent(q)}`);
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `検索に失敗しました (${res.status})`);
          lastResults = data.quotes || [];
          renderResults();
          setStatus(lastResults.length ? `${lastResults.length}件見つかりました。追加したい銘柄をクリックしてください。` : '見つかりませんでした。別の言葉やティッカー（例: 7203.T）で試してください。');
        } catch (err) {
          lastResults = [];
          renderResults();
          setStatus(`検索に失敗しました: ${err.message}`, true);
        }
      }

      /* ---------- 取得条件 ---------- */

      function resolveInterval(explicit, years) {
        if (explicit !== 'auto') return explicit;
        if (years <= 1) return '1d';
        if (years <= 5) return '1wk';
        return '1mo';
      }

      function buildChartParams() {
        const params = new URLSearchParams();
        params.set('symbols', selected.map(item => item.symbol).join(','));

        let years = 5;
        if (els.rangePreset.value === 'custom') {
          const from = els.from.value;
          const to = els.to.value;
          if (!from || !to) throw new Error('開始日と終了日を指定してください');
          if (from >= to) throw new Error('開始日は終了日より前にしてください');
          params.set('from', from);
          params.set('to', to);
          years = (Date.parse(to) - Date.parse(from)) / (365.25 * 24 * 3600 * 1000);
        } else {
          const range = els.rangePreset.value;
          // 3年は Yahoo の range に無いので、日付指定へ読み替える
          if (range === '3y') {
            const to = new Date();
            const from = new Date(to.getTime());
            from.setFullYear(from.getFullYear() - 3);
            params.set('from', from.toISOString().slice(0, 10));
            params.set('to', to.toISOString().slice(0, 10));
            years = 3;
          } else {
            params.set('range', range);
            years = range === 'max' ? 30 : parseFloat(range) || 5;
          }
        }

        params.set('interval', resolveInterval(els.interval.value, years));
        return params;
      }

      /* ---------- 取得結果 → 表データ ---------- */

      // 週足・月足は市場ごとに「週の始まり」がズレるため、日付をそのまま使うと
      // 時間軸が銘柄数ぶんに増えてしまう。共通の期間キーに寄せてから揃える。
      function periodKey(date, interval) {
        if (interval === '1mo') return date.slice(0, 7);
        if (interval === '1wk') {
          const d = new Date(`${date}T00:00:00Z`);
          const offset = (d.getUTCDay() + 6) % 7; // 月曜起点に寄せる
          d.setUTCDate(d.getUTCDate() - offset);
          return d.toISOString().slice(0, 10);
        }
        return date;
      }

      // 動画のラベルに正式名称をそのまま出すと右側のラベル幅が画面を食い潰すので、
      // 検索時に選んだ名前を優先しつつ、会社種別の語尾を落として短くする。
      const NAME_SUFFIXES = [
        /,?\s*(Inc|Corp|Corporation|Company|Co|Ltd|Limited|PLC|SA|AG|NV|SE|Holdings|Group|Incorporated)\.?$/i,
        /株式会社$/, /ホールディングス$/, /グループ$/, /有限公司$/, /股份有限公司$/
      ];

      // 表示名の上限文字数。超えた分だけ「…」で丸める。
      // 長すぎると線の先端ラベルの幅が広がり「キャンバスが狭すぎます」になるので、上限は残している。
      const NAME_MAX_LENGTH = 40;

      function shortenName(name) {
        let out = String(name || '').trim();
        for (let i = 0; i < 3; i++) {
          const before = out;
          NAME_SUFFIXES.forEach(re => { out = out.replace(re, '').trim(); });
          if (out === before) break;
        }
        out = out.replace(/^株式会社/, '').trim();
        if (!out) out = String(name || '').trim();
        return out.length > NAME_MAX_LENGTH ? `${out.slice(0, NAME_MAX_LENGTH - 1)}…` : out;
      }

      function displayName(s) {
        const picked = selected.find(item => item.symbol === s.symbol);
        // プリセット追加直後は name がシンボルのままなので、その場合は API 側の名前を使う
        const base = (picked && picked.name && picked.name !== picked.symbol) ? picked.name : s.name;
        return shortenName(base);
      }

      // options: { amountYen, useDividends, fxRates: Map<currency, Map<period, rate>> | null }
      function buildTable(series, mode, interval, options = {}) {
        const { amountYen = 1000000, useDividends = true, fxRates = null } = options;
        // 配当を含めない場合だけ通常の終値(p)を使う。それ以外は配当調整後(c)
        const pick = point => (!useDividends && Number.isFinite(point.p)) ? point.p : point.c;

        // 同じ期間に複数の日付が来たら最後の値を採用する（週足で市場ごとに日付が違うため）
        const bucketed = series.map(s => {
          const byPeriod = new Map();
          s.points.forEach(p => byPeriod.set(periodKey(p.d, interval), pick(p)));
          return { ...s, byPeriod };
        });

        // 市場ごとに休場日が違うので、全銘柄の期間の和集合を時間軸にして前の値で埋める
        const union = [...new Set(bucketed.flatMap(s => [...s.byPeriod.keys()]))].sort();
        if (!union.length) throw new Error('価格データが空でした');

        // 途中上場などで期間の半分も値が無い銘柄は、線が途中から出て比較を壊すので先に外す
        const skipped = [];
        const kept = bucketed.filter(s => {
          if (s.byPeriod.size >= union.length * 0.5) return true;
          skipped.push(`${displayName(s)}（${s.symbol}）`);
          return false;
        });
        if (!kept.length) throw new Error('指定した期間に十分なデータがある銘柄がありませんでした');

        // 全銘柄が出そろう期間から始める（指数・騰落率の基準日を揃えるため）
        const start = kept
          .map(s => [...s.byPeriod.keys()].sort()[0])
          .reduce((a, b) => (a > b ? a : b));
        const timeline = union.filter(period => period >= start);
        if (!timeline.length) throw new Error('共通して使える期間がありませんでした');

        const label = { index: '指数', pct: '騰落率', price: '株価' }[mode];
        const columns = ['銘柄', '画像', ...timeline];
        const rows = [];

        // 同じ会社が複数市場に上場していると表示名がぶつかるので、その場合だけティッカーを添える
        const nameCount = new Map();
        kept.forEach(s => {
          const n = displayName(s);
          nameCount.set(n, (nameCount.get(n) || 0) + 1);
        });
        const labelFor = s => {
          const n = displayName(s);
          return nameCount.get(n) > 1 ? `${n}（${s.symbol}）` : n;
        };

        const fxMissing = [];
        kept.forEach(s => {
          const byDate = s.byPeriod;
          const row = { '銘柄': labelFor(s), '画像': '' };

          // 円換算する銘柄は、その通貨の為替レートを期間ごとに掛ける
          const needsFx = mode === 'invest' && fxRates && s.currency && s.currency !== 'JPY';
          const rates = needsFx ? fxRates.get(s.currency) : null;
          if (needsFx && !rates) fxMissing.push(`${displayName(s)}（${s.currency}）`);
          // 開始時点のレートが無いとき（為替の休場日など）は、手元で最も早いレートで代用する
          let prevRate = rates ? rates.get([...rates.keys()].sort()[0]) : 1;

          let base = null;
          let prev = null;
          let filled = 0;

          timeline.forEach(date => {
            const raw = byDate.has(date) ? byDate.get(date) : prev;
            if (raw === null || raw === undefined) { row[date] = ''; return; }
            prev = raw;

            let adjusted = raw;
            if (rates) {
              if (rates.has(date)) prevRate = rates.get(date);
              adjusted = raw * prevRate;
            }
            if (base === null) base = adjusted;
            filled++;

            let value;
            if (mode === 'index') value = (adjusted / base) * 100;
            else if (mode === 'pct') value = (adjusted / base - 1) * 100;
            else if (mode === 'invest') value = amountYen * (adjusted / base);
            else value = adjusted;

            // 指数・騰落率は小数1桁、生の株価は2桁、金額は円単位。ここの桁数がそのまま動画の表示桁になる
            const digits = mode === 'price' ? 2 : mode === 'invest' ? 0 : 1;
            row[date] = value.toFixed(digits);
          });

          if (filled) rows.push(row);
        });

        if (!rows.length) throw new Error('指定した期間に十分なデータがある銘柄がありませんでした');
        return { columns, rows, timeline, skipped, label, fxMissing };
      }

      function formatYenAmount(yen) {
        return yen % 10000 === 0 ? `${(yen / 10000).toLocaleString('ja-JP')}万円` : `${yen.toLocaleString('ja-JP')}円`;
      }

      // 「もし5年前に…」の「5年前」部分。プリセット期間ならその年数、それ以外は開始年月
      function describeStart(firstPeriod) {
        const preset = els.rangePreset.value;
        if (/^\d+y$/.test(preset)) return `${parseInt(preset, 10)}年前`;
        const [y, m] = String(firstPeriod).split('-');
        return m ? `${y}年${parseInt(m, 10)}月` : `${y}年`;
      }

      function buildTitle(mode, series, timeline) {
        const names = series.slice(0, 3).map(s => displayName(s)).join(' / ');
        if (mode === 'invest') {
          const who = series.length === 1 ? `${displayName(series[0])}を` : '';
          return `もし${describeStart(timeline[0])}に${who}${formatYenAmount(getAmountYen())}買っていたら`;
        }
        const modeLabel = { index: '株価指数（開始＝100）', pct: '騰落率', price: '株価' }[mode];
        return `${names}${series.length > 3 ? ' ほか' : ''} ${modeLabel}`;
      }

      // 自動で入れたタイトルは次の取得で差し替える。手で書き換えたタイトルは残す
      let lastAutoTitle = '';
      function applyDisplaySettings(mode, series, timeline) {
        const prefix = document.getElementById('valuePrefix');
        const suffix = document.getElementById('valueSuffix');
        if (prefix) prefix.value = mode === 'invest' ? '￥' : '';
        if (suffix) suffix.value = mode === 'pct' ? '%' : '';
        // 小数桁は取得後に 0 桁へ戻している（本体の自動判定で上書きされるため）

        const titleInput = document.getElementById('titleInput');
        if (titleInput) {
          const current = titleInput.value.trim();
          if (!current || current === lastAutoTitle) {
            lastAutoTitle = buildTitle(mode, series, timeline);
            titleInput.value = lastAutoTitle;
          }
        }
      }

      // 為替レートを取得し、通貨ごとに「期間キー → レート」の表にする
      async function fetchFxRates(series, params, interval) {
        const currencies = [...new Set(series.map(s => s.currency).filter(c => c && c !== 'JPY'))];
        if (!currencies.length) return { rates: new Map(), errors: [] };

        const infos = currencies.map(currency => ({ currency, ...fxInfoFor(currency) }));
        const fxParams = new URLSearchParams(params);
        fxParams.set('symbols', infos.map(info => info.symbol).join(','));

        const res = await fetch(`${API_BASE}/chart?${fxParams.toString()}`);
        const data = await res.json().catch(() => ({}));
        const rates = new Map();
        const errors = [];
        infos.forEach(info => {
          const fx = (data.series || []).find(s => s.requested === info.symbol || s.symbol === info.symbol);
          if (!fx || !fx.points.length) { errors.push(info.currency); return; }
          const byPeriod = new Map();
          fx.points.forEach(p => byPeriod.set(periodKey(p.d, interval), p.c * info.factor));
          rates.set(info.currency, byPeriod);
        });
        return { rates, errors };
      }

      /* ---------- 実行 ---------- */

      async function runFetch() {
        if (!selected.length) { setStatus('銘柄を1つ以上選んでください。', true); return; }

        let params;
        try {
          params = buildChartParams();
        } catch (err) {
          setStatus(err.message, true);
          return;
        }

        els.fetchBtn.disabled = true;
        setStatus('株価を取得中…');

        try {
          const res = await fetch(`${API_BASE}/chart?${params.toString()}`);
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `取得に失敗しました (${res.status})`);

          const mode = getMode();
          const interval = params.get('interval');
          const useFx = mode === 'invest' && getRadio('stockFx') !== 'local';
          const useDividends = getRadio('stockDividend') !== 'without';

          let fxRates = null;
          let fxErrors = [];
          if (useFx) {
            setStatus('為替レートを取得中…');
            try {
              const fx = await fetchFxRates(data.series, params, interval);
              fxRates = fx.rates;
              fxErrors = fx.errors;
            } catch (err) {
              fxRates = new Map();
              fxErrors = ['為替レート'];
            }
          }

          const { columns, rows, timeline, skipped, fxMissing } = buildTable(data.series, mode, interval, {
            amountYen: getAmountYen(),
            useDividends: mode === 'invest' ? useDividends : true,
            fxRates
          });

          applyDisplaySettings(mode, data.series, timeline);

          // 描画時のエラー（キャンバスが狭いなど）は取得の失敗ではないので、分けて伝える
          let renderError = '';
          try {
            applyLoadedData(rows, columns, { preserveStyle: true });
            // 読み込み時に本体が小数桁数を自動判定して上書きするので、株価レースの初期値(0桁)に戻す
            const decimals = document.getElementById('decimalPlaces');
            if (decimals && decimals.value !== '0') {
              decimals.value = '0';
              refreshCurrentPreview({ reset: true });
            }
          } catch (err) {
            renderError = err.message;
          }

          const notes = [`${rows.length}銘柄 / ${timeline.length}期間（${timeline[0]} 〜 ${timeline[timeline.length - 1]}）を読み込みました。`];
          if (mode === 'invest') {
            const how = [
              useFx ? '円換算（為替込み）' : '現地通貨ベース（為替なし）',
              useDividends ? '配当再投資' : '値上がりのみ'
            ].join('・');
            notes.push(`${timeline[0]} に ${formatYenAmount(getAmountYen())} 購入した想定（${how}）。`);
            if (fxMissing.length) notes.push(`為替レートが取れず為替なしで計算: ${fxMissing.join('、')}`);
          }
          if (renderError) notes.push(`表示の調整が必要です: ${renderError}`);
          if (skipped.length) notes.push(`データが足りないため除外: ${skipped.join('、')}`);
          (data.errors || []).forEach(e => notes.push(`取得できず: ${e.symbol}（${e.message}）`));
          if (timeline.length > 400) notes.push('期間の点数が多いので、間隔を週足や月足にすると動画が見やすくなります。');
          setStatus(notes.join('\n'), Boolean(renderError) || skipped.length > 0 || (data.errors || []).length > 0 || fxMissing.length > 0);
        } catch (err) {
          setStatus(`取得に失敗しました: ${err.message}`, true);
        } finally {
          els.fetchBtn.disabled = false;
        }
      }

      function setStatus(message, isError = false) {
        els.status.textContent = message;
        els.status.classList.toggle('is-error', Boolean(isError));
      }

      /* ---------- イベント ---------- */

      els.searchBtn.addEventListener('click', runSearch);
      els.query.addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); runSearch(); }
      });

      els.results.addEventListener('click', event => {
        const item = event.target.closest('.stock-result');
        if (!item || item.classList.contains('is-added')) return;
        addSymbol(item.dataset.symbol, item.dataset.name);
      });

      els.selected.addEventListener('click', event => {
        const button = event.target.closest('button[data-remove]');
        if (button) removeSymbol(button.dataset.remove);
      });

      els.presets.addEventListener('change', () => {
        const value = els.presets.value;
        if (!value) return;
        let added = 0;
        value.split(',').forEach(symbol => { if (addSymbol(symbol, symbol)) added++; });
        els.presets.value = '';
        setStatus(added ? `${added}銘柄を追加しました。正式な銘柄名は取得時に入ります。` : '追加できる銘柄がありませんでした。');
      });

      els.rangePreset.addEventListener('change', () => {
        els.customRange.style.display = els.rangePreset.value === 'custom' ? 'flex' : 'none';
      });

      function syncModeUI() {
        const mode = getMode();
        els.modeHint.textContent = MODE_HINTS[mode] || '';
        if (els.investOptions) els.investOptions.hidden = mode !== 'invest';
      }
      els.modeInputs.forEach(input => input.addEventListener('change', syncModeUI));

      els.amountPresets.forEach(button => {
        button.addEventListener('click', () => {
          els.amount.value = button.dataset.amount;
          button.blur();
        });
      });

      els.fetchBtn.addEventListener('click', runFetch);

      // 日付指定の初期値は「5年前〜今日」にしておく
      const today = new Date();
      const fiveYearsAgo = new Date(today.getTime());
      fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
      els.to.value = today.toISOString().slice(0, 10);
      els.from.value = fiveYearsAgo.toISOString().slice(0, 10);

      /* ---------- 線グラフ／バーチャートの切替と、パネル状態の引き継ぎ ---------- */

      // 表のデータと見た目の設定は本体の引き継ぎ（registry.js）で渡る。
      // 株価パネルの選択（銘柄・期間・見せ方など）はここで同じタブの sessionStorage に預ける。
      const PANEL_STATE_KEY = 'stockRacePanelState';

      function savePanelState() {
        const state = {
          selected,
          rangePreset: els.rangePreset.value,
          from: els.from.value,
          to: els.to.value,
          interval: els.interval.value,
          mode: getMode(),
          amount: els.amount?.value,
          fx: getRadio('stockFx'),
          dividend: getRadio('stockDividend'),
          lastAutoTitle
        };
        try { sessionStorage.setItem(PANEL_STATE_KEY, JSON.stringify(state)); } catch (e) {}
      }

      function restorePanelState() {
        let state = null;
        try { state = JSON.parse(sessionStorage.getItem(PANEL_STATE_KEY) || 'null'); } catch (e) {}
        if (!state || typeof state !== 'object') return;
        if (Array.isArray(state.selected)) {
          selected = state.selected
            .filter(item => item && item.symbol)
            .slice(0, MAX_SYMBOLS)
            .map(item => ({ symbol: String(item.symbol), name: String(item.name || item.symbol) }));
        }
        const setValue = (el, value) => { if (el && value != null && value !== '') el.value = value; };
        setValue(els.rangePreset, state.rangePreset);
        setValue(els.from, state.from);
        setValue(els.to, state.to);
        setValue(els.interval, state.interval);
        setValue(els.amount, state.amount);
        const checkRadio = (name, value) => {
          if (!value) return;
          const input = document.querySelector(`input[name="${name}"][value="${CSS.escape(value)}"]`);
          if (input) input.checked = true;
        };
        checkRadio('stockMode', state.mode);
        checkRadio('stockFx', state.fx);
        checkRadio('stockDividend', state.dividend);
        if (typeof state.lastAutoTitle === 'string') lastAutoTitle = state.lastAutoTitle;
        els.customRange.style.display = els.rangePreset.value === 'custom' ? 'flex' : 'none';
      }

      const currentView = window.STOCK_RACE_VIEW || 'line';
      const viewButtons = [...document.querySelectorAll('[data-stock-view]')];
      viewButtons.forEach(button => {
        const isCurrent = button.dataset.stockView === currentView;
        button.classList.toggle('is-active', isCurrent);
        button.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
        button.addEventListener('click', () => {
          if (isCurrent) return;
          const target = (window.CHART_TOOLS || []).find(tool => tool.view === button.dataset.stockView);
          const switcher = document.getElementById('chartToolSwitcher');
          if (!target || !switcher) return;
          savePanelState();
          // 本体の切替処理（編集中データの引き継ぎ付き）にそのまま任せる
          switcher.value = target.id;
          switcher.dispatchEvent(new Event('change'));
        });
      });
      // 設定タブの「グラフの種類」から切り替えた場合や、リロード時にも残す
      document.getElementById('chartToolSwitcher')?.addEventListener('change', savePanelState);
      window.addEventListener('pagehide', savePanelState);

      restorePanelState();
      /* ---------- 見た目の補助（プリセットのチップ・期間のボタン・投資条件の要約） ---------- */

      // プリセット: セレクトの選択肢をそのままチップにする（セレクト自体は隠して使い続ける）
      const presetChips = document.getElementById('stockPresetChips');
      if (presetChips) {
        presetChips.innerHTML = '<span class="stock-preset-label">おすすめ：</span>' + [...els.presets.options]
          .filter(option => option.value)
          .map(option => `<button type="button" data-value="${escapeHtml(option.value)}">${escapeHtml(option.textContent)}</button>`)
          .join('');
        presetChips.addEventListener('click', event => {
          const button = event.target.closest('button[data-value]');
          if (!button) return;
          els.presets.value = button.dataset.value;
          els.presets.dispatchEvent(new Event('change'));
        });
      }

      // 期間: セレクトの選択肢をボタンにする
      const RANGE_LABELS = { '1y': '1年', '3y': '3年', '5y': '5年', '10y': '10年', max: '全期間', custom: '指定' };
      const rangeSeg = document.getElementById('stockRangeSeg');
      function syncRangeSeg() {
        if (!rangeSeg) return;
        rangeSeg.querySelectorAll('button').forEach(button => {
          const active = button.dataset.value === els.rangePreset.value;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
      }
      if (rangeSeg) {
        rangeSeg.innerHTML = [...els.rangePreset.options]
          .map(option => `<button type="button" data-value="${escapeHtml(option.value)}">${escapeHtml(RANGE_LABELS[option.value] || option.textContent)}</button>`)
          .join('');
        rangeSeg.addEventListener('click', event => {
          const button = event.target.closest('button[data-value]');
          if (!button) return;
          els.rangePreset.value = button.dataset.value;
          els.rangePreset.dispatchEvent(new Event('change'));
          syncRangeSeg();
        });
        els.rangePreset.addEventListener('change', syncRangeSeg);
      }

      // もし買っていたら: 為替・配当の今の選択を1行で見せる（変更は開いて行う）
      const investSummary = document.getElementById('stockInvestSummary');
      function syncInvestSummary() {
        if (!investSummary) return;
        const fx = getRadio('stockFx') === 'local' ? '現地通貨のまま' : '円換算';
        const dividend = getRadio('stockDividend') === 'without' ? '配当なし' : '配当込み';
        investSummary.textContent = `${fx}・${dividend}`;
      }
      document.querySelectorAll('input[name="stockFx"], input[name="stockDividend"]').forEach(input => input.addEventListener('change', syncInvestSummary));

      syncModeUI();
      renderSelected();
      syncRangeSeg();
      syncInvestSummary();
    })();
