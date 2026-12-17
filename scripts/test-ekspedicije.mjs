import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import vm from 'node:vm';
import fs from 'node:fs';
import E from '../www/ekspedicije.js';

const stara = '2026-Q4', nova = '2027-Q1', naredna = '2027-Q2';
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.KVARTALNI_TEST_CIKLUS = nova;
const { putTestApi: api } = (await import('../server.js')).default;
assert.deepEqual(E.arhiva(stara), []);
assert.deepEqual(E.arhiva(naredna), [nova, stara]);
assert.equal(E.ruta(stara).pragovi.size, 43);
assert.equal(E.ruta(stara).pragovi.get('grad-2'), 85);
assert.notEqual(E.ruta(nova).pragovi.get('grad-2'), 85);
assert.equal(E.kartice({ ciklus: stara, sezonskiPojmovi: 12000 }).size, 43);
assert.equal(E.kartice({ ciklus: nova, sezonskiPojmovi: 12000 }).size, 43);
const mapa = vm.runInNewContext(fs.readFileSync(new URL('../www/kvartalninivo.js', import.meta.url), 'utf8')
    + '\nKvartalniNivoManager', { Ekspedicije: E, document: { addEventListener() {} } });
for (const id of [stara, nova]) {
    const ruta = E.ruta(id);
    const vidjene = new Set();
    for (const nivo of ruta.nivoi) {
        nivo.gradovi.forEach(([, , ime, kljuc], i) => {
            if (!kljuc || vidjene.has(kljuc)) return;
            vidjene.add(kljuc);
            const prag = ruta.pragovi.get(kljuc);
            const stigao = p => {
                if (p < nivo.min) return false;
                const { sledeca } = mapa.putNaEtapi(p, nivo);
                return sledeca < 0 || sledeca > i;
            };
            assert.ok(!stigao(prag - 1) && stigao(prag), ime);
        });
    }
}

const andrija = api.stanjePuta({ sezonskiCiklus: nova, arhiva: { [stara]: 900 } });
assert.ok(andrija.kartice.includes('grad-2'));
assert.equal(andrija.kartice.length, 13);
assert.ok(!E.dodaj(andrija, 12000).noveKartice.includes('grad-2'));
assert.ok(api.stanjePuta({ sezonskiCiklus: nova, rekordGradova: 85 }).kartice.includes('grad-2'));
const sara = api.stanjePuta({ sezonskiCiklus: nova });
assert.ok(!sara.kartice.includes('grad-2'));
const pragMadrid = E.ruta(nova).pragovi.get('grad-2');
const predMadrid = { ...sara, sezonskiPojmovi: pragMadrid - 1 };
assert.deepEqual(E.dodaj(predMadrid, 1).noveKartice, ['grad-2']);
assert.equal(E.dodaj(predMadrid, 1).nagrada, 0);
const povratak = E.dodaj({ ...andrija, sezonskiPojmovi: pragMadrid - 1 }, 1);
assert.deepEqual(povratak.ponovljene, ['grad-2']);
assert.equal(povratak.nagrada, E.dukataZaPonavljanje);
assert.deepEqual(andrija.arhiva, { [stara]: 900 });
assert.equal(E.dodaj({ ...andrija, sezonskiPojmovi: pragMadrid }, 1).nagrada, 0);
assert.equal(E.istorijaLokacija(naredna).get('grad-2').poslednjiPut, nova);
assert.deepEqual(api.stanjePuta({ sezonskiCiklus: nova, arhiva: { [stara]: 12000 } }).trofejiPuta, []);
assert.deepEqual(api.stanjePuta({ sezonskiCiklus: nova, sezonskiPojmovi: 12000 }).trofejiPuta, [nova]);

// Izdvojena provera MongoDB upita bez povezivanja sa stvarnom bazom.
const liga = mongoose.model('LigaStanje'), igraci = mongoose.model('Igrac');
const stanje = { aktivniCiklus: stara };
liga.findOne = async () => stanje;
liga.updateOne = async () => {};
mongoose.model('KvartalniCiklus').findOneAndUpdate = async () => {};
let reset;
igraci.updateMany = async (filter, update, opcije) => {
    if (!Array.isArray(update)) return;
    assert.equal(filter.sezonskiCiklus, stara);
    assert.equal(opcije.updatePipeline, true);
    reset = update[0].$set;
};
function upit(rezultat) {
    return { select() { return this; }, sort() { return this; }, limit() { return this; }, lean() { return { then: (resolve) => resolve(rezultat), cursor: () => rezultat }; } };
}
igraci.find = () => upit([{ _id: '1', nadimak: 'Andrija', sezonskiPojmovi: 12000 },
    { _id: '2', nadimak: 'Sara', sezonskiPojmovi: 900 }]);
let dnevnik;
igraci.bulkWrite = async ops => { dnevnik = ops.map(op => op.updateOne.update); };
await api.osigurajAktivniKvartal();
assert.equal(dnevnik[0].$addToSet.trofejiPuta, stara);
assert.equal(dnevnik[1].$set['dnevnikPuta.' + stara].pozicija, 2);
assert.equal(dnevnik[1].$set['dnevnikPuta.' + stara].kartice.length, 12);
assert.equal(dnevnik[1].$addToSet, undefined);
assert.equal(reset.sezonskiPojmovi, 0);
assert.equal(reset.sezonskiCiklus, nova);
assert.ok(reset.arhiva.$mergeObjects[1][stara]);
assert.ok(reset.kartice.$setUnion);
assert.equal(reset.svaVremenaPojmovi, undefined);
igraci.findById = () => upit({ playerId: 'sara', prijatelji: ['andrija'] });
igraci.find = filter => {
    assert.equal(filter.prijatelji, 'sara');
    assert.deepEqual(filter.playerId.$in, ['andrija']);
    return upit([{ playerId: 'andrija', sezonskiPojmovi: 75, arhiva: { [stara]: 900 } }]);
};
assert.equal((await api.prijateljiNaPutu('sara'))[0].pojmovi, 75);
assert.equal((await api.prijateljiNaPutu('sara', stara))[0].pojmovi, 900);
assert.deepEqual(await api.prijateljiNaPutu('sara', naredna), []);
console.log('OK — prelaz kvartala, dva profila, kartice, dnevnik, nagrade i prijatelji.');
