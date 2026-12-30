'use strict';
// Koristi postojeće sintetičke veze i zamene bez otvaranja HTTP porta.
const {readFileSync}=require('node:fs'), {spawnSync}=require('node:child_process');
const path=require('node:path'), assert=require('node:assert/strict');
const cwd=path.resolve(__dirname,'../../scripts');
const izvor=readFileSync(path.join(cwd,'test-sobe-local.mjs'),'utf8');
const i=izvor.indexOf('assert.equal(a.kreirajSobu, undefined);');
assert.ok(i>0);
const priprema=izvor.slice(0,i);
const scenario=`
const baza=(await import('../www/bazapodataka.js')).default;
const n=Number(process.argv[2]), vrsta=process.argv[3];
const tim=[a,b,c,d,e].slice(0,n);
for(const x of tim) veze[x.id]=tim.filter(y=>x!==y).map(y=>y.id);
I.collection.bulkWrite=async()=>({});
assert.equal(mongoose.connection.readyState,0);
assert.equal(api.duelTestApi.server.listening,false);
let soba;
if(vrsta==='javna'){
    for(const x of tim) {
        const zahtev=await trazi(x,'pretraga-soba-'+x.id,n);
        assert.ok(zahtev.uspeh);
        soba??=sobe[zahtev.kodSobe];
        assert.equal(soba.id,zahtev.kodSobe);
    }
    await new Promise(resolve=>setTimeout(resolve,1800));
} else {
    soba=sobe[(await poziv(a,'soba-test',...veze.a)).kodSobe];
    for(const x of tim.slice(1)) assert.ok((await prihvati(x,poslednji(x,'pozivUSobu').pozivId)).uspeh);
    await a.pokreniIgru(soba.id);
}
assert.equal(soba.status,'u_igri');
assert.equal(soba.tipSobe,vrsta);
assert.equal(naplata,n);
assert.equal(soba.igraci.length,n);
for(const x of soba.igraci) x.bazaId=null; // Bez upisa na Put i rang-liste.
const sat=Date.now;
let vreme=sat();
Date.now=()=>vreme;
try {
    for(let r=1;r<=6;r++){
        if(r>1) await api.sobaTestApi.zapocniRunduUSobi(soba,io);
        assert.equal(soba.trenutnaRunda,r);
        vreme=soba.pocetakRundeAt+2500;
        const odgovori=Object.fromEntries(Object.keys(baza.reci).map(k=>[k,baza.reci[k].find(w=>baza.slovoZaProveru(w)===soba.zadatoSlovo)||'']));
        const podaci={kodSobe:soba.id,runda:r,rundaId:soba.rundaId,odgovori};
        for(const x of tim) {
            const odgovor=await pozovi(x,'posaljiOdgovore',x===a?podaci:{...podaci,odgovori:{}});
            assert.ok(odgovor.uspeh);
            if(x===a) assert.ok((await pozovi(x,'posaljiOdgovore',podaci)).duplikat);
        }
        assert.ok(soba.rundaZakljucena);
        assert.equal(soba.odgovoriOveRunde.length,n);
        if(r<6) vreme=soba.sledecaRundaPocinjeAt;
    }
    assert.equal(soba.status,'zavrsena');
    assert.ok(soba.zavrseneSveRunde && soba.serverPoeni.a>0);
    assert.deepEqual(soba.pobednikPlayerIds,['a']);
    assert.equal(new Set(soba.iskoriscenaSlova).size,6);
    assert.equal(naplata,n);
    assert.equal(mongoose.connection.readyState,0);
    await soba.statistikaMecaPromise;
    console.log('ZAVRSENO-62');
} finally {Date.now=sat;kraj(soba);}
`;
for(const tip of ['javna','poziv']) for(const n of [2,3,4,5]){
    const r=spawnSync(process.execPath,['--require','./izolacija-61.cjs','--input-type=module','-',String(n),tip],
        {cwd,input:priprema+scenario,timeout:30000,encoding:'utf8',env:{
            SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP,
            NODE_ENV:'test',ZEMLJOPIS_TEST_MODE:'true',REGRESIJA_61:'node',KVARTALNI_TEST_CIKLUS:'2026-Q4'
        }});
    const ok=r.status===0 && r.stdout.includes('ZAVRSENO-62') && !r.stderr.trim();
    if(!ok)process.exitCode=1;
    console.log(tip,n,ok?'OK':'PAD '+(r.stderr.match(/(?:eval\d*\]:\d+|\w+Error)/g)||[]).slice(0,3).join(' '));
}
