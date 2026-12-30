# Zemljopis · 51/65 · Izdvajanje resursa posle zadatka 50

## Obuhvat

Početno stanje je zatečeni sadržaj radnog direktorijuma, uključujući ranije izmene.
Putanje su relativne prema korenu projekta. Arhiva je u `arhiva/resursi-51/`.

| Stablo | Pre | Posle | Razlika |
|---|---:|---:|---:|
| www | 539 fajlova, 161.281.674 B | 516 fajlova, 140.337.107 B | 20.944.567 B |
| android/app/src/main/assets/public | 541 fajl, 161.281.674 B | 518 fajlova, 140.337.107 B | 20.944.567 B |

Po stablu je izdvojeno 19,97 MiB (12,99%). Obe kopije su sačuvane zasebno.
Brojke opisuju sadržaj direktorijuma. Arhiva i radni izvori zauzimaju prostor na disku.
Veličina paketa, mrežni prenos i memorija uređaja nisu mereni.

1. `pocetno.json` beleži veličine i SHA-256 oba stabla, četiri skripte i ekonomija.js.
2. `plan.json` navodi tačne putanje. Izdvojeno je 12 ranijih panela i ikona iz GRAFIKA-44.md.
3. Izdvojene su dve osnove Države pre v5 i dva stara prikaza kompasa.
4. Sačuvani su i velika izvorna zvezda i prazan tekstualni fajl. Ovih 18 stavki ima 9.064.817 B.
5. Pet radnih izvora (11.879.750 B) sada je u `background-concepts/izvori-51/assets/`.
   To su izvorni GeoJSON i četiri PNG osnove u theme-live-v2 za Državu, Grad, Reku i Planinu.
6. U scripts/ su prilagođeni build-world-boundaries.mjs i render-predmet-clay.py za GeoJSON.
   build-theme-live-frames.ps1 za četiri izdvojene teme koristi novi direktorijum, a za ostale www.
   build-drzava-v3-compass-dial.ps1 stare izvedene slike piše u izvori-51/assets/theme-live-v3.
   Aktivni world-boundaries.geojson ostaje u www/assets. Generatore pokretati iz korena projekta.
7. Zadržane su nejasne CSS reference na starije pozadine, slojeve i ikone, SVG za dnevni prikaz,
   rezervna slika Predmeta, APNG za Državu i Biljku, kategorijske zamene i sve licence.
   Istorijske veze do izdvojenih originala u starim dokumentima čitaju se uz prefiks arhiva/resursi-51/.
8. Netaknuti su dinamički izvori avatara, putnika, kolekcija, globusa i mapa, kao i Android res/.
   Svih 516 zajedničkih fajlova ima isti SHA-256. Android zadržava i prazne cordova.js i cordova_plugins.js.
9. Prošlo je 14 lokalnih provera u scripts/ sa prefiksom test-.
   Grafičke provere grafika-44, grafika-45, live-teme i animacije-50 (.cjs) koristile su izolovani Edge
   sa blokiranim spoljnim zahtevima. Grafika 44 uključuje table putnika. Ostale (.mjs) su
   drzava-live-canvas, animacije-48, efekti-49, zvuk-46, haptika-47, ekspedicije, kviz-pikado,
   kviz-put, ekonomija-local i podesavanja-local. Izlaz generatora granica presretnut u memoriji
   identičan je postojećem GeoJSON-u. Proverena je sintaksa Python i PowerShell izmena.
   Nije pokrenuto kompletno renderovanje, produkcija, Android build ili provera na uređaju.
10. `originali.json` sadrži 50 originala ispod arhivskog direktorijuma na izvornim relativnim putanjama.
    `zavrsno.json` popisuje završno stanje istog obuhvata kao početni popis i pet novih radnih izvora.
    Provereni su svi originali, radni izvori i nepromenjeni fajlovi, uključujući ekonomija.js.

## Potpuno vraćanje na stanje pre zadatka 51

1. Za svaki zapis iz originali.json proveriti SHA-256 arhivskog fajla (direktorijum arhive + path).
   Prekinuti vraćanje ako nedostaje original ili se kontrolna suma razlikuje.
2. Uporediti trenutne fajlove sa zavrsno.json. Sačuvati naknadne izmene i eventualne nove fajlove
   na odredištima u posebnoj kopiji van isporuke pre vraćanja. Ne prepisivati konflikte.
3. Iz arhive kopirati svih 46 resursa na njihove originalne putanje u oba stabla, uključujući prazan fajl.
   Sačuvati sadašnje četiri skripte odvojeno pa vratiti njihove arhivirane originale na putanje iz plana.
4. Uporediti svaki fajl iz pocetno.json po veličini i SHA-256. Proveriti brojeve fajlova prema tabeli.
   Za vraćanje samo ovog zadatka ne koristiti arhivu 50 niti resetovati repozitorijum.
5. Za potpuno vraćanje strukture izdvojiti background-concepts/izvori-51, ovaj dokument i arhivu 51
   u zasebnu rezervnu kopiju izvan projekta. Zadržati sve originale i eventualne naknadne radove.
