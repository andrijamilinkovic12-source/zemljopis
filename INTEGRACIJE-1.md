# Završna faza · integracije servera i baze · deo 1

**1.0.16 (16) · priprema završena · svih šest integracija neizvršeno.** Ovaj presek nema potvrdu rada sa stvarnom bazom. Zadatak 62 ostaje otvoren. Interni Play kanal, zatvoreni test i produkcija ostaju blokirani.

## B1–B5 · Izolacija

1. arhiva/integracije-1/pocetno.json beleži 1.310 kontrolisanih putanja pre izmene, prethodnu završnu sumu iz 65, pet novih putanja i 11 arhiviranih fajlova u scripts/ unutar ove arhive. Izmenjeno je samo šest postojećih integracionih skripti. Arhive 57–65 ostaju izvor istorijskih dokaza.
2. Pokretač prihvata samo svih šest članova iz scripts/skup-61.json utvrđenim redom. Podrazumevani prikaz nema pristup serveru ili bazi. Za kasniji deo sa stvarnim izvršavanjem predviđen je isključivo namenski, privremen, lokalno izdvojen jednočlani replica set. Izbor imena zemljopis_local_test je nova zaštita ovog testnog okruženja. Zadržan je 127.0.0.1 na portu 27017 sa directConnection iz rezimi.js. Pre bilo kakvog upisa proveravaju se tačan naziv jedinstvene baze, port, host, primarni član, sesije, topologija i odsustvo drugih korisničkih baza. Potrebni su potpuni uvid u spisak baza i mogućnost lokalne transakcije sa snapshot čitanjem i majority potvrdom. Ne koristiti Atlas, postojeću ličnu ili deljenu instancu. Naziv skupa sam ne dokazuje poreklo instance. Posebno potvrditi izolaciju procesa, mreže i skladišta pre drugog dela.
3. scripts/integracije-pomoc.mjs generiše sintetičke goste sa nezavisnim pristupom i oznakom uređaja. Ponovna prijava koristi sačuvan pristup, a izmena imena aktivan profil. Cloud scenario zadržava zasebnu sintetičku pripremu gosta. Google u njemu koristi samo lokalnu razvojnu zamenu.
4. Integracioni proces koristi scripts/izolacija-57.cjs, IPC potvrdu servera posle povezivanja, WebSocket klijent učitan u memoriju i gašenje uz čekanje izlaska procesa. Svaki scenario ima sopstvenu bazu kroz restarte servera. Ulazno okruženje je ograničeno na dozvoljene promenljive, bez čitanja .env. Pokretač zaustavlja niz na prvoj grešci. Posle 180 sekundi zahteva prekid, a taj ishod ne može proći. Prisilni prekid sistema može ostaviti proces ili podatke. Proveriti stanje ručno pre ponavljanja.
5. Pre kreiranja baze mora se dokazati da ona ne postoji. Pre testa sledi upis zasebne oznake vlasništva i probna transakcija sa ponovnim čitanjem. Posle zaustavljanja servera uklanja se samo baza tog izvršavanja uz novu proveru cilja, topologije i oznake. Proverava se da je nestala. Ne uklanjati nepoznate baze. Dnevnik se kreira u novom direktorijumu. Nepoznata imena i veze sprečavaju čišćenje. Pad pripreme ili čišćenja, nepotvrđeno vlasništvo i ostaci zahtevaju pregled u testnom okruženju. Završna oznaka uspeha sledi tek nakon čišćenja.

## B6–B10 · Očekivanja za stvarni drugi deo

| Skripta u scripts/ | Šta mora da potvrdi |
|---|---|
| test-cloud-sync.mjs | Revizija i konflikt, serverski saldo, promena imena, jednokratni pristup, spajanje, stvarni napredak trofeja, trajni identitet posle restarta i odbijen pristup spojenom gostu |
| test-friends-persistence.mjs | Jedan zahtev i pri ponavljanju, povratak zahteva posle restarta, obostrano jedinstveno prijateljstvo, izmenjeno ime posle novog pokretanja |
| test-global-chat.mjs | Prihvatanje pravila, maskiranje, limiti, original prijave, jedinstvenost, automatsko utišavanje, moderatorske mere i evidencija posle restarta |
| test-quarterly-level.mjs | Tri odvojene veze, kontrolisani prethodni kvartal dok je server zaustavljen, reset po profilu, nule van liste, istorija, medalje, odbijanje proizvoljnog i nenaplaćenog događaja, legitimna potvrđena solo runda i jedan trajan upis. Zasebna baza ima tačno tri gosta, bez starog filtera po ključu |
| test-token-room.mjs | Javna soba, potvrđen završetak, istek probne rezervacije pomeranjem njenog roka samo u sintetičkoj bazi, povrat, ponovljena rezervacija i potvrda, kviz, trajni saldo posle restarta |
| test-room-notifications.mjs | Pozivi i otkazivanja, javno čekanje, isti meč pri povratku, odlazak u pozadinu, istek drugog prekida, jedna automatska pobeda i naplata po učesniku |

## B11 · Postupak i granice

Bezbedne komande iz korena za prvi deo su `node scripts/provera-integracija.mjs` i `python -B -I scripts/presek-integracija.py`. Prva koristi samo sintetičke objekte u memoriji i čitanje izvora. Druga poredi sume i popis sa 65 i proverava da su izmene ograničene na šest skripti. `node scripts/integracije.mjs` bez parametara ispisuje šest NEIZVRSENO i vraća 2. Nepoznata opcija vraća 1.

Za drugi deo, nakon zasebne odluke i potvrde namenske instance, jedini predviđeni ulaz je scripts/integracije.mjs sa opcijom --izolovano. Uslovi su NODE_ENV=test, ZEMLJOPIS_LOKALNA_INTEGRACIJA=true i ZEMLJOPIS_NAMENSKI_RS=zemljopis_local_test. Spoljni URI, adresa testnog servera, druge testne postavke i prilagođeno učitavanje Node modula ne pripadaju tom procesu. Pokretač ne instalira i ne podiže MongoDB. Pokreće lokalni server tek u stvarnom režimu po uspešnoj pripremi. Za uspeh su potrebni kod 0 i jedinstvena završna oznaka svakog od šest procesa. Zasebno sačuvati anonimizovan izveštaj novog izvršavanja i dokaz čišćenja. Proveriti raspoloživost portova, dovoljno vremena do dnevnog reseta i ponašanje pri prekidu.

**Rezultat prvog dela.** Proverena sintaksa devet JS fajlova i zaštite pomoću memorijskih zamena. U stvarnom okruženju nisu provereni server, baza, transakcije, vremenski rokovi, restart, čišćenje ili rezultati partija. Testovi uređaja i 91 ranije lokalno izvršavanje nisu ponavljani u ovoj pripremi. Stari scripts/spremnost-65.py sada treba da zaustavi proveru zbog šest novih suma. Ne menjati njegovu ugrađenu sumu. Presek prvog dela potvrđuje integritet pripreme i ne izdaje dozvolu distribucije.

**Vraćanje.** Proveriti završni presek i arhivirane sume. Ako postoje naknadne izmene, zaustaviti vraćanje i zasebno ih sačuvati. Vratiti samo šest originalnih skripti iz arhiva/integracije-1/scripts/ i izdvojiti pet novih putanja van radnog stabla. Zadržati arhivu. Uporediti sa početnim sumama i originalnom kontrolom 65. Nema vraćanja baze, profila ili verzije.
