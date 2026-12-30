// Stvarni JS tok prijave sa simuliranim Androidom i Socket.IO vezom.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {setImmediate as sledeci} from 'node:timers/promises';

const read = name => readFileSync(new URL('../www/'+name+'.js', import.meta.url), 'utf8');
const src = read('game').split('Game.init();')[0] + '\n' + read('auth') + '\n[Game, GoogleAuthManager]';
const profil = {playerId:'test-igrac', googlePovezan:true};
const noop = () => {};
function proba() {
    const t = {izbor:0, prijava:0, obrada:0, prekidi:0, ekrani:[], poruke:[]};
    const dugme = {setAttribute(k,v){ this[k]=v; }};
    const raw = new EventEmitter();
    Object.assign(raw, {id:'sesija', connected:true, timeout(){return this;},disconnect(){this.connected=false;}});
    raw.on('odjaviProfil', cb=>cb(null,{uspeh:true}));
    raw.on('zatraziGoogleNonce', cb=>cb(null,{uspeh:true,nonce:'test-potvrda'}));
    raw.on('prijavaGoogleNaloga', (p,cb)=>{
        t.prijava++;
        assert.equal(p.idToken,'test-identitet');
        assert.equal(p.nonce,'test-potvrda');
        t.odgovori = cb;
        if (!t.ceka) cb(null,{uspeh:true,profil:{...profil,potrebniUslovi:t.uslovi}});
    });
    const plugin = {async signIn(){
        t.izbor++;
        if (t.kod) throw {code:t.kod};
        if (t.zadrzi) await new Promise(resolve=>{t.nastavi=resolve;});
        return {idToken:'test-identitet'};
    }};
    const [game,auth] = runInNewContext(src,{
        window:{location:{},Capacitor:{getPlatform:()=> 'android',Plugins:{GoogleAuth:plugin}}},
        document:{querySelectorAll:()=>[dugme]},setTimeout,clearTimeout,
        PodesavanjaManager:{postavke:{},zapamtiGosta:noop,postaviSetupPoruku:p=>{t.info=p;}},
        SinhronizacijaManager:{zaustaviZaPromenuProfila:noop},
        UIManager:{prikaziEkran:e=>t.ekrani.push(e),prikaziObavestenje:(n,p)=>t.poruke.push(p)}
    });
    game.socket=game.vezaZaSesiju(raw);
    game.socket.primeniPodatkeProfila=()=>t.obrada++;
    game.prekiniNeuspeluPrijavu=()=>t.prekidi++;
    return Object.assign(t,{game,auth,raw,dugme,klik:()=>auth.prijaviPostojeciProfil()});
}

const t=proba();
t.raw.connected=false;
t.zadrzi=true;
const prvi=t.klik();
await t.klik();
assert.equal(t.dugme['aria-busy'],'true');
assert.equal(t.izbor,0);
t.raw.connected=true;
t.raw.emit('connect');
await sledeci();
await t.klik();
assert.equal(t.izbor,1);
t.nastavi();
await prvi;
await t.klik();
assert.deepEqual([t.prijava,t.obrada,t.ekrani,t.poruke],[1,1,['main-menu'],[]]);
assert.equal(t.dugme['aria-busy'],'false');
assert.doesNotMatch(JSON.stringify(t.auth.tragPrijave),/test-|sesija/);

for (const kod of ['GOOGLE_OTKAZANO','GOOGLE_PREKINUTO','GOOGLE_ISTEK']) {
    const a=proba();
    a.kod=kod;
    await a.klik();
    assert.deepEqual([a.izbor,a.prijava,a.dugme.disabled,a.prekidi],[1,0,false,0]);
    if (kod==='GOOGLE_OTKAZANO') assert.match(a.info,/nije završena/);
    else assert.match(a.poruke[0],kod==='GOOGLE_ISTEK'?/istekla/:/prekinuo/);
    a.kod=null;
    await a.klik();
    assert.deepEqual(a.ekrani,['main-menu']);
}

const b=proba();
b.zadrzi=true;
const izbor=b.klik();
await sledeci();
b.raw.id='promenjena';
b.nastavi();
await izbor;
assert.equal(b.prijava,0);
assert.match(b.info,/promenjena/);

const c=proba();
c.ceka=true;
const zahtev=c.klik();
await sledeci();
const stara=c.game.socket;
c.game.socket={connected:true,id:'nova'};
await stara.odjavi();
await zahtev;
c.odgovori(null,{uspeh:true,profil});
assert.deepEqual([c.obrada,c.ekrani,c.dugme.disabled,c.prekidi],[0,[],false,0]);
assert.match(c.info,/promenjena/);

const d=proba();
d.uslovi=true;
await d.klik();
assert.equal(d.ekrani.length,0);
assert.equal(d.poruke.length,1);
const e=proba();
e.game.preuzmiOdlozenMec=()=>true;
await e.klik();
assert.equal(e.obrada,1);
assert.deepEqual(e.ekrani,[]);
console.log('OK Google povratak, jedan izbor, prekidi, stara sesija, uslovi i meč');
