// Rokovi pripadaju serveru. Ni jedan tajmer partije se ne pauzira.
module.exports = function povratak({ sobe, kvizSobe, online, io, sada = Date.now,
    zakazi = setTimeout, otkazi = clearTimeout }) {
    const prekidi = new Map();
    const pozadine = new Map();
    const pauze = new WeakMap();
    const ishodi = new Map();
    const aktivan = id => [...Object.values(sobe), ...Object.values(kvizSobe)]
        .find(s => s.status === 'u_igri' && s.igraci.some(i => i.playerId === id));
    const pripada = (s, p) => p && s?.igraci.find(i => i.id === p.id && i.playerId === p.playerId);
    function zabelezi(id, poruka) {
        ishodi.set(id, poruka);
        zakazi(() => { if (ishodi.get(id) === poruka) ishodi.delete(id); }, 120000).unref?.();
    }
    function otkaziPrekid(id) {
        const stari = prekidi.get(id);
        if (stari) otkazi(stari.tajmer);
        prekidi.delete(id);
    }
    function skiniPozadinu(id) {
        const stara = pozadine.get(id);
        if (stara) {
            otkazi(stara.tajmer);
            otkazi(stara.prag);
        }
        pozadine.delete(id);
    }
    // Jedan neprekinut izlazak preko više pitanja. Vreme pregleda se ne računa.
    function pauziraj(i) {
        const z = pozadine.get(i.playerId);
        if (z?.i === i) {
            pauze.set(i, { trajanje:Math.max(0,Math.min(sada(),z.kraj)-z.od), upozoren:z.upozoren, napusti:z.napusti });
            skiniPozadinu(i.playerId);
        }
    }
    function nastavi(s,i) {
        const stara = pauze.get(i);
        if (!stara) return;
        const pocetak = kvizSobe[s.id] === s ? s.pocetakPitanjaAt : s.pocetakRundeAt;
        pokreni(s,i,stara.napusti,pocetak);
    }
    function ukloni(i) {
        pauze.delete(i);
        otkaziPrekid(i.playerId);
        skiniPozadinu(i.playerId);
    }
    // Rokovi odgovora se ne produžavaju. Samo odluka o završetku čeka prisutnog igrača.
    function odlozi(s, zavrsi) {
        if (!s.igraci.length || !s.igraci.every(i => prekidi.get(i.playerId)?.s === s)) return false;
        s.cekaPovratak = zavrsi;
        return true;
    }
    function kraj(s) {
        s.cekaPovratak = null;
        if (!s.igraci.length) {
            for (const id of s.istekliIgraci || []) {
                if (ishodi.get(id) === 'Isteklo je vreme za povratak. Napustio/la si meč.')
                    zabelezi(id,'Isteklo je vreme za povratak. Meč je završen bez pobednika.');
            }
        }
        for (const i of s.igraci) {
            if (prekidi.has(i.playerId)) {
                const pobede = s.pobednikPlayerIds || [];
                zabelezi(i.playerId, !pobede.length ? 'Meč je završen nerešeno.' :
                    pobede.includes(i.playerId) ? 'Meč je završen pobedom.' : 'Meč je završen porazom.');
            }
            ukloni(i);
        }
    }
    function prekini(p, napusti) {
        const s = p && aktivan(p.playerId);
        const i = pripada(s, p);
        if (!i) return false;
        if (prekidi.get(p.playerId)?.i === i) return true;
        // Posle gubitka veze ne računamo vreme bez mreže kao boravak u pozadini.
        if (!proveri(i)) {
            zabelezi(i.playerId, 'Meč je napušten zbog izlaska iz aplikacije.');
            return true;
        }
        pauze.delete(i);
        skiniPozadinu(p.playerId);
        const doAt = sada() + 20000;
        const istek = () => {
            if (prekidi.get(p.playerId)?.i !== i || i.id !== p.id) return;
            ukloni(i);
            if (s.status !== 'u_igri' || !s.igraci.includes(i)) return;
            (s.istekliIgraci ??= new Set()).add(i.playerId);
            zabelezi(i.playerId, 'Isteklo je vreme za povratak. Napustio/la si meč.');
            napusti('diskonekt');
        };
        prekidi.set(p.playerId, { s, i, doAt, istek, napusti, tajmer: zakazi(istek, 20000) });
        io.to(s.id).emit('vezaMeca', { tip: 'prekid', doAt, serverVreme: sada(), id: i.id });
        return true;
    }
    function proveri(i) {
        const z = pozadine.get(i.playerId);
        if (!z || z.i !== i) return true;
        if (z.s.status !== 'u_igri' || !z.s.igraci.includes(i)) {
            skiniPozadinu(i.playerId);
            return true;
        }
        const trajanje = Math.min(sada(),z.kraj) - z.od;
        if (trajanje < 2000) return true;
        if (trajanje >= 7000 || (!z.upozoren && i.upozorenja)) {
            ukloni(i);
            io.to(i.id).emit('izbacenPozadina', { sobaId:z.s.id, partijaId:z.s.partijaId });
            z.napusti('anti_cit');
            return false;
        }
        if (!z.upozoren) {
            z.upozoren = true;
            i.upozorenja = 1;
            io.to(i.id).emit('upozorenjePozadina', { sobaId:z.s.id, partijaId:z.s.partijaId });
        }
        return true;
    }
    function pozadina(p, d, napusti) {
        const s = p && aktivan(p.playerId);
        const i = pripada(s,p);
        if (!i || s.testBot || s.vrstaMeca === 'trening' || prekidi.has(i.playerId) ||
            typeof d?.skriven !== 'boolean' || (d.sobaId && d.sobaId !== s.id)) return;
        const kviz = kvizSobe[s.id] === s;
        const runda = kviz ? s.paketPitanja?.runda?.id : s.rundaId;
        if (!runda || d.rundaId !== runda) return;
        if (!d.skriven) {
            pauze.delete(i);
            proveri(i);
            skiniPozadinu(i.playerId);
            return;
        }
        if (pozadine.has(i.playerId) || s.rundaZakljucena ||
            (kviz ? s.odgovori?.[i.id] : i.spremniOdgovori) ||
            sada() < (kviz ? s.pocetakPitanjaAt : s.pocetakRundeAt) || sada() >= s.krajRundeAt) return;
        pokreni(s,i,napusti,sada());
    }
    function pokreni(s,i,napusti,pocetak) {
        const stara = pauze.get(i);
        pauze.delete(i);
        const z = { i, s, od:pocetak-(stara?.trajanje || 0), kraj:s.krajRundeAt, napusti, upozoren:stara?.upozoren };
        pozadine.set(i.playerId,z);
        const proveriRok = () => { if (pozadine.get(i.playerId) === z) proveri(i); };
        if (!z.upozoren) z.prag = zakazi(proveriRok,Math.max(0,z.od+2000-sada()));
        z.tajmer = zakazi(proveriRok,Math.max(0,z.od+7000-sada()));
    }
    function vrati(socket) {
        const p = online[socket.id];
        if (!p) return;
        const id = p.playerId;
        const prekid = prekidi.get(id);
        if (prekid) {
            for (const drugi of [...prekidi.values()])
                if (drugi.s === prekid.s && sada() >= drugi.doAt) drugi.istek();
        }
        const s = aktivan(id);
        if (!s || prekidi.get(id)?.s !== s) {
            const poruka = ishodi.get(id);
            ishodi.delete(id);
            return socket.emit('stanjeMeca', { poruka, zauzet: !!s });
        }
        const i = prekid.i;
        if (String(p.bazaId) !== String(i.bazaId)) return;
        if (socket.odustaoOffline === s.id) {
            socket.odustaoOffline = null;
            ukloni(i);
            prekid.napusti('napustio');
            return socket.emit('stanjeMeca', { poruka:'Napuštanje meča je potvrđeno.' });
        }
        const stari = i.id;
        otkaziPrekid(id);
        i.id = socket.id;
        if (s.host === stari) s.host = i.id;
        if (s.odgovori?.[stari]) {
            s.odgovori[i.id] = s.odgovori[stari];
            delete s.odgovori[stari];
        }
        for (const o of s.odgovoriOveRunde || []) if (o.idIgraca === stari) o.idIgraca = i.id;
        io.to(s.id).emit('vezaMeca', { tip: 'povratak', id: stari, novi: i.id });
        if (s.cekaPovratak) {
            const zavrsi = s.cekaPovratak;
            s.cekaPovratak = null;
            zavrsi();
            if (s.status === 'zavrsena') {
                const pobede = s.pobednikPlayerIds || [];
                return socket.emit('stanjeMeca', { poruka: !pobede.length ? 'Meč je završen nerešeno.' :
                    pobede.includes(id) ? 'Meč je završen pobedom.' : 'Meč je završen porazom.' });
            }
        }
        socket.join(s.id);
        const podaci = { sobaId: s.id, partijaId: s.partijaId, serverVreme: sada(), upozorenja:i.upozorenja || 0 };
        if (kvizSobe[s.id] === s) {
            const javni = ({ playerId, ime, avatar }) => ({ playerId, ime, avatar });
            return socket.emit('stanjeMeca', { ...podaci, mod: 'kviz', vrstaMeca: s.vrstaMeca, testBot: !!s.testBot, ja: javni(i),
                protivnik: javni(s.igraci.find(drugi => drugi !== i)), prijateljski: s.prijateljski,
                pocetakMecaAt: s.pocetakMecaAt, pitanje: s.paketPitanja, tragovi: s.tragovi,
                odgovor: s.odgovori?.[i.id]?.odgovor, pregled: s.pregled,
                istorija: s.istorija, zbir: s.rezultati });
        }
        const bodovi = s.rundaZakljucena ? s.preRunde : s.serverPoeni;
        const tabela = s.igraci.map(x => ({ id: x.id, ime: x.ime, poeni: bodovi?.[x.playerId] || 0,
            tacniPojmovi: Object.entries(s.tacniPoRundama?.[x.playerId] || {})
                .reduce((n,[r,v]) => n + (+r < s.trenutnaRunda ? v : 0), 0) }));
        socket.emit('stanjeMeca', { ...podaci, mod: 'multi', tabela, runda: s.trenutnaRunda,
            slovo: s.zadatoSlovo, rundaId: s.rundaId, javna: s.javna, tipSobe: s.tipSobe,
            pocetakRundeAt: s.pocetakRundeAt, krajRundeAt: s.krajRundeAt,
            poslato: i.spremniOdgovori,
            odgovori: s.odgovoriOveRunde.find(o => o.idIgraca === i.id)?.odgovori,
            pregled: s.rundaZakljucena ? s.odgovoriOveRunde : null,
            sledecaRundaPocinjeAt: s.sledecaRundaPocinjeAt });
    }
    return { aktivan, odlozi, proveri, pauziraj, nastavi, prekini, vrati, pozadina, ukloni, kraj, skiniPozadinu, prekidi };
};
