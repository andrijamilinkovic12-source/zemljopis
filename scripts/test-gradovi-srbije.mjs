import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BazaPodataka = require('../www/bazapodataka.js');

const zakonskiGradovi = new Set(BazaPodataka.gradoviSaStatusomGradaUSrbiji);
const ocekivaniGradovi = new Set([
    'BEOGRAD', 'BOR', 'VALJEVO', 'VRANJE', 'VRŠAC', 'ZAJEČAR', 'ZRENJANIN', 'JAGODINA',
    'KIKINDA', 'KRAGUJEVAC', 'KRALJEVO', 'KRUŠEVAC', 'LESKOVAC', 'LOZNICA', 'NIŠ', 'NOVI PAZAR',
    'NOVI SAD', 'PANČEVO', 'PIROT', 'POŽAREVAC', 'PRIŠTINA', 'PROKUPLJE', 'SMEDEREVO', 'SOMBOR',
    'SREMSKA MITROVICA', 'SUBOTICA', 'UŽICE', 'ČAČAK', 'ŠABAC'
]);

assert.equal(zakonskiGradovi.size, 29, 'Spisak mora sadržati 29 gradova sa zakonskim statusom.');
assert.deepEqual(zakonskiGradovi, ocekivaniGradovi);

const slovo = naziv => BazaPodataka.slovoZaProveru(naziv);
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [BazaPodataka.presloviULatinicu(c), c]));
const varijante = naziv => [naziv, naziv.replace(/DŽ|LJ|NJ|./gu, x => mapa[x] ?? x), BazaPodataka.normalizujBezDijakritika(naziv)];
for (const grad of zakonskiGradovi) {
    assert.equal(BazaPodataka.reci.grad.filter(x => x === grad).length, 1, grad);
    for (const unos of [...varijante(grad).slice(0, 2), grad.toLowerCase()]) {
        assert.ok(BazaPodataka.proveriPojam('grad', unos, slovo(grad)), unos);
        assert.equal(BazaPodataka.standardizujPojam('grad', unos, slovo(grad)), grad);
    }
}

const opstine = new Set(BazaPodataka.opstineSrbije);
assert.equal(opstine.size, 145);
const istoimeniGradovi = new Set(['POŽEGA', 'DIMITROVGRAD', 'TRGOVIŠTE', 'KULA', 'TRSTENIK']);
for (const naziv of opstine) {
    assert.ok(!zakonskiGradovi.has(naziv));
    for (const unos of varijante(naziv)) {
        assert.equal(BazaPodataka.proveriPojam('grad', unos, slovo(naziv)), istoimeniGradovi.has(naziv), unos);
    }
}
const iskljuceni = ['PRIZREN', 'PEĆ', 'KOSOVSKA MITROVICA', 'UROŠEVAC', 'ZEMUN'];
for (const naziv of iskljuceni) {
    assert.ok(!BazaPodataka.reci.grad.includes(naziv));
    assert.ok(!Object.values(BazaPodataka.alijasi.grad).includes(naziv));
}
for (const naziv of [...iskljuceni, 'PRISHTINA', 'PEJA', 'MITROVICA', 'FERIZAJ', 'NOVI BEOGRAD', 'NIŠKA BANJA']) {
    assert.equal(BazaPodataka.proveriPojam('grad', naziv, slovo(naziv)), false, naziv);
}
assert.ok(BazaPodataka.proveriPojam('grad', 'Negotino', 'N'));
assert.ok(BazaPodataka.proveriPojam('grad', 'Stari Grad', 'S'));

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const pikado = kviz.KVIZ_RUNDE.find(r => r.tip === 'pikado').pitanja;
assert.equal(pikado.find(p => p.id === 'prizren')?.kategorija, 'NASELJA · SRBIJA');
for (const p of pikado.filter(p => p.kategorija === 'GRADOVI · SRBIJA')) {
    assert.ok(zakonskiGradovi.has(p.grad.toUpperCase()), p.id);
}
const trojke = kviz.KVIZ_RUNDE.find(r => r.tip === 'brzopotezne').pitanja;
for (const p of trojke.filter(p => p.kategorija === 'GRADOVI')) {
    for (const unos of [...opstine, ...iskljuceni]) {
        if (!istoimeniGradovi.has(unos)) {
            assert.equal(kviz.proceniKvizOdgovor('brzopotezne', p, { stavke: [unos] }).poeni, 0, p.id + ' ' + unos);
        }
    }
}
console.log('Srbija: provereno je 29 gradova, 145 opština, bodovanje i kategorije u Pikadu.');
