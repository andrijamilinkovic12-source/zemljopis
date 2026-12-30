# Ikone glavnog menija

Referentni prikaz valute je [zlatni dukat sa kartom sveta](www/assets/dukat-clay-3d.png).

Pravila aktivnih resursa, istorijske verzije i provere opisuje [Grafički dizajn 44](GRAFIKA-44.md).

## Ranije usklađivanje

- [x] Upoređeni su predmeti u meniju, temama, ikonama i sobama. Aktuelni status panela je u odeljku o medaljonima.
- [x] Usklađena munja uz bonus za brzinu. Proveren prikaz od 320 × 568 do 430 × 932 na oba pisma.
- [x] Usklađen pehar na medaljonu Sobe trofeja. Sačuvani su ljubičasti obod i obe kartice.
- [x] Usklađeni su zupčanici u uvodu Podešavanja i na karticama Profil i Sistem.
- [x] Usklađeni su oblik katanca, krem alka i teget ključaonica. Plava vrata kolekcija ostaju nepromenjena.
- [x] Usklađeni dukati u sanduku Riznice. Provereni su ceo i podeljeni statusni panel, uvod, zaglavlje i dostignuće „Čuvar riznice”.

## Pregled ponovljenih motiva

| Motiv | Gde se razlikuje | Predloženi uzor |
| --- | --- | --- |
| Munja | Pregled odgovora u [kvizu](www/zemljopis-kviz.js), Trojke, uvodi i efekat pobede dele PNG. | [Zlatna munja](www/assets/munja-clay-3d.png) uz tekst +1 i pristupačan opis bonusa. |
| Pehar | [Medaljon](www/assets/sobe-mat/trofeji.png) ima pehar sa mint dijamantom i dve kartice. | [Samostalni pehar](www/assets/pehar-clay-3d.png) ostaje uzor za uvod, rezultate i kolekcije. |
| Zupčanik | [Podešavanja](www/assets/sobe-mat/podesavanja.png), Profil i Sistem koriste koralni zupčanik sa sedam zaobljenih zubaca. | [Samostalni PNG](www/assets/zupcanik-clay-3d.png) za naslov uvoda i kao uzor za obe kartice. |
| Dukat, token i dijamant | U [sanduku](www/assets/sobe-mat/riznica.png) i na obe verzije panela prednji dukat je okrenut ka igraču. | [Dukat](www/assets/dukat-clay-3d.png) sa izdignutom kartom sveta, [token](www/assets/status-tokeni-clay-3d-v2.png) i [dijamant](www/assets/dijamant-clay-3d.png). |
| Katanac | [Podešavanja i Riznica](www/assets/katanac-clay-3d.png) koriste zlatnu ikonu, [kolekcije](www/assets/kolekcije/brava.png) plavu bravu na vratima. | Zajednički oblik prati bravu na vratima. Zlatni katanac se prikazuje na 14 px u Podešavanjima i 16 px u Riznici. |
| Pin i globus | [Pikado](www/assets/pin-meta-clay-3d.png) ima metu, [Put](www/assets/sobe-mat/put.png) putanju, a [Država](www/drzava-live-canvas.js) četiri boje pinova. [Čet](www/assets/globus-clay-3d.png) koristi mrežu meridijana. | Zadržati boje rute, metu, različite uglove i mrežu za komunikaciju. Koralni pin sa krem centrom je uzor za novu lokaciju. |
| Kompas i lupa | [ClayProps](www/clay-props.js) prikazuje kompas na karti, polici, logotipu i putovanju. Lupa ima različit smer drške na stolu i u pretrazi. | Sačuvati postojeće perspektive i originalne ilustracije [Solo](www/assets/sobe-mat/solo.png) i [Dnevnog izazova](www/assets/sobe-mat/izazov.png). |
| Prijatelji i igrači | Likovi i srce označavaju prijateljstvo, grupa broj igrača, koverta poziv ili zahtev. | Zadržati različite oznake radnji. Za ulazak u sobu koristiti njen medaljon i u uvodu. |
| Sat, štoperica, kruna i medalje | Vreme i merenje brzine imaju različite simbole. Kruna i tri medalje razlikuju pobednika i plasman. | Zadržati postojeće modele i boje. |

Stari fajlovi `status-dukati-clay-3d-v2.png`, `put-moj-kompas-clay-3d.png` i `lupa-clay-3d.png` nisu aktivni uzori u trenutnom meniju. Rezervne oznake kategorija u Dnevnom izazovu ostaju dostupne ako se modul CategoryIcons ne učita.

## Oblik i materijal

Ikone prate stil **3D Soft Clay Mat**. Zadržavamo siluetu i prepoznatljivu akcentnu boju svake postojeće ikone. Predmeti imaju zaobljene ivice i mat površinu. Meko svetlo dolazi odozgo sleva, a kratka kontaktna senka razdvaja predmete od tamnoplave podloge. Za meni izvozimo kvadratni PNG sa providnom površinom oko medaljona. Glavni motiv treba da bude čitljiv i na veličini statusne ikone od oko 40 px.

## Veličina PNG ikona glavnog menija

U [sobe-mat](www/assets/sobe-mat) nalaze se 13 medaljona veličine 256 × 256 px. Jedanaest je u meniju, a dva u gornjem panelu (Igrači uživo i Globalni čet). Tokeni koriste zaseban PNG. CSS crta tamnoplavu podlogu, koralni obod, senke i pregrade punog i podeljenog panela. Dukat, tokeni, igrači i čet su četiri zasebne ikone.

Medaljoni se prikazuju direktno kao PNG slike. U glavnom meniju nema dodatnog WebGL prikaza preko medaljona.

Uvodima Dnevnog izazova, Globalnog četa, Sobe trofeja, Tokena, Igrača uživo, Top liste, Sobe prijatelja i Podešavanja zajedničke su klase `uvod-sobe`, `uvod-medaljon` i `uvod-stavke`. Prateće ikone čuvaju odnos stranica, a natpisi se prilagođavaju širini ekrana. Na niskom ekranu smanjuje se centralni medaljon. Na početku uvoda u Podešavanja pripremamo i slike tema sa kartice „Sistem”.

## Sedam kategorija u igri

[CategoryIcons](www/category-icons.js) prikazuje Državu, Grad, Reku, Planinu, Biljku, Životinju i Predmet iz sedam providnih PNG fajlova od 512 × 512 px. Iste slike koristimo uz polja za unos, u dnevnom izazovu, u rezultatima i kao rezervu za teme u Riznici. Verzije od 1254 × 1254 px dostupne su pod istim nazivima u Git commitu `134aef4`.

Ikone već sadrže obod, svetlo i senku. Prikazujemo ih direktno bez dodatne WebGL obrade. Veličinu usklađujemo prema vidljivom obodu. Grad koristi faktor 0,86 za PNG i 0,95 za SVG. Na vratima igre je medaljon odgovarajućeg režima. Ako se PNG uz naziv kategorije ne učita, prikazujemo odgovarajući lokalni SVG.

## Logotip Zemljopis

Na uspravnom i vodoravnom kadru tri zastavice imaju nepomičan rub uz jarbol i sopstvenu fazu talasa. Svetlotirkizni i plavi odsjaji prate krivine reke. Na zelenoj obali u uspravnom kadru nalazi se [lupa iz teme Predmet](www/assets/splash-predmet-detail.png). Njen izvor je deo slike `theme-live-v2/predmet.png` od tačke (192, 1288), širine 212 i visine 164 piksela. Igra učitava samo taj deo i iscrtava senku na travi.

[Živa pozadina početnog ekrana](www/splash-live.js) koristi oba originalna PNG kadra. Koordinate oblaka, planina, zgrada i reke pripadaju tim kadrovima. Duži ekran dobija više prostora u nebu i na tlu, a u vodoravnom prikazu širi se sredina. Sigurne zone ograničavaju sadržaj i kontrole. Pozadina pokriva ceo WebView.

Oblaci prolaze u jednom smeru i vraćaju se tek izvan kadra. Sunce koristi paletu teme Reka u ciklusu od 42 sekunde. Globus na postolju okreće se za 26 sekundi, sa osvetljenjem vezanim za scenu. Reljef kontinenata se obnavlja iz postojeće geografske karte komandom `node scripts/build-splash-relief.mjs`. Zgrade rastu i spuštaju se tokom 21 sekunde, a sneg se otapa i vraća tokom 32 sekunde. Svaka zgrada i svaki vrh imaju svoj trenutak početka. Pri smanjenom kretanju prikazuje se statičan kadar, a izlazak u meni oslobađa platno i čuva vreme animacije.

Početni ekran unapred učitava pozadinu za trenutnu orijentaciju i lebdeći medaljon. Dok traje uvod, [AssetPreloader](www/asset-preloader.js) priprema ikone glavnog menija i izabranu temu. Slike skrivenih ekrana imaju `loading="lazy"`. Biblioteka za mapu učitava se pri ulasku u Put oko sveta, a muzika tek kada je zvuk uključen.

[Lebdeći medaljon](www/assets/zemljopis-splash-logo-clay-3d-v5.png) koristi jedan providni PNG od 512 × 512 px. Oko globusa i osmokrake ruže kompasa nalaze se Grad, Planina, Biljka, Životinja, Predmet i Reka, redom od gornjeg levog polja u smeru kazaljke na satu. [Three.js prikaz](www/splash-logo-3d.js) koristi istu sliku kao teksturu i dodaje reljef oboda, pregrada, globusa i kompasa. PNG ostaje vidljiv dok se 3D prikaz učitava ili ako WebGL nije dostupan. Medaljon lebdi bez rotacije, a uz uključeno smanjeno kretanje miruje.

Za početno slovo koristimo [latiničko Z](www/assets/zemljopis-z-latinica-clay-3d.png) i [ćiriličko З](www/assets/zemljopis-z-cirilica-clay-3d.png). Oba tamnoplava slova imaju providnu pozadinu i iste dimenzije od 168 × 192 px. Atribut `data-pismo` na elementu `body` bira isti znak na početnom ekranu i na vratima.

[Slovo E](www/assets/zemljopis-e-clay-3d.png) ima oblik plave reke sa otvorenom petljom i zaobljenim krajevima. Isti providni PNG od 192 × 128 px koristimo na početnom ekranu i na vratima pri ulasku u igru, na latinici i ćirilici.

[Slovo M](www/assets/zemljopis-m-clay-3d.png) čine dve planine sa krem snežnim vrhovima. Viša plava planina je levo, a niža narandžasta desno. Na početnom ekranu i na vratima koristimo isti providni PNG od 192 × 118 px u oba pisma.

Zeleno **LJ** se na početnom ekranu pojavljuje kao celina. Za vrata koristimo [L](www/assets/zemljopis-l-latinica-clay-3d.png) na levom i [J](www/assets/zemljopis-j-latinica-clay-3d.png) na desnom krilu. Oba PNG-a imaju 152 × 192 px. U ćirilici je [Љ](www/assets/zemljopis-lj-cirilica-clay-3d.png) jedan providni PNG od 312 × 192 px koji ostaje na levom krilu, a zasebno J se skriva.

Slovo O na početnom ekranu i vratima koristi [živi kompas](www/clay-props.js) u varijanti `world`. Isti model se prikazuje u sredini velikog logotipa.

Roze [latiničko P](www/assets/zemljopis-p-latinica-clay-3d.png) i [ćiriličko П](www/assets/zemljopis-p-cirilica-clay-3d.png) koriste providne PNG slike od 176 × 192 px. Na početnom ekranu i na desnom krilu vrata oba znaka zauzimaju isti prostor između globusa i slova I ili И.

Zlatno [latiničko I](www/assets/zemljopis-i-latinica-clay-3d.png) ima providni PNG od 96 × 192 px, a [ćiriličko И](www/assets/zemljopis-i-cirilica-clay-3d.png) od 192 × 192 px. Na početnom ekranu i na desnom krilu vrata slova imaju istu visinu, a širina se prilagođava pismu.

Ljubičasto [latiničko S](www/assets/zemljopis-s-latinica-clay-3d.png) ima 160 × 192 px, a [ćiriličko С](www/assets/zemljopis-s-cirilica-clay-3d.png) 176 × 192 px. Oba završavaju natpis na početnom ekranu i na desnom krilu vrata. Sva slova logotipa prikazujemo kao providne PNG slike.

## Globusi i karte sveta

Za oblik i položaj kopna koristimo [geografske podatke igre](www/assets/world-boundaries.README.md). Na malim ikonama pojednostavljujemo obale i izostavljamo sitna ostrva. Zadržavamo međusobni položaj kontinenata i prikazujemo samo kopno vidljivo iz izabranog ugla.

Za slovo O uzor je pogled na Atlantik sa središtem na 12° severne širine i 28° zapadne dužine. Amerike su levo, Evropa i Afrika desno, a Grenland je iznad severnog Atlantika. Kompas je izdignut iznad karte.

## Pozadina glavnog menija

Svih sedam tema koristi svoje PNG pozadine i žive detalje. Meni više ne učitava skriveni SVG atlas i 11 geografskih simbola. Prazan sloj `.menu-pattern` čuva senčenje za prikaz bez aktivne žive teme.

## Zajednička paleta

| Uloga | Osnovna boja |
| --- | --- |
| Tamnoplava podloga | `#19283F` |
| Zlato dukata i zlatnih obruba | `#E9A332` |
| Osvetljeni zlatni reljef | `#FFD478` |
| Mint dijamant i mint obrub | `#85DCC0` |
| Osenčene fasete dijamanta | `#4EAD96` |

## Dukat i dijamant

Obe samostalne ikone koristimo kao providne PNG slike u punoj boji od 192 × 192 px. U uvodu Riznice i uz iznose prikazuju se do približno 42 CSS piksela, pa imaju dovoljno detalja i pri četvorostrukoj gustini ekrana. Za buduće izmene koristimo izvorne fajlove od 1254 × 1254 px iz commita `9a22bd4`.

[Dukat](www/assets/dukat-clay-3d.png) je zlatnik sa zaobljenim obodom i izdignutom zlatnom kartom sveta. Pojedinačni PNG koristimo uz iznose, cene i nagrade. Na vrhu menija isti PNG stoji u prvoj koloni punog panela ili levog krila. Na svim vidljivim licima novčića ponavljamo isti raspored kontinenata, prilagođen uglu gledanja.

[Dijamant](www/assets/dijamant-clay-3d.png) je brušen mint kamen sa širokom gornjom plohom, jasnim fasetama i suženim donjim delom. Zadržava istu boju i oblik u svim veličinama. U uvodu Riznice vrh je okrenut nadole.

## Navigacija

[Strelica Nazad](www/assets/nazad-clay-3d.png) je samostalan krem znak sa zlatnim obodom na providnoj pozadini. Dugmad sa klasom `settings-back-button` već prikazuju strelicu. Klasu `nazad-ikona` koristimo na ostalim dugmadima za povratak i uz uputstvo „Prevuci ulevo za sistem” na kartici Profil u podešavanjima. Dugme bez vidljivog teksta treba da ima `aria-label` koji opisuje radnju.

[Strelica Napred](www/assets/napred-clay-3d.png) je par strelici Nazad. Klasa `napred-ikona` prikazuje je desno od teksta samo kada je dugme aktivno. Koristimo je za ulazak, nastavak igre i prelazak na sledeći prikaz. Strelice između podataka i oznake za prevlačenje zadržavaju svoj oblik.

[Dvostruka strelica](www/assets/levo-desno-clay-3d.png) ima krem lice i zlatni obod kao strelice „Nazad” i „Napred”. Klasa `levo-desno-ikona` prikazuje providni PNG od 192 × 83 px uz „Prevuci levo-desno za detalje” u pregledu runde i u većoj veličini na razmaknici.

[Obriši znak](www/assets/brisanje-clay-3d.png) prikazuje koralni krstić na krem podlozi sa zlatnim obodom i vrhom ulevo. Klasa `brisanje-ikona` koristi providni PNG od 192 × 124 px na latiničnoj i ćiriličnoj tastaturi.

[Igraj ponovo](www/assets/igraj-ponovo-clay-3d.png) je kružna strelica u smeru kazaljke na satu, sa krem licem i zlatnim obodom. Klasa `igraj-ponovo-ikona` dodaje je ispred teksta na dugmetu za novu partiju.

[Kvačica Potvrdi](www/assets/potvrdi-clay-3d.png) ima isto krem lice i zlatni obod kao strelica Nazad. Klasu `potvrdi-ikona` koristimo za potvrdu izbora, tačne odgovore, opremljene predmete i završene zadatke. Dugmad za potvrdu unosa u Dnevnom izazovu i kvizu prikazuju isti PNG ispred teksta.

[Krstić Otkaži](www/assets/otkazi-clay-3d.png) ima koralnocrveno lice i isti zlatni obod kao kvačica. Klasu `otkazi-ikona` koristimo za zatvaranje, odbijanje zahteva i netačne odgovore. Klasa `otkazi-dugme` dodaje krstić ispred teksta „Odustani”.

## Token

Prednji žeton na [ikoni sobe Tokeni](www/assets/status-tokeni-clay-3d-v2.png) služi kao uzor za pojedinačni token u celoj igri. Ima svetlozeleno lice, zaobljen smaragdnozeleni obod sa četiri zlatna umetka i izdignut zlatni trougao okrenut udesno. Kada se token pojavi unutar druge ikone, koristimo isti žeton u veličini i perspektivi te scene. Tri preklopljena žetona na tamnoplavoj podlozi čine ikonu sobe Tokeni.

## Put oko sveta

[Put oko sveta](www/assets/sobe-mat/put.png) koristi isti PNG u glavnom meniju, uz naslov, u uvodu i kao statičan ukras u pozadini. Svih sedam aktivnih tema skriva pozadinski ukras.

Uvod i glavna dugmad dele tri oznake. [Živi kompas](www/clay-props.js) u varijanti `travel` označava „Moj put”, [tirkizni znak beskonačnosti sa krunom](www/assets/put-rekordi-clay-3d.png) označava „Rekorde”, a [zlatna medalja](www/assets/medalja-zlatna-clay-3d.png) označava „Dvoranu slavnih”. Znak za rekorde se prikazuje i iznad naslova „Svetski rekorderi”. Uz globus u uvodu su dve [zvezde dostignuća](www/assets/zvezda-dostignuca-clay-3d-192.png).

Svaki od 24 avatara ima ime iz `PodesavanjaManager.avatari` i [providni PNG za hod](www/assets/putnici). U Riznici se pri izboru prikazuju ime lika i kratak hod. Na mapi se prikazuje nadimak igrača u izvornom pismu, uz „Gost” kao zamenu za prazno polje. Na svih šest etapa [Putnici](www/putnici.js) učitava samo izabrani lik i prelazi poslednje tri deonice do osvojene pozicije. Dodir na nadimak ponavlja osvojeni deo od početka etape. Na startu i pri smanjenom kretanju lik miruje.

[Originalni portreti](www/assets/avatars) od 432 × 432 px daju teksture lica, kose i prednjeg dela odeće. Za svaki lik su ručno zadate tačke koje prate lice, donji rub kose, kragnu i ramena. Ako se kadriranje portreta promeni, treba prilagoditi te tačke pre izvoza. Ruke, noge, obuća i rekviziti su zasebni delovi modela. Aplikacija koristi izvezene PNG kadrove, pa tokom hoda ne učitava 3D scenu.

[3D modeli](scripts/putnici-3d.mjs) koriste Three.js. Za ponovni izvoz uz Playwright, Chromium i Sharp pokreni `node scripts/render-putnici.cjs` za sve likove ili dodaj njihove identifikatore, recimo `node scripts/render-putnici.cjs atlas mila`. Svaki PNG ima 5 × 4 polja od 120 × 168 px. Prvih 16 prikazuje dva koraka, a preostala četiri mirovanje i okret.

[Istraživači](www/assets/istrazivaci-clay-3d.png) prikazuju mint figuru ispred plave i zlatne. Providni PNG od 192 × 124 px stoji na dugmetu za rang-listu trenutne etape u kartici „Moj put”.

U prikazima „Istraživači”, „Rekordi”, „Medalje” i „Pobednici” [mint figura profila](www/assets/profil-clay-3d.png) zamenjuje avatar ako nedostaje, nije prepoznat ili se slika ne učita. Zauzima 72% prečnika unutrašnjeg kruga. Kruna rekordera ostaje iznad avatara.

[Antarktik](www/assets/antarktik-led-v2.png) od 1024 × 1024 px učitava se tek pri dolasku. Na uspravnom ekranu led je ispod poruke, a na niskom vodoravnom ekranu desno od nje. [PNG čestice Snežne mećave](www/assets/snezna-mecava-cestice-clay-3d.png) čine tri sloja snega, kristala i krupnih pahulja koje nosi blag vetar. Sneg je prigušen oko krune i poruke. Kada je uključeno smanjeno kretanje, prikazujemo miran kontinent i krunu bez snega.

## Pehar

[Soba trofeja](www/assets/sobe-mat/trofeji.png) koristi isti PNG medaljona sa peharom i karticama u glavnom meniju, uz naslov, u uvodu i kao statičan ukras u pozadini. Svih sedam aktivnih tema skriva pozadinski ukras.

Ikone devet dostignuća dodeljuje [TrofejiManager](www/trofeji.js) prema identifikatoru dostignuća. Prva tri koriste dijamant, zvezdu i sanduk. Sledeća tri koriste ikone tema, efekata i tastatura iz Riznice. Tri nivoa štednje označavaju bronzana, srebrna i zlatna medalja. Nagrada je prikazana u dukatima.

[Univerzalni pehar](www/assets/pehar-clay-3d.png) koristimo na rezultatima, u kolekcijama i uz šampione. Ima poklopac, dve uvijene ručke i mint dijamant u zlatnom prstenu. Za samostalni pehar koristimo klasu `pehar-ikona` ili isti PNG na listi šampiona. Na medaljonu sobe pehar ima isti motiv mint dijamanta.

## Kruna

[Univerzalna kruna](www/assets/kruna-clay-3d.png) ima tri zaobljena vrha po uzoru na ikonu Rekordi. Zlato i mint dijamant prate pehar. Klasu `kruna-ikona` koristimo za pobednike runde, prvo mesto u konačnom plasmanu, svetskog rekordera, uvod u Put oko sveta i dolazak na Antarktik.

## Medalje

[Zlatna](www/assets/medalja-zlatna-clay-3d.png), [srebrna](www/assets/medalja-srebrna-clay-3d.png) i [bronzana medalja](www/assets/medalja-bronzana-clay-3d.png) imaju istu krem zvezdu sa zlatnim obodom, lovor i dve kratke tamnoplave trake. Na Top listi i u Rekordima redom označavaju prva tri mesta. U konačnom plasmanu meča prvo mesto zadržava krunu, a drugo i treće dobijaju srebrnu i bronzanu medalju.

## Zvezda dostignuća

[Zvezda dostignuća](www/assets/zvezda-dostignuca-clay-3d.png) je zajednički vizuelni znak za otključano dostignuće. Ima pet zaobljenih krakova, jedan vrh okrenut nagore, krem lice sa blagim reljefom i zlatnu ivicu. U drugim ikonama koristimo isti oblik i boje. U Sobi trofeja zvezda označava dostignuće „Mali kolekcionar”.

Klasa `zvezda-ikona` koristi [PNG od 192 × 192 px](www/assets/zvezda-dostignuca-clay-3d-192.png) u uvodima Top liste i Dnevnog izazova, uz poene i oko krune pobednika runde. Isti PNG svetluca u efektu „Zvezdana prašina”. U odeljku „Tvoj plasman” zvezda označava plasman od četvrtog mesta nadalje. Prva tri mesta imaju medalje.

## Munja

[Univerzalna munja](www/assets/munja-clay-3d.png) ima svetložuto lice i zaobljen zlatni obod. Klasa `munja-ikona` koristi isti providni PNG od 192 × 192 px u uvodima Tokena i Zemljopis kviza, na dugmetu „Započni duel” i iznad oznake VS. Kartica u Riznici zadržava svoju ilustraciju efekta.

## Zaštita od varanja

[Štit](www/assets/stit-clay-3d.png) označava stanje „U igri” na ekranu runde. Mint štit sa zlatnim obodom nosi krem kvačicu po uzoru na ikonu „Potvrdi”. Klasa `stit-ikona` prikazuje providni PNG od 192 × 192 px.

## Potvrda

[Upitnik](www/assets/upitnik-clay-3d.png) ima tamnoplavi znak na zlatnom krugu. Providni PNG od 192 × 192 px stoji iznad naslova prozora za potvrdu. Slika ostaje vidljiva kada igra promeni tekst naslova.

## Upozorenje

[Upozorenje](www/assets/upozorenje-clay-3d.png) je zlatnožuti trougao sa tamnoplavim uzvičnikom. Klasa `upozorenje-ikona` koristi isti providni PNG od 192 × 192 px uz status „Upozorenje” tokom runde i uz naslov „Pravila četa”.

## Zabrana

[Zabrana](www/assets/zabrana-clay-3d.png) je koralnocrveni precrtani krug sa zlatnim obodom. Klasa `zabrana-ikona` prikazuje providni PNG od 192 × 192 px uz status „Izbačen” tokom runde. Opcija „Bez efekta” u Riznici zadržava svoju neutralnu ikonu.

## Efekti pobede

Pobednik runde se prikazuje preko celog ekrana uz krunu, nadimak i osvojene poene. Konačan plasman zadržava redosled, mesta, poene i broj tačnih odgovora svih igrača. Na oba ekrana [animacija](www/efekti-pobede.js) prati izabrane efekte osvajača prvog mesta. Pri izjednačenju svaki različit efekat pokrećemo jednom. Nazivi i medaljoni efekata ostaju u Riznici.

[Konfete pobede](www/assets/konfete-cestice-clay-3d.png) koriste devet oblika u jednom providnom PNG-u od 288 × 288 px. Svaka čestica ima svoj položaj, brzinu, veličinu i ugao. Prvi talas izleće sa obe strane, a ostale konfete padaju odozgo. „Bez efekta” ne pokreće čestice. Uz smanjeno kretanje prikazujemo rezultate bez animacije čestica.

[Vatromet](www/assets/vatromet-cestice-clay-3d.png) koristi devet zasebnih elemenata u providnom PNG-u od 288 × 288 px. Raketice ostavljaju zlatni trag. Kapljice i kuglice u zlatnoj, koralnoj i tirkiznoj boji šire se uz zvezdice i postepeno padaju. Sedam praskova prati prikaz pobednika runde od 4,6 sekundi. Na konačnom plasmanu sledeći ciklus menja strane i ostavlja mesta za naslov i komande.

Zvezdana prašina prati oblik ikone iz Riznice. [Zajednička zvezda](www/assets/zvezda-dostignuca-clay-3d-192.png) se penje u četiri luka uz tirkiznu traku sa krem ivicom. Kuglice i odsjaji iz [PNG-a čestica](www/assets/vatromet-cestice-clay-3d.png) odvajaju se od trake i gase se pojedinačno. Na kraju runde zvezda lebdi iznad krune. Na konačnom plasmanu putanja je kraća i menja stranu u svakom ciklusu.

[Snežna mećava](www/assets/snezna-mecava-cestice-clay-3d.png) koristi providni PNG od 288 × 288 px sa tri pahulje, dve grudvice, ledenim kristalom i tri odsjaja. Tri sloja snega prate isti vetar uz različite brzine i blago kašnjenje. Pahulja sa plavim kristalom predvodi naizmenične vrtloge pri dnu i pri vrhu. Na konačnom plasmanu vrtlozi ostaju bliže sredini kako bi komande bile vidljive.

[Električne munje](www/assets/munje-cestice-clay-3d.png) koriste dva oblaka i četiri vrste iskri u providnom PNG-u od 384 × 192 px. [Univerzalna zlatna munja](www/assets/munja-clay-3d.png) lebdi između oblaka. Plavi i ljubičasti kraci rastu duž ivica ekrana i zadržavaju oblik dok se gase. Posle četiri naizmenična udara, završni par se spaja ispod poena. Pri izjednačenju i na konačnom plasmanu putanje su uže kako bi imena i poeni ostali čitljivi.

## Rezultati

U trenutnom poretku i pregledu odgovora [mint figura profila](www/assets/profil-clay-3d.png) označava tvoj red, a [tirkizni globus](www/assets/globus-clay-3d.png) protivnike. Panel statistike koristi iste oznake. Obe ikone prikazujemo odvojeno od nadimka, koji zadržava izvorno pismo. Kod dugih imena mesto i poeni ostaju vidljivi.

[Top lista](www/assets/sobe-mat/rang.png) koristi isti PNG postolja sa zvezdom u glavnom meniju, uz naslov, u uvodu i kao statičan ukras u pozadini. Svih sedam aktivnih tema skriva pozadinski ukras.

[Globalno](www/assets/toplista-globalno-clay-3d.png) prikazuje plavi globus sa zelenim kontinentima, koralnim pinom i zlatnim lukom na tamnoplavom postolju. Isti providni PNG od 256 × 256 px koristimo na kartici „Globalno” i u uvodu Top liste.

[Prijatelji](www/assets/toplista-prijatelji-clay-3d.png) prikazuju nasmejana lica dvoje prijatelja iz Sobe prijatelja sa koralnim srcem između njih. Isti providni PNG od 256 × 256 px koristimo na kartici „Prijatelji” i u uvodu Top liste.

[Grafikon](www/assets/grafikon-clay-3d.png) ima tri zaobljena stubića. Najviši zlatni stubić je između mint i svetloplavog. Klasa `grafikon-ikona` prikazuje isti providni PNG od 192 × 192 px uz naslove „Uživo rezultati” i „Trenutni poredak”.

[Linijski grafikon](www/assets/linijski-grafikon-clay-3d.png) ima svetloplave ose, mint liniju i zlatnu tačku. Providni PNG od 192 × 192 px prikazujemo u kartici „Tvoj plasman” kada igrača nema na izabranoj Top listi.

## Zemljopis kviz

[Lupa](www/assets/splash-predmet-detail.png) ima zlatni obod, svetlo staklo i smeđu dršku iz teme Predmet. Tokom traženja protivnika izdvojeni prikaz lupe blago se pomera uz „TRAŽIMO...”. Uz smanjeno kretanje lupa miruje. Po završetku pretrage dugme ponovo prikazuje zlatnu munju.

[Globus sa dva pina](www/assets/kviz-duel-clay-3d.png) je providni PNG od 812 × 406 px. Lebdi iznad naslova „Duel kroz sedam rundi” u predvorju. Uz smanjeno kretanje miruje. Dugme sa [knjigom](www/assets/knjiga-clay-3d.png) otvara opšta pravila, a u toku igre zamenjuje ga ikona aktivne runde.

[Dva igrača](www/assets/dva-igraca-clay-3d.png) prikazuje mint i zlatnu figuru profila iste veličine. Providni PNG od 192 × 124 px stoji iznad natpisa „1 NA 1” u uvodu.

[Sedam rundi](www/assets/sedam-rundi-clay-3d.png) prikazuje tamnoplavu sedmicu na krem kartici sa zlatnim obodom. Iza nje se vide mint i ljubičasta kartica. Providni PNG od 192 × 192 px koristimo na srednjoj kartici uvoda.

Na dugmadima „Započni duel” i „Igraj ponovo” prikazujemo cenu od jednog [tokena](www/assets/status-tokeni-clay-3d-v2.png) po igraču. Server obračunava tokene prilikom uparivanja.

Redosled prikaza, nazivi, pravila i ikone za predvorje, pitanja, pauze i tabelu rezultata čuvaju se u `KvizManager.runde`. Slike rundi imaju providnu pozadinu. Mint boja označava igrača, a zlatna protivnika.

| Runda | PNG |
| --- | --- |
| Brzopotezne trojke | [Munja](www/assets/munja-clay-3d.png) |
| Geografske spojnice | [Dve karike](www/assets/kviz-spojnice-clay-3d.png) |
| Mutna voda | [Talas sa pločicama](www/assets/kviz-voda-clay-3d.png) |
| Pronađi uljeza | [Lupa](www/assets/splash-predmet-detail.png) |
| Ko sam ja? | [Upitnik](www/assets/upitnik-clay-3d.png) |
| Emodži geografija | [Osmeh](www/assets/kviz-emoji-clay-3d.png) |
| Geografski pikado | [Pin na meti](www/assets/pin-meta-clay-3d.png) |

[Pin na meti](www/assets/pin-meta-clay-3d.png) označava završnu rundu „Geografski pikado”. Koralni pin sa mape stoji u centru mete sa zlatnim obodom. Providni PNG od 192 × 192 px prikazujemo iznad natpisa „VELIKO FINALE” u uvodu kviza.

Na karti Geografskog pikada izbor igrača označava [koralni pin](www/assets/theme-live-v3/drzava-sprites/pin-coral.png), a u prikazu rešenja koristimo [zlatni pin](www/assets/theme-live-v3/drzava-sprites/pin-gold.png). Oba providna PNG-a od 188 × 188 px delimo sa temom Država. Položaj računamo u odnosu na sliku karte. Uz ivice okrećemo pin ka unutrašnjosti oko njegovog vrha, koji ostaje na odabranoj tački.

## Globalni čet

[Ikona Globalnog četa](www/assets/sobe-mat/chat.png) prikazuje tirkizni oblačić sa globusom i krem oblačić na tamnoplavoj podlozi. Isti PNG koristimo u glavnom meniju, uz naslov, u uvodu i kao statičan ukras u pozadini. Svih sedam aktivnih tema skriva pozadinski ukras.

[Globus](www/assets/globus-clay-3d.png) pored naslova u uvodu četa ima tirkiznu osnovu i izdignute krem linije po uzoru na glavnu ikonu četa. Providni PNG od 192 × 192 px koristi postojeću animaciju `globalChatIntroGlobe`.

[Poruke](www/assets/poruke-clay-3d.png) prikazuju dva oblačića za razgovor. Prednji je tirkizan sa tri krem tačke, a zadnji je krem sa zlatnim obodom. Providni PNG od 192 × 192 px stoji iznad natpisa „PORUKE” u prvoj kartici uvoda četa.

[Papirni avion](www/assets/papirni-avion-clay-3d.png) ima krem krila sa zlatnim obodom i tirkizni pregib. Isti providni PNG od 192 × 192 px koristimo na dugmetu „Pošalji poruku” i iznad natpisa „POŠALJI” u uvodu četa.

[Zajedno](www/assets/dva-igraca-clay-3d.png) koristi iste dve figure kao „2 igrača” u kvizu. Providni PNG od 192 × 124 px na trećoj kartici uvoda četa zadržava izvorne proporcije i istu visinu kao susedne ikone.

## Pravila igre

[Otvorena knjiga](www/assets/knjiga-clay-3d.png) ima tamnoplave korice, zlatni obod i krem stranice. Na levoj stranici su dve tamnoplave linije, a na desnoj je mint obeleživač. Isti providni PNG od 192 × 144 px koristimo uz naslov „Pravila igre”, na dugmetu „Pravila” i u uvodu podešavanja.

## Novosti i zvono

[Novosti](www/assets/novosti-clay-3d.png) prikazuju zlatno zvono ispred krem lista sa tamnoplavim okvirom i mint zaglavljem. Isti providni PNG od 192 × 168 px koristimo na dugmetu „Novosti” i u uvodu podešavanja.

[Zvono](www/assets/zvono-clay-3d.png) ima zlatno kućište i koralno klatno. Klasa `zvono-ikona` prikazuje samostalno zvono kao providni PNG od 192 × 192 px uz naslov „Najnovija obaveštenja”.

## Sat

[Sat](www/assets/sat-clay-3d.png) označava najavljene stavke u odeljku „Šta sledi? (Uskoro)” u Novostima. Ima zlatni obod, krem brojčanik i dve kazaljke, tamnoplavu i koralnu. Klasa `sat-ikona` koristi isti providni PNG od 192 × 192 px za sve tri stavke.

## Štoperica

[Štoperica](www/assets/stoperica-clay-3d.png) označava trajanje Dnevnog izazova uz natpis „60 SEKUNDI”. Ima ljubičasto kućište, zlatne tastere i crvenu kazaljku na krem brojčaniku. Providni PNG od 192 × 192 px prikazujemo u istoj veličini kao dukat u tom redu.

## Lista pojmova

[Lista pojmova](www/assets/lista-pojmova-clay-3d.png) stoji između štoperice i dukata u uvodu Dnevnog izazova. Natpis „4 POJMA” prati broj zadataka koje server pošalje za taj dan. Ljubičasti okvir i zlatna štipaljka prate boje štoperice. Tri zelene kvačice i tamnoplave linije na krem papiru ostaju čitljive i pri malom prikazu. Koristimo providni PNG od 192 × 192 px.

## Kalendar

[Kalendar](www/assets/kalendar-clay-3d.png) ima mint zaglavlje, dve zlatne alke i zelenu kvačicu na krem listu. Isti providni PNG od 192 × 192 px koristimo uz „SVAKI DAN” u uvodu Tokena i uz naslov „PREGLED DNEVNOG IZAZOVA”.

## Džojstik

[Džojstik](www/assets/dzojstik-clay-3d.png) ima tirkizno kućište, tamnoplavi krstić i dva dugmeta u zlatnoj i koralnoj boji. Isti providni PNG od 192 × 144 px koristimo uz „1 ZA IGRU” u Tokenima, uz „IGRAJTE” u uvodu Igrača uživo i u naslovu „POZIV ZA IGRU”.

## Dopuna tokena

[Dopuni](www/assets/dopuni-clay-3d.png) je krem plus na okrugloj zlatnoj podlozi. Providni PNG od 192 × 192 px prikazujemo iznad natpisa „DOPUNI” u uvodu Tokena, u istoj visini kao kalendar i džojstik.

## Na mreži

[Na mreži](www/assets/na-mrezi-clay-3d.png) prikazuje četiri izdignute krem crtice signala na tirkiznoj podlozi. Providni PNG od 192 × 192 px stoji iznad natpisa „NA MREŽI” u uvodu Igrača uživo.

## Profil

Svih 24 portreta u [kolekciji avatara](www/assets/avatars) su providne PNG slike od 432 × 432 px. Originali od 512 × 512 px dostupni su u Git reviziji `aa69360`. Veliki portret bira se za pregled pri kreiranju profila i kao zamena za minijaturu. U duelu identifikator iz meča prolazi kroz isti katalog kao u profilu.

Za male prikaze biramo [minijaturu](www/assets/avatars/mini) izabranog lika ili Atlasa. Iste PNG slike od 216 × 216 px koristimo u listama igrača i pri izboru avatara u profilu, podešavanjima i Riznici, u duelu i pozivima. U duelu se menja kadar slike unutar fiksnog okvira od 30 ili 35 px. Lista se otvara na izabranom liku sa mint okvirom. Ako minijatura nije dostupna, prikazuje se veći portret, a ako ni on nije dostupan, koristi se ikona profila. Posle izmene portreta pokreni `node scripts/render-avatar-mini.cjs` uz dostupan paket Sharp.

Za prijavu i povezivanje profila koristimo [zvanični Google PNG](www/assets/google-signin.png) iz [Google paketa za prijavu](https://developers.google.com/identity/branding-guidelines). Okrugla svetla varijanta za Android i veb prikazuje se u originalnim bojama na 30 × 30 px. Dok je prijava u toku, dugme prikazuje [peščani sat](www/assets/pescani-sat-clay-3d.png) iz igre.

[Podešavanja profila](www/assets/podesavanja-profil-clay-3d.png) prikazuju mint figuru sa koralnim zupčanikom i teget sredinom. Isti providni PNG od 192 × 192 px koristimo na kartici „Profil” i u uvodu podešavanja.

[Profil](www/assets/profil-clay-3d.png) je mint figura bez dodatnih oznaka. Providni PNG od 192 × 192 px koristimo na dugmetu „Igraj kao gost”, uz „Tvoj profil” u podešavanjima i kao rezervnu ikonu na Top listi i listi igrača uživo kada prikaz avatara nije dostupan.

[Olovka](www/assets/olovka-clay-3d.png) je zlatnožuta sa koralnom gumicom i tamnoplavim vrhom. U podešavanjima je postavljamo preko desnog ramena mint figure uz „Igraj kao gost”. Isti providni PNG od 192 × 192 px koristimo samostalno na oznaci za izbor avatara.

[Kartica profila](www/assets/kartica-profila-clay-3d.png) stoji uz naslov „Način igranja” u podešavanjima. Na krem podlozi sa zlatnim obodom su mint figura profila i dve tamnoplave linije. Koristimo providni PNG od 192 × 132 px.

[Domaćin privatne sobe](www/assets/domacin-clay-3d.png) je mint figura profila sa zlatnom krunom i mint dijamantom. Providni PNG od 192 × 192 px stoji u prvom kružiću ispred četiri mesta za pozivanje prijatelja. Uz imena prijatelja na listi za pozivanje koristimo figuru profila bez krune.

[Nadimak](www/assets/nadimak-clay-3d.png) je mint znak @ uz polje „Ime u igri” pri kreiranju gostujućeg profila. Providni PNG od 192 × 192 px prikazujemo u veličini 24 × 24 px. Znak ostaje izvan unetog imena.

Dok traje provera nadimka, dugme „Uđi kao gost” prikazuje „Provera imena...” i istu [lupu](www/assets/splash-predmet-detail.png) kao pri traženju protivnika u kvizu. Lupa miruje kada je uključeno smanjeno kretanje. Posle odgovora servera vraća se strelica.

[Odjava](www/assets/odjava-clay-3d.png) prikazuje krem strelicu sa zlatnim obodom koja izlazi iz mint okvira. Providni PNG od 192 × 192 px prikazujemo na dugmetu „Odjavi se” u podešavanjima profila.

## Sistem

[Zupčanik](www/assets/zupcanik-clay-3d.png) uz naslov uvoda „Podešavanja” prati koralni zupčanik sa medaljona sobe. Providni PNG od 192 × 192 px ima sedam zaobljenih zubaca i otvorenu sredinu. Veličina prati slova naslova na oba pisma.

[Podešavanja](www/assets/sobe-mat/podesavanja.png) koriste isti PNG zupčanika sa klizačima u glavnom meniju, uz naslov, u uvodu i kao statičan ukras u pozadini. Svih sedam aktivnih tema skriva pozadinski ukras.

[Sistem](www/assets/podesavanja-sistem-clay-3d.png) prikazuje tri uspravna krem klizača sa dva mint i jednim zlatnim dugmetom. Koralni zupčanik u donjem desnom uglu prati izgled zupčanika na ikoni „Profil”. Isti providni PNG od 192 × 192 px koristimo na kartici „Sistem” i u uvodu podešavanja.

[Klizači](www/assets/klizaci-clay-3d.png) stoje uz naslov „Sistem” unutar panela podešavanja. Tri vodoravne krem trake nose dva mint i jedno zlatno dugme. Koristimo providni PNG od 192 × 192 px.

[Zvuk](www/assets/zvuk-clay-3d.png) koristi jedan providni PNG od 384 × 144 px. Muzika i zvučni efekti imaju odvojene kontrole. Dodir menja jačinu između četiri nivoa. Leva polovina prikazuje uključen zvučnik sa mint talasima, a desna isključen zvučnik sa koralnim znakom ×. Obe polovine prikazujemo u istoj veličini od 24 × 18 px.

[Pismo](www/assets/pismo-clay-3d.png) prikazuje aktivno pismo tamnoplavim slovima na krem kartici sa zlatnim obodom. Leva polovina providnog PNG fajla od 384 × 144 px sadrži latinično „AB”, a desna ćirilično „АБ”. Na dugmetu prikazujemo jednu karticu od 24 × 18 px.

## Ikone u Riznici

Četiri ikone kategorija imaju 192 × 192 px, a šest ikona efekata 384 × 384 px. Pri standardnoj veličini teksta to pokriva prikaz do 42 i 92 CSS piksela pri gustini 4×. Sve su providni PNG fajlovi u punoj boji. Izvornici od 1254 × 1254 px dostupni su u Git reviziji `aa69360` pod istim imenima u `www/assets`.

Kartice „Teme”, „Efekti”, „Tastature” i „Avatari” koriste iste lokalne PNG ikone kao uvod u Riznicu. U uvodu svaka ikona ima naziv ispod nje. Sedam slika tema učitava se tokom uvoda. Slike efekata i kolekciju avatara pripremamo tek pri otvaranju njihovih kartica.

Ako slika teme nedostaje, prikazujemo odgovarajuću PNG ikonu kategorije iz igre, a zatim njen lokalni SVG ako PNG nije dostupan. Za nedostupnu sliku efekta koristimo ikonu kartice „Efekti”. Pregledi tastatura prikazuju slova na aktivnom pismu i koriste iste PNG ikone za [brisanje](www/assets/brisanje-clay-3d.png) i [razmak](www/assets/levo-desno-clay-3d.png) kao tastatura u igri.

## Teme u podešavanjima i Riznici

U Riznici su četiri reda sa po dve jednake kartice. Uvodna kartica sa [paletom](www/assets/riznica-teme-clay-3d-navy-v2.png) i brojem tema stoji levo od Države. Poslednji red čine Životinja i Predmet.

[Država](www/assets/riznica-tema-drzava-clay-3d.png) prikazuje plavi globus sa zelenim kontinentima, zlatnim lukom, koralnom zastavicom i mint pinom. Isti providni PNG od 256 × 256 px koristimo pri izboru teme u podešavanjima i u Riznici. U Riznici polje `slikaTeme` ima prednost nad ikonom kategorije iz igre.

[Grad](www/assets/riznica-tema-grad-clay-3d.png) prikazuje gradsku većnicu sa koralnom kupolom, zlatnim obodom i lučnim prozorom. Ispred nje je fontana sa tirkiznom vodom. Isti providni PNG od 256 × 256 px koristimo u podešavanjima i Riznici.

[Reka](www/assets/riznica-tema-reka-clay-3d.png) prikazuje tirkiznu reku koja vijuga između zelenih brda. Zlatna kap je na vrhu, a lokvanj sa koralnim cvetom pluta u prvom planu. Isti providni PNG od 256 × 256 px koristimo u podešavanjima i Riznici.

[Planina](www/assets/riznica-tema-planina-clay-3d.png) prikazuje plavi i koralni vrh pod snegom. U podnožju su dve jelke i zlatna staza koja vijuga kroz zelenu livadu. Isti providni PNG od 256 × 256 px koristimo u podešavanjima i Riznici.

[Biljka](www/assets/riznica-tema-biljka-clay-3d.png) prikazuje koralni cvet i pupoljak u saksiji od terakote sa zlatnim obodom. Iza listova je krem luk staklenika. Isti providni PNG od 256 × 256 px koristimo u podešavanjima i Riznici.

[Životinja](www/assets/riznica-tema-zivotinja-clay-3d.png) prikazuje sklupčanu narandžastu lisicu sa krem obrazima i svetlim vrhom repa. Pored repa je koralni cvet sa zlatnom sredinom. Isti providni PNG od 256 × 256 px koristimo u podešavanjima i Riznici.

[Predmet](www/assets/riznica-tema-predmet-clay-3d.png) prikazuje tirkiznu stonu lampu, koralnu knjigu, lupu sa zlatnim obodom i čašu sa dve olovke. Isti providni PNG od 256 × 256 px koristimo u podešavanjima i Riznici.

## Zaključan sadržaj

[Katanac](www/assets/katanac-clay-3d.png) je zlatan, sa krem lukom i tamnoplavom ključaonicom. Isti providni PNG od 192 × 192 px prikazujemo u gornjem desnom uglu zaključanih tema u podešavanjima i uz nazive zaključanih tema, efekata i tastatura u Riznici. U besplatnom test režimu svi ovi predmeti su otključani i katanac se ne prikazuje.

## Prijatelji

[Lista prijatelja](www/assets/soba-prijatelja-prijatelji-clay-3d.png) prikazuje dvoje zagrljenih prijatelja u mint dukserici i koralnoj majici. Isti providni PNG od 256 × 256 px koristimo na kartici „Lista”, u uvodu i kao ukras u pozadini Sobe prijatelja. Ako prikaz avatara pojedinačnog igrača nije dostupan, koristimo ikonu [Profil](www/assets/profil-clay-3d.png).

[Zahtevi](www/assets/soba-prijatelja-zahtevi-clay-3d.png) prikazuju mint kovertu sa krem preklopom, koralnim srcem i zlatnim plusom na ljubičastom pečatu. Isti providni PNG od 256 × 256 px koristimo na kartici „Zahtevi”, u uvodu Sobe prijatelja i uz ime pošiljaoca svakog zahteva.

[Dodaj prijatelja](www/assets/dodaj-prijatelja-clay-3d.png) prikazuje mint figuru sa zlatnim plusom. Isti providni PNG od 192 × 148 px koristimo u uvodu Igrača uživo, na dugmadima za dodavanje prijatelja, uz naslov „NOVI ZAHTEV” i na profilu dok igrač ne izabere avatar.

[Plus](www/assets/plus-clay-3d.png) je samostalni zlatni znak sa ikone „Dodaj prijatelja”. Isti providni PNG od 192 × 192 px koristimo uz naslov u uvodu Sobe prijatelja i na praznim dugmadima sa klasom `plus-ikona`. U privatnoj sobi svako od četiri mesta prikazuje plus dok igrač ne izabere prijatelja, a zatim njegov inicijal.

[Već ste prijatelji](www/assets/vec-prijatelji-clay-3d.png) prikazuje mint figuru sa krem kvačicom i zlatnim obodom. Na listi igrača uživo ovaj providni PNG od 192 × 148 px označava postojeće prijateljstvo. Dugme uz ime prijatelja tada je neaktivno.

[Korpa](www/assets/korpa-clay-3d.png) je koralnocrvena sa zlatnim obodom i tri krem crtice. Providni PNG od 192 × 192 px koristimo na dugmetu „Izbriši prijatelja”. Dok čekamo odgovor servera, dugme je neaktivno i prikazuje [peščani sat](www/assets/pescani-sat-clay-3d.png).

## Antena

[Antena](www/assets/antena-clay-3d.png) stoji desno od naslova „IGRAČI UŽIVO”. Zlatni stub, dva para krem talasa i tirkizna podloga čine jedan providni PNG od 192 × 192 px. Ikona se pri ulasku blago uvećava i ostaje nagnuta 11° ulevo.

## Peščani sat

[Peščani sat](www/assets/pescani-sat-clay-3d.png) ima svetlotirkizno telo i zlatni pesak. Isti providni PNG od 144 × 192 px koristimo za zahtev za prijateljstvo na čekanju i uz poruku „Reklama se prikazuje…” u Tokenima.

## Pokretanje reklame

[Play](www/assets/play-clay-3d.png) je zaobljeni krem trougao sa zlatnim obodom, okrenut udesno. Providni PNG od 152 × 192 px prikazuje se na dugmetu „Gledaj reklamu (+1)” u Tokenima. Dok reklama traje, dugme prikazuje peščani sat. Maksimum je 5 tokena. Tri žetona na ilustraciji predstavljaju simbol. Broj dozvoljenih dnevnih dopuna je 3.

## Filmska klapa

[Filmska klapa](www/assets/filmska-klapa-clay-3d.png) ima tamnoplavu osnovu, krem pruge i krem-zlatni znak Play. Isti providni PNG od 192 × 192 px koristimo na dugmetu „Nagrada ×2” u Dnevnom izazovu, na dugmetu „×2 Reklama” na ekranu konačnog plasmana i u većem formatu tokom testnog prikaza reklame.

## Poklon

[Poklon](www/assets/poklon-clay-3d.png) je koralna kutija sa zlatnom trakom i mašnom. Providni PNG od 192 × 192 px stoji na dugmetu „×3 Video” na ekranu konačnog plasmana. Prikazujemo ga u istoj veličini kao filmsku klapu na susednom dugmetu.
