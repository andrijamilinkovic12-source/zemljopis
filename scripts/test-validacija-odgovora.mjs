import assert from 'node:assert/strict';
import b from '../www/bazapodataka.js';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz, dnevniTestApi: dnevni, sobaTestApi: sobe } = (await import('../server.js')).default;
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
const cirilica = s => s.toUpperCase().replace(/DŽ|LJ|NJ|./gu, c => mapa[c] ?? c);
const prvo = s => b.presloviULatinicu(cirilica(s)[0]);

// Nezavisna kontrola: isprobaj sve pozicije jedne izmene, bez validatora igre.
function blizu(a, z) {
    if (Math.abs(a.length - z.length) > 1) return false;
    if (a.length < z.length) return blizu(z, a);
    for (let i = 1; i < a.length; i++) {
        if (a.length > z.length) {
            if (a.slice(0, i) + a.slice(i + 1) === z) return true;
        } else {
            if (a.slice(0, i) + z[i] + a.slice(i + 1) === z) return true;
            if (i + 1 < a.length && a.slice(0, i) + a[i + 1] + a[i] + a.slice(i + 2) === z) return true;
        }
    }
    return false;
}
function proveri(k, unos, slovo, cilj) {
    const opis = [k, unos, slovo].join(' / ');
    assert.equal(b.proveriPojam(k, unos, slovo), !!cilj, opis);
    if (cilj) assert.equal(b.standardizujPojam(k, unos, slovo), cilj, opis);
    const poeni = sobe.obracunajServerskePoeneRunde({
        zadatoSlovo: slovo, igraci: [{ id: 'a', playerId: 'a' }],
        odgovoriOveRunde: [{ idIgraca: 'a', odgovori: { [k]: unos } }]
    });
    assert.equal(poeni.a, cilj ? 15 : 0, opis);
}

let ukupno = 0, bezKvacica = 0;
for (const [k, reci] of Object.entries(b.reci)) {
    const varijante = b.dozvoljeniKanonskiOblici[k] || {};
    const nazivi = new Set([...reci, ...Object.keys(varijante)]);
    const kandidati = [...nazivi].map(s => [cirilica(s), varijante[s] || s])
        .filter(([s]) => s.replace(/[^\p{L}]/gu, '').length >= 5);
    for (const naziv of nazivi) {
        ukupno++;
        const l = prvo(naziv), cilj = varijante[naziv] || naziv;
        for (const s of [naziv, naziv.toLowerCase(), cirilica(naziv), cirilica(naziv).toLowerCase()]) {
            proveri(k, s, l, cilj);
        }
        proveri(k, naziv, l === 'B' ? 'A' : 'B', null);
        const bez = b.normalizujBezDijakritika(naziv);
        if (bez === naziv) continue;
        bezKvacica++;
        let ocekivano = null;
        if (prvo(bez) === l) {
            if (nazivi.has(bez)) ocekivano = varijante[bez] || bez;
            else if (!/D[JZ]/.test(bez)) {
                const unos = cirilica(bez);
                const moguci = new Set(kandidati.filter(([s]) => s[0] === unos[0] && blizu(unos, s))
                    .map(([, kljuc]) => kljuc));
                if (moguci.size === 1) ocekivano = [...moguci][0];
            }
        }
        proveri(k, bez, l, ocekivano);
    }
}

for (const [k, grupa, slovo, naziv, da, ne] of [
    ['predmet', 'PREDMETI', 'K', 'Ključ', ['Ključ', 'Кључ'], ['Kljuć', 'Кљућ', 'Kljuc', 'Клјуч']],
    ['grad', 'GRADOVI', 'N', 'Niš', ['Niš', 'НИШ'], ['Nis', 'Нис']],
    ['grad', 'GRADOVI', 'Č', 'Čačak', ['Čacak', 'Čaćak', 'Чачак', 'Čačak'.normalize('NFD')], ['Cacak', 'Cačak', 'Ćačak', 'Čacakk']],
    ['grad', 'GRADOVI', 'Đ', 'Đakovo', ['Đakovo', 'Ђаково'], ['Djakovo', 'Дјаково', 'Dakovo']],
    ['drzava', 'DRŽAVE', 'DŽ', 'Džibuti', ['Džibuti', 'Џибути', 'ǅibuti'], ['Dzibuti', 'Дзибути', 'Джибути']],
    ['grad', 'GRADOVI', 'LJ', 'Ljubljana', ['Ljubljana', 'Љубљана', 'ǈubǉana'], ['Лјубљана', 'Љублјана']],
    ['grad', 'GRADOVI', 'NJ', 'Njujork', ['Njujork', 'Њујорк', 'ǋujork'], ['Нјујорк', 'Nјujork']],
    ['grad', 'GRADOVI', 'B', 'Beograd', ['Beogrd', 'Beogradd', 'Beograt', 'Beogard'], ['Beograddd', 'Veograd']],
    ['grad', 'GRADOVI', 'R', 'Ruse', ['Ruse', 'Русе'], []],
    ['grad', 'GRADOVI', 'R', 'Resen', ['Resen', 'Ресен'], []]
]) {
    const p = { kategorija: grupa, pitanje: 'Na slovo ' + slovo, prihvaceni: [naziv], trazeno: 3, poeni: 3, tragovi: ['trag'] };
    for (const tekst of [...da, ...ne]) {
        const ok = da.includes(tekst);
        proveri(k, tekst, slovo, ok ? naziv.toUpperCase() : null);
        for (const tip of ['brzopotezne', 'misterija', 'emoji']) {
            assert.equal(kviz.proceniKvizOdgovor(tip, p, { tekst, stavke: [tekst] }).tacno, ok, tip + ' ' + tekst);
        }
    }
}
for (const [k, unos, l] of [
    ['grad', 'Djakovo', 'D'], ['drzava', 'Dzibuti', 'D'], ['grad', 'Дјаково', 'D'],
    ['drzava', 'Дзибути', 'D'], ['grad', 'Stip', 'S'], ['grad', 'Niksic', 'N'],
    ['grad', 'Kocani', 'K'], ['reka', 'Duna', 'D'], ['predmet', 'Bendzo', 'B'],
    ['grad', 'Ljubljana', 'L'], ['grad', 'Njujork', 'N'], ['drzava', 'Džibuti', 'D']
]) proveri(k, unos, l, null);
proveri('grad', 'Лидз', 'Л', 'LIDZ');
proveri('grad', 'Мидјат', 'М', 'MIDJAT');
assert.equal(b.jednaGreska('AB-CDX', 'AB-CD'), false);
assert.equal(b.jednaGreska('AB CDX', 'AB CD'), false);
assert.equal(b.jednaGreska('AB CDEX', 'AB CDE'), true);
assert.equal(sobe.obracunajServerskePoeneRunde({
    zadatoSlovo: 'Č', igraci: ['a', 'b'].map(id => ({ id, playerId: id })),
    odgovoriOveRunde: [{ idIgraca: 'a', odgovori: { grad: 'Čaćak' } }, { idIgraca: 'b', odgovori: { grad: 'Чачак' } }]
}).a, 5);
for (const [id, unos] of [['balkan-gradovi-s', 'Thessaloniki'], ['balkan-gradovi-s', 'Tesaloniki'],
    ['priroda-jezera-p', 'Veliko Prespansko jezero'], ['srbija-vrelo', 'Reka Vrelo']]) {
    const runda = kviz.KVIZ_RUNDE.find(r => r.pitanja.some(p => p.id === id));
    const p = runda.pitanja.find(p => p.id === id);
    assert.equal(kviz.proceniKvizOdgovor(runda.tip, p, { tekst: unos, stavke: [unos] }).tacno, false, id);
}
assert.equal(kviz.proceniKvizOdgovor('anagram', { resenje: 'Čačak', poeni: 3 }, { tekst: 'Čacak' }).tacno, false);
assert.equal(kviz.proceniKvizOdgovor('brzopotezne', { pitanje: 'Na slovo D', prihvaceni: ['Dunav', 'Dubna'] },
    { stavke: ['Duna'] }).poeni, 0);
assert.equal(kviz.proceniKvizOdgovor('brzopotezne', { kategorija: 'GRADOVI', pitanje: 'Na slovo R' },
    { stavke: ['Resen', 'Rešen', 'Ресен'] }).poeni, 2);

const provereni = new Set();
for (let i = 0; i < 200 && provereni.size < 3; i++) {
    for (const z of dnevni.napraviDnevneZadatke('2026-01-01', i)) {
        const oceni = odgovor => dnevni.proveriDnevneZadatke([z], { [z.kljuc]: odgovor })[0];
        if (z.tip === 'brzopotezne' && z.tekst.includes('na slovo Č')) {
            assert.equal(oceni(['Čacak', 'Чачак', 'Cacak']).tacnih, 1);
            assert.equal(oceni(['Cacak']).tacnih, 0);
            provereni.add(z.tip);
        }
        if (['emoji', 'misterija'].includes(z.tip) && oceni('').resenje === 'Španija') {
            assert.ok(oceni('Шпанија').tacno);
            assert.equal(oceni('Spanija').tacno, false);
            provereni.add(z.tip);
        }
    }
}
assert.equal(provereni.size, 3);
console.log('Provereno', ukupno, 'različitih zapisa po kategorijama i', bezKvacica, 'oblika bez dijakritika, kviz i dnevni izazov.');
