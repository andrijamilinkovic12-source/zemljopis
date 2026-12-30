# 9/70 · Android i Google OAuth

Testiranje, platforma i izdavanje · verzija 1.0.17 (17) · balans C.

## Stanje posle oba dela

- U projektu zemljopis-igra (Spark) registrovan je Zemljopis Android,
  paket com.zemljopis.app. Upisani su SHA-1 i SHA-256 Play App Signing.
  Upload i razvojni sertifikati ostaju odvojeni.
- Google Auth Platform je External / Testing sa jednim testerom.
  Zemljopis Android koristi Play SHA-1. Zemljopis Web koristi samo poreklo
  https://zemljopis.onrender.com, bez adresa za preusmeravanje.
  Opciona provera vlasništva u OAuth konzoli nije pokrenuta.
- Konfiguracija je preuzeta preko prijavljenog Firebase CLI-ja i proverena
  prema aktivnoj registraciji (ID aplikacije, paket, SHA-1 Android klijenta).
  Jedina izvorna kopija u aplikaciji je lokalni
  `android/app/src/release/google-services.json`. Git je ignoriše.
  Na drugom računaru preuzeti svežu kopiju za istu aplikaciju. Ne stavljati
  je u koren modula, www, assets, Git ili izveštaje.
- Google Services obrađuje samo release. Provera u firebase-release.gradle
  očekuje jednu Android aplikaciju i po jednog Android i Web klijenta.
  Pri promeni potpisa ili dodavanju klijenata ponovo proveriti ovaj uslov.
  Brisanje lokalne konfiguracije blokira release. Ostale varijante ne
  zahtevaju taj fajl. Nije dodat Firebase SDK niti je aktivirano prikupljanje.

## Ponovljiva lokalna provera

Iz direktorijuma android u PowerShell-u:

    .\gradlew.bat --offline :app:processReleaseGoogleServices :app:processDebugGoogleServices :app:processQaLocalGoogleServices :app:processInternalGuestGoogleServices :app:generateInternalGuestBuildConfig :app:generateQaLocalBuildConfig :app:generateDebugBuildConfig

Iz korena projekta:

    node scripts/provera-firebase-9.cjs
    node scripts/provera-firebase-7.cjs
    node scripts/test-google-60.mjs
    node -r ./scripts/izolacija-55.cjs scripts/test-google-local.mjs --probni-uslovi
    node -r ./scripts/izolacija-55.cjs scripts/test-platforma-59.cjs
    node -r ./scripts/izolacija-55.cjs scripts/test-ekonomija-local.mjs

Provere su prošle. Gradle je preskočio obradu za debug, qaLocal i
internalGuest. Provereni su generisani resursi i BuildConfig tih varijanti.
Pogrešan probni Web ID zaustavio je verifyReleaseFirebase. Sa odgovarajućim
ID-om zadatim samo u procesu provere prošli su checkReleaseGoogle i obrada
resursa. Nije napravljen APK ili AAB.

## Granica prema 10/70

GoogleAuthPlugin i dalje čita BuildConfig.GOOGLE_WEB_CLIENT_ID. U 10 uskladiti
okruženje izgradnje sa Render GOOGLE_CLIENT_ID i proveriti web i Android
tokove prema GOOGLE_AUTH_SETUP.md. Stvarna prijava na Play uređaju ostaje
za 13/70. Bez promene postojećeg izdanja, naplate ili serverskih podešavanja.
