# 36/65 · Novosti i pravila igre

Oba teksta ostaju u postojećem prozoru iz podešavanja. U `www/podesavanja.js` funkcija `prikaziObavestenja` prikazuje sadržaj igre bez ručno upisane verzije, tvrdnji o objavi ili datuma budućih proširenja. Dugme i naslov glase „Novosti“.

Funkcija `prikaziPravila` koristi nazive iz `www/termini.js`. Obuhvata Zemljopis, bodovanje u meču, Zemljopis kviz, prijateljstva i pozive, rangiranje i fer igru, Dnevni izazov, tokene i nagrade i Put oko sveta.

## Šta proveriti pri promeni pravila

| Tema | Izvor za proveru |
| --- | --- |
| Početno slovo, prihvaćene varijante i greške | `www/bazapodataka.js`, funkcije `pronadjiOdgovor` i `jednaGreska` |
| Mečevi i dueli | `sobe.js`, `kviz-pozivi.js`, `prijateljstva.js`, `povratak.js` |
| Broj zadataka, vreme, poeni i bonusi | `server.js`, `KVIZ_RUNDE`, `proceniKvizOdgovor`, `dodeliKvizBonusBrzine` i `obracunajServerskePoeneRunde` |
| Dnevne nagrade i niz | `server.js`, `bonusZaDnevniNiz` i obračun pri završetku izazova |
| Tokeni, dukati i koraci | `ekonomija.js`, `server.js`, `www/tokeni.js` i `www/ekspedicije.js` |

Iznosi i trajanja u pravilima su opisni. Njihova izmena ne podešava igru. Trening protiv Atlas Bota prikazuje se samo kada je uključen u klijentu. Pri promeni pisma primeri slova zadržavaju izvorni zapis da bi se videla razlika između DJ i Đ, odnosno DZ i DŽ.

## Kontrola

`scripts/test-pravila-36.mjs` proverava oba pisma na sintetičkim tekstualnim čvorovima, oba stanja treninga, naslove, ključne vrednosti, primere niza i slaganje svih sedam rundi sa serverskim podacima. Provera ne meri prelom teksta na uređaju. Android kopije su `android/app/src/main/assets/public/podesavanja.js` i `android/app/src/main/assets/public/index.html`.
