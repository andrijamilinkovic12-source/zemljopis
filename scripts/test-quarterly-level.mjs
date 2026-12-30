import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import izoluj from './izolacija-57.cjs';
import mongoose from "mongoose";

import { okruzenje, klijent, gost, prijavi } from './integracije-pomoc.mjs';
const izolacija = izoluj();
const lab = okruzenje(izolacija, mongoose, async () => { await izolacija.povezi(mongoose); });

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const oznaka = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const ligaKljuc = `kvartal_test_${oznaka}`;
const stariCiklus = '2026-Q1';
const noviCiklus = '2026-Q2';
const profili = [[120,120],[80,90],[40,50]].map(([sezona,svaVremena],i)=>({
    ...gost('Kva'+oznaka.slice(-5)+i,['atlas','luna','orion'][i]), sezona, svaVremena
}));
let sledeciPort = 4200 + Math.floor(Math.random() * 300);

function proveri(uslov, poruka) {
    if (!uslov) throw new Error(poruka);
}

function pokreniServer() {
    const port = String(sledeciPort++);
    const proces = spawn(process.execPath, ["server.js"], {
        cwd: rootDir,
        env: {
            ...izolacija.env,
            PORT: port,
            KVARTALNI_LIGA_KLJUC: ligaKljuc,
            KVARTALNI_TEST_CIKLUS: noviCiklus
        },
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

function emitAckBezPodataka(socket, dogadjaj) {
    return new Promise((resolve, reject) => {
        socket.timeout(12000).emit(dogadjaj, (greska, odgovor) => {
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

async function pripremiPrethodniCiklus() {
    const baza = mongoose.connection.db;
    proveri(await baza.collection('igracs').countDocuments({})===3,'Pogresan broj profila.');
    for (const p of profili) {
        const r = await baza.collection('igracs').updateOne({playerId:p.playerId},{
            $set:{sezonskiCiklus:stariCiklus,sezonskiPojmovi:p.sezona,
                  svaVremenaPojmovi:p.svaVremena,kvartalniObradjeniDogadjaji:[]}});
        proveri(r.matchedCount===1,'Promasen kvartalni profil.');
    }
    await baza.collection('ligastanjes').updateOne({kljuc:ligaKljuc},
        {$set:{aktivniCiklus:stariCiklus},$unset:{prelazNa:1}},{upsert:true});
}

let server;
let socket;

try {
    await lab.pocni();
    const io = lab.io((await klijent()).io);

    server = await lab.start(pokreniServer);
    await izolacija.spreman(server.proces);
    for (const profil of profili) {
        const s=await povezi(io,server.url);
        const {profilKljuc,uredjaj,nadimak,avatar}=profil;
        const r=await emitAck(s,'registrujProfil',{profilKljuc,uredjaj,nadimak,avatar});
        proveri(r.uspeh && r.profil.playerId,'Registracija za ligu.');
        profil.playerId=r.profil.playerId;
    }
    await lab.stop();
    await pripremiPrethodniCiklus();
    server = await lab.start(pokreniServer);
    await izolacija.spreman(server.proces);
    socket = await povezi(io,server.url);
    await prijavi(emitAck,socket,profili[0],profili[0].playerId);

    const listaPoslePreseka = sacekajDogadjaj(
        socket,
        "kvartalnaTopListaServer",
        podaci => podaci && podaci.ciklus === noviCiklus
    );
    const odgovorListe = await emitAckBezPodataka(socket, "traziKvartalneListe");
    proveri(odgovorListe.uspeh, "Kvartalne liste nisu učitane.");
    const presek = await listaPoslePreseka;

    proveri(presek.sezona.length===6 && presek.sezona.every(n=>n.length===0),'Nule se ne rangiraju.');
    for (const p of profili) {
        const upis=await lab.igrac(p.playerId);
        proveri(upis.sezonskiCiklus===noviCiklus && upis.sezonskiPojmovi===0 &&
            upis.svaVremenaPojmovi===p.svaVremena,'Neispravan reset.');
    }
    proveri(presek.svaVremena[0].ime === profili[0].nadimak, "Lista svih vremena nije sačuvala rezultate.");
    proveri(presek.medalje.length === 3, "Medalje za TOP 3 nisu formirane.");
    proveri(presek.medalje[0].zlato === 1, "Zlatna medalja nije upisana.");
    proveri(presek.sampioni.length === 1, "Šampion ciklusa nije upisan.");
    proveri(presek.sampioni[0].ime === profili[0].nadimak, "Pogrešan igrač je sačuvan kao šampion.");

    socket.disconnect();
    socket = await povezi(io, server.url);
    const prijava = await emitAck(socket, "prijavaProfila", {
        profilKljuc: profili[0].profilKljuc
    });
    proveri(prijava.uspeh, "Test profil nije ponovo prijavljen.");

    const los = await emitAck(socket,'dodajPojmove',{broj:5,dogadjajId:'test_'+oznaka+':r1'});
    proveri(!los.uspeh && los.kod==='NEISPRAVAN_DOGADJAJ','Proizvoljan upis.');
    const solo={playerId:profili[0].playerId,partijaId:'solo_'+oznaka};
    const dogadjajId=solo.partijaId+':r1';
    const besplatan=await emitAck(socket,'dodajPojmove',{broj:5,dogadjajId});
    proveri(!besplatan.uspeh && besplatan.kod==='NEPLACENA_PARTIJA','Nema naplate.');
    proveri((await emitAck(socket,'potrosiTokenZaSolo',solo)).rezervisano,'Rezervacija.');
    proveri((await emitAck(socket,'potvrdiSoloPocetak',solo)).uspeh,'Potvrda.');
    const prviUpis = await emitAck(socket, "dodajPojmove", { broj: 5, dogadjajId });
    const ponovljeniUpis = await emitAck(socket, "dodajPojmove", { broj: 5, dogadjajId });
    proveri(prviUpis.uspeh && !prviUpis.duplikat, "Prvi upis pojmova nije prihvaćen.");
    proveri(ponovljeniUpis.uspeh && ponovljeniUpis.duplikat, "Dupli upis nije prepoznat.");
    proveri(prviUpis.statistika.sezonskiPojmovi === 5, "Sezonski rezultat nije tačno upisan.");
    proveri(ponovljeniUpis.statistika.svaVremenaPojmovi === 125, "Isti rezultat je upisan više puta.");

    const listaPosleUpisa = sacekajDogadjaj(
        socket,
        "kvartalnaTopListaServer",
        podaci => podaci
            && podaci.sezona[0]
            && podaci.sezona[0].some(igrac => igrac.ime === profili[0].nadimak)
    );
    await emitAckBezPodataka(socket, "traziKvartalneListe");
    const aktuelneListe = await listaPosleUpisa;
    const ligaIgrac = aktuelneListe.sezona[0].find(igrac => igrac.ime === profili[0].nadimak);
    const svaVremenaIgrac = aktuelneListe.svaVremena.find(igrac => igrac.ime === profili[0].nadimak);
    proveri(ligaIgrac.pojmovi === 5, "Liga nije sinhronizovana sa novim upisom.");
    proveri(svaVremenaIgrac.pojmovi === 125, "Sva vremena nisu sinhronizovana sa novim upisom.");

    socket.disconnect();
    await lab.stop();
    server = await lab.start(pokreniServer);
    await izolacija.spreman(server.proces);
    socket = await povezi(io, server.url);

    const sinhronizacija = sacekajDogadjaj(
        socket,
        "osveziMojeKvartalnePodatke",
        podaci => podaci
            && podaci.sezonskiPojmovi === 5
            && podaci.svaVremenaPojmovi === 125
    );
    const ponovnaPrijava = await emitAck(socket, "prijavaProfila", {
        profilKljuc: profili[0].profilKljuc
    });
    proveri(ponovnaPrijava.uspeh, "Ponovna prijava posle restarta nije uspela.");
    await sinhronizacija;
    const zapis=await lab.igrac(profili[0].playerId);
    proveri(zapis.kvartalniObradjeniDogadjaji.filter(x=>x===dogadjajId).length===1 &&
        zapis.sezonskiPojmovi===5 && zapis.svaVremenaPojmovi===125,'Trajnost kvartala.');

} finally {
    await lab.kraj();
}
console.log('OK_INTEGRACIJA');
