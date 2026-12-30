import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BazaPodataka = require('../www/bazapodataka.js');

const { reci, alijasi } = BazaPodataka;

// Pojmovi koji označavaju pogrešan tip entiteta za kanonsku listu. Ove liste
// služe kao zaštita od vraćanja već uklonjenih administrativnih, taksonomskih
// i materijalnih pojmova u pogrešnu kategoriju.
const nepripadajuciPojmovi = {
    grad: [
        'JAREN', 'JUŽNA TARAVA', 'ZANZIBAR',
        'HAARLEMMERMEER', 'LANSINGERLAND', 'NISSEWAARD', 'SITTARD-GELEEN', 'ZAANSTAD'
    ],
    reka: ['MILJAŠIĆ JARUGA'],
    planina: [
        'ACOMA ROCK', 'AOBA ISLAND', 'ASO ROCK', 'ATLASOV ISLAND', 'CASTLETON TOWER',
        'CHIMNEY ROCK', 'FORT ROCK', 'HOLY ISLAND', 'KARKAR ISLAND', 'KASATOCHI ISLAND',
        'PAULET ISLAND', 'PILOT ROCK', 'SAKAR ISLAND', 'TIGER ISLAND', 'TORORO ROCK',
        'ULURU', 'UMBOI ISLAND', 'ZUMA ROCK'
    ],
    biljka: ['ALGA', 'LIŠAJ', 'SMEĐA ALGA', 'SUKULENT', 'ŠKROBAC', 'ŽITO'],
    zivotinja: ['ĐAVO'],
    predmet: [
        'ALAT', 'ASFALT', 'BAKAR', 'BETON', 'BILIJAR', 'BRONZA', 'CEMENT', 'ČOJA', 'ĆUMUR',
        'EMAJL', 'FARBA', 'FROTIR', 'GARDEROBA', 'GIPS', 'GLINA', 'GVOŽĐE', 'KARTON',
        'KERAMIKA', 'KOMPLET', 'LEGURA', 'MATERIJAL', 'METAL', 'MINERAL', 'NAJLON',
        'NAMIRNICA', 'NAMEŠTAJ', 'OBUĆA', 'ODEĆA', 'ORUŽJE', 'PARABOLA', 'PARAFIN',
        'PETROLEJ', 'PLASTIKA', 'PLATO', 'PLIN', 'PLIŠ', 'PORCELAN', 'POSUĐE', 'PREDIVO', 'PREMAZ'
    ]
};

for (const [kategorija, pojmovi] of Object.entries(nepripadajuciPojmovi)) {
    for (const pojam of pojmovi) {
        assert.ok(
            !reci[kategorija].includes(pojam),
            `${pojam} ne pripada kategoriji ${kategorija}.`
        );
    }
}

for (const [kategorija, pojmovi] of Object.entries(reci)) {
    assert.equal(
        new Set(pojmovi).size,
        pojmovi.length,
        `Kategorija ${kategorija} ne sme sadržati doslovne duplikate.`
    );
}

for (const [kategorija, mapaAlijasa] of Object.entries(alijasi)) {
    for (const [alijas, kanonski] of Object.entries(mapaAlijasa)) {
        assert.ok(
            reci[kategorija].includes(kanonski),
            `${kategorija}: alijas ${alijas} mora voditi do postojećeg kanonskog pojma.`
        );
    }
}

assert.ok(reci.grad.includes('ZANZIBAR SITI'), 'Kanonski naziv grada mora biti ZANZIBAR SITI.');
assert.equal(alijasi.grad.ZANZIBAR, 'ZANZIBAR SITI');
assert.equal(alijasi.grad['ZANZIBAR CITY'], 'ZANZIBAR SITI');


// Evidencija je van www: nepotvrđeni nazivi ne učestvuju u ispravci grešaka.
const pregled = require('../INTEGRITET-31.json');
const azbuka = [...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'];
const slova = 'A B V G D Đ E Ž Z I J K L LJ M N NJ O P R S T Ć U F H C Č DŽ Š'.split(' ');
assert.deepEqual(BazaPodataka.azbuka, slova);
const mapa = new Map(slova.map((s,i) => [s,azbuka[i]]));
const cirilica = s => s.replace(/DŽ|LJ|NJ|./gu, znak => mapa.get(znak) ?? znak);
const prvo = s => s.match(/^(DŽ|LJ|NJ|.)/u)[0];
const kategorije = ['drzava','grad','reka','planina','biljka','zivotinja','predmet'];
assert.deepEqual(Object.keys(reci), kategorije);
const statistika = [];
for (const k of kategorije) {
    const osnovni = new Set(reci[k]);
    const varijante = BazaPodataka.dozvoljeniKanonskiOblici[k] ?? {};
    const veze = alijasi[k];
    const oblici = [...osnovni, ...Object.keys(varijante)];
    const zaProveru = [];
    for (const [naziv, cilj] of Object.entries(veze)) {
        assert.ok(!osnovni.has(naziv) && !Object.hasOwn(veze, cilj), k+' lanac ili preklapanje '+naziv);
    }
    for (const naziv of oblici) {
        const cilj = varijante[naziv] ?? naziv;
        const slovo = prvo(naziv);
        const opis = k+' / '+naziv;
        assert.ok(osnovni.has(cilj) && mapa.has(slovo), opis);
        assert.equal(BazaPodataka.normalizujUnos(naziv), naziv, opis);
        if (!osnovni.has(naziv)) assert.equal(veze[naziv], cilj, opis);
        const drugiZapis = cirilica(naziv);
        // Mešoviti zapis nije dokaz potpune dostupnosti na srpskoj ćirilici.
        if (/[^\u0400-\u04ff]/u.test(drugiZapis.replace(/[^\p{L}]/gu,''))) zaProveru.push(naziv);
        for (const [unos, pocetak] of [[naziv, slovo], [drugiZapis, mapa.get(slovo)]]) {
            assert.ok(BazaPodataka.proveriPojam(k, unos, pocetak), opis);
            assert.equal(BazaPodataka.standardizujPojam(k, unos, pocetak), cilj, opis);
        }
    }
    assert.deepEqual(zaProveru, pregled.stranaSlova[k] ?? [], k+' / izmene evidencije stranih slova');
    statistika.push([k, osnovni.size, Object.keys(varijante).length, Object.keys(veze).length,
        oblici.length-zaProveru.length, zaProveru.length]);
}
for (const [k, n] of Object.entries({grad:96, reka:326, planina:158})) {
    const izvorni = pregled.izvorniNazivi[k];
    assert.equal(izvorni.length,n);
    assert.equal(new Set(izvorni).size,n);
    for (const naziv of izvorni) {
        assert.ok(!mapa.has(prvo(naziv)) && !reci[k].includes(naziv), naziv);
        assert.ok(!BazaPodataka.indeksPojmova(k).tacni.has(naziv), naziv);
    }
    for (const [original, srpski] of Object.entries(pregled.potvrdjeni[k] ?? {})) {
        assert.ok(izvorni.includes(original) && reci[k].includes(srpski));
        assert.equal(alijasi[k][original], srpski);
    }
}
assert.equal(Object.keys(pregled.izvorniAlijasiReka).length,188);
for (const [naziv, cilj] of Object.entries(pregled.izvorniAlijasiReka)) {
    assert.ok(pregled.izvorniNazivi.reka.includes(cilj));
    assert.equal(alijasi.reka[naziv], pregled.potvrdjeni.reka[cilj]);
}
for (const [x,y] of Object.entries(pregled.sporneVeze)) assert.notEqual(alijasi.grad[x],y);
for (const [naziv, cilj] of Object.entries({NJUKASL:'NJUKASL NA TAJNU', 'MEKSIKO SITI':'MEKSIKO',
    ABBOTSFORD:'ABOTSFORD', UMAN:'UMAN', UMANJ:'UMANJ', GEVGELIJA:'ĐEVĐELIJA'})) {
    assert.equal(BazaPodataka.pronadjiOdgovor('grad',naziv,prvo(naziv))?.kljuc,cilj);
}
for (const [naziv, cilj] of Object.entries({HIBISKUS:'TROPSKI HIBISKUS','NOLINA SLONOVA NOGA':'NOLINA',
    TEGAVAC:'BOKVICA','ZMIJSKA BILJKA':'SANSEVIJERIJA'})) {
    assert.equal(BazaPodataka.dozvoljeniKanonskiOblici.biljka[naziv],cilj);
}
assert.equal(Object.keys(alijasi.grad).filter(x=>x.startsWith('Y') && Object.values(BazaPodataka.gradoviTurske).includes(alijasi.grad[x])).length,7);

// Objekat već prikriva ponovljen ključ. Prebroj i izvorne parove, uključujući proširene mape.
const izvor = readFileSync(new URL('../www/bazapodataka.js', import.meta.url),'utf8').replace(/\/\/.*$/gm,'');
const blok = izvor.split('    alijasi: {')[1].split('    presloviULatinicu:')[0];
for (const k of kategorije) {
    const zapis = blok.split('        '+k+': {')[1].split(/\n        }/)[0];
    const prosireno = zapis.replace(/\.\.\.(\w+)/g, (_,ime) => izvor.split('const '+ime+' = {')[1].split('};')[0]);
    const kljucevi = [...prosireno.matchAll(/"([^"]+)"\s*:\s*"[^"]+"/g)].map(m=>m[1]);
    assert.equal(kljucevi.length, Object.keys(alijasi[k]).length, k+' / ponovljeni ključ ili nepoznat format');
}
console.table(statistika.map(([kategorija,osnovni,varijante,veze,obaPisma,mesovito]) =>
    ({kategorija,osnovni,varijante,veze,obaPisma,mesovito})));
