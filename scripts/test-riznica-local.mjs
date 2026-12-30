import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config = () => ({});
Object.assign(process.env, { NODE_ENV: 'development', ZEMLJOPIS_TEST_MODE: 'true',
    ZEMLJOPIS_TEST_RIZNICA: 'true', MONGO_URI: 'mongodb://127.0.0.1/synthetic' });
mongoose.connect = () => assert.fail('Bez baze');
const {riznicaTestApi: api, duelTestApi: {server, onlineIgraci}} = (await import('../server.js')).default;
assert.equal(server.listening, false);
assert.equal(api.dozvoliTestRiznice(), true);
process.env.ZEMLJOPIS_TEST_RIZNICA = 'false';
assert.equal(api.dozvoliTestRiznice(), false);
process.env.ZEMLJOPIS_TEST_RIZNICA = 'true';
for (const rezim of ['production', 'test', '']) {
    process.env.NODE_ENV = rezim;
    assert.equal(api.dozvoliTestRiznice(), false);
}

const id = 'ef_konfete';
const nadji = (p, ime = id) => p.riznica.podaci.efekti.find(a => a.id === ime);
const stari = {riznica:{podaci:{efekti:[{id, kupljeno:true, opremljeno:true}]}}};
const igrac = {dukati:500, playerId:'A', cloudNapredak:{}};
const promeni = paket => {
    const p = api.obracunajPromeneProfila(igrac,paket);
    igrac.cloudNapredak = p;
    igrac.dukati = p.riznica.dukati;
    return p;
};
const prvi = promeni(stari);
assert.equal(igrac.dukati,500);
assert.equal(nadji(prvi).kupljeno,false);
assert.equal(nadji(prvi,'ef_nista').opremljeno,true);
assert.deepEqual(prvi.riznica.podaci.teme.filter(a=>a.kupljeno).map(a=>a.id),['tema_drzava','tema_zivotinja']);
assert.equal(prvi.riznica.podaci.tastature[0].id,'tastatura_izvorna');
assert.equal(prvi.riznica.podaci.tastature[0].poreklo,'besplatno');
const zahtev = {operacije:[{kat:'efekti',id}]};
const placeno = promeni(zahtev);
assert.equal(nadji(placeno).poreklo,'kupovina');
assert.equal(nadji(placeno).opremljeno,true);
promeni(zahtev);
assert.equal(igrac.dukati,200);
assert.equal(nadji(promeni({})).poreklo,'kupovina');
const ranije = api.obracunajPromeneProfila({dukati:500,cloudNapredak:stari},zahtev);
assert.equal(nadji(ranije).poreklo,'ranije');
assert.equal(ranije.riznica.dukati,500);
for (const [a,b] of [[ranije,placeno],[placeno,ranije]]) {
    assert.equal(nadji(api.spojiCloudNapredak(a,b)).poreklo,'kupovina');
}
const spojeno = api.spojiCloudNapredak(prvi,placeno);
assert.equal(nadji(spojeno).kupljeno,true);
assert.equal(nadji(spojeno).opremljeno,false);
const sesija = onlineIgraci.a = {playerId:'A'};
const efekat = izbor => api.potvrdiEfekatRunde(sesija,igrac,izbor);
api.osveziEfekatProfila(igrac);
assert.equal(efekat(id),id);
assert.equal(efekat('ef_munje'),'ef_nista');
for (const cloudNapredak of [spojeno,prvi,{riznica:{podaci:{efekti:[{id,opremljeno:true}]}}}]) {
    api.osveziEfekatProfila({...igrac,cloudNapredak});
    assert.equal(efekat(id),'ef_nista');
}

// Odvojeni DOM i lokalna memorija. Pregled ne sme menjati sačuvane podatke.
const noop = () => {};
const attrs = {}, memorija = new Map();
let upisi = 0, zaustavljeno = 0;
const window = {location:{hostname:'localhost'}, navigator:{}, EfektiPobede:{pokreni:()=>()=>zaustavljeno++}};
const document = {body:{setAttribute:(k,v)=>attrs[k]=v,append:noop},addEventListener:noop,
    getElementById:()=>null,querySelector:()=>null,createElement:tag=>({
        tag, atributi:new Map(), dodati:[],
        setAttribute(k,v){this.atributi.set(k,String(v));},
        getAttribute(k){return this.atributi.get(k) ?? null;},
        showModal:noop,querySelector:()=>({}),remove:noop,
        append(el){this.dodati.push(el);}
    })};
const localStorage = {getItem:k=>memorija.get(k)??null,setItem(k,v){upisi++;memorija.set(k,v);}};
const src = ['termini','sinhronizacija','riznica'].map(f=>readFileSync(new URL('../www/'+f+'.js',import.meta.url),'utf8')).join('\n');
const {r,s} = runInNewContext(src+'\n;({r:RiznicaManager,s:SinhronizacijaManager})',
    {window,document,localStorage,clearTimeout:noop,setTimeout:noop,
    PodesavanjaManager:{postavke:{tema:'drzava',playerId:'A'},snimiULokalnuMemoriju:noop,azurirajDugmadTeme:noop},
    UIManager:{prikaziObavestenje:noop}});
r.init();
for (const host of ['example.invalid','localhost']) {
    window.location.hostname = host;
    window.Capacitor = {};
    r.postaviTest(true);
    assert.equal(r.besplatanTestRezim,false);
    delete window.Capacitor;
    r.postaviTest(true);
    assert.equal(r.besplatanTestRezim,host==='localhost');
}
window.navigator.userAgent = 'Android; wv)';
r.postaviTest(true);
assert.equal(r.besplatanTestRezim,false);
Object.assign(s,{spreman:true,playerId:'A'});
const dodatak = {};
window.Capacitor = {getPlatform:()=> 'android', Plugins:{DisplayLayout:dodatak}};
await r.postaviTest(true);
assert.equal(r.besplatanTestRezim,false);
for (const status of [undefined, {}, {debug:false}, {debug:'true'}, {debug:true}]) {
    dodatak.debugStatus = async () => status;
    await r.postaviTest(true);
    assert.equal(r.besplatanTestRezim,status?.debug === true);
}
await r.postaviTest(false);
assert.equal(r.besplatanTestRezim,false);
dodatak.debugStatus = async () => {throw Error('nedostupno');};
await r.postaviTest(true);
assert.equal(r.besplatanTestRezim,false);
for (const promena of ['profil','ponovna prijava','opoziv']) {
    let potvrdi;
    dodatak.debugStatus = () => new Promise(resolve => { potvrdi = resolve; });
    const provera = r.postaviTest(true);
    assert.equal(r.besplatanTestRezim,false);
    if (promena === 'profil') s.playerId = 'B';
    if (promena === 'ponovna prijava') { s.zaustaviZaPromenuProfila(); s.spreman = true; }
    if (promena === 'opoziv') await r.postaviTest(false);
    potvrdi({debug:true});
    await provera;
    assert.equal(r.besplatanTestRezim,false);
    s.playerId = 'A';
}
dodatak.debugStatus = async () => ({debug:true});
await r.postaviTest(true);
r.pregledaj('teme','tema_grad',{closest:()=>null});
assert.equal(attrs['data-tema'],'grad');
s.zaustaviZaPromenuProfila();
assert.equal(attrs['data-tema'],'drzava');
assert.equal(r.besplatanTestRezim,false);
delete window.Capacitor;
window.navigator.userAgent = '';
r.postaviTest(true);
const pre = JSON.stringify(r.podaci), broj = upisi;
const dugme = {closest:()=>null};
for (const [kat,ime] of [['teme','tema_grad'],['tastature','tastatura_led'],['efekti',id]]) {
    r.pregledaj(kat,ime,dugme);
    assert.match(r.pregled.dijalog.innerHTML,/Testiranje/);
    assert.equal(r.pregled.dijalog.dodati.length,0);
    r.kupiPredmet(kat,ime);
    r.opremiPredmet(kat,ime);
    r.zatvoriPregled();
    assert.equal(attrs['data-tema'],'drzava');
    assert.equal(attrs['data-tastatura'],'izvorna');
    assert.equal(JSON.stringify(r.podaci),pre);
    assert.equal(upisi,broj);
}
assert.equal(zaustavljeno,1);
r.postaviTest(false);
r.pregledaj('efekti',id,dugme);
assert.match(r.pregled.dijalog.innerHTML,/Pregled/);
const prozor = r.pregled.dijalog;
assert.equal(prozor.getAttribute('aria-labelledby'),'riznica-pregled-naslov');
assert.match(prozor.innerHTML,/<h3 id="riznica-pregled-naslov">/);
assert.match(prozor.innerHTML,/<button class="menu-btn btn-secondary">Zatvori<\/button>/);
assert.equal(prozor.dodati.length,1);
assert.equal(prozor.dodati[0].tag,'button');
assert.equal(prozor.dodati[0].className,'menu-btn btn-primary');
assert.match(prozor.dodati[0].textContent,/^Kupi za /);
r.zatvoriPregled();
Object.assign(s,{spreman:true,playerId:'A'});
r.kupiPredmet('efekti',id);
r.kupiPredmet('efekti',id);
assert.equal(s.procitajRed().nacrt.operacije.length,1);
assert.match(r.prikaziAkciju('efekti',r.podaci.efekti[1]),/Čeka potvrdu/);
assert.equal(r.dukati,500);
assert.equal(r.podaci.efekti[1].kupljeno,false);
assert.ok(!('kupljeno' in s.snimak().riznica.podaci.efekti[1]));
localStorage.setItem('zemljopis_riznica',JSON.stringify(placeno.riznica));
r.init();
r.opremiPredmet('efekti','ef_nista');
assert.equal(r.vratiOpremljeniEfekatId(),'ef_nista');
r.opremiPredmet('efekti',id);
r.init();
assert.equal(r.vratiOpremljeniEfekatId(),id);
assert.equal(r.dukati,200);
assert.equal(mongoose.connection.readyState,0);
assert.equal(server.listening,false);
console.log('Riznica OK');
