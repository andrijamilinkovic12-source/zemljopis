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
const socket = Object.assign(new EventEmitter(), { id: 'synthetic', data: {}, use(fn) { this.filter = fn; } });
for (const init of io.of('/').listeners('connection')) init(socket);
const Igrac = mongoose.model('Igrac');
const key = 'synthetic-guest-key';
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

// Odjava dok se čeka podatak o vlasniku ključa mora prekinuti povezivanje.
onlineIgraci[socket.id] = { playerId: 'N', bazaId: 'N' };
let nastaviProveru, brojUpisa = 0;
Igrac.findById = async () => ({_id:'N', save() { brojUpisa++; }});
Igrac.findOne = () => new Promise(resolve => nastaviProveru = resolve);
const povezivanje = zahtev('poveziProfilKljuc', podaci);
await new Promise(resolve => setImmediate(resolve));
await zahtev('odjaviProfil');
nastaviProveru(null);
assert.equal((await povezivanje).kod,'POGRESAN_PROFIL');
assert.equal(brojUpisa,0);
assert.equal(onlineIgraci[socket.id], undefined);
socket.odjavljen = false;

const local = new Map(), session = new Map();
const storage = m => ({
    getItem: k => m.get(k) ?? null, setItem: (k,v) => m.set(k,String(v)), removeItem: k => m.delete(k)
});
const noop = () => {};
const read = f => readFileSync(new URL('../www/' + f + '.js', import.meta.url), 'utf8');
const src = ['podesavanja','auth','riznica','trofeji','tokeni','dnevniizazov','sinhronizacija',
    'kvartalninivo','ekspedicije','sobaprijatelja','globalchat','toplista'].map(f => read(f).split('TopListaManager.init();')[0]).join('\n')
    + '\n' + read('game').split('Game.init();')[0];
function uredjaj() {
    let raw, odjava;
    const elementi = { 'chat-messages': {}, 'prijatelji-sadrzaj': {}, 'trofeji-sadrzaj': {} };
    const ctx = {
        localStorage: storage(local), sessionStorage: storage(session), window: {location:{}},
        document: {addEventListener: noop, getElementById: id => elementi[id] || null,
            querySelector: () => null, querySelectorAll: () => []},
        UIManager: { prikaziEkran: noop, prikaziObavestenje: (_, __, fn) => { odjava = fn?.(); } },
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
        p.generisiProfilKljuc=()=> 'synthetic-new-key';
        p.primeniPostavkeGlobalno=p.azurirajProfilOpcije=p.azurirajAvatarPreview=p.postaviSetupPoruku=
            a.odjaviNativniNalog=r.primeniSkinTastature=r.azurirajPrikazDukata=k.azurirajPrikaz=q.azurirajBedzUMeniju=noop;
        Object.assign(p.postavke,JSON.parse(localStorage.getItem('zemljopis_postavke')||'{}'));
        p.ucitajUredjaj(); r.init(); t.init(); Game.poveziSeNaServer();
        ({p,a,r,t,s,k,d,q,chat,friends,top,game:Game})`, ctx);
    return { ...moduli, elementi, get raw() {return raw;},
        logout() {moduli.p.odjaviProfil(); return odjava;},
        login(x) {
            raw.primi('podaciProfila',x);
            if (x.googlePovezan) moduli.a.primeniProfil({profil:x},{});
            else {moduli.p.primeniServerProfil(x,key); moduli.p.zapamtiGosta();}
        }
    };
}
function profil(id, dukati, kupljeno = false, nov = false) {
    return { playerId:id, googlePovezan:id !== 'N', nadimak:'Test'+id, avatar:'atlas', dukati, tokeni:nov?3:1,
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
u.k.postaviAdapterReklama({prikaziRewarded:()=>new Promise(resolve=>zavrsi=resolve)});
u.k.prikaziReklamu('rewarded',{onUspeh:()=>kasni++});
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
assert.equal(u.k.tokeni,3);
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
for (const ime of ['podaciProfila','tokeniAzurirani','sinhronizacijaPrijatelja','noviOfflineZahtev',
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
u.p.osigurajStabilniProfilKljuc=async()=> 'synthetic-google-key';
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
assert.equal(u.p.postavke.odvojeniGost,true);
assert.equal(mongoose.connection.readyState,0);
// Google prijava direktno posle restarta, uz zasebnog gosta na uređaju.
u=uredjaj();
u.a.zahtevajGoogleNonce=async()=> 'test';
u.a.dohvatiGoogleIdentitet=async()=> ({});
u.a.posaljiPrijavuServeru=async()=> {
    u.raw.primi('podaciProfila',A);
    return {uspeh:true,profil:A};
};
await u.a.prijaviPostojeciProfil();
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

// Nema zasebnog gosta, Android ključ pripada Google profilu.
local.delete('zemljopis_gost_kljuc');
const stabilni='synthetic-android-key';
u.p.preuzmiAndroidProfilKljuc=async()=>stabilni;
const ulaz=u.p.prijaviSeKaoGost();
await new Promise(resolve=>setImmediate(resolve));
const provera=u.raw.paketi.find(x=>x[0]==='prijavaProfila');
assert.equal(provera[1].profilKljuc,stabilni);
provera[2](null,{uspeh:false,kod:'GOOGLE_PRIJAVA_OBAVEZNA'});
await ulaz;
await u.p.osigurajStabilniProfilKljuc();
u.p.posaljiProfilServeru('Test','atlas',noop);
const registracija=u.raw.paketi.find(x=>x[0]==='registrujProfil');
assert.notEqual(registracija[1].profilKljuc,stabilni);
assert.equal(registracija[1].izmenaPlayerId,null);
const istekla=u.raw;
registracija[2](new Error('istek'));
istekla.primi('podaciProfila',A);
assert.notEqual(u.raw,istekla);
assert.equal(u.p.postavke.playerId,null);
assert.deepEqual(saldo(),[500,false,false]);
console.log('OK izolacija, odjava, restart, gost, redovi i zakasneli odgovori');
