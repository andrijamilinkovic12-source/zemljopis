import E from '../www/ekspedicije.js';

const ciklus = process.argv[2];
if (!/^\d{4}-Q[1-4]$/.test(ciklus) || ciklus < E.prva) throw Error('Unesi kvartal, npr. 2027-Q1.');
const istorija = E.istorijaLokacija(ciklus);
const ruta = E.ruta(ciklus);
const cilj = [0, 15, 25][E.arhiva(ciklus).length] ?? 30;
const poznate = [...ruta.pragovi.keys()].filter(id => istorija.has(id)).length;
console.log(ciklus, ruta.naziv, E.planirana(ciklus) ? '· Planirana ruta' : '· REZERVNA RUTA, pripremi novu pre objave');
console.log('Ukupno', ruta.pragovi.size, '· Nove', ruta.pragovi.size - poznate, '· Ponovljene', poznate,
    '· Cilj ponavljanja', cilj + '%', '· Predlog za ovaj broj stanica', Math.round(cilj * ruta.pragovi.size / 100));
console.table([...istorija].map(([id, podaci]) => ({ id, ...podaci, naRuti: ruta.pragovi.has(id) }))
    .sort((a, b) => b.proteklo - a.proteklo || a.ime.localeCompare(b.ime, 'sr')));
