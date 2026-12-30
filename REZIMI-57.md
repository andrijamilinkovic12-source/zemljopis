# 57/65 — Okruženja, testovi i izdavanje

## Pravila pokretanja

Server proverava postavke u rezimi.js pre otvaranja baze, dnevnika i HTTP porta. Greška navodi ime neusklađene postavke bez njene vrednosti. Nazivi režima i logičke vrednosti su tačni, malim slovima.

- Za izdanje eksplicitno postaviti NODE_ENV=production. Bez NODE_ENV običan start ima produkcijska ograničenja. Nepoznata imena i neispravne logičke vrednosti zaustavljaju start.
- U izdanju izostaviti ili isključiti ZEMLJOPIS_TEST_MODE, ZEMLJOPIS_TEST_REKLAME, ZEMLJOPIS_TEST_RIZNICA, CHAT_TEST_UVEK_TRAZI_PRAVILA, GOOGLE_AUTH_DEV_MODE, KVIZ_TEST_BOT i DNEVNI_TEST_PONAVLJANJE. Ne zadavati KVARTALNI_TEST_CIKLUS, KVARTALNI_TEST_PROFIL_PREFIX, ZEMLJOPIS_TEST_DNEVNIK, TEST_SERVER_URL, ZEMLJOPIS_INTEGRACIJA ili lokalnu integraciju. Konflikt prekida pokretanje. Promena zahteva novi proces.
- Zadržati postojeći MONGO_URI, trajni privatni ZEMLJOPIS_DNEVNIK_PUTA i stvarni KVARTALNI_LIGA_KLJUC. Podrazumevani ključ je glavna. Poseban segment test između razdelnika tačka, crtica ili donja crta, na početku ili kraju imena blokiran je u izdanju. Nema automatske promene lige, premeštanja dnevnika ili migracije profila.
- Proveriti stvarne promenljive pre sledećeg zasebno odobrenog izdavanja. MONGO_URI je obavezan za server. Proveriti PORT i spremnost preko /readyz (204 za vezu sa bazom, inače 503). Render je u produkcijskoj listi porekla. Za dodatne domene postoji SOCKET_CORS_ORIGINS odnosno CORS_ORIGINS. Popisati samo potrebna porekla. Klijenti bez Origin zaglavlja zadržavaju postojeću proveru aplikacione sesije.
- Google postavke ostaju u GOOGLE_AUTH_SETUP.md, moderacija u CHAT_MODERATION_SETUP.md. Produkcijske potvrde oglasa zahtevaju ZEMLJOPIS_REKLAME_JAVNI_KLJUC i potpis za konkretan događaj. Ovaj zadatak ne aktivira oglase, pravne dokumente ni spoljne servise.

## Lokalni razvoj i QA

NODE_ENV=development koristi HTTP na 127.0.0.1 i isključivo namensku lokalnu bazu mongodb://127.0.0.1:27017/zemljopis_dev?directConnection=true. Ta baza mora biti odvojena od stvarnih podataka. Dnevnik ide u zaseban razvojni direktorijum. Koristiti lokalni web na istom poreklu kao backend. Drugi port zahteva odgovarajuće lokalno prosleđivanje. Klijent nema rezervni Render URL. file: ne otvara socket.

Atlas Bot, ponavljanje dnevnog izazova i ponovni pristanak u četu traže odgovarajuće zastavice. Razvojna Google zamena zahteva direktnu lokalnu vezu. Simulacija oglasa traži poseban izbor, a Riznica dodatno uključivanje i lokalni pregledač ili potvrđeni Android debug. qaLocal nema nativni debug status.

Glavna Android konfiguracija ostaje udaljeno HTTPS izdanje 1.0.16 (16). Debug i qaLocal imaju sopstvene konfiguracije bez server.url i koriste upakovani web. Za mrežni rad lokalnog WebView-a potreban je pouzdan TLS na https://localhost:3000 na uređaju sa prosleđivanjem Socket.IO HTTP zahteva i WebSocket nadogradnje na razvojni HTTP server na računaru. Lokalni TLS posrednik i HTTP server moraju koristiti različite portove na istom računaru. Samo prosleđivanje porta na običan HTTP nije dovoljno. Bez tog uslova nema veze i nema prelaska na produkciju. Ne isključivati proveru sertifikata. Nije instalirano niti pokrenuto prosleđivanje.

## Izolacija testova

Izolovani moduli koriste ZEMLJOPIS_TEST_MODE=true prilikom uvoza, uz NODE_ENV=test ili razvojne simulacije. Stariji lokalni moduli bez NODE_ENV mogu se uvesti izolovano. Direktni start servera u tom režimu je zabranjen. Testni dnevnik prihvata samo posebne privremene direktorijume testova oporavka. Za regresiju bez mreže koristiti node scripts/test-rezimi-57.cjs. Test koristi izolacija-55.cjs i zamene za bazu i procese.

Za šest integracija (cloud-sync, friends-persistence, global-chat, quarterly-level, room-notifications, token-room) potreban je zaseban proces sa NODE_ENV=test i ZEMLJOPIS_LOKALNA_INTEGRACIJA=true, bez MONGO_URI, TEST_SERVER_URL i globalnog režima uvoza. Potrebna je namenska lokalna MongoDB instanca bez stvarnih profila na 127.0.0.1:27017. Skripte ne učitavaju .env. Svaka generiše svoj naziv baze i direktorijum vezan za slučajni identifikator. Ponovna pokretanja unutar iste skripte koriste isti identifikator. Proces dobija ograničen skup promenljivih i potvrđuje lokalni port i vezu sa bazom preko IPC. Direktni pristup iz skripte proverava odredište pre obrade i čišćenja. Postojeće ciljano čišćenje može ostaviti prazne kolekcije i privremene fajlove. Nema brisanja cele baze. Opcija --produkcija dnevnog testa simulira pravila u memoriji.

## Povratak

Arhiva arhiva/rezimi-57/ čuva originale pod relativnim putanjama. pocetno.json i zavrsno.json sadrže SHA-256. Null u početnom manifestu označava novi fajl.

1. Zaustaviti rad na fajlovima. Pre vraćanja proveriti da svaki arhivirani original odgovara početnoj sumi. Uporediti radne fajlove sa završnim sumama. Sačuvati sve kasnije izmene zasebno i zaustaviti automatsko vraćanje ako postoji razlika.
2. Vratiti sve originalne fajlove na odgovarajuće putanje, zajedno sa Android kopijama. Nove fajlove sa početnom vrednošću null izdvojiti iz projekta tek nakon provere završne sume. Sačuvati arhivu.
3. Potvrditi početne sume i odsustvo dodatih fajlova. Nema vraćanja korisničke baze, profila, dnevnika, ključeva, verzije ili udaljenog izdanja. Vraćanje ranijih skripti uklanja zaštite od pristupa stvarnoj bazi.
