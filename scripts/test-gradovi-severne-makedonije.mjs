import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BazaPodataka = require('../www/bazapodataka.js');

const ocekivaniGradovi = new Set([
    'SKOPLJE', 'KUMANOVO', 'BITOLJ', 'PRILEP', 'TETOVO', 'ŠTIP', 'VELES', 'OHRID', 'STRUMICA',
    'GOSTIVAR', 'KAVADARCI', 'KOČANI', 'KIČEVO', 'ĐEVĐELIJA', 'STRUGA', 'RADOVIŠ', 'KRIVA PALANKA',
    'NEGOTINO', 'DEBAR', 'SVETI NIKOLE', 'PROBIŠTIP', 'DELČEVO', 'VINICA', 'RESEN', 'BEROVO', 'KRATOVO', 'BOGDANCI',
    'VALANDOVO', 'DEMIR KAPIJA', 'DEMIR HISAR', 'KRUŠEVO', 'MAKEDONSKA KAMENICA', 'MAKEDONSKI BROD', 'PEHČEVO'
]);

const urbanaSedista = new Set(BazaPodataka.gradoviSeverneMakedonije);
assert.equal(BazaPodataka.gradoviSeverneMakedonije.length, 34);
assert.deepEqual(urbanaSedista, ocekivaniGradovi);

const b = BazaPodataka;
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
for (const grad of urbanaSedista) {
    assert.equal(b.reci.grad.filter(x => x === grad).length, 1, grad);
    const cirilica = grad.replace(/DŽ|LJ|NJ|./gu, znak => mapa[znak] ?? znak);
    for (const unos of [grad, cirilica, b.normalizujBezDijakritika(grad)]) {
        assert.ok(b.proveriPojam('grad', unos, grad[0]), unos);
        assert.equal(b.standardizujPojam('grad', unos, grad[0]), grad, unos);
    }
}

assert.equal(urbanaSedista.has('SARAJ'), false);
assert.equal(b.oznakaDrzaveGrada('Saraj'), 'TUR');
for (const nazivKojiNijeGrad of [
    'AERODROM', 'BUTEL', 'GAZI BABA', 'KARPOŠ', 'KISELA VODA', 'ČAIR', 'ŠUTO ORIZARI',
    'CENTAR', 'ĐORČE PETROV', 'LOZOVO', 'ЛОЗОВО', 'STAR DOJRAN', 'GRADSKO',
    'MAVROVO I ROSTUŠA', 'CENTAR ŽUPA', 'POLOG', 'PELAGONIJA', 'VARDAR'
]) {
    assert.ok(!BazaPodataka.reci.grad.includes(nazivKojiNijeGrad), `${nazivKojiNijeGrad} ne sme biti direktno upisan kao Grad.`);
    assert.equal(BazaPodataka.proveriPojam('grad', nazivKojiNijeGrad, nazivKojiNijeGrad.charAt(0)), false);
}

assert.equal(BazaPodataka.standardizujPojam('grad', 'Skopje', 'S'), 'SKOPLJE');
assert.equal(BazaPodataka.standardizujPojam('grad', 'Kicevo', 'K'), 'KIČEVO');

assert.ok(!b.reci.grad.includes('GEVGELIJA'));
assert.equal(b.standardizujPojam('grad', 'Gevgelija', 'G'), 'ĐEVĐELIJA');
assert.equal(b.proveriPojam('grad', 'Gevgelija', 'Đ'), false);
assert.equal(b.proveriPojam('grad', 'Đevđelija', 'G'), false);
assert.ok(b.proveriPojam('grad', 'Lozova', 'L'));

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const trojke = kviz.KVIZ_RUNDE.find(r => r.tip === 'brzopotezne').pitanja;
const oceni = (id, ...stavke) => kviz.proceniKvizOdgovor('brzopotezne', trojke.find(p => p.id === id), { stavke });
assert.equal(oceni('gradovi-k', 'Kruševo', 'Крушево', 'Kičevo').poeni, 2);
assert.equal(oceni('plus-gradovi-l', 'Lozovo', 'Lozova', 'Лозово').poeni, 1);
const p = { kategorija: 'GRADOVI', prihvaceni: ['Đevđelija'], poeni: 3 };
assert.ok(kviz.proceniKvizOdgovor('emoji', p, { tekst: 'Гевгелија' }).tacno);
console.log('Severna Makedonija: proverena su 34 grada, oba pisma i bodovanje.');
