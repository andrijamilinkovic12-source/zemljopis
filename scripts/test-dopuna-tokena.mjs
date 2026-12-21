import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import mongoose from 'mongoose';

// Simuliraj ekran, reklamu i potvrdu nagrade odvojeno od servera.
let potvrda, ekran, nagrada, poruka;
const pozivi = [];
const kontekst = vm.createContext({
    window: { location: {} }, crypto: globalThis.crypto,
    document: { addEventListener() {}, getElementById: id => id === 'kviz-poziv'
        ? { close() {}, addEventListener() {} } : null },
    localStorage: { setItem() {}, getItem: () => null },
    PodesavanjaManager: { postavke: { nadimak: 'Test', playerId: 'test' }, zahtevajProfil: () => true },
    UIManager: {
        prikaziPotvrdu(...args) { potvrda = args; },
        prikaziEkran(id) { ekran = id; },
        zatvoriObavestenje() {},
        prikaziObavestenje(naslov) { poruka = naslov; }
    },

});
for (const ime of ['tokeni', 'kviz-pozivi', 'zemljopis-kviz', 'game']) {
    const kod = readFileSync(new URL('../www/' + ime + '.js', import.meta.url), 'utf8');
    vm.runInContext(kod.split('\nGame.init();')[0], kontekst);
}
const [t, g, k, poziv] = vm.runInContext('[TokeniManager, Game, KvizManager, KvizPoziv]', kontekst);
const otvoriListu = poziv.lista;
poziv.lista = () => pozivi.push('lista');
const socket = {
    connected: true, timeout() { return this; },
    emit(ime, ...args) {
        if (ime === 'preuzmiTokenNagradu') nagrada = args.at(-1);
        else if (ime === 'potrosiTokenZaSolo' && !t.tokeni) args.at(-1)(null, { kod: 'NEMA_TOKENA' });
        else pozivi.push(ime);
    }
};
g.socket = k.socket = socket;
Object.assign(k, { resetujPrikaz() {}, prikaziCekanje() {}, postaviStatus() {} });
Object.assign(t, { prikaziIntro: cb => cb(), pokreniBlagiUlazakUSobu() {},
    prikaziReklamu: (_, opcije) => opcije.onUspeh({}) });
for (const [pocetak, cilj] of [
    [() => g.pokreniIgru('solo'), 'potrosiTokenZaSolo'],
    [() => g.traziSobu(2), 'traziJavnuSobu'],
    [() => g.kreirajPrivatnuSobu(3), 'kreirajSobu'],
    [() => g.kreirajPrivatnuSobuIPozoviSaListom(['Test2']), 'kreirajSobuIPozovi'],
    [() => g.pridruziSeSobiDirektno('ABCDE'), 'pridruziSeSobi'],
    [() => k.traziMec(), 'kviz:traziMec'],
    [otvoriListu, 'lista'],
    [() => poziv.posalji({ playerId: 'b' }), 'lista']
]) {
    potvrda = null;
    k.cekanjeUToku = false;
    t.tokeni = 0;
    pocetak();
    assert.deepEqual(potvrda.slice(3, 5), ['Dopuni tokene', 'Odustani']);
    assert.match(potvrda[5].ikona, /status-tokeni.*png/);
    assert.ok(!t.nakonDopune);
    potvrda[2]();
    assert.equal(ekran, 'tokeni-screen');
    t.pogledajReklamu();
    assert.equal(pozivi.length, 0);
    nagrada(null, { uspeh: true, tokeni: 1 });
    assert.deepEqual(pozivi.splice(0), [cilj]);
}
t.tokeni = 0;
g.pridruziSeSobiDirektno('ABCDE');
potvrda[5].odustani();
assert.deepEqual(pozivi.splice(0), ['odbijPozivUSobu']);
assert.ok(!t.nakonDopune);
potvrda = null;
k.cekanjeUToku = true;
k.odbijenMec({ kod: 'PROTIVNIK_BEZ_TOKENA' });
assert.equal(potvrda, null);
assert.equal(k.cekanjeUToku, false);
k.traziMec();
potvrda[2]();
t.pogledajReklamu();
nagrada(new Error('timeout'));
assert.equal(poruka, 'Nagrada čeka potvrdu');
t.pogledajReklamu();
t.otkaziNastavak();
nagrada(null, { uspeh: true, tokeni: 1 });
assert.equal(pozivi.length, 0);

// Pokreni prave Socket.IO rukovaoce bez mreže i baze.
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.KVIZ_TEST_BOT = 'false';
const { sobaTestApi, duelTestApi: { io, onlineIgraci } } = (await import('../server.js')).default;
const povezi = io.of('/').listeners('connection').at(-1);
const stanje = {};
mongoose.connection.transaction = async fn => {
    const pre = {...stanje};
    try { await fn({}); } catch(e) { Object.assign(stanje,pre); throw e; }
};
mongoose.model('RezervacijaTokena').create = mongoose.model('RezervacijaTokena').deleteOne = async () => {};
mongoose.model('Igrac').findById = async id => ({playerId:id,tokeni:stanje[id]});
mongoose.model('Igrac').findOneAndUpdate = async ({ _id, $or }) => {
    if ($or && !stanje[_id]) return null;
    stanje[_id] += $or ? -1 : 1;
    return { tokeni: stanje[_id] };
};
const [a, b] = ['a', 'b'].map(id => {
    const s = { id, data: {}, on(ime, fn) { this[ime] = fn; },
        emit(ime, odgovor) { if (ime === 'kviz:mecOdbijen') this.odgovor = odgovor; } };
    onlineIgraci[id] = { id, playerId: id, bazaId: id };
    io.sockets.sockets.set(id, s);
    povezi(s);
    return s;
});
for (const id of ['a', 'b']) {
    Object.assign(stanje, { a: 2, b: 2, [id]: 0 });
    a.odgovor = null;
    await a['kviz:traziMec'](r => assert.ok(r.ceka));
    await b['kviz:traziMec'](r => { b.odgovor = r; });
    for (const s of [a, b]) {
        assert.equal(s.odgovor.kod, s.id === id ? 'NEMA_TOKENA' : 'PROTIVNIK_BEZ_TOKENA');
        assert.equal(stanje[s.id], s.id === id ? 0 : 2);
    }
}
const { sobe, zapocniRunduUSobi, ocistiTajmereSobe } = sobaTestApi;
const poruke = [];
io.to = id => ({ emit: (tip, podaci) => poruke.push({ id, tip, podaci }) });
for (const javna of [true, false]) {
    const soba = sobe.proba = { id: 'proba', javna, status: 'cekanje', trenutnaRunda: 0,
        igraci: [onlineIgraci.a, onlineIgraci.b], iskoriscenaSlova: [] };
    Object.assign(stanje, { a: 1, b: 0 });
    poruke.length = 0;
    try {
        await zapocniRunduUSobi(soba, io);
        assert.deepEqual(stanje, { a: 1, b: 0 });
        assert.deepEqual(poruke.filter(p => p.podaci.kod === 'NEMA_TOKENA').map(p => p.id), ['b']);
        stanje.b = 1;
        await a.nastaviPosleDopune('proba');
        assert.equal(soba.trenutnaRunda, 0);
        await Promise.all([b.nastaviPosleDopune('proba'), b.nastaviPosleDopune('proba')]);
        assert.deepEqual(stanje, { a: 0, b: 0 });
        assert.equal(poruke.filter(p => p.tip === 'igraPocela').length, 1);
    } finally {
        ocistiTajmereSobe(soba);
        delete sobe.proba;
    }
}
console.log('OK — dopuna, nastavak, odustajanje, greška nagrade i oba redosleda uparivanja.');
