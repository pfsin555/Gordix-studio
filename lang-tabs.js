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

// The machine and input fields stay metric. Imperial readouts never feed back into toolpaths.
window.GordixUnits = (() => {
    const key = 'gordix-show-inches';
    let enabled = false;
    try { enabled = localStorage.getItem(key) === '1'; } catch {}
    const inch = mm => String(+(Number(mm) / 25.4).toFixed(5));
    const fields = 'target-width resize-w resize-h resolution job-f tab-w tab-h mill-d mill-depth mill-step path-overlap segment-length fill-spacing pen-diameter feed-rate offsetX offsetY resInput origThickInput targetThickInput targetFeedrateInput targetZFeedrateInput retractHeightInput tabWidthInput tabHeightInput imgWidthInput valN valS valE valW valD'.split(' ');
    const feeds = new Set(['job-f','feed-rate','targetFeedrateInput','targetZFeedrateInput']);
    const refreshers = [];
    function addField(input) {
        const feed = feeds.has(input.id);
        const caption = document.createElement('output');
        caption.setAttribute('for', input.id);
        caption.className = 'gx-imperial';
        const anchor = input.closest('.input-card') || (input.id === 'pen-diameter' ? input.parentElement : input);
        anchor.after(caption);
        const update = () => {
            const value = input.valueAsNumber;
            const text = Number.isFinite(value) ? inch(value) + (feed ? ' in/min' : ' in') : '';
            if (caption.textContent !== text) caption.textContent = text;
        };
        input.addEventListener('input', update);
        input.addEventListener('change', update);
        refreshers.push(update);
    }
    function annotate(node, feed = false) {
        const values = node.textContent.replaceAll(',','').match(/[+-]?\d+(?:\.\d+)?/g);
        if (!values) { node.removeAttribute('data-inch'); return; }
        const join = node.classList.contains('dimension-badge') || node.id === 'coord-range' ? ' × ' : ' – ';
        const text = values.slice(0,2).map(inch).join(join) + (feed ? ' in/min' : ' in');
        if (node.dataset.inch !== text) node.dataset.inch = text;
    }
    function refresh() {
        if (!enabled) return;
        refreshers.forEach(update => update());
        document.querySelectorAll('.dimension-badge,#boundsTable td,#out-doc,#calc-diameter-val,#offset-preview').forEach(n => annotate(n));
        const stats = document.getElementById('coord-range');
        if (stats && stats.textContent.includes('mm')) annotate(stats);
        else stats?.removeAttribute('data-inch');
        const feed = document.getElementById('out-feed');
        if (feed) {
            annotate(feed, true);
            document.querySelectorAll('tbody tr').forEach(row => {
                const laser = row.closest('#laser-table-body');
                const cell = row.cells[laser ? 2 : 3];
                if (cell) annotate(cell, true);
                if (!laser && row.cells[4]) annotate(row.cells[4]);
            });
        }
    }
    function mount(container) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'gx-lang-btn';
        button.id = 'gx-units';
        button.textContent = 'mm + in';
        button.title = '顯示英吋與英吋/分，輸入維持公制 / Show inches and in/min. Inputs stay metric. / インチ併記（入力はミリ）';
        button.setAttribute('aria-label',button.title);
        container.appendChild(button);
        const paint = () => {
            button.setAttribute('aria-pressed', String(enabled));
            button.classList.toggle('gx-lang-on',enabled);
            document.documentElement.classList.toggle('gx-inches', enabled);
            refresh();
            window.dispatchEvent(new Event('gordix-units'));
        };
        button.onclick = () => {
            enabled = !enabled;
            try { localStorage.setItem(key,enabled ? '1' : '0'); } catch {}
            paint();
        };
        window.addEventListener('pageshow', () => {
            try { enabled = localStorage.getItem(key) === '1'; } catch {}
            paint();
        });
        const style = document.createElement('style');
        style.textContent = '.gx-imperial{display:none}.gx-inches .gx-imperial:not(:empty),.gx-inches [data-inch]::after{display:block;content:attr(data-inch);font:600 11px/1.5 ui-monospace,monospace;color:#0369a1;white-space:normal}.dark.gx-inches .gx-imperial,.dark.gx-inches [data-inch]::after,.gx-inches .dark .gx-imperial,.gx-inches .dark [data-inch]::after{color:#7dd3fc}#gx-units{white-space:nowrap}';
        document.head.append(style);
        fields.map(id=>document.getElementById(id)).filter(Boolean).forEach(addField);
        // File import and object selection also set values without firing input events.
        const observer = new MutationObserver(refresh);
        observer.observe(document.body,{childList:true,subtree:true,characterData:true});
        for (const event of ['input','change','click','focusout']) document.addEventListener(event,refresh);
        paint();
    }
    return {mount, inch, get enabled(){ return enabled; }};
})();
