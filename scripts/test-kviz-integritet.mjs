import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
const { kvizTestApi: k, dnevniTestApi: d, prikazKviza: api } = (await import('../server.js')).default;
const b = (await import('../www/bazapodataka.js')).default;
const r = k.KVIZ_RUNDE;
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
// Snimci pre zadatka 32. U rasporedu zanemari samo preimenovanje iste reke.
assert.equal(hash(r.map(a => [a.id, a.brojPitanja, a.pitanja.map(p =>
    [p.id, p.trajanjeMs, p.poeni, p.mapa, p.cilj])])),
    'a6709da9d9516200de66bad0c6c49db8e87e7cc45a040ffb88538832e44788e3');
assert.equal(hash(Array.from({length: 366}, (_, i) =>
    d.napraviDnevneZadatke(d.pomeriDatumId('2026-01-01', i)).map(z =>
        [z.tip, z.sifra, z.opcije?.map(x => x === 'Težo' ? 'Tajo' : x)]))),
    '6cd02c7df7ecccd9455632fd644faaf0e499e4ccabcd5ee418a288f313dc68e9');
assert.deepEqual(k.pripremiKvizRunde().map(a => a.pitanja.length), [4,2,4,4,4,4,6]);

const cir = Object.fromEntries([...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'].map(c => [b.presloviULatinicu(c), c]));
const preslovi = x => x.toUpperCase().replace(/DŽ|NJ|LJ|./gu, c => cir[c] || c);
assert.deepEqual(api.plociceAnagrama('Љ Њ Џ'), ['LJ','NJ','DŽ']);
assert.deepEqual(api.plociceAnagrama('Lj Nj Dž N J'), ['LJ','NJ','DŽ','N','J']);
const oznake = new Set();
for (const a of r) {
    const { tip, pitanja } = a;
    const preostali = new Map(pitanja.map(p => [
        createHash('sha256').update(tip + ':' + p.id).digest('hex').slice(0,24), p]));
    for (let i = 0; i < pitanja.length; i++) {
        const z = api.dnevnoKvizPitanje(tip, i, () => 0.999999);
        const p = preostali.get(z.sifra);
        assert.ok(p, tip);
        preostali.delete(z.sifra);
        const javno = () => api.napraviJavniPrikazKvizRunde(a, p).id;
        const id = javno();
        assert.match(id, /^[a-f0-9-]{36}$/);
        assert.equal(id, javno());
        assert.notEqual(id, api.napraviJavniPrikazKvizRunde(a, {...p}).id);
        oznake.add(id);
        const proveri = unos => d.proveriDnevneZadatke([z], { [z.kljuc]: unos })[0].tacno;
        if (tip === 'brzopotezne') {
            assert.ok(proveri(p.prihvaceni.slice(0,3).map(preslovi)), p.id);
            assert.ok(!proveri(['X', ...p.prihvaceni.slice(0,2)]));
            for (const naziv of [...Object.keys(p.varijante || {}), ...p.dodatniOdgovori || []]) {
                const niz = [naziv, ...p.prihvaceni];
                const poeni = stavke => k.proceniKvizOdgovor(tip,p,{stavke}).poeni;
                const izbor = [];
                for (const x of niz) if (poeni([...izbor,x]) > izbor.length) izbor.push(x);
                assert.ok(proveri(izbor), naziv);
            }
        } else if (tip === 'spojnice') {
            const parovi = p.parovi.map(q => q.desno);
            assert.ok(proveri(parovi));
            assert.ok(proveri(parovi.map(x => x === 'Težo' ? 'Tajo' : x)));
        } else if (tip === 'uljez') assert.ok(proveri(p.opcije[p.uljezIndeks]));
        else if (tip === 'pikado') assert.ok(proveri(p.cilj.x + ',' + p.cilj.y));
        else {
            for (const unos of p.prihvaceni) assert.ok(proveri(unos), p.id + ' ' + unos);
            assert.ok(proveri(preslovi(p.prihvaceni[0])), p.id);
            if (tip === 'misterija') for (const trag of p.tragovi) {
                const slovo = trag.match(/(?:na slovo|počinje slovom) ([A-ZŠĐŽČĆ]+)(?!\p{L})/u)?.[1];
                if (slovo) assert.equal(b.pocetnoSlovoPojma(b.normalizujUnos(p.prihvaceni[0])), slovo);
            }
            if (tip === 'anagram') {
                for (const niz of [z.trag.split(' '), ...[0,0.5,0.99999].map(x => api.promesajAnagram(p, () => x))]) {
                    assert.notEqual(k.normalizujKvizTekst(niz.join('')), k.normalizujKvizTekst(p.resenje));
                    assert.deepEqual([...niz].sort(), [...p.slova].sort());
                }
            }
        }
    }
    assert.equal(preostali.size,0);
}
assert.equal(oznake.size,565);
const gradovi = r[6].pitanja.filter(p => p.kategorija.startsWith('GRADOVI'));
const povezani = { Marsej: 'MARSELJ', 'Klermon-Feran': 'KLERMON FERAN', Kaljari: 'CAGLIARI' };
assert.equal(gradovi.length,71);
for (const p of gradovi) assert.ok(b.indeksPojmova('grad').tacni.has(povezani[p.grad] || b.normalizujUnos(p.grad)),p.grad);
function ponavljanja(niz) {
    const broj = new Map();
    for (const x of niz) broj.set(x,(broj.get(x) || 0) + 1);
    return Object.fromEntries([...broj].filter(([,n]) => n > 1));
}
const parovi = r[1].pitanja.flatMap(p => p.parovi.map(q => [q.levo,q.desno].sort().join(' — ')));
const uljezi = r[3].pitanja.map(p => p.opcije[p.uljezIndeks]);
const zapis = JSON.parse(readFileSync(new URL('../INTEGRITET-32.json', import.meta.url)));
assert.deepEqual(ponavljanja(parovi), zapis.spojnice);
assert.deepEqual(ponavljanja(uljezi), zapis.uljezi);

// Vraćanje odgovora u izolovanom klijentu, bez pokretanja aplikacije.
const document = { addEventListener() {}, createElement: () => ({}) };
const dnevni = vm.runInNewContext(readFileSync(new URL('../www/dnevniizazov.js', import.meta.url),'utf8')
    + '\nDnevniIzazovManager', { document, BazaPodataka: b });
for (const trag of ['N Z R E NJ A I N','NJ Z R E N A I N','N Z R E N J A I N','Њ З Р Е Н А И Н']) {
    for (const unos of ['Zrenjanin','ЗРЕЊАНИН','Zrenja','ЗРЕЊА']) {
        const mreza = { children: [], style: {}, appendChild(d) { this.children.push(d); } };
        let rezultat;
        dnevni.sacuvajUnos = x => { rezultat = x; };
        dnevni.prikaziAnagram({querySelector: s => s === '.dnevni-plocice' ? mreza : {}}, {trag}, unos);
        assert.equal(rezultat,b.normalizujUnos(unos));
        if (rezultat === 'ZRENJANIN') assert.ok(mreza.children.every(d => d.disabled));
    }
}
// Dve klijentske kontrole sa lažnim DOM-om, bez veze sa serverom.
const podesavanja = { formatirajTekst: x => x };
const klijent = vm.runInNewContext(readFileSync(new URL('../www/zemljopis-kviz.js', import.meta.url),'utf8')
    .split('KvizManager.init();')[0] + '\nKvizManager', {document, PodesavanjaManager: podesavanja});
for (const pismo of [x => x, preslovi]) {
    podesavanja.formatirajTekst = pismo;
    for (const rec of ['Mljet','Zrmanja','Zrenjanin','Džibuti']) {
        const slova = api.plociceAnagrama(rec);
        const dugmad = [];
        let izlaz, spremno, posalji, poslato;
        document.createElement = () => ({
            style: { setProperty() {} }, addEventListener(_, fn) { this.klik = fn; },
            appendChild(d) { if (d.className === 'kviz-anagram-tile') dugmad.push(d); }, append(d) { this.znak = d; }
        });
        Object.assign(klijent, {
            napraviFormu() {}, napraviKarticuIzazova: () => ({append(d) { izlaz = d; }}),
            dodajDugmeZaSlanje(_, __, fn, uslov) { spremno = uslov; posalji = fn; },
            posaljiOdgovor(o) { poslato = o.tekstovi[0]; }
        });
        klijent.renderujAnagram(null,{izazovi:[{slova}]});
        assert.equal(dugmad.length,slova.length);
        for (const [i,d] of dugmad.entries()) {
            assert.equal(spremno(),false);
            assert.equal(d.znak.textContent,pismo(slova[i]));
            d.klik();
        }
        assert.equal(spremno(),true);
        assert.equal(izlaz.textContent,pismo(rec.toUpperCase()));
        posalji();
        assert.equal(poslato,rec.toUpperCase());
        const mreza = { children: [], style: {}, appendChild(d) { this.children.push(d); } };
        const prikaz = {};
        dnevni.formatirajTekst = pismo;
        dnevni.prikaziAnagram({querySelector: s => s === '.dnevni-plocice' ? mreza : prikaz},
            {trag:slova.join(' ')},'');
        for (const d of mreza.children) d.onclick();
        assert.equal(prikaz.textContent,pismo(rec.toUpperCase()));
    }
}
console.log('32 OK — 565 dnevnih zadataka, 366 rasporeda, 71 grad, oznake, varijante, ponavljanja i obnova anagrama.');
