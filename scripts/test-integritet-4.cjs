'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { plan, proveriIndekse, simuliraj, citaj } = require('./integritet-4.cjs');
const sada = Date.UTC(2026, 5, 1);
const granica = sada - 30 * 86400000;
const profil = (id, izmene = {}) => ({
    playerId: id, nadimak: 'Ime' + id, nadimakNormalizovan: 'ime' + id,
    profilKljuc: 'test-' + id, sezonskiCiklus: 'k', tokeni: 0, dukati: 0, ...izmene
});
const proveri = (p, a = []) => {
    const pre = structuredClone([p, a]);
    const r = simuliraj(p, a, 'k', sada);
    assert.deepEqual([p, a], pre);
    for (const k of ['promenjeniZasticeni','nedozvoljenePromene','ponovljenePromene'])
        assert.equal(r.simulacija[k], 0);
    assert.equal(r.simulacija.arhivaSacuvana, true);
    return r;
};
test('24 indeksa, razlika između odsutnog TTL i nule, redosled polja', () => {
    assert.equal(proveriIndekse(plan).ispravno, 24);
    const x = structuredClone(plan);
    delete x.zastitabrisanjas[1].expireAfterSeconds;
    x.igracs[1].unique = false;
    x.igracs[2].sparse = false;
    x.igracs.at(-1).key = Object.fromEntries(Object.entries(x.igracs.at(-1).key).reverse());
    x.igracs.push({ key: { 'zahteviPrijateljstva.poslatoAt': 1 }, expireAfterSeconds: 0 });
    const r = proveriIndekse(x);
    assert.equal(r.opcije.length, 3);
    assert.equal(r.nedostaju.length, 1);
    assert.equal(r.dodatni, 2);
    assert.equal(r.opasanTTL, 1);
});
test('latinica, ćirilica, postojeće rezervacije i zaštićena imena', () => {
    const r = proveri([profil('a',{ nadimak:'Ljilja', nadimakNormalizovan:'ljilja' }),
        profil('b',{ nadimak:'Љиља', nadimakNormalizovan:'љиља' }),
        profil('c',{ nadimak:'Admin', nadimakNormalizovan:'admin' }),
        profil('d',{ rezervacijaImena:'imed' }), profil('e')]);
    assert.equal(r.stanje.kolizije.kanonski, 1);
    assert.equal(r.stanje.staraImena, 1);
    assert.equal(r.simulacija.rezervacije, 1);
});
test('stari ključ drugog uređaja i novi dokaz ne mogu pripadati različitim profilima', () => {
    const d = createHash('sha256').update('izmisljeni').digest('hex');
    const r = proveri([profil('a',{ povezaniProfilKljucevi:['izmisljeni'] }), profil('b',{ dokazGosta:[d] })]);
    assert.equal(r.stanje.kolizije.pristup, 1);
    assert.equal(r.simulacija.rezervacije, 0);
    assert.ok(!JSON.stringify(r).includes(d));
});
test('nedostajući identitet, nestalo odredište i ciklus spajanja', () => {
    const r = proveri([profil('a',{spojenUPlayerId:'b'}),profil('b',{spojenUPlayerId:'a'}),
        profil('c',{spojenUPlayerId:'d'}),profil('e',{playerId:undefined})]);
    assert.equal(r.stanje.petlje, 2);
    assert.equal(r.stanje.bezCilja, 1);
    assert.equal(r.simulacija.zasticeni, 4);
});
test('jednostrane, ponovljene, sopstvene i nepostojeće veze', () => {
    const r = proveri([profil('a',{prijatelji:['a','b','b','x']}), profil('b')]);
    assert.equal(r.stanje.greskeVeza, 4);
});
test('30 dana tačno, sekunda pre i posle isteka, stari zahtev bez ID', () => {
    for (const delta of [-1000,0,1000]) {
        const r = proveri([profil('a',{ zahteviPrijateljstva:[{playerId:'b',poslatoAt:new Date(granica+delta)}] }),profil('b')]);
        assert.equal(r.simulacija.istekliZahtevi, Number(delta <= 0));
    }
});
test('sačuvati sumnjive datume i duplikate zahteva', () => {
    for (const datumi of [[null],[new Date(sada+1)],[new Date(0),new Date(sada)]]) {
        const r = proveri([profil('a',{zahteviPrijateljstva:datumi.map(poslatoAt=>({playerId:'b',poslatoAt}))}),profil('b')]);
        assert.equal(r.simulacija.istekliZahtevi, 0);
        assert.equal(r.stanje.greskeZahteva, 1);
    }
});
test('neispravne stavke se prijavljuju bez uklanjanja', () => {
    const r = proveri([profil('a',{zahteviPrijateljstva:[null],bonusiMeceva:[null]})],[{topTri:[null]}]);
    assert.equal(r.stanje.greskeZahteva, 1);
    assert.equal(r.stanje.bonusi, 1);
    assert.equal(r.stanje.greskeRanga, 1);
    assert.equal(r.simulacija.zasticeni, 1);
});
test('limit od 50 poslatih zahteva i 200 prijatelja', () => {
    const p = [profil('x',{prijatelji:Array(201).fill('y')}),profil('y')];
    for(let i=0;i<51;i++) p.push(profil(String(i), {zahteviPrijateljstva:[{playerId:'y',poslatoAt:new Date(sada)}]}));
    assert.equal(proveri(p).stanje.prekoLimita, 2);
});
test('arhiva ostaje ista uz preusmerenja, anonimizaciju i poklapanje imena', () => {
    const r = proveri([profil('a',{spojenUPlayerId:'b'}),profil('b',{spojenUPlayerId:'c'}),
        profil('c'),profil('d',{playerId:undefined})], [
        {topTri:[{pozicija:1,pojmovi:9,playerId:'a'},{pozicija:2,pojmovi:8,playerId:'c'}]},
        {topTri:[{pozicija:1,pojmovi:9,ime:'Imed'},{pozicija:2,pojmovi:8,ime:'Obrisan igrač'}]}]);
    assert.equal(r.stanje.istiVlasnik, 1);
    assert.equal(r.stanje.greskeRanga, 0);
    assert.equal(r.stanje.anonimizovani, 1);
    assert.equal(r.stanje.tragPoImenu, 1);
});
test('saldo, revizije, ponovljene nagrade i dozvoljeni množioci', () => {
    const r = proveri([profil('a',{tokeni:6,cloudRevizija:-1,nagradjeneReklame:['x','x']}),
        profil('b',{bonusiMeceva:[0,2,3].map(mnozilac=>({mnozilac,partijaId:'m'+mnozilac}))})]);
    assert.equal(r.stanje.saldo, 1);
    assert.equal(r.stanje.napredak, 1);
    assert.equal(r.stanje.ponavljanja.nagradjeneReklame, 1);
    assert.equal(r.stanje.bonusi, 0);
});
test('lažni klijent podržava samo čitanje i proverava zatvaranje sesije', async () => {
    let zatvorena = false;
    const sesija = { endSession(){ zatvorena = true; } };
    const kursor = rows => ({toArray: async () => rows});
    const db = {listCollections:()=>kursor(Object.keys(plan).map(name=>({name}))),
        collection:name=>({listIndexes:()=>kursor(plan[name]),find:(_,opcije)=>{
            assert.equal(opcije.session,sesija);
            return kursor(name==='ligastanjes'?[{kljuc:'glavna',aktivniCiklus:'k'}]:[]);
        }})};
    const r = await citaj({db:()=>db,startSession:({snapshot})=>{assert.equal(snapshot,true);return sesija;}});
    assert.equal(r.indeksi.ispravno,24);
    assert.ok(zatvorena);
});
