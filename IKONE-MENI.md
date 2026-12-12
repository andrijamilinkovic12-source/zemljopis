# Ikone glavnog menija

Referentna ikona za materijal, svetlo i prikaz valute je [Dukati](www/assets/status-dukati-clay-3d-v2.png).

## Oblik i materijal

Ikone prate stil **3D Soft Clay Mat**. Zadržavamo siluetu i prepoznatljivu akcentnu boju svake postojeće ikone. Predmeti imaju zaobljene ivice i mat površinu. Meko svetlo dolazi odozgo sleva, a kratka kontaktna senka razdvaja predmete od tamnoplave podloge. Za meni izvozimo kvadratni PNG sa providnom površinom oko medaljona. Glavni motiv treba da bude čitljiv i na veličini statusne ikone od oko 40 px.

## Zajednička paleta

| Uloga | Osnovna boja |
| --- | --- |
| Tamnoplava podloga | `#19283F` |
| Zlato dukata i zlatnih obruba | `#E9A332` |
| Osvetljeni zlatni reljef | `#FFD478` |
| Mint dijamant i mint obrub | `#85DCC0` |
| Osenčene fasete dijamanta | `#4EAD96` |

## Dukat i dijamant

[Dukat](www/assets/dukat-clay-3d.png) je zlatnik sa zaobljenim obodom i izdignutom zlatnom kartom sveta. Pojedinačni PNG koristimo uz iznose, cene i nagrade. U glavnom meniju ostaje medaljon sa više dukata i dijamantom. Na svim vidljivim licima novčića ponavljamo isti raspored kontinenata, prilagođen uglu gledanja.

[Dijamant](www/assets/dijamant-clay-3d.png) je brušen mint kamen sa širokom gornjom plohom, jasnim fasetama i suženim donjim delom. Zadržava istu boju i oblik u svim veličinama. U uvodu Riznice vrh je okrenut nadole.

## Navigacija

[Strelica Nazad](www/assets/nazad-clay-3d.png) je samostalan krem znak sa zlatnim obodom na providnoj pozadini. Dugmad sa klasom `settings-back-button` već prikazuju strelicu. Za ostalu dugmad za povratak koristimo klasu `nazad-ikona`. Dugme bez vidljivog teksta treba da ima `aria-label` koji opisuje radnju.

[Strelica Napred](www/assets/napred-clay-3d.png) je par strelici Nazad. Klasa `napred-ikona` prikazuje je desno od teksta samo kada je dugme aktivno. Koristimo je za ulazak, nastavak igre i prelazak na sledeći prikaz. Strelice između podataka i oznake za prevlačenje zadržavaju svoj oblik.

[Igraj ponovo](www/assets/igraj-ponovo-clay-3d.png) je kružna strelica u smeru kazaljke na satu, sa krem licem i zlatnim obodom. Klasa `igraj-ponovo-ikona` dodaje je ispred teksta na dugmetu za novu partiju.

[Kvačica Potvrdi](www/assets/potvrdi-clay-3d.png) ima isto krem lice i zlatni obod kao strelica Nazad. Klasu `potvrdi-ikona` koristimo za potvrdu izbora, tačne odgovore, opremljene predmete i završene zadatke. Dugmad za potvrdu unosa u Dnevnom izazovu i kvizu prikazuju isti PNG ispred teksta.

[Krstić Otkaži](www/assets/otkazi-clay-3d.png) ima koralnocrveno lice i isti zlatni obod kao kvačica. Klasu `otkazi-ikona` koristimo za zatvaranje, odbijanje zahteva i netačne odgovore. Klasa `otkazi-dugme` dodaje krstić ispred teksta „Odustani”.

## Token

Prednji žeton na [ikoni sobe Tokeni](www/assets/status-tokeni-clay-3d-v2.png) služi kao uzor za pojedinačni token u celoj igri. Ima svetlozeleno lice, zaobljen smaragdnozeleni obod sa četiri zlatna umetka i izdignut zlatni trougao okrenut udesno. Kada se token pojavi unutar druge ikone, koristimo isti žeton u veličini i perspektivi te scene. Tri preklopljena žetona na tamnoplavoj podlozi čine ikonu sobe Tokeni.

## Pehar

[Univerzalni pehar](www/assets/pehar-clay-3d.png) prati zlatni pehar iz [Sobe trofeja](www/assets/soba-trofeja-clay-3d-navy-v4.png). Ima poklopac, dve uvijene ručke i mint dijamant u zlatnom prstenu. Za samostalni pehar koristimo klasu `pehar-ikona` ili isti PNG na listi šampiona. Medaljon sa policom ostaje oznaka sobe.

## Kruna

[Univerzalna kruna](www/assets/kruna-clay-3d.png) ima tri zaobljena vrha po uzoru na ikonu Rekordi. Zlato i mint dijamant prate pehar. Klasu `kruna-ikona` koristimo za pobednike runde, prvo mesto u konačnom plasmanu, svetskog rekordera, uvod u Put oko sveta i dolazak na Antarktik.

## Medalje

[Zlatna](www/assets/medalja-zlatna-clay-3d.png), [srebrna](www/assets/medalja-srebrna-clay-3d.png) i [bronzana medalja](www/assets/medalja-bronzana-clay-3d.png) imaju istu krem zvezdu sa zlatnim obodom, lovor i dve kratke tamnoplave trake. Na Top listi i u Rekordima redom označavaju prva tri mesta. U konačnom plasmanu meča prvo mesto zadržava krunu, a drugo i treće dobijaju srebrnu i bronzanu medalju.

## Zvezda dostignuća

[Zvezda dostignuća](www/assets/zvezda-dostignuca-clay-3d.png) je zajednički vizuelni znak za otključano dostignuće. Ima pet zaobljenih krakova, jedan vrh okrenut nagore, krem lice sa blagim reljefom i zlatnu ivicu. U drugim ikonama koristimo isti oblik i boje. Postolje pripada polici u [Sobi trofeja](www/assets/soba-trofeja-clay-3d-navy-v4.png).

Klasa `zvezda-ikona` koristi [PNG od 192 × 192 px](www/assets/zvezda-dostignuca-clay-3d-192.png) u uvodima Top liste i Dnevnog izazova, uz poene i uz naziv efekta „Zvezdana prašina”. U odeljku „Tvoj plasman” zvezda označava plasman od četvrtog mesta nadalje. Prva tri mesta imaju medalje.
