// Kratki tonovi se stvaraju lokalno, tek posle prve interakcije.
window.Zvuci = (() => {
    const motivi = {
        // Frekvencije, razmak početaka, trajanje tona i vršna amplituda.
        taster: [[620], 0, .038, .022],
        dodir: [[440], 0, .075, .045],
        soba: [[392, 587], .065, .15, .052],
        nazad: [[523, 392], .052, .12, .042],
        vreme: [[698, 698], .14, .11, .05],
        poen: [[659, 880], .085, .19, .06],
        vrata: [[310, 185, 138], .066, .14, .064],
        dolazak: [[392, 523], .105, .20, .052],
        kartica: [[659, 988, 1319], .072, .23, .044],
        nagrada: [[1175, 1568, 2349], .056, .22, .038],
        promasaj: [[392, 330], .09, .16, .045],
        kraj: [[392, 494, 587], .115, .24, .055],
        pobeda: [[523, 659, 784, 1047], .108, .32, .064],
        poraz: [[494, 440, 330], .125, .24, .045]
    };
    let ctx;
    let poslednji = '';
    let pocetak = -Infinity;
    const aktivni = new Set();
    const dozvoljeno = () => !document.hidden && !PodesavanjaManager.zvukPauziran() && PodesavanjaManager.postavke.nivoEfekata > 0;
    const prioritet = {
        pobeda: 6, poraz: 6, kraj: 6, vreme: 5,
        dolazak: 4, kartica: 4, nagrada: 4, poen: 3, promasaj: 3,
        vrata: 2, soba: 2, dodir: 1, nazad: 1, taster: 1
    };
    const odigrani = new Set();
    let red = [], tekuci, tajmer, pokusaj, generacija = 0;
    let interakcija = false;
    const profil = () => PodesavanjaManager.postavke.playerId;
    function sledeci() {
        clearTimeout(tajmer);
        if (!dozvoljeno() || ctx?.state !== 'running') return;
        if (tekuci && ctx.currentTime < tekuci.kraj) {
            tajmer = setTimeout(sledeci, Math.ceil((tekuci.kraj - ctx.currentTime) * 1000));
            return;
        }
        tekuci = null;
        while (red.length) {
            const stavka = red.shift();
            if (stavka.profil !== profil() || performance.now() > stavka.rok) continue;
            odsviraj(stavka.naziv);
            break;
        }
    }

    function pripremi() {
        if (!interakcija || !dozvoljeno()) return;
        try {
            const Audio = window.AudioContext || window.webkitAudioContext;
            if (!Audio) return;
            ctx ??= new Audio({ latencyHint: 'interactive' });
            if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
                if (!pokusaj) {
                    const id = generacija;
                    pokusaj = ctx.resume().catch(() => {}).then(() => {
                        if (id !== generacija) return;
                        pokusaj = null;
                        sledeci();
                    });
                }
            }
        } catch { /* Igra može da radi i bez Web Audio podrške. */ }
    }

    function utisaj() {
        for (const ton of aktivni) {
            ton.stop();
            ton.disconnect();
        }
        aktivni.clear();
        poslednji = '';
        clearTimeout(tajmer);
        generacija++;
        pokusaj = tekuci = null;
        red = [];
        if (ctx && ctx.state !== 'closed') ctx.suspend().catch(() => {});
    }

    function pusti(naziv, dogadjaj) {
        if (!motivi[naziv]) return;
        // Potvrda može ponovo stići posle prekida veze, čak i dok je zvuk isključen.
        if (dogadjaj != null) {
            const kljuc = JSON.stringify([profil(), dogadjaj]);
            if (odigrani.has(kljuc)) return;
            odigrani.add(kljuc);
            if (odigrani.size > 512) odigrani.delete(odigrani.values().next().value);
        }
        // Potvrđeni ishodi pripadaju i zvuku i haptici, čak i kada je zvuk isključen.
        if (naziv === 'pobeda' || (naziv === 'nagrada' && dogadjaj?.[0] !== 'kupovina'))
            window.Haptika?.igra(naziv, dogadjaj);
        if (!dozvoljeno() || !interakcija) return;
        pripremi();
        if (!ctx) return;
        const sada = performance.now();
        const p = prioritet[naziv];
        if (!dogadjaj && naziv !== 'nazad' && poslednji === naziv && sada - pocetak < (motivi[naziv][0].length === 1 ? 30 : 350)) return;
        if (tekuci && ctx.currentTime >= tekuci.kraj) tekuci = null;
        if (tekuci && (p > tekuci.p || (p === 1 && tekuci.p === 1))) {
            for (const ton of aktivni) ton.stop();
            tekuci = null;
        }
        if (tekuci && p < tekuci.p && p < 4) return;
        poslednji = naziv;
        pocetak = sada;
        // Završetak poništava preostalo upozorenje. Potvrđene nagrade
        // mogu da sačekaju, a uzastopni dodiri ne stvaraju zaostatak.
        red = red.filter(x => x.rok >= sada && (x.p === 4 || x.p >= Math.max(p, 5)));
        const trajanje = ctx.state !== 'running' ? 180 : p === 4 ? 2500 : p >= 5 ? 900 : 120;
        red.push({ naziv, p, profil: profil(), rok: sada + trajanje });
        red.sort((a,b) => b.p - a.p);
        sledeci();
    }

    function odsviraj(naziv) {
        const start = ctx.currentTime;
        const [note, razmak, trajanje, jacina] = motivi[naziv];
        const nivoEfekta = [0, .48, 1, 1.6][PodesavanjaManager.postavke.nivoEfekata];
        if (naziv === 'pobeda') PodesavanjaManager.stisajZaPobedu();
        const duzina = razmak * (note.length - 1) + trajanje;
        tekuci = { p: prioritet[naziv], kraj: start + duzina };
        tajmer = setTimeout(sledeci, Math.ceil(duzina * 1000));
        for (const [i, hz] of note.entries()) {
            const t = start + i * razmak;
            const ton = ctx.createOscillator();
            const nivo = ctx.createGain();
            if (naziv === 'vrata') ton.type = 'triangle';
            ton.frequency.setValueAtTime(hz, t);
            const pad = naziv === 'vrata' ? .38 : note.length === 1 ? .68 : .99;
            ton.frequency.exponentialRampToValueAtTime(hz * pad, t + trajanje);
            nivo.gain.setValueAtTime(0, t);
            nivo.gain.linearRampToValueAtTime(jacina * nivoEfekta, t + .005);
            nivo.gain.exponentialRampToValueAtTime(.0001, t + trajanje);
            ton.connect(nivo).connect(ctx.destination);
            aktivni.add(ton);
            ton.onended = () => {
                aktivni.delete(ton);
                ton.disconnect();
                nivo.disconnect();
            };
            ton.start(t);
            ton.stop(t + trajanje);
        }
    }

    for (const dogadjaj of ['pointerdown', 'keydown', 'touchend']) {
        document.addEventListener(dogadjaj, e => {
            if (e.isTrusted) { interakcija = true; pripremi(); }
        }, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
        if (ctx && !document.hidden) pripremi();
    });
    // Klik i sistemski Nazad mogu pripadati istoj radnji. Otvaranje
    // potvrde samo po sebi ne zatvara nijedan od prethodnih slojeva.
    let proveraNazad;
    function potvrdiPovratak() {
        clearTimeout(proveraNazad);
        proveraNazad = null;
        pusti('nazad');
    }
    function pratiPovratak() {
        if (proveraNazad || !dozvoljeno() || !interakcija) return;
        const slojevi = Array.from(document.querySelectorAll(
            '.screen.active, dialog[open], .modal-overlay.active, #custom-keyboard.active, ' +
            '#postavke-avatar-picker.active, #profil-setup-avatar-picker.active, ' +
            '#player-select-overlay.active, .kvartal-explorer-back, #final-ranking-overlay.active'
        ));
        const album = document.querySelector('dialog[open] #album-nazad');
        const prethodno = album?.textContent;
        const id = generacija;
        proveraNazad = setTimeout(() => {
            proveraNazad = null;
            if (id !== generacija) return;
            const zatvoren = el => !el.isConnected ||
                !el.matches('.active, dialog[open], .kvartal-explorer-back');
            if (slojevi.some(zatvoren) || prethodno !== album?.textContent) potvrdiPovratak();
        }, 0);
    }
    document.addEventListener('click', e => {
        if (!e.isTrusted || !(e.target instanceof Element)) return;
        const dugme = e.target.closest('button:enabled');
        if (!dugme || dugme.closest('#custom-keyboard, .nivo-zvuka, [aria-disabled="true"], .kviz-map-picker, .trofej-preuzmi')) return;
        interakcija = true;
        if (dugme.matches('.nazad-ikona, .settings-back-button, .btn-close, .kvartal-explorer-back, #album-nazad, #kviz-poziv-ne, #btn-confirm-no, [data-nazad-zvuk]')) return pratiPovratak();
        if (dugme.matches('#main-menu :is(.top-circle-btn, .status-field, .circle-half, .circle-btn, .sub-mode-btn)')) pusti('soba');
        else pusti('dodir');
    }, true);
    // Uvod sobe razmiče krila u fazi closing, a mod igre po uklanjanju holding.
    const vrata = new MutationObserver(promene => {
        for (const { target, oldValue } of promene) {
            const ranije = oldValue?.split(' ') || [];
            const soba = target.matches('.room-door.active.closing') && !ranije.includes('closing');
            const mod = target.matches('#door-transition.opening:not(.holding)') && ranije.includes('holding');
            if (soba || mod) {
                pusti('vrata');
                break;
            }
        }
    });
    document.querySelectorAll('.door-overlay').forEach(el =>
        vrata.observe(el, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }));

    function probaj() {
        interakcija = true;
        pusti('poen');
    }
    return { pripremi, pusti, utisaj, probaj, pratiPovratak, potvrdiPovratak };
})();
