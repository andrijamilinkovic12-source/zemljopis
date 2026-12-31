# 5/70 — čuvanje i proba oporavka

## Drugi deo — odvojena šifrovana kopija iz Atlasa

Oba formata (ZEM-SNAPSHOT-1 i ZEM-SNAPSHOT-2) prihvataju tačno dva skupa podataka. Osnovni ima 7 kolekcija i 24 indeksa. Prošireni ima 14 kolekcija i 56 indeksa, uključujući 7 podrazumevanih _id indeksa i 25 dodatnih indeksa privatnog četa. Proveravaju strukturu opcione kolekcije `google_sesije`, ali izostavljaju njene privremene pristupe. Pri oporavku na novom serveru pripremiti praznu kolekciju sesija sa indeksima iz `google-sesije.js`. Zahteva se nova prijava. Za svaki drugi nepoznat skup podataka snimanje se zaustavlja.

Pre pripreme privatnog četa proveriti vraćanje osnovne kopije. Ako priprema stane usred kreiranja, sačuvati proverenu kopiju od pre promene. Delimičan skup se odbija. Proveriti stanje pomoću `node scripts/pripremi-chat-28.cjs --proveri`. Ako samo nedostaju planirane kolekcije ili indeksi, u okviru odobrene pripreme ponoviti `node scripts/pripremi-chat-28.cjs --primeni` i proveru. Kod neslaganja opcija zaustaviti postupak i istražiti uzrok bez brisanja podataka. Zatim napraviti novu kopiju i potvrditi izolovano vraćanje sa 14 kolekcija, 56 indeksa i nula razlika.

Sintetička provera `node scripts/proba-oporavka-5.cjs --sinteticki-cet` koristi isti jednokratni lokalni proces opisan u nastavku, sa replica setom i isključenim TTL monitorom. Proverava oba skupa u oba formata uz Windows omotač ključa, prekid pripreme, izostavljanje sesija i odbijanje neispravnih indeksa. Pri stvarnom oporavku TTL rokovi ostaju izvorni. Pre vraćanja usluge ne prikazivati istekao sadržaj.

Ovaj postupak koristi format ZEM-SNAPSHOT-1 unutar ZEM-BSON-1. Sadrži sirove BSON dokumente u Base64, definicije indeksa i vreme preseka. Komprimovan je pre šifrovanja. Čitanje svih kolekcija koristi jednu snapshot sesiju. Skripta poredi i metapodatke pre i posle čitanja, a odbija nepoznate opcije kolekcija i odstupanja od plana indeksa. Obuhvata bazu igre, bez Atlas naloga, konfiguracije servisa, klijentskih redova i lokalnih dnevnika. Ograničenje je 64 MiB nekomprimovanog JSON sadržaja. Ovaj format se otvara skriptom oporavak-5.cjs, ne direktno alatom mongorestore.

Za svaku odobrenu novu kopiju pokrenuti `node scripts/atlas-5.cjs --snimak`. Izlaz sadrži oznaku kopije, vreme, broj dokumenata i kontrolnu sumu. Oznaka je ime fajla bez nastavka. Sačuvati proverenu sumu nezavisno. Ništa iz sledećih foldera ne stavljati u Git, javni direktorijum ili poruke.

| Lokacija | Namena |
|---|---|
| `%LOCALAPPDATA%\Zemljopis\Kopije\<id>.zmbak` | Šifrovana kopija |
| `%LOCALAPPDATA%\Zemljopis\WindowsKljucevi\<id>.zmkey` | Omotač ključa za postojeći Windows profil |
| `%USERPROFILE%\Zemljopis-Oporavak\<id>.lozinka.zmkey` | Prenosivi omotač ključa za oporavak lozinkom |

U PowerShell 7 na Windowsu postaviti `$env:ZEM_PWSH7=(Get-Process -Id $PID).Path` u tekućoj sesiji. Za početno postavljanje lozinke koristiti `node scripts/oporavak-5.cjs --nova-lozinka <id>` samo jednom, dok je dostupan originalni Windows profil. Lokalni prozor zahteva dva ista unosa. Omotač je zaštićen pomoću PBKDF2-HMAC-SHA256 sa milion iteracija, slučajnom soli od 32 bajta i AES-256-GCM. Lozinka se ne navodi u komandama.

Za oporavak na drugom računaru potrebni su kopija i odgovarajući prenosivi omotač na gore navedenim putanjama, lozinka, kod projekta sa zavisnostima i provereni mongod.exe iz prvog dela. Pokrenuti `node scripts/oporavak-5.cjs --prenos <id>`. Ova grana ne koristi DPAPI, .env, Atlas ni stari Windows profil. Za proveru na izvornom računaru bez lozinke postoji zasebna opcija `--windows`. Čuvati lozinku nezavisno, a kopiju i omotač na odvojenim zaštićenim medijima. Gubitak računara nije pokriven dok su fajlovi samo na njemu.

Obe provere privremeno vraćaju podatke isključivo u sopstveni lokalni mongod sa autentifikacijom, slučajnim pristupom, privatnim folderom i isključenim TTL čišćenjem. Proveravaju PID, port i putanju, sirove BSON bajtove, indekse i integritet prema istom trenutku. Privremeni direktorijum sadrži dešifrovane podatke tokom probe. Koristiti zaštićen računar i proveriti da posle prekida nema zaostalih direktorijuma izolacija-*. Postupak ne menja aktivnu bazu i ne služi za prebacivanje klijenata na starije stanje.

## Prvi deo — sintetička proba

Prvi deo radi samo sa izmišljenim podacima. Nema zadatka u Windows rasporedu, pristupa Atlasu, režima za stvarne profile ni funkcije za prepisivanje postojeće baze.

## Lokalna provera

1. Iz korena projekta pokrenuti `node --test scripts/test-kopija-5.cjs scripts/test-integritet-4.cjs`.
2. Za ponovno probno vraćanje na Windowsu pokrenuti `node scripts/proba-oporavka-5.cjs --sinteticki`. Skripta odbija okruženje sa MONGO_URI, TEST_SERVER_URL ili NODE_OPTIONS. Izvor i odredište su nove, odvojene testne baze na istom privremenom procesu, vezanom isključivo za 127.0.0.1. Ne koristiti na deljenom računaru sa nepoverljivim lokalnim korisnicima. Lokalna instanca nema autentifikaciju.
3. Alati su prenosivi, bez servisa i izmene PATH. Nalaze se u `%LOCALAPPDATA%\Zemljopis\Oporavak5\bin`. Za ponovnu pripremu koristiti zvanične Windows x86_64 pakete MongoDB Community 8.0.40 i Database Tools 100.20.1. Proveriti SHA-256 ZIP arhiva prema MongoDB manifestima. Skripta dodatno proverava sažetke tri izvršna fajla.
4. Pre izvoza i vraćanja proveravaju se PID, port i putanja instance. Tok arhive ostaje u memoriji, uz ograničenje od 32 MiB u ovoj probi. Izvoz radi bez konkurentnih upisa. Probna kopija se prvo proverava, zatim dešifruje i vraća bez opcije za brisanje baze. Porede se sirovi BSON, sve kolekcije, svojstva indeksa i stanje izvora. Proveravaju se i filteri već obračunatih nagrada, prijateljstva, anonimizovan plasman i oznaka zaštite brisanja.
5. Po završetku uklanja se samo novonapravljeni privremeni testni direktorijum sa sintetičkim podacima, probnim ključem i kopijom. Alati ostaju. Ako se proces prinudno prekine, proveriti da li je ostao probni direktorijum ili lokalna instanca.

## Granice zaštite i drugi deo

- Format ZEM-BSON-1 koristi AES-256-GCM, poseban slučajan ključ po arhivi i Windows DPAPI CurrentUser za zasebni omotač ključa. Sam omotač nije dovoljna zaštita od gubitka računara ili Windows naloga. Pre stvarne kopije obezbediti nezavisan način oporavka ključa i proveriti ga izvan tog Windows profila. Ne čuvati ključeve i kopije zajedno, u projektu, na Render disku ili u javnom direktorijumu.
- Rotacija je samo proračun. Zadržati poslednjih sedam zastupljenih UTC dana, četiri nedelje od ponedeljka i tri meseca. Sačuvati i sve neproverene kopije i kopije pre migracije do potvrde uspeha i još 30 dana. Nema automatskog uklanjanja.
- Za stvarne profile posebno odobriti dosledan izvoz svih kolekcija bez konkurentnih promena, šifrovano odvojeno skladište i izolovani cilj sa kontrolom pristupa. Ne koristiti sintetičku instancu za privatne podatke. Uključiti proveru praznih kolekcija, TTL, indeksa, revizija, neobrađenih događaja, povraćaja i ponovljenih nagrada.
- Pre povratka u rad uskladiti sve promene posle kopije, posebno brisanja naloga i anonimizaciju, sa nezavisnom evidencijom. Bez potvrde ne puštati staru kopiju klijentima. Proveriti serverske dnevnike i lokalne redove. Atlas kopija ne sadrži nepotvrđene promene sa uređaja ili Render diska.
- Tek nakon potvrđene probe stvarne kopije ponoviti simulacije 3/70 i 4/70 i posebno odobriti migracije. Uspeh ove probe ne potvrđuje oporavak stvarnih podataka.
