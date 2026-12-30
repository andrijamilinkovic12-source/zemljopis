# 48/65 — Pozadine, vrata, prelazi i početni ekran

## 48.1–48.2 Povratak i tabla

Uvod duela u `www/zemljopis-kviz.js` blokira povratak preko `www/navigacija.js` dok nosi
`is-active` ili `is-closing`. Ponovljena prijava istog uvoda tokom odbrojavanja ne vraća
animaciju na početak. Sledeća pitanja ne pokreću zatvaranje skrivenog uvoda.

`www/game.js` prepušta uklanjanje klase ulaska table funkciji `Animacije.tabla`.
Završni događaj dolazi sa donje trake posle 1040 + 220 ms, odnosno 200 ms pri smanjenom
pokretu. Rezervno čišćenje posle 1400 ms služi za slučaj da događaj izostane.
Početak runde ne čeka taj događaj.

## 48.3–48.5 Vrata i trajanja

`www/animacije.js` prati po jedan ulaz po modulu. Pri prekidu uklanja tajmer, zakazani
kadar i prikaz vrata. Promena sesije odbacuje stare pozive. Čišćenje profila u
`www/sinhronizacija.js` prekida sve ulaze. Glavna vrata u `www/managers.js` zadržavaju
faze i rezervne rokove, a pri resetu uklanjaju i aktivni osluškivač ili tajmer.

| Ulaz | Redovno (ms) | Smanjeni pokret (ms) |
|---|---:|---:|
| Solo | 4250 | 1050 |
| Multiplayer | 5700 | 5700 |
| Čet, Put, trofeji, riznica, top lista, prijatelji, podešavanja | 5200 | 420 |
| Tokeni i online igrači | 5200 | dva koraka od po 1 |
| Kviz, ulaz u prostoriju | 1800 | 420 |
| Dnevni izazov | preostalo do početka | isti rok |

Dnevni izazov i dalje preskače uvod ako ostaje najviše 700 ms. Gornja granica je
6000 ms. Odbrojavanje duela ostaje odvojeno od vrata kviza. Serverski rokovi i balans C ostaju isti.

## 48.6–48.9 Pozadine i početni ekran

Promene vidljivosti, pagehide/pageshow, Android signal, Capacitor i stanje oglasa
osvežavaju zajedničku vizuelnu pauzu. Zatvorena vrata zaustavljaju pozadinu do
otvaranja. Kompasi na samim vratima ostaju vidljivi i pokretni dok je aplikacija aktivna.
Platna i APNG se sklanjaju uz zadržavanje postera teme. Prelaz postera traje 180 ms.

Početni ekran u režimu smanjenog pokreta odmah prikazuje slova, citat, prijavu i linkove.
Gubitak WebGL konteksta vraća PNG do obnove. Uklonjeni su neaktivni stil ulaska menija
i vremensko brisanje poruka prijave posle 4800 ms. Redovna CSS trajanja ostaju ista.
Zvuk vrata i dalje prati postojeće promene klasa. Nema novih okidača vibracija ili zvuka.

## 48.10 Provere

Pokrenuti lokalno iz korena projekta sa Node.js.

- `node scripts/test-animacije-48.mjs` koristi virtuelni sat, simulirani DOM i zamene za grafičke izlaze.
  Proverava izbor svih sedam tema, zakasnelo učitavanje, 11 ulaza u oba režima, glavna vrata,
  prekide, tablu, navigaciju i pauze. Provere pravila početnog ekrana su statičke.
- `node scripts/test-zvuk-46.mjs` i `node scripts/test-haptika-47.mjs` koriste simulirane izlaze.
- Proverena je sintaksa izmenjenih skripti i podudarnost web fajlova sa kopijama
  u `android/app/src/main/assets/public/`.

Ove provere ne mere stvarne frejmove, izgled na telefonu, obnovu GPU konteksta,
odstupanja mrežnog vremena ili sinhronost čujnog zvuka i fizičke vibracije.
