import assert from 'node:assert/strict';
import baza from '../www/bazapodataka.js';

const drzave = baza.reci.drzava;
const alijasi = baza.alijasi.drzava;
const slovo = naziv => baza.pocetnoSlovoPojma(naziv);
const azbuka = 'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ';
const mapa = Object.fromEntries([...azbuka].map(c => [baza.presloviULatinicu(c), c]));
const cirilica = naziv => naziv.replace(/DŽ|NJ|LJ|./gu, znak => mapa[znak] ?? znak);
const kljucevi = new Set();

for (const [oblik, cilj] of Object.entries(alijasi)) {
    assert.ok(drzave.includes(cilj), oblik);
    assert.ok(!drzave.includes(oblik), oblik);
}
for (const naziv of [...drzave, ...Object.keys(alijasi)]) {
    const cilj = alijasi[naziv] ?? naziv;
    for (const unos of [naziv, cirilica(naziv), naziv.toLowerCase()]) {
        const zadato = unos === naziv ? slovo(naziv) : cirilica(slovo(naziv));
        assert.ok(baza.proveriPojam('drzava', unos, zadato), unos);
        assert.equal(baza.standardizujPojam('drzava', unos, zadato), cilj, unos);
    }
    assert.equal(baza.proveriPojam('drzava', naziv, slovo(naziv) === 'A' ? 'B' : 'A'), false, naziv);
    kljucevi.add(baza.standardizujPojam('drzava', naziv, slovo(naziv)));
}
assert.equal(kljucevi.size, drzave.length);
for (const [naziv, cilj] of Object.entries({
    'UK': 'UJEDINJENO KRALJEVSTVO', 'VELIKA BRITANIJA': 'UJEDINJENO KRALJEVSTVO',
    'BIH': 'BOSNA I HERCEGOVINA', 'SAD': 'SJEDINJENE AMERIČKE DRŽAVE',
    'UAE': 'UJEDINJENI ARAPSKI EMIRATI'
})) assert.equal(alijasi[naziv], cilj);
for (const naziv of ['ENGLESKA', 'ŠKOTSKA', 'VELS', 'SEVERNA IRSKA']) {
    assert.ok(drzave.includes(naziv));
}
for (const [naziv, zadato] of [['Velika Britanija', 'U'], ['Ujedinjeno Kraljevstvo', 'V'],
    ['UK', 'V'], ['Škotska', 'S'], ['Severna Irska', 'Š']]) {
    assert.equal(baza.proveriPojam('drzava', naziv, zadato), false, naziv);
}

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = (await import('../server.js')).default;
const trojke = kviz.KVIZ_RUNDE.find(r => r.tip === 'brzopotezne').pitanja;
function oceni(pitanje, ...stavke) {
    return kviz.proceniKvizOdgovor('brzopotezne', pitanje, { stavke });
}
for (const p of trojke.filter(p => p.kategorija === 'DRŽAVE')) {
    assert.equal(oceni(p, ...p.prihvaceni.slice(0, 3)).poeni, 3, p.id);
}
const b = trojke.find(p => p.id === 'drzave-b');
const s = trojke.find(p => p.id === 'drzave-s');
assert.equal(oceni(b, 'BiH', 'Bosna i Hercegovina', 'БиХ').poeni, 1);
assert.equal(oceni(s, 'SAD', 'Sjedinjene Američke Države', 'Škotska').poeni, 1);
assert.deepEqual(oceni(s, 'SAD').tacniPojmovi, oceni(s, 'Sjedinjene Američke Države').tacniPojmovi);
assert.equal(oceni(s, 'Severna Irska', 'Srbija', 'SAD').poeni, 3);
assert.equal(oceni({...b, pitanje: 'Države na slovo U.', prihvaceni: ['Uganda']}, 'UK', 'Velika Britanija', 'UAE').poeni, 2);
assert.equal(oceni({...b, pitanje: 'Države na slovo V.', prihvaceni: ['Vels']}, 'UK', 'Velika Britanija', 'Vels').poeni, 2);
assert.notEqual(baza.standardizujPojam('drzava', 'DOMINIKA', 'D'),
    baza.standardizujPojam('drzava', 'DOMINIKANSKA REPUBLIKA', 'D'));
console.log(`Države: ${drzave.length} osnovnih naziva, ${Object.keys(alijasi).length} varijanti.`);
