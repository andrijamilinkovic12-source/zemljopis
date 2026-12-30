'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');
const skup = require('./skup-61.json');
const root = path.resolve(__dirname,'..');
const izbor = process.argv[2] || 'sve';
assert.ok(process.argv.length<=3 && ['node','browser','sve'].includes(izbor),'Izbor je node, browser ili sve.');
const imena = [...skup.node,...skup.browser,...skup.integracije];
assert.deepEqual([skup.node.length,skup.browser.length,skup.integracije.length],[76,12,6]);
assert.equal(new Set(imena).size,94);
assert.deepEqual(imena.sort(),fs.readdirSync(__dirname).filter(f=>f.startsWith('test-')).sort(),
    'Pregledaj promene inventara pre dodavanja novih testova.');
for (const f of imena) {
    assert.match(f,/^test-[a-z0-9-]+\.(mjs|cjs)$/);
    const src=fs.readFileSync(path.join(__dirname,f),'utf8');
    assert.equal(skup.integracije.includes(f),src.includes("import izoluj from './izolacija-57.cjs'"));
    assert.equal(skup.browser.includes(f),src.includes("require('playwright')"));
}
console.log('IZDVOJENO',skup.integracije.join(' '));
const dodatno = new Map([
    ['test-google-local.mjs','--probni-uslovi'],
    ['test-dnevni-socket.mjs','--produkcija'], // Samo simulacija bez ponavljanja dnevnog izazova.
    ['test-webview-56.cjs','--legacy']
]);
const sistem = ['SystemRoot','WINDIR','ProgramFiles','ProgramFiles(x86)','ProgramW6432','LOCALAPPDATA','USERPROFILE'];
function pokreni(grupa,ime,opcija) {
    const env = {
        ...Object.fromEntries(sistem.filter(k=>process.env[k]).map(k=>[k,process.env[k]])),
        TEMP:os.tmpdir(),TMP:os.tmpdir(),TMPDIR:os.tmpdir(),
        NODE_ENV:'test',ZEMLJOPIS_TEST_MODE:'true',MONGO_URI:'synthetic',
        REGRESIJA_61:grupa,NODE_OPTIONS:'--require=./scripts/izolacija-61.cjs'
    };
    const r = spawnSync(process.execPath,['scripts/'+ime,...(opcija?[opcija]:[])],
        {cwd:root,env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:8*1024*1024});
    const ok = r.status===0 && !r.error;
    // Izuzeci mogu sadržati sadržaj datoteke ili putanju do korisničkog direktorijuma.
    const mesto = (r.stderr||'').match(/test-[a-z0-9-]+\.[mc]js:\d+[:\d]*/)?.[0];
    const vrsta = (r.stderr||'').match(/\b(?:Assertion|Syntax|Type|Reference|Timeout|Range)Error\b/)?.[0];
    const info = ok ? (r.stdout||'').match(/^Trojke \d+ \d+ \d+$/m)?.[0] :
        [r.error?.code || vrsta || 'Neuspeh',mesto].filter(Boolean).join(' ');
    console.log([ok?'OK':'PAD',ime,opcija,info].filter(Boolean).join(' '));
    if (!ok) process.exitCode=1;
    return Number(ok);
}
for (const grupa of ['node','browser']) {
    if (izbor!=='sve' && izbor!==grupa) continue;
    let osnovni=0, dodatni=0, broj=0;
    for (const ime of skup[grupa]) {
        osnovni+=pokreni(grupa,ime);
        if (dodatno.has(ime)) {
            broj++;
            dodatni+=pokreni(grupa,ime,dodatno.get(ime));
        }
    }
    console.log(grupa,osnovni+'/'+skup[grupa].length,'varijante',dodatni+'/'+broj);
}
