// Koordinate su procenti unutar slike. Jedna jedinica je geometrijska sredina
// dimenzija starog procentnog polja, pa krug ima površinu stare elipse.
const Pikado = (() => {
    const odnos = Math.sqrt(1000 / 620);
    const broj = v => typeof v === 'number' ? v
        : typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v) ? Number(v) : NaN;

    function procitaj(unos) {
        if (typeof unos === 'string') {
            const delovi = unos.split(',');
            if (delovi.length !== 2) return null;
            unos = { x: delovi[0], y: delovi[1] };
        }
        const x = broj(unos?.x), y = broj(unos?.y);
        return x >= 0 && x <= 100 && y >= 0 && y <= 100 ? { x, y } : null;
    }

    function rastojanje(pin, cilj) {
        return Math.hypot((pin.x - cilj.x) * odnos, (pin.y - cilj.y) / odnos);
    }

    function sirina(kljuc, prethodni) {
        const uske = ['srbija','italija','nemacka','irska','portugal','ujedinjeno-kraljevstvo','danska'];
        const srednje = ['francuska','hrvatska','grcka','poljska'];
        const maksimum = uske.includes(kljuc) ? 170 : srednje.includes(kljuc) ? 140 : 100;
        // Stariji dnevni unos može biti u margini obrezanoj pri uvećanju.
        const granica = prethodni ? 5000 / Math.abs(prethodni.x - 50) : Infinity;
        return Math.min(maksimum, granica) + '%';
    }

    function prikazi(pin, { x, y }) {
        const bok = x < 5 ? 1 : x > 95 ? -1 : 0;
        pin.style.left = x + '%';
        pin.style.top = y + '%';
        pin.style.transform = 'rotate(' + (y < 20 ? 180 - bok * 45 : bok * 45) + 'deg)';
        pin.hidden = false;
    }

    function povezi(mapa, slika, pin, sacuvaj, pocetni = null, blokiran = () => false) {
        // Ne menjaj disabled ni rok runde. Njima upravlja odgovarajući režim.
        let spremna = !('complete' in slika);
        if (!spremna) {
            const opis = mapa.getAttribute('aria-label');
            mapa.setAttribute('aria-busy', 'true');
            mapa.dataset.karta = 'cekanje';
            slika.fetchPriority = 'high';
            let ponovljeno = false;
            const greska = () => {
                if (!ponovljeno) {
                    ponovljeno = true;
                    setTimeout(() => {
                        if (mapa.isConnected && !mapa.disabled && !blokiran()) {
                            slika.src = slika.src;
                            proveri();
                        }
                    }, 400);
                    return;
                }
                mapa.dataset.karta = 'greska';
                mapa.setAttribute('aria-label', 'Karta nije dostupna');
                mapa.removeAttribute('aria-busy');
            };
            async function proveri() {
                try {
                    if (slika.decode) await slika.decode();
                    else if (!slika.complete) await new Promise((resolve, reject) => {
                        slika.onload = resolve;
                        slika.onerror = reject;
                    });
                    if (!slika.naturalWidth) return greska();
                    spremna = true;
                    delete mapa.dataset.karta;
                    mapa.removeAttribute('aria-busy');
                    if (opis) mapa.setAttribute('aria-label', opis);
                } catch { greska(); }
            }
            proveri();
        }
        let tacka = procitaj(pocetni), prst = null;
        if (tacka) prikazi(pin, tacka);
        else pin.hidden = true;
        const granica = (v, min, max) => Math.max(min, Math.min(max, v));
        const postavi = (x, y) => {
            if (!spremna || mapa.disabled || blokiran()) return;
            const sl = slika.getBoundingClientRect(), okvir = mapa.getBoundingClientRect();
            if (!sl.width || !sl.height) return;
            const levo = Math.max(sl.left, okvir.left + mapa.clientLeft);
            const desno = Math.min(sl.right, okvir.left + mapa.clientLeft + mapa.clientWidth);
            const nova = procitaj({
                x: granica(100 * (granica(x, levo, desno) - sl.left) / sl.width, 0, 100),
                y: granica(100 * (granica(y, sl.top, sl.bottom) - sl.top) / sl.height, 0, 100)
            });
            if (!nova) return;
            tacka = { x: +nova.x.toFixed(4), y: +nova.y.toFixed(4) };
            prikazi(pin, tacka);
            sacuvaj(tacka);
        };
        mapa.addEventListener('pointerdown', e => {
            if (!spremna || !e.isPrimary || e.button !== 0 || mapa.disabled || blokiran() || prst) return;
            mapa.setPointerCapture(e.pointerId);
            const sl = slika.getBoundingClientRect();
            const dx = tacka ? sl.left + tacka.x * sl.width / 100 - e.clientX : 0;
            const dy = tacka ? sl.top + tacka.y * sl.height / 100 - e.clientY : 0;
            const r = pin.getBoundingClientRect();
            const uhvacen = tacka && e.clientX >= r.left && e.clientX <= r.right
                && e.clientY >= r.top && e.clientY <= r.bottom;
            prst = { id: e.pointerId, uhvacen, dx: uhvacen ? dx : 0, dy: uhvacen ? dy : 0, x: e.clientX, y: e.clientY };
            if (!uhvacen) postavi(e.clientX, e.clientY);
        });
        const pomeri = e => {
            if (prst?.id !== e.pointerId) return;
            if (Math.hypot(e.clientX - prst.x, e.clientY - prst.y) > 3) prst.pomeren = true;
            if (prst.pomeren) postavi(e.clientX + prst.dx, e.clientY + prst.dy);
        };
        mapa.addEventListener('pointermove', pomeri);
        mapa.addEventListener('pointerup', e => {
            if (prst?.id !== e.pointerId) return;
            pomeri(e);
            if (!prst.pomeren && !prst.uhvacen) postavi(e.clientX, e.clientY);
            prst = null;
        });
        for (const tip of ['lostpointercapture', 'pointercancel']) mapa.addEventListener(tip, e => {
            if (prst?.id === e.pointerId) prst = null;
        });
        mapa.addEventListener('keydown', e => {
            const korak = { ArrowUp: [0,-1], ArrowDown: [0,1], ArrowLeft: [-1,0], ArrowRight: [1,0] }[e.key];
            if (!korak) return;
            e.preventDefault();
            const sl = slika.getBoundingClientRect();
            const { x, y } = tacka || { x: 50, y: 50 };
            postavi(sl.left + x * sl.width / 100 + korak[0], sl.top + y * sl.height / 100 + korak[1]);
        });
        mapa.addEventListener('click', e => {
            if (e.detail || tacka) return;
            const sl = slika.getBoundingClientRect();
            postavi(sl.left + sl.width / 2, sl.top + sl.height / 2);
        });
    }
    return { procitaj, rastojanje, povezi, odnos, sirina };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Pikado;
