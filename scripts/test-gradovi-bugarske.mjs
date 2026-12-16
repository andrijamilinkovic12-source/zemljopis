import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const b = require('../www/bazapodataka.js');
const oblasti = b.gradoviBugarskePoOblastima;
const gradovi = Object.values(oblasti).flat();
// NSI, tabela stanovništva po gradovima i polu, 31. 12. 2025.
assert.equal(Object.keys(oblasti).length, 28);
assert.equal(gradovi.length, 257);
assert.equal(new Set(gradovi).size, 256);
assert.deepEqual(Object.keys(oblasti).filter(x => oblasti[x].includes('BJALA')), ['Varna', 'Ruse']);
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
for (const grad of gradovi) {
    assert.equal(b.reci.grad.filter(x => x === grad).length, 1, grad);
    const slovo = b.slovoZaProveru(grad);
    const cirilica = grad.replace(/DŽ|LJ|NJ|./gu, znak => mapa[znak] ?? znak);
    for (const unos of [grad, cirilica, b.normalizujBezDijakritika(grad)]) {
        assert.ok(b.proveriPojam('grad', unos, slovo), unos);
        assert.equal(b.standardizujPojam('grad', unos, slovo), grad, unos);
    }
}
for (const naziv of ['SHUMEN', 'PAZARDZHIK', 'VELIKO TARNOVO']) assert.ok(!b.reci.grad.includes(naziv));
for (const naziv of ['SOPOT', 'KULA', 'TRSTENIK', 'JABLANICA', 'BELICA', 'BOROVO']) assert.ok(gradovi.includes(naziv));
for (const [unos, slovo] of [['Džebel', 'D'], ['Ljubimec', 'L'], ['Šumen', 'S'], ['Trnovo', 'T']]) {
    assert.equal(b.proveriPojam('grad', unos, slovo), false, unos);
}
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const oceni = (slovo, ...stavke) => kviz.proceniKvizOdgovor('brzopotezne', {
    kategorija: 'GRADOVI', pitanje: `Napiši tri grada na slovo ${slovo}.`
}, { stavke }).poeni;
assert.equal(oceni('N', 'Nikopol', 'Никопољ', 'Никопол'), 2);
assert.equal(oceni('B', 'Bjala', 'Бјала', 'Borovo'), 2);
assert.equal(oceni('K', 'Kula', 'Кула', 'Kavarna'), 2);
assert.equal(oceni('Š', 'Šumen', 'Шумен', 'Sumen'), 1);
assert.equal(oceni('V', 'Vršec', 'Vršac', 'Veliko Trnovo'), 3);
assert.equal(oceni('S', 'Sopot', 'Sofija', 'Šumen'), 2);
console.log('Bugarska: 257 gradova, 256 jedinstvenih naziva, oba pisma i bodovanje.');
