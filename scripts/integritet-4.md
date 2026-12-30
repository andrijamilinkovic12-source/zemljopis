# 4/70 — kontrola indeksa i integriteta

- Lokalno pokrenuti `node --test scripts/test-integritet-4.cjs`. Testovi koriste izmišljene podatke i zamenu za MongoDB klijent.
- Za čitanje Atlasa pokrenuti `node scripts/integritet-4.cjs --pregled` iz korena projekta. Koristi postojeći MONGO_URI iz .env za zemljopis_db. Dovoljna su prava čitanja podataka i metapodataka. Ne pokreće server, ne inicijalizuje modele i nema opciju upisa.
- Izlaz 0 označava završen pregled uz usklađene indekse i očuvane podatke u simulaciji. Nalaze proveriti i kada je izlaz 0. Izlaz 1 označava neuspešno čitanje ili pogrešan poziv. Izlaz 2 označava neusaglašene indekse, nepotpunu bazu, nejasnu ligu ili problem sa zaštitom simulacije.

Očekivane indekse u planu ažurirati pri promeni modela. Porede se polja, smer i redosled, jedinstvenost, sparse, TTL, skriveni i parcijalni indeksi i posebna pravila poređenja. Metapodaci se čitaju pre zajedničkog snimka profila, arhive i lige. Izveštaj prikazuje samo zbirne brojeve i poznata polja indeksa. Kontrola je namenjena sadašnjoj maloj bazi i drži izabrana polja u memoriji tokom pregleda.

Simulacija na kopijama predlaže samo rezervacije postojećih imena i izdvajanje isteklih zahteva kod primaoca. Ne dodaje identitete i ne povezuje po imenu. Ne menja arhivu, prijatelje ili nagrade. Evidencije ponovljenih događaja proveravaju se po profilu, bez ponovnog obračuna istorije partija. Prisustvo ključa nije potvrda vlasništva.

Pre eventualne primene nakon provere oporavka u 5/70 ponoviti pregled i proveriti vlasništvo, trenutno ime, jedinstvenost i reviziju odnosa. Za zahtev ponovo uporediti pošiljaoca, datum, identifikator ako postoji i istek na serverskom satu. Preskočiti izmenjene ili nejasne stavke. Ne koristiti TTL na dokumentu igrača radi uklanjanja zahteva. Ne sabirati broj kandidata iz 3/70 i 4/70 jer se profili preklapaju.
