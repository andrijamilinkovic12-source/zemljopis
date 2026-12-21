import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const b = require('../www/bazapodataka.js');

// ADNKS 2025. Izvor za svaki red je https://nufusu.kac.net.tr/{putanja}-nufusu/
// Za Korfez, Kulu, Terme, Gejve i Goksun korišćen je i https://nufusu.kac.kim/{putanja}-nufusu/
// Beležimo samo izabrane gradske četvrti koje zajedno prelaze prag.
const cetvrti = [
    ['DŽEJHAN', 'adana/ceyhan', {"Namık Kemal": 17497, "Cumhuriyet": 12606}],
    ['KOZAN', 'adana/kozan', {"Karacaoğlan": 14874, "Tufanpaşa": 12548}],
    ['BEJPAZARI', 'ankara/beypazari', {"Hacıkara": 14775, "Başağaç": 8661}],
    ['ČUBUK', 'ankara/cubuk', {"Yıldırım Beyazıt": 21303}],
    ['POLATLI', 'ankara/polatli', {"Şehitlik": 27789}],
    ['ŠEREFLIKOČHISAR', 'ankara/sereflikochisar', {"İstiklal": 4283, "Ekici": 3437, "Emek": 2694, "Hacıenbiya": 2285, "Yeni": 2096, "Mehmet Akif Ersoy": 1856, "Yeşilova": 1797, "Sanayi": 1514, "Tuzla": 1362}],
    ['GOLBAŠI', 'ankara/golbasi', {"Bahçelievler": 29306}],
    ['KAHRAMANKAZAN', 'ankara/kahramankazan', {"Atatürk": 34537}],
    ['AKJURT', 'ankara/akyurt', {"Yıldırım": 21487}],
    ['ALANJA', 'antalya/alanya', {"Güller Pınarı": 16957, "Saray": 15730}],
    ['GAZIPAŠA', 'antalya/gazipasa', {"Pazarcı": 10615, "Gazi": 4539, "İstiklal": 4210, "Cumhuriyet": 3196}],
    ['KORKUTELI', 'antalya/korkuteli', {"Uzunoluk": 9042, "Yeni": 6580, "Aşağıpazar": 6360}],
    ['KUMLUDŽA', 'antalya/kumluca', {"Bağlık": 6950, "Yeni": 6438, "Merkez": 4741, "Eskicami": 3660}],
    ['MANAVGAT', 'antalya/manavgat', {"Yayla": 12817, "Emek": 11105}],
    ['SERIK', 'antalya/serik', {"Merkez": 18419, "Orta": 16428}],
    ['ČINE', 'aydin/cine', {"Cumhuriyet": 5581, "Hamitabat": 5390, "Şevketiye": 3584, "Yeni": 2815, "Soğancılar": 2806}],
    ['KUŠADASI', 'aydin/kusadasi', {"Ege": 17300, "İkiçeşmelik": 17106}],
    ['NAZILI', 'aydin/nazilli', {"Yıldıztepe": 19923, "Yeşil": 16061}],
    ['SOKE', 'aydin/soke', {"Yenicamii": 15657, "Çeltikçi": 13714}],
    ['DIDIM', 'aydin/didim', {"Efeler": 25930}],
    ['AJVALIK', 'balikesir/ayvalik', {"150 Evler": 11252, "Ali Çetinkaya": 9701}],
    ['BANDIRMA', 'balikesir/bandirma', {"17 Eylül": 15476, "100.Yıl": 15340}],
    ['BURHANIJE', 'balikesir/burhaniye', {"Bahçelievler": 11234, "Cumhuriyet": 7037, "Kocacami": 5925}],
    ['EDREMIT', 'balikesir/edremit', {"Cennetayağı": 15352, "Tuzcumurat": 12756}],
    ['GONEN', 'balikesir/gonen', {"Kurtuluş": 16117, "Karşıyaka": 6317}],
    ['SUSURLUK', 'balikesir/susurluk', {"Yeni": 8959, "Han": 3331, "Karşıyaka": 2770, "Sultaniye": 2601, "Burhaniye": 2567}],
    ['GEMLIK', 'bursa/gemlik', {"Eşref Dinçer": 22495}],
    ['INEGOL', 'bursa/inegol', {"Kemalpaşa": 24734}],
    ['NIKEJA', 'bursa/iznik', {"Selçuk": 7620, "Yeşil Camii": 5895, "Eşrefzade": 5089, "Mustafa Kemal Paşa": 4656}],
    ['KARADŽABEJ', 'bursa/karacabey', {"Gazi": 12144, "Emirsultan": 8249}],
    ['MUDANJA', 'bursa/mudanya', {"Halitpaşa": 17303, "Yeni": 8469}],
    ['MUSTAFAKEMALPAŠA', 'bursa/mustafakemalpasa', {"Hamidiye": 7885, "Barış": 6774, "Atatürk": 5067, "Hamzabey": 4590}],
    ['ORHANGAZI', 'bursa/orhangazi', {"Arapzade": 29828}],
    ['JENIŠEHIR', 'bursa/yenisehir', {"Yenigün": 18931, "Kurtuluş": 8858}],
    ['BISMIL', 'diyarbakir/bismil', {"Akpınar": 11168, "Altıok": 8849}],
    ['ČERMIK', 'diyarbakir/cermik', {"Tepe": 12384, "Çukur": 6200, "Kala": 2622}],
    ['ERGANI', 'diyarbakir/ergani', {"Dicle": 24367}],
    ['SILVAN', 'diyarbakir/silvan', {"Selahattin": 7233, "Bahçelievler": 6886, "Feridun": 5433, "Bağlar": 4978}],
    ['ISLAHIJE', 'gaziantep/islahiye', {"Beyler": 4860, "Yeşilyurt": 4671, "Atatürk": 4015, "Serinevler": 3412, "Boğaziçi": 3240}],
    ['NIZIP', 'gaziantep/nizip', {"Mimar Sinan": 13170, "Fatih Sultan": 12476}],
    ['DORTJOL', 'hatay/dortyol', {"Numune Evler": 26179}],
    ['ISKENDERUN', 'hatay/iskenderun', {"Meydan": 14302, "İsmet İnönü": 14010}],
    ['KIRIKHAN', 'hatay/kirikhan', {"Mimar Sinan": 12136, "Cumhuriyet": 9089}],
    ['REJHANLI', 'hatay/reyhanli', {"Yeni": 23841}],
    ['SAMANDAG', 'hatay/samandag', {"Atatürk": 7655, "Yeni": 6938, "Çiğdede": 6798}],
    ['ERZIN', 'hatay/erzin', {"Bahçelievler": 8429, "İsali": 5043, "Mahmutlu": 4678, "Hürriyet": 4427}],
    ['ANAMUR', 'mersin/anamur', {"Yeşilyurt": 5660, "Güzelyurt": 4793, "Sağlık": 3930, "Akdeniz": 3392, "Göktaş": 2743}],
    ['ERDEMLI', 'mersin/erdemli', {"Akdeniz": 16885, "Alata": 16815}],
    ['MUT', 'mersin/mut', {"Deveci": 3973, "Meydan": 3902, "Güllük": 3771, "Doğancı": 3644, "Cumhuriyet": 3624, "Karşıyaka": 3312}],
    ['SILIFKE', 'mersin/silifke', {"Gazi": 16958, "Göksu": 15181}],
    ['TARS', 'mersin/tarsus', {"Kırklarsırtı": 19942, "Altaylılar": 18445}],
    ['SILIVRI', 'istanbul/silivri', {"Yeni": 48526}],
    ['ČATALDŽA', 'istanbul/catalca', {"Ferhatpaşa": 28499}],
    ['ALIAGA', 'izmir/aliaga', {"Yeni": 18474, "Siteler": 14104}],
    ['BERGAMA', 'izmir/bergama', {"Fatih": 20005}],
    ['DIKILI', 'izmir/dikili', {"İsmetpaşa": 10010, "Salimbey": 6341, "Gazipaşa": 6236}],
    ['KEMALPAŠA', 'izmir/kemalpasa', {"Mehmet Akif Ersoy": 19913, "Sekiz Eylül": 15563}],
    ['MENEMEN', 'izmir/menemen', {"Kasımpaşa": 15287, "Esatpaşa": 9611}],
    ['ODEMIŠ', 'izmir/odemis', {"Zafer": 11779, "Süleyman Demirel": 10347}],
    ['SEFERIHISAR', 'izmir/seferihisar', {"Camikebir": 9997, "Turabiye": 7873, "Hıdırlık": 7076}],
    ['SELČUK', 'izmir/selcuk', {"Atatürk": 7953, "Zafer": 7804, "14 Mayıs": 7244}],
    ['TIRE', 'izmir/tire', {"Fatih": 11988, "Hürriyet": 8683}],
    ['TORBALI', 'izmir/torbali', {"Muratbey": 24226}],
    ['MENDERES', 'izmir/menderes', {"Kemalpaşa": 10672, "Cüneytbey": 9245, "Kasımpaşa": 7077}],
    ['DEVELI', 'kayseri/develi', {"Yeni": 5406, "Harman": 5004, "Aşık Seyrani": 4634, "Mustafa Asım Köksal": 3826, "Bahçelievler": 3610}],
    ['GEBZE', 'kocaeli/gebze', {"Arapçeşme": 36293}],
    ['GOLDŽUK', 'kocaeli/golcuk', {"Topçular": 11729, "Piyalepaşa": 11493}],
    ['KARAMURSEL', 'kocaeli/karamursel', {"4 Temmuz": 30246}],
    ['ČAJIROVA', 'kocaeli/cayirova', {"Özgürlük": 37748}],
    ['DARIDŽA', 'kocaeli/darica', {"Kazımkarabekir": 45281}],
    ['DILOVASI', 'kocaeli/dilovasi', {"Orhangazi": 12991, "Mimar Sinan": 12456}],
    ['AKŠEHIR', 'konya/aksehir', {"Yeni": 14745, "Yarenler": 12956}],
    ['BEJŠEHIR', 'konya/beysehir', {"Yeni": 11623, "Müftü": 10687}],
    ['ČUMRA', 'konya/cumra', {"İzzetbey": 6072, "Bardakçı": 4903, "Meydan": 4704, "Bakkalbaşı": 4332}],
    ['EREGLI', 'konya/eregli', {"Toros": 7193, "Barbaros": 5839, "Sarıtopallı": 5731, "Cahı": 5387}],
    ['SEJDIŠEHIR', 'konya/seydisehir', {"Kızılcalar": 10042, "Hacıseyitali": 6873, "Alaylar Bir": 6161}],
    ['AKHISAR', 'manisa/akhisar', {"Hürriyet": 23645}],
    ['ALAŠEHIR', 'manisa/alasehir', {"İstasyon": 11224, "Kurtuluş": 8374, "Yeni": 4766}],
    ['SALIHLI', 'manisa/salihli', {"Cumhuriyet": 15169, "Kurtuluş": 13608}],
    ['SOMA', 'manisa/soma', {"Turgutalp": 16191, "Kurtuluş": 9665}],
    ['TURGUTLU', 'manisa/turgutlu', {"Selvilitepe": 20355}],
    ['AFŠIN', 'kahramanmaras/afsin', {"Efsus Turan": 9630, "Yeşilyurt": 6266, "Gaziosmanpaşa": 6183}],
    ['ELBISTAN', 'kahramanmaras/elbistan', {"Yeşilyurt": 13192, "Kızılcaoba": 12238}],
    ['KIZILTEPE', 'mardin/kiziltepe', {"Yenikent": 34221}],
    ['MIDJAT', 'mardin/midyat', {"Bahçelievler": 16953, "Bağlar": 14384}],
    ['NUSAJBIN', 'mardin/nusaybin', {"8 Mart": 17611, "Fırat": 9183}],
    ['FETHIJE', 'mugla/fethiye', {"Tuzla": 16239, "Patlangıç": 15853}],
    ['MARMARIS', 'mugla/marmaris', {"Siteler": 6939, "Kemeraltı": 6890, "Tepe": 6660}],
    ['MILAS', 'mugla/milas', {"İsmet Paşa": 10983, "Cumhuriyet": 10533}],
    ['DALAMAN', 'mugla/dalaman', {"Karaçalı": 10552, "Merkez": 9680}],
    ['ORTADŽA', 'mugla/ortaca', {"Cumhuriyet": 6677, "Terzialiler": 5191, "Atatürk": 4686, "Bahçelievler": 3980}],
    ['FATSA', 'ordu/fatsa', {"Evkaf": 17785, "Kurtuluş": 16808}],
    ['UNJE', 'ordu/unye', {"Atatürk": 17043, "Çınarlık": 10940}],
    ['AKJAZI', 'sakarya/akyazi', {"Ömercikler": 9111, "İnönü": 8271, "Yunus Emre": 4911}],
    ['HENDEK', 'sakarya/hendek', {"Yeni": 23944}],
    ['KARASU', 'sakarya/karasu', {"Yalı": 18080, "Aziziye": 13951}],
    ['SAPANDŽA', 'sakarya/sapanca', {"Gazipaşa": 7891, "Rüstempaşa": 6586, "Çayiçi": 5869}],
    ['BAFRA', 'samsun/bafra', {"Mevlana": 12652, "Emirefendi": 10574}],
    ['ČARŠAMBA', 'samsun/carsamba', {"Orta": 13874, "Kirazlıkçay": 13243}],
    ['VEZIRKOPRU', 'samsun/vezirkopru', {"Cumhuriyet": 5429, "Taşkale": 5154, "Atatürk": 5096, "Esentepe": 4384}],
    ['ČERKEZKOJ', 'tekirdag/cerkezkoy', {"İstasyon": 23396}],
    ['ČORLU', 'tekirdag/corlu', {"Şeyhsinan": 43051}],
    ['MALKARA', 'tekirdag/malkara', {"Cami Atik": 13942, "Hacıevhat": 8675}],
    ['MURATLI', 'tekirdag/muratli', {"İstiklal-Kurtpınar": 8616, "Muradiye": 7691, "Fatih": 4680}],
    ['SARAJ', 'tekirdag/saray', {"Ayaspaşa": 10384, "Kemalpaşa": 7788, "Yeni": 6398}],
    ['KAPAKLI', 'tekirdag/kapakli', {"Vatan": 20059}],
    ['AKČABAT', 'trabzon/akcaabat', {"Yaylacık": 19934, "Dürbinar": 7278}],
    ['ARAKLI', 'trabzon/arakli', {"Merkez": 15457, "Yolgören": 6390}],
    ['AKČAKALE', 'sanliurfa/akcakale', {"Fatih Sultan Mehmet": 8004, "Fevzi Çakmak": 4986, "Adnan Menderes": 4535, "Atatürk": 4303}],
    ['BIREDŽIK', 'sanliurfa/birecik', {"Meydan": 21606}],
    ['DŽEJLANPINAR', 'sanliurfa/ceylanpinar', {"15 Temmuz": 13699, "Bahçelievler": 7296}],
    ['HILVAN', 'sanliurfa/hilvan', {"Bağlar": 10077, "Yeni": 8410, "Bahçelievler": 4887}],
    ['SIVEREK', 'sanliurfa/siverek', {"Ayvanat": 21860}],
    ['SURUČ', 'sanliurfa/suruc', {"Sarayaltı": 9691, "Aydın": 9097, "Yıldırım": 8344}],
    ['VIRANŠEHIR', 'sanliurfa/viransehir', {"Yenişehir": 26244}],
    ['ERDŽIŠ', 'van/ercis', {"Adnan Menderes": 11943, "Vanyolu": 11598}],
    ['URLA', 'izmir/urla', {"Yaka": 4955, "Altıntaş": 3455, "Sıra": 3363, "Yelaltı": 3290, "Yenikent": 3114, "Hacı İsa": 1639, "Rüstem": 1366}],
    ['BODRUM', 'mugla/bodrum', {"Umurca": 5552, "Eskiçeşme": 5133, "Kumbahçe": 4932, "Çarşı": 2895, "Yokuşbaşı": 4007}],
    ['ELMADAG', 'ankara/elmadag', {"İsmetpaşa": 5172, "Tatlıca": 3987, "Kemalpaşa": 3932, "Kurtuluş": 3833, "Gümüşpala": 3015, "Yenice": 1673}],
    ['KEMER', 'antalya/kemer', {"Arslanbucak": 11961, "Merkez": 4702, "Yeni": 3366}],
    ['INDŽIRLIOVA', 'aydin/incirliova', {"Cumhuriyet": 12887, "İstiklal": 5289, "Zafer": 4880}],
    ['ERDEK', 'balikesir/erdek', {"Yalı": 7619, "Atatürk": 4059, "Alaettin": 2812, "Zeytinli": 2398, "Halitpaşa": 2092, "Sahil": 1076}],
    ['GURSU', 'bursa/gursu', {"Kurtuluş": 28537}],
    ['KESTEL', 'bursa/kestel', {"Vanimehmet": 21813}],
    ['OLTU', 'erzurum/oltu', {"Yasin Haşimoğlu": 9138, "Cumhuriyet": 2771, "Karabekir": 2653, "Yusuf Ziyabey": 2291, "Şehitler": 1615, "Aslanpaşa": 1137, "Halitpaşa": 889}],
    ['PAJAS', 'hatay/payas', {"Karacami": 9247, "Fatih": 4704, "Cumhuriyet": 4370, "İstiklal": 3466}],
    ['ILGIN', 'konya/ilgin', {"Milli Egemenlik": 5704, "Fatih": 3862, "Camiiatik": 3310, "Ucarı": 3190, "Ayvatdede": 3085, "Şıhcarullah": 3025}],
    ['KARAPINAR', 'konya/karapinar', {"Sandıklı": 5421, "Adalet": 2859, "Cumhuriyet": 2841, "Pınarbaşı": 2600, "Yeşilyurt": 2541, "Zafer": 2299, "Alaaddin": 2065}],
    ['KULU', 'konya/kulu', {"Yeni": 5404, "Karşıyaka": 4904, "Kemaliye": 3928, "Camikebir": 3830, "Alparslan": 3495}],
    ['PAZARDŽIK', 'kahramanmaras/pazarcik', {"Mehmet Emin Arıkoğlu": 5644, "Ahmet Bozdağ": 4273, "Menderes": 3186, "Şehit Nurettin Ademoğlu": 3169, "Cengiz Topel": 3110, "Fatih": 2640}],
    ['KORFEZ', 'kocaeli/korfez', {"Mimar Sinan": 20724}],
    ['KULA', 'manisa/kula', {"4 Eylül": 12186, "Zaferiye": 4337, "Seyitali": 3835}],
    ['TERME', 'samsun/terme', {"Fenk": 9813, "Çay": 9162, "Yeni": 3180}],
    ['GEJVE', 'sakarya/geyve', {"Tepecikler": 8631, "Yörükler": 4028, "Gazi Süleyman Paşa": 3658, "Orhaniye": 3543, "İnciksuyu": 3400}],
    ['GOKSUN', 'kahramanmaras/goksun', {"Kurtuluş": 3945, "Harbiye": 3622, "Cumhuriyet": 3610, "Bahçelievler": 2468, "Pınarbaşı": 2074, "Devlettepe": 1947, "Kayabaşı": 1865, "Yeni": 1525}],
    ['ŠARKOJ', 'tekirdag/sarkoy', {"İstiklal": 9073, "Cumhuriyet": 8057, "Camikebir": 6370}],
    ['FINIKE', 'antalya/finike', {"Kum": 8829, "Yeni": 6554, "İskele": 3125, "Eski": 1582, "Kale": 1577}],
    ['KARTEPE', 'kocaeli/kartepe', {"Fatih Sultan Mehmet": 23917}]
];

const { sedistaPokrajinaTurske: sedista, centriTurske: centri, gradoviTurske: gradovi } = b;
assert.equal(new Set(sedista).size, 81);
assert.equal(centri.length, 74);
assert.equal(centri.reduce((s, [, , broj]) => s + broj, 0), 3295002);
assert.equal(new Set(cetvrti.map(([, putanja]) => putanja)).size, 138);
assert.deepEqual(b.gradskaJezgraTurske, cetvrti.map(([ime, , delovi]) =>
    [ime, Object.values(delovi).reduce((s, broj) => s + broj, 0)]));
for (const [, , broj] of centri) assert.ok(broj > 20000);
for (const [, minimum] of b.gradskaJezgraTurske) assert.ok(minimum > 20000);
assert.equal(gradovi.length, 292);
assert.ok(centri.some(([, ime]) => ime === 'GOLBAŠI'));
assert.ok(cetvrti.some(([ime]) => ime === 'GOLBAŠI'));
for (const ime of ['CINAR', 'ČINAR', 'HASSA', 'ČALDIRAN']) {
    assert.equal(b.proveriPojam('grad', ime, b.slovoZaProveru(ime)), false, ime);
}
for (const ime of gradovi) assert.equal(b.reci.grad.filter(x => x === ime).length, 1, ime);
assert.equal(b.oznakaDrzaveGrada('Бор'), 'SRB/TUR');
assert.equal(b.oznakaDrzaveGrada('Pazarcık', 'P'), 'BUL/TUR');
assert.equal(b.nazivGradaZaPrikaz('Körfez', 'K'), 'Korfez');
assert.equal(b.nazivGradaZaPrikaz('Кемер', 'К'), 'Kemer');
assert.equal(b.nazivGradaZaPrikaz('Terme', 'T'), 'Terme');
assert.equal(b.nazivGradaZaPrikaz('Şarköy'), 'Şarköy');
assert.equal(b.nazivGradaZaPrikaz('Šarkoj'), 'Šarkoj');
assert.equal(b.nazivGradaZaPrikaz('İncirliova'), 'İncirliova');
assert.equal(b.nazivGradaZaPrikaz('Indžirliova'), 'Indžirliova');
assert.equal(b.nazivGradaZaPrikaz('Çorum'), 'Çorum');
assert.equal(b.nazivGradaZaPrikaz('Čorum'), 'Čorum');
assert.equal(b.proveriPojam('grad', 'Şarköy', 'K'), false);
assert.equal(b.nazivGradaZaPrikaz('Şarköy', 'K'), 'Şarköy');
assert.equal(b.nazivGradaZaPrikaz('Şarköy', 'K'), 'Şarköy');
assert.equal(b.oznakaDrzaveGrada('Sirt'), 'TUR/LBY');
assert.equal(b.nazivGradaZaPrikaz('Edirne', 'E'), 'Jedrene');
assert.equal(b.proveriPojam('grad', 'Edirne', 'J'), false);
assert.equal(b.nazivGradaZaPrikaz('Трапезунт', 'Т'), 'Trabzon');
assert.equal(b.nazivGradaZaPrikaz('Gemlik', 'G'), 'Gemlik');
assert.equal(b.nazivGradaZaPrikaz('Çanakkale', 'Č'), 'Çanakkale');
assert.equal(b.nazivGradaZaPrikaz('Čanakale', 'Č'), 'Čanakale');
assert.equal(b.nazivGradaZaPrikaz('Şanlıurfa', 'Š'), 'Şanlıurfa');
assert.equal(b.nazivGradaZaPrikaz('Šanliurfa', 'Š'), 'Šanliurfa');
assert.equal(b.nazivGradaZaPrikaz('İstanbul', 'I'), 'İstanbul');
assert.equal(b.nazivGradaZaPrikaz('Istanbul', 'I'), 'Istanbul');
assert.equal(b.proveriPojam('grad', 'Анкараа', 'А'), true);
assert.equal(b.proveriPojam('grad', 'Boll', 'B'), false);
process.env.ZEMLJOPIS_TEST_MODE = 'true';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1/zemljopis-test';
const { kvizTestApi: kviz } = require('../server.js');
const pitanje = { kategorija: 'GRADOVI', pitanje: 'Tri grada na slovo T.' };
const ocena = kviz.proceniKvizOdgovor('brzopotezne', pitanje, { stavke: ['Trabzon', 'Трапезунт', 'Tarsus'] });
assert.equal(ocena.poeni, 2);
const pitanjeP = { ...pitanje, pitanje: 'Tri grada na slovo P.' };
assert.equal(kviz.proceniKvizOdgovor('brzopotezne', pitanjeP,
    { stavke: ['Pazarcık', 'Пазарџик', 'Payas'] }).poeni, 2);
