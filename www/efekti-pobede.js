// Jedno platno za proslavu, nezavisno od rasporeda i broja pobednika.
window.EfektiPobede = (() => {
    const krug = 2 * Math.PI;
    const boje = ['#ffd05b', '#ff786e', '#65f2d5', '#78cbff', '#cf9aff', '#fff3cb'];
    const slike = new Map();
    const nasumicno = (min, max) => min + Math.random() * (max - min);

    function slika(putanja) {
        if (!slike.has(putanja)) {
            const img = new Image();
            img.src = putanja;
            slike.set(putanja, img);
        }
        return slike.get(putanja);
    }

    function konfete(broj) {
        const atlas = slika('assets/konfete-cestice-clay-3d.png');
        // Prvi talas izlazi sa obe strane. Ostali komadi lepršaju odozgo.
        const delovi = Array.from({ length: broj }, (_, i) => ({
            polje: i % 9,
            strana: i % 2 ? 1 : -1,
            izbacen: i < broj * 0.45,
            x: Math.random(), faza: Math.random(), z: nasumicno(0.4, 1),
            brzina: nasumicno(0.2, 0.44), uspon: nasumicno(1.4, 2.65),
            obrt: nasumicno(2, 6) * (i % 2 ? 1 : -1)
        }));
        return (ctx, t, w, h, mera) => {
            if (!atlas.naturalWidth) return;
            for (const p of delovi) {
                const a = p.faza * krug;
                let x, y;
                if (p.izbacen) {
                    const s = t - p.faza * 0.38;
                    if (s < 0 || s > 5) continue;
                    // Otpor vazduha usporava izbačaj, pa pad prelazi u lagano spuštanje.
                    const pomak = (1 - Math.exp(-2.4 * s)) / 2.4;
                    x = w * (0.5 + p.strana * (0.54 - (0.28 + p.x * 1.65) * pomak));
                    y = h * (0.87 + p.brzina * s - (p.uspon + p.brzina) * pomak);
                } else {
                    x = w * p.x;
                    y = ((p.faza + t * p.brzina * 0.78) % 1) * (h + 72) - 36;
                }
                if (y > h + 36 || y < -36) continue;
                x += mera * (19 * Math.sin(a + t * 2.2) + 11 * Math.cos(t * 1.4));
                const s = (p.polje === 7 ? 20 : 31) * p.z * mera;
                const okret = 0.18 + 0.82 * Math.abs(Math.cos(a + t * p.obrt));
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(a + t * p.obrt * 0.57);
                ctx.globalAlpha = 0.55 + p.z * 0.45;
                ctx.drawImage(atlas, p.polje % 3 * 96, Math.floor(p.polje / 3) * 96, 96, 96,
                    -s / 2, -s * okret / 2, s, s * okret);
                ctx.restore();
            }
        };
    }

    function svetlucanje(broj, sneg) {
        const zvezda = sneg ? null : slika('assets/zvezda-dostignuca-clay-3d-192.png');
        const pahulja = new Path2D();
        for (let i = 0; i < 6; i++) {
            const x = Math.cos(i * krug / 6), y = Math.sin(i * krug / 6);
            pahulja.moveTo(0, 0);
            pahulja.lineTo(x, y);
            for (const d of [-0.26, 0.26]) {
                pahulja.moveTo(x * 0.53, y * 0.53);
                pahulja.lineTo(x * 0.78 - y * d, y * 0.78 + x * d);
            }
        }
        const cestice = Array.from({ length: broj }, () => ({
            x: Math.random(), y: Math.random(), z: Math.random(), faza: Math.random() * krug
        }));
        return (ctx, t, w, h, mera) => {
            for (const p of cestice) {
                const k = p.faza + t * (1.2 + p.z);
                const x = p.x * w + mera * 23 * Math.sin(k * 0.66);
                const visina = p.y + t * (sneg ? 0.09 + p.z * 0.15 : -0.06 * p.z);
                const y = (visina - Math.floor(visina)) * (h + 44) - 22;
                const r = (1 + 8 * p.z ** 2) * mera;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(k * 0.48);
                ctx.globalAlpha = sneg ? 0.45 + p.z * 0.5 : 0.58 + Math.sin(k * 1.6) * 0.4;
                if (sneg && p.z > 0.48) {
                    ctx.scale(r, r);
                    ctx.lineWidth = 0.17;
                    ctx.strokeStyle = '#d4f8ff';
                    ctx.stroke(pahulja);
                } else if (zvezda?.naturalWidth && p.z > 0.62) {
                    ctx.drawImage(zvezda, -r, -r, 2 * r, 2 * r);
                } else {
                    ctx.fillStyle = sneg ? '#e9faff' : '#ffe9a2';
                    ctx.beginPath();
                    ctx.arc(0, 0, r * 0.55, 0, krug);
                    ctx.fill();
                }
                ctx.restore();
            }
        };
    }

    function vatromet(broj) {
        const iskre = Array.from({ length: broj }, (_, i) => {
            const ugao = krug * i / broj;
            const brzina = nasumicno(0.42, 1);
            return { x: Math.cos(ugao) * brzina, y: Math.sin(ugao) * brzina, boja: i % 2 };
        });
        return (ctx, t, w, h) => {
            ctx.save();
            ctx.lineCap = 'round';
            for (let i = 0; i < 3; i++) {
                const vreme = t + i * 0.72;
                const s = vreme % 2.16;
                if (s > 1.48) continue;
                const red = Math.floor(vreme / 2.16);
                const x = w * (0.5 + 0.34 * Math.sin(red * 4 + i * 2));
                const y = h * (0.43 - 0.26 * Math.cos(red * 3 + i * 2.6));
                const r = Math.min(w, h) * 0.36;
                ctx.globalAlpha = (1 - s / 1.48) ** 1.4;
                ctx.lineWidth = 3 - s;
                for (const p of iskre) {
                    const dx = r * p.x;
                    const dy = r * p.y;
                    ctx.strokeStyle = boje[(i * 2 + red + p.boja) % boje.length];
                    ctx.beginPath();
                    for (let j = 0; j <= 4; j++) {
                        const v = Math.max(0, s - j * 0.035);
                        const d = 1 - Math.exp(-2.6 * v);
                        ctx.lineTo(x + dx * d, y + dy * d + 0.32 * r * v * v);
                    }
                    ctx.stroke();
                }
            }
            ctx.restore();
        };
    }

    function munje() {
        const putanje = Array.from({ length: 6 }, (_, i) => {
            const put = new Path2D();
            let x = 0;
            put.moveTo(0, 0);
            for (let j = 1; j <= 16; j++) {
                x += nasumicno(-22, 22);
                const y = j * 16;
                put.lineTo(x, y);
                if (j === 5 || j === 10) {
                    const d = (i + j) % 2 ? 1 : -1;
                    put.lineTo(x + d * 34, y + 12);
                    put.lineTo(x + d * 50, y + 42);
                    put.moveTo(x, y);
                }
            }
            return put;
        });
        return (ctx, t, w, h, mera) => {
            const n = Math.floor(t / 0.89);
            const f = (t / 0.89) % 1;
            ctx.save();
            ctx.translate(w * (n % 2 ? 0.86 : 0.14), h * (0.29 + 0.28 * Math.sin(n * 4)));
            ctx.scale(mera, mera);
            ctx.globalAlpha = Math.sin(Math.PI * f) ** 2;
            ctx.lineJoin = 'round';
            ctx.shadowBlur = 14;
            ctx.shadowColor = '#62d8ff';
            ctx.strokeStyle = n % 2 ? '#ac8cff' : '#55cfff';
            ctx.lineWidth = 6;
            ctx.stroke(putanje[n % putanje.length]);
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#fff';
            ctx.stroke(putanje[n % putanje.length]);
            ctx.restore();
        };
    }

    const efekti = new Map([
        ['ef_konfete', k => konfete(Math.round(136 * k))],
        ['ef_vatromet', k => vatromet(Math.round(48 * k))],
        ['ef_snezna_mecava', k => svetlucanje(Math.round(118 * k), true)],
        ['ef_zvezdana_prasina', k => svetlucanje(Math.round(95 * k), false)],
        ['ef_munje', munje]
    ]);

    function pokreni(overlay, pobednici) {
        const ids = [...new Set(pobednici.map(p => p.efekat))].filter(id => efekti.has(id));
        if (!ids.length) return;
        const canvas = document.createElement('canvas');
        canvas.className = 'pobeda-cestice';
        canvas.setAttribute('aria-hidden', 'true');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        overlay.prepend(canvas);
        const slojevi = ids.map(id => efekti.get(id)(1 / Math.sqrt(ids.length)));
        const mirno = matchMedia('(prefers-reduced-motion: reduce)');
        let frame, vreme = 0, prethodno = 0;
        function crtaj(sada) {
            const w = canvas.clientWidth, h = canvas.clientHeight;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            if (prethodno) vreme += Math.min(0.05, (sada - prethodno) / 1000);
            prethodno = sada;
            const mera = Math.min(1.5, Math.max(0.8, Math.min(w, h) / 390));
            for (const sloj of slojevi) sloj(ctx, vreme, w, h, mera);
            frame = requestAnimationFrame(crtaj);
        }
        function osvezi() {
            cancelAnimationFrame(frame);
            prethodno = 0;
            canvas.hidden = mirno.matches;
            if (!document.hidden && !mirno.matches) frame = requestAnimationFrame(crtaj);
        }
        document.addEventListener('visibilitychange', osvezi);
        mirno.addEventListener('change', osvezi);
        osvezi();
        return () => {
            cancelAnimationFrame(frame);
            document.removeEventListener('visibilitychange', osvezi);
            mirno.removeEventListener('change', osvezi);
            canvas.remove();
        };
    }
    return { pokreni };
})();
