import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const b = require('../www/bazapodataka.js');
const redovi = b.naseljaGrcke;
const imena = new Set(b.gradoviGrcke);
assert.equal(redovi.length, 99);
assert.equal(new Set(redovi.map(([id]) => id)).size, 99);
assert.equal(imena.size, 98);
assert.equal(redovi.reduce((s, [, , broj]) => s + broj, 0), 5917869);
for (const [id, grad, broj] of redovi) {
    assert.match(id, /^\d{10}$/);
    assert.ok(broj > 20000, grad);
    assert.ok(imena.has(grad));
    assert.equal(b.reci.grad.filter(x => x === grad).length, 1, grad);
}
assert.deepEqual(redovi.filter(([, x]) => x === 'NEA JONIJA').map(x => x[2]), [30688, 64611]);
assert.equal(Math.min(...redovi.map(x => x[2])), 20152);
assert.equal(b.oznakaDrzaveGrada('Tripoli'), 'GRE/LBY/LBN');
assert.equal(b.oznakaDrzaveGrada('Nea Jonija'), 'GRE');
assert.equal(b.oznakaDrzaveGrada('Aleksandrija'), 'ROU/EGY');
for (const x of ['EDESA', 'EDESSA', 'FLORINA', 'NAUSA', 'SPARTA', 'PREVEZA', 'TERMI', 'PEFKA', 'MANDRA', 'GAZI', 'KRIT', 'SANTORINI']) {
    assert.equal(b.proveriPojam('grad', x, x[0]), false, x);
}
assert.equal(b.nazivGradaZaPrikaz('Керкира', 'К'), 'Krf');
assert.equal(b.nazivGradaZaPrikaz('Tesaloniki', 'T'), 'Solun');
assert.equal(b.proveriPojam('grad', 'Tesaloniki', 'S'), false);
assert.equal(b.proveriPojam('grad', 'Пирејј', 'П'), true);
assert.equal(b.proveriPojam('grad', 'Крфф', 'К'), false);
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const runda = tip => kviz.KVIZ_RUNDE.find(x => x.tip === tip).pitanja;
const oceni = (id, ...stavke) => kviz.proceniKvizOdgovor('brzopotezne',
    runda('brzopotezne').find(x => x.id === id), { stavke }).poeni;
assert.equal(oceni('gradovi-k', 'Krf', 'Керкира', 'Korint'), 2);
assert.equal(oceni('gradovi-k', 'Kilkis', 'Kukuš', 'Kilis'), 2);
assert.equal(oceni('plus-gradovi-r', 'Rodos', 'Родос', 'Retimno'), 2);
assert.equal(oceni('gradovi-p', 'Pirej', 'Patra', 'Patras'), 2);
for (const p of runda('pikado').filter(x => x.kategorija === 'GRADOVI · GRČKA')) {
    assert.ok(imena.has(p.grad.toUpperCase()), p.id);
}
console.log('Grčka: provereno 99 naselja, 98 naziva, prag, varijante i kviz.');
