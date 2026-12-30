import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.NODE_ENV = 'test';
const trening = !process.argv.includes('--produkcija');
process.env.DNEVNI_TEST_PONAVLJANJE = String(trening);
process.env.KVARTALNI_TEST_CIKLUS = '2026-Q4';
process.env.MONGO_URI = 'mongodb://127.0.0.1/zemljopis-test';
const require = createRequire(import.meta.url);
const { dnevniTestApi: dnevni, duelTestApi: { io, onlineIgraci } } = require('../server.js');
const mongoose = require('mongoose');
const Igrac = mongoose.model('Igrac');
const socket = new EventEmitter();
socket.id = 'test-dnevni';
socket.data = {};
for (const povezi of io.of('/').listeners('connection')) povezi(socket);

const pozovi = async (dogadjaj, podaci = {}) => {
    const [obradi] = socket.listeners('dnevniIzazov' + dogadjaj);
    let rezultat;
    await obradi(podaci, r => { rezultat = r; });
    assert.ok(rezultat, dogadjaj);
    return rezultat;
};

// Pravi Socket.IO obrađivači, sa profilom samo u memoriji.
let profil;
const reset = () => {
    profil = { _id: 'test', dukati: 500, sezonskiCiklus: '2026-Q4', sezonskiPojmovi: 0, svaVremenaPojmovi: 0 };
};
reset();
mongoose.model('LigaStanje').findOne = async () => ({ aktivniCiklus: '2026-Q4' });
Igrac.updateMany = Igrac.updateOne = async () => ({ modifiedCount: 1 });
Igrac.findById = async () => ({
    ...structuredClone(profil), markModified() {}, isModified() { return false; },
    async save() { Object.assign(profil, { dnevniIzazov: this.dnevniIzazov, cloudNapredak: this.cloudNapredak }); }
});
Igrac.findOneAndUpdate = async (filter, update) => {
    for (const [put, uslov] of Object.entries(filter)) {
        const v = put.split('.').reduce((obj, k) => obj?.[k], profil);
        if (uslov && typeof uslov === 'object' && '$ne' in uslov) {
            if (Array.isArray(v) ? v.includes(uslov.$ne) : v === uslov.$ne) return null;
        } else if (uslov !== v && !(uslov === null && v === undefined)) return null;
    }
    for (const [k,v] of Object.entries(update.$set || {})) {
        if (!k.startsWith('dnevneNagrade.')) { profil[k]=v; continue; }
        const [,dan,polje]=k.split('.');
        profil.dnevneNagrade ||= {};
        if (polje) profil.dnevneNagrade[dan][polje]=v;
        else profil.dnevneNagrade[dan]=v;
    }
    for (const [k, n] of Object.entries(update.$inc || {})) profil[k] = (profil[k] || 0) + n;
    for (const [k, niz] of Object.entries(update.$push || {})) (profil[k] ||= []).push(...niz.$each);
    return structuredClone(profil);
};
assert.equal((await pozovi('Pokreni')).kod, 'PROFIL_NIJE_PRIJAVLJEN');
onlineIgraci[socket.id] = { bazaId: profil._id, playerId: 'test' };
assert.equal((await pozovi('Zavrsi', {datumId: dnevni.datumIdBeograd(new Date())})).kod, 'DNEVNI_NIJE_POKRENUT');
for (const [env, ok] of [[{},false],[{NODE_ENV:'development'},false],
    [{NODE_ENV:'production',DNEVNI_TEST_PONAVLJANJE:'true',ZEMLJOPIS_TEST_MODE:'true'},false],
    [{NODE_ENV:'development',DNEVNI_TEST_PONAVLJANJE:'true'},true]])
    assert.equal(dnevni.dozvoliDnevniTrening(env),ok);
assert.equal((await pozovi('Pokreni',{trening:true})).uspeh,false);
const [start, paralelni] = await Promise.all([pozovi('Pokreni'),pozovi('Pokreni')]);
assert.equal(paralelni.nastavak,true);
assert.equal(paralelni.pocetakIgreAt,start.pocetakIgreAt);
assert.equal(paralelni.rokAt,start.rokAt);
assert.equal(start.zadaci.length, 7);
assert.equal(start.rokAt - start.pocetakIgreAt, 60000);
const nastavak = await pozovi('Pokreni');
assert.equal(nastavak.nastavak, true);
assert.equal(nastavak.rokAt, start.rokAt);
assert.deepEqual(nastavak.zadaci, start.zadaci);
const { datumId, zadaci } = start;
assert.equal((await pozovi('Zavrsi', {datumId})).kod, 'DNEVNI_UVOD');
assert.equal((await pozovi('Zavrsi', {datumId: '2020-01-01'})).kod, 'DNEVNI_DATUM_NEVAZECI');
const resenja = dnevni.napraviIstekliDnevniRezultat({zadaci}).provera;
const odgovori = {};
zadaci.forEach((z,i) => {
    const r = resenja[i];
    odgovori[z.kljuc] = r.primeri || r.stavke?.map(s => s.resenje) ||
        (r.cilj ? [r.cilj.x, r.cilj.y].join(',') : r.resenje);
});
const pokreniSat = () => {
    profil.dnevniIzazov.pocetakIgreAt = Date.now() - 15000;
    profil.dnevniIzazov.rokAt = profil.dnevniIzazov.pocetakIgreAt + 60000;
};
pokreniSat();
const potvrdi = (brojPotvrda, unos = odgovori, stanje = profil.dnevniIzazov) => pozovi('Potvrdi', {
    datumId, pocetakIgreAt: stanje.pocetakIgreAt, treningId: stanje.treningId, brojPotvrda, odgovori: unos
});
const prvobitniRok = profil.dnevniIzazov.rokAt;
for (let i = 1; i <= 6; i++) {
    const [a, b] = await Promise.all([potvrdi(i), potvrdi(i)]);
    assert.equal(a.rokAt, prvobitniRok + i * 3000);
    assert.equal(b.rokAt, a.rokAt);
    assert.equal((await potvrdi(i, {})).rokAt, a.rokAt);
}
assert.equal((await potvrdi(7)).uspeh, false);
const nastavljeno = await pozovi('Pokreni');
assert.equal(nastavljeno.brojPotvrda, 6);
assert.equal(nastavljeno.trajanjeMs, 78000);
assert.equal(nastavljeno.rokAt, prvobitniRok + 18000);
assert.equal(Object.keys(nastavljeno.potvrdjeniOdgovori).length, 6);
// Simuliraj neuspeh zajedničkog upisa. Ne sme ostati delimična nagrada.
const upis = Igrac.findOneAndUpdate;
let pokusaji = 0;
Igrac.findOneAndUpdate = async (filter, update) => {
    pokusaji++;
    assert.equal(update.$inc.dukati, 300);
    assert.equal(update.$inc.sezonskiPojmovi, 7);
    assert.equal(update.$inc.svaVremenaPojmovi, 7);
    assert.equal(update.$inc.cloudRevizija, 1);
    if (pokusaji === 1) return null;
    assert.equal(profil.dukati, 500);
    assert.equal(profil.sezonskiPojmovi, 0);
    assert.equal(profil.dnevniIzazov.status, 'u_toku');
    return upis(filter, update);
};
const kraj = await pozovi('Zavrsi', {datumId, odgovori});
assert.equal(pokusaji, 2);
assert.equal(profil.cloudRevizija, 1);
Igrac.findOneAndUpdate = upis;
assert.equal(kraj.bonusMs, 18000);
assert.equal((await potvrdi(1)).uspeh, false);
assert.equal(kraj.rezultat.tacniPojmovi, 7);
assert.equal(kraj.rezultat.osnovnaNagrada, 245);
assert.equal(kraj.rezultat.bonusPerfektno, 55);
assert.equal(kraj.rezultat.osvojenoDukata, 300);
assert.equal(profil.sezonskiPojmovi, 7);
const saldo = profil.dukati;
const ponovo = await pozovi('Zavrsi', {datumId, odgovori});
assert.equal(ponovo.duplikat, true);
assert.equal(ponovo.dukati, saldo);
assert.equal(ponovo.kvartal.sezonskiPojmovi, 7);
const ponovoOtvoren = await pozovi('Pokreni', { kljucPokusaja: datumId + ':' + profil.dnevniIzazov.pocetakIgreAt });
assert.equal(ponovoOtvoren.rezultat.osvojenoDukata, 300);
assert.equal(ponovoOtvoren.duplikat, true);
assert.equal(kraj.ponavljanjeDozvoljeno, trening);
const vezbaj = () => pozovi('Pokreni',{trening:true,datumTreninga:datumId});
assert.deepEqual((await pozovi('Pokreni')).rezultat,kraj.rezultat);
if (!trening) assert.equal((await vezbaj()).kod,'DNEVNI_TRENING_NEVAZECI');
for (const nagradaDodeljena of [undefined, false, 'true']) {
    assert.equal((await pozovi('DuplirajNagradu', {datumId, nagradaDodeljena})).uspeh, false);
    assert.equal(profil.dukati, saldo);
}
assert.equal((await pozovi('DuplirajNagradu', {datumId, nagradaDodeljena: true, potvrda: {id:'test-dnevni',test:true}})).dukati, saldo + 300);
assert.equal((await pozovi('DuplirajNagradu', {datumId})).duplikat, true);
assert.equal(profil.dukati, saldo + 300);
assert.equal(profil.cloudRevizija, 2);
const sacuvajStariSaldo = async revizija => {
    let rezultat;
    await socket.listeners('sacuvajCloudNapredak')[0]({
        revizija, napredak: { riznica: { dukati: 500 } }
    }, r => rezultat = r);
    return rezultat;
};
assert.equal((await sacuvajStariSaldo(1)).kod, 'SUKOB_REVIZIJE');
assert.equal((await sacuvajStariSaldo(2)).uspeh, true);
assert.equal(profil.dukati, saldo + 300);
assert.equal(profil.sezonskiPojmovi, 7);
if (trening) {
    const prethodno = structuredClone(profil);
    let stariId;
    for (let i = 0; i < 10; i++) {
        const ponavljanje = await vezbaj();
        const { treningId, zadaci } = ponavljanje;
        assert.ok(treningId && treningId !== stariId);
        assert.equal(zadaci.length, 7);
        assert.equal(ponavljanje.rokAt - ponavljanje.pocetakIgreAt, 60000);
        assert.ok(zadaci.every(z => !start.zadaci.some(p => p.sifra === z.sifra)));
        assert.equal((await vezbaj()).treningId, treningId);
        assert.equal((await pozovi('Pokreni')).rezultat.x2Preuzet,true);
        const sutra = dnevni.napraviDnevneZadatke(dnevni.pomeriDatumId(datumId,1));
        assert.ok(zadaci.every(z => !sutra.some(p => p.sifra === z.sifra)));
        if (stariId) assert.equal((await pozovi('Zavrsi', {datumId, treningId: stariId})).uspeh, false);
        stariId = treningId;
        profil.dnevniTrening.pocetakIgreAt = Date.now() - 10000;
        if (i === 0) {
            profil.dnevniTrening.rokAt = Date.now() - 10;
            assert.equal((await pozovi('Pokreni', { kljucPokusaja: treningId })).rezultat.x2Preuzet,true);
            assert.equal((await pozovi('Pokreni', { trening:true, datumTreninga:datumId, kljucPokusaja: treningId })).samoPredaja, true);
            profil.dnevniTrening.rokAt = Date.now() - 11000;
            const istekao = await pozovi('Pokreni', { trening:true, datumTreninga:datumId, kljucPokusaja: treningId });
            assert.equal(istekao.rezultat.trening, true);
            assert.equal(istekao.rezultat.osvojenoDukata, 0);
            continue;
        }
        const resenja = dnevni.napraviIstekliDnevniRezultat({zadaci}).provera;
        const odgovori = {};
        zadaci.forEach((z, j) => {
            const r = resenja[j];
            odgovori[z.kljuc] = r.primeri || r.stavke?.map(s => s.resenje) ||
                (r.cilj ? [r.cilj.x, r.cilj.y].join(',') : r.resenje);
        });
        const podaci = {datumId, treningId, odgovori};
        assert.equal((await potvrdi(1, odgovori, profil.dnevniTrening)).bonusMs, 3000);
        const rezultat = (await pozovi('Zavrsi', podaci)).rezultat;
        assert.equal(rezultat.trening, true);
        assert.equal(rezultat.tacniPojmovi, 7);
        assert.equal(rezultat.osvojenoDukata, 0);
        assert.ok((await pozovi('Zavrsi', podaci)).duplikat);
        const { dnevniTrening, ...stanje } = profil;
        assert.deepEqual(stanje, prethodno);
    }
}
reset();
await pozovi('Pokreni');
pokreniSat();
const grupe = zadaci.filter(z => z.trazeno || Array.isArray(z.levo));
profil.dnevniIzazov.zadaci = [...grupe, ...zadaci.filter(z => !grupe.includes(z))];
assert.equal((await potvrdi(2, {
    kviz_brzopotezne: odgovori.kviz_brzopotezne.slice(0, 2),
    kviz_spojnice: odgovori.kviz_spojnice.slice(0, 5)
})).bonusMs, 0);
assert.equal((await potvrdi(3, {})).bonusMs, 0);
assert.equal((await potvrdi(4)).bonusMs, 3000);
const zakljucano = await pozovi('Zavrsi', {datumId, odgovori});
assert.equal(zakljucano.rezultat.tacniPojmovi, 4);
reset();
await pozovi('Pokreni');
pokreniSat();
profil.dnevniIzazov.rokAt = Date.now() - 1;
assert.equal((await potvrdi(1)).kod, 'DNEVNI_ISTEKAO');
reset();
await pozovi('Pokreni');
pokreniSat();
const deo = await pozovi('Zavrsi', {datumId, odgovori: {
    kviz_brzopotezne: odgovori.kviz_brzopotezne.slice(0,2),
    kviz_spojnice: odgovori.kviz_spojnice.slice(0,3)
}});
assert.equal(deo.rezultat.osnovnaNagrada, 41);
assert.equal(deo.rezultat.bonusPerfektno, 0);
assert.equal(deo.rezultat.tacniPojmovi, 0);
assert.equal(profil.dnevniNiz, undefined);
assert.equal(profil.sezonskiPojmovi, 0);
reset();
await pozovi('Pokreni');
pokreniSat();
profil.dnevniIzazov.rokAt = Date.now() - 12000;
const kasno = await pozovi('Zavrsi', {datumId, odgovori});
assert.equal(kasno.rezultat.razlog, 'isteklo_vreme');
assert.equal(kasno.rezultat.osvojenoDukata, 0);
assert.equal((await pozovi('DuplirajNagradu', {datumId})).kod, 'NEMA_NAGRADE_ZA_X2');
reset();
await pozovi('Pokreni');
pokreniSat();
await potvrdi(6);
profil.dnevniIzazov.rokAt = Date.now() - 9000;
assert.equal((await pozovi('Pokreni')).samoPredaja, true);
assert.equal((await pozovi('Zavrsi', { datumId, odgovori })).rezultat.osvojenoDukata, 300);

for (const dogadjaj of ['Zavrsi', 'Pokreni', 'Stanje']) {
    reset();
    await pozovi('Pokreni');
    pokreniSat();
    await potvrdi(6);
    profil.dnevniIzazov.rokAt = Date.now() - 11000;
    const oporavak = await pozovi(dogadjaj, { datumId, odgovori });
    assert.equal(oporavak.rezultat.tacniPojmovi, 6);
    assert.equal(oporavak.rezultat.osvojenoDukata, 210);
    assert.equal(oporavak.rezultat.razlog, 'isteklo_vreme');
    assert.equal((await pozovi('Zavrsi', {datumId, odgovori})).duplikat, true);
    assert.equal(profil.dukati, 710);
    assert.equal(profil.sezonskiPojmovi, 6);
    assert.equal(profil.dnevniNiz.brojDana, 1);
    assert.equal(Boolean((await vezbaj()).treningId), trening);
}
// Pravi klijentski tajmer i potvrde, bez mreže i bez čekanja 60 sekundi.
reset();
await pozovi('Pokreni');
pokreniSat();
const klaseTajmera = new Set();
const elementi = {
    'dnevni-tajmer': { classList: { toggle(ime, prikazi) {
        if (prikazi) klaseTajmera.add(ime);
        else klaseTajmera.delete(ime);
    } } },
    'dnevni-bonus-vreme': {},
    'dnevni-potvrdi-unos': { setAttribute() {} }
};
let sesija;
const igra = runInNewContext(readFileSync(new URL('../www/termini.js', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../www/managers.js', import.meta.url), 'utf8')
    + '\n' + readFileSync(new URL('../www/dnevniizazov.js', import.meta.url), 'utf8')
    + '\nDnevniIzazovManager', {
    document: {
        addEventListener() {}, getElementById: id => elementi[id], querySelector: () => null,
        body: { classList: { contains: () => false } }
    },
    KeyboardManager: { hideKeyboard() {} },
    sessionStorage: { setItem(k, v) { sesija = v; }, getItem: () => sesija },
    clearTimeout() {}, setTimeout() {}
});
let cas = profil.dnevniIzazov.pocetakIgreAt;
let krajIgre = 0;
Object.assign(igra, {
    dnevniPodaci: await pozovi('Pokreni'), pocetakIgreAt: cas, rokAt: cas + 60000,
    izazovUToku: true, sadaServer: () => cas, prikaziPitanje() {},
    zavrsiIzazov: () => { krajIgre++; },
    pozoviServer: (naziv, podaci) => pozovi(naziv.slice('dnevniIzazov'.length), podaci)
});
igra.prikaziZadatke();
assert.equal(elementi['dnevni-tajmer'].textContent, '01:00');
assert.equal(klaseTajmera.size, 0);
for (let i = 0; i < 6; i++) {
    const kljuc = zadaci[i].kljuc;
    igra.odgovori[kljuc] = odgovori[kljuc];
    igra.potvrdiUnos(false);
    assert.equal(igra.indeks, i + 1);
    await igra.potvrdaUToku;
    assert.equal(elementi['dnevni-bonus-vreme'].textContent, '+3 s');
    if (i === 0) {
        assert.equal(elementi['dnevni-tajmer'].textContent, '01:03');
        igra.dnevniPodaci = await pozovi('Pokreni');
        igra.prikaziZadatke();
        assert.equal(igra.indeks, 1);
    }
}
assert.equal(elementi['dnevni-tajmer'].textContent, '01:18');
cas += 60000;
igra.proveriIstekVremena();
assert.equal(krajIgre, 0);
assert.equal(igra.preostaloSekundi(), 18);
igra.potvrdiUnos(false);
assert.equal(krajIgre, 1);
assert.equal(igra.potvrdaUToku, null);
const pre = JSON.stringify(igra.odgovori);
igra.potvrdaUToku = Promise.resolve();
cas = igra.rokAt;
igra.sacuvajUnos('zakasnelo');
assert.equal(JSON.stringify(igra.odgovori), pre);
assert.equal(krajIgre, 1);
igra.potvrdaUToku = null;
igra.proveriIstekVremena();
assert.equal(krajIgre, 2);
assert.match(igra.napraviRezultatPoruku(deo.rezultat), /Delimični pogoci/);
const stariDan='2020-02-01';
profil.dnevneNagrade={ [stariDan]: { iznos:60,preuzeto:false } };
const preX2=profil.dukati;
const sadasnji=structuredClone(profil.dnevniIzazov);
const ponoviX2=()=>pozovi('DuplirajNagradu',{datumId:stariDan,nagradaDodeljena:true,
    potvrda:{id:'naknadno-test',test:true}});
const kasne=await Promise.all([ponoviX2(),ponoviX2()]);
assert.ok(kasne.every(o=>o.prethodniDan && o.rezultat.x2BonusDukata===60 && o.datumId===stariDan));
assert.equal(kasne.filter(o=>o.duplikat).length,1);
assert.equal(profil.dukati,preX2+60);
assert.equal((await ponoviX2()).duplikat,true);
assert.deepEqual(profil.dnevniIzazov,sadasnji);
reset();
await pozovi('Pokreni');
pokreniSat();
profil.dnevniNiz={poslednjiDatum:dnevni.pomeriDatumId(datumId,-1),brojDana:13};
const savrsen=await pozovi('Zavrsi',{datumId,odgovori});
assert.equal(savrsen.rezultat.osvojenoDukata,450);
assert.match(igra.napraviRezultatPoruku(savrsen.rezultat),/15\. dan \(\+30\)/);
const zahtev={datumId,nagradaDodeljena:true,potvrda:{id:'test-niz-14',test:true}};
assert.equal((await pozovi('DuplirajNagradu',{...zahtev,playerId:'drugi'})).uspeh,false);
assert.equal((await pozovi('DuplirajNagradu',{...zahtev,treningId:'test'})).trajno,true);
assert.equal((await pozovi('DuplirajNagradu',{...zahtev,potvrda:null})).trajno,true);
const dupla=await Promise.all([pozovi('DuplirajNagradu',zahtev),pozovi('DuplirajNagradu',zahtev)]);
assert.ok(dupla.every(o=>o.rezultat.ukupnoDukata===900 && o.dukati===1400));
assert.equal(dupla.filter(o=>o.duplikat).length,1);
assert.equal(profil.sezonskiPojmovi,7);
profil.dnevniIzazov.rezultat.x2Preuzet=false;
assert.equal((await pozovi('Pokreni')).rezultat.x2Preuzet,true);
profil.dnevneNagrade[datumId].preuzeto=false;
assert.equal((await pozovi('DuplirajNagradu',zahtev)).duplikat,true);
assert.equal(profil.dnevneNagrade[datumId].preuzeto,true);
assert.equal(profil.dukati,1400);
reset();
await pozovi('Pokreni');
pokreniSat();
profil.dnevniNiz={poslednjiDatum:dnevni.pomeriDatumId(datumId,-1),brojDana:6};
const prekid=await pozovi('Zavrsi',{datumId,odgovori:{}});
assert.equal(prekid.rezultat.prekinutNiz,true);
assert.equal(prekid.rezultat.dnevniNiz,0);
assert.match(igra.napraviRezultatPoruku(prekid.rezultat),/prekinut/);
reset();
await pozovi('Pokreni');
pokreniSat();
profil.dnevniIzazov.kvartalPuta='2026-Q3';
profil.sezonskiPojmovi=11999;
const stariPut=await pozovi('Zavrsi',{datumId,odgovori});
assert.equal(stariPut.rezultat.samoUkupno,true);
assert.equal(profil.sezonskiPojmovi,11999);
assert.equal(profil.svaVremenaPojmovi,7);
assert.equal(profil.dukati,800);
assert.equal(stariPut.kvartal.trofejiPuta.length,0);
assert.ok((await pozovi('Zavrsi',{datumId,odgovori})).duplikat);
assert.equal(profil.svaVremenaPojmovi,7);
reset();
await pozovi('Pokreni');
pokreniSat();
profil.sezonskiPojmovi=11999;
const antarktik=await pozovi('Zavrsi',{datumId,odgovori});
assert.equal(antarktik.kvartal.noviTrofejPuta,'2026-Q4');
assert.equal(profil.dukati,1350);
assert.equal((await pozovi('Zavrsi',{datumId,odgovori})).kvartal.noviTrofejPuta,undefined);
console.log(trening ? 'Neograničen trening radi.' : 'Dozvoljen je jedan dnevni pokušaj.');
console.log('Dnevni izazov: početak, nastavak, put, nagrade, ponovljena predaja, 2× i istek rade.');
