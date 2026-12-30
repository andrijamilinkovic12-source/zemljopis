# 64/65 · Lokalna priprema za Google Play

**Objava blokirana.** Presek 1.0.16 (16). Ovaj direktorijum je van www i Android resursa. Nema odobrenih materijala. Nije menjan status dokumenata, verzija, profil, balans C niti integracija.

## Rezultati B1–B11

1. arhiva/play-64/originali.zip sadrži 23 slike, tablet ZIP, pet tekstova licenci i napomenu uz mapu. pocetno.json navodi sume tih 30 ulaza. kontrole.json pokriva 552 fajla uključujući www, server, konfiguraciju i istorijske dokaze.
2. inventar.json beleži format iz sadržaja, dimenzije, veličinu, providnost, sumu i status. Pet JPEG ima pogrešnu ekstenziju. Među 23 slike nema bajtovski identičnih kopija.
3. Kandidati su android/app/src/main/ic_launcher-playstore.png (512 × 512 RGBA, neprozirna) i zemljopis-feature-graphic-1024x500.png (1024 × 500 RGB). www/assets/zemljopis-app-icon-512.png je različita alternativa sa providnošću. Potrebna je vizuelna, brend i pravna potvrda, uključujući kadriranje i čitljivost na maloj površini.
4. snimci.md izdvaja stare snimke i povezuje 15 novih prikaza sa otvorenim zadatkom 62.
5. prava.md vodi poreklo, nedostajuće dokaze i obaveze. Muzika, grafika, mape i ostali nepotvrđeni resursi traže odluku.
6. LICENCE.txt čuva pet celih izvornih tekstova zajedno sa zaglavljima putanja. Ne uključuje zaključak o pravima na ostale resurse.
7. prodavnica.md sadrži nacrte opisa, promocije, beležaka i pristupa recenzenta.
8. podaci.md razdvaja korisničke tokove, primaoce, rokove, brisanje, oglase i moderaciju.
9. Sledeća lista se zatvara dokazima izdavača i proverom konačnog izdanja.
10. scripts/play-64.py je lokalna kontrola ovog preseka. Ne pristupa prodavnici.
11. zavrsno.json u arhivi sadrži završne SHA-256 sume i rezultate. Kontrole su vremenski presek. Kasnije legitimne promene zahtevaju nov presek uz očuvanje istorije.

## Otvorene odluke pre predaje

- [ ] Potvrditi izdavača, rukovaoca, kontakt podrške, tržišta, uzrast, pravne osnove, obrađivače, prenose, rokove, kopije i postupak prigovora. www/uslovi.html i www/politika-privatnosti.html su nacrti. www/verzija-uslova.js ostaje neaktivan. Odobrenje, datum primene i aktivacija su zaseban postupak.
- [ ] Proveriti javne HTTPS adrese politike i /brisanje.html bez prijave za čitanje, razumljiv zahtev bez uređaja, kontakt i stvarno uklanjanje na izolovanom profilu. Uskladiti nazive aplikacije i izdavača.
- [ ] Potvrditi Data safety za sve distribuirane varijante, server i SDK, stvarnu upotrebu oglasa, identifikatora i eventualnih kupovina. Proveriti konačan paket i udaljeni sadržaj zajedno.
- [ ] Popuniti ciljnu publiku i IARC prema stvarnoj igri, četu, interakcijama, sadržaju drugih korisnika i virtuelnim nagradama. Ne pretpostavljati starosnu ocenu na osnovu obrazovne teme. Ako su uključena deca, posebno proveriti zaštitu dece, društvene funkcije i oglase.
- [ ] Razrešiti prijavljivanje korisnika i blokiranje između igrača iz podaci.md. Potvrditi moderatore, odziv, pravila, kontakt za žalbe i mere protiv zloupotrebe.
- [ ] Potvrditi pristup recenzentu za sve funkcije, lokalizacije, tekstove, snimke, licence i aktuelnost beležaka. Ne koristiti stvarne korisničke podatke.
- [ ] Priložiti rezultate fizičkog testiranja iz 62 i odgovarajući proveren paket iz 63. U PAKETI-63.md nijedan stari kandidat nije prihvatljiv.

## Lokalna provera i vraćanje

Iz korena projekta koristiti postojeći Python sa Pillow, bez instalacija. Komanda `python -B -I scripts/play-64.py` vraća 0 ako se presek podudara, uključujući poznate nedostatke. Kod 1 označava neuspeh provere. Komanda `python -B -I scripts/play-64.py --objava` samo proverava blokadu i za podudaran presek vraća 2. Ova verzija nikada ne daje odobrenje za objavu. Provera dužina naziva, kratkog i punog opisa koristi granice 30, 80 i 4000 znakova. Nema automatske provere prava, sadržaja slika, produkcionih servisa ili aktuelnih konzolnih obrazaca.

Za povratak proveriti sume iz zavrsno.json i kontrole.json. Izmene 64 su isključivo novi fajlovi. Izdvojiti samo nepromenjene nove fajlove iz popisa isporuke izvan radnog stabla, sačuvati arhivu. Ako postoji razlika, prvo zasebno sačuvati noviju verziju i zaustaviti vraćanje. Originale nije potrebno prepisivati. U slučaju oštećenja izdvojiti traženu kopiju iz originali.zip u zaseban prazan prostor i proveriti je prema pocetno.json pre zasebne odluke o vraćanju. Baza, korisnici i objavljena aplikacija nisu obuhvaćeni.

## Reference za ručnu proveru

Ranije navedene smernice Google Play, bez mrežne provere u ovom koraku — [materijali](https://support.google.com/googleplay/android-developer/answer/9866151), [priprema unosa](https://support.google.com/googleplay/android-developer/answer/9859152), [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469), [podaci korisnika](https://support.google.com/googleplay/android-developer/answer/10144311), [brisanje](https://support.google.com/googleplay/android-developer/answer/13327111), [sadržaj aplikacije](https://support.google.com/googleplay/android-developer/answer/9859455) i [UGC](https://support.google.com/googleplay/android-developer/answer/9876937).
