// Jedan poziv po profilu, prihvatanje samo sa uređaja kome je poziv poslat.
const { randomUUID } = require('node:crypto');

module.exports = function napraviPozive({ io, online, prijatelji, zauzet, naplati, vrati, osveziTokene, pokreni, trajanje = 30000 }) {
    const pozivi = new Map();
    const obicanDuel = new Set();
    function prisutan(p) {
        return !!p && online[p.id] === p && io.sockets.sockets.get(p.id)?.connected;
    }
    function slobodan(p) {
        return prisutan(p) && !obicanDuel.has(p.playerId) && !zauzet(p);
    }
    function ukloni(poziv, poruka, bezTokena) {
        if (pozivi.get(poziv.od.playerId) !== poziv) return;
        clearTimeout(poziv.tajmer);
        for (const p of [poziv.od, poziv.za]) {
            pozivi.delete(p.playerId);
            if (poruka && prisutan(p)) io.to(p.id).emit('kviz:krajPoziva', p === bezTokena
                ? { id: poziv.id, kod: 'NEMA_TOKENA', poruka: 'Nemaš token za Zemljopis kviz.' }
                : { id: poziv.id, poruka });
        }
    }
    function prekini(socket, id, poruka = 'Poziv je otkazan.') {
        const poziv = pozivi.get(online[socket.id]?.playerId);
        if (!poziv || (id && id !== poziv.id) || ![poziv.od.id, poziv.za.id].includes(socket.id)) return;
        if (poziv.pokretanje) poziv.prekinut = true;
        else ukloni(poziv, poruka);
    }
    function povezi(socket) {
        socket.on('kviz:prijatelji', async cb => {
            const ja = online[socket.id];
            if (typeof cb !== 'function') return;
            if (!ja) return cb(null);
            try {
                const lista = await prijatelji(ja);
                if (!prisutan(ja)) return cb(null);
                cb(lista.map(p => {
                    const uredjaj = Object.values(online).find(o => o.playerId === p.playerId);
                    return { ...p, status: !uredjaj ? 'offline' :
                        slobodan(uredjaj) && !pozivi.has(p.playerId) ? 'online' : 'zauzet' };
                }));
            } catch { cb(null); }
        });
        socket.on('kviz:pozovi', async (playerId, cb) => {
            if (typeof cb !== 'function') return;
            const od = online[socket.id];
            const za = Object.values(online).find(p => p.playerId === playerId);
            const dostupni = () => od && za && od.playerId !== za.playerId &&
                [od, za].every(p => slobodan(p) && !pozivi.has(p.playerId));
            if (!dostupni()) return cb({ poruka: 'Igrač trenutno nije dostupan.' });
            if (Date.now() < (socket.data.sledeciPoziv || 0)) return cb({ poruka: 'Sačekaj trenutak pre sledećeg poziva.' });
            socket.data.sledeciPoziv = Date.now() + 3000;
            try {
                const lista = await prijatelji(od);
                if (!lista.some(p => p.playerId === playerId) || !dostupni())
                    return cb({ poruka: 'Prijatelj trenutno nije dostupan.' });
                const poziv = { id: randomUUID(), od, za };
                pozivi.set(od.playerId, poziv);
                pozivi.set(za.playerId, poziv);
                poziv.tajmer = setTimeout(() => ukloni(poziv, 'Vreme za odgovor je isteklo.'), trajanje);
                cb({ id: poziv.id });
                io.to(za.id).emit('kviz:poziv', { id: poziv.id, ime: od.ime, avatar: od.avatar });
            } catch { cb({ poruka: 'Slanje poziva nije uspelo.' }); }
        });
        socket.on('kviz:otkaziPoziv', id => {
            if (typeof id === 'string' && id) prekini(socket, id);
        });
        socket.on('kviz:odgovorPoziv', async ({ id, prihvati } = {}) => {
            const za = online[socket.id];
            const poziv = pozivi.get(za?.playerId);
            if (!poziv || poziv.za !== za || poziv.id !== id || poziv.pokretanje) return;
            if (prihvati !== true) return ukloni(poziv, 'Poziv nije prihvaćen.');
            poziv.pokretanje = true;
            clearTimeout(poziv.tajmer);
            const par = [poziv.od, za], naplaceni = [];
            const provera = () => !poziv.prekinut && par.every(slobodan);
            let bezTokena;
            let poruka = 'Duel nije pokrenut.';
            try {
                if (!(await prijatelji(poziv.od)).some(p => p.playerId === za.playerId) || !provera())
                    throw new Error('Igrač više nije dostupan.');
                for (const p of par) {
                    const stanje = await naplati(p.bazaId);
                    if (!stanje) {
                        bezTokena = p;
                        poruka = 'Prijatelj nema token za duel. Tvoj token nije potrošen.';
                        throw new Error(poruka);
                    }
                    naplaceni.push({ p, stanje });
                    if (!provera()) throw new Error('Prekid poziva');
                }
                pokreni(par);
                ukloni(poziv);
                for (const { p, stanje } of naplaceni) osveziTokene(p.id, stanje);
            } catch {
                for (const { p } of naplaceni) {
                    try {
                        const stanje = await vrati(p.bazaId);
                        if (prisutan(p)) osveziTokene(p.id, stanje);
                    } catch (error) { console.error('Neuspešno vraćanje tokena za kviz', error); }
                }
                ukloni(poziv, poruka, bezTokena);
            }
        });
        socket.on('disconnecting', () => prekini(socket, null, 'Prijatelj je prekinuo vezu.'));
    }
    return { povezi, prekini, obicanDuel, ima: id => pozivi.has(id) };
};
