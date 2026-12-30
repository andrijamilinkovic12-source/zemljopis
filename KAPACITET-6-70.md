# Zemljopis · 6/70 · lokalna priprema

Verzija 1.0.17 (17), balans C. Nema objave niti promene paketa. Referentni brojevi potiču iz prethodnog pregleda u decembru 2026. Za osvežavanje uneti nova očitavanja sa kontrolnih tabli.

## Početno stanje i trošak

| Opseg | Očitavanje |
|---|---|
| Jedna Render Free instanca | 0,15 CPU, 512 MB RAM, bez trajnog diska. HTTP 3,57 GB, sa servera 37 MB, WebSocket 9 MB. Prikazano ukupno 3,62 GB. |
| Render Hobby radni prostor, četiri servisa | 55,04 / 5 GB, 129,72 / 750 h, 84 / 500 minuta izgradnje. Dodatni prenos 7,65 USD, servisi 6,69 USD, ukupno 14,34 USD do pregleda. |
| Atlas Free klaster | 163,57 / 512 MB, 18 / 500 konekcija. Zajedničko ograničenje 100 operacija/s i po 10 GB po smeru u kliznih sedam dana. |
| Samo baza igre | 151.919 B podataka i 638.976 B indeksa. 7 kolekcija, 39 dokumenata, 24 indeksa. |

Lokalni obračun `node scripts/trosak-6.cjs 55.04 129.72 84 163.57` prima GB, sate, minute i MB. Prikazuje procenu prekoračenja zajedničkog javnog prenosa po započetom GB iznad 5 GB po 0,15 USD i scenario sa dodatnih 7 USD za server i 0,25 USD za 1 GB diska. Za dati primer to je 7,65 USD odnosno 14,90 USD za prenos i budući Zemljopis server sa diskom, bez ostalih servisa, poreza i dodatnih usluga. Ne sabirati preklopljene procene. Proveriti cene pre odluke. Skripta ne kontaktira provajdere.

## Praćenje

Jedan zbirni izveštaj na pet minuta, bez javnog endpointa. Nazivi grupa su fiksni. Ne evidentiraju se identiteti, adrese, sadržaj poruka, parametri upita ili odgovori baze. `pragovi` sadrži nivo 1 ili 2 samo za dostignute pragove.

| Pokazatelj | Upozorenje | Kritično |
|---|---:|---:|
| CPU procesa u odnosu na 0,15 CPU, dva intervala | 70% | 85% |
| RSS u odnosu na 512 MiB, uzorak na kraju intervala | 75% | 90% |
| Petlja događaja p95 | 50 ms | 100 ms |
| HTTP, prijem liste prijatelja, rang, komande baze p95 | 250 ms | 500 ms |
| Udeo HTTP 5xx i odbijenih praćenih poslova | 1% | 3% |
| Komande baze iz ove instance u sekundi, prosečno | 70 | 85 |
| Najviše istovremeno zauzetih konekcija prema limitu 32 | 75% | 90% |
| Poslednji oporavak upisa | 10 s | 15 s |
| Ručni obračun prostora, prenosa, sati i minuta | 70% | 85% |

Za trajanja se čuva do 1.024 poslednjih merenja po grupi. HTTP se meri prema Content-Length odgovora, bez zaglavlja, HEAD i 304. Ulaz i izlaz Socket.IO mere se iz Engine.IO poruka pre mrežnog pakovanja, uključujući polling. Brojevi nisu račun provajdera. Atlas i Render dele kvote s drugim servisima. Za ceo klaster dodatno proveriti 350/425 veza i 7/8,5 GB po smeru za sedam dana. Promeniti referentni CPU i memoriju pri promeni instance.

## Granice i postupanje

- Najviše 32 konekcije po MongoDB pulu. Rang koristi do četiri paralelne agregacije, red do 512 čekalaca, do 3 s čekanja i maxTimeMS 5000 za samu agregaciju. Pri prekoračenju klijent dobija postojeći odgovor o grešci. Bez zajedničkog keširanja privatnih rezultata. Ova ograničenja reda ne važe za naplate, povratak ili završetak meča.
- Na online prikazu prisustvo se proverava na 5 s. Za potvrđenu sesiju dodatna provera prijateljstva je na 15 s, uz trenutne događaje i provere isteka. Zasebni prikaz prijatelja zadržava raniji ritam. U simulaciji online ekrana 16 umesto 24 periodična zahteva u minutu.
- Korenski JS i CSS dobijaju ETag prema sadržaju uz proveru izmene fajla. MP3 koristi keš jedan sat. HTML i postojeće revizije ostaju nepromenjeni.
- Ponovljena upozorenja zahtevaju merenje u stvarnom saobraćaju, proveru skupih upita i veličine odgovora. Posebno pratiti oscilacije pri povratku veze. Prioritet je učitavanje online liste po stranicama u zadatku 16. Zadržati jednu instancu dok sesije, sobe i oporavak zavise od jednog procesa. Pre produkcije proveriti stalno aktivan server i trajnost dnevnika. Nema automatske nadogradnje.

## Lokalno merenje

`node scripts/opterecenje-6.cjs` koristi stvarne obrađivače, sintetičke sokete, zamenu za MongoDB i blokiranu mrežu. Prvi talas traži celu online listu za svaku vezu. Merenje obuhvata obradu, proveru i JSON serijalizaciju svih odgovora. Drugi talas šalje po dva preklopljena zahteva prijateljstava, treći po jedan zahtev ranga svih veza odjednom.

| Veze | Prvi talas, ms | JSON bajtovi | Čitanja za prijateljstva | Agregacije ranga | Paralelno |
|---:|---:|---:|---:|---:|---:|
| 25 | 1,96 | 58.801 | 50 | 25 | 4 |
| 50 | 3,39 | 245.981 | 100 | 50 | 4 |
| 100 | 12,23 | 1.005.841 | 200 | 100 | 4 |
| 200 | 46,60 | 4.107.361 | 400 | 200 | 4 |
| 500 | 241,84 | 25.987.921 | 1.000 | 500 | 4 |

Rezultati jednog lokalnog prolaza nisu garancija kapaciteta. Za stvarni kapacitet još nedostaju latencije mreže, Atlas ograničenja, pravi uređaji i broj aktivnih partija.

## Kopije i provere

- `node scripts/proba-oporavka-5.cjs --sinteticki` proverava stari format. `--sinteticki-veliki` pokreće zaseban lokalni jednočlani testni skup na 127.0.0.1. Provereno 67 MiB, 72 dela, 74 dokumenta, 24 indeksa, nula razlika. Oštećen deo zaustavio je probu pre kreiranja kolekcija. Sintetički podaci su dobro kompresibilni.
- Za buduće odobreno pravljenje velike kopije postoji poseban ulaz `node scripts/velika-kopija-6.cjs --veliki-snimak`. Ova komanda pristupa Atlasu i nije deo lokalnog testa. Format 2 čuva šifrovani manifest i prateći direktorijum `<id>.zmbak.delovi` sa šifrovanim BSON delovima. Čuvati ih zajedno i prenositi kompletno. Ključeve čuvati odvojeno prema scripts/kopija-5.md. Stari ulaz ostaje ograničen na 64 MiB.
- Vraćanje koristi postojeći izolovani postupak scripts/oporavak-5.cjs, automatski prepoznaje format i proverava svaki deo pre upisa. Porede se indeksi i SHA-256 uređenog niza BSON dokumenata po kolekciji. Za format 2 nema učitavanja svih profila radi analize u memoriji. Kod neuspešnog izvoza ne koristiti nedovršene delove. Ne uklanjati ranije ispravne kopije.
- Dodatne provere su `node --test scripts/test-kapacitet-6.cjs scripts/test-integritet-4.cjs scripts/test-kopija-5.cjs scripts/test-migracija-34.cjs` i `node scripts/test-drustveno-6.cjs`.
