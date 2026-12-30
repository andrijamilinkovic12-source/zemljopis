import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config = () => ({});
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI = 'mongodb://127.0.0.1/synthetic';
process.env.NODE_ENV = 'test';
process.env.GOOGLE_AUTH_DEV_MODE = 'true';
process.env.KVARTALNI_TEST_CIKLUS = '2026-Q4';
const { duelTestApi: { io, onlineIgraci } } = (await import('../server.js')).default;
assert.equal(mongoose.connection.readyState, 0);
mongoose.model('ZastitaBrisanja').exists=async()=>false;
const Igrac = mongoose.model('Igrac');
mongoose.model('LigaStanje').findOne = async () => ({aktivniCiklus:'2026-Q4'});
Igrac.updateMany = async () => {};
const uid = 'synthetic-google';
const danas = new Igrac().tokeniDatum;
const identitet = {googleUid:uid};
let baza, kvar, upisi, sesija, redni = 0;
function podaci(p) {
    return new Igrac({nadimak:p.playerId+'Test',...p}).toObject();
}
function postavi(postoji=true) {
    const gost = podaci({ playerId:'A', uredjajGosta:'test', dukati:700, tokeni:3, soloNaplate:['solo_test_001'],nagradjeneReklame:['test_reklama'],datumDopuna:danas,brojDopuna:2, pobede:2, svaVremenaPoeni:4,
        bonusiMeceva:[{partijaId:'stari',mnozilac:5,osnovica:2,runde:[1]},
            {partijaId:'ceka',mnozilac:0,osnovica:4,runde:[3],ciklus:'2026-Q4'}],
        kvartalniObradjeniDogadjaji:['ceka:r3'],
        prveKartice:{'grad-2':'2026-Q3'},arhiva:{'2026-Q3':12000},dnevnikPuta:{'2026-Q3':{poeni:15730,kartice:['grad-2']}},
        trofejiPuta:['2026-Q3'],proslavePuta:['2026-Q3'],sezonskiPojmovi:30, prijatelji:['C','B'], zahteviPrijateljstva:[{playerId:'C'},{playerId:'D'}],
        cloudNapredak:{podesavanja:{tema:'zivotinja',pismo:'cirilica'},riznica:{dukati:8000,podaci:{
            efekti:[{id:'ef_konfete',kupljeno:true,opremljeno:true}],
            tastature:[{id:'tastatura_led',kupljeno:true,opremljeno:true}]}},
            trofeji:[{id:'r1',napredak:2,preuzeto:true}]},
        dnevniIzazov:{datumId:danas,status:'odigrano',odigrano:true,rezultat:{x2Preuzet:true,x2BonusDukata:30}},
        dnevniNiz:{poslednjiDatum:danas,brojDana:5}});
    const cilj = podaci({playerId:'B',avatar:'luna',googleUid:uid,dukati:900,tokeni:1,datumDopuna:danas,brojDopuna:2,pobede:3,
        bonusiMeceva:[{partijaId:'stari',mnozilac:0,osnovica:2,runde:[1]}],
        svaVremenaPoeni:8, prveKartice:{'grad-2':'2026-Q4'},dnevnikPuta:{'2026-Q3':{poeni:110,kartice:['grad-1']}},
        sezonskiPojmovi:12, prijatelji:['C','A'], zahteviPrijateljstva:[{playerId:'D'}],
        dnevniIzazov:{datumId:danas,status:'u_toku'}, cloudNapredak:{
            podesavanja:{tema:'grad',nivoMuzike:1},
            riznica:{dukati:500,podaci:{teme:[{id:'tema_grad',kupljeno:true}],
                tastature:[{id:'tastatura_lava',kupljeno:true,opremljeno:true}]}},
            trofeji:[{id:'r1',napredak:5,preuzeto:false}] }});
    baza = { A:gost, C:podaci({playerId:'C',prijatelji:['A','B'],zahteviPrijateljstva:[{playerId:'A'}]}),
        D:podaci({playerId:'D',zahteviPrijateljstva:[{playerId:'A'},{playerId:'B'}]}) };
    if (postoji) baza.B=cilj;
    kvar=upisi=0;
}
const dokument = p => {
    if (!p) return null;
    const d = Igrac.hydrate(p);
    d.save = async opts => {
        assert.equal(opts.session,sesija);
        if (++upisi===kvar) throw new Error('prekid');
        sesija[d.playerId]=d.toObject();
    };
    return d;
};
const nadji = (db,id) => Object.values(db).find(p=>String(p._id)===String(id));
Igrac.findById = id => ({
    session: async s => dokument(nadji(s,id)),
    then: resolve => resolve(dokument(nadji(baza,id)))
});
Igrac.findOne = async query => dokument(Object.values(baza).find(p=>p.googleUid===query.googleUid));
Igrac.find = () => ({session:async s=>[dokument(s.C),dokument(s.D)]});
Igrac.findOneAndUpdate = async (q,u) => {
    const gost=nadji(baza,q._id);
    if (gost.googleUid || gost.spojenUPlayerId) return null;
    for (const polje of Object.keys(u.$unset || {})) delete gost[polje];
    return Object.assign(gost,u.$set);
};
mongoose.connection.transaction = async fn => {
    sesija=Object.fromEntries(Object.entries(baza).map(([k,v])=>[k,Igrac.hydrate(v).toObject()]));
    await fn(sesija);
    baza=sesija;
};
function klijent() {
    const socket=Object.assign(new EventEmitter(),{id:'test-'+(++redni),data:{}});
    for (const init of io.of('/').listeners('connection')) init(socket);
    onlineIgraci[socket.id]={playerId:'A',bazaId:baza.A._id};
    const zahtev=async (ime,p)=>{
        let rezultat;
        await socket.listeners(ime)[0](p,o=>rezultat=o);
        return rezultat;
    };
    return {socket,pripremi:()=>zahtev('pripremiGooglePovezivanje',identitet),
        akcija:(id,izbor,potvrda)=>zahtev('poveziGoogleNalog',{id,izbor,potvrda,napredak:{riznica:{dukati:99999}}})};
}

postavi(false);
let k=klijent();
assert.equal((await k.akcija('nema','povezi')).uspeh,false);
let p=await k.pripremi();
assert.equal(p.cilj,null);
await k.akcija(p.id,'odustani');
assert.ok(!baza.A.googleUid);
assert.equal((await k.akcija(p.id,'povezi')).uspeh,false);
p=await k.pripremi();
assert.ok((await k.akcija(p.id,'povezi')).uspeh);
assert.equal(baza.A.googleUid,uid);
assert.equal(baza.A.poslednjaGoogleOdluka,p.id);
assert.equal(baza.A.uredjajGosta,undefined);
assert.equal(baza.A.dukati,700);
assert.equal(baza.A.playerId,'A');
assert.equal(baza.A.cloudNapredak.podesavanja.tema,'zivotinja');
assert.ok(baza.A.cloudNapredak.riznica.podaci.tastature.find(a=>a.id==='tastatura_led').opremljeno);
postavi();
k=klijent();
p=await k.pripremi();
assert.equal(p.cilj,'BTest');
assert.ok((await k.akcija(p.id,'odvojeno')).uspeh);
assert.ok(!baza.A.spojenUPlayerId);
assert.equal(baza.A.uredjajGosta,'test');
assert.equal(baza.B.pobede,3);
k=klijent();
p=await k.pripremi();
assert.equal((await k.akcija(p.id,'potvrdi')).uspeh,false);
assert.equal((await k.akcija(p.id,'povezi')).uspeh,false);
const {potvrda,pregled}=await k.akcija(p.id,'spoji');
assert.equal(pregled.dukati,900);
assert.equal(pregled.tokeni,1);
assert.equal(pregled.prijatelji,1);
assert.equal((await k.akcija(p.id,'potvrdi','pogresna')).uspeh,false);
assert.equal(upisi,0);
const izvrsi=()=>k.akcija(p.id,'potvrdi',potvrda);
for (kvar=1;kvar<=4;kvar++) {
    upisi=0;
    const pre=JSON.stringify(baza);
    assert.equal((await izvrsi()).uspeh,false);
    assert.equal(upisi,kvar);
    assert.equal(JSON.stringify(baza),pre);
}
kvar=upisi=0;
const [prvi,drugi]=await Promise.all([izvrsi(),izvrsi()]);
assert.ok(prvi.uspeh);
assert.equal(drugi.uspeh,false);
assert.equal((await izvrsi()).pristup,prvi.pristup);
assert.equal(upisi,4);
const {A,B,C,D}=baza;
assert.equal(A.spojenUPlayerId,'B');
assert.equal(B.poslednjaGoogleOdluka,p.id);
assert.equal(A.uredjajGosta,undefined);
assert.equal(B.nadimak,'BTest');
assert.equal(B.avatar,'luna');
assert.equal(B.dukati,900);
assert.equal(B.cloudNapredak.riznica.dukati,900);
assert.equal(B.tokeni,1);
assert.equal(pregled.teme,B.cloudNapredak.riznica.podaci.teme.filter(t=>t.kupljeno).length);
assert.equal(pregled.preuzeto,B.cloudNapredak.trofeji.filter(t=>t.preuzeto).length);
assert.equal(B.brojDopuna,3);
assert.ok(B.soloNaplate.includes('solo_test_001') && B.nagradjeneReklame.includes('test_reklama'));
assert.equal(B.pobede,5);
assert.equal(B.bonusiMeceva.length,2);
assert.equal(B.bonusiMeceva.find(b=>b.partijaId==='stari').mnozilac,5);
assert.equal(B.bonusiMeceva.find(b=>b.partijaId==='ceka').vlasnik,'A');
assert.ok(B.kvartalniObradjeniDogadjaji.includes('ceka:r3'));
assert.equal(B.svaVremenaPoeni,12);
assert.equal(B.sezonskiPojmovi,30);
assert.equal(B.arhiva['2026-Q3'],15730);
assert.equal(B.prveKartice['grad-2'],'2026-Q3');
assert.equal(B.dnevnikPuta['2026-Q3'].kartice.length,2);
assert.ok(B.proslavePuta.includes('2026-Q3') && B.trofejiPuta.includes('2026-Q3'));
assert.equal(B.dnevniIzazov.rezultat.x2Preuzet,true);
assert.equal(B.dnevneNagrade[danas].preuzeto,true);
assert.equal(B.cloudNapredak.dnevniIzazov.odigrano,true);
assert.equal(B.dnevniNiz.brojDana,5);
assert.equal(B.cloudNapredak.trofeji[0].preuzeto,true);
assert.equal(B.cloudNapredak.trofeji[0].napredak,5);
assert.deepEqual(B.cloudNapredak.podesavanja,{tema:'grad'});
const stvari = B.cloudNapredak.riznica.podaci;
for (const [kat,id] of Object.entries({teme:'tema_grad',tastature:'tastatura_lava',efekti:'ef_nista'}))
    assert.deepEqual(stvari[kat].filter(x=>x.opremljeno && x.kupljeno).map(x=>x.id),[id]);
assert.ok(stvari.efekti.find(x=>x.id==='ef_konfete').kupljeno);
assert.ok(stvari.tastature.find(x=>x.id==='tastatura_led').kupljeno);
assert.deepEqual(C.prijatelji,['B']);
assert.deepEqual(B.prijatelji,['C']);
assert.equal(C.zahteviPrijateljstva.length,0);
assert.deepEqual(B.zahteviPrijateljstva.map(x=>x.playerId),['D']);
assert.deepEqual(D.zahteviPrijateljstva.map(x=>x.playerId),['B']);

postavi();
baza.A.dnevniIzazov.datumId='2001-01-01';
baza.A.dukati=1234;
baza.B.tokeniDatum='2001-01-01';
k=klijent();
p=await k.pripremi();
assert.ok((await k.akcija(p.id,'potvrdi',(await k.akcija(p.id,'spoji')).potvrda)).uspeh);
assert.equal(baza.B.dnevniIzazov.status,'u_toku');
assert.equal(baza.B.dukati,1234);
assert.equal(baza.B.tokeni,5);
assert.equal(mongoose.connection.readyState,0);

postavi();
k=klijent();
p=await k.pripremi();
const odobri=()=>k.akcija(p.id,'spoji');
baza.A.soloRezervacija={id:'test'};
assert.equal((await odobri()).kod,'SOLO_CEKA');
baza.A.soloRezervacija=null;
baza.B.dnevniIzazov.rokAt=Date.now()+60000;
assert.equal((await odobri()).kod,'DNEVNI_CEKA');
delete baza.B.dnevniIzazov.rokAt;
const potvrdi=await odobri();
onlineIgraci.drugi={bazaId:baza.B._id,playerId:'B'};
assert.equal((await k.akcija(p.id,'potvrdi',potvrdi.potvrda)).kod,'DRUGA_SESIJA');
delete onlineIgraci.drugi;
baza.B.cloudRevizija=123;
assert.equal((await k.akcija(p.id,'potvrdi',potvrdi.potvrda)).kod,'PROMENJEN_PREGLED');
assert.ok(!baza.A.spojenUPlayerId);
for (const id of ['A','B']) {
    baza[id].prijatelji=Array.from({length:101},(_,i)=>id+'f'+i);
    baza[id].zahteviPrijateljstva=Array.from({length:51},(_,i)=>({playerId:id+'z'+i}));
    baza[id].pauzeZahteva=[{playerId:'Z',doAt:new Date(id==='A'?1000:2000)}];
}
const velika=await odobri();
assert.equal(velika.pregled.prijatelji,202);
assert.ok((await k.akcija(p.id,'potvrdi',velika.potvrda)).uspeh);
assert.equal(baza.B.prijatelji.length,202);
assert.equal(baza.B.zahteviPrijateljstva.length,102);
assert.equal(baza.B.pauzeZahteva.length,1);
assert.equal(+baza.B.pauzeZahteva[0].doAt,2000);

// Klijentski tok sa lažnim dijalogom, vezama i redovima.
async function izborKlijenta({postoji, izbori, pocetak=false, prekid=false, podaci={},priprema,oporavak=false}) {
    const redosled=[];
    const noop=()=>{};
    let cloud=true, primenjen=false, greska=false;
    const veza={
        connected:true,
        emit(ime, s) { redosled.push(s.izbor); },
        timeout(){return this;}
    };
    const Game={
        socket:veza, zavrsiSesiju(){this.socket=null;},
        prekiniNeuspeluPrijavu(){this.socket={};},
        poveziSeNaServer(){
            this.socket={connected:true,id:'nova',timeout(){return this;},emit(ime, podaci, cb){
                assert.equal(ime,'preuzmiGoogleProfil');
                cb(null,{uspeh:true, profil:{playerId:postoji?'B':'A'}});
            }};
        }
    };
    const sync={spreman:true,playerId:'A',kljucReda:()=> 'red',evidentiraj:noop,
        sinhronizujOdmah(){redosled.push('cloud'); if (!prekid) cloud=false;},
        zaustaviZaPromenuProfila:noop};
    const put={vlasnikReda:'A',dogadjajiNaCekanju:[1,2],
        posaljiDogadjajeNaCekanju(){redosled.push('put'); if (prekid) veza.connected=false;
            else this.dogadjajiNaCekanju.shift();}};
    const PodesavanjaManager={postavke:{playerId:'A'}, zahtevajProfil:()=>true, zapamtiGosta:noop,
        zaboraviGosta:()=>redosled.push('uklonjen'),azurirajProfilOpcije:noop,oporaviGostProfilAkoPostoji:async()=>true};
    const ctx={Game,PodesavanjaManager, SinhronizacijaManager:sync,KvartalniNivoManager:put,
        localStorage:{getItem(k){return k==='red'?cloud:this[k];},setItem(k,v){this[k]=v;},removeItem(k){delete this[k];}},
        setTimeout:fn=>fn(), document:{getElementById:()=>null,querySelectorAll:()=>[]},
        UIManager:{prikaziEkran:noop,prikaziObavestenje:n=>{if(n==='Google prijava') greska=true;}}};
    const auth=runInNewContext(readFileSync(new URL('../www/auth.js',import.meta.url),'utf8')+'\nGoogleAuthManager',ctx);
    auth.zahtevajGoogleNonce=async()=> 'nonce';
    auth.dohvatiGoogleIdentitet=async()=> ({});
    Object.assign(ctx.localStorage,podaci);
    priprema?.(ctx,sync);
    auth.posaljiPrijavuServeru=async()=>postoji?{uspeh:true,profil:{playerId:'B'},potvrdjenaOdluka:oporavak}:
        {uspeh:false,kod:'GOOGLE_PROFIL_NIJE_PRONADJEN'};
    auth.primeniProfil=o=>{primenjen=o.profil.playerId;};
    auth.prikaziIzbor=async (_,__,opcije)=>{
        if (!opcije) return;
        const izbor=izbori.shift();
        assert.ok(izbor==='odustani'||opcije[izbor]);
        return izbor;
    };
    auth.zahtevZaVezu=async (_,ime,p)=>{
        if (ime==='pripremiGooglePovezivanje') return {id:'test',cilj:postoji?'B':null,gost:'A'};
        redosled.push(p.izbor);
        if (p.izbor==='potvrdi') assert.equal(p.potvrda,'test');
        return {potvrda:'test',pristup:'test',pregled};
    };
    if (pocetak) await auth.prijaviPostojeciProfil();
    else await auth.poveziTrenutniProfil();
    assert.equal(auth.povezivanjeUToku,false);
    assert.equal(izbori.length,0);
    return [primenjen,greska,redosled];
}
const redovi=['cloud','put','cloud','put'];
assert.deepEqual(await izborKlijenta({pocetak:true,postoji:true,izbori:[]}),['B',false,[]]);
assert.deepEqual(await izborKlijenta({pocetak:true,izbori:['odustani']}),[false,false,['odustani']]);
assert.deepEqual(await izborKlijenta({pocetak:true,izbori:['povezi']}),['A',false,[...redovi,'povezi','uklonjen']]);
assert.deepEqual(await izborKlijenta({postoji:true,izbori:['odvojeno']}),['B',false,['odvojeno']]);
assert.deepEqual(await izborKlijenta({postoji:true,izbori:['spoji','odustani']}),[false,false,[...redovi,'spoji','odustani']]);
const sacuvan={zemljopis_gost_kljuc:'test'};
for (const izbor of ['odvojeno','odustani'])
    assert.deepEqual(await izborKlijenta({pocetak:true,podaci:sacuvan,postoji:true,izbori:[izbor]}),
        [izbor==='odvojeno'?'B':false,false,[izbor]]);
assert.deepEqual(await izborKlijenta({izbori:['povezi'],priprema:(_,s)=>{
    s.evidentiraj=()=>{s.zahtev={};};
}}),[false,true,redovi]);
assert.deepEqual(await izborKlijenta({izbori:['povezi'],priprema:c=>{
    let red=[1];
    c.TokeniManager={vlasnik:'A',nagrade:()=>red,oporaviNagrade(){red=[];}};
}}),['A',false,[...redovi,'povezi','uklonjen']]);
for (const pocetak of [true,false])
    assert.deepEqual(await izborKlijenta({pocetak,podaci:sacuvan,postoji:true,izbori:['spoji','potvrdi']}),
        ['B',false,[...redovi,'spoji','cloud','put','potvrdi','uklonjen']]);
assert.deepEqual(await izborKlijenta({postoji:true,izbori:['spoji'],prekid:true}),[false,true,['cloud','put']]);
for (const kljuc of ['zemljopis_put_provera_A','zemljopis_solo_A','zemljopis_solo_A_priprema','dnevni-odgovori_A','zemljopis_nagrade_A_osteceno'])
    assert.deepEqual(await izborKlijenta({podaci:{[kljuc]:'{"datumId":"2099-12-31"}'},izbori:['povezi']}),[false,true,[]]);
for (const priprema of [(_,s)=>s.redOstecen=()=>true,c=>c.TokeniManager={vlasnik:'B'},
    c=>c.TokeniManager={vlasnik:'A',upisNagrade:true},c=>c.KvartalniNivoManager.redOstecen=()=>true])
    assert.deepEqual(await izborKlijenta({priprema,izbori:['povezi']}),[false,true,[]]);
const odlukaRanije={...sacuvan,zemljopis_google_odluka:JSON.stringify({id:'test',playerId:'A',izbor:'potvrdi'})};
for (const oporavak of [true,false])
    assert.deepEqual(await izborKlijenta({postoji:true,pocetak:true,podaci:odlukaRanije,oporavak,izbori:[]}),['B',false,oporavak?['uklonjen']:[]]);
console.log('OK spajanje profila');
