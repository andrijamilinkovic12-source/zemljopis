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
assert.equal(new I().tokeni,5);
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
    if(op==='$literal') return args;
    if(!op.startsWith('$')) return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,izraz(v,p)]));
    const [a,b,c] = izraz(args,p);
    switch(op) {
        case '$ifNull':return a??b;
        case '$cond':return a?b:c;
        case '$eq':return a===b;
        case '$and':return a&&b;
        case '$lt':return a<b;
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
    if(f.soloRezervacija===null && p.soloRezervacija) return null;
    if(f['povratiTokena.id'] && p.povratiTokena?.some(r=>r.id===f['povratiTokena.id'].$ne)) return null;
    if(f['soloRezervacija.id'] && p.soloRezervacija?.id!==f['soloRezervacija.id']) return null;
    const rok=f['soloRezervacija.istice'];
    if(rok && !(rok.$gt ? p.soloRezervacija.istice>rok.$gt : p.soloRezervacija.istice===rok)) return null;
    for (const k of ['soloNaplate','nagradjeneReklame'])
        if (f[k] && p[k].includes(f[k].$ne)) return null;
    if (f.nagradjeneReklame) {
        assert.equal(f.tokeni.$lt,5);
        assert.equal(f.$or[1].brojDopuna.$lt,3);
        if (p.tokeniDatum!==f.tokeniDatum || p.tokeni>=5 || (p.datumDopuna===danas && p.brojDopuna>=3)) return null;
    } else if (f.$or && p.tokeniDatum===danas && !p.tokeni) return null;
    primeni(p,u);
    return klon(p);
};
I.findOne = async f => {
    const p=db[f._id];
    return p.soloNaplate.includes(f.soloNaplate)||p.nagradjeneReklame.includes(f.nagradjeneReklame)?klon(p):null;
};
I.updateMany = async (f,u)=>{for(const id of f._id.$in) if(!db[id].povratiTokena?.some(r=>r.id===f['povratiTokena.id'].$ne)) primeni(db[id],u);};
const solo = {playerId:'A',partijaId:'solo_'+randomUUID()};
const rezervisi=()=>zahtev('potrosiTokenZaSolo',solo);
const potvrdi=()=>zahtev('potvrdiSoloPocetak',solo);
const plati=async()=>{const r=await rezervisi();return r.rezervisano?potvrdi():r;};
await Promise.all([plati(),plati()]);
assert.equal((await plati()).tokeni,2);
assert.equal(db.A.revizijaTokena,1);
assert.equal((await zahtev('potrosiTokenZaSolo',{...solo,playerId:'B'})).uspeh,false);
const nagrada = {playerId:'A',datum:danas,potvrda:{id:'reklama-1',test:true}};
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

const dopuna = id => zahtev('preuzmiTokenNagradu',{playerId:'A',datum:danas,potvrda:{id,test:true}});
db.A.tokeni=0;
assert.equal((await dopuna('reklama-2')).dopune,2);
assert.equal((await dopuna('reklama-3')).dopune,3);
assert.equal((await dopuna('reklama-3')).tokeni,2);
assert.equal((await dopuna('reklama-4')).kod,'LIMIT_DOPUNE');
db.A.datumDopuna=db.A.tokeniDatum='2001-01-01';
assert.equal((await dopuna('reklama-5')).kod,'LIMIT_DOPUNE');
solo.partijaId='solo_'+randomUUID();
assert.equal((await plati()).tokeni,4);
assert.equal((await dopuna('reklama-6')).tokeni,5);
assert.equal(db.A.brojDopuna,1);
const stanjePre=klon(db.A);
assert.equal((await zahtev('preuzmiTokenNagradu',{...nagrada,datum:'2001-01-01',potvrda:{id:'stara-reklama',test:true}})).kod,'DOPUNA_ISTEKLA');
assert.deepEqual(db.A,stanjePre);
assert.equal((await zahtev('stanjeTokena',{playerId:'A'})).stanje,5);
for (const [status,pre,posle] of [['vracen',4,5],['puno',5,5],['obnovljeno',3,3]]) {
    solo.partijaId='solo_'+randomUUID();
    assert.ok((await rezervisi()).rezervisano);
    assert.ok((await rezervisi()).rezervisano);
    assert.equal(db.A.tokeni,4);
    assert.ok(!db.A.soloNaplate.includes(solo.partijaId));
    db.A.tokeni=pre;
    db.A.soloRezervacija.istice=Date.now()-10;
    if(status==='obnovljeno') db.A.soloRezervacija.datum='2001-01-01';
    const istek=klon({...db.A,_id:'A'});
    await Promise.all([api.naplate.oslobodiSolo(istek),api.naplate.oslobodiSolo(istek)]);
    assert.equal(db.A.tokeni,posle);
    assert.equal(db.A.povratiTokena.filter(p=>p.id===solo.partijaId).length,1);
    assert.equal(db.A.povratiTokena.at(-1).status,status);
    assert.equal((await potvrdi()).kod,'SOLO_ISTEKLO');
    assert.equal((await rezervisi()).kod,'SOLO_ISTEKLO');
    db.A.tokeni=5;
}
solo.partijaId='solo_'+randomUUID();
await rezervisi();
const nacrt=klon({...db.A,_id:'A'});
await Promise.all([potvrdi(),potvrdi()]);
nacrt.soloRezervacija.istice=Date.now()-1;
assert.equal(await api.naplate.oslobodiSolo(nacrt),null);
assert.equal(db.A.soloNaplate.filter(id=>id===solo.partijaId).length,1);
assert.equal(db.A.tokeni,4);
// Bez pravih reklamnih servisa. Provera potpisa i zabrana simulacije izvan testa.
const {publicKey, privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const env={NODE_ENV:'production',ZEMLJOPIS_TEST_MODE:'true',
    ZEMLJOPIS_REKLAME_JAVNI_KLJUC:publicKey.export({type:'spki',format:'pem'})};
const rezimi=(await import('../rezimi.js')).default;
const produkcija=runInNewContext(readFileSync(new URL('../ekonomija.js',import.meta.url),'utf8')+
    '\nmodule.exports',{module:{},process:{env},require:id=>id==='./rezimi'?{pravila:()=>rezimi.pravila(env)}:awaitedCrypto,Buffer});
assert.equal(produkcija.simulacija,false);
assert.equal(produkcija.proveriReklamu(nagrada.potvrda,'A','token',''),false);
const id='synthetic-receipt';
const potpis=sign('sha256',Buffer.from(JSON.stringify([id,'A','mec3','partija'])),privateKey).toString('base64');
assert.ok(produkcija.proveriReklamu({id,potpis},'A','mec3','partija'));
assert.equal(produkcija.proveriReklamu({id,potpis},'B','mec3','partija'),false);
assert.equal(produkcija.proveriReklamu({id,potpis},'A','mec2','partija'),false);
assert.equal(produkcija.proveriReklamu({id,potpis},'A','mec3','druga'),false);
const tokenPotpis=sign('sha256',Buffer.from(JSON.stringify([id,'A','token',danas])),privateKey).toString('base64');
assert.ok(produkcija.proveriReklamu({id,potpis:tokenPotpis},'A','token',danas));
assert.ok(!produkcija.proveriReklamu({id,potpis:tokenPotpis},'A','token','2001-01-01'));

mongoose.model('LigaStanje').findOne=async()=>({aktivniCiklus:'2026-Q4'});
I.updateMany=async()=>{};
const put={dukati:500,nagradjenePartije:[],prazneSoloRunde:[],sezonskiCiklus:'2026-Q4',sezonskiPojmovi:0,svaVremenaPojmovi:0,
    kvartalniObradjeniDogadjaji:[],redPuta:[]};
I.findById=async()=>klon({...put,soloNaplate:db.A.soloNaplate,soloKvartali:db.A.soloKvartali});
I.exists=async f=>db.A.soloNaplate.includes(f.soloNaplate);
I.updateOne=async(f,u)=>{
    if(u.$addToSet) put.redPuta.push(u.$addToSet.redPuta);
    if(u.$pull) put.redPuta=put.redPuta.filter(p=>p.id!==u.$pull.redPuta.id);
    return {matchedCount:1};
};
I.findOneAndUpdate=async(f,u)=>{
    if(greska) throw Error('baza');
    if (f.nagradjenePartije) {
        if (put.nagradjenePartije.includes(f.nagradjenePartije.$ne)) return null;
        primeni(put,u);
        return klon(put);
    }
    const k=f.kvartalniObradjeniDogadjaji.$ne;
    if(put.kvartalniObradjeniDogadjaji.includes(k)||f.sezonskiPojmovi!==put.sezonskiPojmovi) return null;
    assert.equal(u.$push.kvartalniObradjeniDogadjaji.$slice,undefined);
    put.kvartalniObradjeniDogadjaji.push(k);
    if (u.$addToSet?.prazneSoloRunde) put.prazneSoloRunde.push(k);
    for(const [polje,v] of Object.entries(u.$inc)) put[polje]=(put[polje]||0)+v;
    return klon(put);
};
const unos=dogadjajId=>zahtev('dodajPojmove',{playerId:'A',broj:2,dogadjajId});
for(const invalid of [undefined,'partija_abc_abc:r1','online_test:r1','kviz:a','solo_nepoznato:r2',solo.partijaId+':r7'])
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
const runda = n => zahtev('dodajPojmove',{playerId:'A',broj:0,dogadjajId:solo.partijaId+':r'+n});
for(let i=2;i<6;i++) assert.ok((await runda(i)).uspeh);
assert.equal(put.dukati,500);
await runda(6);
await runda(6);
assert.equal(put.dukati,520);
solo.partijaId='solo_'+randomUUID();
db.A.soloNaplate.push(solo.partijaId);
for(let i=1;i<=6;i++) await runda(i);
assert.equal(put.dukati,520);
const mec={zavrseneSveRunde:true,tacniPoRundama:{A:{1:2},B:{1:1}},pobednikPlayerIds:['A']};
assert.equal(api.nagradaZaMec(mec,'A'),40);
assert.equal(api.nagradaZaMec(mec,'B'),30);
assert.equal(api.nagradaZaMec(mec,'C'),0);
assert.equal(api.nagradaZaMec({...mec,zavrseneSveRunde:false},'A'),0);
assert.equal(api.nagradaZaMec({...mec,pobednikPlayerIds:['A','B']},'A'),40);
assert.equal(api.nagradaZaMec({zavrsenKviz:true,rezultati:{A:{ukupnoPoena:1}}},'A'),30);
assert.equal(api.nagradaZaMec({zavrsenKviz:true,rezultati:{}},'A'),0);
for (const [id,n] of [['a',40],['a',40],['b',30],['c',30],['d',40],['e',20]]) {
    await api.nagradiPartiju('A',id,danas,n);
}
assert.equal(put.dukati,600);
await api.nagradiPartiju('A','e','2030-01-01',20);
assert.equal(put.dukati,600);
await api.nagradiPartiju('A','f','2030-01-01',20);
assert.equal(put.dukati,620);
put.sezonskiPojmovi=11999;
const preKasnih=put.svaVremenaPojmovi;
for (const [id,broj,ciklus] of [['kviz:stari',40,'2026-Q3'],['online_stari:r2',7,'2026-Q3'],['online_bez:r1',2,null]]) {
    const p={bazaId:'A',playerId:'A',id,broj,ciklus};
    assert.ok((await api.obradiPosaoPuta(p)).statistika.samoUkupno);
    assert.ok((await api.obradiPosaoPuta(p)).duplikat);
}
const staraPartija='solo_'+randomUUID();
db.A.soloNaplate.push(staraPartija);
db.A.soloKvartali.push({id:staraPartija,ciklus:'2026-Q3'});
assert.ok((await unos(staraPartija+':r1')).statistika.samoUkupno);
assert.ok((await unos(staraPartija+':r1')).duplikat);
assert.equal(put.sezonskiPojmovi,11999);
assert.equal(put.svaVremenaPojmovi,preKasnih+51);
assert.equal(put.dukati,620);
let proslave=0;
I.updateOne=async f=>{
    assert.equal(f.trofejiPuta,'2026-Q4');
    assert.equal(f.proslavePuta.$ne,'2026-Q4');
    return {modifiedCount:proslave++ ? 0 : 1};
};
const slavi=()=>zahtev('potvrdiProslavuPuta',{playerId:'A',ciklus:'2026-Q4'});
assert.equal((await Promise.all([slavi(),slavi()])).filter(o=>o.uspeh).length,1);
assert.equal((await zahtev('potvrdiProslavuPuta',{playerId:'B',ciklus:'2026-Q4'})).uspeh,false);
assert.equal(mongoose.connection.readyState,0);

// Pokretanje samo definicija, bez Game.init i bez mreže.
const read = f=>readFileSync(new URL('../www/'+f+'.js',import.meta.url),'utf8');
const podaci=new Map();
const localStorage={getItem:k=>podaci.get(k)??null,setItem:(k,v)=>podaci.set(k,String(v)),removeItem:k=>podaci.delete(k)};
const noop=()=>{};
function uredjaj() {
    const paketi=[], poruke=[];
    const ctx={BazaPodataka:{izvuciSlovo:()=> 'A'},localStorage,crypto:{randomUUID},window:{location:{}},noop,
        document:{getElementById:()=>null,querySelector:()=>null,addEventListener:noop},
        setTimeout:noop,clearTimeout:noop,
        PodesavanjaManager:{postavke:{playerId:'A',tema:'drzava'},zahtevajProfil:()=>true,
            snimiULokalnuMemoriju:noop,primeniPostavkeGlobalno:noop},
        UIManager:{azurirajKonacniBonus:o=>poruke.push(o),prikaziObavestenje:(...p)=>poruke.push(p)},
        veza:{connected:true,timeout(){return this;},emit(...args){paketi.push(args);}}};
    const moduli=runInNewContext(['termini','tokeni','sinhronizacija','riznica','trofeji','kvartalninivo','ekspedicije','dnevniizazov']
        .map(read).join('\n')+'\n'+read('game').split('Game.init();')[0]+`
        Game.socket=veza;
    Game.porukaVeze=noop;
        const t=TokeniManager,q=KvartalniNivoManager,s=SinhronizacijaManager,r=RiznicaManager,f=TrofejiManager;
        q.azurirajBedzUMeniju=t.azurirajPrikaz=r.primeniSkinTastature=r.azurirajPrikazDukata=noop;
        Object.assign(s,{spreman:true,playerId:'A'});
        ({g:Game,t,q,s,r,f,d:DnevniIzazovManager,p:PodesavanjaManager})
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
const odlozen=u.paketi.shift();
u.p.postavke.playerId='B'; u.s.generacijaProfila++;
u.p.postavke.playerId='A'; u.s.generacijaProfila++;
odlozen[2](null,{uspeh:true,playerId:'A',partijaId:prvi[1].partijaId,rezervisano:true,tokeni:0,datum:danas,revizija:99});
assert.equal(u.paketi.length,0);
assert.equal(u.t.tokeni,5);
{
    const v=uredjaj(), zahtev=prvi[1];
    v.g.pokreniIgru('solo');
    const rez=v.paketi.shift();
    const o={...zahtev,uspeh:true,rezervisano:true,datum:danas,tokeni:4,revizija:1,dopune:0};
    rez[2](null,o);
    const potvrda=v.paketi.shift();
    assert.equal(potvrda[0],'potvrdiSoloPocetak');
    assert.equal(potvrda[1].partijaId,zahtev.partijaId);
    potvrda[2](new Error('prekid potvrde'));
    const w=uredjaj();
    w.g.pokreniIgru('solo');
    const oporavak=w.paketi.shift();
    assert.equal(oporavak[1].partijaId,zahtev.partijaId);
    let pokrenuto=0;
    w.g.pokreniIgru=(mod,slovo,p)=>{assert.equal(slovo,'A');assert.equal(p.partijaId,zahtev.partijaId);pokrenuto++;};
    oporavak[2](null,{...o,rezervisano:false});
    assert.equal(pokrenuto,1);
    assert.equal(w.paketi.length,0);
}
u=uredjaj();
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
for(const [vrsta,cilj] of [['dnevni',danas],['mec2','jedan'],['mec3','drugi'],['token','']]) {
    await new Promise((resolve,reject)=>u.t.prikaziReklamu(vrsta==='mec2'?'interstitial':'rewarded',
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
u.paketi.forEach(x=>x[2](null,{uspeh:true,tokeni:2,datum:danas,revizija:5,
    datumId:x[1].datumId,dukati:560,rezultat:{x2Preuzet:true,x2BonusDukata:60,ukupnoDukata:120},
    playerId:'A',partijaId:x[1].partijaId,osnovica:5,mnozilac:x[1].mnozilac,
    statistika:{sezonskiPojmovi:10,svaVremenaPojmovi:20}}));
assert.equal(u.t.nagrade().length,0);

podaci.clear();
u=uredjaj();
{
    const {d,t,s,r,p,paketi}=u;
    assert.equal(t.dostupanDnevniBonus(danas),false);
    t.reklameDostupne=true;
    t.postaviAdapterReklama({prikaziRewarded:prikazi,privatnostSpremna:()=>true,dostupna:()=>false});
    assert.equal(t.dostupanDnevniBonus(danas),false);
    t.postaviAdapterReklama({prikaziRewarded:prikazi});
    assert.equal(t.dostupanDnevniBonus(danas),false);
    t.postaviAdapterReklama({prikaziRewarded:prikazi,privatnostSpremna:()=>true});
    assert.equal(t.dostupanDnevniBonus(danas),true);
    t.reklameDostupne=false;
    const potvrda={id:'test-dnevni',potpis:'sinteticki'};
    t.upisiRed([{vrsta:'dnevni',cilj:danas,potvrda}]);
    assert.equal(t.dostupanDnevniBonus(danas),true);
    const rezultat={osvojenoDukata:60,x2Preuzet:false};
    Object.assign(d,{datumRezimea:danas,poslednjiRezultat:{...rezultat},dnevniPodaci:{datumId:danas,odigrano:true,rezultat}});
    const o={uspeh:true,datumId:danas,playerId:'A',revizija:10,dukati:560,
        rezultat:{x2Preuzet:true,x2BonusDukata:60,ukupnoDukata:120}};
    const kasni=d.duplirajDnevnuNagradu();
    p.postavke.playerId='B';s.generacijaProfila++;
    p.postavke.playerId='A';s.generacijaProfila++;
    paketi.shift()[2](null,o);
    await kasni;
    assert.equal(t.nagrade().length,1);
    assert.equal(rezultat.x2Preuzet,false);
    d.x2PreuzimanjeUToku=false;
    const prekid=d.duplirajDnevnuNagradu();
    paketi.shift()[2](new Error('prekid'));
    await prekid;
    assert.equal(t.nagrade().length,1);
    t.oporaviNagrade();
    paketi.shift()[2](null,o);
    assert.equal(t.nagrade().length,0);
    assert.equal(rezultat.x2Preuzet,true);
    assert.equal(d.poslednjiRezultat.x2Preuzet,true);
    assert.equal(r.dukati,560);
    const stari='2020-01-01';
    t.upisiRed([{vrsta:'dnevni',cilj:stari,potvrda}]);
    t.oporaviNagrade();
    paketi.shift()[2](null,{...o,datumId:stari,dukati:590,revizija:11,rezultat:{x2Preuzet:true,x2BonusDukata:30}});
    assert.equal(r.dukati,590);
    assert.equal(d.poslednjiRezultat.x2BonusDukata,60);
    assert.equal(t.nagrade().length,0);
    t.upisiRed([{vrsta:'dnevni',cilj:stari,potvrda}]);
    for(const trajno of [false,true]) {
        t.oporaviNagrade();
        paketi.shift()[2](null,{uspeh:false,trajno,playerId:'A',datumId:stari});
        assert.equal(t.nagrade().length,trajno?0:1);
    }
}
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
podaci.clear();
u=uredjaj();
const kljuc='zemljopis_nagrade_A';
podaci.set(kljuc,'{');
assert.equal(u.t.nagrade().length,0);
assert.equal(podaci.get(kljuc+'_osteceno'),'{');
u.t.reklameDostupne=true;
assert.equal(u.t.dostupanBonus(2,'test'),false);
u.t.postaviAdapterReklama({prikaziRewarded:prikazi,privatnostSpremna:()=>true});
assert.equal(u.t.dostupanBonus(2,'test'),false);
assert.equal(u.t.dostupanBonus(3,'test'),true);
const ceka={vrsta:'mec5',cilj:'test',potvrda:{test:true,id:randomUUID()}};
podaci.set(kljuc,JSON.stringify([null,{},ceka]));
assert.equal(u.t.nagrade().length,1);
assert.equal(u.t.dostupanBonus(2,'test'),true);
assert.equal(u.t.dostupanBonus(3,'test'),false);
const uspeh={uspeh:true,partijaId:'test',playerId:'A',osnovica:5,mnozilac:2,
    statistika:{sezonskiPojmovi:10,svaVremenaPojmovi:15}};
let primljeno=0;
u.q.primiMojePodatke=()=>primljeno++;
u.t.oporaviNagrade();
const kasni=u.paketi.shift()[2];
u.p.postavke.playerId='B';
u.s.generacijaProfila++;
u.t.sesija={};
u.t.oporavlja=false;
u.p.postavke.playerId='A';
u.s.generacijaProfila++;
kasni(null,uspeh);
assert.equal(primljeno,0);
assert.equal(u.t.nagrade().length,1);
Object.assign(u.g,{partijaId:'test',trenutniMod:'multi'});
for(const o of [{kod:'CEKA_OBRACUN'},{...uspeh,playerId:'B'},{...uspeh,partijaId:'drugi'}]){
    u.t.oporaviNagrade();
    u.paketi.shift()[2](null,o);
    assert.equal(u.t.nagrade().length,1);
    assert.equal(primljeno,0);
}
u.t.oporaviNagrade();
u.paketi.shift()[2](null,uspeh);
assert.equal(u.t.nagrade().length,0);
assert.equal(u.poruke.at(-1).status,'preuzet');
assert.equal(primljeno,1);
for(const kod of ['NEMA_PRAVA','NEPOTVRDJENA_REKLAMA']){
    u.t.upisiRed([ceka]);
    u.t.oporaviNagrade();
    u.paketi.shift()[2](null,{uspeh:false,kod});
    assert.equal(u.t.nagrade().length,0);
}
console.log('OK ekonomija — naplate, oporavak, potvrde i redosled');
