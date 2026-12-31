# Podešavanje bezbednog globalnog četa

Globalni čet prihvata poruke samo od prijavljenog profila koji je prihvatio pravila. Svaka poruka nosi serverski `playerId` i trenutni nadimak iz baze; klijent ne može da ih zada.

## Podešavanja okruženja

Dodaj ove vrednosti na produkcionom serveru, bez upisivanja tajni u repozitorijum:

```env
# Dodatni web origin-i koji smeju da koriste Socket.IO, odvojeni zarezom.
SOCKET_CORS_ORIGINS=https://tvoj-domen.rs

# Player ID-jevi moderatora, odvojeni zarezom. Prazna vrednost znači da nema moderatora.
CHAT_MODERATOR_PLAYER_IDS=player-id-prvog-moderatora,player-id-drugog-moderatora

# Dodatni izrazi koje server maskira sa ***, odvojeni zarezom.
CHAT_BLOKIRANI_IZRAZI=izraz1,izraz2

# Samo za interno testiranje: traži prihvatanje pri svakom novom otvaranju četa.
# Ne postavljati na produkcionom serveru.
CHAT_TEST_UVEK_TRAZI_PRAVILA=false
```

Produkcija prihvata poreklo web izdanja. Lokalni razvoj i lokalni Android koriste razvojni server. Dodatne domene navedi u SOCKET_CORS_ORIGINS.

## Kontrolisani prelazak na privatne sobe (28/70)

1. Lokalna provera. Podrazumevani režim je `globalni`. Komanda `node scripts/pripremi-chat-28.cjs --plan` prikazuje plan za sedam kolekcija i 25 indeksa bez povezivanja. Šeme imaju isključene autoCreate i autoIndex. Izolovane provere koriste zaseban testni ulaz.
2. Priprema baze zahteva posebno odobrenje. **Pre proširenja baze** prilagoditi `scripts/atlas-5.cjs` i povezane skripte za rezervne kopije jer proveravaju tačan skup kolekcija. Zadržati strogu proveru oba formata, prethodnog i proširenog. Na privremenoj bazi proveriti pravljenje, proveru integriteta i vraćanje oba formata, uključujući indekse i rokove. Napraviti proverenu kopiju pre promene. Potrebni su replica set ili podržani klaster sa transakcijama i prava za pregled kolekcija i indeksa. Skripta koristi već postavljen MONGO_URI iz zaštićenog okruženja. Opcija `--proveri` samo čita stanje. Tek posle odobrenja pokrenuti istu skriptu sa `--primeni` i pravima za kreiranje. Dodaje samo nedostajuće kolekcije i indekse. Neusklađene indekse ne briše. Posle prekida ponoviti proveru, otkloniti uzrok i dovršiti pripremu. Završiti sa `--proveri`.
3. Isporuka sa globalnim četom. Pre prelaska proveriti podršku klijenata za protokol 28 i obraditi preostale globalne prijave. Istorija se ne prenosi u privatne sobe. Stare prijave i odluke zadržavaju svoje rokove.
4. Tek nakon odobrenja postaviti `CHAT_REZIM=privatni` i ponovo pokrenuti servis. Nepoznata vrednost zaustavlja pokretanje. Proveriti čitanje u transakciji i HTTP 204 na /healthz i /readyz. Dok privatni servis nije spreman, obe rute vraćaju 503 i nove Socket.IO veze se odbijaju. Provera pripreme ponavlja se nakon 30 sekundi. Ne održavati paralelno instance različitih režima. Za povratak postaviti `CHAT_REZIM=globalni`, ponovo pokrenuti i proveriti spremnost. Ne brisati privatne kolekcije. Pre povratka proceniti zaštitu korisnika jer globalni režim ne primenjuje privatne blokade i ne obrađuje promene privatnih članstava.

Privatni režim zatvara stari kanal i njegov moderatorski interfejs. Stariji klijenti dobijaju AZURIRAJ_CET za čet. Za sobe važi poseban pristanak na pravila privatni-1. Obaveštenja se prikazuju samo u igri, bez FCM. Ovlašćeni moderator izvan događaja može u odeljku Aktivne mere potvrditi ukidanje utišavanja ili zabrane. Server upisuje odluku i osvežava status na povezanim uređajima.

- Opcije uz tuđu poruku nude lokalno utišavanje, blokiranje i prijavu. Naziv se prijavljuje iz detalja sobe. Razlozi su zajednički klijentu i serveru u `www/chat-razlozi.js`.
- Utišavanje važi za profil i uređaj. Blokada skriva poruke autora, aktivnost, nepročitane poruke i signale blokiranog autora samo za onoga ko ga je blokirao. Sprečava direktne pozive i nove zahteve u oba smera. Ne briše prijateljstva niti članstvo i ne utiče na javno uparivanje. Izbori se menjaju u meniju Privatnost četa.
- Privatna prijava čuva filtrirani dokaz i razlog do 90 dana od prijave. Kontrola članstva, verzije naziva i dostupne istorije obavlja se na serveru. Jedna prijava po sadržaju i profilu. Odvojene evidencije ne doprinose automatskim merama globalnog četa.
- U poslednja 24 sata dva različita prijavitelja povećavaju prioritet. Tri različita prijavitelja u istoj sobi dodatno ga povećavaju. Više soba daje još jedan stepen. Broj prijava nikada ne izriče meru.
- Pregled je u Privatnost četa → Pregled prijava. Ovlašćeni moderator izvan događaja vidi samo predmet, filtrirani dokaz, razloge i prioritet. Prijava ne daje pristup razgovoru. Može odbaciti prijavu, ukloniti poruku, utišati autora na 24 sata ili zabraniti čet. I odluka o meri uklanja prijavljenu poruku.
- Zasebna odluka bez teksta čuva se 90 dana od rešavanja, isteka utišavanja ili ukidanja trajne zabrane. Rok dokaza se ne produžava. Brisanje profila uklanja njegove blokade i povezane prijave. Rokovi fizičkog brisanja zavise od TTL indeksa.
- Izolovane provere obuhvataju `scripts/test-chat-moderacija-27.cjs` i `scripts/test-chat-moderacija-ui-27.cjs`.

## Moderacija globalnog četa

- Istorija četa prikazuje najviše 75 poruka. Pri obradi istorije uklanjaju se poruke stare najmanje 24 sata i odgovarajući originali. Restart servera prazni istoriju.
- Igrač može prijaviti poruku samo jednom; prijava se čuva na serveru.
- Prijave dospevaju za brisanje posle 90 dana. Rešene odluke dospevaju 90 dana nakon rešavanja ili isteka mere. Aktivne zabrane mogu se čuvati do ukidanja. Čišćenje se pokreće na šest sati. Brisanje naloga može ranije ukloniti povezane zapise.
- Tri različita prijavitelja sa otvorenim prijavama protiv istog autora u 24 sata pokreću zabranu pisanja na 24 sata. Dodatne prijave ne produžavaju meru. Nakon isteka ili ukidanja računaju se samo nove prijave.
- Prihvaćena pravila su uslov za prijem poruka, istoriju i prijave. Utišani igrač može čitati i prijaviti. Trajna zabrana važi za čet, uključujući privatne sobe kada su uključene.
- Poruka ima 1–180 znakova. Razmak je 1,2 sekunde, najviše 8 poruka u minutu. Uzastopni duplikati se odbijaju 30 sekundi uz poređenje oba pisma.
- Lista „Utišani igrači“ na uređaju čuva do 200 izbora po profilu i omogućava vraćanje prikaza. Promena nadimka ne utiče na utišavanje.
- Moderator dobija kontrole za utišavanje na 24 sata i trajnu blokadu. Njegov `playerId` mora biti naveden u `CHAT_MODERATOR_PLAYER_IDS`.
- Ugrađeni filter maskira česte srpske i engleske vulgarizme, uključujući latinicu, ćirilicu i jednostavno zaobilaženje razmacima, brojevima ili simbolima. Samo se maskirana verzija šalje u čet.
- Deljenje linkova je zabranjeno. Filter prepoznaje uobičajene URL oblike i domene, a dodatni izrazi se unose preko `CHAT_BLOKIRANI_IZRAZI` i takođe se maskiraju.
- Za pregled kartice pravila tokom razvoja postavi `CHAT_TEST_UVEK_TRAZI_PRAVILA=true`. Isključi je ili ukloni pre produkcije; trajno prihvatanje iz baze tada ponovo važi.

Pokreni proveru pre objave:

```powershell
npm run test:chat-filter
npm run test:chat
```

## Obrada prijava

Igrač bira vređanje i uznemiravanje, govor mržnje, spam i reklamiranje ili drugi razlog. Moderator vidi izvorni tekst, vreme, razlog i stanje prijave bez identiteta prijavitelja. Odluka po poruci rešava sve tada otvorene prijave te poruke. Uklanjanje poruke iz četa ne briše dokaz iz prijave.

Moderator mora uneti obrazloženje. Može odbaciti prijavu, ukloniti poruku, utišati autora na 24 sata, trajno zabraniti pristup četu ili ukinuti aktivnu meru. Brisanje poruke i ograničenje autora su odvojene radnje. Evidencija odluka čuva cilj, moderatora, radnju, vreme, obrazloženje i stanje upisa, bez automatskog kopiranja teksta poruke. Ako odluka ostane u stanju „u toku“, proveriti stanje mere i prijave pre ponavljanja.

Za lokalnu proveru bez mreže i baze koristiti `node scripts/test-chat-local.mjs` i `node scripts/test-chat-filter.mjs`.
