# 3/70 — simulacija strukture profila v1

Skripte nemaju konekciju sa bazom. Pokretanje servera i učitavanje Mongoose modela nisu potrebni.

1. `node scripts/test-profili-3.cjs` proverava strukturu upita i listu dozvoljenih dopuna.
2. `node scripts/profili-3.cjs igracs` i `node scripts/profili-3.cjs kvartalniciklus` ispisuju JSON agregacije. Izvršiti ih kao čitanje na istoimenim kolekcijama, bez dodavanja izlaznih faza. Sačuvati samo zbirne brojeve.
3. `node scripts/test-profili-3.cjs --upit` generiše proveru na 12 izmišljenih ulaza. Pokrenuti agregaciju nad nepraznom kolekcijom. Prvi dokument služi samo kao početni red i odmah se zamenjuje. Proslediti JSON niz rezultata kao jedan argument posle `--rezultat`. Očekuju se dva kandidata u prvom prolazu, nula u drugom i nula grešaka.

## Granice primene

Verzija 1 je predlog u simulaciji. Odsutno polje verzije označava staru strukturu. Postojeću verziju ne prepisivati. Dopunjavaju se samo odsutne pomoćne vrednosti. Datum tokena ostaje netaknut jer utiče na dopunu. Brojači dopuna mogu se preklapati. Prisustvo ključa ne potvrđuje vlasništvo.

- Spojeni zapisi ostaju zaključani za migraciju čak i kada odgovaraju testnom obrascu. Stari test u reviziji 2d9cf84 čistio je po pristupnim ključevima i Google identitetu. Arhivirani gost mogao je ostati bez cilja. Ne brisati, vraćati u aktivne ili spajati po nadimku.
- Za profil bez identiteta prvo proveriti dokaz vlasništva i stare veze. Tek posle potvrde proveriti jedinstvenost identifikatora i normalizovanog imena prema gost.js i www/nadimak.js. U slučaju kolizije ili odsustva dokaza ostaviti zapis netaknut. Ne dodeljivati nove početne valute. Zamena starog pristupa ostaje deo potvrđene prijave u gost.js.
- Provera prijatelja i zahteva poredi broj veza sa odgovarajućim profilima. Potpuna kontrola duplikata i indeksa spada u 4/70. Istorijske plasmane bez identifikatora sačuvati bez povezivanja po imenu.
- Pre eventualnog upisa potrebni su potvrđena rezervna kopija i provera oporavka iz 5/70, nova simulacija i pregled izuzetaka. Obe kontrole očuvanja moraju biti nula. Ponovo proveriti stanje svakog kandidata u trenutku upisa. Agregacija nije izvršna migracija.
