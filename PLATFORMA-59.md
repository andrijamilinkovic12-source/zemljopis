# 59/65 — Android i web konfiguracija

## Varijante i sadržaj

Verzija ostaje 1.0.16 (16). Identitet aplikacije, release URL, način potpisivanja i optimizacija ostaju isti. Gradle razlikuje debug sa otklanjanjem grešaka od optimizovanih release i qaLocal varijanti. QA zadržava razvojni potpis. Manifest isključuje nešifrovan saobraćaj i čuva postojeća pravila rezervnih kopija. Sve varijante zabranjuju mešoviti sadržaj. Samo debug dozvoljava WebView otklanjanje grešaka.

- Glavna konfiguracija je capacitor.config.json, a Android kopija je u android/app/src/main/assets/. Release i dalje pokreće udaljeni HTTPS klijent. Usklađenost lokalnih kopija ne govori koja je verzija na udaljenom serveru.
- Debug i qaLocal imaju sopstvene konfiguracije bez udaljenog URL-a i bez produkcijskog ekrana greške. Web igra koristi svoje poreklo. Lokalni Android socket zahteva lokalno TLS prosleđivanje opisano u REZIMI-57.md. Ne uključivati nešifrovan pristup zbog nedostupnog posrednika.
- Isti identitet varijanti čuva postojeću arhitekturu. Ne instalirati razvojnu varijantu preko korisničke instalacije. Paket sa različitim potpisom nije zamena za postojeće izdanje.
- www/ je izvor klijenta. Kopija u android/app/src/main/assets/public/ sadrži i dva generisana Cordova fajla. Pri budućoj sinhronizaciji naknadno proveriti oba lokalna preklapanja konfiguracije i zasebne release resurse.

## Neuspeh učitavanja

Capacitor obrađuje greške glavnog dokumenta kroz server.errorPath. Datoteka android/app/src/release/assets/public/veza-nedostupna.html pripada samo release varijanti. Sadrži oba pisma, ugrađeni stil i samo jednu neposrednu vezu za ponovni pokušaj. Ne pokreće lokalnu igru, ne kontaktira druge servise, nema tajmer, obrasce ili skripte i ne pristupa podacima profila. Na tom ekranu Android dugme Nazad prebacuje aplikaciju u pozadinu. Ostali ekrani zadržavaju postojeću navigaciju.

Posle promene produkcijskog porekla moraju se zajedno proveriti glavna konfiguracija, adresa ponovnog pokušaja i dozvoljena porekla na serveru. Greška u JS modulu posle uspešnog HTTP odgovora ili prekid Socket.IO veze nisu greške početnog učitavanja glavnog dokumenta.

## FileProvider

Pregledane su lokalne implementacije Capacitor BridgeWebChromeClient.createImageFile i AssetUtil.getTmpFile. Ostaju samo Pictures/ u spoljnim fajlovima aplikacije i capacitorassets/ u unutrašnjem i spoljašnjem kešu. Provider ostaje neizvezen. Nije dodata dozvola za skladište ili kameru. Pri budućoj promeni dodataka ponovo proveriti njihove konkretne potrebe.

## Isporuka i privatnost

server.js koristi web-isporuka.js uz postojeći kes-resursa.js. Ulaz je / ili /index.html. Nepoznate putanje vraćaju 404 bez keširanja. Statički direktorijumi ne preusmeravaju. /readyz i Socket.IO zadržavaju svoje uloge.

Sve HTML stranice imaju no-store. Uslovi i politika privatnosti na svojim tačnim putanjama dopuštaju okvir istog porekla preko X-Frame-Options i CSP frame-ancestors. Ostali odgovori zabranjuju ugrađivanje. U igri se za brisanje naloga prikazuje uputstvo, uključujući prelaz iz ugrađenog dokumenta. Samostalni brisanje.html ostaje namenjen direktnom otvaranju. Nema promene sadržaja, statusa nacrta, prihvatanja uslova ili serverskog postupka brisanja.

Za ostale resurse ostaje dosadašnja politika. Dugotrajni keš dozvoljen je za odabrane grupe sa odgovarajućom revizijom. Pri promeni fontova, mapa ili pikado resursa proveriti revizije u pozivajućim modulima. Obeležja verzije nisu zamena za poređenje sadržaja.

## Lokalne kontrole

- node scripts/test-platforma-59.cjs proverava Android konfiguracije, ograničenja putanja, lokalne reference HTML i CSS, sadržaj kopija, verzionisane resurse, rute i zaglavlja. Koristi izolacija-55.cjs, Express sa memorijskim tokom i simulirani DOM. Nema otvaranja porta, mrežne veze, čitanja privatne konfiguracije ili pokretanja igre.
- scripts/provera-paketa-59.ps1 je PowerShell 7 pregled postojećih APK i AAB u release i build/outputs. Čita sadržaj arhiva bez raspakivanja na disk. Poredi javne fajlove po SHA-256, odgovarajuću konfiguraciju i lokalni ekran. Dodatak -ZahtevajAktuelnoIzdanje prijavljuje grešku ako nema usklađenog kandidata pod očekivanim nazivom verzije. Varijanta se procenjuje iz standardnog imena. Pregled ne overava potpis, certifikat, nativni kod, objedinjeni manifest niti stvarni kanal objave.
- U trenutku pregleda svih 14 starih paketa odstupa od aktuelnog stanja. U oba AAB označena kao 1.0.16 nedostaje 13 aktuelnih web fajlova, 44 se razlikuju, a 30 ranijih je višak. Lokalni ekran greške proverava se odvojeno. Nije napravljen novi paket.
- Android testovi u src/test i src/androidTest zadržavaju postojeća imena fajlova radi kontinuiteta. Proveravaju BuildConfig, identitet aplikacije, pravila mreže i rezervnih kopija, provider, konfiguraciju varijante i upakovane resurse. Nisu kompajlirani niti izvršeni. Na zasebnoj testnoj instalaciji naknadno proveriti pokretanje bez veze, ponovni pokušaj, Nazad, rad dokumenata na oba pisma i stvarno prosleđivanje razvojne veze.

## Povratak

arhiva/platforma-59/pocetno.json sadrži početne SHA-256 sume originala i null za nove fajlove. zavrsno.json sadrži sume posle izmena. Proveriti početne sume arhiviranih fajlova i završne sume radnih kopija pre vraćanja. Ako postoje kasnije izmene, izdvojiti ih i prekinuti automatsko vraćanje. Vratiti sve originalne fajlove na iste relativne putanje zajedno sa Android kopijama, a nove fajlove izdvojiti tek nakon provere njihovih suma. Proveriti početno stanje. Sačuvati arhivu. Ovaj povratak ne menja profile, server u produkciji, instalacije, ranije pakete ili ključeve. Vraća prethodna ograničenja prikaza dokumenata i prethodni opseg FileProvider-a.
