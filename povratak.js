// Rokovi pripadaju serveru. Ni jedan tajmer partije se ne pauzira.
module.exports = function povratak({ sobe, kvizSobe, online, io, sada = Date.now,
    zakazi = setTimeout, otkazi = clearTimeout }) {
    const prekidi = new Map();
    const pozadine = new Map();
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
        if (stara) otkazi(stara.tajmer);
        pozadine.delete(id);
    }
    function ukloni(i) {
        otkaziPrekid(i.playerId);
        skiniPozadinu(i.playerId);
    }
    function kraj(s) {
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
        const doAt = sada() + 20000;
        const istek = () => {
            if (prekidi.get(p.playerId)?.i !== i || i.id !== p.id) return;
            ukloni(i);
            if (s.status !== 'u_igri' || !s.igraci.includes(i)) return;
            zabelezi(i.playerId, 'Isteklo je vreme za povratak. Napustio/la si meč.');
            napusti('diskonekt');
        };
        prekidi.set(p.playerId, { s, i, doAt, istek, tajmer: zakazi(istek, 20000) });
        io.to(s.id).emit('vezaMeca', { tip: 'prekid', doAt, serverVreme: sada(), id: i.id });
        return true;
    }
    function pozadina(p, dogadjaj, napusti) {
        const s = p && aktivan(p.playerId);
        const i = pripada(s, p);
        if (!i || s !== sobe[s.id] || s.rundaId !== dogadjaj?.rundaId) return;
        const stara = pozadine.get(p.playerId);
        if (!dogadjaj.skriven) {
            if (stara && sada() >= stara.doAt) stara.istek();
            else skiniPozadinu(p.playerId);
            return;
        }
        if (stara || s.rundaZakljucena || i.spremniOdgovori ||
            sada() < s.pocetakRundeAt || sada() >= s.krajRundeAt) return;
        const istek = () => {
            if (!pozadine.has(i.playerId) || s.status !== 'u_igri' || !s.igraci.includes(i)) return;
            ukloni(i);
            io.to(i.id).emit('izbacenPozadina');
            zabelezi(i.playerId, 'Meč je napušten zbog izlaska iz aplikacije.');
            napusti('anti_cit');
        };
        const doAt = sada() + 7000;
        pozadine.set(i.playerId, { istek, doAt, tajmer: zakazi(istek, 7000) });
        i.upozorenja = (i.upozorenja || 0) + 1;
        if (i.upozorenja >= 2) istek();
    }
    function vrati(socket) {
        const p = online[socket.id];
        if (!p) return;
        const id = p.playerId;
        const prekid = prekidi.get(id);
        const bg = pozadine.get(id);
        if (bg && sada() >= bg.doAt) bg.istek();
        if (prekid && sada() >= prekid.doAt) prekid.istek();
        const s = aktivan(id);
        if (!s || prekidi.get(id)?.s !== s) {
            const poruka = ishodi.get(id);
            ishodi.delete(id);
            return socket.emit('stanjeMeca', { poruka, zauzet: !!s });
        }
        const i = prekid.i;
        if (String(p.bazaId) !== String(i.bazaId)) return;
        const stari = i.id;
        otkaziPrekid(id);
        i.id = socket.id;
        if (s.host === stari) s.host = i.id;
        socket.join(s.id);
        if (s.odgovori?.[stari]) {
            s.odgovori[i.id] = s.odgovori[stari];
            delete s.odgovori[stari];
        }
        for (const o of s.odgovoriOveRunde || []) if (o.idIgraca === stari) o.idIgraca = i.id;
        io.to(s.id).emit('vezaMeca', { tip: 'povratak', id: stari, novi: i.id });
        const podaci = { sobaId: s.id, partijaId: s.partijaId, serverVreme: sada() };
        if (kvizSobe[s.id] === s) {
            const javni = ({ playerId, ime, avatar }) => ({ playerId, ime, avatar });
            return socket.emit('stanjeMeca', { ...podaci, mod: 'kviz', ja: javni(i),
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
            upozorenja: i.upozorenja, poslato: i.spremniOdgovori,
            odgovori: s.odgovoriOveRunde.find(o => o.idIgraca === i.id)?.odgovori,
            pregled: s.rundaZakljucena ? s.odgovoriOveRunde : null,
            sledecaRundaPocinjeAt: s.sledecaRundaPocinjeAt });
    }
    return { aktivan, prekini, vrati, pozadina, ukloni, kraj, skiniPozadinu, prekidi };
};
