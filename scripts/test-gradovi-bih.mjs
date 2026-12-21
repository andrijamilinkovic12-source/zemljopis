import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BazaPodataka = require('../www/bazapodataka.js');

const ocekivaniGradoviFBiH = new Set([
    'BIHAĆ', 'BOSANSKA KRUPA', 'ČAPLJINA', 'CAZIN', 'GORAŽDE', 'GRAČANICA', 'GRADAČAC', 'KONJIC',
    'LIVNO', 'LJUBUŠKI', 'LUKAVAC', 'MOSTAR', 'NOVI TRAVNIK', 'ORAŠJE', 'SARAJEVO', 'SREBRENIK',
    'STOLAC', 'ŠIROKI BRIJEG', 'TUZLA', 'VISOKO', 'ZAVIDOVIĆI', 'ZENICA', 'ŽIVINICE'
]);

const ocekivaniGradoviRS = new Set([
    'BANJA LUKA', 'BIJELJINA', 'ISTOČNO SARAJEVO', 'LAKTAŠI', 'DOBOJ', 'DERVENTA', 'PRIJEDOR',
    'PRNJAVOR', 'TREBINJE', 'ZVORNIK', 'GRADIŠKA', 'TESLIĆ', 'FOČA'
]);

const gradoviFBiH = new Set(BazaPodataka.gradoviSaStatusomGradaUFBiH);
const gradoviRS = new Set(BazaPodataka.gradoviSaStatusomGradaURepubliciSrpskoj);
const gradoviBiH = new Set(BazaPodataka.gradoviSaStatusomGradaUBosniIHercegovini);

assert.equal(gradoviFBiH.size, 23, 'FBiH mora sadržati 23 zakonska grada.');
assert.deepEqual(gradoviFBiH, ocekivaniGradoviFBiH);
assert.equal(gradoviRS.size, 13, 'RS ima 13 gradova od 10. juna 2026.');
assert.deepEqual(gradoviRS, ocekivaniGradoviRS);
assert.equal(gradoviBiH.size, 37, 'U igri se zasebno priznaje i grad Brčko.');
assert.deepEqual(gradoviBiH, new Set([...ocekivaniGradoviFBiH, ...ocekivaniGradoviRS, 'BRČKO']));

const b = BazaPodataka;
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
const varijante = x => [x, x.replace(/DŽ|LJ|NJ|./gu, znak => mapa[znak] ?? znak), b.normalizujBezDijakritika(x)];

for (const grad of gradoviBiH) {
    assert.equal(b.reci.grad.filter(x => x === grad).length, 1, grad);
    for (const unos of [...varijante(grad).slice(0, 2), grad.toLowerCase()]) {
        const slovo = b.slovoZaProveru(grad);
        assert.ok(b.proveriPojam('grad', unos, slovo), unos);
        assert.equal(b.standardizujPojam('grad', unos, slovo), grad);
    }
}

const naziviKojiNisuGradovi = new Set(BazaPodataka.naziviKojiNisuGradoviUBosniIHercegovini);
assert.ok(naziviKojiNisuGradovi.has('BRČKO DISTRIKT'));
assert.ok(naziviKojiNisuGradovi.has('FOČA U FBIH'));
for (const naziv of ['FOČA', 'BRČKO']) assert.ok(!naziviKojiNisuGradovi.has(naziv));
for (const naziv of ['SANSKI MOST', 'VELIKA KLADUŠA', 'KISELJAK']) assert.ok(naziviKojiNisuGradovi.has(naziv));
assert.ok(naziviKojiNisuGradovi.has('KAKANJ'));
assert.ok(naziviKojiNisuGradovi.has('ISTOČNO NOVO SARAJEVO'));
assert.ok(naziviKojiNisuGradovi.has('KANTON SARAJEVO'));

for (const nazivKojiNijeGrad of naziviKojiNisuGradovi) {
    const gradUBugarskoj = nazivKojiNijeGrad === 'JABLANICA';
    assert.equal(b.reci.grad.includes(nazivKojiNijeGrad), gradUBugarskoj, nazivKojiNijeGrad);
    for (const unos of varijante(nazivKojiNijeGrad)) {
        assert.equal(b.proveriPojam('grad', unos, b.slovoZaProveru(nazivKojiNijeGrad)), gradUBugarskoj, unos);
    }
}

assert.equal(BazaPodataka.standardizujPojam('grad', 'Banjaluka', 'B'), 'BANJA LUKA');
assert.equal(BazaPodataka.standardizujPojam('grad', 'Gradacac', 'G'), 'GRADAČAC');
assert.equal(BazaPodataka.standardizujPojam('grad', 'Teslic', 'T'), 'TESLIĆ');

assert.equal(b.proveriPojam('grad', 'Samac', 'Š'), false);
assert.equal(b.proveriPojam('grad', 'Sabac', 'Š'), false);
assert.equal(b.proveriPojam('grad', 'Ljubuški', 'L'), false);
assert.equal(b.proveriPojam('grad', 'Focaa', 'F'), false);

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const trojke = kviz.KVIZ_RUNDE.find(r => r.tip === 'brzopotezne').pitanja;
const naB = trojke.find(p => p.id === 'gradovi-b');
const oceni = (pitanje, ...stavke) => kviz.proceniKvizOdgovor('brzopotezne', pitanje, { stavke }).poeni;
assert.equal(oceni(naB, 'Brčko', 'Брчко', 'Brcko distrikt'), 1);
assert.equal(oceni(naB, 'Banja Luka', 'Бањалука', 'Brcko'), 2);
assert.equal(oceni({kategorija: 'GRADOVI', pitanje: 'Gradovi na slovo F.'}, 'Фоча', 'Foca', 'Foča u FBiH'), 1);
for (const p of trojke.filter(p => p.kategorija === 'GRADOVI')) {
    for (const naziv of naziviKojiNisuGradovi) {
        if (naziv === 'JABLANICA') continue; // Grad u Bugarskoj.
        assert.equal(oceni(p, naziv, b.normalizujBezDijakritika(naziv)), 0, p.id + ' ' + naziv);
    }
}
console.log('BiH: provereni su gradovi oba entiteta, Brčko, izuzeci i bodovanje u kvizu.');
