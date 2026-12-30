# 65/65 · Završna lokalna kontrola Zemljopisa 1.0.16 (16)

**Odluka ovog preseka je nastavak izolovanih lokalnih provera.** Interni Play kanal, zatvoreni test i produkcija ostaju blokirani. Zadatak 62 je otvoren. Matrica je interna odluka projekta. Stvarne uslove kanala proveriti za konkretan nalog pre predaje.

## B1–B3 · Dokazi i način provere

U arhiva/spremnost-65/pocetno.json su SHA-256 sume 1.306 zatečenih fajlova, popis 1.229 putanja za otkrivanje dodataka i tri nove putanje. Brojevi se preklapaju. Sačuvani su istorijski rezultati u izvornim arhivama 57–64. Za isti radni fajl koristi se poslednja evidentirana verzija. Presek obuhvata i izvorne module servera i kontrole starih paketa. U njemu nema sadržaja profila ni pristupnih podataka.

Pokrenuti iz korena postojećim Python-om 3.11 ili novijim, bez instalacije. Komande samo čitaju lokalne datoteke.

| Komanda | Očekivan kod uz podudaran presek | Značenje |
|---|---:|---|
| `python -B -I scripts/spremnost-65.py --kanal lokalno` | 0 | Dozvoljen nastavak izolovanih simulacija |
| `python -B -I scripts/spremnost-65.py --kanal interni` | 2 | Nema prihvaćenog AAB, potvrđenog ključa, koda i bezbednog pristupa udaljenom izdanju |
| `python -B -I scripts/spremnost-65.py --kanal zatvoreni` | 2 | Nedostaju prihvaćen interni kandidat, mrežne i fizičke provere i odluke za širu grupu |
| `python -B -I scripts/spremnost-65.py --kanal produkcija` | 2 | Otvorene su tehničke, sadržajne i operativne prepreke |
| `python -B -I scripts/provera-65.py` | 0 | Uspela samoprovera pravila na kopijama u memoriji |

Bez argumenta bira se samo lokalno. Za ispravne komande kod 1 znači da dokaz nedostaje, više se ne podudara ili se ne može proveriti. Svaki nenulti kod zaustavlja nastavak za traženu odluku. Nijedna komanda ne pokreće regresiju, server, uređaj ili objavu.

Suma početnog manifesta je ugrađena u proveru. Fajlovi www, android/app/src, play-64, korenski JS moduli, scripts/test-* i odabrane grupe promotivnih materijala imaju i proveru popisa. Menjanje izvora bez novog dokaza obara proveru čak i uz iste brojeve verzije. Nove pakete van početnog inventara alat ne ocenjuje. Nijedan dodatni fajl, promena statusa ili ručni unos ne otključava distribuciju. Promena naloga, servisa, vremena ili udaljenog web sadržaja nije vidljiva lokalnim sumama. Ne postoji dokaz aktuelnosti spoljnih uslova. Sume ne zamenjuju potvrdu porekla ni kontrolu samog alata.

Popis uključuje i 16 putanja APK/AAB iz početnih suma, ukupno 1.245 putanja. Kao u 63, pretražuje se celo stablo osim node_modules, .git, .gradle i .codex, bez obzira na veličinu slova u ekstenziji. Dodavanje, uklanjanje, preimenovanje ili izmena paketa blokira i lokalnu odluku ovog preseka. Novi paket se time otkriva, njegov sadržaj se zatim proverava odvojeno u 63.

Odluke važe samo za ovaj presek 1.0.16 (16). Za osvežavanje prvo evidentirati razliku i proveriti novi kandidat, zatim ponoviti pogođene provere 57–64. U zasebnoj verzionisanoj arhivi vezati rezultate za njihove ulaze, napraviti novi manifest, nezavisno pregledati njegove sume i pravila odluka i ponoviti negativne provere. Samo menjanje ugrađene sume ne obnavlja dokaze.

## B4–B9 · Matrica i uslovi zatvaranja

| Korak | Postojeći dokaz | Otvorena provera i kriterijum zatvaranja |
|---|---|---|
| 57 | REZIMI-57.md, rezimi.js · lokalna ograničenja | Dokazati odvojene baze i porekla, isključene razvojne režime u izdanju i prekid pri pogrešnoj konfiguraciji bez prelaska na produkciju |
| 58 | OGLASI-58.md, www/tokeni.js · simulacije i potvrde nagrada | Odlučiti o izdanju bez aktivnih oglasa i proveriti nedostupnost bez gubitka nagrade. Za stvarne oglase odvojeno odobriti integraciju, privatnost i testnu proveru jednokratne dodele ×2 i ×3. Zadržati balans C |
| 59 | PLATFORMA-59.md, android/app/build.gradle · debug i qaLocal lokalni, release udaljeni HTTPS | Proveriti optimizovani klijent, WebView, stvarno web izdanje, prekid veze, oba pisma ekrana greške i ponovni pokušaj bez automatskog pokretanja lokalne igre |
| 60 | GOOGLE_AUTH_SETUP.md, google-konfiguracija.js · lokalni Google tokovi | Proveriti registrovana porekla i klijente, sertifikat Play potpisa, gosta bez Google konfiguracije, ponovnu prijavu, spajanje, odjavu, oporavak i brisanje na namenskim profilima |
| 61 | REGRESIJA-61.md, scripts/skup-61.json, arhiva/regresija-61/rezultati.json · prethodno 76 Node, 12 browser, tri varijante | Pri promeni izvora ponoviti lokalne provere. Za šest integracija tražiti zaseban zapis 6/6 bez preskakanja |
| 62 | UREDJAJI-62.md, arhiva/uredjaji-62/ · debug emulator do prijave, osam simuliranih soba i tri kviza | Otvoreno do stvarnih partija na fizičkom uređaju i odvojenim klijentima po svim redovima matrice. Evidentirati prekide, oporavak, napredak, jednokratnu naplatu, oba pisma, zvuk, vibracije i performanse |
| 63 | PAKETI-63.md, arhiva/paketi-63/inventar.json · 519 usklađenih web fajlova i 16 odbijenih arhiva | Novi AAB mora proći scripts/paketi-63.py --kandidat uz proveru unutrašnjeg manifesta, verzije, SDK, sadržaja, konfiguracije i potpisa svih stavki. Posebno potvrditi očekivani upload ključ, poreklo izgradnje, Play potpis i raspoloživost koda 16 |
| 64 | play-64/README.md, podaci.md, prava.md, snimci.md, prodavnica.md · 0 odobrenih slika | Tražiti prava na muziku i ostale resurse, odobrene tekstove, nove autentične snimke, kontakt i javne dokumente, brisanje, Data safety, ciljnu publiku, IARC, pristup recenzentu i odluku o oglasima |

### Redosled izolovane mrežne i fizičke provere

1. Za posebno odobreno izvršavanje pripremiti namenjen server i praznu testnu bazu sa sintetičkim zapisima. Potvrditi odvojenost od stvarnih profila, zabranu spoljnog saobraćaja i testni režim pre prvog upisa. Ako cilj nije nedvosmislen, prekinuti.
2. Za Android obezbediti lokalno prosleđivanje sa https://localhost:3000 do izolovanog HTTP/Socket.IO servera i sertifikat kome testno okruženje veruje. Proveriti WebSocket, poreklo i prekid veze. Bez gašenja provere sertifikata, otvorenog HTTP na klijentu ili prelaska na produkciju.
3. Odvojeno evidentirati scripts/test-cloud-sync.mjs, test-friends-persistence.mjs, test-global-chat.mjs, test-quarterly-level.mjs, test-room-notifications.mjs i test-token-room.mjs. Svih šest je izostavljeno iz lokalne regresije. Zabeležiti ulazni presek, uslove, ishod i proveru upisa posle ponovnog povezivanja.
4. Na namenskim uređajima bez korisničke instalacije proći matricu 62, uključujući solo, javne i prijateljske mečeve, kviz, izazov i putovanje. Sačuvati anonimizovane dokaze i 15 prikaza iz play-64/snimci.md. Ne zamenjivati instalaciju preko postojećeg profila.

### Privatnost i komunikacija

www/verzija-uslova.js ostaje nacrt. Potvrditi odgovorno lice izdavača, rokove čuvanja, zaštitne otiske, rezervne kopije i zahteve za brisanje bez pristupa uređaju. Proveriti /brisanje.html i postupak u igri. www/globalchat.js i server.js potvrđuju prijavu poruke povezanu sa autorom. Posebno dokazati prijavu korisnika bez dostupne poruke, korisničko blokiranje i deblokiranje, pozive i zahteve, moderatorski odziv i žalbe. Lokalno utišavanje i moderatorska zabrana ne dokazuju korisničku blokadu.

## B10–B11 · Promena odluke i povratak

1. Za novi presek sačuvati posebno identitet verzije, sume klijenta, web izdanja i servera, tačan opseg, vreme, ishod i pregled dokaza bez privatnih podataka. Zadržati ovu istoriju. Nepotpune, preskočene, zastarele i neusaglašene stavke ostaju otvorene.
2. Za interni Play kanal prvo obezbediti prihvatljiv paket, potvrđenu konfiguraciju i bezbedan plan za odabrane testere. Release koristi udaljeno poreklo. Interni kanal sam ne izoluje bazu. qaLocal koristi razvojni potpis i ne zamenjuje release. Ako kod 16 nije raspoloživ, posebno odlučiti o verziji.
3. Za zatvoreni kanal potvrditi rezultate internog kandidata, pristup i zaštitu testera, fizičke partije, mrežne tokove, prava i aktuelne uslove naloga. Zabeležiti grupu, trajanje i povratne informacije u obimu koji se zahteva za konkretan nalog, bez ličnih podataka u projektu.
4. Za produkciju zahtevati zatvaranje 62, sve primenljive odluke kanala i potvrdu tačnog paketa, web sadržaja, servisa, dokumentacije, podrške i plana oporavka. Svaka distribucija zahteva zasebno odobrenje. Ovaj presek ima fiksnu zabranu za sva tri kanala.
5. Pre budućeg postepenog puštanja pripremiti kompatibilan prethodni web i server, dokaz o oporavku podataka i plan za Android ispravku odgovarajuće verzije. Kod gubitka profila, duple naplate, pada prijave, curenja podataka ili nekontrolisanih grešaka zaustaviti širenje, evidentirati incident i proveriti kompatibilnost pre povratka. Ne instalirati stare odbijene pakete i ne vraćati bazu preko novih podataka.
6. Za povratak samog zadatka 65 proveriti arhiva/spremnost-65/zavrsno.json i početne sume. Izdvojiti samo tri nepromenjena nova fajla navedena u pocetno.json. Pri odstupanju sačuvati novije izmene i prekinuti automatski povratak. Arhivu zadržati. Nema izmena izvora, baze, balansa ili istorijskih rezultata za vraćanje.
