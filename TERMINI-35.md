# 35/65 · Nazivi u Zemljopisu

Katalog u `www/termini.js` dele klijent i server. Ključevi režima, kategorija i rundi ostaju isti. Prikaz se dobija iz ključa pre preslovljavanja. Sačuvani tekst služi kao rezervni naziv za nepoznat tip. Nema migracije odgovora ni partija.

| Pun naziv | Kratak prikaz ili radnja |
| --- | --- |
| Solo igra | Solo · Kraj solo igre |
| Javni meč | Javni meč |
| Meč sa prijateljima | Prijatelji · Pozovi prijatelje |
| Zemljopis kviz | Kviz |
| Javni duel | Javni duel |
| Duel sa prijateljem | Pozovi prijatelja · Pozovi na revanš |
| Dnevni izazov | Dnevni izazov |

Trening označava vežbanje u Dnevnom izazovu ili protiv Atlas Bota. Poziv je radnja. Rang-lista razdvaja Zemljopis i Zemljopis kviz.

| Runda | Kratko |
| --- | --- |
| Brzopotezne trojke | Trojke |
| Geografske spojnice | Spojnice |
| Mutna voda | Mutna voda |
| Pronađi uljeza | Uljez |
| Ko sam ja? | Ko sam ja? |
| Emodži geografija | Emodži |
| Geografski pikado | Pikado |

Anagram opisuje način rešavanja u Mutnoj vodi. Lokacija označava cilj u Pikadu. Stari zapis sa tipom `anagram` dobija prikaz „Mutna voda” u pitanju i rezimeu. Sedam kategorija ostaje nepromenjeno. Nazivi tema i interni ključevi ikona imaju zasebnu namenu.

Za zbir se koristi poen, za pravila Bodovanje. Oblici uz cele brojeve zavise od poslednje cifre uz izuzetak 11–14. Primeri su 1 korak, 11 koraka, 21 korak, 2 tačna pojma i 12 tačnih pojmova. U rezultatima se koriste Rezultati uživo, Savršena runda i Nerešeno.

Oznake Rang-lista, Globalni čet, Igrači na mreži, Soba trofeja i POČNI prate izabrano pismo. U uskom krugu duela ostaje VS na oba pisma. Čitač ekrana dobija „Protiv” ili „Против”. Imena igrača i izvorni odgovori zadržavaju raniju zaštitu.

## Provera

`node scripts/test-termini-35.mjs` proverava katalog, oznake u HTML-u, oba pisma, brojeve, odbrojavanje i prikaz starih naziva u izolovanom okruženju. Provere poziva, ishoda, rangiranja, nagrada, kviza i Dnevnog izazova koriste sintetičke podatke. Izmene teksta ne menjaju balans C, fond pitanja, raspored, vreme, vrednost odgovora ni nagrade.
