import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
const { kvizTestApi: kviz, prikazKviza } = (await import('../server.js')).default;
const baza = (await import('../www/bazapodataka.js')).default;
const pisma = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [baza.presloviULatinicu(c), c]));
const cirilica = x => x.toUpperCase().replace(/DŽ|LJ|NJ|./gu, c => pisma[c] || c);
const { KVIZ_RUNDE: runde, proceniKvizOdgovor: oceni, normalizujKvizTekst: norma } = kviz;
const kategorije = { GRADOVI: 'grad', REKE: 'reka', DRŽAVE: 'drzava', PLANINE: 'planina', PREDMETI: 'predmet', BILJKE: 'biljka', ŽIVOTINJE: 'zivotinja' };
const broj = { brzopotezne: 82, spojnice: 78, anagram: 82, uljez: 81, misterija: 82, emoji: 82, pikado: 78 };
assert.deepEqual(runde.map(r => r.tip), Object.keys(broj));

function jedinstveni(niz, n, id) {
    assert.equal(niz.length, n, id);
    assert.ok(niz.every(x => typeof x === 'string' && x.trim()), id);
    assert.equal(new Set(niz.map(norma)).size, n, id);
}

// Konture karata su zatvoreni poligoni sa apsolutnim SVG komandama M, L i Z.
// Presek sa horizontalnim polupravcem proverava da li je cilj unutar kopna.
function proveriKartu({ id, mapa, cilj }) {
    const svg = readFileSync(new URL('../www/assets/kviz-pikado-' + mapa + '.svg', import.meta.url), 'utf8');
    const [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
    const x = cilj.x * w / 100, y = cilj.y * h / 100;
    assert.ok(x > 0 && x < w && y > 0 && y < h, id);
    const put = svg.match(/<path d="([^"]+)"/)[1];
    assert.match(put, /^[MLZ\d.,\s-]+$/, id);
    let unutra = false;
    for (const deo of put.split('M').slice(1)) {
        const tacke = [...deo.matchAll(/([-\d.]+),([-\d.]+)/g)];
        let a = Number(tacke.at(-1)[1]), b = Number(tacke.at(-1)[2]);
        for (const [, sx, sy] of tacke) {
            const c = Number(sx), d = Number(sy);
            if ((b > y) !== (d > y) && x < a + (y - b) * (c - a) / (d - b)) unutra = !unutra;
            a = c;
            b = d;
        }
    }
    assert.ok(unutra, id + ' — cilj van konture karte');
}

for (const r of runde) {
    const { tip, pitanja } = r;
    jedinstveni(pitanja.map(p => p.id), broj[tip], tip);
    const potpisi = new Set();
    for (const p of pitanja) {
        const id = tip + '/' + p.id;
        assert.ok(p.kategorija.trim() && p.pitanje.trim() && p.uputstvo.trim() && p.trajanjeMs > 0, id);
        assert.doesNotMatch([p.pitanje, p.uputstvo, ...(p.tragovi || [])].join(' '), /\/a\b|zaključaš|undefined/, id);
        const odgovor = unos => oceni(tip, p, unos);
        const primeri = tip === 'brzopotezne' ? p.prihvaceni : p.prihvaceni?.slice(0, 1);
        for (const naziv of primeri || []) {
            const tekst = cirilica(naziv);
            assert.doesNotMatch(tekst, /[A-Z]/, id);
            assert.ok(odgovor({ tekst, stavke: [tekst] }).tacno, id + ' ' + tekst);
        }
        let potpis;
        if (tip === 'brzopotezne') {
            const slovo = p.pitanje.match(/na slovo ([A-ZČĆŽŠĐ]+)/u)?.[1];
            assert.ok(slovo && p.trazeno === 3, id);
            potpis = p.kategorija + '-' + slovo;
            const kljucevi = p.prihvaceni.map(x => odgovor({ stavke: [x] }).tacniPojmovi[0]);
            jedinstveni(kljucevi, p.prihvaceni.length, id);
            assert.equal(odgovor({ stavke: p.prihvaceni.slice(0, 3) }).poeni, 3, id);
            const prvi = p.prihvaceni[0];
            const kat = p.ogranicenaKategorija || kategorije[p.kategorija];
            for (const naziv of p.prihvaceni) {
                const rec = baza.normalizujUnos(naziv);
                assert.equal(baza.pocetnoSlovoPojma(rec), slovo, id);
                if (kat) assert.ok(baza.indeksPojmova(kat).tacni.has(rec), id + ' ' + naziv);
            }
            for (const naziv of p.dodatniOdgovori || []) {
                assert.equal(odgovor({ stavke: [naziv, cirilica(naziv)] }).poeni, 1, id);
            }
            assert.equal(odgovor({ stavke: ['X' + prvi] }).poeni, 0, id);
            assert.equal(odgovor({ stavke: [prvi, cirilica(prvi), prvi] }).poeni, 1, id);
            for (const [varijanta, naziv] of Object.entries(p.varijante || {})) {
                assert.equal(baza.pocetnoSlovoPojma(baza.normalizujUnos(varijanta)), slovo, id);
                const kategorija = kategorije[p.kategorija];
                assert.ok(p.prihvaceni.includes(naziv) || (kategorija && baza.indeksPojmova(kategorija).tacni.has(baza.normalizujUnos(naziv))), id);
                assert.equal(odgovor({ stavke: [cirilica(varijanta)] }).poeni, 1, id + ' ' + varijanta);
                if (baza.pocetnoSlovoPojma(baza.normalizujUnos(naziv)) !== slovo) {
                    assert.equal(odgovor({ stavke: [naziv] }).poeni, 0, id);
                    assert.deepEqual(odgovor({ stavke: [varijanta] }).tacniPojmovi, [naziv.toLowerCase()]);
                    continue;
                }
                assert.deepEqual(odgovor({ stavke: [varijanta, naziv] }).tacniPojmovi,
                    odgovor({ stavke: [naziv] }).tacniPojmovi, id);
            }
        } else if (tip === 'spojnice') {
            for (const strana of ['levo', 'desno']) jedinstveni(p.parovi.map(x => x[strana]), 6, id);
            potpis = p.parovi.map(x => [x.levo, x.desno].map(norma).sort().join('|')).sort().join('/');
            const spojeno = p.parovi.map(x => x.desno);
            assert.equal(odgovor({ spojeno }).poeni, 6, id);
            assert.equal(odgovor({ spojeno: [...spojeno.slice(1), spojeno[0]] }).poeni, 0, id);
        } else if (tip === 'uljez') {
            jedinstveni(p.opcije, 4, id);
            potpis = p.opcije.map(norma).sort().join('|');
            assert.ok(p.opcije[p.uljezIndeks] && p.objasnjenje.trim(), id);
            for (const indeks of p.opcije.keys()) assert.equal(odgovor({ indeks }).tacno, indeks === p.uljezIndeks, id);
            for (const indeks of ['', null, false, undefined]) assert.equal(odgovor({ indeks }).tacno, false, id);
            assert.equal(oceni(tip, { ...p, uljezIndeks: 0 }, { indeks: null }).tacno, false, id);
        } else if (tip === 'pikado') {
            potpis = p.mapa + '/' + norma(p.grad);
            proveriKartu(p);
        } else {
            potpis = norma(p.resenje || p.prihvaceni[0]);
            assert.ok(potpis && p.prihvaceni.length, id);
            if (tip === 'anagram') {
                assert.deepEqual(p.prihvaceni, [p.resenje], id);
                assert.deepEqual([...p.slova].sort(), p.resenje.toUpperCase().match(/DŽ|LJ|NJ|[^\s]/gu).sort(), id);
            }
            if (tip === 'emoji') assert.ok(p.emoji.trim() && p.prihvaceni.includes(p.resenje), id);
            if (tip === 'misterija') {
                jedinstveni(p.tragovi, 3, id);
                for (const aktivniTrag of [0, 1, 2]) {
                    assert.equal(oceni(tip, { ...p, aktivniTrag }, { tekst: p.prihvaceni[0] }).poeni, 3 - aktivniTrag, id);
                }
            }
            for (const tekst of p.prihvaceni) assert.ok(odgovor({ tekst }).tacno, id + ' ' + tekst);
            assert.equal(odgovor({ tekst: '' }).tacno, false, id);
        }
        assert.ok(!potpisi.has(potpis), id + ' — ponovljen zadatak');
        potpisi.add(potpis);
    }
}

const trojkaC = runde.find(r => r.tip === 'brzopotezne').pitanja.find(p => p.id === 'gradovi-c-kvacica');
const gradoviNaC = (...stavke) => oceni('brzopotezne', trojkaC, { stavke }).poeni;
assert.equal(gradoviNaC('Čačak', 'Чачак', 'Cacak'), 1);
assert.equal(gradoviNaC('Čačak', 'Чаковец', 'Čikago'), 3);
assert.equal(gradoviNaC('Ćuprija', 'Cetinje', 'Цетиње'), 0);

// U ovim trojkama je pored slova važan i geografski uslov iz pitanja.
const sveTrojke = runde.find(r => r.tip === 'brzopotezne').pitanja;
for (const [id, pogresan] of [
    ['srbija-sedista-k', 'Kikinda'], ['srbija-sedista-p', 'Pirot'],
    ['srbija-dunav-t', 'Tara'], ['srbija-planine-r', 'Romanija'], ['srbija-pecine-r', 'Ravništarka']
]) {
    const p = sveTrojke.find(x => x.id === id);
    assert.equal(oceni('brzopotezne', p, { stavke: [pogresan] }).poeni, 0, id);
    assert.equal(oceni('brzopotezne', p, { stavke: [...p.prihvaceni].reverse().map(cirilica) }).poeni, 3, id);
}
const pecine = sveTrojke.find(x => x.id === 'srbija-pecine-r');
assert.equal(oceni('brzopotezne', pecine, { stavke: ['Risovača', 'Рисовачка пећина', 'Rajkova'] }).poeni, 2);

// GeoNames preko https://www.geolocatify.com/place/serbia.html
// Približna linearna projekcija lokalne karte, kalibrisana prema četiri postojeća cilja.
const srbija = new Map(runde.find(r => r.tip === 'pikado').pitanja
    .filter(p => p.mapa === 'srbija').map(p => [p.grad, p.cilj]));
const oslonci = [
    ['Beograd', 44.8040, 20.4651], ['Novi Sad', 45.2517, 19.8369],
    ['Niš', 43.3247, 21.9033], ['Kragujevac', 44.0167, 20.9167]
];
function projekcija(kolona, osa) {
    const prosek = fn => oslonci.reduce((zbir, red) => zbir + fn(red), 0) / oslonci.length;
    const centar = prosek(red => red[kolona]);
    const pomeraj = prosek(([grad]) => srbija.get(grad)[osa]);
    const nagib = prosek(red => (red[kolona] - centar) * (srbija.get(red[0])[osa] - pomeraj))
        / prosek(red => (red[kolona] - centar) ** 2);
    return stepeni => pomeraj + (stepeni - centar) * nagib;
}
const x = projekcija(2, 'x'), y = projekcija(1, 'y');
for (const [grad, sirina, duzina] of [
    ['Valjevo', 44.2751, 19.8982], ['Kraljevo', 43.7258, 20.6894],
    ['Kruševac', 43.5800, 21.3339], ['Leskovac', 42.9981, 21.9461], ['Zaječar', 43.9036, 22.2641],
    ['Kikinda', 45.8297, 20.4653], ['Šabac', 44.7467, 19.6900], ['Pirot', 43.1531, 22.5861],
    ['Jagodina', 43.9771, 21.2612], ['Bor', 44.0749, 22.0959]
]) {
    const pin = srbija.get(grad);
    assert.ok(Math.hypot(pin.x - x(duzina), pin.y - y(sirina)) < 0.5, grad);
}

const bodoviBalkana = (id, ...stavke) => oceni('brzopotezne',
    sveTrojke.find(p => p.id === 'balkan-' + id), { stavke }).poeni;
assert.equal(bodoviBalkana('prestonice-b', 'Берлин', 'Beograd', 'Bucuresti'), 2);
assert.equal(bodoviBalkana('gradovi-s', 'Thessaloniki', 'Солун', 'Skopje'), 2);
assert.equal(bodoviBalkana('gradovi-a', 'Ankara', 'Antalya', 'Атина'), 3);
assert.equal(bodoviBalkana('gradovi-t', 'Timisoara', 'Темишвар', 'Trieste'), 2);
assert.equal(bodoviBalkana('ostrva-k', 'Крф', 'Krit', 'Korčula'), 2);

const bodoviPrirode = (id, ...stavke) => oceni('brzopotezne',
    sveTrojke.find(p => p.id === 'priroda-' + id), { stavke }).poeni;
assert.equal(bodoviPrirode('jezera-b', 'Bohinj', 'Бохињско језеро', 'Blejsko'), 2);
assert.equal(bodoviPrirode('jezera-p', 'Prespa', 'Prespansko', 'Плавско'), 2);
assert.equal(bodoviPrirode('ostrva-k', 'Корнати', 'Krk', 'Korčula'), 2);
assert.equal(bodoviPrirode('reke-m', 'Morava', 'Морача', 'Mura'), 2);
assert.equal(bodoviPrirode('reke-s', 'Sena', 'Sava', 'Savinjaa'), 2);

const bodoviRegiona = (id, ...stavke) => oceni('brzopotezne',
    sveTrojke.find(p => p.id === 'region-' + id), { stavke }).poeni;
assert.equal(bodoviRegiona('si-k', 'Koper', 'Копар', 'Kranj'), 2);
assert.equal(bodoviRegiona('si-k', 'Kotor', 'Kumanovo', 'Kikinda'), 0);
assert.equal(bodoviRegiona('bih-b', 'Banjaluka', 'Banja Luka', 'Brčko'), 2);
assert.equal(bodoviRegiona('bih-b', 'Brčko distrikt', 'Bar', 'Beograd'), 0);
assert.equal(bodoviRegiona('cg-b', 'Bijelo Polje', 'Budva', 'Bihać'), 2);
assert.equal(bodoviRegiona('mk-k', 'Кичево', 'Kocani', 'Kopar'), 1); // Kočani ili Kozani
assert.equal(bodoviRegiona('mk-k', 'Кичево', 'Kočani', 'Kopar'), 2);
assert.equal(bodoviRegiona('hr-v', 'Vukovarr', 'Vis', 'Valjevo'), 2);

// Merkatorova projekcija kao u tools/generate_country_dartboard_maps.py.
const merkator = lat => Math.asinh(Math.tan(lat * Math.PI / 180)) * 180 / Math.PI;
const rundaPikada = runde.find(r => r.tip === 'pikado');
const pikado = rundaPikada.pitanja;
for (const p of pikado.filter(p => p.id.startsWith('balkan-'))) {
    const javno = prikazKviza.napraviJavniPrikazKvizRunde(rundaPikada, p);
    assert.match(javno.pitanje, /\? .+\.$/, p.id);
    assert.ok(javno.pitanje.includes(p.grad), p.id);
}
for (const [mapa, glavni, lat, lon, pxPoStepenu, gradovi] of [
    ['rumunija', 'Bukurešt', 44.4268, 26.1025, 76.890742, [
        ['Temišvar', 45.754, 21.226], ['Brašov', 45.649, 25.606], ['Kluž-Napoka', 46.767, 23.600]
    ]],
    ['grcka', 'Atina', 37.9838, 23.7275, 57.869114, [
        ['Solun', 40.641, 22.935], ['Larisa', 39.628, 22.421]
    ]],
    ['hrvatska', 'Zagreb', 45.815, 15.9819, 522 / 5.91, [
        ['Jezero Kozjak na Plitvicama', 44.877778, 15.618611], ['Sljeme', 45.89929, 15.94753],
        ['Ivačka glava', 45.514944, 17.635778],
        ['Osijek', 45.5507, 18.6942], ['Karlovac', 45.4917, 15.55], ['Varaždin', 46.3044, 16.3378]
    ]],
    ['severna-makedonija', 'Skoplje', 41.9981, 21.4254, 645.66 / 2.57, [
        ['Jezero Matka', 41.95222, 21.29889], ['Mavrovsko jezero', 41.68, 20.75],
        ['Kumanovo', 42.133, 21.716], ['Bitolj', 41.032, 21.336]
    ]]
]) {
    const cilj = grad => pikado.find(p => p.mapa === mapa && p.grad === grad).cilj;
    const centar = cilj(glavni);
    for (const [grad, sirina, duzina] of gradovi) {
        const px = centar.x + (duzina - lon) * pxPoStepenu / 10;
        const py = centar.y - (merkator(sirina) - merkator(lat)) * pxPoStepenu / 6.2;
        assert.ok(Math.hypot(cilj(grad).x - px, cilj(grad).y - py) < 0.2, grad);
    }
}

const izvorni = runde.find(r => r.tip === 'uljez').pitanja;
const resenja = new Map(izvorni.map(p => [p.id, p.opcije[p.uljezIndeks]]));
for (const r of kviz.pripremiKvizRunde()) {
    for (const p of r.pitanja) {
        const javno = prikazKviza.napraviJavniPrikazKvizRunde(r, p);
        assert.ok(!('uljezIndeks' in javno || 'cilj' in javno || 'prihvaceni' in javno), p.id);
        if (r.tip === 'uljez') {
            const indeks = javno.opcije.indexOf(resenja.get(p.id));
            assert.ok(oceni(r.tip, p, { indeksi: [indeks] }).tacno, p.id);
        }
        if (r.tip === 'pikado') assert.equal(oceni(r.tip, p, p.cilj).poeni, 8, p.id);
    }
}
console.log('Provereno svih sedam rundi i ' + Object.values(broj).reduce((a, b) => a + b) + ' zadataka.');
