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
    const dozvoljeno = () => !document.hidden && !PodesavanjaManager.neaktivna?.() && PodesavanjaManager.postavke.nivoEfekata > 0;
    let zauzetoDo = 0;

    function pripremi() {
        if (!dozvoljeno()) return;
        try {
            const Audio = window.AudioContext || window.webkitAudioContext;
            if (!Audio) return;
            ctx ??= new Audio({ latencyHint: 'interactive' });
            if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
                ctx.resume().catch(() => {});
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
        zauzetoDo = 0;
        if (ctx?.state === 'running') ctx.suspend().catch(() => {});
    }

    function pusti(naziv) {
        if (!dozvoljeno() || !ctx || ctx.state !== 'running') return;
        const sada = ctx.currentTime;
        const [note, razmak, trajanje, jacina] = motivi[naziv];
        if (naziv === poslednji && sada - pocetak < (note.length === 1 ? .03 : .35)) return;
        poslednji = naziv;
        pocetak = sada;
        const nivoEfekta = [0, .48, 1, 1.6][PodesavanjaManager.postavke.nivoEfekata];
        const redom = ['dolazak', 'kartica', 'nagrada', 'pobeda', 'kraj', 'poraz'].includes(naziv);
        const start = redom ? Math.max(sada, zauzetoDo) : sada;
        if (naziv === 'pobeda') PodesavanjaManager.stisajZaPobedu(start - sada);
        if (redom) zauzetoDo = start + razmak * (note.length - 1) + trajanje;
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
        document.addEventListener(dogadjaj, pripremi, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
        if (ctx && !document.hidden) pripremi();
    });
    document.addEventListener('click', e => {
        if (!e.isTrusted || !(e.target instanceof Element)) return;
        const dugme = e.target.closest('button:enabled');
        if (!dugme || dugme.closest('#custom-keyboard, .nivo-zvuka, [aria-disabled="true"], .kviz-map-picker, .trofej-preuzmi')) return;
        if (dugme.classList.contains('nazad-ikona')) pusti('nazad');
        else if (dugme.matches('#main-menu :is(.top-circle-btn, .status-field, .circle-half, .circle-btn, .sub-mode-btn)')) pusti('soba');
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
        pripremi();
        if (!ctx) return;
        if (ctx.state === 'running') pusti('poen');
        else ctx.resume().then(() => pusti('poen')).catch(() => {});
    }
    return { pripremi, pusti, utisaj, probaj };
})();
