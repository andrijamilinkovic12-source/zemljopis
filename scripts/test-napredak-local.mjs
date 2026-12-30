import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { runInNewContext } from 'node:vm';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config = () => ({});

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI = 'mongodb://127.0.0.1/synthetic';
process.env.KVARTALNI_TEST_CIKLUS = '2026-Q4';
const { duelTestApi: { io, onlineIgraci } } = (await import('../server.js')).default;
assert.equal(mongoose.connection.readyState, 0);
const socket = Object.assign(new EventEmitter(), { id: 's', data: {} });
for (const init of io.of('/').listeners('connection')) init(socket);
const Igrac = mongoose.model('Igrac');
const profil = { _id: 'p', playerId: 'p', dukati: 500, cloudRevizija: 4,
    lokalnaMigracijaZavrsena: true, cloudNapredak: { trofeji: [{ id: 'raniji', napredak: 3 }] } };
onlineIgraci.s = { bazaId: 'p', playerId: 'p' };
Igrac.findById = async () => structuredClone(profil);
Igrac.findOneAndUpdate = async (filter, update) => {
    if (filter.cloudRevizija !== profil.cloudRevizija) return null;
    Object.assign(profil, structuredClone(update.$set));
    profil.cloudRevizija += update.$inc.cloudRevizija;
    if (update.$push) (profil.cloudPotvrde ||= []).push(...update.$push.cloudPotvrde.$each);
    return structuredClone(profil);
};
async function sacuvaj(paket) {
    let odgovor;
    await socket.listeners('sacuvajCloudNapredak')[0](paket, r => odgovor = r);
    return odgovor;
}
const prijava = () => ({ playerId: 'p', sinhronizacija: { imaPodatke: true,
    revizija: profil.cloudRevizija, napredak: structuredClone(profil.cloudNapredak) } });
const skladiste = new Map();
const localStorage = {
    getItem: k => skladiste.get(k) ?? null, setItem: (k,v) => skladiste.set(k,String(v)),
    removeItem: k => skladiste.delete(k)
};
const ucitaj = ime => readFileSync(new URL('../www/' + ime + '.js', import.meta.url), 'utf8');
function uredjaj(memorija = localStorage) {
    const paketi = [];
    const veza = { connected: false, timeout() { return this; },
        emit(ime, paket, potvrdi) { paketi.push({ ime, paket, potvrdi }); } };
    const postavke = { playerId: 'p', tema: 'drzava', pismo: 'latinica' };
    const kontekst = { localStorage:memorija, UIManager: { prikaziObavestenje() {} }, Game: { socket: veza }, setTimeout() {}, clearTimeout() {},
        PodesavanjaManager: { postavke, avatari: [{id:'atlas'},{id:'luna'},{id:'tara'}],
            azurirajAvatarPreview() {}, azurirajProfilOpcije() {}, snimiULokalnuMemoriju() {}, primeniPostavkeGlobalno() {}, ucitajNivoeZvuka() {} },
        document: { addEventListener() {}, querySelector() { return null; }, getElementById() { return null; } } };
    const [sync, put] = runInNewContext(ucitaj('ekspedicije') + '\n' + ucitaj('sinhronizacija') + '\n' + ucitaj('kvartalninivo') +
        '\n;[SinhronizacijaManager,KvartalniNivoManager]', kontekst);
    put.azurirajBedzUMeniju = () => {};
    sync.obradiProfil(prijava());
    return { sync, put, veza, paketi, postavke };
}

// Restart pre slanja, sukob revizija i novija promena tokom slanja.
let u = uredjaj();
localStorage.setItem('zemljopis_trofeji', JSON.stringify([{ id: 'raniji', napredak: 7 }]));
u.postavke.tema = 'grad';
u.sync.zakaziSlanje();
u = uredjaj();
assert.equal(JSON.parse(localStorage.getItem('zemljopis_trofeji'))[0].napredak, 7);
assert.equal(u.postavke.tema, 'grad');
u.veza.connected = true;
u.sync.obradiProfil(prijava());
let zahtev = u.paketi.shift();
profil.cloudRevizija++;
profil.dukati += 100;
profil.cloudNapredak.podesavanja = { pismo: 'cirilica' };
const sukob = await sacuvaj(zahtev.paket);
assert.equal(sukob.kod, 'SUKOB_REVIZIJE');
zahtev.potvrdi(null, sukob);
assert.equal(u.postavke.pismo, 'latinica');
assert.equal(u.postavke.tema, 'grad');
u.sync.posaljiOdmah();
zahtev = u.paketi.shift();
u.postavke.tema = 'zivotinja';
u.sync.zakaziSlanje();
zahtev.potvrdi(null, await sacuvaj(zahtev.paket));
assert.equal(u.postavke.tema, 'zivotinja');
assert.equal(profil.cloudNapredak.trofeji[0].napredak, 7);
u.sync.posaljiOdmah();
zahtev = u.paketi.shift();
zahtev.potvrdi(new Error('prekid'));
u = uredjaj();
u.veza.connected = true;
u.sync.obradiProfil(prijava());
zahtev = u.paketi.shift();
zahtev.potvrdi(null, await sacuvaj(zahtev.paket));
assert.equal(profil.cloudNapredak.podesavanja.tema, 'zivotinja');
assert.equal(localStorage.getItem(u.sync.kljucReda()), null);

// Upis uspeo, odgovor izgubljen. Izmena drugog uređaja mora opstati.
u.postavke.tema = 'grad';
u.sync.sinhronizujOdmah();
zahtev = u.paketi.shift();
assert.equal((await sacuvaj(zahtev.paket)).uspeh, true);
zahtev.potvrdi(new Error('izgubljena potvrda'));
assert.ok(localStorage.getItem(u.sync.kljucReda()));
profil.cloudNapredak.podesavanja.tema = 'zivotinja';
profil.cloudRevizija++;
u = uredjaj();
u.veza.connected = true;
u.sync.obradiProfil(prijava());
const ponovljeni = u.paketi.shift();
assert.equal(ponovljeni.paket.id, zahtev.paket.id);
const potvrda = await sacuvaj(ponovljeni.paket);
assert.equal(potvrda.duplikat, true);
ponovljeni.potvrdi(null, potvrda);
assert.equal(u.postavke.tema, 'zivotinja');
assert.equal(localStorage.getItem(u.sync.kljucReda()), null);
await sacuvaj({ revizija: profil.cloudRevizija, napredak: { riznica: { dukati: 500 } } });
assert.equal(profil.dukati, 600);

// Stara oznaka nikada nije zahtev za kupovinu.
const paket = { revizija: profil.cloudRevizija, id: 'kupovina', napredak: {
    riznica: { dukati: 500, podaci: { efekti: [{ id: 'ef_konfete', cena: 1, kupljeno: true }] } },
    trofeji: [{ id: 'r1', preuzeto: true, nagrada: 9999 }] } };
assert.equal((await sacuvaj(paket)).uspeh, true);
assert.equal(profil.dukati, 600);
assert.equal(profil.cloudNapredak.riznica.podaci.efekti.find(a=>a.id==='ef_konfete').kupljeno, false);
paket.napredak.operacije = [{kat:'efekti',id:'ef_konfete'},{kat:'trofeji',id:'r1'}];
paket.id = 'izricita-kupovina';
paket.revizija = profil.cloudRevizija;
assert.equal((await sacuvaj(paket)).uspeh, true);
assert.equal(profil.dukati, 600 - 300 + 25);
assert.equal((await sacuvaj(paket)).duplikat, true);
assert.equal((await sacuvaj({ ...paket, id: 'opet', revizija: profil.cloudRevizija })).uspeh, true);
assert.equal(profil.dukati, 325);
const revizija = profil.cloudRevizija;
const paralelno = await Promise.all([1,2].map(i => sacuvaj({ revizija, id: 'n' + i,
    napredak: { riznica: { dukati: 500 } } })));
assert.equal(paralelno.filter(r => r.uspeh).length, 1);
assert.equal(profil.dukati, 325);

// 151 događaj, prekid, ponovno učitavanje i potvrda svih događaja redom.
u.veza.connected = false;
const preReda = u.put.statistika.sezonskiPojmovi;
for (let i = 1; i <= 151; i++) u.put.dodajPojmove(1, 'r' + i);
assert.equal(u.put.statistika.sezonskiPojmovi,preReda);
u = uredjaj();
assert.equal(u.put.dogadjajiNaCekanju.length, 151);
u.veza.connected = true;
u.sync.obradiProfil(prijava());
u.paketi.shift().potvrdi(new Error('nema potvrde'));
u.sync.obradiProfil(prijava());
for (let i = 1; i <= 151; i++) {
    const { ime, paket, potvrdi } = u.paketi.shift();
    assert.equal(ime, 'dodajPojmove');
    assert.equal(paket.dogadjajId, 'r' + i);
    potvrdi(null, { uspeh: true, duplikat: i === 1,
        statistika: { sezonskiPojmovi: i, svaVremenaPojmovi: i } });
}
assert.equal(uredjaj().put.dogadjajiNaCekanju.length, 0);
// Nove operacije čitaju cenu i nagradu iz serverskog kataloga.
profil.cloudNapredak={};
profil.dukati=500;
const nova={id:'nalog-kupovine',revizija:profil.cloudRevizija,napredak:{operacije:[
    {kat:'efekti',id:'ef_konfete'},{kat:'trofeji',id:'r1'},{kat:'teme',id:'tema_grad'}
]}};
assert.ok((await sacuvaj(nova)).uspeh);
assert.equal(profil.dukati,225);
assert.ok(profil.cloudNapredak.riznica.podaci.efekti.find(x=>x.id==='ef_konfete').opremljeno);
assert.ok(!profil.cloudNapredak.riznica.podaci.teme.find(x=>x.id==='tema_grad').kupljeno);
assert.ok((await sacuvaj(nova)).duplikat);
assert.equal(profil.dukati,225);
// Avatar čeka potvrdu. Novi izbor tokom slanja, prekid, restart i sukob.
u = uredjaj();
u.postavke.avatar = profil.avatar = 'atlas';
u.sync.zatraziAvatar('luna');
assert.equal(u.postavke.avatar, 'atlas');
u.veza.connected = true;
u.sync.posaljiOdmah();
const prviAvatar = u.paketi.shift();
u.sync.zatraziAvatar('tara');
assert.ok((await sacuvaj(prviAvatar.paket)).uspeh);
prviAvatar.potvrdi(new Error('prekid'));
u = uredjaj();
u.veza.connected = true;
u.sync.posaljiOdmah();
const opet = u.paketi.shift();
assert.equal(opet.paket.id, prviAvatar.paket.id);
const odgovorAvatar = await sacuvaj(opet.paket);
assert.ok(odgovorAvatar.duplikat);
opet.potvrdi(null, odgovorAvatar);
assert.equal(u.postavke.avatar, 'luna');
profil.cloudRevizija++;
u.sync.posaljiOdmah();
const sukobAvatar = u.paketi.shift();
const odbijeno = await sacuvaj(sukobAvatar.paket);
assert.equal(odbijeno.kod, 'SUKOB_REVIZIJE');
sukobAvatar.potvrdi(null, odbijeno);
u.sync.posaljiOdmah();
const poslednjiAvatar = u.paketi.shift();
poslednjiAvatar.potvrdi(null, await sacuvaj(poslednjiAvatar.paket));
assert.equal(profil.avatar, 'tara');
assert.equal(onlineIgraci.s.avatar, 'tara');
assert.equal(u.postavke.avatar, 'tara');
assert.equal(localStorage.getItem(u.sync.kljucReda()), null);
await sacuvaj({ revizija: profil.cloudRevizija, napredak: {avatar:'?', podesavanja:{
    pismo:'cirilica', nivoMuzike:3, haptika:false, tema:'planina'
}}});
assert.equal(profil.avatar,'tara');
assert.deepEqual(profil.cloudNapredak.podesavanja,{tema:'drzava'});
profil.lokalnaMigracijaZavrsena=false;
profil.sezonskiCiklus='2026-Q4'; profil.sezonskiPojmovi=10; profil.svaVremenaPojmovi=25;
const stariPut={ciklus:'2026-Q4',sezonskiPojmovi:12001,svaVremenaPojmovi:15000};
assert.ok((await sacuvaj({revizija:profil.cloudRevizija,napredak:{kvartal:stariPut}})).uspeh);
assert.deepEqual(profil.putZaProveru,stariPut);
assert.equal(profil.sezonskiPojmovi,10);
assert.equal(profil.svaVremenaPojmovi,25);
assert.equal(profil.trofejiPuta,undefined);
// Dva uređaja istog naloga. Stari izbor ne sme poništiti noviji, a napredak ostaje u redu.
const odvojenaMemorija=()=>{
    const m=new Map();
    return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
};
profil.avatar='atlas';
const prviTelefon=odvojenaMemorija(), drugiTelefon=odvojenaMemorija();
const pre=uredjaj(prviTelefon), posle=uredjaj(drugiTelefon);
pre.sync.zatraziAvatar('luna');
prviTelefon.setItem('zemljopis_trofeji',JSON.stringify([{id:'raniji',napredak:19}]));
pre.sync.evidentiraj();
posle.sync.zatraziAvatar('tara');
posle.veza.connected=true;
posle.sync.posaljiOdmah();
const promena=posle.paketi.shift();
promena.potvrdi(null,await sacuvaj(promena.paket));
pre.veza.connected=true;
pre.sync.posaljiOdmah();
const stariIzbor=pre.paketi.shift();
const konflikt=await sacuvaj(stariIzbor.paket);
assert.equal(konflikt.kod,'SUKOB_REVIZIJE');
stariIzbor.potvrdi(null,konflikt);
pre.sync.posaljiOdmah();
const ponovo=pre.paketi.shift();
assert.equal(ponovo.paket.napredak.avatar,undefined);
assert.equal(ponovo.paket.napredak.trofeji[0].napredak,19);
ponovo.potvrdi(null,await sacuvaj(ponovo.paket));
assert.equal(profil.avatar,'tara');
assert.equal(pre.postavke.avatar,'tara');
console.log('OK: oporavak, sukob, potvrde, kupovina, nagrada, red Puta.');
