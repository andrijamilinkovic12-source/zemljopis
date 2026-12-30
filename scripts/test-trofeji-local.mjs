import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config = () => ({});
Object.assign(process.env, { ZEMLJOPIS_TEST_MODE: 'true', NODE_ENV: 'test',
    MONGO_URI: 'mongodb://127.0.0.1/synthetic' });
mongoose.connect = () => assert.fail('Bez baze');
const { riznicaTestApi: api, duelTestApi: { server } } = (await import('../server.js')).default;
assert.equal(server.listening, false);
const katalog = (await import('../www/trofeji.js')).default;
const roba = (await import('../www/riznica.js')).default;
const nagrade = {r1:25,r2:75,r3:175,r4:60,r5:70,r6:90,d1:40,d2:120,d3:300};
assert.deepEqual(Object.fromEntries(katalog.map(t => [t.id,t.nagrada])), nagrade);
assert.deepEqual(katalog.map(t => t.uslov), [1,5,12,3,3,3,1000,5000,10000]);
const operacije = katalog.map(({id}) => ({kat:'trofeji',id}));
const oznake = katalog.map(({id}) => ({id,preuzeto:true,napredak:99999,nagrada:99999}));
const profil = {dukati:500,cloudNapredak:{trofeji:[{id:'raniji',napredak:8}]}};
function upis(paket) {
    const p = api.obracunajPromeneProfila(profil,paket);
    profil.cloudNapredak = p;
    profil.dukati = p.riznica.dukati;
    return p;
}
const prazno = upis({trofeji:oznake,operacije});
assert.equal(profil.dukati,500);
assert.ok(!prazno.trofeji.some(t => t.preuzeto));
profil.dukati = 24950;
const kupi = Object.entries(roba).flatMap(([kat,lista]) =>
    lista.filter(x => x.cena).map(x => ({kat,id:x.id})));
const puni = upis({trofeji:oznake,operacije:kupi});
assert.equal(profil.dukati,10000);
assert.ok(!puni.trofeji.some(t => t.preuzeto));
upis({trofeji:oznake});
assert.equal(profil.dukati,10000);
for (const t of katalog) {
    const pre = profil.dukati;
    const zahtev = {operacije:[{kat:'trofeji',id:t.id}]};
    assert.equal(puni.trofeji.find(x => x.id===t.id).napredak,t.uslov);
    upis(zahtev); // izgubljen odgovor
    upis(zahtev);
    assert.equal(profil.dukati,pre+nagrade[t.id]);
}
profil.cloudNapredak = api.spojiCloudNapredak(prazno,profil.cloudNapredak);
const spojeno = upis({operacije});
assert.equal(profil.dukati,10955);
assert.equal(spojeno.trofeji.filter(t => t.preuzeto).length,9);
assert.equal(spojeno.trofeji.find(t => t.id==='raniji').napredak,8);

const citaj = ime => readFileSync(new URL('../www/'+ime+'.js', import.meta.url),'utf8');
assert.doesNotMatch(citaj('game'),/evidentirajTrofejeRunde|TrofejiManager|_trofeji/);
const memorija = new Map(), poruke = [], tajmeri = new Set();
const localStorage = {getItem:k=>memorija.get(k)??null,setItem:(k,v)=>memorija.set(k,v),
    removeItem:k=>memorija.delete(k)};
const Game = {rundaUToku:false};
let modal=false, otvoreno=0;
function klijent() {
    const ctx = {localStorage,Game,document:{addEventListener(){},querySelector:q=>
        q.includes('#main-menu') || (q.includes('dialog[open]') && modal)},
        setTimeout:fn=>{tajmeri.add(fn);return fn;},clearTimeout:fn=>tajmeri.delete(fn),
        UIManager:{prikaziPotvrdu:(...args)=>poruke.push(args)}};
    const {t,s} = runInNewContext(citaj('trofeji')+'\n'+citaj('sinhronizacija')+
        '\n({t:TrofejiManager,s:SinhronizacijaManager})',ctx);
    t.otvoriEkran=()=>otvoreno++;
    assert.equal(t.proveriDukate,undefined);
    assert.equal(t.azurirajNapredak,undefined);
    return {t,s};
}
let {t,s}=klijent();
function potvrda(id,stanje,prijava=false) {
    if (s.playerId!==id) t.resetujProfil();
    Object.assign(s,{playerId:id,spreman:true});
    s.uskladi({revizija:1,napredak:{trofeji:stanje.trofeji}},prijava);
}
function korak() {
    for (const fn of [...tajmeri]) { tajmeri.delete(fn); fn(); }
}
potvrda('A',prazno,true);
t.init();
t.snimiStanje();
korak();
assert.ok(JSON.parse(memorija.get('zemljopis_trofeji')).some(t=>t.id==='raniji'));
assert.equal(tajmeri.size,0);
Game.rundaUToku=true;
potvrda('A',puni);
korak();
assert.equal(poruke.length,0);
Game.rundaUToku=false;
modal=true;
korak();
assert.equal(poruke.length,0);
modal=false;
korak();
assert.equal(poruke.length,1);
for (const x of katalog) assert.ok(poruke[0][1].includes(x.naziv));
assert.deepEqual(poruke[0].slice(3,5),['Pogledaj trofeje','Kasnije']);
poruke[0][2]();
assert.equal(otvoreno,1);
const stariKlik=poruke[0][2];
potvrda('A',puni);
potvrda('A',puni,true);
korak();
assert.equal(poruke.length,1);
potvrda('B',prazno,true);
potvrda('A',puni,true);
stariKlik();
assert.equal(otvoreno,1);
({t,s}=klijent());
potvrda('A',puni,true);
potvrda('A',puni);
potvrda('B',prazno,true);
potvrda('B',puni);
const staraNajava=[...tajmeri][0];
assert.ok(staraNajava);
potvrda('A',puni,true);
staraNajava();
potvrda('A',puni);
korak();
assert.equal(poruke.length,1);
potvrda('B',prazno,true);
potvrda('B',puni);
potvrda('B',spojeno);
korak();
assert.equal(poruke.length,1);
// Ni stari lokalni nacrt sa preuzeto:true ne sme zaseniti potvrđeno stanje.
memorija.set(s.kljucReda(),JSON.stringify({nacrt:{trofeji:oznake}}));
potvrda('B',puni,true);
assert.ok(t.podaci.every(x=>!x.preuzeto));
memorija.delete(s.kljucReda());
potvrda('A',prazno,true);
potvrda('A',{trofeji:[{id:'r1',napredak:1}]});
korak();
assert.equal(poruke.length,2);
assert.equal(poruke[1][0],'Novi trofej!');
potvrda('A',{trofeji:[{id:'r1',napredak:1}]});
korak();
assert.equal(poruke.length,2);
assert.equal(mongoose.connection.readyState,0);
console.log('OK — devet trofeja, isplata, oporavak, spajanje, najave i izolacija profila.');
