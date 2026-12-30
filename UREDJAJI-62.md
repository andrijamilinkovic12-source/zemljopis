# 62/65 — Završna provera režima na uređajima

**Delimično izvršeno.** Proveren je aktuelni debug klijent na zasebnom emulatoru do prijave. Na fizičkom uređaju nije izvršena nijedna partija. Matrica razdvaja lokalne simulacije od igranja kroz aplikaciju. Prolaz jednog sloja ne zatvara drugi.

## B1–B4 · Uslovi i zaštita

- Početni presek u arhiva/uredjaji-62/pocetno.json obuhvata 625 ulaza, uključujući svih 519 web datoteka i 94 testne skripte. Sume skripti odgovarale su završnom preseku iz 61.
- ADB je nakon uspostavljanja veze prikazao jedan postojeći emulator API 34 i nijedan fizički telefon. Pet dostupnih definicija virtuelnih uređaja nisu pet testiranih uređaja. Na postojećem emulatoru nije pronađena instalacija aplikacije. Postojeće instalacije, korisnički podaci i konfiguracije nisu menjani.
- scripts/provera-paketa-59.ps1 prijavio je 0 usklađenih od 14 ranijih paketa. U starim debug i qaLocal APK nedostaje 18 web datoteka, 48 se razlikuje, 30 je višak. Razlikuje se i konfiguracija. Nijedan od tih paketa nije instaliran.
- Privremena kopija javnih Android izvora i Capacitor zavisnosti van projekta, keširani Gradle 8.14.3, JDK 21, offline i samo :app:assembleDebug. Bez projektnih privatnih postavki, OAuth vrednosti i produkcionog potpisa. Prvi pokušaj zaustavljen je pri određivanju Android direktorijuma. Ponovni pokušaj sa jednim izdvojenim Android korisničkim direktorijumom uspeo je. Nema release ili qaLocal izgradnje.
- Pre instalacije potvrđeni su 1.0.16 (16), identitet aplikacije, svih 519 SHA-256 poređenja i lokalni debug bez server.url, mešovitog ili otvorenog HTTP saobraćaja. Prva instalacija je izvršena samo na novom praznom emulatoru, bez zamene aplikacije. API 34, WebView 113, 2 jezgra, 2048 MiB, softverska grafika. Ograničene mreže emulatora, avionski režim, isključeni Wi-Fi i mobilni podaci, bez spoljne podrazumevane rute i bez prosleđivanja na port 3000. Posle provera zatvoren je samo taj emulator.
- Nije postojao potvrđen izolovani lanac od lokalnog HTTPS odredišta na portu 3000 do razvojnog Socket.IO servera i namenske baze. Bez pokretanja stvarne baze, isključivanja provere sertifikata ili prelaska na produkciju. Ne postoje uslovi za prijavljenu partiju na ovom emulatoru. Detalji su u REZIMI-57.md i www/game.js.

## B5–B10 · Matrica izvršavanja

| Scenario | Android emulator API 34 | Dodatni lokalni dokaz |
|---|---|---|
| Hladan start, učitavanje lokalnog sadržaja | Prošlo uz nalaz o marginama | android.json, potvrđen lokalni WebView |
| Gost bez mreže | Prošlo za odbijanje bez veze. Prijava blokirana | www/podesavanja.js i test-gost-local.mjs |
| Google | Prikazano dugme. Stvarna prijava neproverena | test-google-local.mjs i test-google-60.mjs prošli sa zamenama |
| Uputstvo za brisanje i Nazad | Otvaranje uputstva i povratak prošli, bez zahteva za brisanje | test-privatnost-local.mjs |
| Solo | Blokirano pre ulaska | test-ishodi.mjs proverava 6 rundi, 42 tačna odgovora i odsustvo takmičarskih poena. test-prekidi-local.mjs proverava nastavak i istek |
| Javni meč | Blokirano | 2, 3, 4 i 5 učesnika, svih 6 rundi u svakoj sobi prošlo |
| Meč sa prijateljima | Blokirano | Pozivi i prihvatanje za 2, 3, 4 i 5 učesnika, svih 6 rundi prošlo |
| Javni kviz | Blokirano | 7 rundi, 28 pitanja, kraj meča i odbijanje duplikata prošli |
| Kviz sa prijateljem | Blokirano | 7 rundi i 28 pitanja prošlo. Pozivi zasebno u test-kviz-pozivi.mjs |
| Trening sa Atlas Botom | Blokirano | 7 rundi i 28 pitanja, simuliran sat i odgovor bota, završetak bez potvrde Puta prošli |
| Dnevni izazov | Blokirano | test-dnevni-socket.mjs, regularni pokušaj, sedam zadataka, nastavak, istek i ponovljena predaja prošli |
| Dnevni trening | Blokirano | Ista skripta sa dozvoljenim ponavljanjem prošla. Obe varijante su testne |
| Pozadina, povratak i rotacija | Prošlo na uvodnom ekranu, sa očuvanom porukom o vezi. Aktivni meč blokiran | test-prekidi-local.mjs, test-sesije-local.mjs i test-oporavak-meca-local.mjs prošli |
| Teme, oba pisma, tastatura, kontrast, animacije | Posle prijave blokirano | 12/12 Edge i legacy provera prošle, uključujući test-ui-41/42/43 i test-webview-56 |
| Ekonomija, nagrade, zvuk i vibracije | Stvarni izlazi neprovereni | test-ekonomija-local.mjs, test-oglasi-58.cjs, test-zvuk-46.mjs i test-haptika-47.mjs prošli sa simulacijama |

Sve putanje testova u tabeli su u scripts/. Za sve redove fizički uređaj ostaje neproveren. Nema merenja stvarnog FPS-a, RAM-a, zagrevanja, baterije ili vibracije. Promena veličine virtuelnog ekrana ne dokazuje ponašanje na zasebnom tabletu.

## B11 · Ponovljeni nalazi

1. U stablu Android prikaza na 720 × 1280 potvrđeno je dugme za gosta. Njegov dodir bez veze prikazao je poruku „Za prijavu je potrebna veza sa serverom.“ Prikaz je ostao dostupan pri rotaciji na 1280 × 720, povratku u portret i posle Home i ponovnog otvaranja. Uputstvo za brisanje otvorilo se sa uvodnog ekrana. Sistemsko Nazad ga je zatvorilo.
2. Na 640 × 1136 i 1200 × 1920 potvrđeni su WebView i dugme za gosta na zagrejanom prikazu. Pri promeni prikaza sistemsko uputstvo za ceo ekran privremeno je prekrilo aplikaciju. Provera je ponovljena nakon zatvaranja uputstva. Na manjem ekranu pri hladnom startu posle početnog čekanja bila je vidljiva samo struktura WebView-a. Posle dodatnih devet sekundi bilo je 26 čvorova sa dugmetom za gosta. Ovo nije precizno merenje vremena učitavanja.
3. **Otvoren nalaz P2.** U četiri uzorka hladnog starta zabeleženo je redom 4, 0, 3 i 3 poruke „Error injecting safe area CSS“ uz TypeError pri čitanju style sa null. U Capacitor Android zavisnosti, SystemBars.java, redovi 283–288, skripta pokušava upis preko document.documentElement.style. Vreme inicijalizacije dokumenta je moguć uzrok. Vidljiv trajni gubitak komandi nije potvrđen. U pregledanom dnevniku nije bilo pada aplikacije ili ANR-a. Proveriti na telefonu sa izrezom i novijim WebView-om pre odluke o izmeni. Zavisnost i igra nisu menjane.
4. Ponovljena su oba skupa iz scripts/regresija-61.cjs. Prošlo je 76/76 Node i 12/12 Edge skripti, plus 2 Node varijante i 1 legacy varijanta. Ukupno 91 izvršavanje. Šest integracija iz scripts/skup-61.json ostaje izostavljeno. Nazivi i statusi su u node.txt i browser.txt.
5. Dodatni scenariji u arhiva/uredjaji-62/ pokreću se zasebno iz korena sa node arhiva/uredjaji-62/scenariji.cjs i node arhiva/uredjaji-62/kviz.cjs. Prvi koristi pripremu iz test-sobe-local.mjs i stvarne rukovaoce servera sa sintetičkim vezama. U prvoj simulaciji javnih soba odbijena je prekratka oznaka zahteva. Posle ispravke testnog ulaza ponovljeno je svih osam soba. Provereni su duplikati, šest različitih slova, jedan obračun po učesniku u zameni za naplatu i pobednik. Drugi scenario koristi ručni sat i ulazi direktno u fazu pitanja. Posle dopune početnih zbirnih rezultata u testnom modelu prošla su sva tri kviza. Rezultati su u sobe.txt i kviz.txt. Nema stvarnog prenosa kroz mrežu, upisa u bazu niti potvrde da je klijent prikazao sve mečeve.

## Granice i povratak

Za zatvaranje provere potrebni su namenska izolovana veza i testni podaci, fizički uređaj i odvojeni klijenti. Proveriti sve režime iz matrice, napredak pre i posle prekida, promenu pisma i odsustvo duplih naplata. Stvarni Google, oglasi i produkcija nisu korišćeni. Nema izmene balansa C, pravila, verzije ili postojećih profila.

Početne i završne sume ulaza su u pocetno.json i zavrsno.json. Novi dokazi i ovaj dokument su izdvojeni od ranijih rezultata. Za povratak proveriti sume, sačuvati kasnije izmene i izdvojiti samo ovaj dokument i arhiva/uredjaji-62/. Nema zamene izvora igre, vraćanja baze ili postupka na korisničkom telefonu.
