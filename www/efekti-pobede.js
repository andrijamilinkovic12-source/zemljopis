// Jedno platno za proslavu, nezavisno od rasporeda i broja pobednika.
window.EfektiPobede = (() => {
    const krug = 2 * Math.PI;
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

    function nacrtajCesticu(ctx, atlas, polje, x, y, d, ugao = 0) {
        const sx = polje % 3 * 96, sy = Math.floor(polje / 3) * 96;
        if (ugao) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(ugao);
            ctx.drawImage(atlas, sx, sy, 96, 96, -d / 2, -d / 2, d, d);
            ctx.restore();
        } else {
            ctx.drawImage(atlas, sx, sy, 96, 96, x - d / 2, y - d / 2, d, d);
        }
    }

    function napraviSneg(k) {
        // Udaljeni sneg, sitni kristali i krupne pahulje prolaze različitim brzinama.
        const sneg = [];
        function sloj(broj, polja, dubina, velicina) {
            const n = Math.round(broj * k);
            for (let i = 0; i < n; i++) {
                const z = dubina * nasumicno(0.8, 1.12);
                sneg.push({
                    polje: polja[i % polja.length], z,
                    x: Math.random(), y: (i + Math.random()) / n,
                    d: velicina * nasumicno(0.64, 1.16),
                    faza: Math.random() * krug,
                    pad: nasumicno(0.18, 0.28) * z,
                    obrt: nasumicno(0.45, 1.4) * (i % 2 ? 1 : -1)
                });
            }
        }
        sloj(92, [3, 4, 3, 3, 7], 0.39, 6);
        sloj(40, [2, 3, 1, 5, 7, 4, 8, 3], 0.69, 15);
        sloj(14, [0, 1, 2, 0, 1], 1, 36);
        return sneg;
    }

    function pokreniAntarktik(overlay) {
        const atlas = slika('assets/snezna-mecava-cestice-clay-3d.png');
        const sneg = napraviSneg(0.85);
        function crtajSneg(ctx, t, w, h, mera) {
            if (!atlas.naturalWidth) return;
            const rub = 32 * mera;
            const vetar = 0.035 * t + 0.05 * Math.sin(t * 1.35);
            for (const p of sneg) {
                const faza = p.faza + t * (0.95 + p.z * 0.5);
                const u = p.x + p.z * (vetar + 0.04 * Math.sin(faza));
                const x = (u - Math.floor(u)) * (w + 2 * rub) - rub;
                const y = (p.y + t * p.pad * 0.72) % 1 * (h + 2 * rub) - rub;
                const ugao = p.polje < 3 ? p.faza + p.obrt * t * 0.5 + 0.2 * Math.sin(faza) : 0;
                const sjaj = p.polje >= 6 ? 0.65 + 0.35 * Math.cos(faza * 2) : 1;
                ctx.globalAlpha = Math.min(1, p.z * 0.95) * sjaj;
                nacrtajCesticu(ctx, atlas, p.polje, x, y, p.d * mera, ugao);
            }
            ctx.globalAlpha = 1;
        }
        return pokreniPlatno(overlay, 'antarktik-pahulje', () => [crtajSneg]);
    }

    function sneznaMecava(k, finale) {
        const atlas = slika('assets/snezna-mecava-cestice-clay-3d.png');
        const izmaglica = document.createElement('canvas');
        izmaglica.width = izmaglica.height = 64;
        const slojMagle = izmaglica.getContext('2d');
        const plavo = slojMagle.createRadialGradient(32, 32, 0, 32, 32, 32);
        plavo.addColorStop(0, '#e0faff');
        plavo.addColorStop(0.42, '#99e4ff80');
        plavo.addColorStop(1, '#84cbff00');
        slojMagle.fillStyle = plavo;
        slojMagle.fillRect(0, 0, 64, 64);
        const sneg = napraviSneg(k);

        const vrtlog = Array.from({ length: Math.round(84 * k) }, (_, i) => ({
            polje: i % 26 === 0 ? 6 : [3, 4, 3, 7, 8][i % 5],
            kasni: nasumicno(0, 0.78), razmak: nasumicno(-1, 1),
            faza: Math.random() * krug,
            d: i % 26 === 0 ? 15 : nasumicno(2, 8)
        }));
        vrtlog.push({ polje: 0, kasni: 0, razmak: 0, faza: 0, d: 40 });

        return (ctx, t, w, h, mera) => {
            if (!atlas.naturalWidth) return;
            ctx.save();
            const margina = mera * 32;
            const sirina = w + 2 * margina, visina = h + 2 * margina;
            // Zajednički vetar najpre nosi prašinu, pa zahvata bliže pahulje.
            const period = 2.45;
            const faza = t * krug / period;
            for (const p of sneg) {
                const talas = faza - p.z * 0.46;
                const vetar = 0.22 * t - 0.15 * Math.cos(talas);
                const njihanje = p.faza + t * (1.3 + p.z);
                const u = p.x + p.z * vetar + Math.sin(njihanje) * 0.038;
                const v = p.y + t * p.pad + 0.025 * p.z * Math.sin(talas + p.faza);
                const x = (u - Math.floor(u)) * sirina - margina;
                const y = (v - Math.floor(v)) * visina - margina;
                const d = p.d * mera;
                const odsjaj = p.polje >= 6 ? 0.6 + 0.4 * Math.sin(njihanje * 2) : 1;
                const rub = Math.max(Math.abs(x / w - 0.5) * 2.9, Math.abs(y / h - 0.60) * 6.8);
                const vidljivost = Math.min(1, Math.max(0.18, (rub - 0.54) * 1.9));
                ctx.globalAlpha = Math.min(1, 0.23 + p.z * 0.78) * odsjaj * vidljivost;
                const ugao = p.polje < 3 ? p.faza + p.obrt * t - 0.36 * Math.cos(talas) : 0;
                nacrtajCesticu(ctx, atlas, p.polje, x, y, d, ugao);
            }

            // Dva naleta u rundi. Sitni sneg se uvija kao na ikoni u Riznici.
            const gore = Math.floor(t / period) % 2 === 1;
            const centar = h * (gore ? (finale ? 0.26 : 0.15) : (finale ? 0.63 : 0.84));
            const r = Math.min(w * 0.15, h * 0.072);
            const vreme = t % period;
            for (const p of vrtlog) {
                const s = vreme - p.kasni;
                if (s < 0 || s >= 1.66) continue;
                const a = Math.max(0, s - 0.79) * 8;
                const radijus = r * Math.exp(-0.19 * a);
                const x = w * (0.69 + Math.min(0, s - 0.79) * 1.14) + radijus * Math.sin(a);
                const y = centar + (gore ? -1 : 1) * (radijus * Math.cos(a) - 0.5 * r
                    - r * 1.8 * Math.max(0, 0.79 - s) ** 2);
                const rasipanje = p.razmak * mera * (8 + 32 * p.kasni + a * a);
                const sjaj = (1 - 0.7 * p.kasni) * Math.min(1, (1.66 - s) * 2.8);
                const px = x + rasipanje * Math.sin(a + p.faza);
                const py = y + rasipanje * Math.cos(a + p.faza);
                if (p.polje === 3 || p.polje === 0) {
                    const d = (p.polje === 0 ? 86 : 46) * mera;
                    ctx.globalAlpha = sjaj * (p.polje === 0 ? 0.58 : 0.11);
                    ctx.drawImage(izmaglica, px - d / 2, py - d / 2, d, d);
                }
                ctx.globalAlpha = sjaj;
                nacrtajCesticu(ctx, atlas, p.polje, px, py, p.d * mera, p.polje === 0 ? s * (gore ? 3 : -3) : 0);
            }
            ctx.restore();
        };
    }

    function zlatniSjaj() {
        const sjaj = document.createElement('canvas');
        sjaj.width = sjaj.height = 96;
        const podloga = sjaj.getContext('2d');
        const prelaz = podloga.createRadialGradient(48, 48, 0, 48, 48, 48);
        prelaz.addColorStop(0, '#fffbe9');
        prelaz.addColorStop(0.23, '#ffdf8a99');
        prelaz.addColorStop(1, '#ffb13100');
        podloga.fillStyle = prelaz;
        podloga.fillRect(0, 0, 96, 96);
        return sjaj;
    }

    function zvezdanaPrasina(k, finale) {
        const zvezda = slika('assets/zvezda-dostignuca-clay-3d-192.png');
        const atlas = slika('assets/vatromet-cestice-clay-3d.png');
        const sjaj = zlatniSjaj();
        const pozadina = Array.from({ length: Math.round(75 * k) }, (_, i) => ({
            x: Math.random(), y: Math.random(), z: nasumicno(0.35, 1),
            faza: Math.random() * krug, polje: i % 7 === 0 ? -1 : [3, 5, 6][i % 3]
        }));
        const prasina = Array.from({ length: Math.round(98 * k) }, (_, i) => ({
            kasni: Math.random(), strana: nasumicno(-1, 1), faza: Math.random() * krug,
            polje: i % 13 === 0 ? -1 : [6, 3, 5, 6][i % 4]
        }));

        // Četiri spojena luka. Koordinate su udelovi širine i visine ekrana.
        const lukovi = [
            [-0.10, 0.78, 0.22, 0.95, 0.90, 0.94, 0.90, 0.81],
            [0.90, 0.81, 0.90, 0.74, 0.09, 0.86, 0.09, 0.56],
            [0.09, 0.56, 0.09, 0.33, 0.91, 0.49, 0.91, 0.28],
            [0.91, 0.28, 0.91, 0.07, 0.50, 0.09, 0.50, 0.15]
        ];
        // Iste uzorke putanje dele zvezda, dvobojna traka i rasute iskre.
        const put = Array.from({ length: 401 }, (_, i) => {
            const deo = Math.min(3, Math.floor(i / 100));
            const [x0, y0, x1, y1, x2, y2, x3, y3] = lukovi[deo];
            const u = i / 100 - deo, v = 1 - u;
            const x = v ** 3 * x0 + 3 * u * v * v * x1 + 3 * u * u * v * x2 + u ** 3 * x3;
            const y = v ** 3 * y0 + 3 * u * v * v * y1 + 3 * u * u * v * y2 + u ** 3 * y3;
            return { x, y: finale ? 0.15 + y * 0.62 : y };
        });

        // Normala određuje obe ivice trake i menja se samo kada se promeni format ekrana.
        let odnos;
        function traka(ctx, korak, w, h, mera) {
            if (odnos !== w / h) {
                odnos = w / h;
                for (let i = 0; i < put.length; i++) {
                    const a = put[Math.max(0, i - 1)], b = put[Math.min(400, i + 1)];
                    const dx = (b.x - a.x) * w, dy = (b.y - a.y) * h;
                    const duzina = Math.hypot(dx, dy) || 1;
                    put[i].nx = -dy / duzina;
                    put[i].ny = dx / duzina;
                }
            }
            const od = Math.max(0, Math.ceil(korak - 90)), doIndeksa = Math.min(400, Math.floor(korak));
            if (od >= doIndeksa) return;
            function ivica(i, sirina) {
                const p = put[i];
                const r = sirina * mera * (1 - (korak - i) / 90);
                ctx.lineTo(w * p.x + r * p.nx, h * p.y + r * p.ny);
            }
            function sloj(levo, desno, boja) {
                ctx.fillStyle = boja;
                ctx.beginPath();
                for (let i = od; i <= doIndeksa; i++) ivica(i, levo);
                for (let i = doIndeksa; i >= od; i--) ivica(i, desno);
                ctx.closePath();
                ctx.fill();
            }
            ctx.globalAlpha = k * Math.min(1, (490 - korak) / 55);
            sloj(-10, 10, '#64e3f629');
            sloj(-7, 7, '#47cbdcc9');
            sloj(-3, 4, '#9cf5ed99');
            sloj(-7, -3, '#fff0c6');
        }

        function cestica(ctx, polje, x, y, d, ugao) {
            if (polje === -1) {
                if (!zvezda.naturalWidth) return;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(ugao);
                ctx.drawImage(zvezda, -d / 2, -d / 2, d, d);
                ctx.restore();
            } else if (atlas.naturalWidth) {
                nacrtajCesticu(ctx, atlas, polje, x, y, d);
            }
        }

        return (ctx, t, w, h, mera) => {
            ctx.save();
            for (const p of pozadina) {
                const faza = p.faza + t * (1.3 + 1.9 * p.z);
                const sjajnost = 0.5 + 0.5 * Math.sin(faza);
                const visina = p.y - t * 0.045 * p.z;
                const x = p.x * w + 18 * mera * Math.sin(0.39 * faza);
                const y = (visina - Math.floor(visina)) * (h + 60) - 30;
                const d = (p.polje === -1 ? 20 : p.polje === 6 ? 15 : 7) * mera * p.z;
                if (p.polje === 6) {
                    ctx.globalAlpha = sjajnost * 0.48;
                    ctx.drawImage(sjaj, x - d, y - d, 2 * d, 2 * d);
                }
                ctx.globalAlpha = 0.17 + 0.78 * sjajnost;
                cestica(ctx, p.polje, x, y, d * (0.56 + 0.44 * sjajnost), 0.34 * Math.cos(faza * 0.4));
            }

            const vreme = t % 5.6;
            const smer = Math.floor(t / 5.6) % 2 ? -1 : 1;
            const pocetak = smer < 0 ? w : 0;
            const korak = vreme * 108;
            const kraj = Math.min(400, korak);
            const jacina = Math.min(1, Math.max(0, (5.15 - vreme) / 0.65));
            // Traka se sužava prema repu, a po dolasku sustiže zvezdu.
            ctx.save();
            ctx.translate(pocetak, 0);
            ctx.scale(smer, 1);
            traka(ctx, korak, w, h, mera);
            ctx.restore();
            for (const p of prasina) {
                const starost = (p.kasni + vreme / 1.3) % 1;
                const i = Math.round(korak - starost * 1.3 * 108);
                if (i < 0 || i > 400) continue;
                const talas = p.faza + t * 6;
                const sirina = mera * (6 + starost * 64);
                const x = pocetak + w * smer * put[i].x + Math.cos(p.faza) * sirina;
                const y = h * put[i].y + p.strana * sirina - starost * 18 * mera;
                const d = (p.polje === -1 ? 20 : p.polje === 6 ? 13 : 8) * mera * (1 - starost * 0.65);
                ctx.globalAlpha = (1 - starost ** 2) * (0.72 + 0.28 * Math.cos(talas));
                cestica(ctx, p.polje, x, y, d, talas * 0.26);
            }

            // Interpolacija između uzoraka i blago lebdenje iznad rezultata.
            const n = Math.min(399, Math.floor(kraj));
            const u = kraj - n, a = put[n], b = put[n + 1];
            const x = pocetak + smer * w * (a.x + u * (b.x - a.x));
            const y = h * (a.y + u * (b.y - a.y)) + mera * 5 * Math.sin(Math.max(0, vreme - 400 / 108) * 4);
            const d = mera * (finale ? 39 : 49) * (1 + 0.08 * Math.cos(t * 5));
            ctx.globalAlpha = jacina * 0.78;
            ctx.drawImage(sjaj, x - d * 1.3, y - d * 1.3, d * 2.6, d * 2.6);
            ctx.globalAlpha = jacina;
            cestica(ctx, -1, x, y, d, smer * 0.27 * Math.sin(3.6 * vreme));
            ctx.restore();
        };
    }

    function vatromet(broj, finale) {
        const atlas = slika('assets/vatromet-cestice-clay-3d.png');
        const boje = ['#ffd05b', '#ff786e', '#65f2d5'];
        const trag = Array.from({ length: 4 }, () => ({ duzina: 0, pad: 0 }));
        const sjaj = zlatniSjaj();

        // Tri kapljice, tri kuglice, odsjaj, zvezda i raketica, u poljima 96 × 96.
        // Vreme otvaranja, položaj, domet i glavna boja. Završni talas staje u prikaz runde.
        const talasi = [
            [0.74, 0.24, 0.18, 0.34, 0],
            [1.27, 0.76, 0.16, 0.31, 2],
            [1.93, 0.79, 0.82, 0.29, 1],
            [2.36, 0.21, 0.79, 0.33, 2],
            [3.18, 0.16, 0.26, 0.28, 1],
            [3.42, 0.84, 0.24, 0.29, 0],
            [3.95, 0.50, 0.15, 0.39, 2]
        ].map(([trenutak, x, y, domet, boja]) => {
            const faza = Math.random() * krug;
            const iskre = Array.from({ length: broj }, (_, i) => {
                const ugao = faza + krug * (i + nasumicno(-0.22, 0.22)) / broj;
                const velika = i % 3 === 0;
                const brzina = velika ? nasumicno(0.73, 1) : nasumicno(0.19, 1.13);
                const ton = i % 2 ? boja : (boja + 1) % 3;
                return {
                    dx: Math.cos(ugao) * brzina, dy: Math.sin(ugao) * brzina,
                    polje: velika ? ton : i % 5 === 0 ? 7 : i % 4 === 0 ? 6 : 3 + ton,
                    velicina: velika ? nasumicno(20, 30) : nasumicno(6, 12),
                    trajanje: nasumicno(0.86, 1.58), faza: ugao * 5
                };
            });
            // Na plasmanu ostavi prostor za naslov na vrhu i za dugmad pri dnu.
            if (finale) y = y > 0.5 ? 0.64 : y + 0.09;
            return { trenutak, x, y, domet, boja, iskre };
        });

        return (ctx, t, w, h, mera) => {
            if (!atlas.naturalWidth) return;
            ctx.save();
            for (const talas of talasi) {
                const uspon = talas.y > 0.5 ? 0.38 : 0.74;
                // Nastavi ciklus na konačnom plasmanu, uključujući poslednje iskre.
                const starost = t - talas.trenutak;
                const ciklus = Math.floor((starost + uspon) / 5.2);
                if (ciklus < 0) continue;
                const s = starost - ciklus * 5.2;
                if (s > 1.58) continue;
                const x = w * (ciklus % 2 ? 1 - talas.x : talas.x);
                const y = h * talas.y;
                const r = Math.min(w, h) * talas.domet;
                const boja = boje[talas.boja];

                if (s < 0.2) {
                    // Lučni trag prati prethodne položaje raketice i dogoreva posle nje.
                    const luk = (x < w / 2 ? -1 : 1) * Math.min(w * 0.32, Math.min(x, w - x) - 24 * mera);
                    const visina = h + 26 * mera - y;
                    let prethodniX, prethodniY;
                    for (let j = 20; j >= 0; j--) {
                        const u = 1 + (s - j * 0.01) / uspon;
                        if (u < 0 || u > 1) continue;
                        const px = x + luk * Math.sin(Math.PI * u);
                        const py = y + visina * (1 - u) * (1 - 0.42 * u);
                        ctx.globalAlpha = 1 - j / 21;
                        if (prethodniX !== undefined) {
                            ctx.strokeStyle = '#ffdd85';
                            ctx.lineWidth = (1 - j / 21) * 3.5 * mera;
                            ctx.beginPath();
                            ctx.moveTo(prethodniX, prethodniY);
                            ctx.lineTo(px, py);
                            ctx.stroke();
                        }
                        prethodniX = px;
                        prethodniY = py;
                        if (j === 0) {
                            const ugao = Math.atan2(luk * Math.PI * Math.cos(Math.PI * u), visina * (1.42 - 0.84 * u));
                            nacrtajCesticu(ctx, atlas, 8, px, py, 44 * mera, ugao);
                        } else {
                            const d = (1 - j / 24) * 12 * mera;
                            ctx.drawImage(sjaj, px - d * 2, py - d * 2, d * 4, d * 4);
                            nacrtajCesticu(ctx, atlas, j % 4 ? 3 : 6, px + mera * Math.sin(j * 4 + s * 9) * j * 0.65, py, d);
                        }
                    }
                }
                if (s < 0) continue;

                if (s < 0.8) {
                    const radijus = r * (0.38 + s);
                    const svetlo = ctx.createRadialGradient(x, y, 0, x, y, radijus);
                    svetlo.addColorStop(0, '#fff9df');
                    svetlo.addColorStop(0.35, boja + '99');
                    svetlo.addColorStop(1, boja + '00');
                    ctx.globalAlpha = (1 - s / 0.8) ** 2;
                    ctx.fillStyle = svetlo;
                    ctx.fillRect(x - radijus, y - radijus, 2 * radijus, 2 * radijus);
                    nacrtajCesticu(ctx, atlas, 6, x, y, mera * 52 * (1 - s / 0.8), s);
                }

                const otpor = Math.exp(-3.15 * s);
                for (let j = 0; j < trag.length; j++) {
                    const v = Math.max(0, s - j * 0.055);
                    trag[j].duzina = r * (1 - Math.exp(-3.15 * v));
                    trag[j].pad = 0.26 * r * v * v;
                }
                const { duzina: pomak, pad } = trag[0];
                for (const p of talas.iskre) {
                    const deo = s / p.trajanje;
                    if (deo >= 1) continue;
                    const px = x + p.dx * pomak;
                    const py = y + p.dy * pomak + pad;
                    const d = mera * p.velicina * Math.min(1, s * 9) * (1 - deo * 0.65);
                    const alpha = Math.min(1, 2.3 * (1 - deo));
                    if (p.polje < 3) {
                        // Okreni kap u smeru kretanja i ostavi tanak svetleći trag.
                        const ugao = Math.atan2(p.dx * 3.15 * otpor, -p.dy * 3.15 * otpor - 0.52 * s);
                        ctx.strokeStyle = boje[p.polje];
                        ctx.globalAlpha = alpha * 0.68;
                        ctx.lineWidth = 2 * mera * (1 - deo);
                        ctx.beginPath();
                        ctx.moveTo(px, py);
                        for (let j = 1; j < trag.length; j++) {
                            ctx.lineTo(x + p.dx * trag[j].duzina, y + p.dy * trag[j].duzina + trag[j].pad);
                        }
                        ctx.stroke();
                        ctx.globalAlpha = alpha * 0.42;
                        ctx.drawImage(sjaj, px - d, py - d, d * 2, d * 2);
                        ctx.globalAlpha = alpha;
                        nacrtajCesticu(ctx, atlas, p.polje, px, py, d, ugao);
                    } else {
                        ctx.globalAlpha = alpha * (0.76 + 0.24 * Math.cos(15 * s + p.faza));
                        nacrtajCesticu(ctx, atlas, p.polje, px, py, p.polje >= 6 ? d * 1.8 : d, p.faza + s * 2);
                    }
                }
            }
            ctx.restore();
        };
    }

    function munje(k, finale, izjednaceno) {
        const atlas = slika('assets/munje-cestice-clay-3d.png');
        const munja = slika('assets/munja-clay-3d.png');
        const sjaj = zlatniSjaj();
        const trajanje = 5.2;
        const uzIvicu = finale || izjednaceno;
        const boje = ['#58d7ff', '#b39aff'];

        // Svaki udar zadržava svoj oblik od prvog ogranka do gašenja.
        const udari = [
            [0.21, 0, 0.21], [1.14, 1, 0.22], [2.13, 0, 0.32],
            [2.86, 1, 0.15], [3.72, 0, 0.50], [3.72, 1, 0.50]
        ].map(([pocetak, strana, cilj]) => {
            const rub = uzIvicu ? 0.035 : 0.103;
            if (finale) cilj = 0.5 - (0.5 - cilj) * 0.22;
            const tacke = [{ x: 0.17, y: 0 }];
            // Duge deonice i kratki prelomi. Ogranci kreću sa spoljne strane preloma.
            const n = finale ? 4 : 7;
            for (let i = 0; i < n; i++) {
                const y = (i + nasumicno(0.47, 0.83)) * 0.8 / n;
                const smer = Math.random() < 0.5 ? -1 : 1;
                const x = rub * nasumicno(0.76, 1.24);
                const otklon = smer * rub * nasumicno(0.23, 0.56);
                const grana = i % 2 === 0 ? nasumicno(0.048, 0.095) : 0;
                tacke.push({ x: x + otklon, y, grana: smer > 0 ? grana : 0 });
                tacke.push({ x: x - otklon, y: y + nasumicno(0.009, 0.033), grana: smer < 0 ? grana : 0 });
            }
            tacke.push({ x: rub, y: uzIvicu ? 0.91 : 0.82 });
            tacke.push({ x: rub + (cilj - rub) * 0.61, y: uzIvicu ? 0.96 : 0.89 });
            tacke.push({ x: rub + (cilj - rub) * 0.49, y: uzIvicu ? 0.975 : 0.914 });
            tacke.push({ x: cilj, y: 1 });
            const broj = Math.round((cilj === 0.5 ? 16 : 24) * k);
            const iskre = Array.from({ length: broj }, (_, i) => ({
                ugao: (i + nasumicno(-0.32, 0.32)) * krug / broj, brzina: nasumicno(0.32, 1.1),
                d: nasumicno(5, 14), vek: nasumicno(0.50, 0.93)
            }));
            return { pocetak, strana, tacke, cilj, iskre };
        });
        const varnice = Array.from({ length: Math.round(50 * k) }, (_, i) => ({
            x: Math.random(), y: Math.random(), faza: Math.random() * krug,
            d: nasumicno(4, 11), polje: i % 4
        }));

        function iskra(ctx, polje, x, y, d) {
            ctx.drawImage(atlas, polje * 96, 96, 96, 96, x - d / 2, y - d / 2, d, d);
        }

        function luk(ctx, put, boja, d, jacina) {
            ctx.lineWidth = d * 3.8;
            ctx.globalAlpha = jacina * 0.11;
            ctx.strokeStyle = boja;
            ctx.stroke(put);
            ctx.lineWidth = d * 1.9;
            ctx.globalAlpha = jacina * 0.29;
            ctx.stroke(put);
            ctx.lineWidth = d;
            ctx.globalAlpha = jacina;
            ctx.stroke(put);
            ctx.strokeStyle = '#f4fbff';
            ctx.lineWidth = d * 0.38;
            ctx.stroke(put);
        }

        return (ctx, t, w, h, mera) => {
            if (!atlas.naturalWidth) return;
            const vreme = t % trajanje;
            const vrh = h * (finale ? 0.245 : 0.122);
            const dno = h * (finale ? 0.665 : izjednaceno ? 0.89 : 0.837);
            const oblak = Math.min(w * (finale ? 0.265 : 0.36), 162 * mera);
            ctx.save();
            ctx.lineJoin = ctx.lineCap = 'round';
            for (const p of varnice) {
                const f = p.faza + 2.3 * t;
                const v = p.y - 0.049 * t;
                ctx.globalAlpha = 0.32 + 0.26 * Math.sin(f);
                iskra(ctx, p.polje, w * p.x + 9 * mera * Math.cos(f * 0.6),
                    (v - Math.floor(v)) * (h + 30) - 15, p.d * mera);
            }

            for (const u of udari) {
                const s = vreme - u.pocetak;
                if (s < 0 || s > 1.2) continue;
                const strana = (u.strana + Math.floor(t / trajanje)) % 2;
                const smer = strana ? -1 : 1;
                const ivica = strana ? w : 0;
                const udar = ivica + smer * u.cilj * w;
                const rast = Math.min(1, s / 0.25);
                const jacina = Math.min(1, s * 8) * Math.max(0, 1 - Math.max(0, s - 0.29) / 0.58) ** 2;
                if (jacina > 0) {
                    const put = new Path2D(), grane = new Path2D();
                    for (let i = 0; i < u.tacke.length; i++) {
                        const p = u.tacke[i];
                        const x = ivica + smer * p.x * w;
                        const y = vrh + p.y * (dno - vrh);
                        if (p.y > rast) {
                            const pret = u.tacke[i - 1];
                            const dx = (p.x - pret.x) * (p.y - rast) / (p.y - pret.y);
                            put.lineTo(x - smer * dx * w, vrh + rast * (dno - vrh));
                            break;
                        }
                        put.lineTo(x, y);
                        if (p.grana) {
                            const rastGrane = Math.min(1, (rast - p.y) * 10);
                            const dx = smer * p.grana * w * rastGrane;
                            const dy = (dno - vrh) * p.grana * rastGrane;
                            grane.moveTo(x, y);
                            grane.lineTo(x + dx * 0.72, y + dy * 0.30);
                            grane.lineTo(x + dx * 0.55, y + dy * 0.39);
                            grane.lineTo(x + dx, y + dy);
                            grane.moveTo(x + dx * 0.72, y + dy * 0.30);
                            grane.lineTo(x + dx * 1.18, y + dy * 0.38);
                        }
                    }
                    luk(ctx, grane, boje[strana], 1.9 * mera, jacina * (uzIvicu ? 0.3 : 0.8));
                    luk(ctx, put, boje[strana], (uzIvicu ? 3.5 : 5.2) * mera, jacina);
                }

                const pad = s - 0.25;
                if (pad < 0) continue;
                const r = (finale ? 39 : 70) * mera;
                ctx.globalAlpha = Math.max(0, 1 - pad * 2.2);
                ctx.drawImage(sjaj, udar - r, dno - r, r * 2, r * 2);
                for (const p of u.iskre) {
                    const deo = pad / p.vek;
                    if (deo >= 1) continue;
                    const pomak = r * (1 - Math.exp(-5 * pad)) * p.brzina;
                    const x = udar + Math.cos(p.ugao) * pomak;
                    const y = dno + Math.sin(p.ugao) * pomak + r * pad * pad;
                    ctx.globalAlpha = Math.min(1, pad * 13) * (1 - deo * deo);
                    iskra(ctx, p.d > 10 ? 0 : strana + 2, x, y, mera * p.d * (1 - deo * 0.6));
                }
            }

            for (let i = 0; i < 2; i++) {
                const f = t * 1.9 + i * Math.PI;
                const x = w * (i ? 0.83 : 0.17) + mera * 8 * Math.sin(f);
                const y = vrh + mera * 5 * Math.cos(f);
                ctx.globalAlpha = finale ? 0.68 : 0.97;
                ctx.drawImage(atlas, i * 192, 0, 192, 96, x - oblak / 2, y - oblak / 4, oblak, oblak / 2);
            }

            if (munja.naturalWidth) {
                const snaga = Math.max(0, 1 - Math.abs(vreme - 3.94) / 0.76);
                const d = mera * (finale ? 45 : 63) * (1 + 0.26 * snaga);
                const x = w / 2, y = vrh + mera * (4 + 5 * Math.sin(t * 2.7));
                ctx.globalAlpha = 0.57 + 0.43 * snaga;
                ctx.drawImage(sjaj, x - d, y - d, d * 2, d * 2);
                ctx.globalAlpha = 1;
                ctx.drawImage(munja, x - d / 2, y - d / 2, d, d);
            }
            ctx.restore();
        };
    }

    const efekti = new Map([
        ['ef_konfete', k => konfete(Math.round(136 * k))],
        ['ef_vatromet', (k, finale) => vatromet(Math.round(48 * k), finale)],
        ['ef_snezna_mecava', sneznaMecava],
        ['ef_zvezdana_prasina', zvezdanaPrasina],
        ['ef_munje', munje]
    ]);

    function pokreni(overlay, pobednici) {
        const ids = [...new Set(pobednici.map(p => p.efekat))].filter(id => efekti.has(id));
        if (!ids.length) return;
        const finale = overlay.classList.contains('final-ranking-overlay');
        return pokreniPlatno(overlay, 'pobeda-cestice', () =>
            ids.map(id => efekti.get(id)(1 / Math.sqrt(ids.length), finale, pobednici.length > 1))
        );
    }

    function pokreniPlatno(overlay, klasa, napraviSlojeve) {
        const canvas = document.createElement('canvas');
        canvas.className = klasa;
        canvas.setAttribute('aria-hidden', 'true');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const slojevi = napraviSlojeve();
        overlay.prepend(canvas);
        const mirno = matchMedia('(prefers-reduced-motion: reduce)');
        let frame, vreme = 0, prethodno = null, sledeci = 0, kraj = false;
        const korak = 1000 / 60;
        let w, h;
        const velicina = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { w = undefined; }) : null;
        velicina?.observe(canvas);
        const pauza = () => document.hidden || window.Animacije?.neaktivna ||
            (klasa !== 'antarktik-pahulje' && window.Animacije?.pauza);
        function crtaj(sada) {
            if (kraj || pauza()) return;
            if (!canvas.isConnected) return ukloni();
            if (sada + 0.5 < sledeci) {
                frame = requestAnimationFrame(crtaj);
                return;
            }
            // Zadrzi ritam i na 90 Hz. Posle zastoja preskoci propustene kadrove.
            sledeci = (prethodno === null || sada - sledeci >= korak ? sada : sledeci) + korak;
            if (!velicina || w === undefined) {
                w = canvas.clientWidth;
                h = canvas.clientHeight;
            }
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            if (prethodno !== null) vreme += Math.min(0.05, (sada - prethodno) / 1000);
            prethodno = sada;
            const mera = Math.min(1.5, Math.max(0.8, Math.min(w, h) / 390));
            for (const sloj of slojevi) sloj(ctx, vreme, w, h, mera);
            frame = requestAnimationFrame(crtaj);
        }
        function osvezi() {
            cancelAnimationFrame(frame);
            prethodno = null;
            sledeci = 0;
            w = undefined;
            canvas.hidden = mirno.matches;
            if (!kraj && !pauza() && !mirno.matches) frame = requestAnimationFrame(crtaj);
        }
        window.addEventListener('zemljopis-animacije', osvezi);
        document.addEventListener('visibilitychange', osvezi);
        mirno.addEventListener('change', osvezi);
        osvezi();
        return ukloni;
        function ukloni() {
            if (kraj) return;
            kraj = true;
            window.removeEventListener('zemljopis-animacije', osvezi);
            cancelAnimationFrame(frame);
            document.removeEventListener('visibilitychange', osvezi);
            mirno.removeEventListener('change', osvezi);
            velicina?.disconnect();
            canvas.remove();
        }
    }
    return { pokreni, pokreniAntarktik };
})();
