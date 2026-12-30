# Faza 8 · 46/65 · Muzika i zvučni događaji

## Reprodukcija

1. `www/podesavanja.js` koristi dva plejera za isti `www/bg-music.mp3`. Tokom poslednje dve sekunde priprema sledeći plejer. Preklapanje od 20 koraka po 50 ms počinje tek kada uspe njegovo pokretanje. Ako prelaz izostane, događaj `ended` ponovo pokreće aktivni plejer.
2. `www/zvuci.js` priprema Web Audio pri interakciji. Dok čeka nastavak konteksta, događaj važi 180 ms. Pauza odbacuje red i poništava prethodne pokušaje. Vreme čekanja je izbor implementacije.
3. `www/managers.js` šalje upozorenje pri prvom vidljivom prikazu 1–5 sekundi. Ključ je vezan za rundu, dnevni pokušaj ili pitanje kviza. Bonus vremena ne otvara novi pokušaj.
4. `www/navigacija.js` i klik na dugme dele proveru zatvaranja sloja ili promene ekrana. Album može promeniti korak u istom dijalogu. Čet i privatnost potvrđuju interni povratak nakon promene sadržaja. Blokirana radnja i samo otvaranje potvrde izlaska nemaju motiv povratka.
5. Solo završetak 42/42 i dnevni 7/7 imaju motiv pobede. U multiplayeru pobeda uključuje deobu prvog mesta, a gubitak direktnog duela ima motiv poraza. Ostali plasmani, meč bez pobednika i nerešen kviz imaju neutralan kraj. Kviz čita ishod iz rezultata meča.
6. Prioritet opada po grupama: završetak, vreme, nagrade i put, poen i promašaj, vrata i soba, dodir i navigacija i taster. Viši prioritet prekida niži. Nagrade mogu sačekati do 2,5 s, a uzastopni dodiri se ne gomilaju.
7. Poslednjih 512 identifikatora događaja ostaje u memoriji stranice, razdvojeno po profilu. To pokriva ponovni prijem tokom reconnect-a. Nakon ponovnog učitavanja ostaju provere duplikata u odgovorima i preskakanje obnovljenog pregleda pitanja.
8. `MainActivity.java` šalje stanje pri Android pauzi i nastavku bez obaveznog dodatka App. WebView dodatno prati vidljivost, pagehide, pageshow i dostupni appStateChange. Haptika koristi prethodne uslove.
9. `www/tokeni.js` pauzira zvuk dok je reklama u toku. Uspeh, greška i reset sesije vraćaju reprodukciju samo ako su ekran i aplikacija aktivni i jačina dozvoljava.
10. `www/sinhronizacija.js` koristi motiv nagrade za potvrđene kupovine i trofeje. `www/game.js` i `www/dnevniizazov.js` vezuju bonus za potvrdu prikazanog meča ili dnevnog rezultata. Sam kraj oglasa ne dodeljuje zvuk nagrade.
11. Nivoi muzike ostaju 0 / 0,14 / 0,30 / 0,48. Množioci efekata ostaju 0 / 0,48 / 1 / 1,6. Podrazumevani nivo je srednji. Stišavanje pri pobedi ostaje na 35% izabrane jačine.
12. Izolovane provere koriste simulirane plejere, sat, DOM, zvučni kontekst i odgovore. Izvor je u `www/`, a odgovarajuće kopije u `android/app/src/main/assets/public/`.

## Lokalne provere

```sh
node scripts/test-zvuk-46.mjs
node scripts/test-podesavanja-local.mjs
node scripts/test-tokeni-local.mjs
node scripts/test-privatnost-local.mjs
```

Provere ne mere zvučni kvalitet. Android most je proveren čitanjem izvora i simulacijom web stanja. Kompajliranje i ponašanje na telefonu ostaju neprovereni.
