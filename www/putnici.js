// Jedna providna PNG tabla po avataru. Prvih 16 polja su koraci, ostala su okret.
window.Putnici = (() => {
    const mirno = matchMedia('(prefers-reduced-motion: reduce)');
    const predjeno = new Map();
    const pauzirano = () => document.hidden || window.Animacije?.pauza;
    const kolone = 5;
    const ciklus = 16;
    const lice = 16;
    const okret = 3;

    function pripremi(canvas, id, spreman) {
        const ctx = canvas.getContext('2d');
        const zamena = () => {
            if (!canvas.isConnected) return;
            canvas.style.background = 'url("assets/profil-clay-3d.png") center bottom / contain no-repeat';
            spreman(() => {}, true);
        };
        if (!ctx) return zamena();
        const slika = new Image();
        const w = canvas.width, h = canvas.height;
        let prethodni, smer;
        canvas.slikaPutnika = slika;
        canvas.dataset.putnik = id;
        ctx.clearRect(0, 0, w, h);
        slika.onload = () => {
            if (!canvas.isConnected || canvas.slikaPutnika !== slika) return;
            spreman((kadar, desno = true) => {
                if (kadar === prethodni && desno === smer) return;
                prethodni = kadar;
                smer = desno;
                ctx.setTransform(desno ? 1 : -1, 0, 0, 1, desno ? 0 : w, 0);
                ctx.clearRect(0, 0, w, h);
                ctx.drawImage(slika, kadar % kolone * w, Math.floor(kadar / kolone) * h, w, h, 0, 0, w, h);
            });
        };
        slika.onerror = () => {
            if (canvas.slikaPutnika === slika) zamena();
        };
        canvas.style.background = '';
        slika.src = 'assets/putnici/' + id + '.png?v=3';
    }

    let prekiniPregled;
    function pregled(canvas, id) {
        prekiniPregled?.();
        let frame, vreme = 0, pre, gotovo = false;
        const kraj = () => {
            if (prekiniPregled === kraj) prekiniPregled = null;
            gotovo = true;
            cancelAnimationFrame(frame);
            window.removeEventListener('zemljopis-animacije', osvezi);
            document.removeEventListener('visibilitychange', osvezi);
        };
        let korak;
        function osvezi() {
            cancelAnimationFrame(frame);
            if (!canvas.isConnected || gotovo) return kraj();
            pre = performance.now();
            if (!pauzirano()) frame = requestAnimationFrame(korak);
        }
        prekiniPregled = kraj;
        pripremi(canvas, id, (crtaj, zamena) => {
            if (gotovo || zamena) return;
            korak = sada => {
                if (!canvas.isConnected || canvas.dataset.putnik !== id) return kraj();
                if (pauzirano()) return;
                vreme += sada - pre;
                pre = sada;
                if (mirno.matches || !canvas.closest('.screen.active') || vreme >= 1920) {
                    crtaj(lice);
                    return kraj();
                }
                if (vreme < 160 || vreme >= 1760)
                    crtaj(lice + Math.min(okret, Math.floor(Math.min(vreme, 1920 - vreme) / 40)));
                else crtaj(Math.floor((vreme - 160) / 50) % ciklus);
                frame = requestAnimationFrame(korak);
            };
            window.addEventListener('zemljopis-animacije', osvezi);
            document.addEventListener('visibilitychange', osvezi);
            osvezi();
        });
    }

    function visinaNaMapi(sirina) {
        return Math.max(38, Math.min(66, sirina * .145));
    }

    function napraviFiguru(okvir) {
        const canvas = document.createElement('canvas');
        canvas.className = 'putnik-na-mapi';
        canvas.width = 120;
        canvas.height = 168;
        canvas.setAttribute('aria-hidden', 'true');
        okvir.appendChild(canvas);
        return canvas;
    }

    function prijatelj(okvir, avatar) {
        pripremi(napraviFiguru(okvir), avatar, crtaj => crtaj(lice));
    }

    function naMapi(mapa, put, avatar, ponovi, osveziOznake, ruta) {
        const ista = ruta && predjeno.get(ruta.id) === ruta.koraci;
        let rezerva = false;
        const okvir = mapa.getContainer();
        const canvas = napraviFiguru(okvir);

        // Napredak u segmentu čuvamo odvojeno od piksela, pa zumiranje ne menja položaj.
        let tacke, visina, crtaj, frame, vreme, indeks, u, brojCiklusa, pauza, zavrsen;
        const kraj = put.length - 1;
        function projekcija() {
            tacke = put.map(t => mapa.project(t));
            visina = visinaNaMapi(okvir.clientWidth);
            canvas.style.height = visina + 'px';
            if (crtaj) postavi();
        }
        function postavi() {
            const a = tacke[indeks], b = tacke[Math.min(indeks + 1, kraj)];
            const x = a.x + (b.x - a.x) * u;
            const y = a.y + (b.y - a.y) * u;
            osveziOznake(x, y, visina);
            canvas.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%, -95.5%)`;
        }
        function stani() {
            cancelAnimationFrame(frame);
            indeks = kraj;
            u = 0;
            zavrsen = true;
            postavi();
            crtaj(lice);
        }
        function korak(sada) {
            if (!canvas.isConnected || !okvir.closest('.screen.active') || mirno.matches) return stani();
            if (pauzirano()) return;
            const dt = Math.max(0, Math.min(50, sada - vreme));
            vreme = sada;
            const a = tacke[indeks], b = tacke[Math.min(indeks + 1, kraj)];
            const desno = b.x >= a.x;
            if (pauza > 0) {
                pauza -= dt;
                const izOkreta = indeks !== kraj && pauza <= 160;
                const faza = izOkreta ? 160 - pauza : pauza - (indeks === kraj ? 0 : 160);
                const smer = izOkreta ? desno : a.x >= tacke[indeks - 1].x;
                crtaj(lice + Math.max(0, Math.min(okret, Math.floor(faza / 40))), smer);
                if (pauza <= 0 && indeks === kraj) return stani();
            } else {
                if (u === 0) {
                    // Korak projektovan iz modela. Broj ciklusa zadržavamo tokom
                    // zumiranja, tako da lik dočeka svaku stanicu na oba stopala.
                    const ciklusPx = visina * 1.488 * Math.sin(1.04) / 3.78;
                    brojCiklusa = Math.round(Math.hypot(b.x - a.x, b.y - a.y) / ciklusPx);
                }
                // Za razmak kraći od jednog koraka dovoljna je poza iskoraka.
                u = Math.min(1, u + dt / (brojCiklusa ? brojCiklusa * 770 : 150));
                crtaj(Math.round(u * brojCiklusa * ciklus) % ciklus, desno);
                if (u >= .99999) {
                    indeks++;
                    u = 0;
                    pauza = indeks === kraj ? 160 : 320;
                }
            }
            postavi();
            frame = requestAnimationFrame(korak);
        }
        function kreni(odPocetka) {
            cancelAnimationFrame(frame);
            if (rezerva || mirno.matches || !kraj || (ista && !odPocetka)) return stani();
            indeks = odPocetka ? 0 : Math.max(0, kraj - 3);
            u = 0;
            pauza = 160;
            zavrsen = false;
            vreme = performance.now();
            korak(vreme);
        }
        function vidljivost() {
            if (ponovi) ponovi.disabled = rezerva || mirno.matches || !kraj;
            if (!crtaj || zavrsen) return;
            cancelAnimationFrame(frame);
            if (mirno.matches || !okvir.closest('.screen.active')) return stani();
            if (!pauzirano()) {
                vreme = performance.now();
                frame = requestAnimationFrame(korak);
            }
        }
        function ponoviHod() {
            if (crtaj) kreni(true);
        }
        projekcija();
        vidljivost();
        mapa.on('move', projekcija);
        mapa.on('resize', projekcija);
        window.addEventListener('zemljopis-animacije', vidljivost);
        document.addEventListener('visibilitychange', vidljivost);
        mirno.addEventListener('change', vidljivost);
        ponovi?.addEventListener('click', ponoviHod);
        mapa.once('remove', () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('zemljopis-animacije', vidljivost);
            document.removeEventListener('visibilitychange', vidljivost);
            mirno.removeEventListener('change', vidljivost);
            ponovi?.removeEventListener('click', ponoviHod);
            const slika = canvas.slikaPutnika;
            if (slika) slika.onload = slika.onerror = null;
            canvas.slikaPutnika = null;
            canvas.width = canvas.height = 1;
            canvas.remove();
        });
        pripremi(canvas, avatar, (prikaz, zamena) => {
            rezerva = !!zamena;
            if (ruta && !rezerva) predjeno.set(ruta.id, ruta.koraci);
            if (ponovi && rezerva) ponovi.disabled = true;
            crtaj = prikaz;
            kreni(false);
        });
    }

    return {pregled, naMapi, prijatelj, visinaNaMapi, resetuj() {
        predjeno.clear();
        prekiniPregled?.();
    }};
})();
