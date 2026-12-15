# Plan proširenja baze Zemljopisa

Jedan zahtev „Proširi bazu“ pokreće jedan ciklus od pregleda postojećih podataka do izveštaja o proveri. Ako zahtev precizira oblast, rundu ili broj unosa, prati taj obim. Bez dodatnih smernica pregledaj svih sedam kategorija i svih sedam rundi, pa izaberi jednu celinu koju možeš u potpunosti da proveriš. Ne popunjavaj kvotu sumnjivim unosima.

## 1. Odredi sledeću celinu

1. Pregledaj poslednji izveštaj, stvarno stanje u `www/bazapodataka.js` i oba skupa pitanja u `server.js` (`KVIZ_RUNDE` i `KVIZ_DODATNA_PITANJA`). Zabeleži početne brojeve po kategoriji i rundi. Varijante naziva broji odvojeno.
2. Redosled je **Srbija → ostale zemlje bivše Jugoslavije → ostatak Balkana → ostatak Evrope → ostali kontinenti**. U svakoj oblasti kreni od najranijeg nivoa sa proverljivim prazninama. Za prekogranične pojmove evidentiraj sve relevantne zemlje, a pojam dodaj jednom.
3. Daj prednost slabije pokrivenim slovima, podoblastima i težinama. Kod biljaka i životinja kreni od vrsta prisutnih u datom području, a kod predmeta od pojmova u svakodnevnoj upotrebi u Srbiji. Ne pripisuj državu univerzalnim pojmovima. Ako je spisak već potpun, zabeleži to i pređi dalje.

## 2. Prikupi dokaze

Za svakog kandidata sačuvaj osnovni srpski naziv, kategoriju ili rundu, podatak koji ga identifikuje, varijante, izvor sa vezom, datum provere i odluku. Jedan izvor može pokriti jasno navedenu grupu unosa. Odvojeno proveri činjenicu i srpski naziv. Strani izvor može potvrditi činjenicu, ali sam po sebi ne određuje prihvatljiv odgovor na srpskom.

| Kategorija | Uslov za unos |
| --- | --- |
| Država | Proveri status i standardni srpski naziv. Ne dodaj teritorije kao države po automatizmu. Sporne slučajeve izdvoji. |
| Grad | Proveri važeći propis i zvanični registar ili odluku nadležnog organa za tu zemlju. Zabeleži pravni osnov i tačan naziv jedinice koja ima status grada. Sedište opštine, gradska opština ili broj stanovnika sami po sebi nisu dokaz. Ako nema jasnog ekvivalenta statusu grada, odloži unos. |
| Reka | Proveri vrstu vodotoka, tok i sliv. Poveži različite nazive iste reke kroz više država. |
| Planina | Proveri u geografskom izvoru šta naziv označava. Samostalan vrh ne upisuj kao planinu bez potvrde. |
| Biljka | Proveri srpski naziv u stručnoj literaturi. Naučni naziv i nivo klasifikacije koristi za razlikovanje vrsta, rodova i sinonima. |
| Životinja | Proveri srpski naziv i identitet u zoološkom izvoru. Razdvoji istoimene vrste i poveži sinonime. |
| Predmet | Proveri značenje u srpskom rečniku ili stručnoj terminologiji. Traži konkretan predmet i proveri sinonime. |

## 3. Proveri jezik i duplikate

- Za prikaz, pitanja, tragove, rešenja i prihvaćene odgovore koristi standardni srpski, ekavski izgovor i pravopis. Proveri transkripciju, velika slova, dijakritike, razmake i crtice. Vlastita imena proveri pojedinačno, bez mehaničke zamene „ije“ i „je“.
- Za poređenje ujednači Unicode, pismo, veličinu slova i razmake. Dodatno pretraži bez dijakritika i sa varijantama crtica. Slično pisanje je signal za pregled. Proveri i početna slova Lj, Nj i Dž.
- Pretraži postojeće osnovne nazive, alijase, izuzetke, liste isključenja i sve kandidate iz tekućeg ciklusa. Proveri istorijska imena, prevode i sinonime prema izvorima čak i kada se pišu sasvim drugačije.
- Jedan pojam ima jedan osnovni zapis. Prihvatljiv srpski sinonim poveži sa njim samo ako ga pravila igre dozvoljavaju. Strane i nestandardne oblike koristi samo za otkrivanje duplikata. Dva različita mesta istog imena razlikuj po lokaciji, bez duplog bodovanja istog odgovora.
- U kvizu poredi i smisao zadatka, skup opcija, tragove i rešenje. Promenjen redosled ili preformulisano pitanje ne čine nov zadatak. Isti pojam može se pojaviti u drugoj rundi kada se proverava drugo znanje.

## 4. Proveri svih sedam rundi

| Runda | Provera pre prihvatanja |
| --- | --- |
| Brzopotezne trojke | Za svaki uslov dokaži da igra priznaje najmanje tri različita rešenja. Sinonimi se računaju jednom. |
| Geografske spojnice | Proveri svaki par i sve druge kombinacije ponuđenih pojmova da bi povezivanje bilo jednoznačno. |
| Mutna voda | Uporedi slova i broj ponavljanja sa rešenjem prema pravilima igre. Proveri početno slovo i moguća druga rešenja. |
| Pronađi uljeza | Proveri sve četiri opcije po istom kriterijumu. Tačno jedna mora da odstupa. |
| Ko sam ja? | Proveri svaki trag, poređaj ih od opštijeg ka preciznijem i proveri da zajedno određuju samo jedno rešenje. |
| Emodži geografija | Proveri vezu simbola sa rešenjem, čitljivost i dvosmislenost u zadatoj kategoriji. |
| Geografski pikado | Proveri status grada, državu, koordinate, redosled osa i položaj cilja na karti koju igra prikazuje. |

## 5. Završna validacija i evidencija

1. Ponovo proveri izvore, pravopis i identitet svakog predloženog unosa. Kod neslaganja potraži nezavisnu potvrdu. Nejasne slučajeve ostavi van aktivne baze i zabeleži razlog.
2. Uključi samo proverene unose. Pokreni `node --check www/bazapodataka.js` i `node --check server.js`. Proveri jedinstvenost identifikatora unutar svake runde posle spajanja skupova i da svi alijasi vode do važećeg rešenja.
3. Testiraj preko stvarne provere igre ispravne odgovore na oba pisma, pogrešno slovo, slične pogrešne odgovore i duplo bodovanje sinonima. Za izmenjene runde proveri rešavanje i bodovanje. Ako provera ne uspe, ispravi ili izdvoji sporni unos i ponovi proveru. Jasno navedi neizvršene testove.
4. Pregledaj razliku pre i posle. Razdvoji ranije greške od novih. Ne menjaj postojeće bodovanje ili pravila prihvatanja bez zasebne odluke.
5. U nastavku vodi hronološku evidenciju. Za veće serije priloži vezu do posebnog fajla sa izvorima i odlukama po unosu.

## Dnevnik proširenja

Za svaki ciklus zapiši datum, obim i region, broj pre i posle po kategoriji i rundi, nove pojmove, alijase i pitanja odvojeno, izostavljene duplikate, odbijene i odložene unose sa razlozima, izvore, rezultate testova i sledeću prazninu po prioritetu.

### 15. 12. 2026. — Država, početna kontrola

- Od 210 stavki osnovnog spiska 10 se ponavljalo u rečniku varijanti. Posle razdvajanja ostalo je 200 osnovnih zapisa i 10 varijanti. Nema novih država ni pitanja. [Mjanmar](https://www.mfa.gov.rs/lat/spoljna-politika/bilateralna-saradnja/mjanmar) je osnovni oblik, a Mijanmar varijanta.
- Poređenje sa [spiskom MSP Srbije](https://www.mfa.gov.rs/lat/spoljna-politika/bilateralna-saradnja) uz dodavanje Srbije i izuzimanje Malteškog reda obuhvata 195 odgovora. Poređeni su i kratki nazivi i druga imena iste države. Referentni obuhvat čine [193 članice UN](https://www.un.org/en/about-us) i [dva posmatrača](https://ask.un.org/faq/14519). Za Svetu Stolicu u igri je zadržan geografski odgovor Vatikan.
- Preostalih pet zapisa su Velika Britanija i četiri dela Ujedinjenog Kraljevstva. [Britanski zavod za statistiku](https://service-manual.ons.gov.uk/content/language/countries-and-regions) razlikuje ostrvo i državu. Otvorene su odluke o tim odgovorima, skraćenicama i toleranciji grešaka. Pre konačne potvrde proveriti i varijante poput Bahame, Dominikana i Sao Tome i Principe.
- Prošli su testovi `test-drzave.mjs`, `test-srpska-slova.mjs`, `test-kategorije-integritet.mjs` i `test-kosovo-poruka.mjs` u direktorijumu `scripts` i sintaksne provere baze i servera. Sledeća kategorija posle završne provere država je Grad, počev od Srbije.

### 15. 12. 2026. — Država, pravila igre

- Po odluci autora, Engleska, Škotska, Vels i Severna Irska ostaju četiri zasebna odgovora. Ujedinjeno Kraljevstvo i UK važe na U, a Velika Britanija na V. Sva tri oblika dele jedan ključ za bodovanje. BiH, SAD i UAE dele ključ sa odgovarajućim punim nazivom.
- Stanje posle izmene je 199 osnovnih odgovora i 12 varijanti. Velika Britanija je premeštena među varijante, a UK je dodato kao skraćenica. Ukupan broj oblika je 211. Slovo se proverava prema nazivu pre spajanja varijanti. Škotska važi na Š, Severna Irska na S.
- Brzopotezne trojke za države koriste celu bazu za traženo slovo. Isti odgovor se broji jednom i poredi po zajedničkom nazivu za bonus. Broj pitanja se nije menjao. Prošireni testovi i prethodne provere su prošli. Odluka o toleranciji slovnih grešaka ostaje otvorena.

### 15. 12. 2026. — Tolerancija pri unosu

- U svih sedam kategorija i tekstualnim odgovorima kviza dozvoljena je jedna greška za ispravan oblik od najmanje pet slova. Broje se slova tačnog naziva, bez razmaka i interpunkcije. Lj, Nj i Dž računaju se kao jedno slovo. Kraći nazivi traže tačan unos uz postojeća pravila za pisma i kvačice.
- Dozvoljeno je izostaviti, dodati ili zameniti jedno slovo ili zameniti mesta dvama susednim slovima. Zadato početno slovo ostaje obavezno. Tačan oblik ima prednost. Kad bi ispravka mogla doneti bod za više različitih pojmova, nema automatskog izbora. Ispravke dele bodovni ključ sa tačnim odgovorom.
- Test `node scripts/test-tolerancija.mjs` pokriva kategorije, kratke nazive, dvosmislene unose i bodovanje u kvizu. Za kontrolu Gradova proveriti dva zatečena neslaganja sa testovima. Prizren je u listi gradova, a test za Srbiju ga isključuje. Test za Hrvatsku očekuje da se Rovinj boduje kao Rovinj-Rovigno, dok taj oblik nije među dozvoljenim varijantama za bodovanje.

### 15. 12. 2026. — Provera pravila pri brzom kucanju

- Pravilo autora igre važi u svim režimima. Kosovo se ne prihvata kao država ni preko alternativnog naziva ili automatske ispravke. U Zemljopisu ostaje posebna poruka i nula bodova. Nazivi gradova proveravaju se odvojeno.
- Jedna greška od pet slova naviše važi za slobodno kucanje. U Brzopoteznim trojkama za sedam osnovnih kategorija koristi se i glavna baza. Pitanja mogu imati dodatne primere, osim za države. Ispravljen i tačan odgovor dele bod i ključ za bonus. Iz primera su uklonjeni Njujork i Njemen na N, Ljubljana na L, Filipini na P i neusklađeni nazivi država na A i J.
- U rundama Ko sam ja? i Emodži geografija proveriti da druga poznata reč iz iste kategorije ne dobije bod zbog sličnosti (malina i maslina, Troglav i Triglav). U Mutnoj vodi obavezno je složiti celo rešenje pravilnim redosledom. Spojnice, uljez i pikado zadržavaju sopstvena pravila.
- Proverena je tehnička prepoznatljivost svih 22.886 osnovnih zapisa na pripadajuće slovo. Prilikom jezičke kontrole posebno pregledati 15 zapisa sa početkom DJ ili DZ u gradovima, rekama i planinama. Privremeno ostaje ranije čitanje tih početaka kao Đ i Dž. Ovo nije potvrda ispravnosti svih naziva.

### 15. 12. 2026. — Grad, Srbija

- Pravni osnov je Zakon o teritorijalnoj organizaciji Republike Srbije (Sl. glasnik RS 129/2007, 18/2016, 47/2018 i 9/2020 – dr. zakon). Spisak 145 opština proveren je prema članu 16 na [prvoj](https://www.paragraf.rs/propisi/zakon_o_teritorijalnoj_organizaciji_republike_srbije.html), [drugoj](https://www.paragraf.rs/propisi/zakon_o_teritorijalnoj_organizaciji_republike_srbije-2.html), [trećoj](https://www.paragraf.rs/propisi/zakon_o_teritorijalnoj_organizaciji_republike_srbije-3.html) i [četvrtoj strani zakona](https://www.paragraf.rs/propisi/zakon_o_teritorijalnoj_organizaciji_republike_srbije-4.html). Na četvrtoj strani član 20 navodi 28 gradova. Beograd ima poseban status po članu 21. Član 28 razlikuje grad Prištinu od opština na Kosovu i Metohiji.
- Svi domaći gradovi su već bili upisani. Ostaje 29 različitih odgovora iz Srbije. U celoj kategoriji Grad broj osnovnih zapisa smanjen je sa 5.903 na 5.898. Iz proširenog evropskog spiska uklonjeni su Kosovska Mitrovica, Peć, Prizren, Uroševac i [gradska opština Zemun](https://www.beograd.rs/lat/gradska-vlast/a88363/O-Gradskoj-vlasti.html). Uklonjeni su i zapisi Ferizaj, Mitrovica i Peja koji su upućivali na uklonjene pojmove. Druge kategorije nisu menjane.
- Imena opština ne ispravljati u druge gradove. Pre izmene dobijali su bod Gora, Irig, Klina, Kula, Kučevo, Negotin, Ražanj i Senta. Zaštita važi i za gradske opštine. Važeći strani gradovi istog imena imaju prednost u igri bez ograničenja na Srbiju. Potvrđeni su [Požega u Hrvatskoj](https://pozega.hr/kontakti), [Dimitrovgrad u Bugarskoj](https://www.dimitrovgrad.bg/bg/istoricheska-spravka), [Trgovište u Rumuniji](https://www.pmtgv.ro/) i [Stari Grad u Hrvatskoj](https://stari-grad.hr/media/document/1290/statut-grada-staroga-grada-procisceni-tekst.pdf).
- Po odluci autora, Prizren ostaje u Geografskom pikadu pod oznakom „Naselja · Srbija“. Broj pitanja i položaj pina nisu promenjeni. Preostali zadaci označeni „Gradovi · Srbija“ imaju ciljeve sa domaćeg spiska. Koordinate nisu bile predmet ove kontrole.
- Prošli su testovi za gradove Srbije, regionalne varijante, toleranciju, srpska slova, integritet kategorija i poruku za Kosovo. Naredna kontrola obuhvata gradove ostalih zemalja bivše Jugoslavije, počev od Hrvatske i zabeleženog neslaganja za Rovinj.
