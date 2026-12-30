'use strict';
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const imena = require('../www/nadimak');
const { vazeci } = require('../prijateljstva');

const indeks = (polja, opcije = {}) => ({
    key: Object.fromEntries(polja.split(' ').map(k => [k, 1])), ...opcije
});
const jedinstven = polja => indeks(polja, { unique: true });
const plan = {
    igracs: [jedinstven('nadimak'),
        ...'nadimakNormalizovan profilKljuc playerId googleUid rezervacijaImena dokazGosta uredjajGosta'
            .split(' ').map(k => indeks(k, { unique: true, sparse: true })),
        indeks('zahteviPrijateljstva.playerId zahteviPrijateljstva.poslatoAt')],
    ligastanjes: [jedinstven('kljuc')],
    kvartalniciklus: [jedinstven('ciklus')],
    rezervacijatokenas: [],
    zastitabrisanjas: [indeks('do', { expireAfterSeconds: 0 })],
    chatprijavas: [indeks('porukaId'), indeks('prijavljeniPlayerId'), indeks('prijavljenoAt'),
        jedinstven('porukaId prijaviteljPlayerId')],
    chatodlukas: [indeks('vreme')]
};
for (const lista of Object.values(plan)) lista.unshift(indeks('_id'));

function proveriIndekse(stanje) {
    const r = { ocekivano: 0, ispravno: 0, nedostaju: [], opcije: [], dodatni: 0, opasanTTL: 0 };
    for (const [ime, lista] of Object.entries(plan)) {
        const ostali = [...(stanje[ime] || [])];
        for (const i of lista) {
            r.ocekivano++;
            const oznaka = ime + '.' + Object.keys(i.key).join('+');
            const j = ostali.findIndex(x => JSON.stringify(x.key) === JSON.stringify(i.key));
            if (j < 0) { r.nedostaju.push(oznaka); continue; }
            const [x] = ostali.splice(j, 1);
            if ((!i.key._id && !!x.unique !== !!i.unique) || !!x.sparse !== !!i.sparse ||
                x.expireAfterSeconds !== i.expireAfterSeconds || x.hidden || x.partialFilterExpression || x.collation)
                r.opcije.push(oznaka);
            else r.ispravno++;
        }
        r.dodatni += ostali.length;
        if (ime === 'igracs') r.opasanTTL = (stanje[ime] || []).filter(x => x.expireAfterSeconds != null).length;
    }
    return r;
}

const niz = x => Array.isArray(x) ? x : [];
const tekst = x => typeof x === 'string' && x.trim().length > 0;
const broj = x => Number.isSafeInteger(x) && x >= 0;
const otisak = x => createHash('sha256').update(x).digest('hex');
const visak = a => a.length - new Set(a).size;
const evidencije = ('cloudPotvrde soloNaplate nagradjeneReklame nagradjenePartije prazneSoloRunde ' +
    'kartice trofejiPuta proslavePuta kvartalniObradjeniDogadjaji onlineObradjeniMecevi ' +
    'onlineObradjenePobede topListaObradjeniMecevi').split(' ');

function pregled(profili, arhiva, ciklus, sada) {
    const r = { profili: profili.length, bezId: 0, staraImena: 0, bezRezervacije: 0, pogresnaNormalizacija: 0,
        kolizije: {}, spojeni: 0, bezCilja: 0, petlje: 0, pogresnePovratneVeze: 0,
        prijateljskeVeze: 0, greskeVeza: 0, zahtevi: 0, istekli: 0, bezIdZahteva: 0,
        greskeZahteva: 0, prekoLimita: 0, saldo: 0, napredak: 0, ponavljanja: {}, bonusi: 0,
        pogresanCiklus: 0, plasmani: 0, bezIdPlasmana: 0, anonimizovani: 0, tragPoImenu: 0,
        nerazreseni: 0, greskeRanga: 0, istiVlasnik: 0, oblik: 0 };
    const blok = new Set(), vlasnici = new Map(), poslati = new Map();
    function upisi(vrsta, vrednost, p) {
        if (!tekst(vrednost)) return;
        const k = vrsta + ':' + vrednost;
        const drugi = vlasnici.get(k);
        if (drugi && drugi !== p) {
            blok.add(p); blok.add(drugi);
            r.kolizije[vrsta] = (r.kolizije[vrsta] || 0) + 1;
        } else vlasnici.set(k, p);
    }
    for (const p of profili) {
        if ([...evidencije, 'prijatelji','zahteviPrijateljstva','povezaniProfilKljucevi','dokazGosta',
            'spojeniPlayerIds','bonusiMeceva','redPuta'].some(k => p[k] !== undefined && !Array.isArray(p[k]))) {
            r.oblik++; blok.add(p);
        }
        for (const k of ['playerId','nadimak','nadimakNormalizovan','googleUid','uredjajGosta'])
            upisi(k, p[k], p);
        const ime = imena.ocisti(p.nadimak), kljuc = imena.kljuc(ime);
        upisi('bezVelicine', ime.toLocaleLowerCase('sr'), p);
        upisi('kanonski', kljuc, p);
        upisi('kanonski', p.rezervacijaImena, p);
        if (!tekst(p.playerId)) { r.bezId++; blok.add(p); }
        if (imena.greska(ime)) { r.staraImena++; blok.add(p); }
        if (p.rezervacijaImena === undefined) r.bezRezervacije++;
        if (ime.toLocaleLowerCase('sr') !== p.nadimakNormalizovan ||
            (p.rezervacijaImena !== undefined && p.rezervacijaImena !== kljuc)) {
            if (p.nadimakNormalizovan !== undefined || p.rezervacijaImena !== undefined && p.rezervacijaImena !== kljuc)
                r.pogresnaNormalizacija++;
            blok.add(p);
        }
        const stari = [p.profilKljuc, ...niz(p.povezaniProfilKljucevi)].filter(tekst);
        const dokazi = niz(p.dokazGosta).filter(tekst);
        if (!stari.length && !dokazi.length && !tekst(p.googleUid)) blok.add(p);
        for (const k of stari) {
            upisi('pristup', otisak(k), p);
            if (k.startsWith('android_')) upisi('uredjajGosta', otisak(k), p);
        }
        for (const d of dokazi) upisi('pristup', d, p);
        for (const z of niz(p.zahteviPrijateljstva)) upisi('zahtev', z?.zahtevId, p);
    }
    const poId = id => tekst(id) && vlasnici.get('playerId:' + id);
    function odrediste(p) {
        const vidjeni = new Set();
        while (p && p.spojenUPlayerId != null) {
            if (vidjeni.has(p)) return null;
            vidjeni.add(p);
            p = poId(p.spojenUPlayerId);
        }
        return p || undefined;
    }
    const zaIstek = new Set();
    const datum = z => z?.poslatoAt instanceof Date && Number.isFinite(+z.poslatoAt) && +z.poslatoAt <= sada;
    for (const p of profili) {
        if (p.spojenUPlayerId != null) {
            blok.add(p); r.spojeni++;
            const cilj = odrediste(p);
            if (cilj === null) r.petlje++;
            else if (!cilj) r.bezCilja++;
        } else if (p.sezonskiCiklus !== ciklus) { r.pogresanCiklus++; blok.add(p); }
        for (const id of niz(p.spojeniPlayerIds)) {
            const gost = poId(id);
            if (!gost || gost === p || odrediste(gost) !== odrediste(p)) {
                blok.add(p); r.pogresnePovratneVeze++;
            }
        }
        const f = niz(p.prijatelji), z = niz(p.zahteviPrijateljstva);
        const aktivni = new Set(vazeci({ zahteviPrijateljstva: z.filter(datum) }, sada));
        r.prijateljskeVeze += f.length;
        r.zahtevi += z.length;
        if (f.length > 200 || aktivni.size > 100) { r.prekoLimita++; blok.add(p); }
        const drugovi = new Set();
        for (const id of f) {
            const q = poId(id);
            if (!q || q === p || drugovi.has(id) || p.spojenUPlayerId != null || q.spojenUPlayerId != null ||
                !niz(q.prijatelji).includes(p.playerId)) { r.greskeVeza++; blok.add(p); }
            drugovi.add(id);
        }
        const primljeni = new Set();
        for (const a of z) {
            if (!a || typeof a !== 'object') { r.greskeZahteva++; blok.add(p); continue; }
            const q = poId(a.playerId);
            if (!tekst(a.zahtevId)) r.bezIdZahteva++;
            if (aktivni.has(a)) poslati.set(q, (poslati.get(q) || 0) + 1);
            const istekao = datum(a) && tekst(a.playerId) && !aktivni.has(a);
            if (istekao) r.istekli++;
            if (!datum(a) || !q || q === p || q.spojenUPlayerId != null || p.spojenUPlayerId != null ||
                primljeni.has(q) || drugovi.has(a.playerId) ||
                (aktivni.has(a) && vazeci({zahteviPrijateljstva:niz(q.zahteviPrijateljstva).filter(datum)}, sada)
                    .some(b => b.playerId === p.playerId))) {
                r.greskeZahteva++; blok.add(p);
            } else if (istekao) zaIstek.add(a);
            primljeni.add(q);
        }
        if (!broj(p.dukati) || !broj(p.tokeni) || p.tokeni > 5 ||
            (p.brojDopuna !== undefined && (!broj(p.brojDopuna) || p.brojDopuna > 3))) { r.saldo++; blok.add(p); }
        if (['cloudRevizija','revizijaTokena','revizijaVeza','onlinePobede','odigraniOnlineMecevi',
            'sezonskiPojmovi','svaVremenaPojmovi'].some(k => p[k] !== undefined && !broj(p[k])) ||
            p.onlinePobede > p.odigraniOnlineMecevi || p.sezonskiPojmovi > p.svaVremenaPojmovi) {
            r.napredak++; blok.add(p);
        }
        const provera = (k, a) => {
            if (visak(a)) { r.ponavljanja[k] = (r.ponavljanja[k] || 0) + visak(a); blok.add(p); }
        };
        for (const k of evidencije) provera(k, niz(p[k]));
        provera('kviz', niz(p.kvizTopLista?.topListaObradjeniMecevi));
        provera('redPuta', niz(p.redPuta).map(x => x?.id));
        provera('bonusi', niz(p.bonusiMeceva).map(x => x?.partijaId));
        provera('zahtevi', z.map(a => a?.zahtevId).filter(tekst));
        for (const b of niz(p.bonusiMeceva)) if (![0,2,3].includes(b?.mnozilac) || !tekst(b.partijaId)) {
            r.bonusi++; blok.add(p);
        }
    }
    for (const [p, n] of poslati) if (n > 50) { blok.add(p); r.prekoLimita++; }
    for (const a of arhiva) {
        const mesta = niz(a.topTri), pobednici = new Set(), istorijski = new Set();
        for (const [i, x] of mesta.entries()) {
            r.plasmani++;
            if (!x) { r.greskeRanga++; continue; }
            if (i >= 3 || x.pozicija !== i + 1 || !broj(x.pojmovi) || (i && mesta[i-1]?.pojmovi < x.pojmovi))
                r.greskeRanga++;
            if (!tekst(x.playerId)) {
                r.bezIdPlasmana++;
                if (x.ime === 'Obrisan igrač') r.anonimizovani++;
                else if (tekst(x.ime) && profili.some(p => !p.playerId && p.nadimak === x.ime)) r.tragPoImenu++;
                continue;
            }
            if (istorijski.has(x.playerId)) r.greskeRanga++;
            istorijski.add(x.playerId);
            const cilj = odrediste(poId(x.playerId));
            if (!cilj) r.nerazreseni++;
            else if (pobednici.has(cilj)) r.istiVlasnik++;
            else pobednici.add(cilj);
        }
    }
    // Samo kopije u memoriji. Bez povezivanja prema imenu ili prepisivanja postojećih rezervacija.
    const posle = profili.map(p => {
        if (blok.has(p)) return p;
        const kopija = { ...p };
        if (p.rezervacijaImena === undefined) kopija.rezervacijaImena = imena.kljuc(p.nadimak);
        if (Array.isArray(p.zahteviPrijateljstva)) kopija.zahteviPrijateljstva =
            p.zahteviPrijateljstva.filter(z => !zaIstek.has(z) || blok.has(poId(z.playerId)));
        if (kopija.zahteviPrijateljstva?.length < p.zahteviPrijateljstva?.length)
            kopija.revizijaVeza = (p.revizijaVeza ?? 0) + 1;
        return kopija;
    });
    return { r, posle, blok };
}

function simuliraj(profili, arhiva, ciklus, sada) {
    const pre = structuredClone(arhiva);
    const { r, posle, blok } = pregled(profili, arhiva, ciklus, sada);
    const drugi = pregled(posle, arhiva, ciklus, sada);
    const s = { rezervacije: 0, istekliZahtevi: 0, zasticeni: blok.size, promenjeniZasticeni: 0,
        nedozvoljenePromene: 0, ponovljenePromene: 0, arhivaSacuvana: isDeepStrictEqual(pre, arhiva) };
    profili.forEach((p, i) => {
        const q = posle[i], ocekivano = { ...p };
        if (blok.has(p) && !isDeepStrictEqual(p, q)) s.promenjeniZasticeni++;
        if (p.rezervacijaImena === undefined && q.rezervacijaImena !== undefined) {
            s.rezervacije++;
            ocekivano.rezervacijaImena = imena.kljuc(p.nadimak);
        }
        if (Array.isArray(p.zahteviPrijateljstva)) {
            const ostali = new Set(q.zahteviPrijateljstva);
            ocekivano.zahteviPrijateljstva = p.zahteviPrijateljstva.filter(z =>
                ostali.has(z) || !(z.poslatoAt instanceof Date) || !(+z.poslatoAt <= sada - 30 * 86400000));
            s.istekliZahtevi += p.zahteviPrijateljstva.length - q.zahteviPrijateljstva.length;
            if (ocekivano.zahteviPrijateljstva.length < p.zahteviPrijateljstva.length)
                ocekivano.revizijaVeza = (p.revizijaVeza ?? 0) + 1;
        }
        if (!isDeepStrictEqual(ocekivano, q)) s.nedozvoljenePromene++;
        if (!isDeepStrictEqual(q, drugi.posle[i])) s.ponovljenePromene++;
    });
    return { stanje: r, simulacija: s };
}

async function citaj(klijent) {
    const db = klijent.db('zemljopis_db'), indeksi = {};
    const postoje = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
    for (const ime of Object.keys(plan)) if (postoje.has(ime))
        indeksi[ime] = await db.collection(ime).listIndexes().toArray();
    const kontrola = proveriIndekse(indeksi);
    if (Object.keys(indeksi).length !== Object.keys(plan).length)
        return { indeksi: kontrola, nepotpunaBaza: true };
    const session = klijent.startSession({ snapshot: true });
    try {
        const ucitaj = (ime, kljucevi) => db.collection(ime).find({}, { session,
            projection: { _id: 0, ...Object.fromEntries(kljucevi.map(k => [k, 1])) } }).toArray();
        const profili = await ucitaj('igracs', [...evidencije, ...(
            'playerId nadimak nadimakNormalizovan rezervacijaImena profilKljuc povezaniProfilKljucevi ' +
            'googleUid dokazGosta uredjajGosta spojenUPlayerId spojeniPlayerIds prijatelji zahteviPrijateljstva ' +
            'dukati tokeni brojDopuna revizijaVeza revizijaTokena cloudRevizija onlinePobede odigraniOnlineMecevi ' +
            'sezonskiPojmovi svaVremenaPojmovi sezonskiCiklus kvizTopLista.topListaObradjeniMecevi ' +
            'redPuta.id bonusiMeceva.partijaId bonusiMeceva.mnozilac').split(' ')]);
        const arhiva = await ucitaj('kvartalniciklus', ['ciklus', 'topTri']);
        const liga = await ucitaj('ligastanjes', ['kljuc','aktivniCiklus']);
        const glavna = liga.filter(l => l.kljuc === 'glavna');
        if (glavna.length !== 1 || !tekst(glavna[0].aktivniCiklus)) return { indeksi: kontrola, nejasnaLiga: true };
        return { indeksi: kontrola, ...simuliraj(profili, arhiva, glavna[0].aktivniCiklus, Date.now()) };
    } finally { await session.endSession(); }
}

async function pokreni() {
    if (process.argv.length !== 3 || process.argv[2] !== '--pregled') throw Error();
    const uri = require('dotenv').parse(require('node:fs').readFileSync('.env')).MONGO_URI;
    if (!/^mongodb\+srv:\/\/[^/]+\.mongodb\.net\/zemljopis_db(?:\?|$)/i.test(uri)) throw Error();
    const { MongoClient } = require('mongoose').mongo;
    const klijent = new MongoClient(uri, { retryWrites: false, serverSelectionTimeoutMS: 8000 });
    try {
        await klijent.connect();
        const izvestaj = await citaj(klijent);
        console.log(JSON.stringify(izvestaj, null, 2));
        const s = izvestaj.simulacija, i = izvestaj.indeksi;
        if (!s || i.ispravno !== i.ocekivano || i.dodatni || s.nedozvoljenePromene ||
            s.promenjeniZasticeni || s.ponovljenePromene || !s.arhivaSacuvana) process.exitCode = 2;
    } finally { await klijent.close(); }
}
if (require.main === module) pokreni().catch(() => {
    console.error('Pregled nije završen. Proveri argument --pregled, vezu i ovlašćenja za čitanje.');
    process.exitCode = 1;
});
module.exports = { plan, proveriIndekse, simuliraj, citaj, pregled };
