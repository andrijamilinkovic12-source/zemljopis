# 45/65 — Sedam tema i pozadine

Opcija B zadržava postojeće ilustracije, balans C, identifikatore i pravila kupovine. Promene su u prikazu. Putanje u tabeli su relativne prema `www/assets/`.

## 1. Aktivni standard

`www/asset-preloader.js` daje izvor postera, `www/theme-live-png.js` upravlja prikazom i kadriranjem, a `www/style.css` sadrži statični prikaz i proširenja. Meni i još devet ekrana koriste istu scenu.

| Tema i ID | Poster | Pikseli postera | Živa scena |
| --- | --- | --- | --- |
| Država · drzava | theme-live-v3/drzava-base-v5.png | 941 × 1672 | drzava-live-canvas.js i theme-live-v3/drzava-sprites/ |
| Grad · grad | grad-clay/poster.png | 659 × 1170 | grad-live-canvas.js |
| Planina · planina | planina-clay/poster.png | 659 × 1170 | planina-live-canvas.js |
| Reka · okean | reka-clay/poster.png | 941 × 1672 | reka-live-canvas.js i reka-lily-tracks.js |
| Biljka · biljka | theme-live-v2/biljka.png | 941 × 1672 | theme-live-v2/biljka-live.png (APNG) |
| Životinja · zivotinja | theme-live-v2/zivotinja.png | 1051 × 1497 | zivotinja-live-canvas.js i zivotinja-clay/layout.js |
| Predmet · predmet | theme-live-v2/predmet.png | 1051 × 1497 | predmet-live-canvas.js i predmet-clay/globe-png.js |

## 2–6. Ikone, zaštićene zone i kadar

2. Sedam ikona `riznica-tema-*-clay-3d.png` imaju okvir 256 × 256. Prema vidljivim granicama Životinja se uvećava 4,5%, Reka i Planina 2,5%, a Biljka se smanjuje 2%. Država, Grad i Predmet ostaju na 100%. Isti CSS važi u Postavkama i Riznici.
3. Krug koristi sopstvenu širinu za tipografiju i medaljone. Na kratkom položenom ekranu prečnik je najmanje 146 CSS px. Do 210 px unutrašnje širine poziv se prelama između reči. Provera meri pravougaonike teksta prema obodu i pregradi za oba pisma. Nazivi ostaju isti.
4. Životinja i Predmet koriste punu širinu u uspravnom prikazu, ostali do 3% dodatnog zuma. Za izuzetno visok ekran kadar raste koliko je potrebno za pokrivanje. Na širokim ekranima zamućena statična slika popunjava bokove.
5. U `theme-extensions/` četiri donje trake imaju 848 × 276 px, dve trake Biljke 811 × 227, a po dve za Životinju i Predmet 793 × 456. Preklop je 32 izvorna piksela, prelaz maske 30. Četiri neba ostaju CSS prelivi, uz promenu svetla Grada.
6. Tamniji preliv iza svetlih natpisa smanjuje uticaj najsvetlijih delova ilustracije. Medaljoni, raspored komandi, skrolovanje i statusni panel iz prethodnih zadataka ostaju u upotrebi.

## 7–9. Kretanje, prelazi i oporavak

7. Šest Canvas scena cilja do približno 30 iscrtavanja u sekundi. Grad zadržava ciklus od 300 s uz blaže pomeranje oblaka. Ptice Životinje pokreću se u različitim trenucima. Biljka koristi originalno vreme APNG-a. Kompas iz `clay-props.js` je detalj Države i Predmeta.
8. `data-tema` je izbor, a `data-scena` poslednji pripremljeni kadar. Prethodna podloga ostaje do dekodiranja postera i potrebnih traka. Zakasneli rezultati se odbacuju. Jedna živa pozadina radi u datom trenutku. Stari statični sloj nestaje za 180 ms. Smanjeno kretanje isključuje animaciju i prelaz.
9. Posle greške učitavanja sledi jedan ponovni pokušaj posle 900 ms. Ako animacija izostane ostaje poster. Država ima i APNG rezervu `theme-live-v3/drzava-live.png`. Ako nema osnovnog postera, Predmet može koristiti `predmet-soft-matte-bg-reka-clean-v2.png`. Krajnja rezerva je statičan preliv u boji teme. Reka preskače neispravne ili odsutne putanje lokvanja. `category-icons.js` za Postavke i Riznicu prelazi sa tematske slike na kategorijski PNG, potom SVG, pa skriva neispravnu ikonu uz očuvanje naziva.

## 10–12. Provera i granice

10. Glavna RGBA površina od 588 × 1045 zahteva oko 2,34 MiB po baferu, a 1051 × 1497 oko 6 MiB. To su računske veličine. U izolovanom Edge prikazu JS heap je bio oko 3 MiB po uzorku. Test beleži broj poziva drawImage tokom 500 ms. Broj zavisi od broja slojeva i opterećenja. APNG nema Canvas pozive. Ova merenja ne obuhvataju ukupni RAM, GPU, keš svih dekodiranih slika ni potrošnju uređaja.
11. Prikaz je Reka, ID teme `okean`, artikal `tema_okean`, kategorija `reka`. Usklađeni su `scripts/test-ui-42.cjs` i `UI-43.md`. UI43 proverava dozvoljene teme iz Postavki. Starije soft-matte pozadine i GSAP slojevi nisu primarni izvori navedenih scena. Izuzetak među starim slikama je navedena rezerva Predmeta. Raniji materijali u `background-concepts/legacy-assets/` ostaju odvojeni. Resursi nisu brisani ni menjani.
12. `scripts/test-grafika-45.cjs` izoluje grafičke module bez inicijalizacije igre. Dimenzije su 568 × 320, 640 × 360, 740 × 360, 915 × 412, 320 × 568, 393 × 852, 360 × 900 i 768 × 1024. Proverava oba pisma, deset WebP traka, aktivnu scenu, kašnjenja i kvarove. Dodatne provere su `test-live-teme.cjs`, `test-drzava-live-canvas.mjs`, `test-podesavanja-local.mjs`, UI41–43 i Grafika 44. Kopije koda i resursa porede se po SHA-256 u `android/app/src/main/assets/public/`. Nije rađen build ni provera na fizičkom uređaju.
