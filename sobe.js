// Čekaonice postoje samo do serverskog početka prve runde.
const { randomUUID } = require('node:crypto');

module.exports = function napraviCekaonice({ io, sobe, online, igrac, prijatelji, zauzet,
    vezaZaPoziv,
    pokreni, slanja = new Map(), dozvoliSlanje = () => true, zakazi = setTimeout, sada = Date.now }) {
    const zahtevi = new Map(), pozivi = new Map();
    const zauzima = id => zahtevi.has(id) || pozivi.has(id);
    const prisutan = p => p && online[p.id] === p && io.sockets.sockets.get(p.id)?.connected;
    const slobodan = p => prisutan(p) && !zauzima(p.playerId) && !zauzet(p.playerId);
    const ceka = s => sobe[s.id] === s && s.status === 'cekanje';
    const spremna = s => ceka(s) && s.igraci.length >= 2 && s.igraci.length === s.maxIgraca;
    const posalji = (p, ime, paket) => io.to(p.id).emit(ime, paket);
    function nova(p, javna, maxIgraca) {
        const id = randomUUID();
        return sobe[id] = { id, host: p.id, hostIme: p.ime, javna, tipSobe: javna ? 'javna' : 'poziv',
            maxIgraca, igraci: [], status: 'cekanje', iskoriscenaSlova: [], trenutnaRunda: 0,
            odgovoriOveRunde: [], rundaZakljucena: false, pozivi: new Set() };
    }
    function dodaj(s, z) {
        z.soba = s;
        s.igraci.push({ ...igrac(z.p.id), zahtevId: z.id });
        io.sockets.sockets.get(z.p.id).join(s.id);
    }
    function osvezi(s, poruka = '') {
        if (!ceka(s)) return;
        for (const i of s.igraci) posalji(i, 'cekanjeSobe', {
            zahtevId: i.zahtevId, kodSobe: s.id, javna: s.javna, domacin: !s.javna && i.id === s.host,
            rok: s.cekaDopunu ? s.rokDopune : Math.max(0, ...Array.from(s.pozivi, v => v.rok)),
            broj: s.igraci.length, max: s.maxIgraca, poruka, pozivi: s.pozivi.size,
            spremna: spremna(s) && !s.naplataTokenaUToku && !s.cekaDopunu
        });
    }
    function ukloniPoziv(v, poruka) {
        clearTimeout(v.tajmer);
        const zahtev = zahtevi.get(v.p.playerId);
        if (poruka && zahtev?.poziv === v) {
            zahtevi.delete(v.p.playerId);
            posalji(v.p, 'sobaZatvorena', { zahtevId: zahtev.id, poruka });
        }
        pozivi.delete(v.p.playerId);
        v.soba.pozivi.delete(v);
        if (poruka) posalji(v.p, 'pozivUSobuOtkazan', { pozivId: v.id, poruka });
    }
    function ukloniClana(s, i, poruka) {
        zahtevi.delete(i.playerId);
        io.sockets.sockets.get(i.id)?.leave(s.id);
        if (poruka) posalji(i, 'sobaZatvorena', { zahtevId: i.zahtevId, poruka });
    }
    function zatvori(s, poruka) {
        clearTimeout(s.tajmerDopune);
        clearTimeout(s.start);
        delete sobe[s.id];
        for (const v of s.pozivi) ukloniPoziv(v, poruka);
        for (const i of s.igraci) ukloniClana(s, i, poruka);
    }
    function smanji(s, poruka) {
        s.maxIgraca = s.igraci.length + s.pozivi.size;
        if (s.maxIgraca < 2) zatvori(s, poruka + ' Nema drugih igrača.');
        else osvezi(s, poruka);
    }
    function odbij(v, poruka) {
        if (v && pozivi.get(v.p.playerId) === v) {
            ukloniPoziv(v, poruka);
            smanji(v.soba, poruka);
        }
    }
    function napusti(p, id) {
        const uSlanju = slanja.get(p?.playerId);
        if (uSlanju && uSlanju.p === p && !uSlanju.kviz && uSlanju.id === id) {
            slanja.delete(p.playerId);
            return true;
        }
        const z = zahtevi.get(p?.playerId);
        if (!z || z.p !== p || z.id !== id) return false;
        const s = z.soba;
        if (!s) { zahtevi.delete(p.playerId); return true; }
        if (!ceka(s)) return false;
        clearTimeout(s.start);
        if (s.cekaDopunu && !s.javna && s.cekaDopunu.id !== p.id) {
            s.cekaDopunu.igraci = s.cekaDopunu.igraci.filter(i => i.id !== p.id);
        } else {
            clearTimeout(s.tajmerDopune);
            s.rokDopune = s.cekaDopunu = null;
        }
        const i = s.igraci.find(i => i.id === p.id);
        s.igraci.splice(s.igraci.indexOf(i), 1);
        ukloniClana(s, i);
        if (!s.igraci.length || (!s.javna && s.host === p.id)) zatvori(s, 'Domaćin je zatvorio sobu.');
        else if (s.javna) osvezi(s, 'Igrač je odustao. Čekamo zamenu.');
        else smanji(s, 'Igrač je napustio sobu.');
        return true;
    }
    function prekini(p) {
        if (!p) return;
        const uSlanju = slanja.get(p.playerId);
        if (uSlanju?.p === p && !uSlanju.kviz) slanja.delete(p.playerId);
        const v = pozivi.get(p.playerId);
        if (v?.p === p) odbij(v, 'Pozvani igrač više nije dostupan.');
        const z = zahtevi.get(p.playerId);
        if (z && napusti(p, z.id)) posalji(p, 'sobaZatvorena', { zahtevId: z.id, poruka: 'Čekanje je prekinuto.' });
    }
    function pocela(s) {
        clearTimeout(s.tajmerDopune);
        for (const i of s.igraci) zahtevi.delete(i.playerId);
    }
    function automatski(s) {
        clearTimeout(s.start);
        if (!s.javna || !spremna(s) || s.cekaDopunu || s.naplataTokenaUToku) return;
        s.start = zakazi(() => {
            if (spremna(s) && !s.cekaDopunu) return pokreni(s);
        }, 1500);
    }
    vezaZaPoziv ??= id => Object.values(online).find(p => p.playerId === id && slobodan(p));
    function povezi(socket) {
        const ja = () => online[socket.id];
        function zahtev(id, cb, poziv) {
            const p = ja();
            if (typeof cb !== 'function') return;
            if (typeof id !== 'string' || !/^[\w-]{8,80}$/.test(id) || !prisutan(p) ||
                (poziv ? poziv.p !== p || zauzet(p.playerId) || zahtevi.has(p.playerId) : !slobodan(p))) {
                cb({ uspeh: false, poruka: 'Proveri vezu, poziv ili aktivan meč.' });
                return;
            }
            const z = { id, p, poziv };
            zahtevi.set(p.playerId, z);
            return z;
        }
        socket.on('traziJavnuSobu', (d, cb) => {
            const n = d?.brojIgraca;
            if (typeof cb !== 'function') return;
            if (!Number.isInteger(n) || n < 2 || n > 5) return cb?.({ uspeh: false });
            const z = zahtev(d.zahtevId, cb);
            if (!z) return;
            const s = Object.values(sobe).find(s => s.javna && ceka(s) && s.maxIgraca === n &&
                s.igraci.length < n && !s.naplataTokenaUToku) || nova(z.p, true, n);
            dodaj(s, z);
            cb({ uspeh: true, kodSobe: s.id });
            osvezi(s);
            automatski(s);
        });
        socket.on('kreirajSobuIPozovi', async (d, cb) => {
            if (typeof cb !== 'function') return;
            if (!Array.isArray(d?.pozvani) || !d.pozvani.length || d.pozvani.length > 4 ||
                d.pozvani.some(id => typeof id !== 'string')) return cb?.({ uspeh: false });
            const z = zahtev(d.zahtevId, cb);
            if (!z) return;
            zahtevi.delete(z.p.playerId);
            if (slanja.has(z.p.playerId)) return cb({ uspeh: false, poruka: 'Slanje je već u toku.' });
            z.ciljevi = new Set(d.pozvani);
            slanja.set(z.p.playerId, z);
            let lista;
            try { lista = await prijatelji(z.p); } catch { lista = []; }
            if (slanja.get(z.p.playerId) !== z) return cb({ uspeh: false });
            slanja.delete(z.p.playerId);
            const ciljevi = [...z.ciljevi].map(id => lista.some(i => i.playerId === id) &&
                vezaZaPoziv(id)).filter(p => p && slobodan(p));
            if (d.ceoIzbor === true && ciljevi.length !== new Set(d.pozvani).size) {
                return cb({uspeh:false,poruka:'Dostupnost prijatelja se promenila. Niko nije pozvan. Proveri izbor i pokušaj ponovo.'});
            }
            if (!ciljevi.length || !slobodan(z.p)) {
                return cb({ uspeh: false, poruka: 'Nijedan izabrani prijatelj nije dostupan.' });
            }
            if (!dozvoliSlanje(z.p.playerId)) return cb({ uspeh: false, poruka: 'Sačekaj 3 sekunde između poziva.' });
            zahtevi.set(z.p.playerId, z);
            const s = nova(z.p, false, ciljevi.length + 1);
            dodaj(s, z);
            cb({ uspeh: true, kodSobe: s.id });
            for (const p of ciljevi) {
                slanja.delete(p.playerId);
                const v = { id: randomUUID(), p, soba: s, rok: sada() + 30000 };
                pozivi.set(p.playerId, v);
                s.pozivi.add(v);
                v.tajmer = zakazi(() => odbij(v, 'Vreme za odgovor je isteklo.'), 30000);
                posalji(p, 'pozivUSobu', { pozivId: v.id, hostIme: s.hostIme, rok: v.rok });
            }
            osvezi(s, ciljevi.length < d.pozvani.length ? 'Neki prijatelji nisu dostupni.' : '');
        });
        socket.on('prihvatiPozivUSobu', async (d, cb) => {
            if (typeof cb !== 'function') return;
            const p = ja(), v = pozivi.get(p?.playerId);
            if (!v || v.id !== d?.pozivId) return cb?.({ uspeh: false, poruka: 'Poziv više ne važi.' });
            const z = zahtev(d.zahtevId, cb, v);
            if (!z) return;
            const s = v.soba;
            let lista;
            try { lista = await prijatelji(p); } catch { lista = []; }
            if (zahtevi.get(p.playerId) !== z) return cb({ uspeh: false });
            if (pozivi.get(p.playerId) !== v || sada() >= v.rok || !ceka(s) || !prisutan(p) ||
                !lista.some(i => i.playerId === s.igraci[0].playerId)) {
                zahtevi.delete(p.playerId);
                odbij(v, 'Poziv više ne važi.');
                return cb({ uspeh: false, poruka: 'Poziv više ne važi.' });
            }
            ukloniPoziv(v);
            dodaj(s, z);
            cb({ uspeh: true, kodSobe: s.id });
            osvezi(s, 'Prijatelj je prihvatio poziv.');
        });
        socket.on('odbijPozivUSobu', d => {
            const v = pozivi.get(ja()?.playerId);
            if (v && v.p === ja() && v.id === d?.pozivId) odbij(v, d.nedostupan ? 'Prijatelj trenutno nije dostupan.' : 'Prijatelj je odbio poziv.');
        });
        socket.on('otkaziCekanjeSobe', (id, cb) => {
            const p = ja(), v = pozivi.get(p?.playerId);
            const otkazano = napusti(p, id);
            if (otkazano && v) odbij(v, 'Poziv je otkazan.');
            if (typeof cb === 'function') cb({ zahtevId: id, otkazano });
        });
        socket.on('pokreniIgru', id => {
            const s = zahtevi.get(ja()?.playerId)?.soba;
            if (s && s.id === id && !s.javna && s.host === socket.id && !s.pozivi.size &&
                spremna(s) && !s.cekaDopunu) return pokreni(s);
        });
    }
    function razdvoji(a,b) {
        for (const [id,drugi] of [[a,b],[b,a]]) {
            slanja.get(id)?.ciljevi?.delete(drugi);
            const s = zahtevi.get(id)?.soba;
            if (!s || s.javna || !ceka(s) || s.igraci[0]?.playerId !== id) continue;
            const v = pozivi.get(drugi);
            if (v?.soba === s) odbij(v, 'Prijateljstvo je uklonjeno.');
            const z = zahtevi.get(drugi);
            if (z?.soba === s && napusti(z.p,z.id))
                posalji(z.p,'sobaZatvorena',{zahtevId:z.id,poruka:'Prijateljstvo je uklonjeno.'});
        }
    }
    return { razdvoji, povezi, zauzima, prekini, pocela, osvezi, zatvori };
};
