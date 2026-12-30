'use strict';
// Izvor ima samo putanju čitanja. Odredište vraćanja uvek pravi zaseban proces.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { gzipSync, gunzipSync } = require('node:zlib');
const { MongoClient, BSON } = require('mongoose').mongo;
const { plan, proveriIndekse } = require('./integritet-4.cjs');
const { sacuvaj, ucitaj } = require('./kopija-5.cjs');
const imena = Object.keys(plan).sort();
const lokalno = path.join(process.env.LOCALAPPDATA || '', 'Zemljopis');
const arhive = path.join(lokalno, 'Kopije');
const kljucevi = path.join(lokalno, 'WindowsKljucevi');
const alati = path.join(lokalno, 'Oporavak5', 'bin');
const opcije = {flag:'wx',mode:0o600,flush:true};
const hash = data=>crypto.createHash('sha256').update(data).digest('hex');
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function privatno(dir) {
    assert(process.platform==='win32' && path.isAbsolute(dir));
    const put = path.resolve(dir).toLowerCase();
    for(const root of [path.resolve(__dirname,'..'),process.env.OneDrive].filter(Boolean))
        assert(!put.startsWith(root.toLowerCase()));
    fs.mkdirSync(dir,{recursive:true});
    assert.equal(fs.realpathSync(dir).toLowerCase(),put);
    const sid = spawnSync(path.join(process.env.SystemRoot,'System32/whoami.exe'),['/user','/fo','csv','/nh'],{windowsHide:true});
    const id = sid.stdout.toString().match(/S-1-5-[0-9-]+/)?.[0];
    assert(id);
    const r = spawnSync(path.join(process.env.SystemRoot,'System32/icacls.exe'),
        [dir,'/inheritance:r','/grant:r','*'+id+':(OI)(CI)F'],{windowsHide:true});
    assert.equal(r.status,0);
}
function putanje(id) {
    assert(uuid.test(id));
    return {kopija:path.join(arhive,id+'.zmbak'),omot:path.join(kljucevi,id+'.zmkey')};
}
async function struktura(db) {
    const sve = await db.listCollections().toArray();
    // Obnova stare kopije nikad ne sme ponovo aktivirati opozvane prijave.
    // Jedini dodatak dozvoljen uz sedam kolekcija podataka je prolazna sesija.
    const lista = sve.filter(c=>c.name!=='google_sesije');
    if (lista.length!==sve.length) {
        const c=sve.find(c=>c.name==='google_sesije');
        assert(c.type==='collection' && Object.keys(c.options).length===0);
        const ix=await db.collection(c.name).listIndexes().toArray();
        assert.equal(ix.length,3);
        for (const k of ['_id','playerId','istice']) {
            const i=ix.find(x=>Object.keys(x.key).length===1 && x.key[k]===1);
            assert(i && !i.unique && !i.sparse && !i.partialFilterExpression && !i.hidden && !i.collation);
            assert.equal(i.expireAfterSeconds,k==='istice'?0:undefined);
        }
    }
    assert.deepEqual(lista.map(c=>c.name).sort(),imena);
    const indeksi = {}, identiteti = {};
    for(const ime of imena) {
        const c = lista.find(x=>x.name===ime);
        assert(c.type==='collection' && Object.keys(c.options).length===0);
        identiteti[ime]=c.info.uuid.toString('hex');
        indeksi[ime]=(await db.collection(ime).listIndexes().toArray()).sort((a,b)=>a.name.localeCompare(b.name));
    }
    const i=proveriIndekse(indeksi);
    assert(i.ispravno===24 && !i.dodatni);
    return {indeksi,identiteti};
}
async function snimak(klijent) {
    const db=klijent.db('zemljopis_db');
    const pre=await struktura(db);
    const session=klijent.startSession({snapshot:true});
    const redovi={};
    try {
        for(const ime of imena){
            const docs=await db.collection(ime).find({},{session,raw:true}).sort({_id:1}).toArray();
            redovi[ime]=docs.map(d=>{
                assert(Buffer.isBuffer(d) && BSON.serialize(BSON.deserialize(d,{promoteValues:false})).equals(d));
                return d.toString('base64');
            });
        }
        assert(session.snapshotTime);
        assert.deepEqual(await struktura(db),pre);
        return {format:'ZEM-SNAPSHOT-1',vreme:new Date().toISOString(),trenutak:session.snapshotTime.toString(),
            indeksi:pre.indeksi,redovi};
    } finally {await session.endSession();}
}
function procitaj(data) {
    const s=JSON.parse(gunzipSync(data,{maxOutputLength:64*1024*1024}).toString());
    assert(s.trenutak);
    if(s.format==='ZEM-SNAPSHOT-2') {
        assert(Array.isArray(s.spisak) && Buffer.from(s.kljucDelova,'base64').length===32);
    } else {
        assert(s.format==='ZEM-SNAPSHOT-1');
        assert.deepEqual(Object.keys(s.redovi).sort(),imena);
    }
    assert.deepEqual(Object.keys(s.indeksi).sort(),imena);
    const i=proveriIndekse(s.indeksi);
    assert(i.ispravno===24 && !i.dodatni);
    return s;
}
async function napravi() {
    privatno(arhive); privatno(kljucevi);
    const uri=require('dotenv').parse(fs.readFileSync(path.join(__dirname,'../.env'))).MONGO_URI;
    assert(/^mongodb\+srv:\/\/[^/]+\.mongodb\.net\/zemljopis_db(?:\?|$)/i.test(uri));
    const c=new MongoClient(uri,{retryWrites:false,serverSelectionTimeoutMS:12000});
    let s;
    try { await c.connect(); s=await snimak(c); } finally { await c.close(); }
    const raw=Buffer.from(JSON.stringify(s));
    assert(raw.length<=64*1024*1024);
    const podaci=gzipSync(raw);
    raw.fill(0);
    const par=sacuvaj(podaci,arhive,kljucevi);
    const proba=ucitaj(par);
    assert(proba.equals(podaci));
    assert.deepEqual(procitaj(proba),s);
    podaci.fill(0); proba.fill(0);
    console.log(JSON.stringify({id:path.basename(par.kopija,'.zmbak'),vreme:s.vreme,
        broj:Object.values(s.redovi).reduce((n,x)=>n+x.length,0),sha256:hash(fs.readFileSync(par.kopija))}));
}
function prijavi(e) {
    const linija=e.stack?.split('\n').map(l=>l.match(/(?:atlas|oporavak|kopija|prenos)-5\.cjs:\d+/)?.[0]).filter(Boolean).slice(0,3);
    console.error('Postupak zaustavljen',e.name,linija,
        String(e.code||'').match(/^[A-Z_0-9]+$/)?.[0],
        e.stack?.split('\n').filter(x=>/^    at /.test(x)).slice(0,5).map(x=>x.match(/^    at ([a-zA-Z.]+)/)?.[1]));
    process.exitCode=1;
}
if(require.main===module) (async()=>{
    assert(process.argv.length===3 && process.argv[2]==='--snimak');
    await napravi();
})().catch(prijavi);
module.exports={privatno, putanje, alati, lokalno, imena, struktura, procitaj, prijavi, opcije, uuid};
