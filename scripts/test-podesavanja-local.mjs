import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const src = ['pismo','nadimak','podesavanja','keyboard','riznica','sinhronizacija']
    .map(f=>readFileSync(new URL('../www/'+f+'.js',import.meta.url),'utf8')).join('\n');
const podaci = new Map();
const upis = (k,v)=>podaci.set(k,JSON.stringify(v));
const citaj = k=>JSON.parse(podaci.get(k));
const profil = 'zemljopis_postavke', uredjaj = 'zemljopis_uredjaj_v1', riznica = 'zemljopis_riznica';
function restart() {
    const noop = ()=>{}, dog = {}, attrs = {}, vibracije = [], efekti = [];
    const on = (k,fn)=>dog[k]=fn;
    const ctx = {
        localStorage:{getItem:k=>podaci.get(k)??null,setItem:(k,v)=>podaci.set(k,v),removeItem:k=>podaci.delete(k)},
        document:{addEventListener:on,removeEventListener:noop,getElementById:()=>null,
            querySelectorAll:()=>[],querySelector:()=>null,body:{setAttribute:(k,v)=>attrs[k]=v}},
        window:{addEventListener:on,Capacitor:{Plugins:{App:{addListener:on},
            DisplayLayout:{keyboardTap:async x=>vibracije.push(x.medium)}}},
            Zvuci:{utisaj:()=>efekti.push(false),pripremi:()=>efekti.push(true)}},
        MutationObserver:class { constructor(fn){dog.dom=fn;} observe(){} disconnect(){} },
        clearInterval:noop,clearTimeout:noop,setTimeout:noop,UIManager:{prikaziObavestenje:noop}
    };
    const [p,k,r,s] = runInNewContext(src+'\n;[PodesavanjaManager,KeyboardManager,RiznicaManager,SinhronizacijaManager]',ctx);
    p.generisiProfilKljuc=()=> 'synthetic';
    p.osigurajStabilniProfilKljuc=noop;
    r.azurirajPrikazDukata=noop;
    p.init();
    r.init();
    return {p,k,r,s,dog,attrs,vibracije,efekti,doc:ctx.document,ctx};
}
const stari = {nivoMuzike:3,nivoEfekata:1,haptika:true,jacinaHaptike:'blaga',zvuk:true,pismo:'cirilica'};
upis(profil,{...stari,tema:'pustinja',playerId:'A',profilZavrsen:true,avatar:'atlas',nadimak:'Test'});
upis(riznica,{podaci:{teme:[{id:'tema_planina',kupljeno:true}],tastature:[{id:'tastatura_led',opremljeno:true,kupljeno:'false'}]}});
let u=restart();
assert.deepEqual(citaj(uredjaj),{...stari,haptikaIgre:false});
for(const key of Object.keys(stari)) assert.ok(!(key in citaj(profil)));
assert.equal(u.attrs['data-tema'],'planina');
assert.equal(u.r.vratiOpremljenuTastaturu().id,'tastatura_izvorna');
assert.equal(u.k.pismo,'cirilica');
const label={nodeType:3,nodeValue:'Država'}, ime={...label,parentElement:{closest:()=>true}};
u.dog.dom([{type:'childList',addedNodes:[label,ime]}]);
assert.equal(label.nodeValue,'Држава');
assert.equal(ime.nodeValue,'Država');
u.k.vibracijaTastera();
const audio=()=>({paused:false,pause(){this.paused=true;},async play(){this.paused=false;}});
u.p.audio1=audio(); u.p.audio2=audio(); u.p.aktivniAudio=1;
u.dog.appStateChange({isActive:false});
u.dog.pagehide();
u.k.vibracijaTastera();
assert.ok(u.p.audio1.paused && !u.efekti.at(-1));
u.dog.pageshow();
assert.ok(u.p.audio1.paused);
u.dog.appStateChange({isActive:true});
assert.equal(u.p.audio1.volume,.48);
assert.ok(!u.p.audio1.paused && u.efekti.at(-1));
u.doc.hidden=true; u.dog.visibilitychange(); assert.ok(u.p.audio1.paused);
u.doc.hidden=false; u.dog.visibilitychange();
u.p.toggleHaptika(); u.p.toggleHaptika(); u.k.vibracijaTastera();
assert.deepEqual(u.vibracije,[false,true]);
u.p.promeniZvuk('nivoMuzike');
assert.equal(citaj(uredjaj).nivoMuzike,0);
u.p.izaberiAvatar('tara');
assert.equal(u.p.postavke.avatar,'atlas');
const key = u.s.kljucReda('A');
const red = citaj(key);
assert.equal(red.nacrt.avatar,'tara');
red.nacrt.podesavanja={...stari,tema:'grad'};
red.nacrt.riznica.podaci.teme=[{id:'tema_grad',kupljeno:true,opremljeno:true}];
upis(key,red);
u=restart();
u.s.obradiProfil({playerId:'A',sinhronizacija:{imaPodatke:true,revizija:2,napredak:{
    podesavanja:{pismo:'latinica',nivoMuzike:1,haptika:true},riznica:{podaci:{teme:[null],efekti:'?'}}
}}});
assert.equal(u.p.postavke.nivoMuzike,0);
assert.equal(u.p.postavke.haptika,false);
assert.equal(u.p.postavke.pismo,'cirilica');
assert.equal(u.attrs['data-tema'],'drzava');
assert.deepEqual(Object.keys(u.s.procitajRed().nacrt.podesavanja),['tema']);
assert.equal(u.s.procitajRed().nacrt.avatar,'tara');
assert.deepEqual(citaj(key).nacrt.podesavanja,{tema:'grad'});
u.s.primeniNapredak({podesavanja:{tema:'grad'},riznica:{podaci:{
    teme:[{id:'tema_grad',kupljeno:true}],efekti:[{id:'ef_konfete',kupljeno:true,opremljeno:true}]}}});
assert.equal(u.attrs['data-tema'],'grad');
assert.equal(u.r.vratiOpremljeniEfekatId(),'ef_konfete');
u.p.togglePismo();
assert.equal(restart().k.pismo,'latinica');
podaci.clear();
upis(profil,{zvuk:false});
upis(riznica,{podaci:{teme:[{id:'tema_grad',opremljeno:true,kupljeno:true}]}});
assert.equal(restart().attrs['data-tema'],'grad');
assert.equal(restart().attrs['data-tema'],'grad');
assert.deepEqual([citaj(uredjaj).nivoMuzike,citaj(uredjaj).nivoEfekata],[0,0]);
podaci.clear();
const pocetno={nivoMuzike:2,nivoEfekata:2,haptika:true,haptikaIgre:false,jacinaHaptike:'srednja',zvuk:true,pismo:'latinica'};
restart();
assert.deepEqual(citaj(uredjaj),pocetno);
podaci.set(riznica,'{');
podaci.set(profil,'{');
upis(uredjaj,{pismo:[],nivoMuzike:4,nivoEfekata:'2',haptika:'false',jacinaHaptike:1});
assert.equal(restart().attrs['data-tema'],'drzava');
assert.deepEqual(citaj(uredjaj),pocetno);
// Uređivanje, red bez mreže, prekid sesije i greške upisa.
podaci.clear();
upis(profil,{playerId:'A',nadimak:'Prvi',avatar:'atlas',profilZavrsen:true});
u=restart();
const {p,s,r,ctx}=u;
const input={value:'Prvi',style:{},removeAttribute(k){delete this[k]},setAttribute(k,v){this[k]=v}}, btn={}, status={};
ctx.document.getElementById=id=>({'postavke-nadimak':input,'sacuvaj-nadimak':btn,'avatar-status':status}[id]||null);
const zahtevi=[];
p.posaljiProfilServeru=(ime,avatar,cb)=>zahtevi.push(cb);
p.sacuvajNadimak();
assert.equal(zahtevi.length,0);
input.value='Drugi';
p.sacuvajNadimak();
p.sacuvajNadimak();
assert.equal(zahtevi.length,1);
assert.ok(btn.disabled);
const pismo=p.postavke.pismo;
p.togglePismo();
assert.equal(p.postavke.pismo,pismo);
s.zaustaviZaPromenuProfila();
assert.equal(btn.disabled,false);
zahtevi.shift()({uspeh:true,profil:{playerId:'A',nadimak:'Drugi'}});
assert.equal(p.postavke.nadimak,'Prvi');
input.value='Novi';
p.sacuvajNadimak();
zahtevi.shift()({uspeh:true,profil:{playerId:'A',nadimak:'Novi'}});
assert.equal(citaj(profil).nadimak,'Novi');
p.primiIzmenu({playerId:'B',nadimak:'Drugi'});
assert.equal(p.postavke.nadimak,'Novi');
s.zatraziAvatar('luna');
s.zatraziAvatar('tara');
assert.equal(s.procitajRed(s.kljucReda('A')).nacrt.avatar,'tara');
assert.match(status.textContent,/Tara/i);
assert.equal(p.postavke.avatar,'atlas');
assert.equal(restart().s.procitajRed(s.kljucReda('A')).nacrt.avatar,'tara');
r.osveziPrikaz=()=>{};
p.tematskeBoje=()=>({});
r.opremiPredmet('teme','tema_zivotinja');
assert.equal(citaj(profil).tema,'zivotinja');
p.promeniTemu('grad');
assert.equal(citaj(profil).tema,'zivotinja');
assert.equal(citaj(riznica).podaci.teme.find(t=>t.opremljeno).id,'tema_zivotinja');
s.zahtev={};
p.togglePismo();
assert.equal(p.postavke.pismo,pismo);
s.zahtev=null;
ctx.localStorage.setItem=()=>{throw Error('quota')};
const pre=p.postavkeUredjaja(p.postavke);
p.togglePismo();
p.toggleHaptika();
p.toggleHaptikaIgre();
p.promeniZvuk('nivoMuzike');
assert.deepEqual(p.postavkeUredjaja(p.postavke),pre);
assert.equal(p.snimiULokalnuMemoriju(),false);
s.zatraziAvatar('luna');
assert.equal(s.procitajRed(s.kljucReda('A')).nacrt.avatar,'tara');
{
    const elementi=[], slanja=[];
    const unos={value:'Čаr',parentElement:{after:()=>{}},addEventListener:()=>{}};
    const dokument={addEventListener:()=>{}, getElementById:()=>null,
        createElement:()=>({dataset:{},setAttribute(k,v){this[k]=v},append:b=>elementi.push(b)})};
    const socket={connected:true,timeout(){return this},emit:(ime,paket,cb)=>slanja.push({ime,paket,cb})};
    const soba=runInNewContext(readFileSync(new URL('../www/sobaprijatelja.js',import.meta.url),'utf8')+
        '\n;SobaPrijateljaManager',{document:dokument,Game:{socket},SinhronizacijaManager:s,PodesavanjaManager:p});
    soba.bezPrekida=()=>true;
    soba.posalji('posaljiOfflineZahtev',unos.value,unos);
    slanja.shift().cb(null,{kod:'IZBOR_IMENA',izbor:[{ime:'Čar',playerId:'a'},{ime:'Чар',playerId:'b'}]});
    assert.equal(slanja.length,0);
    assert.equal(elementi.length,2);
    elementi[1].onclick();
    assert.equal(slanja.length,1);
    assert.equal(slanja[0].paket.playerId,'b');
}
console.log('OK podešavanja uređaja i profila');
