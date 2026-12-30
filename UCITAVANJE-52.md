# Zemljopis · 52/65 · Učitavanje slika, fontova i mapa

## Promene posle zadatka 51

1. Arhiva `arhiva/ucitavanje-52/` čuva zatečene fajlove, uključujući ranije lokalne izmene.
   `pocetno.json` je SHA-256 popis www, Android public, Android res, server.js i ekonomija.js.
   `originali.json` izdvaja 17 originala (server i osam fajlova u oba stabla).
2. U index.html ostaju visoki prioriteti pozadine prema orijentaciji i PNG logotipa.
   asset-preloader.js priprema ikonice menija posle učitavanja ili greške logotipa, najkasnije
   nakon 1200 ms čekanja. Dva radnika ograničavaju pripremu menija. Prijava ne čeka ovaj red.
3. asset-preloader.js i theme-live-png.js dele posao za isti URL postera. Po završetku
   se iz reda uklanja posao, ostaje izabrani poster. Neuspeh dozvoljava novi pokušaj.
4. Slojevi Države pokreću se za vidljivu scenu. Sačuvani su APNG Države i Biljke,
   rezerva Predmeta, WebP trake, smanjeno kretanje i zaštita od zastarelih rezultata.
5. Preload bira Poppins Latin 800 ili promenljivi Montserrat prema pismu uređaja.
   Pri nedostupnom skladištu podrazumevana je latinica. CSS i dalje bira dodatne
   znakove, obrubljene naslove i težine prema tekstu. Svih osam WOFF2 ostaje isto.
6. kvartalninivo.js započinje GeoJSON i MapLibre tokom uvoda u putovanje. Paralelni
   zahtevi dele posao. Vremensko ograničenje je 12 s za pojedinačno preuzimanje.
   Rezultat granica je dostupan još 5 s radi prelaska iz uvoda na ekran.
   MapLibre dobija objekat granica. Ponovni pokušaj je dostupan pritiskom na poruku.
   Na izlasku ostaje postojeće uklanjanje instance. Obrada JSON-a na glavnoj niti
   i prenos objekta u MapLibre zahtevaju merenje na slabijim uređajima.
7. dnevniizazov.js i zemljopis-kviz.js koriste istu verziju SVG karata. pikado.js
   proverava dekodiranje stvarne slike pre unosa. Posle greške predviđen je jedan
   ponovni pokušaj nakon 400 ms dok je kartica aktivna. Rokovi se ne produžavaju.
   Spora mreža i dalje može skratiti vreme raspoloživo za odgovaranje.
8. kes-resursa.js računa grupne verzije pri pokretanju servera. Tačno podudaranje
   putanje i parametra rev omogućava javni keš od godinu dana uz immutable za 8 fontova,
   18 SVG karata, MapLibre JS/CSS i granice sveta. Druga verzija tih fajlova dobija
   no-cache. Pravila za ostale slike, HTML i podatke igrača nisu menjana.

   Pri zameni resursa iz korena projekta proveriti vrednosti naredbom
   `node -e "console.table([...require('./kes-resursa').verzije('www')])"`.
   Uskladiti rev u index.html i style.css (fontovi), kvartalninivo.js (MapLibre i GeoJSON),
   dnevniizazov.js i zemljopis-kviz.js (SVG), povećati verzije zahvaćenih CSS/JS u HTML-u
   i uskladiti Android kopiju. Server, pomoćni modul i statičke fajlove isporučivati zajedno
   uz ponovno pokretanje servera. Ne zamenjivati sadržaj ispod aktivnog procesa.
9. Lokalno je prošlo 16 skripti iz scripts/ sa prefiksom test-. Edge provere bez
   spoljne mreže su grafika-44, grafika-45, live-teme, animacije-50 i ucitavanje-52 (.cjs).
   Nova provera obuhvata pravila keša, izbor oba pisma, deljeni poster, usporenu SVG
   kartu u oba režima, istek roka, kvar i ponovno traženje SVG-a, kvar GeoJSON-a i
   MapLibre skripte, oporavak i lokalno WebGL iscrtavanje stvarnih granica sa probnom rutom.
   Profil, prijatelji i animacija putnika su izolovani u toj probi. Ostale provere (.mjs)
   su drzava-live-canvas, animacije-48, efekti-49, zvuk-46, haptika-47, ekspedicije,
   kviz-pikado, kviz-put, ekonomija-local, podesavanja-local i pismo-34.
   Testovi ne mere ubrzanje, stvarni HTTP keš posrednika, RAM, niti ponašanje na telefonu.
   Nije bilo instalacije, Android builda, produkcije ili objave.
10. Svih 516 fajlova u www ima istu kontrolnu sumu kao odgovarajuća Android kopija.
    Android public dodatno ima dva postojeća Cordova fajla. Obe veličine su 140.344.516 B
    (7.409 B više po stablu zbog koda). Grafika, fontovi, karte, 39 Android res fajlova
    i ekonomija.js se podudaraju sa početnim SHA-256 vrednostima.

## Vraćanje

- Proveriti originali.json prema arhiviranim putanjama. Za svaki zapis dodati prefiks
  arhiva/ucitavanje-52/ ispred path i proveriti sha256. Pri neslaganju zaustaviti vraćanje.
- Uporediti aktivne fajlove sa završnim popisom zavrsno.json. Sačuvati sve naknadne izmene
  u posebnoj kopiji van isporuke. Ne prepisivati konflikte.
- Kopirati 17 originala na njihove izvorne relativne putanje. Vratiti server.js zajedno sa
  web i Android fajlovima. Tek zatim izdvojiti nove kes-resursa.js, scripts/test-ucitavanje-52.cjs
  i UCITAVANJE-52.md u rezervnu kopiju van projekta.
- Proveriti vrednosti iz pocetno.json. Sačuvati arhivu 52 i njene popise izvan projekta
  ako je potrebno potpuno vratiti strukturu. Arhiva 51 i ostale ranije izmene ostaju sačuvane.
