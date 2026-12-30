# Google prijava i produkciona kontrolna lista · 60/65 i 10/70

## Pre izdavanja

1. Proveriti registraciju aplikacije, publiku, status objavljivanja i odobrena porekla u Google Cloud. Za Android uskladiti postojeći paket i SHA-1 odgovarajućeg sertifikata. Za Play proveriti sertifikat kojim Play potpisuje aplikaciju. Zasebno evidentirati razvojni i upload sertifikat.
2. Proveriti Web OAuth klijent i tačno HTTPS poreklo iz capacitor.config.json. Uskladiti dozvoljeno JavaScript poreklo, server, www/google-web.js i www/google-izbor.js. Promenu proveriti i za brisanje. Ne koristiti džoker za poreklo.
3. Za release se Web klijent čita iz lokalnog android/app/src/release/google-services.json (videti FIREBASE-9-70.md). Opcioni GOOGLE_WEB_CLIENT_ID iz Gradle svojstava ili okruženja mora se podudarati sa tom vrednošću. Gradle svojstvo ima prednost. Pokrenuti :app:generateReleaseBuildConfig i provere iz koraka 9, zatim node scripts/provera-firebase-9.cjs --release-id. Android poredi Web ID iz zahteva servera sa lokalnim i u Credential Manager prosleđuje samo lokalni ID. OAuth tajna ne pripada aplikaciji ni projektu.
4. Na serveru postaviti GOOGLE_CLIENT_ID za isti Web klijent. GOOGLE_CLIENT_IDS može sadržati listu dozvoljenih klijenata razdvojenu zarezima. Ako se zadaju oba polja, lista mora uključivati primarni klijent. Primarni ima prednost za web. Kada je zadata samo lista koristi se prvi. Ne mešati razvojne i produkcione klijente. Bez valjane konfiguracije server izdaje upozorenje bez vrednosti i odbija Google potvrdu. Gost ostaje dostupan. Pogrešan ali sintaksno ispravan klijent zahteva zasebnu proveru.
5. Za produkciju proveriti NODE_ENV=production, isključene simulacije i GOOGLE_AUTH_DEV_MODE. Zabranjene testne zastavice i dalje zaustavljaju pokretanje prema pravilima iz 57.
6. Za debug i qaLocal koriste se odvojeno GOOGLE_DEBUG_WEB_CLIENT_ID i GOOGLE_QA_WEB_CLIENT_ID. Nema preuzimanja release vrednosti. Poznata ista vrednost kao za release isključuje lokalni adapter. Razvojni server prihvata samo GOOGLE_LOCAL_CLIENT_IDS. Bez lokalnog TLS prosleđivanja nema lokalne Android veze. Videti REZIMI-57.md. Izolovane simulacije ignorišu stvarne OAuth klijente.
7. Pre primene zajedno pregledati verzije servera, Android dodatka i web sadržaja. Proveriti pristup gostu, povratak Google profila, promenu naloga, prekid pri spajanju, odbijanje saglasnosti, potvrdu brisanja i mrežne greške na odobrenom testnom okruženju. Proveriti usklađenost politike privatnosti, zahteva za brisanje i Play deklaracija. Ovim zadatkom dokumenti nisu aktivirani.

## Prijava i privatnost

Google se bira ručno. Na Androidu se koristi Credential Manager. U web igri i na samostalnoj stranici brisanja lokalni modul otvara privremeni prikaz tek posle izbora. Google Identity Services se učitava nakon provere roditeljskog prozora i porekla. Svaki pokušaj ima nov dokument i nonce. Odgovor prolazi proveru izvora, porekla, veze i pokušaja. Ugradnja same stranice brisanja ostaje zabranjena. Uslovi i politika dozvoljeni su samo na istom poreklu.

Odjava zatvara sesiju igre i uklanja lokalnu prijavu. Android traži čišćenje stanja izabranih kredencijala. Web nema automatski izbor i uklanja privremeni prikaz. Google nalog i globalna Google sesija ostaju. Za brisanje je potrebna sveža potvrda vlasništva. Ne beležiti tokene, korisničke identifikatore ili pristupne vrednosti.

Pri oporavku gosta klijent koristi jednokratnu registracionu potvrdu sa iste veze. Ponuda i konačni izbor korisnika ostaju odvojeni. U slučaju isteka ili neuspeha pokrenuti novu prijavu.

Za direktnu registraciju potreban je server sa događajem `registrujGoogleProfil` i klijent koji podržava izbor nadimka i avatara posle Google potvrde. Nonce traje dva minuta, a Android izbor naloga do 110 sekundi. Posle provere identiteta novog igrača server uklanja nonce i izdaje zasebnu jednokratnu potvrdu za registraciju na istoj vezi, sa rokom od pet minuta. Ispravka nadimka ne produžava rok. Za postojeći profil koriste se podaci igre. Klijent ne šalje izdvojeno ime ni adresu elektronske pošte. Google identifikator ostaje na serveru.

Lokalno pokrenuti `node scripts/provera-google-10.cjs` i `node -r ./scripts/izolacija-55.cjs scripts/test-google-local.mjs` sa i bez `--probni-uslovi`. Prva provera koristi privremeni par ključeva u memoriji i simuliran odgovor servisa javnih ključeva. Nijedna ne potvrđuje stvarnu Google prijavu na Play uređaju. Render konfiguracija i deploy su odvojeni drugi deo 10/70.

Razvojni način zahteva izričito uključivanje i okruženje `development` sa lokalnom vezom ili `test` sa izolovanim testnim režimom. U produkciji je obavezan verifikovan Google token. Prilikom ažuriranja treba uskladiti klijent i server.

Posle prekida tokom povezivanja ili spajanja, pri sledećoj Google prijavi klijent upoređuje poslednju lokalnu odluku sa poslednjom potvrdom na tom profilu. Ne ponavlja trajnu promenu automatski.


## Obnova sesije na Androidu · 13/70

Prvi deo je lokalna priprema. Stare instalacije i web zadržavaju ručnu Google prijavu. Posle ažuriranja potrebna je jedna potvrđena prijava na podržanoj instalaciji. Server ne može da napravi sesiju na osnovu nadimka, identifikatora profila ili ključa gosta.

Pre aktiviranja u drugom delu proveriti nezavisnu rezervnu kopiju i oporavak. Model `GoogleSesija` u `google-sesije.js` namerno ima isključene `autoCreate` i `autoIndex`. Pripremiti kolekciju `google_sesije` i proveriti indeks za `playerId` i TTL indeks za `istice` sa `expireAfterSeconds: 0`. Postojeći profili ne zahtevaju prepisivanje. Pri vraćanju baze iz kopije isključiti stare sesije iz oporavka da se opozvani pristupi ne vrate.

Obnova zahteva važeći dokaz za istu instalaciju i profil. Rok neaktivnosti je 30 dana, a krajnji rok 90 dana od prijave. Server proverava oba roka nezavisno od rada TTL indeksa. Novi dokaz se prvo upisuje na uređaj pa se njegova potvrda i zamena starog dokaza obavljaju jednom uslovnom izmenom baze. Ne beležiti sadržaj zahteva ili odgovora.

Lokalna provera je `node -r ./scripts/izolacija-55.cjs scripts/provera-google-sesije-13.mjs`. Pre zaključenja fizički proveriti zatvaranje i otvaranje aplikacije, gubitak mreže, odjavu i izolaciju dva profila. Ako telefon nema podržan WebView ili skladište, ostaje ručna prijava.

## Lokalne provere i vraćanje

U izolovanom procesu uz scripts/izolacija-55.cjs provereni su test-google-60.mjs, test-google-local.mjs sa podrazumevanim i simuliranim uslovima, test-spajanje-local.mjs, test-privatnost-local.mjs i test-platforma-59.cjs. GIS i odgovori su simulirani. test-cloud-sync.mjs zahteva zasebnu lokalnu integraciju i nije pokrenut. Nisu provereni stvarni Google odgovor, produkcija, Android kompilacija, potpis ili instalacija.

Arhiva arhiva/google-60/ sadrži originale na relativnim putanjama. pocetno.json i zavrsno.json čuvaju SHA-256 sume. Null označava novu datoteku. Pre vraćanja proveriti sve arhivirane originale prema početnom spisku i radne datoteke prema završnom. Ako ima odstupanja, zaustaviti vraćanje i sačuvati kasnije izmene zasebno. Vratiti sve originale zajedno sa Android kopijama, a nove datoteke izdvojiti iz radnog stabla tek nakon provere. Ponovo proveriti početne sume i odsustvo novih putanja. Arhivu zadržati. Povratak vraća prethodni protokol i konfiguraciju, bez promena baze, profila, paketa i spoljnih servisa.
