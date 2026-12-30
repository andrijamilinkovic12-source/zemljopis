# Tipografija igre Zemljopis

Faza 7, zadaci 38 i 39 od 65. Zajedničke vrednosti su u bloku `:root` u `www/style.css`.
Komponente koriste promenljive prema nameni teksta. Lokalna pravila ostaju tamo gde veličina zavisi od stanja igre ili prostora za kontrolu.

## Porodice i težine

Promenljiva `--font-igre` bira Poppins, Montserrat i rezervni sans-serif. Za odabrane tekstove sa obrubom dodaje se Montserrat Obrub. Osam lokalnih WOFF2 fajlova u `www/fonts/` koristi deset definicija `@font-face`. U tim definicijama ostaju numeričke težine.

| Promenljiva | CSS težina | Montserrat wght | Uloga |
| --- | ---: | ---: | --- |
| `--tezina-obicna` | 400 | 505 | Običan tekst i objašnjenja |
| `--tezina-srednja` | 600 | 690 | Unos, pomoćni tekst, sekundarne komande |
| `--tezina-jaka` | 800 | 870 | Naslovi, istaknuti rezultati, glavne komande |

Montserrat Obrub koristi statički rez 900 registrovan kao 800. Za osnovne porodice raniji zahtevi 500 sada koriste 400, a 700–950 koriste 800, prema raspoloživim registrovanim rezovima. Semantički elementi poput `strong` mogu imati podrazumevanu težinu pregledača.

## Veličine

| Promenljiva | Minimum | Prilagođavanje | Maksimum |
| --- | ---: | ---: | ---: |
| `--tekst-naslov` | 18px | 6vw | 27px |
| `--tekst-podnaslov` | 17px | 4.8vw | 22px |
| `--tekst-pitanje` | 16px | 4.2vw | 19px |
| `--tekst-glavna-akcija` | 14px | 4vw | 18px |
| `--tekst-unos` | 15px | 2dvh | 18px |
| `--tekst-osnovni` | 14px | 4.15vw | 17px |
| `--tekst-dugme` | 13px | 3.6vw | 16px |
| `--tekst-opis` | 12px | 3.4vw | 15px |
| `--tekst-oznaka` | 11px | 3.1vw | 13px |
| `--tekst-bedz` | 10px | 2.8vw | 12px |

## Primena i izuzeci

- Navigaciona varijanta `--tekst-dugme-navigacija` zadržava 13–16px sa 3.8vw za povratak, sekundarne akcije podešavanja i tabove prijatelja. Opis tokena zadržava 13–16px sa 3.7vw i visinu reda 1.42.
- Naslov Riznice, uvodi, grafička slova, brojači menija, tajmeri, tastatura i album imaju sopstvenu skalu. Klasičan unos je ograničen na 17px. Dnevni izazov koristi pun raspon unosa.
- U kvizu važe i pravila iz `www/kviz-prikaz.css` i `www/kviz-pozivi.css`. Posebni pragovi visine i otvorena tastatura menjaju pojedine veličine. Za kontrole koje menjaju samo porodicu, težinu i veličinu koriste se odvojene deklaracije.
- U pregledu runde `www/game.js` postavlja klase za naslov, redove i odgovore. CSS određuje tipografiju. Red sa klasom `is-me` ističe lokalnog igrača.
- Panel privatnosti koristi font igre sa sistemskom rezervom. Dugme za otvaranje panela zadržava sistemski font zbog dimenzija profila. Polja za posebne unose ostaju monospace. Samostalni pravni dokumenti i oznake na kompasu imaju zasebne fontove.

## Čitljivost oba pisma i dugih tekstova (39/65)

- Interna tastatura u `www/keyboard.js` pomera prikaz aktivnog polja do kraja pri unosu, brisanju, vraćanju fokusa i promeni širine. Pomeraj ne menja vrednost odgovora. Pregled runde prelama dugačke odgovore, a vertikalno skrolovanje pripada listi.
- U duelu kartica igrača prikazuje do dva reda nadimka. Dodir ili aktiviranje dugmeta tastaturom prikazuje puno izvorno ime na 2,5 sekunde. Ponovni dodir ga zatvara. Prikaz je izdvojen od odbrojavanja i ne preuzima dodire sa sadržaja ispod sebe.
- Lista poziva u `www/kviz-pozivi.css` prikazuje puno ime. Visina reda zavisi od sadržaja. Top lista, kvartalne liste i trenutni poredak koriste do dva reda. U zaglavlju pojedinačne kartice pregleda runde prikazuje se celo ime.
- Trenutni poredak ima minimum od 11px. Oznake i uputstvo za nadimak na registraciji imaju 11px. Ove vrednosti su lokalne za navedene komponente.
- Za pitanja, tragove i primljene poruke zadržano je prelamanje bez ograničenja na dva reda. Nadimci i sadržaj četa čuvaju izvorno pismo.

Za izolovanu proveru koristiti oba pisma na 320 × 568, 360 × 740 i 412 × 850 CSS piksela. Primeri su odgovor „Demokratska Republika Kongo”, pitanje o tri grada na T, tri traga za maslinu, probni nadimak od 20 znakova i poruka od 180 znakova. Proveriti i poredak sa pet igrača, dostupnost poslednjeg odgovora skrolovanjem i prikaz punog imena uz fokus na unosu.

## Provera

Izvorni web fajlovi su u `www/`. Kopije za Android su u `android/app/src/main/assets/public/`. Posle izmene treba uporediti sadržaj odgovarajućih fajlova i proveriti verzije resursa u `www/index.html`. Izolovana provera CSS-a može da koristi statične HTML elemente bez skripti igre. Za proveru konačne veličine treba sačekati učitavanje fontova i završetak prelaza pri promeni dimenzija.
