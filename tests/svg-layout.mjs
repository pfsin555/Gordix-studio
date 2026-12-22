// Run with node tests/svg-layout.mjs [path to Chrome or Chromium]
import { rmSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

function importer(page, names, call) {
    const source = readFileSync(new URL('../' + page + '.html', import.meta.url), 'utf8');
    if (!source.includes('<script src="svg-layout.js"></script>')) throw Error(page + ' missing layout script');
    const functions = names.map(name => {
        const start = source.indexOf('function ' + name + '(');
        if (start < 0) throw Error(name);
        return source.slice(start, source.indexOf('\n        }', start) + 10);
    }).join('\n');
    return `async (svg,width) => { ${functions}\n return ${call}; }`;
}

const layout = readFileSync(new URL('../svg-layout.js', import.meta.url), 'utf8');
const functions = `${layout}\nconst importers = {
    CNC: ${importer('CNC', ['simplifyPath', 'getSqSegDist', 'flattenSVGPath', 'parseSVG', 'scaleVectorPaths'], 'parseSVG(svg,width,0.01).map(p => p.points)')},
    vc: ${importer('vc', ['simplifyPath', 'getSqSegDist', 'splitSVGPathD', 'parseSVG'], 'parseSVG(svg,0.01)')},
    draw: ${importer('draw', ['splitSvgPathDToSubpaths', 'extractPointsFromSvg'], 'extractPointsFromSvg(svg)')}
};`;

async function checkLayout() {
    const panel = '<path id="panel" d="M0 0h10v5H0Z"/>';
    const cases = [
        ['rows', '<defs>' + panel + '</defs><use href="#panel"/>' +
            '<g transform="translate(0 20)"><svg><use href="#panel"/></svg></g>', 10, 25, 0, 5],
        ['hidden', panel + '<g display="none">' + panel + '</g><g visibility="hidden">' + panel + '</g><use href="#panel" x="30"/>'],
        ['css', panel + '<g style="transform:translateX(30px)">' + panel + '</g>'],
        ['percent', panel + '<use href="#panel" x="30%"/>'],
        ['groups', panel + '<g transform="translate(30 0)">' + panel + '</g>'],
        ['nested viewport', panel + '<svg x="30" width="10" height="5" viewBox="0 0 10 5">' + panel + '</svg>'],
        ['outer transform', panel + '<g transform="translate(30 0)"><svg>' + panel + '</svg></g>'],
        ['no xmlns', panel + '<g transform="translate(30 0)">' + panel + '</g>'],
        ['nested use', '<defs>' + panel + '<g id="row"><use href="#panel"/></g></defs>' +
            '<use href="#row"/><use href="#row" x="30"/>'],
        ['instances', '<defs>' + panel + '<rect width="90" height="70"/></defs>' +
            '<use href="#panel"/><use xlink:href="#panel" x="15" transform="scale(2)"/>', 50, 10],
        ['symbol', '<symbol id="s" viewBox="0 0 10 5">' + panel + '</symbol>' +
            '<use href="#s" width="10" height="5"/><use href="#s" x="30" width="20" height="10"/>', 50, 10],
        ['rotation', panel + '<use href="#panel" x="10" transform="translate(40 -10) rotate(90)"/>', 40, 10, 35],
    ];
    const failures = [];
    for (const [page, parse] of Object.entries(importers)) {
        const wrap = body => '<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 10 5">' + body + '</svg>';
        const full = await parse(wrap(panel),100);
        const extent = path => Math.max(...path.map(p=>p.x)) - Math.min(...path.map(p=>p.x));
        if (page === 'vc' && Math.abs(extent(full[0])-100) > 0.01) failures.push('V-carve mm');
        const vertical = await parse(wrap('<path d="M0 0V5"/>'),50);
        if (vertical[0].some(p=>!Number.isFinite(p.x+p.y)) || extent(vertical[0]) !== 0)
            failures.push(page + ' vertical');
        if (page === 'draw' && Math.abs(vertical.sizeMM-50)>0.01) failures.push('vertical height');
        for (const body of ['<text>ABC</text>', '<image href="data:,"/>', '<g mask="url(#m)">'+panel+'</g>']) {
            try { await parse(wrap(panel + body),100); failures.push(page + ' missing warning ' + body); }
            catch (error) { if (!error.message.includes('SVG')) throw error; }
        }
        for (const [name, body, width = 40, height = 5, left = 30, secondHeight = height] of cases) {
            const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="100">' + body + '</svg>';
            const paths = await parse(name === 'no xmlns' ? svg.replace(/ xmlns="[^"]+"/, '') : svg, width);
            const scale = page === 'vc' ? 96 / 25.4 : 1;
            const origin = paths[0]?.[0] || {x:0,y:0};
            const bounds = paths.map(path => {
                const points = path.map(p => ({x:(p.x-origin.x)*scale,
                    y:height+(p.y-origin.y)*scale*(page === 'draw' ? -1 : 1)}));
                const xs = points.map(p => p.x), ys = points.map(p => p.y);
                return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(v => +v.toFixed(4));
            });
            if (JSON.stringify(bounds) !== JSON.stringify([[0,height-5,10,height],[left,0,width,secondHeight]]))
                failures.push(page + " " + name + ' ' + JSON.stringify(bounds));
        }
    }
    document.body.textContent = failures.join('\n') || 'PASS';
}

const dir = mkdtempSync(join(tmpdir(), 'gordix-test-'));
const page = join(dir, 'test.html');
writeFileSync(page, `<body>Running<script>${functions}\n(${checkLayout})();</script>`);
const output = execFileSync(process.argv[2] || 'chromium', [
    '--headless', '--disable-gpu', '--no-first-run', '--user-data-dir=' + dir,
    '--dump-dom', pathToFileURL(page).href
], {encoding:'utf8', timeout:30000});
rmSync(dir, {recursive:true, force:true, maxRetries:3});
const result = output.match(/<body>([\s\S]*?)<\/body>/)?.[1];
console.log(result?.slice(0, 1500));
if (result !== 'PASS') process.exitCode = 1;