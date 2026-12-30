import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { runInNewContext } from 'node:vm';
import mongoose from 'mongoose';

import dotenv from 'dotenv';
dotenv.config = () => ({});
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI = 'mongodb://127.0.0.1/synthetic';
const { duelTestApi: { io, onlineIgraci } } = (await import('../server.js')).default;
assert.equal(mongoose.connection.readyState, 0);
mongoose.model('ZastitaBrisanja').exists=async()=>false;
const socket = Object.assign(new EventEmitter(), { id: 'synthetic', data: {}, use(fn) { this.filter = fn; } });
for (const init of io.of('/').listeners('connection')) init(socket);
const Igrac = mongoose.model('Igrac');
Igrac.init = async () => {}; // Model ostaje isključen sa mreže.
const pocetni = new Igrac();
assert.deepEqual([pocetni.dukati,pocetni.tokeni],[500,5]);
assert.equal(pocetni.dokazGosta,undefined);
for (const polje of ['dokazGosta','uredjajGosta','rezervacijaImena'])
    assert.ok(Igrac.schema.indexes().some(([k,o])=>k[polje]===1 && o.unique && o.sparse));
const key = 'g2_' + 'a'.repeat(64);
const google = { playerId: 'A', googleUid: 'synthetic', nadimak: 'Alpha' };
Igrac.findOne = Igrac.findById = async () => google;
onlineIgraci[socket.id] = { playerId: 'A', bazaId: 'A' };
async function zahtev(ime, ...args) {
    let rezultat;
    await socket.listeners(ime)[0](...args, x => rezultat = x);
    return rezultat;
}
const podaci = { profilKljuc: key, avatar: 'atlas', nadimak: 'Beta' };
assert.equal((await zahtev('registrujProfil', podaci)).kod, 'POGRESAN_PROFIL');
assert.equal((await zahtev('odjaviProfil')).uspeh, true);
assert.equal(onlineIgraci[socket.id], undefined);
socket.filter(['prijavaProfila'], () => assert.fail('Prethodna sesija je otvorena'));
socket.odjavljen = false; // simulacija nove veze
assert.equal((await zahtev('registrujProfil', podaci)).kod, 'GOOGLE_PRIJAVA_OBAVEZNA');
assert.equal((await zahtev('prijavaProfila', podaci)).kod, 'GOOGLE_PRIJAVA_OBAVEZNA');
assert.equal(google.nadimak, 'Alpha');

// Povezivanje proizvoljnog ključa je uklonjeno. Odjava tokom prijave prekida pristup.
assert.equal(socket.listenerCount('poveziProfilKljuc'),0);
let nastaviProveru, brojUpisa = 0;
Igrac.findOne = () => new Promise(resolve => nastaviProveru = resolve);
const prijava = zahtev('prijavaProfila', podaci);
await zahtev('odjaviProfil');
nastaviProveru({_id:'N', save() { brojUpisa++; }});
assert.equal((await prijava).kod,'POGRESAN_PROFIL');
assert.equal(brojUpisa,0);
assert.equal(onlineIgraci[socket.id], undefined);
socket.odjavljen = false;

const local = new Map(), session = new Map();
const storage = m => ({
    getItem: k => m.get(k) ?? null, setItem: (k,v) => m.set(k,String(v)), removeItem: k => m.delete(k)
});
const noop = () => {};
const read = f => readFileSync(new URL('../www/' + f + '.js', import.meta.url), 'utf8');
const src = ['nadimak','podesavanja','auth','riznica','trofeji','tokeni','dnevniizazov','sinhronizacija',
    'kvartalninivo','ekspedicije','sobaprijatelja','globalchat','toplista'].map(f => read(f).split('TopListaManager.init();')[0]).join('\n')
    + '\n' + read('game').split('Game.init();')[0];
function uredjaj() {
    let raw, odjava;
    const elementi = { 'chat-messages': {}, 'prijatelji-sadrzaj': {}, 'trofeji-sadrzaj': {} };
    const ctx = {
        localStorage: storage(local), sessionStorage: storage(session), window: {location:{protocol:'http:',hostname:'127.0.0.1',origin:'http://127.0.0.1:3000'}},
        document: {addEventListener: noop, getElementById: id => elementi[id] || null,
            querySelector: () => null, querySelectorAll: () => []},
        UIManager: { prikaziEkran: noop, prikaziObavestenje: noop, prikaziPotvrdu: (_, __, fn) => { odjava = fn?.(); } },
        setTimeout: noop, clearTimeout: noop, clearInterval: noop, noop,
        io: () => raw = Object.assign(new EventEmitter(), {
            connected: true, timeout() {return this;}, disconnect() {this.connected = false;},
            paketi: [], emit(ime,...args) {
                if (ime === 'odjaviProfil') return args[0](this.istek ? new Error('istek') : null,{uspeh:true});
                this.paketi.push([ime,...args]);
            },
            off(ime, fn) { if (fn) this.removeListener(ime,fn); else this.removeAllListeners(ime); },
            primi(...args) { EventEmitter.prototype.emit.apply(this,args); }
        })
    };
    const moduli = runInNewContext(src + `
        const p=PodesavanjaManager,a=GoogleAuthManager,r=RiznicaManager,t=TrofejiManager,
            s=SinhronizacijaManager,k=TokeniManager,d=DnevniIzazovManager,q=KvartalniNivoManager,
            chat=GlobalChatManager, friends=SobaPrijateljaManager, top=TopListaManager;
        p.generisiProfilKljuc=()=> 'g2_' + 'b'.repeat(64);
        p.primeniPostavkeGlobalno=p.azurirajProfilOpcije=p.azurirajAvatarPreview=p.postaviSetupPoruku=
            a.odjaviNativniNalog=r.primeniSkinTastature=r.azurirajPrikazDukata=k.azurirajPrikaz=q.azurirajBedzUMeniju=noop;
        Object.assign(p.postavke,JSON.parse(localStorage.getItem('zemljopis_postavke')||'{}'));
        p.ucitajUredjaj(); r.init(); t.init(); Game.poveziSeNaServer();
        ({p,a,r,t,s,k,d,q,chat,friends,top,game:Game})`, ctx);
    return { ...moduli, elementi, ctx, get raw() {return raw;},
        logout() {moduli.p.odjaviProfil(); return odjava;},
        login(x) {
            raw.primi('podaciProfila',x);
            if (x.googlePovezan) moduli.a.primeniProfil({profil:x},{});
            else {moduli.p.primeniServerProfil(x,key); moduli.p.zapamtiGosta();}
        }
    };
}
function profil(id, dukati, kupljeno = false, nov = false) {
    return { playerId:id, googlePovezan:id !== 'N', nadimak:'Test'+id, avatar:'atlas', dukati, tokeni:nov?5:1,
        sinhronizacija:{imaPodatke:!nov, revizija:nov?0:2, napredak:nov?{}:{
            riznica:{dukati,podaci:{efekti:[{id:'ef_konfete',kupljeno}]}},
            trofeji:[{id:'r1',preuzeto:kupljeno}], tokeni:{stanje:1}
        }} };
}
const A=profil('A',1234,true), B=profil('B',700), N=profil('N',500,false,true);
let u=uredjaj();
const saldo = () => [u.r.dukati,u.r.podaci.efekti.find(x=>x.id==='ef_konfete').kupljeno,u.t.podaci[0].preuzeto];
Object.assign(u.p.postavke,{pismo:'cirilica',haptika:false,nivoMuzike:1,nivoEfekata:3});
u.p.sacuvajUredjaj();
const proveriUredjaj = () => {
    const p = u.p.postavke;
    assert.deepEqual([p.pismo,p.haptika,p.nivoMuzike,p.nivoEfekata],['cirilica',false,1,3]);
};
u.login(A);
assert.deepEqual(saldo(),[1234,true,true]);
u.d.odgovori = {test:'A'};
u.d.sacuvajPokusaj();
u.chat.utisaniPlayerIds.add('X');
u.chat.sacuvajUtisaneIgrace();
u.chat.poruke.push('A');
u.friends.zahtevi.push('A');
u.top.podaci.test='A';
for (const el of Object.values(u.elementi)) el.textContent='A';
u.q.dogadjajiNaCekanju.push({dogadjajId:'prvi', broj:2});
u.q.sacuvajRedSlanja();
u.q.posaljiDogadjajeNaCekanju();
const stara=u.raw;
let kasni=0, zavrsi;
u.game.socket.timeout(7000).emit('traziTopListu',()=>kasni++);
u.k.postaviAdapterReklama({privatnostSpremna:()=>true,prikaziRewarded:()=>new Promise(resolve=>zavrsi=resolve)});
u.k.reklameDostupne=true;
u.k.prikaziReklamu('rewarded',{vrsta:'mec3',cilj:'stari',onUspeh:()=>kasni++});
await Promise.resolve();
u.p.postavke.tema='zivotinja';
stara.connected=false;
await u.logout();
assert.ok(local.has('zemljopis_izmene_v2_A'));
assert.equal(u.p.postavke.playerId,null);
assert.deepEqual(saldo(),[500,false,false]);
assert.equal(u.chat.poruke.length+u.friends.zahtevi.length+Object.keys(u.top.podaci).length,0);
for (const el of Object.values(u.elementi)) assert.equal(el.textContent,'');
u.login(N);
assert.deepEqual(saldo(),[500,false,false]);
assert.equal(u.k.tokeni,5);
const prvi=u.raw.paketi.find(([ime])=>ime==='sacuvajCloudNapredak')[1];
assert.equal(prvi.playerId,'N');
assert.equal(u.q.dogadjajiNaCekanju.length,0);
const novi = { _id:'N', playerId:'N', dukati:500, cloudRevizija:0, cloudNapredak:{} };
onlineIgraci[socket.id] = { playerId:'N', bazaId:'N' };
Igrac.findById = async () => structuredClone(novi);
Igrac.findOneAndUpdate = async (_, update) => {
    Object.assign(novi, structuredClone(update.$set));
    novi.cloudRevizija += update.$inc.cloudRevizija;
    return structuredClone(novi);
};
assert.equal((await zahtev('sacuvajCloudNapredak', prvi)).uspeh,true);
assert.equal(novi.dukati,500);
assert.ok(!novi.cloudNapredak.trofeji.some(x=>x.id==='r1' && x.preuzeto));
assert.ok(!novi.cloudNapredak.riznica.podaci.efekti.some(x=>x.id==='ef_konfete' && x.kupljeno));
assert.ok(!prvi.napredak.riznica.podaci.efekti?.some(x=>x.id==='ef_konfete' && x.kupljeno));
assert.ok(!prvi.napredak.trofeji.some(x=>x.id==='r1' && x.preuzeto));
assert.equal(session.has(u.d.kljucSesije),false);
assert.equal(u.chat.utisaniPlayerIds.size,0);
const gostVeza=u.raw;
await u.logout();
assert.equal(gostVeza.connected,false);
assert.equal(local.get('zemljopis_gost_kljuc'),key);
u=uredjaj();
u.login(B);
proveriUredjaj();
assert.deepEqual(saldo(),[700,false,false]);
assert.ok(!u.raw.paketi.some(x=>x[1]?.playerId==='A'));
await u.logout();
u.login(A);
proveriUredjaj();
assert.equal(u.p.postavke.tema,'zivotinja');
assert.ok(u.raw.paketi.some(x=>x[1]?.playerId==='A'));
assert.equal(JSON.parse(session.get(u.d.kljucSesije)).odgovori.test,'A');
assert.ok(u.chat.utisaniPlayerIds.has('X'));
for (const ime of ['podaciProfila','tokeniAzurirani','sinhronizacijaPrijatelja','zahtevZaPrijateljstvo',
    'kvartalnaTopListaServer','osveziMojeKvartalnePodatke','novaGlobalnaPoruka','igraPocela']) {
    assert.ok(stara.listenerCount(ime));
    stara.primi(ime,B);
}
stara.paketi.find(x=>x[0]==='traziTopListu')[1]();
stara.paketi.find(x=>x[0]==='dodajPojmove')[2](null,{uspeh:true});
assert.equal(u.q.dogadjajiNaCekanju[0].dogadjajId,'prvi');
zavrsi({nagradaDodeljena:true});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(kasni,0);
assert.equal(u.p.postavke.playerId,'A');
assert.deepEqual(saldo(),[1234,true,true]);
await u.logout();
u=uredjaj();
u.p.dohvatiOznakuUredjaja=async()=> 'synthetic-google-key';
const povratak=u.p.prijaviSeKaoGost();
await new Promise(resolve=>setImmediate(resolve));
const zahtevGosta=u.raw.paketi.find(x=>x[0]==='prijavaProfila');
assert.equal(zahtevGosta[1].profilKljuc,key);
const gost=profil('N',610);
u.raw.primi('podaciProfila',gost);
zahtevGosta[2](null,{uspeh:true,profil:gost});
await povratak;
proveriUredjaj();
assert.equal(u.p.postavke.playerId,'N');
assert.deepEqual(saldo(),[610,false,false]);
assert.equal(u.p.postavke.profilKljuc,key);
assert.equal(mongoose.connection.readyState,0);
// Potvrda ranije odluke posle restarta ne sme ukloniti novog gosta.
local.set('zemljopis_google_odluka',JSON.stringify({id:'stara',playerId:'raniji',izbor:'potvrdi'}));
u=uredjaj();
u.a.zahtevajGoogleNonce=async()=> 'test';
u.a.dohvatiGoogleIdentitet=async()=> ({});
let obradeGoogle=0;
const obradiGoogle=u.s.obradiProfil.bind(u.s);
u.s.obradiProfil=(...args)=>{obradeGoogle++;return obradiGoogle(...args);};
u.a.posaljiPrijavuServeru=async()=> {
    u.raw.primi('podaciProfila',A);
    return {uspeh:true,profil:A,potvrdjenaOdluka:true};
};
await u.a.prijaviPostojeciProfil();
assert.ok(!local.has('zemljopis_google_odluka'));
for (const [osnova,manager] of [['izmene_v2',u.s],['kvartal_cekanje',u.q],['put_provera',u.q]]) {
    const k='zemljopis_'+osnova+'_test';
    local.set(k,'{');
    assert.ok(manager.redOstecen('test'));
    if (manager===u.s) manager.redZaUpis(k);
    else manager.procitajListu(k,k,true);
    assert.equal(local.get(k+'_osteceno'),'{');
    assert.ok(!manager.redOstecen('drugi'));
}
assert.equal(obradeGoogle,1);
assert.deepEqual(saldo(),[1234,true,true]);
assert.equal(local.get('zemljopis_gost_kljuc'),key);
let dnevni, primene=0;
u.d.serverDostupan=()=>true;
u.d.pozoviServer=()=>new Promise(resolve=>dnevni=resolve);
u.d.primeniServerStanje=()=>primene++;
const otvaranje=u.d.otvoriEkran();
const pre=u.raw;
pre.istek=true;
await u.logout();
assert.equal(pre.connected,false);
pre.primi('podaciProfila',A);
dnevni({uspeh:false});
await otvaranje;
assert.equal(primene,0);
assert.equal(u.p.postavke.playerId,null);

// Uređaj bez sačuvanog pristupa ne može da otvori profil preko oznake.
local.delete('zemljopis_gost_kljuc');
const stabilni='c'.repeat(64);
u.p.dohvatiOznakuUredjaja=async()=>stabilni;
await u.p.prijaviSeKaoGost();
assert.ok(!u.raw.paketi.some(x=>x[0]==='prijavaProfila'));
u.elementi['profil-setup-nadimak']={
    value:'Test',
    removeAttribute(ime) { delete this[ime]; },
    setAttribute(ime, vrednost) { this[ime]=String(vrednost); }
};
u.elementi['profil-setup-submit']={disabled:false};
u.p.postavke.avatar='atlas';
await u.p.registrujObavezniProfil();
const registracija=u.raw.paketi.find(x=>x[0]==='registrujProfil');
assert.notEqual(registracija[1].profilKljuc,stabilni);
assert.equal(registracija[1].uredjaj,stabilni);
assert.equal(registracija[1].profilKljuc,local.get('zemljopis_gost_ceka'));
const istekla=u.raw;
registracija[2](new Error('istek'));
istekla.primi('podaciProfila',A);
assert.notEqual(u.raw,istekla);
assert.equal(u.p.postavke.playerId,null);
assert.deepEqual(saldo(),[500,false,false]);
assert.equal(u.elementi['profil-setup-submit'].disabled,false);
u.p.postavke.avatar='atlas';
u.elementi['profil-setup-nadimak'].value='Test';
await u.p.registrujObavezniProfil();
const ponavljanje=u.raw.paketi.find(x=>x[0]==='registrujProfil');
assert.equal(ponavljanje[1].profilKljuc,registracija[1].profilKljuc);
ponavljanje[2](null,{uspeh:true,profil:gost});
assert.equal(local.get('zemljopis_gost_ceka'),undefined);
assert.equal(local.get('zemljopis_gost_kljuc'),registracija[1].profilKljuc);
await u.logout();
u.p.pripremiPristup=()=>{ throw new Error('simulacija'); };
u.p.postavke.avatar='atlas';
u.elementi['profil-setup-nadimak'].value='Test';
await u.p.registrujObavezniProfil();
assert.equal(u.elementi['profil-setup-submit'].disabled,false);
assert.ok(!u.raw.paketi.some(x=>x[0]==='registrujProfil'));
// Otkazivanje, ponovna potvrda kada lokalno čuvanje zakaže i istek Google sesije.
u=uredjaj();
u.login(A);
const preOdjave=u.raw;
let dugmad, potvrdi, poruka, ekran;
u.ctx.UIManager.prikaziPotvrdu=(_,opis,fn,da,ne)=>{dugmad=[da,ne];potvrdi=fn;};
u.ctx.UIManager.prikaziEkran=id=>ekran=id;
u.p.postaviSetupPoruku=t=>poruka=t;
u.p.odjaviProfil();
assert.deepEqual(dugmad,['Odjavi se','Odustani']);
assert.equal(u.raw,preOdjave);
assert.equal(u.p.postavke.playerId,'A');
const evidentiraj=u.s.evidentiraj;
u.s.evidentiraj=()=>{throw new Error('pun prostor');};
await potvrdi();
assert.deepEqual(dugmad,['Odjavi se ipak','Odustani']);
assert.equal(u.raw,preOdjave);
assert.equal(u.p.postavke.playerId,'A');
u.s.evidentiraj=evidentiraj;
u.a.odjaviNativniNalog=async()=>false;
u.p.odjaviProfil();
await potvrdi();
assert.equal(ekran,'splash-screen');
assert.equal(u.p.odjavaUToku,false);
assert.match(poruka,/Google odjava/);
assert.equal(preOdjave.connected,false);
u.login(A);
ekran=null;
u.game.dokazVeze='test';
u.game.obnoviVezu();
u.raw.paketi.find(x=>x[0]==='obnoviVezu')[2](null,{istek:true});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(ekran,'splash-screen');
assert.match(poruka,/Sesija je istekla/);
assert.equal(u.p.postavke.playerId,null);
assert.equal(u.game.profilPrijavljen,false);
// Ista obrada preko potvrde bez događaja. Neuspešno čišćenje sprečava otvaranje B.
u=uredjaj();
u.a.primeniProfil({profil:A});
assert.deepEqual(saldo(),[1234,true,true]);
const sacuvajPut=u.q.sacuvajRedSlanja;
u.q.sacuvajRedSlanja=()=>false;
assert.equal(u.p.sacuvajPreOdjave(),false);
u.q.sacuvajRedSlanja=sacuvajPut;
const obrisi=u.ctx.localStorage.removeItem;
u.ctx.localStorage.removeItem=k=>{if(k==='zemljopis_riznica') throw Error('skladište');obrisi(k);};
const vezaPre=u.raw;
vezaPre.primi('podaciProfila',B);
assert.notEqual(u.raw,vezaPre);
assert.equal(u.game.profilPrijavljen,false);
assert.notEqual(u.p.postavke.playerId,'B');
assert.equal(u.s.spreman,false);
u.ctx.localStorage.removeItem=obrisi;
u.login(B);
assert.deepEqual(saldo(),[700,false,false]);
await u.logout();
u.login(A);
assert.deepEqual(saldo(),[1234,true,true]);
let ciscenje=0;
u.ctx.Privatnost={reset:noop,ocistiObrisaniProfil(id){assert.equal(id,'B');ciscenje++;return true;}};
u.p.ocistiPotvrdjenoBrisanje({kod:'OBRISAN',obrisanId:'A'},'B');
u.p.ocistiPotvrdjenoBrisanje({kod:'PROFIL_NIJE_PRONADJEN'},'B');
assert.equal(ciscenje,0);
u.p.ocistiPotvrdjenoBrisanje({kod:'OBRISAN',obrisanId:'B'},'B');
assert.equal(ciscenje,1);
assert.equal(u.p.postavke.playerId,'A');
const ishod={};
u.a.odjaviNativniNalog=async()=>false;
await u.p.zavrsiOdjavu(false,true,true,ishod);
assert.deepEqual(ishod,{lokalno:true,server:true,android:false});
console.log('OK izolacija, odjava, restart, gost, redovi i zakasneli odgovori');
