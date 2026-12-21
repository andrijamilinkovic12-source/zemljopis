import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BazaPodataka = require('../www/bazapodataka.js');

const ocekivanaUrbanaSedista = new Set([
    'PODGORICA', 'NIKŠIĆ', 'PLJEVLJA', 'BAR', 'CETINJE', 'ULCINJ', 'TIVAT', 'BERANE',
    'BIJELO POLJE', 'BUDVA', 'HERCEG NOVI', 'ROŽAJE', 'KOTOR',
    'ANDRIJEVICA', 'DANILOVGRAD', 'GOLUBOVCI', 'GUSINJE', 'KOLAŠIN', 'MOJKOVAC',
    'PETNJICA', 'PLAV', 'PLUŽINE', 'ŠAVNIK', 'TUZI', 'ŽABLJAK'
]);

const urbanaSedista = new Set(BazaPodataka.gradoviCrneGore);
assert.equal(urbanaSedista.size, 25, 'Spisak mora sadržati 25 sedišta gradskog karaktera.');
assert.deepEqual(urbanaSedista, ocekivanaUrbanaSedista);

const b = BazaPodataka;
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
const varijante = x => [x, x.replace(/DŽ|LJ|NJ|./gu, znak => mapa[znak] ?? znak), b.normalizujBezDijakritika(x)];
for (const grad of urbanaSedista) {
    assert.equal(b.reci.grad.filter(x => x === grad).length, 1, grad);
    for (const unos of [...varijante(grad).slice(0, 2), grad.toLowerCase()]) {
        const slovo = b.slovoZaProveru(grad);
        assert.ok(b.proveriPojam('grad', unos, slovo), unos);
        assert.equal(b.standardizujPojam('grad', unos, slovo), grad);
        assert.equal(b.proveriPojam('grad', unos, slovo === 'A' ? 'B' : 'A'), false, unos);
    }
}

const naziviKojiNisuGradovi = new Set(BazaPodataka.naziviKojiNisuGradoviUCrnojGori);
assert.ok(naziviKojiNisuGradovi.has('ZETA'));
assert.ok(naziviKojiNisuGradovi.has('KLIČEVO'));
assert.ok(naziviKojiNisuGradovi.has('BOKA KOTORSKA'));

for (const nazivKojiNijeGrad of naziviKojiNisuGradovi) {
    assert.ok(!BazaPodataka.reci.grad.includes(nazivKojiNijeGrad), `${nazivKojiNijeGrad} ne sme biti direktno upisan kao Grad.`);
    for (const unos of varijante(nazivKojiNijeGrad)) {
        assert.equal(b.proveriPojam('grad', unos, b.slovoZaProveru(nazivKojiNijeGrad)), false, unos);
    }
}

assert.equal(b.proveriPojam('grad', 'Niksic', 'N'), false);
assert.equal(b.standardizujPojam('grad', 'Nikšic', 'N'), 'NIKŠIĆ');
assert.equal(BazaPodataka.standardizujPojam('grad', 'BijeloPolje', 'B'), 'BIJELO POLJE');
assert.equal(BazaPodataka.standardizujPojam('grad', 'Rozaje', 'R'), 'ROŽAJE');

assert.equal(b.proveriPojam('grad', 'Klicevo', 'K'), false);
assert.equal(b.proveriPojam('grad', 'Kicevo', 'K'), true);
assert.equal(b.proveriPojam('grad', 'Zeta', 'Z'), false);
assert.equal(b.proveriPojam('reka', 'Zeta', 'Z'), true);
assert.equal(b.proveriPojam('grad', 'Savnik', 'S'), false);
assert.equal(b.proveriPojam('grad', 'Zabljak', 'Z'), false);

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const oceni = (slovo, ...stavke) => kviz.proceniKvizOdgovor('brzopotezne',
    { kategorija: 'GRADOVI', pitanje: `Napiši tri grada na slovo ${slovo}.`, trazeno: 3 }, { stavke });
for (const grad of urbanaSedista) {
    assert.equal(oceni(b.slovoZaProveru(grad), ...varijante(grad)).poeni, 1, grad);
}
assert.equal(oceni('H', 'Herceg Novi', 'Херцегнови', 'Herceg-Novi').poeni, 1);
assert.equal(oceni('B', 'Belo Polje', 'BijeloPolje', 'Бијело Поље').poeni, 1);
assert.equal(oceni('K', 'Klicevo', 'Kličevo', 'Kotor').poeni, 1);
assert.equal(oceni('P', 'Petnjica', 'Plav', 'Pluzine').poeni, 3);
assert.equal(oceni('G', 'Golubovci', 'Gusinje', 'Голубовци').poeni, 2);
assert.equal(oceni('Z', 'Zeta', 'Zabljak').poeni, 0);
console.log('Crna Gora: proverena su gradska sedišta, oba pisma, izuzeci i bodovanje u kvizu.');
