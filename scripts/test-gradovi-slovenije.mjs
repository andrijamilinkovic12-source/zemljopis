import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BazaPodataka = require('../www/bazapodataka.js');

const ocekivaniGradovi = new Set([
    'AJDOVŠČINA', 'BLED', 'BOVEC', 'BREŽICE', 'CELJE', 'ČRNOMELJ', 'DOMŽALE', 'GORNJA RADGONA',
    'HRASTNIK', 'IDRIJA', 'ILIRSKA BISTRICA', 'IZOLA', 'JESENICE', 'KAMNIK', 'KOČEVJE', 'KOPAR',
    'KOSTANJEVICA NA KRKI', 'KRANJ', 'KRŠKO', 'LAŠKO', 'LENDAVA', 'LITIJA', 'LJUBLJANA', 'LJUTOMER',
    'MARIBOR', 'METLIKA', 'MURSKA SOBOTA', 'NOVA GORICA', 'NOVO MESTO', 'ORMOŽ', 'PIRAN', 'POSTOJNA',
    'PTUJ', 'RADEČE', 'RADOVLJICA', 'RAVNE NA KOROŠKEM', 'SEVNICA', 'SEŽANA', 'SLOVENSKA BISTRICA',
    'SLOVENJ GRADEC', 'SLOVENSKE KONJICE', 'ŠKOFJA LOKA', 'ŠOŠTANJ', 'TOLMIN', 'TRBOVLJE', 'TRŽIČ',
    'VELENJE', 'VIŠNJA GORA', 'VRHNIKA', 'ZAGORJE OB SAVI', 'ŽALEC', 'CERKNICA', 'DRAVOGRAD', 'GROSUPLJE',
    'LOGATEC', 'MEDVODE', 'MENGEŠ', 'MEŽICA', 'PREVALJE', 'RIBNICA', 'ROGAŠKA SLATINA', 'RUŠE',
    'ŠEMPETER PRI GORICI', 'ŠENTJUR', 'TREBNJE', 'ŽELEZNIKI', 'ŽIRI', 'LENART V SLOVENSKIH GORICAH', 'ZREČE'
]);

const zakonskiGradovi = new Set(BazaPodataka.gradoviSaStatusomGradaUSloveniji);
assert.equal(zakonskiGradovi.size, 69, 'Spisak mora sadržati 69 naselja sa statusom grada.');
assert.deepEqual(zakonskiGradovi, ocekivaniGradovi);

const b = BazaPodataka;
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
const varijante = x => [x, x.replace(/DŽ|LJ|NJ|./gu, znak => mapa[znak] ?? znak), b.normalizujBezDijakritika(x)];
for (const grad of zakonskiGradovi) {
    assert.equal(b.reci.grad.filter(x => x === grad).length, 1, grad);
    const slovo = b.slovoZaProveru(grad);
    for (const unos of [...varijante(grad).slice(0, 2), grad.toLowerCase()]) {
        assert.ok(b.proveriPojam('grad', unos, slovo), unos);
        const cilj = unos === 'RUSE' ? 'RUSE' : grad;
        assert.equal(b.standardizujPojam('grad', unos, slovo), cilj, unos);
    }
}

const naziviKojiNisuGradovi = new Set(BazaPodataka.naziviKojiNisuGradoviUSloveniji);
assert.ok(naziviKojiNisuGradovi.has('ANKARAN'));
assert.ok(naziviKojiNisuGradovi.has('MORAVSKE TOPLICE'));
assert.ok(naziviKojiNisuGradovi.has('POMURJE'));

for (const nazivKojiNijeGrad of naziviKojiNisuGradovi) {
    assert.ok(!BazaPodataka.reci.grad.includes(nazivKojiNijeGrad), `${nazivKojiNijeGrad} ne sme biti direktno upisan kao Grad.`);
    for (const unos of varijante(nazivKojiNijeGrad)) {
        assert.equal(b.proveriPojam('grad', unos, b.slovoZaProveru(nazivKojiNijeGrad)), false, unos);
    }
}

assert.equal(BazaPodataka.standardizujPojam('grad', 'Koper', 'K'), 'KOPAR');
for (const naziv of ['Ljubljana', 'Ljutomer']) {
    assert.equal(b.proveriPojam('grad', naziv, 'L'), false);
    assert.equal(b.proveriPojam('grad', naziv, 'Љ'), true);
}
assert.equal(BazaPodataka.standardizujPojam('grad', 'Novo mesto', 'N'), 'NOVO MESTO');

for (const naziv of ['Brda', 'Dobrovnik', 'Mirna', 'Trzin', 'Laznica', 'Loka', 'Portorož']) {
    assert.equal(b.proveriPojam('grad', naziv, b.slovoZaProveru(naziv)), false, naziv);
}
for (const naziv of ['Križevci', 'Vodice', 'Dubrovnik', 'Tržič', 'Loznica', 'Ankara']) {
    assert.ok(b.proveriPojam('grad', naziv, b.slovoZaProveru(naziv)), naziv);
}

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const trojke = kviz.KVIZ_RUNDE.find(r => r.tip === 'brzopotezne').pitanja;
const oceni = (id, ...stavke) => kviz.proceniKvizOdgovor('brzopotezne', trojke.find(p => p.id === id), { stavke });
assert.equal(oceni('gradovi-k', 'Koper', 'Kopar', 'Копар').poeni, 1);
assert.equal(oceni('plus-gradovi-l', 'Ljubljana', 'Љутомер', 'Laznica').poeni, 0);
assert.equal(oceni('plus-gradovi-r', 'Ruše', 'Ruse', 'Руше').poeni, 2);
assert.equal(oceni('gradovi-b', 'Brda', 'Bled', 'Bovec').poeni, 2);
const p = { kategorija: 'GRADOVI', prihvaceni: ['Ruše'], poeni: 3 };
assert.equal(kviz.proceniKvizOdgovor('emoji', p, { tekst: 'Ruse' }).tacno, false);
assert.equal(kviz.proceniKvizOdgovor('emoji', p, { tekst: 'Руше' }).tacno, true);
console.log('Slovenija: provereno je 69 gradova, izuzeci, pisma i bodovanje u kvizu.');
