// Shared SVG layout for cut, draw and V-carve imports.
function mountSvgLayout(svgString) {
    const parser = new DOMParser();
    // 部分繪圖工具匯出的 SVG 省略 xmlns，XML 解析時會失去 SVG 的矩陣 API。
    let doc = parser.parseFromString(svgString, 'image/svg+xml');
    if (doc.documentElement.localName === 'svg' && !doc.documentElement.namespaceURI) {
        doc = parser.parseFromString(svgString.replace(/<svg(?=[\s>])/, '<svg xmlns="http://www.w3.org/2000/svg"'), 'image/svg+xml');
    }
    const svgEl = doc.querySelector('svg');
    if (!svgEl || doc.querySelector('parsererror') || svgEl !== doc.documentElement) throw Error('Invalid SVG');
    if (svgEl.querySelector('image, foreignObject')) throw Error('SVG: 請先移除嵌入圖片或轉為路徑 / Trace embedded images first / 埋め込み画像をパスに変換してください');
    svgEl.querySelectorAll('script, animate, set, animateTransform, animateMotion').forEach(n => n.remove());
    for (const n of [svgEl, ...svgEl.querySelectorAll('*')]) {
        for (const a of [...n.attributes]) {
            if (/^on/i.test(a.name) || (a.localName === 'href' && !a.value.startsWith('#'))) n.removeAttributeNode(a);
        }
    }

    // 建立隱藏 DOM 容器以讓瀏覽器 SVG 引擎計算 transform/CTM 與 getPointAtLength
    const tempContainer = document.createElement('div');
    tempContainer.style.position = 'absolute';
    tempContainer.style.left = '-9999px';
    tempContainer.style.top = '-9999px';
    tempContainer.style.opacity = '0';
    tempContainer.style.pointerEvents = 'none';
    document.body.appendChild(tempContainer);
    tempContainer.attachShadow({ mode: 'closed' }).appendChild(svgEl);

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
            if (!href || !href.startsWith('#')) throw Error('Invalid SVG reference');
            const target = definitions.get(href.slice(1));
            if (!target || active.has(target) || !target.matches('g, svg, symbol, use, path, rect, circle, ellipse, line, polyline, polygon')) throw Error('Invalid SVG reference: ' + href);

            // 限制多層引用造成的指數展開，避免輸出不完整的加工路徑。
            if (--remainingUses < 0 || active.size >= 64) {
                tempContainer.remove();
                throw new Error('SVG reference expansion limit exceeded');
            }

            // 外層 transform 作用於 x/y 位移，最後才是被引用圖形本身的變換。
            const group = doc.createElementNS(ns, 'g');
            for (const attr of ['transform', 'class', 'style', 'inkscape:label', 'display', 'visibility', 'opacity', 'clip-path', 'mask']) {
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
    const shapes = [];
    try {
        expandUses(svgEl);
        for (const el of svgEl.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon, text')) {
            if (el.closest(templates)) continue;
            let hidden = false, clipped = false;
            for (let node = el; node; node = node.parentElement) {
                const style = getComputedStyle(node);
                if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') hidden = true;
                if (style.clipPath !== 'none' || style.maskImage !== 'none') clipped = true;
            }
            if (hidden) continue;
            if (clipped || el.localName === 'text') throw Error('SVG: 請將文字或遮罩轉為路徑 / Expand text and masks to paths / 文字とマスクをパスに変換してください');
            shapes.push(el);
        }
    } catch (error) {
        tempContainer.remove();
        throw error;
    }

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
    function size(paths) {
        const x = paths[0]?.[0]?.x;
        return svgFileSize(svgEl, paths.every(path => path.every(p => p.x === x)));
    }
    function snapAxes(paths) {
        for (const path of paths) {
            for (const axis of ['x','y']) {
                const value = path[0][axis];
                const other = axis === 'x' ? 'y' : 'x';
                const span = Math.abs(path.at(-1)[other] - path[0][other]);
                if (span > 0 && path.every(p => Math.abs(p[axis] - value) <= span * 1e-7)) {
                    for (const p of path) p[axis] = value;
                }
            }
        }
    }
    return { svg: svgEl, container: tempContainer, shapes, matrix, size, snapAxes };
}

function svgFileSize(svg, vertical = false) {
    const length = name => {
        const value = svg.getAttribute(name);
        return value && !value.includes('%') ? svg[name].baseVal.value * 25.4 / 96 : 0;
    };
    const box = svg.viewBox.baseVal;
    if (vertical) return length('height') || (box.height > 0
        ? (length('width') && box.width ? length('width') / box.width : 25.4 / 96) * box.height : 100);
    return length('width') || (box.width > 0 && box.height > 0
        ? (length('height') || box.height * 25.4 / 96) * box.width / box.height : 100);
}

function importFailure(error) {
    const message = {
        zh: '無法匯入，請檢查檔案格式或是否包含有效路徑。',
        en: 'Import failed. Check the file format and visible paths.',
        ja: '読み込めません。形式と有効なパスを確認してください。'
    };
    alert(message[currentLang] + (error?.message ? '\n' + error.message : ''));
}

function supportsDesignFile(file) {
    const extensions = document.getElementById('file-input').accept.split(',');
    const suffix = file.name.toLowerCase().match(/\.[^.]+$/)?.[0];
    if (file.size && extensions.includes(suffix)) return true;
    importFailure(Error(extensions.join(' / ')));
    return false;
}
