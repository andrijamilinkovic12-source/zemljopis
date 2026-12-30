# Zemljopis · 54/65 · Fluidnost i odziv

## Opseg i zaštita

1. arhiva/odziv-54/pocetno.json beleži SHA-256 i veličine 14 originala i četiri kontrolna fajla. Originali su pod svojim relativnim putanjama izvan isporuke.
2. scripts/test-odziv-54.cjs meri izolovane obrađivače u Edge-u na lokalnom DOM-u 360 × 780. Mrežni zahtevi se presreću. Pokretanje iz korena sa node scripts/test-odziv-54.cjs --pre koristi arhivirane module, bez --pre koristi aktivne. Pismo je zajedničko.
3. game.js čita živu kolekciju polja table, uključujući programski vraćene vrednosti. Svaki unos i dalje odmah zapisuje celu tablu. dnevniizazov.js zadržava oba sinhrona upisa. Dnevni i zemljopis-kviz.js izbegavaju suvišne promene stanja dugmeta.
4. keyboard.js izbegava nepotrebna pomeranja i ponovljene upise iste visine i razmaka. globalchat.js meri visinu jednom nakon vraćanja na auto.
5. Brzo kucanje, dva prsta, pisma, digrafi, promena polja, fizički tasteri, rast i skupljanje poruke, simulirani zvuk i haptika provereni su lokalno.
6. Simulacija 5 s pri 60/90/120 Hz broji pozive za crtanje sa pravilnim vremenskim oznakama. Efekat je pre imao 300/225/300, posle 300/300/300. Na 90 Hz razmak se smenjuje između jednog i dva osvežavanja.
7. efekti-pobede.js održava planirani ritam, preskače propuštene kadrove i zadržava postojeći korak vremena animacije. clay-props.js crta kompas preko requestAnimationFrame uz cilj 30 Hz. Pri modelovanoj ceni crtanja 2 ms broj crtanja je porastao sa 142 na 150 na sve tri frekvencije. Ovo nije merenje potrošnje ili FPS-a uređaja.
8. Canvas efekta obnavlja dimenzije nakon ResizeObserver signala i nastavka. Bez podrške ostaje prethodno čitanje. U simulaciji sa stalnom veličinom i bez isporuke događaja posmatrača broj očitavanja širine pao je sa jednog po nacrtanom kadru na jedno ukupno. Proverena je i stvarna promena veličine u Edge-u. Nisu menjani detalji, rezolucije, trajanja, prelazi tema ili smanjeno kretanje. Za dodatne izmene tema nema dokaza o usporenju.
9. Provereni su unos uz aktivno probno platno, skrivanje tastature, pauza i nastavak efekta, pagehide, poslednji zapis, odvojeni ključevi i povratak. Prošli su test-odziv-54, odziv-tastature, ui-41/42/43, grafika-45, zvuk-46, haptika-47, animacije-48/50, efekti-49, memorija-53, resursi-53, prekidi-local, kviz-potvrde i chat-local iz scripts (prefiks test-).
10. Sedam modula preslikano u android/app/src/main/assets/public. Svih 516 www fajlova odgovara Android kopijama. Kontrole ekonomija.js, povratak.js, sobe.js i server.js ostale su iste.

## Merenja

parovi.txt sadrži tri uzastopna para pre/posle. pre.txt i posle.txt su ranije serije. Svaki niz prikazuje p50, p95 i prosek u ms za 600 unosa posle 60 zagrevanja, u grupama od 30. Događaj pointerdown je sintetički, za chat se meri promena vrednosti i input. Uključena je sinhrona obrada do povratka iz događaja, bez čekanja iscrtavanja ili fizičkog dodira. Provera zapisa je izvan tajmera. Medijane tri serije su sledeće.

| Obrada | prosek pre / posle ms | p95 pre / posle ms |
|---|---|---|
| Tabla | 0,0548 / 0,0617 | 0,2 / 0,2 |
| Dnevni | 0,0562 / 0,0515 | 0,2 / 0,2 |
| Kviz | 0,0248 / 0,0232 | 0,1 / 0,1 |
| Chat | 0,1630 / 0,1327 | 0,4 / 0,3 |

Čitanja scrollHeight u chatu 1320 → 660. Uzorci su kratki i pojedinačna vremena grubo zaokružena. Nema pouzdane potvrde ubrzanja table. Prosek je u ovoj seriji nešto veći, u prethodnoj manji. Fizički Android, stvarno vreme do prikaza, GPU, sistemska tastatura, vibracija, zvučnik i živa partija nisu mereni.

## Potpuno vraćanje

1. Proveriti dužine i SHA-256 originala u arhivi prema pocetno.json i aktivnih fajlova prema zavrsno.json. Pri razlici sačuvati naknadne izmene odvojeno i rešiti konflikt pre vraćanja.
2. Kopirati 14 arhivskih originala na odgovarajuće relativne putanje, svako stablo iz sopstvene kopije. Četiri kontrolna fajla ostaviti netaknuta.
3. Izdvojiti ODZIV-54.md i scripts/test-odziv-54.cjs van projekta. Proveriti početne sume i sačuvati celu arhivu odziv-54 izvan projekta ako se vraća i struktura. Ne dirati arhive prethodnih zadataka.
