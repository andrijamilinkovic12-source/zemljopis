# Data safety i sadržaj zajednice · radna matrica

Osnova je lokalni kod 1.0.16 (16). Svaki prenos sa uređaja razmotriti kao prikupljanje, uključujući privremenu obradu. Kolona pristupa opisuje ponašanje funkcije. Za svaki red pre unosa utvrditi da li korisnik može da odbije prikupljanje, formalnu kategoriju i svrhu, privremenost, primaoce, deljenje i primenljive izuzetke. Vidljivost drugim igračima i deljenje u smislu obrasca oceniti posebno. Nema konačnih odgovora za produkciju.

| Kandidat za kategoriju i izvor | Prenos, izbor i svrha | Primaoci i trajanje |
|---|---|---|
| Lični podaci / korisnički ID i nadimak · server.js, gost.js, www/auth.js | Za profil se serveru šalju podaci registracije, nadimak i izbor avatara. Profil dobija interni ID. Upravljanje nalogom i igra | Baza profila, prikaz imena i avatara saigračima i na listama. Proveriti javne prikaze i rok neaktivnosti |
| Identifikatori uređaja ili drugi ID · gost.js, privatnost.js | Za gosta oznaka uređaja i dokaz pristupa služe oporavku, ograničenju ponovne registracije i sprečavanju zloupotrebe. Razlikovati od oglasnog ID | Server, zaštitni otisci posle brisanja navedeni ispod |
| Google identitet · www/google-web.js, www/google-izbor.js, server.js, GOOGLE_AUTH_SETUP.md | Dobrovoljno povezivanje ili prijava. Potvrda identiteta ide serveru, proverava se jednokratna vrednost i koristi Google sub. U bazi je googleUid | Google i server igre. Sadržaj privremene potvrde, uključujući moguća dodatna polja poput e-pošte, proveriti za web i Android. Skladištenje e-pošte nije potvrđeno |
| Aktivnost aplikacije / interakcije i drugi sadržaj · server.js, www/game.js, www/dnevniizazov.js | Odgovori, rezultati, napredak, tokeni, predmeti, izazovi i plasman u okviru izabranog režima. Bodovanje, sinhronizacija i zaštita nagrada | Server, prikaz rezultata učesnicima i plasmana drugim igračima. Razdvojiti prolazne odgovore od sačuvanog napretka. Virtuelne stavke same ne potvrđuju plaćanja |
| Društvene veze · server.js, www/onlineigraci.js | Prijavljenost na mreži, dobrovoljni zahtevi, prijateljstva i pozivi. Razmotriti kategorije kontakata i aktivnosti | Server, drugi igrači i primaoci. Reč je o mreži unutar igre. Pristup telefonskom imeniku nije utvrđen |
| Druge poruke u aplikaciji · www/globalchat.js, server.js | Dobrovoljni globalni čet nakon prihvatanja pravila. Tekst, autor, nadimak i vreme. Komunikacija i zaštita korisnika | Učesnici četa, server i moderacija. Do 75 poruka u istoriji, 24 h uz uklanjanje pri obradi, u memoriji do restarta. Prijave su zasebne |
| Drugi korisnički sadržaj i bezbednost · server.js, privatnost.js | Prijava sadrži razlog, poruku, autora i prijavitelja. Mere sadrže cilj, odluku i obrazloženje. Obrada može obuhvatiti i prijavljenog igrača bez njegovog izbora | Moderatorski pristup, prijave 90 dana od prijave, rešene odluke 90 dana od rešavanja ili isteka mere, aktivne zabrane mogu trajati duže. Periodična obrada na šest sati |
| Lokalna podešavanja · www/podesavanja.js, www/globalchat.js | Pismo, nivoi zvuka, vibracije i utišani igrači ostaju lokalno u pregledanom toku. Tema i profil se razmatraju zasebno | Uređaj. Redovi neposlatih izmena mogu naknadno otići serveru |
| Oglasi · www/tokeni.js, OGLASI-58.md | Postoje nagrade i evidencija potvrda. Nema potvrđenog aktivnog oglasnog adaptera. Ne pripisivati stvarne prikaze simulaciji | Proveriti konačni klijent i udaljeni web, SDK, oglasni ID, primaoce, saglasnost i uzrast pre odgovora o oglasima |
| Veza, dijagnostika i infrastruktura · PLATFORMA-59.md, android/app/src/main/AndroidManifest.xml | Glavni manifest navodi INTERNET i VIBRATE. Produkciono poreklo koristi HTTPS. Proveriti spojeni manifest, upotrebu IP adresa, lokaciju izvedenu iz njih, dnevnike, analitiku i padove | Hosting, baza, eventualni obrađivači, regioni i rezervne kopije nisu potvrđeni. Proveriti sve tokove pre izjave o šifrovanju prenosa |

## Brisanje i prava

Proveriti odvojeno u igri i na javnoj /brisanje.html, bez zahteva za prihvatanje uslova. www/privatnost.js i privatnost.js razlikuju odjavu, lokalno uklanjanje i trajno brisanje. Kod gosta za spoljašnji tok važi pet minuta. Dve potvrde imaju rok dva minuta. Google profil traži novu potvrdu. Aktivna partija ili obrada napretka mogu odložiti zahtev.

Obuhvatiti profil i spojene goste, veze, napredak, prijave i uklanjanje identiteta iz arhiviranih plasmana. Sam Google nalog ostaje. Kontrolni otisci Google ili oznake uređaja ostaju jedan dan, opozvani dokaz gosta 90 dana. Proveriti fizičko čišćenje, kopije, nedostupan uređaj i kanal podrške. Kontakt na koji upućuje www/brisanje.html još nije potvrđen.

## UGC · otvoreno pre izdavanja

- www/globalchat.js nudi „Prijavi“ uz tuđu poruku. server.js u prijaviChatPoruku povezuje dostupnu poruku sa autorom i prijaviteljem. Samostalna prijava profila bez dostupne poruke nije potvrđena.
- „Utišaj“ skriva poruke lokalno po profilu. Nije dokazana korisnička blokada kontakta kroz čet, zahteve i pozive niti njena primena na drugom uređaju. Moderatorska zabrana pristupa četu je posebna mera.
- Pre odobrenja proveriti prijavu sadržaja i korisnika, blokiranje i deblokiranje korisnika, ponašanje nakon ponovne prijave, pravila pre slanja, filtriranje, moderatorski odziv i žalbe. Evidentirati nedostatke za posebno odobrenu implementaciju. CHAT_MODERATION_SETUP.md opisuje postupak, dostupnost stvarne moderacije ostaje otvorena.
