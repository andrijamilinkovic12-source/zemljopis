# 58/65 — Nagrade za dobrovoljne reklame

## Pravila balansa C

| Mesto | Cilj potvrde | Isplata |
|---|---|---|
| token | datum na serveru u trenutku početka | +1 do 5, najviše tri dopune dnevno po vremenu Beograda. Po promeni dana nema nove uplate za prethodni dan. |
| dnevni | datum rezultata | Jednom ×2 dukati sa nizom, bez udvostručavanja koraka ili nagrada Puta. Trening je isključen. |
| mec2 | partija | Ukupno ×2 koraka iz meča |
| mec3 | partija | Ukupno ×3 koraka iz meča |

Za završetak svih šest rundi javnog ili prijateljskog meča sa bar jednim tačnim pojmom bira se najviše jedan bonus. Završetak bez bonusa ostaje dostupan. Server potvrđuje osnovicu i prethodne upise rundi. Bonus posle zatvaranja kvartala ulazi samo u ukupni napredak. Ne menja poene, pobedu ili ishod meča. Sačuvane oznake mec5 i mec10 ponovo se šalju sa svojim izvornim potpisanim vrstama. Postojeće prevođenje na ×2 i ×3 za novu isplatu ostaje na serveru.

## Ugovor web i Android adaptera

U ovom zadatku nema SDK-a, dobavljača, registracije stvarnog adaptera ili aktivacije. Stvarni Android most i web adapter u budućnosti koriste isti ulaz TokeniManager.postaviAdapterReklama. Za uklanjanje adaptera prosleđuje se null. Sinhrona privatnostSpremna() mora vratiti true. Prihvatanje pravila igre i uslova nije saglasnost za oglase. Ako postoji dostupna(vrsta), očekuje se sinhrono true. Greška ili nedostupnost sprečavaju novi prikaz. Opciona otvoriPrivatnost() pripada postavkama privatnosti. Posle promene dostupnosti adapter poziva osveziOglase().

Sva četiri mesta zahtevaju prikaziRewarded({ playerId, vrsta, cilj }). Promise mora potvrditi nagradaDodeljena === true i dostaviti potvrda sa jedinstvenim id i potpisom. Običan interstitial, zatvaranje prozora, uspešno učitavanje ili samo lokalna oznaka uspeha nisu dovoljni. Adapter mora za ponovljenu isporuku iste nagrade sačuvati isti identifikator. Klijent prihvata samo podatke potrebne za upis. Server u ekonomija.js proverava potpis nad JSON nizom [id, playerId, vrsta, cilj]. Postojeća serverska ograničenja, vezivanje za izvorni profil i sprečavanje ponovne isplate ostaju merodavni.

Pre bilo kakve aktivacije potrebni su poseban pregled privatnosti i pravila izabrane mreže, provera nagrade kod dobavljača, pouzdan potpisujući servis izvan klijenta, odgovarajuća serverska konfiguracija i provera na uređaju. Ništa od toga nije aktivirano. Nema automatskog prelaska na simulaciju.

## Simulacija i oporavak

Samo serverski odobren testni režim iz rezimi.js bira odvojeni testAdapter ili lokalni prikaz TEST REŽIM. U tom režimu produkcijski adapter se ne poziva. Jednokratni izbor testIshod za ugrađeni prikaz podržava uspeh, prekid, greska, nedostupna i istek. Trajanje je tri sekunde za mec2 i pet sekundi za ostala mesta. Skriven dokument pri završetku simulacije prekida prikaz. Nema javnog menija za aktivaciju.

Klijent prati učitavanje, prikaz, potvrdu, prekid, grešku i istek. Posle 90 sekundi oslobađa lokalni interfejs. Istek ne potvrđuje nagradu i ne garantuje zatvaranje budućeg nativnog prozora. Kasnija ispravna potvrda se čuva za izvorni profil, bez ponovnog pokretanja stare akcije. Uklanjanje lokalnog profila poništava ranije nezavršene pozive. Posle obične promene korisnika preostale potvrde se obrađuju samo uz odgovarajući profil.

Prvo se čuva potvrda pa se šalje na server. Red koristi lokalno skladište po profilu. Ako čitanje ili upis nisu dostupni, izmene se čuvaju u memoriji i, kada je moguće, u skladištu kartice. Ponovni pristup spaja izmene po identifikatoru potvrde. Pri oštećenju reda pokušava se izdvajanje oštećenog sadržaja pre popravke. Pokušaji ponovne isplate koriste istu potvrdu bez novog gledanja. Postoji šest automatskih pokušaja u razmacima od 15 sekundi, uz oporavak nakon učitavanja profila ili povratka u aplikaciju. Ako trajno skladište nije dostupno, gašenje procesa pre upisa može izgubiti nepotvrđene podatke. Za pouzdan oporavak posle gašenja budući servis mora podržati ponovnu isporuku.

## Provera i vraćanje

scripts/test-oglasi-58.cjs koristi izolacija-55.cjs, lažni sat, DOM, lokalno skladište, adapter i socket. Pokriva sva četiri mesta, privatnost, neispravne potvrde, konkurentne pozive, kvarove skladišta, kasne odgovore, promenu i uklanjanje profila, stare potvrde, prekide, oporavak i kopije za Android. Ostale lokalne regresije obuhvataju ekonomiju, dnevni izazov, sesije, spajanje profila, zvuk i haptiku. Nije izvršena provera uživo.

Arhiva arhiva/oglasi-58/ sadrži originale na relativnim putanjama i SHA-256 manifeste pocetno.json i zavrsno.json. Pre vraćanja proveriti originalne sume i uporediti radne fajlove sa završnim manifestom. Ako se razlikuju, odvojeno sačuvati kasnije izmene i prekinuti automatsko vraćanje. Vratiti sve arhivirane originale zajedno sa Android kopijama. Nova dva fajla označena sa null u početnom manifestu izdvojiti tek posle provere završnih suma. Ponovo proveriti početne sume. Arhivu zadržati. Baza, profili, lokalne potvrde i objavljeno izdanje se ne vraćaju ovim postupkom.
