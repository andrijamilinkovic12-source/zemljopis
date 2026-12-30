# 49/65 — Pobede, nagrade i putnici

## 49.1–49.3 Ishodi

U `www/managers.js` čestice Solo treninga traže 42/42. Dnevni rezime za 7/7 i pobeda
u kvizu koriste opremljeni efekat preko istog prikaza ishoda. Važi i za savršen
dnevni trening i dobijeni trening kviza, prema postojećem zvučnom ishodu. Time se
ne dodeljuje nagrada. Nerešeno i poraz u kvizu ostaju bez čestica.

U Multiplayer režimu efekti pripadaju prvoplasiranima sa pozitivnim rezultatom.
Pri deobi mesta isti efekat ulazi samo jednom u zajedničko platno. Postojećih pet
efekata i izbor bez efekta ostaju u Riznici. Evidencija poslednjih 512 vizuelnih
događaja odvojena je po vrsti i identifikatoru i briše se pri resetovanju sesije.
Trajanje pobedničke runde ostaje 4600 + 480 ms. Sat partije ne čeka čestice.

## 49.4–49.5 Potvrde

Potvrđeni trofeji, kupovine, dopune i dnevni bonusi koriste postojeće kratke
CSS animacije. Ponovljeni bonus meča prikazuje status bez animacije novog dobitka.
Ponovljeni kraj kviza ne briše primljene kartice. Nagrade, iznosi, zvuk i jačine
haptike ostaju u postojećim modulima. Nema izmene balansa C.

## 49.6–49.8 Antarktik i pauze

U `server.js` događaj `potvrdiProslavuPuta` proverava profil, tekući ciklus i trofej.
Faza `rezervisi` čuva zahtev 30 s. Isti zahtev može da ponovi rezervaciju pri
izgubljenom odgovoru. Drugi zahtev čeka istek ili potvrdu. Posle aktiviranja
prikaza i sledećeg kadra klijent šalje `prikazano`. Samo vlasnik rezervacije može
da upiše ciklus u `proslavePuta`. Ni jedna faza ne menja saldo, trofeje ili korake.
Pri ponovnom povezivanju server prijavljuje nepotvrđen trofej tekućeg ciklusa.
Stari klijenti mogu poslati jednokratnu potvrdu bez faze ako nema aktivne rezervacije.
Za dvofazni postupak potrebne su obe nove verzije, prvo server pa klijent.

Prikaz blokira dodire i povratak. Pauza zaustavlja sneg i odbrojavanje 5200 + 500 ms.
Prekid uklanja platno, tajmere, osluškivače i blokadu. Ako proces nestane između
prvog vidljivog kadra i upisa potvrde, proslava se može ponoviti posle isteka
rezervacije. Dodela nagrade je odvojena od ovog postupka.

## 49.9–49.11 Putnici i opterećenje

`www/putnici.js` pamti korake po ciklusu, aktivnoj ili arhivskoj mapi i etapi tokom
sesije. Ista pozicija miruje. Novi napredak prikazuje poslednje tri deonice,
a dugme za ponavljanje kreće od početka etape. Promena avatara ne dodaje korake.
Ako slika ili platno nisu dostupni, rezervna figura stoji na odredištu.
Smanjeni pokret zaustavlja hod i skriva čestice. Čestice preskaču suvišne kadrove
na ekranima visoke frekvencije. Iscrtavanje prati zajedničku pauzu iz zadatka 48.

## 49.12 Provere

`node scripts/test-efekti-49.mjs` koristi virtuelni sat, zamene za DOM, grafiku i
skladište i izdvojeni serverski rukovalac. Proverava pet efekata, kombinovanje,
ishode, bonuse, ponavljanje, pauze, rezervnu figuru, istek rezervacije i prekide.
Regresione provere pokrivaju ishode, ekspedicije, ekonomiju, sesije i zadatke 46–48.
Proverene su sintaksa i Android kopije. Stvarni mobilni uređaj, performanse,
izgled, fizički izlazi i konkurentni upisi u stvarnu bazu nisu provereni.
