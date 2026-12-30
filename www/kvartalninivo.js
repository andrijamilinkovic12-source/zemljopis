// kvartalninivo.js - Put oko sveta i Dvorana slavnih povezani sa serverom

const KvartalniNivoManager = {
    // Tvoja lična statistika
    statistika: {
        sezonskiPojmovi: 0,
        svaVremenaPojmovi: 0
    },

    pregledArhive: null,
    etapaArhive: null,
    get ciklus() {
        return /^\d{4}-Q[1-4]$/.test(this.statistika.ciklus) ? this.statistika.ciklus : Ekspedicije.prva;
    },
    get nivoi() { return Ekspedicije.ruta(this.pregledArhive || this.ciklus).nivoi; },
    rezultatArhive(id) {
        return Math.max(this.statistika.arhiva?.[id] || 0, this.statistika.dnevnikPuta?.[id]?.poeni || 0);
    },
    get koraciMape() {
        if (!this.pregledArhive) return Math.min(this.statistika.sezonskiPojmovi, Ekspedicije.cilj);
        return Math.min(this.rezultatArhive(this.pregledArhive), Ekspedicije.cilj,
            this.nivoi[this.etapaArhive]?.max ?? Ekspedicije.cilj);
    },

    aktivniTab: 'sezona',
    aktivniNivoTab: 0,
    aktivniSlavniTab: 'medalje',
    ucitavanje: false,
    slanjeUToku: false,
    dogadjajiNaCekanju: [],
    poslatiDogadjaji: [],
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,
    mapLibreInstanca: null,
    antarktikPrag: 12000,
    proslava: null,

    // Ovde se smeštaju podaci koji stignu iz MongoDB/Servera
    serverPodaci: {
        sezona: [[], [], [], [], [], []],
        svaVremena: [],
        medalje: [],
        sampioni: []
    },

    init: function() {
        let sacuvano = localStorage.getItem('zemljopis_kvartal');
        if (sacuvano && !this.poslednjiPut && !this.dogadjajiNaCekanju.length) {
            try {
                this.statistika = { ...this.statistika, ...JSON.parse(sacuvano) };
            } catch (error) {
                console.warn("Sačuvana kvartalna statistika nije ispravna.", error);
            }
        }
        if (!this.vlasnikReda && typeof SinhronizacijaManager !== 'undefined' && SinhronizacijaManager.spreman)
            this.ucitajRed(SinhronizacijaManager.playerId);
        this.azurirajBedzUMeniju();
    },

    procitajListu(kljuc, cilj = kljuc, sacuvaj = false) {
        // null znači da ne smemo prepisati izvor, čak ni praznom listom.
        try {
            const zapis = localStorage.getItem(kljuc);
            if (zapis == null) return [];
            let lista;
            try { lista = JSON.parse(zapis); } catch { /* Izdvoj original. */ }
            const id = s => typeof s === 'string' && s.trim().length > 0;
            const validan = kljuc.startsWith('zemljopis_kvartal_poslato') ? id :
                d => id(d?.dogadjajId) && Number.isSafeInteger(d.broj) && d.broj >= 0;
            if (Array.isArray(lista) && lista.every(validan)) return lista;
            if (!sacuvaj) return null;
            const kopija = cilj + '_osteceno';
            if (localStorage.getItem(kopija) == null) localStorage.setItem(kopija, zapis);
            if (localStorage.getItem(kopija) !== zapis) return null;
            console.warn('Oštećen red Puta je sačuvan za proveru.');
            return Array.isArray(lista) ? lista.filter(validan) : [];
        } catch { return null; }
    },

    redOstecen(id = this.vlasnikReda) {
        if (!id) return false;
        try {
            return ['zemljopis_kvartal_cekanje','zemljopis_kvartal_poslato','zemljopis_put_provera'].some(osnova => {
                const k = osnova + '_' + id;
                return localStorage.getItem(k + '_osteceno') != null || this.procitajListu(k) === null ||
                    (osnova !== 'zemljopis_put_provera' && this.procitajListu(osnova) === null);
            });
        } catch { return true; }
    },

    ucitajRed(playerId) {
        if (!playerId) return;
        clearTimeout(this.ponoviSlanje);
        this.vlasnikReda = playerId;
        this.slanjeUToku = false;
        this.aktivanZahtev = null;
        this.dogadjajiNaCekanju = [];
        this.poslatiDogadjaji = [];
        this.redBlokiran = true;
        const ucitaj = osnova => {
            const k = osnova + '_' + playerId;
            // Zadrži prednost profilskog reda nad starim zapisom bez vlasnika.
            try {
                const stari = this.procitajListu(osnova, k, true);
                if (!stari || localStorage.getItem(k) == null) return stari;
                return this.procitajListu(k, k, true);
            } catch { return null; }
        };
        const ceka = ucitaj('zemljopis_kvartal_cekanje');
        const poslato = ucitaj('zemljopis_kvartal_poslato');
        if (!ceka || !poslato) return;
        this.dogadjajiNaCekanju = ceka;
        this.poslatiDogadjaji = poslato;
        this.redBlokiran = false;
        if (!this.sacuvajRedSlanja()) return;
        localStorage.removeItem('zemljopis_kvartal_cekanje');
        localStorage.removeItem('zemljopis_kvartal_poslato');
        this.posaljiDogadjajeNaCekanju();
    },

    // --- SLANJE POGOĐENIH POJMOVA NA SERVER ---
    dodajPojmove: function(broj, dogadjajId = null) {
        broj = Number(broj);
        // I prazna završena solo runda je deo potvrde odigranog meča.
        if (!Number.isInteger(broj) || broj < 0 || broj > 7 ||
            (!broj && !/^solo_[a-zA-Z0-9_-]+:r[1-6]$/.test(dogadjajId))) return;

        if (typeof dogadjajId !== 'string' || !dogadjajId) return;
        const id = dogadjajId;
        if (
            this.poslatiDogadjaji.includes(id)
            || this.dogadjajiNaCekanju.some(dogadjaj => dogadjaj.dogadjajId === id)
        ) {
            return;
        }

        // Do potvrde servera samo je red slanja promenjen.
        this.dogadjajiNaCekanju.push({ broj, dogadjajId: id });
        this.sacuvajRedSlanja();
        this.posaljiDogadjajeNaCekanju();
    },

    normalizujDogadjajId: function(vrednost, rezervnaVrednost = "dogadjaj") {
        const normalizovano = String(vrednost || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9_-]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 70);
        return normalizovano || rezervnaVrednost;
    },

    dodajDnevnePojmove: function(broj, datum) {
        const datumId = this.normalizujDogadjajId(datum, "nepoznat_datum");
        this.dodajPojmove(broj, `dnevni:${datumId}`);
    },

    dodajTurnirskePojmove: function(broj, turnirId, runda) {
        const brojRunde = Math.floor(Number(runda));
        if (!Number.isInteger(brojRunde) || brojRunde < 1) return;

        const bezbedanTurnirId = this.normalizujDogadjajId(turnirId, "turnir");
        this.dodajPojmove(broj, `turnir:${bezbedanTurnirId}:r${brojRunde}`);
    },

    dodajPojmoveUSerijama: function(broj, dogadjajId) {
        broj = Math.floor(Number(broj));
        if (!Number.isInteger(broj) || broj <= 0 || !dogadjajId) return 0;

        let preostalo = broj;
        let deo = 0;

        while (preostalo > 0) {
            const kolicina = Math.min(7, preostalo);
            this.dodajPojmove(kolicina, `${dogadjajId}:deo${deo}`);
            preostalo -= kolicina;
            deo++;
        }

        return broj;
    },

    sacuvajRedSlanja: function() {
        if (this.redBlokiran) return false;
        for (const osnova of ['zemljopis_kvartal_cekanje','zemljopis_kvartal_poslato']) {
            const k = osnova + (this.vlasnikReda ? '_' + this.vlasnikReda : '');
            if (!this.procitajListu(k, k, true)) return false;
        }
        try {
            const sufiks = this.vlasnikReda ? '_' + this.vlasnikReda : '';
            localStorage.setItem('zemljopis_kvartal_cekanje' + sufiks, JSON.stringify(this.dogadjajiNaCekanju));
            localStorage.setItem('zemljopis_kvartal_poslato' + sufiks, JSON.stringify(this.poslatiDogadjaji.slice(-300)));
        } catch {
            console.warn('Red Puta nije sačuvan.');
            return false;
        }
        return true;
    },

    posaljiDogadjajeNaCekanju: function() {
        if (
            this.redBlokiran || this.slanjeUToku
            || !this.vlasnikReda || this.vlasnikReda !== SinhronizacijaManager.playerId
            || !SinhronizacijaManager.spreman
            || this.dogadjajiNaCekanju.length === 0
            || typeof Game === 'undefined'
            || !Game.socket
            || !Game.socket.connected
        ) {
            return;
        }

        this.slanjeUToku = true;
        const dogadjaj = this.dogadjajiNaCekanju[0];
        const profil = SinhronizacijaManager.generacijaProfila;
        const zahtev = this.aktivanZahtev = { ...dogadjaj, playerId: this.vlasnikReda };
        Game.socket.timeout(10000).emit('dodajPojmove', zahtev, (greska, odgovor) => {
            if (profil !== SinhronizacijaManager.generacijaProfila || zahtev !== this.aktivanZahtev) return;
            this.slanjeUToku = false;
            if (!greska && ['NEISPRAVAN_DOGADJAJ', 'NEPLACENA_PARTIJA', 'NEISPRAVAN_BROJ_POJMOVA'].includes(odgovor?.kod)) {
                // Zadržavamo stari zahtev za proveru, ali ne blokiramo naredne runde.
                const kljuc = 'zemljopis_put_provera_' + this.vlasnikReda;
                const stari = this.procitajListu(kljuc, kljuc, true);
                if (!stari) return;
                if (!stari.some(p => p.dogadjajId === dogadjaj.dogadjajId)) {
                    const zapis = JSON.stringify([...stari, dogadjaj]);
                    try {
                        localStorage.setItem(kljuc, zapis);
                        if (localStorage.getItem(kljuc) !== zapis) return;
                    } catch { return; }
                }
                this.dogadjajiNaCekanju.shift();
                this.sacuvajRedSlanja();
                this.posaljiDogadjajeNaCekanju();
                return;
            }
            if (greska || !odgovor?.uspeh) {
                clearTimeout(this.ponoviSlanje);
                this.ponoviSlanje = setTimeout(() => {
                    if (profil === SinhronizacijaManager.generacijaProfila) this.posaljiDogadjajeNaCekanju();
                }, 5000);
                return;
            }

            this.dogadjajiNaCekanju = this.dogadjajiNaCekanju
                .filter(stavka => stavka.dogadjajId !== dogadjaj.dogadjajId);
            this.poslatiDogadjaji.push(dogadjaj.dogadjajId);
            this.poslatiDogadjaji = this.poslatiDogadjaji.slice(-300);
            this.sacuvajRedSlanja();
            this.primiMojePodatke(odgovor.statistika);
            this.posaljiDogadjajeNaCekanju();

            const ekran = document.getElementById('kvartalni-nivo-screen');
            if (
                this.dogadjajiNaCekanju.length === 0
                && ekran
                && ekran.classList.contains('active')
            ) {
                if (this.aktivniTab !== 'sezona') this.ucitajListu();
            }
        });
    },

    // --- PRIJEM PODATAKA SA SERVERA ---
    prihvatiRedosled(stanje) {
        const pre = this.poslednjiPut;
        const ciklus = stanje.ciklus || pre?.ciklus || '';
        const ukupno = Number(stanje.svaVremenaPojmovi) || 0;
        const sezona = Number(stanje.sezonskiPojmovi) || 0;
        if (pre && (ciklus < pre.ciklus || ukupno < pre.ukupno ||
            (ciklus === pre.ciklus && sezona < pre.sezona))) return false;
        this.poslednjiPut = { ciklus, ukupno, sezona };
        return true;
    },

    primiMojePodatke: function(podaci) {
        if (!podaci) return;
        if (Number.isFinite(podaci.dukati) && podaci.revizijaPuta > SinhronizacijaManager.revizijaSalda) {
            SinhronizacijaManager.revizijaSalda = podaci.revizijaPuta;
            RiznicaManager.dukati = podaci.dukati;
            RiznicaManager.snimiStanje();
        }
        if (!this.prihvatiRedosled(podaci)) return;
        const prethodniCiklus = this.ciklus;
        const preKoraka = this.statistika.sezonskiPojmovi;
        const { noveKartice, nagradaPuta, dukati, revizijaPuta, noviTrofejPuta, cekaProslava, samoUkupno, ...stanje } = podaci;
        this.statistika = stanje;
        // Isti upis stiže kroz događaj i potvrdu. Obična sinhronizacija nema ove nagrade.
        const cilj = noviTrofejPuta === this.ciklus && stanje.trofejiPuta?.includes(this.ciklus);
        if (noveKartice?.length || nagradaPuta > 0 || cilj) {
            const kljuc = [PodesavanjaManager.postavke.playerId, this.ciklus, stanje.sezonskiPojmovi].join('/');
            if (this.poslednjiZvukPuta !== kljuc) {
                this.poslednjiZvukPuta = kljuc;
                window.Zvuci?.pusti('dolazak', ['put', kljuc, 'dolazak']);
                if (noveKartice?.length) window.Zvuci?.pusti('kartica', ['put', kljuc, 'kartica']);
                if (nagradaPuta > 0) window.Zvuci?.pusti('nagrada', ['put', kljuc, 'nagrada']);
            }
        }
        if (prethodniCiklus !== this.ciklus) {
            this.prekiniDolazak?.();
            this.pregledArhive = null;
            this.etapaArhive = null;
            if (this.aktivniTab !== 'sezona' && document.getElementById?.('kvartalni-nivo-screen')?.classList.contains('active'))
                this.ucitajListu();
            document.getElementById?.('put-arhiva')?.close?.();
        }
        localStorage.setItem('zemljopis_kvartal', JSON.stringify(this.statistika));
        if (typeof SinhronizacijaManager !== "undefined") {
            SinhronizacijaManager.zakaziSlanje();
        }
        this.azurirajBedzUMeniju();
        const karta = document.querySelector('#kvartalni-nivo-screen.active .put-oko-sveta-route-card');
        if (karta && (Number(karta.dataset.pojmovi) !== this.koraciMape ||
            (!this.pregledArhive && stanje.sezonskiPojmovi !== preKoraka) ||
            prethodniCiklus !== this.ciklus)) {
            this.renderEkran();
        }
        if (cilj || cekaProslava === this.ciklus) {
            this.zakaziProslavu(this.ciklus);
        }
        this.posaljiDogadjajeNaCekanju();
    },

    zakaziProslavu(ciklus) {
        const sync = SinhronizacijaManager, playerId = sync.playerId, generacija = sync.generacijaProfila;
        if (!playerId || this.proslava === ciklus) return;
        this.prekiniCekanjeProslave?.();
        this.proslava = ciklus;
        const vazi = () => this.proslava === ciklus && this.ciklus === ciklus &&
            sync.playerId === playerId && sync.generacijaProfila === generacija;
        const slobodno = () => !document.hidden && !globalThis.window?.Animacije?.pauza && !this.pregledArhive && !this.otvaranjeUToku &&
            document.querySelector('#main-menu.active, #kvartalni-nivo-screen.active') &&
            !document.querySelector('dialog[open], [role="dialog"].active, .modal-overlay.active, .door-overlay.active, .circle-overlay.active, .final-ranking-overlay.active, .ad-preview-overlay.active') &&
            !Game.rundaUToku && !(typeof KvizManager !== 'undefined' && KvizManager.mecUToku) &&
            !(typeof DnevniIzazovManager !== 'undefined' && DnevniIzazovManager.izazovUToku);
        const zahtev = globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
        let prikazano = false;
        const prekini = () => {
            if (this.tajmerProslave != null) clearTimeout(this.tajmerProslave);
            this.tajmerProslave = null;
            document.removeEventListener?.('visibilitychange', cekaj);
            globalThis.window?.removeEventListener?.('zemljopis-animacije', cekaj);
            this.prekiniCekanjeProslave = null;
        };
        const cekaj = () => {
            if (!vazi()) return;
            prekini();
            this.prekiniCekanjeProslave = prekini;
            // Potvrda već prikazane proslave ne zavisi od vidljivosti.
            if (!prikazano && (document.hidden || globalThis.window?.Animacije?.neaktivna)) {
                document.addEventListener('visibilitychange', cekaj);
                globalThis.window?.addEventListener?.('zemljopis-animacije', cekaj);
            } else this.tajmerProslave = setTimeout(proveri, 800);
        };
        const proveri = () => {
            if (!vazi()) return;
            prekini();
            if ((!prikazano && !slobodno()) || !sync.spreman || !Game.socket?.connected) return cekaj();
            const faza = prikazano ? 'prikazano' : 'rezervisi';
            const pocetak = Date.now();
            Game.socket.timeout(8000).emit('potvrdiProslavuPuta', { playerId, ciklus, zahtev, faza }, (greska, o) => {
                if (!vazi()) return;
                if (greska || o?.ponovi) return cekaj();
                if (prikazano) return;
                if (!o?.uspeh) {
                    // Nova sinhronizacija može ponovo prijaviti trofej ako je veza zamenjena.
                    this.proslava = null;
                    return;
                }
                if (!slobodno() || Date.now() - pocetak > 20000) return cekaj();
                this.prikaziDolazakNaAntarktik(() => {
                    if (!vazi() || prikazano) return;
                    prikazano = true;
                    proveri();
                }, () => {
                    if (vazi() && !prikazano) cekaj();
                }, pocetak + 25000);
            });
        };
        cekaj();
    },

    prikaziDolazakNaAntarktik: function(potvrdi, prekinuto, rok) {
        if (document.getElementById('antarktik-dolazak-overlay')) return prekinuto();
        const overlay = document.createElement('div');
        overlay.id = 'antarktik-dolazak-overlay';
        overlay.className = 'antarktik-dolazak-overlay';
        overlay.setAttribute('role', 'status');
        overlay.setAttribute('aria-live', 'assertive');
        overlay.innerHTML = `
            <div class="antarktik-ledeni-sjaj"></div>
            <img class="antarktik-realisticni-led" src="assets/antarktik-led-v2.png" alt="" decoding="async" fetchpriority="high">
            <div class="antarktik-dolazak-sadrzaj">
                <div class="antarktik-kruna" aria-hidden="true"><i class="kruna-ikona"></i></div>
                <span>ZAVRŠNA TAČKA</span>
                <strong>ANTARKTIK JE OSVOJEN!</strong>
                <p>Od Rta dobre nade do ledene krune sveta.</p>
            </div>
        `;
        document.body.appendChild(overlay);
        const ekran = document.querySelector('.screen.active');
        const fokus = document.activeElement;
        const inert = ekran?.inert;
        if (ekran) ekran.inert = true;
        window.Animacije?.zakloni(overlay, true);
        const zaustaviSneg = window.EfektiPobede?.pokreniAntarktik?.(overlay);
        let kadar, tajmer, od, ostatak = 5200, faza = 'ulaz';
        const prekini = this.prekiniDolazak = () => {
            if (this.prekiniDolazak !== prekini) return;
            this.prekiniDolazak = null;
            cancelAnimationFrame(kadar);
            clearTimeout(tajmer);
            window.removeEventListener('zemljopis-animacije', osvezi);
            zaustaviSneg?.();
            overlay.remove();
            if (ekran) ekran.inert = inert;
            if (fokus?.isConnected && ekran?.contains(fokus)) fokus.focus({preventScroll:true});
            window.Animacije?.zakloni(overlay, false);
            if (faza === 'ulaz') prekinuto();
        };
        const sledeca = () => {
            if (faza === 'izlaz') return prekini();
            overlay.classList.remove('active');
            faza = 'izlaz';
            ostatak = 500;
            od = null;
            osvezi();
        };
        function osvezi() {
            clearTimeout(tajmer);
            cancelAnimationFrame(kadar);
            if (od != null) ostatak = Math.max(0, ostatak - (performance.now() - od));
            od = null;
            if (document.hidden || window.Animacije?.neaktivna) {
                overlay.dataset.pauza = 'da';
                return;
            }
            delete overlay.dataset.pauza;
            if (faza === 'ulaz') {
                kadar = requestAnimationFrame(() => {
                    if (Date.now() >= rok) return prekini();
                    overlay.classList.add('active');
                    kadar = requestAnimationFrame(() => {
                        if (Date.now() >= rok) return prekini();
                        faza = 'prikaz';
                        window.Haptika?.igra('antarktik', ciklus);
                        potvrdi();
                        osvezi();
                    });
                });
                return;
            }
            od = performance.now();
            tajmer = setTimeout(sledeca, ostatak);
        }
        const ciklus = this.ciklus;
        window.addEventListener('zemljopis-animacije', osvezi);
        osvezi();
    },

    ucitajListu(od = 0) {
        const lista = this.aktivniTab === 'istrazivaci' ? 'sezona'
            : this.aktivniTab === 'slavni' ? this.aktivniSlavniTab : this.aktivniTab;
        const etapa = this.odrediTrenutniNivo().trenutni.id;
        const zahtev = { igra: 'put', lista, etapa, od, oznaka: this.strana?.oznaka };
        this.ucitavanje = true;
        this.strana = null;
        this.serverPodaci = { sezona: [], svaVremena: [], medalje: [], sampioni: [] };
        this.renderEkran();
        RangListe.ucitaj(this, 'zahtevListe', 'kvartalni-nivo-screen', zahtev, p => {
            this.strana = p;
            this.ucitavanje = false;
            if (!p.greska) {
                if (lista === 'sezona') this.serverPodaci.sezona[etapa] = p.redovi;
                else this.serverPodaci[lista] = p.redovi;
            }
            if (document.getElementById('kvartalni-nivo-screen')?.classList.contains('active')) this.renderEkran();
        });
    },

    kontroleRanga() {
        const p = this.strana;
        if (!p || p.greska) return '';
        const mesto = p.mesto ? '<div class="rang-moj">Tvoj plasman · #' + p.mesto + ' od ' + p.ukupno +
            (p.mojBroj ? ' · ' + Termini.broj(p.mojBroj, 'korak') : '') + '</div>' : '';
        return mesto + RangListe.navigacija(p, 'KvartalniNivoManager');
    },

    primiTopListe: function(podaci) {
        if (this.zahtevListe) return;
        this.ucitavanje = false;
        this.serverPodaci = {
            sezona: Array.isArray(podaci && podaci.sezona) ? podaci.sezona : [[], [], [], [], [], []],
            svaVremena: Array.isArray(podaci && podaci.svaVremena) ? podaci.svaVremena : [],
            medalje: Array.isArray(podaci && podaci.medalje) ? podaci.medalje : [],
            sampioni: Array.isArray(podaci && podaci.sampioni) ? podaci.sampioni : []
        };
        const ekran = document.getElementById('kvartalni-nivo-screen');
        if (this.aktivniTab !== 'sezona' && ekran && (ekran.classList.contains('active') || this.otvaranjeUToku)) {
            this.renderEkran();
        }
    },

    rezervniAvatarHTML: '<img class="profil-ikona" src="assets/profil-clay-3d.png" alt="" decoding="async">',

    napraviAvatarHTML: function(avatarId) {
        if (typeof PodesavanjaManager !== 'undefined'
            && Array.isArray(PodesavanjaManager.avatari)
            && typeof PodesavanjaManager.napraviAvatarSvg === 'function') {
            const avatar = PodesavanjaManager.avatari.find(stavka => stavka.id === avatarId);
            if (avatar) return PodesavanjaManager.napraviAvatarSvg(avatar);
        }
        return this.rezervniAvatarHTML;
    },

    odrediTrenutniNivo: function(pojmovi = this.koraciMape) {
        let trenutni = this.nivoi[0];
        let sledeci = this.nivoi[1];
        let nivoIndex = 1;

        for (let i = 0; i < this.nivoi.length; i++) {
            if (pojmovi >= this.nivoi[i].min && pojmovi <= (this.nivoi[i].max || Infinity)) {
                trenutni = this.nivoi[i];
                sledeci = this.nivoi[i + 1] || null;
                nivoIndex = i + 1;
                break;
            }
        }
        return { trenutni, sledeci, nivoIndex };
    },

    azurirajBedzUMeniju: function() {
        if (typeof Kolekcije !== 'undefined') Kolekcije.osvezi();
        const info = this.odrediTrenutniNivo(this.statistika.sezonskiPojmovi);
        const span = document.querySelector('.rank-btn span');
        const btn = document.querySelector('.rank-btn');
        if (span) span.innerText = info.nivoIndex;
        if (btn) {
            btn.style.borderColor = info.trenutni.boja;
            btn.style.color = info.trenutni.boja;
            btn.style.boxShadow = `0 0 20px ${info.trenutni.boja}40`;
            const label = btn.querySelector('.rank-label');
            if (label) {
                label.style.background = info.trenutni.boja;
                label.style.color = (info.nivoIndex === 1 || info.nivoIndex === 5) ? '#fff' : '#000';
            }
        }
    },

    otvoriEkran: function() {
        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;
        this.pregledArhive = null;
        this.aktivniTab = 'sezona';
        const info = this.odrediTrenutniNivo();
        this.aktivniNivoTab = info.trenutni.id; 

        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }
        
        // Biblioteku i liste učitavamo tokom uvoda. Mapi je potreban vidljiv kontejner.
        this.ucitajMapLibre();
        this.ucitajGranice();
        if (typeof Game !== 'undefined' && Game.socket) {
            this.zahtevListe = null;
            Game.socket.emit('put:osveziProfil');
        }

        this.prikaziIntro(() => {
            UIManager.prikaziEkran('kvartalni-nivo-screen');
            this.renderEkran();
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('kvartalni-nivo-intro-overlay');
        window.Animacije.soba(this, overlay, '--kvartalni-nivo-intro-ms', callback);
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('kvartalni-nivo-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('kvartalni-nivo-entering');
        void ekran.offsetWidth;
        ekran.classList.add('kvartalni-nivo-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('kvartalni-nivo-entering'), 720);
    },

    promeniTab: function(tab) {
        this.pregledArhive = null;
        this.aktivniTab = tab;
        this.zahtevListe = null;
        if (tab === 'sezona') this.renderEkran();
        else this.ucitajListu();
    },
    promeniNivoTab: function(nivoId) {
        this.aktivniNivoTab = nivoId;
        this.renderEkran();
    },
    promeniSlavniTab: function(tab) {
        this.aktivniSlavniTab = tab;
        this.ucitajListu();
    },

    procenatEtape: function(nivo, pojmovi = this.koraciMape) {
        const krajEtape = nivo.cilj || nivo.max;
        if (krajEtape === Infinity) return 100;
        const raspon = krajEtape - nivo.min;
        if (raspon <= 0) return 100;
        return Math.max(0, Math.min(100, ((pojmovi - nivo.min) / raspon) * 100));
    },

    renderMapaPutaHTML: function(info) {
        const nivo = info.trenutni;
        const procenat = this.procenatEtape(nivo);
        const antarktikDostignut = nivo.ime === 'Afrika' && this.koraciMape >= (nivo.cilj || Infinity);
        const sledecaEtapa = antarktikDostignut
            ? 'Kruna Antarktika je osvojena'
            : nivo.cilj
            ? 'Sledeće odredište: Antarktik'
            : info.sledeci
            ? `Sledeća etapa: ${info.sledeci.ime}`
            : 'Put oko sveta je završen!';
        const doCilja = antarktikDostignut
            ? 'Koraci se sada skupljaju na završnoj tački'
            : nivo.cilj
            ? `Do Antarktika: ${nivo.cilj - this.koraciMape}`
            : nivo.max === Infinity
            ? 'Završna etapa'
            : `Broj preostalih koraka: ${info.sledeci.min - this.koraciMape}`;

        return `
            <section class="put-oko-sveta-route-card" data-pojmovi="${this.koraciMape}" style="--put-boja: ${nivo.boja}; --put-napredak: ${procenat};">
                <div class="put-oko-sveta-route-heading">
                    <div>
                        <span>${this.pregledArhive ? 'PREĐENE ETAPE' : 'AKTUELNA ETAPA'}</span>
                        ${this.pregledArhive ? `<select class="put-etape" aria-label="Etapa za pregled"
                            onchange="KvartalniNivoManager.etapaArhive = Number(this.value); KvartalniNivoManager.renderEkran()">
                            ${this.nivoi.filter(n => n.min <= this.rezultatArhive(this.pregledArhive))
                                .map(n => `<option value="${n.id}" ${n.id === nivo.id ? 'selected' : ''}>${n.ime}</option>`).join('')}
                        </select>` : `<h3>${nivo.ime}</h3>`}
                    </div>
                    <button type="button" class="putnik-ponovi" data-zadrzi-izvorno-pismo="true" ${procenat ? '' : 'disabled'}>
                        <img src="assets/igraj-ponovo-clay-3d.png" alt=""><bdi></bdi>
                    </button>
                    <b>${Math.round(procenat)}%</b>
                </div>
                <div id="put-oko-sveta-viewport" class="put-oko-sveta-viewport" aria-label="Interaktivna mapa sveta. Uvećaj ili pomeraj prstima.">
                    <div id="put-oko-sveta-vektorska-mapa" class="put-oko-sveta-vektorska-mapa" role="img" aria-label="Vektorska mapa sveta: ${nivo.ime}"></div>
                    <button type="button" class="put-prosiri" aria-label="Otvori mapu preko celog ekrana" aria-haspopup="dialog" disabled>
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>
                            <path d="M5 5l14 14M19 5 5 19"/>
                        </svg>
                    </button>
                    <div class="put-zum" role="group" aria-label="Uvećanje mape">
                        <button type="button" aria-label="Uvećaj mapu">+</button>
                        <button type="button" aria-label="Umanji mapu">−</button>
                    </div>
                </div>
                <div class="put-prijatelji bez-prijatelja" role="group" aria-label="Prijatelji na putu">
                    <button type="button">Moj put</button>
                    <div class="put-prijatelji-lista"></div>
                </div>
                <div class="put-oko-sveta-route-footer">
                    <span>${this.pregledArhive ? 'Arhiva · ' + this.pregledArhive : doCilja}</span>
                    <b>${this.pregledArhive ? (antarktikDostignut ? 'Osvojen Antarktik' : procenat >= 100 ? 'Etapa završena' : 'Etapa nije završena') : sledecaEtapa}</b>
                </div>
            </section>
        `;
    },

    nazivStanice: function(tacka) {
        return typeof PodesavanjaManager === 'undefined' ? tacka[2] : PodesavanjaManager.formatirajTekst(tacka[2]);
    },

    // Ista kilometraža određuje i rang-listu i kraj zelene putanje na karti.
    putNaEtapi: function(pojmovi, nivo) {
        const tacke = nivo.gradovi.map(([x, y]) => [x, y]);
        const km = [0];
        for (let i = 1; i < tacke.length; i++) {
            km.push(km[i-1] + this.rastojanjeIzmedjuTacakaKm(tacke[i-1], tacke[i]));
        }
        const kilometri = km[km.length - 1] * (this.procenatEtape(nivo, pojmovi) / 100);
        const sledeca = km.findIndex(d => d > kilometri);
        const put = sledeca < 0 ? tacke : tacke.slice(0, sledeca);
        if (sledeca > 0 && kilometri > km[sledeca - 1]) {
            const a = tacke[sledeca - 1], b = tacke[sledeca];
            const t = (kilometri - km[sledeca - 1]) / (km[sledeca] - km[sledeca - 1]);
            // MapLibre spaja stanice pravim linijama u Merkatorovoj projekciji.
            const y = lat => Math.asinh(Math.tan(lat * Math.PI / 180));
            const lat = Math.atan(Math.sinh(y(a[1]) + t * (y(b[1]) - y(a[1])))) * 180 / Math.PI;
            put.push([a[0] + t * (b[0] - a[0]), lat]);
        }
        return { tacke, put, sledeca, kilometri };
    },

    polozajIgracaNaEtapi: function(pojmovi, nivo) {
        const { kilometri, sledeca } = this.putNaEtapi(pojmovi, nivo);
        const lokacija = sledeca < 0 ? this.nazivStanice(nivo.gradovi.at(-1))
            : kilometri === 0 ? this.nazivStanice(nivo.gradovi[0]) : `ka ${this.nazivStanice(nivo.gradovi[sledeca])}`;
        return { kilometri, lokacija };
    },

    formatirajKilometre: function(kilometri) {
        return new Intl.NumberFormat('sr-RS').format(Math.round(kilometri));
    },

    dodajNaziveStajalista: function(mapa, nivo, tacke, cilj, portreti) {
        const okvir = mapa.getContainer();
        const oznake = nivo.gradovi.map(grad => {
            const element = document.createElement('span');
            element.className = 'put-oko-sveta-oznaka-grada';
            element.textContent = this.nazivStanice(grad);
            okvir.appendChild(element);
            return element;
        });
        const mestaOznaka = [];
        // Biramo slobodnu stranu tačke i čuvamo prostor za putnika kad stane.
        const osvezi = () => {
            const w = okvir.clientWidth, h = okvir.clientHeight;
            const centri = tacke.map(t => mapa.project(t));
            const zauzeto = centri.map(p => [p.x - 6, p.y - 6, p.x + 6, p.y + 6]);
            zauzeto.push(...portreti);
            const p = mapa.project(cilj), v = Putnici.visinaNaMapi(w);
            zauzeto.push([p.x - .24*v, p.y - v, p.x + .24*v, p.y + 1]);
            const mere = oznake.map(el => [el.offsetWidth, el.offsetHeight]);
            oznake.forEach((el, i) => {
                const {x, y} = centri[i];
                const [a, b] = mere[i];
                const smer = x < w / 2 ? -1 : 1;
                const mesta = [[smer,0],[-smer,0],[0,1],[0,-1],[smer,1],[-smer,-1],[smer,-1],[-smer,1]];
                const mesto = mesta.map(([dx,dy]) => {
                    const levo = Math.round(x + dx * (a / 2 + Math.ceil(.24*v) + 2) - a / 2);
                    const vrh = Math.round(y + dy * (b / 2 + 8) - b / 2);
                    return [levo, vrh, levo+a, vrh+b];
                }).find(([l,t,r,d]) => l >= 2 && t >= 2 && r < w-2 && d < h-2
                    && !zauzeto.some(([x1,y1,x2,y2]) => l < x2+1 && r > x1-1 && t < y2+1 && d > y1-1));
                mestaOznaka[i] = mesto;
                el.style.visibility = mesto ? 'visible' : 'hidden';
                if (mesto) {
                    zauzeto.push(mesto);
                    el.style.transform = `translate(${mesto[0]}px, ${mesto[1]}px)`;
                }
            });
        };
        osvezi();
        mapa.on('move', osvezi);
        mapa.on('resize', osvezi);
        // Dok putnik prolazi, sklanjamo samo oznaku ispod njega, bez merenja DOM-a po kadru.
        return (x, y, v) => oznake.forEach((el, i) => {
            const m = mestaOznaka[i];
            if (!m) return;
            const preklop = x + .24*v > m[0] && x - .24*v < m[2] && y > m[1] && y - v < m[3];
            const opacity = preklop ? '0' : '';
            if (el.style.opacity !== opacity) el.style.opacity = opacity;
        });
    },

    rastojanjeIzmedjuTacakaKm: function(prva, druga) {
        return Ekspedicije.rastojanje(prva, druga);
    },

    otpustiGranice() {
        this.generacijaMape = (this.generacijaMape || 0) + 1;
        this.kontrolaGranica?.abort();
        clearTimeout(this.rokGranica);
        clearTimeout(this.otpustanjeGranica);
        this.kontrolaGranica = this.graniceUToku = null;
        this.rokGranica = this.otpustanjeGranica = null;
    },

    ucitajGranice: function() {
        if (this.graniceUToku) return this.graniceUToku;
        const kontrola = this.kontrolaGranica = new AbortController();
        const rok = this.rokGranica = setTimeout(() => kontrola.abort(), 12000);
        const posao = fetch('assets/world-boundaries.geojson?rev=e8a5976aff467017', {
            signal: kontrola.signal
        }).then(res => {
            if (!res.ok) throw new Error('Granice nisu dostupne');
            return res.json();
        }).then(podaci => {
            if (podaci?.type !== 'FeatureCollection' || !Array.isArray(podaci.features) || !podaci.features.length) return null;
            return podaci;
        }).catch(() => null).then(podaci => {
            clearTimeout(rok);
            if (this.graniceUToku !== posao) return null;
            this.kontrolaGranica = this.rokGranica = null;
            const otpusti = () => {
                if (this.graniceUToku === posao) {
                    this.graniceUToku = this.otpustanjeGranica = null;
                }
            };
            // Kratko zadrži rezultat tokom uvoda i ponovnog prikaza.
            if (podaci) this.otpustanjeGranica = setTimeout(otpusti, 5000);
            else otpusti();
            return podaci;
        });
        this.graniceUToku = posao;
        return posao;
    },

    ucitajMapLibre: function() {
        if (this.ucitavanjeMapLibre) return this.ucitavanjeMapLibre;

        const ucitaj = element => new Promise(resolve => {
            const zavrsi = uspeh => {
                clearTimeout(rok);
                element.onload = element.onerror = null;
                if (!uspeh) element.remove();
                resolve(uspeh);
            };
            const rok = setTimeout(() => zavrsi(false), 12000);
            element.onload = () => zavrsi(true);
            element.onerror = () => zavrsi(false);
            // Pravila igre za mapu treba da ostanu posle stilova biblioteke.
            document.head.insertBefore(element, document.querySelector('link[href^="style.css"]'));
        });
        const stil = document.createElement('link');
        stil.rel = 'stylesheet';
        stil.href = 'vendor/maplibre-gl.css?rev=a804a33558604c24';
        const skripta = document.createElement('script');
        skripta.src = 'vendor/maplibre-gl.js?rev=a804a33558604c24';
        this.ucitavanjeMapLibre = Promise.all([
            document.querySelector('link[href="vendor/maplibre-gl.css?rev=a804a33558604c24"]')?.sheet || ucitaj(stil),
            window.maplibregl || ucitaj(skripta)
        ]).then(([stilSpreman, skriptaSpremna]) => {
            const spremno = Boolean(stilSpreman && skriptaSpremna && window.maplibregl);
            if (!spremno) this.ucitavanjeMapLibre = null;
            return spremno;
        });
        return this.ucitavanjeMapLibre;
    },

    prikaziPrijateljeNaPutu: function(mapa, prikaziEtapu, ponovi, portreti, mojCilj) {
        const socket = typeof Game !== 'undefined' && Game.socket;
        const okvir = mapa.getContainer().parentElement;
        const panel = okvir.parentElement.querySelector('.put-prijatelji');
        const moje = panel.querySelector('button');
        if (!socket) {
            ponovi.addEventListener('click', prikaziEtapu);
            moje.onclick = prikaziEtapu;
            return;
        }
        const traka = panel.querySelector('.put-prijatelji-lista');
        const sloj = document.createElement('div');
        sloj.className = 'put-prijatelji-mapa';
        okvir.appendChild(sloj);
        let putnici = [], izabran = null, zahtev = 0;

        // Bliske putnike grupišemo u pikselima, tako da se razdvoje pri zumiranju.
        const rasporedi = () => {
            portreti.length = 0;
            const visina = Putnici.visinaNaMapi(okvir.clientWidth);
            const ja = mapa.project(mojCilj);
            sloj.style.setProperty('--visina-putnika', visina + 'px');
            const grupe = [];
            for (const p of putnici) {
                const { x, y } = mapa.project(p.cilj);
                p.pin.hidden = true;
                if (x < 0 || x > okvir.clientWidth || y < 0 || y > okvir.clientHeight) continue;
                let grupa = grupe.find(g => Math.abs(g.x - x) < 40 && Math.abs(g.y - y) < 42);
                if (!grupa) {
                    grupa = { x, y, clanovi: [] };
                    grupe.push(grupa);
                }
                grupa.clanovi.push(p);
            }
            for (const { clanovi } of grupe) {
                const p = clanovi.includes(izabran) ? izabran : clanovi[0];
                const { x, y } = mapa.project(p.cilj);
                // Kada delimo tačku, prijatelj staje odmah pored mog putnika.
                const razmak = visina * .62;
                const blizu = Math.abs(x - ja.x) < razmak && Math.abs(y - ja.y) < visina * .8;
                const strana = ja.x < razmak + 20 ? 1 : ja.x > okvir.clientWidth - razmak - 20 ? -1 : x < ja.x ? -1 : 1;
                const cx = blizu ? ja.x + strana * razmak : x;
                portreti.push([cx - 18, y - visina, cx + (clanovi.length > 1 ? 28 : 18), y + 2]);
                p.pin.hidden = false;
                if (p === izabran) {
                    p.sirinaImena ||= p.pin.querySelector('bdi').offsetWidth;
                    const pola = p.sirinaImena / 2;
                    portreti.push([cx - pola, y - visina - 22, cx + pola, y - visina + 2]);
                }
                p.pin.style.transform = `translate3d(${cx}px,${y}px,0) translate(-50%, -95.5%)`;
                p.pin.dataset.broj = clanovi.length > 1 ? '+' + (clanovi.length - 1) : '';
                p.pin.onclick = () => izaberi(clanovi[(clanovi.indexOf(izabran) + 1) % clanovi.length]);
            }
        };
        const izaberi = p => {
            izabran = p;
            for (const putnik of putnici) {
                putnik.pin.classList.toggle('izabran', putnik === p);
                putnik.dugme.setAttribute('aria-pressed', String(putnik === p));
            }
            rasporedi();
            if (!p) {
                traka.scrollLeft = 0;
                return prikaziEtapu();
            }
            traka.scrollLeft = p.dugme.offsetLeft - (traka.clientWidth - p.dugme.offsetWidth) / 2;
            mapa.easeTo({ center: p.cilj, zoom: Math.max(3, mapa.getZoom()), duration: 450 });
        };
        const popuni = lista => {
            const prethodni = izabran?.playerId;
            traka.replaceChildren();
            sloj.replaceChildren();
            panel.classList.toggle('bez-prijatelja', !lista.length);
            putnici = lista.map(({ playerId, ime, avatar, pojmovi, pozicija }) => {
                const nivo = this.odrediTrenutniNivo(pojmovi).trenutni;
                const cilj = this.putNaEtapi(pojmovi, nivo).put.at(-1);
                const pin = document.createElement('button');
                pin.type = 'button';
                pin.className = 'put-prijatelj-pin';
                pin.dataset.zadrziIzvornoPismo = 'true';
                pin.setAttribute('aria-label', ime);
                const oznaka = document.createElement('bdi');
                oznaka.dataset.zadrziIzvornoPismo = 'true';
                oznaka.textContent = ime;
                pin.appendChild(oznaka);
                const dugme = document.createElement('button');
                dugme.type = 'button';
                dugme.innerHTML = this.napraviAvatarHTML(avatar);
                dugme.className = 'put-prijatelj-izbor';
                const imeIgraca = document.createElement('bdi');
                imeIgraca.dataset.zadrziIzvornoPismo = 'true';
                imeIgraca.textContent = ime;
                const opis = document.createElement('small');
                opis.textContent = (pozicija ? pozicija + '. mesto · ' : '') + nivo.ime + ' · ' + pojmovi;
                dugme.append(imeIgraca, opis);
                const putnik = { playerId, cilj, pin, dugme };
                dugme.onclick = () => izaberi(putnik);
                traka.appendChild(dugme);
                sloj.appendChild(pin);
                Putnici.prijatelj(pin, PodesavanjaManager.avatari.some(a => a.id === avatar) ? avatar : 'atlas');
                return putnik;
            });
            mapa.resize();
            izaberi(putnici.find(p => p.playerId === prethodni) || null);
        };
        const osvezi = () => {
            const redni = ++zahtev;
            if (!socket.connected) return popuni([]);
            socket.timeout(8000).emit('traziPrijateljeNaPutu', this.pregledArhive, (greska, lista) => {
                if (redni !== zahtev || mapa !== this.mapLibreInstanca) return;
                popuni(!greska && Array.isArray(lista) ? lista : []);
            });
        };
        const vrati = () => izaberi(null);
        moje.onclick = vrati;
        ponovi.addEventListener('click', vrati);
        mapa.on('move', rasporedi);
        socket.on('sinhronizacijaPrijatelja', osvezi);
        socket.on('disconnect', osvezi);
        mapa.once('remove', () => {
            zahtev++;
            socket.off('sinhronizacijaPrijatelja', osvezi);
            socket.off('disconnect', osvezi);
            ponovi.removeEventListener('click', vrati);
            sloj.remove();
        });
        osvezi();
    },

    pripremiCeoEkran: function(mapa) {
        const karta = mapa.getContainer().closest('.put-oko-sveta-route-card');
        const dugme = karta.querySelector('.put-prosiri');
        const [plus, minus] = karta.querySelectorAll('.put-zum button');
        const panel = karta.querySelector('.put-prijatelji');
        const dijalog = document.createElement('dialog');
        dijalog.className = 'put-ceo-ekran';
        dijalog.setAttribute('aria-label', 'Put oko sveta');
        karta.after(dijalog);
        const stanjeZuma = () => {
            plus.disabled = mapa.getZoom() >= mapa.getMaxZoom();
            minus.disabled = mapa.getZoom() <= mapa.getMinZoom();
        };
        plus.onclick = () => mapa.zoomIn({ duration: 240 });
        minus.onclick = () => mapa.zoomOut({ duration: 240 });
        mapa.on('zoom', stanjeZuma);
        stanjeZuma();
        const postavi = otvoren => {
            if (otvoren) {
                dijalog.appendChild(karta);
                dijalog.showModal();
            } else {
                dijalog.close();
                dijalog.before(karta);
            }
            dugme.setAttribute('aria-label', otvoren ? 'Zatvori prikaz preko celog ekrana' : 'Otvori mapu preko celog ekrana');
            dugme.focus({ preventScroll: true });
            mapa.resize();
            const izbor = panel.querySelector('[aria-pressed="true"]');
            if (izbor) izbor.parentElement.scrollLeft = izbor.offsetLeft - (izbor.parentElement.clientWidth - izbor.offsetWidth) / 2;
        };
        dugme.disabled = false;
        dugme.onclick = () => postavi(!dijalog.open);
        dijalog.oncancel = e => {
            e.preventDefault();
            postavi(false);
        };
        mapa.once('remove', () => {
            if (dijalog.open) dijalog.close();
            dijalog.remove();
        });
    },

    pripremiVektorskuMapu: async function(info, kontejner) {
        const aktivna = () => kontejner?.isConnected && kontejner.closest('.screen.active') && kontejner.clientWidth;
        if (!aktivna() || this.mapLibreInstanca?.getContainer() === kontejner || kontejner.dataset.ucitavanje) return;
        const generacija = this.generacijaMape;
        kontejner.dataset.ucitavanje = '1';
        const poruka = () => {
            if (!aktivna() || kontejner.querySelector('.put-greska')) return;
            const dugme = document.createElement('button');
            dugme.type = 'button';
            dugme.className = 'put-greska';
            dugme.textContent = document.body.dataset.pismo === 'cirilica'
                ? 'Мапа није доступна. Покушај поново.' : 'Mapa nije dostupna. Pokušaj ponovo.';
            dugme.onclick = () => this.renderEkran();
            kontejner.removeAttribute('role');
            kontejner.append(dugme);
        };
        const zahtev = this.ucitajGranice();
        const [spremno, kopno] = await Promise.all([this.ucitajMapLibre(), zahtev]);
        delete kontejner.dataset.ucitavanje;
        if (generacija !== this.generacijaMape || !aktivna()) return;
        if (!spremno || !kopno) return poruka();
        this.mapLibreInstanca?.remove();
        this.mapLibreInstanca = null;
        const nivo = info.trenutni;
        const ruta = {
            id: JSON.stringify([this.pregledArhive || this.ciklus, !!this.pregledArhive, nivo.id]),
            koraci: this.koraciMape
        };
        const { tacke, put, sledeca } = this.putNaEtapi(ruta.koraci, nivo);
        const granice = tacke.reduce((b, t) => b.extend(t), new maplibregl.LngLatBounds());
        const margine = () => ({
            top: Math.min(78, kontejner.clientHeight * .35),
            bottom: kontejner.closest('.put-ceo-ekran') ? 104 : Math.min(50, kontejner.clientHeight * .22),
            left: Math.min(64, kontejner.clientWidth * .13),
            right: Math.min(64, kontejner.clientWidth * .13)
        });
        const opcijeMape = {
            container: kontejner,
            style: {
                version: 8,
                sources: {},
                layers: [{ id: 'okean', type: 'background', paint: { 'background-color': '#042465' } }]
            },
            bounds: granice,
            fitBoundsOptions: { padding: margine() },
            minZoom: 0,
            maxZoom: 6,
            attributionControl: false,
            renderWorldCopies: false,
            pitchWithRotate: false,
            dragRotate: false
        };
        let mapa;
        try { mapa = new maplibregl.Map(opcijeMape); }
        catch { return poruka(); }
        mapa.on('error', e => {
            if (this.mapLibreInstanca === mapa && (!e.sourceId || e.sourceId === 'granice-sveta')) poruka();
        });
        mapa.touchZoomRotate.disableRotation();
        this.mapLibreInstanca = mapa;
        const ponovi = kontejner.closest('.put-oko-sveta-route-card').querySelector('.putnik-ponovi');
        const prikaziEtapu = () => {
            if (kontejner.clientWidth && kontejner.clientHeight) {
                mapa.fitBounds(granice, { padding: margine(), duration: 0 });
            }
        };
        mapa.once('load', () => {
            if (this.mapLibreInstanca !== mapa) return;
            const portreti = [];
            this.prikaziPrijateljeNaPutu(mapa, prikaziEtapu, ponovi, portreti, put.at(-1));
            this.pripremiCeoEkran(mapa);
            mapa.addSource('granice-sveta', { type: 'geojson', data: kopno });
            mapa.addLayer({
                id: 'kopno-sveta', type: 'fill', source: 'granice-sveta',
                paint: { 'fill-color': '#4f9ed1', 'fill-opacity': 0.96 }
            });
            mapa.addLayer({
                id: 'granice-drzava', type: 'line', source: 'granice-sveta',
                paint: { 'line-color': 'rgba(194, 230, 250, 0.78)', 'line-width': 0.85 }
            });
            const linija = (id, coordinates, boja) => {
                if (coordinates.length < 2) return;
                mapa.addSource(id, { type: 'geojson', data: {
                    type:'Feature', properties:{}, geometry:{ type:'LineString', coordinates }
                }});
                mapa.addLayer({
                    id, type: 'line', source: id,
                    layout: { 'line-cap': 'round', 'line-join': 'round' },
                    paint: { 'line-color': boja, 'line-width': 3.2, 'line-dasharray': [.25,1.35] }
                });
            };
            linija('ruta', tacke, '#cee7fd');
            linija('predjeno', put, '#45e6ab');
            const stanice = tacke.map((coordinates, i) => ({
                type: 'Feature',
                properties: { stanje: i === sledeca ? 'aktuelan' : sledeca < 0 || i < sledeca ? 'zavrsen' : 'buduci' },
                geometry: { type:'Point', coordinates }
            }));
            mapa.addSource('stanice', {type:'geojson', data:{type:'FeatureCollection', features:stanice}});
            mapa.addLayer({
                id:'stanice', type:'circle', source:'stanice',
                paint: {
                    'circle-radius':['match',['get','stanje'],'aktuelan',5.5,4],
                    'circle-color':['match',['get','stanje'],'aktuelan','#ffbe41','zavrsen','#18c998','#173a63'],
                    'circle-stroke-width':1.5, 'circle-stroke-color':'#e1f6ff'
                }
            });
            // Prvi korak tek kada su kopno, putanja i sve stanice nacrtani.
            mapa.once('idle', () => {
                if (this.mapLibreInstanca !== mapa) return;
                const osveziOznake = this.dodajNaziveStajalista(mapa, nivo, tacke, put.at(-1), portreti);
                const id = this.statistika.dnevnikPuta?.[this.pregledArhive]?.avatar ||
                    (typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.getAvatarId() : 'atlas');
                Putnici.naMapi(mapa, put, id, ponovi, osveziOznake, ruta);
            });
        });
    },

    renderEkran: function() {
        if (this.aktivniTab !== 'sezona' && this.aktivniTab !== 'istrazivaci') this.otpustiGranice();
        const sadrzaj = document.getElementById('kvartalni-nivo-sadrzaj');
        if (this.mapLibreInstanca) {
            this.mapLibreInstanca.remove();
            this.mapLibreInstanca = null;
        }
        
        let html = `
            <div class="kvartal-main-tabs" role="group" aria-label="Put oko sveta">
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniTab === 'sezona' || this.aktivniTab === 'istrazivaci' ? 'active' : ''}" aria-pressed="${this.aktivniTab === 'sezona' || this.aktivniTab === 'istrazivaci'}" onclick="KvartalniNivoManager.promeniTab('sezona')">
                    <clay-compass data-model="travel" aria-hidden="true"></clay-compass>Moj put
                </button>
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniTab === 'svaVremena' ? 'active' : ''}" aria-pressed="${this.aktivniTab === 'svaVremena'}" onclick="KvartalniNivoManager.promeniTab('svaVremena')">
                    <img src="assets/put-rekordi-clay-3d.png" alt="" decoding="async">Rekordi
                </button>
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniTab === 'slavni' ? 'active' : ''}" aria-pressed="${this.aktivniTab === 'slavni'}" onclick="KvartalniNivoManager.promeniTab('slavni')">
                    <img src="assets/medalja-zlatna-clay-3d.png" alt="" decoding="async">Dvorana slavnih
                </button>
            </div>
        `;

        if (this.aktivniTab === 'sezona') html += this.renderSezonaHTML();
        else if (this.strana?.greska) html += '<div class="kvartal-empty-state" role="status">Lista nije dostupna. <button class="menu-btn" onclick="KvartalniNivoManager.ucitajListu()">Pokušaj ponovo</button></div>';
        else if (this.aktivniTab === 'istrazivaci') html += this.renderIstraživaceHTML();
        else if (this.aktivniTab === 'svaVremena') html += this.renderSvaVremenaHTML();
        else if (this.aktivniTab === 'slavni') html += this.renderSlavniHTML();

        sadrzaj.className = `kvartalni-nivo-lista kvartalni-nivo-${this.aktivniTab}`;
        sadrzaj.innerHTML = html;
        const ponovi = sadrzaj.querySelector('.putnik-ponovi');
        if (ponovi) {
            const profil = typeof PodesavanjaManager === 'undefined' ? null : PodesavanjaManager;
            const ime = this.statistika.dnevnikPuta?.[this.pregledArhive]?.ime ||
                String(profil?.postavke?.nadimak || '').trim() || profil?.formatirajTekst('Gost') || 'Gost';
            ponovi.querySelector('bdi').textContent = ime;
            ponovi.title = ime;
            const opis = 'Ponovi put od početka etape';
            ponovi.setAttribute('aria-label', (profil?.formatirajTekst(opis) || opis) + ': ' + ime);
        }
        const mapa = sadrzaj.querySelector('#put-oko-sveta-vektorska-mapa');
        sadrzaj.scrollTop = 0;
        const ekran = document.getElementById('kvartalni-nivo-screen');
        if (ekran) ekran.scrollTop = 0;
        document.body.scrollTop = 0;
        document.documentElement.scrollTop = 0;
        requestAnimationFrame(() => {
            if (mapa?.closest('.screen.active')) this.pripremiVektorskuMapu(this.odrediTrenutniNivo(), mapa);
            sadrzaj.scrollTop = 0;
            if (ekran) ekran.scrollTop = 0;
            document.body.scrollTop = 0;
            document.documentElement.scrollTop = 0;
            window.scrollTo(0, 0);
        });
    },

    otvoriArhivu() {
        const prozor = document.getElementById('put-arhiva');
        this.postaviNaslovArhive('Putnički dnevnik');
        const lista = prozor.querySelector('section');
        const ids = Ekspedicije.arhiva(this.ciklus);
        lista.classList.remove("put-uspomene");
        lista.replaceChildren();
        for (const id of [this.ciklus, ...ids]) {
            const aktivna = id === this.ciklus;
            const koraci = aktivna ? this.statistika.sezonskiPojmovi : this.rezultatArhive(id);
            const dugme = document.createElement('button');
            const plasman = this.statistika.dnevnikPuta?.[id]?.pozicija;
            dugme.textContent = PodesavanjaManager.formatirajTekst(
                (aktivna ? 'Aktivna · ' : koraci >= Ekspedicije.cilj ? 'Završena · ' : 'Arhiva · ') + id + ' · ' + Ekspedicije.ruta(id).naziv +
                '\n' + Termini.broj(koraci, 'korak') + (plasman ? ' · ' + plasman + '. mesto' : ''));
            dugme.onclick = () => {
                this.pregledArhive = aktivna ? null : id;
                this.etapaArhive = null;
                prozor.close();
                this.renderEkran();
            };
            lista.appendChild(dugme);
        }
        prozor.querySelector('p').textContent = PodesavanjaManager.formatirajTekst(ids.length
            ? 'Samo aktivna ekspedicija donosi korake. U arhivi možeš da pogledaš ranije rezultate i mape.'
            : 'Ovo je prva ekspedicija. Po završetku kvartala ovde će ostati tvoja mapa, kartice i plasman.');
        prozor.showModal();
    },

    postaviNaslovArhive(naslov) {
        document.getElementById('put-arhiva-naslov').textContent = PodesavanjaManager.formatirajTekst(naslov);
    },

    otvoriZapis() {
        const id = this.pregledArhive;
        if (!id) return;
        const zapis = this.statistika.dnevnikPuta?.[id];
        const prozor = document.getElementById('put-arhiva');
        this.postaviNaslovArhive(Ekspedicije.ruta(id).naziv + ' · ' + id);
        const ukupno = this.rezultatArhive(id);
        const tekst = [Termini.broj(ukupno, 'korak'), 'Cilj ' + Ekspedicije.cilj];
        if (zapis?.pozicija) tekst.push(zapis.pozicija + '. mesto');
        if (ukupno >= Ekspedicije.cilj) tekst.push('Osvojen Antarktik');
        tekst.push(zapis?.kartice?.length ? 'Nove kartice (' + zapis.kartice.length + ')' :
            zapis ? 'Bez novih kartica' : 'Nema sačuvanog zapisa o karticama.');
        prozor.querySelector('p').textContent = PodesavanjaManager.formatirajTekst(tekst.join(' · '));
        const lista = prozor.querySelector('section');
        lista.classList.add('put-uspomene');
        lista.replaceChildren();
        for (const kljuc of zapis?.kartice || []) {
            const kartica = Kolekcije.podaciKartice(kljuc);
            if (!kartica) continue;
            const blok = document.createElement('div');
            const slika = new Image();
            slika.src = kartica.slika;
            slika.alt = '';
            blok.append(slika, PodesavanjaManager.formatirajTekst(kartica.ime));
            lista.append(blok);
        }
        prozor.showModal();
    },

    renderSezonaHTML: function() {
        const info = this.odrediTrenutniNivo();
        const id = this.pregledArhive || this.ciklus;
        const ukupno = this.pregledArhive ? this.rezultatArhive(id) : this.statistika.sezonskiPojmovi;
        let html = `
            <div class="put-pregled">
            <button type="button" class="put-izbor" onclick="KvartalniNivoManager.otvoriArhivu()">
                <img src="assets/kolekcije/album.png" alt="">
                <span>${id} · ${Ekspedicije.ruta(id).naziv}</span><b>Arhiva ›</b>
            </button>
            <section class="kvartal-summary-card" style="--kvartal-nivo-boja: ${info.trenutni.boja};">
                <div class="kvartal-summary-copy">
                    <span class="kvartal-eyebrow">${!this.pregledArhive ? 'Aktivna ekspedicija' : ukupno >= Ekspedicije.cilj ? 'Završena ekspedicija' : 'Arhivirana mapa'}</span>
                    <strong class="kvartal-current-level">${info.trenutni.ime}</strong>
                    <span class="kvartal-route-copy">Etapa ${info.nivoIndex} od ${this.nivoi.length} na putu oko sveta</span>
                </div>
                <div class="kvartal-summary-score">
                    <strong>${ukupno}</strong>
                    <span><i class="potvrdi-ikona" aria-hidden="true"></i> ${Termini.oblik(ukupno, 'korak')}</span>
                </div>
            </section>
            </div>
        `;

        html += this.renderMapaPutaHTML(info);

        if (this.pregledArhive) {
            return html + `<div class="put-izbor-akcije">
                <button onclick="KvartalniNivoManager.promeniTab('sezona')">Aktivna mapa</button>
                <button onclick="KvartalniNivoManager.otvoriZapis()">Rezultat i kartice
                </button></div>`;
        }
        const izabraniNivo = info.trenutni;
        html += `
            <button type="button" class="menu-btn kvartal-explorers-button napred-ikona" onclick="KvartalniNivoManager.otvoriIstraživace()">
                <span class="kvartal-explorers-button-copy">
                    <img src="assets/istrazivaci-clay-3d.png" width="192" height="124" alt="" decoding="async">
                    <span>
                        <b>Istraživači: <span>${izabraniNivo.ime}</span></b>
                        <small>Rang-lista po pređenom putu</small>
                    </span>
                </span>
            </button>
        `;

        return html;
    },

    otvoriIstraživace: function() {
        this.aktivniTab = 'istrazivaci';
        this.ucitajListu();
    },

    renderIstraživaceHTML: function() {
        const info = this.odrediTrenutniNivo();
        const nivo = info.trenutni;
        const listaIgraca = this.serverPodaci.sezona[nivo.id] || [];
        let html = `
            <section class="kvartal-explorer-list-card" style="--kvartal-nivo-boja: ${nivo.boja};">
                <header class="kvartal-explorer-list-heading">
                    <div>
                        <span>RANG-LISTA RUTE</span>
                        <h3>Istraživači: ${nivo.ime}</h3>
                        <p>Plasman od prvog koraka, po ukupnom broju koraka.</p>
                    </div>
                    <button type="button" class="menu-btn kvartal-explorer-back nazad-ikona" onclick="KvartalniNivoManager.promeniTab('sezona')">
                        Nazad
                    </button>
                </header>
        `;

        html += `<div class="kvartal-explorer-list-scroll">${this.kontroleRanga()}`;
        if (listaIgraca.length === 0) {
            html += `<div class="kvartal-empty-state">${this.ucitavanje ? 'Učitavanje istraživača…' : 'Još nema istraživača na ovoj ruti.'}</div>`;
        } else {
            html += `<div class="kvartal-explorer-list-labels"><span>ISTRAŽIVAČ</span><span>PREĐENO / LOKACIJA</span></div>`;
            listaIgraca.forEach((igrac, red) => {
                const indeks = red + (this.strana?.od || 0);
                const put = this.polozajIgracaNaEtapi(igrac.pojmovi, nivo);
                html += `
                    <article class="kvartal-ranking-row kvartal-explorer-list-row">
                        <div class="kvartal-ranking-player">
                            <b class="kvartal-ranking-position ${indeks < 3 ? 'top-three' : ''}">${indeks + 1}.</b>
                            <div class="kvartal-avatar kvartal-avatar-level">${this.napraviAvatarHTML(igrac.avatar)}</div>
                            <span class="kvartal-player-name" data-zadrzi-izvorno-pismo="true">${igrac.ime}</span>
                        </div>
                        <div class="kvartal-explorer-distance">
                            <strong>${this.formatirajKilometre(put.kilometri)} km</strong>
                            <span>${Termini.broj(igrac.pojmovi, 'korak')} · ${put.lokacija}</span>
                        </div>
                    </article>
                `;
            });
        }
        return `${html}</div></section>`;
    },

    renderSvaVremenaHTML: function() {
        let html = `
            <div class="kvartal-heading">
                <img class="kvartal-all-time-icon" src="assets/put-rekordi-clay-3d.png" alt="" aria-hidden="true" decoding="async">
                <h3>Svetski rekorderi</h3>
                <p>Ukupni koraci kroz sve ekspedicije.</p>
            </div>
            <section class="kvartal-ranking-card kvartal-all-time-card">
        `;

        html += this.kontroleRanga();
        if (!this.serverPodaci.svaVremena || this.serverPodaci.svaVremena.length === 0) {
            html += `<div class="kvartal-empty-state">${this.ucitavanje ? 'Učitavanje podataka sa servera…' : 'Još nema upisanih rezultata.'}</div>`;
        } else {
            const medalje = [
                { src: 'assets/medalja-zlatna-clay-3d.png', alt: 'Prvo mesto' },
                { src: 'assets/medalja-srebrna-clay-3d.png', alt: 'Drugo mesto' },
                { src: 'assets/medalja-bronzana-clay-3d.png', alt: 'Treće mesto' }
            ];

            this.serverPodaci.svaVremena.forEach((igrac, red) => {
                const index = red + (this.strana?.od || 0);
                const kruna = index === 0 ? '<i class="kruna-ikona kvartal-crown" aria-hidden="true"></i>' : '';
                const medalja = index < medalje.length
                    ? `<img class="kvartal-all-time-medal" src="${medalje[index].src}" alt="${medalje[index].alt}" decoding="async">`
                    : `<b class="kvartal-ranking-position">${index + 1}.</b>`;

                html += `
                    <article class="kvartal-ranking-row kvartal-all-time-row ${index === 0 ? 'first-place' : ''}">
                        <div class="kvartal-ranking-player">
                            <span class="kvartal-all-time-medal-slot">${medalja}</span>
                            <div class="kvartal-avatar kvartal-avatar-all-time ${index < 3 ? 'top-three' : ''}">
                                ${this.napraviAvatarHTML(igrac.avatar)}
                                ${kruna}
                            </div>
                            <span class="kvartal-player-name" data-zadrzi-izvorno-pismo="true">${igrac.ime}</span>
                        </div>
                        <strong class="kvartal-row-score all-time">${igrac.pojmovi}</strong>
                    </article>
                `;
            });
        }
        html += `</section>`;
        return html;
    },

    renderSlavniHTML: function() {
        let html = `
            <div class="kvartal-legend-tabs" role="group" aria-label="Slavni igrači">
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniSlavniTab === 'medalje' ? 'active' : ''}" aria-pressed="${this.aktivniSlavniTab === 'medalje'}" onclick="KvartalniNivoManager.promeniSlavniTab('medalje')"><img class="kvartal-legend-tab-icon" src="assets/medalja-zlatna-clay-3d.png" alt="" aria-hidden="true" decoding="async"> Medalje</button>
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniSlavniTab === 'sampioni' ? 'active' : ''}" aria-pressed="${this.aktivniSlavniTab === 'sampioni'}" onclick="KvartalniNivoManager.promeniSlavniTab('sampioni')"><img class="kvartal-legend-tab-icon" src="assets/pehar-clay-3d.png" alt="" aria-hidden="true" decoding="async"> Pobednici</button>
            </div>
        `;

        if (this.ucitavanje) return html + '<div class="kvartal-empty-state">Učitavanje liste…</div>';
        html += this.kontroleRanga();
        if (this.aktivniSlavniTab === 'medalje') {
            html += `<p class="kvartal-info-copy">Igrači koji su osvojili jedno od prva tri mesta u nekoj od ekspedicija.</p>`;
            
            if (!this.serverPodaci.medalje || this.serverPodaci.medalje.length === 0) {
                html += `<div class="kvartal-empty-card"><div class="kvartal-empty-state">Čekamo prve osvajače medalja…</div></div>`;
            } else {
                this.serverPodaci.medalje.forEach((igrac, red) => {
                const index = red + (this.strana?.od || 0);
                    html += `
                        <article class="kvartal-medal-card">
                            <div class="kvartal-medal-player">
                                <b class="kvartal-medal-position">${index + 1}.</b>
                                <div class="kvartal-avatar kvartal-avatar-medal">${this.napraviAvatarHTML(igrac.avatar)}</div>
                                <span class="kvartal-player-name" data-zadrzi-izvorno-pismo="true">${igrac.ime}</span>
                            </div>
                            <div class="kvartal-medal-counts">
                                <div class="kvartal-medal-count gold"><img class="kvartal-medal-count-icon" src="assets/medalja-zlatna-clay-3d.png" alt="Zlatna medalja" decoding="async"><b>${igrac.zlato || 0}</b></div>
                                <div class="kvartal-medal-count silver"><img class="kvartal-medal-count-icon" src="assets/medalja-srebrna-clay-3d.png" alt="Srebrna medalja" decoding="async"><b>${igrac.srebro || 0}</b></div>
                                <div class="kvartal-medal-count bronze"><img class="kvartal-medal-count-icon" src="assets/medalja-bronzana-clay-3d.png" alt="Bronzana medalja" decoding="async"><b>${igrac.bronza || 0}</b></div>
                            </div>
                        </article>
                    `;
                });
            }
        } else {
            html += `<p class="kvartal-info-copy">Osvajači prvog mesta na kraju svake tromesečne ekspedicije.</p>`;
            
            if (!this.serverPodaci.sampioni || this.serverPodaci.sampioni.length === 0) {
                html += `<div class="kvartal-empty-card"><div class="kvartal-empty-state">Čekamo prve pobednike ekspedicije…</div></div>`;
            } else {
                this.serverPodaci.sampioni.forEach(igrac => {
                    html += `
                        <article class="kvartal-champion-card">
                            <div class="kvartal-champion-trophy">
                                <img class="kvartal-champion-trophy-icon" src="assets/pehar-clay-3d.png" alt="Pehar šampiona" decoding="async">
                            </div>
                            <div class="kvartal-champion-copy">
                                <div class="kvartal-champion-cycle">${igrac.ciklus}</div>
                                <div class="kvartal-champion-player">
                                    <div class="kvartal-avatar kvartal-avatar-champion">${this.napraviAvatarHTML(igrac.avatar)}</div>
                                    <span class="kvartal-player-name" data-zadrzi-izvorno-pismo="true">${igrac.ime}</span>
                                </div>
                                <div class="kvartal-champion-score"><b>${igrac.poeni}</b> ${Termini.oblik(igrac.poeni, 'korak')} ukupno</div>
                            </div>
                        </article>
                    `;
                });
            }
        }

        return html;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('kvartalni-nivo-sadrzaj')?.addEventListener('error', (dogadjaj) => {
        if (dogadjaj.target.matches('.kvartal-avatar > img.avatar-clay-portrait')) {
            dogadjaj.target.outerHTML = KvartalniNivoManager.rezervniAvatarHTML;
        }
    }, true);
    setTimeout(() => { KvartalniNivoManager.init(); }, 500);
});
