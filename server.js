// server.js - Backend za Zemljopis Multiplayer sa MongoDB Integracijom
const { zapisnik, radServera } = require('./rad-servera');
// Lokalni izlaz ovog modula. Ne menjamo globalni console niti biblioteke.
const console = zapisnik(globalThis.console);
const rad = radServera(console);
const { pravila, pokretanje } = require('./rezimi');
if (process.env.ZEMLJOPIS_TEST_MODE !== 'true' && !process.env.ZEMLJOPIS_INTEGRACIJA) {
    require('dotenv').config({ quiet: true });
}
const rezim = pokretanje(process.env, require.main === module);
const privatniRezim=!rezim.izolovan && require('./chat-baza').rezim()==='privatni';
const PRIVATNA_PRAVILA='privatni-1';
const azurirajCet=()=>({uspeh:false,kod:'AZURIRAJ_CET',poruka:'Za pristup četu ažuriraj igru.'});
const cetSpreman=()=>!privatniRezim || (!!privatniCet && mongoose.connection.readyState===1);
const GOOGLE_CLIENT_IDS = require('./google-konfiguracija')(process.env, rezim);
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const crypto = require('crypto');
const https = require('https');
const path = require('path');
const BazaPodataka = require('./www/bazapodataka.js');
const Pikado = require('./www/pikado.js');
const ranijeVarijanteKviza = require('./KVIZ-33-arhiva.json');
const Ekspedicije = require('./www/ekspedicije.js');
const artikliRiznice = require('./www/riznica.js');
const katalogTrofeja = require('./www/trofeji.js');
const Gost = require('./gost.js');
const usloviIgre = require('./uslovi').pravila();
const ChatFilter = require('./www/chat-filter.js');

const app = express();
const kapacitet = require('./kapacitet');
const metrika = kapacitet.merenje();
const redRanga = kapacitet.ogranicenje();
if (!rezim.izolovan) app.use(metrika.http);
const server = http.createServer(app);
const WEB_ROOT = path.join(__dirname, 'www');
const DOZVOLJENI_SOCKET_ORIGINI = new Set([
    ...(rezim.produkcija ? ["https://zemljopis.onrender.com"] : []),
    ...(rezim.razvoj ? ['http://localhost:3000','http://127.0.0.1:3000','https://localhost',
        'capacitor://localhost','ionic://localhost'] : []),
    ...rezim.porekla
]);

function socketOriginJeDozvoljen(origin) {
    if (!origin) return true; // Capacitor i server-to-server testovi nemaju Origin zaglavlje.
    return DOZVOLJENI_SOCKET_ORIGINI.has(String(origin).trim().replace(/\/$/, ""));
}

const io = new Server(server, {
    cors: {
        origin: (origin, callback) => {
            if (socketOriginJeDozvoljen(origin)) {
                return callback(null, true);
            }
            return callback(new Error("Nedozvoljeno poreklo Socket.IO veze."));
        },
        methods: ["GET", "POST"],
        credentials: false
    },
    allowRequest: (req, callback) => callback(null, !rad.gasenje && socketOriginJeDozvoljen(req.headers.origin))
});

app.disable('x-powered-by');
const isporuka = require('./web-isporuka');
app.use(isporuka.zastiti);

const DOZVOLJENI_EFEKTI_RUNDE = new Set([
    'ef_nista',
    'ef_konfete',
    'ef_vatromet',
    'ef_zvezdana_prasina',
    'ef_snezna_mecava',
    'ef_munje'
]);
const VREMENSKA_ZONA_IGRE = "Europe/Belgrade";
const DNEVNI_TRAJANJE_MS = 60 * 1000;
const DNEVNI_BONUS_MS = 3000;
const DNEVNI_INTRO_MS = 5200;
const DNEVNI_GRACE_MS = 10 * 1000;
function dozvoliDnevniTrening(env) {
    return pravila(env).dnevni;
}
const DNEVNI_TEST_PONAVLJANJE = dozvoliDnevniTrening(process.env);

const Termini = require('./www/termini.js');
const DNEVNI_KATEGORIJE = Termini.kategorije;

function dozvoliTestGoogle(socket, env = process.env) {
    return pravila(env).google(socket);
}
let googleJwksCache = {
    keys: null,
    expiresAt: 0
};

const kesJavnihResursa = require('./kes-resursa').javniKes(WEB_ROOT);
app.locals.rad = rad;
app.get('/healthz', (_req, res) => {
    res.set('Cache-Control','no-store').status(cetSpreman()?204:503).end();
});
app.get('/readyz', (_req, res) => {
    res.set('Cache-Control','no-store').status(cetSpreman() && !_req.app?.locals?.rad?.gasenje && mongoose.connection.readyState === 1 ? 204 : 503).end();
});
app.use(express.static(WEB_ROOT, {
    index: 'index.html', redirect: false, dotfiles: 'ignore',
    etag: true,
    lastModified: true,
    maxAge: 0,
    setHeaders: (res, filePath, stat) => {
        const kes = kesJavnihResursa(res.req.originalUrl, filePath, stat, res);
        if (kes) {
            res.setHeader('Cache-Control', kes);
        } else if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store');
        } else if (/\.mp3$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
        } else if (/\.(png|jpe?g|webp|svg|gif|ico)$/i.test(filePath)) {
            // Vizuelni fajlovi se ne menjaju između svakog otvaranja: koristi lokalni keš
            // odmah, pa proveri noviju verziju u pozadini bez kočenja interfejsa.
            res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=604800');
        } else {
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
}));

function normalizujEfekatRunde(efekatId) {
    const vrednost = String(efekatId || 'ef_nista');
    return DOZVOLJENI_EFEKTI_RUNDE.has(vrednost) ? vrednost : 'ef_nista';
}

// ==========================================
// 1. MONGODB BAZA PODATAKA (Povezivanje)
// ==========================================
const MONGO_URI = process.env.MONGO_URI;

if (!rezim.izolovan && !MONGO_URI) {
    console.error('❌ Kriticna greska: MONGO_URI nije definisan u .env fajlu!');
    process.exit(1); 
}

// Samo prvi neuspeh povezivanja ponavljamo sami. Kasniju obnovu vodi drajver.
async function poveziBazu(pokusaj = 0) {
    if (app.locals?.rad?.gasenje) return;
    try {
        await mongoose.connect(MONGO_URI, {maxPoolSize:32, minPoolSize:0, monitorCommands:true});
    } catch {
        console.warn('Baza nije dostupna. Sledi ponovni pokusaj.');
        const ms = Math.min(30000, 1000 * 2 ** Math.min(pokusaj, 5));
        setTimeout(() => poveziBazu(pokusaj + 1), ms).unref();
        return;
    }
    if(privatniRezim) await pripremiPrivatniServis();
    void obrisiIstekleChatPrijave();
}

function testKvartala(env = process.env) {
    return pravila(env).kvartal;
}

function oznakaKvartala(datum = new Date(), env = process.env) {
    if (testKvartala(env) && /^\d{4}-Q[1-4]$/.test(env.KVARTALNI_TEST_CIKLUS)) return env.KVARTALNI_TEST_CIKLUS;
    const [godina, mesec] = datumIdBeograd(new Date(datum)).split('-');
    return godina + '-Q' + Math.ceil(Number(mesec) / 3);
}

function nazivKvartala(oznaka) {
    const poklapanje = /^(\d{4})-Q([1-4])$/.exec(String(oznaka || ""));
    if (!poklapanje) return String(oznaka || "Ekspedicija");
    return `Ekspedicija ${poklapanje[2]} · ${poklapanje[1]}`;
}

// ==========================================
// 2. MODEL IGRAČA U BAZI
// ==========================================
const poljaTopListe = {
    nedeljniPoeni: { type: Number, default: 0 },
    topListaNedeljniPeriod: { type: String, default: "" },
    mesecniPoeni: { type: Number, default: 0 },
    topListaMesecniPeriod: { type: String, default: "" },
    svaVremenaPoeni: { type: Number, default: 0 },
    topListaObradjeniMecevi: { type: [String], default: [] },
};

const IgracSchema = new mongoose.Schema({
    playerId: { type: String, unique: true, sparse: true, default: () => crypto.randomUUID() },
    nadimak: { type: String, required: true, unique: true },
    // Samo nove rezervacije. Stare kolizije ostaju netaknute.
    sakrivenNaMrezi: {type:Boolean,default:false},
    rezervacijaImena: { type: String, unique: true, sparse: true },
    dokazGosta: { type: [String], default: undefined, unique: true, sparse: true },
    uredjajGosta: { type: String, unique: true, sparse: true },
    nadimakNormalizovan: { type: String, unique: true, sparse: true },
    profilKljuc: { type: String, unique: true, sparse: true },
    povezaniProfilKljucevi: { type: [String], default: [] },
    googleUid: { type: String, unique: true, sparse: true },
    poslednjaGoogleOdluka: String,
    spojenUPlayerId: { type: String, default: null },
    spojeniPlayerIds: { type: [String], default: [] },
    avatar: { type: String, default: "atlas" },
    prijatelji: { type: [String], default: [] },
    revizijaVeza: {type:Number,default:0},
    poslednjiZahtevAt: Date,
    pauzeZahteva: [{ _id:false, playerId:String, doAt:Date }],
    zahteviPrijateljstva: {
        type: [{
            zahtevId: String,
            _id: false,
            playerId: { type: String, required: true },
            poslatoAt: { type: Date, default: Date.now }
        }],
        default: []
    },
    dukati: { type: Number, default: 500 },
    tokeni: { type: Number, default: 5 },
    revizijaTokena: { type: Number, default: 0 },
    soloNaplate: [String],
    soloRezervacija: { type: mongoose.Schema.Types.Mixed, default: null },
    povratiTokena: [mongoose.Schema.Types.Mixed],
    nagradjeneReklame: [String],
    datumDopuna: String,
    brojDopuna: { type: Number, default: 0 },
    zaradaPartija: { type: mongoose.Schema.Types.Mixed, default: {} },
    nagradjenePartije: [String],
    prazneSoloRunde: [String],
    redPuta: [{ _id: false, id: String, broj: Number, ciklus: String }],
    soloKvartali: [{ _id: false, id: String, ciklus: String }],
    prveKartice: { type: mongoose.Schema.Types.Mixed, default: {} },
    putZaProveru: { type: mongoose.Schema.Types.Mixed },
    // Tokeni su potrošna, serverska valuta. Datum je u vremenskoj zoni igre,
    // nikada datum koji šalje uređaj.
    povratMeca: String,
    tokeniDatum: { type: String, default: () => datumIdBeograd() },
    sezonskiPojmovi: { type: Number, default: 0 },
    kartice: { type: [String], default: [] },
    arhiva: { type: mongoose.Schema.Types.Mixed, default: {} },
    dnevnikPuta: { type: mongoose.Schema.Types.Mixed, default: {} },
    trofejiPuta: { type: [String], default: [] },
    proslavePuta: { type: [String], default: [] },
    rezervacijaProslave: { zahtev: String, ciklus: String, do: Number },
    rekordGradova: { type: Number, default: 0 },
    sezonskiCiklus: { type: String, default: () => oznakaKvartala() },
    svaVremenaPojmovi: { type: Number, default: 0 },
    kvartalniObradjeniDogadjaji: { type: [String], default: [] },
    bonusiMeceva: [{ _id: false, partijaId: String, osnovica: Number, mnozilac: Number, runde: [Number],
        ciklus: String, zavrsenAt: Date, vlasnik: String, samoUkupno: Boolean }],
    pobede: { type: Number, default: 0 },
    odigraniOnlineMecevi: { type: Number, default: 0 },
    onlinePobede: { type: Number, default: 0 },
    onlineObradjeniMecevi: { type: [String], default: [] },
    onlineObradjenePobede: { type: [String], default: [] },
    ...poljaTopListe,
    kvizTopLista: { ...poljaTopListe },
    cloudNapredak: { type: mongoose.Schema.Types.Mixed, default: {} },
    dnevniIzazov: { type: mongoose.Schema.Types.Mixed, default: {} },
    dnevniTrening: mongoose.Schema.Types.Mixed,
    dnevniNiz: { type: mongoose.Schema.Types.Mixed, default: {} },
    dnevneNagrade: { type: mongoose.Schema.Types.Mixed, default: {} },
    cloudRevizija: { type: Number, default: 0 },
    cloudPotvrde: { type: [String], default: [] },
    lokalnaMigracijaZavrsena: { type: Boolean, default: false },
    cloudAzuriranAt: { type: Date, default: null },
    usloviVerzija: String,
    usloviPrihvaceniAt: Date,
    chatPravilaPrihvacenaAt: { type: Date, default: null },
    privatniCetPravilaAt: Date,
    privatniCetPravilaVerzija: String,
    chatUmutkanDo: { type: Date, default: null },
    chatPrijaveOd: { type: Date, default: null },
    chatBanovanAt: { type: Date, default: null },
    chatBanovanRazlog: { type: String, default: "" },
    poslednjaPrijava: { type: Date, default: Date.now }
}, { minimize: false });

IgracSchema.index({'zahteviPrijateljstva.playerId':1, 'zahteviPrijateljstva.poslatoAt':1});
const Igrac = mongoose.model('Igrac', IgracSchema);
const GoogleSesije = require('./google-sesije');
const sesije = GoogleSesije.servis(GoogleSesije.model(mongoose), Igrac);
const Veze = require('./prijateljstva');
const odnosi = Veze.napravi({ Igrac, transakcija: fn => mongoose.connection.transaction(fn),
    blokirani:async(a,b,session)=>!!privatniCet && (await privatniCet.bezKontakta(a,session)).has(b)
});

const ChatPrijavaSchema = new mongoose.Schema({
    porukaId: { type: String, required: true, index: true },
    prijavljeniPlayerId: { type: String, required: true, index: true },
    prijavljeniNadimak: { type: String, required: true },
    prijaviteljPlayerId: { type: String, required: true },
    razlog: { type: String, enum: ['uvrede', 'mrznja', 'spam', 'drugo'], default: 'drugo' },
    tekst: { type: String, required: true, maxlength: 180 },
    resenoAt: Date,
    odluka: String,
    prijavljenoAt: { type: Date, default: Date.now, index: true }
}, { minimize: false });
ChatPrijavaSchema.index({ porukaId: 1, prijaviteljPlayerId: 1 }, { unique: true });
const ChatPrijava = mongoose.model('ChatPrijava', ChatPrijavaSchema);
const ChatOdluka = mongoose.model('ChatOdluka', new mongoose.Schema({
    resenoAt: Date, moderator: String, playerId: String, nadimak: String, porukaId: String, akcija: String,
    razlog: String, vreme: { type: Date, default: Date.now, index: true },
    stanje: { type: String, default: 'u toku' }
}));

const KvartalniCiklusSchema = new mongoose.Schema({
    ciklus: { type: String, required: true, unique: true },
    ligaKljuc: { type: String, required: true, default: "glavna" },
    naziv: { type: String, required: true },
    zavrsenAt: { type: Date, default: Date.now },
    topTri: {
        type: [{
            _id: false,
            playerId: String,
            ime: String,
            avatar: String,
            pojmovi: Number,
            pozicija: Number
        }],
        default: []
    }
});

const LigaStanjeSchema = new mongoose.Schema({
    kljuc: { type: String, required: true, unique: true },
    aktivniCiklus: { type: String, required: true },
    prelazNa: String, fazaPrelaza: String
});

const KvartalniCiklus = mongoose.model('KvartalniCiklus', KvartalniCiklusSchema);
const LigaStanje = mongoose.model('LigaStanje', LigaStanjeSchema);

// ==========================================
// 3. GLOBALNE VARIJABLE (Sobe, Chat, Prijatelji)
// ==========================================
const sobe = {}; 
const kvizSobe = {};
const kvizRedCekanja = [];
const kvizPretrage = new Map();
const svaSlova = BazaPodataka.azbuka;
const DNEVNI_DOSTUPNA_SLOVA = Object.fromEntries(DNEVNI_KATEGORIJE.map(kategorija => {
    const reci = [
        ...(BazaPodataka.reci[kategorija.id] || []),
        ...Object.keys(BazaPodataka.alijasi[kategorija.id] || {})
    ];
    return [
        kategorija.id,
        svaSlova.filter(slovo => reci.some(rec => BazaPodataka.presloviULatinicu(rec).startsWith(slovo)))
    ];
}));

const MAX_PORUKA_ISTORIJA = 75;
const CHAT_ISTORIJA_ZADRZAVANJE_MS = 24 * 60 * 60 * 1000;
const CHAT_PRIJAVA_ZADRZAVANJE_MS = 90 * 24 * 60 * 60 * 1000;
let istorijaChata = [];
// Režim se bira pre prvog povezivanja. Neuspela provera ne otvara globalni kanal.
let privatniCet = null;
const originalniTekstoviChatPoruka = new Map();
const pristupiGoogleProfilu = new Map();
const povezivanjeUToku = new Set();
// Dokaz živi samo u memoriji ove prijavljene sesije. Ne zamenjuje Google prijavu na novom uređaju.
const nastavciVeze = new Map();
const onlineIgraci = {};
const povratak = require('./povratak')({ sobe, kvizSobe, online: onlineIgraci, io });
const aktivanMec = povratak.aktivan;
const CHAT_MIN_RAZMAK_MS = 1200;
const CHAT_MAX_PORUKA_U_MINUTU = 8;
const CHAT_AUTOMATSKI_MUTE_BROJ_PRIJAVA = 3;
const CHAT_AUTOMATSKI_MUTE_MS = 24 * 60 * 60 * 1000;
const CHAT_PROZOR_PRIJAVA_MS = 24 * 60 * 60 * 1000;
const CHAT_MODERATOR_PLAYER_IDS = new Set(
    String(process.env.CHAT_MODERATOR_PLAYER_IDS || "")
        .split(",")
        .map(playerId => playerId.trim())
        .filter(Boolean)
);
const CHAT_BLOKIRANI_IZRAZI = String(process.env.CHAT_BLOKIRANI_IZRAZI || "")
    .split(",")
    .map(izraz => izraz.normalize("NFKC").trim().toLocaleLowerCase("sr"))
    .filter(izraz => izraz.length >= 2 && izraz.length <= 80);
// Isključivo za interno testiranje prikaza pristanka. Ne uključivati u produkciji.
const CHAT_TEST_UVEK_TRAZI_PRAVILA = rezim.chat;
const chatOgranicenjaPoIgracu = new Map();
const chatPravilaPrihvacenaUTestSesiji = new Map();

function ocistiIstekleChatPoruke(sada = Date.now()) {
    const granica = sada - CHAT_ISTORIJA_ZADRZAVANJE_MS;
    while (istorijaChata.length > 0) {
        const prvaPoruka = istorijaChata[0];
        const poslatoAt = Date.parse(prvaPoruka && prvaPoruka.poslatoAt);
        if (Number.isFinite(poslatoAt) && poslatoAt > granica) break;

        const uklonjenaPoruka = istorijaChata.shift();
        if (uklonjenaPoruka) originalniTekstoviChatPoruka.delete(uklonjenaPoruka.id);
    }
}

function ocistiOgranicenjaChata(sada = Date.now()) {
    for (const [id, stanje] of chatOgranicenjaPoIgracu) {
        if (sada - stanje.poslednjeVreme >= 60000) chatOgranicenjaPoIgracu.delete(id);
    }
}

let ciscenjePrijavaUToku = false;
async function obrisiIstekleChatPrijave(sada = Date.now()) {
    if (ciscenjePrijavaUToku || mongoose.connection.readyState !== 1) return;
    ciscenjePrijavaUToku = true;

    try {
        const granica = new Date(sada - CHAT_PRIJAVA_ZADRZAVANJE_MS);
        const aktivni = await Igrac.distinct('playerId', {chatBanovanAt:{$ne:null}});
        await ChatOdluka.deleteMany(require('./privatnost').istekleOdluke(granica,aktivni));
        await ChatPrijava.deleteMany({
            prijavljenoAt: { $lt: new Date(sada - CHAT_PRIJAVA_ZADRZAVANJE_MS) }
        });
    } catch (error) {
        console.error('Greška pri brisanju isteklih prijava četa');
    } finally {
        ciscenjePrijavaUToku = false;
    }
}

const ciscenjeChatPrijava = setInterval(() => {
    void rad.prati(obrisiIstekleChatPrijave());
}, 6 * 60 * 60 * 1000);
ciscenjeChatPrijava.unref();

// ==========================================
// ZEMLJOPIS KVIZ — server je jedini izvor tačnih odgovora i poena.
// Novi tipovi kviza mogu se dodati samo novim stavkama u ovoj kolekciji.
// ==========================================
const KVIZ_BROJ_RUNDI = 7;
// Pauza je namerna: igrači treba da stignu da vide rešenje, osvojene poene i zbirni rezultat.
const KVIZ_PAUZA_IZMEDJU_RUNDI_MS = 7000;
const KVIZ_PAUZA_PRE_KRAJA_MS = 9000;
const KVIZ_PAUZA_IZMEDJU_PITANJA_MS = 6000;
const KVIZ_PAUZA_IZMEDJU_OBLASTI_BRZOPOTEZNE_MS = 6000;
const KVIZ_PAUZA_IZMEDJU_SPOJNICA_MS = 10000;
const KVIZ_ODBROJAVANJE_POCETKA_MS = 3200;
const KVIZ_TIPOVI_SA_BONUSOM_BRZINE = new Set(['anagram', 'uljez', 'emoji']);
// Samo poseban razvojni zahtev sme da pokrene trening.
function dozvoliKvizBota(env) {
    return pravila(env).bot;
}
const KVIZ_TEST_BOT_OMOGUCEN = dozvoliKvizBota(process.env);
const KVIZ_TEST_BOT = Object.freeze({
    playerId: '__zemljopis_test_bot__',
    ime: 'Atlas Bot'
});
// Svaki meč prolazi kroz svih sedam vrsta takmičenja. Svaka runda je niz
// zasebnih pitanja, a rešenja se ne šalju klijentu dok se pitanje ne zaključi.
const KVIZ_RUNDE = [
    {
        id: 'brzopotezne-trojke',
        tip: 'brzopotezne',
        naziv: Termini.runde.brzopotezne.naziv,
        kategorija: 'BRZINA I SNALAŽENJE',
        brojPitanja: 4,
        pitanja: [
            {
                id: 'gradovi-p',
                kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo P.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Pariz', 'Prag', 'Podgorica', 'Peking', 'Porto', 'Pančevo', 'Pirot', 'Pula']
            },
            {
                id: 'reke-d',
                kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo D.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Dunav', 'Drina', 'Drava']
            },
            {
                id: 'biljke-s',
                kategorija: 'BILJKE',
                pitanje: 'Napiši tačno tri biljke na slovo S.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Suncokret', 'Smokva', 'Spanać', 'Sremuš']
            },
            {
                id: 'drzave-m',
                kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo M.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Mali', 'Malta', 'Maroko', 'Meksiko', 'Moldavija', 'Mongolija', 'Mozambik', 'Madagaskar', 'Mauritanija', 'Mjanmar', 'Mikronezija']
            },
            {
                id: 'planine-k',
                kategorija: 'PLANINE',
                pitanje: 'Navedi tri pojma na slovo K. To mogu biti planine ili planinski masivi.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Kopaonik', 'Kilimandžaro', 'Karpati', 'Kavkaz', 'Kablar'], dodatniOdgovori: ['Kordiljeri']
            },
            {
                id: 'zivotinje-l',
                kategorija: 'ŽIVOTINJE',
                pitanje: 'Napiši tačno tri životinje na slovo L.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Lav', 'Lisica', 'Lemur', 'Leopard', 'Lasica', 'Lama']
            },
            {
                id: 'predmeti-k',
                kategorija: 'PREDMETI',
                pitanje: 'Napiši tačno tri predmeta na slovo K.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Kompas', 'Knjiga', 'Kašika', 'Kocka', 'Kamera', 'Kalkulator']
            },
            {
                id: 'gradovi-n', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo N.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Niš', 'Novi Sad', 'Napulj', 'Nica', 'Najrobi', 'Novi Pazar', 'Nikšić', 'Novi Vinodolski']
            },
            {
                id: 'drzave-b', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo B.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Bahrein', 'Bangladeš', 'Belgija', 'Belorusija', 'Bocvana', 'Bolivija', 'Bosna i Hercegovina', 'Brazil', 'Brunej', 'Bugarska', 'Burkina Faso', 'Burundi', 'Butan']
            },
            {
                id: 'planine-a', kategorija: 'PLANINE',
                pitanje: 'Navedi tri pojma na slovo A. To mogu biti planine ili planinski masivi.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Alpi', 'Andi', 'Atlas', 'Apenini', 'Ararat', 'Avala']
            },
            {
                id: 'reke-m', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo M.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Morava', 'Mura', 'Marica', 'Mekong', 'Misisipi', 'Misuri', 'Madeira', 'Makenzi']
            },
            {
                id: 'biljke-r', kategorija: 'BILJKE',
                pitanje: 'Napiši tačno tri biljke na slovo R.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Ruža', 'Rotkva', 'Ruzmarin', 'Ren', 'Rabarbara', 'Rukola', 'Rogač']
            },
            {
                id: 'zivotinje-p', kategorija: 'ŽIVOTINJE',
                pitanje: 'Napiši tačno tri životinje na slovo P.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Pas', 'Panda', 'Pingvin', 'Pčela', 'Puma', 'Papagaj', 'Pauk', 'Pelikan']
            },
            {
                id: 'predmeti-s', kategorija: 'PREDMETI',
                pitanje: 'Napiši tačno tri predmeta na slovo S.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Sat', 'Sto', 'Stolica', 'Sveska', 'Saksija', 'Slušalice', 'Spajalica']
            },
            {
                id: 'gradovi-s', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo S.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Sarajevo', 'Skoplje', 'Sofija', 'Split', 'Subotica', 'Sombor', 'Sidnej', 'Sremska Mitrovica']
            },
            {
                id: 'drzave-k', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo K.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Kambodža', 'Kanada', 'Katar', 'Kazahstan', 'Kenija', 'Kina', 'Kipar', 'Kirgistan', 'Kostarika', 'Kuba']
            },
            {
                id: 'reke-t', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo T.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Tara', 'Tisa', 'Težo', 'Tamnava', 'Temza', 'Tibar', 'Trent'], varijante: { Tajo: 'Težo', Taho: 'Težo' }
            },
            {
                id: 'gradovi-b', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo B.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Beograd', 'Berlin', 'Beč', 'Budimpešta', 'Barselona', 'Brisel', 'Bukurešt', 'Budva', 'Banja Luka']
            },
            {
                id: 'drzave-a', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo A.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Albanija', 'Alžir', 'Angola', 'Argentina', 'Andora', 'Australija', 'Austrija', 'Avganistan', 'Azerbejdžan']
            },
            {
                id: 'planine-d', kategorija: 'PLANINE',
                pitanje: 'Navedi tri pojma na slovo D. To mogu biti planine ili planinski masivi.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Dinara', 'Dinaridi', 'Devica', 'Durmitor', 'Deli Jovan'], dodatniOdgovori: ['Dolomiti']
            },
            {
                id: 'reke-n', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo N.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Neretva', 'Nišava', 'Niger', 'Nil', 'Nera', 'Neva']
            },
            {
                id: 'biljke-m', kategorija: 'BILJKE',
                pitanje: 'Napiši tačno tri biljke na slovo M.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Mak', 'Malina', 'Maslina', 'Menta', 'Mango', 'Magnolija']
            },
            {
                id: 'zivotinje-s', kategorija: 'ŽIVOTINJE',
                pitanje: 'Napiši tačno tri životinje na slovo S.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Slon', 'Sova', 'Srna', 'Soko', 'Svinja', 'Skakavac', 'Som']
            },
            {
                id: 'predmeti-t', kategorija: 'PREDMETI',
                pitanje: 'Napiši tačno tri predmeta na slovo T.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Telefon', 'Televizor', 'Tanjir', 'Torba', 'Tastatura', 'Trotinet']
            },
            {
                id: 'gradovi-z', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo Z.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Zagreb', 'Zadar', 'Zaječar', 'Zenica', 'Zrenjanin', 'Zvornik']
            },
            {
                id: 'drzave-s', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo S.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Senegal', 'Sejšeli', 'Singapur', 'Sirija', 'Slovačka', 'Slovenija', 'Srbija', 'Sudan', 'Surinam']
            },
            {
                id: 'planine-t', kategorija: 'PLANINE',
                pitanje: 'Navedi tri pojma na slovo T. To mogu biti planine ili planinski masivi.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Tara', 'Tatre', 'Tjan Šan', 'Trebević', 'Triglav'], varijante: { 'Tian Šan': 'Tjan Šan' }, dodatniOdgovori: ['Toros']
            },
            {
                id: 'gradovi-a', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo A.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Amsterdam', 'Ankara', 'Atina', 'Adis Abeba', 'Aleksandrija', 'Ankona', 'Asunsion']
            },
            {
                id: 'drzave-j', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo J.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Jamajka', 'Japan', 'Jemen', 'Jordan', 'Južnoafrička Republika', 'Južna Koreja', 'Južni Sudan']
            },
            {
                id: 'planine-s', kategorija: 'PLANINE',
                pitanje: 'Navedi tri pojma na slovo S. To mogu biti planine ili planinski masivi.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Sinjajevina', 'Stara planina', 'Stenovite planine', 'Suva planina', 'Sveta Gora'],
                dodatniOdgovori: ['Sijera Nevada', 'Srednji Atlas']
            },
            {
                id: 'reke-a', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo A.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Amazon', 'Amur', 'Arno', 'Arkanzas', 'Amu Darja'],
                varijante: { Arkansas: 'Arkanzas', Araguaja: 'Araguaia' }
            },
            {
                id: 'biljke-b', kategorija: 'BILJKE',
                pitanje: 'Napiši tačno tri biljke na slovo B.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Badem', 'Bambus', 'Banana', 'Begonija', 'Bosiljak', 'Borovnica']
            },
            {
                id: 'zivotinje-k', kategorija: 'ŽIVOTINJE',
                pitanje: 'Napiši tačno tri životinje na slovo K.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Kameleon', 'Kengur', 'Koala', 'Kobra', 'Kornjača', 'Krokodil', 'Kos']
            },
            {
                id: 'predmeti-m', kategorija: 'PREDMETI',
                pitanje: 'Napiši tačno tri predmeta na slovo M.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Makaze', 'Mapa', 'Mikroskop', 'Magnet', 'Monitor', 'Majica'],
                varijante: { 'Mobilni telefon': 'Telefon', Merdevine: 'Lestve' }
            },
            {
                id: 'gradovi-k', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo K.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Kairo', 'Kijev', 'Kopenhagen', 'Kotor', 'Kragujevac', 'Kuala Lumpur', 'Kišinjev']
            },
            {
                id: 'drzave-p', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo P.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Pakistan', 'Panama', 'Papua Nova Gvineja', 'Paragvaj', 'Peru', 'Poljska', 'Portugal', 'Palau']
            },
            {
                id: 'reke-o', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo O.',
                uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Ob', 'Odra', 'Oka', 'Omo', 'Orinoko']
            }
        ]
    },
    {
        id: 'geografske-spojnice',
        tip: 'spojnice',
        naziv: Termini.runde.spojnice.naziv,
        kategorija: 'POVEZIVANJE POJMOVA',
        brojPitanja: 2,
        pitanja: [
            {
                id: 'grad-reka-i-planina',
                kategorija: 'GRADOVI, REKE, DRŽAVE I PLANINE',
                pitanje: 'Spoji gradove sa rekama, a države sa poznatim planinama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.',
                trajanjeMs: 55000,
                parovi: [
                    { levo: 'Beč', desno: 'Dunav' },
                    { levo: 'Pariz', desno: 'Sena' },
                    { levo: 'London', desno: 'Temza' },
                    { levo: 'Srbija', desno: 'Kopaonik' },
                    { levo: 'Grčka', desno: 'Olimp' },
                    { levo: 'Japan', desno: 'Fudži' }
                ]
            },
            {
                id: 'zivotinje-i-biljke',
                kategorija: 'ŽIVOTINJE, BILJKE I DRŽAVE',
                pitanje: 'Spoji životinje i biljne simbole sa državama koje su po njima prepoznatljive.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.',
                trajanjeMs: 55000,
                parovi: [
                    { levo: 'Kengur', desno: 'Australija' },
                    { levo: 'Panda', desno: 'Kina' },
                    { levo: 'Lemur', desno: 'Madagaskar' },
                    { levo: 'Lala', desno: 'Holandija' },
                    { levo: 'Kedar', desno: 'Liban' },
                    { levo: 'Javor', desno: 'Kanada' }
                ]
            },
            {
                id: 'gradovi-i-znamenitosti',
                kategorija: 'GRADOVI, DRŽAVE I PREDMETI',
                pitanje: 'Spoji glavne gradove sa državama, a znamenitosti sa gradovima.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.',
                trajanjeMs: 55000,
                parovi: [
                    { levo: 'Beograd', desno: 'Srbija' },
                    { levo: 'Lisabon', desno: 'Portugal' },
                    { levo: 'Tokio', desno: 'Japan' },
                    { levo: 'Ajfelov toranj', desno: 'Pariz' },
                    { levo: 'Koloseum', desno: 'Rim' },
                    { levo: 'Big Ben', desno: 'London' }
                ]
            },
            {
                id: 'prestonice-i-drzave', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Spoji glavne gradove sa odgovarajućim državama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Oslo', desno: 'Norveška' }, { levo: 'Helsinki', desno: 'Finska' },
                    { levo: 'Riga', desno: 'Letonija' }, { levo: 'Vilnjus', desno: 'Litvanija' },
                    { levo: 'Bratislava', desno: 'Slovačka' }, { levo: 'Ljubljana', desno: 'Slovenija' }
                ]
            },
            {
                id: 'gradovi-i-reke-balkan', kategorija: 'GRADOVI I REKE',
                pitanje: 'Spoji svaki grad sa rekom na kojoj leži.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Novi Sad', desno: 'Dunav' }, { levo: 'Niš', desno: 'Nišava' },
                    { levo: 'Sarajevo', desno: 'Miljacka' }, { levo: 'Skoplje', desno: 'Vardar' },
                    { levo: 'Zagreb', desno: 'Sava' }, { levo: 'Mostar', desno: 'Neretva' }
                ]
            },
            {
                id: 'planine-i-drzave-svet', kategorija: 'PLANINE I DRŽAVE',
                pitanje: 'Spoji poznate planine i vulkane sa državama u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Kilimandžaro', desno: 'Tanzanija' }, { levo: 'Triglav', desno: 'Slovenija' },
                    { levo: 'Musala', desno: 'Bugarska' }, { levo: 'Durmitor', desno: 'Crna Gora' },
                    { levo: 'Fudži', desno: 'Japan' }, { levo: 'Etna', desno: 'Italija' }
                ]
            },
            {
                id: 'znamenitosti-i-gradovi-svet', kategorija: 'GRADOVI I PREDMETI',
                pitanje: 'Spoji znamenitosti sa gradovima u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Sagrada Familija', desno: 'Barselona' }, { levo: 'Opera sa krovom u obliku jedara', desno: 'Sidnej' },
                    { levo: 'Akropolj', desno: 'Atina' }, { levo: 'Kremlj', desno: 'Moskva' },
                    { levo: 'Tadž Mahal', desno: 'Agra' }, { levo: 'Burdž Kalifa', desno: 'Dubai' }
                ]
            },
            {
                id: 'drzave-i-valute', kategorija: 'DRŽAVE',
                pitanje: 'Spoji države sa njihovim zvaničnim valutama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Japan', desno: 'Jen' }, { levo: 'Ujedinjeno Kraljevstvo', desno: 'Funta' },
                    { levo: 'Sjedinjene Američke Države', desno: 'Dolar' }, { levo: 'Švajcarska', desno: 'Franak' },
                    { levo: 'Mađarska', desno: 'Forinta' }, { levo: 'Turska', desno: 'Lira' }
                ]
            },
            {
                id: 'drzave-i-kontinenti', kategorija: 'DRŽAVE',
                pitanje: 'Spoji države sa kontinentima na kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Peru', desno: 'Južna Amerika' }, { levo: 'Tajland', desno: 'Azija' },
                    { levo: 'Kenija', desno: 'Afrika' }, { levo: 'Kanada', desno: 'Severna Amerika' },
                    { levo: 'Australija', desno: 'Australija i Okeanija' }, { levo: 'Portugal', desno: 'Evropa' }
                ]
            },
            {
                id: 'reke-i-usca', kategorija: 'REKE',
                pitanje: 'Spoji svaku reku sa vodom u koju se uliva.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Dunav', desno: 'Crno more' }, { levo: 'Nil', desno: 'Sredozemno more' },
                    { levo: 'Volga', desno: 'Kaspijsko jezero' }, { levo: 'Amazon', desno: 'Atlantski okean' },
                    { levo: 'Po', desno: 'Jadransko more' }, { levo: 'Tisa', desno: 'Dunav' }
                ]
            },
            {
                id: 'zivotinje-i-stanista', kategorija: 'ŽIVOTINJE I DRŽAVE',
                pitanje: 'Spoji životinje sa područjima za koja su karakteristične.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Koala', desno: 'Australija' }, { levo: 'Panda', desno: 'Kina' },
                    { levo: 'Lemur', desno: 'Madagaskar' }, { levo: 'Kivi', desno: 'Novi Zeland' },
                    { levo: 'Polarni medved', desno: 'Arktik' }, { levo: 'Lama', desno: 'Andi' }
                ]
            },
            {
                id: 'biljke-i-drzave', kategorija: 'BILJKE I DRŽAVE',
                pitanje: 'Spoji biljne simbole sa državama koje su po njima poznate.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Maslina', desno: 'Grčka' }, { levo: 'Sakura', desno: 'Japan' },
                    { levo: 'Baobab', desno: 'Madagaskar' }, { levo: 'Javor', desno: 'Kanada' },
                    { levo: 'Kedar', desno: 'Liban' }, { levo: 'Lala', desno: 'Holandija' }
                ]
            },
            {
                id: 'ostrva-i-drzave', kategorija: 'DRŽAVE I PLANINE',
                pitanje: 'Spoji svako ostrvo i planinu sa jednom od država na čijoj se teritoriji nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Sicilija', desno: 'Italija' }, { levo: 'Krit', desno: 'Grčka' },
                    { levo: 'Hvar', desno: 'Hrvatska' }, { levo: 'Korzika', desno: 'Francuska' },
                    { levo: 'Avala', desno: 'Srbija' }, { levo: 'Mont Everest', desno: 'Nepal' }
                ]
            },
            {
                id: 'prestonice-balkan', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Spoji balkanske prestonice sa državama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Tirana', desno: 'Albanija' }, { levo: 'Podgorica', desno: 'Crna Gora' },
                    { levo: 'Sarajevo', desno: 'Bosna i Hercegovina' }, { levo: 'Skoplje', desno: 'Severna Makedonija' },
                    { levo: 'Zagreb', desno: 'Hrvatska' }, { levo: 'Sofija', desno: 'Bugarska' }
                ]
            },
            {
                id: 'gradovi-i-reke-svet', kategorija: 'GRADOVI I REKE',
                pitanje: 'Spoji svaki grad sa rekom na kojoj leži.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Kairo', desno: 'Nil' }, { levo: 'Budimpešta', desno: 'Dunav' },
                    { levo: 'Rim', desno: 'Tibar' }, { levo: 'Lisabon', desno: 'Težo' },
                    { levo: 'Prag', desno: 'Vltava' }, { levo: 'Bagdad', desno: 'Tigar' }
                ]
            },
            {
                id: 'vrhovi-i-kontinenti', kategorija: 'PLANINE',
                pitanje: 'Spoji poznate vrhove sa kontinentima na kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Mont Everest', desno: 'Azija' }, { levo: 'Akonkagva', desno: 'Južna Amerika' },
                    { levo: 'Kilimandžaro', desno: 'Afrika' }, { levo: 'Denali', desno: 'Severna Amerika' },
                    { levo: 'Vinson', desno: 'Antarktik' }, { levo: 'Elbrus', desno: 'Evropa' }
                ]
            },
            {
                id: 'znamenitosti-i-gradovi-nove', kategorija: 'GRADOVI I PREDMETI',
                pitanje: 'Spoji svaku znamenitost sa gradom u kojem se nalazi ili sa obližnjim gradom.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Alhambra', desno: 'Granada' }, { levo: 'Hrist Spasitelj', desno: 'Rio de Žaneiro' },
                    { levo: 'Angkor Vat', desno: 'Siem Reap' }, { levo: 'Maču Pikču', desno: 'Kusko' },
                    { levo: 'Kapija Indije', desno: 'Nju Delhi' }, { levo: 'Brandenburška kapija', desno: 'Berlin' }
                ]
            },
            {
                id: 'ostrva-i-drzave-nove', kategorija: 'DRŽAVE',
                pitanje: 'Spoji ostrva sa državama kojima pripadaju.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Malta', desno: 'Malta' }, { levo: 'Island', desno: 'Island' },
                    { levo: 'Tasmanija', desno: 'Australija' }, { levo: 'Bali', desno: 'Indonezija' },
                    { levo: 'Kuba', desno: 'Kuba' }, { levo: 'Hokaido', desno: 'Japan' }
                ]
            },
            {
                id: 'zivotinje-i-stanista-nove', kategorija: 'ŽIVOTINJE I PLANINE',
                pitanje: 'Spoji životinje sa područjima za koja su karakteristične.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Dromedar', desno: 'Sahara' }, { levo: 'Carski pingvin', desno: 'Antarktik' },
                    { levo: 'Kapibara', desno: 'Južna Amerika' }, { levo: 'Polarni medved', desno: 'Arktik' },
                    { levo: 'Kengur', desno: 'Australija' }, { levo: 'Jak', desno: 'Himalaji' }
                ]
            },
            {
                id: 'biljke-i-oblasti', kategorija: 'BILJKE',
                pitanje: 'Poveži svaki biljni proizvod sa državom ili oblašću na koju upućuje trag.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Lavanda sa visoravni Valansol', desno: 'Provansa' }, { levo: 'Cejlonski čaj', desno: 'Šri Lanka' },
                    { levo: 'Kakao iz pokrajine Gvajas', desno: 'Ekvador' }, { levo: 'Divlja arabika iz rezervata Kafa', desno: 'Etiopija' },
                    { levo: 'Pirinač iz delte Mekonga', desno: 'Vijetnam' }, { levo: 'Grožđe iz Bordoa', desno: 'Francuska' }
                ]
            },
            {
                id: 'nacionalni-parkovi', kategorija: 'DRŽAVE I PLANINE',
                pitanje: 'Spoji nacionalne parkove sa državama u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Plitvička jezera', desno: 'Hrvatska' }, { levo: 'Jelouston', desno: 'Sjedinjene Američke Države' },
                    { levo: 'Kruger', desno: 'Južna Afrika' }, { levo: 'Banf', desno: 'Kanada' },
                    { levo: 'Serengeti', desno: 'Tanzanija' }, { levo: 'Durmitor', desno: 'Crna Gora' }
                ]
            },
            {
                id: 'drzave-i-zastave', kategorija: 'DRŽAVE',
                pitanje: 'Spoji države sa prepoznatljivim simbolima na zastavama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Kanada', desno: 'Javorov list' }, { levo: 'Japan', desno: 'Crveni krug' },
                    { levo: 'Švajcarska', desno: 'Beli krst' }, { levo: 'Australija', desno: 'Južni krst' },
                    { levo: 'Nepal', desno: 'Dvostruki trougao' }, { levo: 'Brazil', desno: 'Zvezdano nebo' }
                ]
            },
            {
                id: 'mora-i-okeani', kategorija: 'REKE',
                pitanje: 'Spoji mora sa državama uz čije se obale nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Jadransko more', desno: 'Italija' }, { levo: 'Karipsko more', desno: 'Kuba' },
                    { levo: 'Japansko more', desno: 'Japan' }, { levo: 'Arabijsko more', desno: 'Indija' },
                    { levo: 'Barencovo more', desno: 'Norveška' }, { levo: 'Koralno more', desno: 'Australija' }
                ]
            },
            {
                id: 'prestonice-azija', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Spoji azijske prestonice sa državama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Doha', desno: 'Katar' }, { levo: 'Biškek', desno: 'Kirgistan' },
                    { levo: 'Ulan Bator', desno: 'Mongolija' }, { levo: 'Hanoj', desno: 'Vijetnam' },
                    { levo: 'Seul', desno: 'Južna Koreja' }, { levo: 'Islamabad', desno: 'Pakistan' }
                ]
            },
            {
                id: 'prestonice-afrika', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Spoji afričke prestonice sa državama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Maputo', desno: 'Mozambik' }, { levo: 'Luanda', desno: 'Angola' },
                    { levo: 'Kinšasa', desno: 'Demokratska Republika Kongo' }, { levo: 'Adis Abeba', desno: 'Etiopija' },
                    { levo: 'Dakar', desno: 'Senegal' }, { levo: 'Abudža', desno: 'Nigerija' }
                ]
            },
            {
                id: 'znamenitosti-svet', kategorija: 'PREDMETI I DRŽAVE',
                pitanje: 'Spoji svetske znamenitosti sa državama u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Čičen Ica', desno: 'Meksiko' }, { levo: 'Piramide u Gizi', desno: 'Egipat' },
                    { levo: 'Kineski zid', desno: 'Kina' }, { levo: 'Statue moai', desno: 'Čile' },
                    { levo: 'Petra', desno: 'Jordan' }, { levo: 'Borobudur', desno: 'Indonezija' }
                ]
            },
            {
                id: 'gradovi-i-kontinenti', kategorija: 'GRADOVI',
                pitanje: 'Spoji gradove sa kontinentima na kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Lima', desno: 'Južna Amerika' }, { levo: 'Najrobi', desno: 'Afrika' },
                    { levo: 'Delhi', desno: 'Azija' }, { levo: 'Vankuver', desno: 'Severna Amerika' },
                    { levo: 'Okland', desno: 'Australija i Okeanija' }, { levo: 'Madrid', desno: 'Evropa' }
                ]
            },
            {
                id: 'pustinje-i-kontinenti', kategorija: 'PLANINE',
                pitanje: 'Spoji pustinje sa kontinentima na kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Gobi', desno: 'Azija' }, { levo: 'Atakama', desno: 'Južna Amerika' },
                    { levo: 'Kalahari', desno: 'Afrika' }, { levo: 'Mohave', desno: 'Severna Amerika' },
                    { levo: 'Velika Viktorijina pustinja', desno: 'Australija' }, { levo: 'Antarktička pustinja', desno: 'Antarktik' }
                ]
            },
            {
                id: 'jezera-i-drzave', kategorija: 'REKE I DRŽAVE',
                pitanje: 'Spoji jezera sa državama na njihovim obalama. Za jezero Malavi izaberi istoimenu državu.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Titikaka', desno: 'Peru' }, { levo: 'Viktorijino jezero', desno: 'Tanzanija' },
                    { levo: 'Bajkalsko jezero', desno: 'Rusija' }, { levo: 'Čadsko jezero', desno: 'Čad' },
                    { levo: 'Jezero Malavi', desno: 'Malavi' }, { levo: 'Taupo', desno: 'Novi Zeland' }
                ]
            },
            {
                id: 'zivotinje-i-drzave-svet', kategorija: 'ŽIVOTINJE I DRŽAVE',
                pitanje: 'Spoji životinje sa državama za koje su karakteristične.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Jaguar', desno: 'Brazil' }, { levo: 'Beloglavi orao', desno: 'Sjedinjene Američke Države' },
                    { levo: 'Kivi', desno: 'Novi Zeland' }, { levo: 'Dromedar', desno: 'Saudijska Arabija' },
                    { levo: 'Tigar', desno: 'Indija' }, { levo: 'Alpaka', desno: 'Peru' }
                ]
            },
            {
                id: 'drzave-i-valute-svet', kategorija: 'DRŽAVE',
                pitanje: 'Spoji države sa njihovim valutama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Meksiko', desno: 'Peso' }, { levo: 'Južna Afrika', desno: 'Rand' },
                    { levo: 'Indija', desno: 'Rupija' }, { levo: 'Japan', desno: 'Jen' },
                    { levo: 'Brazil', desno: 'Real' }, { levo: 'Kanada', desno: 'Kanadski dolar' }
                ]
            },
            {
                id: 'planine-i-drzave-svet-nove', kategorija: 'PLANINE I DRŽAVE',
                pitanje: 'Spoji poznate planine sa državama u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Aoraki', desno: 'Novi Zeland' }, { levo: 'Stona planina', desno: 'Južna Afrika' },
                    { levo: 'Mont Kenija', desno: 'Kenija' }, { levo: 'Fudži', desno: 'Japan' },
                    { levo: 'Čimboraso', desno: 'Ekvador' }, { levo: 'Popokatepetl', desno: 'Meksiko' }
                ]
            },
            {
                id: 'okeani-i-mora-svet', kategorija: 'REKE',
                pitanje: 'Spoji svako more sa okeanom kojem pripada, a jezero sa njegovom odlikom.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Beringovo more', desno: 'Tihi okean' }, { levo: 'Sargaško more', desno: 'Atlantski okean' },
                    { levo: 'Andamansko more', desno: 'Indijski okean' }, { levo: 'Laptevsko more', desno: 'Severni ledeni okean' },
                    { levo: 'Vedelovo more', desno: 'Južni okean' }, { levo: 'Kaspijsko jezero', desno: 'Najveće jezero po površini' }
                ]
            }
        ]
    },
    {
        id: 'mutna-voda',
        tip: 'anagram',
        naziv: Termini.runde.anagram.naziv,
        kategorija: 'ANAGRAMI',
        brojPitanja: 4,
        pitanja: [
            {
                id: 'dunav', kategorija: 'REKE',
                pitanje: 'Složi naziv reke na slovo D koja protiče kroz Novi Sad.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv reke.', trajanjeMs: 30000,
                slova: ['A', 'U', 'V', 'N', 'D'], prihvaceni: ['Dunav'], resenje: 'Dunav', poeni: 3
            },
            {
                id: 'kopaonik', kategorija: 'PLANINE',
                pitanje: 'Složi naziv planine od ponuđenih slova.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv planine.', trajanjeMs: 30000,
                slova: ['K', 'A', 'P', 'O', 'N', 'O', 'I', 'K'], prihvaceni: ['Kopaonik'], resenje: 'Kopaonik', poeni: 3
            },
            {
                id: 'subotica', kategorija: 'GRADOVI',
                pitanje: 'Složi naziv grada na severu Srbije od ponuđenih slova.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv grada.', trajanjeMs: 30000,
                slova: ['S', 'U', 'B', 'O', 'T', 'I', 'C', 'A'], prihvaceni: ['Subotica'], resenje: 'Subotica', poeni: 3
            },
            {
                id: 'portugal', kategorija: 'DRŽAVE',
                pitanje: 'Složi naziv države na zapadu Evrope od ponuđenih slova.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv države.', trajanjeMs: 30000,
                slova: ['P', 'O', 'R', 'T', 'U', 'G', 'A', 'L'], prihvaceni: ['Portugal'], resenje: 'Portugal', poeni: 3
            },
            {
                id: 'suncokret', kategorija: 'BILJKE',
                pitanje: 'Složi naziv biljke od ponuđenih slova.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv biljke.', trajanjeMs: 30000,
                slova: ['S', 'U', 'N', 'C', 'O', 'K', 'R', 'E', 'T'], prihvaceni: ['Suncokret'], resenje: 'Suncokret', poeni: 3
            },
            {
                id: 'kengur', kategorija: 'ŽIVOTINJE',
                pitanje: 'Složi naziv australijske životinje od ponuđenih slova.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv životinje.', trajanjeMs: 30000,
                slova: ['K', 'E', 'N', 'G', 'U', 'R'], prihvaceni: ['Kengur'], resenje: 'Kengur', poeni: 3
            },
            {
                id: 'kompas', kategorija: 'PREDMETI',
                pitanje: 'Složi naziv predmeta za orijentaciju od ponuđenih slova.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv predmeta.', trajanjeMs: 30000,
                slova: ['K', 'O', 'M', 'P', 'A', 'S'], prihvaceni: ['Kompas'], resenje: 'Kompas', poeni: 3
            },
            {
                id: 'sava', kategorija: 'REKE',
                pitanje: 'Složi naziv reke koja protiče kroz Beograd.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv reke.', trajanjeMs: 30000,
                slova: ['S', 'A', 'V', 'A'], prihvaceni: ['Sava'], resenje: 'Sava', poeni: 3
            },
            {
                id: 'tisa', kategorija: 'REKE',
                pitanje: 'Složi naziv reke koja protiče kroz sever Vojvodine.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv reke.', trajanjeMs: 30000,
                slova: ['T', 'I', 'S', 'A'], prihvaceni: ['Tisa'], resenje: 'Tisa', poeni: 3
            },
            {
                id: 'avala', kategorija: 'PLANINE',
                pitanje: 'Složi naziv planine kraj Beograda.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv planine.', trajanjeMs: 30000,
                slova: ['A', 'V', 'A', 'L', 'A'], prihvaceni: ['Avala'], resenje: 'Avala', poeni: 3
            },
            {
                id: 'zlatibor', kategorija: 'PLANINE',
                pitanje: 'Složi naziv poznate planine i turističke oblasti u zapadnoj Srbiji.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv planine.', trajanjeMs: 30000,
                slova: ['Z', 'L', 'A', 'T', 'I', 'B', 'O', 'R'], prihvaceni: ['Zlatibor'], resenje: 'Zlatibor', poeni: 3
            },
            {
                id: 'uzice', kategorija: 'GRADOVI',
                pitanje: 'Složi naziv grada u zapadnoj Srbiji.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv grada.', trajanjeMs: 30000,
                slova: ['U', 'Ž', 'I', 'C', 'E'], prihvaceni: ['Užice'], resenje: 'Užice', poeni: 3
            },
            {
                id: 'kanada', kategorija: 'DRŽAVE',
                pitanje: 'Složi naziv države poznate po javorovom listu.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv države.', trajanjeMs: 30000,
                slova: ['K', 'A', 'N', 'A', 'D', 'A'], prihvaceni: ['Kanada'], resenje: 'Kanada', poeni: 3
            },
            {
                id: 'brazil', kategorija: 'DRŽAVE',
                pitanje: 'Složi naziv najveće države Južne Amerike.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv države.', trajanjeMs: 30000,
                slova: ['B', 'R', 'A', 'Z', 'I', 'L'], prihvaceni: ['Brazil'], resenje: 'Brazil', poeni: 3
            },
            {
                id: 'banana', kategorija: 'BILJKE',
                pitanje: 'Složi naziv tropske biljke i njenog ploda.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv biljke.', trajanjeMs: 30000,
                slova: ['B', 'A', 'N', 'A', 'N', 'A'], prihvaceni: ['Banana'], resenje: 'Banana', poeni: 3
            },
            {
                id: 'panda', kategorija: 'ŽIVOTINJE',
                pitanje: 'Složi naziv crno-bele životinje koja jede bambus.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv životinje.', trajanjeMs: 30000,
                slova: ['P', 'A', 'N', 'D', 'A'], prihvaceni: ['Panda'], resenje: 'Panda', poeni: 3
            },
            {
                id: 'globus', kategorija: 'PREDMETI',
                pitanje: 'Složi naziv predmeta koji predstavlja Zemlju u umanjenom obliku.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv predmeta.', trajanjeMs: 30000,
                slova: ['G', 'L', 'O', 'B', 'U', 'S'], prihvaceni: ['Globus'], resenje: 'Globus', poeni: 3
            },
            {
                id: 'neretva', kategorija: 'REKE',
                pitanje: 'Složi naziv reke koja protiče kroz Mostar.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv reke.', trajanjeMs: 30000,
                slova: ['N', 'E', 'R', 'E', 'T', 'V', 'A'], prihvaceni: ['Neretva'], resenje: 'Neretva', poeni: 3
            },
            {
                id: 'morava', kategorija: 'REKE',
                pitanje: 'Složi reč koja dopunjuje nazive reka Južna, Zapadna i Velika ___.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv reke.', trajanjeMs: 30000,
                slova: ['M', 'O', 'R', 'A', 'V', 'A'], prihvaceni: ['Morava'], resenje: 'Morava', poeni: 3
            },
            {
                id: 'durmitor', kategorija: 'PLANINE',
                pitanje: 'Složi naziv planinskog masiva u Crnoj Gori.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv planine.', trajanjeMs: 30000,
                slova: ['D', 'U', 'R', 'M', 'I', 'T', 'O', 'R'], prihvaceni: ['Durmitor'], resenje: 'Durmitor', poeni: 3
            },
            {
                id: 'beograd', kategorija: 'GRADOVI',
                pitanje: 'Složi naziv glavnog grada Srbije.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv grada.', trajanjeMs: 30000,
                slova: ['B', 'E', 'O', 'G', 'R', 'A', 'D'], prihvaceni: ['Beograd'], resenje: 'Beograd', poeni: 3
            },
            {
                id: 'vrsac', kategorija: 'GRADOVI',
                pitanje: 'Složi naziv grada u južnom Banatu.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv grada.', trajanjeMs: 30000,
                slova: ['V', 'R', 'Š', 'A', 'C'], prihvaceni: ['Vršac'], resenje: 'Vršac', poeni: 3
            },
            {
                id: 'grcka', kategorija: 'DRŽAVE',
                pitanje: 'Složi naziv države čiji je glavni grad Atina.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv države.', trajanjeMs: 30000,
                slova: ['G', 'R', 'Č', 'K', 'A'], prihvaceni: ['Grčka'], resenje: 'Grčka', poeni: 3
            },
            {
                id: 'norveska', kategorija: 'DRŽAVE',
                pitanje: 'Složi naziv skandinavske države poznate po fjordovima.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv države.', trajanjeMs: 30000,
                slova: ['N', 'O', 'R', 'V', 'E', 'Š', 'K', 'A'], prihvaceni: ['Norveška'], resenje: 'Norveška', poeni: 3
            },
            {
                id: 'maslina', kategorija: 'BILJKE',
                pitanje: 'Složi naziv mediteranske biljke od čijih se plodova pravi ulje.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv biljke.', trajanjeMs: 30000,
                slova: ['M', 'A', 'S', 'L', 'I', 'N', 'A'], prihvaceni: ['Maslina'], resenje: 'Maslina', poeni: 3
            },
            {
                id: 'tigar', kategorija: 'ŽIVOTINJE',
                pitanje: 'Složi naziv velike mačke sa prugama.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv životinje.', trajanjeMs: 30000,
                slova: ['T', 'I', 'G', 'A', 'R'], prihvaceni: ['Tigar'], resenje: 'Tigar', poeni: 3
            },
            {
                id: 'sekstant', kategorija: 'PREDMETI',
                pitanje: 'Složi naziv navigacionog instrumenta koji se koristi pri određivanju položaja.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv predmeta.', trajanjeMs: 30000,
                slova: ['S', 'E', 'K', 'S', 'T', 'A', 'N', 'T'], prihvaceni: ['Sekstant'], resenje: 'Sekstant', poeni: 3
            },
            {
                id: 'amazon', kategorija: 'REKE',
                pitanje: 'Složi naziv reke sa najvećim protokom na svetu.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv reke.', trajanjeMs: 30000,
                slova: ['A', 'M', 'A', 'Z', 'O', 'N'], prihvaceni: ['Amazon'], resenje: 'Amazon', poeni: 3
            },
            {
                id: 'orinoko', kategorija: 'REKE',
                pitanje: 'Složi naziv velike reke u severnom delu Južne Amerike.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv reke.', trajanjeMs: 30000,
                slova: ['O', 'R', 'I', 'N', 'O', 'K', 'O'], prihvaceni: ['Orinoko'], resenje: 'Orinoko', poeni: 3
            },
            {
                id: 'andi', kategorija: 'PLANINE',
                pitanje: 'Složi naziv najdužeg planinskog lanca na kopnu.',
                uputstvo: 'Dodirni slova redom i složi naziv planinskog lanca.', trajanjeMs: 30000,
                slova: ['A', 'N', 'D', 'I'], prihvaceni: ['Andi'], resenje: 'Andi', poeni: 3
            },
            {
                id: 'kairo', kategorija: 'GRADOVI',
                pitanje: 'Složi naziv glavnog grada Egipta.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv grada.', trajanjeMs: 30000,
                slova: ['K', 'A', 'I', 'R', 'O'], prihvaceni: ['Kairo'], resenje: 'Kairo', poeni: 3
            },
            {
                id: 'lima', kategorija: 'GRADOVI',
                pitanje: 'Složi naziv glavnog grada Perua.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv grada.', trajanjeMs: 30000,
                slova: ['L', 'I', 'M', 'A'], prihvaceni: ['Lima'], resenje: 'Lima', poeni: 3
            },
            {
                id: 'cile', kategorija: 'DRŽAVE',
                pitanje: 'Složi naziv države koja se pruža između Anda i Tihog okeana, južno od Perua.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv države.', trajanjeMs: 30000,
                slova: ['Č', 'I', 'L', 'E'], prihvaceni: ['Čile'], resenje: 'Čile', poeni: 3
            },
            {
                id: 'indija', kategorija: 'DRŽAVE',
                pitanje: 'Složi naziv države čiji je glavni grad Nju Delhi.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv države.', trajanjeMs: 30000,
                slova: ['I', 'N', 'D', 'I', 'J', 'A'], prihvaceni: ['Indija'], resenje: 'Indija', poeni: 3
            },
            {
                id: 'bambus', kategorija: 'BILJKE',
                pitanje: 'Složi naziv biljke kojom se hrani panda.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv biljke.', trajanjeMs: 30000,
                slova: ['B', 'A', 'M', 'B', 'U', 'S'], prihvaceni: ['Bambus'], resenje: 'Bambus', poeni: 3
            },
            {
                id: 'koala', kategorija: 'ŽIVOTINJE',
                pitanje: 'Složi naziv australijske životinje koja živi na drveću.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv životinje.', trajanjeMs: 30000,
                slova: ['K', 'O', 'A', 'L', 'A'], prihvaceni: ['Koala'], resenje: 'Koala', poeni: 3
            },
            {
                id: 'mapa', kategorija: 'PREDMETI',
                pitanje: 'Složi naziv predmeta na kojem su prikazani gradovi, države i reke.',
                uputstvo: 'Dodirni slova redom i složi tačan naziv predmeta.', trajanjeMs: 30000,
                slova: ['M', 'A', 'P', 'A'], prihvaceni: ['Mapa'], resenje: 'Mapa', poeni: 3
            }
        ]
    },
    {
        id: 'pronadji-uljeza',
        tip: 'uljez',
        naziv: Termini.runde.uljez.naziv,
        kategorija: 'PRONAĐI RAZLIKU',
        brojPitanja: 4,
        pitanja: [
            {
                id: 'prestonice', kategorija: 'GRADOVI',
                pitanje: 'Tri grada su glavni gradovi država, a jedan nije.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Madrid', 'Rim', 'Lisabon', 'Barselona'],
                uljezIndeks: 3,
                objasnjenje: 'Barselona je uljez jer nije glavni grad Španije.',
                poeni: 2
            },
            {
                id: 'reke-planina', kategorija: 'REKE I PLANINE',
                pitanje: 'Tri pojma su reke, a jedan je planina.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Dunav', 'Drina', 'Sava', 'Kopaonik'],
                uljezIndeks: 3,
                objasnjenje: 'Kopaonik je planinski masiv, dok su ostalo reke.',
                poeni: 2
            },
            {
                id: 'predmeti-zivotinja', kategorija: 'PREDMETI I ŽIVOTINJE',
                pitanje: 'Tri pojma su predmeti za snalaženje ili posmatranje, a jedan je životinja.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Kompas', 'Globus', 'Sekstant', 'Lemur'],
                uljezIndeks: 3,
                objasnjenje: 'Lemur je životinja, dok su kompas, globus i sekstant predmeti.',
                poeni: 2
            },
            {
                id: 'drzave-grad', kategorija: 'DRŽAVE I GRADOVI',
                pitanje: 'Koji od ponuđenih naziva ne označava državu?',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Portugal', 'Peru', 'Pariz', 'Panama'],
                uljezIndeks: 2,
                objasnjenje: 'Pariz je grad, dok su Portugal, Peru i Panama države.',
                poeni: 2
            },
            {
                id: 'biljke-predmet', kategorija: 'BILJKE I PREDMETI',
                pitanje: 'Tri pojma su biljke, a jedan je predmet.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Suncokret', 'Smokva', 'Kompas', 'Spanać'],
                uljezIndeks: 2,
                objasnjenje: 'Kompas je predmet, dok su suncokret, smokva i spanać biljke.',
                poeni: 2
            },
            {
                id: 'zivotinje-drzava', kategorija: 'ŽIVOTINJE I DRŽAVE',
                pitanje: 'Tri pojma su životinje, a jedan je država.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Kengur', 'Lemur', 'Portugal', 'Panda'],
                uljezIndeks: 2,
                objasnjenje: 'Portugal je država, dok su kengur, lemur i panda životinje.',
                poeni: 2
            },
            {
                id: 'gradovi-srbija', kategorija: 'GRADOVI',
                pitanje: 'Tri grada su u Srbiji, a jedan je glavni grad susedne države.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Beograd', 'Niš', 'Novi Sad', 'Skoplje'], uljezIndeks: 3,
                objasnjenje: 'Skoplje je glavni grad Severne Makedonije, dok su ostali gradovi u Srbiji.', poeni: 2
            },
            {
                id: 'drzave-eu', kategorija: 'DRŽAVE',
                pitanje: 'Tri države su članice Evropske unije, a jedna nije.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Portugal', 'Slovačka', 'Grčka', 'Norveška'], uljezIndeks: 3,
                objasnjenje: 'Norveška nije članica Evropske unije.', poeni: 2
            },
            {
                id: 'kontinenti-drzava', kategorija: 'DRŽAVE',
                pitanje: 'Tri pojma su kontinenti, a jedan je država.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Evropa', 'Azija', 'Afrika', 'Argentina'], uljezIndeks: 3,
                objasnjenje: 'Argentina je država, dok su Evropa, Azija i Afrika kontinenti.', poeni: 2
            },
            {
                id: 'ostrva-grad', kategorija: 'OSTRVA I GRADOVI',
                pitanje: 'Koji od ovih naziva ne označava ostrvo u Hrvatskoj?',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Hvar', 'Brač', 'Krk', 'Zadar'], uljezIndeks: 3,
                objasnjenje: 'Zadar je grad na kopnu. Hvar, Brač i Krk su ostrva. Hvar i Krk su i imena gradova.', poeni: 2
            },
            {
                id: 'mora-reka', kategorija: 'REKE',
                pitanje: 'Tri pojma su mora, a jedan je reka.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Jadransko more', 'Egejsko more', 'Crno more', 'Morava'], uljezIndeks: 3,
                objasnjenje: 'Morava je reka, dok su ostali pojmovi mora.', poeni: 2
            },
            {
                id: 'planinski-lanci-vulkan', kategorija: 'PLANINE',
                pitanje: 'Tri pojma su planinski lanci, a jedan je vulkan.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Alpi', 'Andi', 'Karpati', 'Etna'], uljezIndeks: 3,
                objasnjenje: 'Etna je vulkan na Siciliji, dok su Alpi, Andi i Karpati planinski lanci.', poeni: 2
            },
            {
                id: 'zivotinje-biljka', kategorija: 'ŽIVOTINJE I BILJKE',
                pitanje: 'Tri pojma su životinje, a jedan je biljka.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Panda', 'Koala', 'Lama', 'Bambus'], uljezIndeks: 3,
                objasnjenje: 'Bambus je biljka, dok su panda, koala i lama životinje.', poeni: 2
            },
            {
                id: 'biljke-zivotinja', kategorija: 'BILJKE I ŽIVOTINJE',
                pitanje: 'Tri pojma su biljke, a jedan je životinja.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Hrast', 'Javor', 'Maslina', 'Ris'], uljezIndeks: 3,
                objasnjenje: 'Ris je životinja, dok su hrast, javor i maslina biljke.', poeni: 2
            },
            {
                id: 'predmeti-grad', kategorija: 'PREDMETI I GRADOVI',
                pitanje: 'Tri pojma su predmeti, a jedan je grad.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Kompas', 'Atlas', 'Globus', 'Lisabon'], uljezIndeks: 3,
                objasnjenje: 'Lisabon je grad, dok su kompas, atlas i globus predmeti.', poeni: 2
            },
            {
                id: 'prestonice-reka', kategorija: 'GRADOVI I REKE',
                pitanje: 'Tri pojma su evropske prestonice, a jedan je reka.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Beč', 'Prag', 'Rim', 'Sava'], uljezIndeks: 3,
                objasnjenje: 'Sava je reka, dok su Beč, Prag i Rim evropske prestonice.', poeni: 2
            },
            {
                id: 'drzave-prestonica', kategorija: 'DRŽAVE I GRADOVI',
                pitanje: 'Koji naziv označava prestonicu jedne od preostale tri države?',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Austrija', 'Italija', 'Češka', 'Beč'], uljezIndeks: 3,
                objasnjenje: 'Beč je glavni grad Austrije, dok su ostali pojmovi države.', poeni: 2
            },
            {
                id: 'prestonice-planina', kategorija: 'GRADOVI I PLANINE',
                pitanje: 'Tri pojma su prestonice, a jedan je planinski vrh.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Tirana', 'Riga', 'Oslo', 'Triglav'], uljezIndeks: 3,
                objasnjenje: 'Triglav je planinski vrh, dok su Tirana, Riga i Oslo prestonice.', poeni: 2
            },
            {
                id: 'reke-jezero', kategorija: 'REKE',
                pitanje: 'Tri pojma su reke, a jedan je jezero.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Drava', 'Sava', 'Neretva', 'Ohridsko jezero'], uljezIndeks: 3,
                objasnjenje: 'Ohridsko jezero je jezero, dok su Drava, Sava i Neretva reke.', poeni: 2
            },
            {
                id: 'africke-drzave-grad', kategorija: 'DRŽAVE I GRADOVI',
                pitanje: 'Tri pojma su afričke države, a jedan je grad.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Kenija', 'Tanzanija', 'Uganda', 'Tokio'], uljezIndeks: 3,
                objasnjenje: 'Tokio je grad u Japanu, dok su Kenija, Tanzanija i Uganda afričke države.', poeni: 2
            },
            {
                id: 'spanija-drzava', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Tri pojma su gradovi u Španiji, a jedan je država.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Madrid', 'Sevilja', 'Valensija', 'Portugal'], uljezIndeks: 3,
                objasnjenje: 'Portugal je država, dok su Madrid, Sevilja i Valensija gradovi u Španiji.', poeni: 2
            },
            {
                id: 'kontinenti-zivotinja', kategorija: 'ŽIVOTINJE',
                pitanje: 'Tri pojma su kontinenti, a jedan je životinja.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Afrika', 'Azija', 'Evropa', 'Panda'], uljezIndeks: 3,
                objasnjenje: 'Panda je životinja, dok su Afrika, Azija i Evropa kontinenti.', poeni: 2
            },
            {
                id: 'okeani-drzava', kategorija: 'DRŽAVE',
                pitanje: 'Tri pojma su okeani, a jedan je država.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Tihi okean', 'Atlantski okean', 'Indijski okean', 'Srbija'], uljezIndeks: 3,
                objasnjenje: 'Srbija je država, dok su ostali pojmovi okeani.', poeni: 2
            },
            {
                id: 'kartografski-predmeti', kategorija: 'PREDMETI I REKE',
                pitanje: 'Koji od ovih pojmova označava reku?',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Atlas', 'Globus', 'Kompas', 'Drina'], uljezIndeks: 3,
                objasnjenje: 'Drina je reka, dok su atlas, globus i kompas predmeti za snalaženje.', poeni: 2
            },
            {
                id: 'planine-grad', kategorija: 'PLANINE I GRADOVI',
                pitanje: 'Tri pojma su planine, a jedan je grad.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Tara', 'Avala', 'Zlatibor', 'Pariz'], uljezIndeks: 3,
                objasnjenje: 'Pariz je grad, dok su Tara, Avala i Zlatibor planine.', poeni: 2
            },
            {
                id: 'vulkani-planinski-lanac', kategorija: 'PLANINE',
                pitanje: 'Tri pojma su vulkani, a jedan je planinski lanac.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Etna', 'Vezuv', 'Fudži', 'Karpati'], uljezIndeks: 3,
                objasnjenje: 'Karpati su planinski lanac, dok su Etna, Vezuv i Fudži vulkani.', poeni: 2
            },
            {
                id: 'latinoamericke-prestonice-vrh', kategorija: 'GRADOVI I PLANINE',
                pitanje: 'Tri pojma su prestonice država Južne Amerike, a jedan je planinski vrh.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Lima', 'Kito', 'Santjago', 'Everest'], uljezIndeks: 3,
                objasnjenje: 'Everest je planinski vrh, dok su Lima, Kito i Santjago prestonice država Južne Amerike.', poeni: 2
            },
            {
                id: 'africke-reke-drzava', kategorija: 'REKE I DRŽAVE',
                pitanje: 'Koji od ovih naziva ne označava afričku reku?',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Nil', 'Kongo', 'Niger', 'Angola'], uljezIndeks: 3,
                objasnjenje: 'Nil, Kongo i Niger su nazivi afričkih reka. Angola je država u jugozapadnoj Africi.', poeni: 2
            },
            {
                id: 'okeani-pustinja', kategorija: 'REKE',
                pitanje: 'Tri pojma su okeani, a jedan je pustinja.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Atlantski okean', 'Tihi okean', 'Indijski okean', 'Sahara'], uljezIndeks: 3,
                objasnjenje: 'Sahara je pustinja, dok su ostali pojmovi okeani.', poeni: 2
            },
            {
                id: 'australijski-gradovi-drzava', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Tri pojma su gradovi u Australiji, a jedan je država.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Sidnej', 'Melburn', 'Pert', 'Japan'], uljezIndeks: 3,
                objasnjenje: 'Japan je država, dok su Sidnej, Melburn i Pert gradovi u Australiji.', poeni: 2
            },
            {
                id: 'azijske-drzave-grad', kategorija: 'DRŽAVE I GRADOVI',
                pitanje: 'Tri pojma su države u Aziji, a jedan je grad u Africi.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Indija', 'Tajland', 'Vijetnam', 'Kairo'], uljezIndeks: 3,
                objasnjenje: 'Kairo je grad u Africi, dok su Indija, Tajland i Vijetnam države u Aziji.', poeni: 2
            },
            {
                id: 'planine-reka-svet', kategorija: 'PLANINE I REKE',
                pitanje: 'Tri pojma su planinski lanci, a jedan je reka.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Andi', 'Himalaji', 'Alpi', 'Niger'], uljezIndeks: 3,
                objasnjenje: 'Niger je reka, dok su Andi, Himalaji i Alpi planinski lanci.', poeni: 2
            },
            {
                id: 'biljke-zivotinja-svet', kategorija: 'BILJKE I ŽIVOTINJE',
                pitanje: 'Tri pojma su biljke, a jedan je životinja.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Kaktus', 'Bambus', 'Lala', 'Koala'], uljezIndeks: 3,
                objasnjenje: 'Koala je životinja, dok su kaktus, bambus i lala biljke.', poeni: 2
            },
            {
                id: 'jezera-reka-svet', kategorija: 'REKE',
                pitanje: 'Tri pojma su jezera, a jedan je reka.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Bajkalsko jezero', 'Viktorijino jezero', 'Titikaka', 'Amazon'], uljezIndeks: 3,
                objasnjenje: 'Amazon je reka. Ostala tri naziva označavaju jezera.', poeni: 2
            },
            {
                id: 'ostrva-kontinent', kategorija: 'DRŽAVE',
                pitanje: 'Tri pojma su ostrva, a jedan je kontinent.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Java', 'Sumatra', 'Borneo', 'Evropa'], uljezIndeks: 3,
                objasnjenje: 'Evropa je kontinent, dok su Java, Sumatra i Borneo ostrva.', poeni: 2
            },
            {
                id: 'kartografski-predmeti-drzava', kategorija: 'PREDMETI I DRŽAVE',
                pitanje: 'Tri pojma su predmeti za snalaženje, a jedan je država.',
                uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
                opcije: ['Mapa', 'Kompas', 'Globus', 'Kanada'], uljezIndeks: 3,
                objasnjenje: 'Kanada je država, dok su mapa, kompas i globus predmeti za snalaženje.', poeni: 2
            }
        ]
    },
    {
        id: 'ko-sam-ja',
        tip: 'misterija',
        naziv: Termini.runde.misterija.naziv,
        kategorija: 'MISTERIOZNI POJAM',
        brojPitanja: 4,
        pitanja: [
            {
                id: 'kompas', kategorija: 'PREDMETI',
                pitanje: 'Pogodi pojam što ranije — svaki novi trag donosi manje poena.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam predmet na slovo K. Nastao sam u drevnoj Kini.',
                    'Služim za orijentaciju u prostoru i imam magnetnu iglu.',
                    'Pokazujem magnetni sever.'
                ],
                prihvaceni: ['Kompas']
            },
            {
                id: 'kengur', kategorija: 'ŽIVOTINJE',
                pitanje: 'Pogodi životinju što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam životinja na slovo K i živim u Australiji.',
                    'Ženka nosi mladunče u torbi.',
                    'Krećem se velikim skokovima.'
                ],
                prihvaceni: ['Kengur']
            },
            {
                id: 'fudzi', kategorija: 'PLANINE',
                pitanje: 'Pogodi planinu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam planina na slovo F i nalazim se u Japanu.',
                    'U mom podnožju nalazi se čuvena oblast Pet jezera.',
                    'Prepoznatljiv sam simbol Japana.'
                ],
                prihvaceni: ['Fudži', 'Fuji']
            },
            {
                id: 'pariz', kategorija: 'GRADOVI',
                pitanje: 'Pogodi grad što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam grad na reci Seni.',
                    'Poznat sam po Ajfelovom tornju i muzeju Luvr.',
                    'Glavni sam grad Francuske.'
                ],
                prihvaceni: ['Pariz', 'Paris']
            },
            {
                id: 'dunav', kategorija: 'REKE',
                pitanje: 'Pogodi reku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam reka na slovo D i protičem kroz više evropskih prestonica.',
                    'Protičem kroz Beč, Bratislavu, Budimpeštu i Beograd.',
                    'Po dužini sam druga reka u Evropi, posle Volge.'
                ],
                prihvaceni: ['Dunav']
            },
            {
                id: 'portugal', kategorija: 'DRŽAVE',
                pitanje: 'Pogodi državu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam država na zapadu Evrope i izlazim na Atlantski okean.',
                    'Poznata sam po muzici koja se zove fado.',
                    'Moja prestonica je Lisabon.'
                ],
                prihvaceni: ['Portugal']
            },
            {
                id: 'suncokret', kategorija: 'BILJKE',
                pitanje: 'Pogodi biljku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam biljka na slovo S.',
                    'Imam krupnu cvetnu glavu i semenke od kojih se pravi ulje.',
                    'Prepoznaješ me po velikim žutim laticama.'
                ],
                prihvaceni: ['Suncokret']
            },
            {
                id: 'beograd', kategorija: 'GRADOVI',
                pitanje: 'Pogodi grad što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se na ušću Save u Dunav.',
                    'Poznat sam po Kalemegdanu i Beogradskoj tvrđavi.',
                    'Glavni sam grad Srbije.'
                ],
                prihvaceni: ['Beograd']
            },
            {
                id: 'amazon', kategorija: 'REKE',
                pitanje: 'Pogodi reku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Protičem kroz Južnu Ameriku i oblast tropskih kišnih šuma.',
                    'Najveća sam reka na svetu po količini vode koju nosim.',
                    'Ulivam se u Atlantski okean.'
                ],
                prihvaceni: ['Amazon', 'Amazonka']
            },
            {
                id: 'sahara', kategorija: 'PUSTINJE',
                pitanje: 'Pogodi geografski pojam što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se u severnoj Africi.',
                    'Najveća sam topla pustinja na svetu.',
                    'Ime mi je često povezano sa peskom, oazama i kamilama.'
                ],
                prihvaceni: ['Sahara']
            },
            {
                id: 'japan', kategorija: 'DRŽAVE',
                pitanje: 'Pogodi državu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam ostrvska država u Tihom okeanu.',
                    'Moj glavni grad je Tokio, a poznata planina Fudži.',
                    'Često me nazivaju Zemljom izlazećeg sunca.'
                ],
                prihvaceni: ['Japan']
            },
            {
                id: 'panda', kategorija: 'ŽIVOTINJE',
                pitanje: 'Pogodi životinju što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam sisar prepoznatljiv po crno-belom krznu.',
                    'Živim u planinskim oblastima Kine.',
                    'Najpoznatija sam po tome što jedem bambus.'
                ],
                prihvaceni: ['Panda', 'Džinovska panda']
            },
            {
                id: 'baobab', kategorija: 'BILJKE',
                pitanje: 'Pogodi biljku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam drvo sa veoma širokim stablom.',
                    'Neke moje vrste rastu samo na Madagaskaru.',
                    'U svom stablu mogu da skladištim velike količine vode.'
                ],
                prihvaceni: ['Baobab']
            },
            {
                id: 'vezuv', kategorija: 'PLANINE',
                pitanje: 'Pogodi vulkan što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se blizu Napulja u Italiji.',
                    'Moja erupcija 79. godine zatrpala je Pompeju.',
                    'Nadvisujem Napuljski zaliv.'
                ],
                prihvaceni: ['Vezuv']
            },
            {
                id: 'oslo', kategorija: 'GRADOVI',
                pitanje: 'Pogodi grad što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se na obali istoimenog fjorda.',
                    'U meni se svake godine dodeljuje Nobelova nagrada za mir.',
                    'Glavni sam grad Norveške.'
                ],
                prihvaceni: ['Oslo']
            },
            {
                id: 'veliki-koralni-greben', kategorija: 'PRIRODNA GEOGRAFIJA',
                pitanje: 'Pogodi prirodni fenomen što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se u Koralnom moru kraj severoistočne obale Australije.',
                    'Najveći sam sistem koralnih grebena na svetu.',
                    'Prostirem se duž severoistočne obale australijske države Kvinslend.'
                ],
                prihvaceni: ['Veliki koralni greben', 'Great Barrier Reef']
            },
            {
                id: 'globus', kategorija: 'PREDMETI',
                pitanje: 'Pogodi predmet što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam predmet koji predstavlja Zemlju u umanjenom obliku.',
                    'Na meni možeš da pronađeš kontinente, države i okeane.',
                    'Najčešće sam okrugao i postavljen na osovinu.'
                ],
                prihvaceni: ['Globus']
            },
            {
                id: 'triglav', kategorija: 'PLANINE',
                pitanje: 'Pogodi planinu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se u Julijskim Alpima.',
                    'Najviši sam vrh Slovenije.',
                    'Moj obris je na grbu Slovenije.'
                ],
                prihvaceni: ['Triglav']
            },
            {
                id: 'nil', kategorija: 'REKE',
                pitanje: 'Pogodi reku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Protičem kroz severoistočnu Afriku.',
                    'Prolazim kroz Kairo i ulivam se u Sredozemno more.',
                    'Jedna sam od najdužih reka na svetu.'
                ],
                prihvaceni: ['Nil', 'Nile']
            },
            {
                id: 'kanada', kategorija: 'DRŽAVE',
                pitanje: 'Pogodi državu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se u Severnoj Americi.',
                    'Moj glavni grad je Otava, a na zastavi imam javorov list.',
                    'Po površini sam druga najveća država na svetu.'
                ],
                prihvaceni: ['Kanada', 'Canada']
            },
            {
                id: 'sidnej', kategorija: 'GRADOVI',
                pitanje: 'Pogodi grad što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se na jugoistočnoj obali Australije.',
                    'Poznat sam po zgradi opere čiji krov podseća na jedra.',
                    'Glavni sam grad australijske savezne države Novi Južni Vels.'
                ],
                prihvaceni: ['Sidnej', 'Sydney']
            },
            {
                id: 'maslina', kategorija: 'BILJKE',
                pitanje: 'Pogodi biljku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Rastem u toplim krajevima oko Sredozemnog mora.',
                    'Od mojih plodova pravi se cenjeno jestivo ulje.',
                    'Prepoznaješ me po uskim zelenim listovima i plodovima koji sazrevaju u tamnu boju.'
                ],
                prihvaceni: ['Maslina']
            },
            {
                id: 'vuk', kategorija: 'ŽIVOTINJE',
                pitanje: 'Pogodi životinju što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam sisar iz porodice pasa.',
                    'Živim i lovim u čoporu.',
                    'Poznat sam po zavijanju.'
                ],
                prihvaceni: ['Vuk']
            },
            {
                id: 'atlas', kategorija: 'PREDMETI',
                pitanje: 'Pogodi predmet što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam zbirka karata u jednoj knjizi ili publikaciji.',
                    'Pomažem ti da pronađeš države, gradove, reke i planine.',
                    'Moje ime nosi i mitski div koji je držao nebo.'
                ],
                prihvaceni: ['Atlas']
            },
            {
                id: 'antarktik', kategorija: 'PRIRODNA GEOGRAFIJA',
                pitanje: 'Pogodi geografski pojam što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se oko Južnog pola.',
                    'Najhladniji sam kontinent na Zemlji.',
                    'Led prekriva gotovo celu moju površinu.'
                ],
                prihvaceni: ['Antarktik', 'Antarktika']
            },
            {
                id: 'spanija', kategorija: 'DRŽAVE',
                pitanje: 'Pogodi državu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se na Pirinejskom poluostrvu u jugozapadnoj Evropi.',
                    'Moj glavni grad je Madrid.',
                    'Poznata sam po flamenku, tapasima i fudbalu.'
                ],
                prihvaceni: ['Španija']
            },
            {
                id: 'sava', kategorija: 'REKE',
                pitanje: 'Pogodi reku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nastajem u Sloveniji, spajanjem dve reke.',
                    'Protičem kroz Zagreb i uz obale Sremske Mitrovice.',
                    'U Beogradu se ulivam u Dunav.'
                ],
                prihvaceni: ['Sava']
            },
            {
                id: 'kilimandzaro', kategorija: 'PLANINE',
                pitanje: 'Pogodi planinu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se u istočnoj Africi.',
                    'Imam tri vulkanske kupe. Najviša se zove Kibo.',
                    'Najviša sam planina Afrike i nalazim se u Tanzaniji.'
                ],
                prihvaceni: ['Kilimandžaro', 'Kilimanjaro']
            },
            {
                id: 'orinoko', kategorija: 'REKE',
                pitanje: 'Pogodi reku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Protičem kroz severni deo Južne Amerike.',
                    'Delom svog toka razdvajam Venecuelu i Kolumbiju.',
                    'Ulivam se u Atlantski okean.'
                ],
                prihvaceni: ['Orinoko', 'Orinoco']
            },
            {
                id: 'novi-zeland', kategorija: 'DRŽAVE',
                pitanje: 'Pogodi državu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam ostrvska država u jugozapadnom Tihom okeanu.',
                    'Moj najveći grad je Okland.',
                    'Moja prestonica je Velington, a jedan od mojih simbola je ptica kivi.'
                ],
                prihvaceni: ['Novi Zeland', 'New Zealand']
            },
            {
                id: 'kairo', kategorija: 'GRADOVI',
                pitanje: 'Pogodi grad što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se na reci Nil u severnoj Africi.',
                    'U mojoj blizini su čuvene piramide u Gizi.',
                    'Glavni sam grad Egipta.'
                ],
                prihvaceni: ['Kairo']
            },
            {
                id: 'eukaliptus', kategorija: 'BILJKE',
                pitanje: 'Pogodi biljku što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam drvo čvrsto povezano sa Australijom.',
                    'Moji listovi su omiljena hrana koale.',
                    'Prepoznaješ me po mirisnim listovima iz kojih se dobija ulje.'
                ],
                prihvaceni: ['Eukaliptus']
            },
            {
                id: 'koala', kategorija: 'ŽIVOTINJE',
                pitanje: 'Pogodi životinju što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam torbar koji živi na drveću.',
                    'Moje prirodno stanište je Australija.',
                    'Najčešće jedem listove eukaliptusa.'
                ],
                prihvaceni: ['Koala']
            },
            {
                id: 'sekstant', kategorija: 'PREDMETI',
                pitanje: 'Pogodi predmet što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam instrument koji se koristi u navigaciji.',
                    'Pomažem da se meri ugao između nebeskog tela i horizonta.',
                    'Pomorci su me koristili da odrede položaj na moru.'
                ],
                prihvaceni: ['Sekstant']
            },
            {
                id: 'tihi-okean', kategorija: 'PRIRODNA GEOGRAFIJA',
                pitanje: 'Pogodi geografski pojam što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'U meni se nalazi Marijanski rov.',
                    'Nalazim se između Azije i Australije na zapadu, te Amerika na istoku.',
                    'Najveći sam okean na Zemlji.'
                ],
                prihvaceni: ['Tihi okean', 'Pacifik']
            },
            {
                id: 'veliki-kanjon', kategorija: 'PRIRODNA GEOGRAFIJA',
                pitanje: 'Pogodi prirodni fenomen što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Nalazim se u saveznoj državi Arizona u Sjedinjenim Američkim Državama.',
                    'Izdubila me je reka Kolorado tokom miliona godina.',
                    'Jedan sam od najpoznatijih velikih kanjona na svetu.'
                ],
                prihvaceni: ['Veliki kanjon', 'Grand Canyon']
            },
            {
                id: 'madagaskar', kategorija: 'DRŽAVE',
                pitanje: 'Pogodi državu što ranije.',
                uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
                tragovi: [
                    'Ja sam veliko ostrvo uz jugoistočnu obalu Afrike.',
                    'Od afričkog kopna odvaja me Mozambički moreuz.',
                    'Na meni žive lemuri i rastu baobabi.'
                ],
                prihvaceni: ['Madagaskar', 'Madagascar']
            }
        ]
    },
    {
        id: 'emoji-geografija',
        tip: 'emoji',
        naziv: Termini.runde.emoji.naziv,
        kategorija: 'VIZUELNI ZADACI',
        brojPitanja: 4,
        pitanja: [
            {
                id: 'pariz', kategorija: 'GRADOVI', tezina: 3,
                pitanje: 'Koju prestonicu na Seni predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv grada.', trajanjeMs: 28000,
                emoji: '🥐  🎨  🇫🇷', prihvaceni: ['Pariz', 'Paris'], resenje: 'Pariz', poeni: 3
            },
            {
                id: 'australija', kategorija: 'DRŽAVE I ŽIVOTINJE', tezina: 3,
                pitanje: 'Koju državu predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv države.', trajanjeMs: 28000,
                emoji: '🦘  🪃  🏖️', prihvaceni: ['Australija', 'Australia'], resenje: 'Australija', poeni: 3
            },
            {
                id: 'njujork', kategorija: 'GRADOVI', tezina: 3,
                pitanje: 'Koji grad predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv grada.', trajanjeMs: 28000,
                emoji: '🗽  🚕  🍎', prihvaceni: ['Njujork', 'New York', 'New York City', 'Nju Jork'], resenje: 'Njujork', poeni: 3
            },
            {
                id: 'kompas', kategorija: 'PREDMETI', tezina: 3,
                pitanje: 'Koji predmet predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv predmeta.', trajanjeMs: 28000,
                emoji: '🧭  🧲  🗺️', prihvaceni: ['Kompas'], resenje: 'Kompas', poeni: 3
            },
            {
                id: 'dunav', kategorija: 'REKE',
                pitanje: 'Koja reka protiče kroz Beč, Budimpeštu i Beograd?',
                uputstvo: 'Upiši naziv reke.', trajanjeMs: 28000,
                emoji: '🇦🇹  🇭🇺  🇷🇸  🚢', prihvaceni: ['Dunav'], resenje: 'Dunav', poeni: 3
            },
            {
                id: 'kopaonik', kategorija: 'PLANINE',
                pitanje: 'Na kojoj se planini nalazi Pančićev vrh?',
                uputstvo: 'Upiši naziv planine.', trajanjeMs: 28000,
                emoji: '🏔️  🎿  🇷🇸', prihvaceni: ['Kopaonik'], resenje: 'Kopaonik', poeni: 3
            },
            {
                id: 'suncokret', kategorija: 'BILJKE',
                pitanje: 'Koju biljku predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv biljke.', trajanjeMs: 28000,
                emoji: '🌻  ☀️  🌱', prihvaceni: ['Suncokret'], resenje: 'Suncokret', poeni: 3
            },
            {
                id: 'london', kategorija: 'GRADOVI', tezina: 3,
                pitanje: 'Koji grad predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv grada.', trajanjeMs: 28000,
                emoji: '🎡  🚌  🇬🇧', prihvaceni: ['London'], resenje: 'London', poeni: 3
            },
            {
                id: 'rim', kategorija: 'GRADOVI', tezina: 3,
                pitanje: 'Koji grad prepoznaješ po Koloseumu?',
                uputstvo: 'Upiši naziv grada.', trajanjeMs: 28000,
                emoji: '🏛️  🍕  🇮🇹', prihvaceni: ['Rim'], resenje: 'Rim', poeni: 3
            },
            {
                id: 'brazil', kategorija: 'DRŽAVE', tezina: 3,
                pitanje: 'Koju državu predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv države.', trajanjeMs: 28000,
                emoji: '⚽  🌴  🇧🇷', prihvaceni: ['Brazil', 'Brasil'], resenje: 'Brazil', poeni: 3
            },
            {
                id: 'tokio', kategorija: 'GRADOVI', tezina: 3,
                pitanje: 'Koja je prestonica države prikazane zastavom?',
                uputstvo: 'Upiši naziv grada.', trajanjeMs: 28000,
                emoji: '🍣  🚄  🇯🇵', prihvaceni: ['Tokio', 'Tokyo'], resenje: 'Tokio', poeni: 3
            },
            {
                id: 'egipat', kategorija: 'DRŽAVE', tezina: 3,
                pitanje: 'Koju državu predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv države.', trajanjeMs: 28000,
                emoji: '🐪  🏺  🇪🇬', prihvaceni: ['Egipat'], resenje: 'Egipat', poeni: 3
            },
            {
                id: 'sahara', kategorija: 'PRIRODNA GEOGRAFIJA',
                pitanje: 'Koja je najveća topla pustinja na svetu?',
                uputstvo: 'Upiši naziv pojma.', trajanjeMs: 28000,
                emoji: '🐪  ☀️  🏜️', prihvaceni: ['Sahara'], resenje: 'Sahara', poeni: 3
            },
            {
                id: 'nil', kategorija: 'REKE',
                pitanje: 'Koja reka protiče kroz glavni grad prikazane države?',
                uputstvo: 'Upiši naziv reke.', trajanjeMs: 28000,
                emoji: '🏜️  🇪🇬  🚣', prihvaceni: ['Nil', 'Nile'], resenje: 'Nil', poeni: 3
            },
            {
                id: 'everest', kategorija: 'PLANINE',
                pitanje: 'Koji je najviši vrh na granici Nepala i Kine?',
                uputstvo: 'Upiši naziv planine.', trajanjeMs: 28000,
                emoji: '🏔️  🧗  🇳🇵', prihvaceni: ['Everest', 'Mont Everest'], resenje: 'Everest', poeni: 3
            },
            {
                id: 'panda', kategorija: 'ŽIVOTINJE',
                pitanje: 'Koju životinju predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv životinje.', trajanjeMs: 28000,
                emoji: '🐼  🎋  🇨🇳', prihvaceni: ['Panda'], resenje: 'Panda', poeni: 3
            },
            {
                id: 'lala', kategorija: 'BILJKE',
                pitanje: 'Koju biljku predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv biljke.', trajanjeMs: 28000,
                emoji: '🌷  🇳🇱  🌱', prihvaceni: ['Lala', 'Tulipan'], resenje: 'Lala', poeni: 3
            },
            {
                id: 'berlin', kategorija: 'GRADOVI', tezina: 3,
                pitanje: 'Koji grad predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv grada.', trajanjeMs: 28000,
                emoji: '🐻  🧱  🇩🇪', prihvaceni: ['Berlin'], resenje: 'Berlin', poeni: 3
            },
            {
                id: 'spanija', kategorija: 'DRŽAVE', tezina: 3,
                pitanje: 'Koju državu predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv države.', trajanjeMs: 28000,
                emoji: '🐂  💃  🇪🇸', prihvaceni: ['Španija'], resenje: 'Španija', poeni: 3
            },
            {
                id: 'indija', kategorija: 'DRŽAVE', tezina: 3,
                pitanje: 'Koju državu predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv države.', trajanjeMs: 28000,
                emoji: '🕌  🐘  🇮🇳', prihvaceni: ['Indija', 'India'], resenje: 'Indija', poeni: 3
            },
            {
                id: 'alpi', kategorija: 'PLANINE',
                pitanje: 'Koji planinski venac se pruža kroz Švajcarsku i Austriju?',
                uputstvo: 'Upiši naziv planine ili masiva.', trajanjeMs: 28000,
                emoji: '🏔️  🎿  🇨🇭', prihvaceni: ['Alpi'], resenje: 'Alpi', poeni: 3
            },
            {
                id: 'sava', kategorija: 'REKE',
                pitanje: 'Koja reka protiče kroz Zagreb i uliva se u Dunav u Beogradu?',
                uputstvo: 'Upiši naziv reke.', trajanjeMs: 28000,
                emoji: '🇸🇮  🇭🇷  🇷🇸  🌉', prihvaceni: ['Sava'], resenje: 'Sava', poeni: 3
            },
            {
                id: 'maslina', kategorija: 'BILJKE',
                pitanje: 'Koju biljku predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv biljke.', trajanjeMs: 28000,
                emoji: '🫒  🇬🇷  🌱', prihvaceni: ['Maslina'], resenje: 'Maslina', poeni: 3
            },
            {
                id: 'pingvin', kategorija: 'ŽIVOTINJE',
                pitanje: 'Koju životinju predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv životinje.', trajanjeMs: 28000,
                emoji: '🐧  ❄️  🌊', prihvaceni: ['Pingvin'], resenje: 'Pingvin', poeni: 3
            },
            {
                id: 'atlas', kategorija: 'PREDMETI',
                pitanje: 'Koji predmet predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv predmeta.', trajanjeMs: 28000,
                emoji: '🗺️  📖  🌍', prihvaceni: ['Atlas'], resenje: 'Atlas', poeni: 3
            },
            {
                id: 'kairo', kategorija: 'GRADOVI', tezina: 3,
                pitanje: 'Koji se glavni grad nalazi u blizini piramida u Gizi?',
                uputstvo: 'Upiši naziv grada.', trajanjeMs: 28000,
                emoji: '🐪  🔺  🇪🇬', prihvaceni: ['Kairo'], resenje: 'Kairo', poeni: 3
            },
            {
                id: 'nijagarini-slapovi', kategorija: 'PRIRODNA GEOGRAFIJA',
                pitanje: 'Koji se poznati vodopadi nalaze na granici Kanade i SAD?',
                uputstvo: 'Upiši naziv pojma.', trajanjeMs: 28000,
                emoji: '💦  🍁  🇨🇦', prihvaceni: ['Nijagarini slapovi', 'Nijagarini vodopadi', 'Nijagara', 'Niagara Falls'], resenje: 'Nijagarini slapovi', poeni: 3
            },
            {
                id: 'meksiko', kategorija: 'DRŽAVE', tezina: 3,
                pitanje: 'Koju državu predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv države.', trajanjeMs: 28000,
                emoji: '🌮  🌵  🇲🇽', prihvaceni: ['Meksiko', 'Mexico'], resenje: 'Meksiko', poeni: 3
            },
            {
                id: 'juzna-afrika', kategorija: 'DRŽAVE', tezina: 3,
                pitanje: 'Koju državu predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv države.', trajanjeMs: 28000,
                emoji: '🦁  ⛰️  🇿🇦', prihvaceni: ['Južna Afrika', 'Južnoafrička Republika', 'JAR', 'South Africa'], resenje: 'Južna Afrika', poeni: 3
            },
            {
                id: 'peru', kategorija: 'DRŽAVE', tezina: 3,
                pitanje: 'Koju državu predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv države.', trajanjeMs: 28000,
                emoji: '🦙  🏔️  🇵🇪', prihvaceni: ['Peru'], resenje: 'Peru', poeni: 3
            },
            {
                id: 'kineski-zid', kategorija: 'PREDMETI',
                pitanje: 'Koju znamenitost predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv znamenitosti.', trajanjeMs: 28000,
                emoji: '🧱  🐉  🇨🇳', prihvaceni: ['Kineski zid', 'Veliki kineski zid'], resenje: 'Kineski zid', poeni: 3
            },
            {
                id: 'amazon', kategorija: 'REKE',
                pitanje: 'Koja reka u Brazilu ima najveći prosečan protok na svetu?',
                uputstvo: 'Upiši naziv reke.', trajanjeMs: 28000,
                emoji: '🌿  🐬  🇧🇷', prihvaceni: ['Amazon', 'Amazonka'], resenje: 'Amazon', poeni: 3
            },
            {
                id: 'kilimandzaro', kategorija: 'PLANINE',
                pitanje: 'Koja je najviša planina prikazane države?',
                uputstvo: 'Upiši naziv planine.', trajanjeMs: 28000,
                emoji: '🏔️  🌍  🇹🇿', prihvaceni: ['Kilimandžaro', 'Kilimanjaro'], resenje: 'Kilimandžaro', poeni: 3
            },
            {
                id: 'koala', kategorija: 'ŽIVOTINJE',
                pitanje: 'Koju životinju predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv životinje.', trajanjeMs: 28000,
                emoji: '🐨  🌿  🇦🇺', prihvaceni: ['Koala'], resenje: 'Koala', poeni: 3
            },
            {
                id: 'kaktus', kategorija: 'BILJKE',
                pitanje: 'Koju biljku predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv biljke.', trajanjeMs: 28000,
                emoji: '🌵  ☀️  🏜️', prihvaceni: ['Kaktus'], resenje: 'Kaktus', poeni: 3
            },
            {
                id: 'mapa', kategorija: 'PREDMETI',
                pitanje: 'Kako se zove prikaz terena na ravnoj podlozi koji koristiš uz kompas?',
                uputstvo: 'Upiši naziv predmeta.', trajanjeMs: 28000,
                emoji: '🗺️  📍  🧭', prihvaceni: ['Mapa', 'Karta', 'Geografska karta'], resenje: 'Mapa', poeni: 3
            },
            {
                id: 'antarktik', kategorija: 'PRIRODNA GEOGRAFIJA',
                pitanje: 'Koji kontinent predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv kontinenta.', trajanjeMs: 28000,
                emoji: '❄️  🐧  🧊', prihvaceni: ['Antarktik', 'Antarktika'], resenje: 'Antarktik', poeni: 3
            }
        ]
    },
    {
        id: 'geografski-pikado',
        tip: 'pikado',
        naziv: Termini.runde.pikado.naziv,
        kategorija: 'VELIKO FINALE · GEOGRAFSKI PIKADO',
        brojPitanja: 6,
        pitanja: [
            {
                id: 'pariz', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Parizu.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Pariz', cilj: { x: 50.48, y: 28.62 }
            },
            {
                id: 'kopaonik', kategorija: 'PLANINE · SRBIJA',
                pitanje: 'Postavi pin što bliže Pančićevom vrhu na Kopaoniku.',
                uputstvo: 'Izaberi mesto na karti Srbije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'srbija', grad: 'Kopaonik', cilj: { x: 48.9, y: 63.38 }
            },
            {
                id: 'rim', kategorija: 'GRADOVI · ITALIJA',
                pitanje: 'Postavi pin što bliže Rimu.',
                uputstvo: 'Izaberi mesto na karti Italije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'italija', grad: 'Rim', cilj: { x: 49.8, y: 45.8 }
            },
            {
                id: 'lion', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Lionu.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Lion', cilj: { x: 59.1, y: 53.4 }
            },
            {
                id: 'marsej', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Marseju.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Marsej', cilj: { x: 60.9, y: 72.9 }
            },
            {
                id: 'bordo', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Bordou.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Bordo', cilj: { x: 41.0, y: 60.7 }
            },
            {
                id: 'strasbur', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Strazburu.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Strazbur', cilj: { x: 68.8, y: 30.7 }
            },
            {
                id: 'beograd', kategorija: 'GRADOVI · SRBIJA',
                pitanje: 'Postavi pin što bliže Beogradu.',
                uputstvo: 'Izaberi mesto na karti Srbije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'srbija', grad: 'Beograd', cilj: { x: 45.87, y: 36.28 }
            },
            {
                id: 'novi-sad', kategorija: 'GRADOVI · SRBIJA',
                pitanje: 'Postavi pin što bliže Novom Sadu.',
                uputstvo: 'Izaberi mesto na karti Srbije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'srbija', grad: 'Novi Sad', cilj: { x: 40.48, y: 27.62 }
            },
            {
                id: 'nis', kategorija: 'GRADOVI · SRBIJA',
                pitanje: 'Postavi pin što bliže Nišu.',
                uputstvo: 'Izaberi mesto na karti Srbije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'srbija', grad: 'Niš', cilj: { x: 58.36, y: 62.73 }
            },
            {
                id: 'kragujevac', kategorija: 'GRADOVI · SRBIJA',
                pitanje: 'Postavi pin što bliže Kragujevcu.',
                uputstvo: 'Izaberi mesto na karti Srbije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'srbija', grad: 'Kragujevac', cilj: { x: 49.87, y: 50.24 }
            },
            {
                id: 'milano', kategorija: 'GRADOVI · ITALIJA',
                pitanje: 'Postavi pin što bliže Milanu.',
                uputstvo: 'Izaberi mesto na karti Italije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'italija', grad: 'Milano', cilj: { x: 39.5, y: 16.3 }
            },
            {
                id: 'napulj', kategorija: 'GRADOVI · ITALIJA',
                pitanje: 'Postavi pin što bliže Napulju.',
                uputstvo: 'Izaberi mesto na karti Italije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'italija', grad: 'Napulj', cilj: { x: 55.5, y: 53.35 }
            },
            {
                id: 'tuluz', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Tuluzu.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Tuluz', cilj: { x: 47.44, y: 70.7 }
            },
            {
                id: 'nantes', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Nantu.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Nant', cilj: { x: 37.43, y: 41.76 }
            },
            {
                id: 'lil', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Lilu.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Lil', cilj: { x: 52.84, y: 14.42 }
            },
            {
                id: 'nica', kategorija: 'GRADOVI · FRANCUSKA',
                pitanje: 'Postavi pin što bliže Nici.',
                uputstvo: 'Izaberi mesto na karti Francuske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'francuska', grad: 'Nica', cilj: { x: 66.9, y: 71.85 }
            },
            {
                id: 'torino', kategorija: 'GRADOVI · ITALIJA',
                pitanje: 'Postavi pin što bliže Torinu.',
                uputstvo: 'Izaberi mesto na karti Italije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'italija', grad: 'Torino', cilj: { x: 34.74, y: 19.47 }
            },
            {
                id: 'venecija', kategorija: 'GRADOVI · ITALIJA',
                pitanje: 'Postavi pin što bliže Veneciji.',
                uputstvo: 'Izaberi mesto na karti Italije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'italija', grad: 'Venecija', cilj: { x: 49.23, y: 16.45 }
            },
            {
                id: 'bolonja', kategorija: 'GRADOVI · ITALIJA',
                pitanje: 'Postavi pin što bliže Bolonji.',
                uputstvo: 'Izaberi mesto na karti Italije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'italija', grad: 'Bolonja', cilj: { x: 46.18, y: 24.27 }
            },
            {
                id: 'palermo', kategorija: 'GRADOVI · ITALIJA',
                pitanje: 'Postavi pin što bliže Palermu.',
                uputstvo: 'Izaberi mesto na karti Italije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'italija', grad: 'Palermo', cilj: { x: 52.7, y: 71.9 }
            },
            {
                id: 'pristina', kategorija: 'GRADOVI · SRBIJA',
                pitanje: 'Postavi pin što bliže Prištini.',
                uputstvo: 'Izaberi mesto na karti Srbije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'srbija', grad: 'Priština', cilj: { x: 52.02, y: 74.6 }
            },
            {
                id: 'prizren', kategorija: 'NASELJA · SRBIJA',
                pitanje: 'Postavi pin što bliže Prizrenu.',
                uputstvo: 'Dodirni nemu kartu Srbije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'srbija', grad: 'Prizren', cilj: { x: 48.32, y: 82.71 }
            },
            {
                id: 'lisabon-evropa', kategorija: 'GRADOVI · PORTUGAL',
                pitanje: 'Postavi pin što bliže Lisabonu.',
                uputstvo: 'Izaberi mesto na karti Portugala i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'portugal', grad: 'Lisabon', cilj: { x: 40.21, y: 64.01 }
            },
            {
                id: 'madrid-evropa', kategorija: 'GRADOVI · ŠPANIJA',
                pitanje: 'Postavi pin što bliže Madridu.',
                uputstvo: 'Izaberi mesto na karti Španije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'spanija', grad: 'Madrid', cilj: { x: 44.39, y: 42.29 }
            },
            {
                id: 'dablin-evropa', kategorija: 'GRADOVI · IRSKA',
                pitanje: 'Postavi pin što bliže Dablinu.',
                uputstvo: 'Izaberi mesto na karti Irske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'irska', grad: 'Dablin', cilj: { x: 65.28, y: 52.34 }
            },
            {
                id: 'london-evropa', kategorija: 'GRADOVI · UJEDINJENO KRALJEVSTVO',
                pitanje: 'Postavi pin što bliže Londonu.',
                uputstvo: 'Izaberi mesto na karti Ujedinjenog Kraljevstva i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'ujedinjeno-kraljevstvo', grad: 'London', cilj: { x: 58.70, y: 80.55 }
            },
            {
                id: 'sombor', kategorija: 'GRADOVI · SRBIJA',
                pitanje: 'Postavi pin što bliže Somboru.',
                uputstvo: 'Izaberi mesto na karti Srbije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'srbija', grad: 'Sombor', cilj: { x: 34.24, y: 18.01 }
            },
            {
                id: 'berlin-nemacka', kategorija: 'GRADOVI · NEMAČKA',
                pitanje: 'Postavi pin što bliže Berlinu.',
                uputstvo: 'Izaberi mesto na karti Nemačke i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'nemacka', grad: 'Berlin', cilj: { x: 62.19, y: 37.26 }
            },
            {
                id: 'prag-evropa', kategorija: 'GRADOVI · ČEŠKA',
                pitanje: 'Postavi pin što bliže Pragu.',
                uputstvo: 'Izaberi mesto na karti Češke i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'ceska', grad: 'Prag', cilj: { x: 38.30, y: 42.50 }
            },
            {
                id: 'budimpesta-evropa', kategorija: 'GRADOVI · MAĐARSKA',
                pitanje: 'Postavi pin što bliže Budimpešti.',
                uputstvo: 'Izaberi mesto na karti Mađarske i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'madjarska', grad: 'Budimpešta', cilj: { x: 44.90, y: 41.18 }
            },
            {
                id: 'atina-grcka', kategorija: 'GRADOVI · GRČKA',
                pitanje: 'Postavi pin što bliže Atini.',
                uputstvo: 'Izaberi mesto na karti Grčke i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'grcka', grad: 'Atina', cilj: { x: 48.81, y: 54.53 }
            },
            {
                id: 'bukurest-evropa', kategorija: 'GRADOVI · RUMUNIJA',
                pitanje: 'Postavi pin što bliže Bukureštu.',
                uputstvo: 'Izaberi mesto na karti Rumunije i potvrdi položaj pina.', trajanjeMs: 40000,
                mapa: 'rumunija', grad: 'Bukurešt', cilj: { x: 58.70, y: 77.89 }
            }
        ]
    }
];

// Pomoćne funkcije za dopune svih sedam rundi.
const napraviKvizTrojku = (id, kategorija, pitanje, prihvaceni, dopune = {}) => ({
    id, kategorija, pitanje,
    uputstvo: 'Svaki tačan pojam donosi 1 poen. Dobijaš još 1 poen ako bar jedan tvoj tačan pojam protivnik nema.',
    trajanjeMs: 45000, trazeno: 3, prihvaceni, ...dopune
});
const napraviKvizSpojnice = (id, kategorija, pitanje, parovi) => ({
    id, kategorija, pitanje, uputstvo: 'Svaki pravilno spojen par nosi 1 poen.', trajanjeMs: 55000, parovi
});
// Rastavljanje po rečima sprečava spajanje digrafa preko razmaka.
function plociceAnagrama(resenje) {
    return BazaPodataka.normalizujUnos(resenje).match(/LJ|NJ|DŽ|[^\s]/gu);
}

function promesajAnagram(pitanje, random = Math.random) {
    const slova = promesajDeterministicki(pitanje.slova, random);
    // Isti broj poziva generatora kao pre spajanja digrafa zbog sledećih dnevnih rundi.
    for (const slovo of slova) if (slovo.length === 2) random();
    if (normalizujKvizTekst(slova.join('')) === normalizujKvizTekst(pitanje.resenje)) {
        slova.push(slova.shift());
    }
    return slova;
}

const napraviKvizAnagram = (id, kategorija, pitanje, resenje) => ({
    id, kategorija, pitanje,
    uputstvo: 'Dodirni slova redom i složi tačan geografski pojam.',
    trajanjeMs: 30000,
    slova: plociceAnagrama(resenje),
    prihvaceni: [resenje], resenje, poeni: 3
});
const napraviKvizUljeza = (id, kategorija, pitanje, opcije, uljezIndeks, objasnjenje) => ({
    id, kategorija, pitanje, uputstvo: 'Odaberi uljeza.', trajanjeMs: 25000,
    opcije, uljezIndeks, objasnjenje, poeni: 2
});
const napraviKvizMisteriju = (id, kategorija, tragovi, prihvaceni) => ({
    id, kategorija,
    pitanje: 'Pogodi pojam što ranije — svaki novi trag donosi manje poena.',
    uputstvo: 'Pogađaj odmah ili sačekaj sledeći trag.', trajanjeMs: 33000,
    tragovi, prihvaceni
});
const napraviKvizEmoji = (id, kategorija, pitanje, emoji, resenje, prihvaceni = [resenje]) => ({
    id, kategorija, pitanje, uputstvo: 'Upiši naziv pojma.', trajanjeMs: 28000,
    emoji, prihvaceni, resenje, poeni: 3
});
const napraviKvizPikado = (id, kategorija, grad, mapa, cilj, trag = '') => ({
    id, kategorija, grad, mapa, cilj,
    pitanje: `Gde se na karti nalazi ${grad}?${trag ? ' ' + trag : ''}`,
    uputstvo: 'Izaberi mesto na karti i potvrdi položaj pina.', trajanjeMs: 40000
});

function regionalnaTrojka(id, drzava, slovo, gradovi) {
    const odgovori = Array.from(gradovi).filter(grad => grad.startsWith(slovo))
        .map(grad => BazaPodataka.nazivGradaZaPrikaz(grad, slovo));
    return {
        ...napraviKvizTrojku(id, 'GRADOVI ' + drzava.toUpperCase(), `Navedi tri grada ${drzava} na slovo ${slovo}.`, odgovori),
        ogranicenaKategorija: 'grad'
    };
}

const KVIZ_DODATNA_PITANJA = {
    'brzopotezne-trojke': [
        {
            ...napraviKvizTrojku('balkan-prestonice-b', 'EVROPSKE PRESTONICE', 'Navedi tri glavna grada na slovo B. To su prestonice Srbije, Rumunije i Mađarske.', ['Beograd', 'Bukurešt', 'Budimpešta']),
            ogranicenaKategorija: 'grad',
            varijante: { București: 'Bukurešt', Budapest: 'Budimpešta' }
        },
        {
            ...napraviKvizTrojku('balkan-gradovi-s', 'GRADOVI BALKANA', 'Navedi tri grada na slovo S. Dva su prestonice Bugarske i Severne Makedonije, a treći je najveći grad severne Grčke.', ['Sofija', 'Skoplje', 'Solun']),
            ogranicenaKategorija: 'grad',
            varijante: { Sofia: 'Sofija', Skopje: 'Skoplje' }
        },
        {
            ...napraviKvizTrojku('balkan-gradovi-a', 'GRČKA I TURSKA', 'Navedi tri grada na slovo A. Traže se prestonice Grčke i Turske i tursko letovalište čije ime počinje sa „Ant“ i ima osam slova.', ['Atina', 'Ankara', 'Antalija']),
            ogranicenaKategorija: 'grad',
            varijante: { Athina: 'Atina', Antalya: 'Antalija' }
        },
        {
            ...napraviKvizTrojku('balkan-gradovi-t', 'GRADOVI EVROPE', 'Navedi tri grada na slovo T. Jedan je prestonica Albanije, drugi je u rumunskom Banatu na Begeju, a treći je italijanska luka blizu Slovenije.', ['Tirana', 'Temišvar', 'Trst']),
            ogranicenaKategorija: 'grad',
            varijante: { Tiranë: 'Tirana', Timișoara: 'Temišvar', Trieste: 'Trst' }
        },
        napraviKvizTrojku('balkan-ostrva-k', 'SREDOZEMNA OSTRVA', 'Navedi tri ostrva na slovo K. Jedno je najveće u Grčkoj, drugo je 1916. primilo srpsku vojsku, a na trećem je Nikozija.', ['Krit', 'Krf', 'Kipar']),
        {
            ...napraviKvizTrojku('priroda-jezera-b', 'ALPSKA I DINARSKA JEZERA', 'Navedi tri jezera na slovo B. Jedno je kod Bleda, drugo prima Savicu, a treće je u prašumi na Bjelasici.', ['Bledsko jezero', 'Bohinjsko jezero', 'Biogradsko jezero']),
            varijante: { Bledsko: 'Bledsko jezero', Bled: 'Bledsko jezero', Blejsko: 'Bledsko jezero', 'Blejsko jezero': 'Bledsko jezero', Bohinjsko: 'Bohinjsko jezero', Bohinj: 'Bohinjsko jezero', Biogradsko: 'Biogradsko jezero' }
        },
        {
            ...napraviKvizTrojku('priroda-jezera-p', 'JEZERA BALKANA', 'Navedi tri jezera na slovo P. Iz jednog ističe Lim, drugo je iza brane Mratinje, a treće dele Severna Makedonija, Albanija i Grčka.', ['Plavsko jezero', 'Pivsko jezero', 'Prespansko jezero']),
            varijante: { Plavsko: 'Plavsko jezero', Pivsko: 'Pivsko jezero', Prespansko: 'Prespansko jezero', Prespa: 'Prespansko jezero' }
        },
        {
            ...napraviKvizTrojku('priroda-ostrva-k', 'JADRANSKA OSTRVA', 'Navedi tri ostrva na slovo K. Na jednom je Punat, na drugom Vela Luka, a treće je najveće u Kornatima.', ['Krk', 'Korčula', 'Kornat']),
            bezIspravke: ['Kornati']
        },
        {
            ...napraviKvizTrojku('priroda-reke-s', 'REKE SLOVENIJE', 'Navedi tri reke na slovo S koje teku kroz Sloveniju. Jedna teče i kroz Zagreb, druga kroz Celje, a treća pored Bovca.', ['Sava', 'Savinja', 'Soča']),
            ogranicenaKategorija: 'reka'
        },
        {
            ...napraviKvizTrojku('priroda-reke-m', 'REKE REGIONA', 'Navedi tri reke na slovo M. Jedna teče kroz Sarajevo, druga kroz Podgoricu, a treća je pritoka Drave severno od Međimurja.', ['Miljacka', 'Morača', 'Mura']),
            ogranicenaKategorija: 'reka'
        },
        regionalnaTrojka('region-bih-b', 'Bosne i Hercegovine', 'B', BazaPodataka.gradoviSaStatusomGradaUBosniIHercegovini),
        regionalnaTrojka('region-hr-v', 'Hrvatske', 'V', BazaPodataka.gradoviSaStatusomGradaUHrvatskoj),
        regionalnaTrojka('region-cg-b', 'Crne Gore', 'B', BazaPodataka.gradoviCrneGore),
        regionalnaTrojka('region-si-k', 'Slovenije', 'K', BazaPodataka.gradoviSaStatusomGradaUSloveniji),
        regionalnaTrojka('region-mk-k', 'Severne Makedonije', 'K', BazaPodataka.gradoviSeverneMakedonije),
        napraviKvizTrojku('srbija-sedista-k', 'GRADOVI SRBIJE', 'Navedi tri grada na slovo K koja su sedišta Šumadijskog, Raškog i Rasinskog okruga.', ['Kragujevac', 'Kraljevo', 'Kruševac']),
        napraviKvizTrojku('srbija-sedista-p', 'GRADOVI SRBIJE', 'Navedi tri grada na slovo P koja su sedišta Južnobanatskog, Braničevskog i Topličkog okruga.', ['Pančevo', 'Požarevac', 'Prokuplje']),
        napraviKvizTrojku('srbija-dunav-t', 'PRITOKE DUNAVA', 'Navedi tri pritoke Dunava na slovo T koje se u njega ulivaju u Srbiji ili na njenoj granici.', ['Tisa', 'Tamiš', 'Timok']),
        napraviKvizTrojku('srbija-planine-r', 'PLANINE SRBIJE', 'Navedi tri planine na slovo R. Tragovi su vrh Šiljak, Cvijićev vrh i Đavolja varoš.', ['Rtanj', 'Rudnik', 'Radan']),
        {
            ...napraviKvizTrojku('srbija-pecine-r', 'PEĆINE', 'Navedi tri pećine na slovo R, po jednu iz okoline Majdanpeka, Despotovca i Aranđelovca.', ['Rajkova pećina', 'Resavska pećina', 'Risovačka pećina']),
            varijante: { Rajkova: 'Rajkova pećina', Resavska: 'Resavska pećina', Risovačka: 'Risovačka pećina', Risovača: 'Risovačka pećina' }
        },
        napraviKvizTrojku('gradovi-c-kvacica', 'GRADOVI', 'Napiši tri različita grada na slovo Č.', ['Čačak', 'Čapljina', 'Čakovec', 'Čabar', 'Čikago']),
        napraviKvizTrojku('reke-b', 'REKE', 'Napiši tri različite reke na slovo B.', ['Begej', 'Beli Timok', 'Beli Drim', 'Bosna', 'Bojana', 'Bregalnica']),
        napraviKvizTrojku('planine-r', 'PLANINE', 'Napiši tri različite planine na slovo R.', ['Rtanj', 'Rudnik', 'Radan', 'Rogozna', 'Romanija']),
        napraviKvizTrojku('biljke-h', 'BILJKE', 'Napiši tri različite biljke na slovo H.', ['Hrast', 'Heljda', 'Hmelj', 'Hajdučka trava', 'Hibiskus']),
        napraviKvizTrojku('zivotinje-j', 'ŽIVOTINJE', 'Napiši tri različite životinje na slovo J.', ['Jež', 'Jazavac', 'Jelen', 'Jarebica', 'Jastreb', 'Jegulja']),
        napraviKvizTrojku('plus-gradovi-r', 'GRADOVI', 'Napiši tačno tri grada na slovo R.', ['Rim', 'Rabat', 'Riga', 'Rijeka', 'Roterdam', 'Rodos']),
        napraviKvizTrojku('plus-gradovi-l', 'GRADOVI', 'Napiši tačno tri grada na slovo L.', ['London', 'Lisabon', 'Lima', 'Lion', 'Lagos', 'Los Anđeles']),
        napraviKvizTrojku('plus-drzave-i', 'DRŽAVE', 'Napiši tačno tri države na slovo I.', ['Indija', 'Indonezija', 'Irak', 'Iran', 'Irska', 'Island', 'Izrael', 'Italija']),
        napraviKvizTrojku('plus-drzave-t', 'DRŽAVE', 'Napiši tačno tri države na slovo T.', ['Tadžikistan', 'Tajland', 'Tanzanija', 'Togo', 'Tonga', 'Tunis', 'Turska', 'Turkmenistan']),
        napraviKvizTrojku('plus-reke-s', 'REKE', 'Napiši tačno tri reke na slovo S.', ['Sava', 'Sena', 'San', 'Sutla', 'Spreča']),
        napraviKvizTrojku('plus-reke-k', 'REKE', 'Napiši tačno tri reke na slovo K.', ['Kolorado', 'Kongo', 'Kura', 'Kubanj', 'Kaveri'], { varijante: { Kuban: 'Kubanj' } }),
        napraviKvizTrojku('plus-reke-v', 'REKE', 'Napiši tačno tri reke na slovo V.', ['Vardar', 'Visla', 'Volga', 'Vrbas', 'Vltava']),
        napraviKvizTrojku('plus-planine-p', 'PLANINE', 'Navedi tri pojma na slovo P. To mogu biti planine ili planinski masivi.', ['Pamir', 'Papuk', 'Pireneji', 'Prokletije'], { varijante: { Pirineji: 'Pireneji' }, dodatniOdgovori: ['Pind'] }),
        napraviKvizTrojku('plus-planine-h', 'PLANINE', 'Navedi tri pojma na slovo H. To mogu biti planine ili planinski masivi.', ['Himalaji', 'Hindukuš', 'Hekla', 'Homoljske planine'], { varijante: { 'Hindu Kuš': 'Hindukuš' } }),
        napraviKvizTrojku('plus-biljke-l', 'BILJKE', 'Napiši tačno tri biljke na slovo L.', ['Lavanda', 'Limun', 'Lešnik', 'Lipa', 'Lala']),
        napraviKvizTrojku('plus-biljke-k', 'BILJKE', 'Napiši tačno tri biljke na slovo K.', ['Kamilica', 'Kesten', 'Kukuruz', 'Kupus', 'Krompir']),
        napraviKvizTrojku('plus-zivotinje-m', 'ŽIVOTINJE', 'Napiši tačno tri životinje na slovo M.', ['Medved', 'Majmun', 'Meduza', 'Miš', 'Morski pas']),
        napraviKvizTrojku('plus-zivotinje-v', 'ŽIVOTINJE', 'Napiši tačno tri životinje na slovo V.', ['Vuk', 'Vidra', 'Veverica', 'Vrana', 'Vombat']),
        napraviKvizTrojku('plus-zivotinje-d', 'ŽIVOTINJE', 'Napiši tačno tri životinje na slovo D.', ['Dabar', 'Delfin', 'Divlja svinja', 'Divokoza', 'Detlić']),
        napraviKvizTrojku('plus-predmeti-r', 'PREDMETI', 'Napiši tačno tri predmeta na slovo R.', ['Ranac', 'Reket', 'Radio', 'Računar', 'Rukavica'], { varijante: { Rukavice: 'Rukavica' } }),
        napraviKvizTrojku('plus-predmeti-l', 'PREDMETI', 'Napiši tačno tri predmeta na slovo L.', ['Lampa', 'Laptop', 'Lenjir', 'Lopta', 'Lupa']),
        napraviKvizTrojku('plus-predmeti-p', 'PREDMETI', 'Napiši tačno tri predmeta na slovo P.', ['Papir', 'Pernica', 'Peškir', 'Punjač', 'Periskop']),
        napraviKvizTrojku('plus-ostrva-b', 'OSTRVA', 'Navedi tri ostrva na slovo B. Tragovi su Zlatni rat, Bridžtaun i ostrvo koje dele tri države.', ['Brač', 'Barbados', 'Borneo']),
        {
            ...napraviKvizTrojku('plus-pustinje-s', 'PUSTINJE', 'Navedi tri pustinje na slovo S. Njihovi nazivi počinju sa Sah-, Son- i Sir-.', ['Sahara', 'Sonora', 'Sirijska pustinja']),
            varijante: { 'Sonorska pustinja': 'Sonora' }
        },
        {
            ...napraviKvizTrojku('plus-jezera-v', 'JEZERA', 'Navedi tri jezera na slovo V. Traže se najveća jezera Afrike i Švedske i najveće podledničko jezero Antarktika.', ['Viktorijino jezero', 'Venern', 'Vostok']),
            varijante: { 'Viktorija': 'Viktorijino jezero', 'Vänern': 'Venern', 'Vostok jezero': 'Vostok' }
        }
    ],
    'geografske-spojnice': [
        napraviKvizSpojnice('balkan-gradovi', 'GRADOVI I DRŽAVE', 'Spoji svaki grad sa državom u kojoj se nalazi.', [
            { levo: 'Plovdiv', desno: 'Bugarska' },
            { levo: 'Brašov', desno: 'Rumunija' },
            { levo: 'Drač', desno: 'Albanija' },
            { levo: 'Rodos', desno: 'Grčka' },
            { levo: 'Izmir', desno: 'Turska' },
            { levo: 'Niš', desno: 'Srbija' }
        ]),
        napraviKvizSpojnice('balkan-znamenitosti', 'ZNAMENITOSTI', 'Spoji svaku znamenitost sa gradom u kojem se nalazi.', [
            { levo: 'Hram Aleksandra Nevskog', desno: 'Sofija' },
            { levo: 'Palata parlamenta', desno: 'Bukurešt' },
            { levo: 'Skenderbegov trg', desno: 'Tirana' },
            { levo: 'Bela kula', desno: 'Solun' },
            { levo: 'Ataturkov mauzolej', desno: 'Ankara' },
            { levo: 'Aja Sofija', desno: 'Istanbul' }
        ]),
        napraviKvizSpojnice('balkan-zastave', 'ZASTAVE', 'Spoji svaku državu sa opisom njene zastave. Boje pruga su navedene odozgo nadole ili sleva nadesno.', [
            { levo: 'Bugarska', desno: 'Bela, zelena, crvena' },
            { levo: 'Rumunija', desno: 'Plava, žuta, crvena' },
            { levo: 'Albanija', desno: 'Crni dvoglavi orao na crvenoj podlozi' },
            { levo: 'Grčka', desno: 'Beli krst i plavo-bele pruge' },
            { levo: 'Turska', desno: 'Beli polumesec i zvezda na crvenoj podlozi' },
            { levo: 'Srbija', desno: 'Crvena, plava, bela' }
        ]),
        napraviKvizSpojnice('balkan-domeni', 'INTERNET DOMENI', 'Spoji svaku državu sa njenim dvoslovnim internet domenom.', [
            { levo: 'Bugarska', desno: '.bg' },
            { levo: 'Rumunija', desno: '.ro' },
            { levo: 'Albanija', desno: '.al' },
            { levo: 'Grčka', desno: '.gr' },
            { levo: 'Turska', desno: '.tr' },
            { levo: 'Srbija', desno: '.rs' }
        ]),
        napraviKvizSpojnice('balkan-mora', 'MORA EVROPE', 'Spoji svako more sa tragom koji ga opisuje.', [
            { levo: 'Crno more', desno: 'U njega se uliva Dunav' },
            { levo: 'Jadransko more', desno: 'Na njemu su Drač i Dubrovnik' },
            { levo: 'Egejsko more', desno: 'Na njemu su Solun i Izmir' },
            { levo: 'Mramorno more', desno: 'Između Bosfora i Dardanela' },
            { levo: 'Jonsko more', desno: 'U njemu je Krf' },
            { levo: 'Baltičko more', desno: 'Na njemu su Poljska i Švedska' }
        ]),
        napraviKvizSpojnice('priroda-pritoke', 'REKE I PRITOKE', 'Spoji svaku pritoku sa rekom u koju se neposredno uliva.', [
            { levo: 'Dobra', desno: 'Kupa' },
            { levo: 'Lašva', desno: 'Bosna' },
            { levo: 'Rama', desno: 'Neretva' },
            { levo: 'Bregalnica', desno: 'Vardar' },
            { levo: 'Vrbas', desno: 'Sava' },
            { levo: 'Lim', desno: 'Drina' }
        ]),
        napraviKvizSpojnice('priroda-vrhovi', 'PLANINE I VRHOVI', 'Spoji svaki vrh sa planinom ili planinskim vencem kojem pripada.', [
            { levo: 'Vaganski vrh', desno: 'Velebit' },
            { levo: 'Sveti Jure', desno: 'Biokovo' },
            { levo: 'Vojak', desno: 'Učka' },
            { levo: 'Bobotov kuk', desno: 'Durmitor' },
            { levo: 'Štirovnik', desno: 'Lovćen' },
            { levo: 'Triglav', desno: 'Julijske Alpe' }
        ]),
        napraviKvizSpojnice('priroda-vodopadi', 'REKE I ZNAMENITOSTI', 'Spoji svaki vodopad, kanjon ili most sa odgovarajućom rekom.', [
            { levo: 'Štrbački buk', desno: 'Una' },
            { levo: 'Kravica', desno: 'Trebižat' },
            { levo: 'Skradinski buk', desno: 'Krka' },
            { levo: 'Kanjon Matka', desno: 'Treska' },
            { levo: 'Stari most u Mostaru', desno: 'Neretva' },
            { levo: 'Most Mehmed-paše Sokolovića', desno: 'Drina' }
        ]),
        napraviKvizSpojnice('priroda-ostrva', 'OSTRVSKI VRHOVI', 'Spoji svako jadransko ostrvo sa njegovim najvišim vrhom.', [
            { levo: 'Vis', desno: 'Hum' },
            { levo: 'Krk', desno: 'Obzova' },
            { levo: 'Brač', desno: 'Vidova gora' },
            { levo: 'Pag', desno: 'Sveti Vid' },
            { levo: 'Rab', desno: 'Kamenjak' },
            { levo: 'Lošinj', desno: 'Televrina' }
        ]),
        napraviKvizSpojnice('priroda-vode', 'JEZERA REGIONA', 'Spoji svako jezero sa tragom koji ga opisuje.', [
            { levo: 'Skadarsko jezero', desno: 'Iz njega ističe Bojana' },
            { levo: 'Ohridsko jezero', desno: 'Na njegovoj obali je Struga' },
            { levo: 'Bohinjsko jezero', desno: 'Iz njega ističe Sava Bohinjka' },
            { levo: 'Jezero Jasna', desno: 'Na putu od Kranjske Gore ka Vršiču' },
            { levo: 'Dojransko jezero', desno: 'Na granici sa Grčkom' },
            { levo: 'Jablaničko jezero', desno: 'Akumulacija na Neretvi' }
        ]),
        napraviKvizSpojnice('region-si-reke', 'REKE SLOVENIJE', 'Spoji svaki grad u Sloveniji sa rekom koja kroz njega protiče.', [
            { levo: 'Škofja Loka', desno: 'Sora' },
            { levo: 'Kranj', desno: 'Kokra' },
            { levo: 'Novo Mesto', desno: 'Krka' },
            { levo: 'Ljubljana', desno: 'Ljubljanica' },
            { levo: 'Celje', desno: 'Savinja' },
            { levo: 'Ptuj', desno: 'Drava' }
        ]),
        napraviKvizSpojnice('region-ostrva', 'JADRANSKA OSTRVA', 'Spoji svako naselje u Hrvatskoj sa ostrvom na kojem se nalazi.', [
            { levo: 'Bol', desno: 'Brač' },
            { levo: 'Komiža', desno: 'Vis' },
            { levo: 'Vela Luka', desno: 'Korčula' },
            { levo: 'Novalja', desno: 'Pag' },
            { levo: 'Lopar', desno: 'Rab' },
            { levo: 'Punat', desno: 'Krk' }
        ]),
        napraviKvizSpojnice('region-bih-reke', 'REKE BOSNE I HERCEGOVINE', 'Spoji svako mesto sa rekom na kojoj leži.', [
            { levo: 'Bihać', desno: 'Una' },
            { levo: 'Zenica', desno: 'Bosna' },
            { levo: 'Mostar', desno: 'Neretva' },
            { levo: 'Banja Luka', desno: 'Vrbas' },
            { levo: 'Trebinje', desno: 'Trebišnjica' },
            { levo: 'Višegrad', desno: 'Drina' }
        ]),
        napraviKvizSpojnice('region-cg', 'CRNA GORA', 'Spoji svaki trag sa odgovarajućim mestom, planinom ili nacionalnim parkom.', [
            { levo: 'Njegošev mauzolej', desno: 'Lovćen' },
            { levo: 'Prašuma na Bjelasici', desno: 'Biogradska gora' },
            { levo: 'Gospa od Škrpjela', desno: 'Perast' },
            { levo: 'Istorijska prestonica', desno: 'Cetinje' },
            { levo: 'Velika plaža', desno: 'Ulcinj' },
            { levo: 'Crno jezero', desno: 'Durmitor' }
        ]),
        napraviKvizSpojnice('region-znamenitosti', 'ZNAMENITOSTI', 'Spoji svaku znamenitost sa mestom u kojem se nalazi ili u čijoj je okolini.', [
            { levo: 'Rimska arena', desno: 'Pula' },
            { levo: 'Sebilj na Baščaršiji', desno: 'Sarajevo' },
            { levo: 'Zmajski most', desno: 'Ljubljana' },
            { levo: 'Markove kule', desno: 'Prilep' },
            { levo: 'Most Mehmed-paše Sokolovića', desno: 'Višegrad' },
            { levo: 'Stara maslina na Mirovici', desno: 'Bar' }
        ]),
        napraviKvizSpojnice('srbija-nalazista', 'ARHEOLOŠKA NALAZIŠTA', 'Spoji svako nalazište sa mestom u kojem se nalazi ili sa najbližim ponuđenim mestom.', [
            { levo: 'Lepenski Vir', desno: 'Donji Milanovac' }, { levo: 'Viminacijum', desno: 'Kostolac' },
            { levo: 'Medijana', desno: 'Niš' }, { levo: 'Sirmijum', desno: 'Sremska Mitrovica' },
            { levo: 'Feliks Romulijana', desno: 'Zaječar' }, { levo: 'Caričin grad', desno: 'Lebane' }
        ]),
        napraviKvizSpojnice('srbija-manastiri', 'MANASTIRI, CRKVE I NASELJA', 'Spoji svaki manastir ili crkvu sa najbližim ponuđenim naseljem.', [
            { levo: 'Manasija', desno: 'Despotovac' }, { levo: 'Žiča', desno: 'Kraljevo' },
            { levo: 'Mileševa', desno: 'Prijepolje' }, { levo: 'Ravanica', desno: 'Senje' },
            { levo: 'Sopoćani', desno: 'Novi Pazar' }, { levo: 'Crkva Lazarica', desno: 'Kruševac' }
        ]),
        napraviKvizSpojnice('srbija-opstine-okruzi', 'OPŠTINE I UPRAVNI OKRUZI', 'Spoji svaku opštinu sa upravnim okrugom kojem pripada.', [
            { levo: 'Ljig', desno: 'Kolubarski' }, { levo: 'Arilje', desno: 'Zlatiborski' },
            { levo: 'Krupanj', desno: 'Mačvanski' }, { levo: 'Rekovac', desno: 'Pomoravski' },
            { levo: 'Žagubica', desno: 'Braničevski' }, { levo: 'Boljevac', desno: 'Zaječarski' }
        ]),
        napraviKvizSpojnice('srbija-pecine', 'PEĆINE I NASELJA', 'Spoji svaku pećinu sa najbližim ponuđenim naseljem.', [
            { levo: 'Stopića pećina', desno: 'Rožanstvo' }, { levo: 'Lazareva pećina', desno: 'Zlot' },
            { levo: 'Potpećka pećina', desno: 'Užice' }, { levo: 'Risovačka pećina', desno: 'Aranđelovac' },
            { levo: 'Resavska pećina', desno: 'Jelovac' }, { levo: 'Rajkova pećina', desno: 'Majdanpek' }
        ]),
        napraviKvizSpojnice('srbija-spomenici', 'ZNAMENITOSTI I NASELJA', 'Spoji svaku znamenitost sa naseljem u kojem se nalazi.', [
            { levo: 'Ćele-kula', desno: 'Niš' }, { levo: 'Vukova spomen-kuća', desno: 'Tršić' },
            { levo: 'Muzej „Staro selo“', desno: 'Sirogojno' }, { levo: 'Most ljubavi', desno: 'Vrnjačka Banja' },
            { levo: 'Drvengrad', desno: 'Mokra Gora' }, { levo: 'Petrovaradinska tvrđava', desno: 'Petrovaradin' }
        ]),
        napraviKvizSpojnice('srbija-gradovi-reke', 'GRADOVI I REKE', 'Spoji svaki grad u Srbiji sa rekom koja protiče kroz njega.', [
            { levo: 'Valjevo', desno: 'Kolubara' }, { levo: 'Užice', desno: 'Đetinja' },
            { levo: 'Čačak', desno: 'Zapadna Morava' }, { levo: 'Pirot', desno: 'Nišava' },
            { levo: 'Leskovac', desno: 'Veternica' }, { levo: 'Zrenjanin', desno: 'Begej' }
        ]),
        napraviKvizSpojnice('srbija-okruzi', 'UPRAVNI OKRUZI I GRADOVI', 'Spoji svaki upravni okrug Srbije sa gradom u kojem je njegovo sedište.', [
            { levo: 'Zapadnobački', desno: 'Sombor' }, { levo: 'Kolubarski', desno: 'Valjevo' },
            { levo: 'Jablanički', desno: 'Leskovac' }, { levo: 'Raški', desno: 'Kraljevo' },
            { levo: 'Rasinski', desno: 'Kruševac' }, { levo: 'Pirotski', desno: 'Pirot' }
        ]),
        napraviKvizSpojnice('srbija-planine-vrhovi', 'PLANINE I VRHOVI', 'Spoji svaki vrh sa planinom na kojoj se nalazi.', [
            { levo: 'Šiljak', desno: 'Rtanj' }, { levo: 'Tornik', desno: 'Zlatibor' },
            { levo: 'Midžor', desno: 'Stara planina' }, { levo: 'Crveni čot', desno: 'Fruška gora' },
            { levo: 'Pančićev vrh', desno: 'Kopaonik' }, { levo: 'Cvijićev vrh', desno: 'Rudnik' }
        ]),
        napraviKvizSpojnice('srbija-pritoke', 'REKE I PRITOKE', 'Spoji svaku reku sa rekom u koju se direktno uliva.', [
            { levo: 'Kolubara', desno: 'Sava' }, { levo: 'Timok', desno: 'Dunav' },
            { levo: 'Begej', desno: 'Tisa' }, { levo: 'Nišava', desno: 'Južna Morava' },
            { levo: 'Studenica', desno: 'Ibar' }, { levo: 'Ibar', desno: 'Zapadna Morava' }
        ]),
        napraviKvizSpojnice('srbija-akumulacije', 'JEZERA I REKE', 'Spoji svako veštačko jezero sa rekom na kojoj je nastalo.', [
            { levo: 'Đerdapsko jezero', desno: 'Dunav' }, { levo: 'Gazivode', desno: 'Ibar' },
            { levo: 'Zlatarsko jezero', desno: 'Uvac' }, { levo: 'Perućačko jezero', desno: 'Drina' },
            { levo: 'Potpećko jezero', desno: 'Lim' }, { levo: 'Gružansko jezero', desno: 'Gruža' }
        ]),
        napraviKvizSpojnice('plus-prestonice-sveta', 'DRŽAVE I PRESTONICE', 'Spoji države sa njihovim prestonicama.', [
            { levo: 'Kanada', desno: 'Otava' }, { levo: 'Australija', desno: 'Kanbera' }, { levo: 'Brazil', desno: 'Brazilija' },
            { levo: 'Nigerija', desno: 'Abudža' }, { levo: 'Kazahstan', desno: 'Astana' }, { levo: 'Novi Zeland', desno: 'Velington' }
        ]),
        napraviKvizSpojnice('plus-gradovi-reke-svet', 'GRADOVI I REKE', 'Spoji gradove sa rekama na kojima leže.', [
            { levo: 'Budimpešta', desno: 'Dunav' }, { levo: 'Prag', desno: 'Vltava' }, { levo: 'Kairo', desno: 'Nil' },
            { levo: 'Bagdad', desno: 'Tigar' }, { levo: 'London', desno: 'Temza' }, { levo: 'Sevilja', desno: 'Gvadalkivir' }
        ]),
        napraviKvizSpojnice('plus-drzave-znamenitosti', 'DRŽAVE I ZNAMENITOSTI', 'Spoji državu sa poznatom znamenitošću.', [
            { levo: 'Australija', desno: 'Uluru' }, { levo: 'Jordan', desno: 'Petra' }, { levo: 'Kambodža', desno: 'Angkor Vat' },
            { levo: 'Peru', desno: 'Maču Pikču' }, { levo: 'Indija', desno: 'Tadž Mahal' }, { levo: 'Grčka', desno: 'Akropolj' }
        ]),
        napraviKvizSpojnice('plus-jezera-drzave', 'JEZERA I DRŽAVE', 'Spoji svaku državu sa jezerom na čiju obalu izlazi.', [
            { levo: 'Rusija', desno: 'Bajkalsko jezero' }, { levo: 'Tanzanija', desno: 'Viktorijino jezero' }, { levo: 'Bolivija', desno: 'Titikaka' },
            { levo: 'Mađarska', desno: 'Balaton' }, { levo: 'Kanada', desno: 'Veliko Medveđe jezero' }, { levo: 'Finska', desno: 'Sajma' }
        ]),
        napraviKvizSpojnice('plus-planine-drzave', 'PLANINE I DRŽAVE', 'Spoji svaku državu sa planinom koja se bar delom nalazi u njoj.', [
            { levo: 'Nepal', desno: 'Everest' }, { levo: 'Tanzanija', desno: 'Kilimandžaro' }, { levo: 'Japan', desno: 'Fudži' },
            { levo: 'Grčka', desno: 'Olimp' }, { levo: 'Argentina', desno: 'Akonkagva' }, { levo: 'Francuska', desno: 'Mon Blan' }
        ]),
        napraviKvizSpojnice('plus-ostrva-polozaj', 'OSTRVA I DRŽAVE', 'Spoji ostrva sa odgovarajućim državama, morem ili okeanom.', [
            { levo: 'Grenland', desno: 'Danska' }, { levo: 'Sicilija', desno: 'Italija' }, { levo: 'Hokaido', desno: 'Japan' },
            { levo: 'Tasmanija', desno: 'Australija' }, { levo: 'Madagaskar', desno: 'Indijski okean' }, { levo: 'Kuba', desno: 'Karipsko more' }
        ]),
        napraviKvizSpojnice('plus-mora-okeani', 'MORA I OKEANI', 'Spoji svako more sa većim morem ili okeanom čiji je deo.', [
            { levo: 'Jonsko more', desno: 'Sredozemno more' }, { levo: 'Koralno more', desno: 'Tihi okean' }, { levo: 'Arabijsko more', desno: 'Indijski okean' },
            { levo: 'Barencovo more', desno: 'Severni ledeni okean' }, { levo: 'Rosovo more', desno: 'Južni okean' }, { levo: 'Sargaško more', desno: 'Atlantski okean' }
        ]),
        napraviKvizSpojnice('plus-gradovi-drzave', 'GRADOVI I DRŽAVE', 'Spoji grad sa državom u kojoj se nalazi.', [
            { levo: 'Kito', desno: 'Ekvador' }, { levo: 'La Paz', desno: 'Bolivija' }, { levo: 'Hanoj', desno: 'Vijetnam' },
            { levo: 'Ulan Bator', desno: 'Mongolija' }, { levo: 'Kigali', desno: 'Ruanda' }, { levo: 'Talin', desno: 'Estonija' }
        ]),
        napraviKvizSpojnice('plus-gradovi-kontinenti', 'GRADOVI I KONTINENTI', 'Spoji grad sa kontinentom na kojem se nalazi.', [
            { levo: 'Lima', desno: 'Južna Amerika' }, { levo: 'Najrobi', desno: 'Afrika' }, { levo: 'Bangkok', desno: 'Azija' },
            { levo: 'Oslo', desno: 'Evropa' }, { levo: 'Kanbera', desno: 'Australija i Okeanija' }, { levo: 'Otava', desno: 'Severna Amerika' }
        ]),
        napraviKvizSpojnice('plus-pustinje-drzave', 'PUSTINJE I DRŽAVE', 'Spoji pustinje sa državama. Za Gobi izaberi suseda Kine, a za Kalahari državu istočno od Namibije.', [
            { levo: 'Atakama', desno: 'Čile' }, { levo: 'Namib', desno: 'Namibija' }, { levo: 'Gobi', desno: 'Mongolija' },
            { levo: 'Kalahari', desno: 'Bocvana' }, { levo: 'Takla Makan', desno: 'Kina' }, { levo: 'Rub el-Hali', desno: 'Saudijska Arabija' }
        ]),
        napraviKvizSpojnice('plus-balkan-prestonice', 'BALKAN I PRESTONICE', 'Spoji balkansku državu sa njenom prestonicom.', [
            { levo: 'Slovenija', desno: 'Ljubljana' }, { levo: 'Hrvatska', desno: 'Zagreb' }, { levo: 'Crna Gora', desno: 'Podgorica' },
            { levo: 'Severna Makedonija', desno: 'Skoplje' }, { levo: 'Albanija', desno: 'Tirana' }, { levo: 'Bugarska', desno: 'Sofija' }
        ]),
        napraviKvizSpojnice('plus-reke-usca', 'REKE I UŠĆA', 'Spoji svaku reku sa vodenom površinom u koju se uliva.', [
            { levo: 'Dunav', desno: 'Crno more' }, { levo: 'Volga', desno: 'Kaspijsko jezero' }, { levo: 'Nil', desno: 'Sredozemno more' },
            { levo: 'Amazon', desno: 'Atlantski okean' }, { levo: 'Misisipi', desno: 'Meksički zaliv' }, { levo: 'Jangce', desno: 'Istočnokinesko more' }
        ]),
        napraviKvizSpojnice('plus-zivotinje-kontinenti', 'ŽIVOTINJE I KONTINENTI', 'Spoji životinju sa kontinentom za koji je karakteristična.', [
            { levo: 'Koala', desno: 'Australija i Okeanija' }, { levo: 'Lama', desno: 'Južna Amerika' }, { levo: 'Panda', desno: 'Azija' },
            { levo: 'Carski pingvin', desno: 'Antarktik' }, { levo: 'Američki bizon', desno: 'Severna Amerika' }, { levo: 'Žirafa', desno: 'Afrika' }
        ]),
        napraviKvizSpojnice('plus-biljke-drzave', 'BILJKE I DRŽAVE', 'Spoji biljku sa državom za koju je karakteristična.', [
            { levo: 'Tulipan', desno: 'Holandija' }, { levo: 'Kedar', desno: 'Liban' }, { levo: 'Baobab', desno: 'Madagaskar' },
            { levo: 'Javor', desno: 'Kanada' }, { levo: 'Maslina', desno: 'Grčka' }, { levo: 'Bambus', desno: 'Kina' }
        ]),
        napraviKvizSpojnice('plus-valute-drzave', 'DRŽAVE I VALUTE', 'Spoji državu sa njenom valutom.', [
            { levo: 'Japan', desno: 'Jen' }, { levo: 'Indija', desno: 'Rupija' }, { levo: 'Švajcarska', desno: 'Franak' },
            { levo: 'Meksiko', desno: 'Peso' }, { levo: 'Mađarska', desno: 'Forinta' }, { levo: 'Češka', desno: 'Kruna' }
        ]),
        napraviKvizSpojnice('plus-drzave-reke', 'DRŽAVE I REKE', 'Spoji države sa rekama. Za Francusku izaberi reku koja protiče kroz Orlean.', [
            { levo: 'Nemačka', desno: 'Rajna' }, { levo: 'Portugal', desno: 'Težo' }, { levo: 'Srbija', desno: 'Velika Morava' },
            { levo: 'Francuska', desno: 'Loara' }, { levo: 'Kina', desno: 'Jangce' }, { levo: 'SAD', desno: 'Kolorado' }
        ]),
        napraviKvizSpojnice('plus-vulkani-drzave', 'VULKANI I DRŽAVE', 'Spoji svaki vulkan sa državom u kojoj se nalazi.', [
            { levo: 'Vezuv', desno: 'Italija' }, { levo: 'Teide', desno: 'Španija' }, { levo: 'Fudži', desno: 'Japan' },
            { levo: 'Kilimandžaro', desno: 'Tanzanija' }, { levo: 'Hekla', desno: 'Island' }, { levo: 'Krakatau', desno: 'Indonezija' }
        ]),
        napraviKvizSpojnice('plus-gradovi-znamenitosti', 'GRADOVI I ZNAMENITOSTI', 'Spoji grad sa znamenitošću po kojoj je poznat.', [
            { levo: 'Pariz', desno: 'Ajfelov toranj' }, { levo: 'Rio de Žaneiro', desno: 'Hrist Spasitelj' }, { levo: 'Sidnej', desno: 'Opera' },
            { levo: 'Moskva', desno: 'Kremlj' }, { levo: 'Njujork', desno: 'Kip slobode' }, { levo: 'Peking', desno: 'Kineski zid' }
        ]),
        napraviKvizSpojnice('plus-prestonice-pet-kontinenata', 'DRŽAVE I PRESTONICE', 'Spoji državu sa njenom prestonicom.', [
            { levo: 'Norveška', desno: 'Oslo' }, { levo: 'Južna Koreja', desno: 'Seul' }, { levo: 'Etiopija', desno: 'Adis Abeba' },
            { levo: 'Kolumbija', desno: 'Bogota' }, { levo: 'Portugal', desno: 'Lisabon' }, { levo: 'Maroko', desno: 'Rabat' }
        ]),
        napraviKvizSpojnice('plus-obale-drzave', 'OBLASTI I DRŽAVE', 'Spoji poznati zaliv sa državom uz koju se nalazi.', [
            { levo: 'Bengalski zaliv', desno: 'Bangladeš' }, { levo: 'Biskajski zaliv', desno: 'Francuska' }, { levo: 'Kalifornijski zaliv', desno: 'Meksiko' },
            { levo: 'Omanski zaliv', desno: 'Oman' }, { levo: 'Hadsonov zaliv', desno: 'Kanada' }, { levo: 'Aljaski zaliv', desno: 'SAD' }
        ])
    ],
    'mutna-voda': [
        napraviKvizAnagram('balkan-musala', 'VRHOVI', 'Složi naziv najvišeg vrha Balkana. Nalazi se na planini Rili u Bugarskoj.', 'Musala'),
        napraviKvizAnagram('balkan-karpati', 'PLANINSKI VENCI', 'Složi naziv planinskog venca koji se u velikom luku pruža kroz Rumuniju oko Transilvanije.', 'Karpati'),
        napraviKvizAnagram('balkan-drim', 'REKE', 'Složi ime reke u Albaniji čija dva glavna kraka nose oznake „Beli“ i „Crni“. Jedan ističe iz Ohridskog jezera.', 'Drim'),
        napraviKvizAnagram('balkan-peloponez', 'POLUOSTRVA', 'Složi ime velikog grčkog poluostrva na kojem se nalazi Sparta. Od ostatka kopna odvaja ga Korintski kanal.', 'Peloponez'),
        napraviKvizAnagram('balkan-bosfor', 'MOREUZI', 'Složi ime moreuza koji razdvaja evropski i azijski deo Istanbula.', 'Bosfor'),
        napraviKvizAnagram('priroda-korana', 'REKE', 'Složi ime reke koja izlazi iz sistema Plitvičkih jezera i uliva se u Kupu.', 'Korana'),
        napraviKvizAnagram('priroda-dinara', 'PLANINE', 'Složi naziv planine na kojoj se nalazi najviši vrh Hrvatske, poznat i kao Sinjal.', 'Dinara'),
        napraviKvizAnagram('priroda-istra', 'POLUOSTRVA', 'Složi naziv jadranskog poluostrva na kojem se nalaze Pula i Pazin.', 'Istra'),
        napraviKvizAnagram('priroda-zrmanja', 'REKE', 'Složi ime reke koja protiče kroz Obrovac i uliva se u Novigradsko more.', 'Zrmanja'),
        napraviKvizAnagram('priroda-piva', 'REKE', 'Složi ime reke koja se kod Šćepan Polja sastaje sa Tarom i tako nastaje Drina.', 'Piva'),
        napraviKvizAnagram('region-struga', 'GRADOVI', 'Složi ime grada u kojem Crni Drim ističe iz Ohridskog jezera.', 'Struga'),
        napraviKvizAnagram('region-pelister', 'PLANINSKI VRHOVI', 'Složi naziv najvišeg vrha planine Babe u Severnoj Makedoniji.', 'Pelister'),
        napraviKvizAnagram('region-blagaj', 'NASELJA', 'Složi ime mesta kod Mostara poznatog po tekiji na vrelu Bune.', 'Blagaj'),
        napraviKvizAnagram('region-lipica', 'NASELJA', 'Složi ime mesta u Sloveniji po čijoj su ergeli lipicanci dobili ime.', 'Lipica'),
        napraviKvizAnagram('region-mljet', 'OSTRVA', 'Složi ime hrvatskog ostrva u čijem se nacionalnom parku nalaze Veliko i Malo jezero.', 'Mljet'),
        napraviKvizAnagram('srbija-maglic', 'TVRĐAVE', 'Složi ime srednjovekovne tvrđave iznad Ibra u blizini Kraljeva.', 'Maglič'),
        napraviKvizAnagram('srbija-sopotnica', 'REKE', 'Koja pritoka Lima kraj Prijepolja ima čuvene kaskadne slapove?', 'Sopotnica'),
        napraviKvizAnagram('srbija-ovcar', 'PLANINE', 'Složi ime planine na slovo O koja sa Kablarom uokviruje klisuru Zapadne Morave.', 'Ovčar'),
        napraviKvizAnagram('srbija-oplenac', 'BRDA', 'Kako se zove brdo u Topoli na kojem je mauzolej Karađorđevića?', 'Oplenac'),
        napraviKvizAnagram('srbija-tamis', 'REKE', 'Složi naziv reke na čijem ušću u Dunav kod Pančeva stoje dva svetionika.', 'Tamiš'),
        napraviKvizAnagram('nisava', 'REKE', 'Složi naziv reke koja je usekla Sićevačku klisuru.', 'Nišava'),
        napraviKvizAnagram('radan', 'PLANINE', 'Na kojoj planini se nalazi Đavolja varoš?', 'Radan'),
        napraviKvizAnagram('sirogojno', 'SELA', 'Kako se zove selo na Zlatiboru u kojem je muzej na otvorenom „Staro selo“?', 'Sirogojno'),
        napraviKvizAnagram('smederevo', 'GRADOVI', 'U kom gradu je despot Đurađ Branković podigao tvrđavu na ušću Jezave u Dunav?', 'Smederevo'),
        napraviKvizAnagram('palic', 'NASELJA', 'Složi naziv naselja kraj istoimenog jezera u blizini Subotice.', 'Palić'),
        napraviKvizAnagram('plus-begej', 'REKE', 'Složi naziv reke koja protiče kroz Zrenjanin.', 'Begej'),
        napraviKvizAnagram('plus-nil', 'REKE', 'Koja afrička reka je skrivena u slovima?', 'Nil'),
        napraviKvizAnagram('plus-volga', 'REKE', 'Složi naziv najduže reke u Evropi.', 'Volga'),
        napraviKvizAnagram('plus-temza', 'REKE', 'Koja reka protiče kroz London?', 'Temza'),
        napraviKvizAnagram('plus-sena', 'REKE', 'Koja reka protiče kroz Pariz?', 'Sena'),
        napraviKvizAnagram('plus-alpi', 'PLANINE', 'Koji planinski venac je skriven u slovima?', 'Alpi'),
        napraviKvizAnagram('plus-tara', 'PLANINE', 'Složi naziv planine iznad Drine na kojoj raste Pančićeva omorika.', 'Tara'),
        napraviKvizAnagram('plus-atlas', 'PLANINE', 'Koji afrički planinski venac je skriven u slovima?', 'Atlas'),
        napraviKvizAnagram('plus-everest', 'PLANINE', 'Složi naziv najvišeg vrha sveta po nadmorskoj visini.', 'Everest'),
        napraviKvizAnagram('plus-olimp', 'PLANINE', 'Koja grčka planina je skrivena u slovima?', 'Olimp'),
        napraviKvizAnagram('plus-pamir', 'PLANINE', 'Koji planinski masiv u Aziji je skriven u slovima?', 'Pamir'),
        napraviKvizAnagram('plus-kragujevac', 'GRADOVI', 'Složi naziv grada u Šumadiji kroz koji protiče Lepenica.', 'Kragujevac'),
        napraviKvizAnagram('plus-tokio', 'GRADOVI', 'Koji glavni grad Japana je skriven u slovima?', 'Tokio'),
        napraviKvizAnagram('plus-zrenjanin', 'GRADOVI', 'Složi naziv grada u Banatu koji se nekada zvao Veliki Bečkerek.', 'Zrenjanin'),
        napraviKvizAnagram('plus-oslo', 'GRADOVI', 'Koji glavni grad Norveške je skriven u slovima?', 'Oslo'),
        napraviKvizAnagram('plus-riga', 'GRADOVI', 'Koji glavni grad Letonije je skriven u slovima?', 'Riga'),
        napraviKvizAnagram('plus-peru', 'DRŽAVE', 'Koja država Anda je skrivena u slovima?', 'Peru'),
        napraviKvizAnagram('plus-mali', 'DRŽAVE', 'Koja afrička država je skrivena u slovima?', 'Mali'),
        napraviKvizAnagram('plus-kuba', 'DRŽAVE', 'Koja ostrvska država Kariba je skrivena u slovima?', 'Kuba'),
        napraviKvizAnagram('plus-jemen', 'DRŽAVE', 'Koja država na Arabijskom poluostrvu je skrivena u slovima?', 'Jemen')
    ],
    'pronadji-uljeza': [
        napraviKvizUljeza('balkan-crno-more', 'CRNO MORE', 'Koja od ovih država nema izlaz na Crno more?', ['Bugarska', 'Rumunija', 'Grčka', 'Turska'], 2, 'Grčka nema crnomorsku obalu. Na Crno more izlaze Bugarska, Rumunija i Turska.'),
        napraviKvizUljeza('balkan-dunav', 'DUNAV', 'Kroz koji od ovih glavnih gradova ne protiče Dunav?', ['Beč', 'Bukurešt', 'Budimpešta', 'Beograd'], 1, 'Dunav protiče kroz Beč, Budimpeštu i Beograd. Bukurešt leži severno od Dunava.'),
        napraviKvizUljeza('balkan-ostrva', 'OSTRVA', 'Koje od ovih ostrva ne pripada Grčkoj?', ['Rodos', 'Zakintos', 'Santorini', 'Sicilija'], 3, 'Sicilija pripada Italiji. Rodos, Zakintos i Santorini su grčka ostrva.'),
        napraviKvizUljeza('balkan-susedi', 'KOPNENE GRANICE', 'Koja od ovih država nema kopnenu granicu sa Albanijom?', ['Bugarska', 'Crna Gora', 'Grčka', 'Severna Makedonija'], 0, 'Albanija se graniči sa Crnom Gorom, Grčkom i Severnom Makedonijom. Bugarska je istočno od Severne Makedonije.'),
        napraviKvizUljeza('balkan-turska', 'GRADOVI TURSKE', 'Koji od ovih turskih gradova nema morsku obalu?', ['Istanbul', 'Izmir', 'Ankara', 'Antalija'], 2, 'Ankara je u unutrašnjosti Anadolije. Ostala tri grada su na moru.'),
        napraviKvizUljeza('priroda-krka', 'VODOPADI', 'Koji od ovih vodopada nije na Krki u Hrvatskoj?', ['Roški slap', 'Bilušića buk', 'Rinka', 'Skradinski buk'], 2, 'Rinka je u Sloveniji, u Logarskoj dolini. Ostala tri vodopada su na Krki.'),
        napraviKvizUljeza('priroda-kornati', 'OSTRVA', 'Koje ostrvo ne pripada Kornatskom arhipelagu?', ['Žut', 'Hvar', 'Piškera', 'Levrnaka'], 1, 'Hvar pripada srednjodalmatinskim ostrvima. Ostala tri ostrva pripadaju Kornatima.'),
        napraviKvizUljeza('priroda-sava', 'PRITOKE', 'Koja se reka ne uliva direktno u Savu?', ['Una', 'Bosna', 'Drina', 'Glina'], 3, 'Glina se uliva u Kupu, a Kupa u Savu.'),
        napraviKvizUljeza('priroda-plitvice', 'JEZERA', 'Koje jezero nije deo Plitvičkih jezera?', ['Plavsko jezero', 'Galovac', 'Milanovac', 'Gavanovac'], 0, 'Plavsko jezero je u Crnoj Gori. Ostala tri su u Hrvatskoj.'),
        napraviKvizUljeza('priroda-slovenija', 'VODOPADI', 'Koji se od ovih vodopada ne nalazi u Sloveniji?', ['Peričnik', 'Savica', 'Manojlovački slap', 'Kozjak'], 2, 'Manojlovački slap je na Krki u Hrvatskoj.'),
        napraviKvizUljeza('region-cg-parkovi', 'NACIONALNI PARKOVI', 'Koji naziv ne pripada nijednom nacionalnom parku Crne Gore?', ['Lovćen', 'Bjelasica', 'Durmitor', 'Prokletije'], 1, 'Na Bjelasici se nalazi nacionalni park Biogradska gora. Ostala tri naziva nose nacionalni parkovi Crne Gore.'),
        napraviKvizUljeza('region-obala', 'SLOVENIJA', 'Koji od ovih gradova nije na obali Jadranskog mora?', ['Kopar', 'Izola', 'Piran', 'Postojna'], 3, 'Postojna je u unutrašnjosti Slovenije. Kopar, Izola i Piran su na obali.'),
        napraviKvizUljeza('region-hr-parkovi', 'NACIONALNI PARKOVI', 'Koji od ovih hrvatskih nacionalnih parkova nije na morskim ostrvima?', ['Krka', 'Kornati', 'Mljet', 'Brioni'], 0, 'Nacionalni park Krka obuhvata deo toka istoimene reke. Preostala tri parka nalaze se na jadranskim ostrvima.'),
        napraviKvizUljeza('region-jezera', 'JEZERA', 'Koje jezero nema obalu u Severnoj Makedoniji?', ['Ohridsko', 'Prespansko', 'Skadarsko', 'Dojransko'], 2, 'Skadarsko jezero dele Crna Gora i Albanija.'),
        napraviKvizUljeza('region-neretva', 'NASELJA I REKE', 'Koje mesto ne leži na Neretvi?', ['Konjic', 'Jajce', 'Jablanica', 'Mostar'], 1, 'Jajce je na ušću Plive u Vrbas. Kroz ostala tri mesta protiče Neretva.'),
        napraviKvizUljeza('srbija-tvrdjave-dunav', 'TVRĐAVE I REKE', 'Koja od ovih tvrđava ne leži na Dunavu?', ['Ramska tvrđava', 'Maglič', 'Smederevska tvrđava', 'Golubačka tvrđava'], 1, 'Maglič je iznad Ibra. Ostale tri tvrđave su na Dunavu.'),
        napraviKvizUljeza('srbija-srem', 'UPRAVNI OKRUZI', 'Koja opština ne pripada Sremskom upravnom okrugu?', ['Irig', 'Ruma', 'Sremski Karlovci', 'Pećinci'], 2, 'Sremski Karlovci su u geografskom Sremu, ali administrativno pripadaju Južnobačkom upravnom okrugu.'),
        napraviKvizUljeza('srbija-rimsko-doba', 'ARHEOLOŠKA NALAZIŠTA', 'Koji je od ovih lokaliteta poznat po praistorijskom naselju na obali Dunava u Đerdapu?', ['Lepenski Vir', 'Sirmijum', 'Viminacijum', 'Feliks Romulijana'], 0, 'Lepenski Vir je praistorijsko naselje u Đerdapu. Ostala tri lokaliteta poznata su po građevinama iz rimskog doba.'),
        napraviKvizUljeza('srbija-obale-drine', 'JEZERA I REKE', 'Koje od ovih jezera nije na Drini?', ['Zvorničko jezero', 'Perućačko jezero', 'Višegradsko jezero', 'Potpećko jezero'], 3, 'Potpećko jezero je na Limu. Ostala tri jezera su na Drini.'),
        napraviKvizUljeza('srbija-borski', 'UPRAVNI OKRUZI', 'Koja opština ne pripada Borskom upravnom okrugu?', ['Kladovo', 'Knjaževac', 'Majdanpek', 'Negotin'], 1, 'Knjaževac je u Zaječarskom upravnom okrugu. Kladovo, Majdanpek i Negotin su u Borskom.'),
        napraviKvizUljeza('srbija-banat', 'GRADOVI I OBLASTI', 'Koji od ovih gradova nije u Banatu?', ['Kikinda', 'Sombor', 'Vršac', 'Zrenjanin'], 1, 'Sombor se nalazi u Bačkoj. Kikinda, Vršac i Zrenjanin su u Banatu.'),
        napraviKvizUljeza('srbija-dunav', 'GRADOVI I REKE', 'Kroz koji od ovih gradova ne protiče Dunav?', ['Beograd', 'Novi Sad', 'Niš', 'Smederevo'], 2, 'Kroz Niš protiče Nišava. Ostala tri grada leže na Dunavu.'),
        napraviKvizUljeza('srbija-jezera', 'JEZERA', 'Koje od ovih jezera nije nastalo izgradnjom brane?', ['Palićko jezero', 'Đerdapsko jezero', 'Zlatarsko jezero', 'Potpećko jezero'], 0, 'Palićko jezero je prirodno. Ostala tri su veštačka jezera.'),
        napraviKvizUljeza('srbija-pritoke-save', 'REKE', 'Koja se od ovih reka ne uliva direktno u Savu?', ['Drina', 'Kolubara', 'Bosna', 'Tisa'], 3, 'Tisa se uliva u Dunav. Drina, Kolubara i Bosna su pritoke Save.'),
        napraviKvizUljeza('srbija-susedi', 'DRŽAVE', 'Koja od ovih država nema zajedničku granicu sa Srbijom?', ['Rumunija', 'Slovenija', 'Mađarska', 'Bugarska'], 1, 'Slovenija se ne graniči sa Srbijom. Ostale tri države su susedi Srbije.'),
        napraviKvizUljeza('plus-nordijske-prestonice', 'GRADOVI I DRŽAVE', 'Tri pojma su nordijske prestonice, a jedan je država.', ['Oslo', 'Helsinki', 'Stokholm', 'Švedska'], 3, 'Švedska je država, dok su Oslo, Helsinki i Stokholm prestonice.'),
        napraviKvizUljeza('plus-reke-peru', 'REKE I DRŽAVE', 'Tri pojma su velike reke, a jedan je država.', ['Amazon', 'Kongo', 'Misisipi', 'Peru'], 3, 'Peru je država, dok su ostali pojmovi reke.'),
        napraviKvizUljeza('plus-planine-sahara', 'PLANINE I PUSTINJE', 'Tri pojma su planinski venci, a jedan je pustinja.', ['Alpi', 'Andi', 'Himalaji', 'Sahara'], 3, 'Sahara je pustinja, dok su ostali pojmovi planinski venci.'),
        napraviKvizUljeza('plus-azija-rim', 'DRŽAVE I GRADOVI', 'Tri pojma su ostrvske države Azije, a jedan je grad.', ['Japan', 'Indonezija', 'Filipini', 'Rim'], 3, 'Rim je grad, dok su ostali pojmovi ostrvske države Azije.'),
        napraviKvizUljeza('plus-jezera-dunav', 'JEZERA I REKE', 'Tri pojma su jezera, a jedan je reka.', ['Viktorijino jezero', 'Bajkalsko jezero', 'Titikaka', 'Dunav'], 3, 'Dunav je reka, dok su ostali pojmovi jezera.'),
        napraviKvizUljeza('plus-prestonice-evropa', 'GRADOVI I KONTINENTI', 'Tri pojma su evropske prestonice, a jedan je kontinent.', ['Madrid', 'Lisabon', 'Rim', 'Evropa'], 3, 'Evropa je kontinent, dok su ostali pojmovi gradovi.'),
        napraviKvizUljeza('plus-reke-pariz', 'REKE I GRADOVI', 'Tri pojma su reke, a jedan je grad.', ['Nil', 'Sena', 'Temza', 'Pariz'], 3, 'Pariz je grad, dok su ostali pojmovi reke.'),
        napraviKvizUljeza('plus-drzave-amazon', 'DRŽAVE I REKE', 'Tri pojma su države Južne Amerike, a jedan je reka.', ['Brazil', 'Argentina', 'Peru', 'Amazon'], 3, 'Amazon je reka, dok su Brazil, Argentina i Peru države Južne Amerike.'),
        napraviKvizUljeza('plus-ostrva-indonezija', 'OSTRVA I DRŽAVE', 'Koji od ovih naziva označava državu u jugoistočnoj Aziji?', ['Java', 'Sumatra', 'Borneo', 'Indonezija'], 3, 'Indonezija je država. Java, Sumatra i Borneo su ostrva.'),
        napraviKvizUljeza('plus-zivotinje-kaktus', 'ŽIVOTINJE I BILJKE', 'Tri pojma su velike mačke, a jedan je biljka.', ['Tigar', 'Lav', 'Jaguar', 'Kaktus'], 3, 'Kaktus je biljka, dok su ostali pojmovi životinje.'),
        napraviKvizUljeza('plus-ostrva-tasmanija', 'OSTRVA I DRŽAVE', 'Koji od ovih naziva označava kontinent?', ['Tasmanija', 'Borneo', 'Madagaskar', 'Australija'], 3, 'Australija je kontinent. Tasmanija, Borneo i Madagaskar su ostrva.'),
        napraviKvizUljeza('plus-vulkani-nil', 'VULKANI I REKE', 'Tri pojma su vulkani, a jedan je reka.', ['Etna', 'Vezuv', 'Fudži', 'Nil'], 3, 'Nil je reka, dok su ostali pojmovi vulkani.'),
        napraviKvizUljeza('plus-glavni-gradovi-kilimandzaro', 'GRADOVI I PLANINE', 'Tri pojma su glavni gradovi, a jedan je planina.', ['Kairo', 'Lima', 'Oslo', 'Kilimandžaro'], 3, 'Kilimandžaro je planina, dok su ostali pojmovi glavni gradovi.'),
        napraviKvizUljeza('plus-pustinje-pingvin', 'PUSTINJE I ŽIVOTINJE', 'Tri pojma su pustinje, a jedan je životinja.', ['Gobi', 'Namib', 'Atakama', 'Pingvin'], 3, 'Pingvin je životinja, dok su ostali pojmovi pustinje.'),
        napraviKvizUljeza('plus-okeani-alpi', 'OKEANI I PLANINE', 'Tri pojma su okeani, a jedan je planinski venac.', ['Atlantski okean', 'Tihi okean', 'Indijski okean', 'Alpi'], 3, 'Alpi su planinski venac, dok su ostali pojmovi okeani.'),
        napraviKvizUljeza('plus-prestonice-australija', 'GRADOVI I DRŽAVE', 'Tri pojma su prestonice, a jedan je država.', ['Kanbera', 'Otava', 'Rabat', 'Australija'], 3, 'Australija je država, dok su ostali pojmovi prestonice.'),
        napraviKvizUljeza('plus-kontinenti-japan', 'KONTINENTI I DRŽAVE', 'Tri pojma su kontinenti, a jedan je država.', ['Afrika', 'Evropa', 'Azija', 'Japan'], 3, 'Japan je država, dok su ostali pojmovi kontinenti.'),
        napraviKvizUljeza('plus-biljke-kompas', 'BILJKE I PREDMETI', 'Tri pojma su biljke, a jedan je predmet.', ['Bambus', 'Lavanda', 'Maslina', 'Kompas'], 3, 'Kompas je predmet, dok su ostali pojmovi biljke.'),
        napraviKvizUljeza('plus-balkan-berlin', 'GRADOVI I DRŽAVE', 'Tri pojma su balkanske prestonice, a jedan je grad van Balkana.', ['Beograd', 'Sofija', 'Tirana', 'Berlin'], 3, 'Berlin je van Balkana, dok su ostali pojmovi balkanske prestonice.'),
        napraviKvizUljeza('plus-reke-atlas', 'REKE I PLANINE', 'Tri pojma su reke, a jedan je planinski venac.', ['Rajna', 'Loara', 'Težo', 'Atlas'], 3, 'Atlas je planinski venac, dok su ostali pojmovi reke.')
    ],
    'ko-sam-ja': [
        napraviKvizMisteriju('balkan-transilvanija', 'OBLASTI', [
            'Istorijska sam oblast u kojoj se nalaze Brašov i Kluž-Napoka.',
            'Sa istoka i juga okružuju me Karpati.',
            'Nalazim se u Rumuniji. U meni se, prema romanu Brama Stokera, nalazi zamak grofa Drakule.'
        ], ['Transilvanija', 'Erdelj']),
        napraviKvizMisteriju('balkan-halkidiki', 'POLUOSTRVA', [
            'Nalazim se u severnoj Grčkoj, jugoistočno od Soluna.',
            'Na karti ličim na šaku sa tri ispružena prsta.',
            'Moja tri manja poluostrva zovu se Kasandra, Sitonija i Atos.'
        ], ['Halkidiki', 'Poluostrvo Halkidiki', 'Halkidika']),
        napraviKvizMisteriju('balkan-kapadokija', 'OBLASTI', [
            'U mojim vulkanskim stenama ljudi su izdubili domove i crkve.',
            'U središnjem delu Turske poznata sam po stenama nalik na visoke dimnjake.',
            'U zoru se iznad mojih dolina dižu raznobojni baloni. Moje ime počinje slovom K.'
        ], ['Kapadokija', 'Kapadokya']),
        napraviKvizMisteriju('balkan-rila', 'PLANINE', [
            'Na meni se nalazi grupa od sedam poznatih ledničkih jezera.',
            'Nalazim se na jugozapadu Bugarske. Po meni je nazvan jedan od najpoznatijih bugarskih manastira.',
            'Moj najviši vrh je Musala. Ime mi ima četiri slova i počinje slovom R.'
        ], ['Rila', 'Planina Rila']),
        napraviKvizMisteriju('balkan-albanija', 'DRŽAVE', [
            'Moje obale zapljuskuju Jadransko i Jonsko more.',
            'Od juga Italije deli me Otrantski moreuz. Na severozapadu se graničim sa Crnom Gorom.',
            'Moj glavni grad je Tirana, a na zastavi imam crnog dvoglavog orla.'
        ], ['Albanija']),
        napraviKvizMisteriju('priroda-vardar', 'REKE', [
            'Izvirem kod sela Vrutok.',
            'Ulivam se u Solunski zaliv u Grčkoj.',
            'Protičem kroz Skoplje i južno od Đevđelije prelazim u Grčku.'
        ], ['Vardar']),
        napraviKvizMisteriju('priroda-boka', 'ZALIVI', [
            'Sastojim se od više manjih zaliva na Jadranu.',
            'Kroz moreuz Verige brodovi ulaze u moj unutrašnji deo.',
            'Na mojim obalama su Herceg Novi, Tivat, Risan i Kotor.'
        ], ['Boka kotorska', 'Boka', 'Bokokotorski zaliv']),
        napraviKvizMisteriju('priroda-perucica', 'PRAŠUME', [
            'U meni se nalazi vodopad Skakavac.',
            'Zaštićena sam kao strogi prirodni rezervat u blizini Tjentišta.',
            'Nalazim se u Nacionalnom parku Sutjeska u Bosni i Hercegovini. Moje ime počinje slovom P.'
        ], ['Perućica', 'Prašuma Perućica']),
        napraviKvizMisteriju('priroda-soca', 'REKE', [
            'Prepoznatljiva sam po smaragdnozelenoj boji vode.',
            'U mojoj dolini u Sloveniji nalaze se Bovec i Kobarid.',
            'Iz Slovenije tečem u Italiju. Moje ime na srpskom ima četiri slova i počinje slovom S.'
        ], ['Soča']),
        napraviKvizMisteriju('priroda-cerknica', 'JEZERA', [
            'Moja površina se toliko menja da povremeno gotovo potpuno nestanem.',
            'Kada imam dovoljno vode, po meni možeš da veslaš, a kada se povučem, možeš da hodaš po mom dnu.',
            'Kraško sam jezero u Sloveniji, u blizini Cerknice.'
        ], ['Cerkničko jezero', 'Cerkničko', 'Cerkniško jezero', 'Cerkniško']),
        napraviKvizMisteriju('region-bled', 'GRADOVI', [
            'Iznad mog jezera na steni stoji zamak.',
            'Do ostrva sa crkvom putnici plove tradicionalnim čamcem koji se zove pletna.',
            'Nalazim se u slovenačkim Alpima i delim ime sa jezerom. Ime mi ima četiri slova.'
        ], ['Bled']),
        napraviKvizMisteriju('region-jajce', 'NASELJA', [
            'U mojoj blizini su stare vodenice između dva jezera.',
            'U samom gradu imam vodopad.',
            'Kod mene se Pliva obrušava u Vrbas. Nalazim se u Bosni i Hercegovini.'
        ], ['Jajce']),
        napraviKvizMisteriju('region-postojna', 'PEĆINE', [
            'U mojim podzemnim vodama živi čovečja ribica.',
            'Posetioci deo puta kroz mene prelaze vozićem.',
            'Nalazim se u Sloveniji, nedaleko od Predjamskog zamka. Moje ime počinje slovom P.'
        ], ['Postojnska jama', 'Postojnska pećina', 'Postojna']),
        napraviKvizMisteriju('region-split', 'GRADOVI', [
            'Luka sam na dalmatinskoj obali.',
            'Moje istorijsko jezgro je na Uneskovoj listi svetske baštine.',
            'U mom srcu je palata rimskog cara Dioklecijana.'
        ], ['Split']),
        napraviKvizMisteriju('region-krusevo', 'GRADOVI', [
            'Planinski sam grad u Severnoj Makedoniji.',
            'U meni postoji muzej posvećen Ilindenskom ustanku iz 1903. godine.',
            'U mojoj blizini je spomenik Ilinden, poznat i kao Makedonium. Moje ime počinje slovom K.'
        ], ['Kruševo']),
        napraviKvizMisteriju('srbija-zasavica', 'REZERVATI PRIRODE', [
            'U mojim vodama žive evropski dabrovi.',
            'U meni možeš videti podolska goveda i mangulice.',
            'Specijalni sam rezervat prirode nedaleko od Sremske Mitrovice. Moje ime počinje slovom Z.'
        ], ['Zasavica', 'Specijalni rezervat prirode Zasavica', 'Rezervat Zasavica']),
        napraviKvizMisteriju('srbija-vrelo', 'REKE', [
            'Vodopadom se ulivam u Drinu.',
            'Izvirem u Perućcu i duga sam svega 365 metara.',
            'Zovu me i Godina. Moje ime na slovo V označava i izvor vode.'
        ], ['Vrelo']),
        napraviKvizMisteriju('srbija-manasija', 'MANASTIRI', [
            'Opasuju me odbrambeni zidovi sa kulama.',
            'Zadužbina sam despota Stefana Lazarevića.',
            'Nalazim se kraj Despotovca, na desnoj obali Resave, po kojoj me takođe zovu.'
        ], ['Manasija', 'Resava', 'Manastir Manasija', 'Manastir Resava']),
        napraviKvizMisteriju('srbija-gamzigrad', 'ARHEOLOŠKA NALAZIŠTA', [
            'Moje bedeme i kule možeš videti u istočnoj Srbiji.',
            'Rimski car Galerije podigao je ovde palatu u blizini današnjeg Zaječara.',
            'Palata je dobila ime po Romuli, carevoj majci. Pod zaštitom sam Uneska.'
        ], ['Feliks Romulijana', 'Gamzigrad', 'Romulijana', 'Gamzigrad-Romulijana', 'Felix Romuliana']),
        napraviKvizMisteriju('srbija-stopica', 'PEĆINE', [
            'Nalazim se na Zlatiboru.',
            'Kroz mene protiče Trnavski potok.',
            'Poznata sam po velikim bigrenim kadama i vodopadu „Izvor života“.'
        ], ['Stopića pećina', 'Stopića']),
        napraviKvizMisteriju('kikinda', 'GRADOVI', [
            'Nalazim se na severu Banata.',
            'Na mom gradskom trgu zimuju brojne sove.',
            'U mom Narodnom muzeju nalazi se čuveni mamut Kika.'
        ], ['Kikinda']),
        napraviKvizMisteriju('vlasinsko-jezero', 'JEZERA', [
            'Nalazim se na jugoistoku Srbije.',
            'Na mom mestu nekada je bila tresava.',
            'Vetrom pokrenuta ostrva od treseta plutaju po mojoj površini.'
        ], ['Vlasinsko jezero']),
        napraviKvizMisteriju('golubacka-tvrdjava', 'TVRĐAVE', [
            'Srednjovekovno sam utvrđenje na desnoj obali Dunava.',
            'Iz jedne moje kule nekada je do stene Babakaj vodio lanac za kontrolu plovidbe.',
            'Čuvam ulaz u Đerdapsku klisuru u blizini Golupca.'
        ], ['Golubačka tvrđava', 'Golubački grad', 'Tvrđava Golubac', 'Tvrđava Golubački grad']),
        napraviKvizMisteriju('deliblatska-pescara', 'PEŠČARE', [
            'Nalazim se u jugoistočnom delu Vojvodine.',
            'Vetar je oblikovao moje dine, a ljudi su sadili drveće da zaustave kretanje peska.',
            'Prostirem se u južnom Banatu, kraj sela Deliblato.'
        ], ['Deliblatska peščara', 'Deliblatski pesak']),
        napraviKvizMisteriju('sremska-mitrovica', 'GRADOVI', [
            'Ležim na obali Save u Vojvodini.',
            'U meni možeš da posetiš ostatke rimske carske palate.',
            'Na mom mestu nalazio se antički Sirmijum. Kako se danas zovem?'
        ], ['Sremska Mitrovica']),
        napraviKvizMisteriju('plus-uvac-misterija', 'REKE', ['Protičem kroz jugozapadnu Srbiju.', 'Moji meandri su deo specijalnog rezervata prirode.', 'Iznad mojih vijuga u blizini Nove Varoši često lete beloglavi supovi.'], ['Uvac']),
        napraviKvizMisteriju('plus-djerdap-misterija', 'KLISURE', ['Nalazim se na granici Srbije i Rumunije.', 'Kroz mene protiče Dunav.', 'Poznat sam i kao Gvozdena vrata.'], ['Đerdap', 'Đerdapska klisura']),
        napraviKvizMisteriju('plus-novi-sad-misterija', 'GRADOVI', ['Nalazim se na Dunavu.', 'Na desnoj obali reke je moja Petrovaradinska tvrđava.', 'Administrativno sam sedište Vojvodine.'], ['Novi Sad']),
        napraviKvizMisteriju('plus-brazil-misterija', 'DRŽAVE', ['Ja sam najveća država Južne Amerike.', 'U meni se nalazi najveći deo Amazonije.', 'Moj službeni jezik je portugalski.'], ['Brazil', 'Brasil']),
        napraviKvizMisteriju('plus-australija-misterija', 'DRŽAVE', ['Ja sam država i kontinent na južnoj hemisferi.', 'Kod mene žive kenguri i koale.', 'Moja prestonica je Kanbera.'], ['Australija']),
        napraviKvizMisteriju('plus-drina-misterija', 'REKE', ['Ulivam se u Savu.', 'Delom toka činim granicu Srbije i Bosne i Hercegovine.', 'Nastajem spajanjem Tare i Pive.'], ['Drina']),
        napraviKvizMisteriju('plus-himalaji-misterija', 'PLANINE', ['Ja sam najviši planinski venac sveta.', 'U meni se nalazi Everest.', 'Pružam se kroz više država Azije.'], ['Himalaji']),
        napraviKvizMisteriju('plus-nis-misterija', 'GRADOVI', ['Nalazim se na jugu Srbije.', 'U meni se nalaze Medijana i Ćele-kula.', 'Kroz mene protiče Nišava, a u antičko doba zvao sam se Nais.'], ['Niš']),
        napraviKvizMisteriju('plus-grenland-misterija', 'OSTRVA', ['Ja sam najveće ostrvo na svetu.', 'Veći deo moje površine prekriva led.', 'Politički pripadam Kraljevini Danskoj.'], ['Grenland']),
        napraviKvizMisteriju('plus-kenija-misterija', 'DRŽAVE', ['Ja sam država u istočnoj Africi.', 'U meni se nalazi rezervat Masai Mara.', 'Moja prestonica je Najrobi.'], ['Kenija']),
        napraviKvizMisteriju('plus-norveska-misterija', 'DRŽAVE', ['Ja sam nordijska država Evrope.', 'Obala mi je poznata po fjordovima.', 'Moja prestonica je Oslo.'], ['Norveška']),
        napraviKvizMisteriju('plus-meksiko-misterija', 'DRŽAVE', ['Ja sam država Severne Amerike.', 'Na severu se graničim sa SAD.', 'Moja prestonica je Meksiko Siti.'], ['Meksiko', 'Mexico']),
        napraviKvizMisteriju('plus-indonezija-misterija', 'DRŽAVE I OSTRVA', ['Ja sam država sastavljena od hiljada ostrva.', 'Nalazim se između Indijskog i Tihog okeana.', 'Java i Sumatra su deo moje teritorije.'], ['Indonezija']),
        napraviKvizMisteriju('plus-subotica-misterija', 'GRADOVI', ['Nalazim se na severu Bačke.', 'Moja Gradska kuća je primer secesije.', 'U mojoj blizini je Palićko jezero.'], ['Subotica']),
        napraviKvizMisteriju('plus-cile-misterija', 'DRŽAVE', ['Ja sam veoma izdužena država Južne Amerike.', 'Na istoku me prati planinski venac Andi.', 'Moja prestonica je Santjago.'], ['Čile', 'Chile']),
        napraviKvizMisteriju('plus-island-misterija', 'DRŽAVE', ['Ja sam ostrvska država severnog Atlantika.', 'Na meni se nalaze brojni gejziri i vulkani.', 'Moja prestonica je Rejkjavik.'], ['Island']),
        napraviKvizMisteriju('plus-zanzibar-misterija', 'OSTRVA', ['Ja sam arhipelag uz istočnu obalu Afrike.', 'Pripadam Tanzaniji.', 'Moja najveća ostrva su Ungudža i Pemba.'], ['Zanzibar']),
        napraviKvizMisteriju('plus-gobi-misterija', 'PUSTINJE', ['Ja sam velika hladna pustinja Azije.', 'Prostirem se preko Mongolije i Kine.', 'Moje ime ima četiri slova.'], ['Gobi']),
        napraviKvizMisteriju('plus-viktorijini-slapovi-misterija', 'PRIRODNA GEOGRAFIJA', ['Nalazim se na reci Zambezi.', 'Nalazim se na granici Zambije i Zimbabvea.', 'Moje ime na srpskom potiče od imena britanske kraljice Viktorije.'], ['Viktorijini slapovi', 'Viktorijini vodopadi', 'Victoria Falls']),
        napraviKvizMisteriju('plus-fruska-gora-misterija', 'PLANINE', ['Nalazim se u Sremu.', 'Poznata sam po brojnim pravoslavnim manastirima.', 'Moj najviši vrh je Crveni čot.'], ['Fruška gora'])
    ],
    'emoji-geografija': [
        napraviKvizEmoji('balkan-bansko', 'SKIJALIŠTA', 'Koje poznato bugarsko skijalište u podnožju Pirina ima šest slova i počinje slovom B?', '🎿  🏔️  🚠', 'Bansko'),
        napraviKvizEmoji('balkan-rumunija', 'DRŽAVE', 'U kojoj se državi nalaze zamak Bran, poznat kao Drakulin zamak, i najveći deo delte Dunava?', '🏰  🧛  🌊', 'Rumunija'),
        napraviKvizEmoji('balkan-meteori', 'MANASTIRI', 'Kako se zove čuveni kompleks grčkih manastira na vrhovima visokih kamenih stubova u Tesaliji?', '⛰️  ⛪  ☁️', 'Meteori', ['Meteori', 'Meteora', 'Manastiri Meteori', 'Manastiri Meteora']),
        napraviKvizEmoji('balkan-pamukale', 'PRIRODNE ZNAMENITOSTI', 'Koje mesto u Turskoj je poznato po belim terasama sa termalnom vodom? Ime mu znači „pamučni zamak“.', '☁️  ♨️  💧', 'Pamukale', ['Pamukale', 'Pamukkale']),
        napraviKvizEmoji('balkan-olimp', 'PLANINE', 'Na kojoj su planini, prema grčkoj mitologiji, živeli Zevs i ostali bogovi?', '⚡  🏔️  🏛️', 'Olimp', ['Olimp', 'Planina Olimp', 'Olimpos']),
        napraviKvizEmoji('priroda-trebevic', 'PLANINE', 'Na kojoj planini iznad Sarajeva su se 1984. održala olimpijska takmičenja u bobu i sankanju?', '🏔️  🛷  🥇', 'Trebević'),
        napraviKvizEmoji('priroda-vintgar', 'KLISURE', 'Kako se zove klisura kod Bleda kroz koju drvene staze vode uz reku Radovnu?', '🌊  🪵  🥾', 'Vintgar', ['Vintgar', 'Bledski vintgar', 'Blejski vintgar', 'Klisura Vintgar']),
        napraviKvizEmoji('priroda-peljesac', 'POLUOSTRVA', 'Sa kog poluostrva u Dalmaciji trajekt iz Orebića plovi do Korčule?', '⛴️  🌊  🍇', 'Pelješac'),
        napraviKvizEmoji('priroda-pivka', 'REKE', 'Koja ponornica protiče kroz deo Postojnske jame u Sloveniji?', '💧  🕳️  🚂', 'Pivka'),
        napraviKvizEmoji('priroda-skadarsko', 'JEZERA', 'Koje jezero na granici Crne Gore i Albanije je poznato po kudravim pelikanima?', '🪶  🐟  🛶', 'Skadarsko jezero', ['Skadarsko jezero', 'Skadarsko']),
        napraviKvizEmoji('region-piran', 'GRADOVI', 'U kom primorskom gradu u Sloveniji je rođen violinista Đuzepe Tartini, po kome se zove glavni trg?', '🌊  🎻  🎼', 'Piran'),
        napraviKvizEmoji('region-maribor', 'GRADOVI', 'U kom slovenačkom gradu na Dravi raste čuvena viševekovna vinova loza na Lentu?', '🍇  🏘️  🌊', 'Maribor'),
        napraviKvizEmoji('region-idrija', 'GRADOVI', 'Koji slovenački grad je poznat po izradi čipke i nekadašnjem rudniku žive?', '🧵  ⛏️  🌡️', 'Idrija'),
        napraviKvizEmoji('region-sveti-stefan', 'ZNAMENITOSTI', 'Kako se zove grad-hotel kod Budve do kojeg se stiže preko peščanog spruda između dve plaže?', '🏝️  🏨  🌊', 'Sveti Stefan', ['Sveti Stefan', 'Sv. Stefan', 'Sv Stefan']),
        napraviKvizEmoji('region-tuzla', 'GRADOVI', 'U kom gradu u Bosni i Hercegovini možeš da se kupaš u slanim Panonskim jezerima?', '🧂  🏊  🏙️', 'Tuzla'),
        napraviKvizEmoji('srbija-zlakusa', 'SELA', 'Koje selo kraj Užica je poznato po izradi zemljanih posuda na ručnom vitlu?', '🏺  👐  🔥', 'Zlakusa'),
        napraviKvizEmoji('srbija-kovacica', 'NASELJA', 'U kom se banatskom mestu tridesetih godina 20. veka razvila tradicija naivnog slikarstva slovačke zajednice?', '🎨  🖌️  🖼️', 'Kovačica'),
        napraviKvizEmoji('srbija-negotin', 'NASELJA', 'U kom mestu u istočnoj Srbiji se održava muzički festival „Mokranjčevi dani“?', '🎼  🎶  🎤', 'Negotin'),
        napraviKvizEmoji('srbija-bajina-basta', 'NASELJA', 'Kraj kog mesta na Drini stoji poznata kućica na steni usred reke?', '🏠  🪨  🌊', 'Bajina Bašta'),
        napraviKvizEmoji('srbija-banjska-stena', 'VIDIKOVCI', 'Koji vidikovac na Tari iznad jezera Perućac nosi ime po Banjskom vrelu?', '🌲  🔭  🏞️', 'Banjska stena', ['Banjska stena', 'Vidikovac Banjska stena']),
        napraviKvizEmoji('pirot', 'GRADOVI', 'Koji grad na Nišavi je poznat po ćilimima i kačkavalju?', '🧶  🧀  🏞️', 'Pirot'),
        napraviKvizEmoji('guca', 'NASELJA', 'U kom mestu u Dragačevu se održava čuveni Sabor trubača?', '🎺  🎶  🇷🇸', 'Guča'),
        napraviKvizEmoji('vrnjacka-banja', 'BANJE', 'U kojoj banji u Srbiji se nalazi Most ljubavi sa katancima?', '♨️  🌉  🔒  ❤️', 'Vrnjačka Banja'),
        napraviKvizEmoji('mokra-gora', 'NASELJA', 'U kom mestu u zapadnoj Srbiji možeš da posetiš Drvengrad i da se provozaš Šarganskom osmicom?', '🚂  8️⃣  🏘️', 'Mokra Gora'),
        napraviKvizEmoji('zajecar', 'GRADOVI', 'Koji grad u istočnoj Srbiji je poznat po rok festivalu Gitarijada?', '🎸  🎤  🎶', 'Zaječar'),
        napraviKvizEmoji('plus-sidnej-emoji', 'GRADOVI', 'U kom australijskom gradu je poznata opera kraj Lučkog mosta?', '🎭  🌉  🇦🇺', 'Sidnej', ['Sidnej', 'Sydney']),
        napraviKvizEmoji('plus-venecija-emoji', 'GRADOVI', 'Koji italijanski grad je poznat po gondolama i karnevalu?', '🎭  🚣  🇮🇹', 'Venecija', ['Venecija']),
        napraviKvizEmoji('plus-istanbul-emoji', 'GRADOVI', 'Koji turski grad se prostire na obe obale Bosfora?', '🕌  🫖  🇹🇷', 'Istanbul', ['Istanbul', 'Carigrad', 'Stambol']),
        napraviKvizEmoji('plus-kanada-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '🍁  🏒  🇨🇦', 'Kanada', ['Kanada', 'Canada']),
        napraviKvizEmoji('plus-svajcarska-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '🧀  ⌚  🇨🇭', 'Švajcarska', ['Švajcarska']),
        napraviKvizEmoji('plus-irska-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '☘️  🪕  🇮🇪', 'Irska', ['Irska', 'Ireland']),
        napraviKvizEmoji('plus-holandija-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '🌷  🚲  🇳🇱', 'Holandija', ['Holandija', 'Nizozemska']),
        napraviKvizEmoji('plus-meksiko-siti-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🏙️  🌮  🇲🇽', 'Meksiko Siti', ['Meksiko Siti']),
        napraviKvizEmoji('plus-rio-emoji', 'GRADOVI', 'U kom gradu se nalaze Kopakabana i stadion Marakana?', '🏖️  ⚽  🇧🇷', 'Rio de Žaneiro', ['Rio de Žaneiro', 'Rio de Janeiro', 'Rio']),
        napraviKvizEmoji('plus-buenos-ajres-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '💃  🥩  🇦🇷', 'Buenos Ajres', ['Buenos Ajres', 'Buenos Aires']),
        napraviKvizEmoji('plus-nairobi-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🦁  🌍  🇰🇪', 'Najrobi', ['Najrobi', 'Nairobi']),
        napraviKvizEmoji('plus-kejptaun-emoji', 'GRADOVI', 'Koji grad u Južnoj Africi leži u podnožju Stone planine?', '🐧  ⛰️  🇿🇦', 'Kejptaun', ['Kejptaun', 'Cape Town']),
        napraviKvizEmoji('plus-marakes-emoji', 'GRADOVI', 'Koji marokanski grad u podnožju Atlasa zovu Crvenim gradom?', '🕌  🏜️  🇲🇦', 'Marakeš', ['Marakeš']),
        napraviKvizEmoji('plus-bangkok-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🛕  🐘  🇹🇭', 'Bangkok'),
        napraviKvizEmoji('plus-seul-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🎤  🍜  🇰🇷', 'Seul', ['Seul', 'Seoul']),
        napraviKvizEmoji('plus-peking-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🧱  🦆  🇨🇳', 'Peking', ['Peking', 'Beijing']),
        napraviKvizEmoji('plus-fudzi-emoji', 'PLANINE', 'Koju planinu predstavljaju emodžiji?', '🗻  🌸  🇯🇵', 'Fudži', ['Fudži', 'Fuji']),
        napraviKvizEmoji('plus-island-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '🌋  🧊  🇮🇸', 'Island', ['Island']),
        napraviKvizEmoji('plus-galapagos-emoji', 'OSTRVA', 'Koja ostrva predstavljaju emodžiji?', '🐢  🌋  🇪🇨', 'Galapagos', ['Galapagos', 'Galapagoska ostrva']),
        napraviKvizEmoji('plus-koralni-greben-emoji', 'PRIRODNA GEOGRAFIJA', 'Kako se zove najveći sistem koralnih grebena na svetu?', '🐠  🪸  🇦🇺', 'Veliki koralni greben', ['Veliki koralni greben', 'Great Barrier Reef'])
    ],
    'geografski-pikado': [
        napraviKvizPikado('balkan-temisvar', 'GRADOVI · RUMUNIJA', 'Temišvar', 'rumunija', { x: 21.2, y: 54.57 }, 'Na zapadu zemlje, blizu granice sa Srbijom.'),
        napraviKvizPikado('balkan-brasov', 'GRADOVI · RUMUNIJA', 'Brašov', 'rumunija', { x: 54.88, y: 56.44 }, 'U središnjem delu zemlje, severno od Bukurešta.'),
        napraviKvizPikado('balkan-kluz', 'GRADOVI · RUMUNIJA', 'Kluž-Napoka', 'rumunija', { x: 39.46, y: 36.4 }, 'Na severozapadu zemlje, u Transilvaniji.'),
        napraviKvizPikado('balkan-solun', 'GRADOVI · GRČKA', 'Solun', 'grcka', { x: 44.22, y: 22.47 }, 'Na severu zemlje, na obali Egejskog mora.'),
        napraviKvizPikado('balkan-larisa', 'GRADOVI · GRČKA', 'Larisa', 'grcka', { x: 41.25, y: 34.84 }, 'U Tesaliji, jugozapadno od Soluna i zapadno od obale Egejskog mora.'),
        napraviKvizPikado('priroda-kozjak', 'JEZERA · HRVATSKA', 'Jezero Kozjak na Plitvicama', 'hrvatska', { x: 42.61, y: 42.78 }),
        napraviKvizPikado('priroda-sljeme', 'VRHOVI · HRVATSKA', 'Sljeme', 'hrvatska', { x: 45.52, y: 22.06 }),
        napraviKvizPikado('priroda-ivacka', 'VRHOVI · HRVATSKA', 'Ivačka glava', 'hrvatska', { x: 60.43, y: 29.90 }),
        napraviKvizPikado('priroda-matka', 'JEZERA · SEVERNA MAKEDONIJA', 'Jezero Matka', 'severna-makedonija', { x: 39.23, y: 31.60 }),
        napraviKvizPikado('priroda-mavrovo', 'JEZERA · SEVERNA MAKEDONIJA', 'Mavrovsko jezero', 'severna-makedonija', { x: 25.44, y: 46.40 }),
        napraviKvizPikado('region-osijek', 'GRADOVI · HRVATSKA', 'Osijek', 'hrvatska', { x: 69.78, y: 29.17 }),
        napraviKvizPikado('region-karlovac', 'GRADOVI · HRVATSKA', 'Karlovac', 'hrvatska', { x: 42.01, y: 30.37 }),
        napraviKvizPikado('region-varazdin', 'GRADOVI · HRVATSKA', 'Varaždin', 'hrvatska', { x: 48.96, y: 13.73 }),
        napraviKvizPikado('region-kumanovo', 'GRADOVI · SEVERNA MAKEDONIJA', 'Kumanovo', 'severna-makedonija', { x: 49.71, y: 21.74 }),
        napraviKvizPikado('region-bitolj', 'GRADOVI · SEVERNA MAKEDONIJA', 'Bitolj', 'severna-makedonija', { x: 40.16, y: 81.38 }),
        napraviKvizPikado('srbija-kikinda', 'GRADOVI · SRBIJA', 'Kikinda', 'srbija', { x: 45.91, y: 17.37 }),
        napraviKvizPikado('srbija-sabac', 'GRADOVI · SRBIJA', 'Šabac', 'srbija', { x: 39.2, y: 37.01 }),
        napraviKvizPikado('srbija-pirot', 'GRADOVI · SRBIJA', 'Pirot', 'srbija', { x: 64.28, y: 65.91 }),
        napraviKvizPikado('srbija-jagodina', 'GRADOVI · SRBIJA', 'Jagodina', 'srbija', { x: 52.81, y: 50.97 }),
        napraviKvizPikado('srbija-bor', 'GRADOVI · SRBIJA', 'Bor', 'srbija', { x: 60.04, y: 49.19 }),
        napraviKvizPikado('valjevo', 'GRADOVI · SRBIJA', 'Valjevo', 'srbija', { x: 41, y: 45.56 }),
        napraviKvizPikado('kraljevo', 'GRADOVI · SRBIJA', 'Kraljevo', 'srbija', { x: 47.86, y: 55.52 }),
        napraviKvizPikado('krusevac', 'GRADOVI · SRBIJA', 'Kruševac', 'srbija', { x: 53.44, y: 58.17 }),
        napraviKvizPikado('leskovac', 'GRADOVI · SRBIJA', 'Leskovac', 'srbija', { x: 58.74, y: 68.72 }),
        napraviKvizPikado('zajecar', 'GRADOVI · SRBIJA', 'Zaječar', 'srbija', { x: 61.5, y: 52.3 }),
        napraviKvizPikado('plus-ren', 'GRADOVI · FRANCUSKA', 'Ren', 'francuska', { x: 37.08, y: 34.92 }),
        napraviKvizPikado('plus-dizon', 'GRADOVI · FRANCUSKA', 'Dižon', 'francuska', { x: 59.63, y: 41.48 }),
        napraviKvizPikado('plus-monpelje', 'GRADOVI · FRANCUSKA', 'Monpelje', 'francuska', { x: 55.72, y: 70.84 }),
        napraviKvizPikado('plus-brest', 'GRADOVI · FRANCUSKA', 'Brest', 'francuska', { x: 27.66, y: 32.65 }),
        napraviKvizPikado('plus-klermon-feran', 'GRADOVI · FRANCUSKA', 'Klermon-Feran', 'francuska', { x: 53.07, y: 53.94 }),
        napraviKvizPikado('plus-firenca', 'GRADOVI · ITALIJA', 'Firenca', 'italija', { x: 45.97, y: 30.55 }),
        napraviKvizPikado('plus-djenova', 'GRADOVI · ITALIJA', 'Đenova', 'italija', { x: 38.69, y: 25.14 }),
        napraviKvizPikado('plus-bari', 'GRADOVI · ITALIJA', 'Bari', 'italija', { x: 63.66, y: 52.52 }),
        napraviKvizPikado('plus-kaljari', 'GRADOVI · ITALIJA', 'Kaljari', 'italija', { x: 39.24, y: 63.94 }),
        napraviKvizPikado('plus-verona', 'GRADOVI · ITALIJA', 'Verona', 'italija', { x: 45.13, y: 16.23 }),
        napraviKvizPikado('plus-subotica', 'GRADOVI · SRBIJA', 'Subotica', 'srbija', { x: 39.06, y: 11.89 }),
        napraviKvizPikado('plus-zrenjanin', 'GRADOVI · SRBIJA', 'Zrenjanin', 'srbija', { x: 45.25, y: 25.32 }),
        napraviKvizPikado('plus-cacak', 'GRADOVI · SRBIJA', 'Čačak', 'srbija', { x: 44.97, y: 52.62 }),
        napraviKvizPikado('plus-uzice', 'GRADOVI · SRBIJA', 'Užice', 'srbija', { x: 40.58, y: 53.26 }),
        napraviKvizPikado('plus-vranje', 'GRADOVI · SRBIJA', 'Vranje', 'srbija', { x: 58.4, y: 76.59 }),
        napraviKvizPikado('plus-bec-evropa', 'GRADOVI · AUSTRIJA', 'Beč', 'austrija', { x: 80.92, y: 37.81 }),
        napraviKvizPikado('plus-zagreb-evropa', 'GRADOVI · HRVATSKA', 'Zagreb', 'hrvatska', { x: 45.82, y: 23.78 }),
        napraviKvizPikado('plus-skoplje-evropa', 'GRADOVI · SEVERNA MAKEDONIJA', 'Skoplje', 'severna-makedonija', { x: 42.41, y: 29.10 }),
        napraviKvizPikado('plus-varsava-evropa', 'GRADOVI · POLJSKA', 'Varšava', 'poljska', { x: 60.13, y: 46.91 }),
        napraviKvizPikado('plus-kopenhagen-evropa', 'GRADOVI · DANSKA', 'Kopenhagen', 'danska', { x: 69.48, y: 63.32 })
    ]
};

Object.entries(KVIZ_DODATNA_PITANJA).forEach(([rundaId, pitanja]) => {
    const runda = KVIZ_RUNDE.find(kvizRunda => kvizRunda.id === rundaId);
    if (!runda) throw new Error(`Nepoznata kviz runda: ${rundaId}`);
    runda.pitanja.push(...pitanja);
});

function promesajKvizStavke(stavke) {
    const kopija = [...stavke];
    for (let indeks = kopija.length - 1; indeks > 0; indeks--) {
        const noviIndeks = crypto.randomInt(indeks + 1);
        [kopija[indeks], kopija[noviIndeks]] = [kopija[noviIndeks], kopija[indeks]];
    }
    return kopija;
}

function oznakeKategorijaKvizPitanja(pitanje) {
    const oznaka = BazaPodataka.normalizujBezDijakritika(pitanje?.kategorija || '').toLowerCase();
    const kategorije = [];
    if (oznaka.includes('grad')) kategorije.push('grad');
    if (oznaka.includes('rek')) kategorije.push('reka');
    if (oznaka.includes('drzav')) kategorije.push('drzava');
    if (oznaka.includes('planin')) kategorije.push('planina');
    if (oznaka.includes('biljk')) kategorije.push('biljka');
    if (oznaka.includes('zivotinj')) kategorije.push('zivotinja');
    if (oznaka.includes('predmet') || oznaka.includes('znamenitost')) kategorije.push('predmet');
    return kategorije;
}

function imajuZajednickuKategoriju(prva, druga) {
    return prva.some(kategorija => druga.includes(kategorija));
}

function odaberiKvizPitanja(pitanja, brojPitanja, prethodneKategorije = []) {
    const preostala = promesajKvizStavke(pitanja);
    const izabrana = [];
    let poslednjeKategorije = prethodneKategorije;

    while (izabrana.length < brojPitanja && preostala.length > 0) {
        let kandidati = preostala.filter(pitanje => !imajuZajednickuKategoriju(
            oznakeKategorijaKvizPitanja(pitanje),
            poslednjeKategorije
        ));
        // Ako više nema kombinacije bez ponavljanja, preostali materijal je bolji od praznog pitanja.
        if (kandidati.length === 0) kandidati = preostala;

        const ukupanPrioritet = kandidati.reduce((zbir, pitanje) => zbir + Math.max(1, Number(pitanje.tezina) || 1), 0);
        let izvuceniBroj = crypto.randomInt(ukupanPrioritet);
        let izabranoPitanje = kandidati[0];
        for (const kandidat of kandidati) {
            izvuceniBroj -= Math.max(1, Number(kandidat.tezina) || 1);
            if (izvuceniBroj < 0) {
                izabranoPitanje = kandidat;
                break;
            }
        }

        preostala.splice(preostala.indexOf(izabranoPitanje), 1);
        izabrana.push(izabranoPitanje);
        poslednjeKategorije = oznakeKategorijaKvizPitanja(izabranoPitanje);
    }

    return izabrana;
}

function napraviKvizKod() {
    const karakteri = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let kod = 'KV';
    do {
        kod = 'KV';
        for (let indeks = 0; indeks < 5; indeks++) {
            kod += karakteri[crypto.randomInt(karakteri.length)];
        }
    } while (kvizSobe[kod]);
    return kod;
}

function ukloniIzKvizReda(socketId, zavrseno = false) {
    const zahtev = kvizPretrage.get(socketId);
    if (zahtev) kvizPozivi.obicanDuel.delete(zahtev.p.playerId);
    kvizPretrage.delete(socketId);
    // Ne čekamo završetak transakcije da bismo oslobodili drugog igrača.
    const drugi = zahtev?.protivnik;
    if (!zavrseno && drugi && kvizPretrage.get(drugi.p.id) === drugi) {
        ukloniIzKvizReda(drugi.p.id, true);
        drugi.socket.emit('kviz:mecOdbijen', {
            pretragaId: drugi.id, uspeh: false, poruka: 'Protivnik je odustao. Pokreni novu pretragu.'
        });
    }
    let indeks = kvizRedCekanja.indexOf(socketId);
    while (indeks !== -1) {
        kvizRedCekanja.splice(indeks, 1);
        indeks = kvizRedCekanja.indexOf(socketId);
    }
}

function klonirajKvizPodatke(vrednost) {
    return JSON.parse(JSON.stringify(vrednost));
}

function normalizujKvizTekst(vrednost) {
    if (BazaPodataka.imaRastavljeniCirilicniDigraf(vrednost)) return '';
    return BazaPodataka.normalizujUnos(vrednost).toLowerCase().replace(/[^\p{L}\d]/gu, '');
}

function pripremiKvizRunde() {
    let poslednjeKategorije = [];
    return KVIZ_RUNDE.map(runda => {
        const kopija = klonirajKvizPodatke(runda);
        if (Number.isInteger(kopija.brojPitanja) && kopija.brojPitanja > 0) {
            kopija.pitanja = kopija.mesajPitanja === false
                ? kopija.pitanja.slice(0, kopija.brojPitanja)
                : odaberiKvizPitanja(kopija.pitanja, kopija.brojPitanja, poslednjeKategorije);
        }
        kopija.pitanja.forEach(pitanje => {
            if (kopija.tip === 'spojnice') pitanje.opcije = promesajKvizStavke(pitanje.parovi.map(par => par.desno));
            if (kopija.tip === 'uljez') {
                const resenje = pitanje.opcije[pitanje.uljezIndeks];
                pitanje.opcije = promesajKvizStavke(pitanje.opcije);
                pitanje.uljezIndeks = pitanje.opcije.indexOf(resenje);
            }
            if (kopija.tip === 'anagram') pitanje.slova = promesajAnagram(pitanje);
            if (kopija.tip === 'pikado') pitanje.pragoviPoena = [
                { udaljenost: 3, poeni: 8 }, { udaljenost: 6, poeni: 6 },
                { udaljenost: 10, poeni: 4 }, { udaljenost: 15, poeni: 2 }
            ];
        });
        const poslednjePitanje = kopija.pitanja[kopija.pitanja.length - 1];
        poslednjeKategorije = oznakeKategorijaKvizPitanja(poslednjePitanje);
        return kopija;
    });
}

function jeKvizTrening(soba) {
    return soba.testBot || soba.vrstaMeca === 'trening';
}

function napraviKvizSobu(igraci, vrstaMeca) {
    const sobaId = napraviKvizKod();
    return {
        id: sobaId,
        status: 'u_igri',
        igraci,
        vrstaMeca, testBot: vrstaMeca === 'trening',
        ucesniciMeca: igraci.map(({ playerId, ime, bazaId }) => ({ playerId, ime, bazaId })),
        partijaId: `kviz_${sobaId}_${Date.now()}_${crypto.randomUUID()}`,
        runde: pripremiKvizRunde(),
        indeksRunde: -1,
        indeksPitanja: -1,
        odgovori: {},
        rezultati: Object.fromEntries(igraci.map(igrac => [igrac.playerId, { ukupnoPoena: 0, tacnih: 0 }])),
        rezultatAktivneRunde: {},
        rundaZakljucena: false,
        timeoutPocetka: null,
        pocetakMecaAt: null,
        timeoutRunda: null,
        timeoutSledecaRunda: null,
        timeoutTragovi: [],
        timeoutTestBot: null,
        timeoutBrisanje: null
    };
}

function zakaziPocetakKvizMeca(soba) {
    if (!soba) return null;
    if (soba.timeoutPocetka) clearTimeout(soba.timeoutPocetka);
    soba.pocetakMecaAt = Date.now() + KVIZ_ODBROJAVANJE_POCETKA_MS;
    soba.timeoutPocetka = setTimeout(() => {
        soba.timeoutPocetka = null;
        if (kvizSobe[soba.id] === soba && soba.status === 'u_igri' && soba.igraci.length === 2) {
            pokreniKvizRundu(soba);
        }
    }, KVIZ_ODBROJAVANJE_POCETKA_MS);
    return soba.pocetakMecaAt;
}

function objaviKvizSobu(soba, objavi) {
    kvizSobe[soba.id] = soba;
    try {
        return objavi();
    } catch (greska) {
        ocistiKvizTajmere(soba);
        delete kvizSobe[soba.id];
        for (const p of soba.igraci) io.sockets.sockets.get(p.id)?.leave?.(soba.id);
        throw greska;
    }
}

function napraviTestKvizMec(socket, igracNaMrezi, pretragaId) {
    const bot = {
        id: `kviz-test-bot:${crypto.randomUUID()}`,
        playerId: KVIZ_TEST_BOT.playerId,
        bazaId: null,
        ime: KVIZ_TEST_BOT.ime,
        avatar: "orion",
        jeTestBot: true
    };
    const igrac = {
        id: socket.id,
        playerId: igracNaMrezi.playerId,
        bazaId: igracNaMrezi.bazaId,
        ime: igracNaMrezi.ime,
        avatar: igracNaMrezi.avatar || "atlas"
    };
    const soba = napraviKvizSobu([igrac, bot], 'trening');
    return objaviKvizSobu(soba, () => {
        socket.join(soba.id);
        const pocetakMecaAt = zakaziPocetakKvizMeca(soba);
        io.to(socket.id).emit('kviz:pronadjenMec', {
            sobaId: soba.id,
            pretragaId, vrstaMeca: soba.vrstaMeca, testBot: true,
            ja: { playerId: igrac.playerId, ime: igrac.ime, avatar: igrac.avatar },
            protivnik: { playerId: bot.playerId, ime: bot.ime, avatar: bot.avatar },
            pocetakMecaAt
        });
        return soba;
    });
}

function ocistiKvizTajmere(soba) {
    if (!soba) return;
    if (soba.timeoutPocetka) clearTimeout(soba.timeoutPocetka);
    if (soba.timeoutRunda) clearTimeout(soba.timeoutRunda);
    if (soba.timeoutSledecaRunda) clearTimeout(soba.timeoutSledecaRunda);
    if (soba.timeoutTestBot) clearTimeout(soba.timeoutTestBot);
    (soba.timeoutTragovi || []).forEach(tajmer => clearTimeout(tajmer));
    if (soba.timeoutBrisanje) clearTimeout(soba.timeoutBrisanje);
    soba.timeoutPocetka = null;
    soba.timeoutRunda = null;
    soba.timeoutSledecaRunda = null;
    soba.timeoutTestBot = null;
    soba.timeoutTragovi = [];
    soba.timeoutBrisanje = null;
}

function rezultatKvizIgraca(soba, igrac) {
    const rezultat = soba.rezultati?.[igrac.playerId] || {};
    return {
        playerId: igrac.playerId,
        ime: igrac.ime,
        ukupnoPoena: Number(rezultat.ukupnoPoena) || 0,
        tacnih: Number(rezultat.tacnih) || 0
    };
}

function sviKvizRezultati(soba) {
    return (soba.ucesniciMeca || []).map(igrac => rezultatKvizIgraca(soba, igrac));
}

// Čuvamo nalog za upis pre pokušaja. Ponovljeni upis istog ID-a ne dodaje korake.
const putDnevnika = rezim.dnevnik;
const dnevnikPuta = require('./dnevnik-puta')(putDnevnika, WEB_ROOT);
const ishodi = require('./dnevnik-puta')(putDnevnika, WEB_ROOT, true);
const upisiIshoda = new Map();
const rezervniIshodi = new Map();

// Samo obračun i identifikatori. Bez odgovora, nadimaka i pitanja na disku.
function evidentirajKraj(soba, razlog) {
    soba.period = oznakePeriodaTopListe();
    povratak.kraj(soba);
    if (jeKvizTrening(soba) || !soba.rezervacija) return;
    const { rezervacija, partijaId, tipSobe, testBot, pobednikPlayerIds, serverPoeni,
        tacniPoRundama, zavrseneSveRunde, rezultati } = soba;
    const profil = ({ playerId, bazaId }) => ({ playerId, bazaId });
    const podaci = { rezervacija, partijaId, tipSobe, vrstaMeca: soba.vrstaMeca, testBot, pobednikPlayerIds,
        danNagrade: datumIdBeograd(), ciklusBonusa: soba.ciklusBonusa, krajBonusa: soba.krajBonusa,
        zavrsenKviz: razlog === 'zavrseno' && soba.rundaZakljucena &&
            soba.indeksRunde === KVIZ_BROJ_RUNDI - 1 &&
            soba.indeksPitanja === soba.runde[soba.indeksRunde].pitanja.length - 1,
        serverPoeni, tacniPoRundama, zavrseneSveRunde, rezultati, status: 'zavrsena',
        ucesniciMeca: soba.ucesniciMeca.map(profil), igraci: soba.igraci.map(profil),
        kvizLista: zavrsenRangiraniKviz(soba, razlog),
        period: soba.period };
    let zapis;
    try { zapis = ishodi.dodaj(podaci); }
    catch {
        console.warn('Dnevnik ishoda nije dostupan. Pokušavam upis u bazu.');
        zapis = JSON.parse(JSON.stringify(podaci));
        rezervniIshodi.set(rezervacija, zapis);
    }
    void obradiIshod(zapis).catch(() => console.warn('Ishod čeka potvrdu.'));
}
async function obradiIshod(zapis) {
    if (upisiIshoda.has(zapis)) return upisiIshoda.get(zapis);
    const posao = (async () => {
        await naplate.zapamtiIshod(zapis);
        const s = { ...zapis };
        await upisiOdigranOnlineMec(s, s.pobednikPlayerIds);
        if (s.danNagrade) {
            for (const i of s.igraci) {
                const iznos = nagradaZaMec(s, i.playerId);
                if (i.bazaId && iznos) await nagradiPartiju(i.bazaId, s.partijaId, s.danNagrade, iznos);
            }
        }
        const upisi = s.kvizLista ? await upisiRezultateKviza(s)
            : s.zavrseneSveRunde ? await upisiTopListuZavrseneSobe(s) : [];
        await naplate.potvrdi(s.rezervacija);
        ishodi.potvrdi(zapis);
        rezervniIshodi.delete(zapis.rezervacija);
        return upisi;
    })();
    upisiIshoda.set(zapis, posao);
    try { return await posao; } finally { upisiIshoda.delete(zapis); }
}
const upisiPuta = new Map();
async function obradiPosaoPuta(p) {
    const upis = await dodajKvartalnePojmoveZaIgraca(p.bazaId, p.broj, p.id, null, p.ciklus || null);
    if (!upis || upis.kod) throw new Error('Nedostaje profil');
    await Igrac.updateOne({ _id: p.bazaId }, { $pull: { redPuta: { id: p.id } } });
    for (const online of Object.values(onlineIgraci)) {
        if (online.playerId === p.playerId)
            io.to(online.id).emit('osveziMojeKvartalnePodatke', upis.statistika);
    }
    return upis;
}

async function sacuvajRezultatPuta(p) {
    const zapis = dnevnikPuta.dodaj({ ciklus: oznakaKvartala(), ...p });
    if (upisiPuta.has(zapis)) return upisiPuta.get(zapis);
    const posao = (async () => {
        const rezultat = await Igrac.updateOne(
            { _id: zapis.bazaId, playerId: zapis.playerId, spojenUPlayerId: null },
            { $addToSet: { redPuta: { id: zapis.id, broj: zapis.broj, ciklus: zapis.ciklus } } },
            { writeConcern: { w: 'majority', j: true } });
        if (!rezultat.matchedCount || rezultat.acknowledged === false)
            throw new Error('Nema potvrde reda Puta');
        // Od ovog trenutka oporavak preuzima trajni red na profilu.
        dnevnikPuta.potvrdi(zapis);
        return obradiPosaoPuta(zapis);
    })();
    upisiPuta.set(zapis, posao);
    try { return await posao; } finally { upisiPuta.delete(zapis); }
}

async function obnoviRedPuta() {
    const put = dnevnikPuta.poslovi();
    stanjeOporavka.put = put.length;
    for (const p of put)
        await sacuvajRezultatPuta({ ...p, ciklus: p.ciklus || null }).catch(() => {
            stanjeOporavka.gresaka++;
            console.warn('Upis Puta čeka potvrdu.');
        });
}

const stanjeOporavka = { trajanjeMs:0, preskoceno:0, ishoda:0, put:0, gresaka:0 };
let oporavakUToku = false;
async function oporaviEkonomiju() {
    if (oporavakUToku) { stanjeOporavka.preskoceno++; return; }
    if (mongoose.connection.readyState !== 1) return;
    const pocetak = performance.now();
    oporavakUToku = true;
    try {
        const poslovi = [...ishodi.poslovi(), ...rezervniIshodi.values()];
        stanjeOporavka.ishoda = poslovi.length;
        for (const zapis of poslovi) await obradiIshod(zapis).catch(() => { stanjeOporavka.gresaka++; });
        try {
            const istekle = await Igrac.find({ 'soloRezervacija.istice': { $lte: Date.now() },
                spojenUPlayerId: null }, 'soloRezervacija').limit(100).lean();
            for (const profil of istekle) await naplate.oslobodiSolo(profil);
        } catch {
            stanjeOporavka.gresaka++;
            console.warn('Povrat Solo rezervacije čeka sledeći pokušaj.');
        }
        await naplate.oporavi().catch(() => {
            stanjeOporavka.gresaka++;
            console.warn('Povrat tokena čeka sledeći pokušaj.');
        });
        await obnoviRedPuta();
        const profili = await Igrac.find({ 'redPuta.0': { $exists: true }, spojenUPlayerId: null },
            'playerId redPuta').limit(100).lean();
        for (const profil of profili) {
            for (const stavka of profil.redPuta)
                await obradiPosaoPuta({ ...stavka, bazaId: profil._id, playerId: profil.playerId })
                    .catch(() => { stanjeOporavka.gresaka++; });
        }
    } catch {
        stanjeOporavka.gresaka++;
        console.warn('Oporavak upisa čeka sledeći pokušaj.');
    } finally {
        oporavakUToku = false;
        stanjeOporavka.trajanjeMs = Math.round(performance.now() - pocetak);
        if (stanjeOporavka.trajanjeMs >= 15000)
            console.warn('Spor oporavak upisa', { ...stanjeOporavka });
    }
}

async function upisiPutZaKviz(soba, igrac) {
    // Razvojni trening nema naplatu, statistiku ni nagrade.
    if (jeKvizTrening(soba)) return;
    if (!igrac.bazaId || igrac.playerId === KVIZ_TEST_BOT.playerId || !soba.partijaId) return;
    const { ukupnoPoena } = rezultatKvizIgraca(soba, igrac);
    if (!Number.isSafeInteger(ukupnoPoena) || ukupnoPoena <= 0) return;

    // Samo konačni zbir sa servera, uključujući već obračunate bonuse.
    const id = `kviz:${soba.partijaId}`;
    const p = { bazaId: igrac.bazaId, playerId: igrac.playerId, id, broj: Math.ceil(ukupnoPoena / 2), ciklus: soba.kvartalKraja || oznakaKvartala() };
    let upis;
    try { upis = await sacuvajRezultatPuta(p); }
    catch { upis = await sacuvajRezultatPuta(p); }
    if (!upis) throw new Error('Nedostaje potvrda upisa puta');
    return { koraci: p.broj, duplikat: upis.duplikat, statistika: upis.statistika };
}

async function potvrdiPutZaKviz(soba, igrac) {
    let potvrda;
    try {
        potvrda = await upisiPutZaKviz(soba, igrac);
        if (!potvrda) return;
    } catch {
        console.error('Greška pri upisu Puta za kviz.');
        potvrda = { greska: true };
    }
    for (const online of Object.values(onlineIgraci)) {
        if (online.playerId === igrac.playerId) {
            if (potvrda.statistika) io.to(online.id).emit('osveziMojeKvartalnePodatke', potvrda.statistika);
            io.to(online.id).emit('kviz:put', { sobaId: soba.id, ...potvrda });
        }
    }
}

function zakljuciKvizMec(soba, razlog = 'zavrseno', forsiraniPobednici = null) {
    if (!soba || kvizSobe[soba.id] !== soba || soba.status === 'zavrsena') return;
    soba.status = 'zavrsena';
    ocistiKvizTajmere(soba);

    const rezultati = sviKvizRezultati(soba);
    const najboljiRezultat = Math.max(0, ...rezultati.map(rezultat => rezultat.ukupnoPoena));
    const vodeci = Array.isArray(forsiraniPobednici)
        ? forsiraniPobednici
        : rezultati
            .filter(rezultat => rezultat.ukupnoPoena === najboljiRezultat)
            .map(rezultat => rezultat.playerId);
    const pobednikPlayerIds = vodeci.length === 1 ? vodeci : [];
    soba.pobednikPlayerIds = pobednikPlayerIds;

    soba.kvartalKraja = oznakaKvartala();
    evidentirajKraj(soba, razlog);
    const trening = jeKvizTrening(soba);
    if (!trening && !soba.rezervacija) rad.prati(upisiKvizTopListu(soba, razlog)).catch(error => {
        console.error('Greška pri upisu kviz top liste');
    });

    io.to(soba.id).emit('kviz:krajMeca', {
        sobaId: soba.id,
        vrstaMeca: soba.vrstaMeca, potvrdaPuta: !trening, testBot: !!trening,
        razlog,
        nereseno: pobednikPlayerIds.length !== 1,
        pobednikPlayerIds,
        rezultati
    });

    // Trening ne pokreće ni upis koraka ni dodelu trofeja Puta.
    if (!trening) {
        for (const igrac of soba.ucesniciMeca) void rad.prati(potvrdiPutZaKviz(soba, igrac));
    }
    if (!trening && !soba.rezervacija) rad.prati(upisiOdigranOnlineMec(soba, pobednikPlayerIds)).catch(error => {
        console.error('Greška pri upisu kviz meča');
    });

    soba.timeoutBrisanje = setTimeout(() => {
        if (kvizSobe[soba.id] === soba) delete kvizSobe[soba.id];
    }, 60 * 1000);
}

function trenutnoKvizPitanje(soba) {
    return soba?.runde?.[soba.indeksRunde]?.pitanja?.[soba.indeksPitanja] || null;
}

// Pitanje je zasebna kopija po meču. Isti objekat prati sve tragove, povratak i potvrde.
const javneOznakePitanja = new WeakMap();
function javnaOznakaPitanja(pitanje) {
    if (!javneOznakePitanja.has(pitanje)) javneOznakePitanja.set(pitanje, crypto.randomUUID());
    return javneOznakePitanja.get(pitanje);
}

function napraviJavniPrikazKvizRunde(runda, pitanje) {
    const prikaz = {
        id: javnaOznakaPitanja(pitanje),
        tip: runda.tip,
        naziv: runda.naziv,
        kategorija: pitanje.kategorija || runda.kategorija,
        pitanje: pitanje.pitanje,
        uputstvo: pitanje.uputstvo,
        trajanjeMs: pitanje.trajanjeMs
    };
    if (runda.tip === 'brzopotezne') {
        prikaz.trazeno = pitanje.trazeno;
        prikaz.izazovi = [{ naziv: `PITANJE`, trazeno: pitanje.trazeno }];
    }
    if (runda.tip === 'spojnice') {
        prikaz.levo = pitanje.parovi.map(par => par.levo);
        prikaz.opcije = pitanje.opcije;
        prikaz.izazovi = [{ naziv: 'SPOJI POJMOVE', levo: prikaz.levo, opcije: prikaz.opcije }];
    }
    if (runda.tip === 'uljez') {
        prikaz.opcije = pitanje.opcije;
        prikaz.izazovi = [{ naziv: 'PRONAĐI ULJEZA', pitanje: pitanje.pitanje, opcije: pitanje.opcije }];
    }
    if (runda.tip === 'misterija') {
        prikaz.tragovi = pitanje.tragovi.slice(0, (pitanje.aktivniTrag || 0) + 1);
        prikaz.izazovi = [{ naziv: 'MISTERIOZNI POJAM', tragovi: prikaz.tragovi }];
    }
    if (runda.tip === 'emoji') {
        prikaz.emoji = pitanje.emoji;
        prikaz.izazovi = [{ naziv: 'EMODŽI ZADATAK', emoji: pitanje.emoji }];
    }
    if (runda.tip === 'anagram') {
        prikaz.slova = pitanje.slova;
        prikaz.izazovi = [{ naziv: 'ANAGRAM', slova: pitanje.slova }];
    }
    if (runda.tip === 'pikado') {
        prikaz.mapa = pitanje.mapa;
        prikaz.grad = pitanje.grad;
        prikaz.izazovi = [{ naziv: 'POSTAVI PIN', grad: pitanje.grad }];
    }
    return prikaz;
}

function javnoResenjeKvizRunde(runda, pitanje) {
    if (runda.tip === 'brzopotezne') return { prihvaceni: pitanje.prihvaceni };
    if (runda.tip === 'spojnice') return { parovi: pitanje.parovi };
    if (runda.tip === 'uljez') return { uljez: pitanje.opcije[pitanje.uljezIndeks], objasnjenje: pitanje.objasnjenje };
    if (runda.tip === 'misterija') return { odgovor: pitanje.prihvaceni[0], tragovi: pitanje.tragovi };
    if (runda.tip === 'emoji' || runda.tip === 'anagram') return { odgovor: pitanje.resenje };
    if (runda.tip === 'pikado') return { grad: pitanje.grad, cilj: pitanje.cilj };
    return {};
}

const kategorijeKvizBaze = {
    'GRADOVI': 'grad', 'REKE': 'reka', 'PLANINE': 'planina', 'DRŽAVE': 'drzava',
    'BILJKE': 'biljka', 'ŽIVOTINJE': 'zivotinja', 'PREDMETI': 'predmet'
};

// Koristi isti bodovni ključ za oba pisma i dozvoljene varijante.
function kljucKvizPojma(kategorija, naziv) {
    const rec = BazaPodataka.normalizujUnos(naziv);
    return BazaPodataka.dozvoljeniKanonskiOblici[kategorija]?.[rec] || rec;
}

function kljucZaTrojku(pitanje, unos) {
    const rec = BazaPodataka.normalizujUnos(unos);
    if (!rec || pitanje.bezIspravke?.some(x => BazaPodataka.normalizujUnos(x) === rec)) return '';
    const kategorija = pitanje.ogranicenaKategorija || kategorijeKvizBaze[pitanje.kategorija];
    const primeri = pitanje.prihvaceni || [];
    const zadato = pitanje.pitanje?.match(/na slovo ([A-ZČĆŽŠĐ]+)/i)?.[1]?.toUpperCase();
    if (!zadato || BazaPodataka.pocetnoSlovoPojma(rec) !== zadato) return '';
    const dodatni = new Map();
    if (kategorija !== 'drzava') {
        for (const naziv of [...primeri, ...(pitanje.dodatniOdgovori || [])]) {
            dodatni.set(BazaPodataka.normalizujUnos(naziv), kljucKvizPojma(kategorija, naziv));
        }
        for (const [varijanta, naziv] of Object.entries(pitanje.varijante || {})) {
            dodatni.set(BazaPodataka.normalizujUnos(varijanta), kljucKvizPojma(kategorija, naziv));
        }
    }
    const pogodak = BazaPodataka.pronadjiOdgovor(kategorija, unos, zadato, dodatni);
    if (!pogodak) return '';
    if (pitanje.ogranicenaKategorija && !primeri.some(x => kljucKvizPojma(kategorija, x) === pogodak.kljuc)) return '';
    return pogodak.kljuc.toLowerCase();
}

function tacanKvizTekst(tip, pitanje, unos) {
    const rec = BazaPodataka.normalizujUnos(unos);
    if (!rec) return false;
    if (pitanje.kategorija?.includes('DRŽAVE') && BazaPodataka.iskljucenNazivDrzave(unos)) return false;
    if (tip === 'anagram') {
        const resenje = BazaPodataka.normalizujUnos(pitanje.resenje || pitanje.prihvaceni?.[0]);
        return !BazaPodataka.imaRastavljeniCirilicniDigraf(unos) && rec.replaceAll(' ', '') === resenje.replaceAll(' ', '');
    }

    const kategorija = kategorijeKvizBaze[pitanje.kategorija];
    const dodatni = new Map((pitanje.prihvaceni || []).map(naziv =>
        [BazaPodataka.normalizujUnos(naziv), kljucKvizPojma(kategorija, naziv)]));
    // U misteriji slovo opisuje glavni naziv. Unos i dalje mora pogoditi dozvoljeni ključ.
    const slovo = BazaPodataka.slovoZaProveru(rec);
    const pogodak = BazaPodataka.pronadjiOdgovor(kategorija, unos, slovo, dodatni);
    return !!pogodak && [...dodatni.values()].includes(pogodak.kljuc);
}

function indeksIzabranogUljeza(odgovor) {
    const unos = odgovor.indeks ?? odgovor.indeksi?.[0];
    if (Number.isInteger(unos)) return unos;
    return typeof unos === 'string' && /^\d+$/.test(unos) ? Number(unos) : -1;
}

// Koordinate su procenti od 0 do 100. Pokrivamo samo grešku računanja na samoj granici.
function tacanUljez(pitanje, indeks) {
    return Number.isInteger(indeks) && indeks >= 0 && indeks < pitanje.opcije.length && indeks === pitanje.uljezIndeks;
}

function pinKviza(unos) {
    if ('koordinate' in unos) {
        if (!Array.isArray(unos.koordinate) || unos.koordinate.length !== 1) return null;
        unos = unos.koordinate[0];
    }
    return unos && typeof unos === 'object' ? Pikado.procitaj(unos) : null;
}

function tacnaSpojnica(izbor, cilj) {
    if (typeof izbor !== 'string') return false;
    // Sačuvani parovi za Lisabon i Portugal pre koraka 32.
    return normalizujKvizTekst(izbor) === normalizujKvizTekst(cilj)
        || (cilj === 'Težo' && normalizujKvizTekst(izbor) === 'tajo');
}

function unutarPragaPikada(udaljenost, prag) {
    return udaljenost <= prag + 100 * Number.EPSILON;
}

function proceniKvizOdgovor(tip, pitanje, odgovor) {
    const unos = odgovor && typeof odgovor === 'object' ? odgovor : {};


    if (tip === 'brzopotezne') {
        const unosi = Array.isArray(unos.stavke)
            ? unos.stavke.slice(0, pitanje.trazeno)
            : (Array.isArray(unos.grupe?.[0]) ? unos.grupe[0].slice(0, pitanje.trazeno) : []);
        const vidjeni = new Set();
        const tacniPojmovi = unosi
            .map(unos => kljucZaTrojku(pitanje, unos))
            .filter(Boolean)
            .filter(pojam => !vidjeni.has(pojam) && vidjeni.add(pojam));
        return { tacno: tacniPojmovi.length > 0, tacnih: tacniPojmovi.length, tacniPojmovi, poeni: tacniPojmovi.length };
    }

    if (tip === 'spojnice') {
        const spojeno = unos.spojeno && typeof unos.spojeno === 'object' ? unos.spojeno : {};
        const tacnih = pitanje.parovi.filter((par, indeks) => tacnaSpojnica(spojeno[indeks], par.desno)).length;
        return { tacno: tacnih > 0, tacnih, poeni: tacnih };
    }

    if (tip === 'uljez') {
        const tacno = tacanUljez(pitanje, indeksIzabranogUljeza(unos));
        return { tacno, tacnih: tacno ? 1 : 0, poeni: tacno ? pitanje.poeni : 0 };
    }

    if (tip === 'pikado') {
        const pin = pinKviza(unos);
        if (!pin) return { tacno: false, tacnih: 0, poeni: 0, udaljenost: null };
        const udaljenost = Pikado.rastojanje(pin, pitanje.cilj);
        const prag = pitanje.pragoviPoena.find(stavka => unutarPragaPikada(udaljenost, stavka.udaljenost));
        const poeni = prag ? prag.poeni : 0;
        return {
            tacno: poeni > 0,
            tacnih: poeni > 0 ? 1 : 0,
            poeni,
            udaljenost: Math.round(udaljenost * 10) / 10
        };
    }

    const tacno = tacanKvizTekst(tip, pitanje, unos.tekst ?? unos.tekstovi?.[0]);
    if (tip === 'misterija') {
        const trag = Math.max(0, Math.min(pitanje.tragovi.length - 1, Number(pitanje.aktivniTrag) || 0));
        return { tacno, tacnih: tacno ? 1 : 0, trag, poeni: tacno ? Math.max(1, 3 - trag) : 0 };
    }
    return { tacno, tacnih: tacno ? 1 : 0, poeni: tacno ? pitanje.poeni : 0 };
}

function upisiKvizOdgovor(soba, igrac, odgovor) {
    const runda = soba?.runde?.[soba.indeksRunde];
    const pitanje = trenutnoKvizPitanje(soba);
    const odgovorioAt = Date.now();
    if (
        !soba
        || soba.status !== 'u_igri'
        || soba.rundaZakljucena
        || !igrac
        || !runda
        || !pitanje
        || soba.odgovori?.[igrac.id]
        || odgovorioAt >= soba.krajRundeAt
    ) {
        return false;
    }

    if (!povratak.proveri(igrac)) return false;
    povratak.skiniPozadinu(igrac.playerId);
    soba.odgovori[igrac.id] = {
        poslat: true,
        bonus: 0,
        bonusBrzina: 0,
        odgovorioAt,
        odgovor: odgovor && typeof odgovor === 'object' ? odgovor : {},
        ...proceniKvizOdgovor(runda.tip, pitanje, odgovor)
    };
    if (soba.igraci.every(kandidat => soba.odgovori[kandidat.id])) {
        zakljuciKvizRundu(soba, 'svi_odgovorili');
    }
    return true;
}

function napraviKvizRezultate(soba) {
    return soba.igraci.map(igrac => {
        const zbir = soba.rezultati[igrac.playerId] || {};
        const zbirRunde = soba.rezultatAktivneRunde[igrac.playerId] || {};
        const odgovor = soba.odgovori[igrac.id] || {};
        return {
            playerId: igrac.playerId,
            ime: igrac.ime,
            poslat: Boolean(zbirRunde.poslat),
            tacno: Number(zbirRunde.tacnih) > 0,
            tacnih: Number(zbirRunde.tacnih) || 0,
            bonus: Number(zbirRunde.bonus) || 0,
            bonusBrzina: Number(zbirRunde.bonusBrzina) || 0,
            poeniOblasti: Number(odgovor.poeni) || 0,
            poeniRunde: Number(zbirRunde.poeni) || 0,
            udaljenost: typeof zbirRunde.udaljenost === 'number' ? zbirRunde.udaljenost : null,
            ukupnoPoena: Number(zbir.ukupnoPoena) || 0,
            tacnihUkupno: Number(zbir.tacnih) || 0
        };
    });
}

function dodeliKvizBonusBrzine(soba, runda) {
    if (!KVIZ_TIPOVI_SA_BONUSOM_BRZINE.has(runda?.tip)) return;

    const tacniOdgovori = soba.igraci
        .map(igrac => soba.odgovori[igrac.id])
        .filter(odgovor => odgovor?.tacno && Number.isFinite(odgovor.odgovorioAt))
        .sort((prvi, drugi) => prvi.odgovorioAt - drugi.odgovorioAt);
    const prviTacni = tacniOdgovori[0];
    const drugiTacni = tacniOdgovori[1];

    if (!prviTacni || prviTacni.odgovorioAt === drugiTacni?.odgovorioAt) return;
    prviTacni.bonus += 1;
    prviTacni.bonusBrzina = 1;
    prviTacni.poeni += 1;
}

function napraviKvizPovratneInformacije(soba, runda, pitanje) {
    return soba.igraci.map(igrac => {
        const procena = soba.odgovori[igrac.id] || { poslat: false, poeni: 0, tacnih: 0 };
        const odgovor = procena.odgovor && typeof procena.odgovor === 'object' ? procena.odgovor : {};
        let stavke = [];

        if (runda.tip === 'brzopotezne') {
            const unosi = Array.isArray(odgovor.stavke)
                ? odgovor.stavke
                : (Array.isArray(odgovor.grupe?.[0]) ? odgovor.grupe[0] : []);
            const tacni = new Set(procena.tacniPojmovi || []);
            stavke = Array.from({ length: pitanje.trazeno || 3 }, (_, indeks) => {
                const tekst = String(unosi[indeks] || '').trim();
                const kljuc = kljucZaTrojku(pitanje, tekst);
                const tacno = tacni.delete(kljuc);
                return { odgovor: tekst || '—', tacno: Boolean(tekst) && tacno };
            });
        } else if (runda.tip === 'spojnice') {
            const spojeno = odgovor.spojeno && typeof odgovor.spojeno === 'object' ? odgovor.spojeno : {};
            stavke = pitanje.parovi.map((par, indeks) => {
                const izbor = String(spojeno[indeks] || '').trim();
                return {
                    oznaka: par.levo,
                    odgovor: izbor || '—',
                    resenje: par.desno,
                    tacno: tacnaSpojnica(spojeno[indeks], par.desno)
                };
            });
        } else if (runda.tip === 'uljez') {
            const indeks = indeksIzabranogUljeza(odgovor);
            stavke = [{
                oznaka: 'ULJEZ',
                odgovor: pitanje.opcije[indeks] || '—',
                resenje: pitanje.opcije[pitanje.uljezIndeks] || '',
                tacno: tacanUljez(pitanje, indeks)
            }];
        } else if (runda.tip === 'pikado') {
            const pin = pinKviza(odgovor);
            stavke = [{
                oznaka: 'TVOJ PIN',
                odgovor: pin ? '(' + pin.x.toFixed(2) + '%, ' + pin.y.toFixed(2) + '%)' : '—',
                pin,
                resenje: pitanje.grad || '',
                tacno: Boolean(procena.tacno)
            }];
        } else {
            const tekst = String(odgovor.tekst ?? odgovor.tekstovi?.[0] ?? '').trim();
            const resenje = runda.tip === 'anagram' || runda.tip === 'emoji' ? pitanje.resenje : pitanje.prihvaceni?.[0];
            stavke = [{
                oznaka: runda.tip === 'misterija' ? 'POGODAK' : 'ODGOVOR',
                odgovor: tekst || '—',
                resenje: resenje || '',
                tacno: Boolean(procena.tacno)
            }];
        }

        return {
            playerId: igrac.playerId,
            ime: igrac.ime,
            poeni: Number(procena.poeni) || 0,
            tacnih: Number(procena.tacnih) || 0,
            vremeOdgovoraMs: Number.isFinite(procena.odgovorioAt) && Number.isFinite(soba.pocetakPitanjaAt)
                ? Math.max(0, procena.odgovorioAt - soba.pocetakPitanjaAt) : null,
            bonusBrzina: procena.bonusBrzina || 0,
            stavke
        };
    });
}

function zakljuciKvizRundu(soba, razlog = 'svi_odgovorili') {
    if (!soba || kvizSobe[soba.id] !== soba || soba.status !== 'u_igri' || soba.rundaZakljucena) return;
    for (const i of [...soba.igraci]) {
        if (!povratak.proveri(i)) return;
        povratak.pauziraj(i);
    }
    if (soba.indeksRunde === KVIZ_BROJ_RUNDI-1 && soba.indeksPitanja === soba.runde[soba.indeksRunde].pitanja.length-1 &&
        povratak.odlozi(soba, () => zakljuciKvizRundu(soba,razlog))) return;
    soba.rundaZakljucena = true;
    if (soba.timeoutRunda) clearTimeout(soba.timeoutRunda);
    if (soba.timeoutTestBot) clearTimeout(soba.timeoutTestBot);
    (soba.timeoutTragovi || []).forEach(tajmer => clearTimeout(tajmer));
    soba.timeoutRunda = null;
    soba.timeoutTestBot = null;
    soba.timeoutTragovi = [];

    const runda = soba.runde[soba.indeksRunde];
    const pitanje = trenutnoKvizPitanje(soba);
    if (!runda || !pitanje) return zakljuciKvizMec(soba, 'zavrseno');

    dodeliKvizBonusBrzine(soba, runda);

    if (runda.tip === 'brzopotezne') {
        soba.igraci.forEach(igrac => {
            const mojOdgovor = soba.odgovori[igrac.id];
            const protivnik = soba.igraci.find(kandidat => kandidat.id !== igrac.id);
            const protivnikovOdgovor = protivnik ? soba.odgovori[protivnik.id] : null;
            const protivnikoviPojmovi = new Set(protivnikovOdgovor?.tacniPojmovi || []);
            if ((mojOdgovor?.tacniPojmovi || []).some(pojam => !protivnikoviPojmovi.has(pojam))) {
                mojOdgovor.bonus = 1;
                mojOdgovor.poeni += 1;
            }
        });
    }

    soba.igraci.forEach(igrac => {
        const odgovor = soba.odgovori[igrac.id] || { poslat: false, tacno: false, tacnih: 0, poeni: 0, bonus: 0, bonusBrzina: 0 };
        const zbir = soba.rezultati[igrac.playerId] || { ukupnoPoena: 0, tacnih: 0 };
        const zbirRunde = soba.rezultatAktivneRunde[igrac.playerId] || { poslat: false, poeni: 0, tacnih: 0, bonus: 0, bonusBrzina: 0, udaljenost: null };
        zbir.ukupnoPoena += Number(odgovor.poeni) || 0;
        zbir.tacnih += Number(odgovor.tacnih) || 0;
        zbirRunde.poslat = zbirRunde.poslat || Boolean(odgovor.poslat);
        zbirRunde.poeni += Number(odgovor.poeni) || 0;
        zbirRunde.tacnih += Number(odgovor.tacnih) || 0;
        zbirRunde.bonus += Number(odgovor.bonus) || 0;
        zbirRunde.bonusBrzina += Number(odgovor.bonusBrzina) || 0;
        if (typeof odgovor.udaljenost === 'number') zbirRunde.udaljenost = odgovor.udaljenost;
        soba.rezultatAktivneRunde[igrac.playerId] = zbirRunde;
    });

    const poslednjePitanje = soba.indeksPitanja >= runda.pitanja.length - 1;
    const povratneInformacije = napraviKvizPovratneInformacije(soba, runda, pitanje);
    if (!poslednjePitanje) {
        const trajanjePauzeMs = runda.tip === 'brzopotezne'
            ? KVIZ_PAUZA_IZMEDJU_OBLASTI_BRZOPOTEZNE_MS
            : (runda.tip === 'spojnice' ? KVIZ_PAUZA_IZMEDJU_SPOJNICA_MS : KVIZ_PAUZA_IZMEDJU_PITANJA_MS);
        const nastavakAt = Date.now() + trajanjePauzeMs;
        io.to(soba.id).emit('kviz:pitanjeZakljuceno', soba.pregled = {
            sobaId: soba.id,
            indeksRunde: soba.indeksRunde,
            indeksPitanja: soba.indeksPitanja,
            ukupnoPitanja: runda.pitanja.length,
            tip: runda.tip,
            resenje: javnoResenjeKvizRunde(runda, pitanje),
            rezultati: napraviKvizRezultate(soba),
            povratneInformacije,
            trajanjePauzeMs,
            nastavakAt
        });
        soba.timeoutSledecaRunda = setTimeout(() => {
            if (kvizSobe[soba.id] !== soba || soba.status !== 'u_igri') return;
            soba.indeksPitanja++;
            pokreniKvizPitanje(soba);
        }, trajanjePauzeMs);
        return;
    }

    const rezultati = napraviKvizRezultate(soba);
    const poslednje = soba.indeksRunde >= soba.runde.length - 1;
    const trajanjePauzePoslednjegPitanjaMs = runda.tip === 'spojnice'
        ? KVIZ_PAUZA_IZMEDJU_SPOJNICA_MS
        : KVIZ_PAUZA_IZMEDJU_PITANJA_MS;
    const nastavakPitanjaAt = Date.now() + trajanjePauzePoslednjegPitanjaMs;

    // Poslednje pitanje se prvo prikazuje kao i svako drugo: oba odgovora i poeni.
    // Tek zatim sledi završna tabela cele runde.
    io.to(soba.id).emit('kviz:pitanjeZakljuceno', soba.pregled = {
        sobaId: soba.id,
        indeksRunde: soba.indeksRunde,
        indeksPitanja: soba.indeksPitanja,
        ukupnoPitanja: runda.pitanja.length,
        tip: runda.tip,
        resenje: javnoResenjeKvizRunde(runda, pitanje),
        rezultati,
        povratneInformacije,
        poslednjePitanje: true,
        trajanjePauzeMs: trajanjePauzePoslednjegPitanjaMs,
        nastavakAt: nastavakPitanjaAt
    });

    soba.timeoutSledecaRunda = setTimeout(() => {
        if (kvizSobe[soba.id] !== soba || soba.status !== 'u_igri') return;
        const trajanjePauzeMs = poslednje ? KVIZ_PAUZA_PRE_KRAJA_MS : KVIZ_PAUZA_IZMEDJU_RUNDI_MS;
        const nastavakAt = Date.now() + trajanjePauzeMs;
        soba.istorija ??= {};
        io.to(soba.id).emit('kviz:rezultatRunde', soba.pregled = soba.istorija[soba.indeksRunde] = {
            sobaId: soba.id,
            indeksRunde: soba.indeksRunde,
            ukupnoPitanja: runda.pitanja.length,
            tip: runda.tip,
        naziv: runda.naziv,
        resenje: javnoResenjeKvizRunde(runda, pitanje),
        rezultati,
        povratneInformacije,
        razlog,
        poslednje,
        trajanjePauzeMs,
        nastavakAt
    });

        soba.timeoutSledecaRunda = setTimeout(() => {
            if (kvizSobe[soba.id] !== soba || soba.status !== 'u_igri') return;
            if (poslednje) zakljuciKvizMec(soba, 'zavrseno');
            else pokreniKvizRundu(soba);
        }, trajanjePauzeMs);
    }, trajanjePauzePoslednjegPitanjaMs);
}

function napraviOdgovorTestBota(tip, pitanje) {
    const pogadja = crypto.randomInt(100) < 64;
    if (tip === 'brzopotezne') {
        const pojmovi = promesajKvizStavke(pitanje.prihvaceni);
        return { stavke: pogadja ? pojmovi.slice(0, pitanje.trazeno) : [pojmovi[0], pojmovi[1], 'Planeta'] };
    }
    if (tip === 'spojnice') {
        const spojeno = {};
        pitanje.parovi.forEach((par, indeks) => {
            const pogresne = pitanje.opcije.filter(opcija => opcija !== par.desno);
            spojeno[indeks] = crypto.randomInt(100) < 68 || pogresne.length === 0
                ? par.desno
                : pogresne[crypto.randomInt(pogresne.length)];
        });
        return { spojeno };
    }
    if (tip === 'uljez') {
        const pogresni = pitanje.opcije.map((_, indeks) => indeks).filter(indeks => indeks !== pitanje.uljezIndeks);
        return { indeks: pogadja ? pitanje.uljezIndeks : pogresni[crypto.randomInt(pogresni.length)] };
    }
    if (tip === 'misterija') return { tekst: pogadja ? pitanje.prihvaceni[0] : 'Sekstant' };
    if (tip === 'emoji') return { tekst: pogadja ? pitanje.resenje : 'London' };
    if (tip === 'anagram') return { tekst: pogadja ? pitanje.resenje : 'Drina' };
    if (tip === 'pikado') {
        const ugao = (crypto.randomInt(360) * Math.PI) / 180;
        const odmak = pogadja ? 1 + crypto.randomInt(5) : 12 + crypto.randomInt(13);
        return {
            x: Math.min(98, Math.max(2, pitanje.cilj.x + (Math.cos(ugao) * odmak / Pikado.odnos))),
            y: Math.min(98, Math.max(2, pitanje.cilj.y + (Math.sin(ugao) * odmak * Pikado.odnos)))
        };
    }
    return {};
}

function zakaziOdgovorTestBota(soba) {
    if (!soba?.testBot) return;
    const bot = soba.igraci.find(igrac => igrac.jeTestBot);
    const runda = soba.runde[soba.indeksRunde];
    const pitanje = trenutnoKvizPitanje(soba);
    if (!bot || !runda || !pitanje) return;

    const minimalnoKasnjenje = runda.tip === 'misterija' ? 6700 : 2800;
    const maksimalnoDodatno = Math.max(1, Math.min(5200, pitanje.trajanjeMs - minimalnoKasnjenje - 1200));
    const kasnjenjeMs = minimalnoKasnjenje + crypto.randomInt(maksimalnoDodatno);
    soba.timeoutTestBot = setTimeout(() => {
        if (kvizSobe[soba.id] !== soba || soba.status !== 'u_igri' || soba.rundaZakljucena) return;
        upisiKvizOdgovor(soba, bot, napraviOdgovorTestBota(runda.tip, pitanje));
    }, kasnjenjeMs);
}

function zakaziTragoveMisterije(soba, runda, pitanje) {
    if (runda.tip !== 'misterija') return;
    pitanje.aktivniTrag = 0;
    const razmak = Math.floor(pitanje.trajanjeMs / pitanje.tragovi.length);
    soba.timeoutTragovi = pitanje.tragovi.slice(1).map((tekst, pomeraj) => setTimeout(() => {
        if (kvizSobe[soba.id] !== soba || soba.status !== 'u_igri' || soba.rundaZakljucena) return;
        pitanje.aktivniTrag = pomeraj + 1;
        const trag = {
            sobaId: soba.id,
            indeksRunde: soba.indeksRunde,
            indeksPitanja: soba.indeksPitanja,
            indeksIzazova: 0,
            indeksTraga: pitanje.aktivniTrag,
            tekst
        };
        soba.tragovi.push(trag);
        io.to(soba.id).emit('kviz:trag', trag);
    }, razmak * (pomeraj + 1)));
}

function pokreniKvizPitanje(soba) {
    const runda = soba?.runde?.[soba.indeksRunde];
    const pitanje = trenutnoKvizPitanje(soba);
    if (!soba || !runda || !pitanje || kvizSobe[soba.id] !== soba || soba.status !== 'u_igri') return;
    soba.odgovori = {};
    soba.rundaZakljucena = false;
    soba.pocetakPitanjaAt = Date.now();
    soba.krajRundeAt = soba.pocetakPitanjaAt + pitanje.trajanjeMs;
    for (const i of soba.igraci) povratak.nastavi(soba,i);
    zakaziTragoveMisterije(soba, runda, pitanje);
    soba.pregled = null;
    soba.tragovi = [];
    io.to(soba.id).emit('kviz:runda', soba.paketPitanja = {
        vrstaMeca: soba.vrstaMeca,
        sobaId: soba.id,
        indeksRunde: soba.indeksRunde,
        indeksPitanja: soba.indeksPitanja,
        ukupnoPitanja: runda.pitanja.length,
        redniBroj: soba.indeksRunde + 1,
        ukupno: soba.runde.length,
        krajRundeAt: soba.krajRundeAt,
        runda: napraviJavniPrikazKvizRunde(runda, pitanje)
    });

    soba.timeoutRunda = setTimeout(() => {
        zakljuciKvizRundu(soba, 'vreme_isteklo');
    }, pitanje.trajanjeMs + 80);
    zakaziOdgovorTestBota(soba);
}

function pokreniKvizRundu(soba) {
    if (!soba || kvizSobe[soba.id] !== soba || soba.status !== 'u_igri') return;
    soba.indeksRunde++;
    if (soba.indeksRunde >= soba.runde.length) {
        zakljuciKvizMec(soba, 'zavrseno');
        return;
    }
    soba.indeksPitanja = 0;
    soba.rezultatAktivneRunde = Object.fromEntries(soba.igraci.map(igrac => [
        igrac.playerId, { poslat: false, poeni: 0, tacnih: 0, bonus: 0, bonusBrzina: 0, udaljenost: null }
    ]));
    pokreniKvizPitanje(soba);
}

function ukloniIgracaIzKvizSoba(socket, razlog = 'napustio', sobaId) {
    ukloniIzKvizReda(socket.id);
    for (const soba of Object.values(kvizSobe)) {
        if (sobaId && soba.id !== sobaId) continue;
        const indeks = soba.igraci.findIndex(igrac => igrac.id === socket.id);
        if (indeks === -1) continue;

        // Završni pregled ne može da promeni već obračunat rezultat.
        if (soba.status === 'u_igri' && soba.rundaZakljucena && soba.indeksRunde === KVIZ_BROJ_RUNDI-1 &&
            soba.indeksPitanja === soba.runde?.[soba.indeksRunde]?.pitanja.length-1)
            zakljuciKvizMec(soba,'zavrseno');
        const igracKojiIzlazi = soba.igraci[indeks];
        if (soba.status !== "zavrsena") povratak.ukloni(igracKojiIzlazi);
        soba.igraci.splice(indeks, 1);
        socket.leave(soba.id);
        if (soba.status === 'zavrsena') continue;

        ocistiKvizTajmere(soba);
        const zavrsi = () => {
            const protivnik = soba.igraci[0];
            const kraj = !protivnik ? 'bez_pobednika' :
                razlog === 'diskonekt' || razlog === 'anti_cit' ? razlog : 'predaja';
            zakljuciKvizMec(soba, kraj, protivnik ? [protivnik.playerId] : []);
        };
        if (!povratak.odlozi(soba,zavrsi)) zavrsi();
        return;
    }
}

// Jedan profil može imati više aktivnih Socket.IO veza tokom internog testiranja
// (telefon, emulator, osveženje aplikacije). Za prikaz prisutnosti računamo ga samo jednom.
function jedinstveniOnlineIgraci(izuzmiPlayerId = null) {
    const igraciPoPlayerId = new Map();

    Object.values(onlineIgraci).forEach(igrac => {
        if (!igrac?.playerId || igrac.playerId === izuzmiPlayerId) return;
        if (!igraciPoPlayerId.has(igrac.playerId)) {
            igraciPoPlayerId.set(igrac.playerId, igrac);
        }
    });

    return [...igraciPoPlayerId.values()];
}

function brojJedinstvenihOnlineIgraca() {
    return jedinstveniOnlineIgraci().length;
}

const DOZVOLJENI_AVATARI = new Set([
    "atlas", "luna", "orion", "tara", "niko", "mila",
    "sava", "zara", "vuk", "iris", "leo", "nova",
    "ada", "hana", "mina", "ema", "sofija", "nina",
    "luka", "viktor", "andrej", "marko", "filip", "stefan"
]);

function ocistiNadimak(vrednost) {
    return String(vrednost || "")
        .normalize("NFKC")
        .trim()
        .replace(/\s+/g, " ");
}

function normalizujNadimak(vrednost) {
    return ocistiNadimak(vrednost).toLocaleLowerCase("sr");
}

function nadimakJeIspravan(nadimak) {
    return Array.from(nadimak).length >= 2
        && Array.from(nadimak).length <= 20
        && /^[\p{L}\p{N}_ -]+$/u.test(nadimak);
}

function profilKljucJeIspravan(profilKljuc) {
    return typeof profilKljuc === "string"
        && profilKljuc.length >= 16
        && profilKljuc.length <= 100
        && /^[a-zA-Z0-9_-]+$/.test(profilKljuc);
}

function googleUidJeIspravan(googleUid) {
    return typeof googleUid === "string"
        && googleUid.length >= 6
        && googleUid.length <= 128
        && /^[a-zA-Z0-9_.:-]+$/.test(googleUid);
}

function greskaSaKodom(kod, poruka) {
    const greska = new Error(poruka || kod);
    greska.kod = kod;
    return greska;
}

function base64UrlBuffer(deo) {
    const vrednost = String(deo || "").replace(/-/g, "+").replace(/_/g, "/");
    const padding = vrednost.length % 4 === 0 ? "" : "=".repeat(4 - (vrednost.length % 4));
    return Buffer.from(vrednost + padding, "base64");
}

function procitajJwt(idToken) {
    const delovi = String(idToken || "").split(".");
    if (delovi.length !== 3) {
        throw greskaSaKodom("NEISPRAVAN_GOOGLE_TOKEN", "Google token nije ispravan.");
    }

    try {
        return {
            header: JSON.parse(base64UrlBuffer(delovi[0]).toString("utf8")),
            payload: JSON.parse(base64UrlBuffer(delovi[1]).toString("utf8")),
            potpis: base64UrlBuffer(delovi[2]),
            potpisaniDeo: `${delovi[0]}.${delovi[1]}`
        };
    } catch (error) {
        throw greskaSaKodom("NEISPRAVAN_GOOGLE_TOKEN", "Google token nije moguće pročitati.");
    }
}

function preuzmiGoogleJwks() {
    if (googleJwksCache.keys && googleJwksCache.expiresAt > Date.now()) {
        return Promise.resolve(googleJwksCache.keys);
    }

    return new Promise((resolve, reject) => {
        const zahtev = https.get(
            "https://www.googleapis.com/oauth2/v3/certs",
            { headers: { Accept: "application/json" } },
            odgovor => {
                let telo = "";
                odgovor.setEncoding("utf8");
                odgovor.on("data", deo => { telo += deo; });
                odgovor.on("end", () => {
                    if (odgovor.statusCode < 200 || odgovor.statusCode >= 300) {
                        reject(greskaSaKodom("GOOGLE_CERTIFIKATI_NEDOSTUPNI", "Google certifikati trenutno nisu dostupni."));
                        return;
                    }

                    try {
                        const podaci = JSON.parse(telo);
                        const cacheControl = odgovor.headers["cache-control"] || "";
                        const maxAge = /max-age=(\d+)/.exec(cacheControl);
                        const trajanje = maxAge ? Number(maxAge[1]) * 1000 : 60 * 60 * 1000;
                        googleJwksCache = {
                            keys: Array.isArray(podaci.keys) ? podaci.keys : [],
                            expiresAt: Date.now() + Math.max(5 * 60 * 1000, trajanje)
                        };
                        resolve(googleJwksCache.keys);
                    } catch (error) {
                        reject(greskaSaKodom("GOOGLE_CERTIFIKATI_NEDOSTUPNI", "Google certifikati nisu ispravni."));
                    }
                });
            }
        );

        zahtev.setTimeout(8000, () => {
            zahtev.destroy(greskaSaKodom("GOOGLE_CERTIFIKATI_NEDOSTUPNI", "Google certifikati trenutno nisu dostupni."));
        });
        zahtev.on("error", reject);
    });
}

async function verifikujGoogleIdToken(idToken, ocekivaniNonce = null) {
    if (GOOGLE_CLIENT_IDS.length === 0) {
        throw greskaSaKodom("GOOGLE_AUTH_NIJE_PODESEN", "Na serveru nije podešen GOOGLE_CLIENT_ID.");
    }

    const jwt = procitajJwt(idToken);
    if (jwt.header.alg !== "RS256" || !jwt.header.kid) {
        throw greskaSaKodom("NEISPRAVAN_GOOGLE_TOKEN", "Google token ima neispravan potpis.");
    }

    const kljucevi = await preuzmiGoogleJwks();
    const jwk = kljucevi.find(kljuc => kljuc.kid === jwt.header.kid);
    if (!jwk) {
        googleJwksCache.expiresAt = 0;
        throw greskaSaKodom("GOOGLE_KLJUC_NIJE_PRONADJEN", "Google ključ za proveru tokena nije pronađen.");
    }

    const javniKljuc = crypto.createPublicKey({ key: jwk, format: "jwk" });
    const potpisValidan = crypto.verify(
        "RSA-SHA256",
        Buffer.from(jwt.potpisaniDeo),
        javniKljuc,
        jwt.potpis
    );
    if (!potpisValidan) {
        throw greskaSaKodom("NEISPRAVAN_GOOGLE_TOKEN", "Google token nije prošao proveru potpisa.");
    }

    const sada = Math.floor(Date.now() / 1000);
    if (!["accounts.google.com", "https://accounts.google.com"].includes(jwt.payload.iss)) {
        throw greskaSaKodom("NEISPRAVAN_GOOGLE_TOKEN", "Google izdavalac tokena nije ispravan.");
    }
    if (!GOOGLE_CLIENT_IDS.includes(jwt.payload.aud)) {
        throw greskaSaKodom("POGRESAN_GOOGLE_CLIENT", "Google token nije izdat za ovu aplikaciju.");
    }
    if (!jwt.payload.sub || !googleUidJeIspravan(jwt.payload.sub)) {
        throw greskaSaKodom("NEISPRAVAN_GOOGLE_UID", "Google UID nije ispravan.");
    }
    if (!Number.isFinite(Number(jwt.payload.exp)) || Number(jwt.payload.exp) <= sada) {
        throw greskaSaKodom("GOOGLE_TOKEN_ISTEKAO", "Google prijava je istekla. Prijavi se ponovo.");
    }
    if (!Number.isFinite(jwt.payload.iat) || jwt.payload.iat > sada + 300 || jwt.payload.iat >= Number(jwt.payload.exp)) {
        throw greskaSaKodom("NEISPRAVAN_GOOGLE_TOKEN", "Google token još nije važeći.");
    }
    if (ocekivaniNonce && jwt.payload.nonce !== ocekivaniNonce) {
        throw greskaSaKodom("GOOGLE_NONCE_NEISPRAVAN", "Google potvrda prijave nije ispravna.");
    }

    return jwt.payload.sub;
}

function napraviGoogleNonce() {
    return crypto.randomBytes(32).toString("base64url");
}

function preuzmiGoogleNonceZaPotvrdu(socket, nonceKlijenta) {
    if (GOOGLE_CLIENT_IDS.length === 0) return null;

    const zahtev = socket && socket.data && socket.data.googleNonce;
    const nonce = String(nonceKlijenta || "");
    if (!zahtev || zahtev.uToku || zahtev.isticeAt <= Date.now() || !nonce || nonce !== zahtev.vrednost) {
        throw greskaSaKodom(
            "GOOGLE_NONCE_NEISPRAVAN",
            "Google prijavu pokreni ponovo. Potvrda prijave je istekla."
        );
    }

    zahtev.uToku = true; // Posle greške potreban je svež zahtev.
    return zahtev.vrednost;
}

function potrosiGoogleNonce(socket) {
    if (socket?.data) { delete socket.data.googleNonce; delete socket.data.noviGoogle; }
}

async function potvrdiGoogleIdentitet(podaci = {}, socket = null) {
    const trazeniUid = String(podaci.googleUid || "").trim();
    const idToken = String(podaci.idToken || podaci.googleIdToken || "").trim();

    if (idToken && GOOGLE_CLIENT_IDS.length > 0) {
        const ocekivaniNonce = preuzmiGoogleNonceZaPotvrdu(socket, podaci.nonce);
        const verifikovanUid = await verifikujGoogleIdToken(idToken, ocekivaniNonce);
        if (trazeniUid && trazeniUid !== verifikovanUid) {
            throw greskaSaKodom("GOOGLE_UID_SE_NE_POKLAPA", "Google UID se ne poklapa sa tokenom.");
        }
        return verifikovanUid;
    }

    if (!idToken && googleUidJeIspravan(trazeniUid) && dozvoliTestGoogle(socket)) {
        return trazeniUid;
    }

    if (!idToken && GOOGLE_CLIENT_IDS.length > 0) {
        throw greskaSaKodom("GOOGLE_TOKEN_OBAVEZAN", "Za Google nalog je potreban ID token.");
    }

    throw greskaSaKodom(
        "GOOGLE_AUTH_NIJE_PODESEN",
        "Google prijava nije podešena na serveru."
    );
}

function osigurajIdentitetIgraca(igrac) {
    if (!igrac.playerId) {
        igrac.playerId = crypto.randomUUID();
    }
    return igrac;
}

function bezbednaJSONKopija(vrednost, dubina = 0) {
    if (dubina > 8) return null;
    if (vrednost === null || typeof vrednost === "boolean") return vrednost;
    if (typeof vrednost === "number") return Number.isFinite(vrednost) ? vrednost : 0;
    if (typeof vrednost === "string") return vrednost.slice(0, 500);
    if (Array.isArray(vrednost)) {
        return vrednost.slice(0, 300).map(stavka => bezbednaJSONKopija(stavka, dubina + 1));
    }
    if (typeof vrednost === "object") {
        const kopija = {};
        Object.entries(vrednost).slice(0, 100).forEach(([kljuc, podatak]) => {
            if (
                typeof kljuc === "string"
                && kljuc.length <= 60
                && !kljuc.startsWith("$")
                && !kljuc.includes(".")
                && kljuc !== "__proto__"
                && kljuc !== "constructor"
                && kljuc !== "prototype"
            ) {
                kopija[kljuc] = bezbednaJSONKopija(podatak, dubina + 1);
            }
        });
        return kopija;
    }
    return null;
}

function sanitizujCloudNapredak(napredak) {
    const dozvoljenaPolja = [
        "operacije",
        "verzija",
        "podesavanja",
        "riznica",
        "trofeji",
        "dnevniIzazov",
        "kvartal",
        "prijatelji"
    ];
    const velicina = Buffer.byteLength(JSON.stringify(napredak || {}), "utf8");
    if (velicina > 150000) {
        const greska = new Error("Prevelik paket napretka.");
        greska.kod = "PREVELIK_NAPREDAK";
        throw greska;
    }

    const ocisceno = {};
    dozvoljenaPolja.forEach(polje => {
        if (napredak && Object.prototype.hasOwnProperty.call(napredak, polje)) {
            ocisceno[polje] = bezbednaJSONKopija(napredak[polje]);
        }
    });
    if (DOZVOLJENI_AVATARI.has(napredak?.avatar)) ocisceno.avatar = napredak.avatar;
    const tema = ocisceno.podesavanja?.tema;
    ocisceno.podesavanja = typeof tema === 'string' ? { tema } : {};
    return ocisceno;
}

function podaciSinhronizacijeZaKlijenta(igrac) {
    return {
        revizija: igrac.cloudRevizija || 0,
        avatar: DOZVOLJENI_AVATARI.has(igrac.avatar) ? igrac.avatar : 'atlas',
        imaPodatke: Boolean(igrac.lokalnaMigracijaZavrsena),
        azurirano: igrac.cloudAzuriranAt,
        napredak: napredakSaServerskimTokenima(igrac)
    };
}

function normalizujDukate(vrednost, podrazumevano = 500) {
    const broj = Number(vrednost);
    if (!Number.isFinite(broj)) return podrazumevano;
    return Math.max(0, Math.floor(broj));
}

function normalizujTokeni(vrednost, podrazumevano = 5) {
    const broj = Number(vrednost);
    if (!Number.isFinite(broj)) return podrazumevano;
    return Math.max(0, Math.min(5, Math.floor(broj)));
}

function deloviDatumaBeograd(datum = new Date()) {
    const delovi = new Intl.DateTimeFormat("en-CA", {
        timeZone: VREMENSKA_ZONA_IGRE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(datum);

    const mapa = {};
    delovi.forEach(deo => {
        if (deo.type !== "literal") mapa[deo.type] = deo.value;
    });
    return mapa;
}

function datumIdBeograd(datum = new Date()) {
    const delovi = deloviDatumaBeograd(datum);
    return `${delovi.year}-${delovi.month}-${delovi.day}`;
}

function stanjeTokenaZaDanas(igrac, danas = datumIdBeograd()) {
    const dopune = igrac?.datumDopuna === danas ? igrac.brojDopuna || 0 : 0;
    if (!igrac || igrac.tokeniDatum !== danas) {
        return { stanje: 5, datum: danas, dopune, revizija: igrac?.revizijaTokena || 0 };
    }
    return { stanje: normalizujTokeni(igrac.tokeni), datum: danas, dopune, revizija: igrac.revizijaTokena || 0 };
}

function punaArhiva(igrac) {
    const arhiva = { ...igrac.arhiva };
    for (const [id, unos] of Object.entries(igrac.dnevnikPuta || {})) {
        if (/^\d{4}-Q[1-4]$/.test(id) && Number.isSafeInteger(unos?.poeni))
            arhiva[id] = Math.max(arhiva[id] || 0, unos.poeni);
    }
    return arhiva;
}

function stanjePuta(igrac) {
    const stanje = {
        ciklus: igrac.sezonskiCiklus || oznakaKvartala(),
        sezonskiPojmovi: igrac.sezonskiPojmovi || 0,
        svaVremenaPojmovi: igrac.svaVremenaPojmovi || 0,
        rekordGradova: igrac.rekordGradova || 0,
        arhiva: punaArhiva(igrac),
        dnevnikPuta: igrac.dnevnikPuta || {},
        trofejiPuta: [...(igrac.trofejiPuta || [])],
        kartice: igrac.kartice || []
    };
    stanje.kartice = [...Ekspedicije.kartice(stanje)];
    if (stanje.sezonskiPojmovi >= Ekspedicije.cilj && !stanje.trofejiPuta.includes(stanje.ciklus))
        stanje.trofejiPuta.push(stanje.ciklus);
    return stanje;
}

function napredakSaServerskimTokenima(igrac) {
    const napredak = objektIliPrazan(igrac && igrac.cloudNapredak);
    return {
        ...napredak,
        podesavanja: { tema: aktivnaTemaProfila(napredak) },
        ...(napredak.riznica ? { riznica: { ...napredak.riznica, dukati: normalizujDukate(igrac.dukati) } } : {}),
        kvartal: stanjePuta(igrac),
        tokeni: stanjeTokenaZaDanas(igrac)
    };
}

const reklame = require('./ekonomija');
const naplate = reklame.napraviNaplatu({ mongoose, Igrac, danas: datumIdBeograd, kvartal: oznakaKvartala, osvezi: posaljiStanjeTokena,
    poveziMec(rezultat, id) {
        const soba = rezultat?.partijaId ? rezultat : kvizSobe[rezultat?.sobaId];
        if (!soba) return false;
        soba.rezervacija = id;
        return true;
    },
    postoji: id => [sobe, kvizSobe].some(grupa => Object.values(grupa)
        .some(s => s.rezervacija === id && s.status === 'u_igri')),
    obradiKraj: zapis => obradiIshod(ishodi.dodaj(zapis)),
    zasticena: id => rezervniIshodi.has(id) || ishodi.poslovi().some(p => p.rezervacija === id),
    async obavesti(zapis) {
        for (const p of Object.values(onlineIgraci)) {
            if (!zapis.igraci.includes(String(p.bazaId))) continue;
            const profil = await Igrac.findById(p.bazaId);
            if (profil && onlineIgraci[p.id] === p) {
                posaljiStanjeTokena(p.id, profil);
                if (profil.povratMeca === zapis._id)
                    io.to(p.id).emit('povratMeca', { id: zapis._id, playerId: p.playerId });
            }
        }
    }
});

function posaljiStanjeTokena(socketId, igrac) {
    if (!igrac) return;
    const stanje = { ...stanjeTokenaZaDanas(igrac), playerId: igrac.playerId };
    if (!igrac.playerId) return io.to(socketId).emit("tokeniAzurirani", stanje);
    for (const p of Object.values(onlineIgraci)) {
        if (p.playerId === igrac.playerId) io.to(p.id).emit("tokeniAzurirani", stanje);
    }
}

function datumLabelaBeograd(datum = new Date()) {
    const delovi = deloviDatumaBeograd(datum);
    return `${delovi.day}.${delovi.month}.${delovi.year}.`;
}

function datumLabelaIzId(datumId) {
    const poklapanje = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(datumId || ""));
    if (!poklapanje) return datumLabelaBeograd();
    return `${poklapanje[3]}.${poklapanje[2]}.${poklapanje[1]}.`;
}

function pomeriDatumId(datumId, brojDana) {
    const poklapanje = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(datumId || ""));
    if (!poklapanje) return datumIdBeograd();

    const datum = new Date(Date.UTC(
        Number(poklapanje[1]),
        Number(poklapanje[2]) - 1,
        Number(poklapanje[3])
    ));
    datum.setUTCDate(datum.getUTCDate() + brojDana);
    return [
        datum.getUTCFullYear(),
        String(datum.getUTCMonth() + 1).padStart(2, "0"),
        String(datum.getUTCDate()).padStart(2, "0")
    ].join("-");
}

function napraviGenerator(seed) {
    const hash = crypto.createHash("sha256").update(String(seed)).digest();
    let stanje = hash.readUInt32LE(0) || 1;
    return function sledeciBroj() {
        stanje += 0x6D2B79F5;
        let t = stanje;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function promesajDeterministicki(niz, random) {
    const kopija = [...niz];
    for (let i = kopija.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [kopija[i], kopija[j]] = [kopija[j], kopija[i]];
    }
    return kopija;
}

function napraviDnevnePojmove(datumId) {
    const random = napraviGenerator(`zemljopis:dnevni:${datumId}`);
    const kategorije = promesajDeterministicki(DNEVNI_KATEGORIJE, random).slice(0, 4);
    const zauzetaSlova = new Set();

    return kategorije.map(kategorija => {
        const dostupnaSlova = promesajDeterministicki(
            (DNEVNI_DOSTUPNA_SLOVA[kategorija.id] || [])
                .filter(slovo => !zauzetaSlova.has(slovo)),
            random
        );
        const slovo = dostupnaSlova[0];

        if (!slovo) {
            throw new Error(`Dnevni izazov nema dostupno slovo za kategoriju ${kategorija.id}.`);
        }
        zauzetaSlova.add(slovo);

        return {
            kategorija: kategorija.id,
            ikona: kategorija.ikona,
            naziv: kategorija.naziv,
            slovo
        };
    });
}

// ID u bazi kviza često sadrži rešenje. U sačuvanom izazovu koristimo
// stabilnu oznaku koja ostaje ista i kad se promeni redosled pitanja.
const dnevneRunde = Object.fromEntries(Object.entries(Termini.runde).map(([tip, r]) => [tip, r.kratko]));
const dnevnaPitanja = new Map();
const dnevniFond = new Map();
for (const { tip, pitanja } of KVIZ_RUNDE) {
    if (!dnevneRunde[tip]) continue;
    const fond = [];
    for (const p of pitanja) {
        const sifra = crypto.createHash('sha256').update(tip + ':' + p.id).digest('hex').slice(0, 24);
        dnevnaPitanja.set(sifra, p);
        fond.push(sifra);
    }
    dnevniFond.set(tip, fond);
}

function dnevnaSifra(tip, ciklus) {
    const fond = dnevniFond.get(tip);
    const krug = Math.floor(ciklus / fond.length);
    const raspored = n => promesajDeterministicki(fond, napraviGenerator('dnevni:' + tip + ':' + n));
    const red = raspored(krug);
    // Zamena prva dva ne menja poslednji član ciklusa ni skup pitanja.
    if (fond.length > 2 && red[0] === raspored(krug - 1).at(-1)) {
        [red[0], red[1]] = [red[1], red[0]];
    }
    return red[ciklus - krug * fond.length];
}

function dnevnoKvizPitanje(tip, ciklus, random, trening = 0) {
    let sifra = dnevnaSifra(tip, ciklus);
    if (trening) {
        // Zaseban raspored treninga. Isključi današnji i sledeći zadatak.
        const sutra = dnevnaSifra(tip, ciklus + 1);
        const izbor = dnevniFond.get(tip).filter(s => s !== sifra && s !== sutra);
        const red = promesajDeterministicki(izbor, napraviGenerator('trening:' + tip + ':' + ciklus));
        sifra = red[(trening - 1) % red.length];
    }
    const p = dnevnaPitanja.get(sifra);
    const kategorija = kategorijeKvizBaze[p.kategorija];
    const z = {
        tip, sifra, pravilaKviza: 33, kljuc: 'kviz_' + tip, runda: dnevneRunde[tip],
        kategorija: kategorija || tip, naziv: kategorija ? DNEVNI_KATEGORIJE.find(k => k.id === kategorija).naziv : 'Kviz',
        tekst: p.pitanje
    };
    if (tip === 'misterija') z.tragovi = p.tragovi;
    if (tip === 'emoji') z.trag = p.emoji;
    if (tip === 'anagram') {
        z.trag = promesajAnagram(p, random).join(' ');
    }
    if (tip === 'brzopotezne') z.trazeno = p.trazeno;
    if (tip === 'uljez') z.opcije = promesajDeterministicki(p.opcije, random);
    if (tip === 'spojnice') {
        z.levo = p.parovi.map(par => par.levo);
        z.opcije = promesajDeterministicki(p.parovi.map(par => par.desno), random);
    }
    if (tip === 'pikado') {
        z.mapa = p.mapa;
        z.grad = p.grad;
        z.kategorija = 'lokacija';
        z.naziv = 'Lokacija';
    }
    return z;
}

function napraviDnevneZadatke(datumId, ponavljanje = 0) {
    // Svaka runda prolazi kroz svoj ceo fond pre novog mešanja.
    const dan = Date.parse(datumId + 'T00:00:00Z') / 86400000;
    const random = napraviGenerator('dnevni:kviz:' + datumId + (ponavljanje ? ':test:' + ponavljanje : ''));
    const tipovi = [...dnevniFond.keys()];
    const red = promesajDeterministicki(tipovi.slice(), random);
    // Svaki tip otvara po jedan dan u bloku. Pri prelasku u novi blok
    // menjamo samo prva dva mesta, pa poslednje uvek ostaje predvidivo.
    const n = tipovi.length;
    const blok = Math.floor(dan / n);
    const raspored = b => promesajDeterministicki(tipovi.slice(), napraviGenerator('dnevni:prva:' + b + ':' + ponavljanje));
    const prve = raspored(blok);
    if (prve[0] === raspored(blok - 1)[n - 1]) [prve[0], prve[1]] = [prve[1], prve[0]];
    const i = red.indexOf(prve[dan - blok * n]);
    [red[0], red[i]] = [red[i], red[0]];
    return red.map(tip => dnevnoKvizPitanje(tip, dan, random, ponavljanje));
}

function proveriDnevnuGrupu(z, pitanje, odgovor, isteklo) {
    const trojke = z.tip === 'brzopotezne';
    if (trojke && z.pravilaKviza == null) {
        const stare = ranijeVarijanteKviza[z.tip + ':' + pitanje.id];
        if (stare) pitanje = { ...pitanje, varijante: { ...pitanje.varijante, ...stare } };
    }
    const broj = trojke ? pitanje.trazeno : pitanje.parovi.length;
    const vidjeni = new Set();
    const stavke = Array.from({ length: broj }, (_, i) => {
        const unos = Array.isArray(odgovor) ? odgovor[i] || '' : '';
        const par = pitanje.parovi?.[i];
        const kljuc = trojke && unos ? kljucZaTrojku(pitanje, unos) : unos;
        const tacno = !isteklo && !!kljuc && !vidjeni.has(kljuc) && (trojke || tacnaSpojnica(unos, par.desno));
        if (tacno) vidjeni.add(kljuc);
        return { odgovor: unos, tacno, ...(par ? { levo: par.levo, resenje: par.desno } : {}) };
    });
    const tacnih = vidjeni.size;
    return { stavke, tacnih, tacno: tacnih === broj, odgovor: tacnih + '/' + broj,
        primeri: trojke ? pitanje.prihvaceni.slice(0, broj) : undefined };
}

function proveriDnevneZadatke(zadaci, odgovori, isteklo = false) {
    return zadaci.map((z, index) => {
        const vrednost = odgovori[z.kljuc || z.kategorija];
        const odgovor = typeof vrednost === 'string' ? vrednost : '';
        const p = dnevnaPitanja.get(z.sifra);
        const red = { index, kategorija: z.kategorija, odgovor, tacno: false };
        if (!z.tip) {
            red.tacno = !isteklo && !!odgovor && BazaPodataka.proveriPojam(z.kategorija, odgovor, z.slovo);
            return red;
        }
        if (!p) return red;
        if (z.trazeno || Array.isArray(z.levo)) {
            return { ...red, ...proveriDnevnuGrupu(z, p, vrednost, isteklo) };
        }
        if (z.tip === 'pikado') {
            red.cilj = p.cilj;
            red.resenje = p.grad;
            red.odgovor = '';
            const pin = Pikado.procitaj(odgovor);
            if (pin) {
                red.pin = pin;
                const udaljenost = z.pravilaKviza >= 33 ? Pikado.rastojanje(pin, p.cilj)
                    : Math.hypot(pin.x - p.cilj.x, pin.y - p.cilj.y);
                red.tacno = !isteklo && unutarPragaPikada(udaljenost, 15);
            }
            return red;
        }
        if (z.tip === 'spojnice') red.resenje = p.parovi.find(par => par.levo === z.levo)?.desno;
        else if (z.tip === 'uljez') red.resenje = p.opcije[p.uljezIndeks];
        else red.resenje = p.prihvaceni[0];
        if (!isteklo && odgovor) {
            if (z.opcije) red.tacno = z.tip === 'uljez' ? tacanUljez(p, p.opcije.indexOf(odgovor)) : tacnaSpojnica(odgovor, red.resenje);
            else if (z.tip === 'brzopotezne') red.tacno = Boolean(kljucZaTrojku(p, odgovor));
            else {
                // Za već započete izazove sa starim pravilima sačuvaj ranija odobrenja.
                const ranije = z.pravilaKviza == null && ranijeVarijanteKviza[z.tip + ':' + p.id];
                red.tacno = tacanKvizTekst(z.tip, ranije ? { ...p, prihvaceni: [...p.prihvaceni, ...ranije] } : p, odgovor);
            }
        }
        return red;
    });
}

function bonusZaDnevniNiz(brojDana) {
    if (brojDana > 0 && brojDana % 14 === 0) return 150;
    if (brojDana > 0 && brojDana % 7 === 0) return 75;
    if (brojDana > 0 && brojDana % 3 === 0) return 30;
    return 0;
}

function izracunajDnevniNiz(igrac, datumId) {
    const prethodni = igrac.dnevniNiz && typeof igrac.dnevniNiz === "object"
        ? igrac.dnevniNiz
        : {};

    if (prethodni.poslednjiDatum === datumId) {
        const brojDana = Math.max(1, Number(prethodni.brojDana) || 1);
        return { poslednjiDatum: datumId, brojDana, bonusDukata: bonusZaDnevniNiz(brojDana) };
    }

    const juce = pomeriDatumId(datumId, -1);
    const prethodniBroj = Math.max(0, Number(prethodni.brojDana) || 0);
    const brojDana = prethodni.poslednjiDatum === juce ? prethodniBroj + 1 : 1;
    return { poslednjiDatum: datumId, brojDana, bonusDukata: bonusZaDnevniNiz(brojDana) };
}

function filterDnevnogPocetka(igrac, raniji) {
    return {
        _id: igrac._id, spojenUPlayerId: null,
        'dnevniIzazov.datumId': raniji?.datumId ?? null,
        'dnevniIzazov.status': raniji?.status ?? null,
        'dnevniIzazov.odigrano': raniji?.odigrano ?? null,
        'dnevniIzazov.pocetakIgreAt': raniji?.pocetakIgreAt ?? null,
        'dnevniIzazov.rezultat.x2Preuzet': raniji?.rezultat?.x2Preuzet ?? null
    };
}

function uskladiDnevniBonus(stanje, evidencija) {
    if (!stanje?.odigrano || !stanje.rezultat || stanje.treningId) return;
    const r = stanje.rezultat, zapis = evidencija[stanje.datumId];
    if (!r.x2Preuzet && !zapis?.preuzeto) return;
    const iznos = Number(r.x2BonusDukata || zapis?.iznos || r.osvojenoDukata) || 0;
    evidencija[stanje.datumId] = { iznos, preuzeto: true };
    stanje.rezultat = { ...r, x2Preuzet: true, x2BonusDukata: iznos,
        ukupnoDukata: (Number(r.osvojenoDukata) || 0) + iznos };
}

async function ucitajDnevnoStanje(igrac, sada) {
    const raniji = igrac.dnevniIzazov;
    const stanje = osigurajDnevnoStanje(igrac, sada);
    if (stanje.odigrano) {
        const zapis = igrac.dnevneNagrade?.[stanje.datumId];
        const evidencija = { [stanje.datumId]: zapis };
        const nesklad = !!zapis?.preuzeto !== !!stanje.rezultat?.x2Preuzet;
        uskladiDnevniBonus(stanje, evidencija);
        if (raniji !== igrac.dnevniIzazov || nesklad) {
            const filter = filterDnevnogPocetka(igrac, raniji);
            const put = 'dnevneNagrade.' + stanje.datumId;
            filter[put + '.preuzeto'] = zapis?.preuzeto ?? null;
            const $set = {
                dnevniIzazov: stanje, 'cloudNapredak.dnevniIzazov': sazetakDnevnog(stanje) };
            if (nesklad) $set[put] = evidencija[stanje.datumId];
            if (!await Igrac.findOneAndUpdate(filter, { $set })) return null;
        }
    }
    return stanje;
}

function napraviDnevniOdgovor(stanje, dodatno = {}) {
    return {
        ponavljanjeDozvoljeno: DNEVNI_TEST_PONAVLJANJE && stanje.datumId === datumIdBeograd(),
        treningId: stanje.treningId || null,
        datumId: stanje.datumId,
        datum: stanje.datum || datumLabelaIzId(stanje.datumId),
        vremenskaZona: VREMENSKA_ZONA_IGRE,
        zadaci: stanje.zapoceto || stanje.odigrano
            ? stanje.zadaci || napraviDnevneZadatke(stanje.datumId)
            : [],
        status: stanje.status || "dostupan",
        zapoceto: Boolean(stanje.zapoceto),
        odigrano: Boolean(stanje.odigrano),
        pocetakIgreAt: stanje.pocetakIgreAt || null,
        rokAt: stanje.rokAt || null,
        introMs: DNEVNI_INTRO_MS,
        trajanjeMs: DNEVNI_TRAJANJE_MS + (stanje.bonusMs || 0),
        bonusMs: stanje.bonusMs || 0,
        brojPotvrda: stanje.brojPotvrda || 0,
        potvrdjeniOdgovori: stanje.potvrdjeniOdgovori || {},
        rezultat: stanje.rezultat || null,
        serverVreme: Date.now(),
        ...dodatno
    };
}

function prenesiCloudDnevniAkoTreba(igrac, datumId, datumLabela, zadaci) {
    const postojece = igrac.dnevniIzazov && typeof igrac.dnevniIzazov === "object"
        ? igrac.dnevniIzazov
        : {};
    if (postojece.datumId === datumId) return false;

    const cloudDnevni = igrac.cloudNapredak
        && igrac.cloudNapredak.dnevniIzazov
        && typeof igrac.cloudNapredak.dnevniIzazov === "object"
        ? igrac.cloudNapredak.dnevniIzazov
        : null;

    if (!cloudDnevni || cloudDnevni.datumId !== datumId || !cloudDnevni.odigrano) {
        return false;
    }

    igrac.dnevniIzazov = {
        datumId,
        datum: cloudDnevni.datum || datumLabela,
        zadaci: Array.isArray(cloudDnevni.zadaci) ? cloudDnevni.zadaci : zadaci,
        status: "odigrano",
        zapoceto: true,
        odigrano: true,
        rezultat: {
            tacniPojmovi: Math.max(0, Number(cloudDnevni.tacniPojmovi) || 0),
            osvojenoDukata: Math.max(0, Number(cloudDnevni.osvojenoDukata) || 0),
            x2Preuzet: Boolean(cloudDnevni.x2Preuzet),
            x2BonusDukata: Math.max(0, Number(cloudDnevni.x2BonusDukata) || 0),
            ukupnoDukata: Math.max(
                0,
                Number(cloudDnevni.ukupnoDukata)
                || ((Number(cloudDnevni.osvojenoDukata) || 0) + (Number(cloudDnevni.x2BonusDukata) || 0))
            ),
            dnevniNiz: Math.max(0, Number(cloudDnevni.dnevniNiz) || 0),
            izvor: "cloud-migracija"
        },
        migriranoIzCloudNapretka: true
    };
    return true;
}

function normalizujSnimljenoDnevnoStanje(stanje) {
    if (!stanje || typeof stanje !== "object" || !stanje.datumId) return null;
    const zadaci = Array.isArray(stanje.zadaci) && [4, dnevniFond.size].includes(stanje.zadaci.length)
        ? stanje.zadaci
        : napraviDnevneZadatke(stanje.datumId);
    return {
        ...stanje,
        datum: stanje.datum || datumLabelaIzId(stanje.datumId),
        vremenskaZona: VREMENSKA_ZONA_IGRE,
        zadaci,
        status: stanje.status || (stanje.odigrano ? "odigrano" : "dostupan"),
        zapoceto: Boolean(stanje.zapoceto),
        odigrano: Boolean(stanje.odigrano),
        pocetakIgreAt: stanje.pocetakIgreAt || null,
        rokAt: stanje.rokAt || null,
        rezultat: stanje.rezultat || null,
        odgovori: stanje.odgovori || null
    };
}

function vratiAktivniDnevniAkoTraje(igrac, sada = Date.now()) {
    const stanje = normalizujSnimljenoDnevnoStanje(igrac.dnevniIzazov);
    if (
        stanje
        && stanje.zapoceto
        && stanje.status === "u_toku"
        && !stanje.odigrano
        && Number(stanje.rokAt) > sada
    ) {
        return stanje;
    }
    return null;
}

function vratiDnevnoStanjeZaZavrsetak(igrac, trazeniDatumId) {
    const stanje = normalizujSnimljenoDnevnoStanje(igrac.dnevniIzazov);
    if (
        stanje
        && trazeniDatumId
        && stanje.datumId === trazeniDatumId
        && (
            stanje.zapoceto
            || stanje.odigrano
            || stanje.status === "u_toku"
            || stanje.status === "odigrano"
        )
    ) {
        return stanje;
    }
    return osigurajDnevnoStanje(igrac);
}

function osigurajDnevnoStanje(igrac, sada = new Date()) {
    const datumId = datumIdBeograd(sada);
    const datum = datumLabelaBeograd(sada);
    const zadaci = napraviDnevneZadatke(datumId);
    prenesiCloudDnevniAkoTreba(igrac, datumId, datum, zadaci);

    const stanje = igrac.dnevniIzazov && typeof igrac.dnevniIzazov === "object"
        ? igrac.dnevniIzazov
        : {};

    if (stanje.datumId !== datumId) {
        return {
            datumId,
            datum,
            vremenskaZona: VREMENSKA_ZONA_IGRE,
            zadaci,
            status: "dostupan",
            zapoceto: false,
            odigrano: false
        };
    }

    return {
        datumId,
        datum: stanje.datum || datum,
        bonusMs: stanje.bonusMs || 0,
        brojPotvrda: stanje.brojPotvrda || 0,
        potvrdjeniOdgovori: stanje.potvrdjeniOdgovori || {},
        vremenskaZona: VREMENSKA_ZONA_IGRE,
        zadaci: Array.isArray(stanje.zadaci) && [4, dnevniFond.size].includes(stanje.zadaci.length) ? stanje.zadaci : zadaci,
        status: stanje.status || (stanje.odigrano ? "odigrano" : "dostupan"),
        zapoceto: Boolean(stanje.zapoceto),
        odigrano: Boolean(stanje.odigrano),
        pocetakIgreAt: stanje.pocetakIgreAt || null,
        rokAt: stanje.rokAt || null,
        rezultat: stanje.rezultat || null,
        odgovori: stanje.odgovori || null
    };
}

function ocistiDnevniOdgovor(vrednost) {
    return String(vrednost || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 60);
}

function normalizujDnevneOdgovore(odgovori) {
    const rezultat = {};
    if (!odgovori || typeof odgovori !== "object") return rezultat;

    Object.keys(odgovori).forEach(kljuc => {
        if (/^[a-zA-Z0-9_-]+$/.test(kljuc)) {
            const vrednost = odgovori[kljuc];
            rezultat[kljuc] = Array.isArray(vrednost)
                ? vrednost.slice(0, 12).map(ocistiDnevniOdgovor)
                : ocistiDnevniOdgovor(vrednost);
        }
    });
    return rezultat;
}

function sazetakDnevnog(stanje) {
    const rezultat = stanje.rezultat || {};
    return {
        datum: stanje.datum,
        datumId: stanje.datumId,
        odigrano: Boolean(stanje.odigrano),
        zadaci: stanje.zadaci,
        tacniPojmovi: Math.max(0, Number(rezultat.tacniPojmovi) || 0),
        osvojenoDukata: Math.max(0, Number(rezultat.osvojenoDukata) || 0),
        x2Preuzet: Boolean(rezultat.x2Preuzet),
        x2BonusDukata: Math.max(0, Number(rezultat.x2BonusDukata) || 0),
        ukupnoDukata: Math.max(
            0,
            Number(rezultat.ukupnoDukata)
            || ((Number(rezultat.osvojenoDukata) || 0) + (Number(rezultat.x2BonusDukata) || 0))
        ),
        dnevniNiz: Math.max(0, Number(rezultat.dnevniNiz) || 0)
    };
}

function napraviIstekliDnevniRezultat(stanje) {
    return {
        tacniPojmovi: 0,
        osnovnaNagrada: 0,
        bonusPerfektno: 0,
        bonusDnevniNiz: 0,
        osvojenoDukata: 0,
        x2Preuzet: false,
        x2BonusDukata: 0,
        ukupnoDukata: 0,
        dnevniNiz: 0,
        odgovori: {},
        provera: proveriDnevneZadatke(stanje.zadaci || [], {}, true),
        razlog: "isteklo_vreme"
    };
}

function dodajPovezaniProfilKljuc(igrac, profilKljuc) {
    if (!igrac || !profilKljucJeIspravan(profilKljuc)) return false;
    if (igrac.profilKljuc === profilKljuc) return false;

    const postojeci = Array.isArray(igrac.povezaniProfilKljucevi)
        ? igrac.povezaniProfilKljucevi
        : [];
    if (postojeci.includes(profilKljuc)) return false;

    igrac.povezaniProfilKljucevi = [...postojeci, profilKljuc].slice(-12);
    return true;
}

function objektIliPrazan(vrednost) {
    return vrednost && typeof vrednost === "object" && !Array.isArray(vrednost)
        ? vrednost
        : {};
}

// Poreklo priznaje samo serversku evidenciju. Stari zapisi ostaju važeći.
function porekloArtikla(lista, id) {
    const stavke = Array.isArray(lista) ? lista.filter(x => x?.id === id && x.kupljeno === true) : [];
    return stavke.some(x => x.poreklo === 'kupovina') ? 'kupovina' : stavke.length ? 'ranije' : null;
}

function spojiArtiklePoId(postojeci = [], dolazni = []) {
    const mapa = new Map();
    const dodaj = (artikal, prednostDolaznog = false) => {
        if (!artikal || typeof artikal !== "object" || !artikal.id) return;
        const prethodni = mapa.get(artikal.id) || {};
        mapa.set(artikal.id, {
            ...prethodni,
            ...artikal,
            poreklo: porekloArtikla([prethodni, artikal], artikal.id),
            kupljeno: prethodni.kupljeno === true || artikal.kupljeno === true,
            opremljeno: prednostDolaznog
                ? artikal.opremljeno === true
                : prethodni.opremljeno === true || artikal.opremljeno === true
        });
    };

    if (Array.isArray(postojeci)) postojeci.forEach(artikal => dodaj(artikal, false));
    if (Array.isArray(dolazni)) dolazni.forEach(artikal => dodaj(artikal, true));
    return Array.from(mapa.values());
}

function spojiRiznicu(postojeca, dolazna) {
    const stara = objektIliPrazan(postojeca);
    const nova = objektIliPrazan(dolazna);
    if (!Object.keys(stara).length) return nova;
    if (!Object.keys(nova).length) return stara;

    const stariPodaci = objektIliPrazan(stara.podaci);
    const noviPodaci = objektIliPrazan(nova.podaci);
    const podaci = { ...stariPodaci, ...noviPodaci };

    ["teme", "efekti", "tastature", "vauceri"].forEach(kategorija => {
        if (Array.isArray(stariPodaci[kategorija]) || Array.isArray(noviPodaci[kategorija])) {
            podaci[kategorija] = spojiArtiklePoId(stariPodaci[kategorija], noviPodaci[kategorija]);
        }
    });

    return {
        ...stara,
        ...nova,
        dukati: Math.max(
            normalizujDukate(stara.dukati, 0),
            normalizujDukate(nova.dukati, 0)
        ),
        podaci
    };
}

function spojiTrofeje(postojeci = [], dolazni = []) {
    const mapa = new Map();
    const dodaj = trofej => {
        if (!trofej || typeof trofej !== "object" || !trofej.id) return;
        const prethodni = mapa.get(trofej.id) || {};
        mapa.set(trofej.id, {
            ...prethodni,
            ...trofej,
            napredak: Math.max(Number(prethodni.napredak) || 0, Number(trofej.napredak) || 0),
            preuzeto: Boolean(prethodni.preuzeto) || Boolean(trofej.preuzeto)
        });
    };

    if (Array.isArray(postojeci)) postojeci.forEach(dodaj);
    if (Array.isArray(dolazni)) dolazni.forEach(dodaj);
    return Array.from(mapa.values());
}

function spojiKvartal(postojeci, dolazni) {
    const stari = objektIliPrazan(postojeci);
    const novi = objektIliPrazan(dolazni);
    return {
        ...stari,
        ...novi,
        sezonskiPojmovi: Math.max(Number(stari.sezonskiPojmovi) || 0, Number(novi.sezonskiPojmovi) || 0),
        svaVremenaPojmovi: Math.max(Number(stari.svaVremenaPojmovi) || 0, Number(novi.svaVremenaPojmovi) || 0)
    };
}

function spojiListuPoPlayerId(stara = [], nova = []) {
    const mapa = new Map();
    const dodaj = stavka => {
        if (!stavka || typeof stavka !== "object") return;
        const playerId = stavka.playerId || stavka.id;
        if (!playerId) return;
        const pre = mapa.get(playerId);
        if (+pre?.poslatoAt > +(stavka.poslatoAt || 0)) return;
        mapa.set(playerId, { ...pre, ...(stavka.toObject?.() || stavka), playerId });
    };

    if (Array.isArray(stara)) stara.forEach(dodaj);
    if (Array.isArray(nova)) nova.forEach(dodaj);
    return Array.from(mapa.values());
}

function spojiPrijatelje(postojeci, dolazni) {
    const stari = objektIliPrazan(postojeci);
    const novi = objektIliPrazan(dolazni);
    return {
        lista: spojiListuPoPlayerId(stari.lista, novi.lista),
        zahtevi: spojiListuPoPlayerId(stari.zahtevi, novi.zahtevi)
    };
}

function spojiJedinstveneVrednosti(...liste) {
    return [...new Set(liste.flatMap(lista => Array.isArray(lista) ? lista : []).filter(Boolean))];
}

function spojiPoeneTopListe(ciljniIgrac, lokalniIgrac, period) {
    const poeniZaPeriod = (igrac, poljePerioda, poljePoena, aktivniPeriod) => (
        igrac[poljePerioda] === aktivniPeriod ? Number(igrac[poljePoena]) || 0 : 0
    );

    ciljniIgrac.nedeljniPoeni =
        poeniZaPeriod(ciljniIgrac, 'topListaNedeljniPeriod', 'nedeljniPoeni', period.nedeljni)
        + poeniZaPeriod(lokalniIgrac, 'topListaNedeljniPeriod', 'nedeljniPoeni', period.nedeljni);
    ciljniIgrac.topListaNedeljniPeriod = period.nedeljni;
    ciljniIgrac.mesecniPoeni =
        poeniZaPeriod(ciljniIgrac, 'topListaMesecniPeriod', 'mesecniPoeni', period.mesecni)
        + poeniZaPeriod(lokalniIgrac, 'topListaMesecniPeriod', 'mesecniPoeni', period.mesecni);
    ciljniIgrac.topListaMesecniPeriod = period.mesecni;
    ciljniIgrac.svaVremenaPoeni = (Number(ciljniIgrac.svaVremenaPoeni) || 0)
        + (Number(lokalniIgrac.svaVremenaPoeni) || 0);

    ciljniIgrac.topListaObradjeniMecevi = spojiJedinstveneVrednosti(
        ciljniIgrac.topListaObradjeniMecevi,
        lokalniIgrac.topListaObradjeniMecevi
    );
}

function spojiServerskiNapredakProfila(ciljniIgrac, lokalniIgrac, datum = new Date()) {
    if (!ciljniIgrac || !lokalniIgrac || !lokalniIgrac.playerId) return false;

    const vecSpojen = (ciljniIgrac.spojeniPlayerIds || []).includes(lokalniIgrac.playerId);
    if (vecSpojen) return false;

    const period = oznakePeriodaTopListe(datum);
    spojiPoeneTopListe(ciljniIgrac, lokalniIgrac, period);
    if (lokalniIgrac.kvizTopLista) {
        if (!ciljniIgrac.kvizTopLista) ciljniIgrac.kvizTopLista = {};
        spojiPoeneTopListe(ciljniIgrac.kvizTopLista, lokalniIgrac.kvizTopLista, period);
    }
    ciljniIgrac.onlineObradjeniMecevi = spojiJedinstveneVrednosti(
        ciljniIgrac.onlineObradjeniMecevi,
        lokalniIgrac.onlineObradjeniMecevi
    );
    ciljniIgrac.onlineObradjenePobede = spojiJedinstveneVrednosti(
        ciljniIgrac.onlineObradjenePobede,
        lokalniIgrac.onlineObradjenePobede
    );
    // Jedno pravo po meču. Iskorišćeno pravo uvek ima prednost.
    const prava = new Map();
    for (const profil of [ciljniIgrac, lokalniIgrac]) {
        for (const stavka of profil.bonusiMeceva || []) {
            const b = stavka.toObject?.() || stavka;
            const pre = prava.get(b.partijaId);
            if (!pre || (!pre.mnozilac && b.mnozilac))
                prava.set(b.partijaId, { ...b, vlasnik: b.vlasnik || profil.playerId });
        }
    }
    ciljniIgrac.bonusiMeceva = [...prava.values()];
    ciljniIgrac.kvartalniObradjeniDogadjaji = spojiJedinstveneVrednosti(
        ciljniIgrac.kvartalniObradjeniDogadjaji,
        lokalniIgrac.kvartalniObradjeniDogadjaji
    );

    ciljniIgrac.odigraniOnlineMecevi = (Number(ciljniIgrac.odigraniOnlineMecevi) || 0)
        + (Number(lokalniIgrac.odigraniOnlineMecevi) || 0);
    ciljniIgrac.onlinePobede = (Number(ciljniIgrac.onlinePobede) || 0)
        + (Number(lokalniIgrac.onlinePobede) || 0);
    ciljniIgrac.pobede = (Number(ciljniIgrac.pobede) || 0)
        + (Number(lokalniIgrac.pobede) || 0);

    ciljniIgrac.prijatelji = spojiJedinstveneVrednosti(
        ciljniIgrac.prijatelji,
        lokalniIgrac.prijatelji
    ).filter(playerId => playerId !== ciljniIgrac.playerId && playerId !== lokalniIgrac.playerId);
    ciljniIgrac.pauzeZahteva = [...(ciljniIgrac.pauzeZahteva || []), ...(lokalniIgrac.pauzeZahteva || [])];
    if (+lokalniIgrac.poslednjiZahtevAt > +(ciljniIgrac.poslednjiZahtevAt || 0))
        ciljniIgrac.poslednjiZahtevAt = lokalniIgrac.poslednjiZahtevAt;
    ciljniIgrac.zahteviPrijateljstva = spojiListuPoPlayerId(
        ciljniIgrac.zahteviPrijateljstva,
        lokalniIgrac.zahteviPrijateljstva
    ).filter(zahtev => zahtev.playerId !== ciljniIgrac.playerId && zahtev.playerId !== lokalniIgrac.playerId);
    ciljniIgrac.spojeniPlayerIds = spojiJedinstveneVrednosti(
        ciljniIgrac.spojeniPlayerIds,
        [lokalniIgrac.playerId]
    ).slice(-20);

    return true;
}

function spojiDnevni(cilj, gost) {
    const danas = datumIdBeograd();
    const stanja = [];
    for (const profil of [cilj, gost]) {
        const stanje = profil.dnevniIzazov;
        if (stanje?.datumId && stanje.datumId <= danas) stanja.push(stanje);
        const sazetak = profil.cloudNapredak?.dnevniIzazov;
        if (sazetak?.odigrano && sazetak.datumId && sazetak.datumId <= danas) {
            const kopija = { cloudNapredak: profil.cloudNapredak };
            prenesiCloudDnevniAkoTreba(kopija, sazetak.datumId, sazetak.datum, sazetak.zadaci || []);
            stanja.push(kopija.dnevniIzazov);
        }
    }
    // Za isti dan završen pokušaj ima prednost. Zadrži i već isplaćen 2×.
    stanja.sort((a,b) => b.datumId.localeCompare(a.datumId)
        || Number(!!b.odigrano) - Number(!!a.odigrano)
        || Number(!!b.rezultat?.x2Preuzet) - Number(!!a.rezultat?.x2Preuzet)
        || Number(b.status === 'u_toku') - Number(a.status === 'u_toku'));
    const niz = gost.dnevniNiz;
    if (niz?.poslednjiDatum && (niz.poslednjiDatum > (cilj.dnevniNiz?.poslednjiDatum || '')
        || (niz.poslednjiDatum === cilj.dnevniNiz?.poslednjiDatum && niz.brojDana > cilj.dnevniNiz.brojDana)))
        cilj.dnevniNiz = niz;
    for (const s of stanja) if (s.rezultat?.x2Preuzet) uskladiDnevniBonus(s, cilj.dnevneNagrade);
    if (stanja.length) {
        cilj.dnevniIzazov = stanja[0];
        uskladiDnevniBonus(cilj.dnevniIzazov, cilj.dnevneNagrade);
    }
    return stanja.length ? sazetakDnevnog(stanja[0]) : null;
}

function urediVeze(profil, stari, novi) {
    const zameni = id => id === stari ? novi : id;
    const pauze = new Map();
    for (const z of profil.pauzeZahteva || []) {
        const id = zameni(z.playerId);
        if (id && id !== profil.playerId && (!pauze.has(id) || +z.doAt > +pauze.get(id).doAt))
            pauze.set(id, {playerId:id, doAt:z.doAt});
    }
    profil.pauzeZahteva = [...pauze.values()];
    const prijatelji = new Set(profil.prijatelji.map(zameni));
    prijatelji.delete(profil.playerId);
    profil.prijatelji = [...prijatelji];
    const zahtevi = new Map();
    for (const zahtev of profil.zahteviPrijateljstva) {
        const id = zameni(zahtev.playerId);
        if (id && id !== profil.playerId && !prijatelji.has(id) &&
            (!zahtevi.has(id) || +zahtev.poslatoAt > +zahtevi.get(id).poslatoAt))
            zahtevi.set(id, { playerId: id, poslatoAt: zahtev.poslatoAt, zahtevId: zahtev.zahtevId });
    }
    profil.zahteviPrijateljstva = [...zahtevi.values()];
    profil.revizijaVeza = (profil.revizijaVeza || 0) + 1;
}

async function preusmeriVezeSpojenogProfila(gost, cilj, session) {
    const ostali = await Igrac.find({
        _id: { $nin: [gost._id, cilj._id] }, spojenUPlayerId: null,
        $or: [{ prijatelji: gost.playerId }, { 'zahteviPrijateljstva.playerId': gost.playerId }, { 'pauzeZahteva.playerId': gost.playerId }]
    }).session(session);
    for (const profil of ostali) {
        urediVeze(profil, gost.playerId, cilj.playerId);
        await profil.save({ session });
    }
}

function cekaIshod(id) {
    return !!id && (ishodi.ceka(id) || aktivanMec(id) ||
        [...rezervniIshodi.values()].some(z => z.ucesniciMeca.some(i => i.playerId === id)));
}

function objediniProfile(cilj, gost) {
    if (gost.soloRezervacija || cilj.soloRezervacija) throw new Error('Sačekaj potvrdu solo igre');
    if (cilj.sezonskiCiklus && gost.sezonskiCiklus && cilj.sezonskiCiklus !== gost.sezonskiCiklus)
        throw new Error('Sačekaj promenu kvartala');
    if (cilj.redPuta?.length || dnevnikPuta.ceka(cilj.playerId) || gost.redPuta?.length || dnevnikPuta.ceka(gost.playerId) || cekaIshod(gost.playerId) || cekaIshod(cilj.playerId))
        throw new Error('Sačekaj upis Puta');
    if (!spojiServerskiNapredakProfila(cilj, gost)) throw new Error('Gost je već prenet.');
    urediVeze(cilj, gost.playerId, cilj.playerId);
    for (const kljuc of [gost.profilKljuc, ...gost.povezaniProfilKljucevi])
        dodajPovezaniProfilKljuc(cilj, kljuc);
    cilj.dukati = Math.max(normalizujDukate(cilj.dukati), normalizujDukate(gost.dukati));
    const tokeni = stanjeTokenaZaDanas(cilj);
    cilj.soloKvartali = [...new Map([...(gost.soloKvartali || []), ...(cilj.soloKvartali || [])]
        .map(p => [p.id, { id: p.id, ciklus: p.ciklus }])).values()];
    cilj.soloNaplate = [...new Set([...(cilj.soloNaplate || []), ...(gost.soloNaplate || [])])];
    cilj.nagradjeneReklame = [...new Set([...(cilj.nagradjeneReklame || []), ...(gost.nagradjeneReklame || [])])];
    cilj.povratiTokena = [...new Map([...(gost.povratiTokena || []), ...(cilj.povratiTokena || [])].map(p => [p.id, p])).values()];
    cilj.datumDopuna = tokeni.datum;
    cilj.brojDopuna = Math.min(3, tokeni.dopune + stanjeTokenaZaDanas(gost, tokeni.datum).dopune);
    cilj.nagradjenePartije = spojiJedinstveneVrednosti(cilj.nagradjenePartije || [], gost.nagradjenePartije || []);
    const zarada = { ...cilj.zaradaPartija };
    for (const [dan, iznos] of Object.entries(gost.zaradaPartija || {}))
        zarada[dan] = Math.min(100, (zarada[dan] || 0) + iznos);
    cilj.zaradaPartija = zarada;
    cilj.revizijaTokena = (cilj.revizijaTokena || 0) + 1;
    cilj.tokeni = tokeni.stanje;
    cilj.tokeniDatum = tokeni.datum;
    cilj.kartice = [...new Set([...stanjePuta(cilj).kartice, ...stanjePuta(gost).kartice])];
    const prvi = { ...cilj.prveKartice };
    for (const [id, ciklus] of Object.entries(gost.prveKartice || {}))
        if (!prvi[id] || ciklus < prvi[id]) prvi[id] = ciklus;
    cilj.prveKartice = prvi;
    const istorija = punaArhiva(cilj);
    for (const [id, koraci] of Object.entries(punaArhiva(gost)))
        istorija[id] = Math.max(istorija[id] || 0, koraci);
    cilj.arhiva = istorija;
    cilj.trofejiPuta = spojiJedinstveneVrednosti(cilj.trofejiPuta, gost.trofejiPuta);
    cilj.sakrivenNaMrezi = cilj.sakrivenNaMrezi === true || gost.sakrivenNaMrezi === true;
    cilj.proslavePuta = spojiJedinstveneVrednosti(cilj.proslavePuta || [], gost.proslavePuta || []);
    const dnevnik = { ...cilj.dnevnikPuta };
    for (const [id, zapis] of Object.entries(gost.dnevnikPuta || {}))
        {
            const pre = dnevnik[id];
            const bolji = !pre || zapis.poeni > pre.poeni ? zapis : pre;
            dnevnik[id] = { ...bolji, kartice: [...new Set([...(pre?.kartice || []), ...(zapis.kartice || [])])] };
        }
    cilj.dnevnikPuta = dnevnik;
    for (const k of ['rekordGradova','sezonskiPojmovi','svaVremenaPojmovi'])
        cilj[k] = Math.max(cilj[k] || 0, gost[k] || 0);

    const evidencija = { ...cilj.dnevneNagrade };
    for (const [datum, zapis] of Object.entries(gost.dnevneNagrade || {}))
        if (!evidencija[datum] || zapis.preuzeto) evidencija[datum] = zapis;
    cilj.dnevneNagrade = evidencija;
    const dnevni = spojiDnevni(cilj, gost);
    const cloud = spojiCloudNapredak(cilj.cloudNapredak, gost.cloudNapredak);
    if (cloud.riznica) cloud.riznica.dukati = cilj.dukati;
    cloud.dnevniIzazov = dnevni;
    // Prijatelji dolaze iz ažuriranih serverskih veza, bez starih lokalnih kopija.
    delete cloud.prijatelji;
    cilj.cloudNapredak = sanitizujCloudNapredak(cloud);
    cilj.cloudRevizija = (cilj.cloudRevizija || 0) + 1;
    cilj.lokalnaMigracijaZavrsena = true;
    cilj.cloudAzuriranAt = new Date();
    gost.uredjajGosta = undefined;
    gost.profilKljuc = undefined;
    gost.povezaniProfilKljucevi = [];
    gost.spojenUPlayerId = cilj.playerId;
}

function proveriPrenos(profil) {
    if (profil.soloRezervacija) throw greskaSaKodom('SOLO_CEKA', 'Solo');
    if (profil.dnevniIzazov?.status === 'u_toku' && !profil.dnevniIzazov.odigrano &&
        Number(profil.dnevniIzazov.rokAt) > Date.now()) throw greskaSaKodom('DNEVNI_CEKA', 'Dnevni');
    if (profil.redPuta?.length || dnevnikPuta.ceka(profil.playerId) || cekaIshod(profil.playerId))
        throw greskaSaKodom('ISHOD_CEKA', 'Ishod');
}

// Pregled koristi isti obračun kao upis. Dokumenti pregleda se nikada ne snimaju.
function obracunPrenosa(cilj, gost) {
    proveriPrenos(gost);
    proveriPrenos(cilj);
    const verzije = [cilj, gost].map(p => [p.__v, p.cloudRevizija, p.revizijaTokena,
        p.sezonskiCiklus, p.nadimak, p.avatar, p.sakrivenNaMrezi, p.dukati, p.revizijaVeza, p.prijatelji,
        p.zahteviPrijateljstva.map(z => [z.playerId, z.zahtevId])]);
    objediniProfile(cilj, gost);
    const pregled = {
        dukati:cilj.dukati, tokeni:cilj.tokeni, prijatelji:cilj.prijatelji.length,
        teme:(cilj.cloudNapredak.riznica?.podaci?.teme || []).filter(t => t.kupljeno).length,
        preuzeto:(cilj.cloudNapredak.trofeji || []).filter(t => t.preuzeto).length
    };
    return { pregled, stanje:JSON.stringify([verzije, cilj.tokeniDatum, pregled]) };
}

async function izvrsiSpajanje(ponuda, proveriSesiju) {
    await osigurajAktivniKvartal();
    // Sve izmene, uključujući veze drugih igrača, uspevaju ili se zajedno poništavaju.
    let spojeni,osveziSobe;
    await mongoose.connection.transaction(async session => {
        osveziSobe=null;
        const gost = await Igrac.findById(ponuda.gost).session(session);
        const cilj = await Igrac.findById(ponuda.cilj).session(session);
        proveriSesiju();
        if (!gost || !cilj || cilj.googleUid !== ponuda.uid || cilj.spojenUPlayerId)
            throw new Error('Promenjen profil');
        if (gost.spojenUPlayerId === cilj.playerId) return;
        if (gost.spojenUPlayerId || gost.googleUid || gost.playerId === cilj.playerId)
            throw new Error('Gost više nije zaseban');
        if (obracunPrenosa(cilj, gost).stanje !== ponuda.stanje)
            throw greskaSaKodom('PROMENJEN_PREGLED', 'Promenjen profil');
        if(privatniCet) require('./chat-profili').stroze(cilj,gost);
        cilj.poslednjaGoogleOdluka = ponuda.id;
        await cilj.save({ session });
        await gost.save({ session });
        await preusmeriVezeSpojenogProfila(gost, cilj, session);
        if(privatniCet) osveziSobe=await privatniCet.profili(
            [gost.playerId,cilj.playerId],session,{gost,cilj});
        spojeni = cilj;
        if (dnevnikPuta.ceka(cilj.playerId) || dnevnikPuta.ceka(gost.playerId) || cekaIshod(gost.playerId) || cekaIshod(cilj.playerId)) throw new Error('Sačekaj upis Puta');
        proveriSesiju();
    });
    osveziSobe?.();
    if (spojeni) osveziVidljivost(spojeni);
}

function aktivnaTemaProfila(profil) {
    const teme = profil.riznica?.podaci?.teme;
    let tema = profil.podesavanja?.tema;
    if (tema == null && Array.isArray(teme)) tema = teme.find(t => t?.opremljeno === true && typeof t.id === 'string')?.id.slice(5);
    if (tema === 'pustinja') tema = 'planina';
    const stavka = artikliRiznice.teme.find(t => typeof tema === 'string' && t.id === 'tema_' + tema);
    return stavka && (!stavka.cena || (Array.isArray(teme) && teme.some(t => t?.id === stavka.id && t.kupljeno === true)))
        ? tema : 'drzava';
}

// Kod spajanja samo Google profil određuje aktivne izbore, oba daju vlasništvo.
function uskladiIzgled(profil, izbor = profil) {
    const tema = aktivnaTemaProfila(izbor);
    profil.podesavanja = { tema };
    const podaci = { ...profil.riznica?.podaci };
    for (const [kat, katalog] of Object.entries(artikliRiznice)) {
        const lista = podaci[kat], aktivni = izbor.riznica?.podaci?.[kat];
        const poseduje = (a, niz) => !a.cena || (Array.isArray(niz) && niz.some(x => x?.id === a.id && x.kupljeno === true));
        const id = kat === 'teme' ? 'tema_' + tema : katalog.find(a =>
            poseduje(a, aktivni) && Array.isArray(aktivni) && aktivni.some(x => x?.id === a.id && x.opremljeno === true)
        )?.id || katalog[0].id;
        podaci[kat] = katalog.map(a => ({ id: a.id, kupljeno: poseduje(a, lista), opremljeno: a.id === id,
            poreklo: a.cena ? porekloArtikla(lista, a.id) : 'besplatno' }));
    }
    profil.riznica = { ...profil.riznica, podaci };
}

function spojiCloudNapredak(postojeci, dolazni) {
    const stari = objektIliPrazan(postojeci);
    const novi = objektIliPrazan(dolazni);
    const spojeno = { ...stari, ...novi };

    spojeno.verzija = Math.max(Number(stari.verzija) || 1, Number(novi.verzija) || 1);
    spojeno.riznica = spojiRiznicu(stari.riznica, novi.riznica);
    uskladiIzgled(spojeno, stari);
    spojeno.trofeji = spojiTrofeje(stari.trofeji, novi.trofeji);
    spojeno.kvartal = spojiKvartal(stari.kvartal, novi.kvartal);
    spojeno.prijatelji = spojiPrijatelje(stari.prijatelji, novi.prijatelji);

    if (novi.dnevniIzazov || stari.dnevniIzazov) {
        spojeno.dnevniIzazov = novi.dnevniIzazov || stari.dnevniIzazov;
    }

    return spojeno;
}

// Saldo se nikada ne preuzima iz običnog paketa. Kupljeno/preuzeto su
// trajne potvrde iste operacije, pa ponovljen zahtev ne menja saldo dvaput.
function obracunajPromeneProfila(igrac, paket) {
    const stari = igrac.cloudNapredak || {};
    const napredak = { ...stari, verzija: 2,
        podesavanja: { tema: paket.podesavanja?.tema ?? stari.podesavanja?.tema } };
    const trofeji = spojiTrofeje(stari.trofeji, paket.trofeji);
    const riznica = spojiRiznicu(stari.riznica, paket.riznica);
    const saldo = normalizujDukate(igrac.dukati);
    let dukati = saldo;
    const operacije = Array.isArray(paket.operacije) ? paket.operacije : [];
    const kupovine = [];
    const tipovi = { teme: 'kupljene_teme', efekti: 'kupljeni_efekti', tastature: 'kupljene_tastature' };
    const broj = { kupljeni_artikli: 0, kupljene_teme: 0, kupljeni_efekti: 0, kupljene_tastature: 0 };
    function dodaj(kat) {
        broj.kupljeni_artikli++;
        broj[tipovi[kat]]++;
    }
    const podaci = {};
    for (const [kat, katalog] of Object.entries(artikliRiznice)) {
        const staraLista = stari.riznica?.podaci?.[kat];
        const novaLista = riznica.podaci?.[kat];
        podaci[kat] = katalog.map(a => {
            const zelja = Array.isArray(novaLista) && novaLista.find(x => x?.id === a.id);
            const kupljeno = a.cena === 0 || (Array.isArray(staraLista) && staraLista.some(x => x?.id === a.id && x.kupljeno === true));
            const stavka = { id: a.id, kupljeno, poreklo: porekloArtikla(staraLista, a.id),
                opremljeno: zelja ? zelja.opremljeno === true : a.opremljeno };
            if (kupljeno && a.cena > 0) dodaj(kat);
            if (!kupljeno && operacije.some(o => o?.kat === kat && o.id === a.id)) kupovine.push({ kat, stavka, cena: a.cena });
            return stavka;
        });
    }
    const zahtevi = new Set();
    for (const t of katalogTrofeja) {
        let zapis = trofeji.find(x => x.id === t.id);
        if (!zapis) trofeji.push(zapis = { id: t.id });
        // Lokalna oznaka nije zahtev za isplatu. Ranije potvrde dolaze samo iz profila.
        if (operacije.some(o => o?.kat === 'trofeji' && o.id === t.id)) zahtevi.add(t.id);
        const ranije = Array.isArray(stari.trofeji) && stari.trofeji.find(x => x.id === t.id);
        zapis.preuzeto = !!ranije?.preuzeto;
        zapis.napredak = Number(ranije?.napredak) || 0;
    }
    function nagrade() {
        let promena;
        do {
            promena = false;
            for (const t of katalogTrofeja) {
                const zapis = trofeji.find(x => x.id === t.id);
                const vrednost = t.tip === 'dukati' ? dukati : broj[t.tip];
                zapis.napredak = Math.min(t.uslov, Math.max(zapis.napredak, vrednost));
                if (!zapis.preuzeto && zahtevi.has(t.id) && zapis.napredak >= t.uslov) {
                    zapis.preuzeto = true;
                    dukati += t.nagrada;
                    promena = true;
                }
            }
        } while (promena);
    }
    nagrade();
    for (const { kat, stavka, cena } of kupovine.sort((a,b) => a.cena - b.cena)) {
        if (dukati < cena) continue;
        dukati -= cena;
        stavka.kupljeno = true;
        stavka.poreklo = 'kupovina';
        dodaj(kat);
        nagrade();
    }
    for (const lista of Object.values(podaci)) {
        for (const a of lista) if (!a.kupljeno) a.opremljeno = false;
        if (!lista.some(a => a.opremljeno) && lista.length) lista[0].opremljeno = true;
    }
    for (const op of operacije) {
        const lista = op && Object.hasOwn(podaci, op.kat) && podaci[op.kat];
        if (lista && lista.some(a => a.id === op.id && a.kupljeno)) {
            for (const a of lista) a.opremljeno = a.id === op.id;
            if (op.kat === 'teme') napredak.podesavanja.tema = op.id.slice(5);
        }
    }
    napredak.trofeji = trofeji;
    napredak.riznica = { ...riznica, dukati, podaci };
    uskladiIzgled(napredak);
    return napredak;
}

function podaciProfilaZaKlijenta(igrac) {
    osigurajIdentitetIgraca(igrac);
    return {
        playerId: igrac.playerId,
        nadimak: igrac.nadimak,
        avatar: DOZVOLJENI_AVATARI.has(igrac.avatar) ? igrac.avatar : "atlas",
        potrebniUslovi: usloviIgre.nedostaje(igrac) ? usloviIgre.verzija : null,
        profilTip: igrac.googleUid ? "google" : "lokalni",
        googlePovezan: Boolean(igrac.googleUid),

        dukati: normalizujDukate(igrac.dukati),
        tokeni: stanjeTokenaZaDanas(igrac).stanje, vremeTokena: Date.now(),
        testRiznica: dozvoliTestRiznice(), testKviz: KVIZ_TEST_BOT_OMOGUCEN,
        testReklame: reklame.simulacija, reklameDostupne: reklame.dostupne,
        sezonskiPojmovi: igrac.sezonskiPojmovi,
        svaVremenaPojmovi: igrac.svaVremenaPojmovi,
        sinhronizacija: podaciSinhronizacijeZaKlijenta(igrac)
    };
}

function dozvoliTestRiznice() {
    return pravila().riznica;
}

// Potvrđeni izbor držimo uz sesiju, bez čitanja baze u vremenski ograničenoj rundi.
function osveziEfekatProfila(igrac) {
    const lista = igrac.cloudNapredak?.riznica?.podaci?.efekti;
    const aktivni = Array.isArray(lista) ? lista.filter(a => a?.opremljeno === true) : [];
    const id = aktivni.length === 1 && aktivni[0].kupljeno === true
        ? normalizujEfekatRunde(aktivni[0].id) : 'ef_nista';
    for (const p of Object.values(onlineIgraci)) {
        if (p.playerId !== igrac.playerId || p.revizijaEfekta > (igrac.cloudRevizija || 0)) continue;
        p.revizijaEfekta = igrac.cloudRevizija || 0;
        p.aktivniEfekat = id;
    }
}

function potvrdiEfekatRunde(profil, igrac, zahtev) {
    return profil && profil.playerId === igrac.playerId && profil.aktivniEfekat === zahtev
        ? normalizujEfekatRunde(zahtev) : 'ef_nista';
}

function prijaviOnlineIgraca(socket, igrac) {
    if (socket.odjavljen || socket.disconnected || nedavnoObrisani.has(igrac.playerId) || privatnost.brisanje.has(igrac.playerId)) return;
    osigurajIdentitetIgraca(igrac);
    if (onlineIgraci[socket.id]) {
        kvizPozivi.prekini(socket);
        cekaonice.prekini(onlineIgraci[socket.id]);
        const zahtev = kvizPretrage.get(socket.id);
        if (zahtev) {
            ukloniIzKvizReda(socket.id);
            socket.emit('kviz:mecOdbijen', { pretragaId: zahtev.id, poruka: 'Profil je osvežen. Pokreni novu pretragu.' });
        }
    }
    onlineIgraci[socket.id] = {
        id: socket.id,
        playerId: igrac.playerId,
        ime: igrac.nadimak,
        cekaUslove:usloviIgre.nedostaje(igrac),
        sakrivenNaMrezi:!!igrac.sakrivenNaMrezi,
        avatar: DOZVOLJENI_AVATARI.has(igrac.avatar) ? igrac.avatar : "atlas",
        bazaId: igrac._id
    };
    onlineIgraci[socket.id].citaChat = chatPristupJeDozvoljen(chatStatusZaIgraca(igrac, Date.now(), socket.id));
    osveziEfekatProfila(igrac);
    io.emit('azurirajBrojOnline', brojJedinstvenihOnlineIgraca());
    socket.emit('podaciProfila', podaciProfilaZaKlijenta(igrac));
    if(privatniCet && !onlineIgraci[socket.id].cekaUslove)
        socket.emit('chatStatusAzuriran',chatStatusZaIgraca(igrac,Date.now(),socket.id));
    const dokaz = socket.dokazVeze ||= crypto.randomUUID();
    nastavciVeze.set(dokaz, { id: igrac.playerId, bazaId: igrac._id, google:Boolean(igrac.googleUid), socket });
    socket.emit('dokazVeze', dokaz);
    onlineIgraci[socket.id].cekaPrenos = !!aktivanMec(igrac.playerId);
    povratak.vrati(socket);
    if (igrac.povratMeca) socket.emit('povratMeca', { id: igrac.povratMeca, playerId: igrac.playerId });
    osveziPrijateljeZaSocket(socket.id).catch(error => {
        console.error('Greška pri početnom učitavanju prijatelja');
    });
    osveziKvartalnePodatkeZaSocket(socket.id).catch(error => {
        console.error('Greška pri početnom učitavanju kvartalnih podataka');
    });
}

async function ucitajPrijavljenogIgraca(socket) {
    const prijavljeniIgrac = onlineIgraci[socket.id];
    if (!prijavljeniIgrac) return null;
    return Igrac.findById(prijavljeniIgrac.bazaId);
}

function normalizujChatTekst(vrednost) {
    if (typeof vrednost !== "string") return "";
    // Ne obrađujemo arbitrarnu količinu teksta koju bi napadač poslao mimo UI ograničenja.
    if (vrednost.length > 720) return vrednost.slice(0, 181);
    return vrednost
        .normalize("NFKC")
        .replace(/[\u0000-\u001F\u007F]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function chatPravilaSuPrihvacenaZaSocket(igrac, socketId = null) {
    const trajnoPrihvacena = Boolean(privatniCet ?
        igrac?.privatniCetPravilaAt && igrac.privatniCetPravilaVerzija===PRIVATNA_PRAVILA :
        igrac?.chatPravilaPrihvacenaAt);
    if (!CHAT_TEST_UVEK_TRAZI_PRAVILA) return trajnoPrihvacena;
    return Boolean(socketId && igrac && chatPravilaPrihvacenaUTestSesiji.get(socketId) === igrac.playerId);
}

function chatStatusZaIgraca(igrac, sada = Date.now(), socketId = null) {
    const umutanDo = igrac && igrac.chatUmutkanDo
        ? new Date(igrac.chatUmutkanDo).getTime()
        : 0;
    const banovan = Boolean(igrac && igrac.chatBanovanAt);
    const umutan = !banovan && Number.isFinite(umutanDo) && umutanDo > sada;

    return {
        playerId: igrac.playerId, sada,
        ...(privatniCet ? {privatneSobe:true,verzijaPravila:PRIVATNA_PRAVILA} : {}),
        pravilaPrihvacena: chatPravilaSuPrihvacenaZaSocket(igrac, socketId),
        banovan,
        umutan,
        umutanDo: umutan ? new Date(umutanDo).toISOString() : null,
        poruka: banovan
            ? "Pristup četu ti je trajno onemogućen."
            : (umutan ? "Slanje poruka je privremeno onemogućeno." : ""),
        moderator: Boolean(igrac && CHAT_MODERATOR_PLAYER_IDS.has(igrac.playerId))
    };
}

function posaljiCitaocima(dogadjaj, podaci) {
    if(privatniCet) return;
    const primaoci = [];
    for (const veza of Object.values(onlineIgraci)) if (veza.citaChat) primaoci.push(veza.id);
    if (primaoci.length) io.to(primaoci).emit(dogadjaj, podaci);
}

function posaljiChatStatusIgracu(igrac) {
    if (!igrac || !igrac.playerId) return;
    Object.values(onlineIgraci).forEach(onlineIgrac => {
        if (onlineIgrac.playerId === igrac.playerId) {
            const status = chatStatusZaIgraca(igrac, Date.now(), onlineIgrac.id);
            onlineIgrac.citaChat = chatPristupJeDozvoljen(status);
            io.to(onlineIgrac.id).emit('chatStatusAzuriran', status);
        }
    });
}

function proveriOgranicenjeChata(playerId, tekst, sada = Date.now()) {
    const stanje = chatOgranicenjaPoIgracu.get(playerId) || {
        vremena: [],
        poslednjeVreme: 0,
        poslednjiTekst: ""
    };
    stanje.vremena = stanje.vremena.filter(vreme => vreme > sada - 60 * 1000);

    if (sada - stanje.poslednjeVreme < CHAT_MIN_RAZMAK_MS) {
        return {
            dozvoljeno: false,
            kod: "CHAT_PREBRZO",
            poruka: "Sačekaj trenutak pre sledeće poruke."
        };
    }
    if (stanje.vremena.length >= CHAT_MAX_PORUKA_U_MINUTU) {
        return {
            dozvoljeno: false,
            kod: "CHAT_OGRANICENJE",
            poruka: "Dostignut je limit od 8 poruka u minutu."
        };
    }
    if (
        stanje.poslednjiTekst === ChatFilter.kljucPoruke(tekst)
        && sada - stanje.poslednjeVreme < 30 * 1000
    ) {
        return {
            dozvoljeno: false,
            kod: "CHAT_DUPLIKAT",
            poruka: "Istu poruku ne možeš poslati više puta zaredom."
        };
    }

    stanje.vremena.push(sada);
    stanje.poslednjeVreme = sada;
    stanje.poslednjiTekst = ChatFilter.kljucPoruke(tekst);
    chatOgranicenjaPoIgracu.set(playerId, stanje);
    return { dozvoljeno: true };
}

function proveriChatSadrzaj(tekst) {
    if (ChatFilter.sadrziLink(tekst)) {
        return { dozvoljeno: false, kod: "CHAT_LINK_NIJE_DOZVOLJEN", poruka: "Deljenje linkova nije dozvoljeno u globalnom četu." };
    }
    const filtriranaPoruka = ChatFilter.maskirajNeprimerenTekst(tekst, CHAT_BLOKIRANI_IZRAZI);
    return { dozvoljeno: true, ...filtriranaPoruka };
}

function normalizujRazlogPrijave(vrednost) {
    return ['uvrede', 'mrznja', 'spam', 'drugo'].includes(vrednost)
        ? vrednost
        : 'drugo';
}

function porukaChataJeValidna(tekst) {
    return tekst.length >= 1 && tekst.length <= 180;
}

function chatPristupJeDozvoljen(status) {
    return status.pravilaPrihvacena && !status.banovan;
}

function chatGreskaZaStatus(status, pisanje = true) {
    if (!status.pravilaPrihvacena) {
        return { kod: "CHAT_PRAVILA_NISU_PRIHVACENA", poruka: "Prvo prihvati pravila globalnog četa." };
    }
    if (status.banovan) return { kod: "CHAT_BANOVAN", poruka: status.poruka };
    if (pisanje && status.umutan) return { kod: "CHAT_UMUTKAN", poruka: status.poruka, umutanDo: status.umutanDo };
    return null;
}

function jeChatModerator(igrac) {
    return Boolean(igrac && CHAT_MODERATOR_PLAYER_IDS.has(igrac.playerId));
}

async function ucitajChatIgracaIliOdgovori(socket, callback) {
    try {
        const profil = onlineIgraci[socket.id];
        const igrac = await ucitajPrijavljenogIgraca(socket);
        if (igrac && profil === onlineIgraci[socket.id] && profil?.playerId === igrac.playerId) return igrac;
        callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN", poruka: "Prvo sačekaj prijavu svog profila." });
    } catch (error) {
        console.error('Greška pri proveri chat profila');
        callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Globalni čet trenutno nije dostupan." });
    }
    return null;
}

function pronadjiOnlineIgracaPoPlayerId(playerId) {
    return Object.values(onlineIgraci).find(igrac => igrac.playerId === playerId);
}

function izracunajOnlineUspeh(profil = {}) {
    const odigraniMecevi = Math.max(0, Number(profil.odigraniOnlineMecevi) || 0);
    const pobede = Math.max(0, Number(profil.onlinePobede) || 0);
    const procenat = odigraniMecevi > 0
        ? Math.min(100, Math.round((pobede / odigraniMecevi) * 100))
        : 0;
    return {
        indeks: `${procenat}%`
    };
}

// Pri prihvatanju poziva njegov sopstveni rezervisani slot nije prepreka.
function zauzetProfil(id, rezim = '', presek = null) {
    const igra = presek ? presek.has(id) :
        kvizRedCekanja.some(x => onlineIgraci[x]?.playerId === id) ||
        [sobe,kvizSobe].some(grupa => Object.values(grupa).some(s =>
            s.status !== 'zavrsena' && s.igraci.some(i => i.playerId === id)));
    // Dok se proveravaju ukršteni pozivi, prvi potvrđeni poziv otkazuje drugo slanje.
    return igra || (!rezim && slanja.has(id)) || (rezim !== 'klasika' && cekaonice.zauzima(id)) ||
        kvizPozivi.obicanDuel.has(id) || (rezim !== 'kviz' && kvizPozivi.ima(id));
}

// Spremnost se odnosi samo na prijem novog poziva. Ne odlučuje o početku meča.
const spremnostVeze = new WeakMap();
const pratiociStatusa = new Set();
function aktivnaVeza(p) {
    return onlineIgraci[p.id] === p && io.sockets.sockets.get(p.id)?.connected;
}
function prioritetVeze(p, sada) {
    if (p.cekaUslove || !aktivnaVeza(p)) return -1;
    const stanje = spremnostVeze.get(p);
    // Stare verzije nemaju signal spremnosti. Prednost ima potvrđen uređaj.
    if (!stanje) return 0;
    return stanje.moze && sada - stanje.vreme < 45000 ? stanje.vreme : -1;
}
function vezaZaPoziv(id) {
    const sada = Date.now();
    let najbolja, skor = -1;
    for (const p of Object.values(onlineIgraci)) {
        if (p.playerId !== id) continue;
        const ocena = prioritetVeze(p,sada);
        if (ocena > skor) { najbolja = p; skor = ocena; }
    }
    return najbolja;
}
function pregledPrisustva() {
    const sada = Date.now(), prisutni = new Set(), spremni = new Set();
    for (const p of Object.values(onlineIgraci)) {
        if (!aktivnaVeza(p)) continue;
        prisutni.add(p.playerId);
        if (prioritetVeze(p,sada) >= 0) spremni.add(p.playerId);
    }
    const uIgri = new Set(kvizRedCekanja.map(x => onlineIgraci[x]?.playerId));
    for (const s of [...Object.values(sobe), ...Object.values(kvizSobe)]) {
        if (s.status !== 'zavrsena') for (const i of s.igraci) uIgri.add(i.playerId);
    }
    return id => {
        const online = prisutni.has(id);
        const zauzet = online && (!spremni.has(id) || zauzetProfil(id, '', uIgri));
        return { online, zauzet, status: !online ? 'offline' : zauzet ? 'zauzet' : 'online' };
    };
}

// Samo obostrani prijatelji iz poslednjeg potvrđenog odgovora. Bez čitanja baze po taktu.
function pratiStatuse(ja, redovi) {
    sesijaListe(ja).statusi = new Map(redovi.map(p => [p.playerId, p.status ||
        (!p.online ? 'offline' : p.zauzet ? 'zauzet' : 'online')]));
}
function proveriStatuse() {
    let presek;
    for (const p of pratiociStatusa) {
        if (!aktivnaVeza(p) || Date.now() - spremnostVeze.get(p).vreme >= 45000) {
            pratiociStatusa.delete(p);
            continue;
        }
        const sesija=sesijaListe(p);
        const statusi = spremnostVeze.get(p).pratiCet ? sesija.statusiSobe : sesija.statusi;
        if (!statusi?.size) continue;
        presek ||= pregledPrisustva();
        for (const [id,status] of statusi) {
            if (presek(id).status === status) continue;
            statusi.clear();
            io.to(p.id).emit('promenaDostupnosti');
            break;
        }
    }
}

// Oznake su vezane za posmatračevu prijavu, bez trajne tabele svih parova.
const sesijeListe = new WeakMap();
function sesijaListe(ja) {
    let sesija = sesijeListe.get(ja);
    if (!sesija) {
        const kljuc = crypto.randomBytes(32);
        sesija = {
            oznaka: id => crypto.createHmac('sha256',kljuc).update(id).digest('base64url').slice(0,22),
            izbor: new Map(), veze: new Map()
        };
        sesijeListe.set(ja,sesija);
    }
    return sesija;
}
function javniProfili(ja) {
    return jedinstveniOnlineIgraci(ja.playerId).filter(p => !p.sakrivenNaMrezi);
}
function osnovniPrikaz(p) {
    return { ime:p.nadimak ?? p.ime, avatar:DOZVOLJENI_AVATARI.has(p.avatar) ? p.avatar : 'atlas' };
}

async function podaciPrijateljaZaKlijenta(igrac, ja) {
    const sada = Date.now(), id = igrac.playerId;
    const ids = [...new Set((igrac.prijatelji || []).filter(p => p && p !== id))];
    const ulaz = Veze.vazeci(igrac,sada);
    const profili = await Igrac.find({ spojenUPlayerId: null, $or: [
        {playerId:{$in:[...ids,...ulaz.map(z => z.playerId)]}}, odnosi.poslati(id,sada)
    ] }).select('playerId nadimak avatar prijatelji zahteviPrijateljstva svaVremenaPoeni svaVremenaPojmovi odigraniOnlineMecevi onlinePobede').lean();
    const mapa = new Map(profili.map(p => [p.playerId,p]));
    const prisustvo = pregledPrisustva();
    const sesija = sesijaListe(ja);
    const veze = new Map();
    const opis = p => {
        const oznaka = sesija.oznaka(p.playerId);
        veze.set(oznaka,p.playerId);
        return { oznaka, ...osnovniPrikaz(p) };
    };
    const prijatelji = ids.map(i => mapa.get(i)).filter(Boolean).map(p => {
        const obostrano = (p.prijatelji || []).includes(id);
        const osnovno = { ...opis(p), obostrano };
        if (!obostrano) return osnovno;
        const {online,zauzet} = prisustvo(p.playerId);
        return { ...osnovno, playerId:p.playerId, online,zauzet, ...izracunajOnlineUspeh(p),
            poeni:p.svaVremenaPoeni || 0, pojmovi:p.svaVremenaPojmovi || 0 };
    });
    const zahtev = (p,z) => {
        const zahtevId = z.zahtevId || sesija.oznaka(Veze.identitet(z));
        if (!z.zahtevId) veze.set(zahtevId,Veze.identitet(z));
        return { ...opis(p), zahtevId, rok:+new Date(z.poslatoAt)+30*86400000 };
    };
    const zahtevi = ulaz.filter(z => mapa.has(z.playerId)).map(z => zahtev(mapa.get(z.playerId),z));
    const poslati = [];
    for (const p of profili) {
        const z = Veze.vazeci(p,sada).find(z => z.playerId === id);
        if (z) poslati.push(zahtev(p,z));
    }
    sesija.veze = veze;
    pratiStatuse(ja, prijatelji.filter(p => p.obostrano));
    return { playerId:id, prijatelji, zahtevi, poslati, ...(privatniCet ? {privatneSobe:true} : {}) };
}

const osvezavanjaVeza = new WeakMap();
// Citanja dele posao. Server nakon izmene odnosa trazi nov presek pre slanja.
async function osveziPrijateljeZaSocket(socketId, samoCitanje = false) {
    const p = onlineIgraci[socketId];
    if (!p) return;
    const aktivno = osvezavanjaVeza.get(p);
    if (aktivno) {
        if (!samoCitanje) aktivno.ponovi = true;
        return aktivno.posao;
    }
    const red = {};
    osvezavanjaVeza.set(p, red);
    red.posao = (async () => {
        try {
            do {
                red.ponovi = false;
                try {
                    const igrac = await Igrac.findOne({_id:p.bazaId,playerId:p.playerId,spojenUPlayerId:null})
                        .select('playerId prijatelji zahteviPrijateljstva').lean();
                    if (!igrac || onlineIgraci[socketId] !== p || red.ponovi) continue;
                    const paket = await podaciPrijateljaZaKlijenta(igrac,p);
                    if (onlineIgraci[socketId] === p && !red.ponovi)
                        io.to(socketId).emit('sinhronizacijaPrijatelja', { ...paket, socketId });
                } catch (err) {
                    if (!red.ponovi) throw err;
                }
            } while (red.ponovi && onlineIgraci[socketId] === p);
        } finally { osvezavanjaVeza.delete(p); }
    })();
    return red.posao;
}

const KVARTALNI_LIGA_KLJUC = process.env.KVARTALNI_LIGA_KLJUC || "glavna";
const KVARTALNI_TEST_PROFIL_PREFIX = testKvartala() ? process.env.KVARTALNI_TEST_PROFIL_PREFIX || "" : "";
const RANG_SR = { locale: 'sr_Latn', strength: 3 };
const redosledRanga = polje => ({ [polje]: -1, nadimakNormalizovan: 1, _id: 1 });
const KVARTALNI_NIVOI = [
    { min: 0, max: 999 },
    { min: 1000, max: 2499 },
    { min: 2500, max: 4999 },
    { min: 5000, max: 7499 },
    { min: 7500, max: 9499 },
    { min: 9500, max: Number.MAX_SAFE_INTEGER }
];

function kvartalniOpsegIgraca() {
    if (!KVARTALNI_TEST_PROFIL_PREFIX) return { spojenUPlayerId: null };
    const bezbedanPrefiks = KVARTALNI_TEST_PROFIL_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return {
        spojenUPlayerId: null,
        profilKljuc: { $regex: `^${bezbedanPrefiks}` }
    };
}

// Redosled je isti kao za medalje. Zapis ostaje isti i ako igrač promeni ime.
async function zakljucajDnevnik(ciklus, session) {
    if (!Ekspedicije.arhiva(oznakaKvartala()).includes(ciklus)) return;
    const igraci = Igrac.find({
        ...kvartalniOpsegIgraca(), sezonskiCiklus: ciklus, sezonskiPojmovi: { $gt: 0 }
    }).session(session).collation(RANG_SR).sort(redosledRanga('sezonskiPojmovi'))
        .select('nadimak avatar sezonskiPojmovi arhiva rekordGradova prveKartice').lean().cursor();
    let pozicija = 0;
    const upisi = [];
    for await (const igrac of igraci) {
        const poeni = igrac.sezonskiPojmovi;
        const ranije = Ekspedicije.prethodneKartice({ arhiva: igrac.arhiva, rekordGradova: igrac.rekordGradova });
        const kartice = [...Ekspedicije.ruta(ciklus).pragovi]
            .filter(([id, prag]) => prag <= poeni && (igrac.prveKartice?.[id]
                ? igrac.prveKartice[id] === ciklus : !ranije.has(id)))
            .map(([id]) => id);
        const zapis = { poeni, pozicija: ++pozicija, kartice, ime: igrac.nadimak, avatar: igrac.avatar };
        upisi.push({ updateOne: {
            filter: { _id: igrac._id, sezonskiCiklus: ciklus, ['dnevnikPuta.' + ciklus]: { $exists: false } },
            update: { $set: { ['dnevnikPuta.' + ciklus]: zapis },
                ...(poeni >= Ekspedicije.cilj ? { $addToSet: { trofejiPuta: ciklus } } : {}) }
        } });
        if (upisi.length === 500) await Igrac.bulkWrite(upisi.splice(0), { session });
    }
    if (upisi.length) await Igrac.bulkWrite(upisi, { session });
}

let prelazKvartala;
async function osigurajAktivniKvartal() {
    if (!prelazKvartala) prelazKvartala = proveriAktivniKvartal().finally(() => { prelazKvartala = null; });
    const potvrda = await prelazKvartala;
    return potvrda < oznakaKvartala() ? osigurajAktivniKvartal() : potvrda;
}

let promenaKvartalaUToku = false;
async function proveriPromenuKvartala() {
    if (promenaKvartalaUToku || mongoose.connection.readyState !== 1 || proveriPromenuKvartala.poslednji === oznakaKvartala()) return;
    promenaKvartalaUToku = true;
    try {
        const ciklus = await osigurajAktivniKvartal();
        for (const id of Object.keys(onlineIgraci)) await osveziKvartalnePodatkeZaSocket(id, ciklus);
        proveriPromenuKvartala.poslednji = ciklus;
    } catch { console.warn('Promena kvartala čeka ponovni upis.'); }
    finally { promenaKvartalaUToku = false; }
}

async function proveriAktivniKvartal() {
    const trenutniCiklus = oznakaKvartala();
    let stanje = await LigaStanje.findOne({ kljuc: KVARTALNI_LIGA_KLJUC });

    if (!stanje) {
        try {
            stanje = await LigaStanje.create({
                kljuc: KVARTALNI_LIGA_KLJUC,
                aktivniCiklus: trenutniCiklus
            });
        } catch (error) {
            if (!error || error.code !== 11000) throw error;
            stanje = await LigaStanje.findOne({ kljuc: KVARTALNI_LIGA_KLJUC });
        }
    }

    if (!/^\d{4}-Q[1-4]$/.test(stanje.aktivniCiklus)) throw Error('Neispravan aktivni kvartal');
    if (stanje.aktivniCiklus > trenutniCiklus) return stanje.aktivniCiklus;
    if (stanje.aktivniCiklus < trenutniCiklus) {
        const prethodni = stanje.aktivniCiklus;
        const uslov = { _id: stanje._id, aktivniCiklus: prethodni };
        // Namera preživljava prekid. Prvi upis u transakciji zaključava istu ligu.
        await LigaStanje.updateOne({ ...uslov, prelazNa: null },
            { $set: { prelazNa: trenutniCiklus, fazaPrelaza: 'priprema' } });
        await mongoose.connection.transaction(async session => {
            const preuzeto = await LigaStanje.updateOne({ ...uslov, prelazNa: { $lte: trenutniCiklus } },
                { $set: { fazaPrelaza: 'arhiviranje' } }, { session });
            if (!preuzeto.matchedCount) return;
            await arhivirajKvartal(prethodni, trenutniCiklus, session);
            const kraj = await LigaStanje.updateOne(uslov, { $set: {
                aktivniCiklus: trenutniCiklus, fazaPrelaza: 'zavrseno' }, $unset: { prelazNa: 1 } }, { session });
            if (!kraj.matchedCount) throw Error('Promena lige tokom arhiviranja');
        }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
        const posle = await LigaStanje.findOne({ kljuc: KVARTALNI_LIGA_KLJUC });
        if (!posle || posle.aktivniCiklus < trenutniCiklus) throw Error('Prelaz kvartala čeka potvrdu');
        if (posle.aktivniCiklus > trenutniCiklus) return posle.aktivniCiklus;
    }
    await Igrac.updateMany({
        ...kvartalniOpsegIgraca(),
        $or: [{ sezonskiCiklus: { $exists: false } }, { sezonskiCiklus: null }, { sezonskiCiklus: "" }]
    }, { $set: { sezonskiCiklus: trenutniCiklus } });
    return trenutniCiklus;
}

async function arhivirajKvartal(prethodniCiklus, trenutniCiklus, session) {
        await zakljucajDnevnik(prethodniCiklus, session);
        const najbolji = await Igrac.find({
            ...kvartalniOpsegIgraca(),
            sezonskiCiklus: prethodniCiklus,
            sezonskiPojmovi: { $gt: 0 }
        })
            .collation(RANG_SR).sort(redosledRanga('sezonskiPojmovi'))
            .limit(3)
            .session(session).select('playerId nadimak avatar sezonskiPojmovi')
            .lean();

        await KvartalniCiklus.findOneAndUpdate(
            { ciklus: prethodniCiklus },
            {
                $setOnInsert: {
                    ciklus: prethodniCiklus,
                    ligaKljuc: KVARTALNI_LIGA_KLJUC,
                    naziv: nazivKvartala(prethodniCiklus),
                    zavrsenAt: new Date(),
                    topTri: najbolji.map((igrac, indeks) => ({
                        playerId: igrac.playerId,
                        ime: igrac.nadimak,
                        avatar: DOZVOLJENI_AVATARI.has(igrac.avatar) ? igrac.avatar : "atlas",
                        pojmovi: igrac.sezonskiPojmovi || 0,
                        pozicija: indeks + 1
                    }))
                }
            },
            { upsert: true, returnDocument: 'after', session }
        );

        await Igrac.updateMany(
            {
                ...kvartalniOpsegIgraca(),
                sezonskiCiklus: prethodniCiklus
            },
            [{
                $set: {
                    kartice: { $setUnion: [
                        { $ifNull: ['$kartice', []] },
                        { $map: {
                            input: { $filter: {
                                input: [...Ekspedicije.ruta(prethodniCiklus).pragovi].map(([id, prag]) => ({ id, prag })),
                                as: 'stanica',
                                cond: { $lte: ['$$stanica.prag', { $ifNull: ['$sezonskiPojmovi', 0] }] }
                            } },
                            as: 'stanica', in: '$$stanica.id'
                        } }
                    ] },
                    arhiva: { $mergeObjects: [
                        { $ifNull: ['$arhiva', {}] },
                        { [prethodniCiklus]: { $ifNull: ['$sezonskiPojmovi', 0] } }
                    ] },
                    sezonskiPojmovi: 0,
                    sezonskiCiklus: trenutniCiklus
                }
            }],
            { updatePipeline: true, session }
        );
}

function igracZaKvartalnuListu(igrac, polje) {
    return {
        playerId: igrac.playerId,
        ime: igrac.nadimak,
        avatar: DOZVOLJENI_AVATARI.has(igrac.avatar) ? igrac.avatar : "atlas",
        pojmovi: igrac[polje] || 0
    };
}

// Filtriranje, spajanje istorije i obračun mesta prethode javnom prikazu.
function javniRedRanga({playerId, ...red}, mojId) {
    return playerId && playerId === mojId ? { ...red, playerId } : red;
}

async function napraviKvartalneListe(mojId) {
    const ciklus = await osigurajAktivniKvartal();

    const sezona = await Promise.all(KVARTALNI_NIVOI.map(async nivo => {
        const igraci = await Igrac.find({
            ...kvartalniOpsegIgraca(),
            sezonskiCiklus: ciklus,
            sezonskiPojmovi: { $gte: Math.max(1, nivo.min), $lte: nivo.max }
        })
            .collation(RANG_SR).sort(redosledRanga('sezonskiPojmovi'))
            .select('playerId nadimak avatar sezonskiPojmovi')
            .lean();
        return igraci.map(igrac => javniRedRanga(igracZaKvartalnuListu(igrac, 'sezonskiPojmovi'),mojId));
    }));

    const svaVremenaIgraci = await Igrac.find({
        ...kvartalniOpsegIgraca(),
        svaVremenaPojmovi: { $gt: 0 }
    })
        .collation(RANG_SR).sort(redosledRanga('svaVremenaPojmovi'))
        .limit(100)
        .select('playerId nadimak avatar svaVremenaPojmovi')
        .lean();

    const {medalje,sampioni} = await istorijaRanga();
    const prikaz = i => javniRedRanga(i,mojId);
    return { ciklus, sezona, svaVremena: svaVremenaIgraci.map(i => prikaz(igracZaKvartalnuListu(i,'svaVremenaPojmovi'))),
        medalje:medalje.map(prikaz), sampioni:sampioni.map(prikaz) };
}

async function istorijaRanga() {
    const istorijaFilter = KVARTALNI_LIGA_KLJUC === "glavna"
        ? {
            $or: [
                { ligaKljuc: KVARTALNI_LIGA_KLJUC },
                { ligaKljuc: { $exists: false } }
            ]
        }
        : { ligaKljuc: KVARTALNI_LIGA_KLJUC };
    const zavrseniCiklusi = await KvartalniCiklus.find(istorijaFilter)
        .sort({ zavrsenAt: -1 })
        .lean();
    // Ne menjamo istorijski podijum. Za zbir pratimo i ranije spajane goste.
    const profiliPoId = new Map();
    let ids = [...new Set(zavrseniCiklusi.flatMap(c => (c.topTri || []).map(i => i.playerId).filter(Boolean)))];
    while (ids.length) {
        const redovi = await Igrac.find({ playerId: { $in: ids } }).select('playerId nadimak avatar spojenUPlayerId').lean();
        for (const p of redovi) profiliPoId.set(p.playerId, p);
        ids = [...new Set(redovi.map(p => p.spojenUPlayerId).filter(id => id && !profiliPoId.has(id)))];
    }
    function vlasnik(id) {
        const poseceni = new Set();
        let p = profiliPoId.get(id);
        while (p?.spojenUPlayerId && !poseceni.has(p.playerId)) {
            poseceni.add(p.playerId);
            p = profiliPoId.get(p.spojenUPlayerId);
        }
        return p && !p.spojenUPlayerId ? p.playerId : id;
    }
    const medaljePoIgracu = new Map();

    zavrseniCiklusi.forEach(zavrseniCiklus => {
        (zavrseniCiklus.topTri || []).forEach(osvajac => {
            if (!osvajac.playerId) return;
            const playerId = vlasnik(osvajac.playerId);
            const postojeci = medaljePoIgracu.get(playerId) || {
                playerId,
                ime: osvajac.ime,
                avatar: osvajac.avatar || "atlas",
                zlato: 0,
                srebro: 0,
                bronza: 0
            };
            if (osvajac.pozicija === 1) postojeci.zlato++;
            else if (osvajac.pozicija === 2) postojeci.srebro++;
            else if (osvajac.pozicija === 3) postojeci.bronza++;
            medaljePoIgracu.set(playerId, postojeci);
        });
    });

    const medalje = [...medaljePoIgracu.values()];
    medalje.forEach(igrac => {
        const profil = profiliPoId.get(igrac.playerId);
        if (profil) {
            igrac.ime = profil.nadimak;
            igrac.avatar = profil.avatar || "atlas";
        }
    });
    medalje.sort((a, b) => {
        const ukupnoA = a.zlato + a.srebro + a.bronza;
        const ukupnoB = b.zlato + b.srebro + b.bronza;
        return ukupnoB - ukupnoA
            || b.zlato - a.zlato
            || b.srebro - a.srebro
            || normalizujNadimak(a.ime).localeCompare(normalizujNadimak(b.ime), 'sr-Latn')
            || a.playerId.localeCompare(b.playerId);
    });

    const sampioni = zavrseniCiklusi
        .map(zavrseniCiklus => {
            const sampion = (zavrseniCiklus.topTri || []).find(igrac => igrac.pozicija === 1);
            if (!sampion) return null;
            const profil = profiliPoId.get(vlasnik(sampion.playerId));
            return {
                playerId: vlasnik(sampion.playerId),
                ime: profil ? profil.nadimak : sampion.ime,
                avatar: profil ? (profil.avatar || "atlas") : (sampion.avatar || "atlas"),
                ciklus: zavrseniCiklus.naziv,
                poeni: sampion.pojmovi || 0
            };
        })
        .filter(Boolean);

    return { medalje, sampioni };
}

async function prijateljiNaPutu(bazaId, arhiva) {
    const ciklus = await osigurajAktivniKvartal();
    if (arhiva && !Ekspedicije.arhiva(ciklus).includes(arhiva)) return [];
    const ja = await Igrac.findById(bazaId).select('playerId prijatelji').lean();
    if (!ja?.playerId || !ja.prijatelji?.length) return [];
    const prijatelji = await Igrac.find({
        ...kvartalniOpsegIgraca(),
        playerId: { $in: ja.prijatelji, $ne: ja.playerId },
        prijatelji: ja.playerId
    }).select('playerId nadimak avatar sezonskiPojmovi' + (arhiva ? ' arhiva.' + arhiva + ' dnevnikPuta.' + arhiva : '')).sort({ nadimak: 1 }).lean();
    return prijatelji.filter(p => !arhiva || p.arhiva?.[arhiva] > 0).map(p => ({
        ...igracZaKvartalnuListu(p, 'sezonskiPojmovi'),
        ...(arhiva && p.dnevnikPuta?.[arhiva] ? {
            ime: p.dnevnikPuta[arhiva].ime, avatar: p.dnevnikPuta[arhiva].avatar,
            pozicija: p.dnevnikPuta[arhiva].pozicija
        } : {}),
        pojmovi: arhiva ? punaArhiva(p)[arhiva] || 0 : p.sezonskiPojmovi || 0
    }));
}

async function osveziKvartalnePodatkeZaSocket(socketId, potvrdjenCiklus = null) {
    const onlineIgrac = onlineIgraci[socketId];
    if (!onlineIgrac) return;
    if (!potvrdjenCiklus) await osigurajAktivniKvartal();
    const igrac = await Igrac.findById(onlineIgrac.bazaId)
        .select('sezonskiCiklus sezonskiPojmovi svaVremenaPojmovi rekordGradova arhiva dnevnikPuta trofejiPuta proslavePuta kartice')
        .lean();
    if (!igrac || onlineIgraci[socketId] !== onlineIgrac) return;
    const stanje = stanjePuta(igrac);
    if (igrac.trofejiPuta?.includes(stanje.ciklus) && !igrac.proslavePuta?.includes(stanje.ciklus))
        stanje.cekaProslava = stanje.ciklus;
    if (stanje.kartice.length > (igrac.kartice?.length || 0)) {
        const ranije = Ekspedicije.prethodneKartice(igrac);
        const start = [...Ekspedicije.ruta(stanje.ciklus).pragovi].find(([, prag]) => prag === 0)?.[0];
        const novStart = start && !ranije.has(start);
        await Igrac.updateOne({ _id: igrac._id, spojenUPlayerId: null, sezonskiCiklus: stanje.ciklus,
            ...(novStart ? { kartice: { $ne: start }, ['prveKartice.' + start]: null } : {}) },
            { $addToSet: { kartice: { $each: stanje.kartice } },
                ...(novStart ? { $set: { ['prveKartice.' + start]: stanje.ciklus } } : {}) });
    }
    if (onlineIgraci[socketId] === onlineIgrac) io.to(socketId).emit('osveziMojeKvartalnePodatke', stanje);
}

// Pomoćne funkcije za igru
const TRAJANJE_RUNDE_MS = 120000;
const PRIPREMA_PRVE_RUNDE_MS = 6200;
const PRIPREMA_SLEDECE_RUNDE_MS = 4000;
const MREZNA_REZERVA_NAKON_RUNDE_MS = 2500;
const TRAJANJE_PRELAZA_DO_PREGLEDA_MS = 6000;
const TRAJANJE_PREGLEDA_RUNDE_MS = 10000;

const MAKSIMALNO_POENA_PO_MECU = 690;

function lokalniDeloviDatuma(datum = new Date()) {
    const delovi = new Intl.DateTimeFormat('en-CA', {
        timeZone: VREMENSKA_ZONA_IGRE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(datum);
    const procitaj = tip => Number(delovi.find(deo => deo.type === tip)?.value);
    return {
        godina: procitaj('year'),
        mesec: procitaj('month'),
        dan: procitaj('day')
    };
}

function oznakePeriodaTopListe(datum = new Date()) {
    const { godina, mesec, dan } = lokalniDeloviDatuma(datum);
    const lokalniDatum = new Date(Date.UTC(godina, mesec - 1, dan));
    const danaOdPonedeljka = (lokalniDatum.getUTCDay() + 6) % 7;
    lokalniDatum.setUTCDate(lokalniDatum.getUTCDate() - danaOdPonedeljka);

    return {
        nedeljni: lokalniDatum.toISOString().slice(0, 10),
        mesecni: `${godina}-${String(mesec).padStart(2, '0')}`
    };
}

async function upisiPoeneTopListe(onlineIgrac, soba, poeni) {
    if (!onlineIgrac || !soba || !['javna', 'poziv'].includes(soba.tipSobe)) return false;

    const potvrdjeniPoeni = Number(poeni);
    if (
        !Number.isInteger(potvrdjeniPoeni)
        || potvrdjeniPoeni <= 0 || !soba.partijaId || !onlineIgrac.bazaId
        || potvrdjeniPoeni > MAKSIMALNO_POENA_PO_MECU
    ) {
        return false;
    }

    return dodajPoeneNaListu(onlineIgrac.bazaId, soba.partijaId, potvrdjeniPoeni, soba.period || oznakePeriodaTopListe(), '');
}

// Ista pravila perioda i zaštita od ponovljenog upisa, odvojeni brojači po igri.
async function dodajPoeneNaListu(bazaId, partijaId, poeni, period, prefiks) {
    const zbir = (polje, oznaka, vrednost) => ({
        $add: [{
            $cond: [
                { $eq: ['$' + prefiks + oznaka, vrednost] },
                { $ifNull: ['$' + prefiks + polje, 0] },
                0
            ]
        }, poeni]
    });
    const sada = oznakePeriodaTopListe();
    const periodi = {};
    for (const [polje, oznaka] of [['nedeljni','Nedeljni'], ['mesecni','Mesecni']]) {
        if (sada[polje] !== period[polje]) continue;
        // Stariji posao može završiti posle prvog upisa nove nedelje ili meseca.
        const kljuc = 'topLista' + oznaka + 'Period';
        const ozn = '$' + prefiks + kljuc;
        const noviji = { $gt: [ozn, period[polje]] };
        periodi[prefiks + polje + 'Poeni'] = { $cond: [noviji, '$' + prefiks + polje + 'Poeni',
            zbir(polje + 'Poeni', kljuc, period[polje])] };
        periodi[prefiks + kljuc] = { $cond: [noviji, ozn, period[polje]] };
    }
    const mecevi = prefiks + 'topListaObradjeniMecevi';
    const rezultat = await Igrac.updateOne(
        { _id: bazaId, spojenUPlayerId: null, [mecevi]: { $ne: partijaId } },
        [{
            $set: {
                ...periodi,
                [prefiks + 'svaVremenaPoeni']: {
                    $add: [{ $ifNull: ['$' + prefiks + 'svaVremenaPoeni', 0] }, poeni]
                },
                [mecevi]: {
                    $concatArrays: [{ $ifNull: ['$' + mecevi, []] }, [partijaId]]
                }
            }
        }],
        { updatePipeline: true }
    );
    if (rezultat.modifiedCount === 1) return true;
    // Samo potvrđen duplikat sme završiti obradu bez izmene dokumenta.
    const profil = await Igrac.findById(bazaId).select('spojenUPlayerId ' + mecevi).lean();
    if (profil?.spojenUPlayerId) {
        const cilj = await Igrac.findOne({ playerId: profil.spojenUPlayerId, spojenUPlayerId: null })
            .select('_id').lean();
        if (cilj) return dodajPoeneNaListu(cilj._id, partijaId, poeni, period, prefiks);
    } else if ((prefiks ? profil?.kvizTopLista : profil)?.topListaObradjeniMecevi?.includes(partijaId)) {
        return false;
    }
    throw new Error('Rang čeka potvrdu profila');
}

// Gornja granica iz kataloga, uključujući bonuse za brzinu i jedinstven pojam.
const MAKS_KVIZ = KVIZ_RUNDE.reduce((zbir, { tip, pitanja, brojPitanja }) => {
    const maksimumi = pitanja.map(p => {
        if (tip === 'brzopotezne') return p.trazeno + 1;
        if (tip === 'spojnice') return p.parovi.length;
        if (tip === 'pikado') return 8;
        if (tip === 'misterija') return 3;
        return p.poeni + Number(KVIZ_TIPOVI_SA_BONUSOM_BRZINE.has(tip));
    });
    return zbir + maksimumi.sort((a,b) => b-a).slice(0, brojPitanja).reduce((a,b) => a+b, 0);
}, 0);

function parZaRang(s) {
    const par = s.ucesniciMeca;
    return s.status === 'zavrsena' && !jeKvizTrening(s) && !!s.partijaId && par?.length === 2
        && String(par[0].bazaId) !== String(par[1].bazaId) && par[0].playerId !== par[1].playerId
        && par.every(i => i.bazaId && i.playerId && i.playerId !== KVIZ_TEST_BOT.playerId);
}
function zavrsenRangiraniKviz(s, razlog) {
    return razlog === 'zavrseno' && parZaRang(s) && s.runde?.length === KVIZ_BROJ_RUNDI
        && s.indeksRunde === KVIZ_BROJ_RUNDI - 1 && !!s.rundaZakljucena
        && !!trenutnoKvizPitanje(s) && s.indeksPitanja === s.runde[s.indeksRunde].pitanja.length - 1;
}
async function upisiRezultateKviza(s) {
    // Stariji dnevnik čuva potvrdu kraja, bez kompletnog sadržaja pitanja.
    if (!parZaRang(s) || s.zavrsenKviz === false) return [];
    const period = s.period || oznakePeriodaTopListe();
    return Promise.all(s.ucesniciMeca.map(i => {
        const n = s.rezultati?.[i.playerId]?.ukupnoPoena;
        if (!Number.isSafeInteger(n) || n <= 0 || n > MAKS_KVIZ) return false;
        return dodajPoeneNaListu(i.bazaId, s.partijaId, n, period, 'kvizTopLista.');
    }));
}
async function upisiKvizTopListu(s, razlog) {
    return s && zavrsenRangiraniKviz(s, razlog) ? upisiRezultateKviza(s) : [];
}

// Spoji samo istovremene zahteve iste sesije i istog perioda, bez trajnog kesa.
const rangUToku = new WeakMap();
function ucitajStranicuRanga(profil, zahtev) {
    const { igra, grupa, lista, etapa, od = 0 } = zahtev;
    if (typeof igra !== 'string' || typeof lista !== 'string' ||
        (grupa !== undefined && typeof grupa !== 'string') ||
        (etapa !== undefined && !Number.isInteger(etapa)) || !Number.isSafeInteger(od))
        return stranicaRanga(profil, zahtev);
    // Promena prijateljstva ne sme vratiti prethodni sastav liste.
    if (grupa === 'prijatelji') return stranicaRanga(profil, zahtev);
    const kljuc = JSON.stringify([igra, grupa, lista, etapa, od, oznakaKvartala(), oznakePeriodaTopListe()]);
    const prethodni = rangUToku.get(profil);
    if (prethodni?.kljuc === kljuc) return prethodni.posao;
    const red = { kljuc };
    red.posao = stranicaRanga(profil, zahtev).finally(() => {
        if (rangUToku.get(profil) === red) rangUToku.delete(profil);
    });
    rangUToku.set(profil, red);
    // Posle sporog odgovora novi pokusaj mora moci da pokrene sopstveni upit.
    setImmediate(() => { if (rangUToku.get(profil) === red) rangUToku.delete(profil); });
    return red.posao;
}

const VELICINA_LISTE = 50;
async function stranicaRanga(profil, zahtev) {
    const { igra, grupa, lista, etapa, od = 0 } = zahtev;
    if (!Number.isSafeInteger(od) || od < 0 || od > 2147483647) throw Error('Stranica');
    const put = igra === 'put';
    const ciklus = put ? await osigurajAktivniKvartal() : null;
    const period = oznakePeriodaTopListe();
    const oznaka = ciklus || (lista === 'svaVremena' ? 'svaVremena' : period[lista]);
    if (put && ['medalje','sampioni'].includes(lista)) {
        const svi = (await istorijaRanga())[lista];
        const moj = svi.findIndex(i => i.playerId === profil.playerId);
        return { od, oznaka, redovi: svi.slice(od, od + VELICINA_LISTE).map(i => javniRedRanga(i,profil.playerId)), ukupno: svi.length,
            mesto: lista === 'medalje' ? moj + 1 : 0 };
    }
    let polje;
    const filter = put ? kvartalniOpsegIgraca() : { spojenUPlayerId: null };
    if (put) {
        if (lista === 'sezona' && Number.isInteger(etapa) && KVARTALNI_NIVOI[etapa]) {
            const nivo = KVARTALNI_NIVOI[etapa];
            polje = 'sezonskiPojmovi';
            filter.sezonskiCiklus = ciklus;
            filter[polje] = { $gte: Math.max(1, nivo.min), $lte: nivo.max };
        } else if (lista === 'svaVremena') polje = 'svaVremenaPojmovi';
        else throw Error('Etapa');
    } else {
        if (!['zemljopis','kviz'].includes(igra) || !['globalno','prijatelji'].includes(grupa)
            || !['nedeljni','mesecni','svaVremena'].includes(lista)) throw Error('Lista');
        const prefiks = igra === 'kviz' ? 'kvizTopLista.' : '';
        polje = prefiks + lista + 'Poeni';
        if (lista !== 'svaVremena') filter[prefiks + (lista === 'nedeljni' ?
            'topListaNedeljniPeriod' : 'topListaMesecniPeriod')] = oznaka;
        if (grupa === 'prijatelji') {
            const lista = await obostraniPrijatelji(profil);
            filter.playerId = { $in: [profil.playerId, ...lista.map(p => p.playerId)] };
        }
    }
    filter[polje] ||= { $gt: 0 };
    // Isti redosled za stranicu i lični plasman. Klijentu se šalje samo traženi deo.
    const [rez] = await redRanga(() => {
        const upit = Igrac.aggregate([
        { $match: filter },
        { $project: { playerId: 1, nadimak: 1, nadimakNormalizovan: 1, avatar: 1, broj: '$' + polje } },
        { $setWindowFields: { sortBy: redosledRanga('broj'), output: { mesto: {
            $sum: 1, window: { documents: ['unbounded', 'current'] }
        } } } },
        { $facet: {
            redovi: [{ $match: { mesto: { $gt: od, $lte: od + VELICINA_LISTE } } }, { $sort: { mesto: 1 } }],
            ja: [{ $match: { playerId: profil.playerId } }, { $limit: 1 }],
            zbir: [{ $count: 'broj' }]
        } }
        ]).collation(RANG_SR);
        upit.option?.({maxTimeMS:5000});
        return upit.allowDiskUse(true);
    });
    return { od, oznaka, ukupno: rez.zbir[0]?.broj || 0, mesto: rez.ja[0]?.mesto || 0,
        mojBroj: rez.ja[0]?.broj || 0, redovi: rez.redovi.map(i => javniRedRanga(put
            ? igracZaKvartalnuListu(i, 'broj')
            : { playerId: i.playerId, nadimak: i.nadimak, avatar: i.avatar, [lista + 'Poeni']: i.broj },profil.playerId)) };
}

async function ucitajTopListu(bazaId, igra) {
    const profil = await Igrac.findById(bazaId).select('playerId prijatelji').lean();
    if (!profil) return { greska: true };
    const veze = await obostraniPrijatelji({bazaId,playerId:profil.playerId});
    const prijatelji = new Set([profil.playerId, ...veze.map(p => p.playerId)]);
    const period = oznakePeriodaTopListe();
    const prefiks = igra === 'kviz' ? 'kvizTopLista.' : '';
    const globalno = {};
    const grupaPrijatelja = {};
    const periodi = [
        ['nedeljni', 'nedeljniPoeni', { [prefiks + 'topListaNedeljniPeriod']: period.nedeljni }],
        ['mesecni', 'mesecniPoeni', { [prefiks + 'topListaMesecniPeriod']: period.mesecni }],
        ['svaVremena', 'svaVremenaPoeni', {}]
    ];
    await Promise.all(periodi.map(async ([kljuc, polje, filter]) => {
        const putanja = prefiks + polje;
        const redovi = await Igrac.find({ ...filter, spojenUPlayerId: null, [putanja]: { $gt: 0 } })
            .collation(RANG_SR).sort(redosledRanga(putanja))
            .select('playerId nadimak avatar ' + putanja)
            .lean();
        const prikaz = i => javniRedRanga({
            playerId: i.playerId, nadimak: i.nadimak, avatar: i.avatar,
            [polje]: (prefiks ? i.kvizTopLista : i)[polje]
        },profil.playerId);
        globalno[kljuc] = redovi.map(prikaz);
        grupaPrijatelja[kljuc] = redovi.filter(i => prijatelji.has(i.playerId)).map(prikaz);
    }));
    return { globalno, prijatelji: grupaPrijatelja };
}

function raspodeliPoeneZaPojmove(tacniPojmovi = []) {
    const frekvencije = new Map();
    tacniPojmovi.forEach(stavka => {
        frekvencije.set(stavka.pojam, (frekvencije.get(stavka.pojam) || 0) + 1);
    });

    return tacniPojmovi.map(stavka => ({
        ...stavka,
        poeni: frekvencije.get(stavka.pojam) >= 2
            ? 5
            : (tacniPojmovi.length === 1 ? 15 : 10)
    }));
}

function obracunajServerskePoeneRunde(soba) {
    if (!soba || !soba.zadatoSlovo) return {};

    const aktivniPoSocketu = new Map(
        (soba.igraci || []).map(igrac => [igrac.id, igrac])
    );
    const poeniRunde = {};
    const tacniRunde = {};
    aktivniPoSocketu.forEach(igrac => {
        poeniRunde[igrac.playerId] = 0;
        tacniRunde[igrac.playerId] = 0;
    });

    DNEVNI_KATEGORIJE.forEach(({ id: kategorija }) => {
        const tacniPojmovi = [];
        (soba.odgovoriOveRunde || []).forEach(odgovorIgraca => {
            const igrac = aktivniPoSocketu.get(odgovorIgraca.idIgraca);
            if (!igrac) return;

            const odgovor = String(odgovorIgraca.odgovori?.[kategorija] || '').trim();
            if (!odgovor || !BazaPodataka.proveriPojam(kategorija, odgovor, soba.zadatoSlovo)) return;

            const pojam = BazaPodataka.standardizujPojam(kategorija, odgovor, soba.zadatoSlovo);
            if (!pojam) return;
            tacniPojmovi.push({ playerId: igrac.playerId, pojam });
            tacniRunde[igrac.playerId]++;
        });

        raspodeliPoeneZaPojmove(tacniPojmovi).forEach(stavka => {
            poeniRunde[stavka.playerId] += stavka.poeni;
        });
    });

    Object.keys(tacniRunde).forEach(playerId => {
        if (tacniRunde[playerId] === DNEVNI_KATEGORIJE.length) {
            poeniRunde[playerId] += 10;
        }
    });

    soba.serverPoeni = soba.serverPoeni || {};
    soba.tacniPoRundama ??= {};
    for (const [id, broj] of Object.entries(tacniRunde)) {
        (soba.tacniPoRundama[id] ??= {})[soba.trenutnaRunda] = broj;
    }
    Object.entries(poeniRunde).forEach(([playerId, poeni]) => {
        soba.serverPoeni[playerId] = (Number(soba.serverPoeni[playerId]) || 0) + poeni;
    });
    return poeniRunde;
}

function odrediPobednikeMeca(soba) {
    const zavrsili = (soba?.igraci || []).filter(igrac => igrac.playerId);
    if (zavrsili.length === 0) return [];

    const najboljiRezultat = Math.max(...zavrsili.map(igrac => (
        Number(soba.serverPoeni?.[igrac.playerId]) || 0
    )));
    if (najboljiRezultat <= 0) return [];
    return zavrsili
        .filter(igrac => (Number(soba.serverPoeni?.[igrac.playerId]) || 0) === najboljiRezultat)
        .map(igrac => igrac.playerId);
}

async function upisiTopListuZavrseneSobe(soba) {
    if (!soba?.zavrseneSveRunde || soba.status !== 'zavrsena' || !['javna', 'poziv'].includes(soba.tipSobe)) {
        return [];
    }
    if (soba.topListaPromise) return soba.topListaPromise;

    const zavrsiliMec = (soba.igraci || [])
        .filter(igrac => igrac.bazaId && igrac.playerId)
        .map(igrac => ({
            bazaId: igrac.bazaId,
            playerId: igrac.playerId,
            poeni: Number(soba.serverPoeni?.[igrac.playerId]) || 0
        }));

    soba.topListaPromise = Promise.all(zavrsiliMec.map(igrac => (
        upisiPoeneTopListe(igrac, soba, igrac.poeni)
    )));

    try {
        return await soba.topListaPromise;
    } catch (error) {
        soba.topListaPromise = null;
        throw error;
    }
}

function ocistiTajmereSobe(soba) {
    if (!soba) return;
    if (soba.timeoutRunde) clearTimeout(soba.timeoutRunde);
    if (soba.timeoutCekanjaSledeceRunde) clearTimeout(soba.timeoutCekanjaSledeceRunde);
    soba.timeoutRunde = null;
    soba.timeoutCekanjaSledeceRunde = null;
}

function igracZaSobu(socketId) {
    const onlineIgrac = onlineIgraci[socketId];
    if (!onlineIgrac) return null;
    return {
        id: socketId,
        playerId: onlineIgrac.playerId,
        bazaId: onlineIgrac.bazaId,
        ime: onlineIgrac.ime,
        spremniOdgovori: false,
        spremniZaSledecuRundu: false
    };
}

function pripremiIdentitetOnlineMeca(soba) {
    if (!soba.partijaId) {
        soba.partijaId = `online_${soba.id}_${Date.now()}_${crypto.randomUUID()}`;
    }
    if (!Array.isArray(soba.ucesniciMeca) || soba.ucesniciMeca.length === 0) {
        soba.ucesniciMeca = soba.igraci
            .filter(igrac => igrac.playerId)
            .map(igrac => ({
                playerId: igrac.playerId,
                ime: igrac.ime
            }));
    }
}

function playerIdsZaUpisOnlineMeca(soba) {
    if (!soba || !Array.isArray(soba.ucesniciMeca)) return [];

    if (soba.status !== 'zavrsena' || jeKvizTrening(soba)) return [];
    return [...new Set(soba.ucesniciMeca.map(i => i.playerId).filter(Boolean))];
}

async function upisiOdigranOnlineMec(soba, pobednikPlayerIds = []) {
    if (!soba || !soba.partijaId || !Array.isArray(soba.ucesniciMeca)) return;
    // Razvojni trening ne ulazi u takmičarsku statistiku.
    if (jeKvizTrening(soba)) return;
    if (soba.statistikaMecaPromise) return soba.statistikaMecaPromise;

    // Atlas Bot je samo lokalni protivnik za interno testiranje i nema profil
    // kojem treba beležiti online statistiku.
    const ucesnici = playerIdsZaUpisOnlineMeca(soba)
        .filter(playerId => playerId !== KVIZ_TEST_BOT.playerId);
    // Zadržavamo završni sastav i ako neko zatvori rezultat pre ponovljenog upisa.
    soba.zavrsiliMec ??= soba.igraci.map(i => i.playerId);
    const aktivni = new Set(soba.zavrsiliMec);
    const pobednici = [...new Set(
        pobednikPlayerIds.filter(id => ucesnici.includes(id) && aktivni.has(id))
    )];

    soba.statistikaMecaPromise = (async () => {
        const operacije = ucesnici.map(playerId => ({
            updateOne: {
                filter: {
                    playerId,
                    onlineObradjeniMecevi: { $ne: soba.partijaId }
                },
                update: {
                    $inc: { odigraniOnlineMecevi: 1 },
                    $push: {
                        onlineObradjeniMecevi: {
                            $each: [soba.partijaId]
                        }
                    }
                }
            }
        }));

        // Pravo na bonus nastaje samo pri redovnom završetku svih rundi.
        for (const { updateOne } of operacije) {
            const id = updateOne.filter.playerId;
            if (!soba.zavrseneSveRunde || !aktivni.has(id)) continue;
            const tacni = soba.tacniPoRundama?.[id] || {};
            const osnovica = Object.values(tacni).reduce((a, b) => a + b, 0);
            if (!osnovica) continue;
            const runde = Object.keys(tacni).filter(r => tacni[r] > 0).map(Number);
            updateOne.update.$push.bonusiMeceva = {
                $each: [{ partijaId: soba.partijaId, osnovica, mnozilac: 0, runde,
                    ciklus: soba.ciklusBonusa, zavrsenAt: soba.krajBonusa, vlasnik: id }]
            };
        }

        pobednici.forEach(playerId => {
            operacije.push({
                updateOne: {
                    filter: {
                        playerId,
                        onlineObradjenePobede: { $ne: soba.partijaId }
                    },
                    update: {
                        $inc: { onlinePobede: 1, pobede: 1 },
                        $push: {
                            onlineObradjenePobede: {
                                $each: [soba.partijaId]
                            }
                        }
                    }
                }
            });
        });

        if (operacije.length > 0) {
            await Igrac.bulkWrite(operacije);
        }
    })();

    try {
        await soba.statistikaMecaPromise;
    } catch (error) {
        soba.statistikaMecaPromise = null;
        throw error;
    }
}

function nagradaZaMec(s, id) {
    if (jeKvizTrening(s)) return 0;
    if (s.zavrsenKviz) return s.rezultati?.[id]?.ukupnoPoena > 0 ? 30 : 0;
    if (!s.zavrseneSveRunde || !Object.values(s.tacniPoRundama?.[id] || {}).some(n => n > 0)) return 0;
    return s.pobednikPlayerIds?.includes(id) ? 40 : 30;
}

// Iznos, dnevni zbir i potvrda se upisuju zajedno, uključujući ishod na limitu.
async function nagradiPartiju(bazaId, partijaId, dan, iznos) {
    const polje = 'zaradaPartija.' + dan;
    const pre = { $ifNull: ['$' + polje, 0] };
    const dodatak = { $min: [iznos, { $subtract: [100, pre] }] };
    const p = await Igrac.findOneAndUpdate(
        { _id: bazaId, spojenUPlayerId: null, nagradjenePartije: { $ne: partijaId } },
        [{ $set: {
            [polje]: { $add: [pre, dodatak] },
            dukati: { $add: [{ $ifNull: ['$dukati', 500] }, dodatak] },
            cloudRevizija: { $add: [{ $ifNull: ['$cloudRevizija', 0] }, 1] },
            nagradjenePartije: { $concatArrays: [{ $ifNull: ['$nagradjenePartije', []] }, [partijaId]] }
        } }], { returnDocument: 'after', updatePipeline: true });
    if (!p) return null;
    for (const online of Object.values(onlineIgraci)) {
        if (online.playerId === p.playerId) io.to(online.id).emit('osveziMojeKvartalnePodatke',
            { ...stanjePuta(p), dukati: p.dukati, revizijaPuta: p.cloudRevizija });
    }
    return p;
}

function pripremiKorake(stanje, brojPojmova, ciklus, dogadjajId, filter, samoUkupno = false) {
    if (samoUkupno) {
        const azuriranje = { $inc: { svaVremenaPojmovi: brojPojmova } };
        if (dogadjajId) {
            filter.kvartalniObradjeniDogadjaji = { $ne: dogadjajId };
            azuriranje.$push = { kvartalniObradjeniDogadjaji: { $each: [dogadjajId] } };
        }
        return { napredak: { noveKartice: [], samoUkupno: true }, azuriranje };
    }
    const napredak = Ekspedicije.dodaj(stanje, brojPojmova);
    const azuriranje = {
        $inc: { sezonskiPojmovi: brojPojmova, svaVremenaPojmovi: brojPojmova },
        $addToSet: { kartice: { $each: napredak.kartice } }
    };
    if (napredak.nagrada) {
        azuriranje.$inc.dukati = napredak.nagrada;
        azuriranje.$inc.cloudRevizija = 1;
    }
    if (napredak.noveKartice.length) {
        azuriranje.$set = Object.fromEntries(napredak.noveKartice.map(id => ['prveKartice.' + id, ciklus]));
    }
    if (stanje.sezonskiPojmovi < Ekspedicije.cilj && stanje.sezonskiPojmovi + brojPojmova >= Ekspedicije.cilj
        && !stanje.trofejiPuta.includes(ciklus)) napredak.noviTrofejPuta = ciklus;
    if (stanje.sezonskiPojmovi + brojPojmova >= Ekspedicije.cilj)
        azuriranje.$addToSet.trofejiPuta = ciklus;
    if (dogadjajId) {
        filter.kvartalniObradjeniDogadjaji = { $ne: dogadjajId };
        azuriranje.$push = { kvartalniObradjeniDogadjaji: { $each: [dogadjajId] } };
    }
    return { napredak, azuriranje };
}

async function dodajKvartalnePojmoveZaIgraca(bazaId, brojPojmova, dogadjajId = "", bonus = null, izvorniCiklus = oznakaKvartala()) {
    brojPojmova = Number(brojPojmova);
    if (bonus) {
        if (![2, 3].includes(bonus.mnozilac) || !bonus.partijaId) return null;
    } else if (!Number.isSafeInteger(brojPojmova) || brojPojmova < 0 ||
        (brojPojmova === 0 && !dogadjajId.startsWith('solo_')) || (brojPojmova > 7 && !dogadjajId.startsWith('kviz:'))) {
        return null;
    }


    const ciklus = await osigurajAktivniKvartal();
    // Ponovo izračunaj nagrade ako se drugi meč upiše pre ovog.
    for (let pokusaj = 0; pokusaj < 6; pokusaj++) {
        const pre = await Igrac.findById(bazaId, 'dukati cloudRevizija sezonskiCiklus sezonskiPojmovi svaVremenaPojmovi rekordGradova arhiva dnevnikPuta trofejiPuta kartice kvartalniObradjeniDogadjaji prazneSoloRunde spojenUPlayerId' + (bonus ? ' bonusiMeceva onlineObradjeniMecevi' : ''));
        if (!pre) return null;
        if (pre.spojenUPlayerId) return { kod: 'POGRESAN_PROFIL' };
        const stanje = stanjePuta(pre);
        if (dogadjajId && pre.kvartalniObradjeniDogadjaji?.includes(dogadjajId))
            return { igrac: pre, duplikat: true, statistika: { ...stanje, dukati: pre.dukati, revizijaPuta: pre.cloudRevizija } };
        const filter = {
            _id: bazaId, spojenUPlayerId: null, sezonskiCiklus: ciklus, sezonskiPojmovi: stanje.sezonskiPojmovi
        };
        let samoUkupno = izvorniCiklus !== ciklus;
        if (bonus) {
            const { partijaId, mnozilac, potvrda, izPotvrde, playerId } = bonus;
            if (pre.spojenUPlayerId) return { kod: 'POGRESAN_PROFIL' };
            const zapis = pre.bonusiMeceva?.find(b => b.partijaId === partijaId);
            if (!zapis) return { kod: pre.onlineObradjeniMecevi?.includes(partijaId) ? 'NEMA_PRAVA' : 'CEKA_OBRACUN' };
            // Pri spajanju zadržavamo vezu potpisa sa izvornim profilom.
            const vrsta = 'mec' + izPotvrde;
            if (!reklame.proveriReklamu(potvrda, playerId, vrsta, partijaId) &&
                !(zapis.vlasnik && zapis.vlasnik !== playerId &&
                    reklame.proveriReklamu(potvrda, zapis.vlasnik, vrsta, partijaId)))
                return { kod: 'NEPOTVRDJENA_REKLAMA' };
            if (zapis.mnozilac) return { igrac: pre, duplikat: true, statistika: { ...stanje, dukati: pre.dukati, revizijaPuta: pre.cloudRevizija } };
            if (!Number.isSafeInteger(zapis.osnovica) || zapis.osnovica < 1 || zapis.osnovica > 42)
                return { kod: 'NEMA_PRAVA' };
            if (!zapis.runde?.length || !zapis.runde.every(r => pre.kvartalniObradjeniDogadjaji?.includes(partijaId + ':r' + r)))
                return { kod: 'CEKA_OBRACUN' };
            // Bez pouzdanog kvartala stari bonus ne sme ući u novu sezonu.
            samoUkupno = zapis.ciklus !== ciklus;
            brojPojmova = zapis.osnovica * (mnozilac - 1);
            filter.spojenUPlayerId = null;
            filter.bonusiMeceva = { $elemMatch: { partijaId, mnozilac: 0 } };
        }
        const { napredak, azuriranje } = pripremiKorake(stanje, brojPojmova, ciklus, dogadjajId, filter, samoUkupno);
        if (!brojPojmova && !bonus) (azuriranje.$addToSet ||= {}).prazneSoloRunde = dogadjajId;
        if (bonus) azuriranje.$set = { ...azuriranje.$set, 'bonusiMeceva.$.mnozilac': bonus.mnozilac, 'bonusiMeceva.$.samoUkupno': samoUkupno };
        const igrac = await Igrac.findOneAndUpdate(filter, azuriranje, { returnDocument: 'after' });
        if (igrac) return { igrac, duplikat: false, statistika: { ...stanjePuta(igrac), noveKartice: napredak.noveKartice,
            noviTrofejPuta: napredak.noviTrofejPuta, samoUkupno,
            ...(napredak.nagrada ? { nagradaPuta: napredak.nagrada, dukati: igrac.dukati, revizijaPuta: igrac.cloudRevizija } : {}) } };
    }
    throw new Error('Promenjen profil prilikom upisa puta');
}

function zavrsiRunduUSobi(soba, razlog = "svi_odgovorili") {
    if (!soba || soba.status !== 'u_igri' || soba.rundaZakljucena) return;

    if (soba.trenutnaRunda >= 6 && povratak.odlozi(soba, () => zavrsiRunduUSobi(soba,razlog))) return;
    for (const i of [...soba.igraci]) {
        povratak.proveri(i);
        if (soba.status === 'zavrsena' || soba.rundaZakljucena || soba.cekaPovratak) return;
    }
    soba.rundaZakljucena = true;
    if (soba.timeoutRunde) clearTimeout(soba.timeoutRunde);
    soba.timeoutRunde = null;

    const aktivni = new Set(soba.igraci.map(i => i.id));
    soba.odgovoriOveRunde = soba.odgovoriOveRunde.filter(o => aktivni.has(o.idIgraca));
    const poslaliOdgovore = new Set(soba.odgovoriOveRunde.map(odgovor => odgovor.idIgraca));
    soba.igraci.forEach(igrac => {
        if (poslaliOdgovore.has(igrac.id)) return;
        igrac.spremniOdgovori = true;
        soba.odgovoriOveRunde.push({
            idIgraca: igrac.id,
            ime: igrac.ime,
            odgovori: {},
            efekat: 'ef_nista'
        });
    });

    soba.preRunde = { ...soba.serverPoeni };
    for (const i of soba.igraci) povratak.pauziraj(i);
    const kvartalRunde = oznakaKvartala();
    obracunajServerskePoeneRunde(soba);
    for (const { bazaId, playerId } of soba.igraci) {
        const broj = soba.tacniPoRundama?.[playerId]?.[soba.trenutnaRunda];
        if (!bazaId || !broj || !soba.partijaId) continue;
        const id = soba.partijaId + ':r' + soba.trenutnaRunda;
        void sacuvajRezultatPuta({ bazaId, playerId, id, broj, ciklus: kvartalRunde })
            .catch(() => console.warn('Rezultat runde čeka ponovni upis.'));
    }

    if (soba.trenutnaRunda >= 6) {
        soba.status = 'zavrsena';
        soba.zavrseneSveRunde = true;
        soba.krajBonusa = new Date();
        soba.ciklusBonusa = oznakaKvartala(soba.krajBonusa);
        soba.pobednikPlayerIds = odrediPobednikeMeca(soba);
        evidentirajKraj(soba);
        if (!soba.rezervacija) rad.prati(upisiOdigranOnlineMec(soba, soba.pobednikPlayerIds)).catch(error => {
            console.error('Greška pri upisu završenog online meča');
        });
        if (!soba.rezervacija) rad.prati(upisiTopListuZavrseneSobe(soba)).catch(error => {
            console.error('Greška pri upisu poena završenog meča');
        });
        io.to(soba.id).emit('sviOdgovoriPrikupjeni', soba.odgovoriOveRunde, {
            serverVreme: Date.now(),
            runda: soba.trenutnaRunda,
            rundaId: soba.rundaId,
            partijaId: soba.partijaId,
            poslednjaRunda: true
        });
    } else {
        const serverVreme = Date.now();
        soba.sledecaRundaPocinjeAt = serverVreme
            + TRAJANJE_PRELAZA_DO_PREGLEDA_MS
            + TRAJANJE_PREGLEDA_RUNDE_MS;

        io.to(soba.id).emit('sviOdgovoriPrikupjeni', soba.odgovoriOveRunde, {
            serverVreme,
            runda: soba.trenutnaRunda,
            rundaId: soba.rundaId,
            partijaId: soba.partijaId,
            poslednjaRunda: false,
            sledecaRundaPocinjeAt: soba.sledecaRundaPocinjeAt
        });

        if (soba.timeoutCekanjaSledeceRunde) clearTimeout(soba.timeoutCekanjaSledeceRunde);
        soba.timeoutCekanjaSledeceRunde = setTimeout(() => {
            if (
                sobe[soba.id] !== soba
                || soba.status !== 'u_igri'
                || !soba.rundaZakljucena
            ) {
                return;
            }


            zapocniRunduUSobi(soba, io, soba.sledecaRundaPocinjeAt);
        }, Math.max(
            0,
            soba.sledecaRundaPocinjeAt - PRIPREMA_SLEDECE_RUNDE_MS - Date.now()
        ));
    }


}

async function zapocniRunduUSobi(soba, io, planiraniPocetakAt = null) {
    if (!soba || sobe[soba.id] !== soba || !soba.igraci.length) return;
    clearTimeout(soba.timeoutCekanjaSledeceRunde);
    soba.timeoutCekanjaSledeceRunde = null;
    if (soba.trenutnaRunda !== 0) return objaviRundu(soba, io, planiraniPocetakAt);
    if (rad.gasenje || soba.status !== 'cekanje' || soba.igraci.length < 2 || soba.naplataTokenaUToku ||
        soba.igraci.length !== soba.maxIgraca || soba.pozivi?.size) return;
    soba.cekaDopunu = null;
    soba.naplataTokenaUToku = true;
    const par = [...soba.igraci];
    const istiSastav = () => sobe[soba.id] === soba && soba.status === 'cekanje' &&
        soba.igraci.length === par.length && par.every(p => soba.igraci.includes(p)
            && onlineIgraci[p.id]?.playerId === p.playerId && io.sockets.sockets.has(p.id));
    if (soba.pozivi) cekaonice.osvezi(soba, 'Pripremamo meč…');
    try {
        const naplata = await naplate.grupa(par, () => !rad.gasenje && istiSastav() && (!soba.rokDopune || Date.now() < soba.rokDopune),
            () => {
                pripremiIdentitetOnlineMeca(soba);
                objaviRundu(soba, io, planiraniPocetakAt);
                cekaonice.pocela(soba);
                return soba;
            });
        if (!rad.gasenje && !naplata.uspeh && istiSastav()) {
            soba.cekaDopunu = { id: naplata.bezTokena.id, igraci: par };
            if (!soba.javna) {
                soba.rokDopune ??= Date.now() + 30000;
                clearTimeout(soba.tajmerDopune);
                soba.tajmerDopune = setTimeout(() => {
                    if (sobe[soba.id] === soba && soba.status === 'cekanje')
                        cekaonice.zatvori(soba, 'Vreme za dopunu je isteklo.');
                }, Math.max(0, soba.rokDopune - Date.now()));
                if (soba.pozivi) cekaonice.osvezi(soba);
            }
            for (const p of par) {
                io.to(p.id).emit('pocetakMecaOdbijen', p === naplata.bezTokena
                    ? { rok: soba.rokDopune, kod: 'NEMA_TOKENA', kodSobe: soba.id, poruka: 'Nemaš token za ovaj meč.' }
                    : { rok: soba.rokDopune, kodSobe: soba.id, poruka: 'Čekamo da drugi igrač dopuni tokene. Tvoj token nije potrošen.' });
            }
        }
    } catch {
        clearTimeout(soba.timeoutRunde);
        Object.assign(soba, { trenutnaRunda: 0, status: 'cekanje', partijaId: null, ucesniciMeca: [] });
    } finally {
        soba.naplataTokenaUToku = false;
        if (soba.pozivi && !soba.cekaDopunu && soba.status === 'cekanje') {
            if (soba.javna && istiSastav()) cekaonice.zatvori(soba, 'Meč nije pokrenut. Pokreni novu pretragu.');
            else cekaonice.osvezi(soba, 'Meč nije počeo. Proveravamo sastav sobe.');
        }
    }
}

function objaviRundu(soba, io, planiraniPocetakAt) {
    soba.status = 'u_igri';
    soba.trenutnaRunda++;
    soba.odgovoriOveRunde = [];
    soba.rundaZakljucena = false;

    soba.igraci.forEach(i => {
        i.spremniOdgovori = false;
        i.spremniZaSledecuRundu = false;
    });

    const zadatoSlovo = BazaPodataka.izvuciSlovo(soba.iskoriscenaSlova);
    soba.zadatoSlovo = zadatoSlovo;
    soba.iskoriscenaSlova.push(zadatoSlovo);

    const serverVreme = Date.now();
    const pripremaMs = soba.trenutnaRunda === 1
        ? PRIPREMA_PRVE_RUNDE_MS
        : PRIPREMA_SLEDECE_RUNDE_MS;
    const najranijiBezbedanPocetak = serverVreme + 1200;
    soba.pocetakRundeAt = Number.isFinite(Number(planiraniPocetakAt))
        ? Math.max(Number(planiraniPocetakAt), najranijiBezbedanPocetak)
        : serverVreme + pripremaMs;
    soba.krajRundeAt = soba.pocetakRundeAt + TRAJANJE_RUNDE_MS;
    for (const i of soba.igraci) povratak.nastavi(soba,i);
    soba.rundaId = `${soba.id}:${soba.trenutnaRunda}:${soba.pocetakRundeAt}`;

    const podaciRunde = {
        kodSobe: soba.id,
        slovo: zadatoSlovo,
        runda: soba.trenutnaRunda,
        rundaId: soba.rundaId,
        partijaId: soba.partijaId,
        javna: Boolean(soba.javna),
        tipSobe: soba.tipSobe,
        serverVreme,
        pocetakRundeAt: soba.pocetakRundeAt,
        krajRundeAt: soba.krajRundeAt
    };

    if (soba.trenutnaRunda === 1) {
        io.to(soba.id).emit('igraPocela', podaciRunde);
    } else {
        io.to(soba.id).emit('sledecaRundaPocinje', podaciRunde);
    }



    if (soba.timeoutRunde) clearTimeout(soba.timeoutRunde);
    soba.timeoutRunde = setTimeout(() => {

        zavrsiRunduUSobi(soba, "istek_vremena");
    }, Math.max(0, soba.krajRundeAt - Date.now() + MREZNA_REZERVA_NAKON_RUNDE_MS));
}

function proveriIPokreniSledecuRundu(soba) {
    if (soba.igraci.length === 0) return;
    const sviSpremni = soba.igraci.every(i => i.spremniZaSledecuRundu);
    if (sviSpremni && soba.status === 'u_igri' && soba.rundaZakljucena) {
        console.log('Svi igrači spremni za zakazani početak.');
    }
}

function opisRazlogaNapustanja(razlog = "napustio") {
    const kod = razlog;
    if (kod === "anti_cit") {
        return {
            kod,
            naslov: "Isključenje iz meča",
            tekst: "je isključen zbog izlaska iz aplikacije tokom odgovaranja."
        };
    }
    if (kod === "diskonekt") {
        return {
            kod,
            naslov: "Igrač je izgubio vezu",
            tekst: "se nije vratio u roku od 20 sekundi."
        };
    }
    return {
        kod: "napustio",
        naslov: "Igrač je napustio meč",
        tekst: "je napustio meč."
    };
}

function snimakSobe(soba) {
    return {
        kodSobe: soba.id,
        javna: Boolean(soba.javna),
        status: soba.status,
        uIgri: soba.status === "u_igri",
        brojIgraca: soba.igraci.length,
        max: soba.maxIgraca,
        runda: soba.trenutnaRunda || 0,
        igraci: soba.igraci.map(igrac => ({
            id: igrac.id,
            ime: igrac.ime
        }))
    };
}

function napraviDogadjajSobe(soba, tip, detalji = {}) {
    return {
        tip,
        vreme: Date.now(),
        soba: snimakSobe(soba),
        kodSobe: soba.id,
        ...detalji
    };
}

function posaljiDogadjajSobe(soba, tip, detalji = {}) {
    const dogadjaj = napraviDogadjajSobe(soba, tip, detalji);
    io.to(soba.id).emit('dogadjajSobe', dogadjaj);
    return dogadjaj;
}

// ==========================================
// 4. GLAVNA SOCKET.IO LOGIKA
// ==========================================
function vratiSocketCallback(...args) {
    return args.find(arg => typeof arg === "function") || (() => {});
}

function vratiSocketPodatke(...args) {
    return args.find(arg => arg && typeof arg === "object" && typeof arg !== "function") || {};
}

function pokreniKvizPar(par, prijateljski = false, pretrage = []) {
    const igraci = par.map(({ id, playerId, bazaId, ime, avatar }) => ({ id, playerId, bazaId, ime, avatar: avatar || 'atlas' }));
    const soba = napraviKvizSobu(igraci, prijateljski ? 'prijateljski' : 'javni');
    soba.prijateljski = prijateljski;
    return objaviKvizSobu(soba, () => {
        for (const p of igraci) io.sockets.sockets.get(p.id).join(soba.id);
        const pocetakMecaAt = zakaziPocetakKvizMeca(soba);
        const javni = igraci.map(({ playerId, ime, avatar }) => ({ playerId, ime, avatar }));
        igraci.forEach((p, i) => io.to(p.id).emit('kviz:pronadjenMec', {
            vrstaMeca: soba.vrstaMeca, pretragaId: pretrage[i]?.id,
            sobaId: soba.id, ja: javni[i], protivnik: javni[1-i], pocetakMecaAt, prijateljski
        }));
        return { uspeh: true, sobaId: soba.id, pronadjenProtivnik: true, pocetakMecaAt };
    });
}

async function obostraniPrijatelji(ja) {
        const profil = await Igrac.findById(ja.bazaId).select('playerId prijatelji').lean();
        if (!profil?.prijatelji?.length || profil.playerId !== ja.playerId) return [];
        const lista = await Igrac.find({
            playerId: { $in: profil.prijatelji, $ne: ja.playerId },
            prijatelji: ja.playerId, spojenUPlayerId: null
        }).select('playerId nadimak avatar').sort({ nadimak: 1 }).lean();
        const preskoci=await privatniCet?.bezKontakta(ja.playerId);
        return lista.filter(p=>!preskoci?.has(p.playerId)).map(p => ({ playerId: p.playerId, ime: p.nadimak, avatar: p.avatar }));
}
function zauzetZaSobu(id) {
    return zauzetProfil(id, 'klasika');
}
// Jedan uspešan grupni ili pojedinačni poziv po profilu u tri sekunde.
const slanja = new Map(), sledeceSlanje = new Map();
function dozvoliSlanje(id) {
    const sada = Date.now();
    if (sledeceSlanje.get(id) > sada) return false;
    const rok = sada + 3000;
    sledeceSlanje.set(id, rok);
    setTimeout(() => { if (sledeceSlanje.get(id) === rok) sledeceSlanje.delete(id); }, 3000).unref();
    return true;
}
const cekaonice = require('./sobe')({
    slanja, dozvoliSlanje,
    io, sobe, online: onlineIgraci, igrac: igracZaSobu, prijatelji: obostraniPrijatelji,
    pokreni: s => rad.prati(zapocniRunduUSobi(s, io)),
    vezaZaPoziv, zauzet: zauzetZaSobu
});
const kvizPozivi = require('./kviz-pozivi')({
    slanja, dozvoliSlanje,
    io, online: onlineIgraci, prijatelji: obostraniPrijatelji,
    vezaZaPoziv, pregledPrisustva, pratiStatuse,
    zauzet: p => zauzetProfil(p.playerId, 'kviz'),
    naplatiGrupu: (par, proveri, start) => rad.prati(naplate.grupa(par, () => !rad.gasenje && proveri(), start)), pokreni: par => pokreniKvizPar(par, true)
});

const ZastitaBrisanja = mongoose.model('ZastitaBrisanja',new mongoose.Schema({
    _id:String, profil:String, do:{type:Date,expires:0}
}));
const nedavnoObrisani = new Set();
const privatnost = require('./privatnost').servis({
    opozoviSesije:sesije.ukloni,
    cetSobe:()=>privatniCet,
    Igrac,ChatPrijava,ChatOdluka,KvartalniCiklus,Zastita:ZastitaBrisanja,
    Rezervacija:()=>mongoose.model('RezervacijaTokena'),
    transakcija:fn=>mongoose.connection.transaction(fn),online:onlineIgraci,
    webId:GOOGLE_CLIENT_IDS[0] || '',
    async google(socket,d) {
        const nonce=socket.data.googleNonce;
        if(!nonce || !GOOGLE_CLIENT_IDS.length || typeof d.idToken!=='string') throw Error();
        const uid=await potvrdiGoogleIdentitet({idToken:d.idToken,nonce:d.nonce},socket);
        if(socket.disconnected || socket.odjavljen || nonce!==socket.data.googleNonce || nonce.isticeAt<=Date.now()) throw Error();
        potrosiGoogleNonce(socket);
        return uid;
    },
    zauzetProfil:id=>cekaIshod(id) || dnevnikPuta.ceka(id) || zauzetZaSobu(id) ||
        slanja.has(id) || cekaonice.zauzima(id) ||
        Object.values(sobe).some(s=>s.status==='cekanje' && s.igraci.some(i=>i.playerId===id)) ||
        Object.values(onlineIgraci).some(p=>p.playerId===id && io.sockets.sockets.get(p.id)?.data.ponudaGoogle?.uToku),
    vidljivost: osveziVidljivost,
    ukloniSesije(ids,uid) {
        if(uid) {
            for(const [k,p] of pristupiGoogleProfilu) if(p.uid===uid) pristupiGoogleProfilu.delete(k);
            for(const s of io.sockets.sockets.values()) {
                if(s.data.ponudaGoogle?.uid===uid) delete s.data.ponudaGoogle;
                if(s.data.noviGoogle?.uid===uid) potrosiGoogleNonce(s);
            }
        }
        for(const id of ids) {
            nedavnoObrisani.add(id);
            setTimeout(()=>nedavnoObrisani.delete(id),600000).unref();
            chatOgranicenjaPoIgracu.delete(id);
            sledeceSlanje.delete(id);
        }
        for (const [k,n] of nastavciVeze) if (ids.includes(n.id)) {
            clearTimeout(n.tajmer);
            nastavciVeze.delete(k);
        }
        istorijaChata=istorijaChata.filter(p=>{
            if(!ids.includes(p.playerId)) return true;
            originalniTekstoviChatPoruka.delete(p.id);
            posaljiCitaocima('uklonjenaChatPoruka',p.id);
            return false;
        });
        for(const p of Object.values(onlineIgraci)) {
            if(!ids.includes(p.playerId)) continue;
            const s=io.sockets.sockets.get(p.id);
            if(!s) { delete onlineIgraci[p.id]; continue; }
            s.data.zatvoriProfil();
            setImmediate(()=>{s.emit('profilObrisan',{ids}); s.disconnect(true);});
        }
        najaviPromenuProfila();
    }
});



let najavaProfila = false;
function osveziVidljivost(p) {
    for (const i of Object.values(onlineIgraci)) {
        if (i.playerId === p.playerId) i.sakrivenNaMrezi = p.sakrivenNaMrezi === true;
    }
    // Bez identiteta igrača i bez podatka da li je sakriven ili otkriven.
    io.emit('ponistiJavnuListu');
}

function najaviPromenuProfila() {
    if (najavaProfila) return;
    najavaProfila = true;
    setImmediate(() => {
        najavaProfila = false;
        io.emit('osveziPrikazeProfila');
    });
}

io.on('connection', (socket) => {
    if (!rezim.izolovan) rad.povezi(socket);
    socket.data.zatvoriProfil=()=>zavrsiSesiju();
    usloviIgre.povezi(socket,Igrac,onlineIgraci);
    if(usloviIgre.verzija) socket.emit('verzijaUslova',usloviIgre.verzija);
    privatnost.povezi(socket);
    kvizPozivi.povezi(socket);
    socket.on('prijemPoziva', d => {
        const p = onlineIgraci[socket.id];
        if (!p || d?.playerId !== p.playerId || typeof d.moze !== 'boolean' || typeof d.prati !== 'boolean') return;
        const pratiCet=!!privatniCet && d.prati && d.pratiCet===true;
        spremnostVeze.set(p,{moze:d.moze,vreme:Date.now(),pratiCet});
        if (d.prati) pratiociStatusa.add(p);
        else pratiociStatusa.delete(p);
    });


    // ID token se potvrđuje i potpisom i jednokratnim nonce-om vezanim za ovu sesiju.
    // Tako ukradeni ili snimljeni token ne može da se ponovo upotrebi za prijavu.
    socket.on('zatraziGoogleNonce', (callback = () => {}) => {
        if (!GOOGLE_CLIENT_IDS.length && !dozvoliTestGoogle(socket))
            return callback({uspeh:false,kod:'GOOGLE_AUTH_NIJE_PODESEN'});
        potrosiGoogleNonce(socket);
        const nonce = napraviGoogleNonce();
        socket.data.googleNonce = {
            vrednost: nonce,
            isticeAt: Date.now() + (2 * 60 * 1000)
        };
        callback({ uspeh: true, nonce, webId: rezim.produkcija ? GOOGLE_CLIENT_IDS[0] : '', isticeAt: socket.data.googleNonce.isticeAt });
    });

    socket.on('sinhronizujVreme', (...args) => {
        const callback = vratiSocketCallback(...args);
        callback({
            serverVreme: Date.now(),
            vremenskaZona: VREMENSKA_ZONA_IGRE,
            datumId: datumIdBeograd()
        });
    });

    // --- ZEMLJOPIS KVIZ: javno uparivanje 1 na 1 ---
    function pocniPretragu(id, cb) {
        const p = onlineIgraci[socket.id];
        if (!p || typeof id !== 'string' || !/^[\w-]{8,80}$/.test(id) ||
            kvizPretrage.has(socket.id) || kvizPozivi.ima(p.playerId) ||
            kvizPozivi.obicanDuel.has(p.playerId) || aktivanMec(p.playerId)) {
            cb({ uspeh: false, poruka: 'Proveri profil ili aktivan meč.' });
            return;
        }
        const zahtev = { id, p, socket };
        kvizPretrage.set(socket.id, zahtev);
        return zahtev;
    }

    socket.on('kviz:trening', (id, cb) => {
        if (typeof cb !== 'function') return;
        if (!KVIZ_TEST_BOT_OMOGUCEN) return cb({ uspeh: false, poruka: 'Trening nije dostupan.' });
        const zahtev = pocniPretragu(id, cb);
        if (!zahtev) return;
        try {
            const soba = napraviTestKvizMec(socket, zahtev.p, id);
            cb({ uspeh: true, sobaId: soba.id, pretragaId: id });
        } catch {
            cb({ uspeh: false, poruka: 'Trening nije pokrenut.' });
        } finally { ukloniIzKvizReda(socket.id); }
    });

    socket.on('kviz:traziMec', async (id, cb) => {
        if (typeof id === 'function') return id({ uspeh: false, poruka: 'Ažuriraj igru za javni duel.' });
        if (typeof cb !== 'function') return;
        const moj = pocniPretragu(id, cb);
        if (!moj) return;
        const vazi = z => z && kvizPretrage.get(z.p.id) === z &&
            onlineIgraci[z.p.id] === z.p && io.sockets.sockets.get(z.p.id) === z.socket;
        let drugi;
        while (kvizRedCekanja.length) {
            const z = kvizPretrage.get(kvizRedCekanja.shift());
            if (vazi(z) && z.p.playerId !== moj.p.playerId) { drugi = z; break; }
        }
        if (!drugi) {
            kvizRedCekanja.push(socket.id);
            return cb({ uspeh: true, ceka: true, pretragaId: id });
        }

        drugi.protivnik = moj;
        moj.protivnik = drugi;
        const par = [drugi, moj];
        const igraci = par.map(z => z.p);
        for (const p of igraci) kvizPozivi.obicanDuel.add(p.playerId);
        let naplata;
        try {
            // Isti zahtev mora važiti i unutar transakcije i u trenutku početka.
            naplata = await naplate.grupa(igraci, () => !rad.gasenje && par.every(vazi),
                () => pokreniKvizPar(igraci, false, par));
        } catch {
            naplata = { uspeh: false };
        }
        for (const z of par) {
            const aktivan = vazi(z);
            if (kvizPretrage.get(z.p.id) === z) ukloniIzKvizReda(z.p.id, true);
            const bez = naplata.bezTokena;
            const greska = !bez ? { poruka: 'Duel nije pokrenut. Pokreni novu pretragu.' }
                : bez === z.p ? { kod: 'NEMA_TOKENA', poruka: 'Nemaš token za Zemljopis kviz.' }
                : { kod: 'PROTIVNIK_BEZ_TOKENA', poruka: 'Protivnik nema token. Tvoj token nije potrošen.' };
            const odgovor = { pretragaId: z.id, ...(naplata.uspeh ? naplata.rezultat : { uspeh: false, ...greska }) };
            if (z === moj) cb(odgovor);
            else if (aktivan && !naplata.uspeh) z.socket.emit('kviz:mecOdbijen', odgovor);
        }
    });

    socket.on('kviz:otkaziCekanje', (id, cb) => {
        const zahtev = kvizPretrage.get(socket.id);
        const otkazano = !!zahtev && zahtev.id === id;
        if (otkazano) ukloniIzKvizReda(socket.id);
        if (typeof cb === 'function') cb({ otkazano, pretragaId: id });
    });

    socket.on('kviz:napusti', d => {
        ukloniIgracaIzKvizSoba(socket, 'napustio', d?.sobaId);
    });

    socket.on('kviz:odgovori', (podaci, callback) => {
        const { sobaId, indeksRunde, indeksPitanja, pitanjeId, odgovor } = podaci || {};
        const potvrdi = (uspeh, duplikat = false) => {
            if (typeof callback === 'function') callback({
                uspeh, duplikat, sobaId, indeksRunde, indeksPitanja, pitanjeId
            });
        };
        const soba = kvizSobe[sobaId];
        const runda = soba?.runde?.[indeksRunde];
        const pitanje = runda?.pitanja?.[indeksPitanja];
        if (!pitanje || soba.status !== 'u_igri' || indeksRunde !== soba.indeksRunde
            || indeksPitanja !== soba.indeksPitanja || !odgovor || typeof odgovor !== 'object'
            || ((typeof callback === 'function' || pitanjeId !== undefined)
                && pitanjeId !== javnaOznakaPitanja(pitanje))) return potvrdi(false);

        const igrac = soba.igraci.find(kandidat => kandidat.id === socket.id);
        if (!igrac) return potvrdi(false);
        const prethodni = soba.odgovori?.[igrac.id];
        if (prethodni) {
            const isti = require('node:util').isDeepStrictEqual(prethodni.odgovor, odgovor);
            return potvrdi(isti, isti);
        }
        potvrdi(upisiKvizOdgovor(soba, igrac, odgovor));
    });

    async function oporaviDnevni(stanje, callback, otvaranje) {
        if (stanje?.status !== 'u_toku' || !stanje.rokAt || stanje.odigrano) return false;
        const sada = Date.now();
        if (sada <= stanje.rokAt + DNEVNI_GRACE_MS) {
            if (!otvaranje || sada < stanje.rokAt) return false;
            // Klijent može samo da dostavi već sačuvan unos.
            callback({ uspeh: true, ...napraviDnevniOdgovor(stanje, { samoPredaja: true }) });
        } else {
            await zavrsiDnevni({ datumId: stanje.datumId, treningId: stanje.treningId }, callback, sada);
        }
        return true;
    }

    socket.on('dnevniIzazovStanje', async (...args) => {
        const callback = vratiSocketCallback(...args);
        try {
            let igrac = await ucitajPrijavljenogIgraca(socket);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
            }

            if (await oporaviDnevni(igrac.dnevniIzazov, callback, false)) return;
            const stanje = await ucitajDnevnoStanje(igrac, new Date());
            if (!stanje) return callback({ uspeh: false, kod: 'DNEVNI_PONOVI' });
            callback({ uspeh: true, ...napraviDnevniOdgovor(stanje) });
        } catch (error) {
            console.error('Greška pri čitanju dnevnog izazova');
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    socket.on('dnevniIzazovPokreni', async (...args) => {
        const callback = vratiSocketCallback(...args);
        try {
            const igrac = await ucitajPrijavljenogIgraca(socket);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
            }

            const sada = Date.now();
            const { kljucPokusaja, trening: zahtev, datumTreninga } = vratiSocketPodatke(...args);
            const trening = zahtev === true;
            if (trening && (!DNEVNI_TEST_PONAVLJANJE || !igrac.dnevniIzazov?.odigrano ||
                igrac.dnevniIzazov.datumId !== datumIdBeograd(new Date(sada)) ||
                datumTreninga !== igrac.dnevniIzazov.datumId)) {
                return callback({ uspeh: false, kod: 'DNEVNI_TRENING_NEVAZECI' });
            }
            const aktivnoStanje = vratiAktivniDnevniAkoTraje(igrac, sada);
            if (aktivnoStanje) {
                return callback({ uspeh: true, ...napraviDnevniOdgovor(aktivnoStanje, { nastavak: true }) });
            }

            // Ako je izgubljena potvrda završetka, vrati isti rezultat pre novog pokušaja.
            const raniji = igrac.dnevniIzazov;
            if (await oporaviDnevni(raniji, callback, true)) return;
            let stanje = raniji?.odigrano && raniji.datumId !== datumIdBeograd(new Date(sada)) && kljucPokusaja === raniji.datumId + ':' + raniji.pocetakIgreAt
                ? normalizujSnimljenoDnevnoStanje(raniji) : await ucitajDnevnoStanje(igrac, new Date(sada));
            if (!stanje) return callback({ uspeh: false, kod: 'DNEVNI_PONOVI' });
            if (trening) {
                const prethodni = igrac.dnevniTrening;
                const istiDan = prethodni?.datumId === stanje.datumId;
                if (istiDan && prethodni.status === 'u_toku' && prethodni.rokAt > sada) {
                    return callback({ uspeh: true, ...napraviDnevniOdgovor(prethodni, { nastavak: true }) });
                }
                if (istiDan && prethodni.odigrano && kljucPokusaja === prethodni.treningId) {
                    return callback({ uspeh: true, duplikat: true, ...napraviDnevniOdgovor(prethodni) });
                }
                if (istiDan && (prethodni.brojPotvrda || kljucPokusaja === prethodni.treningId)
                    && await oporaviDnevni(prethodni, callback, true)) return;
                const redniBroj = istiDan ? prethodni.redniBroj + 1 : 1;
                const pocetakIgreAt = sada + DNEVNI_INTRO_MS;
                const pokusaj = {
                    datumId: stanje.datumId, datum: stanje.datum, treningId: crypto.randomUUID(), redniBroj,
                    zadaci: napraviDnevneZadatke(stanje.datumId, redniBroj),
                    status: 'u_toku', zapoceto: true, odigrano: false,
                    pocetakIgreAt, rokAt: pocetakIgreAt + DNEVNI_TRAJANJE_MS
                };
                // Odvojeno od regularnog rezultata, uključujući pravo na 2×.
                const upis = await Igrac.findOneAndUpdate({
                    _id: igrac._id, spojenUPlayerId: null, 'dnevniIzazov.datumId': stanje.datumId,
                    'dnevniTrening.treningId': prethodni?.treningId ?? null
                }, { $set: { dnevniTrening: pokusaj } }, { returnDocument: 'after' });
                const aktuelni = (upis || await Igrac.findById(igrac._id))?.dnevniTrening;
                if (aktuelni?.datumId !== stanje.datumId) return callback({ uspeh: false, kod: 'DNEVNI_TRENING_NEVAZECI' });
                return callback({ uspeh: true, ...napraviDnevniOdgovor(aktuelni) });
            }

            if (stanje.odigrano || stanje.status === "odigrano") {
                return callback({ uspeh: true, duplikat: true, ...napraviDnevniOdgovor(stanje, {
                    dukati: normalizujDukate(igrac.dukati), revizija: igrac.cloudRevizija, kvartal: stanjePuta(igrac)
                }) });
            }
            const pocetakIgreAt = sada + DNEVNI_INTRO_MS;
            stanje = {
                datumId: stanje.datumId,
                datum: stanje.datum,
                vremenskaZona: VREMENSKA_ZONA_IGRE,
                zadaci: stanje.zadaci,
                status: "u_toku",
                zapoceto: true,
                odigrano: false,
                zapocetoAt: sada, kvartalPuta: oznakaKvartala(new Date(sada)),
                pocetakIgreAt,
                rokAt: pocetakIgreAt + DNEVNI_TRAJANJE_MS
            };

            const upis = await Igrac.findOneAndUpdate(filterDnevnogPocetka(igrac, raniji),
                { $set: { dnevniIzazov: stanje } }, { returnDocument: 'after' });
            const profil = upis || await Igrac.findById(igrac._id);
            const aktivni = profil?.dnevniIzazov;
            if (profil?.spojenUPlayerId || aktivni?.datumId !== stanje.datumId ||
                (!aktivni.odigrano && aktivni.status !== 'u_toku'))
                return callback({ uspeh: false, kod: 'DNEVNI_PONOVI' });
            callback({ uspeh: true, ...napraviDnevniOdgovor(aktivni, aktivni.odigrano
                ? { duplikat: true, dukati: profil.dukati, revizija: profil.cloudRevizija, kvartal: stanjePuta(profil) }
                : { nastavak: !upis }) });
        } catch (error) {
            console.error('Greška pri pokretanju dnevnog izazova');
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    socket.on('dnevniIzazovPotvrdi', async (...args) => {
        const podaci = vratiSocketPodatke(...args);
        const callback = vratiSocketCallback(...args);
        const primljeno = Date.now();
        try {
            let igrac = await ucitajPrijavljenogIgraca(socket);
            const polje = podaci.treningId ? 'dnevniTrening' : 'dnevniIzazov';
            const broj = podaci.brojPotvrda;
            // Klijent šalje sve dosadašnje odgovore. Posle prekida veze ili dve
            // brze potvrde dopunjava se samo deo koji još nije zaključan.
            for (let pokusaj = 0; pokusaj < dnevniFond.size; pokusaj++) {
                const stanje = igrac?.[polje];
                if (!stanje || stanje.status !== 'u_toku' || stanje.datumId !== podaci.datumId
                    || stanje.pocetakIgreAt !== podaci.pocetakIgreAt
                    || (podaci.treningId && (!DNEVNI_TEST_PONAVLJANJE || stanje.treningId !== podaci.treningId))
                    || stanje.zadaci.length !== dnevniFond.size || !Number.isInteger(broj)
                    || broj < 1 || broj >= stanje.zadaci.length || primljeno < stanje.pocetakIgreAt) {
                    return callback({ uspeh: false, kod: 'DNEVNI_POTVRDA_NEVAZECA' });
                }
                const od = stanje.brojPotvrda || 0;
                const odgovor = s => ({ uspeh: true, rokAt: s.rokAt, bonusMs: s.bonusMs || 0, brojPotvrda: s.brojPotvrda });
                if (broj <= od) return callback(odgovor(stanje));
                if (primljeno >= stanje.rokAt) return callback({ uspeh: false, kod: 'DNEVNI_ISTEKAO' });

                const novi = stanje.zadaci.slice(od, broj);
                const potvrdjeniOdgovori = { ...stanje.potvrdjeniOdgovori };
                for (const { kljuc } of novi) {
                    potvrdjeniOdgovori[kljuc] = normalizujDnevneOdgovore({ [kljuc]: podaci.odgovori?.[kljuc] })[kljuc];
                }
                const tacnih = proveriDnevneZadatke(novi, potvrdjeniOdgovori).filter(red => red.tacno).length;
                const bonusMs = (stanje.bonusMs || 0) + tacnih * DNEVNI_BONUS_MS;
                const rokAt = stanje.pocetakIgreAt + DNEVNI_TRAJANJE_MS + bonusMs;
                const sledece = { ...stanje, potvrdjeniOdgovori, brojPotvrda: broj, bonusMs, rokAt };
                const upis = await Igrac.findOneAndUpdate({
                    _id: igrac._id, [polje + '.status']: 'u_toku',
                    [polje + '.pocetakIgreAt']: stanje.pocetakIgreAt,
                    [polje + '.brojPotvrda']: stanje.brojPotvrda ?? null,
                    ...(podaci.treningId ? { 'dnevniTrening.treningId': podaci.treningId } : {})
                }, { $set: { [polje]: sledece } }, { returnDocument: 'after' });
                if (upis) return callback(odgovor(sledece));
                igrac = await Igrac.findById(igrac._id);
            }
            callback({ uspeh: false, kod: 'DNEVNI_POTVRDA_NEVAZECA' });
        } catch (error) {
            console.error('Greška pri potvrdi dnevne runde');
            callback({ uspeh: false, kod: 'GRESKA_SERVERA' });
        }
    });

    socket.on('dnevniIzazovZavrsi', (...args) =>
        zavrsiDnevni(vratiSocketPodatke(...args), vratiSocketCallback(...args), Date.now()));

    async function zavrsiDnevni(podaci, callback, sada, pokusaj = 0) {
        if (pokusaj >= 6) return callback({ uspeh: false, kod: 'PONOVI_UPIS' });
        try {
            let igrac = await ucitajPrijavljenogIgraca(socket);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
            }

            if (igrac.spojenUPlayerId) return callback({ uspeh: false, kod: 'PROFIL_NIJE_PRIJAVLJEN' });
            const trening = Boolean(podaci.treningId);
            if (trening && (!DNEVNI_TEST_PONAVLJANJE || igrac.dnevniTrening?.treningId !== podaci.treningId)) {
                return callback({ uspeh: false, kod: 'DNEVNI_TRENING_NEVAZECI' });
            }
            let stanje = trening ? igrac.dnevniTrening : vratiDnevnoStanjeZaZavrsetak(igrac, podaci.datumId);
            if (!podaci.datumId || stanje.datumId !== podaci.datumId) {
                return callback({ uspeh: false, kod: "DNEVNI_DATUM_NEVAZECI" });
            }
            if (stanje.odigrano || stanje.status === "odigrano") {
                return callback({ uspeh: true, duplikat: true, ...napraviDnevniOdgovor(stanje, {
                    dukati: normalizujDukate(igrac.dukati), revizija: igrac.cloudRevizija, kvartal: stanjePuta(igrac)
                }) });
            }
            if (!stanje.zapoceto || stanje.status !== "u_toku") {
                return callback({ uspeh: false, kod: "DNEVNI_NIJE_POKRENUT" });
            }

            const rokAt = Number(stanje.rokAt) || 0;
            if (sada < stanje.pocetakIgreAt) return callback({ uspeh: false, kod: "DNEVNI_UVOD" });
            const prekasno = rokAt > 0 && sada > rokAt + DNEVNI_GRACE_MS;
            const odgovori = {
                ...(!prekasno ? normalizujDnevneOdgovore(podaci.odgovori) : {}),
                ...stanje.potvrdjeniOdgovori
            };
            const provera = proveriDnevneZadatke(stanje.zadaci || [], odgovori);
            const ukupnoTacnih = provera.filter(stavka => stavka.tacno).length;
            if (trening) {
                stanje.status = 'odigrano';
                stanje.odigrano = true;
                stanje.zavrsenoAt = sada;
                stanje.rezultat = {
                    trening: true, tacniPojmovi: ukupnoTacnih, provera, osvojenoDukata: 0,
                    razlog: sada >= rokAt ? 'isteklo_vreme' : 'predato'
                };
                const upis = await Igrac.findOneAndUpdate({
                    _id: igrac._id, 'dnevniTrening.treningId': stanje.treningId,
                    'dnevniTrening.status': 'u_toku',
                    'dnevniTrening.brojPotvrda': stanje.brojPotvrda ?? null
                }, { $set: { dnevniTrening: stanje } }, { returnDocument: 'after' });
                const zavrsen = (upis || await Igrac.findById(igrac._id)).dnevniTrening;
                if (zavrsen?.treningId !== stanje.treningId) {
                    return callback({ uspeh: false, kod: 'DNEVNI_TRENING_NEVAZECI' });
                }
                if (!upis && zavrsen.status === 'u_toku') return zavrsiDnevni(podaci, callback, sada, pokusaj + 1);
                return callback({ uspeh: true, duplikat: !upis, ...napraviDnevniOdgovor(zavrsen) });
            }

            const osnovnaNagrada = provera.reduce((suma, red) => suma + (red.stavke
                ? Math.round(35 * red.tacnih / red.stavke.length) : red.tacno ? 35 : 0), 0);
            const bonusPerfektno = ukupnoTacnih === (stanje.zadaci || []).length && ukupnoTacnih > 0 ? 55 : 0;
            const dnevniNiz = ukupnoTacnih > 0
                ? izracunajDnevniNiz(igrac, stanje.datumId)
                : { poslednjiDatum: igrac.dnevniNiz?.poslednjiDatum || null, brojDana: 0, bonusDukata: 0 };
            const osvojenoDukata = osnovnaNagrada + bonusPerfektno + dnevniNiz.bonusDukata;

            stanje.status = "odigrano";
            stanje.odigrano = true;
            stanje.zavrsenoAt = sada;
            stanje.odgovori = odgovori;
            stanje.rezultat = {
                tacniPojmovi: ukupnoTacnih,
                osnovnaNagrada,
                bonusPerfektno,
                bonusDnevniNiz: dnevniNiz.bonusDukata,
                osvojenoDukata,
                x2Preuzet: false,
                x2BonusDukata: 0,
                ukupnoDukata: osvojenoDukata,
                dnevniNiz: dnevniNiz.brojDana,
                prekinutNiz: !!igrac.dnevniNiz?.brojDana && (!ukupnoTacnih || dnevniNiz.brojDana === 1),
                odgovori,
                provera,
                razlog: rokAt && sada >= rokAt ? "isteklo_vreme" : "predato"
            };

            // Ishod, dnevni niz, novac i koraci pripadaju istom dokumentu.
            // Ako se promenio put ili potvrda, ponovo izračunaj sve pre upisa.
            const filter = {
                _id: igrac._id,
                spojenUPlayerId: null,
                "dnevniIzazov.datumId": stanje.datumId,
                "dnevniIzazov.status": "u_toku",
                "dnevniIzazov.brojPotvrda": stanje.brojPotvrda ?? null,
                "dnevniIzazov.odigrano": { $ne: true }
            };
            const ciklus = ukupnoTacnih ? await osigurajAktivniKvartal() : null;
            if (ukupnoTacnih && igrac.sezonskiCiklus !== ciklus)
                return zavrsiDnevni(podaci, callback, sada, pokusaj + 1);
            const put = stanjePuta(igrac);
            if (ukupnoTacnih) Object.assign(filter, { sezonskiCiklus: ciklus, sezonskiPojmovi: put.sezonskiPojmovi });
            const id = 'dnevni:' + stanje.datumId;
            const { napredak, azuriranje } = ukupnoTacnih && !igrac.kvartalniObradjeniDogadjaji?.includes(id)
                ? pripremiKorake(put, ukupnoTacnih, ciklus, id, filter, (stanje.kvartalPuta ||
                    oznakaKvartala(new Date(stanje.datumId + 'T12:00:00Z'), {})) !== ciklus)
                : { napredak: {}, azuriranje: { $inc: {} } };
            azuriranje.$inc.cloudRevizija = 1;
            azuriranje.$inc.dukati = osvojenoDukata + (napredak.nagrada || 0);
            if (napredak.samoUkupno) stanje.rezultat.samoUkupno = true;
            azuriranje.$set = {
                ...azuriranje.$set,
                dnevniIzazov: stanje,
                ['dnevneNagrade.' + stanje.datumId]: { iznos: osvojenoDukata, preuzeto: false },
                'cloudNapredak.dnevniIzazov': sazetakDnevnog(stanje)
            };
            if (ukupnoTacnih) azuriranje.$set.dnevniNiz = {
                poslednjiDatum: dnevniNiz.poslednjiDatum, brojDana: dnevniNiz.brojDana
            };
            const azuriranIgrac = await Igrac.findOneAndUpdate(filter, azuriranje, { returnDocument: 'after' });

            if (!azuriranIgrac) {
                const osvezenIgrac = await Igrac.findById(igrac._id);
                const zakljucanoStanje = osvezenIgrac?.dnevniIzazov;
                if (zakljucanoStanje?.datumId !== stanje.datumId) {
                    return callback({ uspeh: false, kod: 'DNEVNI_DATUM_NEVAZECI' });
                }
                // U međuvremenu je potvrđena još jedna runda. Ponovi sa istim vremenom prijema.
                if (zakljucanoStanje.status === 'u_toku') return zavrsiDnevni(podaci, callback, sada, pokusaj + 1);
                return callback({
                    uspeh: true,
                    duplikat: true,
                    ...napraviDnevniOdgovor(zakljucanoStanje, {
                        revizija: osvezenIgrac?.cloudRevizija, dukati: osvezenIgrac ? normalizujDukate(osvezenIgrac.dukati) : normalizujDukate(igrac.dukati),
                        kvartal: null
                    })
                });
            }

            igrac = azuriranIgrac;

            const kvartal = { ...stanjePuta(igrac), noveKartice: napredak.noveKartice,
                noviTrofejPuta: napredak.noviTrofejPuta, samoUkupno: napredak.samoUkupno };
            if (ukupnoTacnih) socket.emit('osveziMojeKvartalnePodatke', kvartal);
            const odgovor = napraviDnevniOdgovor(stanje, {
                dukati: normalizujDukate(igrac.dukati), revizija: igrac.cloudRevizija, kvartal
            });
            callback({ uspeh: true, ...odgovor });
        } catch (error) {
            console.error('Greška pri završetku dnevnog izazova');
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    }

    socket.on('dnevniIzazovDuplirajNagradu', async (...args) => {
        const podaci = vratiSocketPodatke(...args);
        const callback = vratiSocketCallback(...args);
        const { datumId } = podaci;
        const profil = onlineIgraci[socket.id];
        const playerId = profil?.playerId;
        const odbij = (kod, trajno = false) => callback({ uspeh: false, kod, trajno, datumId, playerId });
        try {
            if (!playerId || (podaci.playerId && podaci.playerId !== playerId)) return odbij('PROFIL_NIJE_PRIJAVLJEN');
            if (typeof datumId !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(datumId) ||
                datumId > datumIdBeograd(new Date()) || podaci.treningId) return odbij('DNEVNI_DATUM_NEVAZECI', true);
            const put = 'dnevneNagrade.' + datumId;
            // Ako je između čitanja i upisa počeo novi izazov, ponovi preko evidencije.
            for (let i = 0; i < 3; i++) {
                const igrac = await ucitajPrijavljenogIgraca(socket);
                if (!igrac || igrac.spojenUPlayerId || onlineIgraci[socket.id] !== profil ||
                    (igrac.playerId && igrac.playerId !== playerId)) return odbij('PROFIL_NIJE_PRIJAVLJEN');
                const stanje = igrac.dnevniIzazov?.datumId === datumId ? igrac.dnevniIzazov : null;
                const zapis = igrac.dnevneNagrade?.[datumId];
                if (!stanje && !zapis && datumId === datumIdBeograd(new Date())) return odbij('DNEVNI_NIJE_ZAVRSEN');
                if (stanje && (!stanje.odigrano || stanje.status !== 'odigrano' || stanje.treningId))
                    return odbij('DNEVNI_NIJE_ZAVRSEN');
                const r = stanje?.rezultat;
                const duplikat = !!(zapis?.preuzeto || r?.x2Preuzet);
                const iznos = Number(duplikat ? (r?.x2BonusDukata || zapis?.iznos || r?.osvojenoDukata)
                    : (stanje ? r?.osvojenoDukata : zapis?.iznos));
                if (!Number.isSafeInteger(iznos) || iznos < 1) return odbij('NEMA_NAGRADE_ZA_X2', true);
                if (!duplikat && !reklame.dostupne) return odbij('DNEVNI_PROVERA_NEDOSTUPNA');
                if (!duplikat && (podaci.nagradaDodeljena !== true ||
                    !reklame.proveriReklamu(podaci.potvrda, playerId, 'dnevni', datumId)))
                    return odbij('DNEVNI_NAGRADA_NEPOTVRDJENA', true);
                const rezultat = { ...r, x2Preuzet: true, x2BonusDukata: iznos,
                    ukupnoDukata: (r?.osvojenoDukata ?? iznos) + iznos, x2PreuzetoAt: r?.x2PreuzetoAt || Date.now() };
                let upis = igrac;
                if (!duplikat || !zapis?.preuzeto || (stanje && !r?.x2Preuzet)) {
                    const filter = { _id: igrac._id, spojenUPlayerId: null,
                        [put + '.preuzeto']: zapis?.preuzeto ?? null, [put + '.iznos']: zapis?.iznos ?? null,
                        'dnevniIzazov.datumId': stanje ? datumId : { $ne: datumId } };
                    const $set = { [put]: { iznos, preuzeto: true } };
                    if (stanje) {
                        filter['dnevniIzazov.status'] = 'odigrano';
                        filter['dnevniIzazov.rezultat.x2Preuzet'] = r?.x2Preuzet ?? null;
                        filter['dnevniIzazov.rezultat.osvojenoDukata'] = r?.osvojenoDukata ?? null;
                        $set.dnevniIzazov = { ...stanje, rezultat };
                        $set['cloudNapredak.dnevniIzazov'] = sazetakDnevnog($set.dnevniIzazov);
                    }
                    upis = await Igrac.findOneAndUpdate(filter,
                        { $set, $inc: { dukati: duplikat ? 0 : iznos, cloudRevizija: 1 } }, { returnDocument: 'after' });
                    if (!upis) continue;
                }
                return callback({ uspeh: true, datumId, playerId, duplikat, rezultat, prethodniDan: !stanje,
                    dukati: normalizujDukate(upis.dukati), revizija: upis.cloudRevizija, x2BonusDukata: iznos });
            }
            return odbij('DNEVNI_X2_NIJE_UPISAN');
        } catch (error) {
            console.error('Greška pri x2 dnevnoj nagradi');
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    // --- REGISTRACIJA OBAVEZNOG PROFILA I REZERVACIJA NADIMKA ---
    // Prijava ne može promeniti vlasnika već prijavljene veze.
    function dozvoljenaPrijava(igrac) {
        const aktivan = onlineIgraci[socket.id];
        return !socket.odjavljen && !socket.disconnected
            && !povezivanjeUToku.has(String(igrac._id))
            && !privatnost.brisanje.has(igrac.playerId) && !nedavnoObrisani.has(igrac.playerId)
            && (!aktivan || String(aktivan.bazaId) === String(igrac._id));
    }

    sesije.povezi(socket,onlineIgraci,dozvoljenaPrijava,igrac=>{
        prijaviOnlineIgraca(socket,igrac);
        return {uspeh:true,profil:podaciProfilaZaKlijenta(igrac)};
    });

    socket.on('obnoviVezu', async (paket, potvrdi = () => {}) => {
        const dokaz = typeof paket === 'string' ? paket : paket?.dokaz;
        const n = nastavciVeze.get(dokaz);
        if (!n || n.istice <= Date.now()) return potvrdi({ istek: true });
        try {
            const sesija=n.socket?.data.trajnaSesija || n.sesija;
            if (sesija && !await sesije.postoji(sesija)) return potvrdi({istek:true});
            const igrac = await Igrac.findById(n.bazaId);
            if (!igrac || igrac.playerId !== n.id || igrac.spojenUPlayerId || n.google !== Boolean(igrac.googleUid) ||
                !dozvoljenaPrijava(igrac) || nastavciVeze.get(dokaz) !== n)
                return potvrdi({ istek: true });
            if (n.socket !== socket) n.socket?.prekiniVezu?.();
            clearTimeout(n.tajmer);
            nastavciVeze.delete(dokaz);
            if (sesija) socket.data.trajnaSesija=sesija;
            socket.odustaoOffline = typeof paket?.odustaoOffline === 'string' ? paket.odustaoOffline : null;
            prijaviOnlineIgraca(socket, igrac);
            potvrdi({ uspeh: true });
        } catch { potvrdi({ uspeh: false }); }
    });
    socket.prekiniVezu = () => {
        if (socket.odjavljen) return;
        const soba = aktivanMec(onlineIgraci[socket.id]?.playerId);
        if (soba) socket.leave(soba.id);
        zavrsiSesiju(true);
    };

    function osveziProfil(igrac, polje) {
        for (const p of Object.values(onlineIgraci)) {
            if (p.playerId === igrac.playerId)
                io.to(p.id).emit('izmenaProfila', {playerId:p.playerId,[polje]:igrac[polje]});
        }
        najaviPromenuProfila();
    }
    Gost.povezi({ usloviIgre, blokiran:privatnost.blokiran, obrisanProfil:privatnost.obrisanProfil, osveziProfil, socket, Igrac, onlineIgraci, dozvoljenaPrijava, prijaviOnlineIgraca,
        podaciProfilaZaKlijenta, osigurajIdentitetIgraca, avatari: DOZVOLJENI_AVATARI,
        izrazi: CHAT_BLOKIRANI_IZRAZI });

    // --- VERZIONISANE PROMENE PROFILA ---
    socket.on('sacuvajCloudNapredak', async (podaci, callback = () => {}) => {
        const prijavljeniIgrac = onlineIgraci[socket.id];
        if (!prijavljeniIgrac) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
        }

        try {
            const igrac = await Igrac.findById(prijavljeniIgrac.bazaId);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRONADJEN" });
            }

            osigurajIdentitetIgraca(igrac);
            const ocekivanaRevizija = Number(podaci && podaci.revizija);
            const trenutnaRevizija = igrac.cloudRevizija || 0;

            if (podaci?.playerId && podaci.playerId !== igrac.playerId) {
                return callback({ uspeh: false, kod: 'POGRESAN_PROFIL' });
            }
            const id = typeof podaci.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(podaci.id) ? podaci.id : null;
            if (id && igrac.cloudPotvrde?.includes(id)) {
                return callback({ uspeh: true, duplikat: true, playerId: igrac.playerId,
                    sinhronizacija: podaciSinhronizacijeZaKlijenta(igrac) });
            }
            const sukob = trenutni => callback({ uspeh: false, kod: 'SUKOB_REVIZIJE',
                sinhronizacija: podaciSinhronizacijeZaKlijenta(trenutni) });
            if (ocekivanaRevizija !== trenutnaRevizija) return sukob(igrac);
            const paket = sanitizujCloudNapredak(podaci.napredak);
            const napredak = obracunajPromeneProfila(igrac, paket);
            // Sačuvaj nepotvrđeni stari zbir za proveru, bez dodele koraka ili nagrada.
            const migracija = {};
            if (!igrac.lokalnaMigracijaZavrsena && !igrac.putZaProveru && paket.kvartal) {
                const { ciklus, sezonskiPojmovi, svaVremenaPojmovi } = paket.kvartal;
                if ([sezonskiPojmovi, svaVremenaPojmovi].some(n => Number.isSafeInteger(n) && n > 0))
                    migracija.putZaProveru = { ciklus, sezonskiPojmovi, svaVremenaPojmovi };
            }
            // Provera revizije i upis su jedna operacija, i pri prvoj prijavi.
            const sacuvan = await Igrac.findOneAndUpdate({
                _id: igrac._id,
                spojenUPlayerId: null,
                cloudRevizija: trenutnaRevizija || { $in: [0, null] }
            }, {
                $set: { cloudNapredak: napredak, dukati: napredak.riznica.dukati,
                    ...(DOZVOLJENI_AVATARI.has(paket.avatar) ? { avatar: paket.avatar } : {}),
                    ...migracija, lokalnaMigracijaZavrsena: true, cloudAzuriranAt: new Date() },
                $inc: { cloudRevizija: 1 },
                ...(id ? { $push: { cloudPotvrde: { $each: [id], $slice: -300 } } } : {})
            }, { returnDocument: 'after' });
            if (!sacuvan) return sukob(await Igrac.findById(igrac._id));
        osveziEfekatProfila(sacuvan);
            if (paket.avatar) {
                for (const p of Object.values(onlineIgraci)) {
                    if (p.playerId === sacuvan.playerId) p.avatar = sacuvan.avatar;
                }
                osveziProfil(sacuvan, "avatar");
            }
            callback({ uspeh: true, playerId: sacuvan.playerId,
                sinhronizacija: podaciSinhronizacijeZaKlijenta(sacuvan) });
        } catch (error) {
            console.error('Greška pri sinhronizaciji napretka');
            callback({
                uspeh: false,
                kod: error && error.kod ? error.kod : "GRESKA_SERVERA",
                poruka: "Napredak trenutno nije moguće sinhronizovati."
            });
        }
    });

    socket.on('stanjeTokena', async (podaci, callback) => {
        if (typeof callback !== 'function') return;
        const profil = onlineIgraci[socket.id];
        if (!profil || profil.playerId !== podaci?.playerId) return callback({ uspeh: false });
        try {
            const igrac = await Igrac.findById(profil.bazaId);
            if (!igrac || igrac.spojenUPlayerId || onlineIgraci[socket.id] !== profil) return callback({ uspeh: false });
            callback({ uspeh: true, playerId: profil.playerId, ...stanjeTokenaZaDanas(igrac), serverVreme: Date.now() });
        } catch { callback({ uspeh: false }); }
    });

    async function promeniTokene(podaci, callback, solo, potvrdi = false) {
        if (typeof callback !== 'function') return;
        const profil = onlineIgraci[socket.id];
        if (!profil || profil.playerId !== podaci?.playerId) return callback({ uspeh: false, kod: 'POGRESAN_PROFIL' });
        const { playerId } = profil;
        const zavrsi = (igrac, kod) => {
            if (onlineIgraci[socket.id] !== profil) return;
            const stanje = igrac && stanjeTokenaZaDanas(igrac);
            if (igrac) posaljiStanjeTokena(socket.id, igrac);
            callback({ uspeh: !kod, kod, playerId, partijaId: podaci.partijaId,
                tokeni: stanje?.stanje, datum: stanje?.datum, dopune: stanje?.dopune, revizija: stanje?.revizija,
                rezervisano: !!solo && !!igrac?.soloRezervacija && igrac.soloRezervacija.id === podaci.partijaId });
        };
        try {
            if (!solo) {
                if (!reklame.dostupne) return zavrsi(null, 'REKLAME_NEDOSTUPNE');
                if (!podaci.potvrda?.id || typeof podaci.potvrda.id !== 'string') return zavrsi(null, 'NEPOTVRDJENA_REKLAMA');
                if (podaci.datum !== datumIdBeograd()) {
                    const igrac = await Igrac.findById(profil.bazaId);
                    return zavrsi(igrac, igrac?.nagradjeneReklame?.includes(podaci.potvrda?.id) ? null : 'DOPUNA_ISTEKLA');
                }
                if (!reklame.proveriReklamu(podaci.potvrda, playerId, 'token', podaci.datum))
                    return zavrsi(null, 'NEPOTVRDJENA_REKLAMA');
            }
            const igrac = solo ? await naplate.solo(profil.bazaId, podaci.partijaId, potvrdi)
                : await naplate.nagrada(profil.bazaId, podaci.potvrda.id, podaci.datum);
            if (igrac?.odbijeno) return zavrsi(igrac.profil, 'LIMIT_DOPUNE');
            if (igrac?.kod) return zavrsi(await Igrac.findById(profil.bazaId), igrac.kod);
            if (!igrac) return zavrsi(await Igrac.findById(profil.bazaId), solo ? 'NEMA_TOKENA' : 'PROFIL_NIJE_PRONADJEN');
            zavrsi(igrac);
        } catch { zavrsi(null, 'GRESKA_SERVERA'); }
    }
    socket.on('preuzmiTokenNagradu', (p, cb) => promeniTokene(p, cb, false));
    socket.on('potvrdiSoloPocetak', (p, cb) => promeniTokene(p, cb, true, true));
    socket.on('potrosiTokenZaSolo', (p, cb) => promeniTokene(p, cb, true));

    function proveriGosta(p) {
        const ja = onlineIgraci[socket.id];
        if (socket.odjavljen || !ja || String(ja.bazaId) !== p.gost || p.istice < Date.now()
            || socket.data.ponudaGoogle !== p) throw new Error('Istekla potvrda');
        if (aktivanMec(ja.playerId) || Object.values(sobe).some(s => s.status === 'u_igri' && s.igraci.some(i => i.playerId === ja.playerId))
            || Object.values(onlineIgraci).some(i => i !== ja && String(i.bazaId) === p.gost))
            throw greskaSaKodom('DRUGA_SESIJA', 'Aktivna sesija gosta');
    }

    function proveriObaProfila(p) {
        proveriGosta(p);
        if (p.cilj && Object.values(onlineIgraci).some(i => String(i.bazaId) === p.cilj))
            throw greskaSaKodom('DRUGA_SESIJA', 'Aktivna Google sesija');
    }

    async function proveraBrisanjaGoogle(uid, lokalniId) {
        if (!await privatnost.blokiran('google',uid)) return null;
        const poznat = await privatnost.obrisanProfil('google',uid,lokalniId);
        return {uspeh:false,kod:'OBRISAN', ...(poznat ? {obrisanId:lokalniId} : {}),
            poruka:'Nalog je obrisan. Nova registracija je dostupna 24 sata posle brisanja.'};
    }

    socket.on('pripremiGooglePovezivanje', async (podaci = {}, callback = () => {}) => {
        try {
            const ja = onlineIgraci[socket.id];
            if (!ja || socket.data.ponudaGoogle?.uToku) throw new Error('Nema gosta');
            const zahtev = socket.data.googleNonce;
            // Posle oporavka gosta prenesi potvrdu sa iste veze, bez ponovne upotrebe tokena.
            const n = podaci.registracija ? socket.data.noviGoogle : null;
            if (podaci.registracija && (!n || n.id !== podaci.registracija || n.uToku || n.istice <= Date.now()))
                return callback({uspeh:false,kod:'GOOGLE_NONCE_NEISPRAVAN'});
            if (n) n.uToku = true;
            const uid = n ? n.uid : await potvrdiGoogleIdentitet(podaci, socket);
            const gost = await Igrac.findById(ja.bazaId);
            const cilj = await Igrac.findOne({ googleUid: uid });
            const obrisan = !cilj && await proveraBrisanjaGoogle(uid, podaci.lokalniId);
            if (socket.disconnected || (n && (n !== socket.data.noviGoogle || n.istice <= Date.now())) ||
                zahtev !== socket.data.googleNonce || zahtev?.isticeAt <= Date.now())
                return callback({ uspeh:false, kod:'GOOGLE_NONCE_NEISPRAVAN' });
            if (!gost || gost.googleUid || gost.spojenUPlayerId || cilj?.spojenUPlayerId
                || ja !== onlineIgraci[socket.id] || socket.data.ponudaGoogle?.uToku) throw new Error('Profil promenjen');
            potrosiGoogleNonce(socket);
            if (obrisan) return callback(obrisan);
            const p = socket.data.ponudaGoogle = {
                uid, gost: String(gost._id), cilj: cilj ? String(cilj._id) : null,
                id: crypto.randomUUID(), istice: Date.now() + 180000
            };
            proveriGosta(p);
            callback({ uspeh: true, id: p.id, gost: gost.nadimak, cilj: cilj?.nadimak || null });
        } catch (error) {
            callback({ uspeh: false, kod:error?.kod, poruka: 'Proveri prijavu gosta i zatvori druge sesije pre povezivanja.' });
        }
    });

    socket.on('poveziGoogleNalog', async (podaci = {}, callback = () => {}) => {
        const p = socket.data.ponudaGoogle;
        if (!p || p.id !== podaci.id || p.istice < Date.now() || p.uToku)
            return callback({ uspeh: false, kod: 'NEVAZECA_POTVRDA' });
        if (p.odgovor) return callback(p.odgovor);
        const zauzeti = [];
        try {
            proveriGosta(p);
            const izbor = podaci.izbor;
            if (izbor === 'odustani') {
                delete socket.data.ponudaGoogle;
                return callback({ uspeh: true });
            }
            if (p.cilj && izbor === 'spoji') {
                p.uToku = true;
                delete p.potvrda;
                const gost = await Igrac.findById(p.gost);
                const cilj = await Igrac.findById(p.cilj);
                proveriObaProfila(p);
                if (!gost || gost.googleUid || gost.spojenUPlayerId || !cilj || cilj.googleUid !== p.uid || cilj.spojenUPlayerId)
                    throw greskaSaKodom('PROMENJEN_PREGLED', 'Promenjen profil');
                const { pregled, stanje } = obracunPrenosa(cilj, gost);
                p.stanje = stanje;
                p.potvrda = crypto.randomUUID();
                return callback({ uspeh: true, potvrda: p.potvrda, pregled });
            }
            const spajanje = p.cilj && izbor === 'potvrdi' && p.potvrda && p.potvrda === podaci.potvrda;
            const posebno = p.cilj && izbor === 'odvojeno';
            if (!spajanje && !posebno && (p.cilj || izbor !== 'povezi'))
                return callback({ uspeh: false, kod: 'POTREBNA_POTVRDA' });

            p.uToku = true;
            if (!posebno) {
                proveriObaProfila(p);
                for (const id of [p.gost, p.cilj].filter(Boolean)) {
                    if (povezivanjeUToku.has(id)) throw greskaSaKodom('DRUGA_SESIJA', 'Zauzet profil');
                    povezivanjeUToku.add(id);
                    zauzeti.push(id);
                }
            }
            if (spajanje) {
                await izvrsiSpajanje(p, () => proveriObaProfila(p));
            } else if (!posebno) {
                if(await privatnost.blokiran('google',p.uid)) throw Error('Nedavno obrisan nalog');
                const gost = await Igrac.findById(p.gost);
                proveriGosta(p);
                proveriPrenos(gost);
                const vezan = await Igrac.findOneAndUpdate(
                    { _id: p.gost, googleUid: null, spojenUPlayerId: null, soloRezervacija:null,
                      'redPuta.0':{$exists:false}, cloudRevizija:gost.cloudRevizija, revizijaTokena:gost.revizijaTokena,
                      $nor:[{'dnevniIzazov.status':'u_toku','dnevniIzazov.odigrano':{$ne:true},'dnevniIzazov.rokAt':{$gt:Date.now()}}] },
                    { $set: { googleUid: p.uid, poslednjaGoogleOdluka: p.id }, $unset: { uredjajGosta: 1 } }, { returnDocument: 'after' });
                if (!vezan) throw new Error('Profil promenjen');
            }
            // Nova veza ne prima zakašnjele događaje gosta. Pristup je jednokratan.
            const pristup = crypto.randomUUID();
            pristupiGoogleProfilu.set(pristup, { uid: p.uid, id: p.cilj || p.gost, istice: Date.now() + 60000 });
            setTimeout(() => pristupiGoogleProfilu.delete(pristup), 60000).unref();
            p.odgovor = { uspeh: true, pristup };
            zavrsiSesiju();
            callback(p.odgovor);
        } catch (error) {
            if (['PROMENJEN_PREGLED','SOLO_CEKA','DNEVNI_CEKA','ISHOD_CEKA','DRUGA_SESIJA'].includes(error?.kod))
                return callback({uspeh:false, kod:error.kod});
            callback({ uspeh: false, poruka: 'Povezivanje nije potvrđeno. Prijavi se ponovo da proveriš stanje profila.' });
        } finally {
            for (const id of zauzeti) povezivanjeUToku.delete(id);
            p.uToku = false;
        }
    });

    socket.on('preuzmiGoogleProfil', async ({ pristup } = {}, callback = () => {}) => {
        const ulaz = pristupiGoogleProfilu.get(pristup);
        if (!ulaz || ulaz.istice < Date.now() || onlineIgraci[socket.id])
            return callback({ uspeh: false });
        pristupiGoogleProfilu.delete(pristup);
        try {
            const cilj = await Igrac.findById(ulaz.id);
            if (socket.disconnected || socket.odjavljen || onlineIgraci[socket.id] || ulaz.istice <= Date.now() || !cilj || cilj.googleUid !== ulaz.uid || !dozvoljenaPrijava(cilj)) throw new Error('Profil promenjen');
            prijaviOnlineIgraca(socket, cilj);
            sesije.potvrdiGoogle(socket,cilj);
            callback({ uspeh: true, profil: podaciProfilaZaKlijenta(cilj) });
        } catch {
            callback({ uspeh: false });
        }
    });

    // Jedna prethodno potvrđena Google prijava važi samo na istoj vezi.
    socket.on('registrujGoogleProfil', async (podaci = {}, cb = () => {}) => {
        const n = socket.data.noviGoogle;
        const vazi = () => n && n === socket.data.noviGoogle && n.id === podaci?.registracija
            && n.istice > Date.now() && !socket.odjavljen && !socket.disconnected && !onlineIgraci[socket.id];
        const istek = { uspeh:false, kod:'GOOGLE_NONCE_NEISPRAVAN' };
        if (!vazi() || n.uToku) return cb(istek);
        n.uToku = true;
        try {
            if(await privatnost.blokiran('google',n.uid)) return cb({uspeh:false,poruka:'Nalog je nedavno obrisan. Pokušaj ponovo za 24 sata.'});
            const podaciProfila = await Gost.proveriGoogleRegistraciju(Igrac, podaci, DOZVOLJENI_AVATARI, CHAT_BLOKIRANI_IZRAZI);
            if (!vazi()) return cb(istek);
            if (!podaciProfila.uspeh) return cb(podaciProfila);
            const potvrdaUslova=usloviIgre.zapis(podaci.uslovi);
            if(!potvrdaUslova) return cb(usloviIgre.odbij());
            let igrac;
            try {
                igrac = await Igrac.create({ ...podaciProfila.polja, googleUid:n.uid, ...potvrdaUslova });
            } catch (greska) {
                if (greska.code !== 11000) throw greska;
                // Drugi zahtev je možda već završio registraciju. Nikada ne prepisuj profil.
                igrac = await Igrac.findOne({ googleUid:n.uid });
                if (!igrac) return cb({ uspeh:false, kod:'NADIMAK_ZAUZET', poruka:'Taj nadimak je već zauzet.' });
            }
            if (!vazi() || igrac.spojenUPlayerId) return cb(istek);
            potrosiGoogleNonce(socket);
            prijaviOnlineIgraca(socket, igrac);
            sesije.potvrdiGoogle(socket,igrac);
            cb({ uspeh:true, profil:podaciProfilaZaKlijenta(igrac) });
        } catch {
            cb({ uspeh:false, kod:'GRESKA_SERVERA', poruka:'Prijavi se ponovo preko Google naloga da proveriš registraciju.' });
        } finally { n.uToku = false; }
    });

    // --- DIREKTNA PRIJAVA POSTOJEĆEG GOOGLE PROFILA ---
    socket.on('prijavaGoogleNaloga', async (podaci = {}, callback = () => {}) => {
        try {
            const zahtev = socket.data.googleNonce;
            const googleUid = await potvrdiGoogleIdentitet(podaci, socket);
            const igrac = await Igrac.findOne({ googleUid });
            if (zahtev !== socket.data.googleNonce || zahtev?.isticeAt <= Date.now() || socket.odjavljen || socket.disconnected)
                return callback({ uspeh:false, kod:'GOOGLE_NONCE_NEISPRAVAN' });
            if (!igrac) {
                if (onlineIgraci[socket.id]) return callback({ uspeh:false, kod:'POGRESAN_PROFIL' });
                const blokiran = await proveraBrisanjaGoogle(googleUid,podaci.lokalniId);
                if (zahtev !== socket.data.googleNonce || zahtev?.isticeAt <= Date.now() ||
                    socket.odjavljen || socket.disconnected || onlineIgraci[socket.id])
                    return callback({ uspeh:false, kod:'GOOGLE_NONCE_NEISPRAVAN' });
                if (blokiran) {
                    potrosiGoogleNonce(socket);
                    return callback(blokiran);
                }
                const registracija = crypto.randomUUID();
                delete socket.data.googleNonce;
                // Identitet je već potvrđen. Za nadimak i avatar važi zaseban rok
                // na istoj vezi, bez produženja ili ponovne upotrebe nonce-a.
                socket.data.noviGoogle = { uid:googleUid, id:registracija, istice:Date.now() + 5 * 60 * 1000 };
                return callback({ uspeh:false, kod:'GOOGLE_PROFIL_NIJE_PRONADJEN', registracija });
            }

            if (!dozvoljenaPrijava(igrac) || igrac.spojenUPlayerId) return callback({ uspeh: false, kod: 'POGRESAN_PROFIL' });
            osigurajIdentitetIgraca(igrac);
            igrac.poslednjaPrijava = new Date();
            await igrac.save();
            if (socket.odjavljen || socket.disconnected || !dozvoljenaPrijava(igrac) || zahtev !== socket.data.googleNonce || zahtev?.isticeAt <= Date.now())
                return callback({ uspeh:false, kod:'GOOGLE_NONCE_NEISPRAVAN' });
            potrosiGoogleNonce(socket);
            prijaviOnlineIgraca(socket, igrac);
            sesije.potvrdiGoogle(socket,igrac);
            const potvrdjenaOdluka = Boolean(podaci.odluka && igrac.poslednjaGoogleOdluka === podaci.odluka);
            callback({ uspeh:true, potvrdjenaOdluka, profil:podaciProfilaZaKlijenta(igrac) });
        } catch (error) {

            callback({
                uspeh: false,
                kod: error && error.kod ? error.kod : "GRESKA_SERVERA",
                poruka: "Google prijava trenutno nije dostupna."
            });
        }
    });

    // Stare verzije aplikacije više ne mogu prisvojiti postojeći nadimak bez vlasničkog ključa.
    socket.on('prijavaNadimka', (ime, callback = () => {}) => {
        callback({
            uspeh: false,
            kod: "AZURIRANJE_OBAVEZNO",
            poruka: "Ažuriraj aplikaciju i kreiraj svoj zaštićeni profil."
        });
    });

    socket.on('preuzmiBonusMeca', async (podaci, callback = () => {}) => {
        const profil = onlineIgraci[socket.id];
        const { partijaId, mnozilac: izPotvrde } = podaci || {};
        // Ranije sačuvane potvrde proveravamo pod izvornom oznakom, uz sadašnje stope.
        const mnozilac = izPotvrde === 5 ? 2 : izPotvrde === 10 ? 3 : izPotvrde;
        if (!profil?.bazaId || (podaci?.playerId && podaci.playerId !== profil.playerId))
            return callback({ uspeh: false, kod: 'POGRESAN_PROFIL' });
        if (typeof partijaId !== 'string' || !partijaId || ![2, 3].includes(mnozilac))
            return callback({ uspeh: false, kod: 'NEMA_PRAVA' });
        try {
            const upis = await dodajKvartalnePojmoveZaIgraca(profil.bazaId, 0, '', {
                partijaId, mnozilac, izPotvrde, potvrda: podaci.potvrda, playerId: profil.playerId
            });
            if (upis?.kod) return callback({ uspeh: false, kod: upis.kod });
            const zapis = upis?.igrac.bonusiMeceva.find(b => b.partijaId === partijaId);
            if (!zapis?.mnozilac || onlineIgraci[socket.id] !== profil) return callback({ uspeh: false });
            for (const online of Object.values(onlineIgraci)) {
                if (online.playerId === profil.playerId) {
                    io.to(online.id).emit('osveziMojeKvartalnePodatke', { ...upis.statistika, bonusProfil: profil.playerId });
                }
            }
            callback({
                uspeh: true, partijaId, playerId: profil.playerId, duplikat: upis.duplikat,
                osnovica: zapis.osnovica, mnozilac: zapis.mnozilac, samoUkupno: !!zapis.samoUkupno, statistika: upis.statistika
            });
        } catch (error) {
            console.error('Greška pri upisu bonusa meča');
            callback({ uspeh: false });
        }
    });

    socket.on('dodajPojmove', async (podaci, callback = () => {}) => {
        const prijavljeniIgrac = onlineIgraci[socket.id];
        if (!prijavljeniIgrac) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
        }

        if (podaci?.playerId && podaci.playerId !== prijavljeniIgrac.playerId)
            return callback({ uspeh: false, kod: 'POGRESAN_PROFIL' });
        const brojPojmova = Number(typeof podaci === "number" ? podaci : podaci && podaci.broj);
        const dogadjajId = typeof podaci === "object" && typeof podaci.dogadjajId === "string"
            ? podaci.dogadjajId.trim()
            : "";

        if (!Number.isInteger(brojPojmova) || brojPojmova < 0 || brojPojmova > 7 ||
            (brojPojmova === 0 && !dogadjajId.startsWith('solo_'))) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_BROJ_POJMOVA" });
        }
        const solo = /^(solo_[a-zA-Z0-9_-]{8,80}):r[1-6]$/.exec(dogadjajId);
        const ranijiSolo = /^partija_[a-z0-9]+_[a-z0-9]+:r[1-6]$/.test(dogadjajId);
        try {
            if (!solo) {
                // Stari online klijenti mogu samo proveriti potvrdu serverskog rezultata.
                if (ranijiSolo || /^online_[a-zA-Z0-9_-]+:r[1-6]$/.test(dogadjajId)) {
                    const igrac = await Igrac.findById(prijavljeniIgrac.bazaId);
                    if (igrac?.kvartalniObradjeniDogadjaji?.includes(dogadjajId))
                        return callback({ uspeh: true, duplikat: true, statistika: stanjePuta(igrac) });
                }
                return callback({ uspeh: false, kod: 'NEISPRAVAN_DOGADJAJ' });
            }
            const naplata = await Igrac.findById(prijavljeniIgrac.bazaId, 'soloNaplate soloKvartali spojenUPlayerId');
            if (naplata?.spojenUPlayerId || !naplata?.soloNaplate?.includes(solo[1]))
                return callback({ uspeh: false, kod: 'NEPLACENA_PARTIJA' });
            const izvor = naplata.soloKvartali?.find(p => p.id === solo[1])?.ciklus || null;
            const upis = await dodajKvartalnePojmoveZaIgraca(prijavljeniIgrac.bazaId, brojPojmova, dogadjajId, null, izvor);
            if (upis?.kod) return callback({ uspeh: false, kod: upis.kod });
            if (!upis) return callback({ uspeh: false, kod: "PROFIL_NIJE_PRONADJEN" });
            const { statistika, duplikat } = upis;
            if (solo) {
                const runde = Array.from({ length: 6 }, (_, i) => solo[1] + ':r' + (i + 1));
                if (runde.every(id => upis.igrac.kvartalniObradjeniDogadjaji?.includes(id)) &&
                    runde.some(id => !upis.igrac.prazneSoloRunde?.includes(id))) {
                    const p = await nagradiPartiju(prijavljeniIgrac.bazaId, solo[1], datumIdBeograd(), 20);
                    if (p) Object.assign(statistika, { dukati: p.dukati, revizijaPuta: p.cloudRevizija });
                }
            }
            socket.emit('osveziMojeKvartalnePodatke', statistika);
            callback({ uspeh: true, duplikat, statistika });
        } catch (error) {
            console.error('Greška pri upisu kvartalnih pojmova');
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    socket.on('upisiPobedu', async (callback = () => {}) => {
        const onlineIgrac = onlineIgraci[socket.id];
        if (!onlineIgrac) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
        }

        const zavrsenaSoba = Object.values(sobe).find(soba =>
            soba.status === 'zavrsena'
            && soba.igraci.some(igrac => igrac.playerId === onlineIgrac.playerId)
            && (soba.ucesniciMeca || []).some(igrac => igrac.playerId === onlineIgrac.playerId)
        );
        if (!zavrsenaSoba) {
            return callback({ uspeh: false, kod: "MEC_NIJE_PRONADJEN" });
        }

        try {
            const pobednici = zavrsenaSoba.pobednikPlayerIds || odrediPobednikeMeca(zavrsenaSoba);
            await upisiOdigranOnlineMec(zavrsenaSoba, pobednici);
            if (!pobednici.includes(onlineIgrac.playerId)) {
                return callback({ uspeh: false, kod: "IGRAC_NIJE_POBEDNIK" });
            }
            callback({ uspeh: true });
        } catch (error) {
            console.error('Greška pri kompatibilnom upisu pobede');
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    // --- TRAŽENJE GLOBALNE I PRIJATELJSKE TOP LISTE ---
    socket.on('rang:lista', async (zahtev, potvrdi) => {
        const profil = onlineIgraci[socket.id];
        if (typeof potvrdi !== 'function') return;
        if (!profil) return potvrdi({ greska: true });
        try {
            const rezultat = await metrika.posao('rang', () => ucitajStranicuRanga(profil, zahtev));
            if (onlineIgraci[socket.id] !== profil) return potvrdi({ greska: true });
            potvrdi({ ...rezultat, playerId: profil.playerId });
        } catch { potvrdi({ greska: true }); }
    });

    socket.on('traziTopListu', async (igra, potvrdi) => {
        // Stariji klijenti i dalje očekuju Zemljopis kroz zaseban događaj.
        const odgovori = typeof potvrdi === 'function' ? potvrdi : data => socket.emit('topListaOdgovor', data);
        try {
            const profil = onlineIgraci[socket.id];
            if (!profil) return odgovori({ greska: true });
            const rezultat = await ucitajTopListu(profil.bazaId, igra);
            odgovori(onlineIgraci[socket.id] === profil ? rezultat : { greska: true });
        } catch (err) {
            console.error('Greška pri povlačenju top liste');
            odgovori({ greska: true });
        }
    });

    socket.on('traziPrijateljeNaPutu', async (id, callback) => {
        if (typeof id === 'function') { callback = id; id = null; }
        if (typeof callback !== 'function') return;
        const profil = onlineIgraci[socket.id];
        if (!profil) return callback([]);
        try {
            const lista = await prijateljiNaPutu(profil.bazaId, id);
            callback(onlineIgraci[socket.id] === profil ? lista : []);
        } catch (error) {
            console.error('Greška pri učitavanju prijatelja na putu');
            callback([]);
        }
    });

    socket.on('potvrdiProslavuPuta', async (p, callback) => {
        if (typeof callback !== 'function') return;
        const profil = onlineIgraci[socket.id];
        if (!profil || profil.playerId !== p?.playerId || p.ciklus !== oznakaKvartala())
            return callback({ uspeh: false });
        try {
            // Proslava samo čita osvojeni trofej. Ne obrađuje ponovo nagradu.
            const uslov = { _id: profil.bazaId, playerId: profil.playerId,
                spojenUPlayerId: null, sezonskiCiklus: p.ciklus, trofejiPuta: p.ciklus,
                proslavePuta: { $ne: p.ciklus } };
            const sada = Date.now();
            const slobodno = [{ 'rezervacijaProslave.ciklus': { $ne: p.ciklus } },
                { 'rezervacijaProslave.do': { $lte: sada } }];
            if (p.faza != null && (typeof p.zahtev !== 'string' || !/^[a-zA-Z0-9-]{12,80}$/.test(p.zahtev)))
                return callback({ uspeh: false });
            if (p.faza === 'rezervisi') {
                const r = await Igrac.updateOne({ ...uslov, $or: [...slobodno, { 'rezervacijaProslave.zahtev': p.zahtev }] },
                    { $set: { rezervacijaProslave: { ciklus: p.ciklus, zahtev: p.zahtev, do: sada + 30000 } } });
                if (onlineIgraci[socket.id] !== profil) return callback({ uspeh: false });
                if (r.matchedCount) return callback({ uspeh: true });
                return callback({ uspeh: false, ponovi: !!(await Igrac.exists(uslov)) });
            }
            if (p.faza === 'prikazano') {
                uslov['rezervacijaProslave.ciklus'] = p.ciklus;
                uslov['rezervacijaProslave.zahtev'] = p.zahtev;
            } else if (p.faza == null) uslov.$or = slobodno; // Stariji klijenti.
            else return callback({ uspeh: false });
            const upis = await Igrac.updateOne(uslov, {
                $addToSet: { proslavePuta: p.ciklus }, $unset: { rezervacijaProslave: 1 }
            });
            callback({ uspeh: onlineIgraci[socket.id] === profil && upis.modifiedCount === 1 });
        } catch { callback({ ponovi: true }); }
    });

    socket.on('put:osveziProfil', () => {
        osveziKvartalnePodatkeZaSocket(socket.id).catch(() => {});
    });

    socket.on('traziKvartalneListe', async (callback = () => {}) => {
        try {
            const profil = onlineIgraci[socket.id];
            if (!profil) return callback({ uspeh: false });
            const podaci = await napraviKvartalneListe(profil.playerId);
            if (onlineIgraci[socket.id] !== profil) return callback({ uspeh: false });
            socket.emit('kvartalnaTopListaServer', podaci);
            await osveziKvartalnePodatkeZaSocket(socket.id);
            callback({ uspeh: true, ciklus: podaci.ciklus });
        } catch (error) {
            console.error('Greška pri učitavanju kvartalnih lista');
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    cekaonice.povezi(socket);

    // Nastavak već odobrenog početka meča važi samo za isti sastav sobe.
    socket.on('nastaviPosleDopune', kod => {
        const soba = sobe[kod];
        const ceka = soba?.cekaDopunu;
        if (ceka?.id !== socket.id || soba.status !== 'cekanje' || soba.trenutnaRunda !== 0) return;
        if (soba.rokDopune && Date.now() >= soba.rokDopune) return cekaonice.zatvori(soba, 'Vreme za dopunu je isteklo.');
        if (ceka.igraci.length !== soba.igraci.length || !ceka.igraci.every(p => soba.igraci.includes(p))) return;
        return zapocniRunduUSobi(soba, io);
    });

    // --- 4. ODGOVORI I SLEDEĆA RUNDA ---
    socket.on('posaljiOdgovore', (podaci, cb) => {
        const { kodSobe, odgovori, efekat, runda, rundaId } = podaci || {};
        const soba = sobe[kodSobe];
        const potvrdi = (uspeh, duplikat = false) => {
            if (typeof cb === 'function') cb({ kodSobe, rundaId, uspeh, duplikat });
        };
        if (!soba || runda !== soba.trenutnaRunda || !rundaId || rundaId !== soba.rundaId)
            return potvrdi(false);
        const igrac = soba.igraci.find(i => i.id === socket.id);
        if (!igrac) return potvrdi(false);
        const ocisceniOdgovori = {};
        for (const { id } of DNEVNI_KATEGORIJE)
            ocisceniOdgovori[id] = typeof odgovori?.[id] === 'string' ? odgovori[id].trim().slice(0,80) : '';
        const prethodni = soba.odgovoriOveRunde.find(o => o.idIgraca === socket.id);
        if (prethodni) {
            const isto = require('node:util').isDeepStrictEqual(prethodni.odgovori, ocisceniOdgovori);
            return potvrdi(isto,isto);
        }
        if (soba.status !== 'u_igri' || soba.rundaZakljucena || igrac.spremniOdgovori ||
            Date.now() < soba.pocetakRundeAt || Date.now() > soba.krajRundeAt + MREZNA_REZERVA_NAKON_RUNDE_MS ||
            !povratak.proveri(igrac)) return potvrdi(false);
        povratak.skiniPozadinu(igrac.playerId);
        igrac.spremniOdgovori = true;
        const provereniEfekat = potvrdiEfekatRunde(onlineIgraci[socket.id], igrac, efekat || odgovori?.__efekat);
        soba.odgovoriOveRunde.push({ idIgraca:socket.id, ime:igrac.ime, odgovori:ocisceniOdgovori, efekat:provereniEfekat });
        potvrdi(true);
        if (soba.igraci.every(i => i.spremniOdgovori)) zavrsiRunduUSobi(soba, "svi_odgovorili");
    });

    socket.on('spremanZaSledecuRundu', (prviArgument, dodatniPodaci = {}) => {
        const podaci = typeof prviArgument === 'string'
            ? { ...dodatniPodaci, kodSobe: prviArgument }
            : (prviArgument || {});
        const kodSobe = podaci.kodSobe;
        const soba = sobe[kodSobe];
        if (soba) {
            if (podaci.runda !== undefined && Number(podaci.runda) !== soba.trenutnaRunda) return;
            if (podaci.rundaId && podaci.rundaId !== soba.rundaId) return;

            const igrac = soba.igraci.find(i => i.id === socket.id);
            if (igrac) {
                igrac.spremniZaSledecuRundu = true;
                proveriIPokreniSledecuRundu(soba);
            }
        }
    });

    socket.on('upisiIshodOnlineMeca', async (podaci = {}, callback = () => {}) => {
        const onlineIgrac = onlineIgraci[socket.id];
        const kodSobe = String(podaci.kodSobe || "");
        const partijaId = String(podaci.partijaId || "");
        const soba = sobe[kodSobe];

        if (!onlineIgrac || !soba || soba.status !== 'zavrsena' || soba.partijaId !== partijaId) {
            return callback({ uspeh: false, kod: "MEC_NIJE_PRONADJEN" });
        }

        const ucesnik = (soba.ucesniciMeca || [])
            .some(igrac => igrac.playerId === onlineIgrac.playerId);
        const zavrsioMec = soba.igraci
            .some(igrac => igrac.playerId === onlineIgrac.playerId);
        if (!ucesnik || !zavrsioMec) {
            return callback({ uspeh: false, kod: "IGRAC_NIJE_ZAVRSIO_MEC" });
        }

        try {
            const rang = !!soba.zavrseneSveRunde && ['javna','poziv'].includes(soba.tipSobe);
            const n = soba.serverPoeni?.[onlineIgrac.playerId];
            let nov = false;
            const noviUpis = (s, upisi) => upisi[s.igraci.filter(i => i.bazaId && i.playerId)
                .findIndex(i => i.playerId === onlineIgrac.playerId)] === true;
            const vazi = rang && Number.isSafeInteger(n) && n > 0 && n <= MAKSIMALNO_POENA_PO_MECU;
            if (soba.rezervacija) {
                const zapis = ishodi.poslovi().find(z => z.rezervacija === soba.rezervacija)
                    || rezervniIshodi.get(soba.rezervacija);
                if (zapis) nov = noviUpis(zapis, await obradiIshod(zapis));
            } else {
                await upisiOdigranOnlineMec(soba, soba.pobednikPlayerIds || odrediPobednikeMeca(soba));
                if (rang) {
                    const ranije = !!soba.topListaPromise;
                    const upisi = await upisiTopListuZavrseneSobe(soba);
                    nov = !ranije && noviUpis(soba, upisi);
                }
            }
            const potvrdjen = vazi && !!await Igrac.exists({ _id: onlineIgrac.bazaId,
                spojenUPlayerId: null, topListaObradjeniMecevi: partijaId });
            callback({ uspeh: !vazi || potvrdjen, poeniUpisani: potvrdjen, racunaSeZaTopListu: rang,
                statusRanga: !rang ? 'van_ranga' : !vazi ? (n === 0 ? 'bez_poena' : 'nevazeci')
                    : !potvrdjen ? 'cekanje' : nov ? 'upisano' : 'vec_obradjeno' });
        } catch (error) {
            console.error('Greška pri upisu ishoda online meča');
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    // --- 6. NAPUŠTANJE I DISCONNECT ---
    socket.on('napustiSobu', d => ukloniIgracaIzSoba(socket, 'napustio', d?.sobaId));

    // Odjavljena veza se više ne koristi, čak ni za isti nalog.
    socket.on('pozadinaRunde', podaci => {
        const p = onlineIgraci[socket.id];
        const i = p && aktivanMec(p.playerId)?.igraci.find(x => x.id === socket.id);
        if (i) povratak.pozadina(p, podaci, razlog => {
            const trenutni = io.sockets.sockets.get(i.id) || socket;
            if (kvizSobe[aktivanMec(p.playerId)?.id]) ukloniIgracaIzKvizSoba(trenutni, razlog);
            else ukloniIgracaIzSoba(trenutni, razlog);
        });
    });
    function zavrsiSesiju(prekid = false) {
        if (socket.odjavljen) return;
        socket.odjavljen = true;
        potrosiGoogleNonce(socket);
        const dokaz = socket.dokazVeze;
        const n = nastavciVeze.get(dokaz);
        if (n?.socket === socket) {
            if (!prekid) nastavciVeze.delete(dokaz);
            else {
                sesije.aktivnost(socket,true);
                n.sesija=socket.data.trajnaSesija;
                sacuvajNastavakVeze(dokaz, n);
            }
        }
        kvizPozivi.prekini(socket);
        const p = onlineIgraci[socket.id];
        cekaonice.prekini(p);
        const napusti = razlog => {
            ukloniIgracaIzSoba(socket, razlog);
            ukloniIgracaIzKvizSoba(socket, razlog);
        };
        ukloniIzKvizReda(socket.id);
        if (!prekid || !povratak.prekini(p, napusti)) napusti(prekid ? 'diskonekt' : 'napustio');
        else {
            // Nova veza može biti potvrđena pre nego što stara prijavi prekid.
            const nova = Object.values(onlineIgraci).find(x => x.playerId === p.playerId &&
                x.id !== socket.id && x.cekaPrenos);
            const veza = nova && io.sockets.sockets.get(nova.id);
            if (veza) povratak.vrati(veza);
        }

        chatPravilaPrihvacenaUTestSesiji.delete(socket.id);
        pratiociStatusa.delete(p);
        delete onlineIgraci[socket.id];
        io.emit('azurirajBrojOnline', brojJedinstvenihOnlineIgraca());
    }

    socket.on('disconnect', () => zavrsiSesiju(true));
    socket.on('odjaviProfil', async (potvrdi = () => {}) => {
        const ref=socket.data.trajnaSesija;
        zavrsiSesiju();
        let uspeh=true;
        if (ref) {
            try { await sesije.opozovi(ref); }
            catch { uspeh=false; }
        }
        if (typeof potvrdi === 'function') potvrdi({ uspeh });
    });
    socket.use?.(([dogadjaj, ...args], dalje) => {
        if (dogadjaj!=='odjaviProfil' && !socket.odjavljen && !sesije.aktivnost(socket)) {
            zavrsiSesiju();
            socket.emit('isteklaGoogleSesija');
            if (typeof args.at(-1)==='function') args.at(-1)({uspeh:false,kod:'PONOVNA_PRIJAVA'});
            return;
        }
        if (['kviz:traziMec','kviz:trening','traziJavnuSobu','kreirajSobuIPozovi'].includes(dogadjaj)) {
            const id = onlineIgraci[socket.id]?.playerId;
            if (!id || zauzetProfil(id)) {
                if (typeof args.at(-1) === 'function') args.at(-1)({ uspeh: false, poruka: 'Proveri vezu ili aktivan meč.' });
                return;
            }
        }
        if (dogadjaj!=='odjaviProfil' && privatnost.brisanje.has(onlineIgraci[socket.id]?.playerId)) {
            if(typeof args.at(-1)==='function') args.at(-1)({uspeh:false,kod:'BRISANJE_U_TOKU'});
            return;
        }
        if (dogadjaj === 'odjaviProfil' || dogadjaj === 'poveziGoogleNalog'
            || (!socket.odjavljen && !socket.data.ponudaGoogle?.uToku)) dalje();
    });

    function ukloniIgracaIzSoba(socket, razlog = "napustio", sobaId) {
        for (let kodSobe in sobe) {
            if (sobaId && kodSobe !== sobaId) continue;
            let soba = sobe[kodSobe];
            if (soba.status === 'cekanje') continue;
            const index = soba.igraci.findIndex(i => i.id === socket.id);

            if (index !== -1) {
                const igracKojiIzlazi = soba.igraci[index];
                if (soba.status === "u_igri") povratak.ukloni(igracKojiIzlazi);
                soba.igraci.splice(index, 1);

                socket.leave(kodSobe);
                const opisRazloga = opisRazlogaNapustanja(razlog);

                if (soba.status === 'zavrsena') {
                    if (!soba.igraci.length) {
                        ocistiTajmereSobe(soba);
                        delete sobe[kodSobe];
                    }
                    continue;
                }


                posaljiDogadjajSobe(soba, 'igrac_napustio', {
                    ime: igracKojiIzlazi.ime,
                    razlog: opisRazloga.kod,
                    razlogNaslov: opisRazloga.naslov,
                    razlogTekst: opisRazloga.tekst
                });
                io.to(kodSobe).emit('igracNapustioSobu', {
                    kodSobe,
                    ostaloIgraca: soba.igraci.length,
                    max: soba.maxIgraca,
                    ime: igracKojiIzlazi.ime,
                    uIgri: soba.status === 'u_igri',
                    javna: Boolean(soba.javna),
                    razlog: opisRazloga.kod,
                    _dogadjajSobe: true
                });

                if (soba.status === 'u_igri' && soba.igraci.length === 1) {
                    ocistiTajmereSobe(soba);
                    const zavrsi = () => {
                        const pobednik = soba.igraci[0];
                        soba.status = 'zavrsena';
                        soba.pobednikPlayerIds = pobednik.playerId ? [pobednik.playerId] : [];
                        posaljiDogadjajSobe(soba, 'automatska_pobeda', {
                            pobednikIme: pobednik.ime,
                            napustioIme: igracKojiIzlazi.ime,
                            razlog: opisRazloga.kod,
                            razlogTekst: opisRazloga.tekst
                        });
                        evidentirajKraj(soba);
                        if (!soba.rezervacija) rad.prati(upisiOdigranOnlineMec(soba, soba.pobednikPlayerIds)).catch(error => {
                            console.error('Greška pri upisu automatske pobede');
                        });
                        io.to(kodSobe).emit('pobedaZbogNapustanja', {
                            kodSobe,
                            pobednikIme: pobednik.ime,
                            napustioIme: igracKojiIzlazi.ime,
                            razlog: opisRazloga.kod,
                            _dogadjajSobe: true
                        });
                        ocistiTajmereSobe(soba);
                        delete sobe[kodSobe];
                    };
                    if (!povratak.odlozi(soba,zavrsi)) zavrsi();
                    break;
                }

                if (soba.igraci.length === 0) {
                    soba.status = 'zavrsena';
                    soba.pobednikPlayerIds = [];
                    evidentirajKraj(soba,'bez_pobednika');
                    if (!soba.rezervacija) void rad.prati(upisiOdigranOnlineMec(soba,[])).catch(() => {});
                    ocistiTajmereSobe(soba);
                    delete sobe[kodSobe]; 
                } else {
                    const sviPoslali = soba.igraci.every(i => i.spremniOdgovori);
                    if (sviPoslali && soba.status === 'u_igri' && soba.igraci.length > 0) {
                        zavrsiRunduUSobi(soba, "igrac_napustio");
                    }
                    proveriIPokreniSledecuRundu(soba);
                }
                break;
            }
        }
    }

    privatniCet?.povezi(socket,onlineIgraci);
    // --- 7. GLOBALNI CHAT ---
    // Identitet, pravila i moderacija se proveravaju na serveru. Klijent nikada
    // ne bira nadimak ni playerId poruke.
    socket.on('traziChatStatus', async (...args) => {
        const callback = vratiSocketCallback(...args);
        if(privatniCet && args[0]?.protokol!==28) return callback(azurirajCet());
        const igrac = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!igrac) return;
        // U internom režimu svako novo otvaranje četa ponovo prikazuje pravila.
        if (CHAT_TEST_UVEK_TRAZI_PRAVILA) chatPravilaPrihvacenaUTestSesiji.delete(socket.id);
        const status = chatStatusZaIgraca(igrac, Date.now(), socket.id);
        onlineIgraci[socket.id].citaChat = chatPristupJeDozvoljen(status);
        callback({ uspeh: true, status });
    });

    socket.on('prihvatiChatPravila', async (...args) => {
        const callback = vratiSocketCallback(...args);
        if(privatniCet ? args[0]?.protokol!==28 || args[0]?.verzijaPravila!==PRIVATNA_PRAVILA :
            !!args[0]?.verzijaPravila) return callback(azurirajCet());
        const igrac = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!igrac) return;

        try {
            if(privatniCet){
                if(igrac.chatBanovanAt || args[0]?.playerId!==igrac.playerId) return callback({uspeh:false,kod:'PRISTUP'});
                if(!igrac.privatniCetPravilaAt || igrac.privatniCetPravilaVerzija!==PRIVATNA_PRAVILA){
                    igrac.privatniCetPravilaAt=new Date();
                    igrac.privatniCetPravilaVerzija=PRIVATNA_PRAVILA;
                    await igrac.save();
                }
            } else if (!igrac.chatPravilaPrihvacenaAt) {
                igrac.chatPravilaPrihvacenaAt = new Date();
                await igrac.save();
            }
            if (onlineIgraci[socket.id]?.playerId !== igrac.playerId) return callback({ uspeh: false });
            if (CHAT_TEST_UVEK_TRAZI_PRAVILA) chatPravilaPrihvacenaUTestSesiji.set(socket.id, igrac.playerId);
            const svez = await ucitajChatIgracaIliOdgovori(socket, callback);
            if (!svez) return;
            const status = chatStatusZaIgraca(svez, Date.now(), socket.id);
            posaljiChatStatusIgracu(svez);
            callback({ uspeh: true, status });
        } catch (error) {
            console.error('Greška pri prihvatanju pravila četa');
            callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Pravila trenutno nije moguće sačuvati." });
        }
    });

    socket.on('traziIstorijuChata', async (...args) => {
        const callback = vratiSocketCallback(...args);
        if(privatniCet) return typeof callback==='function' && callback(azurirajCet());
        const igrac = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!igrac) return;

        const status = chatStatusZaIgraca(igrac, Date.now(), socket.id);
        onlineIgraci[socket.id].citaChat = chatPristupJeDozvoljen(status);
        const greska = chatGreskaZaStatus(status, false);
        if (greska) return callback({ uspeh: false, ...greska, status });

        ocistiIstekleChatPoruke();
        socket.emit('istorijaChata', istorijaChata);
        callback({ uspeh: true, status });
    });

    socket.on('posaljiGlobalnuPoruku', async (podaci = {}, callback = () => {}) => {
        if(privatniCet) return typeof callback==='function' && callback(azurirajCet());
        const igrac = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!igrac) return;

        const status = chatStatusZaIgraca(igrac, Date.now(), socket.id);
        const greskaStatusa = chatGreskaZaStatus(status);
        if (greskaStatusa) return callback({ uspeh: false, ...greskaStatusa, status });

        const tekst = normalizujChatTekst(podaci && podaci.tekst);
        if (!porukaChataJeValidna(tekst)) {
            return callback({ uspeh: false, kod: "CHAT_NEISPRAVNA_PORUKA", poruka: "Poruka mora imati od 1 do 180 znakova." });
        }
        const proveraSadrzaja = proveriChatSadrzaj(tekst);
        if (!proveraSadrzaja.dozvoljeno) return callback({ uspeh: false, ...proveraSadrzaja });

        const ogranicenje = proveriOgranicenjeChata(igrac.playerId, tekst);
        if (!ogranicenje.dozvoljeno) return callback({ uspeh: false, ...ogranicenje });

        const poruka = {
            id: crypto.randomUUID(),
            playerId: igrac.playerId,
            ime: igrac.nadimak,
            tekst: proveraSadrzaja.tekst,
            poslatoAt: new Date().toISOString()
        };
        if (proveraSadrzaja.maskirano) originalniTekstoviChatPoruka.set(poruka.id, tekst);
        ocistiIstekleChatPoruke();
        istorijaChata.push(poruka);
        if (istorijaChata.length > MAX_PORUKA_ISTORIJA) {
            const uklonjenaPoruka = istorijaChata.shift();
            if (uklonjenaPoruka) originalniTekstoviChatPoruka.delete(uklonjenaPoruka.id);
        }
        posaljiCitaocima('novaGlobalnaPoruka', poruka);
        callback({ uspeh: true, poruka });
    });

    socket.on('prijaviChatPoruku', async (podaci = {}, callback = () => {}) => {
        if(privatniCet) return typeof callback==='function' && callback(azurirajCet());
        const prijavitelj = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!prijavitelj) return;
        const greska = chatGreskaZaStatus(chatStatusZaIgraca(prijavitelj, Date.now(), socket.id), false);
        if (greska) return callback({ uspeh: false, ...greska });
        ocistiIstekleChatPoruke();
        const porukaId = typeof podaci.porukaId === "string" ? podaci.porukaId.trim() : "";
        const poruka = istorijaChata.find(stavka => stavka.id === porukaId);
        if (!poruka) return callback({ uspeh: false, kod: "CHAT_PORUKA_NIJE_PRONADJENA", poruka: "Poruka više nije dostupna za prijavu." });
        if (poruka.playerId === prijavitelj.playerId) {
            return callback({ uspeh: false, kod: "CHAT_SOPSTVENA_PORUKA", poruka: "Ne možeš prijaviti svoju poruku." });
        }

        try {
            await obrisiIstekleChatPrijave();
            await ChatPrijava.create({
                porukaId: poruka.id,
                prijavljeniPlayerId: poruka.playerId,
                prijavljeniNadimak: poruka.ime,
                prijaviteljPlayerId: prijavitelj.playerId,
                razlog: normalizujRazlogPrijave(podaci.razlog),
                tekst: originalniTekstoviChatPoruka.get(poruka.id) || poruka.tekst,
                prijavljenoAt: new Date()
            });

            const sada = new Date();
            const od = new Date(+sada - CHAT_PROZOR_PRIJAVA_MS);
            const cilj = await Igrac.findOne({ playerId: poruka.playerId });
            let automatskaMera = false;
            if (cilj && !cilj.chatBanovanAt && !(cilj.chatUmutkanDo > sada)) {
                const prag = new Date(Math.max(+od, +cilj.chatPrijaveOd || 0, +cilj.chatUmutkanDo || 0));
                const prijavitelji = await ChatPrijava.distinct('prijaviteljPlayerId', {
                    prijavljeniPlayerId: poruka.playerId, resenoAt: null, prijavljenoAt: { $gte: prag }
                });
                if (prijavitelji.length >= CHAT_AUTOMATSKI_MUTE_BROJ_PRIJAVA) {
                    const doKada = new Date(+sada + CHAT_AUTOMATSKI_MUTE_MS);
                    const izmenjen = await Igrac.findOneAndUpdate({
                        _id: cilj._id, chatBanovanAt: null, chatUmutkanDo: cilj.chatUmutkanDo || null,
                        chatPrijaveOd: cilj.chatPrijaveOd || null
                    }, { $set: { chatUmutkanDo: doKada, chatPrijaveOd: doKada } }, { returnDocument: 'after' });
                    if (izmenjen) {
                        automatskaMera = true;
                        posaljiChatStatusIgracu(izmenjen);
                    }
                }
            }
            callback({ uspeh: true, automatskaMera });
        } catch (error) {
            if (error && error.code === 11000) {
                return callback({ uspeh: false, kod: "CHAT_PRIJAVA_VEC_POSLATA", poruka: "Prijava za ovu poruku već je poslata." });
            }
            console.error('Greška pri prijavi chat poruke');
            callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Prijavu trenutno nije moguće poslati." });
        }
    });

    async function ovlasceniModerator(callback) {
        const moderator = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!moderator) return null;
        if (jeChatModerator(moderator) && chatPristupJeDozvoljen(chatStatusZaIgraca(moderator, Date.now(), socket.id))) return moderator;
        callback({ uspeh: false, kod: 'CHAT_NEMA_OVLASCENJE', poruka: 'Nemaš ovlašćenje za moderaciju četa.' });
        return null;
    }

    socket.on('pregledModeracije', async (podaci = {}, callback = () => {}) => {
        if(privatniCet) return typeof callback==='function' && callback(azurirajCet());
        const moderator = await ovlasceniModerator(callback);
        if (!moderator) return;
        const profil = onlineIgraci[socket.id];
        const strana = Number.isSafeInteger(podaci?.strana) && podaci.strana >= 0 ? podaci.strana : 0;
        try {
            let upit;
            if (podaci?.vrsta === 'mere') {
                upit = Igrac.find({ $or: [{ chatBanovanAt: { $ne: null } }, { chatUmutkanDo: { $gt: new Date() } }] },
                    'playerId nadimak chatBanovanAt chatUmutkanDo').sort({ _id: -1 });
            } else if (podaci?.vrsta === 'odluke') {
                upit = ChatOdluka.find({}, 'nadimak vreme akcija razlog stanje').sort({ _id: -1 });
            } else {
                upit = ChatPrijava.find({
                    resenoAt: podaci?.vrsta === 'resene' ? { $ne: null } : null,
                    prijavljenoAt: { $gte: new Date(Date.now() - CHAT_PRIJAVA_ZADRZAVANJE_MS) }
                }, 'porukaId prijavljeniPlayerId prijavljeniNadimak tekst razlog prijavljenoAt resenoAt odluka').sort({ _id: -1 });
            }
            const redovi = await upit.skip(strana * 20).limit(21).lean();
            if (profil !== onlineIgraci[socket.id] || !profil?.citaChat) return callback({ uspeh: false });
            callback({ uspeh: true, redovi: redovi.slice(0, 20), dalje: redovi.length > 20 });
        } catch {
            callback({ uspeh: false, poruka: 'Pregled trenutno nije dostupan.' });
        }
    });

    socket.on('moderirajChatIgraca', async (podaci = {}, callback = () => {}) => {
        if(privatniCet) return typeof callback==='function' && callback(azurirajCet());
        const moderator = await ovlasceniModerator(callback);
        if (!moderator) return;
        const profil = onlineIgraci[socket.id];
        const playerId = typeof podaci?.playerId === 'string' ? podaci.playerId.trim() : '';
        const akcija = podaci?.akcija;
        const porukaId = typeof podaci?.porukaId === 'string' ? podaci.porukaId.slice(0, 100) : '';
        const razlog = normalizujChatTekst(podaci?.razlog);
        if (!playerId || playerId === moderator.playerId || !['mute24h','ban','ukini','ukloni','odbaci'].includes(akcija)
            || !porukaChataJeValidna(razlog) || (!porukaId && ['ukloni','odbaci'].includes(akcija))) {
            return callback({ uspeh: false, kod: 'CHAT_NEISPRAVNA_MODERACIJA', poruka: 'Proveri izbor i obrazloženje.' });
        }
        try {
            const predmet = { porukaId, prijavljeniPlayerId: playerId };
            const cilj = await Igrac.findOne({ playerId });
            ocistiIstekleChatPoruke();
            const postoji = () => istorijaChata.some(p => p.id === porukaId && p.playerId === playerId);
            if (porukaId && !postoji() && !await ChatPrijava.exists(predmet)) return callback({ uspeh: false, poruka: 'Poruka više nije dostupna.' });
            const mera = ['ban','mute24h','ukini'].includes(akcija);
            if (mera && (!cilj || (cilj.chatBanovanAt && akcija === 'mute24h'))) {
                return callback({ uspeh: false, poruka: 'Mera nije dostupna za ovog igrača.' });
            }
            if (!profil?.citaChat || profil !== onlineIgraci[socket.id]) return callback({ uspeh: false });
            const zapis = await ChatOdluka.create({ moderator: moderator.playerId, playerId, nadimak: cilj?.nadimak, porukaId, akcija, razlog });
            let status;
            if (mera) {
                const sada = new Date();
                const doKada = akcija === 'mute24h' ? new Date(+sada + CHAT_AUTOMATSKI_MUTE_MS) : null;
                const izmenjen = await Igrac.findOneAndUpdate({
                    _id: cilj._id, chatBanovanAt: cilj.chatBanovanAt || null, chatUmutkanDo: cilj.chatUmutkanDo || null,
                    chatPrijaveOd: cilj.chatPrijaveOd || null
                }, { $set: {
                    chatUmutkanDo: doKada, chatPrijaveOd: doKada || sada,
                    chatBanovanAt: akcija === 'ban' ? sada : null,
                    chatBanovanRazlog: akcija === 'ban' ? razlog : ''
                } }, { returnDocument: 'after' });
                if (!izmenjen) {
                    zapis.stanje = 'nije primenjeno';
                    await zapis.save();
                    return callback({ uspeh: false, poruka: 'Stanje je promenjeno. Osveži pregled.' });
                }
                if(akcija==='ban' && privatniCet) await privatniCet.profili([izmenjen.playerId]);
                status = chatStatusZaIgraca(izmenjen);
                posaljiChatStatusIgracu(izmenjen);
            }
            if (akcija === 'ukloni' && postoji()) {
                istorijaChata.splice(istorijaChata.findIndex(p => p.id === porukaId), 1);
                originalniTekstoviChatPoruka.delete(porukaId);
                posaljiCitaocima('uklonjenaChatPoruka', porukaId);
            }
            if (porukaId) await ChatPrijava.updateMany({ ...predmet, resenoAt: null },
                { $set: { resenoAt: new Date(), odluka: akcija } });
            if(akcija==='ukini') await privatniCet?.ukini(playerId);
            if (akcija==='ukini') await ChatOdluka.updateMany({playerId,akcija:'ban',stanje:'primenjeno',resenoAt:null},
                {$set:{resenoAt:new Date()}});
            if (akcija!=='ban') zapis.resenoAt=new Date(Date.now()+(akcija==='mute24h'?CHAT_AUTOMATSKI_MUTE_MS:0));
            zapis.stanje = 'primenjeno';
            await zapis.save();
            callback({ uspeh: true, status });
        } catch {
            callback({ uspeh: false, kod: 'GRESKA_SERVERA', poruka: 'Odluka nije potvrđena. Osveži pregled pre ponavljanja.' });
        }
    });

    // Prijateljstva su vezana za profil, a potvrde za konkretnu sesiju.
    socket.on('traziOnlineIgrace', (d, cb) => {
        const ja = onlineIgraci[socket.id];
        const novi = typeof cb === 'function';
        if (!ja || (novi && (d?.playerId !== ja.playerId || !Number.isSafeInteger(d?.redni)))) {
            if (novi) cb({ uspeh:false });
            return;
        }
        const {oznaka} = sesijaListe(ja);
        const profili = javniProfili(ja);
        const prikaz = () => profili.map(p => ({oznaka:oznaka(p.playerId), ...osnovniPrikaz(p)}));
        if (!novi) return socket.emit('listaOnlineIgraca', prikaz());
        // Promena zauzetosti ne utiče na javnu listu niti na njen otisak.
        const verzija = oznaka(JSON.stringify(profili.map(p => [p.playerId,p.ime,p.avatar])));
        const odgovor = { uspeh:true, redni:d.redni, verzija };
        if (d.verzija === verzija) odgovor.nepromenjeno = true;
        else odgovor.igraci = prikaz();
        cb(odgovor);
    });
    const osveziVeze = id => osveziPrijateljeZaSocket(id).catch(() => {});
    socket.on('traziOsvezenjePrijatelja', async (...args) => {
        const ja = onlineIgraci[socket.id];
        const cb = vratiSocketCallback(...args);
        try {
            await metrika.posao('prijatelji', () => osveziPrijateljeZaSocket(socket.id, true));
            cb({ uspeh:!!ja && onlineIgraci[socket.id] === ja });
        } catch { cb({ uspeh:false }); }
    });
    function registrujVezu(ime, akcija) {
        socket.on(ime, async (d, cb) => {
            const ja = onlineIgraci[socket.id];
            if (typeof cb !== 'function') return;
            const vazi = () => socket.connected && ja && onlineIgraci[socket.id] === ja;
            if (!vazi()) return cb({uspeh:false,kod:'PROFIL_NIJE_PRIJAVLJEN'});
            const tip = akcija === 'odgovor' ? (d?.prihvaceno === true ? 'prihvati' :
                d?.prihvaceno === false ? 'odbij' : null) : akcija;
            const sesija = sesijaListe(ja);
            const osvezi = () => cb({uspeh:false,poruka:'Osveži listu igrača.'});
            let cilj, javni;
            if (ime === 'posaljiOfflineZahtev') {
                sesija.izbor.clear();
                const nadimak = typeof d === 'string' && ocistiNadimak(d);
                if (!nadimak || !nadimakJeIspravan(nadimak)) return cb({uspeh:false,poruka:'Unesi ispravan nadimak.'});
                if (Date.now() < (socket.sledecaPretragaImena || 0)) return cb({uspeh:false,poruka:'Sačekaj trenutak.'});
                socket.sledecaPretragaImena = Date.now()+1000;
                let izbor;
                try { izbor = await Gost.pronadjiIme(Igrac,nadimak); }
                catch { return cb({uspeh:false,poruka:'Pretraga nije uspela.'}); }
                if (!vazi()) return;
                if (!izbor.length) return cb({uspeh:false,poruka:'Igrač nije pronađen.'});
                if (izbor.length > 1) {
                    const kandidati = izbor.map(p => {
                        const izborId = crypto.randomUUID();
                        sesija.izbor.set(izborId,{id:p.playerId,rok:Date.now()+60000});
                        return {ime:p.ime,izborId};
                    });
                    return cb({uspeh:false,kod:'IZBOR_IMENA',izbor:kandidati});
                }
                cilj = {playerId:izbor[0].playerId};
            } else if (tip === 'posalji' && d?.izborId) {
                const kandidat = sesija.izbor.get(d.izborId);
                if (!kandidat || kandidat.rok <= Date.now()) return osvezi();
                sesija.izbor.clear();
                cilj = {playerId:kandidat.id};
            } else if (tip === 'posalji') {
                // Stari klijenti mogu poslati ranije poznat ID samo za vidljivog igrača.
                javni = javniProfili(ja).find(p => d?.oznaka ? sesija.oznaka(p.playerId) === d.oznaka : p.playerId === d?.playerId);
                if (!javni) return osvezi();
                cilj = {playerId:javni.playerId};
            } else {
                const potvrda = tip === 'potvrdi' && sesija.potvrda?.oznaka === d?.oznaka &&
                    sesija.potvrda?.rok > Date.now() ? sesija.potvrda.id : null;
                const id = d?.oznaka ? potvrda || sesija.veze.get(d.oznaka) :
                    d?.playerId || d?.playerIdPosiljaoca || d?.playerIdPrijatelja;
                if (typeof id !== 'string' || !id || id.length > 128) return osvezi();
                cilj = {playerId:id};
            }
            let r;
            try {
                const zahtevId = sesija.veze.get(d?.zahtevId) || d?.zahtevId;
                r = await odnosi.promeni(ja,cilj,tip,zahtevId,() => vazi() &&
                    (!javni || (onlineIgraci[javni.id] === javni && !javni.sakrivenNaMrezi)));
            }
            catch { return cb({uspeh:false,kod:'GRESKA_SERVERA',poruka:'Promena nije potvrđena. Osveži listu.'}); }
            if (r.uspeh && tip === 'obrisi') {
                if (privatniCet) {
                    try { await privatniCet.razdvoji(ja.playerId,r.cilj); }
                    catch {
                        for(const p of Object.values(onlineIgraci)) if(p.playerId===ja.playerId || p.playerId===r.cilj)
                            io.to(p.id).emit('chat:promenaPoziva',{playerId:p.playerId});
                        console.warn('Osvežavanje privatnih soba nije potvrđeno.');
                    }
                }
                cekaonice.razdvoji(ja.playerId,r.cilj);
                const aktivan = aktivanMec(ja.playerId);
                if (!aktivan || aktivan !== aktivanMec(r.cilj)) kvizPozivi.razdvoji(ja.playerId,r.cilj);
            }
            if (vazi()) {
                const {cilj:id, imePrijatelja, ...odgovor} = r;
                if (tip === 'obrisi') odgovor.imePrijatelja = imePrijatelja;
                if (odgovor.kod === 'POTVRDI_VEZU') {
                    odgovor.cilj = sesija.oznaka(id);
                    sesija.potvrda = {oznaka:odgovor.cilj,id,rok:Date.now()+60000};
                }
                if (odgovor.zahtevId?.startsWith('stari-')) odgovor.zahtevId = sesija.oznaka(odgovor.zahtevId);
                cb(odgovor);
            }
            for (const p of Object.values(onlineIgraci)) {
                if (p.playerId !== ja.playerId && p.playerId !== r.cilj) continue;
                if (p.playerId === r.cilj && r.kod === 'ZAHTEV_POSLAT')
                    io.to(p.id).emit('zahtevZaPrijateljstvo',{zahtevId:r.zahtevId});
                if (p.playerId === r.cilj && r.uspeh && akcija === 'odgovor')
                    io.to(p.id).emit('odgovorPrijateljstvo',{prihvaceno:tip==='prihvati',imePrijatelja:ja.ime});
                if (r.uspeh && tip === 'obrisi') sesijaListe(p).statusi?.clear();
                void osveziVeze(p.id);
            }
        });
    }
    registrujVezu('potvrdiJednostranuVezu','potvrdi');
    registrujVezu('posaljiOfflineZahtev','posalji');
    registrujVezu('posaljiZahtevZaPrijateljstvo','posalji');
    registrujVezu('odgovorNaZahtev','odgovor');
    registrujVezu('odgovorNaOfflineZahtev','odgovor');
    registrujVezu('povuciZahtev','povuci');
    registrujVezu('obrisiPrijatelja','obrisi');
});

// Nema klijentskog rutera. Nepoznata putanja ne sme isporučiti igru.
app.use(isporuka.nepoznato);

// Van opsega socket handlera da rok za obnovu ne zadržava staru konekciju.
function sacuvajNastavakVeze(dokaz, n) {
    n.socket = null;
    n.istice = Date.now() + 120000;
    n.tajmer = setTimeout(() => {
        if (nastavciVeze.get(dokaz) === n) nastavciVeze.delete(dokaz);
    }, 120000).unref();
}

const PORT = process.env.PORT || 3000;
if (!rezim.izolovan) {
    const zaustaviMerenje = metrika.pokreni(io, mongoose, stanjeOporavka, (brojevi, pragovi) => {
        // Samo zbirni brojevi i statičke kategorije, bez URL-ova, identiteta i sadržaja.
        globalThis.console[Object.keys(pragovi).length ? 'warn' : 'log']('Kapacitet 5 min', JSON.stringify({brojevi,pragovi}));
    });
    const oporavi = () => rad.prati(oporaviEkonomiju());
    const kvartal = () => rad.prati(proveriPromenuKvartala());
    mongoose.connection.on('connected', oporavi);
    mongoose.connection.on('connected', kvartal);
    const tajmeri = [ciscenjeChatPrijava, setInterval(proveriStatuse, 500), setInterval(kvartal, 15000),
        setInterval(ocistiOgranicenjaChata, 60000), setInterval(oporavi, 15000)];
    for (const t of tajmeri) t.unref();
    rad.signali({
        proces: process, io, baza: mongoose,
        upisi: () => [...upisiIshoda.values(), ...upisiPuta.values()],
        zaustavi() {
            privatniCet?.zaustavi();
            zaustaviMerenje();
            for (const t of tajmeri) clearInterval(t);
            mongoose.connection.off('connected', oporavi);
            mongoose.connection.off('connected', kvartal);
        }
    });
    if(privatniRezim) io.use((_socket,next)=>next(cetSpreman()?undefined:new Error('Servis nije spreman.')));
    void poveziBazu();
    void kvartal();
    void oporavi();
    server.listen(PORT, rezim.razvoj ? '127.0.0.1' : undefined, () => {
        if (process.env.ZEMLJOPIS_INTEGRACIJA) {
            const potvrdi = () => process.send?.({ spreman: true });
            if (mongoose.connection.readyState === 1) potvrdi();
            else mongoose.connection.once('connected', potvrdi);
        }
        console.log('Server je pokrenut.');
    });
}

module.exports.dnevniTestApi = {
    dozvoliDnevniTrening,
    VREMENSKA_ZONA_IGRE,
    DNEVNI_KATEGORIJE,
    datumIdBeograd,
    datumLabelaBeograd,
    pomeriDatumId,
    napraviDnevneZadatke,
    napraviDnevnePojmove,
    proveriDnevneZadatke,
    bonusZaDnevniNiz,
    izracunajDnevniNiz,
    normalizujDnevneOdgovore,
    napraviIstekliDnevniRezultat
};

module.exports.topListaTestApi = {
    stranicaRanga, istorijaRanga, MAKS_KVIZ, upisiRezultateKviza, upisiKvizTopListu,
    upisiPoeneTopListe,
    ucitajTopListu,
    oznakePeriodaTopListe,
    MAKSIMALNO_POENA_PO_MECU,
    raspodeliPoeneZaPojmove,
    spojiServerskiNapredakProfila,
    odrediPobednikeMeca,
    playerIdsZaUpisOnlineMeca
};

async function pripremiPrivatniServis(){
    if(!privatniRezim || privatniCet || rad.gasenje) return;
    try{
        const {transakcija}=await require('./chat-baza').povezi(mongoose.connection,Igrac);
        if(!rad.gasenje) pokreniPrivatniCet(transakcija,Date.now);
    }catch{
        console.error('Privatni čet nije spreman. Proveri transakcije, kolekcije i indekse.');
        setTimeout(pripremiPrivatniServis,30000).unref();
    }
}
function pokreniPrivatniCet(transakcija,sat){
        privatniCet?.zaustavi();
        privatniCet = require('./chat-sobe').servis({
            sankcionisi:posaljiChatStatusIgracu,
            otkazi:(a,b)=>{
                cekaonice.razdvoji(a,b,'Poziv više nije dostupan.');
                const aktivan=aktivanMec(a);
                if(!aktivan || aktivan!==aktivanMec(b)) kvizPozivi.razdvoji(a,b,'Poziv više nije dostupan.');
            },
            transakcija,sat,status:chatStatusZaIgraca,dodatni:CHAT_BLOKIRANI_IZRAZI,
            avatar:p=>DOZVOLJENI_AVATARI.has(p.avatar)?p.avatar:'atlas',
            tekst:{normalizuj:normalizujChatTekst,validan:porukaChataJeValidna,proveri:proveriChatSadrzaj},
            prisustvo:(ja,ids)=>{
                const stanje=pregledPrisustva();
                const statusi=new Map(ids.map(id=>[id,stanje(id).status]));
                sesijaListe(ja).statusiSobe=statusi;
                return statusi;
            },
            procitano:signal=>{
                for(const p of Object.values(onlineIgraci))
                    if(p.playerId===signal.playerId && p.citaChat && !p.cekaUslove)
                        io.to(p.id).emit('chat:procitanost',signal);
            },
            novePoruke:({sobaId,red,clanovi})=>{
                // Signal bez sadržaja. Svako učitavanje ponovo proverava pristup na serveru.
                const pristup=new Map(clanovi.map(c=>[c.profil,c.oznaka]));
                for(const p of Object.values(onlineIgraci)){
                    const clanstvo=pristup.get(p.playerId);
                    if(clanstvo && p.citaChat && !p.cekaUslove)
                        io.to(p.id).emit('chat:novePoruke',{playerId:p.playerId,sobaId,clanstvo,red});
                }
            },
            obavesti:(ids,vest)=>{
                for (const p of Object.values(onlineIgraci)) if (ids.has(p.playerId) && p.citaChat && !p.cekaUslove)
                    io.to(p.id).emit('chat:promenaPoziva',{playerId:p.playerId,
                        ...(vest?.za.includes(p.playerId)?{poruka:vest.tekst}:{})});
            }
        });
        privatniCet.pokreniOdrzavanje();
        return privatniCet;
}
if (rezim.izolovan) {
    module.exports.ukljuciCetSobeZaTest = (transakcija,sat) => {
        if (mongoose.connection.readyState !== 0 || typeof transakcija !== 'function') throw Error('Potrebna je izolovana simulacija.');
        return pokreniPrivatniCet(transakcija,sat);
    };
    module.exports.riznicaTestApi = { dozvoliTestRiznice, osveziEfekatProfila, potvrdiEfekatRunde,
        obracunajPromeneProfila, spojiCloudNapredak };
    module.exports.ekonomijaTestApi = { nagradaZaMec, nagradiPartiju, naplate, obradiPosaoPuta, sacuvajRezultatPuta, dodajKvartalnePojmoveZaIgraca,
        obnoviRedPuta, dnevnikPuta, objediniProfile, ishodi, evidentirajKraj, obradiIshod };
    module.exports.prikazKviza = { plociceAnagrama, promesajAnagram, dnevnoKvizPitanje, pokreniKvizPitanje, zakljuciKvizRundu, upisiKvizOdgovor, napraviJavniPrikazKvizRunde, javnoResenjeKvizRunde, napraviKvizPovratneInformacije };
    module.exports.sobaTestApi = {
        sobe, povratak, prijaviOnlineIgraca, zapocniRunduUSobi, ocistiTajmereSobe, obracunajServerskePoeneRunde,
        zavrsiRunduUSobi, zakljuciKvizMec, ukloniIgracaIzKvizSoba
    };
    module.exports.duelTestApi = { proveriStatuse, pregledPrisustva, vezaZaPoziv, dozvoliTestGoogle, server, io, onlineIgraci, kvizSobe, ocistiKvizTajmere };
    module.exports.putTestApi = { oznakaKvartala, testKvartala, proveriAktivniKvartal, prijateljiNaPutu, osigurajAktivniKvartal, stanjePuta };
}

module.exports.kvizTestApi = {
    upisiPutZaKviz,
    KVIZ_BROJ_RUNDI,
    KVIZ_RUNDE,
    pripremiKvizRunde,
    dozvoliKvizBota, KVIZ_TEST_BOT_OMOGUCEN,
    KVIZ_TEST_BOT,
    KVIZ_TIPOVI_SA_BONUSOM_BRZINE,
    dodeliKvizBonusBrzine,
    normalizujKvizTekst,
    proceniKvizOdgovor
};
