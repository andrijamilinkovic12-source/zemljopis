# Zemljopis · 56/65 · Slabiji uređaji

## Primena i zaštite

1. arhiva/uredjaji-56/pocetno.json sadrži putanje, veličine i SHA-256 za 30 arhiviranih originala u www i Android public. Poslednjih 12 unosa su nepromenjene kontrole igre, servera, ekonomije, povratka, mapa, putnika, kviza, dnevnog izazova i zvuka.
2. U korenu projekta node scripts/test-uredjaji-56.cjs --pre i ista komanda bez --pre koriste izvorne i nove funkcije tick sa simuliranim vremenom, brojačem rendera i zamenom za Image. Isti argumenti za scripts/test-webview-56.cjs biraju verziju u izolovanom Edge-u uz CDP usporenje CPU 4×, prijavljena dva procesora i 2 GiB. --legacy dodatno uklanja četiri API-ja samo u novoj testnoj stranici.
3. www/animacije.js koristi prijavljenih najviše 2 GiB ili dve logičke jedinice kao signal za manji broj paralelnih čitanja. Kad podaci nedostaju, koristi se uobičajeni red. Signal hardvera sam po sebi ne smanjuje učestalost crteža. Nema trajnog profila uređaja ili telemetrije.
4. Odabrani pragovi su lokalne heuristike. Jednom po zajedničkoj rAF vremenskoj oznaci, bez nove petlje, meri se razmak između poziva. Dva uzastopna prozora od približno sekunde sa najmanje 25% razmaka dužih od 36 ms ili signal zemljopis-memorija privremeno menjaju cilj sa 30 na 20 crteža/s. Četiri aktivna prozora sa najviše 8% sporih poziva vraćaju puni ritam. Prekid, promena vidljivosti ili razmak preko sekunde resetuju uzorak. Ograničenje paralelnog učitavanja po hardverskom signalu ostaje i nakon oporavka.
5. Uvod i kompas prate isti ritam. Three.js koristi poslednju poziciju pokazivača i meri pravougaonik pri crtanju. PNG rezerva, originalni model, svetlo, obrada gubitka konteksta i oslobađanje ostaju.
6. Država, Grad, Planina i Reka ostaju 588 × 1045. Životinja i Predmet ostaju 1051 × 1497. Biljka zadržava APNG 941 × 1672 sa izvornim ritmom. Prilagođavanje se odnosi na šest Canvas tema i dekoraciju. Ne upravlja rokovima, putnicima, ishodima ili brzinom igre.
7. Kada važi ograničenje, svaka od šest scena koristi najviše dva paralelna posla u svom redu. Priprema pet materijala globusa Predmeta ide redom, privremeno platno se smanjuje nakon čitanja piksela. Red ikona koristi jednog radnika umesto dva. Ovo nije globalni limit ukupnog broja slika. Moguć je duži prelaz sa postera na animaciju. Ne odbacuju se slojevi.
8. Pod usporenjem provereni su MapLibre, ponovno preuzimanje granica, pokretanje prikaza puta, uklanjanje putnika u zasebnoj simulaciji i spremnost pikada za unos u dnevnom izazovu i kvizu. Kod tih modula ostao je isti.
9. Rezervni postupci za ResizeObserver, IntersectionObserver, Array.prototype.at i HTMLImageElement.decode pokrivaju izabrane slučajeve. Test nije potvrda podrške za svaku staru JS sintaksu ili verziju WebView.
10. Provereni su mali prikazi 320 × 568 i 568 × 320, prebacivanje orijentacije, dva pisma, digrafi, čuvanje unosa, simulirani zvuk i haptika. Izvorni grafički fajlovi nisu menjani.
11. Tri ciklusa pozadine sa upozorenjem o memoriji i ponovnim prikazom Predmeta sačuvala su unos DŽ. Raniji izolovani scenariji partija, prekida, obnove i smene sesija prošli su zasebno. Nije igrana cela igra na uređaju.
12. Ažurirano je 14 oznaka verzija u index.html. Preslikano je 15 fajlova. Svih 516 www fajlova odgovara Android public fajlovima po SHA-256.

## Rezultati

ritam--pre.json i ritam--posle.json imaju četiri broja po sceni. Za uvod i svih šest Canvas tema dobijen je isti rezultat.

| Simulacija | Pre | Posle |
|---|---:|---:|
| 3 s na 60 Hz | 90 | 90 |
| 4 s po 40 ms između poziva, nakon zagrevanja | 100 | 50 |
| 3 s na 60 Hz nakon oporavka | 90 | 90 |
| 3 s na 60 Hz neposredno posle memorijskog signala | 90 | 60 |

Brojevi su pozivi za crtanje. Pri 40 ms između poziva prag od 50 ms dopušta svaki drugi kadar, odnosno 12,5 crteža/s. To može biti vidljivo manje glatko. Nije meren dobitak stvarnog FPS-a. Potvrđen je i povratak posle memorijskog signala, stabilni uzorci 60/90/120 Hz, greška i novi pokušaj reda slika. Životinja je pripremila svih 15 slika uz vrh 15 → 2 paralelna posla na slabijem profilu i 15 → 15 na običnom.

Prošle su dve nove provere i 21 postojeća skripta iz scripts sa prefiksom test-. Edge provere grafika-45, animacije-50, ucitavanje-52, resursi-53 i odziv-54 prošle su i uz node -r ./scripts/usporenje-56.cjs i odgovarajuću .cjs putanju. Ostale Edge provere su odziv-tastature, ui-41 i ui-43. Izolovane Node provere uz scripts/izolacija-55.cjs bile su animacije-48, efekti-49, zvuk-46, haptika-47, kviz-pikado, kviz-potvrde, prekidi-local, sesije-local, sobe-local, dnevni-local, ekonomija-local, memorija-53 i drzava-live-canvas.

Nema merenja fizičkog RAM-a, GPU-a, baterije, zagrevanja, dugotrajne igre ili ubijanja Android procesa. Prijavljena memorija ne ograničava stvarni RAM. Nije rađen Android build, instalacija, objava ili pristup produkciji.

## Vraćanje

1. Uporediti dužine i SHA-256 prvih 30 stavki pocetno.json sa arhivskim kopijama. Uporediti aktivne fajlove sa zavrsno.json. Sačuvati sve naknadne izmene odvojeno i rešiti razlike pre vraćanja.
2. Iz arhive vratiti 15 originala u www i 15 u android/app/src/main/assets/public po odgovarajućim relativnim putanjama. Kontrolne fajlove ne menjati.
3. Izdvojiti UREDJAJI-56.md, scripts/test-uredjaji-56.cjs, scripts/test-webview-56.cjs i scripts/usporenje-56.cjs u spoljnu rezervnu kopiju. Proveriti početne sume. Po potrebi sačuvati arhivu uredjaji-56 izvan projekta za potpuno vraćanje strukture. Prethodne arhive ostaviti.
