'use strict';
// Svaki deo je zasebno autentifikovan. Tek poslednji, šifrovani manifest označava celovitu kopiju.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash,randomUUID,randomBytes}=require('node:crypto');
const {gzipSync,gunzipSync}=require('node:zlib');
const {MongoClient,BSON}=require('mongoose').mongo;
const {zapakuj,otvori,dpapi}=require('./kopija-5.cjs');
const {putanje,privatno,opcije,proveriSnimak,struktura,procitaj,prijavi}=require('./atlas-5.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const limit=16*1024*1024;
const put=(folder,i)=>path.join(folder,String(i)+'.zmbak');
function otvoriDeo(folder,red,i,k) {
    const fajl=put(folder,i);
    assert(fs.statSync(fajl).size<=limit+65536);
    const paket=fs.readFileSync(fajl);
    assert(sha(paket)===red.hash);
    const raw=gunzipSync(otvori(paket,k),{maxOutputLength:limit});
    const docs=[];
    for(let p=0;p<raw.length;) {
        const n=raw.readInt32LE(p);
        assert(n>=5 && p+n<=raw.length);
        docs.push(raw.subarray(p,p+n));
        p+=n;
    }
    assert(docs.length===red.broj && docs.length>0);
    return docs;
}
async function delovi(db,session,folder,k,imena) {
    const spisak=[];
    for(const ime of imena) {
        let data=[], n=0;
        function upisi() {
            if(!n) return;
            const raw=Buffer.concat(data,n);
            const paket=zapakuj(gzipSync(raw),k);
            const i=spisak.length, red={ime,broj:data.length,hash:sha(paket)};
            fs.writeFileSync(put(folder,i),paket,opcije);
            assert(Buffer.concat(otvoriDeo(folder,red,i,k)).equals(raw));
            spisak.push(red);data=[];n=0;
        }
        for await(const d of db.collection(ime).find({},{session,raw:true,batchSize:128}).sort({_id:1})) {
            assert(Buffer.isBuffer(d) && d.length<=limit && BSON.serialize(BSON.deserialize(d,{promoteValues:false})).equals(d));
            if(n+d.length>2*1024*1024 || data.length>=512) upisi();
            data.push(d); n+=d.length;
        }
        upisi();
    }
    return spisak;
}
async function sacuvajVeliku(db,session,par,omot) {
    const pre=await struktura(db);
    const folder=par.kopija+'.delovi';
    fs.mkdirSync(folder);
    const k=randomBytes(32);
    try {
        const spisak=await delovi(db,session,folder,k,Object.keys(pre.indeksi));
        assert.deepEqual(await struktura(db),pre);
        assert(session.snapshotTime);
        const s={format:'ZEM-SNAPSHOT-2',vreme:new Date().toISOString(),trenutak:session.snapshotTime.toString(),
            indeksi:pre.indeksi,spisak,kljucDelova:k.toString('base64')};
        const paket=zapakuj(gzipSync(JSON.stringify(s)),omot);
        const tmp=par.kopija+'.partial';
        fs.writeFileSync(tmp,paket,opcije);
        assert(require('node:util').isDeepStrictEqual(procitaj(otvori(fs.readFileSync(tmp),omot)),s));
        fs.renameSync(tmp,par.kopija);
        return {delovi:spisak.length,broj:spisak.reduce((n,x)=>n+x.broj,0),sha256:sha(paket)};
    } finally {k.fill(0);}
}

// Prima samo praznu bazu koju je već proverio izolovani lokalni postupak.
async function proveriVeliku(db,s,folder) {
    assert(s.format==='ZEM-SNAPSHOT-2' && /^izolovana_[a-f0-9]{32}$/.test(db.databaseName));
    assert.equal((await db.listCollections().toArray()).length,0);
    const imena=proveriSnimak(s.indeksi);
    const k=Buffer.from(s.kljucDelova,'base64');
    let broj=0;
    try {
        for(const [i,red] of s.spisak.entries()) {
            assert(imena.includes(red.ime));
            otvoriDeo(folder,red,i,k);
        }
        for(const ime of imena) {
            const c=await db.createCollection(ime);
            for (const {name,key,v,...opts} of s.indeksi[ime])
                if(name!=='_id_') await c.createIndex(key,{name,...opts});
            const hash=createHash('sha256');
            let n=0;
            for(const [i,red] of s.spisak.entries()) if(red.ime===ime) {
                const docs=otvoriDeo(folder,red,i,k);
                for(const d of docs) hash.update(d);
                await c.insertMany(docs.map(d=>BSON.deserialize(d,{promoteValues:false})));
                n+=docs.length;
            }
            const proba=createHash('sha256');
            let vraceno=0;
            for await(const d of c.find({},{raw:true,batchSize:128}).sort({_id:1})) {
                proba.update(d);vraceno++;
            }
            assert(n===vraceno && proba.digest('hex')===hash.digest('hex'));
            broj+=n;
        }
        assert.deepEqual((await struktura(db)).indeksi,s.indeksi);
        return {dokumenata:broj,kolekcija:imena.length,indeksa:imena.reduce((n,ime)=>n+s.indeksi[ime].length,0),razlika:0,delovi:s.spisak.length};
    } finally {k.fill(0);}
}
async function napravi() {
    assert(process.argv.length===3 && process.argv[2]==='--veliki-snimak');
    const id=randomUUID(),par=putanje(id);
    privatno(path.dirname(par.kopija));privatno(path.dirname(par.omot));
    const uri=require('dotenv').parse(fs.readFileSync(path.join(__dirname,'../.env'))).MONGO_URI;
    assert(/^mongodb\+srv:\/\/[^/]+\.mongodb\.net\/zemljopis_db(?:\?|$)/i.test(uri));
    const c=new MongoClient(uri,{retryWrites:false,serverSelectionTimeoutMS:12000});
    const omot=randomBytes(32);
    try {
        fs.writeFileSync(par.omot,dpapi(omot,false),opcije);
        assert(dpapi(fs.readFileSync(par.omot),true).equals(omot));
        await c.connect();
        const r=await c.withSession({snapshot:true},session=>sacuvajVeliku(c.db('zemljopis_db'),session,par,omot));
        console.log({id,...r});
    } finally {omot.fill(0);await c.close();}
}
if(require.main===module) napravi().catch(prijavi);
module.exports={delovi,otvoriDeo,sacuvajVeliku,proveriVeliku};
