'use strict';

// Ključevi su isključivo statičke poruke iz izvora. Ne prosleđivati objekte grešaka.
function zapisnik(izlaz = console, sada = Date.now) {
    const poslednji = new Map();
    function upisi(nivo, poruka, brojevi) {
        if (typeof poruka !== 'string') return;
        const t = sada(), k = nivo + poruka, red = poslednji.get(k);
        if (red && t - red.od < 60000) { red.broj++; return; }
        if (!red && poslednji.size >= 128) poslednji.delete(poslednji.keys().next().value);
        poslednji.set(k, {od:t, broj:0});
        const podaci = {};
        for (const ime of ['trajanjeMs','preskoceno','ishoda','put','gresaka']) {
            if (Number.isSafeInteger(brojevi?.[ime])) podaci[ime] = brojevi[ime];
        }
        if (red?.broj) podaci.ponavljanja = red.broj;
        izlaz[nivo](poruka, ...(Object.keys(podaci).length ? [podaci] : []));
    }
    return {
        log: p => upisi('log',p), warn: (p,b) => upisi('warn',p,b), error: p => upisi('error',p)
    };
}

const novi = new Set(['traziJavnuSobu','kreirajSobuIPozovi','prihvatiPozivUSobu','pokreniIgru',
    'nastaviPosleDopune','kviz:traziMec','kviz:trening','kviz:pozovi','kviz:odgovorPoziv',
    'kviz:nastaviDopunu','potrosiTokenZaSolo','dnevniIzazovPokreni']);

function radServera(log) {
    const poslovi = new Set();
    let gasenje = false;
    function prati(p) {
        if (!p || typeof p.then !== 'function') return p;
        poslovi.add(p);
        const kraj = () => poslovi.delete(p);
        p.then(kraj, kraj);
        return p;
    }
    function prijem([ime,...args], dalje) {
        if (!gasenje || !novi.has(ime)) return dalje();
        const cb = args.at(-1);
        if (typeof cb === 'function') cb({uspeh:false,kod:'SERVER_PAUZA',poruka:'Server se ponovo pokreće.'});
    }
    function povezi(socket) {
        socket.use(prijem);
        // Pratimo i asinhrone obrađivače koje registruju moduli profila i soba.
        const on = socket.on;
        socket.on = function(ime, fn) {
            const obradi = function(...args) { return prati(fn.apply(this,args)); };
            obradi.listener = fn;
            return on.call(this,ime,obradi);
        };
    }
    function signali({proces,io,baza,zaustavi,upisi,rok=15000}) {
        async function ugasi() {
            if (gasenje) return;
            gasenje = true;
            const prekid = setTimeout(() => {
                log.warn('Istekao rok za gašenje.');
                proces.exit(1);
            }, rok);
            log.log('Početak gašenja.');
            let neuspeh = false;
            const pokusaj = async fn => {
                try { await fn(); }
                catch { neuspeh = true; log.warn('Korak gašenja nije završen.'); }
            };
            const cekaj = async () => {
                for (;;) {
                    const red = [...poslovi, ...upisi()];
                    if (!red.length) return;
                    await Promise.allSettled(red);
                    await new Promise(r => setImmediate(r));
                }
            };
            await pokusaj(zaustavi);
            // Ostaviti vreme za zatvaranje i ako neki upis ostane blokiran.
            async function ogranici(fn, deo) {
                let timer;
                const granica = new Promise((_, odbij) => {
                    timer = setTimeout(() => odbij(new Error('Rok')), Math.floor(rok * deo));
                });
                try { await pokusaj(() => Promise.race([fn(), granica])); }
                finally { clearTimeout(timer); }
            }
            await ogranici(cekaj, 0.6);
            await ogranici(() => io.close(), 0.2);
            await ogranici(cekaj, 0.1);
            await pokusaj(() => baza.disconnect());
            clearTimeout(prekid);
            proces.exit(neuspeh ? 1 : 0);
        }
        proces.on('SIGTERM', ugasi);
        proces.on('SIGINT', ugasi);
    }
    return { prati, prijem, povezi, signali, get gasenje(){return gasenje;} };
}
module.exports = { zapisnik, radServera };
