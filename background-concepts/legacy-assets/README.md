# Arhiva grafike

Ovde su ranije verzije pozadina, mapa, ikona i slojeva animacija. Putanje unutar ovog direktorijuma odgovaraju starim putanjama unutar `www/assets`. Capacitor kopira samo sadržaj direktorijuma `www`, pa arhiva ostaje van Android aplikacije.

Skripte `build-drzava-clean-background.py` i `build-drzava-africa-coral-static.py` rade direktno sa ovom arhivom.

Skripta `build-theme-live-apng.py` podrazumevano upisuje animaciju za Biljku u `www/assets/theme-live-v2`, a ostale verzije iz te serije u `background-concepts/legacy-assets/theme-live-v2`. Opcija `--asset-root` određuje zajednički izlazni direktorijum za sve izabrane teme. Rezervna animacija za Državu u igri je iz serije `theme-live-v3`.
