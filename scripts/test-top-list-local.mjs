import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1/zemljopis_test';

const require = createRequire(import.meta.url);
const { topListaTestApi: api } = require('../server.js');

assert.deepEqual(
    api.oznakePeriodaTopListe(new Date('2026-07-02T12:00:00Z')),
    { nedeljni: '2026-06-29', mesecni: '2026-07' }
);

assert.deepEqual(
    api.raspodeliPoeneZaPojmove([{ playerId: 'a', pojam: 'srbija' }]).map(x => x.poeni),
    [15]
);
assert.deepEqual(
    api.raspodeliPoeneZaPojmove([
        { playerId: 'a', pojam: 'srbija' },
        { playerId: 'b', pojam: 'slovenija' }
    ]).map(x => x.poeni),
    [10, 10]
);
assert.deepEqual(
    api.raspodeliPoeneZaPojmove([
        { playerId: 'a', pojam: 'srbija' },
        { playerId: 'b', pojam: 'srbija' }
    ]).map(x => x.poeni),
    [5, 5]
);

const ciljni = {
    playerId: 'google-player',
    topListaNedeljniPeriod: '2026-06-29',
    nedeljniPoeni: 100,
    topListaMesecniPeriod: '2026-07',
    mesecniPoeni: 200,
    svaVremenaPoeni: 1000,
    topListaObradjeniMecevi: ['m1'],
    onlineObradjeniMecevi: ['m1'],
    onlineObradjenePobede: ['m1'],
    kvartalniObradjeniDogadjaji: ['q1'],
    odigraniOnlineMecevi: 3,
    onlinePobede: 2,
    pobede: 2,
    prijatelji: ['friend-a'],
    zahteviPrijateljstva: [],
    spojeniPlayerIds: []
};
const lokalni = {
    playerId: 'guest-player',
    topListaNedeljniPeriod: '2026-06-29',
    nedeljniPoeni: 50,
    topListaMesecniPeriod: '2026-07',
    mesecniPoeni: 70,
    svaVremenaPoeni: 500,
    topListaObradjeniMecevi: ['m2'],
    onlineObradjeniMecevi: ['m2'],
    onlineObradjenePobede: [],
    kvartalniObradjeniDogadjaji: ['q2'],
    odigraniOnlineMecevi: 1,
    onlinePobede: 0,
    pobede: 0,
    prijatelji: ['friend-b'],
    zahteviPrijateljstva: [{ playerId: 'friend-c' }]
};

assert.equal(api.spojiServerskiNapredakProfila(ciljni, lokalni, new Date('2026-07-02T12:00:00Z')), true);
assert.equal(ciljni.nedeljniPoeni, 150);
assert.equal(ciljni.mesecniPoeni, 270);
assert.equal(ciljni.svaVremenaPoeni, 1500);
assert.equal(ciljni.odigraniOnlineMecevi, 4);
assert.deepEqual(ciljni.topListaObradjeniMecevi, ['m1', 'm2']);
assert.deepEqual(ciljni.prijatelji, ['friend-a', 'friend-b']);
assert.deepEqual(ciljni.spojeniPlayerIds, ['guest-player']);

assert.equal(api.spojiServerskiNapredakProfila(ciljni, lokalni, new Date('2026-07-02T12:00:00Z')), false);
assert.equal(ciljni.svaVremenaPoeni, 1500, 'Ponovljena migracija ne sme duplirati poene.');

assert.deepEqual(
    api.odrediPobednikeMeca({
        igraci: [{ playerId: 'a' }, { playerId: 'b' }],
        serverPoeni: { a: 120, b: 90, napustio: 999 }
    }),
    ['a'],
    'Igrač koji je napustio sobu ne sme biti pobednik.'
);

assert.deepEqual(
    api.playerIdsZaUpisOnlineMeca({
        status: 'zavrsena',
        igraci: [{ playerId: 'pobednik' }],
        ucesniciMeca: [
            { playerId: 'pobednik' },
            { playerId: 'napustio' }
        ]
    }),
    ['pobednik', 'napustio'],
    'Odustajanje usred meča računa se kao odigran meč.'
);

console.log('Top lista: periodi, bodovanje, spajanje profila, pobednik i izlazak iz meča rade.');

// Presrećemo pozive kolekcije tek nakon što ih Mongoose obradi.
const mongoose = require('mongoose');
const Igrac = mongoose.model('Igrac');
const { pripremiKvizRunde, KVIZ_TEST_BOT } = require('../server.js').kvizTestApi;
const ucesniciMeca = ['a', 'b'].map(playerId => ({ playerId, bazaId: new mongoose.Types.ObjectId() }));
const runde = pripremiKvizRunde();
const soba = {
    status: 'zavrsena', partijaId: 'kviz-test', ucesniciMeca, runde,
    indeksRunde: 6, indeksPitanja: runde[6].pitanja.length - 1, rundaZakljucena: true,
    rezultati: { a: { ukupnoPoena: 75 }, b: { ukupnoPoena: 38 } }
};
const upisi = new Map();
Igrac.collection.findOne = async ({_id}) => ({ kvizTopLista: {
    topListaObradjeniMecevi: upisi.has(_id + ':kvizTopLista.topListaObradjeniMecevi:kviz-test') ? ['kviz-test'] : []
} });
Igrac.collection.updateOne = async (filter, pipeline) => {
    const [polje] = Object.keys(filter).filter(k => k.endsWith('topListaObradjeniMecevi'));
    const id = filter[polje].$ne;
    const kljuc = [filter._id, polje, id].join(':');
    if (upisi.has(kljuc)) return { modifiedCount: 0 };
    const set = pipeline[0].$set;
    assert.deepEqual(set[polje].$concatArrays[1], [id]);
    upisi.set(kljuc, set);
    return { modifiedCount: 1 };
};
for (const razlog of ['predaja', 'diskonekt']) {
    assert.deepEqual(await api.upisiKvizTopListu(soba, razlog), []);
}
for (const izmena of [
    { testBot: true }, { indeksRunde: 5 }, { rundaZakljucena: false },
    { ucesniciMeca: [ucesniciMeca[0], KVIZ_TEST_BOT] },
    { ucesniciMeca: [ucesniciMeca[0], ucesniciMeca[0]] }
]) assert.deepEqual(await api.upisiKvizTopListu({ ...soba, ...izmena }, 'zavrseno'), []);
assert.equal(upisi.size, 0);
assert.deepEqual(await api.upisiKvizTopListu(soba, 'zavrseno'), [true, true]);
assert.deepEqual(await api.upisiKvizTopListu(soba, 'zavrseno'), [false, false]);
assert.equal(upisi.size, 2);
const period = api.oznakePeriodaTopListe();
for (const i of ucesniciMeca) {
    const set = upisi.get(i.bazaId + ':kvizTopLista.topListaObradjeniMecevi:kviz-test');
    assert(Object.keys(set).every(k => k.startsWith('kvizTopLista.')));
    for (const ime of ['nedeljniPoeni','mesecniPoeni','svaVremenaPoeni']) {
        const izraz = set['kvizTopLista.' + ime];
        assert.equal((izraz.$cond?.[2] || izraz).$add[1], soba.rezultati[i.playerId].ukupnoPoena);
    }
    assert.equal(set['kvizTopLista.topListaNedeljniPeriod'].$cond[2], period.nedeljni);
    assert.equal(set['kvizTopLista.topListaMesecniPeriod'].$cond[2], period.mesecni);
}
assert.equal(await api.upisiPoeneTopListe(ucesniciMeca[0], {tipSobe:'solo', partijaId:'solo'}, 90), false);
assert.equal(await api.upisiPoeneTopListe(ucesniciMeca[0], {tipSobe:'poziv', partijaId:'online'}, 90), true);
assert.equal(upisi.get(ucesniciMeca[0].bazaId + ':topListaObradjeniMecevi:online').svaVremenaPoeni.$add[1], 90);

const nalog = { playerId: 'nov', kvizTopLista: { svaVremenaPoeni: 8, nedeljniPoeni: 8, topListaNedeljniPeriod: '2026-06-29' } };
const gost = { playerId: 'star', kvizTopLista: { svaVremenaPoeni: 75, nedeljniPoeni: 75, topListaNedeljniPeriod: '2026-06-22' } };
api.spojiServerskiNapredakProfila(nalog, gost, new Date('2026-07-02T12:00:00Z'));
assert.equal(nalog.kvizTopLista.nedeljniPoeni, 8);
assert.equal(nalog.kvizTopLista.svaVremenaPoeni, 83);
assert.equal(nalog.svaVremenaPoeni, 0);

Igrac.collection.findOne = async () => ({playerId:'a', prijatelji:['b']});
Igrac.collection.find = (filter, options) => {
    if (filter.prijatelji === 'a') return {toArray:async()=>[{playerId:'b'}]};
    const putanja = Object.keys(options.sort)[0];
    assert.deepEqual(filter[putanja], { $gt: 0 });
    assert.equal(options.sort[putanja], -1);
    assert.equal(filter.spojenUPlayerId, null);
    const kviz = putanja.startsWith('kvizTopLista.');
    const polje = putanja.split('.').at(-1);
    const prefiks = kviz ? 'kvizTopLista.' : '';
    if (polje === 'nedeljniPoeni') assert.equal(filter[prefiks + 'topListaNedeljniPeriod'], period.nedeljni);
    if (polje === 'mesecniPoeni') assert.equal(filter[prefiks + 'topListaMesecniPeriod'], period.mesecni);
    return { toArray: async () => ['c','a','b'].map((playerId,i) => ({
        playerId, nadimak: playerId, [polje]: 150-i, kvizTopLista: { [polje]: 75-i }
    })) };
};
for (const igra of ['zemljopis', 'kviz']) {
    const rang = await api.ucitajTopListu(ucesniciMeca[0].bazaId, igra);
    for (const k of ['nedeljni','mesecni','svaVremena']) {
        assert.deepEqual(rang.globalno[k].map(i => i.nadimak), ['c','a','b']);
        assert.deepEqual(rang.globalno[k].map(i => i.playerId), [undefined,'a',undefined]);
        assert.deepEqual(rang.prijatelji[k].map(i => i.nadimak), ['a','b']);
        assert.deepEqual(rang.prijatelji[k].map(i => i.playerId), ['a',undefined]);
        assert.equal(rang.prijatelji[k][0][k+'Poeni'], igra === 'kviz' ? 74 : 149);
    }
}
console.log('Provereni odvojeni poeni, 12 lista, duplikati, Atlas i prekinuti dueli.');
