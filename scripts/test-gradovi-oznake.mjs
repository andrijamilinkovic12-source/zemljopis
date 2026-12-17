import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const b = require('../www/bazapodataka.js');
const izvor = ime => readFileSync(new URL('../www/' + ime, import.meta.url), 'utf8');
const ui = vm.runInNewContext(izvor('managers.js') + '\nUIManager', { BazaPodataka: b });
for (const [naziv, oznaka] of [
    ['Kula', 'BUL/TUR'], ['Кула', 'BUL/TUR'], ['Trstenik', 'BUL'], ['Sopot', 'BUL'],
    ['Požega', 'CRO'], ['Pozega', 'CRO'], ['Jablanica', 'BUL'], ['Bjala', 'BUL'],
    ['Loznica', 'SRB/BUL'], ['Нови Пазар', 'SRB/BUL'], ['Trgovište', 'BUL/ROU'],
    ['Ruše', 'SLO'], ['Ruse', 'BUL'], ['Visoko', 'BIH'], ['Beograd', '']
]) assert.equal(b.oznakaDrzaveGrada(naziv), oznaka, naziv);
assert.equal(b.oznakaDrzaveGrada('Trstenikk', 'T'), 'BUL');
assert.equal(b.oznakaDrzaveGrada('Kula', 'B'), '');
assert.equal(ui.oznakaGradaHtml('grad', false, 'Kula', 'K'), '');
assert.equal(ui.oznakaGradaHtml('predmet', true, 'Kula', 'K'), '');
assert.match(ui.oznakaGradaHtml('grad', true, 'Kula', 'K'), /data-zadrzi-izvorno-pismo="true">\(BUL\/TUR\)/);
assert.equal(b.standardizujPojam('grad', 'Кула', 'K'), 'KULA');
assert.equal(b.proveriPojam('grad', 'Kula', 'K'), true);
const kviz = vm.runInNewContext(izvor('zemljopis-kviz.js').replace('KvizManager.init();', 'KvizManager;'), { UIManager: ui });
kviz.aktivnaRunda = { kategorija: 'GRADOVI', tip: 'brzopotezne', pitanje: 'Tri grada na slovo K.' };
let prikaz = 'Kula';
const element = { insertAdjacentHTML(_, html) { prikaz += html.replace(/<[^>]+>/g, ''); } };
kviz.dodajOznakuGrada(element, 'Kula');
assert.equal(prikaz, 'Kula (BUL/TUR)');
kviz.aktivnaRunda.kategorija = 'PREDMETI';
kviz.dodajOznakuGrada(element, 'Kula');
assert.equal(prikaz, 'Kula (BUL/TUR)');
console.log('Oznake država se dodaju samo pri prikazu gradova.');
