# 34/65 — Latinica, ćirilica i preslovljavanje

U običnim stranicama učitati `www/pismo.js` pre baze, podešavanja i pravnih dokumenata. Node učitava isti modul kroz `www/bazapodataka.js`. Izbor pisma igre ostaje postavka uređaja. Samostalni dokumenti prihvataju parametar `pismo=cirilica` ili `pismo=latinica`. Status uslova i politike ostaje nacrt.

## Prikaz i unos

- `SrpskoPismo.prikaz` obrađuje natpise i poruke. Tehnički nazivi, adrese i evidentirani višečlani strani izrazi ostaju u izvornom zapisu. `SrpskoPismo.odgovor` obrađuje zvaničan naziv kao celinu. Nazive sa stranim slovima čuva u celosti. Prepoznavanje jezika samo po slovima ima ograničenja. Nema novih geografskih transkripcija.
- Nadimke, poruke igrača i slobodne odgovore odvojiti od sistemskog teksta pre preslovljavanja. Koristiti tekstualne čvorove ili bezbedno kodiran tekst i oznaku `data-zadrzi-izvorno-pismo="true"`. Isti postupak važi za naknadno dodate čvorove. Vrednosti polja, jednokratni kodovi, sadržaj izvoza i odredišta spoljnih veza ostaju izvorni.
- U rezimeu klasične igre strelica razdvaja primljeni unos i naziv iz baze kada se razlikuju. Za netačan odgovor nema izmišljenog rešenja. U kvizu i dnevnom izazovu razlikuju se slobodan unos, odabrane opcije, pločice, primeri i rešenja. Bonus je sistemska poruka.
- Tasteri LJ, NJ i DŽ ostavljaju po jednu operaciju brisanja. Dva zasebna pritiska ostavljaju dve. Istorija važi za konkretno polje u memoriji. Posle spoljne izmene ili ponovnog učitavanja nema nagađanja kojim je tasterima nastao tekst.

## Kompatibilnost

Jednoznakovni latinični digrafi i njihove dvoslovne varijante imaju isti ključ. INJEKCIJA se prikazuje kao ИНЈЕКЦИЈА. Tačan ćirilični zapis prihvata se uz ranije prihvaćeni ИЊЕКЦИЈА. Izuzetak u proveri važi samo za celu reč ИНЈЕКЦИЈА. LJ, NJ i DŽ ostaju različiti od L, N i D. DJ i DZ ne zamenjuju Đ i DŽ. LIDZ ostaje doslovan naziv. Pravila početnog slova, jedne greške, višeznačnosti i ključeva iz 31–33 ostaju na snazi.

## Izolovane kontrole

`scripts/test-pismo-34.mjs` proverava svih 23.596 oblika i ključeva i čuvanje 3.720 zapisa sa stranim slovima iz evidencije 31. Obuhvata i simulirane događaje prikaza, promene pisma, brisanje tasterima, bonus na P, predaju i prvi korak stranice za brisanje. Nema pravog naloga, mreže ni zahteva za stvarno brisanje.

Kontrole kategorija, validacije, srpskih slova, gradova, posebne poruke, dnevnog izazova, kviza, pikada, podešavanja i uslova dopunjuju ovu proveru. Fond od 565 zadataka, 366 proverenih rasporeda, 78 ciljeva i pragovi balansa C ostaju isti. Izolovane kontrole ne potvrđuju prelom teksta i čitač ekrana na uređaju.
