'use strict';
const crypto = require('node:crypto');
const imena = require('./www/nadimak.js');
const filter = require('./www/chat-filter.js');

const otisak = tekst => crypto.createHash('sha256').update(tekst).digest('hex');
const nov = k => typeof k === 'string' && /^g2_[a-f0-9]{64}$/.test(k);
const odbij = (kod, poruka) => ({ uspeh: false, kod, poruka });
const zauzet = () => odbij('NADIMAK_ZAUZET', 'Taj nadimak je već zauzet.');
const pogresan = () => odbij('POGRESAN_PROFIL', 'Prijavi se ponovo.');
const drugi = () => odbij('GOST_POSTOJI', 'Uređaj već ima gosta. Potreban je sačuvani pristup ili prijava na povezani Google nalog.');
const google = () => odbij('GOOGLE_PRIJAVA_OBAVEZNA', 'Ovaj profil zahteva Google prijavu.');

async function proveriIme(Igrac, ime, izuzetak, izrazi) {
    const greska = imena.greska(ime);
    if (greska) return odbij('NEISPRAVAN_NADIMAK', greska);
    const rezervacijaImena = imena.kljuc(ime);
    if ([ime, rezervacijaImena].some(n => filter.maskirajNeprimerenTekst(n, izrazi).maskirano))
        return odbij('NEISPRAVAN_NADIMAK', 'Izaberi prikladan nadimak.');
    const ostali = izuzetak ? { _id: { $ne: izuzetak } } : {};
    if (await Igrac.exists({ ...ostali, rezervacijaImena })) return zauzet();
    // Zatečena imena ne prepisujemo. I sve njihove varijante ostaju rezervisane.
    const stari = Igrac.find({ ...ostali, rezervacijaImena: { $exists: false } }, 'nadimak').lean();
    for await (const p of stari.cursor()) {
        if (imena.kljuc(p.nadimak) === rezervacijaImena) return zauzet();
    }
    return null;
}

function povezi({ socket, Igrac, onlineIgraci, dozvoljenaPrijava, prijaviOnlineIgraca, obrisanProfil,
    podaciProfilaZaKlijenta, osigurajIdentitetIgraca, avatari, izrazi, osveziProfil, blokiran, usloviIgre = require('./uslovi').pravila() }) {
    let zauzeto = false, sledecaIzmena = 0;
    function obradi(dogadjaj, rad) {
        socket.on(dogadjaj, async (podaci, cb) => {
            if (typeof cb !== 'function') return;
            if (zauzeto) return cb(odbij('U_TOKU', 'Sačekaj prethodnu proveru.'));
            if (socket.odjavljen || socket.disconnected) return cb(pogresan());
            zauzeto = true;
            let odgovor;
            try {
                odgovor = await rad(podaci || {});
            } catch (e) {
                odgovor = e.code === 11000 && ['nadimak','nadimakNormalizovan','rezervacijaImena']
                    .some(k => e.keyPattern?.[k]) ? zauzet()
                    : odbij('GRESKA_SERVERA', 'Provera nije završena. Pokušaj ponovo.');
            } finally { zauzeto = false; }
            cb(odgovor);
        });
    }
    function otvori(p) {
        if (!p || !dozvoljenaPrijava(p)) return pogresan();
        if (p.googleUid || p.spojenUPlayerId) return google();
        prijaviOnlineIgraca(socket, p);
        return { uspeh: true, profil: podaciProfilaZaKlijenta(p) };
    }
    const uredjaj = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x) ? x : null;
    const naziv = nadimak => ({ nadimak, nadimakNormalizovan: nadimak.toLocaleLowerCase('sr'),
        rezervacijaImena: imena.kljuc(nadimak) });

    async function imaStarogGosta(oznaka) {
        // Pre nadogradnje uređaj može imati gosta bez nove rezervacije.
        // Provera ne otvara profil i ne izlaže nijedan podatak igrača.
        const stari = Igrac.find({ googleUid: null, spojenUPlayerId: null,
            dokazGosta: { $exists: false },
            $or: [{ profilKljuc: /^android_/ }, { povezaniProfilKljucevi: /^android_/ }]
        }, 'profilKljuc povezaniProfilKljucevi').lean();
        for await (const p of stari.cursor()) {
            if ([p.profilKljuc, ...(p.povezaniProfilKljucevi || [])]
                .some(k => k?.startsWith('android_') && otisak(k) === oznaka)) return true;
        }
        return false;
    }

    obradi('registrujProfil', async p => {
        if (p.izmenaPlayerId) return pogresan();
        if (!nov(p.profilKljuc)) return odbij('AZURIRAJ', 'Ažuriraj aplikaciju za registraciju.');
        // Jedinstveni indeksi moraju biti spremni pre prvog konkurentnog upisa.
        if (onlineIgraci[socket.id] && !p.uredjaj) return pogresan();
        await Igrac.init();
        const dokazGosta = otisak(p.profilKljuc);
        const postojeci = await Igrac.findOne({ dokazGosta });
        if (postojeci) return otvori(postojeci); // Izgubljena potvrda, bez izmene ili nove nagrade.
        if (onlineIgraci[socket.id]) return pogresan();
        const uredjajGosta = uredjaj(p.uredjaj);
        if (!uredjajGosta || uredjajGosta === p.profilKljuc.slice(3)) return pogresan();
        if (blokiran && (await blokiran('gost',dokazGosta) || await blokiran('uredjaj',uredjajGosta)))
            return odbij('OBRISAN','Nedavno obrisan profil. Za novi profil koristi nov pristup posle 24 sata.');
        if (await Igrac.exists({ uredjajGosta }) || await imaStarogGosta(uredjajGosta)) {
            const isti = await Igrac.findOne({ dokazGosta });
            return isti ? otvori(isti) : drugi();
        }
        if (!avatari.has(p.avatar)) return odbij('NEISPRAVAN_AVATAR', 'Izaberi avatar.');
        const ime = imena.ocisti(p.nadimak);
        const greska = await proveriIme(Igrac, ime, null, izrazi);
        if (greska) {
            const isti = await Igrac.findOne({ dokazGosta });
            return isti ? otvori(isti) : greska;
        }
        if (socket.odjavljen || socket.disconnected || onlineIgraci[socket.id]) return pogresan();
        const potvrdaUslova=usloviIgre.zapis(p.uslovi);
        if(!potvrdaUslova) return usloviIgre.odbij();
        try {
            return otvori(await Igrac.create({ ...naziv(ime), dokazGosta, uredjajGosta, avatar: p.avatar, ...potvrdaUslova }));
        } catch (e) {
            if (e.code !== 11000) throw e;
            const isti = await Igrac.findOne({ dokazGosta });
            if (isti) return otvori(isti);
            if (e.keyPattern?.uredjajGosta) return drugi();
            throw e;
        }
    });

    obradi('izmeniNadimak', async p => {
        const ja = onlineIgraci[socket.id];
        if (!ja || ja.playerId !== p.izmenaPlayerId) return pogresan();
        if (Date.now() < sledecaIzmena) return odbij('U_TOKU','Sačekaj trenutak pa pokušaj ponovo.');
        sledecaIzmena = Date.now() + 1000;
        const igrac = await Igrac.findById(ja.bazaId);
        if (!igrac || igrac.spojenUPlayerId || igrac.playerId !== ja.playerId) return pogresan();
        const ime = imena.ocisti(p.nadimak);
        if (ime !== igrac.nadimak) {
            const greska = await proveriIme(Igrac, ime, igrac._id, izrazi);
            if (greska) return greska;
            if (socket.odjavljen || onlineIgraci[socket.id] !== ja) return pogresan();
            Object.assign(igrac, naziv(ime));
            await igrac.save();
            for (const p of Object.values(onlineIgraci))
                if (p.playerId === igrac.playerId) p.ime = ime;
            osveziProfil?.(igrac, 'nadimak');
        }
        if (socket.odjavljen || onlineIgraci[socket.id] !== ja) return pogresan();
        return { uspeh: true, profil: { playerId: igrac.playerId, nadimak: igrac.nadimak } };
    });

    obradi('prijavaProfila', async p => {
        const k = p.profilKljuc;
        if (typeof k !== 'string' || !/^[a-zA-Z0-9_-]{16,100}$/.test(k)) return pogresan();
        let uslov = { dokazGosta: otisak(k) };
        let igrac = await Igrac.findOne(uslov);
        if (!igrac && !nov(k)) {
            uslov = { $or: [{ profilKljuc: k }, { povezaniProfilKljucevi: k }] };
            const kandidati = await Igrac.find(uslov).limit(2);
            if (kandidati.length > 1) return pogresan();
            igrac = kandidati[0];
        }
        if (!igrac && blokiran && await blokiran('gost',otisak(k))) {
            const rezultat = odbij('OBRISAN','Profil je trajno obrisan.');
            if (await obrisanProfil?.('gost',otisak(k),p.lokalniId)) rezultat.obrisanId = p.lokalniId;
            return rezultat;
        }
        if (!igrac) return odbij('PROFIL_NIJE_PRONADJEN', 'Profil nije pronađen.');
        if (!dozvoljenaPrijava(igrac)) return pogresan();
        if (igrac.googleUid || igrac.spojenUPlayerId) return google();
        osigurajIdentitetIgraca(igrac);
        if (!uslov.dokazGosta) {
            // Jednokratna zamena prethodno sačuvanog pristupa. Nikada po imenu.
            await Igrac.init();
            const oznaka = uredjaj(p.uredjaj);
            if (!nov(p.zamena) || !oznaka || igrac.dokazGosta ||
                (k.startsWith('android_') && otisak(k) !== oznaka)) return pogresan();
            // Čuvamo i otiske važećih nasumičnih ključeva drugih ranijih instalacija.
            const raniji = [igrac.profilKljuc, ...(igrac.povezaniProfilKljucevi || [])]
                .filter(x => x && x !== k && !x.startsWith('android_')).map(otisak);
            const upis = { dokazGosta: [...new Set([otisak(p.zamena), ...raniji])],
                playerId: igrac.playerId, poslednjaPrijava: new Date() };
            // Zatečeni zasebni gost zadržava pristup i kada uređaj već ima podrazumevanog gosta.
            if (!await Igrac.exists({ uredjajGosta: oznaka })) upis.uredjajGosta = oznaka;
            if (!dozvoljenaPrijava(igrac)) return pogresan();
            igrac = await Igrac.findOneAndUpdate({ ...uslov, _id: igrac._id, googleUid: null,
                spojenUPlayerId: null, dokazGosta: { $exists: false } },
                { $set: upis, $unset: { profilKljuc: 1, povezaniProfilKljucevi: 1 } }, { returnDocument: 'after' });
        } else if (!nov(k) && nov(p.zamena)) {
            if (!dozvoljenaPrijava(igrac)) return pogresan();
            igrac = await Igrac.findOneAndUpdate({ ...uslov, _id: igrac._id, googleUid: null,
                spojenUPlayerId: null }, { $set: { 'dokazGosta.$': otisak(p.zamena) } }, { returnDocument: 'after' });
        } else {
            igrac.poslednjaPrijava = new Date();
            await igrac.save();
        }
        return otvori(igrac);
    });
}
async function proveriGoogleRegistraciju(Igrac, podaci, avatari, izrazi) {
    if (!avatari.has(podaci.avatar)) return odbij('NEISPRAVAN_AVATAR', 'Izaberi avatar.');
    const nadimak = imena.ocisti(podaci.nadimak);
    await Igrac.init();
    const greska = await proveriIme(Igrac, nadimak, null, izrazi);
    return greska || { uspeh:true, polja: { nadimak, avatar:podaci.avatar,
        nadimakNormalizovan:nadimak.toLocaleLowerCase('sr'), rezervacijaImena:imena.kljuc(nadimak) } };
}

async function pronadjiIme(Igrac, ime) {
    const oblik = imena.ocisti(ime).toLocaleLowerCase('sr');
    const kljuc = imena.kljuc(ime);
    const izbor = [];
    const filter = { spojenUPlayerId:null, $or:[{rezervacijaImena:kljuc},{rezervacijaImena:{$exists:false}}] };
    for await (const p of Igrac.find(filter,'nadimak playerId').lean().cursor()) {
        if (!p.playerId || imena.kljuc(p.nadimak) !== kljuc) continue;
        if (p.nadimak === ime) return [{playerId:p.playerId, ime:p.nadimak}];
        izbor.push({playerId:p.playerId, ime:p.nadimak});
    }
    const isti = izbor.filter(p=>imena.ocisti(p.ime).toLocaleLowerCase('sr')===oblik);
    return isti.length ? isti : izbor;
}

module.exports = { pronadjiIme, povezi, proveriGoogleRegistraciju };
