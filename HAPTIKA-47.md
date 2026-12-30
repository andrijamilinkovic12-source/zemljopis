# Faza 8 · 47/65 · Vibracije

U Podešavanjima na kartici Sistem postoje dve nezavisne opcije. Vibracija tastature zadržava ciklus srednja → isključena → blaga → srednja. Vibracije igre su podrazumevano isključene, uključujući migraciju sa starijih verzija. Polje `haptikaIgre` prihvata samo logičko `true` za uključivanje. Obe opcije se čuvaju u lokalnom zapisu uređaja. Neuspešan upis vraća prethodno stanje.

Tastatura reaguje na pouzdanu aktivaciju virtuelnog tastera. Pritisak i naknadni klik prstom daju jedan odziv. Brz unos nema dodatno kašnjenje. Puno polje, prazno brisanje i nedostupna potvrda dnevnog odgovora ne izazivaju vibraciju. Izbor blage ili srednje jačine daje probni impuls.

## Vibracije igre

| Događaj | Obrazac | Kada se šalje |
|---|---|---|
| Početak | Blaga | Prva runda igre, prvo pitanje kviza ili početak dnevnog pokušaja |
| Upozorenje | Blaga | Prvi vidljivi prikaz 1–5 sekundi za rundu, pitanje ili dnevni pokušaj |
| Istek | Srednja | Prikaz nule na aktivnom tajmeru |
| Pobeda | Blaga, srednja | Potvrđeni ishod pobede iz zadatka 46 |
| Nagrada | Blaga | Potvrda trofeja, dnevne nagrade, bonusa, nagrade puta ili dopune tokena |
| Antarktik | Blaga, blaga, srednja | Prikaz odobrene proslave dolaska |

Počeci impulsa u nizu razmaknuti su 110 ms. Nagrada koja se poklopi sa aktivnim nizom proslave ne prekida taj niz. Za dnevni početak važi prva sekunda nakon serverskog početka. Obnovljene partije i redovne promene runde ne daju novi početni impuls. Poslednjih 512 oznaka događaja ostaje u memoriji stranice, odvojeno po profilu i vrsti događaja. Pauza i oglasi prekidaju niz bez naknadnog ponavljanja.

## Izlazi i ograničenja

Android koristi registrovani DisplayLayout. Blaga vibracija je sistemski KEYBOARD_TAP. Srednja na podržanim uređajima koristi 14 ms uz amplitudu 140 ili EFFECT_CLICK. Starije verzije i nepodržani prilagođeni efekti koriste sistemski odziv tastature. Android pre verzije 13 proverava i sistemsku postavku, a na novijim verzijama prilagođeni impuls koristi USAGE_TOUCH. Odbijanje se ne ponavlja preko web izlaza. Web rezerva koristi 9 i 14 ms. Kada nedostaje vibrator ili podržani izlaz, Sistem prikazuje jednu poruku.

## Provera

Izolovani testovi koriste lažne izlaze. Node testovi pokrivaju obrasce, odbijene pozive, pauzu, oglase, čuvanje, ćirilicu i duplikate. Test tastature u privremenom Edge profilu koristi simulirani Android dodatak i dva dodira.

```sh
node scripts/test-haptika-47.mjs
node scripts/test-podesavanja-local.mjs
node scripts/test-odziv-tastature.cjs
node scripts/test-zvuk-46.mjs
node scripts/test-tokeni-local.mjs
```

Provere ne mere fizičku jačinu ili ponašanje pojedinačnog telefona. Na starijim uređajima obe jačine mogu imati isti osećaj.
