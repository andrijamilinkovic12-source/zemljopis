# Plan proširenja baze Zemljopisa

Jedan zahtev „Proširi bazu“ pokreće jedan ciklus od pregleda postojećih podataka do izveštaja o proveri. Ako zahtev precizira oblast, rundu ili broj unosa, prati taj obim. Bez dodatnih smernica pregledaj svih sedam kategorija i svih sedam rundi, pa izaberi jednu celinu koju možeš u potpunosti da proveriš. Ne popunjavaj kvotu sumnjivim unosima.

## Važeća pravila provere odgovora

Ova pravila imaju prednost nad starijim beleškama u dnevniku. Važe za Solo, Multiplayer i slobodan unos u kvizu i dnevnom izazovu.

- Prvo slovo mora biti tačno, uključujući kvačicu i ceo digraf. Oba pisma, velika i mala slova i kanonski ekvivalentni Unicode zapisi daju isti rezultat. LJ, NJ i DŽ su po jedno slovo, bez obzira na način unosa. U ćirilici koriste se Љ, Њ i Џ.
- Do četiri slova traži se tačan zapis. Od pet slova dozvoljava se jedna greška posle prvog slova. To može biti dodavanje, izostavljanje, zamena ili zamena mesta dva susedna slova. Prag se računa prema tačnom nazivu bez razmaka i interpunkcije. Svaka pogrešna ili izostavljena kvačica troši jednu grešku. Na Č prolaze Čacak i Čaćak. Cacak, Nis, Kljuć i Niksic ne prolaze za Čačak, Niš, Ključ i Nikšić.
- DJ i DZ ne zamenjuju Đ i DŽ. Rastavljeni ЛЈ, НЈ i ДЖ se odbijaju. ДЈ i ДЗ mogu predstavljati zasebna slova samo u doslovnom nazivu iz fonda, kao u Мидјат i Лидз. Postojeći nazivi koji doslovno počinju sa DJ ili DZ pripadaju slovu D.
- Tačan zapis ima prednost (Ruse i Ruše, Resen i Rešen). Ispravka je dozvoljena samo kada svi pogoci daju isti bodovni ključ. Kocani se odbija jer su mogući Kočani i Kozani. Ispravka i prihvaćena varijanta dele ključ osnovnog pojma.
- Kviz proverava i ograničenja samog pitanja. U anagramu se slažu sva slova tačnim redom, bez tolerancije na greške. Spojnice, uljez i pikado imaju zasebna pravila.

Regresione provere su u `scripts/test-validacija-odgovora.mjs`, `scripts/test-srpska-slova.mjs` i `scripts/test-tolerancija.mjs`.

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

### 17. 12. 2026. — Pauza u kategoriji Grad

Posle drugog pregleda Turske baza ima 6.742 različita naziva gradova. Sledeća država za proveru je **Mađarska**. Turska ostaje otvorena za dopunu kada se utvrdi broj stanovnika samog naselja za Činar, Čaldiran, Hasu, Šile i Derik. Kula i Pazardžik sada nose BUL/TUR. Ova provera kviza ne menja bazu gradova.

### 17. 12. 2026. — Prvi pregled pitanja Zemljopis kviza

U oba skupa u `server.js` zadržano je ukupno 390 zadataka. Pokreni `node scripts/test-kviz-pitanja.mjs` za proveru svih sedam rundi preko stvarne funkcije za bodovanje. Automatske provere pokrivaju strukturu, jedinstvenost zadataka, oba pisma, priznate odgovore, uparivanje, bodovanje i položaj na karti. Činjenična provera sa izvorima je delimična.

| Runda | Broj | Šta je promenjeno |
| --- | ---: | --- |
| Brzopotezne trojke | 57 | Ispravljeni primeri i precizirani tragovi tamo gde igra koristi zatvoren skup odgovora. Varijante naziva jezera i pustinja dele bod. |
| Geografske spojnice | 53 | Ispravljeni nazivi i smer povezivanja. Razdvojene su nejasne veze vulkana, država, mora i biljnih proizvoda. Test proverava svih 318 zadatih parova i pogrešno pomerena uparivanja. |
| Mutna voda | 57 | Umesto ponovljenih rešenja Amazon, Andi, Kairo i Lima uvedeni su Begej, Tara, Kragujevac i Zrenjanin. Uklonjeno šest varijanti koje nije bilo moguće složiti od ponuđenih slova. |
| Pronađi uljeza | 56 | Pitanja o državama, ostrvima i rekama sada jasnije određuju kriterijum. Server jednom po partiji meša opcije na kopiji pitanja za oba igrača i ažurira indeks rešenja. Prazan izbor ne donosi bod. |
| Ko sam ja? | 57 | Sedam ponovljenih rešenja zamenili su Uvac, Đerdap, Novi Sad, Drina, Niš, Subotica i Fruška gora. Prihvata se i Đerdapska klisura. Ispravljeni tragovi o Kilimandžaru, Savi, Sidneju i drugim pojmovima. |
| Emodži geografija | 57 | Dopunjeni tragovi za gradove, planine i reke. Prikazuje se Najrobi. Prihvataju se i Nairobi, Karta za Mapu i Nijagarini vodopadi za Nijagarine slapove. |
| Geografski pikado | 53 | Drugi Pariz zamenjen je Somborom. Ispravljena uputstva i padeži. Prizren ostaje u kategoriji Naselja. |

#### Izvori za proverene grupe

- Za reke, klisure i planine korišćeni su [Drina](https://pomorski.lzmk.hr/clanak/drina), [Uvac](https://www.serbia.travel/sr-lat/stories-items/nebo-je-ovih-dana-prometno/), [Đerdap](https://npdjerdap.rs/o-parku/?pismo=lat), [Tara](https://www.serbia.travel/sr-lat/tara/), [sliv Save](https://www.icpdr.org/danube-basin/sub-basins/sava-basin), [Dunav](https://www.icpdr.org/danube-basin/danube-river-basin/danube-river-basin-overview-map).
- Za gradove i domaće znamenitosti korišćeni su [istorijska imena Zrenjanina](https://starisajt.zrenjanin.rs/sr-lat/o-gradu/cinjenice/ime-grada), [Niš](https://www.serbia.travel/sr-lat/stories-items/boem-koji-zna-da-zivi/), [Palić](https://www.serbia.travel/sr-lat/palic/), [Sombor](https://www.serbia.travel/tr/sombor/), [položaj Sombora](https://www.geonames.org/3190342).
- Za sporne tragove i parove korišćeni su [vulkanske kupe Kilimandžara](https://education.nationalgeographic.org/resource/kilimanjaro/), [Sidnej](https://www.nsw.gov.au/about-nsw/key-facts-about-nsw), [grb Slovenije](https://www.gov.si/en/topics/national-symbols/), [Zanzibar](https://documents1.worldbank.org/curated/en/099091124135020815/pdf/P169561-114e908f-bf1b-4c4b-8247-227e49c6dd33.pdf#page=17), [fado](https://ich.unesco.org/en/RL/fado-00563), [Viktorijini slapovi](https://whc.unesco.org/en/list/509), [Laptevsko more](https://pomorski.lzmk.hr/clanak/laptevsko-more), [Teide](https://whc.unesco.org/en/list/1258/), [kakao u Ekvadoru](https://whc.unesco.org/en/tentativelists/7003/), [arabika u Etiopiji](https://www.unesco.org/en/mab/kafa), [Bridžtaun](https://whc.unesco.org/en/list/1376/).

#### Sledeća provera kviza

Prvo proveriti alternativna uparivanja u Spojnicama, posebno kada postoji više mogućih veza sa istom državom, pa nastaviti proveru tragova prema izvorima. Za svaku izmenu proveriti prikaz zadatka i objašnjenja u igri. Za Pikado su koordinate na kartama Srbije, Francuske i Italije procenjene prema položajima poznatih gradova i prilagođene konturi. Test čita SVG i proverava da li je cilj na kopnu. Za potvrdu preciznosti potrebno je nezavisno proveriti projekcije i stvarne koordinate svih ciljeva.

### 17. 12. 2026. — Proširenje kviza, Srbija

Dodato je po pet zadataka svakoj rundi u `KVIZ_DODATNA_PITANJA` u `server.js`. Baza ima 425 zadataka umesto 390. Broj zadataka po partiji, vreme i bodovanje ostali su isti. Prethodna beleška o nastavku provere gradova u Mađarskoj i dalje važi.

- **Brzopotezne trojke (62)** koriste nove kombinacije gradova na Č, reka na B, planina na R, biljaka na H i životinja na J. Primeri su iz već prihvaćenih pojmova u `www/bazapodataka.js`. Nema ograničenja na teritoriju Srbije za odgovore igrača.
- **Geografske spojnice (58)** sadrže 30 novih parova. Izvori za okruge, vrhove, akumulacije i pritoke su [Uredba o upravnim okruzima](https://www.paragraf.rs/propisi/uredba_o_upravnim_okruzima.html), [planine i vrhovi](https://www.duhkojihoda.com/planine-srbije/), [RZS, jezera i reke](https://publikacije.stat.gov.rs/G2026/PdfE/G20262059.pdf#page=18), [RZS, pritoke](https://publikacije.stat.gov.rs/G2026/PdfE/G20262059.pdf#page=19), [ušće Ibra](https://www.serbia.travel/sr-lat/kraljevo/). Veze između gradova i reka proverene su prema izvorima za [gradove Srbije](https://www.serbia.travel/wp-content/uploads/2025/12/11-GRADOVI-SRBIJE.pdf#page=3), [Užice](https://www.serbia.travel/sr-lat/uzice/), [Pirot](https://www.serbia.travel/sr-lat/pirot/), [Leskovac](https://novi.gradleskovac.org/wp-content/uploads/2025/01/Polugodisnji-izvestaj-VODA-Leskovac-JANUAR-JUL-2024-Miphem.pdf#page=4), [Valjevo](https://www.arhiva.srbija.gov.rs/cms/view.php?id=1040).
- **Mutna voda (62)** dobila je rešenja Nišava, Radan, Sirogojno, Smederevo i Palić. Izvori su [Sićevačka klisura](https://www.serbia.travel/sr-lat/sicevacka-klisura/), [Đavolja varoš](https://www.serbia.travel/sr-lat/djavolja-varos/), [Staro selo](https://www.serbia.travel/sr-lat/stories-items/ukus-tradicije-i-toplina-proslosti/), [Smederevska tvrđava](https://www.serbia.travel/wp-content/uploads/2025/12/11-GRADOVI-SRBIJE.pdf#page=52), [Palić](https://www.serbia.travel/sr-lat/palic/).
- **Pronađi uljeza (61)** obuhvata Banat, gradove na Dunavu, nastanak jezera, pritoke Save i granice Srbije. Korišćeni su podaci o jezerima iz prethodnih stavki i [Bačka i Banat](https://www.serbia.travel/wp-content/uploads/2025/12/11-GRADOVI-SRBIJE.pdf#page=36), [Dunav](https://www.serbia.travel/wp-content/uploads/2025/03/01-OPSTA-BROSURA-srp.pdf#page=18), [sliv Save](https://www.icpdr.org/danube-basin/sub-basins/sava-basin), [granice Srbije](https://publikacije.stat.gov.rs/G2025/Pdf/G20252058.pdf#page=16).
- **Ko sam ja? (62)** donosi 15 tragova. Izvori za rešenja su [Kikinda](https://www.serbia.travel/sr-lat/events/sovembar-mesec-sova/), [mamut Kika](https://www.serbia.travel/tr/kikindadaki-ulusal-muze/), [Vlasinsko jezero](https://www.serbia.travel/sr-lat/vlasinsko-jezero/), [Golubačka tvrđava](https://www.serbia.travel/sr-lat/golubacka-tvrdjava/), [Tvrđava Golubački grad](https://tvrdjavagolubackigrad.rs/), [Deliblatska peščara](https://www.serbia.travel/sr-lat/deliblatska-pescara/), [Sremska Mitrovica](https://www.serbia.travel/files/52%20Vikenda_SRP_2023.pdf#page=19).
- **Emodži geografija (62)** povezuje mesta sa zanatima, manifestacijama i znamenitostima. Izvori su [Pirot](https://www.serbia.travel/sr-lat/stories-items/pirot-grad-ukusa-sare-i-price/), [Guča](https://www.serbia.travel/sr-lat/bilten/vreme-za-trubu/), [Vrnjačka Banja](https://www.serbia.travel/sr-lat/stories-items/banja-u-bojama-celog-sveta/), [Mokra Gora](https://www.serbia.travel/sr-lat/nacionalni-park-tara/), [Zaječar](https://www.serbia.travel/sr-lat/news/gitarijada-zajecar-od-27-do-29-avgusta-2026-godine/).
- **Geografski pikado (58)** dobio je Valjevo, Kraljevo, Kruševac, Leskovac i Zaječar. Koordinate su upoređene u [GeoLocatify](https://www.geolocatify.com/place/serbia.html) i [CountryCoordinate](https://www.countrycoordinate.com/country-serbia/). Položaji na SVG karti su približni. Izračunati su pomoću postojećih ciljeva za Beograd, Novi Sad, Niš i Kragujevac.

Svih 26 pokrenutih testova je prošlo. `scripts/test-kviz-pitanja.mjs` proverava svih 425 zadataka, a za nove ciljeve i odstupanje od procenjenog položaja. Čačak, Чачак i Cacak donose jedan bod zajedno. Cetinje i Ćuprija se odbijaju za slovo Č.

### 17. 12. 2026. — Druga dopuna kviza, Srbija

U svih sedam rundi dodato je po pet zadataka. Baza je porasla sa 425 na 460 zadataka. Broj pitanja u jednoj partiji i pravila bodovanja ostali su isti.

- **Brzopotezne trojke (67)** traže tačno određene pojmove prema tragovima. Sedišta okruga, pritoke, vrhovi i pećine provereni su prema izvorima [Uredba o upravnim okruzima](https://www.paragraf.rs/propisi/uredba_o_upravnim_okruzima.html), [Republički zavod za statistiku](https://publikacije.stat.gov.rs/G2025/pdf/G20252058.pdf#page=18), [planine i vrhovi](https://www.duhkojihoda.com/planine-srbije/), [Đavolja varoš](https://www.serbia.travel/sr-lat/djavolja-varos/), [Rajkova pećina](https://www.serbia.travel/sr-lat/rajkova-pecina/), [Resavska pećina](https://www.serbia.travel/sr-lat/stories-items/tajne-ispod-povrsine/), [Risovačka pećina](https://www.serbia.travel/sr-lat/risovacka-pecina/).
- **Geografske spojnice (63)** donose 30 veza između nalazišta, manastira, crkava, pećina, znamenitosti, naselja i upravnih okruga. Pored uredbe i izvora iz prethodne dopune korišćeni su [arheološka nalazišta](https://www.old.serbia.travel/sr/vidi-srbiju/kultura/arheoloska-nalazista), [karta kulturne baštine](https://www.serbia.travel/wp-content/uploads/2025/03/03-KULTURNI-MOZAIK-eng.pdf#page=4), [Mileševa](https://www.serbia.travel/sr-lat/stories-items/beli-andjeo-tisina-u-pokretu-simbol-vecnosti/), [Sopoćani](https://www.serbia.travel/sr-lat/novi-pazar/), [Žiča](https://www.serbia.travel/sr-lat/kraljevo/), [Ravanica](https://www.old.serbia.travel/files/52%20Vikenda_SRP_2023.pdf#page=38), [Lazarica](https://www.old.serbia.travel/files/52%20Vikenda_SRP_2023.pdf#page=37), [pećine Srbije](https://www.serbia.travel/sr-lat/bilten/sidite-u-utrobu-zemlje/), [Zlotske pećine](https://www.serbia.travel/tr/zlot-magaralari/), [Tršić](https://www.serbia.travel/wp-content/uploads/2025/12/11-GRADOVI-SRBIJE.pdf#page=54), [Petrovaradinska tvrđava](https://www.serbia.travel/sr-lat/petrovaradinska-tvrdjava/).
- **Mutna voda (67)** dobila je rešenja [Maglič](https://www.serbia.travel/sr-lat/maglic/), [Sopotnica](https://www.serbia.travel/files/52%20Vikenda_SRP_2023.pdf#page=30), [Ovčar](https://www.old.serbia.travel/sr/blog/40), [Oplenac](https://www.old.serbia.travel/files/52%20Vikenda_SRP_2023.pdf#page=20), [Tamiš](https://www.serbia.travel/files/52%20Vikenda_SRP_2023.pdf#page=16).
- **Pronađi uljeza (66)** obuhvata [tvrđave](https://www.serbia.travel/sr-lat/kultura/tvrdjave/), upravne okruge, praistorijski [Lepenski Vir](https://www.serbia.travel/sr-lat/lepenski-vir/) i jezera na [Drini](https://www.serbia.travel/sr-lat/drina/) i [Limu](https://publikacije.stat.gov.rs/G2026/PdfE/G20262059.pdf#page=18).
- **Ko sam ja? (67)** ima 15 novih tragova. Izvori su [Zasavica](https://www.serbia.travel/sr-lat/sremska-mitrovica/), [Vrelo](https://www.old.serbia.travel/sr/blog/27), [Manasija](https://www.serbia.travel/sr-lat/stories-items/kada-su-knjige-pisane-rukom/), [Gamzigrad](https://www.serbia.travel/sr-lat/gamzigrad/), [Stopića pećina](https://www.zlatibor.org.rs/sr/sta-videti/atrakcije/stopica-pecina/). Prihvataju se i Resava za Manasiju i Feliks Romulijana za Gamzigrad.
- **Emodži geografija (67)** povezuje simbole i lokalne tragove. Izvori su [Zlakusa](https://ich.unesco.org/en/Decisions/15.COM/8.b.5), [Kovačica](https://ich.unesco.org/en/RL/naive-painting-practices-of-kovaica-02104), [Negotin](https://www.serbia.travel/sr-lat/events/mokranjcevi-dani/), [Bajina Bašta](https://www.old.serbia.travel/sr/blog/27), [vidikovci Tare](https://www.serbia.travel/sr-lat/nacionalni-park-tara/), [poreklo naziva Banjska stena](https://commons.wikimedia.org/wiki/File%3AVidikovac_Banjska_stena_NP_Tara.jpg).
- **Geografski pikado (63)** dobio je Kikindu, Šabac, Pirot, Jagodinu i Bor. [Geografske koordinate](https://www.geolocatify.com/place/serbia.html) prenete su na kartu Srbije istom približnom linearnom projekcijom kao u prethodnoj dopuni. Test proverava odstupanje od projekcije i položaj unutar konture karte.

Prošlo je svih 26 pokrenutih testova. U `scripts/test-kviz-pitanja.mjs` dodatno je provereno da se priznaju odgovori na ćirilici obrnutim redom, da se odbiju pojmovi koji zadovoljavaju samo početno slovo i da se varijante naziva pećina boduju jednom.

## Zemljopis kviz — ostale zemlje bivše Jugoslavije

Dodato je po pet zadataka u svih sedam rundi, ukupno 35. Baza sada ima 495 zadataka. Brojevi u zagradama označavaju ukupan broj zadataka u rundi.

- **Brzopotezne trojke (72)** koriste postojeće proverene spiskove gradova u `www/bazapodataka.js`. Za Bosnu i Hercegovinu i Crnu Goru traži se B, za Hrvatsku V, a za Sloveniju i Severnu Makedoniju K. Priznaje se svaki grad sa odgovarajućeg spiska na traženo slovo. Varijante istog imena donose jedan bod.
- **Geografske spojnice (68)** imaju 30 novih parova. Izvori za reke su [Slovenija](https://www.slovenia.info/en/stories/cities-places-and-spaces-for-people), [Bihać](https://enciklopedija.hr/clanak/bihac-grad), [Zenica](https://www.enciklopedija.hr/clanak/zenica), [Mostar](https://www.enciklopedija.hr/Clanak/mostar?handler=ButtonSnimi), [Banja Luka](https://enciklopedija.hr/clanak/banja-luka), [Trebinje](https://visitbih.ba/en/trebinje-a-beautiful-bridge-with-two-names/), [Višegrad](https://whc.unesco.org/en/list/1260/). Za hrvatska ostrva korišćeni su [Brač](https://enciklopedija.hr/clanak/brac-otok), [Vis](https://www.enciklopedija.hr/clanak/vis-otok), [Vela Luka](https://www.enciklopedija.hr/clanak/vela-luka), [Novalja](https://www.enciklopedija.hr/clanak/novalja), [Lopar](https://www.enciklopedija.hr/clanak/lopar), [Krk](https://enciklopedija.hr/clanak/krk-otok). Izvori za znamenitosti su [Lovćen](https://www.montenegro.travel/en/unique-montenegro/national-parks-of-montenegro/lovcen-national-park), [Biogradska gora](https://www.montenegro.travel/en/unique-montenegro/national-parks-of-montenegro/national-park-biogradska-gora), [Perast](https://www.montenegro.travel/uploads/brochures/Panoramic%20Roads/ENG/Map-Sea-and-Heights.pdf#page=2), [Cetinje](https://www.montenegro.travel/en/unique-montenegro/cities-of-montenegro/the-old-royal-capital-of-cetinje), [Ulcinj](https://www.montenegro.travel/uploads/2_BUSINESS/content/MEGAJAHTE_ENG.pdf#page=13), [Durmitor](https://www.montenegro.travel/uploads/brochures/Panoramic%20Roads/MNE/mapa-durmitorski-prsten.pdf#page=1), [Pula](https://visitbrinje.croatia.hr/en-gb/culture-and-arts/legends/a-magical-night-in-pula-when-the-arena-was-built), [Sarajevo](https://www.visitsarajevo.ba/bs/top-atrakcije/), [Ljubljana](https://www.slovenia.info/en/places-to-go/regions/ljubljana-central-slovenia/ljubljana), [Prilep](https://www.enciklopedija.hr/clanak/prilep), [Bar](https://www.montenegro.travel/en/plan-your-stay-in-montenegro/useful-tips-and-facts/facts-about-montenegro).
- **Mutna voda (72)** donosi anagrame uz tragove iz izvora [Struga](https://www.enciklopedija.hr/clanak/struga), [Baba i Pelister](https://www.enciklopedija.hr/clanak/baba-sjeverna-makedonija), [Blagaj](https://visitbih.ba/blagaj-magnet-za-turiste-iz-cijelog-svijeta/), [Lipica](https://www.slovenia.info/en/places-to-go/attractions/lipica), [Mljetska jezera](https://enciklopedija.hr/clanak/mljetska-jezera).
- **Pronađi uljeza (71)** obuhvata [parkove Crne Gore](https://www.montenegro.travel/en/unique-montenegro/national-parks-of-montenegro), [slovenačku obalu](https://enciklopedija.hr/clanak/slovensko-primorje), [hrvatske parkove](https://visitkrasic.croatia.hr/hr-hr/nautika/u-labirintu-ljepote), [Dojransko jezero](https://www.enciklopedija.hr/clanak/dojransko-jezero), [Ohridsku oblast](https://whc.unesco.org/document/157211#page=1), [Jablanicu](https://www.enciklopedija.hr/clanak/jablanica-grad), [Neretvu](https://enciklopedija.hr/clanak/neretva-rijeka), [Jajce](https://visitbih.ba/en/jajce-open-air-museum/).
- **Ko sam ja (72)** ima po tri traga za svaki novi pojam. Izvori su [Bled](https://www.slovenia.info/en/places-to-go/regions/alpine-slovenia/bled), [Jajce](https://visitbih.ba/en/jajce-open-air-museum/), [Postojnska jama](https://www.slovenia.info/en/places-to-go/attractions/postojna-cave), [Split](https://whc.unesco.org/en/statesparties/HR/), [Kruševo](https://macedonia-timeless.com/mac/aktivnosti/turi/gradskituri/krushevo).
- **Emodži geografija (72)** koristi lokalne znamenitosti i tradicije. Izvori su [Piran](https://www.slovenia.info/en/places-to-go/attractions/piran-and-salt-pans), [Maribor](https://www.slovenia.info/en/places-to-go/attractions/world-s-oldest-vine), [Idrija](https://www.slovenia.info/en/stories/dark-secrets-of-slovenia-s-urban-history), [Sveti Stefan](https://budva.travel/attraction/37) i [Tuzla](https://visitbih.ba/najpopularnije-rijeke-i-jezera-u-bih-za-kupanje/).
- **Geografski pikado (68)** koristi postojeće karte [Hrvatske](https://www.geolocatify.com/place/croatia.html) za Osijek, Karlovac i Varaždin i [Severne Makedonije](https://www.geonames.org/MK/largest-cities-in-north-macedonia.html) za Kumanovo i Bitolj. Položaji su približni. Test proverava Merkatorovu projekciju u odnosu na Zagreb i Skoplje i da li se ciljevi nalaze unutar kontura karata.

Provera u `scripts/test-kviz-pitanja.mjs` obuhvata i mešanje država, ćirilicu, izostavljanje dijakritika, grešku u dužem nazivu i dvostruki unos istog grada.

## Zemljopis kviz — priroda zemalja bivše Jugoslavije

Dodato je 35 zadataka, po pet u svakoj rundi. Baza sada ima 530 zadataka. U nastavku su ukupni brojevi za svaku rundu i izvori za proveru.

- **Brzopotezne trojke (77)** imaju po tri traga. Za jezera se priznaju i kraći oblici. Za reke se proverava i da li je pojam na spisku rešenja baš tog pitanja. Izvori su [Bledsko](https://www.enciklopedija.hr/clanak/bledsko-jezero), [Bohinjsko](https://www.enciklopedija.hr/clanak/bohinjsko-jezero), [Biogradsko](https://www.montenegro.travel/uploads/brochures/Seoska%20domacinstva/Nove%20brosure/Brosura_za_seoska_domacinstva_MNE_2023_final.pdf#page=2), [Plavsko](https://www.enciklopedija.hr/clanak/plavsko-jezero), [Pivsko](https://parkpiva.com/listing/pivsko-jezero/), [Prespansko](https://www.enciklopedija.hr/clanak/prespansko-jezero), [Kornat](https://enciklopedija.hr/clanak/kornat), [Soča](https://www.slovenia.info/en/places-to-go/attractions/soca-valley), [Savinja](https://enciklopedija.hr/clanak/zidani-most), [Miljacka](https://www.enciklopedija.hr/clanak/miljacka), [Morača](https://www.enciklopedija.hr/clanak/moraca), [Mura](https://enciklopedija.hr/clanak/mura).
- **Geografske spojnice (73)** donose 30 parova. Pritoke su proverene prema člancima [Kupa](https://enciklopedija.hr/clanak/kupa), [Bosna](https://www.enciklopedija.hr/clanak/bosna), [Neretva](https://enciklopedija.hr/clanak/neretva-rijeka), [Bregalnica](https://www.enciklopedija.hr/clanak/bregalnica), [Sava](https://www.enciklopedija.hr/Clanak/sava?handler=ButtonSnimi), [Lim](https://enciklopedija.hr/clanak/lim-rijeka). Za vrhove su korišćeni [Velebit](https://enciklopedija.hr/Clanak/velebit?handler=ButtonSnimi), [Biokovo](https://www.enciklopedija.hr/Clanak/biokovo?handler=ButtonSnimi), [Učka](https://enciklopedija.hr/clanak/ucka), [Durmitor](https://enciklopedija.hr/clanak/durmitor), [Lovćen](https://enciklopedija.hr/clanak/lovcen), [Slovenija](https://www.enciklopedija.hr/clanak/slovenija), [Vis](https://www.enciklopedija.hr/Clanak/vis-otok?handler=ButtonSnimi), [Krk](https://enciklopedija.hr/clanak/krk-otok), [Brač](https://www.enciklopedija.hr/clanak/brac-otok), [Pag](https://enciklopedija.hr/clanak/pag-otok), [Rab](https://enciklopedija.hr/clanak/rab-otok), [Lošinj](https://www.enciklopedija.hr/Clanak/losinj?handler=ButtonSnimi). Dodatni izvori za vodopade, reke i jezera su [Štrbački buk](https://aerodrom.ba/lokacije/strbacki-buk), [Kravica](https://kravica.ba/za-posjetitelje/), [Krka](https://npkrka.hr/hr/2026/04/30/istrazivanje-stanja-i-sastava-makrozoobentosa-sedrenih-barijera-rijeke-krke/), [Treska](https://enciklopedija.hr/clanak/treska), [Skadarsko jezero](https://www.enciklopedija.hr/clanak/skadarsko-jezero), [Ohridsko jezero](https://www.enciklopedija.hr/clanak/ohridsko-jezero), [jezera Slovenije](https://www.slovenia.info/en/things-to-do/discover-nature/lakes-rivers-waterfalls/lakes).
- **Mutna voda (77)** koristi tragove iz članaka [Korana](https://www.enciklopedija.hr/clanak/korana), [Dinara](https://www.enciklopedija.hr/clanak/dinara), [Istra](https://enciklopedija.hr/clanak/istra-poluotok), [Zrmanja](https://www.enciklopedija.hr/clanak/zrmanja), [Pivska planina](https://www.enciklopedija.hr/clanak/pivska-planina).
- **Pronađi uljeza (76)** obuhvata [vodopade Krke](https://npkrka.hr/hr/prirodna-bastina/slapovi/manojlovacki-slap/), [Kornate](https://enciklopedija.hr/clanak/kornatski-otoci), [pritoke Kupe](https://enciklopedija.hr/clanak/kupa), [Plitvička jezera](https://np-plitvicka-jezera.hr/wp-content/uploads/2023/04/Vodic-za-vodice.pdf#page=114), [vodopade Slovenije](https://www.slovenia.info/en/things-to-do/discover-nature/lakes-rivers-waterfalls/waterfalls).
- **Ko sam ja (77)** ima po tri traga za pojmove [Vardar](https://enciklopedija.hr/clanak/vardar), [Boka kotorska](https://enciklopedija.hr/clanak/boka-kotorska), [Perućica](https://aerodrom.ba/lokacije/perucica), [Soča](https://enciklopedija.hr/clanak/soca), [Cerkničko jezero](https://www.slovenia.info/en/things-to-do/discover-nature/lakes-rivers-waterfalls/lakes).
- **Emodži geografija (77)** povezuje simbole i tragove za pojmove [Trebević](https://www.enciklopedija.hr/clanak/trebevic), [Vintgar](https://www.slovenia.info/uploads/publikacije/Slovenija%20na%20prostem/2024/2024_ENG_Slovenia_Outdoor_My_way_of_moving_in_nature.pdf#page=15), [Pelješac](https://enciklopedija.hr/clanak/peljesac), [Pivka](https://www.enciklopedija.hr/clanak/postojnska-jama), [Skadarsko jezero](https://www.montenegro.travel/uploads/brochures/Panoramic%20Roads/MNE/mapa-more-i-visine.pdf#page=2).
- **Geografski pikado (73)** ima pet novih ciljeva na postojećim kartama. Korišćene su koordinate za [Kozjak](https://pmc.ncbi.nlm.nih.gov/articles/PMC7082377/), [Sljeme](https://www.peakbagger.com/peak.aspx?pid=27541), [Ivačku glavu](https://sviportali.com.hr/vrh-papuk-ivacka-glava/), [Matku](https://en.wikipedia.org/wiki/Matka_%28lake%29), [Mavrovsko jezero](https://en.wikipedia.org/wiki/Mavrovo_Lake). Za jezera se boduje udaljenost od jedne odabrane tačke na karti. Položaji su približni.

U `scripts/test-kviz-pitanja.mjs` provereni su projekcija i položaj ciljeva unutar kontura, varijante naziva i bodovanje na oba pisma. U trojkama se Morava ne priznaje umesto Morače, a arhipelag Kornati ne priznaje se kao ostrvo Kornat.

## Kriterijum težine za naredne dopune kviza

Za Srbiju i zemlje bivše Jugoslavije mogu se koristiti detaljnija pitanja o lokalnoj geografiji. Za ostale zemlje birati pojmove koje igrači mogu znati iz opšte kulture, škole, putovanja ili vesti. Teže pitanje može da poveže više poznatih činjenica. Izbegavati zadatke koji se svode na pamćenje imena slabo poznatog sela, pećine ili jezera. Pre prihvatanja proveriti da li igrač iz tragova može da zaključi odgovor. U Trojkama to važi za sva tri tražena odgovora, a u Pikadu uz zahtevnije ciljeve dati geografsku smernicu.

## Zemljopis kviz — Bugarska, Rumunija, Grčka, Albanija i Turska

Po pet novih zadataka u svih sedam rundi podiglo je ukupan broj sa 530 na 565.

- **Brzopotezne trojke (82)** povezuju poznate gradove i ostrva sa konkretnim tragovima. Lokalni i srpski naziv istog grada vrede jedan bod zajedno. Izvori su [Solun](https://www.enciklopedija.hr/clanak/solun), [Antalija](https://www.enciklopedija.hr/clanak/antalya), [Temišvar](https://www.enciklopedija.hr/clanak/temisvar), [Trst](https://enciklopedija.hr/clanak/trst-grad), [Krf](https://www.mod.gov.rs/lat/16996/srpska-vojska-na-krfu16996), [Krit](https://enciklopedija.hr/clanak/kreta), [Nikozija](https://enciklopedija.hr/Clanak/nikozija?handler=ButtonSnimi).
- **Geografske spojnice (78)** imaju 30 novih parova o gradovima, znamenitostima, zastavama, morima i [nacionalnim internet domenima](https://www.iana.org/domains/root/db). Izvori su [Sofija](https://www.visitsofia.bg/images/Event_Planners_Guide_Sofia_2026-2027.pdf#page=11), [Bukurešt](https://enciklopedija.hr/clanak/bukurest), [Tirana](https://akt.gov.al/en/attractions/Skanderbeg-Square/), [Solun](https://www.visitgreece.gr/en/experiences/culture/fortifications/the-white-tower), [Ankara](https://goturkiye.com/branding/press-releases/turkiyes-capital-city-ankara-has-many-hidden-treasures-to-explore), [Istanbul](https://whc.unesco.org/en/list/356), [Bugarska](https://www.gov.bg/index.php/en/About-Bulgaria/NATIONAL-SYMBOLS/Bulgaria%E2%80%99s-National-Flag), [Rumunija](https://www.mai.gov.ro/mesajul-ministrului-afacerilor-interne-catalin-predoiu-cu-ocazia-zilei-drapelului-national-al-romaniei/), [Grčka](https://www.mfa.gr/missionsabroad/en/about-greece/government-and-politics/state-symbols.html), [Turska](https://www.tccb.gov.tr/en/presidency/turkishflag/), [Bosfor](https://enciklopedija.hr/clanak/bospor), [Dardaneli](https://enciklopedija.hr/clanak/dardaneli).
- **Mutna voda (82)** koristi tragove iz izvora [Musala](https://www.enciklopedija.hr/clanak/rila), [Karpati](https://www.enciklopedija.hr/clanak/transilvanija), [Drim](https://enciklopedija.hr/clanak/drim), [Korintski kanal](https://www.visitgreece.gr/en/experiences/nature/volcanoes/corinth-canal), [Bosfor](https://enciklopedija.hr/clanak/bospor).
- **Pronađi uljeza (81)** proverava obale, granice, ostrva i tok Dunava. Izvori su [Crno more](https://enciklopedija.hr/clanak/crno-more), [Dunav](https://enciklopedija.hr/clanak/dunav), [Grčka](https://www.enciklopedija.hr/clanak/grcka), [Albanija](https://enciklopedija.hr/clanak/albanija-dr%C5%BEava), [Turska](https://www.enciklopedija.hr/clanak/turska).
- **Ko sam ja (82)** ima postepeno lakše tragove za [Transilvaniju](https://www.enciklopedija.hr/clanak/transilvanija), [Halkidiki](https://www.visitgreece.gr/en/mainland/central-macedonia/halkidiki), [Kapadokiju](https://whc.unesco.org/en/list/357), [Rilu](https://whc.unesco.org/en/list/216), [Albaniju](https://albania.al/wp-content/uploads/2019/08/DISCOVER-ALBANIA-compressed.pdf#page=10).
- **Emodži geografija (82)** koristi poznata skijališta, znamenitosti i mitologiju. Izvori su [Bansko](https://bulgariatravel.org/wp-content/uploads/2020/04/winter_tourismus.pdf#page=7), [zamak Bran](https://bran-castle.com/pages/history), [delta Dunava](https://whc.unesco.org/en/list/588/), [Meteori](https://whc.unesco.org/en/list/455), [Pamukale](https://goturkiye.com/blog/pamukkale-travertines-characteristics), [Olimp](https://www.visitgreece.gr/experiences/nature/mountains/mount-olympus/). Zamak Bran je trag za Rumuniju. Igrač ne mora da zna ime zamka.
- **Geografski pikado (78)** koristi koordinate za Temišvar, Brašov i Kluž-Napoku iz [GeoNames za Rumuniju](https://www.geonames.org/RO/largest-cities-in-romania.html) i za Solun i Larisu iz [GeoNames za Grčku](https://www.geonames.org/GR/largest-cities-in-greece.html). Položaji su izračunati prema granicama Natural Earth i projekciji iz `tools/generate_country_dartboard_maps.py`. Test proverava projekciju, konture i prisustvo smernice u pitanju koje dobija igrač.

### 18. 12. 2026. — Predmet na svih 30 slova

Dodato je 80 osnovnih naziva i 12 prihvaćenih varijanti. Broj predmeta je porastao sa 1.099 na 1.179, a spisak alijasa sa 148 na 160. [Pregled po slovima, izvori i odluke](PREDMETI-2026-12-18.md) obuhvata i razloge za izostavljanje duplikata. Svako slovo dobilo je najmanje dva nova predmeta. Najmanje osnovnih naziva i dalje ima Nj (3).

Ostale kategorije ostaju na 199 država, 6.742 grada, 7.277 reka, 6.441 planini, 1.160 biljaka i 807 životinja. Kviz ostaje na 565 zadataka (82, 78, 82, 81, 82, 82 i 78 redom). Prošlo je svih 27 pokrenutih testova, uključujući `scripts/test-predmeti.mjs` za oba pisma, početna slova, dijakritike, sinonime i toleranciju grešaka.

## 31/65 — Integritet kategorija, opcija B

Stanje posle kontrole rečnika u `www/bazapodataka.js`. Brojevi su po kategoriji. Referentne veze obuhvataju i dozvoljene varijante. Za bodovanje su merodavni osnovni nazivi i izričito dozvoljeni oblici, uz postojeću proveru greške.

| Kategorija | Osnovni | Dozvoljene varijante | Sve veze | Puno preslovljavanje | Ostaju strana slova |
|---|---:|---:|---:|---:|---:|
| Država | 199 | 12 | 12 | 211 | 0 |
| Grad | 6.644 | 138 | 2.615 | 6.161 | 621 |
| Reka | 6.952 | 0 | 3.554 | 4.992 | 1.960 |
| Planina | 6.283 | 0 | 128 | 5.147 | 1.136 |
| Biljka | 1.156 | 140 | 141 | 1.293 | 3 |
| Životinja | 807 | 74 | 75 | 881 | 0 |
| Predmet | 1.179 | 12 | 160 | 1.191 | 0 |
| Ukupno | 23.220 | 376 | 6.685 | 19.876 | 3.720 |

### Poreklo i očuvanje podataka

[Arhiva 31](INTEGRITET-31.json) čuva 580 izvornih naziva sa nedostupnim početnim znakom i svih 188 povezanih izvornih veza za reke. Izvan aktivnog izbora ostaju 95 gradova, 325 reka i 158 planina do potvrde identiteta i srpskog oblika. Dve potvrđene zamene su upisane u odeljku `potvrdjeni`.

- Wrexham → Reksam. [Britanska lista gradova](https://www.gov.uk/government/publications/list-of-cities/list-of-cities-html) potvrđuje status, a [RTS](https://rts.rs/magazin/svet-poznatih/5121170/zasto-holivudski-glumci-hrle-u-velski-gradic-reksam.html) naziv.
- Wisconsin → Viskonsin. [Wisconsin DNR](https://dnr.wisconsin.gov/topic/lands/lowerwisconsin/about) opisuje reku, a [Poreklo](https://www.poreklo.rs/2024/01/24/poreklo-naziva-50-saveznih-drzava-sad-deo-drugi/?script=lat) izričito navodi srpski naziv reke.

Odvojeni spisak `stranaSlova` evidentira 3.669 ranije dostupnih osnovnih zapisa i 51 varijantu sa slovima van srpske latinice. Radi očuvanja odgovora ostaju dostupni u izvornom zapisu. Mešoviti unos ne dokazuje potpunu ćiriličku dostupnost. Ni potpuno preslovljavanje samo po sebi ne potvrđuje pravopis ili identitet. Sedam varijanti turskih gradova na Y ostaje u referentnoj mapi, uz postojeće osnovne nazive na J.

### Bodovni ključevi i izuzeci

- MEXICO CITY vodi direktno na MEKSIKO u kategoriji Grad. MEKSIKO SITI ostaje prihvaćen pod istim ključem. [Ministarstvo spoljnih poslova](https://mfa.gov.rs/en/node/11790) koristi oblik Meksiko Siti. Kategorija Država je zasebna.
- ABBOTSFORD deli ključ sa postojećim ABOTSFORD. Uklonjena je veza PRINCE GEORGE → ABBOTSFORD jer su to različiti gradovi prema izvorima [Abotsforda](https://www.abbotsford.ca/people-community/diversity) i [Prins Džordža](https://www.princegeorge.ca/sites/default/files/2023-01/SGOG_Downtown%20Prince%20George_CP_lowres_web.pdf). Izvorni odnos ostaje u arhivi, bez novog odgovora.
- UMÁN vodi na UMAN. UMANJ ostaje samostalan. [Jukatan](https://www.yucatan.gob.mx/estado/ver_municipio.php?id=101) i [ukrajinski grad](https://uman-rada.gov.ua/index.php/nashe-misto?print=1&tmpl=component) dokumentuju različita mesta. Nema spajanja po sličnosti.
- NJUKASL ostaje varijanta za NJUKASL NA TAJNU. Neodređeni NEWCASTLE sačuvan je za proveru. Hibiskus, nolina slonova noga, tegavac i zmijska biljka zadržavaju prethodne ključeve kao varijante. To je odluka o postojećem bodovanju, bez novog taksonomskog zaključka.
- U referentnim mapama uklonjeno je 30 ponovljenih parova sa identičnim ciljem (27 gradova, dve biljke, jedna životinja). Uklonjena su i dva ponovljena zapisa u izvedenoj mapi dozvoljenih biljaka. Sačuvani su izuzeci za NERČ i RUŽMARIN.
- Poređenje pre i posle pokazuje 23.594 očuvana dostupna oblika, dva nova i dve promene ključa (MEKSIKO SITI, ABBOTSFORD). Pravila slova, tolerancije, bodova i balansa C ostaju ista.

Kontrole su u `scripts/test-kategorije-integritet.mjs` i `scripts/test-validacija-odgovora.mjs`. Arhiva se ne učitava u igri. Pri potvrdi novog oblika sačuvati original i ažurirati evidenciju i kontrolne brojeve.

## 32/65 — Integritet kviza

Fond ostaje 250 osnovnih i 315 dopunskih zadataka. Po rundama ima 82, 78, 82, 81, 82, 82 i 78 zadataka. Partija zadržava 4 + 2 + 4 + 4 + 4 + 4 + 6 pitanja. Nisu menjani balans C, trajanja, nagrade, bodovi, pragovi, karte ili ciljevi.

### Evidencija 18 ranijih primera Trojki

Svih 428 primera iz 70 pitanja povezanih sa rečnikom sada ima tačan zapis u osnovnim ili dozvoljenim oblicima. Preostalih 12 pitanja ima 36 primera iz posebnih oblasti. Glavni rečnik ostaje nepromenjen. Početno slovo obavezno je za unos. Varijanta može imati bodovni ključ na drugom slovu. Ključ sam po sebi ne daje pravo na unos pod pogrešnim slovom.

| Raniji primer | Sadašnji primer | Postupak u kvizu |
|---|---|---|
| Kordiljeri, Dolomiti, Toros, Sijera Nevada, Srednji Atlas, Pind | Kablar, Devica, Trebević, Sinjajevina, Suva planina, Papuk | Šest ranijih odgovora ostaje prihvatljivo u svom pitanju. Novi primeri su druge planine. |
| Tajo | Težo | Taho, Tajo i Težo imaju jedan ključ. Sačuvani izbor Tajo važi za ranije dnevne spojnice. |
| Tian Šan, Arkansas, Kuban, Pirineji, Hindu Kuš, Rukavice | Tjan Šan, Arkanzas, Kubanj, Pireneji, Hindukuš, Rukavica | Raniji oblici dele ključ sa oblicima iz rečnika. |
| Araguaja, Mobilni telefon, Merdevine | Amu Darja, Magnet, Majica | Raniji unosi ostaju vezani za ARAGUAIA, TELEFON i LESTVE. Prikazani primeri su drugi pojmovi. |
| Zurih | Zvornik | Cirih je na C. Zurih se čuva ovde kao raniji zapis, izvan ponuđenih primera i izuzetaka na Z. |
| Pribor | Periskop | Opšti zbirni naziv sačuvan ovde za proveru, bez posebnog odobrenja u Trojkama. |

Ovo je usklađivanje sa postojećim ključevima igre. Zadržavanje ranijih unosa ne potvrđuje pravopis svih varijanti. Posebno ostaju za lektorsku proveru Toros, Araguaja i izbor između Pireneji i Pirineji. Nema automatskog proširenja kategorija. U Ko sam ja slovo je pomoć za glavni naziv, a duži dozvoljeni odgovori ostaju važeći.

### Izvori i Pikado

[MSP Srbije za Cirih](https://www.mfa.gov.rs/predstavnistva/predstavnistva-srbije-u-svetu/konzulati/generalni-konzulat-republike-srbije-u-cirihu), [Zavod za vrednovanje kvaliteta obrazovanja i vaspitanja za Kordiljere](https://ceo.edu.rs/wp-content/uploads/2025/06/3%202025_ZI_Geografija_Uputstvo%20za%20pregledanje.pdf#page=3) i [RTS za Težo kod Lisabona](https://www.rts.rs/vesti/svet/5951538/ekspo-gradovi-transformacija.html) potvrđuju upotrebu ovih oblika.

Od 71 gradskog cilja 68 ima direktan zapis. Tri veze za proveru su [Marsej](https://mfa.gov.rs/gradjani/putovanje-u-inostranstvo/vize-i-informacije-o-drzavama/francuska) → MARSELJ, [Klermon-Feran](https://www.rts.rs/upload/storyBoxFileData/2015/10/13/6930977/RTS%20LJUBA.pdf#page=32) → KLERMON FERAN i [Kaljari](https://oko.rts.rs/kultura/4408628/pjer-andjeli-velika-ljubav-dzejmsa-dina-sta-biva-kad-mama-kaze-ne.html) → CAGLIARI. Srpski natpisi ostaju na kartama. Veze se koriste u kontroli podataka, bez menjanja pravila Gradova. Preostalih sedam ciljeva uključuje Prizren pod oznakom Naselja · Srbija.

### Provere i kompatibilnost

- `INTEGRITET-32.json` evidentira 56 grupa ponovljenih parova među 468 veza (405 različitih, smer zanemaren) i osam grupa ponovljenih rešenja Uljeza. Različiti kompleti ostaju u igri.
- Javna oznaka je nasumična za kopiju pitanja u meču. Interni ID i dnevna šifra ostaju isti. Za isti objekat i svako ponovno slanje koristi se ista oznaka.
- Anagrami koriste zajedničko mešanje uz proveru gotovog rešenja. Spojene pločice troše isti broj izvlačenja generatora kao ranije. U sadašnjem fondu digrafi se javljaju u Zrmanji, Mljetu i Zrenjaninu. Za buduće pojmove sa razdvojenim slovima unutar reči proveriti granice digrafa pre uvođenja.
- `scripts/test-kviz-integritet.mjs` proverava fond, početni snimak trajanja i ciljeva, 366 rasporeda od 1. januara 2026, ceo ciklus svake dnevne runde, ponavljanja, oznake i obnovu starih i novih anagrama u simuliranom prikazu. Ostale izolovane provere su `test-kviz-pitanja`, `test-kviz-prikaz`, `test-kviz-potvrde`, `test-kviz-vreme`, `test-dnevni-local` i `test-validacija-odgovora` u direktorijumu scripts.

## 33/65 — Koordinate, kružne zone i prihvaćeni odgovori

[Odluke, izvori i ograničenja](KVIZ-33.md) dopunjuju korak 32. [Registar lokacija](PIKADO-33.json) obuhvata svih 78 ciljeva na 17 aktivnih karata. [Prethodni oblici](KVIZ-33-arhiva.json) ostaju dostupni za ranije započete dnevne izazove. Kontrola u scripts/test-kviz-pikado.mjs koristi isti fond od 565 zadataka i čuva pragove balansa C.
