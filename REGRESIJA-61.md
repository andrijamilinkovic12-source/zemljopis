# 61/65 — Lokalna regresija

## Rezultati

| Skup | Pre izmena | Posle izmena | Dodatna izvršavanja |
|---|---:|---:|---:|
| Node | 74/76 | 76/76 | 2/2 |
| Playwright i Edge | 12/12 | 12/12 | 1/1 |
| Odvojene integracije | 6 zaustavljeno pre baze | 6 izostavljeno | 0 |

U inventaru su 94 skripte. Svaka se broji jednom. Uspešno je završeno 88 od 88 dostupnih skripti i ukupno 91 izvršavanje sa varijantama. Početni zbir potiče iz prethodnog pregleda. Početne sume i raspodela po nazivima su u arhiva/regresija-61/presek.json. Stari izveštaji ostaju zasebni.

## Izmene i dokazi

1. test-kosovo-poruka.mjs ranije je očekivao određeni redosled atributa. Sada proverava sadržaj nule, klase, ulogu i pristupačan naziv nezavisno od redosleda.
2. test-ui-41.cjs poziva stvarni prikaz rezimea sa sintetičkim odgovorom bez Game.init. Proverava solo i multiplayer na latinici i ćirilici, vidljivu nulu, odgovarajući pristupačan naziv, posebnu poruku i odsustvo teksta i ikona za tačan ili netačan odgovor u tom redu.
3. test-tolerancija.mjs daje zadato slovo u tekstu pitanja, kao u redovnom ocenjivanju. Proverava i izostavljeno i pogrešno slovo, skraćene odgovore i duplikate. Svih 82 pitanja Trojki imaju različite oznake. Prošla su 464 prihvaćena primera i 17 negativnih provera spornih unosa, uz prethodne negativne provere.
4. test-ui-42.cjs proverava svih pet donjih komandi u horizontalnom položaju, dostupna imena, položaj i prepreke preko centra dugmeta. Na 568 × 320 proverava i prevlačenje i tačan redosled pet dodira bez poziva funkcija igre. Postojeća matrica obuhvata 11 dimenzija i oba pisma.
5. test-ui-43.cjs zadržava pragove kontrasta 4,5 za tekst i 3 za ikone i fokus, proveru pristupačnih naziva i uvećanja. Prošao je neizmenjen.

## Pokretanje

Iz korena projekta sa postojećim zavisnostima i instaliranim Edgeom koristiti jednu od sledećih komandi.

```text
node scripts/regresija-61.cjs
node scripts/regresija-61.cjs node
node scripts/regresija-61.cjs browser
```

Prva komanda obuhvata oba skupa. Za zabeleženi rezultat pokrenuta su oba skupa zasebno. Pokretač proverava inventar scripts/skup-61.json i ne prosleđuje proizvoljne opcije. Svaki test dobija zaseban proces sa ograničenim okruženjem i rokom od 120 sekundi. Izlaz prijavljuje status po nazivu i zbir, bez ispisa sirovih grešaka. Neuspeh vraća nenulti izlazni kod. Odbijena su tri probna poziva sa nedozvoljenim argumentima.

scripts/izolacija-61.cjs blokira mrežne veze, slušanje, DNS upite, slanje datagrama i učitavanje dotenv postavki. Node provere imaju blokiranu vezu sa bazom i sintetičke zamene. Za oporavak se koriste zasebni privremeni dnevnici. Edge radi sa privremenim profilima, blokiranim spoljnim zahtevima i lokalnim simulacijama. Režimi za snimanje slika nisu uključeni. Pokretač je namenjen pregledanim skriptama projekta. Pri promeni inventara pregledati nove zavisnosti i izolaciju pre ažuriranja spiska.

Dodatna izvršavanja su test-google-local.mjs sa probnim uslovima, test-dnevni-socket.mjs sa isključenim ponavljanjem dnevnog izazova i test-webview-56.cjs sa opcijom --legacy. Argument --produkcija u dnevnom testu bira samo lokalnu simulaciju pravila. Proces ostaje u testnom režimu.

## Granice

Izdvojeni su test-cloud-sync.mjs, test-friends-persistence.mjs, test-global-chat.mjs, test-quarterly-level.mjs, test-room-notifications.mjs i test-token-room.mjs. Zahtevaju zaseban server i bazu. Pokretač ih ne pokreće ni u jednom režimu. Za njih nema novog rezultata.

Nisu provereni fizički uređaj, izvorni Android WebView, Google i oglasni servisi, produkcioni server, Play, potpisivanje ili paketi. Nije bilo instalacije, izgradnje ili objave. Rezultati se odnose na lokalne simulacije. Pravila igre, balans C i sadržaj aplikacije ostali su neizmenjeni.

## Povratak

U arhiva/regresija-61/ početni spisak pocetno.json navodi SHA-256 sume četiri originala i null za četiri nove putanje. zavrsno.json navodi završne sume istih osam putanja. rezultati.json sadrži rezultat i završne sume 94 skripte. Pre vraćanja proveriti sume arhiviranih originala i radnih datoteka. Pri odstupanju prvo sačuvati kasnije izmene i zaustaviti vraćanje. Vratiti četiri originala na iste relativne putanje, a četiri nove datoteke sa potvrđenim sumama izdvojiti iz radnog stabla. Proveriti početne sume i inventar iz presek.json. Zadržati arhivu. Vraćanjem se ponovo uvode dva ranija pada testova i uklanjaju nove provere.
