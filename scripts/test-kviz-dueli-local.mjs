import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config = () => ({});
Object.assign(process.env, { NODE_ENV: 'development', KVIZ_TEST_BOT: 'true',
    ZEMLJOPIS_TEST_MODE: 'true', MONGO_URI: 'synthetic' });
delete process.env.ZEMLJOPIS_TEST_DNEVNIK;
const api = (await import('../server.js')).default;
const { io, onlineIgraci, kvizSobe, ocistiKvizTajmere } = api.duelTestApi;
const { povratak, zakljuciKvizMec } = api.sobaTestApi;
const { nagradaZaMec } = api.ekonomijaTestApi;
const { dozvoliKvizBota } = api.kvizTestApi;
for (const env of [{}, { NODE_ENV: 'development' }, { KVIZ_TEST_BOT: 'true' },
    { NODE_ENV: 'production', KVIZ_TEST_BOT: 'true' }]) assert.equal(dozvoliKvizBota(env), false);

const poruke = [];
io.to = id => ({ emit: (ime, p) => poruke.push({ id, ime, p }) });
function veza(id, playerId = id) {
    const s = { id, data: {}, connected: true, on(k, fn) { this[k] = fn; },
        join() {}, leave() {}, emit: io.to(id).emit };
    io.sockets.sockets.set(id, s);
    onlineIgraci[id] = { id, playerId, bazaId: playerId, ime: playerId };
    io.of('/').listeners('connection').at(-1)(s);
    return s;
}
const a = veza('a'), b = veza('b');
async function pozovi(s, ime, id) {
    let odgovor;
    await s['kviz:' + ime](id, r => { odgovor = r; });
    return odgovor;
}
const trazi = (s, id) => pozovi(s, 'traziMec', id);
const otkazi = (s, id) => pozovi(s, 'otkaziCekanje', id);
const I = mongoose.model('Igrac'), R = mongoose.model('RezervacijaTokena');
let saldo = { a: 2, b: 2 }, rezervacija, pauza;
I.findById = async id => ({ playerId: id, tokeni: saldo[id] });
I.findOneAndUpdate = async ({ _id }) => {
    if (pauza?.faza === 'naplata') await pauza.stani();
    return { playerId: _id, tokeni: --saldo[_id] };
};
R.create = async ([r]) => { rezervacija = r; };
R.findOneAndDelete = async ({ _id }) => {
    assert.equal(rezervacija._id, _id);
    const r = rezervacija;
    rezervacija = null;
    return r;
};
I.updateMany = async filter => { for (const id of filter._id.$in) saldo[id]++; };
mongoose.connection.transaction = async fn => {
    const pre = { ...saldo };
    try { await fn({}); } catch (e) { saldo = pre; throw e; }
    if (rezervacija && pauza?.faza === 'rezervacija') await pauza.stani();
};

// I sa uključenim botom, javni zahtev čeka stvarnog protivnika.
for (const faza of ['naplata', 'rezervacija']) {
    const id = 'pretraga-' + faza;
    assert.ok((await trazi(a, id)).ceka);
    assert.equal((await otkazi(a, 'zastarelo')).otkazano, false);
    const pocetak = Promise.withResolvers(), kraj = Promise.withResolvers();
    pauza = { faza, stani() { pocetak.resolve(); return kraj.promise; } };
    const uparivanje = trazi(b, 'drugi-' + id);
    await pocetak.promise;
    assert.ok((await otkazi(a, id)).otkazano);
    assert.ok(poruke.some(o => o.id === 'b' && o.ime === 'kviz:mecOdbijen' && o.p.pretragaId === 'drugi-' + id));
    assert.ok((await trazi(b, 'novi-' + id)).ceka);
    pauza = null;
    kraj.resolve();
    assert.equal((await uparivanje).uspeh, false);
    assert.ok((await otkazi(b, 'novi-' + id)).otkazano);
    assert.deepEqual(saldo, { a: 2, b: 2 });
    assert.ok(!rezervacija);
    assert.equal(Object.keys(kvizSobe).length, 0);
}
assert.ok((await trazi(a, 'javni-prvi')).ceka);
const javni = kvizSobe[(await trazi(b, 'javni-drugi')).sobaId];
assert.equal(javni.vrstaMeca, 'javni');
assert.equal(javni.runde.length, 7);
assert.deepEqual(saldo, { a: 1, b: 1 });
assert.equal((await otkazi(a, 'javni-prvi')).otkazano, false);
assert.deepEqual(poruke.filter(o => o.ime === 'kviz:pronadjenMec').map(o => o.p.pretragaId),
    ['javni-prvi', 'javni-drugi']);
ocistiKvizTajmere(javni);
delete kvizSobe[javni.id];

// Poziv u istom razvojnom režimu mora čekati saglasnost i naplatiti pravi par.
const nadji = I.findById;
I.findById = () => ({ select: () => ({ lean: async () => ({ playerId: 'a', prijatelji: ['b'] }) }) });
I.find = () => ({ select: () => ({ sort: () => ({ lean: async () => [{ playerId: 'b' }] }) }) });
const poziv = await pozovi(a, 'pozovi', { playerId: 'b', zahtevId: 'test-poziv' });
assert.ok(poziv.id);
assert.equal(Object.keys(kvizSobe).length, 0);
assert.deepEqual(saldo, { a: 1, b: 1 });
await b['kviz:odgovorPoziv']({ id: poziv.id, prihvati: true });
const prijateljski = Object.values(kvizSobe)[0];
assert.equal(prijateljski.vrstaMeca, 'prijateljski');
assert.deepEqual(saldo, { a: 0, b: 0 });
ocistiKvizTajmere(prijateljski);
delete kvizSobe[prijateljski.id];
I.findById = nadji;
const trening = kvizSobe[(await pozovi(a, 'trening', 'trening-1')).sobaId];
assert.ok(trening.testBot && !trening.rezervacija);
assert.equal(trening.vrstaMeca, 'trening');
assert.equal(saldo.a, 0);
assert.ok(povratak.prekini(onlineIgraci.a, () => assert.fail('Istek')));
const nova = veza('nova', 'a');
povratak.vrati(nova);
assert.equal(poruke.at(-1).p.vrstaMeca, 'trening');
trening.rezultati.a.ukupnoPoena = 45;
assert.equal(nagradaZaMec({ ...trening, zavrsenKviz: true }, 'a'), 0);
zakljuciKvizMec(trening);
assert.equal(poruke.at(-1).p.vrstaMeca, 'trening');
assert.equal(poruke.at(-1).p.potvrdaPuta, false);
assert.ok(!poruke.some(o => o.ime === 'kviz:put'));
ocistiKvizTajmere(trening);
delete kvizSobe[trening.id];

// Klijent sa ručnim satom i lažnim socketom.
let vreme, pozvan, zahtev, prikazan = false;
const dialog = { close() { prikazan = false; }, showModal() { prikazan = true; } };
const tokeni = { testKviz: true, imaTokena: () => true };
const ctx = { crypto, TokeniManager: tokeni, KvizPoziv: { posalji(p) { pozvan = p; } },
    document: { getElementById: () => dialog, addEventListener() {} },
    clearTimeout() {}, setTimeout(fn, ms) { vreme = { fn, ms }; } };
const kod = readFileSync(new URL('../www/zemljopis-kviz.js', import.meta.url), 'utf8');
const k = vm.runInNewContext(kod.split('KvizManager.init();')[0] + '\nKvizManager', ctx);
Object.assign(k, { prikaziCekanje() {}, postaviStatus() {}, resetujPrikaz() { this.zavrsiPretragu(); },
    socket: { connected: true, timeout() { return this; }, emit(ime, id, cb) { zahtev = { ime, id, cb }; } } });
k.vrstaMeca = 'javni';
k.igrajPonovo();
assert.equal(zahtev.ime, 'kviz:traziMec');
const prvi = zahtev;
assert.equal(vreme.ms, 30000);
vreme.fn();
assert.ok(prikazan);
k.nastaviPretragu();
assert.ok(!prikazan && k.pretragaId === prvi.id);
k.otkaziCekanje();
zahtev.cb(null, { pretragaId: prvi.id, otkazano: true });
k.igrajPonovo();
assert.notEqual(prvi.id, zahtev.id);
prvi.cb({ uspeh: false });
assert.ok(k.cekanjeUToku);
k.zavrsiPretragu();
k.prijateljski = true;
k.protivnik = { playerId: 'b' };
k.igrajPonovo();
assert.equal(pozvan, k.protivnik);
k.prijateljski = false;
k.vrstaMeca = 'trening';
tokeni.imaTokena = () => false;
k.igrajPonovo();
assert.equal(zahtev.ime, 'kviz:trening');
console.log('OK — javni duel, obe faze otkazivanja, povratak, trening, čekanje i revanš.');
