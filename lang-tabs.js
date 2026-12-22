/*
 * GORDIX Studio — 共用語系切換分頁 (EN / 中文 / 日本語)
 * Shared language tabs. Each page calls:
 *   GordixLang.mount(containerEl, currentLang, onChange)
 * onChange(lang) is invoked when the user picks a language.
 */
(function () {
    var LANGS = [
        { code: 'en', label: 'EN', title: 'English' },
        { code: 'zh', label: '中文', title: '繁體中文' },
        { code: 'ja', label: '日本語', title: '日本語' }
    ];
    var HTML_LANG = { en: 'en', zh: 'zh-TW', ja: 'ja' };
    var mounted = [];

    function isValid(l) { return l === 'en' || l === 'zh' || l === 'ja'; }

    // 初始語系：已儲存 → 瀏覽器語系 → 日本語
    function initial() {
        var saved = null;
        try { saved = localStorage.getItem('gordix-lang'); } catch (e) {}
        if (isValid(saved)) return saved;
        var nav = (navigator.languages && navigator.languages[0]) || navigator.language || '';
        nav = nav.toLowerCase();
        var l = nav.indexOf('ja') === 0 ? 'ja' : nav.indexOf('zh') === 0 ? 'zh' : nav.indexOf('en') === 0 ? 'en' : 'ja';
        try { localStorage.setItem('gordix-lang', l); } catch (e) {}
        return l;
    }

    function paint(lang) {
        document.documentElement.lang = HTML_LANG[lang] || lang;
        mounted.forEach(function (m) {
            m.buttons.forEach(function (b) {
                var on = b.getAttribute('data-lang') === lang;
                b.setAttribute('aria-selected', on ? 'true' : 'false');
                b.tabIndex = on ? 0 : -1;
                b.className = 'gx-lang-btn' + (on ? ' gx-lang-on' : '');
            });
        });
    }

    function injectStyle() {
        if (document.getElementById('gx-lang-style')) return;
        var s = document.createElement('style');
        s.id = 'gx-lang-style';
        s.textContent =
            '.gx-lang-tabs{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:8px;' +
            'background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.20);flex-shrink:0}' +
            '.gx-lang-btn{font:700 11px/1 system-ui,-apple-system,"Segoe UI","Hiragino Sans","Noto Sans JP","Noto Sans TC",sans-serif;' +
            'padding:6px 8px;border-radius:6px;color:rgba(255,255,255,.80);background:transparent;border:0;cursor:pointer;' +
            'white-space:nowrap;transition:background-color .15s,color .15s}' +
            '.gx-lang-btn:hover{background:rgba(255,255,255,.16);color:#fff}' +
            '.gx-lang-btn:focus-visible{outline:2px solid #fb923c;outline-offset:1px}' +
            '.gx-lang-on,.gx-lang-on:hover{background:#fff;color:#0f172a}' +
            '@media (max-width:480px){.gx-lang-tabs{gap:0;padding:1px}.gx-lang-btn{padding:5px 3px;font-size:10px;letter-spacing:-.02em}}@media (max-width:400px){.gx-lang-btn{padding:5px 2px}}';
        document.head.appendChild(s);
    }

    function mount(container, current, onChange) {
        if (!container) return;
        injectStyle();
        container.innerHTML = '';
        container.className = 'gx-lang-tabs';
        container.setAttribute('role', 'tablist');
        container.setAttribute('aria-label', 'Language / 語言 / 言語');
        var buttons = LANGS.map(function (L) {
            var b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.setAttribute('data-lang', L.code);
            b.setAttribute('lang', HTML_LANG[L.code]);
            b.title = L.title;
            b.textContent = L.label;
            b.addEventListener('click', function () {
                try { localStorage.setItem('gordix-lang', L.code); } catch (e) {}
                paint(L.code);
                onChange(L.code);
            });
            container.appendChild(b);
            return b;
        });
        // 左右方向鍵切換
        container.addEventListener('keydown', function (e) {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            var i = buttons.indexOf(document.activeElement);
            if (i < 0) return;
            var n = buttons[(i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
            n.focus(); n.click();
        });
        GordixUnits.mount(container);
        mounted.push({ buttons: buttons });
        paint(current);
    }

    window.GordixLang = { initial: initial, mount: mount, paint: paint, isValid: isValid };
})();

// All geometry, machining settings and files stay in mm and mm/min.
// Only these UI fields cross the unit boundary. Angles, ratios and pixels never do.
window.GordixUnits = (() => {
    const key = 'gordix-studio1-display-unit';
    const dimensions = new Set((
        'target-width resize-w resize-h resolution job-f tab-w tab-h mill-d mill-depth mill-step path-overlap ' +
        'segment-length fill-spacing pen-diameter feed-rate offsetX offsetY resInput origThickInput targetThickInput ' +
        'targetFeedrateInput targetZFeedrateInput retractHeightInput tabWidthInput tabHeightInput imgWidthInput ' +
        'valN valS valE valW valD calc-diameter'
    ).split(' '));
    const cache = new WeakMap();
    const limits = new WeakMap();
    let imperial = false;
    const inch = mm => String(+(Number(mm) / 25.4).toFixed(6));
    const field = ref => typeof ref === 'string' ? document.getElementById(ref) : ref;

    function parseInches(value) {
        const text = value.trim().replace(/(?:in|″|")$/i, '').trim();
        const f = text.match(/^([+-]?)(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
        if (f) return +f[4] ? (f[1] === '-' ? -1 : 1) * (Number(f[2] || 0) + f[3] / f[4]) : NaN;
        return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
    }

    function read(ref) {
        const el = field(ref);
        if (!el || !el.value.trim()) return NaN;
        const saved = cache.get(el);
        if (saved && saved.text === el.value) return saved.mm;
        if (!imperial || !dimensions.has(el.id)) return Number(el.value);
        return Math.round(parseInches(el.value) * 25.4 * 1e9) / 1e9;
    }

    function write(ref, value) {
        const el = field(ref);
        if (!dimensions.has(el.id)) { el.value = value; return; }
        const mm = value === '' ? NaN : Number(value);
        el.value = Number.isFinite(mm) ? (imperial ? inch(mm) : String(value)) : '';
        cache.set(el, {text:el.value, mm});
    }

    function limit(ref, name, mm) {
        const el = field(ref);
        if (!limits.has(el)) limits.set(el, {});
        limits.get(el)[name] = mm;
        if (mm == null) el.removeAttribute(name);
        else el.setAttribute(name, imperial && mm !== 'any' ? String(mm / 25.4) : String(mm));
    }

    const originals = new WeakMap();
    function renderText(node, kind) {
        const saved = originals.get(node);
        const source = saved && node.data === saved.display ? saved.source : node.data;
        let display = source;
        if (imperial) {
            if (kind === 'numbers') {
                display = source.replace(/-?\d+(?:\.\d+)?/g, inch);
            } else if (kind === 'feed') {
                display = source.replace(/\s*\((F|mm\/min)\)/,'') + ' (in/min)';
            } else {
                display = source.replace(/(-?\d+(?:\.\d+)?)(\s*[x×~～–]\s*-?\d+(?:\.\d+)?)?\s*mm/g,
                    (_, first, tail) => inch(first) + (tail || '').replace(/-?\d+(?:\.\d+)?/g, inch) + ' in')
                    .replace(/\bmm\b/g, 'in');
                if (kind === 'help') display = display.replace(/\b0\.1\b/g,inch(0.1));
                if (kind === 'length' && !/\bin\b/.test(display)) display += ' (in)';
            }
        }
        if (node.data !== display) node.data = display;
        originals.set(node,{source,display});
    }
    function renderLabels() {
        const labels = 'label,[data-i18n],#segment-val-text,#offset-preview,#coord-range,#pen-diameter + span,' +
            '#depth-limit-hint,#stepover-limit-hint,#ui-range-label,#tabHint,#tabWarning div,#tab-warning div,#laser-table-body td:first-child,.dimension-badge,#calc-diameter-val,#out-doc';
        const numeric = '#boundsTable td,#out-feed,#laser-table-body td:nth-child(3),' +
            '#gx-machining-table tbody td:nth-child(4),#gx-machining-table tbody td:nth-child(5)';
        for (const el of document.querySelectorAll(labels + ',' + numeric)) {
            const kind = el.matches(numeric) ? 'numbers' :
                el.id === 'resolution-help' ? 'help' :
                el.matches('[data-i18n="groupSize"],[data-i18n="resolution"],[data-i18n="totalDepth"],[data-i18n="stepDown"],[data-i18n="toolDia"]') ? 'length' :
                el.matches('[data-i18n="feedRate"],[data-i18n="th-feed"],[data-i18n="out-feed-title"],#i18n-label-feed') ? 'feed' : 'label';
            for (const node of el.childNodes) if (node.nodeType === 3 && node.data.trim()) renderText(node,kind);
        }
    }

    function mount(container) {
        const selector = document.createElement('select');
        selector.id = 'gx-units';
        selector.setAttribute('aria-label','單位 / Units / 単位');
        selector.add(new Option('mm','mm'));
        selector.add(new Option('in','in'));
        selector.style.cssText = 'width:auto;min-width:0;padding:4px;border-radius:6px;background:#fff;color:#0f172a;font:700 12px system-ui;cursor:pointer';
        container.appendChild(selector);
        const fields = Array.from(dimensions,field).filter(Boolean);
        for (const el of fields) {
            const attrs = {};
            for (const name of ['min','max','step']) if (el.hasAttribute(name)) attrs[name] = el.getAttribute(name);
            limits.set(el,attrs);
            // Allow intermediate text such as "1 /" without applying a partial cut depth.
            el.addEventListener('input', event => {
                if (!imperial || el.type === 'range') return;
                const value = read(el);
                const {min,max} = limits.get(el);
                if (!Number.isFinite(value) || (min != null && value < min) || (max != null && value > max)) {
                    event.stopImmediatePropagation();
                }
            }, true);
            el.addEventListener('blur', () => {
                if (!imperial || el.type === 'range' || el.readOnly) return;
                const mm = read(el);
                if (el.value === cache.get(el)?.text) return;
                const {min,max} = limits.get(el);
                if (!Number.isFinite(mm)) {
                    write(el,cache.get(el)?.mm);
                    el.setCustomValidity(({en:'Invalid inches. Enter 0.25 or 1/4.',ja:'インチ値を 0.25 または 1/4 の形式で入力してください。'})[document.documentElement.lang] || '英吋格式錯誤，請輸入 0.25 或 1/4。');
                    el.reportValidity();
                    el.setCustomValidity('');
                } else {
                    const clamped = Math.max(min ?? -Infinity,Math.min(max ?? Infinity,mm));
                    write(el,clamped);
                    if (clamped === mm) return;
                }
                el.dispatchEvent(new Event('input',{bubbles:true}));
            }, true);
        }
        function apply(unit) {
            const values = fields.map(read);
            imperial = unit === 'in';
            selector.value = imperial ? 'in' : 'mm';
            fields.forEach((el,i) => {
                if (el.type !== 'range') {
                    el.type = imperial ? 'text' : 'number';
                    el.inputMode = 'decimal';
                    el.classList.toggle('gx-inch-input',imperial);
                }
                for (const [name,value] of Object.entries(limits.get(el))) limit(el,name,value);
                write(el,values[i]);
            });
            renderLabels();
            window.dispatchEvent(new Event('gordix-units'));
        }
        selector.onchange = () => {
            apply(selector.value);
            try { localStorage.setItem(key,selector.value); } catch {}
        };
        function restore() {
            let unit = 'mm';
            try { unit = localStorage.getItem(key) || (localStorage.getItem('gordix-show-inches') === '1' ? 'in' : 'mm'); } catch {}
            if (selector.value !== unit || imperial !== (unit === 'in')) apply(unit);
        }
        restore();
        window.addEventListener('pageshow',restore);
        window.addEventListener('storage', e => { if (e.key === key) restore(); });
        // Only observe rendered text. Do not alter numeric inputs or serialized files here.
        new MutationObserver(records => {
            if (!imperial) return;
            if (records.some(r => r.target.namespaceURI !== 'http://www.w3.org/2000/svg')) renderLabels();
        }).observe(document.body,{subtree:true,childList:true,characterData:true});
    }
    return {mount, read, write, limit, inch, get enabled(){return imperial;}};
})();
