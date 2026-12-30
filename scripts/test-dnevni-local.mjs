import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';

const require = createRequire(import.meta.url);
const { dnevniTestApi: dnevni, kvizTestApi } = require('../server.js');
const BazaPodataka = require('../www/bazapodataka.js');

assert.equal(dnevni.VREMENSKA_ZONA_IGRE, 'Europe/Belgrade');

assert.equal(
    dnevni.datumIdBeograd(new Date('2026-01-01T22:59:59.000Z')),
    '2026-01-01'
);
assert.equal(
    dnevni.datumIdBeograd(new Date('2026-01-01T23:00:00.000Z')),
    '2026-01-02'
);
assert.equal(
    dnevni.datumIdBeograd(new Date('2026-07-01T21:59:59.000Z')),
    '2026-07-01'
);
assert.equal(
    dnevni.datumIdBeograd(new Date('2026-07-01T22:00:00.000Z')),
    '2026-07-02'
);

assert.equal(dnevni.pomeriDatumId('2024-03-01', -1), '2024-02-29');
assert.equal(dnevni.pomeriDatumId('2026-01-01', -1), '2025-12-31');

const datumId = '2026-07-02';
const prviZadaci = dnevni.napraviDnevneZadatke(datumId);
const drugiZadaci = dnevni.napraviDnevneZadatke(datumId);
assert.deepEqual(prviZadaci, drugiZadaci);
assert.equal(prviZadaci.length, 7);
const fond = new Set();
const prethodna = new Map();
const ciklusi = new Map();
const duzine = new Map(kvizTestApi.KVIZ_RUNDE.map(r => [r.tip, r.pitanja.length]));
const tipovi = new Set();
let poslednjaPrva;
let otvaranja = new Set();
assert.notDeepEqual(prviZadaci, dnevni.napraviDnevneZadatke('2026-07-03'));

for (
    let datum = new Date('2024-01-01T00:00:00.000Z');
    datum <= new Date('2030-12-31T00:00:00.000Z');
    datum.setUTCDate(datum.getUTCDate() + 1)
) {
    const testDatum = datum.toISOString().slice(0, 10);
    const mesoviti = dnevni.napraviDnevneZadatke(testDatum);
    assert.notEqual(mesoviti[0].tip, poslednjaPrva, testDatum);
    poslednjaPrva = mesoviti[0].tip;
    if (datum.getTime() / 86400000 % 7 === 0) otvaranja = new Set();
    assert.ok(!otvaranja.has(poslednjaPrva), testDatum);
    otvaranja.add(poslednjaPrva);
    assert.equal(mesoviti.length, 7);
    assert.equal(new Set(mesoviti.map(z => z.kljuc)).size, 7);
    assert.equal(new Set(mesoviti.map(z => z.tip)).size, 7);
    const istekli = dnevni.napraviIstekliDnevniRezultat({ zadaci: mesoviti }).provera;
    const odgovori = {};
    mesoviti.forEach((z, i) => {
        if (!z.tip) return;
        tipovi.add(z.tip);
        fond.add(z.sifra);
        assert.notEqual(prethodna.get(z.tip), z.sifra, testDatum + ' ' + z.tip);
        prethodna.set(z.tip, z.sifra);
        const krug = z.tip + Math.floor(datum.getTime() / 86400000 / duzine.get(z.tip));
        if (!ciklusi.has(krug)) ciklusi.set(krug, new Set());
        assert.ok(!ciklusi.get(krug).has(z.sifra), krug);
        ciklusi.get(krug).add(z.sifra);
        assert.ok(z.tekst && z.runda && !z.resenje && !z.prihvaceni && !z.id);
        if (z.tip === 'brzopotezne' || z.tip === 'spojnice') {
            const trojke = z.tip === 'brzopotezne';
            const niz = trojke ? istekli[i].primeri : istekli[i].stavke.map(s => s.resenje);
            assert.equal(niz.length, trojke ? 3 : 6);
            const duplikati = { [z.kljuc]: niz.map(() => niz[0]) };
            assert.equal(dnevni.proveriDnevneZadatke([z], duplikati)[0].tacnih, 1);
            odgovori[z.kljuc] = niz;
            return;
        }
        assert.ok(istekli[i].resenje && !istekli[i].tacno);
        if (z.opcije) assert.ok(z.opcije.includes(istekli[i].resenje));
        if (z.tip === 'pikado') {
            assert.ok(!z.cilj);
            assert.equal(z.naziv, 'Lokacija');
            assert.equal(z.kategorija, 'lokacija');
            const {x, y} = istekli[i].cilj;
            odgovori[z.kljuc] = x + ',' + y;
            for (const dist of [15, 15.01]) {
                const pin = (x + (x > 50 ? -dist : dist) * Math.sqrt(0.62)) + ',' + y;
                assert.equal(dnevni.proveriDnevneZadatke([z], { [z.kljuc]: pin })[0].tacno, dist === 15);
            }
        } else odgovori[z.kljuc] = istekli[i].resenje;
    });
    const provera = dnevni.proveriDnevneZadatke(mesoviti, dnevni.normalizujDnevneOdgovore(odgovori));
    provera.forEach((p, i) => assert.equal(p.tacno, !!mesoviti[i].tip, testDatum + ' ' + p.odgovor));
    assert.ok(dnevni.proveriDnevneZadatke(mesoviti, odgovori, true).every(p => !p.tacno));
    const zadaci = dnevni.napraviDnevnePojmove(testDatum);
    assert.equal(new Set(zadaci.map(zadatak => zadatak.slovo)).size, 4);
    zadaci.forEach(zadatak => {
        const reci = [
            ...(BazaPodataka.reci[zadatak.kategorija] || []),
            ...Object.keys(BazaPodataka.alijasi[zadatak.kategorija] || {})
        ];
        assert.ok(
            reci.some(rec => BazaPodataka.presloviULatinicu(rec).startsWith(zadatak.slovo)),
            `${testDatum}: ${zadatak.kategorija} nema odgovor na ${zadatak.slovo}`
        );
    });
}

assert.deepEqual(tipovi, new Set(kvizTestApi.KVIZ_RUNDE.map(r => r.tip)));
assert.equal(fond.size, kvizTestApi.KVIZ_RUNDE.reduce((n, r) => n + r.pitanja.length, 0));
assert.equal(dnevni.bonusZaDnevniNiz(2), 0);
assert.equal(dnevni.bonusZaDnevniNiz(3), 30);
assert.equal(dnevni.bonusZaDnevniNiz(7), 75);
assert.equal(dnevni.bonusZaDnevniNiz(14), 150);

assert.deepEqual(
    dnevni.izracunajDnevniNiz({ dnevniNiz: { poslednjiDatum: '2026-07-01', brojDana: 6 } }, datumId),
    { poslednjiDatum: datumId, brojDana: 7, bonusDukata: 75 }
);
assert.deepEqual(
    dnevni.izracunajDnevniNiz({ dnevniNiz: { poslednjiDatum: '2026-06-30', brojDana: 9 } }, datumId),
    { poslednjiDatum: datumId, brojDana: 1, bonusDukata: 0 }
);

assert.deepEqual(
    dnevni.normalizujDnevneOdgovore({ grad: '  Novi   Sad  ', '$los': 'test', reka: 42 }),
    { grad: 'Novi Sad', reka: '42' }
);

const isteklo = dnevni.napraviIstekliDnevniRezultat({ zadaci: prviZadaci });
assert.equal(isteklo.razlog, 'isteklo_vreme');
assert.equal(isteklo.osvojenoDukata, 0);
assert.equal(isteklo.x2Preuzet, false);
assert.equal(isteklo.provera.length, 7);

console.log('Dnevni izazov: svi lokalni testovi su prošli.');
