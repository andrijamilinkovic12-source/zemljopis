// asset-preloader.js - Učitava i dekodira kritične vizuale dok je splash još prikazan.
(() => {
    'use strict';

    const STANJE = {
        poslovi: new Map(),
        pokretanje: null
    };

    const GLAVNI_MENI_SELEKTORI = [
        '#main-menu img.status-room-icon, #main-menu .room-token img',
        '#main-menu .top-menu-icon',
        '#main-menu .rank-icon-bg',
        '#main-menu .big-mode-icon',
        '#main-menu .sub-mode-icon',
        '#main-menu .daily-challenge-icon',
        '#main-menu .menu-action-icon'
    ];

    const EKRAN_SELEKTORI = {
        'soba-prijatelja-screen': [
            '#soba-prijatelja-screen .screen-pattern-icon',
            '#soba-prijatelja-screen .page-title-icon',
            '#soba-prijatelja-screen .soba-prijatelja-tab-icon'
        ],
        'toplista-screen': [
            '#toplista-screen .screen-pattern-icon',
            '#toplista-screen .page-title-icon',
            '#toplista-screen .toplista-group-tab-icon'
        ],
        'riznica-screen': [
            '#riznica-screen .riznica-stanje img',
            '#riznica-intro-overlay .riznica-intro-gem',
            '#riznica-screen .page-title-icon',
            '#riznica-screen .riznica-tab-ikona'
        ],
        'podesavanja-screen': [
            '#podesavanja-screen .screen-pattern-icon',
            '#podesavanja-screen .page-title-icon',
            '#podesavanja-screen .settings-page-tab-icon',
            '#podesavanja-screen .settings-theme-icon',
            '#podesavanja-screen .settings-footer-action-icon'
        ],
        'global-chat-screen': [
            '#global-chat-screen .screen-pattern-icon',
            '#global-chat-screen .page-title-icon'
        ],
        'kvartalni-nivo-screen': [
            '#kvartalni-nivo-screen .screen-pattern-icon',
            '#kvartalni-nivo-screen .page-title-icon'
        ],
        'trofeji-main-screen': [
            '#trofeji-main-screen .screen-pattern-icon',
            '#trofeji-main-screen .page-title-icon'
        ],
        'online-igraci-screen': [
            '#online-igraci-screen .screen-pattern-icon',
            '#online-igraci-screen .page-title-icon'
        ],
        'tokeni-screen': [
            '#tokeni-screen .screen-pattern-icon',
            '#tokeni-screen .page-title-icon img',
            '#tokeni-screen .tokeni-main-icon'
        ]
    };

    const TEMATSKI_ASSETI = {
        drzava: ['assets/theme-live-v3/drzava-base-v5.png'],
        okean: ['assets/reka-clay/poster.png?v=3'],
        grad: ['assets/grad-clay/poster.png'],
        planina: ['assets/planina-clay/poster.png'],
        biljka: ['assets/theme-live-v2/biljka.png'],
        zivotinja: ['assets/theme-live-v2/zivotinja.png'],
        predmet: ['assets/theme-live-v2/predmet.png']
    };

    function normalizujUrl(url) {
        return new URL(url, document.baseURI).href;
    }

    function trenutnaTema() {
        if (document.body.dataset.tema) return document.body.dataset.tema;
        if (typeof PodesavanjaManager !== 'undefined' && PodesavanjaManager.postavke?.tema) {
            return PodesavanjaManager.postavke.tema;
        }
        return 'drzava';
    }

    function dekodirajSliku(slika) {
        if (!slika?.src && !slika?.currentSrc) return Promise.resolve();

        // Meni se priprema dok je još sakriven. Ostale slike čekaju svoj ekran.
        if (slika.decoding !== 'async') slika.decoding = 'async';
        if (slika.loading !== 'eager') slika.loading = 'eager';
        const url = normalizujUrl(slika.currentSrc || slika.src);
        if (STANJE.poslovi.has(url)) return STANJE.poslovi.get(url);

        // decode() čeka i preuzimanje. Ne zadržavaj neuspelu sliku u kešu poslova.
        const ucitavanje = typeof slika.decode === 'function'
            ? slika.decode()
            : new Promise(resolve => {
                if (slika.complete) return resolve();
                const zavrsi = () => {
                    slika.removeEventListener('load', zavrsi);
                    slika.removeEventListener('error', zavrsi);
                    resolve();
                };
                slika.addEventListener('load', zavrsi);
                slika.addEventListener('error', zavrsi);
            });
        const posao = ucitavanje.then(() => {
            if (!slika.naturalWidth) STANJE.poslovi.delete(url);
        }, () => STANJE.poslovi.delete(url));
        STANJE.poslovi.set(url, posao);
        return posao;
    }

    // Samo izabrani poster ostaje dostupan za predaju sceni.
    let poster = null;
    const pripremaPostera = new Map();
    function ucitajPoster(url) {
        const putanja = normalizujUrl(url);
        if (poster?.url === putanja) return poster.posao;
        if (pripremaPostera.has(putanja)) {
            poster = pripremaPostera.get(putanja);
            return poster.posao;
        }
        const slika = new Image();
        slika.decoding = 'async';
        slika.fetchPriority = 'low';
        slika.src = putanja;
        const posao = (slika.decode ? slika.decode() : dekodirajSliku(slika))
            .then(() => slika.naturalWidth ? slika : null, () => null).then(rezultat => {
            pripremaPostera.delete(putanja);
            if (!rezultat && poster?.posao === posao) poster = null;
            return rezultat;
        });
        poster = { url: putanja, posao };
        pripremaPostera.set(putanja, poster);
        return posao;
    }

    async function obradiURedovima(stavke, limit = 3) {
        if (window.RitamUredjaja?.stednja) limit = 1;
        let sledeci = 0;
        const radnik = async () => {
            while (sledeci < stavke.length) {
                const stavka = stavke[sledeci++];
                await stavka();
            }
        };
        await Promise.all(Array.from({ length: Math.min(limit, stavke.length) }, radnik));
    }

    function slikeZaSelektore(selektori = []) {
        return selektori.length ? Array.from(document.querySelectorAll(selektori.join(','))) : [];
    }

    function pripremiEkran(ekranId) {
        const slike = slikeZaSelektore(EKRAN_SELEKTORI[ekranId]);
        return obradiURedovima(slike.map(slika => () => dekodirajSliku(slika)), 2);
    }

    function pokreni() {
        if (STANJE.pokretanje) return STANJE.pokretanje;

        STANJE.pokretanje = (async () => {
            const logo = document.querySelector('.splash-brand-fallback');
            if (logo && !logo.complete) await new Promise(resolve => {
                const zavrsi = () => {
                    clearTimeout(rok);
                    logo.removeEventListener('load', zavrsi);
                    logo.removeEventListener('error', zavrsi);
                    resolve();
                };
                const rok = setTimeout(zavrsi, 1200);
                logo.addEventListener('load', zavrsi);
                logo.addEventListener('error', zavrsi);
            });
            if (document.hidden) return;
            const tema = trenutnaTema();
            const url = TEMATSKI_ASSETI[tema]?.[0];
            if (url) void ucitajPoster(url);
            const glavneSlike = slikeZaSelektore(GLAVNI_MENI_SELEKTORI);
            await obradiURedovima(glavneSlike.map(slika => () => {
                if (!document.hidden) return dekodirajSliku(slika);
            }), 2);
        })();

        return STANJE.pokretanje;
    }

    window.AssetPreloader = { pokreni, pripremiEkran, ucitajPoster, poster: tema => TEMATSKI_ASSETI[tema]?.[0] };
    window.addEventListener('zemljopis-otpusti-resurse', () => {
        if (!window.Animacije?.neaktivna && document.body.classList.contains('theme-live-png-enabled')) return;
        // Zadrži poslove koji još traju da ih povratak može podeliti.
        poster = null;
        STANJE.poslovi.clear();
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', pokreni, { once: true });
    } else {
        pokreni();
    }
})();
