
    /* =========================================================================
     * 株価レース専用のUI（stock-race/_inject/stock-ui.js）
     *
     * 汎用ツールの画面の上に「操作パネル」をかぶせる。
     *   - 作成手順（株価パネル）／見た目の設定／詳細設定 の3画面を左パネルに切り替えて出す
     *   - 見た目の設定のボタン・スライダーは、裏にある汎用ツールの設定（同じID）を動かすだけ
     *   - 詳細設定には、汎用ツールの設定のかたまりをそのまま移して並べ直す
     *     （汎用ツールに新しい設定のかたまりが増えたら、自動で詳細設定の末尾に出る）
     *
     * 汎用ツールの要素は H（両ビュー共通）/ HL（線グラフだけ）/ HB（バーだけ）
     * で参照する（例: H("titleInput")）。patch.mjs が生成時にこの3つを読み取り、IDが汎用ツールに無ければエラーで止める。
     * ========================================================================= */
    (function initStockUi() {
      const VIEW = window.STOCK_RACE_VIEW || 'line';
      const settingsTab = document.getElementById('settingsTab');
      const stockPanel = document.querySelector('.stock-panel');
      if (!settingsTab || !stockPanel) return;

      const byId = id => document.getElementById(id);
      const H = byId;                                  // 両ビュー共通
      const HL = id => (VIEW === 'line' ? byId(id) : null); // 線グラフだけ
      const HB = id => (VIEW === 'bar' ? byId(id) : null);  // バーチャートだけ
      const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

      document.body.classList.add('stock-ui');

      /* ---------- 汎用ツールの設定を動かす ---------- */

      function setHost(el, value) {
        if (!el) return;
        if (el.type === 'checkbox') el.checked = Boolean(value);
        else el.value = String(value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const hostValue = el => (el ? (el.type === 'checkbox' ? el.checked : el.value) : undefined);

      // 「金額」は ￥ 表示のとき（もし買っていたら）だけ。それ以外は「値」
      const valueWord = () => (String(hostValue(H('valuePrefix')) || '').includes('￥') ? '金額' : '値');

      /* ---------- 見た目の設定の部品 ---------- */
      // 各部品は { html(), sync(root) } を返す。sync は汎用ツールの今の値に表示を合わせる

      let uid = 0;
      const nextId = () => `stockUi${++uid}`;

      function segment({ label, el, options, columns }) {
        const id = nextId();
        return {
          html: () => `
            <div class="sui-row" data-sui="${id}">
              <span class="sui-label">${esc(typeof label === 'function' ? label() : label)}</span>
              <div class="sui-seg" role="group" aria-label="${esc(typeof label === 'function' ? label() : label)}" style="grid-template-columns:repeat(${columns || options.length},minmax(0,1fr))">
                ${options.map((o, i) => `<button type="button" data-i="${i}">${esc(o.label)}</button>`).join('')}
              </div>
            </div>`,
          bind(root) {
            const row = root.querySelector(`[data-sui="${id}"]`);
            row.querySelectorAll('button').forEach(button => {
              button.addEventListener('click', () => {
                const o = options[Number(button.dataset.i)];
                if (o.apply) o.apply(); else setHost(el(), o.value);
                syncAll();
              });
            });
          },
          sync(root) {
            const row = root.querySelector(`[data-sui="${id}"]`);
            if (!row) return;
            const current = el ? hostValue(el()) : undefined;
            row.querySelectorAll('button').forEach(button => {
              const o = options[Number(button.dataset.i)];
              const active = o.isActive ? o.isActive() : String(current) === String(o.value);
              button.classList.toggle('is-active', active);
              button.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            const labelEl = row.querySelector('.sui-label');
            if (typeof label === 'function') labelEl.textContent = label();
          }
        };
      }

      function range({ label, el, min, max, step = 1, unit = '' }) {
        const id = nextId();
        return {
          html: () => `
            <div class="sui-row" data-sui="${id}">
              <span class="sui-label">${esc(label)}</span>
              <div class="sui-range">
                <input type="range" min="${min}" max="${max}" step="${step}" aria-label="${esc(label)}">
                <span class="sui-range-value"></span>
              </div>
            </div>`,
          bind(root) {
            const row = root.querySelector(`[data-sui="${id}"]`);
            const input = row.querySelector('input');
            input.addEventListener('input', () => {
              setHost(el(), input.value);
              row.querySelector('.sui-range-value').textContent = `${input.value}${unit}`;
            });
          },
          sync(root) {
            const row = root.querySelector(`[data-sui="${id}"]`);
            if (!row) return;
            const value = hostValue(el());
            row.querySelector('input').value = value;
            row.querySelector('.sui-range-value').textContent = `${value}${unit}`;
          }
        };
      }

      function check({ label, el }) {
        const id = nextId();
        return {
          html: () => `
            <label class="sui-check" data-sui="${id}">
              <input type="checkbox"><span></span>
            </label>`,
          bind(root) {
            const row = root.querySelector(`[data-sui="${id}"]`);
            row.querySelector('input').addEventListener('change', event => {
              setHost(el(), event.target.checked);
              syncAll();
            });
          },
          sync(root) {
            const row = root.querySelector(`[data-sui="${id}"]`);
            if (!row) return;
            row.querySelector('input').checked = Boolean(hostValue(el()));
            row.querySelector('span').textContent = typeof label === 'function' ? label() : label;
          }
        };
      }

      function text({ label, el, placeholder = '' }) {
        const id = nextId();
        return {
          html: () => `
            <label class="sui-text" data-sui="${id}">
              <span class="sui-label">${esc(label)}</span>
              <input type="text" placeholder="${esc(placeholder)}">
            </label>`,
          bind(root) {
            const input = root.querySelector(`[data-sui="${id}"] input`);
            input.addEventListener('input', () => setHost(el(), input.value));
          },
          sync(root) {
            const input = root.querySelector(`[data-sui="${id}"] input`);
            if (input && document.activeElement !== input) input.value = hostValue(el()) ?? '';
          }
        };
      }

      function palette() {
        const id = nextId();
        const names = { standard: 'スタンダード', vivid: 'ビビッド', dark: 'ダーク', pastel: 'パステル', earth: 'アース', ocean: 'オーシャン', sunset: 'サンセット', mono: 'モノトーン' };
        const keys = Object.keys(names).filter(key => COLOR_PALETTES[key]);
        return {
          html: () => `
            <div class="sui-palettes" data-sui="${id}">
              ${keys.map(key => `
                <button type="button" data-key="${key}">
                  <span class="sui-swatches">${COLOR_PALETTES[key].slice(0, 6).map(c => `<i style="background:${c}"></i>`).join('')}</span>
                  <span>${names[key]}</span>
                </button>`).join('')}
            </div>`,
          bind(root) {
            root.querySelectorAll(`[data-sui="${id}"] button`).forEach(button => {
              button.addEventListener('click', () => {
                setHost(H('barColorMode'), 'pattern');
                setHost(H('barColorPalette'), button.dataset.key);
                syncAll();
              });
            });
          },
          sync(root) {
            const mode = hostValue(H('barColorMode'));
            const current = hostValue(H('barColorPalette'));
            root.querySelectorAll(`[data-sui="${id}"] button`).forEach(button => {
              const active = mode === 'pattern' && button.dataset.key === current;
              button.classList.toggle('is-active', active);
              button.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
          }
        };
      }

      // 部品をまとめて1つのかたまりにする。visible() が false なら隠す
      function section(title, parts, { visible } = {}) {
        const id = nextId();
        return {
          html: () => `<section class="sui-section" data-sui="${id}"><h3>${esc(title)}</h3>${parts.map(p => p.html()).join('')}</section>`,
          bind(root) { parts.forEach(p => p.bind && p.bind(root)); },
          sync(root) {
            const el = root.querySelector(`[data-sui="${id}"]`);
            if (el && visible) el.hidden = !visible();
            parts.forEach(p => p.sync && p.sync(root));
          }
        };
      }
      // かたまりの中で、条件付きで出す部品
      function when(cond, part) {
        const id = nextId();
        return {
          html: () => `<div data-sui-when="${id}">${part.html()}</div>`,
          bind: root => part.bind && part.bind(root),
          sync(root) {
            const el = root.querySelector(`[data-sui-when="${id}"]`);
            if (el) el.hidden = !cond();
            part.sync && part.sync(root);
          }
        };
      }

      /* ---------- 見た目の設定の中身 ---------- */

      const isLegendUsed = () => ['legend', 'both'].includes(hostValue(HL('seriesLabelMode')))
        || ['legend', 'both'].includes(hostValue(HL('valueLabelMode')));

      const titleAndSource = section('タイトル・出典', [
        text({ label: 'タイトル（取得時に自動で入ります）', el: () => H('titleInput') }),
        text({ label: '出典', el: () => H('sourceInput'), placeholder: '例：出典：Yahoo!ファイナンス' }),
        segment({
          label: '文字サイズ', el: () => H('titleSize'),
          options: [{ label: '小', value: '2' }, { label: '中', value: '2.5' }, { label: '大', value: '3.2' }]
        })
      ]);

      const colors = section('配色', [
        palette(),
        segment({
          label: '背景',
          options: [
            {
              label: '白',
              apply: () => { setHost(H('enableBackgroundImage'), false); setHost(H('enableBackgroundColor'), true); setHost(H('layoutBackgroundColor'), '#ffffff'); setHost(H('layoutTextColor'), '#222222'); },
              isActive: () => !hostValue(H('enableBackgroundImage')) && String(hostValue(H('layoutBackgroundColor'))).toLowerCase() === '#ffffff'
            },
            {
              label: '黒',
              apply: () => { setHost(H('enableBackgroundImage'), false); setHost(H('enableBackgroundColor'), true); setHost(H('layoutBackgroundColor'), '#111111'); setHost(H('layoutTextColor'), '#f5f5f5'); },
              isActive: () => !hostValue(H('enableBackgroundImage')) && String(hostValue(H('layoutBackgroundColor'))).toLowerCase() === '#111111'
            },
            {
              label: '画像',
              apply: () => { H('backgroundImageFile')?.click(); },
              isActive: () => Boolean(hostValue(H('enableBackgroundImage')))
            }
          ]
        })
      ]);

      // 再生中の年月の位置。X/Y は汎用ツールの「位置 X / Y (%)」
      const timePositions = [
        { label: '左上', x: 5, y: 12 },
        { label: '右下', x: 95, y: 95 },
        { label: '中央', x: 50, y: 50 }
      ];
      const dateDisplay = section('日付の表示', [
        check({ label: '再生中の年月を大きく表示する', el: () => H('showTimeCounter') }),
        when(() => hostValue(H('showTimeCounter')), segment({
          label: '位置',
          options: timePositions.map(p => ({
            label: p.label,
            apply: () => { setHost(H('timeCounterX'), p.x); setHost(H('timeCounterY'), p.y); },
            isActive: () => Number(hostValue(H('timeCounterX'))) === p.x && Number(hostValue(H('timeCounterY'))) === p.y
          }))
        }))
      ]);

      const labelModes = [
        { label: '線の先', value: 'label' }, { label: '凡例', value: 'legend' },
        { label: '両方', value: 'both' }, { label: 'なし', value: 'none' }
      ];

      const lookSections = VIEW === 'line' ? [
        titleAndSource,
        section('銘柄名と金額', [
          segment({ label: '銘柄名', el: () => HL('seriesLabelMode'), options: labelModes }),
          segment({ label: () => valueWord(), el: () => HL('valueLabelMode'), options: labelModes }),
          when(isLegendUsed, segment({
            label: '凡例の位置', el: () => HL('legendPosition'),
            options: [{ label: 'グラフの上', value: 'top' }, { label: 'グラフの下', value: 'bottom' }]
          })),
          when(isLegendUsed, range({ label: '凡例の文字', el: () => HL('legendFontSize'), min: 10, max: 40, unit: 'px' })),
          when(() => ['label', 'both'].includes(hostValue(HL('seriesLabelMode'))) || ['label', 'both'].includes(hostValue(HL('valueLabelMode'))),
            range({ label: '線の先の文字', el: () => H('labelFontSize'), min: 10, max: 40, unit: 'px' })),
          check({ label: () => `${valueWord()}を線と同じ色にする`, el: () => HL('labelUseLineColor') })
        ]),
        colors,
        section('線', [
          range({ label: '太さ', el: () => HL('lineWidth'), min: 1, max: 16, step: 0.5, unit: 'px' }),
          segment({ label: '形', el: () => HL('lineCurve'), options: [{ label: 'カクカク', value: 'straight' }, { label: 'なめらか', value: 'curved' }] }),
          check({ label: '線の下に淡い帯を付ける', el: () => HL('lineGlow') })
        ])
        // 「日付の表示」（時系列カウンター）は汎用の線グラフレースでも使っていないので出さない
      ] : [
        titleAndSource,
        section('ランキングの見せ方', [
          segment({
            label: '並べ方', el: () => HB('chartStyle'),
            options: [{ label: '値の大きさ', value: 'score' }, { label: '順位だけ', value: 'ranking' }]
          }),
          range({ label: '表示本数', el: () => H('topN'), min: 3, max: 12, unit: '本' }),
          segment({ label: '並び順', el: () => H('sortMode'), options: [{ label: '大きい順', value: 'desc' }, { label: '小さい順', value: 'asc' }] }),
          range({ label: 'バーの間隔', el: () => H('barSpacing'), min: 0, max: 80, unit: '%' })
        ]),
        section('銘柄名と金額', [
          check({ label: 'バーの横に銘柄名を出す', el: () => H('showNameLabels') }),
          check({ label: () => `バーの先に${valueWord()}を出す`, el: () => H('showValueLabels') }),
          range({ label: '文字サイズ', el: () => H('labelFontSize'), min: 10, max: 40, unit: 'px' })
        ]),
        colors,
        section('ロゴ・アイコン', [
          segment({ label: '形', el: () => H('imageShape'), options: [{ label: '四角', value: 'rectangle' }, { label: '丸', value: 'circle' }] })
        ]),
        dateDisplay
      ];

      /* ---------- 左パネルの組み立て ---------- */

      const toggle = stockPanel.querySelector('.stock-view-toggle');
      const shell = document.createElement('div');
      shell.className = 'sui-shell';
      shell.innerHTML = `
        <div class="sui-top">
          <div class="sui-brand">
            <span class="sui-logo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 17 9 11 13 15 21 7"></polyline><polyline points="15 7 21 7 21 13"></polyline></svg></span>
            <span class="sui-brand-name">株価レース<small>GraphRace Studio</small></span>
          </div>
        </div>
        <div class="sui-view" data-view="steps"></div>
        <div class="sui-view" data-view="look" hidden>
          <div class="sui-subhead"><button type="button" class="sui-back" data-go="steps" aria-label="作成手順に戻る"></button><span>見た目の設定</span><em>${VIEW === 'line' ? '線グラフ' : 'バーチャート'}</em></div>
          <div class="sui-look"></div>
          <button type="button" class="sui-nav" data-go="detail">詳細設定へ<span>フォント・軸・数値・再生速度</span></button>
        </div>
        <div class="sui-view" data-view="detail" hidden>
          <div class="sui-subhead"><button type="button" class="sui-back" data-go="look" aria-label="見た目の設定に戻る"></button><span>詳細設定</span></div>
          <div class="sui-detail"></div>
          <div class="sui-data-card">
            <strong>データの確認・編集</strong>
            <span>取得した株価の表を開いて、銘柄名の書き換えや画像（ロゴ）の追加、保存・バックアップができます。</span>
            <button type="button" class="sui-open-data">表を開く</button>
          </div>
        </div>`;
      if (toggle) shell.querySelector('.sui-top').appendChild(toggle);

      const stepsView = shell.querySelector('[data-view="steps"]');
      stepsView.appendChild(stockPanel);
      const stepsNav = document.createElement('div');
      stepsNav.className = 'sui-steps-nav';
      stepsNav.innerHTML = `
        <button type="button" class="sui-nav" data-go="look">見た目の設定<span>${VIEW === 'line' ? '縦横比・色・銘柄名・線' : '縦横比・色・銘柄名・本数'}</span></button>
        <button type="button" class="sui-nav" data-go="detail">詳細設定<span>軸・数値・再生速度・表データ</span></button>`;
      stepsView.appendChild(stepsNav);

      const lookRoot = shell.querySelector('.sui-look');
      lookRoot.innerHTML = lookSections.map(s => s.html()).join('');
      lookSections.forEach(s => s.bind(lookRoot));

      // 詳細設定: 汎用ツールの設定のかたまりを、見出しを言い換えて並べ直す
      const DETAIL_ORDER = [
        ['キャンバスサイズ', '動画サイズ'],
        ['レイアウト', '文字と背景'],
        ['数値フォーマット', '数値の表示'],
        ['軸・目盛り設定', '軸と目盛り'],
        ['X軸・目盛り設定', '軸と目盛り'],
        ['再生速度', '再生'],
        ['ラベル', 'タイトル・銘柄名の細かい設定'],
        ['ラインの設定', '線の細かい設定'],
        ['バーの設定', 'バーの細かい設定'],
        ['時系列表示', '日付の表示（細かい設定）'],
        ['画像', '画像（ロゴ）'],
        ['グラフの色', '銘柄ごとの色']
      ];
      const HIDDEN_SECTIONS = ['グラフ', 'カテゴリ'];   // 株価レースでは使わない（グラフの種類は上の切替で選ぶ）
      const detailRoot = shell.querySelector('.sui-detail');
      const sectionTitle = sec => (sec.querySelector(':scope > .accordion-toggle .accordion-title')?.textContent
        || sec.querySelector(':scope > label')?.textContent || '').trim();
      const hostSections = [...settingsTab.querySelectorAll(':scope > .input-group')];
      const placed = new Set();
      DETAIL_ORDER.forEach(([from, to]) => {
        hostSections.forEach(sec => {
          const title = sectionTitle(sec);
          if (placed.has(sec) || !(title === from || title.startsWith(`${from} `) || title.startsWith(`${from}(`) || title.startsWith(`${from}（`))) return;
          const titleEl = sec.querySelector(':scope > .accordion-toggle .accordion-title');
          if (titleEl) titleEl.textContent = to;
          detailRoot.appendChild(sec);
          placed.add(sec);
        });
      });
      hostSections.forEach(sec => {
        if (placed.has(sec)) return;
        if (HIDDEN_SECTIONS.includes(sectionTitle(sec))) { sec.classList.add('sui-hidden-section'); return; }
        detailRoot.appendChild(sec);   // 汎用ツールに新しく増えたかたまりは、そのまま末尾に出す
      });

      settingsTab.prepend(shell);

      // 表（汎用ツールのデータタブ）へ行き来する
      const dataTab = byId('dataTab');
      if (dataTab) {
        const back = document.createElement('div');
        back.className = 'sui-subhead sui-data-head';
        back.innerHTML = '<button type="button" class="sui-back" aria-label="詳細設定に戻る"></button><span>データの確認・編集</span>';
        back.querySelector('button').addEventListener('click', () => switchPanelTab('settingsTab'));
        dataTab.prepend(back);
      }
      shell.querySelector('.sui-open-data').addEventListener('click', () => switchPanelTab('dataTab'));

      /* ---------- 画面の切り替え ---------- */

      function showView(name) {
        shell.querySelectorAll('.sui-view').forEach(view => { view.hidden = view.dataset.view !== name; });
        settingsTab.dataset.suiView = name;
        if (name === 'look') syncAll();
        const panel = document.querySelector('.control-panel');
        if (panel) panel.scrollTop = 0;
      }
      shell.addEventListener('click', event => {
        const go = event.target.closest('[data-go]');
        if (go) showView(go.dataset.go);
      });

      function syncAll() {
        lookSections.forEach(s => s.sync(lookRoot));
        syncTopBar();
      }
      // 汎用ツール側で値が変わったとき（復元・読み込み・詳細設定での変更）にも表示を合わせる
      let syncQueued = false;
      const queueSync = () => {
        if (syncQueued) return;
        syncQueued = true;
        requestAnimationFrame(() => { syncQueued = false; syncAll(); });
      };
      document.addEventListener('change', queueSync);
      document.addEventListener('input', event => { if (!lookRoot.contains(event.target)) queueSync(); });

      /* ---------- プレビュー上部のバー（縦横比・保存） ---------- */

      const previewArea = document.querySelector('.preview-area');
      const topBar = document.createElement('div');
      topBar.className = 'sui-preview-bar';
      const ratios = [
        { label: '9:16 縦', value: '9:16', hint: 'ショート・リール向け' },
        { label: '3:4', value: '3:4', hint: 'Instagram投稿（縦長）向け' },
        { label: '1:1', value: '1:1', hint: '正方形' },
        { label: '4:3', value: '4:3', hint: 'スライド・ブログ向け' },
        { label: '16:9 横', value: '16:9', hint: 'YouTube・横長向け' }
      ];
      topBar.innerHTML = `
        <div class="sui-ratio">
          <div class="sui-seg" role="group" aria-label="縦横比" style="grid-template-columns:repeat(${ratios.length},minmax(0,1fr))">
            ${ratios.map((r, i) => `<button type="button" data-i="${i}">${r.label}</button>`).join('')}
          </div>
          <span class="sui-ratio-hint"></span>
        </div>
        <button type="button" class="sui-save">保存</button>`;
      topBar.querySelectorAll('.sui-ratio button').forEach(button => {
        button.addEventListener('click', () => {
          setHost(H('aspectRatioPreset'), ratios[Number(button.dataset.i)].value);
          syncAll();
        });
      });
      topBar.querySelector('.sui-save').addEventListener('click', () => H('saveProjectBtn')?.click());
      if (previewArea) previewArea.prepend(topBar);

      function syncTopBar() {
        const current = hostValue(H('aspectRatioPreset'));
        let hint = 'カスタムサイズ';
        topBar.querySelectorAll('.sui-ratio button').forEach(button => {
          const r = ratios[Number(button.dataset.i)];
          const active = r.value === current;
          if (active) hint = r.hint;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        topBar.querySelector('.sui-ratio-hint').textContent = hint;
        const save = topBar.querySelector('.sui-save');
        save.disabled = Boolean(H('saveProjectBtn')?.disabled);
      }
      // 保存ボタンの有効／無効は汎用ツール側で切り替わるので見張っておく
      const saveBtn = H('saveProjectBtn');
      if (saveBtn) new MutationObserver(syncTopBar).observe(saveBtn, { attributes: true, attributeFilter: ['disabled'] });

      showView('steps');
      syncAll();
    })();
