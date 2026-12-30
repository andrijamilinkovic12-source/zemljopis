# 37/65 · Jezik poruka u igri

Sistemske poruke se pojedincu obraćaju sa „ti“. Množina ostaje kada se poruka odnosi na više učesnika. Za ishode i upozorenja koriste se neutralne formulacije. Kod automatske pobede zadržava se konkretan razlog izlaska protivnika, kada ga server pošalje.

## Primeri prikaza

| Namena | Latinica | Ćirilica |
| --- | --- | --- |
| Navigacija | Nazad u meni | Назад у мени |
| Profil | Profil gosta | Профил госта |
| Odbrojavanje | Sledeća runda za 10 s | Следећа рунда за 10 с |
| Cilj u Pikadu | Cilj je Venecija. | Циљ је Венеција. |
| Dnevni izazov | Nagrada ×2 | Награда ×2 |
| Koraci | Trostruki broj koraka (×3) | Троструки број корака (×3) |

Za trajanje u porukama između broja i oznake jedinice stoji razmak. Množitelji se pišu ×2 i ×3. Tehnički ključevi, zapisi trajanja u CSS-u i oznaka broja zadataka puta trajanje pojedinačnog zadatka ostaju u svojim formatima.

## Granice izmene

- Pitanja i uputstva u `server.js` menjaju samo tekst za igrača. Za prikaz na karti koristi se nominativ cilja, dok se naziv karte čita iz postojećeg spiska.
- U porukama o prijateljstvu i izlasku iz meča nadimak se prikazuje odvojeno od teksta koji se preslovljava. U HTML-u se posebni znakovi nadimka kodiraju, a u statusnoj traci koristi se tekstualni čvor.
- Upozorenja za brisanje i dalje navode trajnost i neposrednost radnje, gubitak neposlatih izmena, obuhvaćene podatke, izuzetke, ograničenje ponovne registracije i rokove od 24 sata i 90 dana.
- Pri proveri čuvaju se postojeća rešenja, varijante odgovora, pravila, redosled, bodovanje, vremena, nagrade i balans C.

## Provera

`scripts/test-poruke-37.mjs` proverava tekstove i pomoćne oznake, primere na oba pisma, sintetičke nadimke, razloge pobede, upozorenja i množitelje. Izolovani prikazi u memoriji ne pokreću igru, ne šalju zahteve i ne brišu podatke. Za proveru prelamanja i izgleda na telefonu potreban je zaseban vizuelni pregled.
