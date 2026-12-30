# Zemljopis · 44/65 · Ikone, medaljoni, ilustracije i avatari

Opcija B čuva izvorne slike. Kadriranje i reljef kontroliše prikaz u `www/`. Identifikatori igrača, vlasništvo, iznosi, nagrade, pragovi balansa C i pravila partije ostaju isti. Dimenzije kontrola, fokus, natpisi i prostor za sistemske izreze prate UI 40–43.

## 44.1–44.4 · Standard i motivi

1. Pri izboru resursa prvo proveriti namenu u kodu i [katalog motiva](IKONE-MENI.md). Sliku prikazati u izvornim proporcijama, centrirati prema vidljivom obodu i ostaviti slobodan prostor za reljef. Optičke korekcije se odnose na sliku unutar kontrole.
2. Aktivnih 13 medaljona u `www/assets/sobe-mat/` imaju 256 × 256 px. Obod pri neprozirnosti iznad 90/255 obuhvata 248–250 px. CSS korekcija je najviše 0,4% u oba smera. Ulazi, zaglavlja i uvodi dele isti motiv sobe. Prijatelji imaju dva lika i srce, poziv kovertu, a igrači na mreži grupu sa signalom.
3. Dukat, pehar, kruna, munja, zupčanik i katanac koriste samostalne `*-clay-3d.png` uzore. Za zvezdu dostignuća aktivna je verzija `-192.png`. Plava vrata kolekcije imaju sopstvenu bravu. Kompas i lupa dele obradu iz `clay-props.js`. Sačuvane su posebne perspektive predmeta unutar složenih ilustracija.
4. `category-icons.js` povezuje sedam osnovnih PNG ikona sa sedam SVG zamena. Cilj je duža vidljiva osa od približno 74% izvornog kvadrata. SVG i PNG imaju različite margine pa imaju odvojene faktore u `style.css`. Ako obe slike izostanu, uz polje ostaje naziv. U Riznici redosled zamene je ilustracija artikla, kategorija PNG, kategorija SVG. Posle poslednjeg neuspeha nema ponovnog učitavanja u krug.

## 44.5–44.7 · Panel i kolekcije

5. U `index.html` su četiri nezavisna motiva. Dukat i žetoni koriste `dukat-clay-3d.png` i `status-tokeni-clay-3d-v2.png`. Igrači i čet koriste medaljone `online.png` i `chat.png`. CSS crta podlogu i pregrade. `asset-preloader.js` priprema samo potrebne ikone panela.
6. `menu-cutout.js` i dalje određuje položaj i širinu krila. Puni panel ima tri pregrade. Podeljeni ima po jednu na svakom krilu. Središnji prostor ostaje slobodan. Slika tri žetona označava valutu, a broj uz nju stanje do 5. Konačni plasman koristi klapu za ×2 i poklon za ×3.
7. `kolekcije.js` koristi isti broj kartice za detalj od 512 px i minijaturu sa nastavkom `-m` od 240 px. Sve 43 kartice prikazuju se u celom kadru, uključujući naslovne slike albuma. Pri grešci se jednom pokušava druga veličina. Zaključana kartica ima samo `brava.png`. `album.png` označava ulaz.

## 44.8–44.10 · Portreti i putnici

8. CSS koristi postojeće margine, uz ciljnu visinu siluete oko 184 od 216 px. Posebne korekcije čuvaju kosu i rekvizite. Kružne maske imaju dodatni prostor. U duelu okvir ima 30 px do širine ekrana 350 px, zatim 35 px. Okvir nosi boju igrača, a unutrašnji `img` zadržava ID i menja kadar. Pozivi koriste zasebne slike bez tog okvira.
9. `PodesavanjaManager.izvorAvatara` bira minijaturu ili veliki portret. Kviz i pozivi koriste isti katalog kroz `KvizManager.izvorAvatara`. Nepoznat ID pri tom izboru vodi na Atlas. Kod greške redosled je minijatura, veliki portret, ikona profila. Riznica i putovanje zadržavaju lokalne završne zamene.
10. Za svaki od 24 ID-a postoje portret 432 × 432, minijatura 216 × 216 i tabla putnika 600 × 672 sa 20 kadrova od 120 × 168 px. Prvih 16 služi hodu, preostala četiri okretu. CSS kadriranje ne utiče na izvorne koordinate u `scripts/putnici-3d.mjs`.

## 44.11 · Istorijski resursi

Sačuvani su raniji paneli `meni-status-chat-clay.png`, `meni-status-levo.png`, `meni-status-desno.png` i `meni-status-clay.png`. Glavni meni više ih ne učitava. Isto važi za stare uzore `status-dukati-clay-3d-v2.png`, `status-igraci-uzivo-clay-3d-v2.png`, `put-moj-kompas-clay-3d.png`, `lupa-clay-3d.png` i ranije `mode-*-navy-*.png` ikone režima. Oznaka verzije sama po sebi ne određuje status. Ikone kartica Riznice sa oznakom navy i dalje se koriste.

## 44.12 · Provera

- `node scripts/test-grafika-44.cjs` koristi izolovan Edge sa lokalnim resursima i blokiranom mrežom. Opcija `--pregled` čuva snimke u `tmp/grafika-44/`.
- Puni panel je proveren pri 320 × 568, 360 × 740, 430 × 932, 768 × 1024 i 844 × 390. Podeljeni je proveren pri 320 × 640, 360 × 740, 390 × 844, 430 × 932 i 768 × 1024 sa simuliranim izrezom.
- Provera obuhvata dekodiranje oba formata kategorija, oba formata kartice, vidljivi sadržaj svakog od 480 kadrova i uklapanje portreta u krug. Vizuelno su upoređeni portreti i mirne figure. Za oba okvira duela provereni su svih 24 lika i ikona profila pri širinama 320, 350, 351 i 430 px.
- Dodatne provere su `test-ui-41.cjs`, `test-ui-42.cjs`, `test-ui-43.cjs` i `test-podesavanja-local.mjs` u `scripts/`. Simulirani DOM podešavanja podržava atribute pristupačnosti. Android kopije izmenjenih web fajlova porede se po sadržaju sa izvorima.
- Provere ne obuhvataju fizički uređaj, prave profile, server, izradu paketa ili objavu.
