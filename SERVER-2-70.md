# Zemljopis 1.0.17 (17) — serverska konfiguracija, 2/70

Ovo je lokalna priprema za Render Free, jedna instanca. Izmene u ovom
koraku ne uključuju slanje na main, objavu, promenu plana ili Render postavki.
Push na povezanu granu može automatski pokrenuti deploy.

## Pokretanje i zavisnosti

- Koristiti Node iz `.node-version` (22.22.0). Ne postavljati drugi broj
  preko NODE_VERSION. Za proveru verzije koristiti `node --version`.
- U čistoj kopiji pokrenuti `npm ci` sa praćenim package-lock.json.
  Komanda zamenjuje postojeći node_modules. Sačuvati lokalne dodatke van njega.
  Proveriti `npm audit` i `npm ls tar minimatch` pre prihvatanja novih verzija.
- Server se pokreće preko `node server.js`. Ne pokretati lokalni server
  sa produkcijskim pristupnim podacima. Primer .env.example je prazan obrazac.

## Podešavanja po nameni

| Promenljive | Korišćenje |
| --- | --- |
| NODE_ENV, PORT | Na Renderu ostaviti platformsku produkcijsku vrednost i dodeljeni port. Dozvoljeni opseg porta je 1–65535. |
| MONGO_URI | Obavezan za server. Postaviti samo u zaštićenom okruženju. Početna provera formata ne potvrđuje dostupnost ni prava pristupa. |
| SOCKET_CORS_ORIGINS, CORS_ORIGINS | Ostaviti prazno za postojeći Render host. Prva ima prednost. Dodatna web porekla navoditi kao HTTPS porekla odvojena zarezima, bez putanje, džokera, lozinki i parametara. Lokalni klijenti sa sopstvenim šemama ostaju podržani. Poreklo ne zamenjuje proveru sesije. |
| KVARTALNI_LIGA_KLJUC | Podrazumevana liga je glavna. Ne menjati tokom ovog koraka. |
| ZEMLJOPIS_DNEVNIK_PUTA | Opciona apsolutna putanja izvan javnih fajlova. Na Free instanci promena putanje ne obezbeđuje trajnost. Obrada nepotvrđenih zapisa ostaje za 3–5/70. |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_IDS | Javni identifikatori klijenata u fazi 2. Odvojiti od razvojnih GOOGLE_LOCAL_CLIENT_IDS i poverljivih OAuth podataka. |
| CHAT_MODERATOR_PLAYER_IDS, CHAT_BLOKIRANI_IZRAZI | Opciona podešavanja moderacije u fazi 4. Ne unositi podatke igrača u repozitorijum. |
| ZEMLJOPIS_REKLAME_JAVNI_KLJUC | Faza 8. Samo javni ključ za proveru nagrada. |

Testne zastavice i testne putanje iz rezimi.js izostaviti u izdanju.
Isključeni CHAT_TEST_UVEK_TRAZI_PRAVILA ima isti efekat kao izostavljena
vrednost u produkciji. Uklanjanje sa Rendera je odvojen korak.

## Nadzor i gašenje

- `/healthz` vraća 204 kada HTTP proces odgovara, nezavisno od baze.
- `/readyz` vraća 204 kada je Mongoose povezan i server se ne gasi.
  Inače vraća 503. Obe putanje imaju prazan odgovor i no-store.
- HSTS ima probni rok od 300 sekundi samo na HTTPS adresi igre,
  bez preload i bez obuhvatanja poddomena.
- Za serverski dnevnik koristiti stalnu poruku i dozvoljene brojčane
  pokazatelje. Ne prosleđivati sadržaj poruka, greške, URI ili identifikatore.
- SIGTERM i SIGINT zaustavljaju prijem novih mečeva i periodične poslove.
  Server čeka praćene operacije, zatvara Socket.IO i vezu sa bazom.
  Posle najviše 15 sekundi predviđen je prinudni izlazak.
  Prekid procesa ili blokiran upis i dalje mogu prekinuti meč ili obradu.

## Provere pre commita

1. `node scripts/provera-servera-2.cjs` proverava konfiguraciju, zaglavlja,
   dnevnike i gašenje simulacijom, bez mreže i prave baze.
2. `node scripts/regresija-61.cjs sve` pokreće izolovanu regresiju.
   Šest integracija sa bazom ima poseban postupak u INTEGRACIJE-1.md.
3. Pregledati izabrane promene, zatim pre svakog commita pokrenuti
   `npm run check:staged`. Komanda čita Git indeks i prijavljuje samo broj
   nalaza. Kod 1 zahteva ručnu proveru, kod 2 znači nepotpunu proveru.
   Ovo je ručna kontrola, bez instalacije Git hooka. Ne otkriva sve tajne
   niti analizira sadržaj binarnih arhiva. Ne koristiti force-add za ključeve.

## Sledeći korak tek posle odobrenja

Najpre proveriti novu reviziju i dostupnost obe rute. Tek kada aktivni
server vraća 204 na /healthz, postaviti Render Health Check Path na tu
putanju. Pri povratku na staru reviziju bez /healthz vratiti prethodnu
proveru. Komandu npm ci i env menjati u planiranom terminu bez aktivnih
partija. Posle svake objave odvojeno proveriti /readyz i istoriju deploya.
