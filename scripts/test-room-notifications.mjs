import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import izoluj from './izolacija-57.cjs';
import mongoose from "mongoose";

import { okruzenje, klijent, gost, prijavi, cekaj } from './integracije-pomoc.mjs';
const izolacija = izoluj();
const lab = okruzenje(izolacija, mongoose, async () => { await izolacija.povezi(mongoose); });

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const oznaka = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const profili = ['atlas','luna','orion'].map((a,i)=>gost('Sob'+i+oznaka.slice(-5),a));
let sledeciPort = 4500 + Math.floor(Math.random() * 300);

function sacekaj(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function proveri(uslov, poruka) {
    if (!uslov) throw new Error(poruka);
}

function pokreniServer() {

    const port = String(sledeciPort++);
    const proces = spawn(process.execPath, ["server.js"], {
        cwd: rootDir,
        env: { ...izolacija.env, PORT: port },
        stdio: ['ignore','ignore','ignore','ipc'], windowsHide: true
    });
    return { proces, url: `http://127.0.0.1:${port}` };
}

function povezi(io, url) {
    return new Promise((resolve, reject) => {
        const socket = io(url, {
            transports: ["websocket"],
            timeout: 12000,
            forceNew: true
        });
        const tajmer = setTimeout(() => reject(new Error("Socket se nije povezao.")), 15000);
        socket.on("connect", () => {
            clearTimeout(tajmer);
            resolve(socket);
        });
        socket.on("connect_error", reject);
    });
}

function emitAck(socket, dogadjaj, podaci) {
    return new Promise((resolve, reject) => {
        socket.timeout(12000).emit(dogadjaj, podaci, (greska, odgovor) => {
            if (greska) reject(greska);
            else resolve(odgovor);
        });
    });
}

function sacekajDogadjaj(socket, dogadjaj, provera) {
    return new Promise((resolve, reject) => {
        const tajmer = setTimeout(() => {
            socket.off(dogadjaj, obradi);
            reject(new Error(`Dogadjaj ${dogadjaj} nije stigao.`));
        }, 35000);

        function obradi(podaci) {
            if (!provera(podaci)) return;
            clearTimeout(tajmer);
            socket.off(dogadjaj, obradi);
            resolve(podaci);
        }

        socket.on(dogadjaj, obradi);
    });
}

function sacekajSobniDogadjaj(socket, tip, provera = () => true) {
    return sacekajDogadjaj(
        socket,
        "dogadjajSobe",
        podaci => podaci
            && podaci.tip === tip
            && podaci.soba
            && provera(podaci)
    );
}

async function registruj(socket, profil) {
    const odgovor = await emitAck(socket, "registrujProfil", profil);
    proveri(odgovor.uspeh, 'Registracija nije uspela.');
    socket.testId = odgovor.profil.playerId;
}

async function poveziPrijatelje(a, b) {
    const r = await emitAck(a, 'posaljiZahtevZaPrijateljstvo', { playerId: b.testId });
    proveri(r.uspeh, 'Zahtev nije poslat.');
    const o = await emitAck(b, 'odgovorNaZahtev', { playerIdPosiljaoca: a.testId, zahtevId:r.zahtevId, prihvaceno: true });
    proveri(o.uspeh, 'Prijateljstvo nije potvrđeno.');
}

let server;
let socketA;
let socketB;
let socketC;

try {
    await lab.pocni();
    const io = lab.io((await klijent()).io);
    server = await lab.start(pokreniServer);
    await izolacija.spreman(server.proces);

    socketA = await povezi(io, server.url);
    socketB = await povezi(io, server.url);
    socketC = await povezi(io, server.url);

    await registruj(socketA, profili[0]);
    await registruj(socketB, profili[1]);
    await registruj(socketC, profili[2]);

    await poveziPrijatelje(socketA, socketB);
    await poveziPrijatelje(socketC, socketA);
    const pozovi = (zahtevId, ...igraci) => emitAck(socketA, 'kreirajSobuIPozovi',
        { zahtevId, pozvani: igraci.map(s => s.testId) });
    const poziv = s => sacekajDogadjaj(s, 'pozivUSobu', p => !!p.pozivId);
    const prihvati = async (s, paket) => {
        const { pozivId } = await paket;
        const o = await emitAck(s, 'prihvatiPozivUSobu', { pozivId, zahtevId: 'ulaz-' + pozivId });
        proveri(o.uspeh, 'Poziv nije prihvaćen.');
    };
    const prvi = poziv(socketC);
    await pozovi('odbijanje', socketC);
    const zatvorena = sacekajDogadjaj(socketA, 'sobaZatvorena', p => p.zahtevId === 'odbijanje');
    socketC.emit('odbijPozivUSobu', { pozivId: (await prvi).pozivId });
    await zatvorena;

    await new Promise(resolve => setTimeout(resolve, 3100));
    const drugi = poziv(socketB), treci = poziv(socketC);
    await pozovi('domacin-odlazi', socketB, socketC);
    await prihvati(socketB, drugi);
    const otkazan = sacekajDogadjaj(socketC, 'pozivUSobuOtkazan', p => !!p.pozivId);
    const izlaz = sacekajDogadjaj(socketB, 'sobaZatvorena', p => !!p.poruka);
    await treci;
    await emitAck(socketA, 'otkaziCekanjeSobe', 'domacin-odlazi');
    await Promise.all([otkazan, izlaz]);

    const javna = (s, zahtevId) => emitAck(s, 'traziJavnuSobu', { zahtevId, brojIgraca: 3 });
    await javna(socketA, 'javna-prvi');
    await javna(socketB, 'javna-drugi');
    const cekanje = sacekajDogadjaj(socketA, 'cekanjeSobe', p => p.javna && p.broj === 1);
    await emitAck(socketB, 'otkaziCekanjeSobe', 'javna-drugi');
    await cekanje;
    await emitAck(socketA, 'otkaziCekanjeSobe', 'javna-prvi');

    await new Promise(resolve => setTimeout(resolve, 3100));
    const zaB = poziv(socketB), zaC = poziv(socketC);
    const mec = await pozovi('prijateljski-mec', socketB, socketC);
    await prihvati(socketB, zaB);
    await prihvati(socketC, zaC);
    const pocetak = sacekajDogadjaj(socketA, "igraPocela", podaci => Boolean(podaci.slovo));
    socketA.emit("pokreniIgru", mec.kodSobe);
    const runda = await pocetak;
    await new Promise(r => setTimeout(r, Math.max(0,runda.pocetakRundeAt-Date.now()+150)));

    proveri(runda.kodSobe===mec.kodSobe && runda.rundaId && runda.partijaId,'Pogresna runda.');
    const stari = socketC.id, cId=socketC.testId;
    const prekid=sacekajDogadjaj(socketA,'vezaMeca',p=>p.tip==='prekid' && p.id===stari);
    socketC.disconnect();
    await prekid;
    socketC=await povezi(io,server.url);
    const povratak=sacekajDogadjaj(socketA,'vezaMeca',p=>p.tip==='povratak' && p.id===stari && p.novi===socketC.id);
    await prijavi(emitAck,socketC,profili[2],cId);
    await povratak;
    const antiCitZaA = sacekajSobniDogadjaj(
        socketA,
        "igrac_napustio",
        dogadjaj => dogadjaj.kodSobe === mec.kodSobe
            && dogadjaj.soba.uIgri
            && dogadjaj.soba.brojIgraca === 2
            && dogadjaj.ime === profili[1].nadimak
            && dogadjaj.razlog === "anti_cit"
    );
    const antiCitZaC = sacekajSobniDogadjaj(
        socketC,
        "igrac_napustio",
        dogadjaj => dogadjaj.kodSobe === mec.kodSobe
            && dogadjaj.soba.uIgri
            && dogadjaj.soba.brojIgraca === 2
            && dogadjaj.ime === profili[1].nadimak
            && dogadjaj.razlog === "anti_cit"
    );
    socketB.emit('pozadinaRunde',{skriven:true,sobaId:mec.kodSobe,rundaId:runda.rundaId});
    await Promise.all([antiCitZaA, antiCitZaC]);

    let brojPobeda=0;
    socketA.on('dogadjajSobe',p=>{if(p.tip==='automatska_pobeda' && p.kodSobe===mec.kodSobe) brojPobeda++;});
    const automatskaPobeda = sacekajSobniDogadjaj(
        socketA,
        "automatska_pobeda",
        dogadjaj => dogadjaj.kodSobe === mec.kodSobe
            && dogadjaj.pobednikIme === profili[0].nadimak
            && dogadjaj.napustioIme === profili[2].nadimak
            && dogadjaj.razlog === "diskonekt"
            && dogadjaj.soba.brojIgraca === 1
    );
    socketC.disconnect();
    await automatskaPobeda;
    await cekaj(async()=>await mongoose.connection.collection('rezervacijatokenas').countDocuments({})===0);
    await sacekaj(300);
    proveri(brojPobeda===1,'Duplirana pobeda.');
    for(const id of [socketA.testId,socketB.testId,cId])
        proveri((await lab.igrac(id)).tokeni===4,'Neispravna naplata nakon povratka.');

} finally {
    await lab.kraj();
}
console.log('OK_INTEGRACIJA');
