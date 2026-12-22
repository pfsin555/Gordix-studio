// node tests/units.mjs [path to Chrome or Chromium]
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const source = name => readFileSync(new URL('../'+name,import.meta.url),'utf8').replaceAll('\r','');
const pages = {
    CNC: ['target-width','resize-w','resize-h','resolution','job-f','mill-d','mill-depth','mill-step','tab-w','tab-h'],
    vc: ['target-width','resize-w','resize-h','resolution','job-f','mill-d','mill-depth','path-overlap'],
    draw: ['target-width','feed-rate','pen-diameter','fill-spacing','segment-length'],
    Gcodetrans: ['offsetX','offsetY','resInput','origThickInput','targetThickInput','targetFeedrateInput',
        'targetZFeedrateInput','retractHeightInput','tabWidthInput','tabHeightInput','imgWidthInput'],
    table_conf: ['valN','valS','valE','valW','valD'],
    params: ['calc-diameter']
};

function test(page, ids) {
    const byId = id => document.getElementById(id);
    const {read,write} = GordixUnits;
    const switchTo = value => {
        const select = byId('gx-units');
        select.value = value;
        select.dispatchEvent(new Event('change'));
    };
    const check = (condition,id) => { if(!condition) throw Error(page + ' ' + id); };
    GordixLang.mount(byId('lang-tabs'),'en',()=>{});
    switchTo('mm');
    const unchanged = [...document.querySelectorAll('input')].filter(el=>!ids.includes(el.id)).map(el=>[el,el.value]);
    for (const id of ids) {
        const el = byId(id);
        if (el.type !== 'range') write(el,3.175);
    }
    const start = ids.map(read);
    for(let i=0;i<10;i++) {
        switchTo('in');
        ids.forEach((id,j)=>{
            check(Math.abs(byId(id).value-start[j]/25.4)<0.000001,id+' display');
            check(read(id)===start[j],id+' lost precision');
        });
        switchTo('mm');
        ids.forEach((id,j)=>check(read(id)===start[j],id+' round trip'));
    }
    switchTo('in');
    for (const id of ids) {
        const el = byId(id);
        if(el.type==='range'||el.readOnly)continue;
        for(const [text,expected] of [['1/4',6.35],['1 1/2',38.1],['-0.125',-3.175],['10',254]]) {
            el.value=text;
            check(Math.abs(read(el)-expected)<1e-8,id+' '+text);
        }
        el.value='1/0';
        check(Number.isNaN(read(el)),id+' invalid fraction');
        write(el,25.4);
    }
    for(const [el,value] of unchanged)check(el.value===value,el.id+' not a dimension');
    if (page==='Gcodetrans') {
        byId('offsetX').value='1 1/2';
        byId('offsetY').value='-1/4';
        byId('targetFeedrateInput').value='10';
        byId('feedrateEnable').checked=true;
        byId('scaleInput').value='1';
        byId('rotationInput').value='0';
        originalGcode=normalizeProgram('G21 G90\nG1 X10 Y5 F200\nG1 X20 Y10\nM30').text;
        const result=generateGcode();
        switchTo('mm');
        check(result===generateGcode(),'unit switch changed export');
        check(/^G21\nG90\n/.test(result)&&!/G(?:20|91|92)\b/.test(result),'wrong machining mode');
        check(result.includes('X58.1')&&result.includes('Y3.65')&&result.includes('F254'),result);
    }
    document.body.textContent='PASS';
}

// Run the actual G-code conversion and export functions without loading the 3D viewer.
const g=source('Gcodetrans.html');
const functions=['generateGcode','applyThicknessAdjustment','applyFeedrateAdjustment','applyTabsToPaths',
    'transformPathData','compileSegmentsToGcode'].map(name=>{
    const i=g.indexOf('function '+name+'(');
    return g.slice(i,g.indexOf('\n    }',i)+6);
});
const converter="let currentLang='en', originalGcode, lastTabWarnings;function updateTabWarningUI(){}\n"+
    g.slice(g.indexOf('function formatNum('),g.indexOf('function detectOriginalDepth('))+functions.join('\n');

const dir=mkdtempSync(join(tmpdir(),'gordix-units-'));
try {
    for(const [page,ids] of Object.entries(pages)){
        const controls=source(page+'.html').match(/<input\b[^>]*>/gi).join('\n');
        const file=join(dir,page+'.html');
        writeFileSync(file,'<body><div id="lang-tabs"></div>'+controls+
            '<script>window.onerror=m=>document.body.textContent=m;\n'+source('lang-tabs.js')+'\n'+
            (page==='Gcodetrans'?converter:'')+'\n('+test+')('+JSON.stringify(page)+','+JSON.stringify(ids)+');</script>');
        const output=execFileSync(process.argv[2]||'chromium',['--headless','--no-first-run','--disable-gpu',
            '--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:30000});
        assert.match(output,/<body>PASS<\/body>/,page+' '+output.slice(-250));
        console.log('PASS',page,ids.length);
    }
} finally {
    rmSync(dir,{recursive:true,force:true,maxRetries:5});
}
