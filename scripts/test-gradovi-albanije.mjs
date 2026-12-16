import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const b = require('../www/bazapodataka.js');
const okruzi = b.gradoviAlbanijePoOkruzima;
const gradovi = Object.values(okruzi).flat();
assert.deepEqual(Object.values(okruzi).map(x => x.length), [5, 9, 4, 7, 6, 6, 5, 3, 7, 8, 6, 7]);
assert.equal(new Set(gradovi).size, 73);
assert.ok(okruzi.Tirana.includes('TIRANA'));
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
const cirilica = x => x.replace(/DŽ|LJ|NJ|./gu, znak => mapa[znak] ?? znak);
for (const grad of gradovi) {
    assert.equal(b.reci.grad.filter(x => x === grad).length, 1, grad);
    const slovo = b.slovoZaProveru(grad);
    for (const unos of [grad, cirilica(grad), b.normalizujBezDijakritika(grad)]) {
        assert.ok(b.proveriPojam('grad', unos, slovo), unos);
        // Resen je tačan naziv drugog grada.
        assert.equal(b.standardizujPojam('grad', unos, slovo), unos === 'RESEN' ? unos : grad, unos);
    }
}
for (const x of ['DROPUL', 'FINIĆ', 'PUSTEC', 'DUKAĐIN', 'KSAMIL', 'LESKOVIK', 'SKRAPAR', 'TROPOJA']) {
    for (const unos of [x, cirilica(x), b.normalizujBezDijakritika(x)]) {
        assert.equal(b.proveriPojam('grad', unos, x[0]), false, unos);
    }
}
for (const x of ['DROPULL', 'FINIQ', 'DUKAGJIN']) assert.equal(b.proveriPojam('grad', x, x[0]), false);
for (const [ime, kod] of [['Patos', 'ALB/BRA'], ['Balš', 'ROU/ALB'], ['Решен', 'ALB'], ['Resen', 'MKD']]) {
    assert.equal(b.oznakaDrzaveGrada(ime), kod);
}
assert.equal(b.proveriPojam('grad', 'Lješ', 'L'), false);
assert.equal(b.proveriPojam('grad', 'Љеш', 'Lj'), true);
assert.equal(b.standardizujPojam('grad', 'Peškopi', 'P'), 'PIŠKOPEJA');
assert.equal(b.standardizujPojam('grad', 'Krojaa', 'K'), 'KROJA');
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const trojke = kviz.KVIZ_RUNDE.find(r => r.tip === 'brzopotezne').pitanja;
const oceni = (id, ...stavke) => kviz.proceniKvizOdgovor('brzopotezne', trojke.find(p => p.id === id), { stavke }).poeni;
assert.equal(oceni('gradovi-k', 'Kroja', 'Круја', 'Korča'), 2);
assert.equal(oceni('gradovi-k', 'Kavaja', 'Kavala', 'Ksamil'), 2);
assert.equal(oceni('gradovi-b', 'Bušat', 'Busan', 'Бушат'), 2);
assert.equal(oceni('gradovi-b', 'Butel', 'Burel', 'Бурељ'), 1);
assert.equal(oceni('plus-gradovi-r', 'Rešen', 'Ресен', 'Решен'), 2);
assert.equal(oceni('plus-gradovi-r', 'Rubik', 'Rubio', 'Rubikk'), 2);
const p = { kategorija: 'GRADOVI', prihvaceni: ['Rešen'], poeni: 3 };
assert.equal(kviz.proceniKvizOdgovor('emoji', p, { tekst: 'Resen' }).tacno, false);
assert.equal(kviz.proceniKvizOdgovor('emoji', p, { tekst: 'Решен' }).tacno, true);
console.log('Albanija: 73 grada, izuzeci, oba pisma, oznake i bodovanje.');
