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
CHAT_TEST_UVEK_TRAZI_PRAVILA=true
```

Podrazumevano su dozvoljeni lokalni razvoj, `https://zemljopis.onrender.com` i Capacitor/Ionic origin-i. Za sopstveni domen obavezno navedi `SOCKET_CORS_ORIGINS`.

## Moderacija

- Istorija četa prikazuje najviše 75 poruka. Pri obradi istorije uklanjaju se poruke stare najmanje 24 sata i odgovarajući originali. Restart servera prazni istoriju.
- Igrač može prijaviti poruku samo jednom; prijava se čuva na serveru.
- Prijave dospevaju za brisanje posle 90 dana. Rešene odluke dospevaju 90 dana nakon rešavanja ili isteka mere. Aktivne zabrane mogu se čuvati do ukidanja. Čišćenje se pokreće na šest sati. Brisanje naloga može ranije ukloniti povezane zapise.
- Tri različita prijavitelja sa otvorenim prijavama protiv istog autora u 24 sata pokreću zabranu pisanja na 24 sata. Dodatne prijave ne produžavaju meru. Nakon isteka ili ukidanja računaju se samo nove prijave.
- Prihvaćena pravila su uslov za prijem poruka, istoriju i prijave. Utišani igrač može čitati i prijaviti. Trajna zabrana ukida pristup samo globalnom četu.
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
