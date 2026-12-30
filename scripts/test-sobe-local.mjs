import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config = () => ({});
Object.assign(process.env, { ZEMLJOPIS_TEST_MODE: 'true', MONGO_URI: 'synthetic' });
delete process.env.ZEMLJOPIS_TEST_DNEVNIK;
const api = (await import('../server.js')).default;
const { io, onlineIgraci } = api.duelTestApi;
const { sobe, ocistiTajmereSobe } = api.sobaTestApi;
const dogadjaji = [];
io.to = id => ({ emit: (ime, p) => dogadjaji.push({ id, ime, p }) });
const poslednji = (s, ime) => dogadjaji.findLast(d => d.id === s.id && d.ime === ime)?.p;
function povezi(id) {
    const s = { id, connected: true, data: {}, on(k, fn) { this[k] = fn; },
        join() {}, leave() {}, emit: io.to(id).emit, use(f) { this.filter = f; } };
    io.sockets.sockets.set(id, s);
    onlineIgraci[id] = { id, playerId: id, bazaId: id, ime: 'Test' + id };
    io.of('/').listeners('connection').at(-1)(s);
    return s;
}
const [a,b,c,d,e] = [...'abcde'].map(povezi);
async function pozovi(s, ime, p) {
    let o, dozvola = false;
    const cb = odgovor => { o = odgovor; };
    s.filter([ime, p, cb], () => { dozvola = true; });
    if (dozvola) await s[ime](p, cb);
    return o;
}
const trazi = (s, zahtevId, brojIgraca = 2) => pozovi(s, 'traziJavnuSobu', { zahtevId, brojIgraca });
const otkazi = (s, id) => pozovi(s, 'otkaziCekanjeSobe', id);
const poziv = (s, zahtevId, ...pozvani) => pozovi(s, 'kreirajSobuIPozovi', { zahtevId, pozvani });
const prihvati = (s, pozivId) => pozovi(s, 'prihvatiPozivUSobu', { pozivId, zahtevId: crypto.randomUUID() });
const I = mongoose.model('Igrac');
const veze = { a: ['b','c','d'], b: ['a'], c: ['a'], d: [], e: [] };
I.findById = id => ({ select: () => ({ lean: async () => ({ playerId: id, prijatelji: veze[id] }) }) });
I.find = q => ({ select: () => ({ sort: () => ({ lean: async () =>
    q.playerId.$in.filter(id => veze[id].includes(q.prijatelji)).map(playerId => ({ playerId })) }) }) });
let pauza, naplata = 0;
api.ekonomijaTestApi.naplate.grupa = async (par, provera, start) => {
    assert.ok(provera());
    if (pauza) { pauza.pocetak.resolve(); await pauza.kraj.promise; }
    if (!provera()) throw Error('Otkazano');
    start();
    naplata += par.length;
    return { uspeh: true };
};
const kraj = s => { ocistiTajmereSobe(s); delete sobe[s.id]; };
assert.equal(a.kreirajSobu, undefined);
assert.equal(a.pridruziSeSobi, undefined);
for (const n of [1,6,2.5]) assert.equal((await trazi(a,'pogresno',n)).uspeh,false);
const j = sobe[(await trazi(a,'pretraga-1',3)).kodSobe];
assert.equal((await trazi(a,'duplikat')).uspeh,false);
await trazi(b,'pretraga-2',3);
await a.pokreniIgru(j.id);
assert.equal(j.status,'cekanje');
assert.equal((await otkazi(a,'zastarelo')).otkazano,false);
assert.equal((await prihvati(c,j.id)).uspeh,false);
await trazi(c,'pretraga-3',3);
assert.ok(j.start);
await otkazi(c,'pretraga-3');
assert.equal(j.igraci.length,2);
await trazi(d,'pretraga-4',3);
await new Promise(resolve => setTimeout(resolve,1650));
assert.equal(j.status,'u_igri');
assert.equal(naplata,3);
assert.equal((await otkazi(a,'pretraga-1')).otkazano,false);
kraj(j);

assert.equal((await poziv(a,'jednostrano','d')).uspeh,false);
assert.equal((await poziv(a,'previse-1','b','c','d','e','f')).uspeh,false);
const s = sobe[(await poziv(a,'dva-poziva','b','c','d')).kodSobe];
assert.equal(s.maxIgraca,3);
assert.equal((await trazi(b,'preklapanje')).uspeh,false);
assert.equal((await pozovi(b,'kviz:traziMec','preklapanje')).uspeh,false);
const id = poslednji(b,'pozivUSobu').pozivId;
assert.equal((await prihvati(e,id)).uspeh,false);
assert.ok((await prihvati(b,id)).uspeh);
assert.equal((await prihvati(b,id)).uspeh,false);
await a.pokreniIgru(s.id);
assert.equal(s.status,'cekanje');
c.odbijPozivUSobu(poslednji(c,'pozivUSobu'));
assert.equal(s.maxIgraca,2);
await b.pokreniIgru(s.id);
assert.equal(s.status,'cekanje');
pauza = { pocetak: Promise.withResolvers(), kraj: Promise.withResolvers() };
const pokretanje = a.pokreniIgru(s.id);
await pauza.pocetak.promise;
await otkazi(a,'dva-poziva');
assert.ok(poslednji(b,'sobaZatvorena'));
assert.equal(sobe[s.id],undefined);
const novi = await trazi(b,'nova-pretraga');
pauza.kraj.resolve();
await pokretanje;
pauza = null;
assert.equal(naplata,3);
assert.ok(sobe[novi.kodSobe]);
await otkazi(b,'nova-pretraga');

// Ručni sat za istek i proveru zakašnjelih događaja.
let tajmer;
const napravi = (await import('../sobe.js')).default;
const probne = {};
const izolovano = napravi({ io, sobe: probne, online: onlineIgraci, igrac: id => onlineIgraci[id],
    prijatelji: async () => [{ playerId: 'c' }], zauzet: () => false,
    zakazi(fn, ms) { tajmer = { fn, ms }; } });
izolovano.povezi(e);
const stari = await poziv(e,'test-istek','c');
assert.equal(tajmer.ms,30000);
const istek = tajmer.fn;
istek();
assert.equal(probne[stari.kodSobe],undefined);
const sledeci = await poziv(e,'test-novi','c');
istek();
assert.ok(probne[sledeci.kodSobe]);
await otkazi(e,'test-novi');
assert.match((await poziv(a,'novi-poziv','b')).poruka, /3 sekunde/);
const p = sobe[(await poziv(b,'novi-poziv','a')).kodSobe];
assert.ok((await prihvati(a,poslednji(a,'pozivUSobu').pozivId)).uspeh);
await b.pokreniIgru(p.id);
assert.equal(p.status,'u_igri');
assert.equal(naplata,5);
kraj(p);

// Server odbija zakasnelu dopunu i pre nego što tajmer dobije red za izvršavanje.
{
    const u = povezi('u'), v = povezi('v');
    veze.u = ['v']; veze.v = ['u'];
    const soba = sobe[(await poziv(u,'rok-dopune','v')).kodSobe];
    assert.ok((await prihvati(v,poslednji(v,'pozivUSobu').pozivId)).uspeh);
    const naplate = api.ekonomijaTestApi.naplate;
    const original = naplate.grupa;
    naplate.grupa = async par => ({uspeh:false,bezTokena:par[1]});
    const pre = Date.now();
    await u.pokreniIgru(soba.id);
    assert.ok(soba.rokDopune >= pre+30000 && soba.rokDopune <= Date.now()+30000);
    assert.equal(poslednji(v,'pocetakMecaOdbijen').rok,soba.rokDopune);
    naplate.grupa = original;
    soba.rokDopune = Date.now()-1;
    await v.nastaviPosleDopune(soba.id);
    assert.equal(sobe[soba.id],undefined);
    assert.equal(naplata,5);
    assert.match(poslednji(u,'sobaZatvorena').poruka,/isteklo/);
}

// Obe provere prijateljstva počinju pre prve potvrde. Prvi potvrđen poziv pobeđuje.
for (const prviKviz of [true,false]) {
    const x = povezi(prviKviz ? 'x1' : 'x2'), y = povezi(prviKviz ? 'y1' : 'y2');
    veze[x.id] = [y.id]; veze[y.id] = [x.id];
    const kviz = () => pozovi(x, 'kviz:pozovi', {playerId:y.id, zahtevId:'kviz-slanje'});
    const soba = () => poziv(y,'soba-slanje',x.id);
    const [prvi, drugi] = await Promise.all(prviKviz ? [kviz(), soba()] : [soba(),kviz()]);
    assert.ok(prviKviz ? prvi.id : prvi.kodSobe);
    assert.ok(!drugi.id && !drugi.kodSobe);
    if (prviKviz) {
        assert.equal(poslednji(y,'kviz:poziv').id,prvi.id);
        y['kviz:odgovorPoziv']({id:prvi.id,nedostupan:true});
        assert.match(poslednji(x,'kviz:krajPoziva').poruka,/dostupan/);
        assert.match((await poziv(x,'brzo-slanje',y.id)).poruka,/3 sekunde/);
    } else {
        x.odbijPozivUSobu({pozivId:poslednji(x,'pozivUSobu').pozivId});
        assert.match(poslednji(y,'sobaZatvorena').poruka,/odbio/);
        assert.match((await pozovi(y,'kviz:pozovi',{playerId:x.id,zahtevId:'brzo-slanje'})).poruka,/3 sekunde/);
    }
}
const kod = readFileSync(new URL('../www/game.js', import.meta.url),'utf8').split('Game.init();')[0];
const paketi = [], izbori = [];
const g = vm.runInNewContext(kod + '\nGame', {
    crypto, window: { location: {} }, document: { getElementById: () => null },
    UIManager: { prikaziEkran() {} }, showPlayerSelect: x => izbori.push(x),
    setTimeout(fn,ms) { tajmer = { fn, ms }; }, clearTimeout() {}
});
g.socket = { connected: true, timeout() { return this; }, emit(...args) { paketi.push(args); } };
g.profilSpremanZaIgru = () => true;
g.traziSobu(5);
const prvi = g.cekanje;
assert.equal(tajmer.ms,30000);
tajmer.fn();
assert.ok(prvi.izbor);
g.nastaviCekanje();
assert.equal(g.cekanje,prvi);
assert.equal(paketi.length,1);
g.otkaziCekanjeSobe('private');
assert.equal(izbori.length,0);
paketi[1][2](null,{ zahtevId: prvi.zahtevId, otkazano: true });
assert.deepEqual(izbori,['private']);
g.traziSobu(2);
paketi[0][2]({ uspeh: true, kodSobe: 'stara' });
assert.equal(g.trenutnaSoba,null);
assert.notEqual(g.cekanje.zahtevId,prvi.zahtevId);
console.log('OK — javne i prijateljske sobe, rokovi, naplata, promene sastava i čekanje.');
