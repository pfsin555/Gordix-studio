// Shared SVG layout for cut, draw and V-carve imports.
function mountSvgLayout(svgString) {
    const parser = new DOMParser();
    // 部分繪圖工具匯出的 SVG 省略 xmlns，XML 解析時會失去 SVG 的矩陣 API。
    let doc = parser.parseFromString(svgString, 'image/svg+xml');
    if (doc.documentElement.localName === 'svg' && !doc.documentElement.namespaceURI) {
        doc = parser.parseFromString(svgString.replace(/<svg(?=[\s>])/, '<svg xmlns="http://www.w3.org/2000/svg"'), 'image/svg+xml');
    }
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return null;

    // 建立隱藏 DOM 容器以讓瀏覽器 SVG 引擎計算 transform/CTM 與 getPointAtLength
    const tempContainer = document.createElement('div');
    tempContainer.style.position = 'absolute';
    tempContainer.style.left = '-9999px';
    tempContainer.style.top = '-9999px';
    tempContainer.style.visibility = 'hidden';
    document.body.appendChild(tempContainer);
    tempContainer.appendChild(svgEl);

    // 只匯入實際使用的圖形。先記錄原始定義，避免複製後的同名 id 干擾引用。
    const definitions = new Map();
    for (const node of svgEl.querySelectorAll('[id]')) {
        if (!definitions.has(node.id)) definitions.set(node.id, node);
    }
    const templates = 'defs, symbol, clipPath, mask, marker, pattern';
    const active = new Set();
    const ns = 'http://www.w3.org/2000/svg';
    let remainingUses = 10000;
    function expandUses(root) {
        for (const use of root.querySelectorAll('use')) {
            if (use.closest(templates)) continue;
            const href = use.getAttribute('href') || use.getAttribute('xlink:href');
            if (!href || !href.startsWith('#')) continue;
            const target = definitions.get(href.slice(1));
            if (!target || active.has(target) || !target.matches('g, svg, symbol, use, path, rect, circle, ellipse, line, polyline, polygon')) continue;

            // 限制多層引用造成的指數展開，避免輸出不完整的加工路徑。
            if (--remainingUses < 0 || active.size >= 64) {
                tempContainer.remove();
                throw new Error('SVG reference expansion limit exceeded');
            }

            // 外層 transform 作用於 x/y 位移，最後才是被引用圖形本身的變換。
            const group = doc.createElementNS(ns, 'g');
            for (const attr of ['transform', 'class', 'style', 'inkscape:label']) {
                if (use.hasAttribute(attr)) group.setAttribute(attr, use.getAttribute(attr));
            }
            let copy = target.cloneNode(true);
            if (target.localName === 'symbol') {
                const viewport = doc.createElementNS(ns, 'svg');
                for (const attr of target.attributes) viewport.setAttribute(attr.name, attr.value);
                while (copy.firstChild) viewport.appendChild(copy.firstChild);
                copy = viewport;
            }
            if (copy.localName === 'svg') {
                for (const attr of ['width', 'height']) {
                    if (use.hasAttribute(attr)) copy.setAttribute(attr, use.getAttribute(attr));
                }
            }
            const offset = doc.createElementNS(ns, 'g');
            offset.setAttribute('transform', `translate(${use.x?.baseVal.value ?? 0} ${use.y?.baseVal.value ?? 0})`);
            offset.appendChild(copy);
            group.appendChild(offset);
            use.replaceWith(group);
            active.add(target);
            expandUses(group);
            active.delete(target);
        }
    }
    expandUses(svgEl);

    const shapes = Array.from(svgEl.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon'))
        .filter(el => !el.closest(templates));

    // getCTM stops at the nearest viewport. Use the same origin across nested SVGs.
    const origin = tempContainer.getBoundingClientRect();
    function matrix(el) {
        const m = el.getScreenCTM();
        if (m) {
            m.e -= origin.left;
            m.f -= origin.top;
        }
        return m;
    }
    return { svg: svgEl, container: tempContainer, shapes, matrix };
}
