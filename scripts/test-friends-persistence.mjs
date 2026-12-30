import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import izoluj from './izolacija-57.cjs';
import mongoose from "mongoose";

import { okruzenje, klijent, gost, promeni, prijavi } from './integracije-pomoc.mjs';
const izolacija = izoluj();
const lab = okruzenje(izolacija, mongoose, async () => { await izolacija.povezi(mongoose); });

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testOznaka = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const imeA = `PrijA${testOznaka.slice(-5)}`;
const novoImeA = `${imeA}X`;
const imeB = `PrijB${testOznaka.slice(-5)}`;
const prvi = gost(imeA), drugi = gost(imeB,'luna');
const profilA = prvi.profilKljuc, profilB = drugi.profilKljuc;
let sledeciPort = 3900 + Math.floor(Math.random() * 300);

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
            reject(new Error(`Događaj ${dogadjaj} nije stigao.`));
        }, 12000);

        function obradi(podaci) {
            if (!provera(podaci)) return;
            clearTimeout(tajmer);
            socket.off(dogadjaj, obradi);
            resolve(podaci);
        }

        socket.on(dogadjaj, obradi);
    });
}

let server;
let socketA;
let socketB;

try {
    await lab.pocni();
    const io = lab.io((await klijent()).io);

    server = await lab.start(pokreniServer);
    await izolacija.spreman(server.proces);
    socketA = await povezi(io, server.url);
    socketB = await povezi(io, server.url);

    const registracijaA = await emitAck(socketA,'registrujProfil',prvi);
    const registracijaB = await emitAck(socketB,'registrujProfil',drugi);
    proveri(registracijaA.uspeh && registracijaB.uspeh, "Test profili nisu registrovani.");

    const trenutniZahtev = sacekajDogadjaj(
        socketB,
        "zahtevZaPrijateljstvo",
        podaci => podaci.playerIdPosiljaoca === registracijaA.profil.playerId
    );
    const zahtev = await emitAck(socketA, "posaljiZahtevZaPrijateljstvo", {
        playerId: registracijaB.profil.playerId
    });
    proveri(zahtev.uspeh && zahtev.kod === "ZAHTEV_POSLAT", "Zahtev nije trajno poslat.");
    await trenutniZahtev;
    const dupli=await emitAck(socketA,'posaljiZahtevZaPrijateljstvo',{playerId:registracijaB.profil.playerId});
    proveri(dupli.uspeh && dupli.kod==='ZAHTEV_VEC_POSLAT' &&
        (await lab.igrac(registracijaB.profil.playerId)).zahteviPrijateljstva.length===1,
        'Ponovljen zahtev mora ostati jedinstven.');

    socketA.disconnect();
    socketB.disconnect();
    await lab.stop();

    server = await lab.start(pokreniServer);
    await izolacija.spreman(server.proces);
    socketB = await povezi(io, server.url);
    const syncZahteva = sacekajDogadjaj(
        socketB,
        "sinhronizacijaPrijatelja",
        podaci => Array.isArray(podaci.zahtevi) && podaci.zahtevi.some(z => z.playerId === registracijaA.profil.playerId)
    );
    const prijavaB = await emitAck(socketB, "prijavaProfila", { profilKljuc: profilB });
    proveri(prijavaB.uspeh, "Prijava primaoca posle restarta nije uspela.");
    const podaciZahteva = await syncZahteva;
    const sacuvaniZahtev = podaciZahteva.zahtevi.find(z => z.playerId === registracijaA.profil.playerId);
    proveri(sacuvaniZahtev.ime === imeA, "Zahtev nije vraćen sa tačnim pošiljaocem.");

    const syncPoslePrihvatanja = sacekajDogadjaj(
        socketB,
        "sinhronizacijaPrijatelja",
        podaci => Array.isArray(podaci.prijatelji) && podaci.prijatelji.some(p => p.playerId === registracijaA.profil.playerId)
    );
    const prihvatanje = await emitAck(socketB, "odgovorNaOfflineZahtev", {
        playerIdPosiljaoca: registracijaA.profil.playerId, zahtevId: sacuvaniZahtev.zahtevId,
        prihvaceno: true
    });
    proveri(prihvatanje.uspeh, "Zahtev nije prihvaćen.");
    await syncPoslePrihvatanja;

    socketB.disconnect();
    await lab.stop();

    server = await lab.start(pokreniServer);
    await izolacija.spreman(server.proces);
    socketA = await povezi(io, server.url);
    socketB = await povezi(io, server.url);

    const syncA = sacekajDogadjaj(
        socketA,
        "sinhronizacijaPrijatelja",
        podaci => podaci.prijatelji.some(p => p.playerId === registracijaB.profil.playerId)
    );
    const syncB = sacekajDogadjaj(
        socketB,
        "sinhronizacijaPrijatelja",
        podaci => podaci.prijatelji.some(p => p.playerId === registracijaA.profil.playerId)
    );
    await Promise.all([
        emitAck(socketA, "prijavaProfila", { profilKljuc: profilA }),
        emitAck(socketB, "prijavaProfila", { profilKljuc: profilB })
    ]);
    await Promise.all([syncA, syncB]);

    const aId = registracijaA.profil.playerId, bId = registracijaB.profil.playerId;
    for (const [x,y] of [[aId,bId],[bId,aId]]) {
        const p=await lab.igrac(x);
        proveri(p.prijatelji.length===1 && p.prijatelji[0]===y && !p.zahteviPrijateljstva.length, 'Trajnost veze.');
    }
    const promenaImena = await promeni(emitAck,socketA,aId,novoImeA,'atlas');
    proveri(promenaImena.uspeh, "Promena nadimka prijatelja nije uspela.");

    const osvezenoIme = sacekajDogadjaj(
        socketB,
        "sinhronizacijaPrijatelja",
        podaci => podaci.prijatelji.some(p => p.playerId === registracijaA.profil.playerId && p.ime === novoImeA)
    );
    socketB.emit("traziOsvezenjePrijatelja");
    await osvezenoIme;
    await lab.stop();
    server = await lab.start(pokreniServer);
    await izolacija.spreman(server.proces);
    const povratak = await prijavi(emitAck,await povezi(io,server.url),prvi,aId);
    proveri(povratak.profil.nadimak===novoImeA && (await lab.igrac(aId)).nadimak===novoImeA,'Ime posle restarta.');

} finally {
    await lab.kraj();
}
console.log('OK_INTEGRACIJA');
