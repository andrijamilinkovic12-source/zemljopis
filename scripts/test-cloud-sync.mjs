import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import izoluj from './izolacija-57.cjs';
import mongoose from "mongoose";

import { okruzenje, klijent } from './integracije-pomoc.mjs';
const izolacija = izoluj();
const lab = okruzenje(izolacija, mongoose, async () => { await izolacija.povezi(mongoose); });

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = String(3400 + Math.floor(Math.random() * 500));
const url = `http://127.0.0.1:${port}`;
const kljuc = () => randomBytes(32).toString('hex');
const profilKljuc = 'g2_' + kljuc();
const drugiProfilKljuc = 'g2_' + kljuc();
const googleUid = `google_test_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
const nadimak = `Test${Date.now().toString(36).slice(-6)}`;
const promenjenNadimak = `${nadimak}X`;
const drugiNadimak = nadimak + "Y";

function pokreniServer() {
    return spawn(process.execPath, ["server.js"], {
        cwd: rootDir,
        env: { ...izolacija.env, PORT: port, GOOGLE_AUTH_DEV_MODE: "true" },
        stdio: ['ignore','ignore','ignore','ipc'], windowsHide: true
    });
}

function povezi(io) {
    return new Promise((resolve, reject) => {
        const socket = io(url, {
            transports: ["websocket"],
            timeout: 12000,
            forceNew: true
        });

        const tajmer = setTimeout(() => {
            socket.disconnect();
            reject(new Error("Socket se nije povezao."));
        }, 15000);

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

function proveri(uslov, poruka) {
    if (!uslov) throw new Error(poruka);
}

let serverProces;
let socket;
let drugiSocket;
let treciSocket;

try {
    await lab.pocni();
    serverProces = await lab.start(pokreniServer);
    await izolacija.spreman(serverProces);

    const io = lab.io((await klijent()).io);
    socket = await povezi(io);

    const registracija = await emitAck(socket, "registrujProfil", {
        nadimak, uredjaj:kljuc(),
        avatar: "atlas",
        profilKljuc
    });

    proveri(registracija.uspeh === true, "Registracija profila nije uspela.");
    proveri(Boolean(registracija.profil.playerId), "Profil nije dobio playerId.");
    proveri(registracija.profil.googlePovezan === false, "Lokalni profil ne sme biti Google profil.");

    const playerId = registracija.profil.playerId;
    const prviNapredak = await emitAck(socket, "sacuvajCloudNapredak", {
        revizija: registracija.profil.sinhronizacija.revizija,
        napredak: {
            verzija: 1,
            podesavanja: { zvuk: true, tema: "neon", pismo: "latinica" },
            riznica: { dukati: 777, podaci: { teme: [], efekti: [] } },
            trofeji: [{ id: "t1", napredak: 1, preuzeto: false }],
            tokeni: { stanje: 2, datum: "test" },
            kvartal: { sezonskiPojmovi: 12, svaVremenaPojmovi: 12 },
            prijatelji: { lista: [], zahtevi: [] }
        }
    });

    proveri(prviNapredak.uspeh === true, "Prva sinhronizacija nije uspela.");
    proveri(prviNapredak.sinhronizacija.revizija === 1, "Revizija nije uvećana posle prve sinhronizacije.");

    const konflikt = await emitAck(socket, "sacuvajCloudNapredak", {
        revizija: 0,
        napredak: { verzija: 1, podesavanja: { tema: "zlatna" } }
    });

    proveri(konflikt.uspeh === false && konflikt.kod === "SUKOB_REVIZIJE", "Server nije odbio zastarelu reviziju.");

    const promenaImena = await emitAck(socket, "izmeniNadimak", { izmenaPlayerId:playerId,
        nadimak: promenjenNadimak,
        avatar: "luna",
        profilKljuc
    });

    proveri(promenaImena.uspeh === true, "Promena nadimka nije uspela.");
    proveri(promenaImena.profil.playerId === playerId, "Promena nadimka je promenila playerId.");

    const drugiUpis = await emitAck(socket, "sacuvajCloudNapredak", { revizija:prviNapredak.sinhronizacija.revizija,

        napredak: {
            verzija: 1,
            podesavanja: { zvuk: true, tema: "zlatna", pismo: "latinica" },
            riznica: {
                dukati: 1200,
                podaci: {
                    teme: [
                        { id: "tema_neon", kupljeno: true, opremljeno: false },
                        { id: "tema_zlatna", kupljeno: true, opremljeno: true }
                    ],
                    efekti: [
                        { id: "ef_konfete", kupljeno: true, opremljeno: true }
                    ]
                }
            },
            trofeji: [{ id: "t1", napredak: 2, preuzeto: true }],
            tokeni: { stanje: 1, datum: "test" },
            kvartal: { sezonskiPojmovi: 21, svaVremenaPojmovi: 21 },
            prijatelji: { lista: [], zahtevi: [] }
        }
    });

    proveri(drugiUpis.uspeh, "Drugi upis nije uspeo.");
    async function poveziGoogle(gost, spajanje) {
        const ponuda = await emitAck(gost, "pripremiGooglePovezivanje", {googleUid});
        proveri(ponuda.uspeh && !!ponuda.cilj === spajanje, "Pogrešna ponuda.");
        const izbor = (izbor,potvrda) => emitAck(gost, "poveziGoogleNalog", {id:ponuda.id,izbor,potvrda});
        const rezultat = spajanje ? await izbor("potvrdi",(await izbor("spoji")).potvrda) : await izbor("povezi");
        proveri(rezultat.uspeh && rezultat.pristup, "Veza nije potvrđena.");
        gost.disconnect();
        const nova = await povezi(io);
        try {
            const r = await emitAck(nova, "preuzmiGoogleProfil", {pristup:rezultat.pristup});
            proveri(r.uspeh && r.profil.googlePovezan && !("googleUid" in r.profil), "Pogrešan prikaz profila.");
            const ponovljeno = await povezi(io);
            const odbijen = await emitAck(ponovljeno,'preuzmiGoogleProfil',{pristup:rezultat.pristup});
            ponovljeno.disconnect();
            proveri(odbijen.uspeh===false,'Pristup mora biti jednokratan.');
            return r.profil;
        } finally { nova.disconnect(); }
    }
    const vezan = await poveziGoogle(socket,false);
    proveri(vezan.playerId === playerId && vezan.dukati === registracija.profil.dukati, "Promenjen profil ili saldo.");
    proveri(JSON.stringify(vezan.sinhronizacija.napredak.riznica) === JSON.stringify(drugiUpis.sinhronizacija.napredak.riznica), "Riznica nije sačuvana.");

    await lab.stop();
    serverProces = await lab.start(pokreniServer);
    await izolacija.spreman(serverProces);
    proveri((await lab.igrac(playerId)).cloudRevizija >= 2, 'Nedostaje trajan upis.');
    drugiSocket = await povezi(io);

    // Lokalni ključ nije zamena za Google identitet: posle reinstalacije mora Google prijava.
    const prijavaLokalnimKljucem = await emitAck(drugiSocket, "prijavaProfila", { profilKljuc });
    proveri(
        prijavaLokalnimKljucem.uspeh === false && prijavaLokalnimKljucem.kod === "GOOGLE_PRIJAVA_OBAVEZNA",
        "Google profil se ne sme otvoriti samo lokalnim ključem."
    );
    const izmenaBezGooglePrijave = await emitAck(drugiSocket, "registrujProfil", {
        nadimak: `${promenjenNadimak}X`,
        avatar: "atlas",
        profilKljuc
    });
    proveri(
        izmenaBezGooglePrijave.uspeh === false && izmenaBezGooglePrijave.kod === "GOOGLE_PRIJAVA_OBAVEZNA",
        "Google profil se ne sme izmeniti samo lokalnim ključem."
    );

    const prijava = await emitAck(drugiSocket, "prijavaGoogleNaloga", { googleUid });
    proveri(prijava.uspeh === true, "Google prijava posle reinstalacije nije uspela.");
    proveri(prijava.profil.playerId === playerId, "Google prijava nije vratila isti playerId.");
    proveri(prijava.profil.googlePovezan === true, "Google prijava nije vratila Google profil.");
    proveri(!("googleUid" in prijava.profil), "Google identitet ne sme biti u prikazu profila.");
    proveri(prijava.profil.sinhronizacija.napredak.podesavanja.tema === vezan.sinhronizacija.napredak.podesavanja.tema, "Cloud napredak nije učitan.");
    proveri(prijava.profil.sinhronizacija.napredak.riznica.dukati === vezan.dukati, "Cloud riznica nije vratila tačno stanje dukata.");
    proveri(prijava.profil.dukati === vezan.dukati, "Profil nije uskladio dukate sa cloud riznicom.");
    proveri(prijava.profil.tokeni === vezan.tokeni, "Tokeni moraju ostati serverski autoritativni, nezavisno od cloud paketa.");
    proveri(
        prijava.profil.sinhronizacija.napredak.tokeni?.stanje === vezan.tokeni,
        "Cloud odgovor nije vratio kanonsko serversko stanje tokena."
    );

    // Drugi gost profil na istom Google nalogu ne sme obrisati prva ostvarenja.
    drugiSocket.disconnect();
    treciSocket = await povezi(io);
    const drugaRegistracija = await emitAck(treciSocket, "registrujProfil", {
        nadimak: drugiNadimak, uredjaj:kljuc(),
        avatar: "orion",
        profilKljuc: drugiProfilKljuc
    });
    proveri(drugaRegistracija.uspeh === true, "Drugi lokalni profil nije registrovan.");
    const drugiNapredak = await emitAck(treciSocket, "sacuvajCloudNapredak", {
        revizija: drugaRegistracija.profil.sinhronizacija.revizija,
        napredak: {
            verzija: 1,
            trofeji: [{ id: "t2", napredak: 4, preuzeto: true }],
            riznica: { dukati: 900, podaci: { teme: [{ id: "tema_zelena", kupljeno: true }] } },
            tokeni: { stanje: 3, datum: "test-drugi" },
            kvartal: { sezonskiPojmovi: 9, svaVremenaPojmovi: 31 },
            prijatelji: { lista: [], zahtevi: [] }
        }
    });
    proveri(drugiNapredak.uspeh === true, "Drugi lokalni napredak nije sačuvan.");

    const spojen = await poveziGoogle(treciSocket,true);
    proveri(spojen.playerId === playerId, "Pogrešan cilj spajanja.");
    const prviTrofeji = vezan.sinhronizacija.napredak.trofeji;
    const drugiTrofeji = drugiNapredak.sinhronizacija.napredak.trofeji;
    proveri([prviTrofeji,drugiTrofeji].every(lista => lista.some(t=>t.id==='d1' && t.napredak>0)),
        'Nema merljivog napretka za dukate.');
    const trofeji = spojen.sinhronizacija.napredak.trofeji || [];
    for (const t of [...vezan.sinhronizacija.napredak.trofeji || [], ...drugiNapredak.sinhronizacija.napredak.trofeji || []])
        proveri(trofeji.some(x => x.id === t.id && x.napredak >= t.napredak), "Izgubljeno ostvarenje.");
    const spojeniGost = await lab.igrac(drugaRegistracija.profil.playerId);
    proveri(spojeniGost.spojenUPlayerId === playerId, 'Veza spojenog gosta nije trajna.');
    await lab.stop();
    serverProces = await lab.start(pokreniServer);
    await izolacija.spreman(serverProces);
    const ponovo = await emitAck(await povezi(io),'prijavaGoogleNaloga',{googleUid});
    proveri(ponovo.uspeh && ponovo.profil.playerId===playerId && ponovo.profil.dukati===spojen.dukati &&
        ponovo.profil.tokeni===spojen.tokeni, 'Ponovljena prijava menja saldo.');
    const odbijen = await emitAck(await povezi(io),'prijavaProfila',{profilKljuc:drugiProfilKljuc});
    proveri(!odbijen.uspeh && odbijen.kod==='GOOGLE_PRIJAVA_OBAVEZNA','Spojeni gost je ponovo otvoren.');
} finally {
    await lab.kraj();
}
console.log('OK_INTEGRACIJA');
