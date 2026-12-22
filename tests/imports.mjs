// Run with node tests/imports.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function source(name) {
    return readFileSync(new URL('../' + name, import.meta.url), 'utf8').replaceAll('\r','');
}
const ctx = vm.createContext({
    currentLang: 'en', allTables: {1:{}}, window:{},
    document:{getElementById: () => ({value:'',checked:false})},
    updateTabWarningUI: () => {}
});
function loadFunctions(page, names, spaces = 4) {
    const html = source(page+'.html');
    const end = '\n'+' '.repeat(spaces)+'}';
    for(const name of names) {
        const i = html.indexOf('function '+name+'(');
        assert.notEqual(i,-1,name);
        vm.runInContext(html.slice(i,html.indexOf(end,i)+end.length),ctx);
    }
}
vm.runInContext(source('lang-tabs.js'),ctx);
ctx.GordixUnits = ctx.window.GordixUnits;
const g = source('Gcodetrans.html');
vm.runInContext(g.slice(g.indexOf('function formatNum('),g.indexOf('function detectOriginalDepth(')),ctx);
loadFunctions('Gcodetrans',['generateGcode','applyThicknessAdjustment','applyFeedrateAdjustment','applyTabsToPaths','transformPathData','compileSegmentsToGcode']);
for(const [program,x] of [
    ['G1 X10\nG91\nG1 X5',15], ['G1 X10\nG92 X0\nG1 X5',15],
    ['G20G90\rG1X1F10',25.4],['G1 X10 (X99)',10],['G1 X10\nM30\nG1 X50',10],
    ['G1 X10\nM2\nX100',10],['G20 G91\nG1 X1\nG21\nX2',27.4],
    ['G1 X10\nG2 X20 I5 J0',20],['G1 X10\nG3 X20 R5',20]
]){
    ctx.originalGcode = ctx.normalizeProgram('G21\nG90\nG0X0Y0\nG1Z-1F100\n'+program).text;
    const output = ctx.generateGcode();
    assert.match(output,/^G21\nG90\n/);
    assert.doesNotMatch(output,/G(?:20|91|92)\b/);
    assert.equal(ctx.parseGcode(output).at(-1).to.x,x,output);
}
assert.throws(()=>ctx.normalizeProgram('G1 X10\nG81 X15 Z-1 R2'),/line 2/);
assert.throws(()=>ctx.normalizeProgram('corrupt'));
assert.match(ctx.normalizeProgram('G20G91\nG1X1F10').text,/X25\.4 F254/);
assert.match(ctx.normalizeProgram('G90.1\nG1X10\nG2X20I15J0').text,/I5 J0/);

loadFunctions('table_conf',['parseTableConfig'],8);
const cfg=ctx.parseTableConfig('TABLE1E 1234\rTABLE1X=1e-3\r\ntable1Y -0.25\nTABLE1N 2601');
assert.equal(cfg[1].E,1234);
assert.equal(cfg[1].X,0.001);
assert.equal(cfg[1].Y,-0.25);
assert.equal(cfg[1].N,2600);
assert.throws(()=>ctx.parseTableConfig('TABLE1E 1000\nTABLE1D invalid'));

vm.runInContext(source('dxf-curves.js'),ctx);
ctx.GordixDXF=ctx.window.GordixDXF;
loadFunctions('vc',['parseDXF','getPathsWidth','scaleVectorPaths','simplifyPath','getSqSegDist'],8);
for (const [unit,expected] of [[1,254],[4,10],[5,100],[6,10000]]) {
    const text=('0|SECTION|2|HEADER|9|$INSUNITS|70|'+unit+'|0|ENDSEC|'+
        '0|SECTION|2|TABLES|0|TABLE|2|LAYER|0|LAYER|2|OFF|62|-7|0|LAYER|2|ICE|70|1|0|ENDTAB|0|ENDSEC|'+
        '0|SECTION|2|ENTITIES|0|LINE|10|0|20|0|11|10|21|5|0|LINE|8|off|11|100|0|LINE|8|ICE|11|100|0|LINE|60|1|11|100|0|ENDSEC|0|EOF').replaceAll('|','\n');
    const paths=ctx.parseDXF(text,0.01);
    assert.equal(paths.length,1);
    assert.equal(ctx.getPathsWidth(paths),expected);
    assert.equal(ctx.scaleVectorPaths(paths,expected)[0][1].x,expected);
}
assert.equal(ctx.scaleVectorPaths([[{x:0,y:0},{x:0,y:10}]],10)[0][1].y,10);
console.log('PASS: metric absolute G-code export, CFG, DXF units, layers and V-carve scaling');
