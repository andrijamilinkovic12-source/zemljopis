import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const b = require('../www/bazapodataka.js');
const spisak = [
    ...b.gradoviSaStatusomGradaUSrbiji, ...b.gradoviSaStatusomGradaUHrvatskoj,
    ...b.gradoviSaStatusomGradaUBosniIHercegovini, ...b.gradoviCrneGore,
    ...b.gradoviSaStatusomGradaUSloveniji, ...b.gradoviSeverneMakedonije,
    ...Object.values(b.gradoviBugarskePoOblastima).flat(),
    ...Object.values(b.gradoviRumunijePoOkruzima).flat(),
    ...Object.values(b.gradoviAlbanijePoOkruzima).flat(), ...b.gradoviGrcke, ...b.gradoviTurske
];
assert.equal(spisak.length, 1362);
const imena = new Set(spisak);
assert.equal(imena.size, 1350);
const cir = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
const cirilica = x => x.replace(/DŽ|LJ|NJ|./gu, c => cir[c] ?? c);
const izvor = ime => readFileSync(new URL('../www/' + ime, import.meta.url), 'utf8');
const ui = vm.runInNewContext(izvor('managers.js') + '\nUIManager', { BazaPodataka: b });
const igra = vm.runInNewContext(izvor('game.js').split('Game.init();')[0] + '\nGame', {
    window: { location: {} }, UIManager: ui, BazaPodataka: b
});
const prikaz = vm.runInNewContext(izvor('zemljopis-kviz.js').split('KvizManager.init();')[0] + '\nKvizManager', { UIManager: ui });
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
function trojka(slovo, ...stavke) {
    const p = { kategorija: 'GRADOVI', pitanje: 'Tri grada na slovo ' + slovo + '.' };
    return kviz.proceniKvizOdgovor('brzopotezne', p, { stavke });
}
const kljucevi = new Set();
for (const grad of imena) {
    assert.match(grad, /^[A-PR-VZČĆĐŠŽ]+(?:[ -][A-PR-VZČĆĐŠŽ]+)*$/u);
    const slovo = b.slovoZaProveru(grad);
    const unos = cirilica(grad);
    assert.match(unos, /^[А-ЯЂЈЉЊЋЏ -]+$/u);
    assert.equal(b.nazivGradaZaPrikaz(unos, slovo).toUpperCase(), grad);
    assert.equal(b.standardizujPojam('grad', unos, slovo), grad);
    assert.equal(b.proveriPojam('grad', unos, slovo), true, grad);
    // Oblici bez kvačica proveravaju se zasebno u test-validacija-odgovora.mjs.
    assert.equal(b.standardizujPojam('grad', grad.toLowerCase(), slovo), grad);
    const ocena = trojka(slovo, grad, unos, grad.toLowerCase());
    assert.equal(ocena.poeni, 1, grad);
    assert.ok(!kljucevi.has(ocena.tacniPojmovi[0]), grad);
    kljucevi.add(ocena.tacniPojmovi[0]);
}
for (const [unos, ime] of Object.entries(b.dozvoljeniKanonskiOblici.grad)) {
    if (!imena.has(ime)) continue;
    const slovo = b.slovoZaProveru(unos);
    assert.equal(b.nazivGradaZaPrikaz(unos, slovo).toUpperCase(), ime);
    assert.deepEqual(trojka(slovo, unos).tacniPojmovi, trojka(b.slovoZaProveru(ime), ime).tacniPojmovi, unos);
}
for (const [unos, slovo, naziv] of [
    ['Skopje', 'S', 'Skoplje'], ['Битола', 'B', 'Bitolj'], ['Koper', 'K', 'Kopar'],
    ['Gevgelija', 'G', 'Đevđelija'], ['Pula-Pola', 'P', 'Pula'], ['Belo Polje', 'B', 'Bijelo Polje'],
    ['Rijeka', 'R', 'Rijeka'], ['BanjaLuka', 'B', 'Banja Luka'], ['Kukes', 'K', 'Kukeš'],
    ['Ljač', 'LJ', 'Lač'], ['Kluž', 'K', 'Kluž-Napoka'], ['Драч', 'D', 'Drač'],
    ['Biograd na moru', 'B', 'Biograd na Moru'], ['Ljubljanaa', 'LJ', 'Ljubljana']
]) {
    igra.zadatoSlovo = slovo;
    prikaz.aktivnaRunda = { kategorija: 'GRADOVI', tip: 'brzopotezne', pitanje: 'Grad na slovo ' + slovo };
    for (const boja of ['green', 'yellow']) {
        const html = igra.odgovorZaRezimeHtml({ kategorijaId: 'grad', odgovor: unos, boja });
        assert.ok(html.includes('>' + naziv + '</span>'), html);
    }
    assert.equal(prikaz.nazivZaResenje(unos), naziv);
    assert.equal(ui.odgovorZaPrikaz('grad', false, unos, slovo), unos);
    assert.equal(ui.odgovorZaPrikaz('reka', true, unos, slovo), unos);
}
console.log('Proverena su 1.362 zapisa i 1.350 različitih naziva, oba pisma, prikaz i bodovanje.');
