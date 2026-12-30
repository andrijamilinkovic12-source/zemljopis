// Samo vizuelni slojevi. Sat partije i rokovi za ulazak nastavljaju da teku.
// Bez sopstvene petlje. Isti rAF trenutak se broji jednom za sve vidljive ukrase.
window.RitamUredjaja = (() => {
    const uredjaj = typeof navigator === 'undefined' ? {} : navigator;
    const malo = (uredjaj.deviceMemory > 0 && uredjaj.deviceMemory <= 2) ||
        (uredjaj.hardwareConcurrency > 0 && uredjaj.hardwareConcurrency <= 2);
    let prethodni, pocetak, uzorci, spori, lose = 0, dobro = 0, rastereti = false;
    function reset() {
        prethodni = pocetak = undefined;
        uzorci = spori = lose = dobro = 0;
    }
    reset();
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('zemljopis-animacije', reset);
    window.addEventListener('zemljopis-memorija', () => {
        reset();
        rastereti = true;
    });
    function korak(sada) {
        if (prethodni !== sada) {
            const razmak = sada - prethodni;
            if (!(razmak > 0) || razmak > 1000) {
                reset();
                pocetak = sada;
            } else {
                uzorci++;
                if (razmak > 36) spori++;
                if (sada - pocetak >= 999) {
                    const udeo = spori / uzorci;
                    lose = udeo >= 0.25 ? lose + 1 : 0;
                    dobro = udeo <= 0.08 ? dobro + 1 : 0;
                    if (lose >= 2) rastereti = true;
                    if (dobro >= 4) rastereti = false;
                    uzorci = spori = 0;
                    pocetak = sada;
                }
            }
            prethodni = sada;
        }
        return rastereti ? 50 : 1000 / 30;
    }
    // Isti redosled rezultata kao Promise.all. Posle greske sacekaj aktivne radnike.
    async function slike(poslovi, limit = 2) {
        if (!malo && !rastereti) return Promise.all(poslovi.map(fn => fn()));
        const rezultat = [];
        let i = 0, greska;
        async function radnik() {
            while (!greska && i < poslovi.length) {
                const j = i++;
                try { rezultat[j] = await poslovi[j](); }
                catch (e) { greska = e || new Error('Slika'); }
            }
        }
        await Promise.all(Array.from({length: Math.min(limit, poslovi.length)}, radnik));
        if (greska) throw greska;
        return rezultat;
    }
    function dekodiraj(img) {
        if (typeof img.decode === 'function') return img.decode();
        return new Promise((resolve, reject) => {
            function kraj() {
                img.removeEventListener('load', kraj);
                img.removeEventListener('error', kraj);
                if (img.naturalWidth) resolve();
                else reject(new Error('Slika nije dostupna'));
            }
            if (img.complete) return kraj();
            img.addEventListener('load', kraj);
            img.addEventListener('error', kraj);
        });
    }
    return { korak, slike, dekodiraj, get stednja() { return malo || rastereti; } };
})();

// Stariji WebView sa podrskom za ostatak sintakse igre.
if (!Array.prototype.at) Object.defineProperty(Array.prototype, 'at', {
    configurable: true, writable: true,
    value: function(index) {
        'use strict';
        const n = this.length;
        const i = Math.trunc(+index) || 0;
        const j = i < 0 ? n + i : i;
        return j >= 0 && j < n ? this[j] : undefined;
    }
});

window.Animacije = (() => {
    'use strict';
    const uvodi = new Map();
    const smanjeno = window.matchMedia('(prefers-reduced-motion: reduce)');
    let skrivena = false, pauza = false, neaktivna = false;
    const pokriveno = new Set();
    let odlozenoOtpustanje;
    function otpusti() {
        clearTimeout(odlozenoOtpustanje);
        odlozenoOtpustanje = null;
        window.dispatchEvent(new Event('zemljopis-otpusti-resurse'));
    }
    window.addEventListener('zemljopis-memorija', otpusti);
    function osvezi() {
        const blokada = typeof PodesavanjaManager !== 'undefined' && PodesavanjaManager.zvukPauziran();
        const prekid = !!(skrivena || document.hidden || window.zemljopisZvukPauza || blokada);
        const sledeca = prekid || pokriveno.size > 0;
        if (pauza === sledeca && neaktivna === prekid) return;
        if (neaktivna !== prekid) {
            clearTimeout(odlozenoOtpustanje);
            odlozenoOtpustanje = prekid ? setTimeout(otpusti, 60000) : null;
        }
        neaktivna = prekid;
        pauza = sledeca;
        document.body.classList.toggle('pauza-pozadine', pauza);
        window.dispatchEvent(new Event('zemljopis-animacije'));
    }
    window.addEventListener('pagehide', () => { skrivena = true; osvezi(); });
    window.addEventListener('pageshow', () => { skrivena = false; osvezi(); });
    window.addEventListener('zemljopis-zvuk-stanje', osvezi);
    document.addEventListener('visibilitychange', osvezi);

    // Tek završeno sklapanje vrata potpuno zaklanja pozadinu.
    for (const vrata of document.querySelectorAll('.door-overlay')) {
        const soba = vrata.classList.contains('room-door');
        function proveri(kraj = false) {
            const klasa = vrata.classList;
            if (!klasa.contains('active') || klasa.contains('opening') || (soba && klasa.contains('closing'))) {
                pokriveno.delete(vrata);
            } else if (kraj || klasa.contains('holding') || (soba && smanjeno.matches)) {
                pokriveno.add(vrata);
            }
            osvezi();
        }
        vrata.addEventListener('transitionend', e => {
            if (e.propertyName === 'transform' && e.target.classList.contains('door-left')) proveri(true);
        });
        new MutationObserver(() => proveri()).observe(vrata, { attributes: true, attributeFilter: ['class'] });
    }
    osvezi();

    function prekini(modul) {
        const stanje = uvodi.get(modul);
        if (!stanje) return;
        uvodi.delete(modul);
        clearTimeout(modul.introTajmer);
        modul.introTajmer = null;
        cancelAnimationFrame(stanje.kadar);
        stanje.el?.classList.remove('active', 'closing');
        stanje.el?.setAttribute('aria-hidden', 'true');
    }

    function soba(modul, el, promenljiva, prikazi, { brzo = false, preostalo, zavrsi } = {}) {
        const sesija = modul.sesija;
        if (uvodi.has(modul) && uvodi.get(modul).sesija === sesija) return;
        prekini(modul);
        const stanje = { el, sesija, kadar: 0 };
        uvodi.set(modul, stanje);
        const vazi = () => {
            if (uvodi.get(modul) !== stanje) return false;
            if (sesija === modul.sesija) return true;
            prekini(modul);
            return false;
        };
        const kratko = preostalo == null && smanjeno.matches;
        const ms = preostalo ?? (kratko ? (brzo ? 1 : 420) : modul.introTrajanjeMs);
        const izlaz = kratko ? (brzo ? 1 : 160) : Math.min(420, ms);
        if (!el) {
            const bezVrata = () => {
                if (!vazi()) return;
                prekini(modul);
                prikazi();
                if (sesija === modul.sesija) zavrsi?.();
            };
            if (brzo) bezVrata();
            else modul.introTajmer = setTimeout(bezVrata, ms);
            return;
        }
        el.style.setProperty(promenljiva, ms + 'ms');
        el.classList.remove('closing');
        el.setAttribute('aria-hidden', 'false');
        if (brzo) void el.offsetWidth;
        el.classList.add('active');
        modul.introTajmer = setTimeout(() => {
            if (!vazi()) return;
            try { prikazi(); }
            finally {
                if (vazi()) {
                    stanje.kadar = requestAnimationFrame(() => {
                        if (vazi()) el.classList.add('closing');
                    });
                    modul.introTajmer = setTimeout(() => {
                        if (!vazi()) return;
                        prekini(modul);
                        zavrsi?.();
                    }, izlaz);
                }
            }
        }, Math.max(1, ms - izlaz));
    }

    let krajTable;
    function tabla(el) {
        krajTable?.();
        const traka = el.querySelector('.action-footer');
        const kraj = e => {
            if (e && (e.target !== traka || e.animationName !== 'gameModeSoftEnter')) return;
            clearTimeout(rezerva);
            traka?.removeEventListener('animationend', kraj);
            el.classList.remove('game-mode-entry-soft');
            krajTable = null;
        };
        krajTable = kraj;
        el.classList.remove('game-mode-entry-soft');
        void el.offsetWidth;
        traka?.addEventListener('animationend', kraj);
        el.classList.add('game-mode-entry-soft');
        const rezerva = setTimeout(kraj, 1400);
    }
    function resetuj() {
        for (const modul of uvodi.keys()) prekini(modul);
        krajTable?.();
    }
    function zakloni(el, aktivno) {
        if (aktivno) pokriveno.add(el);
        else pokriveno.delete(el);
        osvezi();
    }
    return { soba, tabla, prekini, resetuj, osvezi, zakloni, get pauza() { return pauza; }, get neaktivna() { return neaktivna; } };
})();
