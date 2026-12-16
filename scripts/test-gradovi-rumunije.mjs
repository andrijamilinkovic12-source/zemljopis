import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const b = require('../www/bazapodataka.js');
const okruzi = b.gradoviRumunijePoOkruzima;
const gradovi = Object.values(okruzi).flat();
// SIRUTA S1 2025, 41 okrug i Bukurešt na nivou 2.
assert.equal(Object.keys(okruzi).length, 42);
assert.deepEqual(okruzi['Grad Bukurešt'], ['BUKUREŠT']);
assert.equal(gradovi.length, 319);
assert.equal(new Set(gradovi).size, 318);
assert.deepEqual(Object.keys(okruzi).filter(x => okruzi[x].includes('ŠTEFANEŠTI')), ['Arđeš', 'Botošani']);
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
for (const [naziv, oznaka] of [['Roman', 'BUL/ROU'], ['Slatina', 'CRO/ROU'], ['Sibinj', 'ROU'],
    ['Arad', 'ROU/ISR'], ['Santana', 'ROU/BRA'], ['Aleksandrija', 'ROU/EGY'], ['Viktorija', 'ROU/SEY/CAN'],
    ['Štefanešti', 'ROU'], ['Trgovište', 'BUL/ROU']]) assert.equal(b.oznakaDrzaveGrada(naziv), oznaka);
for (const [unos, cilj] of [['Kluž', 'KLUŽ-NAPOKA'], ['Клуж', 'KLUŽ-NAPOKA'], ['Kalaraši', 'KALARAŠ'], ['Ploješti', 'PLOEŠTI']]) {
    assert.equal(b.standardizujPojam('grad', unos, cilj[0]), cilj);
}
assert.equal(b.proveriPojam('grad', 'Kluž', 'C'), false);
for (const naziv of ['Banat', 'Transilvanija', 'Ilfov', 'Karaš-Severin']) {
    assert.equal(b.proveriPojam('grad', naziv, naziv[0]), false, naziv);
}
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const trojke = kviz.KVIZ_RUNDE.find(r => r.tip === 'brzopotezne').pitanja;
const oceni = (id, ...stavke) => kviz.proceniKvizOdgovor('brzopotezne', trojke.find(p => p.id === id), { stavke }).poeni;
assert.equal(oceni('gradovi-k', 'Kluž', 'Клуж-Напока', 'Kalaraš'), 2);
assert.equal(oceni('plus-gradovi-l', 'Lugoš', 'Lagos', 'Лугош'), 2);
assert.equal(oceni('plus-gradovi-r', 'Roman', 'Rešica', 'Rekaš'), 3);
console.log('Rumunija: 319 gradova, 318 naziva, oba pisma, oznake i bodovanje.');
