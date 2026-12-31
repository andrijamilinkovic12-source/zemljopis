'use strict';
// Pokreće se iz proba-oporavka-5.cjs na novoj, lokalnoj instanci.
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {randomBytes}=require('node:crypto');
const pakuj=s=>require('node:zlib').gzipSync(JSON.stringify(s));
const {snimak,procitaj,struktura}=require('./atlas-5.cjs');
const {sacuvaj,ucitaj,dpapi}=require('./kopija-5.cjs');
const {vrati}=require('./oporavak-5.cjs');
const baza=require('../chat-baza');
module.exports=async function({klijent,a,arhive,kljucevi,vlasnik}){
    assert(/^test_izvor_[a-f0-9]{32}$/.test(a.databaseName));
    const veza={db:a,base:require('mongoose'),readyState:1};
    const c=await a.createCollection('google_sesije');
    await c.createIndex({playerId:1});
    await c.createIndex({istice:1},{expireAfterSeconds:0});
    await c.insertOne({playerId:'A',istice:new Date()});
    async function oba(n,ix){
        await vlasnik();
        const s=await snimak({db:()=>a,startSession:o=>klijent.startSession(o)});
        assert.equal(Object.keys(s.redovi).length,n);
        assert(!s.redovi.google_sesije);
        const mali=sacuvaj(pakuj(s),arhive,kljucevi);
        const t=procitaj(ucitaj(mali));
        assert.deepEqual(t,s);
        const r=await vrati(t);
        assert.deepEqual([r.kolekcija,r.indeksa,r.razlika,r.dokumenata,r.veze],[n,ix,0,n,2]);
        const k=randomBytes(32),par={kopija:path.join(arhive,n+'.zmbak'),omot:path.join(kljucevi,n+'.zmkey')};
        try{
            fs.writeFileSync(par.omot,dpapi(k,false),{flag:'wx'});
            await klijent.withSession({snapshot:true},session=>
                require('./velika-kopija-6.cjs').sacuvajVeliku(a,session,par,k));
        }finally{k.fill(0);}
        const m=procitaj(ucitaj(par));
        assert(!m.spisak.some(x=>x.ime==='google_sesije'));
        const v=await vrati(m,par.kopija+'.delovi');
        assert.deepEqual([v.kolekcija,v.indeksa,v.razlika,v.dokumenata],[n,ix,0,n]);
        m.spisak[0].ime='google_sesije';
        assert.throws(()=>procitaj(pakuj(m)));
        console.log('OK oba formata, kolekcije',n,'indeksi',ix,'razlike 0');
        return s;
    }
    await oba(7,24);
    const [prva,...ostale]=baza.plan(veza.base);
    const pocetak=await a.createCollection(prva.kolekcija);
    const {key,...opts}=prva.indeksi[0];
    await pocetak.createIndex(key,opts);
    await pocetak.insertOne({_id:'soba',aktivna:true,vlasnik:'A',kljuc:'soba',mesto:1});
    await assert.rejects(struktura(a));
    assert(!(await baza.proveri(veza)).spremno);
    assert((await baza.pripremi(veza)).spremno);
    const stanje=await struktura(a);
    assert((await baza.pripremi(veza)).spremno);
    assert.deepEqual(await struktura(a),stanje);
    assert.equal((await pocetak.findOne({_id:'soba'})).vlasnik,'A');
    for(const {kolekcija} of ostale) await a.collection(kolekcija).insertOne({_id:'test',isticeAt:new Date(1)});
    const s=await oba(14,56);
    for(const promeni of [
        x=>delete x.indeksi.chat_sobe,
        x=>delete x.redovi.chat_sobe,
        x=>x.indeksi.nepoznata=[],
        x=>x.redovi.google_sesije=[],
        x=>x.indeksi.chat_poruke.find(i=>i.expireAfterSeconds===0).expireAfterSeconds=60,
        x=>x.indeksi.chat_sobe.find(i=>i.partialFilterExpression).partialFilterExpression.aktivna=false,
        x=>x.indeksi.chat_blokade.find(i=>i.unique).unique=false,
        x=>x.indeksi.chat_sobe.pop(),
        x=>x.indeksi.chat_potvrde.push({name:'visak',key:{visak:1}}),
        x=>x.indeksi.chat_potvrde.find(i=>i.key.redAutora).key.redAutora=1
    ]){
        const izmena=structuredClone(s);
        promeni(izmena);
        assert.throws(()=>procitaj(pakuj(izmena)));
    }
    await pocetak.createIndex({nepoznat:1},{unique:true});
    await assert.rejects(baza.pripremi(veza));
    await assert.rejects(struktura(a));
    console.log('OK nastavak, TTL, sesije, nepotpune i neusaglašene strukture');
};
