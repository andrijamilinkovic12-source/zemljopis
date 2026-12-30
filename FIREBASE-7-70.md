# Zemljopis · 7/70 · Google servisi i Firebase

Faza 2, Testiranje, platforma i izdavanje. Usvojen je plan B za verziju
1.0.17 (17) i balans C. Ovo je evidencija odluka i priprema za 8–13.
U koraku 7 nema kreiranja projekta, naplate, promene naloga ili isporuke.

## Inventar i odluke

1. **Postojeće veze.** Play Console prikazuje interno izdanje 1.0.17.
   Paket u Gradle i Capacitor konfiguraciji je `com.zemljopis.app`.
   Igra koristi https://zemljopis.onrender.com, Node.js, Socket.IO i MongoDB.
   Gradle sadrži uslovni Google Services dodatak. Pri pregledu nije pronađen
   google-services.json u android/app niti aktivna integracija Firebase SDK-a.
   Vidi [postojeći postupak prijave](GOOGLE_AUTH_SETUP.md).
2. **Mogući duplikati.** Na dostupnom nalogu Firebase pretraga po nazivu
   (oba pisma) i tekstu paketa nema rezultat. U Cloud listi nema prepoznatljivog
   naziva. Pretraga projekata ne dokazuje odsustvo Android ili OAuth registracije.
   Pre kreiranja u 8 proveriti veze igre u Play Console i dostupne aplikacije
   kandidata. U 9 uporediti paket i sertifikat sa Android OAuth klijentima.
   Ako postoji podudaranje, utvrditi vlasništvo i vezu sa igrom pre nastavka.
   Ne uklanjati postojeće klijente niti menjati druge projekte.
3. **Projekat.** Za 8 predviđen je zaseban Zemljopis. Ako postoji njegov
   odgovarajući Cloud projekat, prvo proveriti mogućnost dodavanja Firebase
   na taj projekat. Identifikator evidentirati tek nakon potvrde. Ne koristiti
   projekte drugih igara. Ne praviti dodatni razvojni projekat u ovom koraku.
4. **Troškovi.** Zadržati Render Free i Atlas Free. Za Firebase odabrati
   Spark bez povezivanja naplate i bez Analytics pri kreiranju. Ako postupak
   zahteva plaćeni paket ili je kandidat već povezan sa naplatom, zaustaviti
   povezivanje i prijaviti nalaz. Ne menjati postojeći obračun.
5. **Android.** Zadržati paket i ključeve. U 9 razlikovati Play App Signing,
   upload i razvojni sertifikat. Za instalaciju iz Play-a koristiti otiske
   Play potpisa, proveriti SHA-1 i evidentirati SHA-256 u odgovarajućoj konzoli.
   Otiske ne objavljivati u izveštajima. Zadržati postojeći interni paket
   dok nova verzija ne bude odobrena.
6. **Identitet.** Zadržati Credential Manager (GoogleAuthPlugin.java),
   Google Identity Services (www/google-web.js i www/google-izbor.js)
   i serversku proveru Google ID tokena, publike, rokova i nonce u server.js.
   Identitet ostaje Google sub. Bez zamene Firebase UID-om ili adresom e-pošte.
   Gost, spajanje, napredak i ekonomija ostaju u postojećem sistemu.
   Ne uvoditi Firebase Authentication, Firestore, Realtime Database ili Functions.

## Granice konfiguracije

7. **OAuth u 9–10.** Android klijent povezuje paket i potpis.
   Web klijent je publika tokena za server. Gradle GOOGLE_WEB_CLIENT_ID
   i Render GOOGLE_CLIENT_ID treba da odgovaraju istom Web klijentu.
   GOOGLE_CLIENT_IDS koristiti samo uz opravdan dodatni klijent i uključiti
   primarni. Potvrditi tačno HTTPS poreklo igre, web izbor i brisanje naloga.
   Proveriti publiku i testere OAuth odvojeno od Play testera.
8. **Izolacija.** release koristi provereni Web ID, internalGuest ostaje
   bez ID-a. debug koristi GOOGLE_DEBUG_WEB_CLIENT_ID, qaLocal koristi
   GOOGLE_QA_WEB_CLIENT_ID. Lokalni server prihvata GOOGLE_LOCAL_CLIENT_IDS
   odvojeno od produkcije. Bez simulacija na Renderu. U 9 proveriti Gradle
   pre dodavanja JSON-a jer trenutni uslov gleda koren modula. Sprečiti
   preuzimanje produkcione konfiguracije u razvojnim i gostujućim varijantama.
   Ne vezivati pokretanje gosta za dostupnost Firebase.
9. **Zaštita.** Koristiti korisnički Gradle ili okruženje izgradnje i
   Render Environment. Ne upisivati konfiguracione vrednosti u logove.
   Zadržati zabranu verzionisanja lokalnih konfiguracija, ključeva i OAuth
   tajni kroz .gitignore i scripts/provera-commita-2.cjs. Ne isporučivati
   serverske tajne kroz www ili Android. Za sada nisu potrebni servisni ključevi.
10. **Crashlytics i FCM.** Odvojeno od prijave. Pre aktivacije dogovoriti
    privatnost i prikupljanje. Za rušenja proveriti uklanjanje identiteta,
    tokena i poruka. Za pozive predvideti dobrovoljna obaveštenja, dozvolu,
    promenu tokena i uklanjanje veze uređaja pri odjavi, promeni i brisanju
    profila. Bez sadržaja privatnih soba na zaključanom ekranu.
11. **Kasnije.** Hosting za sajt i dokumente, AdMob u fazi oglasa.
    Analytics i Performance samo uz definisanu potrebu i proveru deklaracija.
    Remote Config i App Check ostaju za procenu. Bez uključivanja SDK-ova
    ili promene Play deklaracija u 7.
12. **Provera i povratak.** Posle 8 proveriti vlasništvo i Spark, posle 9
    paket, potpise i razdvajanje klijenata. U 10 proveriti prijavu i odbijanje
    nevažeće potvrde, u 11 spajanje bez dvostrukih nagrada, u 12 odjavu,
    obnovu i brisanje samo na testnim profilima. U 13 proveriti novi odobreni
    AAB iz Play-a na uređaju, otkazivanje, nedostupnost servisa i povratak gosta.
    Kod problema zaustaviti dalje izdavanje, vratiti prethodnu serversku
    konfiguraciju i kompatibilan kod zajedno. Za već ažurirane Android uređaje
    po potrebi izdati ispravku s višim kodom verzije. Ne brisati projekat,
    profile ili OAuth klijente i ne vraćati staru bazu zbog greške prijave.

## Ponovljive lokalne provere

Iz korena projekta, bez stvarne prijave, mreže i baze:

    node scripts/provera-firebase-7.cjs
    node scripts/test-google-60.mjs
    node -r ./scripts/izolacija-55.cjs scripts/test-google-local.mjs --probni-uslovi
    node -r ./scripts/izolacija-55.cjs scripts/test-platforma-59.cjs

Prva provera čita konfiguraciju izvora i pravila Git-a. Ne dokazuje sadržaj
potpisanog AAB-a, registraciju konzola ili uspeh stvarne prijave.
