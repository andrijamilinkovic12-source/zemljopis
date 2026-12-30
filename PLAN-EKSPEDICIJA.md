# Zemljopis · Plan za nove ekspedicije

Ovaj plan proveriti pre svake promene Puta oko sveta, kvartala i kolekcija.

## Pravila igre

- Svi igrači imaju jednu zajedničku aktivnu ekspediciju i rang-listu. Svako kreće od nule, uključujući igrače koji se priključe usred kvartala. Prijatelji se vide na istoj ruti.
- Put ima 12.000 koraka i završava se na Antarktiku. Jedan tačan pojam donosi jedan korak, a u kvizu se konačan zbir sa bonusima deli sa dva i zaokružuje naviše. Posle cilja poeni ostaju za rangiranje. Ne prenose se u novi kvartal.
- Putnički dnevnik čuva ranije mape, pređeni put, osvojene kartice, plasman, dolazak na cilj i rezultate prijatelja. Završene ekspedicije mogu samo da se pregledaju. Nema paralelnog putovanja, nadoknade ni nagrada za gledanje istorije.
- Kartica je trajna i ima jedan stabilan ID kroz sve ekspedicije. Nedostajuću karticu igrač može osvojiti kada na aktivnoj mapi ponovo stigne do te lokacije. Isti ID u dve etape broji se jednom.
- Prvi dolazak donosi karticu. Za ranije osvojenu karticu igrač dobija 10 dukata jednom u kvartalu, po prelasku njenog praga. Polazna tačka na nultom koraku nema novčanu nagradu. Svaka završena etapa donosi 50 dukata, a Antarktik dodatnih 500. Obračun je u www/ekspedicije.js.
- Trofej za završetak je jedinstven za kvartal. Dodeljuje se na 12.000 koraka u aktivnom kvartalu i ostaje u Sobi trofeja. Ponavljanje rute ne otključava stare trofeje.

## Plan sadržaja

Prva ekspedicija Gradovi sveta ostaje nepromenjena sa 43 grada. Predloženi redosled za pripremu narednih izdanja je planine i reke, zatim gradovi, države i jezera, pa mešovita ekspedicija i potom ostrva, gradovi i znamenitosti. Ovo su smernice za sadržaj, ne najava gotovih mapa.

| Izdanje | Nove lokacije | Povratničke lokacije |
| --- | ---: | ---: |
| 1 | 100% | 0% |
| 2 | 85% | 15% |
| 3 | 75% | 25% |
| 4 i nadalje | 70% | 30% |

Procenti su okvirni. Pre izbora stanica pokrenuti `node scripts/plan-ekspedicije.mjs 2027-Q1` sa odgovarajućim ciljnim kvartalom. Prednost dati lokacijama koje najduže nisu bile dostupne. Voditi računa o zastupljenosti svih kontinenata, pravim koordinatama i smislenom redosledu kretanja.

## Pre objave

1. Dodati novu trasu u raspored u www/ekspedicije.js pod zasebnim ključem godine i kvartala. Sačuvati sve objavljene trase i pragove. Proveriti da je izabrana planirana ruta umesto rezervnog smera gradova.
2. Ponovo koristiti postojeće identifikatore. Za nove lokacije dopuniti katalog u www/kolekcije.js, proveriti podatke i pripremiti veliku i malu PNG ilustraciju u stilu 3D Soft Clay Mat.
3. Proveriti svih šest etapa, granice rangiranja, 12.000 koraka, početnu karticu, Istanbul i druge deljene lokacije, pragove, ponovljene nagrade i oba pisma.
4. Pokrenuti `node scripts/test-ekspedicije.mjs`, `node scripts/test-kviz-put.mjs` i `node scripts/test-profile-isolation.mjs`. Na testnoj bazi proveriti prelaz kvartala, spajanje naloga, zaštitu od dvostruke isplate i istoriju prijatelja.
5. Proveriti prikaz na malim, srednjim i velikim telefonima. Objaviti usklađene verzije servera, mape i ilustracija pre početka kvartala po UTC vremenu.
