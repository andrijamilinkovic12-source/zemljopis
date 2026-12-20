import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import baza from '../www/bazapodataka.js';

// Poredi objavljeni spisak sa stvarnim pravilima igre, nezavisno od redosleda u bazi.
const zapis = readFileSync(new URL('../PREDMETI-2026-12-18.md', import.meta.url), 'utf8');
const redovi = zapis.split(/\r?\n/).filter(red => /^\| (?:DŽ|LJ|NJ|[A-ZŠŽČĆĐ]) \| [^\d]/u.test(red));
const azbuka = [...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'];
const slova = new Map(azbuka.map(c => [baza.presloviULatinicu(c), c]));
const cirilica = s => s.replace(/DŽ|LJ|NJ|[A-ZŠŽČĆĐ]/gu, c => slova.get(c));
const broj = new Map([...slova.keys()].map(s => [s, 0]));
const osnovni = new Set(baza.reci.predmet);
const kljucevi = new Set();
let varijante = 0;
for (const red of redovi) {
    const [, slovo, naziv, drugi] = red.toUpperCase().split('|').map(x => x.trim());
    assert.ok(osnovni.has(naziv), naziv);
    assert.equal(baza.pocetnoSlovoPojma(naziv), slovo, naziv);
    broj.set(slovo, broj.get(slovo) + 1);
    const sinonimi = drugi === '—' ? [] : drugi.split(', ');
    varijante += sinonimi.length;
    for (const pojam of [naziv, ...sinonimi]) {
        const kljuc = baza.normalizujBezDijakritika(pojam).replace(/[ -]/g, '');
        assert.ok(!kljucevi.has(kljuc), pojam);
        kljucevi.add(kljuc);
        if (pojam !== naziv) {
            assert.ok(!osnovni.has(pojam), pojam);
            assert.equal(baza.alijasi.predmet[pojam], naziv, pojam);
        }
        const prvo = baza.pocetnoSlovoPojma(pojam);
        for (const unos of [pojam.toLowerCase(), cirilica(pojam), baza.normalizujBezDijakritika(pojam)]) {
            assert.ok(baza.proveriPojam('predmet', unos, prvo), unos);
            assert.equal(baza.standardizujPojam('predmet', unos, prvo), naziv, unos);
        }
        for (const drugo of slova.keys()) {
            if (drugo !== prvo) assert.equal(baza.proveriPojam('predmet', pojam, drugo), false, pojam + '/' + drugo);
        }
    }
}
assert.equal(redovi.length, 80);
assert.equal(varijante, 12);
for (const [slovo, n] of broj) assert.ok(n >= 2, slovo);
for (const [unos, slovo] of [['Džem', 'DŽ'], ['Đep', 'Đ'], ['Farz', 'F'], ['Пакк', 'П'], ['НЈУТНОВ ДИСК', 'Њ']]) {
    assert.equal(baza.proveriPojam('predmet', unos, slovo), false, unos);
}
assert.equal(baza.standardizujPojam('predmet', 'Lemilicaa', 'L'), 'LEMILICA');
console.log('Provereno 80 predmeta i 12 varijanti na svih 30 slova.');
