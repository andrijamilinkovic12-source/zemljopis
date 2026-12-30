import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import izoluj from './izolacija-57.cjs';
import mongoose from "mongoose";

const izolacija = izoluj();

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = String(3900 + Math.floor(Math.random() * 300));
const url = `http://127.0.0.1:${port}`;
const oznaka = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const imena = [`TokenA${oznaka}`, `TokenB${oznaka}`];
let serverProces;
let a;
let b;

const sacekaj = ms => new Promise(resolve => setTimeout(resolve, ms));
const proveri = (uslov, poruka) => {
    if (!uslov) throw new Error(poruka);
};

async function ucitajSocketKlijent() {
    const izvor = path.join(rootDir, "node_modules", "socket.io", "client-dist", "socket.io.esm.min.js");
    const kopija = path.join(os.tmpdir(), `socket-io-token-test-${Date.now()}.mjs`);
    fs.copyFileSync(izvor, kopija);
    return import(pathToFileURL(kopija).href);
}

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
    serverProces = spawn(process.execPath, ["server.js"], {
        cwd: rootDir,
        env: { ...izolacija.env, PORT: port, GOOGLE_AUTH_DEV_MODE: "true" },
        stdio: ["ignore","inherit","inherit","ipc"]
    });
    await izolacija.spreman(serverProces);

    const { io } = await ucitajSocketKlijent();
    a = await povezi(io);
    b = await povezi(io);
    for (const [socket, nadimak] of [[a, imena[0]], [b, imena[1]]]) {
        const odgovor = await ack(socket, "registrujProfil", {
            nadimak,
            avatar: "atlas",
            profilKljuc: `token_soba_${nadimak}`
        });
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
    a.emit('napustiSobu', 'odustao');
    b.emit('napustiSobu', 'odustao');
    const solo = { playerId: a.testProfil, partijaId: 'solo_' + oznaka };
    const rezervacija = await ack(a, 'potrosiTokenZaSolo', solo);
    proveri(rezervacija.rezervisano && rezervacija.tokeni === 3, 'Solo rezervacija nije ispravna.');
    const potvrda = await ack(a, 'potvrdiSoloPocetak', solo);
    proveri(potvrda.uspeh && potvrda.tokeni === 3, 'Solo početak nije potvrđen.');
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
    console.log("OK: javna soba, solo partija i kviz koriste serversku naplatu jednog tokena.");
} finally {
    if (a) a.disconnect();
    if (b) b.disconnect();
    if (serverProces) serverProces.kill();
    if (izolacija.env.MONGO_URI) {
        await izolacija.povezi(mongoose);
        await mongoose.connection.collection("igracs").deleteMany({ nadimak: { $in: imena } });
        await mongoose.disconnect();
    }
}
