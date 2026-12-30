# 8/70 · Zemljopis · Firebase projekat

Faza 2, Testiranje, platforma i izdavanje. Primena [plana B](FIREBASE-7-70.md).

## Provereno u Firebase konzoli

- Pre kreiranja preostala su tri mesta u kvoti. U dostupnoj listi nije
  nađen istoimeni projekat. Pretraga ne isključuje registraciju pod drugim imenom.
- Prvi identifikator `zemljopis` bio je zauzet ili nedostupan. Kreiran je
  [Zemljopis](https://console.firebase.google.com/project/zemljopis-igra/overview)
  sa trajnim ID-om `zemljopis-igra`, drugim izborom sa odobrene liste.
- Usage and billing prikazuje Spark i No-cost. Nije povezana naplata.
- Users and permissions prikazuje jednog člana sa ulogom Owner.
  Nisu dodavani korisnici niti su menjane dozvole.
- Gemini i Analytics su isključeni pri kreiranju. Posle kreiranja konzola
  nudi Get started za Gemini i Enable Google Analytics za Analytics.
- General prikazuje da nema registrovanih aplikacija. Nisu dodavani SDK-ovi,
  povezivani Play ili AdMob, aktivirani dodatni proizvodi ili objavljen sajt.

## Granica prema zadatku 9

Koristiti postojeći projekat iznad. Pre Android registracije proveriti
`com.zemljopis.app`, Play App Signing, upload i razvojni sertifikat
i eventualno ranije OAuth povezivanje paketa sa istim potpisom.
U slučaju konflikta zaustaviti registraciju i utvrditi vlasništvo.
Ne brisati klijente ili projekte. Google prijava na uređaju još nije proverena.

Verzija 1.0.17 (17), balans C, Render Free i Atlas Free ostaju bez izmena.
Ovaj korak ne zahteva novu verziju igre, migraciju baze ili deploy.
