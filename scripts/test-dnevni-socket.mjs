import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
const trening = !process.argv.includes('--produkcija');
process.env.DNEVNI_TEST_PONAVLJANJE = String(trening);
process.env.KVARTALNI_TEST_CIKLUS = '2026-Q4';
process.env.MONGO_URI = 'mongodb://127.0.0.1/zemljopis-test';
const require = createRequire(import.meta.url);
const { dnevniTestApi: dnevni, duelTestApi: { io, onlineIgraci } } = require('../server.js');
const mongoose = require('mongoose');
const Igrac = mongoose.model('Igrac');
const socket = new EventEmitter();
socket.id = 'test-dnevni';
socket.data = {};
for (const povezi of io.of('/').listeners('connection')) povezi(socket);

const pozovi = async (dogadjaj, podaci = {}) => {
    const [obradi] = socket.listeners('dnevniIzazov' + dogadjaj);
    let rezultat;
    await obradi(podaci, r => { rezultat = r; });
    assert.ok(rezultat, dogadjaj);
    return rezultat;
};

// Pravi Socket.IO obrađivači, sa profilom samo u memoriji.
let profil;
const reset = () => {
    profil = { _id: 'test', dukati: 500, sezonskiCiklus: '2026-Q4', sezonskiPojmovi: 0, svaVremenaPojmovi: 0 };
};
reset();
mongoose.model('LigaStanje').findOne = async () => ({ aktivniCiklus: '2026-Q4' });
Igrac.updateMany = Igrac.updateOne = async () => ({ modifiedCount: 1 });
Igrac.findById = async () => ({
    ...structuredClone(profil), markModified() {}, isModified() { return false; },
    async save() { Object.assign(profil, { dnevniIzazov: this.dnevniIzazov, cloudNapredak: this.cloudNapredak }); }
});
Igrac.findOneAndUpdate = async (filter, update) => {
    for (const [put, uslov] of Object.entries(filter)) {
        const v = put.split('.').reduce((obj, k) => obj?.[k], profil);
        if (uslov && typeof uslov === 'object' && '$ne' in uslov) {
            if (Array.isArray(v) ? v.includes(uslov.$ne) : v === uslov.$ne) return null;
        } else if (uslov !== v && !(uslov === null && v === undefined)) return null;
    }
    Object.assign(profil, update.$set);
    for (const [k, n] of Object.entries(update.$inc || {})) profil[k] = (profil[k] || 0) + n;
    for (const [k, niz] of Object.entries(update.$push || {})) (profil[k] ||= []).push(...niz.$each);
    return structuredClone(profil);
};
assert.equal((await pozovi('Pokreni')).kod, 'PROFIL_NIJE_PRIJAVLJEN');
onlineIgraci[socket.id] = { bazaId: profil._id };
assert.equal((await pozovi('Zavrsi', {datumId: dnevni.datumIdBeograd(new Date())})).kod, 'DNEVNI_NIJE_POKRENUT');
const start = await pozovi('Pokreni');
assert.equal(start.zadaci.length, 7);
assert.equal(start.rokAt - start.pocetakIgreAt, 60000);
const nastavak = await pozovi('Pokreni');
assert.equal(nastavak.nastavak, true);
assert.equal(nastavak.rokAt, start.rokAt);
assert.deepEqual(nastavak.zadaci, start.zadaci);
const { datumId, zadaci } = start;
assert.equal((await pozovi('Zavrsi', {datumId})).kod, 'DNEVNI_UVOD');
assert.equal((await pozovi('Zavrsi', {datumId: '2020-01-01'})).kod, 'DNEVNI_DATUM_NEVAZECI');
const resenja = dnevni.napraviIstekliDnevniRezultat({zadaci}).provera;
const odgovori = {};
zadaci.forEach((z,i) => {
    const r = resenja[i];
    odgovori[z.kljuc] = r.primeri || r.stavke?.map(s => s.resenje) ||
        (r.cilj ? [r.cilj.x, r.cilj.y].join(',') : r.resenje);
});
const pokreniSat = () => {
    profil.dnevniIzazov.pocetakIgreAt = Date.now() - 15000;
    profil.dnevniIzazov.rokAt = profil.dnevniIzazov.pocetakIgreAt + 60000;
};
pokreniSat();
const potvrdi = (brojPotvrda, unos = odgovori, stanje = profil.dnevniIzazov) => pozovi('Potvrdi', {
    datumId, pocetakIgreAt: stanje.pocetakIgreAt, treningId: stanje.treningId, brojPotvrda, odgovori: unos
});
const prvobitniRok = profil.dnevniIzazov.rokAt;
for (let i = 1; i <= 6; i++) {
    const [a, b] = await Promise.all([potvrdi(i), potvrdi(i)]);
    assert.equal(a.rokAt, prvobitniRok + i * 3000);
    assert.equal(b.rokAt, a.rokAt);
    assert.equal((await potvrdi(i, {})).rokAt, a.rokAt);
}
assert.equal((await potvrdi(7)).uspeh, false);
const nastavljeno = await pozovi('Pokreni');
assert.equal(nastavljeno.brojPotvrda, 6);
assert.equal(nastavljeno.trajanjeMs, 78000);
assert.equal(nastavljeno.rokAt, prvobitniRok + 18000);
assert.equal(Object.keys(nastavljeno.potvrdjeniOdgovori).length, 6);
const kraj = await pozovi('Zavrsi', {datumId, odgovori});
assert.equal(kraj.bonusMs, 18000);
assert.equal((await potvrdi(1)).uspeh, false);
assert.equal(kraj.rezultat.tacniPojmovi, 7);
assert.equal(kraj.rezultat.osvojenoDukata, 900);
assert.equal(profil.sezonskiPojmovi, 7);
const saldo = profil.dukati;
const ponovo = await pozovi('Zavrsi', {datumId, odgovori});
assert.equal(ponovo.duplikat, true);
assert.equal(ponovo.dukati, saldo);
assert.equal(ponovo.kvartal.sezonskiPojmovi, 7);
assert.equal(kraj.ponavljanjeDozvoljeno, trening);
if (!trening) assert.equal((await pozovi('Pokreni')).kod, 'VEC_ODIGRANO');
assert.equal((await pozovi('DuplirajNagradu', {datumId})).dukati, saldo + 900);
assert.equal((await pozovi('DuplirajNagradu', {datumId})).duplikat, true);
assert.equal(profil.dukati, saldo + 900);
if (trening) {
    const prethodno = structuredClone(profil);
    let stariId;
    for (let i = 0; i < 10; i++) {
        const ponavljanje = await pozovi('Pokreni');
        const { treningId, zadaci } = ponavljanje;
        assert.ok(treningId && treningId !== stariId);
        assert.equal(zadaci.length, 7);
        assert.equal(ponavljanje.rokAt - ponavljanje.pocetakIgreAt, 60000);
        assert.ok(zadaci.every(z => !start.zadaci.some(p => p.sifra === z.sifra)));
        assert.equal((await pozovi('Pokreni')).treningId, treningId);
        if (stariId) assert.equal((await pozovi('Zavrsi', {datumId, treningId: stariId})).uspeh, false);
        stariId = treningId;
        profil.dnevniTrening.pocetakIgreAt = Date.now() - 10000;
        if (i === 0) {
            profil.dnevniTrening.rokAt = Date.now() - 10;
            continue;
        }
        const resenja = dnevni.napraviIstekliDnevniRezultat({zadaci}).provera;
        const odgovori = {};
        zadaci.forEach((z, j) => {
            const r = resenja[j];
            odgovori[z.kljuc] = r.primeri || r.stavke?.map(s => s.resenje) ||
                (r.cilj ? [r.cilj.x, r.cilj.y].join(',') : r.resenje);
        });
        const podaci = {datumId, treningId, odgovori};
        assert.equal((await potvrdi(1, odgovori, profil.dnevniTrening)).bonusMs, 3000);
        const rezultat = (await pozovi('Zavrsi', podaci)).rezultat;
        assert.equal(rezultat.trening, true);
        assert.equal(rezultat.tacniPojmovi, 7);
        assert.equal(rezultat.osvojenoDukata, 0);
        assert.ok((await pozovi('Zavrsi', podaci)).duplikat);
        const { dnevniTrening, ...stanje } = profil;
        assert.deepEqual(stanje, prethodno);
    }
}
reset();
await pozovi('Pokreni');
pokreniSat();
const grupe = zadaci.filter(z => z.trazeno || Array.isArray(z.levo));
profil.dnevniIzazov.zadaci = [...grupe, ...zadaci.filter(z => !grupe.includes(z))];
assert.equal((await potvrdi(2, {
    kviz_brzopotezne: odgovori.kviz_brzopotezne.slice(0, 2),
    kviz_spojnice: odgovori.kviz_spojnice.slice(0, 5)
})).bonusMs, 0);
assert.equal((await potvrdi(3, {})).bonusMs, 0);
assert.equal((await potvrdi(4)).bonusMs, 3000);
const zakljucano = await pozovi('Zavrsi', {datumId, odgovori});
assert.equal(zakljucano.rezultat.tacniPojmovi, 4);
reset();
await pozovi('Pokreni');
pokreniSat();
profil.dnevniIzazov.rokAt = Date.now() - 1;
assert.equal((await potvrdi(1)).kod, 'DNEVNI_ISTEKAO');
reset();
await pozovi('Pokreni');
pokreniSat();
const deo = await pozovi('Zavrsi', {datumId, odgovori: {
    kviz_brzopotezne: odgovori.kviz_brzopotezne.slice(0,2),
    kviz_spojnice: odgovori.kviz_spojnice.slice(0,3)
}});
assert.equal(deo.rezultat.osnovnaNagrada, 117);
assert.equal(deo.rezultat.bonusPerfektno, 0);
assert.equal(profil.dnevniNiz.brojDana, 1);
reset();
await pozovi('Pokreni');
pokreniSat();
profil.dnevniIzazov.rokAt = Date.now() - 12000;
const kasno = await pozovi('Zavrsi', {datumId, odgovori});
assert.equal(kasno.rezultat.razlog, 'isteklo_vreme');
assert.equal(kasno.rezultat.osvojenoDukata, 0);
assert.equal((await pozovi('DuplirajNagradu', {datumId})).kod, 'NEMA_NAGRADE_ZA_X2');
reset();
await pozovi('Pokreni');
profil.dnevniIzazov.rokAt = Date.now() - 1000;
assert.equal(Boolean((await pozovi('Pokreni')).treningId), trening);
// Pravi klijentski tajmer i potvrde, bez mreže i bez čekanja 60 sekundi.
reset();
await pozovi('Pokreni');
pokreniSat();
const klaseTajmera = new Set();
const elementi = {
    'dnevni-tajmer': { classList: { toggle(ime, prikazi) {
        if (prikazi) klaseTajmera.add(ime);
        else klaseTajmera.delete(ime);
    } } },
    'dnevni-bonus-vreme': {},
    'dnevni-potvrdi-unos': { setAttribute() {} }
};
let sesija;
const igra = runInNewContext(readFileSync(new URL('../www/managers.js', import.meta.url), 'utf8')
    + '\n' + readFileSync(new URL('../www/dnevniizazov.js', import.meta.url), 'utf8')
    + '\nDnevniIzazovManager', {
    document: {
        addEventListener() {}, getElementById: id => elementi[id], querySelector: () => null,
        body: { classList: { contains: () => false } }
    },
    KeyboardManager: { hideKeyboard() {} },
    sessionStorage: { setItem(k, v) { sesija = v; }, getItem: () => sesija },
    clearTimeout() {}, setTimeout() {}
});
let cas = profil.dnevniIzazov.pocetakIgreAt;
let krajIgre = 0;
Object.assign(igra, {
    dnevniPodaci: await pozovi('Pokreni'), pocetakIgreAt: cas, rokAt: cas + 60000,
    izazovUToku: true, sadaServer: () => cas, prikaziPitanje() {},
    zavrsiIzazov: () => { krajIgre++; },
    pozoviServer: (naziv, podaci) => pozovi(naziv.slice('dnevniIzazov'.length), podaci)
});
igra.prikaziZadatke();
assert.equal(elementi['dnevni-tajmer'].textContent, '01:00');
assert.equal(klaseTajmera.size, 0);
for (let i = 0; i < 6; i++) {
    const kljuc = zadaci[i].kljuc;
    igra.odgovori[kljuc] = odgovori[kljuc];
    igra.potvrdiUnos(false);
    assert.equal(igra.indeks, i + 1);
    await igra.potvrdaUToku;
    assert.equal(elementi['dnevni-bonus-vreme'].textContent, '+3 s');
    if (i === 0) {
        assert.equal(elementi['dnevni-tajmer'].textContent, '01:03');
        igra.dnevniPodaci = await pozovi('Pokreni');
        igra.prikaziZadatke();
        assert.equal(igra.indeks, 1);
    }
}
assert.equal(elementi['dnevni-tajmer'].textContent, '01:18');
cas += 60000;
igra.proveriIstekVremena();
assert.equal(krajIgre, 0);
assert.equal(igra.preostaloSekundi(), 18);
igra.potvrdiUnos(false);
assert.equal(krajIgre, 1);
assert.equal(igra.potvrdaUToku, null);
console.log(trening ? 'Neograničen trening radi.' : 'Produkcija dozvoljava samo jedan dnevni pokušaj.');
console.log('Dnevni izazov: početak, nastavak, put, nagrade, ponovljena predaja, 2× i istek rade.');
