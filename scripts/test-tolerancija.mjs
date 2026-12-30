import assert from 'node:assert/strict';
import baza from '../www/bazapodataka.js';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = (await import('../server.js')).default;
for (const [kategorija, nazivi] of Object.entries(baza.reci)) {
    for (const naziv of nazivi) {
        assert.ok(baza.proveriPojam(kategorija, naziv, baza.slovoZaProveru(naziv)), naziv);
    }
}
const oceni = (tip, cilj, unos) => kviz.proceniKvizOdgovor(tip,
    { prihvaceni: [cilj], poeni: 3, tragovi: ['trag'] }, { tekst: unos }).tacno;

for (const [kategorija, cilj, unos] of [
    ['drzava', 'SRBIJA', 'Srbij'], ['drzava', 'SRBIJA', 'Srbijaa'],
    ['drzava', 'SRBIJA', 'Србијаа'], ['drzava', 'SRBIJA', 'Srbija'],
    ['drzava', 'SRBIJA', 'Srbeja'], ['drzava', 'SRBIJA', 'Srbjia'],
    ['grad', 'BEOGRAD', 'Beogra'], ['reka', 'DUNAV', 'Dunavv'],
    ['planina', 'KOPAONIK', 'Kopaoni'], ['biljka', 'KROMPIR', 'Krompi'],
    ['zivotinja', 'MEDVED', 'Medve'], ['predmet', 'OLOVKA', 'Olovkaa']
]) {
    assert.ok(baza.proveriPojam(kategorija, unos, cilj[0]), unos);
    assert.equal(baza.standardizujPojam(kategorija, unos, cilj[0]), cilj);
    assert.equal(baza.proveriPojam(kategorija, cilj + 'aa', cilj[0]), false);
    for (const tip of ['misterija', 'emoji']) {
        assert.ok(oceni(tip, cilj, unos), unos);
        assert.equal(oceni(tip, cilj, cilj + 'aa'), false);
    }
}
for (const unos of ['Irn', 'Iram', 'Irana']) {
    assert.equal(baza.proveriPojam('drzava', unos, 'I'), false);
    assert.equal(oceni('emoji', 'Iran', unos), false);
}
assert.equal(oceni('emoji', 'Japan', 'Japa'), true);
assert.equal(oceni('emoji', 'Ljubav', 'Ljubaa'), true);
assert.equal(oceni('emoji', 'Ljudi', 'Ljudii'), false);
assert.equal(baza.proveriPojam('drzava', 'Trbija', 'S'), false);
assert.equal(baza.proveriPojam('drzava', 'Šrbija', 'S'), false);
assert.equal(baza.proveriPojam('drzava', 'Skotska', 'Š'), false);
assert.equal(baza.proveriPojam('drzava', 'Skotska', 'S'), false);
assert.equal(baza.proveriPojam('drzava', 'Sjedinjene   Americke Drzave', 'S'), false);
assert.equal(baza.proveriPojam('drzava', 'Sjedinjene   Američke Drzave', 'S'), true);
assert.equal(baza.proveriPojam('reka', 'Duna', 'D'), false);
const trojke = (slovo, kategorija, prihvaceni, stavke) => kviz.proceniKvizOdgovor(
    'brzopotezne', { pitanje: slovo && 'Na slovo ' + slovo, kategorija, trazeno: 3, prihvaceni }, { stavke });
assert.deepEqual(trojke('S','DRŽAVE', ['Srbija'], ['Srbij', 'Srbija', 'Srbijaa']).tacniPojmovi, ['srbija']);
assert.equal(trojke('B','GRADOVI', ['Beograd'], ['Beogra', 'Beograd', 'Beograadd']).poeni, 1);
assert.equal(trojke('D','REKE', ['Dunav', 'Dubna'], ['Duna']).poeni, 0);
assert.equal(trojke('B','GRADOVI', ['Beograd'], ['Bor', 'Borr', 'Beograd']).poeni, 2);
for (const slovo of [undefined,'Š','B']) {
    assert.equal(trojke(slovo,'DRŽAVE',['Srbija'],['Srbija','Srbij','Србија']).poeni,0);
}
const pitanjaTrojki = new Set();
let primera=0, spornih=0;
for (const unos of ['Duna', 'Dunva', 'Dunavv']) assert.equal(oceni('anagram', 'Dunav', unos), false);
assert.ok(oceni('anagram', 'Dunav', 'ДУНАВ'));
for (const runda of kviz.KVIZ_RUNDE) {
    for (const p of runda.pitanja) {
        const ocena = tekst => kviz.proceniKvizOdgovor(runda.tip, p, { tekst, stavke: [tekst] });
        if (runda.tip === 'brzopotezne') {
            assert.ok(p.id && !pitanjaTrojki.has(p.id));
            pitanjaTrojki.add(p.id);
            assert.match(p.pitanje,/na slovo [A-ZČĆŽŠĐ]+/i);
            assert.ok(p.prihvaceni.length >= 3);
            for (const primer of p.prihvaceni) {
                assert.ok(ocena(primer).tacno, p.id + ' ' + primer);
                assert.equal(ocena(primer).poeni,1);
                primera++;
            }
            for (const unos of p.bezIspravke || []) {
                assert.equal(ocena(unos).poeni,0,p.id);
                spornih++;
            }
            for (const unos of ['Njujork', 'Njemen', 'Ljubljana', 'Filipini']) {
                if (['gradovi-n', 'reke-n', 'plus-gradovi-l', 'drzave-p'].includes(p.id)) {
                    assert.equal(ocena(unos).tacno, false, p.id + ' ' + unos);
                    spornih++;
                }
            }
        }
        if (['misterija', 'emoji', 'anagram'].includes(runda.tip)) {
            assert.ok(ocena(p.resenje || p.prihvaceni[0]).tacno, p.id);
            if (p.id === 'maslina') assert.equal(ocena('Malina').tacno, false);
            if (p.id === 'triglav') assert.equal(ocena('Troglav').tacno, false);
        }
        if (p.kategorija.includes('DRŽAVE') && p.prihvaceni) {
            for (const unos of ['Kosovo', 'Косово', 'Kosova', 'Kosovë', 'Kosowo', 'Republika Kosovo']) {
                assert.equal(ocena(unos).tacno, false, p.id + ' ' + unos);
            }
        }
    }
}
assert.equal(pitanjaTrojki.size,82);
assert.ok(spornih>=16);
console.log('Trojke',pitanjaTrojki.size,primera,spornih);
