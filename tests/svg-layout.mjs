// Run with node tests/svg-layout.mjs [path to Chrome or Chromium]
import { rmSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const source = readFileSync(new URL('../CNC.html', import.meta.url), 'utf8');
const functions = ['simplifyPath', 'getSqSegDist', 'flattenSVGPath', 'parseSVG', 'scaleVectorPaths']
    .map(name => {
        const start = source.indexOf('function ' + name + '(');
        if (start < 0) throw Error(name);
        return source.slice(start, source.indexOf('\n        }', start) + 10);
    }).join('\n');

function checkLayout() {
    const panel = '<path id="panel" d="M0 0h10v5H0Z"/>';
    const cases = [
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
    for (const [name, body, width = 40, height = 5, left = 30] of cases) {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="100">' + body + '</svg>';
        const paths = parseSVG(name === 'no xmlns' ? svg.replace(/ xmlns="[^"]+"/, '') : svg, width, 0.01);
        const bounds = paths.map(({points}) => {
            const xs = points.map(p => p.x), ys = points.map(p => p.y);
            return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(v => +v.toFixed(4));
        });
        if (JSON.stringify(bounds) !== JSON.stringify([[0,height-5,10,height],[left,0,width,height]]))
            failures.push(name + ' ' + JSON.stringify(bounds));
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
console.log(result?.slice(0, 300));
if (result !== 'PASS') process.exitCode = 1;
