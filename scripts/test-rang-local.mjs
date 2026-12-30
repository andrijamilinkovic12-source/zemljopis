import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

dotenv.config = () => ({});
Object.assign(process.env, { ZEMLJOPIS_TEST_MODE: 'true', NODE_ENV: 'test',
    KVARTALNI_TEST_CIKLUS: '2027-Q1', MONGO_URI: 'mongodb://127.0.0.1/synthetic' });
const { topListaTestApi: api } = (await import('../server.js')).default;
assert.equal(mongoose.connection.readyState, 0);
const I = mongoose.model('Igrac');
mongoose.model('LigaStanje').findOne = async () => ({ aktivniCiklus: '2027-Q1' });
I.updateMany = async (f,u) => assert.equal(u.$set.sezonskiCiklus,'2027-Q1');
const ja = { playerId: 'a', bazaId: 'a' };
const par = [ja, { playerId: 'b', bazaId: 'b' }];
const mec = { status: 'zavrsena', tipSobe: 'javna', partijaId: 'm', ucesniciMeca: par };
const period = api.oznakePeriodaTopListe();
const datum = s => api.oznakePeriodaTopListe(new Date(s));
assert.deepEqual(datum('2026-12-31T23:00:00Z'), { nedeljni: '2026-12-28', mesecni: '2027-01' });
assert.equal(datum('2027-01-03T22:59:59Z').nedeljni, '2026-12-28');
assert.equal(datum('2027-01-03T23:00:00Z').nedeljni, '2027-01-04');

const upisi = [];
I.updateOne = async (filter, [u]) => {
    assert.equal(filter.spojenUPlayerId, null);
    upisi.push([filter, u.$set]);
    return { modifiedCount: Number(filter._id !== 'gost') };
};
for (const n of [-1,0,691,1.5]) assert.equal(await api.upisiPoeneTopListe(ja,mec,n),false);
for (const tipSobe of ['solo','kod']) assert.equal(await api.upisiPoeneTopListe(ja,{...mec,tipSobe},50),false);
assert.equal(upisi.length,0);
await api.upisiPoeneTopListe(ja,{...mec,period:{...period,nedeljni:'2020-01-06'}},690);
const set = upisi.at(-1)[1];
assert.ok(!set.nedeljniPoeni);
assert.deepEqual(set.mesecniPoeni.$cond[0],{$gt:['$topListaMesecniPeriod',period.mesecni]});
assert.equal(set.mesecniPoeni.$cond[1],'$mesecniPoeni');
assert.equal(set.svaVremenaPoeni.$add[1],690);
await api.upisiPoeneTopListe(ja,{...mec,period:datum('2020-01-01')},5);
assert.deepEqual(Object.keys(upisi.at(-1)[1]).sort(),['svaVremenaPoeni','topListaObradjeniMecevi']);
assert.ok(Number.isSafeInteger(api.MAKS_KVIZ) && api.MAKS_KVIZ >= 75);
const kviz = {...mec,zavrsenKviz:true,rezultati:{a:{ukupnoPoena:api.MAKS_KVIZ},b:{ukupnoPoena:api.MAKS_KVIZ+1}}};
assert.deepEqual(await api.upisiRezultateKviza(kviz),[true,false]);
for(const izmena of [{testBot:true},{ucesniciMeca:[ja,ja]},{zavrsenKviz:false}])
    assert.deepEqual(await api.upisiRezultateKviza({...kviz,...izmena}),[]);
const upit = vrednost => ({select(){return this;},sort(){return this;},lean:async()=>vrednost});
const gost = {bazaId:'gost',playerId:'gost'};
I.findById = () => upit(null);
await assert.rejects(api.upisiPoeneTopListe(gost,mec,12),/potvrdu/);
I.findById = () => upit({spojenUPlayerId:'a'});
I.findOne = f => {assert.equal(f.spojenUPlayerId,null);return upit({_id:'a'});};
assert.equal(await api.upisiPoeneTopListe(gost,mec,12),true);
assert.equal(upisi.at(-1)[0]._id,'a');

const istorija = [{naziv:'Q1',topTri:[{playerId:'gost',pozicija:1,pojmovi:33}]},
    {naziv:'Q2',topTri:[{playerId:'a',pozicija:2}]}];
const pre = structuredClone(istorija);
mongoose.model('KvartalniCiklus').find = () => upit(istorija);
I.find = () => upit([{playerId:'gost',spojenUPlayerId:'a'},{playerId:'a',nadimak:'A'}]);
const slavna = await api.istorijaRanga();
assert.deepEqual(istorija,pre);
assert.equal(slavna.medalje.length,1);
assert.equal(slavna.medalje[0].zlato,1);
assert.equal(slavna.medalje[0].srebro,1);
assert.equal(slavna.sampioni[0].playerId,'a');
for(const lista of ['medalje','sampioni']){
    const zahtev={igra:'put',lista};
    const tudj=await api.stranicaRanga({playerId:'b'},zahtev);
    assert.ok(!('playerId' in tudj.redovi[0]));
    const moj=await api.stranicaRanga(ja,zahtev);
    assert.equal(moj.redovi[0].playerId,'a');
}

I.findById = () => upit({playerId:'a',prijatelji:['b','jednostran']});
I.find = f => {
    assert.equal(f.prijatelji,'a');
    assert.equal(f.spojenUPlayerId,null);
    return upit([{playerId:'b'}]);
};
let filter, polje;
I.aggregate = pipeline => {
    filter = pipeline[0].$match;
    polje = pipeline[1].$project.broj.slice(1);
    assert.deepEqual(pipeline[2].$setWindowFields.sortBy,{broj:-1,nadimakNormalizovan:1,_id:1});
    const { $gt:od, $lte:kraj } = pipeline[3].$facet.redovi[0].$match.mesto;
    assert.equal(kraj-od,50);
    return {collation(c){assert.equal(c.locale,'sr_Latn');return this;},
        allowDiskUse:async()=>[{ja:[{mesto:121,broj:8}],zbir:[{broj:121}],
            redovi:[{playerId:od===100?'a':'b',broj:8}]}]};
};
for (const igra of ['kviz','zemljopis']) for (const grupa of ['prijatelji','globalno'])
    for(const lista of ['nedeljni','mesecni','svaVremena']) {
        const r = await api.stranicaRanga(ja,{igra,grupa,lista});
        assert.equal(polje,(igra==='kviz'?'kvizTopLista.':'')+lista+'Poeni');
        assert.equal(filter.spojenUPlayerId,null);
        assert.equal(filter[polje].$gt,0);
        assert.deepEqual(filter.playerId?.$in,grupa==='prijatelji'?['a','b']:undefined);
        assert.equal(r.mesto,121);
        assert.ok(!('playerId' in r.redovi[0]));
        assert.equal(r.redovi[0][lista+'Poeni'],8);
    }
for(let etapa=0;etapa<6;etapa++) {
    await api.stranicaRanga(ja,{igra:'put',lista:'sezona',etapa});
    assert.equal(filter.sezonskiPojmovi.$gte,[1,1000,2500,5000,7500,9500][etapa]);
}
const p = await api.stranicaRanga(ja,{igra:'put',lista:'svaVremena',od:100});
assert.equal(p.mesto,121);
assert.equal(p.redovi[0].pojmovi,8);
assert.equal(p.redovi[0].playerId,ja.playerId);
await assert.rejects(api.stranicaRanga(ja,{igra:'put',lista:'sezona',etapa:-1}));

const zahtev = [], prikaz = [];
const postavke = {playerId:'a'};
const termini = readFileSync(new URL('../www/termini.js', import.meta.url),'utf8') + '\n';
const src = termini + readFileSync(new URL('../www/toplista.js',import.meta.url),'utf8');
const rang = vm.runInNewContext(src.split('TopListaManager.init();')[0]+';RangListe',{
    PodesavanjaManager:{postavke},clearTimeout(){},setTimeout(){},
    Game:{socket:{connected:true,timeout(){return this;},emit(k,p,f){zahtev.push(f);}}}
});
const vlasnik = {};
function posalji(id) {
    postavke.playerId=id;
    rang.ucitaj(vlasnik,'podaci','ekran',{},r=>prikaz.push(r));
}
posalji('a');posalji('b');posalji('a');
zahtev[0](null,{playerId:'a',redovi:[]});
zahtev[1](null,{playerId:'b',redovi:[]});
assert.equal(prikaz.length,0);
zahtev[2](true);
assert.equal(prikaz[0].greska,true);
posalji('a');zahtev[3](null,{...p,playerId:'a'});
assert.equal(prikaz[1].mesto,121);
assert.match(rang.navigacija(p,'Test'),/Prethodni/);
const Ekspedicije = (await import('../www/ekspedicije.js')).default;
const put = vm.runInNewContext(termini + readFileSync(new URL('../www/kvartalninivo.js',import.meta.url),'utf8')
    + '\nKvartalniNivoManager',{Ekspedicije,RangListe:rang,document:{addEventListener(){}}});
put.strana = p;
put.serverPodaci.svaVremena = p.redovi;
put.serverPodaci.sezona[0] = p.redovi;
const prikazPuta = put.renderSvaVremenaHTML();
assert.match(prikazPuta,/#121 od 121/);
assert.match(prikazPuta,/>101\.<\/b>/);
assert.doesNotMatch(prikazPuta,/medalja-zlatna/);
assert.match(put.renderIstraživaceHTML(),/8 koraka/);
const menjaPeriod = {ucitajListu(){this.osvezeno=true;}};
rang.ucitaj(menjaPeriod,'podaci','ekran',{od:100,oznaka:'stari'},()=>assert.fail());
zahtev[4](null,{...p,playerId:'a',oznaka:'novi'});
assert.ok(menjaPeriod.osvezeno);
assert.equal(mongoose.connection.readyState,0);
console.log('OK — rangiranje, granice, spajanje i sesije.');
