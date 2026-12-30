import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config=()=>({});
Object.assign(process.env,{NODE_ENV:'test',ZEMLJOPIS_TEST_MODE:'true',GOOGLE_AUTH_DEV_MODE:'true',
    KVARTALNI_TEST_CIKLUS:'2026-Q4',MONGO_URI:'mongodb://127.0.0.1/synthetic'});
mongoose.connect=()=>assert.fail('Test mora ostati bez veze sa bazom');
if(process.argv.includes('--probni-uslovi')){
    const modul=(await import('../uslovi.js')).default;
    const pravila=modul.pravila;
    modul.pravila=()=>pravila({status:'objavljeno',verzija:'test-1',primena:new Date(0).toISOString()});
}
const {duelTestApi:{io,dozvoliTestGoogle,server,onlineIgraci}}=(await import('../server.js')).default;
assert.equal(server.listening,false);
assert.equal(mongoose.connection.readyState,0);
mongoose.model('ZastitaBrisanja').exists=async()=>false;
const lokalno={handshake:{address:'127.0.0.1'}};
for (const NODE_ENV of ['production','test','development',undefined]) {
    assert.equal(dozvoliTestGoogle(lokalno,{NODE_ENV,GOOGLE_AUTH_DEV_MODE:'true'}), NODE_ENV==='development');
}
assert.equal(dozvoliTestGoogle(lokalno,{NODE_ENV:'production',GOOGLE_AUTH_DEV_MODE:'true',ZEMLJOPIS_TEST_MODE:'true'}),false);
assert.equal(dozvoliTestGoogle({}, {NODE_ENV:'development',GOOGLE_AUTH_DEV_MODE:'true'}),false);
const I=mongoose.model('Igrac'), podaci=[];
mongoose.model('LigaStanje').findOne=async()=>({aktivniCiklus:'2026-Q4'});
const prazno={select:()=>({lean:async()=>null})};
I.findById=()=>prazno;
I.findOne=q=>q.googleUid ? podaci.find(p=>p.googleUid===q.googleUid) : prazno;
I.exists=async q=>podaci.some(p=>p.rezervacijaImena===q.rezervacijaImena);
I.find=()=>({lean:()=>({cursor:()=>[]})});
I.init=async()=>{};
I.updateMany=async()=>({});
I.create=async polja=>{
    const igrac=new I(polja);
    igrac.save=async()=>{};
    podaci.push(igrac);
    return igrac;
};
let i=0;
function veza(){
    const s=Object.assign(new EventEmitter(),{id:'sim-'+(++i),data:{},join(){},leave(){},use(){}});
    for(const fn of io.of('/').listeners('connection'))fn(s);
    const zahtev=(ime,...args)=>new Promise(resolve=>s.emit(ime,...args,resolve));
    return {s,zahtev};
}
const {s,zahtev}=veza();
const identitet={googleUid:'synthetic-google'};
// Potvrda brisanja na drugom uređaju mora odgovarati tačno istom profilu.
const zastita=mongoose.model('ZastitaBrisanja');
const {createHash}=await import('node:crypto');
zastita.exists=async q=>!q.profil || q.profil===createHash('sha256').update('stari').digest('hex');
for (const lokalniId of ['stari','drugi',undefined]) {
    const proba=veza();
    await proba.zahtev('zatraziGoogleNonce');
    const r=await proba.zahtev('prijavaGoogleNaloga',{...identitet,lokalniId});
    assert.equal(r.kod,'OBRISAN');
    assert.equal(r.obrisanId,lokalniId==='stari'?'stari':undefined);
}
zastita.exists=async()=>false;
const kreiraj=p=>zahtev('registrujGoogleProfil',p);
const forma={nadimak:'Oblak 12',avatar:'atlas'};
const probna=process.argv.includes('--probni-uslovi');
assert.equal((await kreiraj(forma)).uspeh,false);
const pocetak = Date.now();
await zahtev('zatraziGoogleNonce');
assert.ok(s.data.googleNonce.isticeAt >= pocetak + 120000 && s.data.googleNonce.isticeAt <= Date.now() + 120000);
// Pred kraj izbora naloga ostalo je deset sekundi. Registracija ima svoj rok.
s.data.googleNonce.isticeAt = Date.now() + 10000;
const prijava = Date.now();
const prvi=await zahtev('prijavaGoogleNaloga',identitet);
assert.equal(prvi.kod,'GOOGLE_PROFIL_NIJE_PRONADJEN');
assert.ok(prvi.registracija);
assert.equal(s.data.googleNonce, undefined);
assert.ok(s.data.noviGoogle.istice >= prijava + 300000 && s.data.noviGoogle.istice <= Date.now() + 300000);
s.data.noviGoogle.istice=0;
assert.equal((await kreiraj({...forma,registracija:prvi.registracija})).uspeh,false);
await zahtev('zatraziGoogleNonce');
const {registracija}=await zahtev('prijavaGoogleNaloga',identitet);
assert.equal((await veza().zahtev('registrujGoogleProfil',{...forma,registracija})).uspeh,false);
assert.equal((await kreiraj({...forma,registracija,nadimak:'Админ'})).kod,'NEISPRAVAN_NADIMAK');
assert.equal((await kreiraj({...forma,registracija,avatar:'nepostojeci'})).kod,'NEISPRAVAN_AVATAR');
assert.equal(podaci.length,0);
if(probna){
    assert.equal((await kreiraj({...forma,registracija})).kod,'USLOVI');
    assert.equal((await kreiraj({...forma,registracija,uslovi:{prihvatam:true,verzija:'test-0'}})).kod,'USLOVI');
    assert.equal(podaci.length,0);
    forma.uslovi={prihvatam:true,verzija:'test-1'};
}
const [a,b]=await Promise.all([kreiraj({...forma,registracija,dukati:123456}),kreiraj({...forma,registracija})]);
assert.ok(a.uspeh && !b.uspeh);
assert.equal(podaci.length,1);
const p=podaci[0];
assert.equal(p.usloviVerzija,probna?'test-1':undefined);
assert.equal(p.usloviPrihvaceniAt instanceof Date,probna);
assert.deepEqual([p.dukati,p.tokeni],[500,5]);
for(const polje of ['dokazGosta','profilKljuc','uredjajGosta']) assert.equal(p[polje],undefined);
assert.ok(a.profil.googlePovezan);
assert.equal(a.profil.googleUid,undefined);
assert.equal((await kreiraj({...forma,registracija})).uspeh,false);
p.poslednjaGoogleOdluka='odluka';
const posle=await veza().zahtev('prijavaGoogleNaloga',{...identitet,odluka:'odluka'});
assert.equal(posle.potvrdjenaOdluka,true);
assert.equal(posle.profil.playerId,a.profil.playerId);
assert.equal(podaci.length,1);

// Provera stvarnih Socket.IO rukovalaca i odjave, bez pokretanja baze.
{
    const S=mongoose.model('GoogleSesija');
    const original=I.findOne;
    I.findOne=q=>!q._id && q.playerId===p.playerId ? p : original(q);
    const sift=(await import('sift')).default;
    let red;
    S.replaceOne=async(q,d)=>{red=structuredClone(d);};
    S.findOne=q=>({lean:async()=>red && sift(q)(red) ? structuredClone(red) : null});
    S.updateOne=async(q,u)=>{
        if(!red || !sift(q)(red))return {matchedCount:0};
        Object.assign(red,u.$set);
        for(const k in u.$unset)delete red[k];
        red.revizija+=u.$inc.revizija;
        return {matchedCount:1};
    };
    S.deleteOne=async q=>{if(red && sift(q)(red))red=null;};
    const d={installation:'z'.repeat(43),playerId:p.playerId};
    assert.equal((await veza().zahtev('zapamtiGoogleSesiju',d)).uspeh,false);
    const izdata=await zahtev('zapamtiGoogleSesiju',d);
    assert.ok(izdata.uspeh && red);
    s.emit('disconnect');
    const nov=veza();
    const obnovi=await nov.zahtev('pripremiGoogleSesiju',{...d,token:izdata.token});
    assert.ok(obnovi.uspeh && !onlineIgraci[nov.s.id]);
    const potvrda=await nov.zahtev('potvrdiGoogleSesiju',{...d,token:obnovi.token});
    assert.equal(potvrda.profil.playerId,p.playerId);
    assert.equal(onlineIgraci[nov.s.id].playerId,p.playerId);
    assert.equal((await nov.zahtev('zapamtiGoogleSesiju',d)).uspeh,false);
    assert.equal((await nov.zahtev('odjaviProfil')).uspeh,true);
    assert.equal(red,null);
    assert.equal((await veza().zahtev('pripremiGoogleSesiju',{...d,token:obnovi.token})).uspeh,false);
    I.findOne=original;
}

// Bez OAuth nema Google prijave, ali gost i dalje može da se prijavi.
process.env.GOOGLE_AUTH_DEV_MODE='false';
const bezOAuth=veza();
assert.equal((await bezOAuth.zahtev('zatraziGoogleNonce')).kod,'GOOGLE_AUTH_NIJE_PODESEN');
assert.equal((await bezOAuth.zahtev('prijavaGoogleNaloga',identitet)).uspeh,false);
const gost=new I({nadimak:'Test Gost',avatar:'atlas',playerId:'test-gost'});
const pre=I.findOne, ranije=I.findById;
I.findOne=q=>q.dokazGosta ? gost : pre(q);
gost.save=async()=>{};
I.findById=()=>Object.assign(Promise.resolve(gost),prazno);
const kljuc='g2_'+'a'.repeat(64);
const prijavaGosta=await bezOAuth.zahtev('prijavaProfila',{profilKljuc:kljuc});
assert.equal(prijavaGosta.uspeh,true);
delete onlineIgraci[bezOAuth.s.id];
process.env.GOOGLE_AUTH_DEV_MODE='true';
const nova=veza();
await nova.zahtev('zatraziGoogleNonce');
const ponuda=await nova.zahtev('prijavaGoogleNaloga',{googleUid:'synthetic-recovery'});
assert.ok(ponuda.registracija);
assert.ok((await nova.zahtev('prijavaProfila',{profilKljuc:kljuc})).uspeh);
const priprema=registracija=>nova.zahtev('pripremiGooglePovezivanje',{registracija});
assert.equal((await priprema('wrong')).uspeh,false);
assert.equal((await priprema(ponuda.registracija)).uspeh,true);
assert.equal((await priprema(ponuda.registracija)).uspeh,false);
I.findOne=pre; I.findById=ranije;

const citaj=f=>readFileSync(new URL('../www/'+f+'.js',import.meta.url),'utf8');
const noop=()=>{};
let upozorenja=0, broj=0, obrada=0;
const plugin={signIn:async()=>{throw {code:'GOOGLE_OTKAZANO'};},signOut:async()=>{throw Error();}};
const Game={socket:{connected:true},prekiniNeuspeluPrijavu(){assert.fail('neočekivani prekid');}};
const dugmad=[{},{}].map(d=>({...d,setAttribute:noop}));
const settings={postavke:{},zapamtiGosta:noop,primeniServerProfil:noop,oporaviGostProfilAkoPostoji:async()=>false};
const ctx={window:{Capacitor:{Plugins:{GoogleAuth:plugin}}},Game, PodesavanjaManager:settings,
    SinhronizacijaManager:{zaustaviZaPromenuProfila:noop,obradiProfil:()=>obrada++},
    document:{querySelectorAll:()=>dugmad},setTimeout,clearTimeout,
    UIManager:{prikaziObavestenje:()=>upozorenja++}};
const auth=runInNewContext(citaj('nadimak')+'\n'+citaj('auth')+'\nGoogleAuthManager',ctx);
assert.equal(Object.keys(auth.normalizujOdgovor({idToken:'test',email:'test',name:'test'})).join(','),'idToken');
assert.equal(await auth.odjaviNativniNalog(),false);
// Android koristi samo aplikacijski dodatak i prosleđuje ID radi poređenja.
const stariSignIn = plugin.signIn;
ctx.window.Capacitor.getPlatform=()=> 'android';
ctx.window.Capacitor.Plugins.FirebaseAuthentication={signInWithGoogle:async()=>assert.fail('Firebase adapter')};
ctx.window.ZemljopisGoogleAuth={signIn:async()=>assert.fail('Rezervni adapter')};
const webId='1-test.apps.googleusercontent.com';
const postaviZahtev=()=>{auth.googleZahtev={veza:Game.socket,id:Game.socket.id,nonce:'test',webId};};
postaviZahtev();
plugin.signIn=async d=>{assert.equal(d.webId,webId);assert.equal(d.nonce,'test');return {idToken:'proba'};};
assert.equal((await auth.dohvatiGoogleIdentitet('test')).idToken,'proba');
postaviZahtev();
plugin.signIn=async()=>{throw {code:'GOOGLE_KLIJENT_RAZLICIT'};};
await assert.rejects(auth.dohvatiGoogleIdentitet('test'),/ažuriranje/);
postaviZahtev();
plugin.signIn=async()=>{Game.socket.id='nova';return {idToken:'proba'};};
await assert.rejects(auth.dohvatiGoogleIdentitet('test'),/Veza je promenjena/);
plugin.signIn=stariSignIn;
plugin.signOut=()=>new Promise(noop);
ctx.setTimeout=fn=>{fn();};
assert.equal(await auth.odjaviNativniNalog(),false);
auth.zahtevajGoogleNonce=async()=>{Game.socket={connected:true,id:'zamenjena'};return 'test';};
await auth.prijaviPostojeciProfil();
assert.equal(auth.povezivanjeUToku,false);
assert.ok(dugmad.every(d=>!d.disabled));
const stariPokusaj=auth.zapocniPokusaj(), poslePrekida=auth.zapocniPokusaj();
assert.equal(auth.zavrsiPokusaj(stariPokusaj),false);
assert.equal(auth.povezivanjeUToku,true);
assert.equal(auth.zavrsiPokusaj(poslePrekida),true);
auth.zahtevajGoogleNonce=async()=> 'test';
await auth.prijaviPostojeciProfil();
assert.equal(upozorenja,0);
assert.ok(dugmad.every(d=>!d.disabled));
plugin.signIn=async()=>({idToken:'test'});
auth.posaljiPrijavuServeru=async()=>prvi;
// Stvarna forma u minimalnom DOM-u, bez pokretanja igre.
const polje={value:''}, izbori=[], mreza={
    replaceChildren(){izbori.length=0;},querySelector:()=>null,append(btn){izbori.push(btn);}
};
const formaUI={querySelector:s=>s==='input'?polje:mreza};
const modal={close:noop};
ctx.document.getElementById=id=>id==='google-novi-profil'?formaUI:modal;
ctx.document.createElement=()=>({setAttribute:noop});
settings.avatari=[{id:'atlas',naziv:'Atlas'}];
settings.napraviAvatarSvg=()=> '';
let korak=0, poslato=0;
auth.prikaziIzbor=async(_,opis,dugmad)=>{
    if (!dugmad) return;
    korak++;
    polje.value=korak===1?'Admin':'Oblak 12';
    izbori[0].onclick();
    return 'napravi';
};
if(probna){
    Game.socket.verzijaUslova='test-1';
    ctx.ZemljopisLegal={pitaj:async()=>forma.uslovi};
}
Game.socket.timeout=()=>({emit(ime,paket,cb){
    assert.equal(paket.uslovi,forma.uslovi);
    assert.equal(ime,'registrujGoogleProfil');
    assert.equal(paket.avatar,'atlas');
    assert.equal(paket.nadimak,'Oblak 12');
    assert.equal(paket.registracija,registracija);
    assert.equal(paket.profilKljuc,undefined);
    poslato++;
    cb(null,poslato===1?{uspeh:false,kod:'NADIMAK_ZAUZET',poruka:'Zauzeto'}:a);
}});
assert.equal((await auth.noviProfil(Game.socket,registracija)).uspeh,true);
assert.equal(korak,3);
assert.equal(poslato,2);
assert.equal(polje.value,'');
assert.equal(formaUI.hidden,true);
auth.prikaziIzbor=async()=> 'odustani';
assert.equal(await auth.noviProfil(Game.socket,registracija),null);
assert.equal(poslato,2);
auth.noviProfil=async(veza,id)=>{assert.equal(id,prvi.registracija); broj++;return a;};
await auth.prijaviPostojeciProfil();
assert.equal(broj,1);
assert.equal(obrada,1);
auth.primeniProfil(a);
assert.equal(obrada,1);
assert.match(auth.poruka('GOOGLE_NONCE_NEISPRAVAN'),/istekla/);
assert.equal(mongoose.connection.readyState,0);
console.log('OK Google registracija, potvrda, rokovi, otkazivanje, minimizacija i odjava');
