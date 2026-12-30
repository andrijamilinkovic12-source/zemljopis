# Zemljopis · 55/65 · Server, mrežni zahtevi i stabilnost

## Obuhvat i ponavljanje provera

1. Arhiva arhiva/server-55/pocetno.json beleži putanju, veličinu i SHA-256. Prvih osam stavki ima zasebne originale sa istim relativnim putanjama. Preostalih sedam su kontrole za ekonomiju, povratak, sobe, dnevnik, keš, pozive i prijateljstva.
2. Iz korena pokrenuti u odvojenim procesima node scripts/test-server-55.cjs i node scripts/test-stabilnost-55.cjs. Argument --pre bira arhivirane fajlove. Zajednički moduli ostaju isti. scripts/izolacija-55.cjs isključuje učitavanje .env, povezivanje sa MongoDB, TCP povezivanje i slušanje, kao i fetch. Nema HTTP servera, pravih naloga ili stvarnih upisa. Za regresije korišćen je node -r ./scripts/izolacija-55.cjs uz putanju testa.

## Izmene

3. server.js u pregledPrisustva pravi prolazan skup prisutnih i igrača u aktivnim sobama i redu kviza. Obrađuju se i pozivi i čekaonice. Odluke o ulasku u meč koriste postojeću proveru. Zadržani su skrivenost i grupisanje više veza istog igrača.
4. osveziPrijateljeZaSocket objedinjuje čitanja po objektu sesije. Posle izmene odnosa ponavlja čitanje pre slanja. Pri zameni sesije odbacuje stari rezultat. finally uklanja završeni posao i posle greške.
5. najaviPromenuProfila grupiše opšte signale do narednog setImmediate. Pojedinačni događaji ostaju. www/game.js i www/sobaprijatelja.js preskaču periodično osvežavanje ako je odgovarajući paket stigao u poslednjih 500 ms. Istekli zahtevi i dalje pokreću proveru. Uobičajeni interval ostaje 5 s.
6. ucitajStranicuRanga deli pokrenutu agregaciju samo za isti profil, period, stranicu i parametre do završetka ili sledećeg setImmediate. Liste prijatelja zaobilaze objedinjavanje. Redosled, stranica od 50, lični plasman, istorija i kompatibilni stari događaji ostaju. Pojedinačni upit i dalje koristi $setWindowFields nad filtriranim skupom. U šemi postoji indeks zahteva za prijateljstvo, a nema eksplicitnog složenog indeksa za svaku rang-listu. Kandidati za buduću proveru su filter spojenUPlayerId uz period i polje poena, sezonskiCiklus uz sezonskiPojmovi i filter soloRezervacija.istice. Sortiranje po projektovanom polju i sr_Latn zahtevaju proveru plana pre izbora indeksa. Stvarni indeksi nisu pregledani ni menjani.
7. posaljiCitaocima grupiše dozvoljene socket ID-jeve. Prazan skup ne šalje ništa. Testni adapter scripts/test-chat-local.mjs razlaže grupu na pojedinačne primaoce i zadržava provere zabrane. www/globalchat.js deli tekući zahtev za istoriju samo unutar iste sesije, profila i veze. Status, moderacija, nepročitane poruke i ograničenje 75 ostaju.
8. www/game.js pri ponavljanju prijave proverava identitet veze. Prvi pokušaj ostaje na 500 ms. Sledeći razmaci nasumično su do 10% kraći od prethodne granice, najviše 8 s. Broj uzoraka vremena, rokovi i potvrde odgovora nisu menjani.
9. GET /readyz vraća 204 za povezano stanje Mongoose i 503 inače, bez tela i keširanja. To nije aktivna proba upita niti automatska zabrana saobraćaja. Početni neuspeh povezivanja ponavlja se posle 1, 2, 4, 8, 16 pa najviše 30 s od završetka pokušaja. Kasniji oporavak veze ostaje drajveru. Nema promena hostinga.
10. stanjeOporavka prati trajanje, preskočena preklapanja, broj stavki dnevnika i uhvaćene greške. Ciklus od najmanje 15 s ispisuje zbirne brojače bez sadržaja. Nisu menjani iznosi, upisi, redosled obrade, transakcije ili rezervni ishodi.

## 11. Lokalna merenja

merenja.jsonl sadrži tri para pre i posle. Svaka serija ima jedan uvodni i pet merenih poziva. Vremena u tabeli su medijane tri medijane. Sintetički pristupnici broje čitanja i sami dodaju trošak. Jedna soba na pet veza, jedan skriven profil i izuzet sopstveni profil.

| Veze | Čitanja zapisa veza pre → posle | Čitanja soba | Vreme obrade liste u ms |
|---|---|---|---|
| 50 | 2.451 → 101 | 480 → 10 | 0,528 → 0,050 |
| 200 | 39.801 → 401 | 7.920 → 40 | 18,286 → 0,308 |
| 500 | 249.501 → 1.001 | 49.800 → 100 | 103,165 → 0,752 |

- Dvadeset istovremenih čitanja prijatelja iste sesije koristi 40 → 2 poziva zamenske baze. Vršna paralelnost je 20 → 1. Provereni su promena odnosa tokom čitanja, zamena sesije i povratak posle greške.
- Dvadeset istih zahteva za globalni rang u istom prolazu pokreće 20 → 1 agregaciju uz 20 potvrda. Sledeće čitanje ponovo pokreće agregaciju.
- Za 250 čitalaca broj poziva emit je 250 → 1. Broj primalaca ostaje 250. Za 20 preklopljenih zahteva istorije 20 → 1 slanje. Tri osvežavanja ekrana uz jedan par svežih odgovora daju 6 → 4 zahteva.
- Simulirani su sedam neuspeha baze pa uspeh, gubitak spremnosti, 100 zastarelih tajmera prijave, 20 paralelnih poziva oporavka sa 19 preskakanja i ponavljanje nakon greške.
- Prošli su i scripts/test-{chat,prijateljstva,prekidi,ekonomija,sesije,rang,sobe,dnevni}-local.mjs, scripts/test-memorija-53.cjs i scripts/test-kviz-potvrde.mjs.
- Nisu mereni stvarni mrežni bajtovi, trošak baze, produkcijski kapacitet, fizički Android ili oporavak nakon gašenja procesa. Aktivne sobe i nastavci veze ostaju u memoriji procesa.

## 12. Android i vraćanje

Svih 516 www fajlova podudara se po SHA-256 sa odgovarajućim Android kopijama.

1. Proveriti arhivske originale prema pocetno.json i aktivne fajlove prema zavrsno.json. Ako se razlikuju, sačuvati naknadne izmene odvojeno i rešiti konflikt pre kopiranja.
2. Iz arhive kopirati server.js, scripts/test-chat-local.mjs i po tri modula iz svakog web stabla na odgovarajuće putanje. Sedam kontrolnih fajlova ostaviti netaknuto.
3. Odvojiti SERVER-55.md, scripts/izolacija-55.cjs, scripts/test-server-55.cjs i scripts/test-stabilnost-55.cjs van projekta. Potvrditi početne dužine i sume. Sačuvati arhivu server-55 van projekta ako se vraća i struktura direktorijuma. Prethodne arhive ne dirati.
