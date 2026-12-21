import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BazaPodataka = require('../www/bazapodataka.js');

const ocekivaniGradovi = new Set([
    'DUGO SELO', 'IVANIĆ-GRAD', 'JASTREBARSKO', 'SAMOBOR', 'SVETA NEDELJA', 'SVETI IVAN ZELINA', 'VELIKA GORICA', 'VRBOVEC', 'ZAPREŠIĆ',
    'DONJA STUBICA', 'KLANJEC', 'KRAPINA', 'OROSLAVJE', 'PREGRADA', 'ZABOK', 'ZLATAR',
    'GLINA', 'HRVATSKA KOSTAJNICA', 'KUTINA', 'NOVSKA', 'PETRINJA', 'POPOVAČA', 'SISAK',
    'DUGA RESA', 'KARLOVAC', 'OGULIN', 'OZALJ', 'SLUNJ',
    'GOSPIĆ', 'NOVALJA', 'OTOČAC', 'SENJ',
    'IVANEC', 'LEPOGLAVA', 'LUDBREG', 'NOVI MAROF', 'VARAŽDIN', 'VARAŽDINSKE TOPLICE',
    'ĐURĐEVAC', 'KOPRIVNICA', 'KRIŽEVCI',
    'BJELOVAR', 'ČAZMA', 'DARUVAR', 'GAREŠNICA', 'GRUBIŠNO POLJE',
    'BAKAR', 'CRES', 'CRIKVENICA', 'ČABAR', 'DELNICE', 'KASTAV', 'KRALJEVICA', 'KRK', 'MALI LOŠINJ', 'NOVI VINODOLSKI', 'OPATIJA', 'RAB', 'RIJEKA', 'VRBOVSKO',
    'ORAHOVICA', 'SLATINA', 'VIROVITICA',
    'KUTJEVO', 'LIPIK', 'PAKRAC', 'PLETERNICA', 'POŽEGA',
    'NOVA GRADIŠKA', 'SLAVONSKI BROD',
    'BENKOVAC', 'BIOGRAD NA MORU', 'NIN', 'OBROVAC', 'PAG', 'ZADAR',
    'BELI MANASTIR', 'BELIŠĆE', 'DONJI MIHOLJAC', 'ĐAKOVO', 'NAŠICE', 'OSIJEK', 'VALPOVO',
    'DUBROVNIK', 'KORČULA', 'METKOVIĆ', 'OPUZEN', 'PLOČE',
    'DRNIŠ', 'KNIN', 'SKRADIN', 'ŠIBENIK', 'VODICE',
    'ILOK', 'OTOK', 'VINKOVCI', 'VUKOVAR', 'ŽUPANJA',
    'HVAR', 'IMOTSKI', 'KAŠTELA', 'KOMIŽA', 'MAKARSKA', 'OMIŠ', 'SINJ', 'SOLIN', 'SPLIT', 'STARI GRAD', 'SUPETAR', 'TRILJ', 'TROGIR', 'VIS', 'VRGORAC', 'VRLIKA',
    'BUJE', 'BUZET', 'LABIN', 'NOVIGRAD', 'PAZIN', 'POREČ', 'PULA', 'ROVINJ', 'UMAG', 'VODNJAN',
    'ČAKOVEC', 'MURSKO SREDIŠĆE', 'PRELOG', 'ZAGREB'
]);

const zakonskiGradovi = new Set(BazaPodataka.gradoviSaStatusomGradaUHrvatskoj);
assert.equal(zakonskiGradovi.size, 128, 'Spisak mora sadržati 127 gradova i Grad Zagreb.');
assert.deepEqual(zakonskiGradovi, ocekivaniGradovi);

const b = BazaPodataka;
const mapa = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
const varijante = x => [x, x.replace(/DŽ|LJ|NJ|./gu, znak => mapa[znak] ?? znak), b.normalizujBezDijakritika(x)];
const kljucevi = new Set();
for (const grad of zakonskiGradovi) {
    assert.equal(b.reci.grad.filter(x => x === grad).length, 1, grad);
    const slovo = b.slovoZaProveru(grad);
    for (const unos of [...varijante(grad).slice(0, 2), grad.toLowerCase()]) {
        assert.ok(b.proveriPojam('grad', unos, slovo), unos);
        const kljuc = b.standardizujPojam('grad', unos, slovo);
        assert.equal(kljuc, grad, unos);
        kljucevi.add(kljuc);
    }
}
assert.equal(kljucevi.size, 128);
for (const naziv of ['BUJE-BUIE', 'NOVIGRAD-CITTANOVA', 'POREČ-PARENZO', 'PULA-POLA', 'ROVINJ-ROVIGNO', 'UMAG-UMAGO', 'VODNJAN-DIGNANO']) {
    assert.ok(!b.reci.grad.includes(naziv));
    assert.ok(b.proveriPojam('grad', naziv, naziv[0]));
    assert.equal(b.standardizujPojam('grad', naziv, naziv[0]), naziv.split('-')[0]);
}

// Dve opštine se zovu Privlaka. Isti naziv može označavati i zaseban grad.
const opstine = new Set(b.naziviOpstinaHrvatske);
assert.equal(opstine.size, 427);
const istoimeni = new Set(['VINICA', 'VISOKO', 'SIBINJ', 'NOVIGRAD', 'TRNAVA', 'OTOK', 'SVETA NEDELJA', 'JANJINA', 'BOROVO', 'BELICA']);
for (const naziv of opstine) {
    for (const unos of varijante(naziv)) {
        assert.equal(b.proveriPojam('grad', unos, b.slovoZaProveru(naziv)), istoimeni.has(naziv), unos);
    }
}
for (const naziv of ['VRSAR', 'IVANIĆ', 'BUIE', 'CITTANOVA', 'PARENZO', 'POLA', 'ROVIGNO', 'UMAGO', 'DIGNANO']) {
    assert.equal(b.proveriPojam('grad', naziv, naziv[0]), false, naziv);
}
assert.ok(b.proveriPojam('grad', 'Ivanić Grad', 'I'));
assert.ok(b.proveriPojam('grad', 'Stari Grad', 'S'));
assert.equal(b.proveriPojam('grad', 'Starigrad', 'S'), false);

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const runda = tip => kviz.KVIZ_RUNDE.find(r => r.tip === tip).pitanja;
for (const p of runda('brzopotezne').filter(p => p.kategorija === 'GRADOVI')) {
    for (const naziv of opstine) {
        if (istoimeni.has(naziv)) continue;
        const rezultat = kviz.proceniKvizOdgovor('brzopotezne', p, { stavke: [naziv] });
        assert.equal(rezultat.poeni, 0, p.id + ' ' + naziv);
    }
}
const p = runda('brzopotezne').find(x => x.id === 'gradovi-p');
const rezultat = kviz.proceniKvizOdgovor('brzopotezne', p, { stavke: ['Porec', 'Poreč-Parenzo', 'Popovac'] });
assert.equal(rezultat.poeni, 1);
const ostrva = runda('uljez').find(x => x.id === 'ostrva-grad');
assert.equal(ostrva.opcije[ostrva.uljezIndeks], 'Zadar');
for (const cilj of runda('pikado').filter(x => x.kategorija === 'GRADOVI · HRVATSKA')) {
    assert.ok(zakonskiGradovi.has(cilj.grad.toUpperCase()), cilj.id);
}
console.log('Hrvatska: provereno je 128 gradova, 427 naziva opština, dvojezični nazivi i kviz.');
