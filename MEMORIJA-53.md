# Zemljopis · 53/65 · Memorija, tajmeri i oslobađanje resursa

## Obuhvat i vlasnici

1. Arhiva `arhiva/memorija-53` čuva zatečene verzije pod izvornim relativnim putanjama.
   `pocetno.json` popisuje oba web stabla, Android res i Java paket, server, ekonomiju,
   sobe, povratak i modul keša. `originali.json` sadrži SHA-256 i dužine 31 originala
   aplikacije i dve dodatne testne skripte dopunjene u zajedničkom projektu tokom rada.
2. Rokovi igre pripadaju rundi, pokušaju i serveru. Vizuelni tajmeri pripadaju
   ekranu ili sesiji. Pauza grafike ne pomera ni jedan rok.

| Vlasnik | Pokretanje | Zaustavljanje ili ograničenje |
|---|---|---|
| Game | Početak runde, odbrojavanje, obaveštenje o vezi | zaustaviTajmereRunde čisti timeout, intervale i kadar. skloniPorukuVeze i zavrsiSesiju uklanjaju odbrojavanje i odloženo osvežavanje profila |
| SobaPrijateljaManager | init, interval 5 s | Jedna registracija. Skriven ili neaktivan prikaz gasi interval, povratak obnavlja jedan |
| KvizPoziv i PrijemPoziva | Lista 5 s nakon odgovora, prikaz roka na 250 ms | Promena prikaza ili zatvaranje uklanjaju osvežavanje i sat. Skrivena lista čeka događaj |
| KvizManager | Pitanje, uvod, pauza, potvrda puta | resetujStanje čisti i rezervu potvrde od 15 s. Serverski upis ostaje |
| DnevniIzazovManager | Odbrojavanje na 500 ms, rezime posle odgovora | Završetak zaustavlja interval. Promena profila otkazuje zakazani rezime i bonus |
| KvartalniNivoManager | Proslava na 800 ms, GeoJSON do 12 s i deljenje rezultata 5 s | Skriven prikaz čeka povratak pre rezervacije. Potvrda već prikazane proslave ostaje. Izlazak otkazuje nepotreban GeoJSON |
| Animacije | Pozadina, promena vidljivosti i Android signali | Povratak otkazuje odloženo oslobađanje. Posle 60 s neaktivnosti ili upozorenja o memoriji šalje signal za nevidljive resurse |
| Server | Čet, oporavak veze, kvartal, ekonomija | Provera neaktivnih ograničenja četa jednom u minutu. Rok obnove veze 120 s. Provere kvartala i ekonomije na 15 s sa zaštitom od preklapanja |

3. Za prijatelje i pozive sačuvane su provere dostupnosti i serverski rokovi.
4. Promena sesije uklanja privremene poslove, bez promena pravila dnevnog pokušaja,
   bodovanja, prava na povratak, isplate ili ponovnog slanja napretka.
5. `animacije.js` obaveštava potrošače. `theme-live-png.js` koristi postojeći release
   šest scena. Nevidljiva scena otpušta slike i smanjuje platna. Vidljiva scena ostaje.
6. `splash-logo-3d.js` otkazuje slušaoce i kadar, oslobađa geometriju, materijal, teksturu,
   renderer i bitmapu. Povratak stvara novu 3D scenu na novom platnu. Rezervni PNG ostaje.
7. `asset-preloader.js` otpušta neaktivni poster i evidenciju ikona. Tekuće pripreme
   postera i dalje dele posao. HTTP keš i verzije statičke grafike iz 52 ostaju.
8. `managers.js`, `kvartalninivo.js` i `sinhronizacija.js` otkazuju nepotreban zahtev
   i odbacuju zastarele odgovore. Uklanjanje mape zaustavlja putnika i prazni platno.
9. `server.js` uklanja zapise ograničenja četa tek po isteku celog minutnog prozora.
   Prekinuta veza ne drži Socket.IO objekat u evidenciji za nastavak. Nova prijava još
   može prekinuti staru aktivnu vezu. Oporavak ekonomije i rezervni ishodi nisu menjani.
   Periodične obrade prijava četa i kvartala imaju zaštitu od preklapanja.
10. `MainActivity.java` prosleđuje Android upozorenja o pritisku na memoriju. Običan
    UI_HIDDEN koristi postojeću pauzu. GoogleAuthPlugin otkazuje preostale zahteve
    pri uništenju dodatka, bez otkazivanja zbog samog prelaska na sistemski dijalog.

## 11. Lokalne provere

Prošlo je 27 različitih skripti u scripts/ sa prefiksom test-.

- Node (.mjs) — prekidi-local, sesije-local, chat-local, prijateljstva-local, sobe-local,
  kviz-pozivi, kviz-vreme, dnevni-local, profile-isolation, drzava-live-canvas,
  animacije-48, efekti-49, zvuk-46, haptika-47, ekspedicije, kviz-pikado, kviz-put,
  ekonomija-local, podesavanja-local i pismo-34.
- memorija-53.cjs — izolovane funkcije servera, sintetički zapisi i satovi, 40 otkazivanja
  i ponovnih zahteva za granice, 20 ciklusa poziva i vidljivosti.
- Edge (.cjs) sa blokiranim spoljnim zahtevima — resursi-53, ucitavanje-52, grafika-44,
  grafika-45, live-teme i animacije-50. Nova provera obuhvata četiri povratka logotipa i
  Canvas scene, simulirane signale, jedan interval prijatelja i 20 uklanjanja putnika.
- Prvi prolaz ekspedicija bio je bez clearTimeout u simulaciji. Zajednički projekat je
  dobio dopunu simuliranog sata i dopunu simulacije četa. Završni prolaz je uspeo.
  Prvo odstupanje položaja avatara na širini 350 px nije ponovljeno u tri uzastopne
  provere grafika-44. Uzrok ostaje nepotvrđen.
- Obe Java klase prošle su javac 21 uz lokalni Android SDK 36, postojeće klase projekta
  i lokalne biblioteke. Postoji upozorenje o zastarelom API-ju u MainActivity.
  Nisu provereni fizički uređaj, sistemska prijava, Android paket, RAM, GPU, višesatno
  opterećenje ili produkcija. Testovi potvrđuju životni ciklus, ne količinu oslobođenih bajtova.

## 12. Android kopija i vraćanje

Svih 516 fajlova iz www odgovara kopijama u android/app/src/main/assets/public po SHA-256.
Android ima još dva postojeća Cordova fajla. Oba stabla imaju 140.351.598 bajtova.
Sva 39 Android res fajla i ekonomija.js, povratak.js, sobe.js i kes-resursa.js su nepromenjeni.

1. Uporediti svaki zapis originali.json sa arhivskim fajlom ispod arhiva/memorija-53/
   prema path, bytes i sha256. Pri neslaganju ne nastavljati.
2. Proveriti aktivno stanje prema zavrsno.json. Pre vraćanja sačuvati naknadne izmene
   i konflikte u posebnoj kopiji van isporuke.
3. Vratiti 14 fajlova za svako web stablo posebno, dve Java klase i server.js kopiranjem
   originala na odgovarajuće putanje. Za potpuno vraćanje testnog okruženja postoje i
   zasebni originali scripts/test-ekspedicije.mjs i scripts/test-chat-local.mjs. Za povratak
   samo aplikacije ostaviti te dve paralelne testne dopune na mestu.
4. Izdvojiti nove scripts/test-memorija-53.cjs, scripts/test-resursi-53.cjs i MEMORIJA-53.md
   u spoljnu rezervnu kopiju. Lokalni privremeni izlaz javac naveden u zavrsno.json takođe
   se može izdvojiti van projekta. Ne dirati druge tmp fajlove.
5. Proveriti stanje prema pocetno.json, a dodatne testne originale prema originali.json.
   Sačuvati arhivu 53 sa popisima izvan projekta ako se obnavlja celokupna struktura.
   Arhive 51 i 52 ostaviti netaknute.
