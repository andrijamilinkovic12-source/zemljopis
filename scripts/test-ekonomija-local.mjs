import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { EventEmitter } from 'node:events';
import * as awaitedCrypto from 'node:crypto';
import { generateKeyPairSync, sign, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config = () => ({});
Object.assign(process.env, { ZEMLJOPIS_TEST_MODE:'true', NODE_ENV:'test',
    MONGO_URI:'mongodb://127.0.0.1/synthetic', KVARTALNI_TEST_CIKLUS:'2026-Q4' });
const { ekonomijaTestApi: api, duelTestApi:{ io, onlineIgraci } } = (await import('../server.js')).default;
const I = mongoose.model('Igrac'), R = mongoose.model('RezervacijaTokena');
const danas = new I().tokeniDatum;
assert.equal(mongoose.connection.readyState,0);
const socket = Object.assign(new EventEmitter(), {id:'tester',data:{}});
for (const init of io.of('/').listeners('connection')) init(socket);
onlineIgraci.tester = { id:'tester', playerId:'A', bazaId:'A' };
async function zahtev(ime,p) {
    let rezultat;
    await socket.listeners(ime)[0](p,r=>rezultat=r);
    return rezultat;
}
const klon = v => structuredClone(v);
const igraci = ['A','B'].map(id=>({id,bazaId:id,playerId:id}));
let db = Object.fromEntries(igraci.map(({id})=>[id,{tokeniDatum:danas,tokeni:3,soloNaplate:[],nagradjeneReklame:[]}]));
let rezervacije = {}, greska = false;
mongoose.connection.transaction = async fn => {
    const pre=klon({db,rezervacije});
    try {await fn({});} catch(e) { ({db,rezervacije}=pre); throw e; }
};
R.create = async ([r])=>{rezervacije[r._id]=r;};
R.deleteOne = async ({_id})=>{delete rezervacije[_id];};
R.findOneAndDelete = async ({_id})=>{const r=rezervacije[_id];delete rezervacije[_id];return r;};
R.find = ()=>({limit:()=>({lean:()=>Object.values(rezervacije)})});
// Izvršavamo samo izraze koje koristi atomski obračun tokena.
function izraz(x,p) {
    if (typeof x==='string' && x.startsWith('$')) return p[x.slice(1)];
    if (!x || typeof x!=='object') return x;
    if (Array.isArray(x)) return x.map(v=>izraz(v,p));
    const [op,args] = Object.entries(x)[0];
    const [a,b,c] = izraz(args,p);
    switch(op) {
        case '$ifNull':return a??b;
        case '$cond':return a?b:c;
        case '$eq':return a===b;
        case '$subtract':return a-b;
        case '$add':return a+b;
        case '$min':return Math.min(a,b);
        case '$concatArrays':return a.concat(b);
        default:throw Error(op);
    }
}
function primeni(p,update) {
    Object.assign(p,Object.fromEntries(Object.entries(update[0].$set).map(([k,v])=>[k,izraz(v,p)])));
}
I.findById = async id=>klon(db[id]);
I.findOneAndUpdate = async (f,u)=>{
    if (greska && f._id==='B') throw Error('prekid');
    const p=db[f._id];
    for (const k of ['soloNaplate','nagradjeneReklame'])
        if (f[k] && p[k].includes(f[k].$ne)) return null;
    if (f.$or && p.tokeniDatum===danas && !p.tokeni) return null;
    primeni(p,u);
    return klon(p);
};
I.findOne = async f => {
    const p=db[f._id];
    return p.soloNaplate.includes(f.soloNaplate)||p.nagradjeneReklame.includes(f.nagradjeneReklame)?klon(p):null;
};
I.updateMany = async (f,u)=>{for(const id of f._id.$in) if(db[id].tokeniDatum===f.tokeniDatum) primeni(db[id],u);};
const solo = {playerId:'A',partijaId:'solo_'+randomUUID()};
const plati=()=>zahtev('potrosiTokenZaSolo',solo);
await Promise.all([plati(),plati()]);
assert.equal((await plati()).tokeni,2);
assert.equal(db.A.revizijaTokena,1);
assert.equal((await zahtev('potrosiTokenZaSolo',{...solo,playerId:'B'})).uspeh,false);
const nagrada = {playerId:'A',potvrda:{id:'reklama-1',test:true}};
const dodaj=()=>zahtev('preuzmiTokenNagradu',nagrada);
assert.equal((await zahtev('preuzmiTokenNagradu',{playerId:'A'})).uspeh,false);
await Promise.all([dodaj(),dodaj()]);
assert.equal(db.A.tokeni,3);
solo.partijaId='solo_'+randomUUID();
await plati();
await dodaj();
assert.equal(db.A.tokeni,2);
assert.equal(db.A.revizijaTokena,3);
const grupa = (start=()=>{},spremni=()=>true)=>api.naplate.grupa(igraci,spremni,start);
const salda = ()=>[db.A.tokeni,db.B.tokeni];
greska=true;
await assert.rejects(grupa());
greska=false;
assert.deepEqual(salda(),[2,3]);
db.B.tokeni=0;
assert.equal((await grupa()).bezTokena.id,'B');
assert.deepEqual(salda(),[2,0]);
db.B.tokeni=3;
let n=0;
await assert.rejects(grupa(()=>assert.fail(),()=>++n===1));
assert.deepEqual(salda(),[2,3]);
await assert.rejects(grupa(()=>{throw Error('start');}));
assert.deepEqual(salda(),[2,3]);
assert.ok((await grupa()).uspeh);
assert.deepEqual(salda(),[1,2]);
rezervacije.prekid={_id:'prekid',igraci:['A','B'],datum:danas};
await api.naplate.oporavi();
await api.naplate.oporavi();
assert.deepEqual(salda(),[2,3]);

// Bez pravih reklamnih servisa. Provera potpisa i zabrana simulacije izvan testa.
const {publicKey, privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const env={NODE_ENV:'production',ZEMLJOPIS_TEST_MODE:'true',
    ZEMLJOPIS_REKLAME_JAVNI_KLJUC:publicKey.export({type:'spki',format:'pem'})};
const produkcija=runInNewContext(readFileSync(new URL('../ekonomija.js',import.meta.url),'utf8')+
    '\nmodule.exports',{module:{},process:{env},require:()=>awaitedCrypto,Buffer});
assert.equal(produkcija.simulacija,false);
assert.equal(produkcija.proveriReklamu(nagrada.potvrda,'A','token',''),false);
const id='synthetic-receipt';
const potpis=sign('sha256',Buffer.from(JSON.stringify([id,'A','mec10','partija'])),privateKey).toString('base64');
assert.ok(produkcija.proveriReklamu({id,potpis},'A','mec10','partija'));
assert.equal(produkcija.proveriReklamu({id,potpis},'B','mec10','partija'),false);
assert.equal(produkcija.proveriReklamu({id,potpis},'A','mec5','partija'),false);
assert.equal(produkcija.proveriReklamu({id,potpis},'A','mec10','druga'),false);

mongoose.model('LigaStanje').findOne=async()=>({aktivniCiklus:'2026-Q4'});
I.updateMany=async()=>{};
const put={sezonskiCiklus:'2026-Q4',sezonskiPojmovi:0,svaVremenaPojmovi:0,
    kvartalniObradjeniDogadjaji:[],redPuta:[]};
I.findById=async()=>klon(put);
I.exists=async f=>db.A.soloNaplate.includes(f.soloNaplate);
I.updateOne=async(f,u)=>{
    if(u.$addToSet) put.redPuta.push(u.$addToSet.redPuta);
    if(u.$pull) put.redPuta=put.redPuta.filter(p=>p.id!==u.$pull.redPuta.id);
    return {matchedCount:1};
};
I.findOneAndUpdate=async(f,u)=>{
    if(greska) throw Error('baza');
    const k=f.kvartalniObradjeniDogadjaji.$ne;
    if(put.kvartalniObradjeniDogadjaji.includes(k)||f.sezonskiPojmovi!==put.sezonskiPojmovi) return null;
    assert.equal(u.$push.kvartalniObradjeniDogadjaji.$slice,undefined);
    put.kvartalniObradjeniDogadjaji.push(k);
    for(const [polje,v] of Object.entries(u.$inc)) put[polje]=(put[polje]||0)+v;
    return klon(put);
};
const unos=dogadjajId=>zahtev('dodajPojmove',{playerId:'A',broj:2,dogadjajId});
for(const invalid of [undefined,'online_test:r1','kviz:a','solo_nepoznato:r2',solo.partijaId+':r7'])
    assert.equal((await unos(invalid)).uspeh,false);
assert.ok((await unos(solo.partijaId+':r1')).uspeh);
const posao={id:'kviz:test',bazaId:'A',playerId:'A',broj:15};
greska=true;
await assert.rejects(api.sacuvajRezultatPuta(posao));
assert.equal(put.redPuta[0].id,posao.id);
greska=false;
await api.obradiPosaoPuta({...put.redPuta[0],bazaId:'A',playerId:'A'});
assert.equal(put.redPuta.length,0);
for(let i=0;i<305;i++) await api.dodajKvartalnePojmoveZaIgraca('A',1,'online_test'+i+':r1');
assert.ok((await api.obradiPosaoPuta(posao)).duplikat);
assert.equal(put.svaVremenaPojmovi,322);
assert.equal(mongoose.connection.readyState,0);

// Pokretanje samo definicija, bez Game.init i bez mreže.
const read = f=>readFileSync(new URL('../www/'+f+'.js',import.meta.url),'utf8');
const podaci=new Map();
const localStorage={getItem:k=>podaci.get(k)??null,setItem:(k,v)=>podaci.set(k,String(v)),removeItem:k=>podaci.delete(k)};
const noop=()=>{};
function uredjaj() {
    const paketi=[], poruke=[];
    const ctx={localStorage,crypto:{randomUUID},window:{location:{}},noop,
        document:{getElementById:()=>null,querySelector:()=>null,addEventListener:noop},
        setTimeout:noop,clearTimeout:noop,
        PodesavanjaManager:{postavke:{playerId:'A',tema:'drzava'},zahtevajProfil:()=>true,
            snimiULokalnuMemoriju:noop,primeniPostavkeGlobalno:noop},
        UIManager:{prikaziObavestenje:(...p)=>poruke.push(p)},
        veza:{connected:true,timeout(){return this;},emit(...args){paketi.push(args);}}};
    const moduli=runInNewContext(['tokeni','sinhronizacija','riznica','trofeji','kvartalninivo','ekspedicije','dnevniizazov']
        .map(read).join('\n')+'\n'+read('game').split('Game.init();')[0]+`
        Game.socket=veza;
        const t=TokeniManager,q=KvartalniNivoManager,s=SinhronizacijaManager,r=RiznicaManager,f=TrofejiManager;
        q.azurirajBedzUMeniju=t.azurirajPrikaz=r.primeniSkinTastature=r.azurirajPrikazDukata=noop;
        Object.assign(s,{spreman:true,playerId:'A'});
        ({g:Game,t,q,s,r,f,p:PodesavanjaManager})
        `,ctx);
    return {...moduli,paketi,poruke};
}
let u=uredjaj();
u.g.pokreniIgru('solo');
const prvi=u.paketi.shift();
prvi[2](new Error('prekid'));
u=uredjaj();
u.g.pokreniIgru('solo');
assert.equal(u.paketi[0][1].partijaId,prvi[1].partijaId);
u.t.postaviServerskoStanje(1,danas,4);
u.t.postaviServerskoStanje(3,danas,3);
assert.equal(u.t.tokeni,1);
assert.ok(u.q.prihvatiRedosled({ciklus:'2026-Q4',sezonskiPojmovi:8,svaVremenaPojmovi:10}));
assert.ok(!u.q.prihvatiRedosled({ciklus:'2026-Q4',sezonskiPojmovi:7,svaVremenaPojmovi:9}));
assert.ok(u.q.prihvatiRedosled({ciklus:'2027-Q1',sezonskiPojmovi:0,svaVremenaPojmovi:10}));
assert.ok(!u.q.prihvatiRedosled({ciklus:'2026-Q4',sezonskiPojmovi:8,svaVremenaPojmovi:10}));
let oglasi=0;
assert.equal(u.t.prikaziReklamu('rewarded',{vrsta:'token',onUspeh:()=>oglasi++}),false);
assert.equal(oglasi,0);
u.t.reklameDostupne=u.t.testReklame=true;
const prikazi=async()=>({nagradaDodeljena:true,uspeh:true,potvrda:{test:true,id:randomUUID()}});
u.t.postaviAdapterReklama({prikaziRewarded:prikazi,prikaziInterstitial:prikazi});
for(const [vrsta,cilj] of [['dnevni',danas],['mec5','jedan'],['mec10','drugi'],['token','']]) {
    await new Promise((resolve,reject)=>u.t.prikaziReklamu(vrsta==='mec5'?'interstitial':'rewarded',
        {vrsta,cilj,onUspeh:resolve,onNeuspeh:reject}));
}
assert.equal(u.t.nagrade().length,4);
u=uredjaj();
u.p.postavke.playerId='B';
u.t.oporaviNagrade();
assert.equal(u.paketi.length,0);
u.p.postavke.playerId='A';
u.t.oporaviNagrade();
assert.deepEqual(u.paketi.map(x=>x[0]),['dnevniIzazovDuplirajNagradu','preuzmiBonusMeca','preuzmiBonusMeca','preuzmiTokenNagradu']);
const ids=u.paketi.map(x=>x[1].potvrda.id);
u.paketi.forEach(x=>x[2](new Error('potvrda')));
u=uredjaj();
u.t.oporaviNagrade();
assert.deepEqual(u.paketi.map(x=>x[1].potvrda.id),ids);
u.paketi.forEach(x=>x[2](null,{uspeh:true,tokeni:2,datum:danas,revizija:5}));
assert.equal(u.t.nagrade().length,0);

podaci.clear();
u=uredjaj();
u.r.kupiPredmet('efekti','ef_konfete');
assert.equal(u.r.dukati,500);
assert.equal(u.r.podaci.efekti[1].kupljeno,false);
assert.equal(u.poruke.at(-1)[0],'Čeka se potvrda');
const kupovina=u.paketi.shift();
kupovina[2](new Error('prekid'));
u=uredjaj();
u.s.posaljiOdmah();
const ponovo=u.paketi.shift();
assert.equal(ponovo[1].id,kupovina[1].id);
assert.equal(ponovo[1].napredak.operacije[0].id,'ef_konfete');
const stanje={riznica:{dukati:200,podaci:{efekti:[{id:'ef_konfete',kupljeno:true}]}},
    trofeji:[{id:'r1',napredak:1,preuzeto:false}]};
ponovo[2](null,{uspeh:true,sinhronizacija:{revizija:1,napredak:stanje}});
assert.equal(u.r.dukati,200);
assert.ok(u.r.podaci.efekti[1].kupljeno);
u.f.preuzmiNagradu('r1');
assert.equal(u.r.dukati,200);
assert.equal(u.f.podaci[0].preuzeto,false);
const trofej=u.paketi.shift();
assert.equal(trofej[1].napredak.operacije[0].id,'r1');
stanje.trofeji[0].preuzeto=true;
stanje.riznica.dukati=225;
trofej[2](null,{uspeh:true,sinhronizacija:{revizija:2,napredak:stanje}});
assert.equal(u.r.dukati,225);
assert.ok(u.f.podaci[0].preuzeto);
console.log('OK ekonomija — naplate, oporavak, potvrde i redosled');
