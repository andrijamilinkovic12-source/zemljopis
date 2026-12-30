# 63/65 — Verzije, paketi i usklađenost sadržaja

**Nema prihvatljivog lokalnog AAB kandidata.** Zadatak 62 ostaje otvoren do fizičkog testiranja. Ovaj pregled ne odobrava objavljivanje.

## B1–B4 · Verzija i izvori

Android ostaje na 1.0.16 (16), minSdk 24, compileSdk i targetSdk 36. Gradle određuje Android verziju. U package.json i na oba mesta korenskog paketa u package-lock.json verzija je usklađena sa 1.0.16. Poređenje originalnih bajtova potvrdilo je da su promenjene samo tri vrednosti verzije. Deklaracije, zaključane i instalirane verzije Capacitor Android, CLI i Core odgovaraju 8.7.1.

Identitet u Gradle i Capacitor konfiguracijama je isti. Svih 519 datoteka iz www odgovara glavnoj Android kopiji prema SHA-256. Dodatne su cordova.js i cordova_plugins.js. Zasebna stranica veza-nedostupna.html pripada release varijanti. Izvori debug i qaLocal koriste lokalne resurse bez server.url. Release ostaje na postojećem HTTPS odredištu.

## B5–B9 · Inventar

Pregled 16 lokalnih arhiva u arhiva/paketi-63/inventar.json sadrži putanje, sume, verzije iz unutrašnjih manifesta, rezultate poređenja, razloge odbijanja i grupe duplikata. Obuhvata 14 izlaznih paketa igre, međupaket i testni APK. Inventar ne uključuje privremeni APK iz zadatka 62 van projekta. Uloge i varijante u inventaru procenjene su po putanji i nazivu. Provera kandidata uvek primenjuje release zahteve.

| Nalaz | Rezultat |
|---|---|
| AAB sa potvrđenim potpisom sadržaja | 10 od 13 |
| Nepotpisani AAB, uključujući međupaket | 3 od 13 |
| APK, bez provere APK potpisa | 3 |
| Parovi potpuno identičnih arhiva | 2 |
| Prihvatljivi izlazni paketi | 0 od 14 |

Oba imenovana AAB 1.0.16 imaju backup uključen u unutrašnjem manifestu i nemaju izričitu zabranu otvorenog HTTP saobraćaja iz sadašnjeg izvora. Odsustvo tog atributa samo po sebi ne dokazuje da je HTTP dozvoljen u radu. Oba zadržavaju release poreklo, ali konfiguracija i ekran greške odstupaju. Nedostaje 16 web datoteka, 44 su različite i 30 je viška. Udaljeni sadržaj nije proveravan.

- android/app/release/app-release.aab identičan je imenovanom potpisanom paketu 1.0.16 iz istog direktorijuma.
- android/app/build/outputs/bundle/release/app-release.aab identičan je imenovanom nepotpisanom paketu 1.0.16 iz android/app/release/.
- Stari debug i qaLocal APK nose 1.0.13 (13). Stari debug APK sadrži produkciono odredište i nije pogodan za izolovano testiranje. Nijedan nije instaliran.

## B10 · Lokalna kontrola kandidata

Koristiti iz korena projekta sa Python 3.11 ili novijim i JDK 17 ili novijim. Na ovom računaru provere kandidata prošle su sa Python 3.13 i JDK 21. Koriste se postojeće biblioteke standardne distribucije. Java pomoćnik se pokreće direktno iz izvora. Nema Android izgradnje, potpisivanja ili raspakivanja na disk.

```powershell
py -3 -B -I scripts/paketi-63.py --inventar
py -3 -B -I scripts/provera-63.py
py -3 -B -I scripts/paketi-63.py --kandidat android/app/release/Zemljopis-1.0.16-16.aab
if ($LASTEXITCODE -ne 0) { throw 'Kandidat nije prihvaćen.' }
```

Poslednja provera namerno odbija prikazani stari paket. Za buduću proveru proslediti putanju do tačno jednog odabranog AAB. Kod 0 kod inventara označava uspešno obavljen pregled. Samo kod 0 zasebne komande --kandidat znači da je konkretni fajl prošao lokalne kontrole. Kod 1 označava neusaglašenost, a 2 grešku ulaza ili provere. Za dalju proveru koristiti isti SHA-256. Ponoviti pregled ako se sadržaj promeni.

Kontrola proverava stvarni paket, identitet, oba polja verzije, minimalni i ciljni SDK, zabranu backup-a i otvorenog HTTP saobraćaja, debug i test zastavice, prisustvo strukture AAB, podudarnost konfiguracije, web datoteka, Cordova resursa, mosta, dodataka i zasebne stranice greške. Nečitljivi ili dvosmisleni ulazi, neusaglašeni izvori i promena paketa tokom pregleda blokiraju kandidata.

Potpis63.java koristi JDK JarFile sa uključenom verifikacijom i čita svaki sadržajni unos do kraja. Zahteva potpisnike za svaki takav unos i isti skup potpisnika u arhivi. Odbijaju se nepotpisani, delimično potpisani, neispravni, mešoviti i neproverljivi rezultati. Sam izlazni kod 0 bez pozitivne potvrde nije dovoljan. Provera ne učitava privatne ključeve i ne ispisuje podatke potpisnika.

**Granice.** VERIFIED označava integritet potpisanog sadržaja prema JDK proveri. Pripadnost sertifikata očekivanom ključu za otpremanje, poverenje i opoziv sertifikata, pravila Play, zauzetost koda verzije i stvarni udaljeni sadržaj ostaju zasebne provere. Samo prisustvo DEX i resursa ne dokazuje poreklo nativnog koda. Nema usklađenog potpisanog kandidata za pozitivnu proveru od početka do kraja. Pozitivna odluka proverena je sintetički. Na stvarnim arhivama potvrđeni su pozitivan i negativan rezultat provere potpisa i odbijanje oba zastarela kandidata.

## B11 · Rezultati i povratak

Svih devet provera u scripts/provera-63.py prošlo je. Pokreću se odvojeno od 94 skripte iz zadatka 61 i koriste istorijske pakete kao poznate primere. scripts/provera-paketa-59.ps1 ostaje sačuvan za pregled web resursa. Za odluku o kandidatu koristiti novu proveru.

Za sledeće izdanje prvo zasebno proveriti već korišćene kodove. Nakon odobrenja nove verzije uskladiti oba polja Gradle, korenske npm verzije, očekivanja kontrole i dokumentaciju. Nije rezervisan niti dodeljen sledeći broj.

Arhiva arhiva/paketi-63/ čuva originale npm fajlova, pocetno.json sa početnim sumama i null za nove datoteke, kontrole.json za 1098 ulaza i 16 paketa, inventar.json i zavrsno.json. Pre vraćanja proveriti početne sume arhiviranih originala i završne sume radnih fajlova. Ako ima kasnijih izmena, prvo ih odvojeno sačuvati i prekinuti automatsko vraćanje. Vratiti isključivo dva npm originala i izdvojiti četiri proverene nove datoteke iz radnog stabla. Ponovo proveriti početne sume i sačuvati arhivu. Nema potrebe za vraćanjem igre, baze, zavisnosti, potpisa, profila ili paketa.
