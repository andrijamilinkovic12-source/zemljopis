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
assert.equal(E.dukataZaPonavljanje,10);
const pred = n => ({ciklus:stara,sezonskiPojmovi:n});
for(const prag of [1000,2500,5000,7500,9500]) {
    assert.equal(E.dodaj(pred(prag-1),1).nagrada,50);
    assert.equal(E.dodaj(pred(prag),1).nagrada,0);
}
assert.equal(E.dodaj(pred(11999),1).nagrada,550);
assert.equal(E.dodaj(pred(12000),1).nagrada,0);
assert.equal(E.dodaj(pred(0),12000).nagrada,800);
assert.equal(E.dodaj({...pred(0),kartice:[...E.ruta(stara).pragovi.keys()]},12000).nagrada,1220);
assert.deepEqual(andrija.arhiva, { [stara]: 900 });
assert.equal(E.dodaj({ ...andrija, sezonskiPojmovi: pragMadrid }, 1).nagrada, 0);
assert.equal(E.istorijaLokacija(naredna).get('grad-2').poslednjiPut, nova);
assert.deepEqual(api.stanjePuta({ sezonskiCiklus: nova, arhiva: { [stara]: 12000 } }).trofejiPuta, []);
assert.deepEqual(api.stanjePuta({ sezonskiCiklus: nova, sezonskiPojmovi: 12000 }).trofejiPuta, [nova]);

// Izdvojena provera MongoDB upita bez povezivanja sa stvarnom bazom.
const liga = mongoose.model('LigaStanje'), igraci = mongoose.model('Igrac');
const stanje = { aktivniCiklus: stara };
liga.findOne = async () => ({...stanje});
liga.updateOne = async (f,u) => {
    if (f.aktivniCiklus!==stanje.aktivniCiklus || (f.prelazNa===null && stanje.prelazNa)) return {matchedCount:0};
    Object.assign(stanje,u.$set);
    if(u.$unset) delete stanje.prelazNa;
    return {matchedCount:1};
};
let rep=Promise.resolve(), brojArhiva=0, prekid=true;
mongoose.connection.transaction=fn=>{
    const posao=rep.then(async()=>{
        const pre={...stanje};
        try {await fn({});} catch(e){ Object.assign(stanje,pre); throw e; }
    });
    rep=posao.catch(()=>{});
    return posao;
};
mongoose.model('KvartalniCiklus').findOneAndUpdate = async (f,u,o) => {
    assert.ok(o.session);
    if(prekid) throw Error('simuliran prekid');
    brojArhiva++;
};
let reset;
igraci.updateMany = async (filter, update, opcije) => {
    if (!Array.isArray(update)) return;
    assert.equal(filter.sezonskiCiklus, stara);
    assert.equal(opcije.updatePipeline, true);
    reset = update[0].$set;
};
function upit(rezultat) {
    return { collation(c) { assert.equal(c.locale,"sr_Latn"); return this; }, session(s) { assert.ok(s); return this; }, select() { return this; }, sort() { return this; }, limit() { return this; }, lean() { return { then: (resolve) => resolve(rezultat), cursor: () => rezultat }; } };
}
igraci.find = () => upit([{ _id: '1', nadimak: 'Andrija', sezonskiPojmovi: 12000 },
    { _id: '2', nadimak: 'Sara', sezonskiPojmovi: 900 }]);
let dnevnik;
igraci.bulkWrite = async ops => { dnevnik = ops.map(op => op.updateOne.update); };
const produkcija={NODE_ENV:'production',KVARTALNI_TEST_CIKLUS:'2099-Q1',ZEMLJOPIS_TEST_MODE:'true'};
assert.equal(api.oznakaKvartala('2026-12-31T22:59:59Z',produkcija),stara);
assert.equal(api.oznakaKvartala('2026-12-31T23:00:00Z',produkcija),nova);
assert.equal(api.oznakaKvartala('2027-03-31T22:00:00Z',produkcija),naredna);
assert.equal(api.testKvartala(produkcija),false);
await assert.rejects(api.osigurajAktivniKvartal(),/simuliran prekid/);
assert.equal(stanje.aktivniCiklus,stara);
assert.equal(stanje.fazaPrelaza,'priprema');
assert.equal(reset,undefined);
prekid=false;
await Promise.all([api.proveriAktivniKvartal(),api.proveriAktivniKvartal()]);
assert.equal(stanje.aktivniCiklus,nova);
assert.equal(brojArhiva,1);
assert.equal(stanje.fazaPrelaza,'zavrseno');
process.env.KVARTALNI_TEST_CIKLUS=stara;
assert.equal(await api.osigurajAktivniKvartal(),nova);
process.env.KVARTALNI_TEST_CIKLUS=nova;
assert.equal(api.stanjePuta({arhiva:{[stara]:12000},dnevnikPuta:{[stara]:{poeni:15730}}}).arhiva[stara],15730);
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
// Prikaz pune arhive, ograničenje mape i proslava posle dijaloga.
mapa.statistika={ciklus:nova,arhiva:{[stara]:12000},dnevnikPuta:{[stara]:{poeni:15730}}};
mapa.pregledArhive=stara;
assert.equal(mapa.koraciMape,12000);
assert.equal(mapa.rezultatArhive(stara),15730);
const red=[],sync={playerId:'A',generacijaProfila:1,spreman:true};
let modal=true,prikaza=0,zahteva=0;
const g={rundaUToku:true,socket:{connected:true,timeout(){return this;},emit(ime,p,cb){
    assert.equal(ime,'potvrdiProslavuPuta');
    zahteva++; cb(null,{uspeh:true});
}}};
const manager=vm.runInNewContext(fs.readFileSync(new URL('../www/kvartalninivo.js', import.meta.url),'utf8')+
    '\nKvartalniNivoManager',{Ekspedicije:E,SinhronizacijaManager:sync,Game:g,
    setTimeout(f){const poziv=()=>f();red.push(poziv);return poziv;},
    clearTimeout(poziv){const i=red.indexOf(poziv);if(i>=0)red.splice(i,1);},
    document:{addEventListener(){},querySelector:s=>s.startsWith('#main-menu')||modal}});
manager.statistika={ciklus:nova};
manager.prikaziDolazakNaAntarktik=()=>prikaza++;
manager.zakaziProslavu(nova);
manager.zakaziProslavu(nova);
red.shift()();
modal=false;
red.shift()();
assert.equal(zahteva,0);
g.rundaUToku=false;
red.shift()();
assert.equal(prikaza,1);
assert.equal(red.length,0);
manager.statistika.ciklus=naredna;
manager.zakaziProslavu(naredna);
sync.generacijaProfila++;
red.shift()();
assert.equal(prikaza,1);
console.log('OK — prelaz kvartala, dva profila, kartice, dnevnik, nagrade i prijatelji.');
