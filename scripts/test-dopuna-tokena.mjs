import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import mongoose from 'mongoose';

// Simuliraj ekran, reklamu i potvrdu nagrade odvojeno od servera.
let potvrda, ekran, nagrada, poruka;
const pozivi = [], memorija = new Map();
const saldo = tokeni => ({uspeh:true,playerId:'test',tokeni,stanje:tokeni,datum:'2026-12-20',revizija:1,dopune:0});
const kontekst = vm.createContext({
    window: { location: {} }, crypto: globalThis.crypto,
    document: { querySelector: () => null, addEventListener() {}, getElementById: id => id === 'kviz-poziv'
        ? { close() {}, addEventListener() {} } : null },
    setTimeout(){},clearTimeout(){},
    localStorage: { setItem:(k,v)=>memorija.set(k,v),getItem:k=>memorija.get(k),removeItem:k=>memorija.delete(k) },
    PodesavanjaManager: { postavke: { nadimak: 'Test', playerId: 'test' }, zahtevajProfil: () => true },
    UIManager: {
        prikaziPotvrdu(...args) { potvrda = args; },
        prikaziEkran(id) { ekran = id; },
        zatvoriObavestenje() {},
        prikaziObavestenje(naslov) { poruka = naslov; }
    },

});
for (const ime of ['termini', 'tokeni', 'kviz-pozivi', 'zemljopis-kviz', 'game']) {
    const kod = readFileSync(new URL('../www/' + ime + '.js', import.meta.url), 'utf8');
    vm.runInContext(kod.split('\nGame.init();')[0], kontekst);
}
const [t, g, k, poziv] = vm.runInContext('[TokeniManager, Game, KvizManager, KvizPoziv]', kontekst);
const otvoriListu = poziv.lista;
poziv.lista = () => pozivi.push('lista');
const socket = {
    connected: true, timeout() { return this; },
    emit(ime, ...args) {
        if (ime === 'stanjeTokena') return args.at(-1)(null,saldo(t.tokeni));
        if (ime === 'preuzmiTokenNagradu') nagrada = args.at(-1);
        else if (ime === 'potrosiTokenZaSolo' && !t.tokeni) args.at(-1)(null, { ...saldo(0),partijaId:args[0].partijaId,uspeh:false,kod:'NEMA_TOKENA' });
        else pozivi.push(ime);
    }
};
g.socket = k.socket = socket;
Object.assign(k, { resetujPrikaz() {}, prikaziCekanje() {}, postaviStatus() {} });
Object.assign(t, { prikaziIntro: cb => cb(), pokreniBlagiUlazakUSobu() {},
    reklameDostupne:true,adapterReklama:{privatnostSpremna:()=>true,prikaziRewarded(){}},
    prikaziReklamu: (_, opcije) => {
        const potvrda={id:'dopuna-test',test:true};
        t.upisiRed([{vrsta:'token',cilj:opcije.cilj,potvrda}]);
        opcije.onUspeh({potvrda});
    } });
for (const [pocetak, cilj] of [
    [() => g.pokreniIgru('solo'), 'potrosiTokenZaSolo'],
    [() => g.traziSobu(2), 'traziJavnuSobu'],
    [() => g.kreirajPrivatnuSobuIPozoviSaListom(['Test2']), 'kreirajSobuIPozovi'],
    [() => { g.aktivniPozivSobe = { pozivId: 'test-poziv', rok: Date.now()+30000 }; g.prihvatiPozivSobe('test-poziv'); }, 'prihvatiPozivUSobu'],
    [() => k.traziMec(), 'kviz:traziMec'],
    [otvoriListu, 'lista'],
    [() => poziv.posalji({ playerId: 'b' }), 'lista']
]) {
    potvrda = null;
    k.cekanjeUToku = false;
    g.skloniCekanje();
    t.tokeni = 0;
    pocetak();
    assert.deepEqual(potvrda.slice(3, 5), ['Dopuni tokene', 'Odustani']);
    assert.match(potvrda[5].ikona, /status-tokeni.*png/);
    assert.ok(!t.nakonDopune);
    potvrda[2]();
    assert.equal(ekran, 'tokeni-screen');
    t.pogledajReklamu();
    assert.equal(pozivi.length, 0);
    nagrada(null, saldo(1));
    assert.deepEqual(pozivi.splice(0), [cilj]);
}
t.tokeni = 0;
g.aktivniPozivSobe = { pozivId: 'test-poziv', rok: Date.now()+30000 };
g.prihvatiPozivSobe('test-poziv');
potvrda[5].odustani();
assert.deepEqual(pozivi.splice(0), ['odbijPozivUSobu']);
assert.ok(!t.nakonDopune);
potvrda = null;
k.cekanjeUToku = true;
k.odbijenMec({ pretragaId: k.pretragaId, kod: 'PROTIVNIK_BEZ_TOKENA' });
assert.equal(potvrda, null);
assert.equal(k.cekanjeUToku, false);
k.traziMec();
potvrda[2]();
t.pogledajReklamu();
nagrada(new Error('timeout'));
assert.equal(poruka, 'Nagrada čeka potvrdu');
t.pogledajReklamu();
t.otkaziNastavak();
nagrada(null, saldo(1));
assert.equal(pozivi.length, 0);

// Automatska potvrda nastavlja istu akciju samo jednom, bez druge reklame.
let nastavci=0;
t.tokeni=0;
t.nakonDopune={nastavi:()=>nastavci++};
t.pogledajReklamu();
const rucno=nagrada;
t.oporaviNagrade();
nagrada(null,saldo(1));
rucno(null,saldo(1));
assert.equal(nastavci,1);
assert.equal(t.nagrade().length,0);
t.tokeni=0;
t.pogledajReklamu();
t.sesija={};
t.upisNagrade=false;
nagrada(null,saldo(1));
assert.equal(t.tokeni,0);
assert.equal(t.nagrade().length,1);
t.oporaviNagrade();
nagrada(null,{...saldo(5),uspeh:false,kod:'DOPUNA_ISTEKLA'});
assert.equal(t.tokeni,5);
assert.equal(t.nagrade().length,0);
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
    await a['kviz:traziMec']('pretraga-a-' + id, r => assert.ok(r.ceka));
    await b['kviz:traziMec']('pretraga-b-' + id, r => { b.odgovor = r; });
    for (const s of [a, b]) {
        assert.equal(s.odgovor.kod, s.id === id ? 'NEMA_TOKENA' : 'PROTIVNIK_BEZ_TOKENA');
        assert.equal(stanje[s.id], s.id === id ? 0 : 2);
    }
}
const { sobe, zapocniRunduUSobi, ocistiTajmereSobe } = sobaTestApi;
const poruke = [];
io.to = id => ({ emit: (tip, podaci) => poruke.push({ id, tip, podaci }) });
for (const javna of [true, false]) {
    const soba = sobe.proba = { id: 'proba', javna, maxIgraca: 2, status: 'cekanje', trenutnaRunda: 0,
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
