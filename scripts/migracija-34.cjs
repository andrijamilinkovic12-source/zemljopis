'use strict';
// Jednokratna migracija samo za provereni presek. Podrazumevano nema upisa.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { MongoClient, BSON } = require('mongoose').mongo;
const { putanje, procitaj, imena, struktura } = require('./atlas-5.cjs');
const { ucitaj } = require('./kopija-5.cjs');
const { pregled, simuliraj } = require('./integritet-4.cjs');
const { verzija, dopune, simulacija } = require('./profili-3.cjs');
const nadimci = require('../www/nadimak');

const izvorni = d => BSON.deserialize(d,{promoteValues:false});
const obicni = d => BSON.deserialize(d);
const isto = (a,b) => BSON.serialize(a).equals(BSON.serialize(b));
const bez = k => ({[k]:{$exists:false}});
const zahtevi = p => p.zahteviPrijateljstva ?? [];

function pripremi(p,q,sada) {
    assert(p.playerId && p.spojenUPlayerId == null && !Object.hasOwn(p,'verzijaProfila'));
    assert(!Object.hasOwn(p,'rezervacijaImena') && q.rezervacijaImena === nadimci.kljuc(p.nadimak));
    assert(p.cloudNapredak && Number.isSafeInteger(p.cloudRevizija));
    const set = {verzijaProfila:verzija,rezervacijaImena:q.rezervacijaImena};
    const filter = {_id:p._id,playerId:p.playerId,spojenUPlayerId:null,nadimak:p.nadimak,
        nadimakNormalizovan:p.nadimakNormalizovan,...bez('verzijaProfila'),...bez('rezervacijaImena'),
        revizijaVeza:p.revizijaVeza ?? {$exists:false}};
    for (const [k,v] of Object.entries(dopune)) if (!Object.hasOwn(p,k)) {
        set[k]=v;
        Object.assign(filter,bez(k));
    }
    const broj = zahtevi(p).length-zahtevi(q).length;
    const update = {$set:set};
    if (broj) {
        const ostaju=zahtevi(p).filter(z=>+z.poslatoAt > sada-30*86400000);
        assert.deepEqual(ostaju,zahtevi(q));
        assert(broj>0 && zahtevi(p).every(z=>z.playerId && z.poslatoAt instanceof Date &&
            Number.isFinite(+z.poslatoAt) && +z.poslatoAt<=sada));
        assert.equal(q.revizijaVeza,(p.revizijaVeza??0)+1);
        filter.zahteviPrijateljstva=p.zahteviPrijateljstva;
        delete set.revizijaVeza;
        update.$inc={revizijaVeza:1};
        update.$pull={zahteviPrijateljstva:{poslatoAt:{$lte:new Date(sada-30*86400000)}}};
    }
    return {filter,update,broj};
}

// Poređenje svih BSON tipova i vrednosti. Samo redosled dopisanih polja nije bitan.
function proveriRed(pre,posle,op) {
    if (!op) return assert(pre.equals(posle));
    const x=izvorni(pre), y=izvorni(posle);
    for (const [k,v] of Object.entries(op.update.$set)) {
        assert(!Object.hasOwn(x,k));
        assert(isto({v:y[k]},{v}));
        delete y[k];
    }
    if (op.broj) {
        const rok=op.update.$pull.zahteviPrijateljstva.poslatoAt.$lte;
        const ostali=x.zahteviPrijateljstva.filter(z=>z.poslatoAt>rok);
        assert.equal(ostali.length+op.broj,x.zahteviPrijateljstva.length);
        assert(isto({z:y.zahteviPrijateljstva},{z:ostali}));
        assert.equal(Number(y.revizijaVeza),Number(x.revizijaVeza??0)+1);
        for (const k of ['zahteviPrijateljstva','revizijaVeza']) {delete x[k];delete y[k];}
    }
    assert(isto(x,y));
}

async function citaj(db,session) {
    const podaci={};
    for(const k of imena) podaci[k]=await db.collection(k).find({},{session,raw:true}).sort({_id:1}).toArray();
    return podaci;
}
function uporedi(pre,posle,ops) {
    for(const k of imena) {
        assert.equal(pre[k].length,posle[k].length);
        pre[k].forEach((d,i)=>proveriRed(d,posle[k][i],k==='igracs' && ops.get(i)));
    }
}
function provera4(redovi,sada) {
    // Ista projekcija kao u proveri 4. Puni BSON sa ObjectId proverava uporedi().
    const profili=redovi.igracs.map(obicni), istorija=redovi.kvartalniciklus.map(obicni).map(({ciklus,topTri})=>({ciklus,topTri}));
    const [liga]=redovi.ligastanjes.map(obicni);
    assert(liga.aktivniCiklus && !liga.prelazNa && !redovi.rezervacijatokenas.length);
    const args=[profili,istorija,liga.aktivniCiklus,sada];
    const {stanje:r,simulacija:s}=simuliraj(...args);
    assert(s.arhivaSacuvana && !s.nedozvoljenePromene && !s.promenjeniZasticeni && !s.ponovljenePromene);
    assert(r.profili===36 && r.bezId===3 && r.spojeni===12 && r.bezCilja===12 && s.zasticeni===15);
    assert(!Object.keys(r.kolizije).length && !Object.keys(r.ponavljanja).length);
    assert(!r.saldo && !r.napredak && !r.greskeVeza && !r.greskeZahteva && !r.pogresanCiklus);
    return {profili,...pregled(...args),s};
}
async function planiraj(db,session,pre,sada) {
    const {profili,posle,blok,s}=provera4(pre,sada);
    assert(s.rezervacije===21 && s.istekliZahtevi===2);
    const tok=simulacija().slice(0,-1);
    const kandidati=await db.collection('igracs').aggregate([...tok,{$match:{_moze:true}},{$project:{_id:1}}],{session}).toArray();
    const ids=new Set(kandidati.map(x=>String(x._id)));
    const ops=new Map();
    profili.forEach((p,i)=>{
        assert.equal(ids.has(String(p._id)),!blok.has(p));
        if(!blok.has(p)) ops.set(i,pripremi(p,posle[i],sada));
    });
    const lista=[...ops.values()];
    const br=k=>lista.filter(o=>Object.hasOwn(o.update.$set,k)).length;
    assert(ops.size===21 && br('cloudPotvrde')===18 && br('revizijaTokena')===18 &&
        br('revizijaVeza')+lista.filter(o=>o.broj && o.filter.revizijaVeza?.$exists===false).length===19);
    console.log('Plan', {profili:ops.size,zasticeni:blok.size,rezervacije:s.rezervacije,istekli:s.istekliZahtevi,
        revizijeVeza:lista.filter(o=>o.broj).length,cloudPotvrde:br('cloudPotvrde'),revizijaTokena:br('revizijaTokena')});
    return ops;
}
async function posleUpisa(db,session,pre,ops,sada) {
    const posle=await citaj(db,session);
    uporedi(pre,posle,ops);
    const {s,r}=provera4(posle,sada);
    assert(!s.rezervacije && !s.istekliZahtevi && !r.istekli);
    const [a]=await db.collection('igracs').aggregate(simulacija(),{session}).toArray();
    assert(a.kandidati===0 && a.vecVerzionisani===21 && !a.nepravilnaStruktura);
    return {verzionisani:a.vecVerzionisani,preostalo:a.kandidati+s.rezervacije+s.istekliZahtevi,
        veze:r.prijateljskeVeze,plasmani:r.plasmani,zasticeni:s.zasticeni};
}
async function pokreni(rezim,id,hash) {
    assert(['--pregled','--primeni','--proveri'].includes(rezim) && process.argv.length===5);
    const par=putanje(id);
    assert.equal(createHash('sha256').update(fs.readFileSync(par.kopija)).digest('hex'),hash);
    const data=ucitaj(par);
    const sn=procitaj(data);
    data.fill(0);
    const pre=Object.fromEntries(imena.map(k=>[k,sn.redovi[k].map(x=>Buffer.from(x,'base64'))]));
    const uri=require('dotenv').parse(fs.readFileSync(path.join(__dirname,'../.env'))).MONGO_URI;
    assert(/^mongodb\+srv:\/\/[^/]+\.mongodb\.net\/zemljopis_db(?:\?|$)/i.test(uri));
    const client=new MongoClient(uri,{retryWrites:false,serverSelectionTimeoutMS:10000});
    try {
        await client.connect();
        const db=client.db('zemljopis_db');
        const meta=await struktura(db);
        assert.deepEqual(meta.indeksi,sn.indeksi);
        const sada=+(await db.command({hello:1})).localTime;
        assert(Number.isFinite(sada));
        const pregled=async fn=>client.withSession({snapshot:true},fn);
        let ops;
        if(rezim==='--proveri') {
            const {profili,posle,blok}=provera4(pre,sada);
            ops=new Map();
            profili.forEach((p,i)=>{if(!blok.has(p))ops.set(i,pripremi(p,posle[i],sada));});
        } else {
            ops=await pregled(async session=>{
                uporedi(pre,await citaj(db,session),new Map());
                return planiraj(db,session,pre,sada);
            });
            if(rezim==='--pregled') return;
            await client.withSession(async session=>{
                session.startTransaction({readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});
                try {
                    uporedi(pre,await citaj(db,session),new Map());
                    const rezultat=await db.collection('igracs').bulkWrite([...ops.values()].map(({filter,update})=>
                        ({updateOne:{filter,update,upsert:false}})),{ordered:true,session});
                    assert.equal(rezultat.matchedCount,ops.size);
                    assert.equal(rezultat.modifiedCount,ops.size);
                    await posleUpisa(db,session,pre,ops,sada);
                    await session.commitTransaction();
                    console.log('Potvrđena transakcija',rezultat.modifiedCount);
                } catch(e) {
                    if(session.inTransaction()) await session.abortTransaction();
                    throw e;
                }
            });
        }
        console.log('Kontrola',await pregled(session=>posleUpisa(db,session,pre,ops,sada)));
        assert.deepEqual(await struktura(db),meta);
    } finally {await client.close();}
}
if(require.main===module) pokreni(...process.argv.slice(2)).catch(e=>{
    console.error('Zaustavljeno',e.name,Number.isInteger(e.code)?e.code:'',e.stack?.match(/migracija-34.cjs:\d+/g)?.slice(0,4));
    process.exitCode=1;
});
module.exports={pripremi,proveriRed};
