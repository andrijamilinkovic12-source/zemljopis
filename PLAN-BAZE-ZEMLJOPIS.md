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
- Kod istoimenih mesta igrač upisuje samo naziv grada. U rešenju prikaži oznake država u kojima je potvrđen grad, npr. Kula (BUL) ili Loznica (SRB/BUL). Pri svakoj sledećoj proveri dopuni `gradoviPoDrzavama` i spiskove istoimenih mesta. Oznake ostaju izvan unosa i bodovanja.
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

### 16. 12. 2026. — Grad, Hrvatska

- Pravni osnov je [Zakon o područjima županija, gradova i općina u Republici Hrvatskoj sa izmenama](https://mpudt.gov.hr/zakon-o-podrucjima-zupanija-gradova-i-opcina-u-republici-hrvatskoj/24446). [Ministarstvo](https://mpudt.gov.hr/gradjani-21417/iz-djelokruga/lokalna-i-podrucna-regionalnasamouprava-24398/popis-zupanija-gradova-i-opcina-24402/24402?lang=sv) navodi 127 gradova i Zagreb sa posebnim statusom. Iz [adresara](https://mpudt.gov.hr/UserDocsImages/dokumenti/Adresar%20JLP%28R%29S.XLSX) korišćeni su tipovi jedinica, nazivi i pripadnost županijama.
- Svih 128 gradova već postoji po jednom. Adresarske razlike razrešene su u korist imena [Sveta Nedelja](https://grad-svetanedelja.hr/ustroj-grada/dokumenti/statut/) i [Oroslavje](https://oroslavje.hr/statut-grada/). Zadržani su [Biograd na Moru i Kaštela](https://narodne-novine.nn.hr/clanci/sluzbeni/full/2023_06_70_1160.html), bez skraćivanja i podataka o sedištu. Vlastita imena Rijeka, Osijek i Bjelovar ostaju u izvornom obliku.
- U celoj kategoriji je i dalje 5.898 zapisa. [Sedam dvojezičnih naziva u Istri](https://www.istra-istria.hr/hr/upoznaj-zupaniju/zemljopisni-podaci/gradovi-i-opcine/) ima po jedan ključ za bodovanje. Pored Pule i Rovinja sada se priznaju Buje, Novigrad, Poreč, Umag i Vodnjan. Rečnik gradskih varijanti porastao je sa 2.521 na 2.522 dodavanjem Novigrada. Ostale četiri varijante su već postojale, ali ih igra nije priznavala.
- Provereno je svih 428 opština sa 427 različitih imena. Privlaka postoji u dve županije. Sprečene su 23 pogrešne ispravke punih naziva, među njima Popovac u Popovaču i Starigrad u Stari Grad. Posebno je zaštićen i kraći oblik Vrsar, koji je prolazio kao Vršac. Ivanić više ne donosi bod za Ivanec.
- U opštoj igri ostaju istoimeni gradovi Novigrad, Otok i Sveta Nedelja u Hrvatskoj, kao i Vinica, [Visoko](https://www.visoko.gov.ba/), [Sibinj](https://www.sibiu.ro/), [Trnava](https://www.trnava.sk/) i [Janjina](https://ioannina.gr/) van Hrvatske. Tačan naziv grada ima prednost pred zabranom automatske ispravke.
- U rundi „Pronađi uljeza“ pitanje sada traži naziv koji ne označava ostrvo. Hvar i Krk su i gradovi i [ostrva](https://podaci.dzs.hr/media/wsdkedwa/sljh2018.pdf#page=47). Zadar ostaje rešenje. Broj pitanja i bodovi nisu menjani.
- Test `node scripts/test-gradovi-hrvatske.mjs` proverava oba pisma, unos bez kvačica, svih 128 ključeva, opštine, primere bodovanja u trojkama i cilj u Pikadu. Prošli su i testovi za Srbiju i toleranciju. Sledeća planirana provera je Bosna i Hercegovina, odvojeno po entitetima i za Brčko distrikt.

### 16. 12. 2026. — Grad, Bosna i Hercegovina

- U igri se sada priznaje 37 odgovora iz BiH, ranije 35. Cela kategorija ima 5.900 osnovnih zapisa, ranije 5.898. Dodati su Foča i Brčko. Broj alijasa i pitanja nije promenjen.
- Spisak [Saveza općina i gradova FBiH](https://sogfbih.ba/clanice) odgovara spisku 23 grada i 57 opština u bazi. [Novi Travnik](https://fbihvlada.gov.ba/bs/14-zakon-o-gradu-novi-travnik) je već upisan. Za [Kiseljak](https://parlamentfbih.gov.ba/v2/bs/propis.php?id=1543), [Veliku Kladušu](https://parlamentfbih.gov.ba/v2/bs/propis.php?id=1546) i [Sanski Most](https://parlamentfbih.gov.ba/v2/bs/propis.php?id=1547) evidentirani su predlozi. Pri sledećoj kontroli proveriti da li su zakoni objavljeni i stupili na snagu.
- [Spisak Predstavništva Republike Srpske](https://predstavnistvorsbg.rs/sr-Latn/republika-srpska-ltn/gradovi-i-opstine-u-republici-srpskoj/) ažuriran je za potrebe igre prema [Zakonu o Gradu Foča](https://www.narodnaskupstinars.net/ci/akti/usvojeni-zakoni/zakon-o-gradu-foca) i [Statističkom godišnjaku 2026](https://w.rzs.rs.ba/static/uploads/bilteni/godisnjak/2026/StatistickiGodisnjak_2026_WEB.pdf#page=15). Od 10. juna 2026. Republika Srpska ima 13 gradova i 51 opštinu. Zasebna opština Foča u FBiH ostaje isključena.
- Po odluci autora, priznaje se grad Brčko kao sedište Distrikta prema [članu 2 stav 2 Statuta](https://skupstinabd.ba/images/dokumenti/sr/statut-brcko-distrikta.pdf#page=2). Naziv Distrikta se odbija. Brčko se ne ubraja ni u jedan entitet.
- Isključeni nazivi BiH sada se proveravaju i bez kvačica pre automatske ispravke. Tako „Samac“ na Š više ne donosi bod za Šabac. Test `node scripts/test-gradovi-bih.mjs` pokriva oba pisma, jedinstvenost gradova, isključene unose i bodovanje u Brzopoteznim trojkama. Prošlo je svih 12 pokrenutih lokalnih testova. Sledeća je Crna Gora.

### 16. 12. 2026. — Grad, Crna Gora

- Po odluci autora, u Crnoj Gori priznaju se sva sedišta lokalnih samouprava koja su zakonom označena kao naselja gradskog karaktera. Ukinut je prag od 5.000 stanovnika za ovu državu. Provereni su [spisak Vlade Crne Gore](https://www.gov.me/clanak/drzavna-uprava-i-lokalne-samouprave), [čl. 5–7 Zakona o teritorijalnoj organizaciji](https://bijelopolje.co.me/images/2018/zakon_o_teritorijalnoj_organizaciji_crne_gore.pdf) i [izmena iz 2022. godine, član 3](https://zakoni.skupstina.me/zakoni/web/dokumenta/zakoni-i-drugi-akti/529/2891-16797-22-22-2-18.pdf#page=2).
- Sa 13 na 25 odgovora za Crnu Goru, odnosno sa 5.900 na 5.912 u kategoriji Grad. Dodati su Andrijevica, Danilovgrad, Golubovci, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Plužine, Šavnik, Tuzi i Žabljak. Golubovci su sedište opštine Zeta. Zeta se priznaje u kategoriji Reka.
- Postojeća varijanta „HercegNovi“ sada se priznaje i boduje zajedno sa „Herceg Novi“. Unos „Klicevo“ više ne donosi bod za Kičevo. Broj alijasa i kviz pitanja je nepromenjen.
- Svih 25 odgovora provereno je na oba pisma i bez kvačica, uključujući početna slova i sprečavanje duplih bodova u Brzopoteznim trojkama. Prošlo je svih 12 pokrenutih lokalnih testova. Sledeća je Slovenija.

### 16. 12. 2026. — Grad, Slovenija

- Svih 69 imena sa [zvaničnog spiska](https://www.gov.si/assets/ministrstva/MOP/MNVP/Dokumenti/Urbani-razvoj/naselja_s_statusom_mesta.pdf) već je u bazi po jednom. Za igru je merodavan [status naselja prema članu 15.a zakona](https://pisrs.si/pregledNpb?idPredpisa=ZAKO307&idPredpisaChng=ODLU2034). [Vlada Slovenije](https://www.gov.si/teme/mesta-in-druga-urbana-naselja/) posebno navodi 12 gradskih opština. [Kopar](https://ljubljana.mfa.gov.rs/lat/mediji/aktivnosti/poseta-luci-kopar-predstavnika-diplomatskog-kora) i Koper dele bodove. Broj gradova ostaje 5.912. Nema novih alijasa ni pitanja.
- Od [212 naziva opština](https://www.gov.si/podrocja/drzava-in-druzba/lokalna-samouprava-in-regionalni-razvoj/lokalna-samouprava/obcine/) 66 se poklapa sa nazivima slovenačkih gradova. Preostala tri grada su Višnja Gora, Šempeter pri Gorici i Lenart v Slovenskih goricah. Vodice i Križevci su važeći odgovori zbog hrvatskih gradova. Za preostala 144 naziva opština sprečena je automatska ispravka. Ranije su prolazili Brda, Dobrovnik, Mirna i Trzin. Među [drugim naseljima](https://www.stat.si/Klasje/Klasje/createPdf?q=16765&s=2) uklonjene su i pogrešne ispravke Laznica u Loznica i Loka u Lhoka.
- Slovenački grad Ruše i [bugarski grad Ruse](https://obshtinaruse.bg/en/contacts) imaju zasebne bodove u kvizu. Unos bez kvačice „Ruse“ je tačan naziv bugarskog grada, pa za slovenački grad treba upisati „Ruše“ ili „Руше“. Za Ljubljanu i Ljutomer potvrđeno je početno slovo Lj.
- Prošlo je svih 12 pokrenutih lokalnih testova, uključujući prošireni `scripts/test-gradovi-slovenije.mjs`. Sledeća je Severna Makedonija.

### 16. 12. 2026. — Grad, Severna Makedonija

- Prema [članu 10 zakona](https://mls.gov.mk/images/laws/Konsolidiran_Zakon_za_teritorijalna_organizacija.pdf#page=2) priznaju se 33 gradska sedišta i Skoplje, ukupno [34 grada](https://www.stat.gov.mk/OblastOpsto.aspx?id=1). Uklonjen je prag od 5.000 stanovnika. Dodati su Valandovo, Demir Kapija, Demir Hisar, Kruševo, Makedonska Kamenica, Makedonski Brod i Pehčevo.
- [Đevđelija](https://srpskaenciklopedija.rs/books/slovo-dj/page/djevdjelija) je osnovni srpski naziv. Gevgelija se priznaje na G i deli isti bodovni ključ. Lozovo se više ne ispravlja u Lozova.
- Prošlo je svih 12 pokrenutih lokalnih testova. Baza ima 5.919 gradova. Završena je provera 322 grada u šest država bivše Jugoslavije.

### 16. 12. 2026. — Grad, Bugarska

- [Član 33 zakona](https://lex.caselaw.bg/n/zaurb/chl-33/) uređuje proglašenje sela gradom. Prema [zvaničnom pregledu teritorijalne podele](https://www.nsi.bg/statistical-data/46/1333) na dan 31. 12. 2025. Bugarska ima 257 gradova. Svaki je povezan sa svojom oblašću prema [tabeli NSI po gradovima](https://www.nsi.bg/statistical-data/206/648). Pri sledećoj proveri pogledati [promene u registru EKATTE](https://www.nsi.bg/nrnm/ekatte/index).
- Za srpske nazive korišćeni su [pregled većih gradova](https://sr.wikipedia.org/wiki/Списак_градова_у_Бугарској) i pregledi oblasti, među njima [Plovdivska](https://sr.wikipedia.org/wiki/Пловдивска_област) i [Varnenska](https://sr.wikipedia.org/wiki/Варненска_област). Za manja mesta bez potvrđenog srpskog oblika korišćena je transkripcija bugarskog naziva. Šumen, Pazardžik i [Veliko Trnovo](https://www.isi.mod.gov.rs/multimedia/dodaci/vig_1_2009_1554879688.pdf#page=124) zamenjuju Shumen, Pazardzhik i Veliko Tarnovo.
- Bjala se pojavljuje u oblastima Varna i Ruse. Od 256 različitih imena, 16 je već bilo u bazi, tri su zamenjena i 237 je dodato. Kula, Sopot, Trstenik, Belica, Borovo i Jablanica važe u opštoj kategoriji zbog Bugarske. Status istoimenih opština u drugim državama ostaje nepromenjen. Nikopol i Nikopolj imaju zasebne bodovne ključeve.
- Grad je proširen sa 5.919 na 6.156 naziva. Ostale kategorije ostaju na 199 država, 7.277 reka, 6.441 planini, 1.160 biljaka, 807 životinja i 1.099 predmeta. Broj pitanja u rundama je nepromenjen (57 trojki, 53 spojnice, 57 anagrama, 56 uljeza, 57 misterija, 57 emoji pitanja i 53 zadatka u pikadu).
- Prošlo je svih 13 pokrenutih lokalnih testova, uključujući `scripts/test-gradovi-bugarske.mjs` za oba pisma, početna slova i bodovanje.

### 16. 12. 2026. — Grad, Rumunija

- [Član 2 zakona 351/2001](https://legislatie.just.ro/Public/DetaliiDocument/257237) razvrstava naselja po rangu. U [registru SIRUTA S1 2025](https://data.gov.ro/dataset/fcba1a54-cffd-422c-b3ac-920f63564085/resource/0ab29d86-302c-4cfa-b9b9-fd5c7ff90710/download/siruta_s1_2025.csv) za nivo 2 proverena su 103 grada sa statusom municipiu (tipovi 1, 4 i 9) i 216 sa statusom oraș (tip 2). Bukurešt se računa jednom. Brojevi se slažu sa [pregledom na str. 61](https://ms.gov.ro/media/documents/3_SNDS_2027-2031.pdf#page=61).
- Nazivi su povezani sa [spiskom na srpskom](https://sr.wikipedia.org/wiki/Списак_градова_у_Румунији) prema rumunskom imenu i okrugu. Štefanešti u okruzima Arđeš i Botošani dele jedan odgovor. Od 318 različitih naziva već je bilo 36. Dodata su 282, ukupno 6.438. Ostale kategorije i broj pitanja u svih sedam rundi ostaju kao u prethodnom pregledu.
- [Kluž i Kluž-Napoka](https://bucharest.mfa.gov.rs/mediji/aktivnosti/ambasador-s-tomasevic-u-radnoj-poseti-kluz-napoki) dele jedan ključ. Ploješti i Kalaraši povezani su sa postojećim oblicima [Ploešti](https://www.mg.edu.rs/sr/takmicenja/medjunarodna-takmicenja/rezultati-na-medjunarodnim-takmicenjima/medjunarodna-takmicenja-2026) i [Kalaraš](https://dms.rs/wp-content/themes/dms/library/data/tangenta/tangenta-pdf/2005-06%2043-3.pdf#page=48).
- Oznake u opštoj igri obuhvataju i Slatinu, Roman, [Arad](https://arad.muni.il/phonebook/), [Aleksandriju](https://egymonuments.gov.eg/en/archaeological-sites/alexandria), [Santanu](https://www.ibge.gov.br/cidades-e-estados/ap/santana.html) i Viktoriju na [Sejšelima](https://statehouse.gov.sc/news/6819/appointment-of-mrs-josy-ita-michaud-payet-as-mayor-of-victoria) i u [Kanadi](https://www.victoria.ca/). Oznake prikazuju proverene zemlje i dopunjuju se tokom dalje kontrole.
- Prošlo je svih 15 pokrenutih lokalnih testova, uključujući `scripts/test-gradovi-rumunije.mjs`.

### 16. 12. 2026. — Grad, Albanija

- Prema [zakonu 100/2026, čl. 1–3 i tabelama za 12 okruga](https://qbz.gov.al/pdf/491983b5a5b7102b5739d8a0a141cbc3b2e3d5004eac9f8ea63d648de1ec4888.pdf) za igru je merodavna kolona naselja. Uključena su 72 naselja označena „Qyteti“ i Tirana, čiji su delovi navedeni pojedinačno. Prelazna pravila za lokalne organe do izbora 2027. ne koristimo za bodovanje. Po odluci korisnika izostavljeni su Dropull, Finiq, Pustec i Dukagjin.
- Provereni su [srpski nazivi većih gradova](https://sr.wikipedia.org/wiki/Списак_градова_у_Албанији) i [nazivi u pregledu okruga](https://sr.wikipedia.org/wiki/Административна_подела_Албаније). Za manja mesta bez potvrđenog srpskog oblika primenjena je [transkripcija sa albanskog](https://srpskijezickiatelje.wikidot.com/blog:transkripcija-sa-albanskog-jezika). Prihvaćene varijante čuva `VarijanteGradovaAlbanije`. Kroja i Kruja vrede jedan odgovor.
- Od 73 različita imena devet je već postojalo. Dodata su 64, ukupno 6.502. Ostale kategorije i broj pitanja u sedam rundi ostaju nepromenjeni. Balš (ROU/ALB) i [Patos](https://www.ibge.gov.br/cidades-e-estados/pb/patos) (ALB/BRA) dobijaju oznake u rešenjima. Rešen (ALB) i Resen (MKD) razlikuju se po slovu Š odnosno S. Skopska opština Butel se ne ispravlja u Burel.
- Prošlo je svih 16 pokrenutih lokalnih testova, uključujući `scripts/test-gradovi-albanije.mjs`.

### 16. 12. 2026. — Jezička kontrola gradova pre Grčke

- Po odluci korisnika priznaju se dogovoreni lokalni oblici na odgovarajuće početno slovo. Skopje, Bitola, Koper i Gevgelija prikazuju se kao Skoplje, Bitolj, Kopar i Đevđelija. Bodovanje koristi isti srpski naziv kao i prikaz rešenja. Pogrešan unos ostaje vidljiv.
- Dvojezični službeni nazivi iz [Istre](https://www.istra-istria.hr/hr/upoznaj-zupaniju/zemljopisni-podaci/gradovi-i-opcine/) ostaju varijante. Osnovna imena su Buje, Novigrad, Poreč, Pula, Rovinj, Umag i Vodnjan. Za Albaniju su prema upotrebi u srpskim izvorima usvojeni [Lač](https://www.rts.rs/vesti/region/3754603/rama-hiljade-ljudi-bez-krova-nad-glavom-unisteni-objekti.html) i [Kukeš](https://sr.wikipedia.org/wiki/Кукеш). Za manja mesta bez pojedinačne potvrde ostaju transkripcije.
- Test `scripts/test-gradovi-jezik.mjs` pokriva 971 grad u devet država, 963 različita imena, oba pisma, prikaz i bodovanje. Osam ponovljenih naziva su Loznica, Bjala, Novi Pazar, Štefanešti, Trgovište, Roman, Slatina i Balš. Prošlo je svih 17 pokrenutih lokalnih testova. Baza ostaje na 6.502 naziva. Sledeća je Grčka.

### 16. 12. 2026. — Grad, Grčka

- [Član 8 stav 9 zakona 5314/2026](https://nomosfek.gr/laws/5314/2026/articles/8?t=text&type=1) klasifikuje opštine. Korisnik je za igru odabrao naselja sa strogo više od 20.000 stalnih stanovnika. Iz [popisa ELSTAT 2021](https://www.statistics.gr/2021-census-res-pop-results) uzeti su redovi geografskog nivoa 8 iz [tabele od 29. 3. 2024.](https://www.statistics.gr/documents/20181/17286366/MON_PLI_DHM_OIKISN_2021.xlsx/2b5a5f24-4083-ede5-7201-3c4fb109fb44). U bazi su šifra naselja, srpsko ime i broj stanovnika.
- Izdvojeno je 99 naselja. Nea Jonija u Tesaliji i Atici deli jedan odgovor. Od 98 imena, 16 je već postojalo. Dodata su 82. Uklonjena je Edesa (17.168), a [istorijsko ime turske Urfe](https://www.iranicaonline.org/articles/edessa/) ne nosi zaseban bod. Šanlijurfa ostaje u igri. Sprečeno je pogrešno priznavanje Florine, Nause i drugih naselja ispod praga. Aleksandrija ostaje priznata zbog Rumunije i Egipta.
- [Spisak na srpskom](https://sr.wikipedia.org/wiki/Списак_градова_у_Грчкој) služi za proveru imena. Irakleo u Atici i Iraklion na Kritu ostaju različiti odgovori. [Kukuš i Kilkis](https://www.vojnodelo.mod.gov.rs/pdf_clanci/vojnodelo405/vd-405-2019-71-1-18-Tosic.pdf#page=6) dele bodovanje. Tripoli dobija oznake za Grčku, [Libiju](https://assets.publishing.service.gov.uk/media/67ff9817393a986ec5cf8e17/LBY%2BCPIN%2BSecurity%2Bsituation.pdf#page=15) i [Liban](https://whc.unesco.org/en/tentativelists/6436).
- Baza je porasla sa 6.502 na 6.583 naziva. Pregled obuhvata 1.070 mesta i 1.061 različit naziv u deset država. Broj pitanja i ostale kategorije nisu menjani. Prošlo je svih 18 pokrenutih lokalnih testova, uključujući `scripts/test-gradovi-grcke.mjs` i `scripts/test-gradovi-jezik.mjs`.

### 16. 12. 2026. — Grad, Turska

- Uključeno je svih 81 [pokrajinskih sedišta](https://sr.wikipedia.org/wiki/Вилајети_Турске) po redosledu pokrajinskih šifara. Dodati su Artvin, Tundželi, Bajburt i Ardahan. Za ostala naselja važi strogi prag od preko 20.000 stanovnika u samom mestu.
- [Metodologija TÜİK](https://veriportali.tuik.gov.tr/en/press/53899/metadata) razlikuje 30 pokrajina sa velikim gradskim opštinama. Za ostalu 51 pokrajinu iz [podataka ADNKS za 2025. koje prenosi Topografya](https://github.com/topografya/veri/blob/main/nufus/gostergeler.json) izdvojena su 74 dodatna centra prema polju merkez, bez okolnih sela.
- Za velike opštine pregled je delimičan. Za 118 mesta sačuvani su zbirovi odabranih četvrti kao donja granica broja stanovnika. Podaci za 2025. potiču sa [portala o stanovništvu](https://nufusu.kac.net.tr/veri-kaynagi/) i iz [pregleda za Bodrum](https://trnufus.com/mugla/bodrum). Putanje izvora, imena četvrti i računica su u `scripts/test-gradovi-turske.mjs`. Nastaviti proveru granica gradskih naselja. Činar, Čaldiran, Hasa, Kartepe i Korfez izdvojeni su iz starog spiska dok se ne potvrdi prag za samo naselje.
- Golbaši u pokrajinama Adijaman i Ankara deli jedan odgovor. Ukupno su 273 mesta i 272 imena u Turskoj. Saraj nosi oznaku TUR, Bor SRB/TUR, a Sirt TUR/LBY. Varijante poput Jedrene i Edirne ili Trabzon i Trapezunt dele bodovanje. Za proveru imena korišćeni su [srpski spisak](https://sr.wikipedia.org/wiki/Списак_градова_у_Турској) i [nazivi u upotrebi MSP](https://mfa.gov.rs/lat/spoljna-politika/bilateralna-saradnja/turska/ambasade-konzulati).
- Baza je porasla sa 6.583 na 6.724 naziva. Jezički test pokriva 1.342 zapisa u 11 država i 1.332 različita naziva.

### 17. 12. 2026. — Grad, Turska, drugi pregled

- Dodato je 20 mesta sa više od 20.000 stanovnika u odabranim gradskim četvrtima. [Kula](https://nufusu.kac.kim/manisa/kula-nufusu/) i [Pazardžik](https://nufusu.kac.net.tr/kahramanmaras/pazarcik-nufusu/) dele naziv sa bugarskim gradovima. Oznaka BUL/TUR prikazuje se uz rešenje. Baza je dobila 18 novih naziva i sada ih ima 6.742.
- [Plan centra Korfeza](https://www.korfez.bel.tr/upload/tr/dosya/duyuruyonetimi/435/161_03062022164049-2.pdf#page=1) obuhvata četvrt Mimar Sinan sa [20.724 stanovnika](https://nufusu.kac.kim/kocaeli/korfez-nufusu/). U [izveštaju opštine Kartepe](https://kartepe.bel.tr/uploads/files/meclis/2022/ekim/619NoluKararKrsalMahalleDeiikliiTalebi.pdf#page=1) četvrt Fatih Sultan Mehmet pripada centru i sama ima [23.917 stanovnika](https://nufusu.kac.net.tr/kocaeli/kartepe/fatih-sultan-mehmet-mahallesi/).
- Za [Erdek](https://www.erdek.gov.tr/cografi-yapi) uključeno je samo šest izričito navedenih centralnih četvrti sa [20.056 stanovnika](https://nufusu.kac.net.tr/balikesir/erdek-nufusu/). Za [Kulu u pokrajini Konija](https://kulu.bel.tr/ihale/yol-beton-parke-bordur-doseme-isi-yaptirilacaktir-25-03-2026) izostavljen je udaljeni Omeranli. Za [Bodrum](https://nufusu.kac.net.tr/mugla/bodrum-nufusu/) svih pet četvrti sada je iz iste tabele. Ispravljeni zbir je 22.519.
- Ukupno su evidentirana 293 mesta i 292 naziva u Turskoj. Za Činar, Čaldiran, Hasu, Šile i Derik još nema dovoljno potvrde da sam grad prelazi prag. Spisak za velike opštine ostaje otvoren. Provera jezika obuhvata 1.362 zapisa i 1.350 različitih naziva. Dodate su provere prikaza turskih slova bez zadatog slova u kvizu i zajedničkog bodovanja varijanti.
