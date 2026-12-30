# 50/65 — Arhiviranje starih GSAP i Three.js scena

## Šta ostaje u igri

Ulaz je `www/index.html`. U njemu je promenjena samo verzija CSS-a sa 195 na 196.
Aktivne skripte i grafika su binarno iste kao pre arhiviranja.

| Namena | Putanja i uslov |
|---|---|
| Sedam tema | `www/theme-live-png.js`, šest modula `*-live-canvas.js`, APNG za Biljku i rezerva za Državu |
| Životinja | `www/zivotinja-live-canvas.js`, `www/assets/zivotinja-clay/layout.js` i poster `assets/theme-live-v2/zivotinja.png` |
| Globus Predmeta | `www/predmet-live-canvas.js` po potrebi učitava `assets/predmet-clay/globe-png.js` |
| Početak | `www/splash-live.js`, `www/clay-props.js`, `www/splash-logo-3d.js` i lokalni `vendor/three.module.js`. Bez WebGL-a ostaje PNG |
| Putnici, mapa i pobede | `www/putnici.js`, 24 PNG table, `www/kvartalninivo.js`, MapLibre GL i `www/efekti-pobede.js` |
| Razvojni alati | `scripts/putnici-3d.mjs` i `scripts/render-putnici.cjs` koriste lokalni Three.js. Licence su zadržane |

## Arhiva

`arhiva/animacije-50/` je izvan web sadržaja i Android aplikacije. Ispod nje su
sačuvane originalne relativne putanje za `www/` i `android/app/src/main/assets/public/`.
Iz obe kopije premešteni su sledeći fajlovi.

- `animal-eyes-gsap.js`, `drzava-flags-gsap.js`, `fox-tail-gsap.js`, `owl-wings-gsap.js`
- `clay-theme-3d.js` i `vendor/gsap.min.js`
- `assets/zivotinja-owl-gsap/zivotinja-bg-fox-tail-owl-wings-isolated-v3.png`

Ulazni HTML i aktivne skripte ne pozivaju stare module. Stara PNG deklaracija
bila je prepisana aktuelnim posterom. Pomoćna skripta u `tmp` izvozi tu sliku.
Prazni direktorijumi zastava ostaju zbog putanja u `scripts/build-drzava-clean-background.py`.
Uklonjena su 324 reda starih selektora, komentara i pripadajućih razmaka.
U korenu projekta izmenjeni su samo GSAP unosi u deklaracijama zavisnosti.
Instalirani paketi u `node_modules` nisu dirani.

## Vraćanje izvorne verzije

1. U arhivi proveriti SHA-256 za svih 20 originala prema `originali.json`.
   Za dva korenska JSON fajla arhivski naziv ima dodatak `.original`.
2. Pre vraćanja uporediti trenutne fajlove sa `zavrsno.json`. Ako su kasnije
   menjani, sačuvati izmene i ručno spojiti razlike umesto prepisivanja.
3. Kopirati arhivirane fajlove iz oba stabla na iste relativne putanje od korena
   projekta, uključujući izvorni `style.css` i `index.html` u obe kopije.
4. Kopirati `package.json.original` i `package-lock.json.original` u koren kao
   `package.json` i `package-lock.json`. Ponovo proveriti SHA-256 prema `originali.json`.
   Vraćanje čuva arhivu i vraća stanje pre zadatka 50. Stari moduli ni tada nisu
   bili uključeni u HTML.

## Provere i merenje

Oba stabla su sa 163.943.631 smanjena na 161.281.674 bajta. Razlika je
2.661.957 bajtova po stablu. Veličina APK/AAB paketa nije merena.
Web sadržaj ima 539 fajlova, Android 541. Svih 539 zajedničkih fajlova ima
identičan SHA-256. Dodatni prazni `cordova.js` i `cordova_plugins.js` postoje
odranije. `pocetno.json` sadrži zbirne otiske netaknutih fajlova, redom za web
i Android, bez sedam arhiviranih fajlova, HTML-a i CSS-a u svakom stablu.
`zavrsno.json` čuva i brojeve uklonjenih redova izvornog CSS-a.

Lokalno su prošli `scripts/test-grafika-45.cjs`, `test-zvuk-46.mjs`,
`test-haptika-47.mjs`, `test-animacije-48.mjs`, `test-efekti-49.mjs` i
`test-animacije-50.cjs` iz istog direktorijuma. Poslednji test učitava samo
početnu grafiku u izolovanom Edge prikazu bez mreže i proverava i PNG rezervu.
Nisu provereni fizički uređaj i instalacioni paket.
