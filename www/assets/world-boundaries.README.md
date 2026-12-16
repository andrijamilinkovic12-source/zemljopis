# Granice sveta za Put oko sveta

## Opciona reljefna podloga

Natural Earth, javni domen. Granice, stanice i putanja su zajedničke za oba prikaza.

- [Cross-blended Hypsometric Tints sa reljefom, vodom i rekama](https://naturalearth.s3.amazonaws.com/10m_raster/HYP_LR_SR_W_DR.zip), WGS84, 16200 × 8100. MD5 arhive `245d143e45a84dd32708de77bd9a5d27`.
- [Reke 1:50m](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_rivers_lake_centerlines.geojson), samo linije klase River.
- Otpakovati TIF i TFW u isti direktorijum i sačuvati drugi skup kao rivers.geojson. Uz instaliran sharp pokrenuti `node scripts/build-world-relief.cjs HYP_LR_SR_W_DR.tif rivers.geojson` iz korena projekta.
- Izlaz u `assets/relief-v1` koristi XYZ pločice Web Mercator, 1024 px, z0–4. Pri većem zumu MapLibre uvećava poslednji nivo. Geografska podloga je generalizovana za prikaz sveta.

## Državne granice

Ovaj fajl je lokalni GeoJSON izvor za MapLibre prikaz bez natpisa.

- Polazni skup: Natural Earth, `ne_50m_admin_0_countries`.
- Prikaz Balkana je pripremljen za ovu igru u skladu sa dostavljenom UN referencom: poligoni Srbije i Kosova su spojeni, pa se između njih ne iscrtava posebna državna granica.
- Ponovna izrada: `npm run build:world-boundaries`.

Pre objave, političke granice treba proveriti prema odobrenom, licenciranom autoritativnom vektorskom izvoru.
