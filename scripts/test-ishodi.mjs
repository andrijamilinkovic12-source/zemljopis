import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import vm from 'node:vm';
import mongoose from 'mongoose';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.KVARTALNI_TEST_CIKLUS = '2026-Q4';
const api = (await import('../server.js')).default;
const b = (await import('../www/bazapodataka.js')).default;
const { io, onlineIgraci, kvizSobe } = api.duelTestApi;
const { sobe, obracunajServerskePoeneRunde: score, zavrsiRunduUSobi,
    zakljuciKvizMec, ukloniIgracaIzKvizSoba } = api.sobaTestApi;
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const noop = () => {};
const logs = [], ops = [], I = mongoose.model('Igrac');
I.collection.bulkWrite = async x => { ops.push(...x); return {}; };
io.to = () => ({ emit: (...x) => logs.push(x) });
function socket(id) {
    const s = Object.assign(new EventEmitter(), { id, leave: noop, data: {} });
    for (const cb of io.of('/').listeners('connection')) cb(s);
    return s;
}
function room(ans, n = 6) {
    const igraci = ans.map((_, i) => {
        const id = 'abcde'[i];
        return { id, playerId: id, ime: id, spremniOdgovori: true };
    });
    return {
        id: 'r', partijaId: 't', javna: true, tipSobe: 'javna', status: 'u_igri',
        trenutnaRunda: n, rundaId: 'r:' + n, krajRundeAt: Date.now() + 120000, zadatoSlovo: 'B', igraci, ucesniciMeca: [...igraci],
        odgovoriOveRunde: ans.map((odgovori, i) => ({
            odgovori, ime: igraci[i].id, idIgraca: igraci[i].id
        }))
    };
}
const cats = Object.keys(b.reci);
const fields = cats.map(k => ({ getAttribute: () => k, previousElementSibling: { textContent: k } }));
const all = (l, i = 0) => Object.fromEntries(cats.map(k =>
    [k, b.reci[k].filter(w => b.slovoZaProveru(w) === l)[i]]));
let round, final, steps, bonus, win, notice;
const ui = {
    azurirajLiveStatistiku: noop, zakljucajIObojiPolje: noop,
    prikaziEfekatPobednikaRunde: p => round = p, prikaziKonacniPlasman: p => final = p,
    azurirajKonacniBonus: x => bonus = x, prikaziObavestenje: () => notice++
};
const ctx = {
    window: { location: {} }, document: { querySelectorAll: () => fields },
    BazaPodataka: b, UIManager: ui,
    SinhronizacijaManager: { generacijaProfila: 1 },
    KvartalniNivoManager: { dodajPojmove: n => steps += n, posaljiDogadjajeNaCekanju: noop },
    PodesavanjaManager: { postavke: { nadimak: 'a', playerId: 'a' } },
    setTimeout: f => f(), clearInterval: noop, clearTimeout: noop
};
const game = vm.runInNewContext(read('www/termini.js') + '\n' + read('www/game.js').split('Game.init();')[0] + '\nGame', ctx);
function reset(mode = 'multi') {
    steps = notice = logs.length = ops.length = 0;
    Object.assign(game, {
        socket: { id: 'a' }, zadatoSlovo: 'B', ukupanScore: 0, ukupnoTacnihOdgovora: 0,
        rezultatiProtivnika: {}, trenutnaRunda: 1, trenutniMod: mode, partijaId: 't',
        aktivniIgraciNaKraju: null, prijaviIshodOnlineMeca: p => win = p, prikaziRezimeRunde: noop
    });
}
const first = all('B'), second = all('B', 1);
const ids = key => ops.filter(o => o.updateOne.update.$inc[key]).map(o => o.updateOne.filter.playerId);
async function check(r, winners) {
    await r.statistikaMecaPromise;
    assert.deepEqual(ids('onlinePobede'), winners);
    assert.deepEqual(ids('odigraniOnlineMecevi'), r.ucesniciMeca.map(i => i.playerId));
    for (const { updateOne: { filter, update } } of ops) {
        const key = update.$inc.onlinePobede ? 'onlineObradjenePobede' : 'onlineObradjeniMecevi';
        assert.equal(filter[key].$ne, r.partijaId);
        assert.deepEqual(update.$push[key].$each, [r.partijaId]);
    }
}

for (let n = 2; n <= 5; n++) {
    for (const [a, c, expected] of [
        [first, {}, 115], [first, first, 45], [first, second, 80],
        [{}, {}, 0], [{ ...first, predmet: '' }, {}, 90]
    ]) {
        reset();
        const r = room([a, ...Array(n - 1).fill(c)]);
        zavrsiRunduUSobi(r);
        game.obradiMultiplayerOdgovore(r.odgovoriOveRunde, { poslednjaRunda: true });
        game.zavrsiIgruKonacno();
        assert.equal(r.serverPoeni.a, expected);
        assert.equal(game.ukupanScore, expected);
        for (const p of final) assert.equal(p.poeni, r.serverPoeni[p.ime]);
        assert.deepEqual(Array.from(round, p => p.ime), r.pobednikPlayerIds);
        assert.equal(win, expected > 0);
        await check(r, !expected ? [] : c === first || (n === 2 && c === second)
            ? r.igraci.map(p => p.id) : ['a']);
    }

    // Posle slanja odgovora u šestoj rundi poslednji igrač izlazi.
    reset();
    game.trenutnaRunda = 6;
    game.rundaUToku = false;
    const r = sobe.r = room(Array(n).fill({}));
    r.odgovoriOveRunde = [];
    r.igraci.forEach(p => p.spremniOdgovori = false);
    const ss = r.igraci.map(p => socket(p.id));
    const submit = (i, grad) => ss[i].emit('posaljiOdgovore', { kodSobe: 'r', odgovori: { grad }, runda: 6, rundaId: r.rundaId });
    submit(0, 'Beograd');
    if (n > 2) {
        game.rezultatiProtivnika[ss[n - 1].id] = { poeni: 900 };
        submit(n - 1, 'Beograd');
    }
    ss[n - 1].emit('napustiSobu', 'napustio');
    ss[n - 1].emit('napustiSobu', 'napustio');
    for (let j = 1; j < n - 1; j++) submit(j, '');
    if (n > 2) {
        const data = logs.find(x => x[0] === 'sviOdgovoriPrikupjeni');
        game.obradiMultiplayerOdgovore(data[1], data[2]);
        game.zavrsiIgruKonacno();
        assert.equal(final.length, n - 1);
        assert.equal(Object.keys(game.rezultatiProtivnika).length, n - 2);
        assert.equal(game.ukupanScore, 15);
        assert.equal(r.serverPoeni.a, 15);
    } else {
        game.obradiDogadjajSobe(logs.find(x => x[1]?.tip === 'automatska_pobeda')[1]);
        assert.equal(notice, 1);
    }
    await check(r, ['a']);
    delete sobe.r;
}
for (const mode of ['solo', 'multi']) {
    reset(mode);
    const r = room([{}, {}]);
    for (const [i, l] of [...'ABKMSP'].entries()) {
        r.zadatoSlovo = game.zadatoSlovo = l;
        game.trenutnaRunda = r.trenutnaRunda = i + 1;
        const a = all(l);
        if (mode === 'solo') {
            fields.forEach((f, j) => f.value = a[cats[j]]);
            game.rundaUToku = true;
            game.zavrsiRundu(true);
        } else {
            r.odgovoriOveRunde[0].odgovori = a;
            score(r);
            game.obradiMultiplayerOdgovore(r.odgovoriOveRunde, { poslednjaRunda: i === 5 });
            assert.equal(game.ukupanScore, r.serverPoeni.a);
        }
    }
    assert.equal(steps, mode === 'solo' ? 42 : 0);
    assert.equal(game.ukupnoTacnihOdgovora, 42);
    assert.equal(game.ukupanScore, mode === 'solo' ? 0 : 690);
}
for (const [a, c, leave, winners] of [
    [12, 12, '', []], [0, 0, '', []], [20, 4, 'predaja', ['b']],
    [20, 4, 'diskonekt', ['b']], [20, 4, '', ['a']], [0, 0, 'bot', []]
]) {
    reset();
    const r = kvizSobe.r = room([{}, {}]);
    r.rezultati = { a: { ukupnoPoena: a }, b: { ukupnoPoena: c } };
    r.testBot = leave === 'bot';
    if (leave) ukloniIgracaIzKvizSoba(socket('a'), leave);
    else zakljuciKvizMec(r);
    clearTimeout(r.timeoutBrisanje);
    if (r.testBot) assert.equal(ops.length, 0);
    else {
        const data = logs.find(x => x[0] === 'kviz:krajMeca')[1];
        assert.equal(data.nereseno, winners.length === 0);
        assert.deepEqual(data.pobednikPlayerIds, winners);
        await check(r, winners);
    }
    delete kvizSobe.r;
}
reset();
sobe.r = { ...room([{}, {}]), status: 'cekanje' };
socket('a').emit('napustiSobu', 'napustio');
assert.equal(ops.length, 0);
delete sobe.r;

// Prekid svih igrača ne proglašava pobednika pre isteka njihovih rokova.
for (const kviz of [false,true]) for (const povrat of ['niko','jedan','predaja']) {
    reset();
    const apiVeze = api.sobaTestApi.povratak;
    const grupa = kviz ? kvizSobe : sobe;
    const r=grupa.r=room([{},{}],2);
    r.rezultati={a:{ukupnoPoena:0},b:{ukupnoPoena:0}};
    for(const i of r.igraci) {
        onlineIgraci[i.id]={...i};
        socket(i.id).emit('disconnect');
    }
    assert.equal(apiVeze.prekidi.size,2);
    apiVeze.prekidi.get('a').istek();
    assert.equal(r.status,'u_igri');
    assert.ok(r.cekaPovratak);
    if(povrat==='niko') apiVeze.prekidi.get('b').istek();
    else {
        onlineIgraci.novi={id:'novi',playerId:'b'};
        apiVeze.vrati({id:'novi',odustaoOffline:povrat==='predaja'?'r':null,join:noop,emit:noop});
        delete onlineIgraci.novi;
    }
    assert.equal(apiVeze.prekidi.size,0);
    assert.equal(r.status,'zavrsena');
    assert.deepEqual(r.pobednikPlayerIds,povrat==='jedan'?['b']:[]);
    assert.ok(!r.zavrseneSveRunde);
    await check(r,r.pobednikPlayerIds);
    clearTimeout(r.timeoutBrisanje);
    delete grupa.r;
}
{
    reset();
    const r=sobe.r=room([{},{}],2);
    r.odgovoriOveRunde=[];
    r.igraci.forEach(i=>i.spremniOdgovori=false);
    const a=socket('a');
    const predaj=(grad,rundaId=r.rundaId)=>{
        let potvrda;
        a.emit('posaljiOdgovore',{kodSobe:'r',rundaId,runda:2,odgovori:{grad}},o=>potvrda=o);
        return potvrda;
    };
    r.pocetakRundeAt=Date.now()+5000;
    assert.equal(predaj('Beograd').uspeh,false);
    r.pocetakRundeAt=Date.now()-1;
    assert.ok(predaj('Beograd').uspeh);
    assert.ok(predaj('Beograd').duplikat);
    assert.equal(predaj('B').uspeh,false);
    assert.equal(predaj('Beograd','stara').uspeh,false);
    assert.equal(r.odgovoriOveRunde.length,1);
    delete sobe.r;
}

// Provera prikaza deljenih mesta i završetka bez pobednika.
function el() {
    return {
        children: [], dataset: {}, classList: { toggle: noop, remove: noop, add: noop },
        setAttribute: noop, replaceChildren() { this.children = []; }, querySelector: el,
        append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); }
    };
}
const list = el();
const manager = vm.runInNewContext(read('www/termini.js') + '\n' + read('www/managers.js') + '\nUIManager', {
    window: {}, document: { getElementById: id => id === 'final-ranking-list' ? list : el(), createElement: el }
});
manager.zaustaviProslavu = manager.azurirajKonacniBonus = noop;
function ranks(scores) {
    manager.prikaziKonacniPlasman(scores.map(poeni => ({ poeni })), 6, 0);
    return list.children.map(e => e.children[0].children.at(-1).textContent);
}
assert.deepEqual(ranks([100, 100, 75, 75, 0]), ['1.', '1.', '3.', '3.', '5.']);
assert.deepEqual(ranks([0, 0]), ['—', '—']);

// Stvarni prikaz dostupnosti obe opcije i potvrde iz zatvorenog kvartala.
const polja = new Map();
const element = id => {
    if (!polja.has(id)) polja.set(id,{...el(),closest:()=>element('panel')});
    return polja.get(id);
};
const prikaz=vm.runInNewContext(read('www/termini.js') + '\n' + read('www/managers.js')+'\nUIManager',{
    document:{getElementById:element,querySelector:()=>element('panel')}
});
prikaz.dostupanMnozilac=()=>false;
prikaz.azurirajKonacniBonus({status:'spreman'});
assert.ok(element('btn-final-2x').disabled && element('btn-final-3x').disabled);
assert.match(element('final-bonus-status').textContent,/nije dostupan/);
prikaz.dostupanMnozilac=m=>m===2;
prikaz.osveziDostupnostBonusa();
assert.equal(element('btn-final-2x').disabled,false);
assert.equal(element('btn-final-3x').disabled,true);
prikaz.azurirajKonacniBonus({status:'greska',ponovi:10});
assert.equal(element('btn-final-2x').disabled,true);
assert.equal(element('btn-final-3x').disabled,false);
prikaz.azurirajKonacniBonus({status:'preuzet',samoUkupno:true,osnovica:7,bonus:14});
assert.match(element('final-bonus-status').textContent,/sva vremena/);
assert.equal(element('btn-final-finish').disabled,false);

// Stvarni socket obrađivači i Mongoose, bez mreže i baze.
reset();
const r = sobe.R = room([first, first]);
zavrsiRunduUSobi(r);
await check(r, ['a', 'b']);
const profiles = new Map();
const peers = {};
for (const { updateOne: { filter, update } } of ops) {
    if (!update.$inc.odigraniOnlineMecevi) continue;
    const id = filter.playerId;
    const bazaId = new mongoose.Types.ObjectId();
    peers[id] = socket(id);
    onlineIgraci[id] = { id, playerId: id, bazaId };
    profiles.set(String(bazaId), {
        _id: bazaId, sezonskiPojmovi: 7, svaVremenaPojmovi: 27, sezonskiCiklus: '2026-Q4',
        bonusiMeceva: JSON.parse(JSON.stringify(update.$push.bonusiMeceva.$each)),
        kvartalniObradjeniDogadjaji: []
    });
}
const send = (id, event, ...args) => new Promise(resolve => peers[id].emit(event, ...args, resolve));
let potvrdjenRang = false;
I.collection.findOne = async filter => {
    assert.equal(filter.topListaObradjeniMecevi, 't');
    assert.equal(filter.spojenUPlayerId, null);
    return potvrdjenRang ? { _id: filter._id } : null;
};
const ceka = await send('a', 'upisiIshodOnlineMeca', { kodSobe: 'R', partijaId: 't' });
assert.equal(ceka.statusRanga,'cekanje');
assert.equal(ceka.poeniUpisani,false);
potvrdjenRang = true;
for (let i = 0; i < 2; i++) {
    assert.ok((await send('a', 'upisiPobedu')).uspeh);
    const potvrda = await send('a', 'upisiIshodOnlineMeca', { kodSobe: 'R', partijaId: 't' });
    assert.equal(potvrda.uspeh,true);
    assert.equal(potvrda.statusRanga,'vec_obradjeno');
}
await check(r, ['a', 'b']);
r.host = 'a';
r.javna = false;
peers.a.emit('napustiSobu', 'zavrsio');
assert.equal(sobe.R, r);
assert.equal(logs.some(x => x[1]?.tip === 'host_zatvorio_sobu'), false);
peers.b.emit('napustiSobu', 'zavrsio');
assert.equal(sobe.R, undefined);
await check(r, ['a', 'b']);
mongoose.model('LigaStanje').findOne = async () => ({ aktivniCiklus: '2026-Q4' });
I.updateMany = async () => {};
I.collection.findOne = async filter => structuredClone(profiles.get(String(filter._id)));
let writes = 0, poslednjiUpis;
I.collection.findOneAndUpdate = async (filter, update) => {
    const p = profiles.get(String(filter._id));
    const match = filter.bonusiMeceva.$elemMatch;
    assert.deepEqual(match, { partijaId: 't', mnozilac: 0 });
    const item = p.bonusiMeceva.find(x => x.partijaId === match.partijaId && x.mnozilac === match.mnozilac);
    if (!item || p.sezonskiPojmovi !== filter.sezonskiPojmovi) return null;
    assert.equal(filter.spojenUPlayerId,null);
    poslednjiUpis=update;
    item.samoUkupno = update.$set['bonusiMeceva.$.samoUkupno'];
    item.mnozilac = update.$set['bonusiMeceva.$.mnozilac'];
    for (const [k, v] of Object.entries(update.$inc)) p[k] = (p[k] || 0) + v;
    writes++;
    return structuredClone(p);
};
const claim = (id, mnozilac, partijaId = 't') =>
    send(id, 'preuzmiBonusMeca', { mnozilac, partijaId, osnovica: 999, potvrda: { test: true, id: 'test-bonus' } });
assert.equal((await claim('a', 2)).kod, 'CEKA_OBRACUN');
assert.equal((await send('a','preuzmiBonusMeca',{playerId:'b',mnozilac:2,partijaId:'t'})).kod,'POGRESAN_PROFIL');
assert.equal((await send('a','preuzmiBonusMeca',{mnozilac:2,partijaId:'t'})).kod,'NEPOTVRDJENA_REKLAMA');
for (const p of profiles.values()) p.kvartalniObradjeniDogadjaji.push('t:r6');
assert.equal((await claim('a', 50)).uspeh, false);
assert.equal((await claim('a', 2, 'drugi')).uspeh, false);
assert.equal(writes, 0);
for (const [id, m] of [['a', 2], ['b', 3]]) {
    const ranijaStopa = m === 2 ? 5 : 10;
    const results = await Promise.all([claim(id, ranijaStopa), claim(id, m)]);
    assert.equal(results.filter(x => x.duplikat).length, 1);
    for (const result of [...results, await claim(id, 5 - m)]) {
        assert.equal(result.mnozilac, m);
        assert.equal(result.statistika.sezonskiPojmovi, 7 * m);
        assert.equal(result.statistika.svaVremenaPojmovi, 20 + 7 * m);
    }
}
assert.equal(writes, 2);
assert.deepEqual(r.serverPoeni, { a: 45, b: 45 });

// Istovremeni različiti izbori na istom profilu.
const p = profiles.get(String(onlineIgraci.a.bazaId));
p.bonusiMeceva[0].mnozilac = 0;
const race = await Promise.all([claim('a', 2), claim('a', 3)]);
assert.equal(writes, 3);
assert.equal(race[0].mnozilac, race[1].mnozilac);

// Gubitak potvrde i ponavljanje bez druge reklame.
reset();
let ads = 0, ack, sync;
ctx.TokeniManager = {
    prikaziReklamu(tip, o) { ads++; o.onUspeh(); return true; }
};
ctx.KvartalniNivoManager.primiMojePodatke = s => sync = s;
game.socket.connected = true;
game.socket.timeout = () => ({ emit(event, payload, cb) {
    assert.equal(event, 'preuzmiBonusMeca');
    assert.equal(payload.mnozilac, 2);
    ack = cb;
} });
game.obradiMultiplayerOdgovore(r.odgovoriOveRunde);
const click = () => game.pomnoziPojmoveNaKraju(2, 'rewarded');
click();
click();
ack(new Error('timeout'));
assert.equal(bonus.status, 'greska');
click();
ack(null, { uspeh: true });
assert.equal(bonus.status, 'greska');
click();
ack(null, await claim('a', 2));
assert.equal(bonus.status, 'preuzet');
assert.equal(sync.sezonskiPojmovi, p.sezonskiPojmovi);
assert.equal(game.ukupanScore, 45);
click();
assert.equal(ads, 1);
assert.equal(writes, 3);
assert.ok(logs.some(([event, data]) => event === 'osveziMojeKvartalnePodatke'
    && data.sezonskiPojmovi === sync.sezonskiPojmovi));

// Zatvoren kvartal i stari zapisi bez ciklusa ne utiču na tekuću sezonu.
const pravo = p.bonusiMeceva[0];
assert.equal(pravo.ciklus,'2026-Q4');
assert.ok(pravo.zavrsenAt);
for (const ciklus of ['2026-Q3',undefined]) {
    Object.assign(pravo,{ciklus,mnozilac:0});
    Object.assign(p,{sezonskiPojmovi:11999,svaVremenaPojmovi:20000,dukati:500});
    const kasno = await claim('a',3);
    assert.equal(kasno.samoUkupno,true);
    assert.equal(kasno.statistika.sezonskiPojmovi,11999);
    assert.equal(kasno.statistika.svaVremenaPojmovi,20014);
    assert.deepEqual(poslednjiUpis.$inc,{svaVremenaPojmovi:14});
    assert.ok(!poslednjiUpis.$addToSet);
    assert.equal((await claim('a',2)).duplikat,true);
    assert.equal(p.svaVremenaPojmovi,20014);
}
for (const [prag,iznos] of [[1000,50],[12000,550]]) {
    Object.assign(pravo,{ciklus:'2026-Q4',mnozilac:0});
    Object.assign(p,{sezonskiPojmovi:prag-7,dukati:500});
    const cilj=await claim('a',2);
    assert.equal(cilj.statistika.sezonskiPojmovi,prag);
    assert.equal(cilj.statistika.nagradaPuta,iznos);
    if (prag===12000) assert.equal(poslednjiUpis.$addToSet.trofejiPuta,'2026-Q4');
    await claim('a',3);
    assert.equal(p.dukati,500+iznos);
}
for (const m of [5,10]) {
    pravo.mnozilac=m;
    const pre=p.svaVremenaPojmovi;
    const stari=await claim('a',m);
    assert.ok(stari.duplikat);
    game.bonusMeca=null;
    assert.ok(game.obradiPotvrduBonusa(stari,'t','a',{}));
    assert.equal(bonus.status,'preuzet');
    assert.equal(bonus.ukupno,7*m);
    assert.equal(p.svaVremenaPojmovi,pre);
}
const tokeni = vm.runInNewContext(read('www/tokeni.js') + '\nTokeniManager', {
    document: { addEventListener: noop }, setTimeout:noop, clearTimeout:noop, PodesavanjaManager:{postavke:{playerId:'A'}}
});
tokeni.azurirajPrikaz = noop;
tokeni.reklameDostupne=true;
for (const [tip, rezultat, expected] of [
    ['rewarded', undefined, false], ['rewarded', { nagradaDodeljena: false }, false],
    ['rewarded', { nagradaDodeljena: true }, false],
    ['rewarded', { nagradaDodeljena:true,potvrda:{id:'test-ishod',potpis:'synthetic'} }, true], ['interstitial', false, false],
    ['interstitial', { uspeh: true }, false]
]) {
    tokeni.adapterReklama = { privatnostSpremna: () => true, prikaziRewarded: () => rezultat, prikaziInterstitial: () => rezultat };
    const success = await new Promise(resolve => tokeni.prikaziReklamu(tip, {
        vrsta:'mec2',cilj:'ishod',
        zahtevaPotvrdu: true, onUspeh: () => resolve(true), onNeuspeh: () => resolve(false)
    }) || resolve(false));
    assert.equal(success, expected);
}
console.log('Ishodi, odustajanja, deljenje mesta i bonusi meča OK');
