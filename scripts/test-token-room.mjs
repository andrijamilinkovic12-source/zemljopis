import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import izoluj from './izolacija-57.cjs';
import mongoose from "mongoose";

import { okruzenje, klijent, gost, prijavi, cekaj } from './integracije-pomoc.mjs';
const izolacija = izoluj();
const lab = okruzenje(izolacija, mongoose, async () => { await izolacija.povezi(mongoose); });

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = String(3900 + Math.floor(Math.random() * 300));
const url = `http://127.0.0.1:${port}`;
const oznaka = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const imena = [`TokenA${oznaka}`, `TokenB${oznaka}`];
let serverProces;
let a;
let b;

const proveri = (uslov, poruka) => {
    if (!uslov) throw new Error(poruka);
};

function povezi(io) {
    return new Promise((resolve, reject) => {
        const socket = io(url, { transports: ["websocket"], timeout: 12000, forceNew: true });
        const tajmer = setTimeout(() => reject(new Error("Socket se nije povezao.")), 15000);
        socket.on("connect", () => {
            clearTimeout(tajmer);
            resolve(socket);
        });
        socket.on("connect_error", reject);
    });
}

function ack(socket, dogadjaj, podaci) {
    return new Promise((resolve, reject) => {
        const zavrsi = (greska, odgovor) => greska ? reject(greska) : resolve(odgovor);
        if (typeof podaci === 'undefined') socket.timeout(12000).emit(dogadjaj, zavrsi);
        else socket.timeout(12000).emit(dogadjaj, podaci, zavrsi);
    });
}

function cekajDogadjaj(socket, dogadjaj) {
    return new Promise((resolve, reject) => {
        const tajmer = setTimeout(() => reject(new Error(`Nije stigao događaj ${dogadjaj}.`)), 15000);
        socket.once(dogadjaj, podaci => {
            clearTimeout(tajmer);
            resolve(podaci);
        });
    });
}

try {
    await lab.pocni();
    const pokreni = () => spawn(process.execPath, ["server.js"], {
        cwd: rootDir,
        env: { ...izolacija.env, PORT: port },
        stdio: ['ignore','ignore','ignore','ipc'], windowsHide: true
    });
    serverProces = await lab.start(pokreni);
    await izolacija.spreman(serverProces);

    const io = lab.io((await klijent()).io);
    a = await povezi(io);
    b = await povezi(io);
    const profili=imena.map(n=>gost(n));
    for (const [socket, profil] of [[a, profili[0]], [b, profili[1]]]) {
        const odgovor = await ack(socket, "registrujProfil", profil);
        proveri(odgovor.uspeh, 'Registracija nije uspela.');
        socket.testProfil = odgovor.profil.playerId;
    }

    const tokenA = cekajDogadjaj(a, "tokeniAzurirani");
    const tokenB = cekajDogadjaj(b, "tokeniAzurirani");
    const pocetakA = cekajDogadjaj(a, "igraPocela");
    const pocetakB = cekajDogadjaj(b, "igraPocela");
    proveri((await ack(a, "traziJavnuSobu", { brojIgraca: 2, zahtevId: 'soba-a-' + oznaka })).uspeh, "Prvi igrač nije ušao u javnu sobu.");
    proveri((await ack(b, "traziJavnuSobu", { brojIgraca: 2, zahtevId: 'soba-b-' + oznaka })).uspeh, "Drugi igrač nije ušao u javnu sobu.");

    proveri((await tokenA).stanje === 4, "Prvom igraču nije server skinuo tačno jedan token.");
    proveri((await tokenB).stanje === 4, "Drugom igraču nije server skinuo tačno jedan token.");
    proveri(Boolean((await pocetakA).partijaId), "Prvi igrač nije dobio potvrđen početak meča.");
    proveri(Boolean((await pocetakB).partijaId), "Drugi igrač nije dobio potvrđen početak meča.");
    const soba=await pocetakA;
    proveri(soba.kodSobe && soba.partijaId===(await pocetakB).partijaId,'Nema zajednicke partije.');
    const kraj=cekajDogadjaj(b,'pobedaZbogNapustanja');
    a.emit('napustiSobu',{sobaId:soba.kodSobe});
    await kraj;
    const prazno=async()=>await mongoose.connection.collection('rezervacijatokenas').countDocuments({})===0;
    await cekaj(prazno);
    const istek={playerId:a.testProfil,partijaId:'solo_istek_'+oznaka};
    proveri((await ack(a,'potrosiTokenZaSolo',istek)).rezervisano,'Priprema isteka.');
    const pomeranje=await mongoose.connection.collection('igracs').updateOne({
        playerId:a.testProfil,'soloRezervacija.id':istek.partijaId
    },{$set:{'soloRezervacija.istice':Date.now()-1000}});
    proveri(pomeranje.matchedCount===1,'Nedostaje rezervacija.');
    const zakasnela=await ack(a,'potvrdiSoloPocetak',istek);
    proveri(!zakasnela.uspeh && zakasnela.kod==='SOLO_ISTEKLO' &&
        (await lab.igrac(a.testProfil)).tokeni===4,'Nema povrata istekle rezervacije.');
    const solo = { playerId: a.testProfil, partijaId: 'solo_' + oznaka };
    const rezervacija = await ack(a, 'potrosiTokenZaSolo', solo);
    proveri(rezervacija.rezervisano && rezervacija.tokeni === 3, 'Solo rezervacija nije ispravna.');
    const druga=await ack(a,'potrosiTokenZaSolo',solo);
    proveri(druga.rezervisano && druga.tokeni===3,'Ponovljena rezervacija.');
    const potvrda = await ack(a, 'potvrdiSoloPocetak', solo);
    proveri(potvrda.uspeh && potvrda.tokeni === 3, 'Solo početak nije potvrđen.');
    const ponovo=await ack(a,'potvrdiSoloPocetak',solo);
    proveri(ponovo.uspeh && ponovo.tokeni===3,'Ponovljena potvrda.');
    const prvi = await ack(a, 'kviz:traziMec', 'javni-a-' + oznaka);
    proveri(prvi.ceka, 'Prvi igrač treba da čeka stvarnog protivnika.');
    const pocetak = [a, b].map(s => cekajDogadjaj(s, 'kviz:pronadjenMec'));
    const tokeni = [a, b].map(s => cekajDogadjaj(s, 'tokeniAzurirani'));
    proveri((await ack(b, 'kviz:traziMec', 'javni-b-' + oznaka)).uspeh, 'Uparivanje nije uspelo.');
    const [levo, desno] = await Promise.all(pocetak);
    proveri(levo.vrstaMeca === 'javni' && desno.sobaId === levo.sobaId &&
        levo.protivnik.playerId === b.testProfil, 'Pogrešan protivnik.');
    const [ta, tb] = await Promise.all(tokeni);
    proveri(ta.stanje === 2 && tb.stanje === 3, 'Kviz mora naplatiti po jedan token.');
    const zavrsen=cekajDogadjaj(b,'kviz:krajMeca');
    a.emit('kviz:napusti',{sobaId:levo.sobaId});
    proveri((await zavrsen).sobaId===levo.sobaId,'Zavrsetak kviza.');
    await cekaj(prazno);
    await lab.stop();
    serverProces=await lab.start(pokreni);
    await izolacija.spreman(serverProces);
    for (const [i,id,saldo] of [[0,a.testProfil,2],[1,b.testProfil,3]]) {
        const r=await prijavi(ack,await povezi(io),profili[i],id);
        const p=await lab.igrac(id);
        proveri(r.profil.tokeni===saldo && p.tokeni===saldo && !p.soloRezervacija,'Saldo nakon restarta.');
        if(i===0) proveri(p.soloNaplate.filter(x=>x===solo.partijaId).length===1 &&
            p.povratiTokena.filter(x=>x.id===istek.partijaId).length===1,'Jedinstvena naplata i povrat.');
    }
} finally {
    await lab.kraj();
}
console.log('OK_INTEGRACIJA');
