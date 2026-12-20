// server.js - Backend za Zemljopis Multiplayer sa MongoDB Integracijom
require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const crypto = require('crypto');
const https = require('https');
const path = require('path');
const BazaPodataka = require('./www/bazapodataka.js');
const Ekspedicije = require('./www/ekspedicije.js');
const ChatFilter = require('./www/chat-filter.js');

const app = express();
const server = http.createServer(app);
const WEB_ROOT = path.join(__dirname, 'www');
const DOZVOLJENI_SOCKET_ORIGINI = new Set([
    "http://localhost:3000",
    "https://zemljopis.onrender.com",
    "capacitor://localhost",
    "ionic://localhost",
    ...String(process.env.SOCKET_CORS_ORIGINS || process.env.CORS_ORIGINS || "")
        .split(",")
        .map(origin => origin.trim().replace(/\/$/, ""))
        .filter(Boolean)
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
    allowRequest: (req, callback) => callback(null, socketOriginJeDozvoljen(req.headers.origin))
});

app.disable('x-powered-by');
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
});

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
// Za javno izdanje na serveru postaviti DNEVNI_TEST_PONAVLJANJE=false.
const DNEVNI_TEST_PONAVLJANJE = (process.env.DNEVNI_TEST_PONAVLJANJE ?? 'true') === 'true';
const DNEVNI_KATEGORIJE = [
    { id: 'drzava', ikona: '🌍', naziv: 'Država' },
    { id: 'grad', ikona: '🏙️', naziv: 'Grad' },
    { id: 'reka', ikona: '🏞️', naziv: 'Reka' },
    { id: 'planina', ikona: '⛰️', naziv: 'Planina' },
    { id: 'biljka', ikona: '🌿', naziv: 'Biljka' },
    { id: 'zivotinja', ikona: '🦁', naziv: 'Životinja' },
    { id: 'predmet', ikona: '📦', naziv: 'Predmet' }
];
const GOOGLE_CLIENT_IDS = String(process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_IDS || "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean);
const GOOGLE_AUTH_DEV_MODE = process.env.GOOGLE_AUTH_DEV_MODE === "true";
let googleJwksCache = {
    keys: null,
    expiresAt: 0
};

app.use(express.static(WEB_ROOT, {
    etag: true,
    lastModified: true,
    maxAge: 0,
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store');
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

if (!MONGO_URI) {
    console.error('❌ Kriticna greska: MONGO_URI nije definisan u .env fajlu!');
    process.exit(1); 
}

if (process.env.ZEMLJOPIS_TEST_MODE !== "true") {
    mongoose.connect(MONGO_URI)
        .then(() => {
            console.log('✅ Uspesno povezan na MongoDB bazu: zemljopis_db!');
            void obrisiIstekleChatPrijave();
        })
        .catch((err) => console.error('❌ Greska pri povezivanju na MongoDB:', err));
}

function oznakaKvartala(datum = new Date()) {
    if (process.env.KVARTALNI_TEST_CIKLUS) return process.env.KVARTALNI_TEST_CIKLUS;
    const kvartal = Math.floor(datum.getUTCMonth() / 3) + 1;
    return `${datum.getUTCFullYear()}-Q${kvartal}`;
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
    nadimakNormalizovan: { type: String, unique: true, sparse: true },
    profilKljuc: { type: String, unique: true, sparse: true },
    povezaniProfilKljucevi: { type: [String], default: [] },
    googleUid: { type: String, unique: true, sparse: true },
    spojenUPlayerId: { type: String, default: null },
    spojeniPlayerIds: { type: [String], default: [] },
    avatar: { type: String, default: "atlas" },
    prijatelji: { type: [String], default: [] },
    zahteviPrijateljstva: {
        type: [{
            _id: false,
            playerId: { type: String, required: true },
            poslatoAt: { type: Date, default: Date.now }
        }],
        default: []
    },
    dukati: { type: Number, default: 500 },
    tokeni: { type: Number, default: 3 },
    // Tokeni su potrošna, serverska valuta. Datum je u vremenskoj zoni igre,
    // nikada datum koji šalje uređaj.
    tokeniDatum: { type: String, default: () => datumIdBeograd() },
    sezonskiPojmovi: { type: Number, default: 0 },
    kartice: { type: [String], default: [] },
    arhiva: { type: mongoose.Schema.Types.Mixed, default: {} },
    dnevnikPuta: { type: mongoose.Schema.Types.Mixed, default: {} },
    trofejiPuta: { type: [String], default: [] },
    rekordGradova: { type: Number, default: 0 },
    sezonskiCiklus: { type: String, default: () => oznakaKvartala() },
    svaVremenaPojmovi: { type: Number, default: 0 },
    kvartalniObradjeniDogadjaji: { type: [String], default: [] },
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
    cloudRevizija: { type: Number, default: 0 },
    lokalnaMigracijaZavrsena: { type: Boolean, default: false },
    cloudAzuriranAt: { type: Date, default: null },
    chatPravilaPrihvacenaAt: { type: Date, default: null },
    chatUmutkanDo: { type: Date, default: null },
    chatBanovanAt: { type: Date, default: null },
    chatBanovanRazlog: { type: String, default: "" },
    poslednjaPrijava: { type: Date, default: Date.now }
}, { minimize: false });

const Igrac = mongoose.model('Igrac', IgracSchema);

const ChatPrijavaSchema = new mongoose.Schema({
    porukaId: { type: String, required: true, index: true },
    prijavljeniPlayerId: { type: String, required: true, index: true },
    prijavljeniNadimak: { type: String, required: true },
    prijaviteljPlayerId: { type: String, required: true },
    razlog: { type: String, enum: ['uvrede', 'mrznja', 'spam', 'drugo'], default: 'drugo' },
    tekst: { type: String, required: true, maxlength: 180 },
    prijavljenoAt: { type: Date, default: Date.now, index: true }
}, { minimize: false });
ChatPrijavaSchema.index({ porukaId: 1, prijaviteljPlayerId: 1 }, { unique: true });
const ChatPrijava = mongoose.model('ChatPrijava', ChatPrijavaSchema);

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
    aktivniCiklus: { type: String, required: true }
});

const KvartalniCiklus = mongoose.model('KvartalniCiklus', KvartalniCiklusSchema);
const LigaStanje = mongoose.model('LigaStanje', LigaStanjeSchema);

// ==========================================
// 3. GLOBALNE VARIJABLE (Sobe, Chat, Prijatelji)
// ==========================================
const sobe = {}; 
const kvizSobe = {};
const kvizRedCekanja = [];
const svaSlova = ["A","B","V","G","D","Đ","E","Ž","Z","I","J","K","L","LJ","M","N","NJ","O","P","R","S","T","Ć","U","F","H","C","Č","DŽ","Š"];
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
const originalniTekstoviChatPoruka = new Map();
const onlineIgraci = {}; 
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
const CHAT_TEST_UVEK_TRAZI_PRAVILA = process.env.CHAT_TEST_UVEK_TRAZI_PRAVILA === "true";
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

async function obrisiIstekleChatPrijave(sada = Date.now()) {
    if (mongoose.connection.readyState !== 1) return;

    try {
        await ChatPrijava.deleteMany({
            prijavljenoAt: { $lt: new Date(sada - CHAT_PRIJAVA_ZADRZAVANJE_MS) }
        });
    } catch (error) {
        console.error('Greška pri brisanju isteklih prijava četa:', error);
    }
}

const ciscenjeChatPrijava = setInterval(() => {
    void obrisiIstekleChatPrijave();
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
// Privremeno za interno testiranje: svaki kviz se odmah pokreće protiv Atlas Bota.
// Za povratak na javno uparivanje dovoljno je na serveru postaviti KVIZ_TEST_BOT=false.
const KVIZ_TEST_BOT_OMOGUCEN = process.env.KVIZ_TEST_BOT !== 'false';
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
        naziv: 'Brzopotezne trojke',
        kategorija: 'BRZINA I SNALAŽENJE',
        brojPitanja: 4,
        pitanja: [
            {
                id: 'gradovi-p',
                kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo P.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Pariz', 'Prag', 'Podgorica', 'Peking', 'Porto', 'Pančevo', 'Pirot', 'Pula']
            },
            {
                id: 'reke-d',
                kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo D.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Dunav', 'Drina', 'Drava']
            },
            {
                id: 'biljke-s',
                kategorija: 'BILJKE',
                pitanje: 'Napiši tačno tri biljke na slovo S.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Suncokret', 'Smokva', 'Spanać', 'Sremuš']
            },
            {
                id: 'drzave-m',
                kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo M.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Mali', 'Malta', 'Maroko', 'Meksiko', 'Moldavija', 'Mongolija', 'Mozambik', 'Madagaskar', 'Mauritanija', 'Mjanmar', 'Mikronezija']
            },
            {
                id: 'planine-k',
                kategorija: 'PLANINE',
                pitanje: 'Napiši tačno tri planine ili planinska masiva na slovo K.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Kopaonik', 'Kilimandžaro', 'Karpati', 'Kavkaz', 'Kordiljeri']
            },
            {
                id: 'zivotinje-l',
                kategorija: 'ŽIVOTINJE',
                pitanje: 'Napiši tačno tri životinje na slovo L.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Lav', 'Lisica', 'Lemur', 'Leopard', 'Lasica', 'Lama']
            },
            {
                id: 'predmeti-k',
                kategorija: 'PREDMETI',
                pitanje: 'Napiši tačno tri predmeta na slovo K.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.',
                trajanjeMs: 45000,
                trazeno: 3,
                prihvaceni: ['Kompas', 'Knjiga', 'Kašika', 'Kocka', 'Kamera', 'Kalkulator']
            },
            {
                id: 'gradovi-n', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo N.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Niš', 'Novi Sad', 'Napulj', 'Nica', 'Najrobi', 'Novi Pazar', 'Nikšić', 'Novi Vinodolski']
            },
            {
                id: 'drzave-b', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo B.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Bahrein', 'Bangladeš', 'Belgija', 'Belorusija', 'Bocvana', 'Bolivija', 'Bosna i Hercegovina', 'Brazil', 'Brunej', 'Bugarska', 'Burkina Faso', 'Burundi', 'Butan']
            },
            {
                id: 'planine-a', kategorija: 'PLANINE',
                pitanje: 'Napiši tačno tri planine ili planinska masiva na slovo A.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Alpi', 'Andi', 'Atlas', 'Apenini', 'Ararat', 'Avala']
            },
            {
                id: 'reke-m', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo M.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Morava', 'Mura', 'Marica', 'Mekong', 'Misisipi', 'Misuri', 'Madeira', 'Makenzi']
            },
            {
                id: 'biljke-r', kategorija: 'BILJKE',
                pitanje: 'Napiši tačno tri biljke na slovo R.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Ruža', 'Rotkva', 'Ruzmarin', 'Ren', 'Rabarbara', 'Rukola', 'Rogač']
            },
            {
                id: 'zivotinje-p', kategorija: 'ŽIVOTINJE',
                pitanje: 'Napiši tačno tri životinje na slovo P.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Pas', 'Panda', 'Pingvin', 'Pčela', 'Puma', 'Papagaj', 'Pauk', 'Pelikan']
            },
            {
                id: 'predmeti-s', kategorija: 'PREDMETI',
                pitanje: 'Napiši tačno tri predmeta na slovo S.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Sat', 'Sto', 'Stolica', 'Sveska', 'Saksija', 'Slušalice', 'Spajalica']
            },
            {
                id: 'gradovi-s', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo S.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Sarajevo', 'Skoplje', 'Sofija', 'Split', 'Subotica', 'Sombor', 'Sidnej', 'Sremska Mitrovica']
            },
            {
                id: 'drzave-k', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo K.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Kambodža', 'Kanada', 'Katar', 'Kazahstan', 'Kenija', 'Kina', 'Kipar', 'Kirgistan', 'Kostarika', 'Kuba']
            },
            {
                id: 'reke-t', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo T.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Tara', 'Tisa', 'Tajo', 'Tamnava', 'Temza', 'Tibar', 'Trent']
            },
            {
                id: 'gradovi-b', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo B.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Beograd', 'Berlin', 'Beč', 'Budimpešta', 'Barselona', 'Brisel', 'Bukurešt', 'Budva', 'Banja Luka']
            },
            {
                id: 'drzave-a', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo A.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Albanija', 'Alžir', 'Angola', 'Argentina', 'Andora', 'Australija', 'Austrija', 'Avganistan', 'Azerbejdžan']
            },
            {
                id: 'planine-d', kategorija: 'PLANINE',
                pitanje: 'Napiši tačno tri planine ili planinska masiva na slovo D.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Dinara', 'Dinaridi', 'Dolomiti', 'Durmitor', 'Deli Jovan']
            },
            {
                id: 'reke-n', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo N.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Neretva', 'Nišava', 'Niger', 'Nil', 'Nera', 'Neva']
            },
            {
                id: 'biljke-m', kategorija: 'BILJKE',
                pitanje: 'Napiši tačno tri biljke na slovo M.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Mak', 'Malina', 'Maslina', 'Menta', 'Mango', 'Magnolija']
            },
            {
                id: 'zivotinje-s', kategorija: 'ŽIVOTINJE',
                pitanje: 'Napiši tačno tri životinje na slovo S.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Slon', 'Sova', 'Srna', 'Soko', 'Svinja', 'Skakavac', 'Som']
            },
            {
                id: 'predmeti-t', kategorija: 'PREDMETI',
                pitanje: 'Napiši tačno tri predmeta na slovo T.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Telefon', 'Televizor', 'Tanjir', 'Torba', 'Tastatura', 'Trotinet']
            },
            {
                id: 'gradovi-z', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo Z.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Zagreb', 'Zadar', 'Zaječar', 'Zenica', 'Zrenjanin', 'Zurih']
            },
            {
                id: 'drzave-s', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo S.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Senegal', 'Sejšeli', 'Singapur', 'Sirija', 'Slovačka', 'Slovenija', 'Srbija', 'Sudan', 'Surinam']
            },
            {
                id: 'planine-t', kategorija: 'PLANINE',
                pitanje: 'Napiši tačno tri planine ili planinska masiva na slovo T.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Tara', 'Tatre', 'Tian Šan', 'Toros', 'Triglav']
            },
            {
                id: 'gradovi-a', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo A.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Amsterdam', 'Ankara', 'Atina', 'Adis Abeba', 'Aleksandrija', 'Ankona', 'Asunsion']
            },
            {
                id: 'drzave-j', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo J.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Jamajka', 'Japan', 'Jemen', 'Jordan', 'Južnoafrička Republika', 'Južna Koreja', 'Južni Sudan']
            },
            {
                id: 'planine-s', kategorija: 'PLANINE',
                pitanje: 'Napiši tačno tri planine ili planinska masiva na slovo S.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Sijera Nevada', 'Stara planina', 'Stenovite planine', 'Srednji Atlas', 'Sveta Gora']
            },
            {
                id: 'reke-a', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo A.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Amazon', 'Amur', 'Arno', 'Arkansas', 'Araguaja']
            },
            {
                id: 'biljke-b', kategorija: 'BILJKE',
                pitanje: 'Napiši tačno tri biljke na slovo B.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Badem', 'Bambus', 'Banana', 'Begonija', 'Bosiljak', 'Borovnica']
            },
            {
                id: 'zivotinje-k', kategorija: 'ŽIVOTINJE',
                pitanje: 'Napiši tačno tri životinje na slovo K.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Kameleon', 'Kengur', 'Koala', 'Kobra', 'Kornjača', 'Krokodil', 'Kos']
            },
            {
                id: 'predmeti-m', kategorija: 'PREDMETI',
                pitanje: 'Napiši tačno tri predmeta na slovo M.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Makaze', 'Mapa', 'Mikroskop', 'Mobilni telefon', 'Monitor', 'Merdevine']
            },
            {
                id: 'gradovi-k', kategorija: 'GRADOVI',
                pitanje: 'Napiši tačno tri grada na slovo K.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Kairo', 'Kijev', 'Kopenhagen', 'Kotor', 'Kragujevac', 'Kuala Lumpur', 'Kišinjev']
            },
            {
                id: 'drzave-p', kategorija: 'DRŽAVE',
                pitanje: 'Napiši tačno tri države na slovo P.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Pakistan', 'Panama', 'Papua Nova Gvineja', 'Paragvaj', 'Peru', 'Poljska', 'Portugal', 'Palau']
            },
            {
                id: 'reke-o', kategorija: 'REKE',
                pitanje: 'Napiši tačno tri reke na slovo O.',
                uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.', trajanjeMs: 45000, trazeno: 3,
                prihvaceni: ['Ob', 'Odra', 'Oka', 'Omo', 'Orinoko']
            }
        ]
    },
    {
        id: 'geografske-spojnice',
        tip: 'spojnice',
        naziv: 'Geografske spojnice',
        kategorija: 'POVEZIVANJE POJMOVA',
        brojPitanja: 2,
        pitanja: [
            {
                id: 'grad-reka-i-planina',
                kategorija: 'GRADOVI, REKE, DRŽAVE I PLANINE',
                pitanje: 'Spoji gradove sa rekama, a države sa poznatim planinama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.',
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
                pitanje: 'Spoji životinje i biljne simbole sa državama za koje su prepoznatljivi.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.',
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
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.',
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
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Oslo', desno: 'Norveška' }, { levo: 'Helsinki', desno: 'Finska' },
                    { levo: 'Riga', desno: 'Letonija' }, { levo: 'Vilnjus', desno: 'Litvanija' },
                    { levo: 'Bratislava', desno: 'Slovačka' }, { levo: 'Ljubljana', desno: 'Slovenija' }
                ]
            },
            {
                id: 'gradovi-i-reke-balkan', kategorija: 'GRADOVI I REKE',
                pitanje: 'Spoji svaki grad sa rekom na kojoj leži.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Novi Sad', desno: 'Dunav' }, { levo: 'Niš', desno: 'Nišava' },
                    { levo: 'Sarajevo', desno: 'Miljacka' }, { levo: 'Skoplje', desno: 'Vardar' },
                    { levo: 'Zagreb', desno: 'Sava' }, { levo: 'Mostar', desno: 'Neretva' }
                ]
            },
            {
                id: 'planine-i-drzave-svet', kategorija: 'PLANINE I DRŽAVE',
                pitanje: 'Spoji poznate planine i vulkane sa državama u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Kilimandžaro', desno: 'Tanzanija' }, { levo: 'Triglav', desno: 'Slovenija' },
                    { levo: 'Musala', desno: 'Bugarska' }, { levo: 'Durmitor', desno: 'Crna Gora' },
                    { levo: 'Fudži', desno: 'Japan' }, { levo: 'Etna', desno: 'Italija' }
                ]
            },
            {
                id: 'znamenitosti-i-gradovi-svet', kategorija: 'GRADOVI I PREDMETI',
                pitanje: 'Spoji znamenitosti sa gradovima u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Sagrada Familija', desno: 'Barselona' }, { levo: 'Opera sa krovom u obliku jedara', desno: 'Sidnej' },
                    { levo: 'Akropolj', desno: 'Atina' }, { levo: 'Kremlj', desno: 'Moskva' },
                    { levo: 'Tadž Mahal', desno: 'Agra' }, { levo: 'Burdž Kalifa', desno: 'Dubai' }
                ]
            },
            {
                id: 'drzave-i-valute', kategorija: 'DRŽAVE',
                pitanje: 'Spoji države sa njihovim zvaničnim valutama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Japan', desno: 'Jen' }, { levo: 'Ujedinjeno Kraljevstvo', desno: 'Funta' },
                    { levo: 'Sjedinjene Američke Države', desno: 'Dolar' }, { levo: 'Švajcarska', desno: 'Franak' },
                    { levo: 'Mađarska', desno: 'Forinta' }, { levo: 'Turska', desno: 'Lira' }
                ]
            },
            {
                id: 'drzave-i-kontinenti', kategorija: 'DRŽAVE',
                pitanje: 'Spoji države sa kontinentima na kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Peru', desno: 'Južna Amerika' }, { levo: 'Tajland', desno: 'Azija' },
                    { levo: 'Kenija', desno: 'Afrika' }, { levo: 'Kanada', desno: 'Severna Amerika' },
                    { levo: 'Australija', desno: 'Australija i Okeanija' }, { levo: 'Portugal', desno: 'Evropa' }
                ]
            },
            {
                id: 'reke-i-usca', kategorija: 'REKE',
                pitanje: 'Spoji svaku reku sa vodom u koju se uliva.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Dunav', desno: 'Crno more' }, { levo: 'Nil', desno: 'Sredozemno more' },
                    { levo: 'Volga', desno: 'Kaspijsko jezero' }, { levo: 'Amazon', desno: 'Atlantski okean' },
                    { levo: 'Po', desno: 'Jadransko more' }, { levo: 'Tisa', desno: 'Dunav' }
                ]
            },
            {
                id: 'zivotinje-i-stanista', kategorija: 'ŽIVOTINJE I DRŽAVE',
                pitanje: 'Spoji životinje sa područjima za koja su naročito prepoznatljive.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Koala', desno: 'Australija' }, { levo: 'Panda', desno: 'Kina' },
                    { levo: 'Lemur', desno: 'Madagaskar' }, { levo: 'Kivi', desno: 'Novi Zeland' },
                    { levo: 'Polarni medved', desno: 'Arktik' }, { levo: 'Lama', desno: 'Andi' }
                ]
            },
            {
                id: 'biljke-i-drzave', kategorija: 'BILJKE I DRŽAVE',
                pitanje: 'Spoji biljne simbole sa državama za koje su poznati.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Maslina', desno: 'Grčka' }, { levo: 'Sakura', desno: 'Japan' },
                    { levo: 'Baobab', desno: 'Madagaskar' }, { levo: 'Javor', desno: 'Kanada' },
                    { levo: 'Kedar', desno: 'Liban' }, { levo: 'Lala', desno: 'Holandija' }
                ]
            },
            {
                id: 'ostrva-i-drzave', kategorija: 'DRŽAVE I PLANINE',
                pitanje: 'Spoji svako ostrvo i planinu sa jednom od država na čijoj se teritoriji nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Sicilija', desno: 'Italija' }, { levo: 'Krit', desno: 'Grčka' },
                    { levo: 'Hvar', desno: 'Hrvatska' }, { levo: 'Korzika', desno: 'Francuska' },
                    { levo: 'Avala', desno: 'Srbija' }, { levo: 'Mont Everest', desno: 'Nepal' }
                ]
            },
            {
                id: 'prestonice-balkan', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Spoji balkanske prestonice sa državama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Tirana', desno: 'Albanija' }, { levo: 'Podgorica', desno: 'Crna Gora' },
                    { levo: 'Sarajevo', desno: 'Bosna i Hercegovina' }, { levo: 'Skoplje', desno: 'Severna Makedonija' },
                    { levo: 'Zagreb', desno: 'Hrvatska' }, { levo: 'Sofija', desno: 'Bugarska' }
                ]
            },
            {
                id: 'gradovi-i-reke-svet', kategorija: 'GRADOVI I REKE',
                pitanje: 'Spoji svaki grad sa rekom na kojoj leži.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Kairo', desno: 'Nil' }, { levo: 'Budimpešta', desno: 'Dunav' },
                    { levo: 'Rim', desno: 'Tibar' }, { levo: 'Lisabon', desno: 'Tajo' },
                    { levo: 'Prag', desno: 'Vltava' }, { levo: 'Bagdad', desno: 'Tigar' }
                ]
            },
            {
                id: 'vrhovi-i-kontinenti', kategorija: 'PLANINE',
                pitanje: 'Spoji poznate vrhove sa kontinentima na kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Mont Everest', desno: 'Azija' }, { levo: 'Akonkagva', desno: 'Južna Amerika' },
                    { levo: 'Kilimandžaro', desno: 'Afrika' }, { levo: 'Denali', desno: 'Severna Amerika' },
                    { levo: 'Vinson', desno: 'Antarktik' }, { levo: 'Elbrus', desno: 'Evropa' }
                ]
            },
            {
                id: 'znamenitosti-i-gradovi-nove', kategorija: 'GRADOVI I PREDMETI',
                pitanje: 'Spoji svaku znamenitost sa gradom u kojem se nalazi ili sa obližnjim gradom.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Alhambra', desno: 'Granada' }, { levo: 'Hrist Spasitelj', desno: 'Rio de Žaneiro' },
                    { levo: 'Angkor Vat', desno: 'Siem Reap' }, { levo: 'Maču Pikču', desno: 'Kusko' },
                    { levo: 'Kapija Indije', desno: 'Nju Delhi' }, { levo: 'Brandenburška kapija', desno: 'Berlin' }
                ]
            },
            {
                id: 'ostrva-i-drzave-nove', kategorija: 'DRŽAVE',
                pitanje: 'Spoji ostrva sa državama kojima pripadaju.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Malta', desno: 'Malta' }, { levo: 'Island', desno: 'Island' },
                    { levo: 'Tasmanija', desno: 'Australija' }, { levo: 'Bali', desno: 'Indonezija' },
                    { levo: 'Kuba', desno: 'Kuba' }, { levo: 'Hokaido', desno: 'Japan' }
                ]
            },
            {
                id: 'zivotinje-i-stanista-nove', kategorija: 'ŽIVOTINJE I PLANINE',
                pitanje: 'Spoji životinje sa područjima za koja su naročito prepoznatljive.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Dromedar', desno: 'Sahara' }, { levo: 'Carski pingvin', desno: 'Antarktik' },
                    { levo: 'Kapibara', desno: 'Južna Amerika' }, { levo: 'Polarni medved', desno: 'Arktik' },
                    { levo: 'Kengur', desno: 'Australija' }, { levo: 'Jak', desno: 'Himalaji' }
                ]
            },
            {
                id: 'biljke-i-oblasti', kategorija: 'BILJKE',
                pitanje: 'Poveži svaki biljni proizvod sa državom ili oblašću na koju upućuje trag.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Lavanda sa visoravni Valansol', desno: 'Provansa' }, { levo: 'Cejlonski čaj', desno: 'Šri Lanka' },
                    { levo: 'Kakao iz pokrajine Gvajas', desno: 'Ekvador' }, { levo: 'Divlja arabika iz rezervata Kafa', desno: 'Etiopija' },
                    { levo: 'Pirinač iz delte Mekonga', desno: 'Vijetnam' }, { levo: 'Grožđe iz Bordoa', desno: 'Francuska' }
                ]
            },
            {
                id: 'nacionalni-parkovi', kategorija: 'DRŽAVE I PLANINE',
                pitanje: 'Spoji nacionalne parkove sa državama u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Plitvička jezera', desno: 'Hrvatska' }, { levo: 'Jelouston', desno: 'Sjedinjene Američke Države' },
                    { levo: 'Kruger', desno: 'Južna Afrika' }, { levo: 'Banf', desno: 'Kanada' },
                    { levo: 'Serengeti', desno: 'Tanzanija' }, { levo: 'Durmitor', desno: 'Crna Gora' }
                ]
            },
            {
                id: 'drzave-i-zastave', kategorija: 'DRŽAVE',
                pitanje: 'Spoji države sa prepoznatljivim simbolima na zastavama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Kanada', desno: 'Javorov list' }, { levo: 'Japan', desno: 'Crveni krug' },
                    { levo: 'Švajcarska', desno: 'Beli krst' }, { levo: 'Australija', desno: 'Južni krst' },
                    { levo: 'Nepal', desno: 'Dvostruki trougao' }, { levo: 'Brazil', desno: 'Zvezdano nebo' }
                ]
            },
            {
                id: 'mora-i-okeani', kategorija: 'REKE',
                pitanje: 'Spoji mora sa državama uz čije se obale nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Jadransko more', desno: 'Italija' }, { levo: 'Karipsko more', desno: 'Kuba' },
                    { levo: 'Japansko more', desno: 'Japan' }, { levo: 'Arabijsko more', desno: 'Indija' },
                    { levo: 'Barencovo more', desno: 'Norveška' }, { levo: 'Koralno more', desno: 'Australija' }
                ]
            },
            {
                id: 'prestonice-azija', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Spoji azijske prestonice sa državama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Doha', desno: 'Katar' }, { levo: 'Biškek', desno: 'Kirgistan' },
                    { levo: 'Ulan Bator', desno: 'Mongolija' }, { levo: 'Hanoj', desno: 'Vijetnam' },
                    { levo: 'Seul', desno: 'Južna Koreja' }, { levo: 'Islamabad', desno: 'Pakistan' }
                ]
            },
            {
                id: 'prestonice-afrika', kategorija: 'GRADOVI I DRŽAVE',
                pitanje: 'Spoji afričke prestonice sa državama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Maputo', desno: 'Mozambik' }, { levo: 'Luanda', desno: 'Angola' },
                    { levo: 'Kinšasa', desno: 'Demokratska Republika Kongo' }, { levo: 'Adis Abeba', desno: 'Etiopija' },
                    { levo: 'Dakar', desno: 'Senegal' }, { levo: 'Abudža', desno: 'Nigerija' }
                ]
            },
            {
                id: 'znamenitosti-svet', kategorija: 'PREDMETI I DRŽAVE',
                pitanje: 'Spoji svetske znamenitosti sa državama u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Čičen Ica', desno: 'Meksiko' }, { levo: 'Piramide u Gizi', desno: 'Egipat' },
                    { levo: 'Kineski zid', desno: 'Kina' }, { levo: 'Statue moai', desno: 'Čile' },
                    { levo: 'Petra', desno: 'Jordan' }, { levo: 'Borobudur', desno: 'Indonezija' }
                ]
            },
            {
                id: 'gradovi-i-kontinenti', kategorija: 'GRADOVI',
                pitanje: 'Spoji gradove sa kontinentima na kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Lima', desno: 'Južna Amerika' }, { levo: 'Najrobi', desno: 'Afrika' },
                    { levo: 'Delhi', desno: 'Azija' }, { levo: 'Vankuver', desno: 'Severna Amerika' },
                    { levo: 'Okland', desno: 'Australija i Okeanija' }, { levo: 'Madrid', desno: 'Evropa' }
                ]
            },
            {
                id: 'pustinje-i-kontinenti', kategorija: 'PLANINE',
                pitanje: 'Spoji pustinje sa kontinentima na kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Gobi', desno: 'Azija' }, { levo: 'Atakama', desno: 'Južna Amerika' },
                    { levo: 'Kalahari', desno: 'Afrika' }, { levo: 'Mohave', desno: 'Severna Amerika' },
                    { levo: 'Velika Viktorijina pustinja', desno: 'Australija' }, { levo: 'Antarktička pustinja', desno: 'Antarktik' }
                ]
            },
            {
                id: 'jezera-i-drzave', kategorija: 'REKE I DRŽAVE',
                pitanje: 'Spoji svako jezero sa jednom od država na njegovoj obali.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Titikaka', desno: 'Peru' }, { levo: 'Viktorijino jezero', desno: 'Tanzanija' },
                    { levo: 'Bajkalsko jezero', desno: 'Rusija' }, { levo: 'Čadsko jezero', desno: 'Čad' },
                    { levo: 'Jezero Malavi', desno: 'Malavi' }, { levo: 'Taupo', desno: 'Novi Zeland' }
                ]
            },
            {
                id: 'zivotinje-i-drzave-svet', kategorija: 'ŽIVOTINJE I DRŽAVE',
                pitanje: 'Spoji životinje sa državama za koje su naročito prepoznatljive.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Jaguar', desno: 'Brazil' }, { levo: 'Beloglavi orao', desno: 'Sjedinjene Američke Države' },
                    { levo: 'Kivi', desno: 'Novi Zeland' }, { levo: 'Dromedar', desno: 'Saudijska Arabija' },
                    { levo: 'Tigar', desno: 'Indija' }, { levo: 'Alpaka', desno: 'Peru' }
                ]
            },
            {
                id: 'drzave-i-valute-svet', kategorija: 'DRŽAVE',
                pitanje: 'Spoji države sa njihovim valutama.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Meksiko', desno: 'Peso' }, { levo: 'Južna Afrika', desno: 'Rand' },
                    { levo: 'Indija', desno: 'Rupija' }, { levo: 'Japan', desno: 'Jen' },
                    { levo: 'Brazil', desno: 'Real' }, { levo: 'Kanada', desno: 'Kanadski dolar' }
                ]
            },
            {
                id: 'planine-i-drzave-svet-nove', kategorija: 'PLANINE I DRŽAVE',
                pitanje: 'Spoji poznate planine sa državama u kojima se nalaze.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
                parovi: [
                    { levo: 'Aoraki', desno: 'Novi Zeland' }, { levo: 'Stona planina', desno: 'Južna Afrika' },
                    { levo: 'Mont Kenija', desno: 'Kenija' }, { levo: 'Fudži', desno: 'Japan' },
                    { levo: 'Čimboraso', desno: 'Ekvador' }, { levo: 'Popokatepetl', desno: 'Meksiko' }
                ]
            },
            {
                id: 'okeani-i-mora-svet', kategorija: 'REKE',
                pitanje: 'Spoji svako more sa okeanom kojem pripada, a jezero sa njegovom odlikom.',
                uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000,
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
        naziv: 'Mutna voda',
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
                uputstvo: 'Dodirni slova redom i složi tačan naziv planina.', trajanjeMs: 30000,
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
        naziv: 'Pronađi uljeza',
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
        naziv: 'Ko sam ja?',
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
                prihvaceni: ['Kengur', 'Kangaroo']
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
                prihvaceni: ['Dunav', 'Danube']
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
                prihvaceni: ['Vezuv', 'Vesuvius']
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
                prihvaceni: ['Vuk', 'Wolf']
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
                prihvaceni: ['Antarktik', 'Antarktika', 'Antarctica']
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
                prihvaceni: ['Španija', 'Spain']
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
                prihvaceni: ['Kairo', 'Cairo']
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
                prihvaceni: ['Eukaliptus', 'Eucalyptus']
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
                prihvaceni: ['Sekstant', 'Sextant']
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
                prihvaceni: ['Tihi okean', 'Pacifik', 'Pacific Ocean']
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
        naziv: 'Emodži geografija',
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
                emoji: '🧭  🧲  🗺️', prihvaceni: ['Kompas', 'Compass'], resenje: 'Kompas', poeni: 3
            },
            {
                id: 'dunav', kategorija: 'REKE',
                pitanje: 'Koja reka protiče kroz Beč, Budimpeštu i Beograd?',
                uputstvo: 'Upiši naziv reke.', trajanjeMs: 28000,
                emoji: '🇦🇹  🇭🇺  🇷🇸  🚢', prihvaceni: ['Dunav', 'Danube'], resenje: 'Dunav', poeni: 3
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
                emoji: '🌻  ☀️  🌱', prihvaceni: ['Suncokret', 'Sunflower'], resenje: 'Suncokret', poeni: 3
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
                emoji: '🏛️  🍕  🇮🇹', prihvaceni: ['Rim', 'Rome'], resenje: 'Rim', poeni: 3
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
                emoji: '🐪  🏺  🇪🇬', prihvaceni: ['Egipat', 'Egypt'], resenje: 'Egipat', poeni: 3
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
                emoji: '🏔️  🧗  🇳🇵', prihvaceni: ['Everest', 'Mont Everest', 'Mount Everest'], resenje: 'Everest', poeni: 3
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
                emoji: '🌷  🇳🇱  🌱', prihvaceni: ['Lala', 'Tulipan', 'Tulip'], resenje: 'Lala', poeni: 3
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
                emoji: '🐂  💃  🇪🇸', prihvaceni: ['Španija', 'Spain'], resenje: 'Španija', poeni: 3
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
                emoji: '🏔️  🎿  🇨🇭', prihvaceni: ['Alpi', 'Alps'], resenje: 'Alpi', poeni: 3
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
                emoji: '🫒  🇬🇷  🌱', prihvaceni: ['Maslina', 'Olive'], resenje: 'Maslina', poeni: 3
            },
            {
                id: 'pingvin', kategorija: 'ŽIVOTINJE',
                pitanje: 'Koju životinju predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv životinje.', trajanjeMs: 28000,
                emoji: '🐧  ❄️  🌊', prihvaceni: ['Pingvin', 'Penguin'], resenje: 'Pingvin', poeni: 3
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
                emoji: '🐪  🔺  🇪🇬', prihvaceni: ['Kairo', 'Cairo'], resenje: 'Kairo', poeni: 3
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
                emoji: '🧱  🐉  🇨🇳', prihvaceni: ['Kineski zid', 'Veliki kineski zid', 'Great Wall of China'], resenje: 'Kineski zid', poeni: 3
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
                emoji: '🌵  ☀️  🏜️', prihvaceni: ['Kaktus', 'Cactus'], resenje: 'Kaktus', poeni: 3
            },
            {
                id: 'mapa', kategorija: 'PREDMETI',
                pitanje: 'Kako se zove prikaz terena na ravnoj podlozi koji koristiš uz kompas?',
                uputstvo: 'Upiši naziv predmeta.', trajanjeMs: 28000,
                emoji: '🗺️  📍  🧭', prihvaceni: ['Mapa', 'Karta', 'Geografska karta', 'Map'], resenje: 'Mapa', poeni: 3
            },
            {
                id: 'antarktik', kategorija: 'PRIRODNA GEOGRAFIJA',
                pitanje: 'Koji kontinent predstavljaju emodžiji?',
                uputstvo: 'Upiši naziv kontinenta.', trajanjeMs: 28000,
                emoji: '❄️  🐧  🧊', prihvaceni: ['Antarktik', 'Antarktika', 'Antarctica'], resenje: 'Antarktik', poeni: 3
            }
        ]
    },
    {
        id: 'geografski-pikado',
        tip: 'pikado',
        naziv: 'Geografski pikado',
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
                pitanje: 'Postavi pin što bliže Kopaoniku.',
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
const napraviKvizTrojku = (id, kategorija, pitanje, prihvaceni) => ({
    id, kategorija, pitanje,
    uputstvo: 'Svaki tačan pojam nosi 1 bod. +1 bonus ako imaš pojam koji protivnik nema.',
    trajanjeMs: 45000, trazeno: 3, prihvaceni
});
const napraviKvizSpojnice = (id, kategorija, pitanje, parovi) => ({
    id, kategorija, pitanje, uputstvo: 'Svaki pravilno spojen par nosi 1 bod.', trajanjeMs: 55000, parovi
});
const napraviKvizAnagram = (id, kategorija, pitanje, resenje) => ({
    id, kategorija, pitanje,
    uputstvo: 'Dodirni slova redom i složi tačan geografski pojam.',
    trajanjeMs: 30000,
    slova: Array.from(resenje.replaceAll(' ', '').toLocaleUpperCase('sr-Latn-RS')),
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
            varijante: { Belgrade: 'Beograd', București: 'Bukurešt', Budapest: 'Budimpešta' }
        },
        {
            ...napraviKvizTrojku('balkan-gradovi-s', 'GRADOVI BALKANA', 'Navedi tri grada na slovo S. Dva su prestonice Bugarske i Severne Makedonije, a treći je najveći grad severne Grčke.', ['Sofija', 'Skoplje', 'Solun']),
            ogranicenaKategorija: 'grad',
            varijante: { Sofia: 'Sofija', Skopje: 'Skoplje', Thessaloniki: 'Solun', Tesaloniki: 'Solun' }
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
            varijante: { Plavsko: 'Plavsko jezero', Pivsko: 'Pivsko jezero', Prespansko: 'Prespansko jezero', Prespa: 'Prespansko jezero', 'Veliko Prespansko jezero': 'Prespansko jezero' }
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
        napraviKvizTrojku('plus-reke-k', 'REKE', 'Napiši tačno tri reke na slovo K.', ['Kolorado', 'Kongo', 'Kura', 'Kuban', 'Kaveri']),
        napraviKvizTrojku('plus-reke-v', 'REKE', 'Napiši tačno tri reke na slovo V.', ['Vardar', 'Visla', 'Volga', 'Vrbas', 'Vltava']),
        napraviKvizTrojku('plus-planine-p', 'PLANINE', 'Napiši tačno tri planine ili planinska masiva na slovo P.', ['Pamir', 'Pind', 'Pirineji', 'Prokletije']),
        napraviKvizTrojku('plus-planine-h', 'PLANINE', 'Napiši tačno tri planine ili planinska masiva na slovo H.', ['Himalaji', 'Hindu Kuš', 'Hekla', 'Homoljske planine']),
        napraviKvizTrojku('plus-biljke-l', 'BILJKE', 'Napiši tačno tri biljke na slovo L.', ['Lavanda', 'Limun', 'Lešnik', 'Lipa', 'Lala']),
        napraviKvizTrojku('plus-biljke-k', 'BILJKE', 'Napiši tačno tri biljke na slovo K.', ['Kamilica', 'Kesten', 'Kukuruz', 'Kupus', 'Krompir']),
        napraviKvizTrojku('plus-zivotinje-m', 'ŽIVOTINJE', 'Napiši tačno tri životinje na slovo M.', ['Medved', 'Majmun', 'Meduza', 'Miš', 'Morski pas']),
        napraviKvizTrojku('plus-zivotinje-v', 'ŽIVOTINJE', 'Napiši tačno tri životinje na slovo V.', ['Vuk', 'Vidra', 'Veverica', 'Vrana', 'Vombat']),
        napraviKvizTrojku('plus-zivotinje-d', 'ŽIVOTINJE', 'Napiši tačno tri životinje na slovo D.', ['Dabar', 'Delfin', 'Divlja svinja', 'Divokoza', 'Detlić']),
        napraviKvizTrojku('plus-predmeti-r', 'PREDMETI', 'Napiši tačno tri predmeta na slovo R.', ['Ranac', 'Reket', 'Radio', 'Računar', 'Rukavice']),
        napraviKvizTrojku('plus-predmeti-l', 'PREDMETI', 'Napiši tačno tri predmeta na slovo L.', ['Lampa', 'Laptop', 'Lenjir', 'Lopta', 'Lupa']),
        napraviKvizTrojku('plus-predmeti-p', 'PREDMETI', 'Napiši tačno tri predmeta na slovo P.', ['Papir', 'Pernica', 'Peškir', 'Punjač', 'Pribor']),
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
        napraviKvizSpojnice('plus-pustinje-drzave', 'PUSTINJE I DRŽAVE', 'Spoji svaku pustinju sa ponuđenom državom na čijoj se teritoriji prostire.', [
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
        napraviKvizSpojnice('plus-biljke-drzave', 'BILJKE I DRŽAVE', 'Spoji biljku sa državom za koju je prepoznatljiva.', [
            { levo: 'Tulipan', desno: 'Holandija' }, { levo: 'Kedar', desno: 'Liban' }, { levo: 'Baobab', desno: 'Madagaskar' },
            { levo: 'Javor', desno: 'Kanada' }, { levo: 'Maslina', desno: 'Grčka' }, { levo: 'Bambus', desno: 'Kina' }
        ]),
        napraviKvizSpojnice('plus-valute-drzave', 'DRŽAVE I VALUTE', 'Spoji državu sa njenom valutom.', [
            { levo: 'Japan', desno: 'Jen' }, { levo: 'Indija', desno: 'Rupija' }, { levo: 'Švajcarska', desno: 'Franak' },
            { levo: 'Meksiko', desno: 'Peso' }, { levo: 'Mađarska', desno: 'Forinta' }, { levo: 'Češka', desno: 'Kruna' }
        ]),
        napraviKvizSpojnice('plus-drzave-reke', 'DRŽAVE I REKE', 'Spoji državu sa poznatom rekom koja kroz nju protiče.', [
            { levo: 'Nemačka', desno: 'Rajna' }, { levo: 'Portugal', desno: 'Tajo' }, { levo: 'Srbija', desno: 'Velika Morava' },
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
        napraviKvizUljeza('plus-reke-atlas', 'REKE I PLANINE', 'Tri pojma su reke, a jedan je planinski venac.', ['Rajna', 'Loara', 'Tajo', 'Atlas'], 3, 'Atlas je planinski venac, dok su ostali pojmovi reke.')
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
        ], ['Kapadokija', 'Cappadocia', 'Kapadokya']),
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
        ], ['Vrelo', 'Reka Vrelo']),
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
        napraviKvizMisteriju('plus-grenland-misterija', 'OSTRVA', ['Ja sam najveće ostrvo na svetu.', 'Veći deo moje površine prekriva led.', 'Politički pripadam Kraljevini Danskoj.'], ['Grenland', 'Greenland']),
        napraviKvizMisteriju('plus-kenija-misterija', 'DRŽAVE', ['Ja sam država u istočnoj Africi.', 'U meni se nalazi rezervat Masai Mara.', 'Moja prestonica je Najrobi.'], ['Kenija']),
        napraviKvizMisteriju('plus-norveska-misterija', 'DRŽAVE', ['Ja sam nordijska država Evrope.', 'Obala mi je poznata po fjordovima.', 'Moja prestonica je Oslo.'], ['Norveška', 'Norway']),
        napraviKvizMisteriju('plus-meksiko-misterija', 'DRŽAVE', ['Ja sam država Severne Amerike.', 'Na severu se graničim sa SAD.', 'Moja prestonica je Meksiko Siti.'], ['Meksiko', 'Mexico']),
        napraviKvizMisteriju('plus-indonezija-misterija', 'DRŽAVE I OSTRVA', ['Ja sam država sastavljena od hiljada ostrva.', 'Nalazim se između Indijskog i Tihog okeana.', 'Java i Sumatra su deo moje teritorije.'], ['Indonezija']),
        napraviKvizMisteriju('plus-subotica-misterija', 'GRADOVI', ['Nalazim se na severu Bačke.', 'Moja Gradska kuća je primer secesije.', 'U mojoj blizini je Palićko jezero.'], ['Subotica']),
        napraviKvizMisteriju('plus-cile-misterija', 'DRŽAVE', ['Ja sam veoma izdužena država Južne Amerike.', 'Na istoku me prati planinski venac Andi.', 'Moja prestonica je Santjago.'], ['Čile', 'Chile']),
        napraviKvizMisteriju('plus-island-misterija', 'DRŽAVE', ['Ja sam ostrvska država severnog Atlantika.', 'Na meni se nalaze brojni gejziri i vulkani.', 'Moja prestonica je Rejkjavik.'], ['Island', 'Iceland']),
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
        napraviKvizEmoji('plus-venecija-emoji', 'GRADOVI', 'Koji italijanski grad je poznat po gondolama i karnevalu?', '🎭  🚣  🇮🇹', 'Venecija', ['Venecija', 'Venice']),
        napraviKvizEmoji('plus-istanbul-emoji', 'GRADOVI', 'Koji turski grad se prostire na obe obale Bosfora?', '🕌  🫖  🇹🇷', 'Istanbul', ['Istanbul', 'Carigrad', 'Stambol']),
        napraviKvizEmoji('plus-kanada-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '🍁  🏒  🇨🇦', 'Kanada', ['Kanada', 'Canada']),
        napraviKvizEmoji('plus-svajcarska-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '🧀  ⌚  🇨🇭', 'Švajcarska', ['Švajcarska', 'Switzerland']),
        napraviKvizEmoji('plus-irska-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '☘️  🪕  🇮🇪', 'Irska', ['Irska', 'Ireland']),
        napraviKvizEmoji('plus-holandija-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '🌷  🚲  🇳🇱', 'Holandija', ['Holandija', 'Nizozemska', 'Netherlands']),
        napraviKvizEmoji('plus-meksiko-siti-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🏙️  🌮  🇲🇽', 'Meksiko Siti', ['Meksiko Siti', 'Mexico City']),
        napraviKvizEmoji('plus-rio-emoji', 'GRADOVI', 'U kom gradu se nalaze Kopakabana i stadion Marakana?', '🏖️  ⚽  🇧🇷', 'Rio de Žaneiro', ['Rio de Žaneiro', 'Rio de Janeiro', 'Rio']),
        napraviKvizEmoji('plus-buenos-ajres-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '💃  🥩  🇦🇷', 'Buenos Ajres', ['Buenos Ajres', 'Buenos Aires']),
        napraviKvizEmoji('plus-nairobi-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🦁  🌍  🇰🇪', 'Najrobi', ['Najrobi', 'Nairobi']),
        napraviKvizEmoji('plus-kejptaun-emoji', 'GRADOVI', 'Koji grad u Južnoj Africi leži u podnožju Stone planine?', '🐧  ⛰️  🇿🇦', 'Kejptaun', ['Kejptaun', 'Cape Town']),
        napraviKvizEmoji('plus-marakes-emoji', 'GRADOVI', 'Koji marokanski grad u podnožju Atlasa zovu Crvenim gradom?', '🕌  🏜️  🇲🇦', 'Marakeš', ['Marakeš', 'Marrakesh']),
        napraviKvizEmoji('plus-bangkok-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🛕  🐘  🇹🇭', 'Bangkok'),
        napraviKvizEmoji('plus-seul-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🎤  🍜  🇰🇷', 'Seul', ['Seul', 'Seoul']),
        napraviKvizEmoji('plus-peking-emoji', 'GRADOVI', 'Koji je glavni grad države prikazane zastavom?', '🧱  🦆  🇨🇳', 'Peking', ['Peking', 'Beijing']),
        napraviKvizEmoji('plus-fudzi-emoji', 'PLANINE', 'Koju planinu predstavljaju emodžiji?', '🗻  🌸  🇯🇵', 'Fudži', ['Fudži', 'Fuji', 'Mount Fuji']),
        napraviKvizEmoji('plus-island-emoji', 'DRŽAVE', 'Koju državu predstavljaju emodžiji?', '🌋  🧊  🇮🇸', 'Island', ['Island', 'Iceland']),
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
    const oznaka = normalizujKvizTekst(pitanje?.kategorija);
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

function ukloniIzKvizReda(socketId) {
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
    const tekst = String(vrednost || '').trim().toUpperCase();

    // U latinici su DŽ, LJ i NJ višeslovna slova, pa kombinovani taster i
    // zasebni tasteri daju isti validan unos. U ćirilici su Џ, Љ i Њ pojedinačna
    // slova, zato nizovi ДЖ, ЛЈ i НЈ nisu validne zamene u kvizu.
    if (BazaPodataka.imaRastavljeniCirilicniDigraf(tekst)) return '';

    return BazaPodataka.presloviULatinicu(tekst)
        .replace(/Đ/g, 'DJ')
        .toLocaleLowerCase('sr-Latn-RS')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '');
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
            if (kopija.tip === 'anagram') pitanje.slova = promesajKvizStavke(pitanje.slova);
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

function napraviKvizSobu(igraci, testBot = false) {
    const sobaId = napraviKvizKod();
    return {
        id: sobaId,
        status: 'u_igri',
        igraci,
        testBot,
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

function napraviTestKvizMec(socket, igracNaMrezi) {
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
    const soba = napraviKvizSobu([igrac, bot], true);
    kvizSobe[soba.id] = soba;
    socket.join(soba.id);
    const pocetakMecaAt = zakaziPocetakKvizMeca(soba);
    io.to(socket.id).emit('kviz:pronadjenMec', {
        sobaId: soba.id,
        ja: { playerId: igrac.playerId, ime: igrac.ime, avatar: igrac.avatar },
        protivnik: { playerId: bot.playerId, ime: bot.ime, avatar: bot.avatar },
        pocetakMecaAt
    });
    return soba;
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

async function upisiPutZaKviz(soba, igrac) {
    // Atlas nema profil. Stvarnom igraču pripadaju koraci i u meču sa Atlasom.
    if (!igrac.bazaId || igrac.playerId === KVIZ_TEST_BOT.playerId || !soba.partijaId) return;
    const { ukupnoPoena } = rezultatKvizIgraca(soba, igrac);
    if (!Number.isSafeInteger(ukupnoPoena) || ukupnoPoena <= 0) return;

    // Samo konačni zbir sa servera, uključujući već obračunate bonuse.
    const id = `kviz:${soba.partijaId}`;
    let upis;
    try {
        upis = await dodajKvartalnePojmoveZaIgraca(igrac.bazaId, ukupnoPoena, id);
    } catch {
        // Isti ID štiti od dvostrukog upisa ako se izgubila samo potvrda baze.
        upis = await dodajKvartalnePojmoveZaIgraca(igrac.bazaId, ukupnoPoena, id);
    }
    if (!upis) throw new Error('Nedostaje potvrda upisa puta');
    return { koraci: ukupnoPoena, duplikat: upis.duplikat, statistika: upis.statistika };
}

async function potvrdiPutZaKviz(soba, igrac) {
    let potvrda;
    try {
        potvrda = await upisiPutZaKviz(soba, igrac);
        if (!potvrda) return;
    } catch (error) {
        console.error('Greška pri upisu puta za kviz', soba.partijaId, error);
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
    const pobednikPlayerIds = Array.isArray(forsiraniPobednici)
        ? forsiraniPobednici
        : rezultati
            .filter(rezultat => rezultat.ukupnoPoena === najboljiRezultat)
            .map(rezultat => rezultat.playerId);
    soba.pobednikPlayerIds = pobednikPlayerIds;

    upisiKvizTopListu(soba, razlog).catch(error => {
        console.error('Greška pri upisu kviz top liste', soba.partijaId, error);
    });

    io.to(soba.id).emit('kviz:krajMeca', {
        sobaId: soba.id,
        potvrdaPuta: true,
        razlog,
        nereseno: pobednikPlayerIds.length !== 1,
        pobednikPlayerIds,
        rezultati
    });

    for (const igrac of soba.ucesniciMeca) {
        void potvrdiPutZaKviz(soba, igrac);
    }
    upisiOdigranOnlineMec(soba, pobednikPlayerIds).catch(error => {
        console.error(`Greška pri upisu kviz meča ${soba.partijaId}:`, error);
    });

    soba.timeoutBrisanje = setTimeout(() => {
        if (kvizSobe[soba.id] === soba) delete kvizSobe[soba.id];
    }, 60 * 1000);
}

function trenutnoKvizPitanje(soba) {
    return soba?.runde?.[soba.indeksRunde]?.pitanja?.[soba.indeksPitanja] || null;
}

function napraviJavniPrikazKvizRunde(runda, pitanje) {
    const prikaz = {
        id: `${runda.id}:${pitanje.id}`,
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

// Razlikuj gradove čija se imena razlikuju samo po kvačicama (Ruše i Ruse).
// Varijante istog grada, npr. Kopar i Koper, i dalje dele isti ključ.
function kljucGradaZaKviz(naziv) {
    const rec = BazaPodataka.presloviULatinicu(String(naziv).trim().toUpperCase().normalize('NFC'));
    const { tacni } = BazaPodataka.indeksPojmova('grad');
    const bezKvacica = BazaPodataka.normalizujBezDijakritika(rec);
    const kljuc = x => BazaPodataka.dozvoljeniKanonskiOblici.grad[x] || x;
    const grad = kljuc(tacni.get(rec) || tacni.get(bezKvacica) || rec);
    if (tacni.has(bezKvacica) && grad !== kljuc(tacni.get(bezKvacica))) return grad.toLowerCase();
    return normalizujKvizTekst(grad);
}

function kljucZaTrojku(pitanje, unos) {
    const tekst = normalizujKvizTekst(unos);
    if (!tekst) return '';
    if (pitanje.bezIspravke?.some(naziv => normalizujKvizTekst(naziv) === tekst)) return '';
    for (const [varijanta, naziv] of Object.entries(pitanje.varijante || {})) {
        if (normalizujKvizTekst(varijanta) === tekst) {
            return pitanje.ogranicenaKategorija === 'grad' ? kljucGradaZaKviz(naziv) : normalizujKvizTekst(naziv);
        }
    }
    const kategorija = pitanje.ogranicenaKategorija || kategorijeKvizBaze[pitanje.kategorija];
    const primeri = pitanje.prihvaceni || [];
    const zadato = pitanje.pitanje?.match(/na slovo ([A-ZČĆŽŠĐ]+)/i)?.[1]?.toUpperCase()
        || (kategorija ? BazaPodataka.pocetnoSlovoPojma(primeri[0]) : '');
    if (kategorija && zadato) {
        // Isto prepoznavanje, isto slovo i isti ključ za bonus kao u Zemljopisu.
        const rec = String(unos).trim().toUpperCase();
        const pocetak = BazaPodataka.presloviULatinicu(rec);
        if (/^[ČĆŠŽĐ]/.test(pocetak) && pocetak[0] !== zadato) return '';
        const oblik = BazaPodataka.pronadjiPojamUBazi(kategorija, rec, zadato);
        const kljuc = BazaPodataka.dozvoljeniKanonskiOblici[kategorija]?.[oblik] || oblik;
        if (pitanje.ogranicenaKategorija) {
            if (!oblik || !primeri.some(pojam => pojam.toUpperCase() === kljuc)) return '';
            return kategorija === 'grad' ? kljucGradaZaKviz(kljuc) : normalizujKvizTekst(kljuc);
        }
        if (kategorija === 'drzava') return normalizujKvizTekst(kljuc);
        if (kategorija === 'grad' && !oblik && BazaPodataka.izuzetIzIspravkeGrada(rec)) return '';
        // Pojedina pitanja sadrže dodatne primere kojih još nema u glavnoj bazi.
        const primer = primeri.find(x => normalizujKvizTekst(x) === tekst && BazaPodataka.pocetnoSlovoPojma(x) === zadato);
        if (primer && (!oblik || normalizujKvizTekst(oblik) !== tekst)) {
            return normalizujKvizTekst(BazaPodataka.alijasi[kategorija]?.[primer.toUpperCase()] || primer);
        }
        if (oblik) return kategorija === 'grad' ? kljucGradaZaKviz(kljuc) : normalizujKvizTekst(kljuc);
    }

    // Za dodatne oblasti (npr. jezera) merodavan je skup odgovora samog pitanja.
    const slova = BazaPodataka.slovaZaPoredjenje(tekst);
    const pogoci = new Set();
    for (const primer of primeri) {
        if (zadato && BazaPodataka.pocetnoSlovoPojma(primer) !== zadato) continue;
        const naziv = normalizujKvizTekst(primer);
        if (naziv === tekst) return naziv;
        if (kategorija && BazaPodataka.indeksPojmova(kategorija).tacni.has(primer.toUpperCase())) continue;
        const cilj = BazaPodataka.slovaZaPoredjenje(naziv);
        if (slova[0] === cilj[0] && BazaPodataka.jednaGreska(slova, cilj)) pogoci.add(naziv);
    }
    return pogoci.size === 1 ? pogoci.values().next().value : '';
}

function tacanKvizTekst(tip, pitanje, unos) {
    const tekst = normalizujKvizTekst(unos);
    if (!tekst) return false;
    if (pitanje.kategorija?.includes('DRŽAVE') && BazaPodataka.iskljucenNazivDrzave(unos)) return false;
    if (pitanje.kategorija === 'GRADOVI' && BazaPodataka.izuzetIzIspravkeGrada(unos)) return false;
    // Kod slaganja pločica redosled je sam zadatak, a nema grešaka na tastaturi.
    if (tip === 'anagram') return tekst === normalizujKvizTekst(pitanje.resenje || pitanje.prihvaceni?.[0]);
    const odgovori = pitanje.prihvaceni || [];
    const prihvaceni = new Set(odgovori.map(normalizujKvizTekst));
    if (prihvaceni.has(tekst)) {
        return pitanje.kategorija !== 'GRADOVI' ||
            odgovori.some(x => kljucGradaZaKviz(x) === kljucGradaZaKviz(unos));
    }

    // Malina je zaseban odgovor, čak i kad se od masline razlikuje za jedno slovo.
    const kategorija = kategorijeKvizBaze[pitanje.kategorija];
    if (kategorija) {
        const { tacni } = BazaPodataka.indeksPojmova(kategorija);
        const oblik = tacni.get(BazaPodataka.normalizujBezDijakritika(String(unos)));
        if (oblik) {
            const kljuc = naziv => normalizujKvizTekst(BazaPodataka.dozvoljeniKanonskiOblici[kategorija]?.[naziv] || naziv);
            return odgovori.some(x => kljuc(x.toUpperCase()) === kljuc(oblik) ||
                normalizujKvizTekst(BazaPodataka.alijasi[kategorija]?.[x.toUpperCase()]) === kljuc(oblik));
        }
    }
    const slova = BazaPodataka.slovaZaPoredjenje(tekst);
    const zadato = [pitanje.pitanje, ...(pitanje.tragovi || [])].some(x => /na slovo\s/i.test(x));
    return [...prihvaceni].some(naziv => {
        const cilj = BazaPodataka.slovaZaPoredjenje(naziv);
        return (!zadato || slova[0] === cilj[0]) && BazaPodataka.jednaGreska(slova, cilj);
    });
}

function indeksIzabranogUljeza(odgovor) {
    const unos = odgovor.indeks ?? odgovor.indeksi?.[0];
    if (Number.isInteger(unos)) return unos;
    return typeof unos === 'string' && /^\d+$/.test(unos) ? Number(unos) : -1;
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
        const tacnih = pitanje.parovi.filter((par, indeks) => normalizujKvizTekst(spojeno[indeks]) === normalizujKvizTekst(par.desno)).length;
        return { tacno: tacnih > 0, tacnih, poeni: tacnih };
    }

    if (tip === 'uljez') {
        const tacno = indeksIzabranogUljeza(unos) === pitanje.uljezIndeks;
        return { tacno, tacnih: tacno ? 1 : 0, poeni: tacno ? pitanje.poeni : 0 };
    }

    if (tip === 'pikado') {
        const koordinata = unos.koordinate?.[0] || unos;
        const x = Number(koordinata.x);
        const y = Number(koordinata.y);
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) {
            return { tacno: false, tacnih: 0, poeni: 0, udaljenost: null };
        }
        const udaljenost = Math.hypot(x - pitanje.cilj.x, y - pitanje.cilj.y);
        const prag = pitanje.pragoviPoena.find(stavka => udaljenost <= stavka.udaljenost);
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
                    tacno: normalizujKvizTekst(izbor) === normalizujKvizTekst(par.desno)
                };
            });
        } else if (runda.tip === 'uljez') {
            const indeks = indeksIzabranogUljeza(odgovor);
            stavke = [{
                oznaka: 'ULJEZ',
                odgovor: pitanje.opcije[indeks] || '—',
                resenje: pitanje.opcije[pitanje.uljezIndeks] || '',
                tacno: indeks === pitanje.uljezIndeks
            }];
        } else if (runda.tip === 'pikado') {
            const koordinata = odgovor.koordinate?.[0] || odgovor;
            const x = Number(koordinata?.x);
            const y = Number(koordinata?.y);
            const imaPin = Number.isFinite(x) && Number.isFinite(y);
            stavke = [{
                oznaka: 'TVOJ PIN',
                odgovor: imaPin ? `(${Math.round(x)}%, ${Math.round(y)}%)` : '—',
                pin: imaPin ? { x, y } : null,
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
        io.to(soba.id).emit('kviz:pitanjeZakljuceno', {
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
    io.to(soba.id).emit('kviz:pitanjeZakljuceno', {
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
        io.to(soba.id).emit('kviz:rezultatRunde', {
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
            x: Math.min(98, Math.max(2, pitanje.cilj.x + (Math.cos(ugao) * odmak))),
            y: Math.min(98, Math.max(2, pitanje.cilj.y + (Math.sin(ugao) * odmak)))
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
        io.to(soba.id).emit('kviz:trag', {
            sobaId: soba.id,
            indeksRunde: soba.indeksRunde,
            indeksPitanja: soba.indeksPitanja,
            indeksIzazova: 0,
            indeksTraga: pitanje.aktivniTrag,
            tekst
        });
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
    zakaziTragoveMisterije(soba, runda, pitanje);
    io.to(soba.id).emit('kviz:runda', {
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

function ukloniIgracaIzKvizSoba(socket, razlog = 'napustio') {
    ukloniIzKvizReda(socket.id);
    for (const soba of Object.values(kvizSobe)) {
        const indeks = soba.igraci.findIndex(igrac => igrac.id === socket.id);
        if (indeks === -1) continue;

        const igracKojiIzlazi = soba.igraci[indeks];
        soba.igraci.splice(indeks, 1);
        socket.leave(soba.id);
        if (soba.status === 'zavrsena') return;

        const preostali = soba.igraci[0];
        if (preostali) {
            zakljuciKvizMec(soba, razlog === 'diskonekt' ? 'diskonekt' : 'predaja', [preostali.playerId]);
        } else {
            ocistiKvizTajmere(soba);
            delete kvizSobe[soba.id];
        }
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
    return nadimak.length >= 2
        && nadimak.length <= 20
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
    if (jwt.payload.iat && Number(jwt.payload.iat) > sada + 300) {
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
    if (!zahtev || zahtev.isticeAt < Date.now() || !nonce || nonce !== zahtev.vrednost) {
        throw greskaSaKodom(
            "GOOGLE_NONCE_NEISPRAVAN",
            "Google prijavu pokreni ponovo. Potvrda prijave je istekla."
        );
    }

    return zahtev.vrednost;
}

function potrosiGoogleNonce(socket) {
    if (socket && socket.data) delete socket.data.googleNonce;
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

    if (googleUidJeIspravan(trazeniUid) && GOOGLE_AUTH_DEV_MODE) {
        return trazeniUid;
    }

    if (!idToken && GOOGLE_CLIENT_IDS.length > 0) {
        throw greskaSaKodom("GOOGLE_TOKEN_OBAVEZAN", "Za Google nalog je potreban ID token.");
    }

    throw greskaSaKodom(
        "GOOGLE_AUTH_NIJE_PODESEN",
        "Google prijava nije podešena. Dodaj GOOGLE_CLIENT_ID ili uključi GOOGLE_AUTH_DEV_MODE za lokalno testiranje."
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
    return ocisceno;
}

function podaciSinhronizacijeZaKlijenta(igrac) {
    return {
        revizija: igrac.cloudRevizija || 0,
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

function normalizujTokeni(vrednost, podrazumevano = 3) {
    const broj = Number(vrednost);
    if (!Number.isFinite(broj)) return podrazumevano;
    return Math.max(0, Math.min(3, Math.floor(broj)));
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
    if (!igrac || igrac.tokeniDatum !== danas) {
        return { stanje: 3, datum: danas };
    }
    return { stanje: normalizujTokeni(igrac.tokeni), datum: danas };
}

function stanjePuta(igrac) {
    const stanje = {
        ciklus: igrac.sezonskiCiklus || oznakaKvartala(),
        sezonskiPojmovi: igrac.sezonskiPojmovi || 0,
        svaVremenaPojmovi: igrac.svaVremenaPojmovi || 0,
        rekordGradova: igrac.rekordGradova || 0,
        arhiva: igrac.arhiva || {},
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
        ...(napredak.riznica ? { riznica: { ...napredak.riznica, dukati: normalizujDukate(igrac.dukati) } } : {}),
        kvartal: stanjePuta(igrac),
        tokeni: stanjeTokenaZaDanas(igrac)
    };
}

// Jedan atomski upis proverava dnevni reset i troši token. Klijent nikada ne
// može da nametne stanje tokena promenom localStorage-a ili cloud paketa.
async function potrosiServerskiToken(bazaId) {
    const danas = datumIdBeograd();
    const igrac = await Igrac.findOneAndUpdate(
        {
            _id: bazaId,
            $or: [
                { tokeniDatum: { $ne: danas } },
                { tokeniDatum: danas, tokeni: { $gt: 0 } }
            ]
        },
        [
            {
                $set: {
                    tokeni: {
                        $cond: [
                            { $eq: ["$tokeniDatum", danas] },
                            { $ifNull: ["$tokeni", 3] },
                            3
                        ]
                    },
                    tokeniDatum: danas
                }
            },
            { $set: { tokeni: { $subtract: ["$tokeni", 1] } } }
        ],
        { returnDocument: 'after', updatePipeline: true }
    );
    return igrac;
}

async function vratiServerskiToken(bazaId) {
    const danas = datumIdBeograd();
    return Igrac.findOneAndUpdate(
        { _id: bazaId },
        [
            {
                $set: {
                    tokeni: {
                        $min: [3, {
                            $add: [{
                                $cond: [
                                    { $eq: ["$tokeniDatum", danas] },
                                    { $ifNull: ["$tokeni", 3] },
                                    3
                                ]
                            }, 1]
                        }]
                    },
                    tokeniDatum: danas
                }
            }
        ],
        { returnDocument: 'after', updatePipeline: true }
    );
}

async function dodajServerskiToken(bazaId) {
    const danas = datumIdBeograd();
    return Igrac.findOneAndUpdate(
        { _id: bazaId },
        [
            {
                $set: {
                    tokeni: {
                        $min: [3, {
                            $add: [{
                                $cond: [
                                    { $eq: ["$tokeniDatum", danas] },
                                    { $ifNull: ["$tokeni", 3] },
                                    3
                                ]
                            }, 1]
                        }]
                    },
                    tokeniDatum: danas
                }
            }
        ],
        { returnDocument: 'after', updatePipeline: true }
    );
}

function posaljiStanjeTokena(socketId, igrac) {
    if (!igrac) return;
    const stanje = stanjeTokenaZaDanas(igrac);
    io.to(socketId).emit("tokeniAzurirani", stanje);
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
const dnevneRunde = {
    anagram: 'Anagram', emoji: 'Emodži', misterija: 'Ko sam ja?', pikado: 'Pikado',
    uljez: 'Uljez', spojnice: 'Spojnice', brzopotezne: 'Trojke'
};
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

function dnevnoKvizPitanje(tip, ciklus, random) {
    const fond = dnevniFond.get(tip);
    const krug = Math.floor(ciklus / fond.length);
    const red = promesajDeterministicki(fond, napraviGenerator('dnevni:' + tip + ':' + krug));
    const sifra = red[ciklus - krug * fond.length];
    const p = dnevnaPitanja.get(sifra);
    const kategorija = tip === 'pikado' ? 'grad' : kategorijeKvizBaze[p.kategorija];
    const z = {
        tip, sifra, kljuc: 'kviz_' + tip, runda: dnevneRunde[tip],
        kategorija: kategorija || tip, naziv: kategorija ? DNEVNI_KATEGORIJE.find(k => k.id === kategorija).naziv : 'Kviz',
        tekst: p.pitanje
    };
    if (tip === 'misterija') z.tragovi = p.tragovi;
    if (tip === 'emoji') z.trag = p.emoji;
    if (tip === 'anagram') {
        const slova = promesajDeterministicki(p.slova, random);
        if (normalizujKvizTekst(slova.join('')) === normalizujKvizTekst(p.resenje)) slova.push(slova.shift());
        z.trag = slova.join(' ');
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
        z.naziv = 'Grad';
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
    return red.map(tip => dnevnoKvizPitanje(tip, dan + ponavljanje, random));
}

function proveriDnevnuGrupu(z, pitanje, odgovor, isteklo) {
    const trojke = z.tip === 'brzopotezne';
    const broj = trojke ? pitanje.trazeno : pitanje.parovi.length;
    const vidjeni = new Set();
    const stavke = Array.from({ length: broj }, (_, i) => {
        const unos = Array.isArray(odgovor) ? odgovor[i] || '' : '';
        const par = pitanje.parovi?.[i];
        const kljuc = trojke && unos ? kljucZaTrojku(pitanje, unos) : unos;
        const tacno = !isteklo && !!kljuc && !vidjeni.has(kljuc) && (trojke || unos === par.desno);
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
            if (/^\d+(\.\d+)?,\d+(\.\d+)?$/.test(odgovor)) {
                const [x, y] = odgovor.split(',').map(Number);
                if (x <= 100 && y <= 100) {
                    red.pin = { x, y };
                    red.tacno = !isteklo && Math.hypot(x - p.cilj.x, y - p.cilj.y) <= 15;
                }
            }
            return red;
        }
        if (z.tip === 'spojnice') red.resenje = p.parovi.find(par => par.levo === z.levo)?.desno;
        else if (z.tip === 'uljez') red.resenje = p.opcije[p.uljezIndeks];
        else red.resenje = p.prihvaceni[0];
        if (!isteklo && odgovor) {
            if (z.opcije) red.tacno = odgovor === red.resenje;
            else if (z.tip === 'brzopotezne') red.tacno = Boolean(kljucZaTrojku(p, odgovor));
            else red.tacno = tacanKvizTekst(z.tip, p, odgovor);
        }
        return red;
    });
}

function bonusZaDnevniNiz(brojDana) {
    if (brojDana > 0 && brojDana % 14 === 0) return 300;
    if (brojDana > 0 && brojDana % 7 === 0) return 150;
    if (brojDana > 0 && brojDana % 3 === 0) return 50;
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

function napraviDnevniOdgovor(stanje, dodatno = {}) {
    return {
        ponavljanjeDozvoljeno: DNEVNI_TEST_PONAVLJANJE,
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

function napraviCloudNapredakSaDnevnim(igrac, stanje, dukati, kvartalStatistika = null) {
    const napredak = igrac.cloudNapredak && typeof igrac.cloudNapredak === "object"
        ? { ...igrac.cloudNapredak }
        : {};
    const rezultat = stanje.rezultat || {};

    napredak.dnevniIzazov = {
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
    napredak.riznica = {
        ...(napredak.riznica && typeof napredak.riznica === "object" ? napredak.riznica : {}),
        dukati: normalizujDukate(dukati)
    };
    if (kvartalStatistika) {
        napredak.kvartal = {
            sezonskiPojmovi: kvartalStatistika.sezonskiPojmovi || 0,
            svaVremenaPojmovi: kvartalStatistika.svaVremenaPojmovi || 0
        };
    }

    return napredak;
}

function upisiDnevniUCloudNapredak(igrac, stanje, kvartalStatistika = null) {
    igrac.cloudNapredak = napraviCloudNapredakSaDnevnim(
        igrac,
        stanje,
        igrac.dukati,
        kvartalStatistika
    );
    igrac.markModified("cloudNapredak");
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

async function pronadjiIgracaPoProfilKljucu(profilKljuc) {
    if (!profilKljucJeIspravan(profilKljuc)) return null;
    return Igrac.findOne({
        $or: [
            { profilKljuc },
            { povezaniProfilKljucevi: profilKljuc }
        ]
    });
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

function spojiArtiklePoId(postojeci = [], dolazni = []) {
    const mapa = new Map();
    const dodaj = (artikal, prednostDolaznog = false) => {
        if (!artikal || typeof artikal !== "object" || !artikal.id) return;
        const prethodni = mapa.get(artikal.id) || {};
        mapa.set(artikal.id, {
            ...prethodni,
            ...artikal,
            kupljeno: Boolean(prethodni.kupljeno) || Boolean(artikal.kupljeno),
            opremljeno: prednostDolaznog
                ? Boolean(artikal.opremljeno)
                : Boolean(prethodni.opremljeno || artikal.opremljeno)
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
        mapa.set(playerId, { ...(mapa.get(playerId) || {}), ...stavka, playerId });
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
    ).slice(-MAKSIMALNO_SACUVANIH_ONLINE_MECEVA);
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
    ).slice(-MAKSIMALNO_SACUVANIH_ONLINE_MECEVA);
    ciljniIgrac.onlineObradjenePobede = spojiJedinstveneVrednosti(
        ciljniIgrac.onlineObradjenePobede,
        lokalniIgrac.onlineObradjenePobede
    ).slice(-MAKSIMALNO_SACUVANIH_ONLINE_MECEVA);
    ciljniIgrac.kvartalniObradjeniDogadjaji = spojiJedinstveneVrednosti(
        ciljniIgrac.kvartalniObradjeniDogadjaji,
        lokalniIgrac.kvartalniObradjeniDogadjaji
    ).slice(-300);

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

async function preusmeriVezeSpojenogProfila(stariPlayerId, noviPlayerId, ciljniBazaId) {
    if (!stariPlayerId || !noviPlayerId || stariPlayerId === noviPlayerId) return;

    await Promise.all([
        // MongoDB ne dozvoljava $pull i $addToSet nad istim poljem u jednoj
        // izmeni. Izvršavamo ih redom, tako da se stari prijatelj nikad ne
        // duplira i migracija ne puca kada gost ima prijatelje.
        (async () => {
            const filter = { _id: { $ne: ciljniBazaId }, prijatelji: stariPlayerId };
            const vlasnici = await Igrac.find(filter, { _id: 1 }).lean();
            const vlasnikIds = vlasnici.map(igrac => igrac._id);
            if (vlasnikIds.length === 0) return;
            await Igrac.updateMany({ _id: { $in: vlasnikIds } }, { $pull: { prijatelji: stariPlayerId } });
            await Igrac.updateMany({ _id: { $in: vlasnikIds } }, { $addToSet: { prijatelji: noviPlayerId } });
        })(),
        Igrac.updateMany(
            { _id: { $ne: ciljniBazaId }, 'zahteviPrijateljstva.playerId': stariPlayerId },
            { $set: { 'zahteviPrijateljstva.$[zahtev].playerId': noviPlayerId } },
            { arrayFilters: [{ 'zahtev.playerId': stariPlayerId }] }
        )
    ]);
}

function spojiCloudNapredak(postojeci, dolazni) {
    const stari = objektIliPrazan(postojeci);
    const novi = objektIliPrazan(dolazni);
    const spojeno = { ...stari, ...novi };

    spojeno.verzija = Math.max(Number(stari.verzija) || 1, Number(novi.verzija) || 1);
    spojeno.podesavanja = {
        ...objektIliPrazan(stari.podesavanja),
        ...objektIliPrazan(novi.podesavanja)
    };
    spojeno.riznica = spojiRiznicu(stari.riznica, novi.riznica);
    spojeno.trofeji = spojiTrofeje(stari.trofeji, novi.trofeji);
    spojeno.kvartal = spojiKvartal(stari.kvartal, novi.kvartal);
    spojeno.prijatelji = spojiPrijatelje(stari.prijatelji, novi.prijatelji);

    if (novi.dnevniIzazov || stari.dnevniIzazov) {
        spojeno.dnevniIzazov = novi.dnevniIzazov || stari.dnevniIzazov;
    }

    return spojeno;
}

function primeniNapredakNaBrojkeProfila(igrac, napredak) {
    if (
        napredak.riznica
        && typeof napredak.riznica.dukati !== "undefined"
    ) {
        igrac.dukati = normalizujDukate(napredak.riznica.dukati, igrac.dukati || 500);
    }
    // Posle početne migracije samo potvrđeni događaji menjaju broj koraka.
    if (napredak.kvartal && !igrac.lokalnaMigracijaZavrsena) {
        if ((!napredak.kvartal.ciklus || napredak.kvartal.ciklus === igrac.sezonskiCiklus)
            && typeof napredak.kvartal.sezonskiPojmovi !== "undefined") {
            igrac.sezonskiPojmovi = Math.max(
                Number(igrac.sezonskiPojmovi) || 0,
                Number(napredak.kvartal.sezonskiPojmovi) || 0
            );
        }
        if (typeof napredak.kvartal.svaVremenaPojmovi !== "undefined") {
            igrac.svaVremenaPojmovi = Math.max(
                Number(igrac.svaVremenaPojmovi) || 0,
                Number(napredak.kvartal.svaVremenaPojmovi) || 0
            );
        }
    }
}

function podaciProfilaZaKlijenta(igrac) {
    osigurajIdentitetIgraca(igrac);
    return {
        playerId: igrac.playerId,
        nadimak: igrac.nadimak,
        avatar: igrac.avatar || "atlas",
        profilTip: igrac.googleUid ? "google" : "lokalni",
        googlePovezan: Boolean(igrac.googleUid),
        googleUid: igrac.googleUid || null,
        dukati: normalizujDukate(igrac.dukati),
        tokeni: stanjeTokenaZaDanas(igrac).stanje,
        sezonskiPojmovi: igrac.sezonskiPojmovi,
        svaVremenaPojmovi: igrac.svaVremenaPojmovi,
        sinhronizacija: podaciSinhronizacijeZaKlijenta(igrac)
    };
}

function prijaviOnlineIgraca(socket, igrac) {
    osigurajIdentitetIgraca(igrac);
    if (onlineIgraci[socket.id]) kvizPozivi.prekini(socket);
    onlineIgraci[socket.id] = {
        id: socket.id,
        playerId: igrac.playerId,
        ime: igrac.nadimak,
        avatar: igrac.avatar || "atlas",
        bazaId: igrac._id
    };
    io.emit('azurirajBrojOnline', brojJedinstvenihOnlineIgraca());
    socket.emit('podaciProfila', podaciProfilaZaKlijenta(igrac));
    osveziPrijateljeZaSocket(socket.id).catch(error => {
        console.error("Greška pri početnom učitavanju prijatelja:", error);
    });
    osveziKvartalnePodatkeZaSocket(socket.id).catch(error => {
        console.error("Greška pri početnom učitavanju kvartalnih podataka:", error);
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
    const trajnoPrihvacena = Boolean(igrac && igrac.chatPravilaPrihvacenaAt);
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
        pravilaPrihvacena: chatPravilaSuPrihvacenaZaSocket(igrac, socketId),
        banovan,
        umutan,
        umutanDo: umutan ? new Date(umutanDo).toISOString() : null,
        poruka: banovan
            ? "Pristup globalnom četu ti je trajno onemogućen."
            : (umutan ? "Slanje poruka je privremeno onemogućeno zbog prijava." : ""),
        moderator: Boolean(igrac && CHAT_MODERATOR_PLAYER_IDS.has(igrac.playerId))
    };
}

function posaljiChatStatusIgracu(igrac) {
    if (!igrac || !igrac.playerId) return;
    Object.values(onlineIgraci).forEach(onlineIgrac => {
        if (onlineIgrac.playerId === igrac.playerId) {
            io.to(onlineIgrac.id).emit('chatStatusAzuriran', chatStatusZaIgraca(igrac, Date.now(), onlineIgrac.id));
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
        stanje.poslednjiTekst === tekst.toLocaleLowerCase("sr")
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
    stanje.poslednjiTekst = tekst.toLocaleLowerCase("sr");
    chatOgranicenjaPoIgracu.set(playerId, stanje);
    return { dozvoljeno: true };
}

function proveriChatSadrzaj(tekst) {
    const normalizovan = tekst.normalize("NFKC").toLocaleLowerCase("sr");
    if (/(?:https?:\/\/|www\.)/iu.test(normalizovan)) {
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
    return status.pravilaPrihvacena && !status.banovan && !status.umutan;
}

function chatGreskaZaStatus(status) {
    if (!status.pravilaPrihvacena) {
        return { kod: "CHAT_PRAVILA_NISU_PRIHVACENA", poruka: "Prvo prihvati pravila globalnog četa." };
    }
    if (status.banovan) return { kod: "CHAT_BANOVAN", poruka: status.poruka };
    if (status.umutan) return { kod: "CHAT_UMUTKAN", poruka: status.poruka, umutanDo: status.umutanDo };
    return null;
}

function jeChatModerator(igrac) {
    return Boolean(igrac && CHAT_MODERATOR_PLAYER_IDS.has(igrac.playerId));
}

async function ucitajChatIgracaIliOdgovori(socket, callback) {
    try {
        const igrac = await ucitajPrijavljenogIgraca(socket);
        if (igrac) return igrac;
        callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN", poruka: "Prvo sačekaj prijavu svog profila." });
    } catch (error) {
        console.error("Greška pri proveri chat profila:", error);
        callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Globalni chat trenutno nije dostupan." });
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
        odigraniMecevi,
        pobede,
        indeks: `${procenat}%`
    };
}

async function podaciPrijateljaZaKlijenta(igrac) {
    osigurajIdentitetIgraca(igrac);

    const prijateljIds = [...new Set((igrac.prijatelji || []).filter(Boolean))];
    const zahtevIds = [...new Set(
        (igrac.zahteviPrijateljstva || [])
            .map(zahtev => zahtev && zahtev.playerId)
            .filter(Boolean)
    )];
    const sviIds = [...new Set([...prijateljIds, ...zahtevIds])];

    const profili = sviIds.length > 0
        ? await Igrac.find({ playerId: { $in: sviIds } })
            .select('playerId nadimak avatar svaVremenaPoeni svaVremenaPojmovi odigraniOnlineMecevi onlinePobede')
            .lean()
        : [];
    const profiliPoId = new Map(profili.map(profil => [profil.playerId, profil]));

    const prijatelji = prijateljIds
        .map(playerId => profiliPoId.get(playerId))
        .filter(Boolean)
        .map(profil => ({
            ...izracunajOnlineUspeh(profil),
            playerId: profil.playerId,
            ime: profil.nadimak,
            avatar: profil.avatar || "atlas",
            poeni: profil.svaVremenaPoeni || 0,
            pojmovi: profil.svaVremenaPojmovi || 0,
            online: Boolean(pronadjiOnlineIgracaPoPlayerId(profil.playerId))
        }));

    const zahtevi = zahtevIds
        .map(playerId => profiliPoId.get(playerId))
        .filter(Boolean)
        .map(profil => ({
            playerId: profil.playerId,
            ime: profil.nadimak,
            avatar: profil.avatar || "atlas"
        }));

    return { prijatelji, zahtevi };
}

async function osveziPrijateljeZaSocket(socketId) {
    const onlineIgrac = onlineIgraci[socketId];
    if (!onlineIgrac) return;

    const igrac = await Igrac.findById(onlineIgrac.bazaId);
    if (!igrac) return;

    socketId && io.to(socketId).emit(
        'sinhronizacijaPrijatelja',
        await podaciPrijateljaZaKlijenta(igrac)
    );
}

async function posaljiTrajniZahtev(posiljalacOnline, ciljIgrac) {
    const posiljalac = await Igrac.findById(posiljalacOnline.bazaId);
    if (!posiljalac || !ciljIgrac) {
        return { uspeh: false, kod: "PROFIL_NIJE_PRONADJEN", poruka: "Igrač nije pronađen." };
    }

    osigurajIdentitetIgraca(posiljalac);
    osigurajIdentitetIgraca(ciljIgrac);
    await Promise.all([posiljalac.save(), ciljIgrac.save()]);

    if (posiljalac.playerId === ciljIgrac.playerId) {
        return { uspeh: false, kod: "SOPSTVENI_PROFIL", poruka: "Ne možeš poslati zahtev samom sebi." };
    }
    if ((posiljalac.prijatelji || []).includes(ciljIgrac.playerId)) {
        return { uspeh: false, kod: "VEC_PRIJATELJI", poruka: "Ovaj igrač ti je već prijatelj." };
    }

    const rezultat = await Igrac.updateOne(
        {
            _id: ciljIgrac._id,
            prijatelji: { $ne: posiljalac.playerId },
            "zahteviPrijateljstva.playerId": { $ne: posiljalac.playerId }
        },
        {
            $push: {
                zahteviPrijateljstva: {
                    playerId: posiljalac.playerId,
                    poslatoAt: new Date()
                }
            }
        }
    );

    if (rezultat.modifiedCount === 0) {
        return { uspeh: true, kod: "ZAHTEV_VEC_POSLAT", poruka: "Zahtev je već na čekanju." };
    }

    return {
        uspeh: true,
        kod: "ZAHTEV_POSLAT",
        zahtev: {
            playerId: posiljalac.playerId,
            ime: posiljalac.nadimak,
            avatar: posiljalac.avatar || "atlas"
        }
    };
}

async function obradiTrajniZahtev(primalacOnline, playerIdPosiljaoca, prihvaceno) {
    if (typeof playerIdPosiljaoca !== "string" || playerIdPosiljaoca.length < 10) {
        return { uspeh: false, kod: "ZAHTEV_NIJE_PRONADJEN" };
    }

    const primalac = await Igrac.findById(primalacOnline.bazaId);
    const posiljalac = await Igrac.findOne({ playerId: playerIdPosiljaoca });
    if (!primalac || !posiljalac) {
        return { uspeh: false, kod: "PROFIL_NIJE_PRONADJEN" };
    }

    osigurajIdentitetIgraca(primalac);
    const zahtevPostoji = (primalac.zahteviPrijateljstva || [])
        .some(zahtev => zahtev.playerId === posiljalac.playerId);
    if (!zahtevPostoji) {
        return { uspeh: false, kod: "ZAHTEV_NIJE_PRONADJEN" };
    }

    const operacije = [{
        updateOne: {
            filter: { _id: primalac._id },
            update: {
                $pull: { zahteviPrijateljstva: { playerId: posiljalac.playerId } },
                ...(prihvaceno ? { $addToSet: { prijatelji: posiljalac.playerId } } : {})
            }
        }
    }];

    if (prihvaceno) {
        operacije.push({
            updateOne: {
                filter: { _id: posiljalac._id },
                update: { $addToSet: { prijatelji: primalac.playerId } }
            }
        });
    }

    await Igrac.bulkWrite(operacije);
    return { uspeh: true, primalac, posiljalac };
}

async function obrisiTrajnoPrijateljstvo(igracOnline, playerIdPrijatelja) {
    if (typeof playerIdPrijatelja !== "string" || playerIdPrijatelja.length < 10) {
        return {
            uspeh: false,
            kod: "NEISPRAVAN_PRIJATELJ",
            poruka: "Prijatelj nije pronađen."
        };
    }

    const igrac = await Igrac.findById(igracOnline.bazaId);
    const prijatelj = await Igrac.findOne({ playerId: playerIdPrijatelja });
    if (!igrac || !prijatelj) {
        return {
            uspeh: false,
            kod: "PROFIL_NIJE_PRONADJEN",
            poruka: "Profil prijatelja više nije dostupan."
        };
    }

    osigurajIdentitetIgraca(igrac);
    osigurajIdentitetIgraca(prijatelj);

    const prijateljstvoPostoji = (igrac.prijatelji || []).includes(prijatelj.playerId)
        || (prijatelj.prijatelji || []).includes(igrac.playerId);
    if (!prijateljstvoPostoji) {
        return {
            uspeh: false,
            kod: "NIJE_PRIJATELJ",
            poruka: "Ovaj igrač više nije na tvojoj listi prijatelja."
        };
    }

    await Igrac.bulkWrite([
        {
            updateOne: {
                filter: { _id: igrac._id },
                update: { $pull: { prijatelji: prijatelj.playerId } }
            }
        },
        {
            updateOne: {
                filter: { _id: prijatelj._id },
                update: { $pull: { prijatelji: igrac.playerId } }
            }
        }
    ]);

    return {
        uspeh: true,
        igrac,
        prijatelj
    };
}

const KVARTALNI_LIGA_KLJUC = process.env.KVARTALNI_LIGA_KLJUC || "glavna";
const KVARTALNI_TEST_PROFIL_PREFIX = process.env.KVARTALNI_TEST_PROFIL_PREFIX || "";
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
async function zakljucajDnevnik(ciklus) {
    if (!Ekspedicije.arhiva(oznakaKvartala()).includes(ciklus)) return;
    const igraci = Igrac.find({
        ...kvartalniOpsegIgraca(), sezonskiCiklus: ciklus, sezonskiPojmovi: { $gt: 0 }
    }).sort({ sezonskiPojmovi: -1, nadimakNormalizovan: 1, _id: 1 })
        .select('nadimak avatar sezonskiPojmovi arhiva rekordGradova').lean().cursor();
    let pozicija = 0;
    const upisi = [];
    for await (const igrac of igraci) {
        const poeni = igrac.sezonskiPojmovi;
        const ranije = Ekspedicije.prethodneKartice({ arhiva: igrac.arhiva, rekordGradova: igrac.rekordGradova });
        const kartice = [...Ekspedicije.ruta(ciklus).pragovi]
            .filter(([id, prag]) => prag <= poeni && !ranije.has(id))
            .map(([id]) => id);
        const zapis = { poeni, pozicija: ++pozicija, kartice, ime: igrac.nadimak, avatar: igrac.avatar };
        upisi.push({ updateOne: {
            filter: { _id: igrac._id, sezonskiCiklus: ciklus },
            update: { $set: { ['dnevnikPuta.' + ciklus]: zapis },
                ...(poeni >= Ekspedicije.cilj ? { $addToSet: { trofejiPuta: ciklus } } : {}) }
        } });
        if (upisi.length === 500) await Igrac.bulkWrite(upisi.splice(0));
    }
    if (upisi.length) await Igrac.bulkWrite(upisi);
}

let prelazKvartala;
async function osigurajAktivniKvartal() {
    if (!prelazKvartala) prelazKvartala = proveriAktivniKvartal().finally(() => { prelazKvartala = null; });
    return prelazKvartala;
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

    if (stanje.aktivniCiklus !== trenutniCiklus) {
        const prethodniCiklus = stanje.aktivniCiklus;
        await zakljucajDnevnik(prethodniCiklus);
        const najbolji = await Igrac.find({
            ...kvartalniOpsegIgraca(),
            sezonskiCiklus: prethodniCiklus,
            sezonskiPojmovi: { $gt: 0 }
        })
            .sort({ sezonskiPojmovi: -1, nadimakNormalizovan: 1, _id: 1 })
            .limit(3)
            .select('playerId nadimak avatar sezonskiPojmovi')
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
                        avatar: igrac.avatar || "atlas",
                        pojmovi: igrac.sezonskiPojmovi || 0,
                        pozicija: indeks + 1
                    }))
                }
            },
            { upsert: true, returnDocument: 'after' }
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
                        { [prethodniCiklus]: { $min: [Ekspedicije.cilj, { $ifNull: ['$sezonskiPojmovi', 0] }] } }
                    ] },
                    sezonskiPojmovi: 0,
                    sezonskiCiklus: trenutniCiklus
                }
            }],
            { updatePipeline: true }
        );

        await LigaStanje.updateOne(
            { _id: stanje._id, aktivniCiklus: prethodniCiklus },
            { $set: { aktivniCiklus: trenutniCiklus } }
        );
        stanje.aktivniCiklus = trenutniCiklus;
    }

    await Igrac.updateMany(
        {
            ...kvartalniOpsegIgraca(),
            $or: [
                { sezonskiCiklus: { $exists: false } },
                { sezonskiCiklus: null },
                { sezonskiCiklus: "" }
            ]
        },
        { $set: { sezonskiCiklus: trenutniCiklus } }
    );

    return trenutniCiklus;
}

function igracZaKvartalnuListu(igrac, polje) {
    return {
        playerId: igrac.playerId,
        ime: igrac.nadimak,
        avatar: igrac.avatar || "atlas",
        pojmovi: igrac[polje] || 0
    };
}

async function napraviKvartalneListe() {
    const ciklus = await osigurajAktivniKvartal();

    const sezona = await Promise.all(KVARTALNI_NIVOI.map(async nivo => {
        const igraci = await Igrac.find({
            ...kvartalniOpsegIgraca(),
            sezonskiCiklus: ciklus,
            sezonskiPojmovi: { $gte: Math.max(0, nivo.min), $lte: nivo.max }
        })
            .sort({ sezonskiPojmovi: -1, nadimakNormalizovan: 1 })
            .select('playerId nadimak avatar sezonskiPojmovi')
            .lean();
        return igraci.map(igrac => igracZaKvartalnuListu(igrac, 'sezonskiPojmovi'));
    }));

    const svaVremenaIgraci = await Igrac.find({
        ...kvartalniOpsegIgraca(),
        svaVremenaPojmovi: { $gt: 0 }
    })
        .sort({ svaVremenaPojmovi: -1, nadimakNormalizovan: 1 })
        .limit(100)
        .select('playerId nadimak avatar svaVremenaPojmovi')
        .lean();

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
    const medaljePoIgracu = new Map();

    zavrseniCiklusi.forEach(zavrseniCiklus => {
        (zavrseniCiklus.topTri || []).forEach(osvajac => {
            if (!osvajac.playerId) return;
            const postojeci = medaljePoIgracu.get(osvajac.playerId) || {
                playerId: osvajac.playerId,
                ime: osvajac.ime,
                avatar: osvajac.avatar || "atlas",
                zlato: 0,
                srebro: 0,
                bronza: 0
            };
            if (osvajac.pozicija === 1) postojeci.zlato++;
            else if (osvajac.pozicija === 2) postojeci.srebro++;
            else if (osvajac.pozicija === 3) postojeci.bronza++;
            medaljePoIgracu.set(osvajac.playerId, postojeci);
        });
    });

    const medalje = [...medaljePoIgracu.values()];
    const aktuelniProfili = medalje.length > 0
        ? await Igrac.find({ playerId: { $in: medalje.map(igrac => igrac.playerId) } })
            .select('playerId nadimak avatar')
            .lean()
        : [];
    const profiliPoId = new Map(aktuelniProfili.map(igrac => [igrac.playerId, igrac]));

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
            || a.ime.localeCompare(b.ime, 'sr');
    });

    const sampioni = zavrseniCiklusi
        .map(zavrseniCiklus => {
            const sampion = (zavrseniCiklus.topTri || []).find(igrac => igrac.pozicija === 1);
            if (!sampion) return null;
            const profil = profiliPoId.get(sampion.playerId);
            return {
                playerId: sampion.playerId,
                ime: profil ? profil.nadimak : sampion.ime,
                avatar: profil ? (profil.avatar || "atlas") : (sampion.avatar || "atlas"),
                ciklus: zavrseniCiklus.naziv,
                poeni: sampion.pojmovi || 0
            };
        })
        .filter(Boolean);

    return {
        ciklus,
        sezona,
        svaVremena: svaVremenaIgraci.map(igrac => igracZaKvartalnuListu(igrac, 'svaVremenaPojmovi')),
        medalje,
        sampioni
    };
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
        pojmovi: arhiva ? p.arhiva?.[arhiva] || 0 : p.sezonskiPojmovi || 0
    }));
}

async function osveziKvartalnePodatkeZaSocket(socketId) {
    const onlineIgrac = onlineIgraci[socketId];
    if (!onlineIgrac) return;

    await osigurajAktivniKvartal();
    const igrac = await Igrac.findById(onlineIgrac.bazaId)
        .select('sezonskiCiklus sezonskiPojmovi svaVremenaPojmovi rekordGradova arhiva dnevnikPuta trofejiPuta kartice')
        .lean();
    if (!igrac || onlineIgraci[socketId] !== onlineIgrac) return;
    const stanje = stanjePuta(igrac);
    if (stanje.kartice.length > (igrac.kartice?.length || 0)) {
        await Igrac.updateOne({ _id: igrac._id }, { $addToSet: { kartice: { $each: stanje.kartice } } });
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
const MAKSIMALNO_SACUVANIH_ONLINE_MECEVA = 300;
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
        || potvrdjeniPoeni < 0
        || potvrdjeniPoeni > MAKSIMALNO_POENA_PO_MECU
    ) {
        return false;
    }

    return dodajPoeneNaListu(onlineIgrac.bazaId, soba.partijaId, potvrdjeniPoeni, oznakePeriodaTopListe(), '');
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
    const mecevi = prefiks + 'topListaObradjeniMecevi';
    const rezultat = await Igrac.updateOne(
        { _id: bazaId, [mecevi]: { $ne: partijaId } },
        [{
            $set: {
                [prefiks + 'nedeljniPoeni']: zbir('nedeljniPoeni', 'topListaNedeljniPeriod', period.nedeljni),
                [prefiks + 'topListaNedeljniPeriod']: period.nedeljni,
                [prefiks + 'mesecniPoeni']: zbir('mesecniPoeni', 'topListaMesecniPeriod', period.mesecni),
                [prefiks + 'topListaMesecniPeriod']: period.mesecni,
                [prefiks + 'svaVremenaPoeni']: {
                    $add: [{ $ifNull: ['$' + prefiks + 'svaVremenaPoeni', 0] }, poeni]
                },
                [mecevi]: {
                    $slice: [{
                        $concatArrays: [{ $ifNull: ['$' + mecevi, []] }, [partijaId]]
                    }, -MAKSIMALNO_SACUVANIH_ONLINE_MECEVA]
                }
            }
        }],
        { updatePipeline: true }
    );
    return rezultat.modifiedCount > 0;
}

async function upisiKvizTopListu(soba, razlog) {
    const igraci = soba?.ucesniciMeca;
    if (razlog !== 'zavrseno' || soba?.status !== 'zavrsena' || soba.testBot || !soba.partijaId
        || soba.runde?.length !== KVIZ_BROJ_RUNDI || soba.indeksRunde !== KVIZ_BROJ_RUNDI - 1
        || !soba.rundaZakljucena || !trenutnoKvizPitanje(soba)
        || soba.indeksPitanja !== soba.runde[soba.indeksRunde].pitanja.length - 1
        || igraci?.length !== 2 || String(igraci[0].bazaId) === String(igraci[1].bazaId)
        || igraci[0].playerId === igraci[1].playerId
        || igraci.some(i => !i.bazaId || !i.playerId || i.playerId === KVIZ_TEST_BOT.playerId)) return [];

    const period = oznakePeriodaTopListe();
    return Promise.all(igraci.map(async igrac => {
        const { ukupnoPoena } = rezultatKvizIgraca(soba, igrac);
        if (!Number.isSafeInteger(ukupnoPoena) || ukupnoPoena <= 0) return false;
        return dodajPoeneNaListu(igrac.bazaId, soba.partijaId, ukupnoPoena, period, 'kvizTopLista.');
    }));
}

async function ucitajTopListu(bazaId, igra) {
    const profil = await Igrac.findById(bazaId).select('playerId prijatelji').lean();
    if (!profil) return { greska: true };
    const prijatelji = new Set([profil.playerId, ...(profil.prijatelji || [])]);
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
            .sort({ [putanja]: -1, nadimak: 1, playerId: 1 })
            .select('playerId nadimak avatar ' + putanja)
            .lean();
        globalno[kljuc] = redovi.map(i => ({
            playerId: i.playerId, nadimak: i.nadimak, avatar: i.avatar,
            [polje]: (prefiks ? i.kvizTopLista : i)[polje]
        }));
        grupaPrijatelja[kljuc] = globalno[kljuc].filter(i => prijatelji.has(i.playerId));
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
    return zavrsili
        .filter(igrac => (Number(soba.serverPoeni?.[igrac.playerId]) || 0) === najboljiRezultat)
        .map(igrac => igrac.playerId);
}

async function upisiTopListuZavrseneSobe(soba) {
    if (!soba || soba.status !== 'zavrsena' || !['javna', 'poziv'].includes(soba.tipSobe)) {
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

    const zavrsiliPlayerIds = new Set((soba.igraci || []).map(igrac => igrac.playerId).filter(Boolean));
    return [...new Set(
        soba.ucesniciMeca
            .map(igrac => igrac.playerId)
            .filter(playerId => playerId && (
                soba.status !== 'zavrsena' || zavrsiliPlayerIds.has(playerId)
            ))
    )];
}

async function upisiOdigranOnlineMec(soba, pobednikPlayerIds = []) {
    if (!soba || !soba.partijaId || !Array.isArray(soba.ucesniciMeca)) return;
    // Meč sa Atlasom nosi korake, ali se ne računa u online pobede i mečeve.
    if (soba.testBot) return;
    if (soba.statistikaMecaPromise) return soba.statistikaMecaPromise;

    // Atlas Bot je samo lokalni protivnik za interno testiranje i nema profil
    // kojem treba beležiti online statistiku.
    const ucesnici = playerIdsZaUpisOnlineMeca(soba)
        .filter(playerId => playerId !== KVIZ_TEST_BOT.playerId);
    const pobednici = [...new Set(
        pobednikPlayerIds.filter(playerId => ucesnici.includes(playerId))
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
                            $each: [soba.partijaId],
                            $slice: -MAKSIMALNO_SACUVANIH_ONLINE_MECEVA
                        }
                    }
                }
            }
        }));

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
                                $each: [soba.partijaId],
                                $slice: -MAKSIMALNO_SACUVANIH_ONLINE_MECEVA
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

async function upisiPobeduOnlineMeca(playerId, partijaId) {
    if (!playerId || !partijaId) return false;
    const rezultat = await Igrac.updateOne(
        {
            playerId,
            onlineObradjenePobede: { $ne: partijaId }
        },
        {
            $inc: { onlinePobede: 1, pobede: 1 },
            $push: {
                onlineObradjenePobede: {
                    $each: [partijaId],
                    $slice: -MAKSIMALNO_SACUVANIH_ONLINE_MECEVA
                }
            }
        }
    );
    return rezultat.modifiedCount > 0;
}

async function dodajKvartalnePojmoveZaIgraca(bazaId, brojPojmova, dogadjajId = "") {
    brojPojmova = Number(brojPojmova);
    if (!Number.isSafeInteger(brojPojmova) || brojPojmova < 1 || (brojPojmova > 7 && !dogadjajId.startsWith('kviz:'))) {
        return null;
    }

    const ciklus = await osigurajAktivniKvartal();
    // Ponovo izračunaj nagrade ako se drugi meč upiše pre ovog.
    for (let pokusaj = 0; pokusaj < 6; pokusaj++) {
        const pre = await Igrac.findById(bazaId, 'sezonskiCiklus sezonskiPojmovi svaVremenaPojmovi rekordGradova arhiva dnevnikPuta trofejiPuta kartice kvartalniObradjeniDogadjaji');
        if (!pre) return null;
        const stanje = stanjePuta(pre);
        if (dogadjajId && pre.kvartalniObradjeniDogadjaji?.includes(dogadjajId))
            return { igrac: pre, duplikat: true, statistika: stanje };
        const filter = {
            _id: bazaId, sezonskiCiklus: ciklus, sezonskiPojmovi: stanje.sezonskiPojmovi
        };
        const napredak = Ekspedicije.dodaj(stanje, brojPojmova);
        const azuriranje = {
            $inc: { sezonskiPojmovi: brojPojmova, svaVremenaPojmovi: brojPojmova },
            $addToSet: { kartice: { $each: napredak.kartice } }
        };
        if (napredak.nagrada) {
            azuriranje.$inc.dukati = napredak.nagrada;
            azuriranje.$inc.cloudRevizija = 1;
        }
        if (stanje.sezonskiPojmovi + brojPojmova >= Ekspedicije.cilj)
            azuriranje.$addToSet.trofejiPuta = ciklus;
        if (dogadjajId) {
            filter.kvartalniObradjeniDogadjaji = { $ne: dogadjajId };
            azuriranje.$push = { kvartalniObradjeniDogadjaji: { $each: [dogadjajId], $slice: -300 } };
        }
        const igrac = await Igrac.findOneAndUpdate(filter, azuriranje, { returnDocument: 'after' });
        if (igrac) return { igrac, duplikat: false, statistika: { ...stanjePuta(igrac), noveKartice: napredak.noveKartice,
            ...(napredak.nagrada ? { nagradaPuta: napredak.nagrada, dukati: igrac.dukati, revizijaPuta: igrac.cloudRevizija } : {}) } };
    }
    throw new Error('Promenjen profil prilikom upisa puta');
}

function zavrsiRunduUSobi(soba, razlog = "svi_odgovorili") {
    if (!soba || soba.rundaZakljucena) return;

    soba.rundaZakljucena = true;
    if (soba.timeoutRunde) clearTimeout(soba.timeoutRunde);
    soba.timeoutRunde = null;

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

    obracunajServerskePoeneRunde(soba);

    if (soba.trenutnaRunda >= 6) {
        soba.status = 'zavrsena';
        soba.pobednikPlayerIds = odrediPobednikeMeca(soba);
        upisiOdigranOnlineMec(soba, soba.pobednikPlayerIds).catch(error => {
            console.error(`Greška pri upisu završenog online meča ${soba.partijaId}:`, error);
        });
        upisiTopListuZavrseneSobe(soba).catch(error => {
            console.error(`Greška pri upisu poena završenog meča ${soba.partijaId}:`, error);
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

            console.log(`⏭️ Serverski raspored pokreće sledeću rundu u sobi ${soba.id}.`);
            zapocniRunduUSobi(soba, io, soba.sledecaRundaPocinjeAt);
        }, Math.max(
            0,
            soba.sledecaRundaPocinjeAt - PRIPREMA_SLEDECE_RUNDE_MS - Date.now()
        ));
    }

    console.log(`Runda ${soba.trenutnaRunda} u sobi ${soba.id} zaključena (${razlog}).`);
}

async function naplatiTokeneZaPocetakMeca(soba) {
    const ucesnici = [...soba.igraci];
    const naplaceni = [];
    let bezTokena = null;

    for (const igracUSobi of ucesnici) {
        const igrac = await potrosiServerskiToken(igracUSobi.bazaId);
        if (!igrac) {
            bezTokena = igracUSobi;
            break;
        }
        naplaceni.push({ igracUSobi, igrac });
    }

    const sastavSobeSePromenio = (
        sobe[soba.id] !== soba
        || soba.igraci.length !== ucesnici.length
        || ucesnici.some(igracUSobi => !soba.igraci.some(igrac => igrac.id === igracUSobi.id))
    );
    if (bezTokena || sastavSobeSePromenio) {
        await Promise.all(naplaceni.map(({ igracUSobi }) => vratiServerskiToken(igracUSobi.bazaId)));
        return { uspeh: false, bezTokena, sastavSobeSePromenio };
    }

    naplaceni.forEach(({ igracUSobi, igrac }) => posaljiStanjeTokena(igracUSobi.id, igrac));
    return { uspeh: true };
}

async function zapocniRunduUSobi(soba, io, planiraniPocetakAt = null) {
    if (!soba || sobe[soba.id] !== soba || soba.igraci.length === 0) return;

    if (soba.timeoutCekanjaSledeceRunde) {
        clearTimeout(soba.timeoutCekanjaSledeceRunde);
        soba.timeoutCekanjaSledeceRunde = null;
    }

    if (soba.trenutnaRunda === 0) {
        if (soba.igraci.length < 2) return;
        if (soba.naplataTokenaUToku) return;
        soba.cekaDopunu = null;
        soba.naplataTokenaUToku = true;
        let naplata;
        try {
            naplata = await naplatiTokeneZaPocetakMeca(soba);
        } catch (error) {
            console.error(`Greška pri naplati tokena za sobu ${soba.id}:`, error);
            soba.naplataTokenaUToku = false;
            io.to(soba.id).emit('pocetakMecaOdbijen', {
                poruka: 'Tokeni trenutno nisu dostupni. Pokušajte ponovo.'
            });
            return;
        }
        soba.naplataTokenaUToku = false;
        if (!naplata.uspeh) {
            if (naplata.sastavSobeSePromenio) {
                io.to(soba.id).emit('pocetakMecaOdbijen', { poruka: 'Sastav sobe se promenio. Sačekajte sve igrače pa pokušajte ponovo.' });
            } else {
                soba.cekaDopunu = { id: naplata.bezTokena.id, igraci: [...soba.igraci] };
                for (const p of soba.igraci) {
                    io.to(p.id).emit('pocetakMecaOdbijen', p === naplata.bezTokena
                        ? { kod: 'NEMA_TOKENA', kodSobe: soba.id, poruka: 'Nemaš token za ovaj meč.' }
                        : { poruka: 'Čekamo da drugi igrač dopuni tokene. Tvoj token nije potrošen.' });
                }
            }
            return;
        }
        pripremiIdentitetOnlineMeca(soba);
    }

    soba.status = 'u_igri';
    soba.trenutnaRunda++;
    soba.odgovoriOveRunde = [];
    soba.rundaZakljucena = false;

    soba.igraci.forEach(i => {
        i.spremniOdgovori = false;
        i.spremniZaSledecuRundu = false;
    });

    let dostupnaSlova = svaSlova.filter(s => !soba.iskoriscenaSlova.includes(s));
    if (dostupnaSlova.length === 0) dostupnaSlova = svaSlova;
    
    const zadatoSlovo = dostupnaSlova[Math.floor(Math.random() * dostupnaSlova.length)];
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
    soba.rundaId = `${soba.id}:${soba.trenutnaRunda}:${soba.pocetakRundeAt}`;

    const podaciRunde = {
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

    console.log(`Runda ${soba.trenutnaRunda} u sobi ${soba.id} zakazana za ${new Date(soba.pocetakRundeAt).toISOString()}. Slovo: ${zadatoSlovo}`);

    if (soba.timeoutRunde) clearTimeout(soba.timeoutRunde);
    soba.timeoutRunde = setTimeout(() => {
        console.log(`⏳ Istekao autoritativni tajmer za sobu ${soba.id}. Zaključujem rundu.`);
        zavrsiRunduUSobi(soba, "istek_vremena");
    }, Math.max(0, soba.krajRundeAt - Date.now() + MREZNA_REZERVA_NAKON_RUNDE_MS));
}

function proveriIPokreniSledecuRundu(soba) {
    if (soba.igraci.length === 0) return;
    const sviSpremni = soba.igraci.every(i => i.spremniZaSledecuRundu);
    if (sviSpremni && soba.status === 'u_igri' && soba.rundaZakljucena) {
        console.log(`✅ Svi igrači u sobi ${soba.id} spremni su za već zakazani zajednički start.`);
    }
}

function opisRazlogaNapustanja(razlog = "napustio") {
    const kod = razlog === "varanje" ? "anti_cit" : razlog;
    if (kod === "anti_cit") {
        return {
            kod,
            naslov: "Anti-Cheat izbacivanje",
            tekst: "je izbačen Anti-Cheat sistemom zbog napuštanja aplikacije tokom runde."
        };
    }
    if (kod === "diskonekt") {
        return {
            kod,
            naslov: "Igrač je izgubio vezu",
            tekst: "je izgubio konekciju sa serverom."
        };
    }
    if (kod === "odustao") {
        return {
            kod,
            naslov: "Igrač je odustao",
            tekst: "je odustao od čekanja."
        };
    }
    if (kod === "zavrsio") {
        return {
            kod,
            naslov: "Igrač je završio",
            tekst: "je završio meč."
        };
    }
    if (kod === "bez_tokena") {
        return {
            kod,
            naslov: "Igrač nema token",
            tekst: "nije imao token za početak meča."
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

function zatvoriSobuZbogNeuspesnogPoziva(soba, detalji = {}) {
    const dogadjaj = posaljiDogadjajSobe(soba, 'soba_zatvorena', {
        naslov: detalji.naslov || "Soba je zatvorena",
        poruka: detalji.poruka || "Soba je zatvorena jer nema više pozvanih igrača koji mogu da uđu.",
        ...detalji
    });

    (soba.pozvaniSocketIds || []).forEach(socketId => {
        io.to(socketId).emit('pozivUSobuOtkazan', dogadjaj);
    });
    ocistiTajmereSobe(soba);
    delete sobe[soba.id];
    return dogadjaj;
}

function smanjiPozivnuSobuIliZatvori(soba, tip, detalji = {}) {
    if (!soba || soba.tipSobe !== "poziv" || soba.status !== "cekanje") return null;

    soba.maxIgraca = Math.max(1, soba.maxIgraca - 1);
    if (soba.maxIgraca <= 1) {
        return {
            zatvorena: true,
            dogadjaj: zatvoriSobuZbogNeuspesnogPoziva(soba, {
                ...detalji,
                razlogZatvaranja: tip,
                naslov: detalji.naslov || "Poziv nije prihvaćen",
                poruka: detalji.poruka || "Soba je zatvorena jer nema drugih pozvanih igrača."
            })
        };
    }

    const sobaSpremna = soba.igraci.length >= soba.maxIgraca;
    return {
        zatvorena: false,
        sobaSpremna,
        dogadjaj: posaljiDogadjajSobe(soba, tip, {
            ...detalji,
            sobaSpremna
        })
    };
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

function pokreniKvizPar(par, prijateljski = false) {
    const igraci = par.map(({ id, playerId, bazaId, ime, avatar }) => ({ id, playerId, bazaId, ime, avatar: avatar || 'atlas' }));
    const soba = napraviKvizSobu(igraci);
    kvizSobe[soba.id] = soba;
    for (const p of igraci) io.sockets.sockets.get(p.id).join(soba.id);
    const pocetakMecaAt = zakaziPocetakKvizMeca(soba);
    const javni = igraci.map(({ playerId, ime, avatar }) => ({ playerId, ime, avatar }));
    igraci.forEach((p, i) => io.to(p.id).emit('kviz:pronadjenMec', {
        sobaId: soba.id, ja: javni[i], protivnik: javni[1-i], pocetakMecaAt, prijateljski
    }));
    return { uspeh: true, sobaId: soba.id, pronadjenProtivnik: true, pocetakMecaAt };
}

const kvizPozivi = require('./kviz-pozivi')({
    io, online: onlineIgraci,
    prijatelji: async ja => {
        const profil = await Igrac.findById(ja.bazaId).select('playerId prijatelji').lean();
        if (!profil?.prijatelji?.length || profil.playerId !== ja.playerId) return [];
        const lista = await Igrac.find({
            playerId: { $in: profil.prijatelji, $ne: ja.playerId },
            prijatelji: ja.playerId, spojenUPlayerId: null
        }).select('playerId nadimak avatar').sort({ nadimak: 1 }).lean();
        return lista.map(p => ({ playerId: p.playerId, ime: p.nadimak, avatar: p.avatar }));
    },
    zauzet: p => kvizRedCekanja.some(id => onlineIgraci[id]?.playerId === p.playerId) ||
        [kvizSobe, sobe].some(grupa => Object.values(grupa).some(s =>
            s.status !== 'zavrsena' && s.igraci.some(i => i.playerId === p.playerId))),
    naplati: potrosiServerskiToken, vrati: vratiServerskiToken,
    osveziTokene: posaljiStanjeTokena, pokreni: par => pokreniKvizPar(par, true)
});

io.on('connection', (socket) => {
    kvizPozivi.povezi(socket);
    console.log(`🟢 Novi igrač se povezao: ${socket.id}`);

    // ID token se potvrđuje i potpisom i jednokratnim nonce-om vezanim za ovu sesiju.
    // Tako ukradeni ili snimljeni token ne može da se ponovo upotrebi za prijavu.
    socket.on('zatraziGoogleNonce', (callback = () => {}) => {
        const nonce = napraviGoogleNonce();
        socket.data.googleNonce = {
            vrednost: nonce,
            isticeAt: Date.now() + (2 * 60 * 1000)
        };
        callback({ uspeh: true, nonce, isticeAt: socket.data.googleNonce.isticeAt });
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
    socket.on('kviz:traziMec', async (callback = () => {}) => {
        if (typeof callback !== 'function') callback = () => {};
        const igracNaMrezi = onlineIgraci[socket.id];
        if (!igracNaMrezi) {
            return callback({ uspeh: false, poruka: 'Prvo kreiraj i potvrdi svoj profil.' });
        }

        const id = igracNaMrezi.playerId;
        if (kvizPozivi.ima(id) || kvizPozivi.obicanDuel.has(id)) {
            return callback({ uspeh: false, poruka: 'Već imaš poziv ili duel u toku.' });
        }
        let drugi;
        kvizPozivi.obicanDuel.add(id);
        try {
            const vecIgra = Object.values(kvizSobe).some(soba => (
                soba.status !== 'zavrsena' && soba.igraci.some(igrac => igrac.playerId === igracNaMrezi.playerId)
            ));
            if (vecIgra) {
                return callback({ uspeh: false, poruka: 'Već si u aktivnom kviz meču.' });
            }

            ukloniIzKvizReda(socket.id);
            if (KVIZ_TEST_BOT_OMOGUCEN) {
                const naplaceniToken = await potrosiServerskiToken(igracNaMrezi.bazaId);
                if (!naplaceniToken) {
                    return callback({ uspeh: false, kod: 'NEMA_TOKENA', poruka: 'Nemaš token za Zemljopis kviz.' });
                }
                posaljiStanjeTokena(socket.id, naplaceniToken);
                const soba = napraviTestKvizMec(socket, igracNaMrezi);
                return callback({ uspeh: true, sobaId: soba.id, pronadjenProtivnik: true, testBot: true });
            }

            let protivnikSocketId = null;
            while (kvizRedCekanja.length > 0 && !protivnikSocketId) {
                const kandidat = kvizRedCekanja.shift();
                if (
                    kandidat !== socket.id
                    && onlineIgraci[kandidat] && onlineIgraci[kandidat].playerId !== igracNaMrezi.playerId
                    && io.sockets.sockets.get(kandidat)
                ) {
                    protivnikSocketId = kandidat;
                }
            }

            if (!protivnikSocketId) {
                kvizRedCekanja.push(socket.id);
                return callback({ uspeh: true, ceka: true });
            }

            const protivnikSocket = io.sockets.sockets.get(protivnikSocketId);
            const protivnikNaMrezi = onlineIgraci[protivnikSocketId];
            if (!protivnikSocket || !protivnikNaMrezi) {
                kvizRedCekanja.push(socket.id);
                return callback({ uspeh: true, ceka: true });
            }

            const igraci = [protivnikNaMrezi, igracNaMrezi];
            drugi = protivnikNaMrezi.playerId;
            kvizPozivi.obicanDuel.add(drugi);
            const naplaceni = [];
            for (const igrac of igraci) {
                const stanje = await potrosiServerskiToken(igrac.bazaId);
                if (!stanje) {
                    await Promise.all(naplaceni.map(naplacen => vratiServerskiToken(naplacen.igrac.bazaId)));
                    const odbijen = p => p === igrac
                        ? { uspeh: false, kod: 'NEMA_TOKENA', poruka: 'Nemaš token za Zemljopis kviz.' }
                        : { uspeh: false, kod: 'PROTIVNIK_BEZ_TOKENA', poruka: 'Protivnik nema token. Tvoj token nije potrošen. Pokušaj ponovo.' };
                    protivnikSocket.emit('kviz:mecOdbijen', odbijen(protivnikNaMrezi));
                    return callback(odbijen(igracNaMrezi));
                }
                naplaceni.push({ igrac, stanje });
            }
            naplaceni.forEach(({ igrac, stanje }) => posaljiStanjeTokena(igrac.id, stanje));
            callback(pokreniKvizPar(igraci));
        } catch (error) {
            console.error('Greška pri uparivanju za kviz', error);
            callback({ uspeh: false, poruka: 'Duel trenutno nije dostupan.' });
        } finally {
            kvizPozivi.obicanDuel.delete(id);
            if (drugi) kvizPozivi.obicanDuel.delete(drugi);
        }
    });

    socket.on('kviz:otkaziCekanje', () => {
        ukloniIzKvizReda(socket.id);
    });

    socket.on('kviz:napusti', () => {
        ukloniIgracaIzKvizSoba(socket, 'napustio');
    });

    socket.on('kviz:odgovori', (podaci = {}) => {
        const sobaId = String(podaci.sobaId || '');
        const soba = kvizSobe[sobaId];
        if (!soba || soba.status !== 'u_igri' || soba.rundaZakljucena) return;
        if (Number(podaci.indeksRunde) !== soba.indeksRunde) return;
        if (Number(podaci.indeksPitanja) !== soba.indeksPitanja) return;

        const igrac = soba.igraci.find(kandidat => kandidat.id === socket.id);
        upisiKvizOdgovor(soba, igrac, podaci.odgovor);
    });

    socket.on('dnevniIzazovStanje', async (...args) => {
        const callback = vratiSocketCallback(...args);
        try {
            let igrac = await ucitajPrijavljenogIgraca(socket);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
            }

            const stanje = osigurajDnevnoStanje(igrac);
            if (igrac.isModified("dnevniIzazov")) {
                igrac.markModified("dnevniIzazov");
                await igrac.save();
            }

            callback({ uspeh: true, ...napraviDnevniOdgovor(stanje) });
        } catch (error) {
            console.error("Greška pri čitanju dnevnog izazova:", error);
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
            const aktivnoStanje = vratiAktivniDnevniAkoTraje(igrac, sada);
            if (aktivnoStanje) {
                return callback({ uspeh: true, ...napraviDnevniOdgovor(aktivnoStanje, { nastavak: true }) });
            }

            let stanje = osigurajDnevnoStanje(igrac, new Date(sada));

            const istekao = stanje.status === "u_toku" && stanje.rokAt && stanje.rokAt <= sada;
            const trening = DNEVNI_TEST_PONAVLJANJE && (stanje.odigrano || stanje.status === "odigrano" || istekao);
            if (trening) {
                const prethodni = igrac.dnevniTrening;
                const istiDan = prethodni?.datumId === stanje.datumId;
                if (istiDan && prethodni.status === 'u_toku' && prethodni.rokAt > sada) {
                    return callback({ uspeh: true, ...napraviDnevniOdgovor(prethodni, { nastavak: true }) });
                }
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
                    _id: igrac._id, 'dnevniTrening.treningId': prethodni?.treningId ?? null
                }, { $set: { dnevniTrening: pokusaj } }, { returnDocument: 'after' });
                const aktuelni = (upis || await Igrac.findById(igrac._id)).dnevniTrening;
                return callback({ uspeh: true, ...napraviDnevniOdgovor(aktuelni) });
            }

            if (stanje.odigrano || stanje.status === "odigrano") {
                return callback({
                    uspeh: false,
                    kod: "VEC_ODIGRANO",
                    poruka: "Dnevni izazov možeš igrati samo jednom dnevno.",
                    ...napraviDnevniOdgovor(stanje)
                });
            }

            if (
                stanje.zapoceto
                && stanje.status === "u_toku"
                && Number(stanje.rokAt) > sada
            ) {
                return callback({ uspeh: true, ...napraviDnevniOdgovor(stanje, { nastavak: true }) });
            }

            if (
                stanje.zapoceto
                && stanje.status === "u_toku"
                && Number(stanje.rokAt) > 0
                && Number(stanje.rokAt) <= sada
            ) {
                stanje.status = "odigrano";
                stanje.odigrano = true;
                stanje.zavrsenoAt = sada;
                stanje.rezultat = napraviIstekliDnevniRezultat(stanje);
                igrac.dnevniIzazov = stanje;
                igrac.markModified("dnevniIzazov");
                upisiDnevniUCloudNapredak(igrac, stanje);
                await igrac.save();
                return callback({
                    uspeh: false,
                    kod: "VEC_ODIGRANO",
                    poruka: "Dnevni izazov za danas je već istekao.",
                    ...napraviDnevniOdgovor(stanje)
                });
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
                zapocetoAt: sada,
                pocetakIgreAt,
                rokAt: pocetakIgreAt + DNEVNI_TRAJANJE_MS
            };

            igrac.dnevniIzazov = stanje;
            igrac.markModified("dnevniIzazov");
            upisiDnevniUCloudNapredak(igrac, stanje);
            await igrac.save();

            callback({ uspeh: true, ...napraviDnevniOdgovor(stanje) });
        } catch (error) {
            console.error("Greška pri pokretanju dnevnog izazova:", error);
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
            console.error('Greška pri potvrdi dnevne runde:', error);
            callback({ uspeh: false, kod: 'GRESKA_SERVERA' });
        }
    });

    socket.on('dnevniIzazovZavrsi', async (...args) => {
        const podaci = vratiSocketPodatke(...args);
        const callback = vratiSocketCallback(...args);
        try {
            let igrac = await ucitajPrijavljenogIgraca(socket);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
            }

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
                    dukati: normalizujDukate(igrac.dukati), kvartal: stanjePuta(igrac)
                }) });
            }
            if (!stanje.zapoceto || stanje.status !== "u_toku") {
                return callback({ uspeh: false, kod: "DNEVNI_NIJE_POKRENUT" });
            }

            const sada = Date.now();
            const rokAt = Number(stanje.rokAt) || 0;
            if (sada < stanje.pocetakIgreAt) return callback({ uspeh: false, kod: "DNEVNI_UVOD" });
            const prekasno = rokAt > 0 && sada > rokAt + DNEVNI_GRACE_MS;
            const odgovori = prekasno ? {} : {
                ...normalizujDnevneOdgovore(podaci.odgovori), ...stanje.potvrdjeniOdgovori
            };

            const provera = proveriDnevneZadatke(stanje.zadaci || [], odgovori, prekasno);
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
                    'dnevniTrening.status': 'u_toku'
                }, { $set: { dnevniTrening: stanje } }, { returnDocument: 'after' });
                const zavrsen = (upis || await Igrac.findById(igrac._id)).dnevniTrening;
                if (zavrsen?.treningId !== stanje.treningId) {
                    return callback({ uspeh: false, kod: 'DNEVNI_TRENING_NEVAZECI' });
                }
                return callback({ uspeh: true, duplikat: !upis, ...napraviDnevniOdgovor(zavrsen) });
            }

            const osnovnaNagrada = provera.reduce((suma, red) => suma + (red.stavke
                ? Math.round(100 * red.tacnih / red.stavke.length) : red.tacno ? 100 : 0), 0);
            const bonusPerfektno = ukupnoTacnih === (stanje.zadaci || []).length && ukupnoTacnih > 0 ? 200 : 0;
            const dnevniNiz = osnovnaNagrada > 0
                ? izracunajDnevniNiz(igrac, stanje.datumId)
                : { poslednjiDatum: igrac.dnevniNiz?.poslednjiDatum || null, brojDana: Number(igrac.dnevniNiz?.brojDana) || 0, bonusDukata: 0 };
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
                odgovori,
                provera,
                razlog: rokAt && sada >= rokAt ? "isteklo_vreme" : "predato"
            };

            const noviDukati = normalizujDukate((igrac.dukati || 0) + osvojenoDukata, osvojenoDukata);
            const dnevniSet = {
                dnevniIzazov: stanje,
                cloudNapredak: napraviCloudNapredakSaDnevnim(igrac, stanje, noviDukati)
            };
            if (osnovnaNagrada > 0) {
                dnevniSet.dnevniNiz = {
                    poslednjiDatum: dnevniNiz.poslednjiDatum,
                    brojDana: dnevniNiz.brojDana
                };
            }

            const dnevniUpdate = { $set: dnevniSet };
            if (osvojenoDukata > 0) {
                dnevniUpdate.$inc = { dukati: osvojenoDukata };
            }

            let azuriranIgrac = await Igrac.findOneAndUpdate(
                {
                    _id: igrac._id,
                    "dnevniIzazov.datumId": stanje.datumId,
                    "dnevniIzazov.status": "u_toku",
                    "dnevniIzazov.odigrano": { $ne: true }
                },
                dnevniUpdate,
                { returnDocument: 'after' }
            );

            if (!azuriranIgrac) {
                const osvezenIgrac = await Igrac.findById(igrac._id);
                const zakljucanoStanje = osvezenIgrac ? osigurajDnevnoStanje(osvezenIgrac) : stanje;
                return callback({
                    uspeh: true,
                    duplikat: true,
                    ...napraviDnevniOdgovor(zakljucanoStanje, {
                        dukati: osvezenIgrac ? normalizujDukate(osvezenIgrac.dukati) : normalizujDukate(igrac.dukati),
                        kvartal: null
                    })
                });
            }

            igrac = azuriranIgrac;

            let kvartalRezultat = null;
            if (ukupnoTacnih > 0) {
                kvartalRezultat = await dodajKvartalnePojmoveZaIgraca(
                    igrac._id,
                    ukupnoTacnih,
                    `dnevni:${stanje.datumId}`
                );
                if (kvartalRezultat && kvartalRezultat.statistika) {
                    await Igrac.updateOne(
                        { _id: igrac._id },
                        { $set: { "cloudNapredak.kvartal": {
                            sezonskiPojmovi: kvartalRezultat.statistika.sezonskiPojmovi,
                            svaVremenaPojmovi: kvartalRezultat.statistika.svaVremenaPojmovi
                        } } }
                    );
                    socket.emit('osveziMojeKvartalnePodatke', kvartalRezultat.statistika);
                }
            }

            const odgovor = napraviDnevniOdgovor(stanje, {
                dukati: normalizujDukate(kvartalRezultat?.igrac?.dukati ?? igrac.dukati),
                kvartal: kvartalRezultat ? kvartalRezultat.statistika : null
            });
            callback({ uspeh: true, ...odgovor });
        } catch (error) {
            console.error("Greška pri završetku dnevnog izazova:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    socket.on('dnevniIzazovDuplirajNagradu', async (...args) => {
        const podaci = vratiSocketPodatke(...args);
        const callback = vratiSocketCallback(...args);
        try {
            let igrac = await ucitajPrijavljenogIgraca(socket);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
            }

            const datumId = podaci && podaci.datumId;
            if (!datumId) {
                return callback({ uspeh: false, kod: "DNEVNI_DATUM_NEDOSTAJE" });
            }

            const stanje = vratiDnevnoStanjeZaZavrsetak(igrac, datumId);
            if (stanje.datumId !== datumId || !stanje.odigrano || stanje.status !== "odigrano") {
                return callback({ uspeh: false, kod: "DNEVNI_NIJE_ZAVRSEN" });
            }

            const rezultat = stanje.rezultat || {};
            const osnovnaNagrada = Math.max(0, Number(rezultat.osvojenoDukata) || 0);
            if (osnovnaNagrada < 1) {
                return callback({ uspeh: false, kod: "NEMA_NAGRADE_ZA_X2" });
            }

            if (rezultat.x2Preuzet) {
                return callback({
                    uspeh: true,
                    duplikat: true,
                    ...napraviDnevniOdgovor(stanje, {
                        dukati: normalizujDukate(igrac.dukati),
                        x2BonusDukata: Math.max(0, Number(rezultat.x2BonusDukata) || 0)
                    })
                });
            }

            const x2BonusDukata = osnovnaNagrada;
            const novoStanje = {
                ...stanje,
                rezultat: {
                    ...rezultat,
                    x2Preuzet: true,
                    x2BonusDukata,
                    ukupnoDukata: osnovnaNagrada + x2BonusDukata,
                    x2PreuzetoAt: Date.now()
                }
            };
            const noviDukati = normalizujDukate((igrac.dukati || 0) + x2BonusDukata, x2BonusDukata);

            const azuriranIgrac = await Igrac.findOneAndUpdate(
                {
                    _id: igrac._id,
                    "dnevniIzazov.datumId": datumId,
                    "dnevniIzazov.odigrano": true,
                    "dnevniIzazov.status": "odigrano",
                    "dnevniIzazov.rezultat.x2Preuzet": { $ne: true }
                },
                {
                    $set: {
                        dnevniIzazov: novoStanje,
                        cloudNapredak: napraviCloudNapredakSaDnevnim(igrac, novoStanje, noviDukati)
                    },
                    $inc: { dukati: x2BonusDukata }
                },
                { returnDocument: 'after' }
            );

            if (!azuriranIgrac) {
                const osvezenIgrac = await Igrac.findById(igrac._id);
                const osvezenoStanje = osvezenIgrac
                    ? vratiDnevnoStanjeZaZavrsetak(osvezenIgrac, datumId)
                    : stanje;
                return callback({
                    uspeh: Boolean(osvezenoStanje.rezultat && osvezenoStanje.rezultat.x2Preuzet),
                    duplikat: Boolean(osvezenoStanje.rezultat && osvezenoStanje.rezultat.x2Preuzet),
                    kod: osvezenoStanje.rezultat && osvezenoStanje.rezultat.x2Preuzet ? undefined : "DNEVNI_X2_NIJE_UPISAN",
                    ...napraviDnevniOdgovor(osvezenoStanje, {
                        dukati: osvezenIgrac ? normalizujDukate(osvezenIgrac.dukati) : normalizujDukate(igrac.dukati)
                    })
                });
            }

            callback({
                uspeh: true,
                ...napraviDnevniOdgovor(novoStanje, {
                    dukati: normalizujDukate(azuriranIgrac.dukati),
                    x2BonusDukata
                })
            });
        } catch (error) {
            console.error("Greška pri x2 dnevnoj nagradi:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    // --- REGISTRACIJA OBAVEZNOG PROFILA I REZERVACIJA NADIMKA ---
    socket.on('registrujProfil', async (podaci, callback = () => {}) => {
        const nadimak = ocistiNadimak(podaci && podaci.nadimak);
        const nadimakNormalizovan = normalizujNadimak(nadimak);
        const profilKljuc = podaci && podaci.profilKljuc;
        const avatar = podaci && podaci.avatar;
        const prijavljeniIgrac = onlineIgraci[socket.id];

        if (!profilKljucJeIspravan(profilKljuc)) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_PROFIL", poruka: "Profil nije ispravan. Ponovo pokreni aplikaciju." });
        }
        if (!nadimakJeIspravan(nadimak)) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_NADIMAK", poruka: "Nadimak mora imati 2-20 slova ili brojeva." });
        }
        if (!DOZVOLJENI_AVATARI.has(avatar)) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_AVATAR", poruka: "Izaberi jedan od ponuđenih avatara." });
        }

        try {
            let igrac = await pronadjiIgracaPoProfilKljucu(profilKljuc);
            if (
                igrac
                && igrac.googleUid
                && (!prijavljeniIgrac || String(prijavljeniIgrac.bazaId) !== String(igrac._id))
            ) {
                return callback({
                    uspeh: false,
                    kod: "GOOGLE_PRIJAVA_OBAVEZNA",
                    poruka: "Ovaj profil je zaštićen Google nalogom. Prijavi se preko Google-a."
                });
            }
            const zauzetiProfil = await Igrac.findOne({
                $or: [
                    { nadimakNormalizovan },
                    { nadimak: { $regex: `^${nadimak.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: "i" } }
                ]
            });

            if (zauzetiProfil && (!igrac || String(zauzetiProfil._id) !== String(igrac._id))) {
                const kljucPripadaZauzetomProfilu = zauzetiProfil.profilKljuc === profilKljuc
                    || (Array.isArray(zauzetiProfil.povezaniProfilKljucevi)
                        && zauzetiProfil.povezaniProfilKljucevi.includes(profilKljuc));
                if (!kljucPripadaZauzetomProfilu && (zauzetiProfil.profilKljuc || zauzetiProfil.googleUid)) {
                    return callback({ uspeh: false, kod: "NADIMAK_ZAUZET", poruka: "Ovaj nadimak je već zauzet. Izaberi drugi." });
                }

                // Jednokratna migracija profila napravljenih pre uvođenja vlasničkog ključa.
                igrac = zauzetiProfil;
            }

            if (igrac) {
                igrac.nadimak = nadimak;
                igrac.nadimakNormalizovan = nadimakNormalizovan;
                if (!igrac.profilKljuc) {
                    igrac.profilKljuc = profilKljuc;
                } else if (igrac.profilKljuc !== profilKljuc) {
                    dodajPovezaniProfilKljuc(igrac, profilKljuc);
                }
                igrac.avatar = avatar;
                igrac.poslednjaPrijava = new Date();
                await igrac.save();
            } else {
                igrac = await Igrac.create({
                    nadimak,
                    nadimakNormalizovan,
                    profilKljuc,
                    avatar
                });
            }

            prijaviOnlineIgraca(socket, igrac);
            callback({ uspeh: true, profil: podaciProfilaZaKlijenta(igrac) });
            console.log(`👤 Profil ${nadimak} je registrovan i povezan.`);
        } catch (error) {
            if (error && error.code === 11000) {
                return callback({ uspeh: false, kod: "NADIMAK_ZAUZET", poruka: "Ovaj nadimak je već zauzet. Izaberi drugi." });
            }
            console.error("Greška pri registraciji profila:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Profil trenutno nije moguće sačuvati. Pokušaj ponovo." });
        }
    });

    // --- AUTOMATSKA PRIJAVA VEĆ REGISTROVANOG PROFILA ---
    socket.on('prijavaProfila', async (podaci, callback = () => {}) => {
        const profilKljuc = podaci && podaci.profilKljuc;
        if (!profilKljucJeIspravan(profilKljuc)) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_PROFIL" });
        }

        try {
            const igrac = await pronadjiIgracaPoProfilKljucu(profilKljuc);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRONADJEN" });
            }
            if (igrac.googleUid) {
                return callback({
                    uspeh: false,
                    kod: "GOOGLE_PRIJAVA_OBAVEZNA",
                    poruka: "Ovaj profil je zaštićen Google nalogom. Prijavi se preko Google-a."
                });
            }

            osigurajIdentitetIgraca(igrac);
            igrac.poslednjaPrijava = new Date();
            await igrac.save();
            prijaviOnlineIgraca(socket, igrac);
            callback({ uspeh: true, profil: podaciProfilaZaKlijenta(igrac) });
        } catch (error) {
            console.error("Greška pri prijavi profila:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    socket.on('poveziProfilKljuc', async (podaci = {}, callback = () => {}) => {
        const prijavljeniIgrac = onlineIgraci[socket.id];
        const profilKljuc = podaci && podaci.profilKljuc;
        if (!prijavljeniIgrac) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
        }
        if (!profilKljucJeIspravan(profilKljuc)) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_PROFIL" });
        }

        try {
            const igrac = await Igrac.findById(prijavljeniIgrac.bazaId);
            if (!igrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRONADJEN" });
            }

            const vlasnikKljuca = await pronadjiIgracaPoProfilKljucu(profilKljuc);
            if (vlasnikKljuca && String(vlasnikKljuca._id) !== String(igrac._id)) {
                return callback({ uspeh: false, kod: "PROFIL_KLJUC_ZAUZET" });
            }

            if (!igrac.profilKljuc) {
                igrac.profilKljuc = profilKljuc;
            } else if (igrac.profilKljuc !== profilKljuc) {
                dodajPovezaniProfilKljuc(igrac, profilKljuc);
            }
            igrac.poslednjaPrijava = new Date();
            await igrac.save();
            prijaviOnlineIgraca(socket, igrac);
            callback({ uspeh: true, profil: podaciProfilaZaKlijenta(igrac) });
        } catch (error) {
            console.error("Greška pri povezivanju profil ključa:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    // --- VERZIONISANA REZERVNA KOPIJA NAPRETKA ZA BUDUĆI GOOGLE NALOG ---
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

            if (
                igrac.lokalnaMigracijaZavrsena
                && (!Number.isInteger(ocekivanaRevizija) || ocekivanaRevizija !== trenutnaRevizija)
            ) {
                return callback({
                    uspeh: false,
                    kod: "SUKOB_REVIZIJE",
                    sinhronizacija: podaciSinhronizacijeZaKlijenta(igrac)
                });
            }

            const ocisceniNapredak = sanitizujCloudNapredak(podaci && podaci.napredak);
            igrac.cloudNapredak = ocisceniNapredak;
            primeniNapredakNaBrojkeProfila(igrac, ocisceniNapredak);
            igrac.cloudRevizija = trenutnaRevizija + 1;
            igrac.lokalnaMigracijaZavrsena = true;
            igrac.cloudAzuriranAt = new Date();
            await igrac.save();

            callback({
                uspeh: true,
                playerId: igrac.playerId,
                sinhronizacija: podaciSinhronizacijeZaKlijenta(igrac)
            });
        } catch (error) {
            console.error("Greška pri sinhronizaciji napretka:", error);
            callback({
                uspeh: false,
                kod: error && error.kod ? error.kod : "GRESKA_SERVERA",
                poruka: "Napredak trenutno nije moguće sinhronizovati."
            });
        }
    });

    // Nagrada se čuva na serveru da se ne izgubi pri sinhronizaciji ili promeni uređaja.
    // Produkcijski AdMob adapter treba da poziva ovaj događaj tek po potvrđenoj rewarded reklami.
    socket.on('preuzmiTokenNagradu', async (callback = () => {}) => {
        const onlineIgrac = onlineIgraci[socket.id];
        if (!onlineIgrac) return callback({ uspeh: false, kod: 'PROFIL_NIJE_PRIJAVLJEN' });
        try {
            const igrac = await dodajServerskiToken(onlineIgrac.bazaId);
            if (!igrac) return callback({ uspeh: false, kod: 'PROFIL_NIJE_PRONADJEN' });
            const stanje = stanjeTokenaZaDanas(igrac);
            posaljiStanjeTokena(socket.id, igrac);
            callback({ uspeh: true, tokeni: stanje.stanje, datum: stanje.datum });
        } catch (error) {
            console.error('Greška pri dodeli tokena za reklamu:', error);
            callback({ uspeh: false, kod: 'GRESKA_SERVERA' });
        }
    });

    socket.on('potrosiTokenZaSolo', async (prviArgument, callback = () => {}) => {
        if (typeof prviArgument === 'function') callback = prviArgument;
        if (typeof callback !== 'function') callback = () => {};
        const onlineIgrac = onlineIgraci[socket.id];
        if (!onlineIgrac) return callback({ uspeh: false, kod: 'PROFIL_NIJE_PRIJAVLJEN' });
        try {
            const igrac = await potrosiServerskiToken(onlineIgrac.bazaId);
            if (!igrac) return callback({ uspeh: false, kod: 'NEMA_TOKENA', poruka: 'Nemaš token za novu solo partiju.' });
            const stanje = stanjeTokenaZaDanas(igrac);
            posaljiStanjeTokena(socket.id, igrac);
            callback({ uspeh: true, tokeni: stanje.stanje, datum: stanje.datum });
        } catch (error) {
            console.error('Greška pri naplati solo tokena:', error);
            callback({ uspeh: false, kod: 'GRESKA_SERVERA' });
        }
    });

    // --- POVEZIVANJE GOST PROFILA SA GOOGLE UID NALOGOM ---
    socket.on('poveziGoogleNalog', async (podaci = {}, callback = () => {}) => {
        const profilKljuc = podaci && podaci.profilKljuc;
        const prijavljeniIgrac = onlineIgraci[socket.id];

        if (!prijavljeniIgrac && !profilKljucJeIspravan(profilKljuc)) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN", poruka: "Prvo napravi lokalni profil." });
        }
        const mecUToku = prijavljeniIgrac && Object.values(sobe).some(soba => (
            soba.status === 'u_igri'
            && soba.igraci.some(igrac => igrac.playerId === prijavljeniIgrac.playerId)
        ));
        if (mecUToku) {
            return callback({
                uspeh: false,
                kod: "MEC_U_TOKU",
                poruka: "Google nalog poveži nakon završetka trenutnog meča."
            });
        }

        try {
            const googleUid = await potvrdiGoogleIdentitet(podaci, socket);
            const lokalniNapredak = sanitizujCloudNapredak(podaci && podaci.napredak);
            await osigurajAktivniKvartal();
            let lokalniIgrac = prijavljeniIgrac
                ? await Igrac.findById(prijavljeniIgrac.bazaId)
                : await pronadjiIgracaPoProfilKljucu(profilKljuc);

            if (!lokalniIgrac) {
                return callback({ uspeh: false, kod: "PROFIL_NIJE_PRONADJEN", poruka: "Lokalni profil nije pronađen." });
            }

            osigurajIdentitetIgraca(lokalniIgrac);
            if (lokalniIgrac.googleUid && lokalniIgrac.googleUid !== googleUid) {
                return callback({
                    uspeh: false,
                    kod: "GOOGLE_NALOG_PROMENA_OBAVEZNA",
                    poruka: "Ovaj profil je već povezan sa drugim Google nalogom. Prvo se odjavi pa se prijavi na željeni nalog."
                });
            }
            let googleIgrac = await Igrac.findOne({ googleUid });
            const istiProfil = googleIgrac && String(googleIgrac._id) === String(lokalniIgrac._id);
            const ciljniIgrac = googleIgrac || lokalniIgrac;
            // Lokalni cloud je merodavan i nakon reinstalacije, kada WebView više nema
            // localStorage. Uvek ga spajamo pre trenutnog paketa sa uređaja.
            const prethodniCloud = googleIgrac
                ? spojiCloudNapredak(googleIgrac.cloudNapredak || {}, lokalniIgrac.cloudNapredak || {})
                : (lokalniIgrac.cloudNapredak || {});
            const spojeniNapredak = sanitizujCloudNapredak(spojiCloudNapredak(prethodniCloud, lokalniNapredak));
            let spojeniLokalniPlayerId = null;

            if (googleIgrac && !istiProfil) {
                spojeniLokalniPlayerId = lokalniIgrac.playerId;
                spojiServerskiNapredakProfila(googleIgrac, lokalniIgrac);
                if (profilKljucJeIspravan(lokalniIgrac.profilKljuc)) {
                    dodajPovezaniProfilKljuc(googleIgrac, lokalniIgrac.profilKljuc);
                    lokalniIgrac.profilKljuc = undefined;
                }
                if (profilKljucJeIspravan(profilKljuc)) {
                    dodajPovezaniProfilKljuc(googleIgrac, profilKljuc);
                }

                googleIgrac.dukati = Math.max(
                    normalizujDukate(googleIgrac.dukati, 500),
                    normalizujDukate(lokalniIgrac.dukati, 500)
                );
                googleIgrac.kartice = [...new Set([...stanjePuta(googleIgrac).kartice, ...stanjePuta(lokalniIgrac).kartice])];
                const istorija = { ...googleIgrac.arhiva };
                for (const [id, koraci] of Object.entries(lokalniIgrac.arhiva || {}))
                    istorija[id] = Math.max(istorija[id] || 0, koraci);
                googleIgrac.arhiva = istorija;
                googleIgrac.trofejiPuta = [...new Set([...googleIgrac.trofejiPuta, ...lokalniIgrac.trofejiPuta])];
                const dnevnik = { ...googleIgrac.dnevnikPuta };
                for (const [id, zapis] of Object.entries(lokalniIgrac.dnevnikPuta || {})) {
                    if (!dnevnik[id] || zapis.poeni > dnevnik[id].poeni) dnevnik[id] = zapis;
                }
                googleIgrac.dnevnikPuta = dnevnik;
                googleIgrac.rekordGradova = Math.max(googleIgrac.rekordGradova || 0, lokalniIgrac.rekordGradova || 0);
                googleIgrac.sezonskiPojmovi = Math.max(
                    Number(googleIgrac.sezonskiPojmovi) || 0,
                    Number(lokalniIgrac.sezonskiPojmovi) || 0
                );
                googleIgrac.svaVremenaPojmovi = Math.max(
                    Number(googleIgrac.svaVremenaPojmovi) || 0,
                    Number(lokalniIgrac.svaVremenaPojmovi) || 0
                );

                // Prvo trajno sačuvaj cilj sa svim poenima; tek zatim arhiviraj lokalni profil.
                // Ako drugi upis zakaže, ponovni pokušaj neće duplirati zbir zbog spojeniPlayerIds.
                await googleIgrac.save();
                lokalniIgrac.lokalnaMigracijaZavrsena = true;
                lokalniIgrac.spojenUPlayerId = googleIgrac.playerId;
                lokalniIgrac.poslednjaPrijava = new Date();
                await lokalniIgrac.save();
            } else if (profilKljucJeIspravan(profilKljuc)) {
                dodajPovezaniProfilKljuc(ciljniIgrac, profilKljuc);
            }

            ciljniIgrac.googleUid = googleUid;
            ciljniIgrac.cloudNapredak = spojeniNapredak;
            ciljniIgrac.cloudRevizija = (ciljniIgrac.cloudRevizija || 0) + 1;
            ciljniIgrac.lokalnaMigracijaZavrsena = true;
            ciljniIgrac.cloudAzuriranAt = new Date();
            ciljniIgrac.poslednjaPrijava = new Date();
            primeniNapredakNaBrojkeProfila(ciljniIgrac, spojeniNapredak);
            await ciljniIgrac.save();
            potrosiGoogleNonce(socket);

            if (spojeniLokalniPlayerId) {
                await preusmeriVezeSpojenogProfila(
                    spojeniLokalniPlayerId,
                    ciljniIgrac.playerId,
                    ciljniIgrac._id
                );
            }

            prijaviOnlineIgraca(socket, ciljniIgrac);
            callback({
                uspeh: true,
                googleUid,
                migracija: {
                    spojenoSaPostojecimGoogleProfilom: Boolean(googleIgrac && !istiProfil),
                    sacuvanLokalniNapredak: true
                },
                profil: podaciProfilaZaKlijenta(ciljniIgrac)
            });
        } catch (error) {
            if (error && error.code === 11000) {
                return callback({ uspeh: false, kod: "GOOGLE_NALOG_VEC_POSTOJI", poruka: "Ovaj Google nalog je već povezan sa drugim profilom." });
            }
            console.error("Greška pri povezivanju Google naloga:", error);
            callback({
                uspeh: false,
                kod: error && error.kod ? error.kod : "GRESKA_SERVERA",
                poruka: error && error.message ? error.message : "Google nalog trenutno nije moguće povezati."
            });
        }
    });

    // --- DIREKTNA PRIJAVA POSTOJEĆEG GOOGLE PROFILA ---
    socket.on('prijavaGoogleNaloga', async (podaci = {}, callback = () => {}) => {
        try {
            const googleUid = await potvrdiGoogleIdentitet(podaci, socket);
            const igrac = await Igrac.findOne({ googleUid });
            if (!igrac) {
                return callback({ uspeh: false, kod: "GOOGLE_PROFIL_NIJE_PRONADJEN", poruka: "Za ovaj Google nalog još ne postoji Zemljopis profil." });
            }

            if (profilKljucJeIspravan(podaci.profilKljuc)) {
                const vlasnikKljuca = await pronadjiIgracaPoProfilKljucu(podaci.profilKljuc);
                if (!vlasnikKljuca || String(vlasnikKljuca._id) === String(igrac._id)) {
                    dodajPovezaniProfilKljuc(igrac, podaci.profilKljuc);
                }
            }

            osigurajIdentitetIgraca(igrac);
            igrac.poslednjaPrijava = new Date();
            await igrac.save();
            potrosiGoogleNonce(socket);
            prijaviOnlineIgraca(socket, igrac);
            callback({ uspeh: true, googleUid, profil: podaciProfilaZaKlijenta(igrac) });
        } catch (error) {
            console.error("Greška pri Google prijavi:", error);
            callback({
                uspeh: false,
                kod: error && error.kod ? error.kod : "GRESKA_SERVERA",
                poruka: error && error.message ? error.message : "Google prijava trenutno nije dostupna."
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

    socket.on('dodajPojmove', async (podaci, callback = () => {}) => {
        const prijavljeniIgrac = onlineIgraci[socket.id];
        if (!prijavljeniIgrac) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
        }

        const brojPojmova = Number(typeof podaci === "number" ? podaci : podaci && podaci.broj);
        const dogadjajId = typeof podaci === "object" && typeof podaci.dogadjajId === "string"
            ? podaci.dogadjajId.trim()
            : "";

        if (!Number.isInteger(brojPojmova) || brojPojmova < 1 || brojPojmova > 7) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_BROJ_POJMOVA" });
        }
        if (dogadjajId && (dogadjajId.length > 120 || !/^[a-zA-Z0-9:_-]+$/.test(dogadjajId))) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_DOGADJAJ" });
        }

        try {
            const upis = await dodajKvartalnePojmoveZaIgraca(prijavljeniIgrac.bazaId, brojPojmova, dogadjajId);
            if (!upis) return callback({ uspeh: false, kod: "PROFIL_NIJE_PRONADJEN" });
            const { statistika, duplikat } = upis;
            socket.emit('osveziMojeKvartalnePodatke', statistika);
            callback({ uspeh: true, duplikat, statistika });
        } catch (error) {
            console.error("Greška pri upisu kvartalnih pojmova:", error);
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
            console.error("Greška pri kompatibilnom upisu pobede:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    // --- TRAŽENJE GLOBALNE I PRIJATELJSKE TOP LISTE ---
    socket.on('traziTopListu', async (igra, potvrdi) => {
        // Stariji klijenti i dalje očekuju Zemljopis kroz zaseban događaj.
        const odgovori = typeof potvrdi === 'function' ? potvrdi : data => socket.emit('topListaOdgovor', data);
        try {
            const profil = onlineIgraci[socket.id];
            if (!profil) return odgovori({ greska: true });
            odgovori(await ucitajTopListu(profil.bazaId, igra));
        } catch (err) {
            console.error("Greška pri povlačenju top liste:", err);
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
            console.error('Greška pri učitavanju prijatelja na putu', error);
            callback([]);
        }
    });

    socket.on('traziKvartalneListe', async (callback = () => {}) => {
        try {
            const podaci = await napraviKvartalneListe();
            socket.emit('kvartalnaTopListaServer', podaci);
            await osveziKvartalnePodatkeZaSocket(socket.id);
            callback({ uspeh: true, ciklus: podaci.ciklus });
        } catch (error) {
            console.error("Greška pri učitavanju kvartalnih lista:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    // --- 1. KREIRANJE PRIVATNE SOBE ---
    socket.on('kreirajSobu', (brojIgraca, callback) => {
        if (!onlineIgraci[socket.id]) {
            return callback({ uspeh: false, poruka: "Prvo kreiraj i potvrdi svoj profil." });
        }

        const maksimalnoIgraca = Number(brojIgraca);
        if (!Number.isInteger(maksimalnoIgraca) || maksimalnoIgraca < 2 || maksimalnoIgraca > 5) {
            return callback({ uspeh: false, poruka: "Soba može imati od 2 do 5 igrača." });
        }

        const karakteri = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        let kodSobe = "";
        for (let i = 0; i < 4; i++) kodSobe += karakteri.charAt(Math.floor(Math.random() * karakteri.length)); 

        sobe[kodSobe] = {
            id: kodSobe,
            host: socket.id,
            maxIgraca: maksimalnoIgraca,
            igraci: [igracZaSobu(socket.id)],
            status: 'cekanje',
            iskoriscenaSlova: [],
            trenutnaRunda: 0,
            odgovoriOveRunde: [],
            javna: false,
            tipSobe: "kod",
            hostIme: onlineIgraci[socket.id].ime,
            pozvaniSocketIds: [],
            timeoutRunde: null,
            timeoutCekanjaSledeceRunde: null,
            rundaZakljucena: false
        };

        socket.join(kodSobe);
        callback({ uspeh: true, kodSobe: kodSobe });
    });

    // --- 1b. KREIRANJE PRIVATNE SOBE I POZIVANJE PRIJATELJA ---
    socket.on('kreirajSobuIPozovi', (podaci, callback) => {
        if (!onlineIgraci[socket.id]) {
            return callback({ uspeh: false, poruka: "Prvo kreiraj i potvrdi svoj profil." });
        }

        const pozvani = Array.isArray(podaci && podaci.pozvani) ? podaci.pozvani : [];
        const jedinstveniPozvani = [...new Set(
            pozvani
                .map(ime => ocistiNadimak(ime))
                .filter(Boolean)
        )];
        if (jedinstveniPozvani.length > 4) {
            return callback({
                uspeh: false,
                kod: "PREVISE_POZVANIH",
                poruka: "Možeš pozvati najviše četiri prijatelja."
            });
        }

        const ciljeviPoziva = [];
        const nedostupniPozvani = [];

        jedinstveniPozvani.forEach(imePrijatelja => {
            const ciljSocket = Object.values(onlineIgraci).find(oi =>
                oi.id !== socket.id
                && oi.ime.toLowerCase() === imePrijatelja.toLowerCase()
            );
            if (ciljSocket && !ciljeviPoziva.some(cilj => cilj.id === ciljSocket.id)) {
                ciljeviPoziva.push(ciljSocket);
            } else {
                nedostupniPozvani.push(imePrijatelja);
            }
        });

        if (ciljeviPoziva.length === 0) {
            return callback({
                uspeh: false,
                kod: "NEMA_DOSTUPNIH_POZVANIH",
                poruka: "Pozvani prijatelj trenutno nije na mreži. Izaberi drugog igrača ili pokušaj kasnije."
            });
        }

        const brojIgraca = ciljeviPoziva.length + 1;

        const karakteri = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        let kodSobe = "";
        for (let i = 0; i < 4; i++) kodSobe += karakteri.charAt(Math.floor(Math.random() * karakteri.length)); 

        sobe[kodSobe] = {
            id: kodSobe,
            host: socket.id,
            maxIgraca: brojIgraca,
            igraci: [igracZaSobu(socket.id)],
            status: 'cekanje',
            iskoriscenaSlova: [],
            trenutnaRunda: 0,
            odgovoriOveRunde: [],
            javna: false,
            tipSobe: "poziv",
            hostIme: onlineIgraci[socket.id].ime,
            pozvaniSocketIds: ciljeviPoziva.map(cilj => cilj.id),
            timeoutRunde: null,
            timeoutCekanjaSledeceRunde: null,
            rundaZakljucena: false
        };

        socket.join(kodSobe);
        
        const hostIme = onlineIgraci[socket.id].ime;
        ciljeviPoziva.forEach(ciljSocket => {
            io.to(ciljSocket.id).emit('pozivUSobu', { kodSobe: kodSobe, hostIme: hostIme });
        });

        callback({
            uspeh: true,
            kodSobe: kodSobe,
            brojIgraca: brojIgraca,
            nedostupniPozvani
        });
    });

    // --- 2. PRIDRUŽIVANJE SOBI ---
    socket.on('pridruziSeSobi', (podaci, callback) => {
        if (!onlineIgraci[socket.id]) {
            return callback({ uspeh: false, poruka: "Prvo kreiraj i potvrdi svoj profil." });
        }

        const kodSobe = podaci.kodSobe.toUpperCase();
        const soba = sobe[kodSobe];

        if (!soba) return callback({ uspeh: false, poruka: "Soba ne postoji!" });
        if (soba.status !== 'cekanje') return callback({ uspeh: false, poruka: "Igra u ovoj sobi je već počela!" });
        if (soba.igraci.length >= soba.maxIgraca) return callback({ uspeh: false, poruka: "Soba je puna!" });

        const noviIgrac = igracZaSobu(socket.id);
        const imeIgraca = noviIgrac.ime;
        soba.igraci.push(noviIgrac);
        soba.pozvaniSocketIds = (soba.pozvaniSocketIds || []).filter(id => id !== socket.id);
        socket.join(kodSobe);

        posaljiDogadjajSobe(soba, 'igrac_usao', {
            ime: imeIgraca,
            popunjena: soba.igraci.length === soba.maxIgraca
        });
        io.to(kodSobe).emit('noviIgracUSobi', { brojIgraca: soba.igraci.length, max: soba.maxIgraca, _dogadjajSobe: true });
        callback({ uspeh: true, poruka: "Uspešno povezan!" });
    });

    socket.on('odbijPozivUSobu', (podaci = {}) => {
        const kodSobe = String(podaci.kodSobe || "").toUpperCase();
        const soba = sobe[kodSobe];
        const igrac = onlineIgraci[socket.id];
        if (!soba || !igrac || soba.status !== 'cekanje') return;

        const bioPozvan = (soba.pozvaniSocketIds || []).includes(socket.id);
        if (!bioPozvan) return;

        soba.pozvaniSocketIds = (soba.pozvaniSocketIds || []).filter(id => id !== socket.id);
        smanjiPozivnuSobuIliZatvori(soba, 'poziv_odbijen', {
            ime: igrac.ime,
            razlog: "odbijen",
            razlogTekst: "je odbio poziv.",
            naslov: "Poziv je odbijen",
            poruka: `${igrac.ime} je odbio poziv. Soba je zatvorena jer nema drugih pozvanih igrača.`
        });
    });

    // Nastavak već odobrenog početka meča važi samo za isti sastav sobe.
    socket.on('nastaviPosleDopune', kod => {
        const soba = sobe[kod];
        const ceka = soba?.cekaDopunu;
        if (ceka?.id !== socket.id || soba.status !== 'cekanje' || soba.trenutnaRunda !== 0) return;
        if (ceka.igraci.length !== soba.igraci.length || !ceka.igraci.every(p => soba.igraci.includes(p))) return;
        return zapocniRunduUSobi(soba, io);
    });

    socket.on('pokreniIgru', (kodSobe) => {
        const soba = sobe[kodSobe];
        if (soba && soba.host === socket.id && soba.status === 'cekanje') {
            zapocniRunduUSobi(soba, io);
        }
    });

    // --- 4. ODGOVORI I SLEDEĆA RUNDA ---
    socket.on('posaljiOdgovore', (podaci) => {
        const { kodSobe, odgovori, efekat, runda, rundaId } = podaci;
        const soba = sobe[kodSobe];

        if (soba && !soba.rundaZakljucena) {
            if (runda !== undefined && Number(runda) !== soba.trenutnaRunda) return;
            if (rundaId && rundaId !== soba.rundaId) return;

            const igrac = soba.igraci.find(i => i.id === socket.id);
            if (igrac && !igrac.spremniOdgovori) {
                igrac.spremniOdgovori = true;
                const provereniEfekat = normalizujEfekatRunde(efekat || odgovori?.__efekat);
                const ocisceniOdgovori = {};
                DNEVNI_KATEGORIJE.forEach(({ id: kategorija }) => {
                    ocisceniOdgovori[kategorija] = typeof odgovori?.[kategorija] === 'string'
                        ? odgovori[kategorija].trim().slice(0, 80)
                        : '';
                });

                soba.odgovoriOveRunde.push({
                    idIgraca: socket.id,
                    ime: igrac.ime,
                    odgovori: ocisceniOdgovori,
                    efekat: provereniEfekat
                });

                const sviPoslali = soba.igraci.every(i => i.spremniOdgovori);
                if (sviPoslali) {
                    zavrsiRunduUSobi(soba, "svi_odgovorili");
                }
            }
        }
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
        const kodSobe = String(podaci.kodSobe || "").toUpperCase();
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
            const pobednici = soba.pobednikPlayerIds || odrediPobednikeMeca(soba);
            await upisiOdigranOnlineMec(soba, pobednici);
            const rezultatiTopListe = await upisiTopListuZavrseneSobe(soba);
            const poeniUpisani = rezultatiTopListe.some(Boolean);
            callback({
                uspeh: true,
                poeniUpisani,
                racunaSeZaTopListu: ['javna', 'poziv'].includes(soba.tipSobe)
            });
        } catch (error) {
            console.error("Greška pri upisu ishoda online meča:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    // --- 5. MATCHMAKING JAVNE SOBE ---
    socket.on('traziJavnuSobu', (podaci, callback) => {
        if (!onlineIgraci[socket.id]) {
            return callback({ uspeh: false, poruka: "Prvo kreiraj i potvrdi svoj profil." });
        }

        const brojIgraca = Number(podaci.brojIgraca);
        if (!Number.isInteger(brojIgraca) || brojIgraca < 2 || brojIgraca > 5) {
            return callback({ uspeh: false, poruka: "Soba može imati od 2 do 5 igrača." });
        }

        const ime = onlineIgraci[socket.id].ime;
        let nadjenaSoba = null;

        for (let kodSobe in sobe) {
            let soba = sobe[kodSobe];
            if (soba.javna && soba.status === 'cekanje' && soba.maxIgraca === brojIgraca && soba.igraci.length < soba.maxIgraca) {
                nadjenaSoba = soba;
                break;
            }
        }

        if (nadjenaSoba) {
            nadjenaSoba.igraci.push(igracZaSobu(socket.id));
            socket.join(nadjenaSoba.id);

            posaljiDogadjajSobe(nadjenaSoba, 'igrac_usao', {
                ime,
                popunjena: nadjenaSoba.igraci.length === nadjenaSoba.maxIgraca
            });
            io.to(nadjenaSoba.id).emit('azuriranjeJavneSobe', { brojIgraca: nadjenaSoba.igraci.length, max: nadjenaSoba.maxIgraca, _dogadjajSobe: true });

            if (nadjenaSoba.igraci.length === nadjenaSoba.maxIgraca) {
                setTimeout(() => {
                    if (
                        sobe[nadjenaSoba.id] === nadjenaSoba
                        && nadjenaSoba.status === 'cekanje'
                        && nadjenaSoba.igraci.length === nadjenaSoba.maxIgraca
                    ) {
                        zapocniRunduUSobi(nadjenaSoba, io);
                    }
                }, 1500);
            }
            callback({ uspeh: true, kodSobe: nadjenaSoba.id, isHost: false });
        } else {
            const karakteri = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
            let kodSobe = "";
            for (let i = 0; i < 5; i++) kodSobe += karakteri.charAt(Math.floor(Math.random() * karakteri.length)); 

            sobe[kodSobe] = {
                id: kodSobe, host: socket.id, maxIgraca: brojIgraca,
                igraci: [igracZaSobu(socket.id)],
                status: 'cekanje', iskoriscenaSlova: [], trenutnaRunda: 0, odgovoriOveRunde: [], javna: true, tipSobe: "javna", hostIme: ime, pozvaniSocketIds: [], timeoutRunde: null, timeoutCekanjaSledeceRunde: null, rundaZakljucena: false
            };

            socket.join(kodSobe);
            callback({ uspeh: true, kodSobe: kodSobe, isHost: true });
        }
    });

    // --- 6. NAPUŠTANJE I DISCONNECT ---
    socket.on('napustiSobu', (razlog) => ukloniIgracaIzSoba(socket, razlog));

    socket.on('disconnect', () => {
        ukloniIgracaIzSoba(socket, 'diskonekt');
        ukloniIgracaIzKvizSoba(socket, 'diskonekt');
        ukloniPozivIzSoba(socket, 'diskonekt');
        chatPravilaPrihvacenaUTestSesiji.delete(socket.id);
        delete onlineIgraci[socket.id]; 
        io.emit('azurirajBrojOnline', brojJedinstvenihOnlineIgraca());
    });

    function ukloniPozivIzSoba(socket, razlog = "diskonekt") {
        const igrac = onlineIgraci[socket.id];
        if (!igrac) return;

        const opisRazloga = opisRazlogaNapustanja(razlog);
        Object.values(sobe).forEach(soba => {
            if (!(soba.pozvaniSocketIds || []).includes(socket.id)) return;

            soba.pozvaniSocketIds = (soba.pozvaniSocketIds || []).filter(id => id !== socket.id);
            smanjiPozivnuSobuIliZatvori(soba, 'pozvani_nedostupan', {
                ime: igrac.ime,
                razlog: opisRazloga.kod,
                razlogTekst: opisRazloga.tekst,
                naslov: "Pozvani igrač nije dostupan",
                poruka: `${igrac.ime} je izgubio konekciju. Soba je zatvorena jer nema drugih pozvanih igrača.`
            });
        });
    }

    function ukloniIgracaIzSoba(socket, razlog = "napustio") {
        for (let kodSobe in sobe) {
            let soba = sobe[kodSobe];
            const index = soba.igraci.findIndex(i => i.id === socket.id);
            
            if (index !== -1) {
                const igracKojiIzlazi = soba.igraci[index];
                soba.igraci.splice(index, 1);

                socket.leave(kodSobe);
                const opisRazloga = opisRazlogaNapustanja(razlog);

                if (soba.host === socket.id && !soba.javna && soba.status !== 'u_igri') {
                    const dogadjaj = posaljiDogadjajSobe(soba, 'host_zatvorio_sobu', {
                        ime: igracKojiIzlazi.ime,
                        razlog: opisRazloga.kod,
                        razlogTekst: opisRazloga.tekst
                    });
                    io.to(kodSobe).emit('hostJeNapustioSobu', {
                        kodSobe,
                        ime: igracKojiIzlazi.ime,
                        _dogadjajSobe: true
                    });
                    (soba.pozvaniSocketIds || []).forEach(socketId => {
                        io.to(socketId).emit('pozivUSobuOtkazan', dogadjaj);
                    });
                    ocistiTajmereSobe(soba);
                    delete sobe[kodSobe];
                    break;
                }

                if (soba.tipSobe === "poziv" && soba.status === "cekanje") {
                    const rezultatPoziva = smanjiPozivnuSobuIliZatvori(soba, 'igrac_napustio', {
                        ime: igracKojiIzlazi.ime,
                        razlog: opisRazloga.kod,
                        razlogNaslov: opisRazloga.naslov,
                        razlogTekst: opisRazloga.tekst,
                        naslov: opisRazloga.naslov,
                        poruka: `${igracKojiIzlazi.ime} ${opisRazloga.tekst} Soba je zatvorena jer nema drugih pozvanih igrača.`
                    });
                    if (!rezultatPoziva || !rezultatPoziva.zatvorena) {
                        io.to(kodSobe).emit('igracNapustioSobu', {
                            kodSobe,
                            ostaloIgraca: soba.igraci.length,
                            max: soba.maxIgraca,
                            ime: igracKojiIzlazi.ime,
                            uIgri: false,
                            javna: false,
                            razlog: opisRazloga.kod,
                            _dogadjajSobe: true
                        });
                    }
                    break;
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
                    const pobednik = soba.igraci[0];
                    soba.status = 'zavrsena';
                    soba.pobednikPlayerIds = pobednik.playerId ? [pobednik.playerId] : [];
                    posaljiDogadjajSobe(soba, 'automatska_pobeda', {
                        pobednikIme: pobednik.ime,
                        napustioIme: igracKojiIzlazi.ime,
                        razlog: opisRazloga.kod,
                        razlogTekst: opisRazloga.tekst
                    });
                    upisiOdigranOnlineMec(soba, soba.pobednikPlayerIds).catch(error => {
                        console.error(`Greška pri upisu automatske pobede ${soba.partijaId}:`, error);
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
                    break;
                }

                if (soba.igraci.length === 0) {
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

    // --- 7. GLOBALNI CHAT ---
    // Identitet, pravila i moderacija se proveravaju na serveru. Klijent nikada
    // ne bira nadimak ni playerId poruke.
    socket.on('traziChatStatus', async (...args) => {
        const callback = vratiSocketCallback(...args);
        const igrac = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!igrac) return;
        // U internom režimu svako novo otvaranje četa ponovo prikazuje pravila.
        if (CHAT_TEST_UVEK_TRAZI_PRAVILA) chatPravilaPrihvacenaUTestSesiji.delete(socket.id);
        callback({ uspeh: true, status: chatStatusZaIgraca(igrac, Date.now(), socket.id) });
    });

    socket.on('prihvatiChatPravila', async (...args) => {
        const callback = vratiSocketCallback(...args);
        const igrac = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!igrac) return;

        try {
            if (!igrac.chatPravilaPrihvacenaAt) {
                igrac.chatPravilaPrihvacenaAt = new Date();
                await igrac.save();
            }
            if (CHAT_TEST_UVEK_TRAZI_PRAVILA) chatPravilaPrihvacenaUTestSesiji.set(socket.id, igrac.playerId);
            const status = chatStatusZaIgraca(igrac, Date.now(), socket.id);
            posaljiChatStatusIgracu(igrac);
            callback({ uspeh: true, status });
        } catch (error) {
            console.error("Greška pri prihvatanju pravila četa:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Pravila trenutno nije moguće sačuvati." });
        }
    });

    socket.on('traziIstorijuChata', async (...args) => {
        const callback = vratiSocketCallback(...args);
        const igrac = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!igrac) return;

        const status = chatStatusZaIgraca(igrac, Date.now(), socket.id);
        const greska = chatGreskaZaStatus(status);
        if (greska) return callback({ uspeh: false, ...greska, status });

        ocistiIstekleChatPoruke();
        socket.emit('istorijaChata', istorijaChata);
        callback({ uspeh: true, status });
    });

    socket.on('posaljiGlobalnuPoruku', async (podaci = {}, callback = () => {}) => {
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
        io.emit('novaGlobalnaPoruka', poruka);
        callback({ uspeh: true, poruka });
    });

    socket.on('prijaviChatPoruku', async (podaci = {}, callback = () => {}) => {
        const prijavitelj = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!prijavitelj) return;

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

            const od = new Date(Date.now() - CHAT_PROZOR_PRIJAVA_MS);
            const prijavitelji = await ChatPrijava.distinct('prijaviteljPlayerId', {
                prijavljeniPlayerId: poruka.playerId,
                prijavljenoAt: { $gte: od }
            });
            const brojPrijava = prijavitelji.length;
            let automatskaMera = false;
            if (brojPrijava >= CHAT_AUTOMATSKI_MUTE_BROJ_PRIJAVA) {
                const prijavljeniIgrac = await Igrac.findOne({ playerId: poruka.playerId });
                if (prijavljeniIgrac && !prijavljeniIgrac.chatBanovanAt) {
                    const noviMuteDo = new Date(Date.now() + CHAT_AUTOMATSKI_MUTE_MS);
                    const stariMuteDo = prijavljeniIgrac.chatUmutkanDo
                        ? new Date(prijavljeniIgrac.chatUmutkanDo).getTime()
                        : 0;
                    if (!Number.isFinite(stariMuteDo) || stariMuteDo < noviMuteDo.getTime()) {
                        prijavljeniIgrac.chatUmutkanDo = noviMuteDo;
                        await prijavljeniIgrac.save();
                        posaljiChatStatusIgracu(prijavljeniIgrac);
                        automatskaMera = true;
                    }
                }
            }
            callback({ uspeh: true, automatskaMera });
        } catch (error) {
            if (error && error.code === 11000) {
                return callback({ uspeh: false, kod: "CHAT_PRIJAVA_VEC_POSLATA", poruka: "Ovu poruku si već prijavio/la." });
            }
            console.error("Greška pri prijavi chat poruke:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Prijavu trenutno nije moguće poslati." });
        }
    });

    socket.on('moderirajChatIgraca', async (podaci = {}, callback = () => {}) => {
        const moderator = await ucitajChatIgracaIliOdgovori(socket, callback);
        if (!moderator) return;
        if (!jeChatModerator(moderator)) {
            return callback({ uspeh: false, kod: "CHAT_NEMA_OVLASCENJE", poruka: "Nemaš ovlašćenje za moderaciju četa." });
        }

        const playerId = typeof podaci.playerId === "string" ? podaci.playerId.trim() : "";
        const akcija = typeof podaci.akcija === "string" ? podaci.akcija : "";
        if (!playerId || playerId === moderator.playerId || !['mute24h', 'ban'].includes(akcija)) {
            return callback({ uspeh: false, kod: "CHAT_NEISPRAVNA_MODERACIJA" });
        }

        try {
            const cilj = await Igrac.findOne({ playerId });
            if (!cilj) return callback({ uspeh: false, kod: "CHAT_IGRAC_NIJE_PRONADJEN" });

            if (akcija === 'ban') {
                cilj.chatBanovanAt = new Date();
                cilj.chatBanovanRazlog = "Odluka moderatora zbog kršenja pravila četa.";
            } else {
                cilj.chatUmutkanDo = new Date(Date.now() + CHAT_AUTOMATSKI_MUTE_MS);
            }
            await cilj.save();
            const status = chatStatusZaIgraca(cilj);
            posaljiChatStatusIgracu(cilj);
            callback({ uspeh: true, status });
        } catch (error) {
            console.error("Greška pri moderaciji četa:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Moderaciju trenutno nije moguće izvršiti." });
        }
    });

    // --- 8. OFLAJN PRIJATELJI I ZAHTEVI ---
    socket.on('traziOnlineIgrace', () => {
        const mojPlayerId = onlineIgraci[socket.id]?.playerId || null;
        const lista = jedinstveniOnlineIgraci(mojPlayerId)
            .map(igrac => ({
                id: igrac.id,
                playerId: igrac.playerId,
                ime: igrac.ime,
                avatar: igrac.avatar
            }));
        socket.emit('listaOnlineIgraca', lista);
    });

    socket.on('posaljiZahtevZaPrijateljstvo', async (podaci, callback = () => {}) => {
        const posiljalac = onlineIgraci[socket.id];
        const ciljOnline = podaci && onlineIgraci[podaci.ciljId];
        if (!posiljalac || !ciljOnline) {
            return callback({ uspeh: false, kod: "IGRAC_NIJE_ONLINE", poruka: "Igrač više nije na mreži." });
        }

        try {
            const ciljIgrac = await Igrac.findById(ciljOnline.bazaId);
            const rezultat = await posaljiTrajniZahtev(posiljalac, ciljIgrac);
            callback(rezultat);

            if (rezultat.kod === "ZAHTEV_POSLAT") {
                io.to(ciljOnline.id).emit('zahtevZaPrijateljstvo', {
                    idPosiljaoca: socket.id,
                    playerIdPosiljaoca: posiljalac.playerId,
                    imePosiljaoca: posiljalac.ime
                });
                await osveziPrijateljeZaSocket(ciljOnline.id);
            }
        } catch (error) {
            console.error("Greška pri slanju zahteva za prijateljstvo:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Zahtev trenutno nije moguće poslati." });
        }
    });

    socket.on('odgovorNaZahtev', async (podaci, callback = () => {}) => {
        const primalac = onlineIgraci[socket.id];
        if (!primalac) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
        }

        const posiljalacOnline = podaci && onlineIgraci[podaci.ciljId];
        const playerIdPosiljaoca = podaci && (
            podaci.playerIdPosiljaoca
            || (posiljalacOnline && posiljalacOnline.playerId)
        );
        if (!playerIdPosiljaoca) {
            return callback({ uspeh: false, kod: "ZAHTEV_NIJE_PRONADJEN" });
        }

        try {
            const rezultat = await obradiTrajniZahtev(
                primalac,
                playerIdPosiljaoca,
                Boolean(podaci.prihvaceno)
            );
            callback(rezultat.uspeh ? { uspeh: true } : rezultat);
            if (!rezultat.uspeh) return;

            const aktivniPosiljalac = pronadjiOnlineIgracaPoPlayerId(playerIdPosiljaoca);
            if (aktivniPosiljalac) {
                io.to(aktivniPosiljalac.id).emit('odgovorPrijateljstvo', {
                    prihvaceno: Boolean(podaci.prihvaceno),
                    idPrijatelja: socket.id,
                    playerIdPrijatelja: primalac.playerId,
                    imePrijatelja: primalac.ime
                });
                await osveziPrijateljeZaSocket(aktivniPosiljalac.id);
            }

            await osveziPrijateljeZaSocket(socket.id);
        } catch (error) {
            console.error("Greška pri odgovoru na zahtev za prijateljstvo:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });

    socket.on('traziOsvezenjePrijatelja', async () => {
        try {
            await osveziPrijateljeZaSocket(socket.id);
        } catch (error) {
            console.error("Greška pri osvežavanju prijatelja:", error);
        }
    });

    socket.on('obrisiPrijatelja', async (podaci = {}, callback = () => {}) => {
        const ja = onlineIgraci[socket.id];
        if (!ja) {
            return callback({
                uspeh: false,
                kod: "PROFIL_NIJE_PRIJAVLJEN",
                poruka: "Profil nije povezan sa serverom."
            });
        }

        try {
            const rezultat = await obrisiTrajnoPrijateljstvo(
                ja,
                podaci.playerIdPrijatelja
            );
            if (!rezultat.uspeh) {
                await osveziPrijateljeZaSocket(socket.id);
                return callback(rezultat);
            }

            await osveziPrijateljeZaSocket(socket.id);

            const prijateljOnline = pronadjiOnlineIgracaPoPlayerId(
                rezultat.prijatelj.playerId
            );
            if (prijateljOnline) {
                await osveziPrijateljeZaSocket(prijateljOnline.id);
            }

            callback({
                uspeh: true,
                imePrijatelja: rezultat.prijatelj.nadimak
            });
        } catch (error) {
            console.error("Greška pri brisanju prijatelja:", error);
            callback({
                uspeh: false,
                kod: "GRESKA_SERVERA",
                poruka: "Prijatelja trenutno nije moguće izbrisati."
            });
        }
    });

    socket.on('posaljiOfflineZahtev', async (ciljIme, callback = () => {}) => {
        const ja = onlineIgraci[socket.id];
        if (!ja) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
        }

        const cistoCiljIme = ocistiNadimak(ciljIme);
        if (!nadimakJeIspravan(cistoCiljIme)) {
            return callback({ uspeh: false, kod: "NEISPRAVAN_NADIMAK", poruka: "Unesi ispravan nadimak." });
        }

        try {
            const ciljIgrac = await Igrac.findOne({
                nadimakNormalizovan: normalizujNadimak(cistoCiljIme)
            });
            if (!ciljIgrac) {
                return callback({ uspeh: false, kod: "IGRAC_NIJE_PRONADJEN", poruka: "Igrač sa tim nadimkom ne postoji." });
            }

            const rezultat = await posaljiTrajniZahtev(ja, ciljIgrac);
            callback(rezultat);

            if (rezultat.kod === "ZAHTEV_POSLAT") {
                const ciljOnline = pronadjiOnlineIgracaPoPlayerId(ciljIgrac.playerId);
                if (ciljOnline) {
                    io.to(ciljOnline.id).emit('noviOfflineZahtev', rezultat.zahtev);
                    await osveziPrijateljeZaSocket(ciljOnline.id);
                }
            }
        } catch (error) {
            console.error("Greška pri slanju zahteva po nadimku:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA", poruka: "Zahtev trenutno nije moguće poslati." });
        }
    });

    socket.on('odgovorNaOfflineZahtev', async (podaci, callback = () => {}) => {
        const ja = onlineIgraci[socket.id];
        if (!ja) {
            return callback({ uspeh: false, kod: "PROFIL_NIJE_PRIJAVLJEN" });
        }

        try {
            let playerIdPosiljaoca = podaci && podaci.playerIdPosiljaoca;
            if (!playerIdPosiljaoca && podaci && podaci.imePosiljaoca) {
                const stariPosiljalac = await Igrac.findOne({
                    nadimakNormalizovan: normalizujNadimak(podaci.imePosiljaoca)
                });
                playerIdPosiljaoca = stariPosiljalac && stariPosiljalac.playerId;
            }

            const rezultat = await obradiTrajniZahtev(
                ja,
                playerIdPosiljaoca,
                Boolean(podaci && podaci.prihvaceno)
            );
            callback(rezultat.uspeh ? { uspeh: true } : rezultat);
            if (!rezultat.uspeh) return;

            const posiljalacOnline = pronadjiOnlineIgracaPoPlayerId(playerIdPosiljaoca);
            if (posiljalacOnline) {
                io.to(posiljalacOnline.id).emit('odgovorPrijateljstvo', {
                    prihvaceno: Boolean(podaci.prihvaceno),
                    playerIdPrijatelja: ja.playerId,
                    imePrijatelja: ja.ime
                });
                await osveziPrijateljeZaSocket(posiljalacOnline.id);
            }

            await osveziPrijateljeZaSocket(socket.id);
        } catch (error) {
            console.error("Greška pri obradi zahteva iz Sobe prijatelja:", error);
            callback({ uspeh: false, kod: "GRESKA_SERVERA" });
        }
    });
});

app.get(/^\/(?!socket\.io\/).*/, (req, res, next) => {
    if (path.extname(req.path)) return next();
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(WEB_ROOT, 'index.html'));
});

const PORT = process.env.PORT || 3000;
if (process.env.ZEMLJOPIS_TEST_MODE !== "true") {
    server.listen(PORT, () => {
        console.log(`🚀 Zemljopis Server uspešno pokrenut na portu ${PORT}`);
    });
}

module.exports.dnevniTestApi = {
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
    upisiKvizTopListu,
    upisiPoeneTopListe,
    ucitajTopListu,
    oznakePeriodaTopListe,
    MAKSIMALNO_POENA_PO_MECU,
    raspodeliPoeneZaPojmove,
    spojiServerskiNapredakProfila,
    odrediPobednikeMeca,
    playerIdsZaUpisOnlineMeca
};

if (process.env.ZEMLJOPIS_TEST_MODE === 'true') {
    module.exports.prikazKviza = { pokreniKvizPitanje, zakljuciKvizRundu, upisiKvizOdgovor, napraviJavniPrikazKvizRunde, javnoResenjeKvizRunde, napraviKvizPovratneInformacije };
    module.exports.sobaTestApi = { sobe, zapocniRunduUSobi, ocistiTajmereSobe };
    module.exports.duelTestApi = { server, io, onlineIgraci, kvizSobe, ocistiKvizTajmere };
    module.exports.putTestApi = { prijateljiNaPutu, osigurajAktivniKvartal, stanjePuta };
}

module.exports.kvizTestApi = {
    upisiPutZaKviz,
    KVIZ_BROJ_RUNDI,
    KVIZ_RUNDE,
    pripremiKvizRunde,
    KVIZ_TEST_BOT_OMOGUCEN,
    KVIZ_TEST_BOT,
    KVIZ_TIPOVI_SA_BONUSOM_BRZINE,
    dodeliKvizBonusBrzine,
    normalizujKvizTekst,
    proceniKvizOdgovor
};
