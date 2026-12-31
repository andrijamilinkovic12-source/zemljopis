// Jedan poziv po profilu, prihvatanje samo sa uređaja kome je poziv poslat.
const { randomUUID } = require('node:crypto');

module.exports = function napraviPozive({ io, online, prijatelji, zauzet, naplatiGrupu, pokreni, trajanje = 30000,
    vezaZaPoziv,
    pregledPrisustva, pratiStatuse, slanja = new Map(), dozvoliSlanje = () => true, sada = Date.now }) {
    const pozivi = new Map();
    const obicanDuel = new Set();
    function prisutan(p) {
        return !!p && online[p.id] === p && io.sockets.sockets.get(p.id)?.connected;
    }
    function slobodan(p) {
        return prisutan(p) && !obicanDuel.has(p.playerId) && !zauzet(p);
    }
    function ukloni(poziv, poruka) {
        if (pozivi.get(poziv.od.playerId) !== poziv) return;
        clearTimeout(poziv.tajmer);
        for (const p of [poziv.od, poziv.za]) {
            pozivi.delete(p.playerId);
            if (poruka && prisutan(p)) io.to(p.id).emit('kviz:krajPoziva', { id: poziv.id, poruka });
        }
    }
    function prekini(socket, id, poruka = 'Poziv je otkazan.') {
        const p = online[socket.id];
        const z = slanja.get(p?.playerId);
        if (z && z.p === p && z.kviz && (!id || z.id === id)) {
            slanja.delete(p.playerId);
            return true;
        }
        const poziv = pozivi.get(online[socket.id]?.playerId);
        if (!poziv || (id && id !== poziv.id && !(poziv.od === p && id === poziv.zahtevId)) || ![poziv.od.id, poziv.za.id].includes(socket.id)) return;
        if (poziv.pokretanje) { poziv.prekinut = true; poziv.razlog = poruka; }
        else ukloni(poziv, poruka);
        return true;
    }
    vezaZaPoziv ??= id => Object.values(online).find(p => p.playerId === id && prisutan(p));
    function povezi(socket) {
        socket.on('kviz:prijatelji', async cb => {
            const ja = online[socket.id];
            if (typeof cb !== 'function') return;
            if (!ja) return cb(null);
            try {
                const lista = await prijatelji(ja);
                if (!prisutan(ja)) return cb(null);
                const presek = pregledPrisustva?.();
                const redovi = lista.map(p => {
                    if (presek) return { ...p, status:presek(p.playerId).status };
                    const uredjaj = Object.values(online).find(o => o.playerId === p.playerId);
                    return { ...p, status: !uredjaj ? 'offline' :
                        slobodan(uredjaj) && !slanja.has(p.playerId) && !pozivi.has(p.playerId) ? 'online' : 'zauzet' };
                });
                pratiStatuse?.(ja,redovi);
                cb(redovi);
            } catch { cb(null); }
        });
        socket.on('kviz:pozovi', async (d, cb) => {
            if (typeof cb !== 'function') return;
            const { playerId, zahtevId } = d || {};
            const od = online[socket.id];
            let za = vezaZaPoziv(playerId);
            const dostupni = () => od && za && od.playerId !== za.playerId &&
                [od, za].every(p => slobodan(p) && !pozivi.has(p.playerId));
            if (typeof zahtevId !== 'string' || !/^[\w-]{8,80}$/.test(zahtevId) || !dostupni() || slanja.has(od.playerId))
                return cb({ poruka: 'Igrač trenutno nije dostupan.' });
            const z = { p: od, id: zahtevId, kviz: true, cilj: playerId };
            slanja.set(od.playerId, z);
            let lista;
            try { lista = await prijatelji(od); } catch { lista = []; }
            if (slanja.get(od.playerId) !== z) return cb({ poruka: 'Slanje je prekinuto.' });
            slanja.delete(od.playerId);
            za = vezaZaPoziv(playerId);
            if (!lista.some(p => p.playerId === playerId) || !dostupni())
                return cb({ poruka: 'Prijatelj trenutno nije dostupan.' });
            if (!dozvoliSlanje(od.playerId)) return cb({ poruka: 'Sačekaj 3 sekunde između poziva.' });
            slanja.delete(za.playerId);
            const poziv = { id: randomUUID(), zahtevId, od, za, rok: sada() + trajanje };
            pozivi.set(od.playerId, poziv);
            pozivi.set(za.playerId, poziv);
            poziv.tajmer = setTimeout(() => ukloni(poziv, 'Vreme za odgovor je isteklo.'), trajanje);
            cb({ id: poziv.id, rok: poziv.rok });
            io.to(za.id).emit('kviz:poziv', { id: poziv.id, rok: poziv.rok, ime: od.ime, avatar: od.avatar });
        });
        socket.on('kviz:otkaziPoziv', (id, cb) => {
            const otkazano = typeof id === 'string' && !!id && !!prekini(socket, id);
            if (typeof cb === 'function') cb({ id, otkazano });
        });
        socket.on('kviz:odgovorPoziv', async d => {
            const { id, prihvati, nedostupan } = d || {};
            const za = online[socket.id];
            const poziv = pozivi.get(za?.playerId);
            if (!poziv || poziv.za !== za || poziv.id !== id || poziv.pokretanje || poziv.dopuna) return;
            if (sada() >= poziv.rok) return ukloni(poziv, 'Vreme za odgovor je isteklo.');
            if (prihvati !== true) return ukloni(poziv, nedostupan ? 'Prijatelj trenutno nije dostupan.' : 'Prijatelj je odbio poziv.');
            for (const p of [poziv.od, za]) io.to(p.id).emit('kviz:prihvacen', { id });
            return pripremi(poziv);
        });
        socket.on('kviz:nastaviDopunu', id => {
            const p = online[socket.id], v = pozivi.get(p?.playerId);
            if (!v || v.id !== id || v.dopuna !== p || v.pokretanje) return;
            if (sada() >= v.rokDopune) return ukloni(v, 'Vreme za dopunu je isteklo.');
            return pripremi(v);
        });
        async function pripremi(poziv) {
            const za = poziv.za;
            poziv.dopuna = null;
            poziv.pokretanje = true;
            if (!poziv.rokDopune) clearTimeout(poziv.tajmer);
            const par = [poziv.od, za];
            const provera = () => !poziv.prekinut && pozivi.get(za.playerId) === poziv && (!poziv.rokDopune || sada() < poziv.rokDopune) && par.every(slobodan);
            const poruka = 'Duel nije pokrenut.';
            try {
                if (!(await prijatelji(poziv.od)).some(p => p.playerId === za.playerId) || !provera())
                    throw new Error('Igrač više nije dostupan.');
                const ishod = await naplatiGrupu(par, provera, () => pokreni(par));
                if (!ishod.uspeh) {
                    if (!provera()) throw Error('Prekinut duel');
                    poziv.pokretanje = false;
                    poziv.dopuna = ishod.bezTokena;
                    poziv.rokDopune ??= sada() + 30000;
                    clearTimeout(poziv.tajmer);
                    poziv.tajmer = setTimeout(() => ukloni(poziv, 'Vreme za dopunu je isteklo.'), poziv.rokDopune - sada());
                    for (const p of par) io.to(p.id).emit('kviz:dopunaPoziva', {
                        id: poziv.id, rok: poziv.rokDopune, moja: p === poziv.dopuna
                    });
                    return;
                }
                ukloni(poziv);
            } catch {
                ukloni(poziv, poziv.razlog || poruka);
            }
        }
        socket.on('disconnecting', () => prekini(socket, null, 'Prijatelj je prekinuo vezu.'));
    }
    function razdvoji(a,b,poruka='Prijateljstvo je uklonjeno.') {
        for (const [id,drugi] of [[a,b],[b,a]]) {
            if (slanja.get(id)?.cilj === drugi) slanja.delete(id);
        }
        const v = pozivi.get(a);
        if (!v || pozivi.get(b) !== v) return;
        v.prekinut = true;
        ukloni(v,poruka);
    }
    return { razdvoji, povezi, prekini, obicanDuel, ima: id => pozivi.has(id) };
};
