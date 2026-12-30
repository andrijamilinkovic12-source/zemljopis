import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config();

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const oznaka = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const profili = [
    { profilKljuc: `profil_room_a_${oznaka}`, nadimak: `SobA${oznaka.slice(-5)}`, avatar: "atlas" },
    { profilKljuc: `profil_room_b_${oznaka}`, nadimak: `SobB${oznaka.slice(-5)}`, avatar: "luna" },
    { profilKljuc: `profil_room_c_${oznaka}`, nadimak: `SobC${oznaka.slice(-5)}`, avatar: "orion" }
];
const spoljasnjiServer = process.env.TEST_SERVER_URL || "";
let sledeciPort = 4500 + Math.floor(Math.random() * 300);

function sacekaj(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function proveri(uslov, poruka) {
    if (!uslov) throw new Error(poruka);
}

function pokreniServer() {
    if (spoljasnjiServer) {
        return { proces: null, url: spoljasnjiServer, izlaz: [] };
    }

    const port = String(sledeciPort++);
    const izlaz = [];
    const proces = spawn(process.execPath, ["server.js"], {
        cwd: rootDir,
        env: { ...process.env, PORT: port },
        stdio: ["ignore", "pipe", "pipe"]
    });
    proces.stdout.on("data", podatak => izlaz.push(podatak.toString()));
    proces.stderr.on("data", podatak => izlaz.push(podatak.toString()));
    return { proces, url: `http://127.0.0.1:${port}`, izlaz };
}

async function zaustaviServer(server) {
    if (!server || !server.proces) return;
    server.proces.kill();
    await sacekaj(1000);
}

async function ucitajSocketKlijent() {
    const izvor = path.join(rootDir, "node_modules", "socket.io", "client-dist", "socket.io.esm.min.js");
    const kopija = path.join(os.tmpdir(), `socket-io-room-${Date.now()}.mjs`);
    fs.copyFileSync(izvor, kopija);
    return import(pathToFileURL(kopija).href);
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
        }, 26000);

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
    const { io } = await ucitajSocketKlijent();
    server = pokreniServer();
    await sacekaj(3500);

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

    console.log("OK: real-time obavestenja sobe pokrivaju pozive, automatsko zatvaranje, cekanje, anti-cheat, diskonekt i automatsku pobedu.");
} catch (error) {
    if (server && server.izlaz.length > 0) {
        console.error(server.izlaz.join("").slice(-4000));
    }
    throw error;
} finally {
    if (socketA) socketA.disconnect();
    if (socketB) socketB.disconnect();
    if (socketC) socketC.disconnect();
    await zaustaviServer(server);

    if (process.env.MONGO_URI) {
        try {
            await mongoose.connect(process.env.MONGO_URI);
            await mongoose.connection.collection("igracs").deleteMany({
                profilKljuc: { $in: profili.map(profil => profil.profilKljuc) }
            });
            await mongoose.disconnect();
        } catch (error) {
            console.error("Ciscenje test profila nije uspelo:", error.message);
        }
    }
}
