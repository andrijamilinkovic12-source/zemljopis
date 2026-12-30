// Zajednički katalog za mapu i server. Opublikovane trase ostaju nepromenljive.
const Ekspedicije = (() => {
    const prva = '2026-Q4';
    const cilj = 12000;
    const gradovi = [
        {
            id: 0, ime: "Evropa", min: 0, max: 999, boja: "#74b9ff",
            gradovi: [
                [-5.99,37.39,"Sevilja"], [-3.70,40.42,"Madrid"], [-2.93,43.26,"Bilbao"],
                [2.35,48.86,"Pariz"], [-0.13,51.51,"London"], [4.90,52.37,"Amsterdam"],
                [13.40,52.52,"Berlin"], [14.44,50.08,"Prag"], [16.37,48.21,"Beč"],
                [19.04,47.50,"Budimpešta"], [20.45,44.79,"Beograd"], [23.32,42.70,"Sofija"],
                [28.98,41.01,"Istanbul"]
            ]
        },
        {
            id: 1, ime: "Azija", min: 1000, max: 2499, boja: "#f5af19",
            gradovi: [
                [28.98,41.01,"Istanbul"], [51.39,35.69,"Teheran"], [77.21,28.61,"Delhi"],
                [100.50,13.76,"Bangkok"], [103.82,1.35,"Singapur"], [116.41,39.90,"Peking"], [139.69,35.68,"Tokio"]
            ]
        },
        {
            id: 2, ime: "Australija i Okeanija", min: 2500, max: 4999, boja: "#38d9a9",
            gradovi: [
                [115.86,-31.95,"Pert"], [144.96,-37.81,"Melburn"], [151.21,-33.87,"Sidnej"],
                [147.18,-9.44,"Port Morsbi"], [174.76,-36.85,"Okland"]
            ]
        },
        {
            id: 3, ime: "Severna Amerika", min: 5000, max: 7499, boja: "#ff8a65",
            gradovi: [
                [-123.12,49.28,"Vankuver"], [-122.33,47.61,"Sijetl"], [-122.42,37.77,"San Francisko"],
                [-118.24,34.05,"Los Anđeles"], [-99.13,19.43,"Meksiko Siti"], [-82.37,23.11,"Havana"]
            ]
        },
        {
            id: 4, ime: "Južna Amerika", min: 7500, max: 9499, boja: "#9ccc65",
            gradovi: [
                [-74.07,4.71,"Bogota"], [-78.47,-.18,"Kito"], [-77.04,-12.05,"Lima"], [-68.12,-16.49,"La Paz"],
                [-70.67,-33.45,"Santijago"], [-58.38,-34.60,"Buenos Ajres"], [-43.17,-22.91,"Rio de Žaneiro"]
            ]
        },
        {
            id: 5, ime: "Afrika", min: 9500, max: Infinity, cilj: 12000, boja: "#f4c36a",
            gradovi: [
                [-7.59,33.57,"Kazablanka"], [3.06,36.75,"Alžir"], [31.24,30.04,"Kairo"], [36.82,-1.29,"Najrobi"],
                [39.21,-6.79,"Dar es Salam"], [18.42,-33.93,"Kejptaun"], [18.42,-70.5,"Antarktik"]
            ]
        }
    ];
    // Stabilni brojevi PNG kartica u prvom albumu. Istanbul pripada obema etapama.
    const brojevi = [
        [1,2,3,4,5,6,7,8,9,10,11,12,13], [13,14,15,16,17,18,19],
        [20,21,22,23,24], [25,26,27,28,29,30], [31,32,33,34,35,36,37], [38,39,40,41,42,43]
    ];
    for (const nivo of gradovi) nivo.gradovi.forEach((t, i) => {
        const id = brojevi[nivo.id][i];
        if (id) t.push('grad-' + id);
    });

    function rastojanje(prva, druga) {
        const uRadijane = vrednost => vrednost * Math.PI / 180;
        const [duzina1, sirina1] = prva;
        const [duzina2, sirina2] = druga;
        const deltaSirina = uRadijane(sirina2 - sirina1);
        const deltaDuzina = uRadijane(duzina2 - duzina1);
        const a = Math.sin(deltaSirina / 2) ** 2
            + Math.cos(uRadijane(sirina1)) * Math.cos(uRadijane(sirina2)) * Math.sin(deltaDuzina / 2) ** 2;
        return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function broj(id) {
        const m = /^(\d{4})-Q([1-4])$/.exec(id);
        return m ? Number(m[1]) * 4 + Number(m[2]) - 1 : -1;
    }

    function arhiva(ciklus) {
        const lista = [];
        for (let i = broj(ciklus) - 1; i >= broj(prva); i--) {
            lista.push(Math.floor(i / 4) + '-Q' + (i % 4 + 1));
        }
        return lista;
    }

    // Posebne tematske trase dodaju se po kvartalu. Do tada smenjuju se dva smera.
    const povratak = gradovi.map(n => {
        const mesta = n.gradovi.filter(t => t[3]).reverse();
        if (n.cilj) mesta.push(n.gradovi.at(-1));
        return { ...n, gradovi: mesta };
    });
    const raspored = new Map([[prva, { naziv: 'Gradovi sveta', nivoi: gradovi }]]);
    const cache = new Map();
    function ruta(id = prva) {
        if (cache.has(id)) return cache.get(id);
        const obrnuto = broj(id) > broj(prva) && (broj(id) - broj(prva)) % 2;
        const { naziv, nivoi } = raspored.get(id) || (obrnuto
            ? { naziv: 'Gradovi sveta · Povratak', nivoi: povratak } : raspored.get(prva));
        const pragovi = new Map();
        for (const n of nivoi) {
            const km = [0];
            for (let i = 1; i < n.gradovi.length; i++)
                km.push(km[i-1] + rastojanje(n.gradovi[i-1], n.gradovi[i]));
            const raspon = (n.cilj || n.max) - n.min;
            n.gradovi.forEach((t, i) => {
                if (!t[3] || pragovi.has(t[3])) return;
                let korak = Math.ceil(km[i] / km.at(-1) * raspon);
                while (korak < raspon && km.at(-1) * (korak / raspon * 100 / 100) < km[i]) korak++;
                pragovi.set(t[3], n.min + korak);
            });
        }
        const podaci = { id, naziv, nivoi, pragovi };
        cache.set(id, podaci);
        return podaci;
    }

    function osvoji(set, id, koraci) {
        for (const [kartica, prag] of ruta(id).pragovi)
            if (koraci >= prag) set.add(kartica);
    }

    function prethodneKartice(s) {
        const set = new Set(s.kartice || []);
        if (s.rekordGradova > 0) osvoji(set, prva, s.rekordGradova);
        for (const [id, koraci] of Object.entries(s.arhiva || {}))
            if (koraci > 0 && broj(id) >= broj(prva)) osvoji(set, id, koraci);
        return set;
    }

    function kartice(s) {
        const set = prethodneKartice(s);
        osvoji(set, s.ciklus || prva, s.sezonskiPojmovi || 0);
        return set;
    }

    const dukataZaPonavljanje = 10;
    function dodaj(s, brojKoraka) {
        const karticeIgraca = kartice(s);
        const noveKartice = [], ponovljene = [];
        for (const [id, prag] of ruta(s.ciklus).pragovi) {
            if (prag <= s.sezonskiPojmovi || prag > s.sezonskiPojmovi + brojKoraka) continue;
            if (karticeIgraca.has(id)) ponovljene.push(id);
            else noveKartice.push(id);
            karticeIgraca.add(id);
        }
        const prelazi = prag => s.sezonskiPojmovi < prag && s.sezonskiPojmovi + brojKoraka >= prag;
        const etape = ruta(s.ciklus).nivoi.filter(n => prelazi(n.cilj || n.max + 1)).length;
        const nagrada = ponovljene.length * dukataZaPonavljanje + etape * 50 + (prelazi(cilj) ? 500 : 0);
        return { kartice: [...karticeIgraca], noveKartice, ponovljene, nagrada };
    }

    function istorijaLokacija(ciklus) {
        const istorija = new Map();
        for (const id of arhiva(ciklus)) {
            for (const nivo of ruta(id).nivoi) {
                for (const [, , ime, kljuc] of nivo.gradovi) {
                    if (!kljuc || istorija.has(kljuc)) continue;
                    istorija.set(kljuc, { ime, poslednjiPut: id, proteklo: broj(ciklus) - broj(id) });
                }
            }
        }
        return istorija;
    }
    return { prva, cilj, ruta, arhiva, prethodneKartice, kartice, dodaj, rastojanje, istorijaLokacija, dukataZaPonavljanje,
        planirana: id => raspored.has(id) };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Ekspedicije;
