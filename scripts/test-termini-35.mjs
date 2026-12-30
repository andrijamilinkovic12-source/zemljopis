import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import T from '../www/termini.js';
import { default as pismo } from '../www/pismo.js';

const read = file => readFileSync(new URL('../www/' + file, import.meta.url), 'utf8');
const html = read('index.html');
assert.ok(html.includes('src="termini.js"') && html.indexOf('src="termini.js"') < html.indexOf('src="pismo.js"'));
for (const [, id, velika, tekst] of html.matchAll(/data-rezim="(\w+)"( data-velika)?>([^<]+)/g)) {
    const naziv = T.rezimi[id].naziv;
    assert.equal(tekst, velika ? naziv.toUpperCase() : naziv);
}
assert.match(html, /aria-label="Protiv".*data-zadrzi-izvorno-pismo="true">VS</);
assert.doesNotMatch(html, /MULTIPLAYER|GLOBAL CHAT|TOP LISTA|KRAJ TRENINGA|IGRAČI UŽIVO|>MULTI<|REZULTAT MEČA/);
assert.equal(pismo.prikaz('Rang-lista · Globalni čet · Igrači na mreži · POČNI · Protiv'),
    'Ранг-листа · Глобални чет · Играчи на мрежи · ПОЧНИ · Против');
assert.deepEqual(Object.values(T.rezimi).map(r => pismo.prikaz(r.naziv)), [
    'Соло игра','Јавни меч','Меч са пријатељима','Земљопис квиз','Јавни дуел','Дуел са пријатељем','Дневни изазов'
]);
assert.equal(T.rezimi.solo.kratko, 'Solo');
assert.equal(T.rezimi.prijatelji.kratko, 'Prijatelji');
assert.deepEqual(Object.values(T.kategorija), ['Država','Grad','Reka','Planina','Biljka','Životinja','Predmet']);
const polja = new Map();
const document = { readyState:'loading', addEventListener(){}, getElementById(id) {
    if (!polja.has(id)) polja.set(id, {dataset:{}, classList:{add(){},remove(){}}, setAttribute(k,v){ this[k]=v; }});
    return polja.get(id);
}};
const [kviz, dnevni, ikone] = runInNewContext([
    read('termini.js'), read('category-icons.js'), read('dnevniizazov.js'),
    read('zemljopis-kviz.js').split('KvizManager.init();')[0],
    '[KvizManager, DnevniIzazovManager, window.CategoryIcons]'
].join('\n'), { document, window:{} });
for (const {id,naziv} of dnevni.sveKategorije) {
    assert.equal(ikone.naziv(id), naziv);
    assert.ok(html.includes('data-category-label="' + id + '" data-category-name="' + naziv + '">' + naziv + '<'));
}
assert.equal(dnevni.nazivKategorije({tip:'pikado'}), 'Lokacija');
const stare = Object.freeze({tip:'anagram', runda:'Anagram', sifra:'test'});
assert.equal(T.dnevnaRunda(stare), 'Mutna voda');
assert.equal(T.dnevnaRunda({slovo:'P'}), 'Na slovo P');
assert.equal(T.dnevnaRunda({tip:'pikado',runda:'Geografski pikado'}), 'Pikado');
assert.equal(Object.keys(kviz.runde).length, 7);
assert.deepEqual(Object.values(T.runde).map(r => pismo.prikaz(r.kratko)),
    ['Тројке','Спојнице','Мутна вода','Уљез','Ко сам ја?','Емоџи','Пикадо']);
for (const [id,r] of Object.entries(T.runde)) {
    assert.equal(kviz.opisRunde(id, 'Stari naziv').naziv, r.naziv.toUpperCase());
    assert.equal(kviz.runde[id].kratko, r.kratko);
    assert.doesNotMatch(kviz.runde[id].objasnjenje, /\bbod(a|ova)?\b/);
}
kviz.uvodMecaAktivan = true;
for (const n of [3,2,1,0]) {
    kviz.osveziUvodMeca(n);
    assert.equal(polja.get('kviz-match-intro-broj').textContent, n ? String(n) : 'POČNI');
}
for (const [n,i] of [[0,2],[1,0],[2,1],[4,1],[5,2],[11,2],[12,2],[13,2],[14,2],[21,0],[24,1],[101,0],[111,2],[112,2]]) {
    for (const [k,oblici] of Object.entries({
        poen:'poen poena poena', token:'token tokena tokena', dukat:'dukat dukata dukata',
        korak:'korak koraka koraka', runda:'runda runde rundi', dan:'dan dana dana', kroz:'rundu runde rundi'
    })) assert.equal(T.broj(n,k), n + ' ' + oblici.split(' ')[i]);
    assert.equal(T.oblik(n,'pojam'), ['tačan pojam','tačna pojma','tačnih pojmova'][i]);
}
console.log('35 OK — režimi, kategorije, runde, prethodni nazivi, oba pisma, odbrojavanje i brojevi.');
