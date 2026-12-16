// dnevniizazov.js - Server-kanonski dnevni izazov (jednom dnevno, Beograd vreme)

const DnevniIzazovManager = {
    svaSlova: ["A","B","V","G","D","Đ","E","Ž","Z","I","J","K","L","LJ","M","N","NJ","O","P","R","S","T","Ć","U","F","H","C","Č","DŽ","Š"],

    sveKategorije: [
        { id: 'drzava', ikona: '🌍', naziv: 'Država' },
        { id: 'grad', ikona: '🏙️', naziv: 'Grad' },
        { id: 'reka', ikona: '🏞️', naziv: 'Reka' },
        { id: 'planina', ikona: '⛰️', naziv: 'Planina' },
        { id: 'biljka', ikona: '🌿', naziv: 'Biljka' },
        { id: 'zivotinja', ikona: '🦁', naziv: 'Životinja' },
        { id: 'predmet', ikona: '📦', naziv: 'Predmet' }
    ],

    dnevniPodaci: null,
    tajmerInterval: null,
    preostaloVreme: 60,
    izazovUToku: false,
    ucitavanje: false,
    zavrsavanjeUToku: false,
    serverOffsetMs: 0,
    serverVremePriSinhronizaciji: 0,
    monotonoVremePriSinhronizaciji: 0,
    pocetakIgreAt: null,
    rokAt: null,
    introTajmer: null,
    ulazakTajmer: null,
    introTrajanjeMs: 5200,
    x2PreuzimanjeUToku: false,
    poslednjiRezultat: null,

    formatirajTekst: function(tekst) {
        if (typeof PodesavanjaManager !== 'undefined' && typeof PodesavanjaManager.formatirajTekst === 'function') {
            return PodesavanjaManager.formatirajTekst(tekst);
        }
        return tekst === null || typeof tekst === 'undefined' ? "" : String(tekst);
    },

    escapeHtml: function(tekst) {
        if (typeof CategoryIcons !== 'undefined' && typeof CategoryIcons.escapeHtml === 'function') {
            return CategoryIcons.escapeHtml(tekst);
        }
        return String(tekst === null || typeof tekst === 'undefined' ? "" : tekst)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    nazivKategorije: function(zadatak) {
        const id = zadatak ? (zadatak.kategorija || zadatak.id) : "";
        const fallback = zadatak && zadatak.naziv ? zadatak.naziv : id;
        if (typeof CategoryIcons !== 'undefined' && typeof CategoryIcons.naziv === 'function') {
            return CategoryIcons.naziv(id, fallback);
        }
        return fallback;
    },

    renderujKategoriju: function(zadatak, labelClass = 'category-label') {
        const id = zadatak ? (zadatak.kategorija || zadatak.id) : "";
        const naziv = this.nazivKategorije(zadatak);
        if (typeof CategoryIcons !== 'undefined' && typeof CategoryIcons.labelHtml === 'function') {
            return CategoryIcons.labelHtml(id, naziv, {
                labelClass,
                fallbackIcon: zadatak && zadatak.ikona ? zadatak.ikona : ''
            });
        }

        const ikona = zadatak && zadatak.ikona ? `${this.escapeHtml(zadatak.ikona)} ` : "";
        return `<span class="${this.escapeHtml(labelClass)}">${ikona}<span class="category-label-text">${this.escapeHtml(this.formatirajTekst(naziv))}</span></span>`;
    },

    primeniPismoNaElement: function(element) {
        if (typeof PodesavanjaManager !== 'undefined' && typeof PodesavanjaManager.primeniPismoNaElement === 'function') {
            PodesavanjaManager.primeniPismoNaElement(element);
        }
    },

    init: function() {
        this.ucitajLokalnoStanje();
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                this.proveriIstekVremena();
            }
        });
    },

    ucitajLokalnoStanje: function() {
        const sacuvano = localStorage.getItem('zemljopis_dnevni_izazov');
        if (!sacuvano) return;

        try {
            this.dnevniPodaci = JSON.parse(sacuvano);
        } catch (error) {
            this.dnevniPodaci = null;
        }
    },

    snimiStanje: function() {
        if (!this.dnevniPodaci) return;
        localStorage.setItem('zemljopis_dnevni_izazov', JSON.stringify(this.dnevniPodaci));
        if (typeof SinhronizacijaManager !== "undefined") {
            SinhronizacijaManager.zakaziSlanje();
        }
    },

    serverDostupan: function() {
        return typeof Game !== 'undefined'
            && Game.socket
            && Game.socket.connected;
    },

    sadaServer: function() {
        if (
            this.serverVremePriSinhronizaciji > 0
            && typeof performance !== 'undefined'
            && typeof performance.now === 'function'
        ) {
            return this.serverVremePriSinhronizaciji
                + (performance.now() - this.monotonoVremePriSinhronizaciji);
        }
        return Date.now() + this.serverOffsetMs;
    },

    pozoviServer: function(dogadjaj, podaci = {}) {
        return new Promise((resolve, reject) => {
            if (!this.serverDostupan()) {
                reject(new Error('SERVER_NEDOSTUPAN'));
                return;
            }

            const poslatoAt = Date.now();
            Game.socket.timeout(12000).emit(dogadjaj, podaci, (greska, odgovor) => {
                if (greska) {
                    reject(greska);
                    return;
                }
                const primljenoAt = Date.now();
                const rezultat = odgovor || {};
                rezultat.klijentSredinaZahteva = poslatoAt + ((primljenoAt - poslatoAt) / 2);
                rezultat.klijentPrimljenoAt = primljenoAt;
                resolve(rezultat);
            });
        });
    },

    primeniServerStanje: function(odgovor) {
        if (!odgovor || !odgovor.datumId || !Array.isArray(odgovor.zadaci)) return;

        if (typeof odgovor.serverVreme === 'number') {
            const sredinaZahteva = Number(odgovor.klijentSredinaZahteva) || Date.now();
            const primljenoAt = Number(odgovor.klijentPrimljenoAt) || Date.now();
            const procenjenoServerVreme = odgovor.serverVreme + Math.max(0, primljenoAt - sredinaZahteva);
            this.serverOffsetMs = odgovor.serverVreme - sredinaZahteva;
            this.serverVremePriSinhronizaciji = procenjenoServerVreme;
            this.monotonoVremePriSinhronizaciji = typeof performance !== 'undefined'
                && typeof performance.now === 'function'
                ? performance.now()
                : 0;
        }

        this.pocetakIgreAt = Number(odgovor.pocetakIgreAt) || null;
        this.rokAt = Number(odgovor.rokAt) || null;
        this.introTrajanjeMs = Math.max(4200, Math.min(6000, Number(odgovor.introMs) || 5200));
        this.dnevniPodaci = {
            datum: odgovor.datum,
            datumId: odgovor.datumId,
            vremenskaZona: odgovor.vremenskaZona || 'Europe/Belgrade',
            zadaci: odgovor.zadaci,
            status: odgovor.status || (odgovor.odigrano ? 'odigrano' : 'dostupan'),
            zapoceto: Boolean(odgovor.zapoceto),
            odigrano: Boolean(odgovor.odigrano),
            pocetakIgreAt: this.pocetakIgreAt,
            rokAt: this.rokAt,
            rezultat: odgovor.rezultat || null
        };
        this.snimiStanje();
    },

    otvoriEkran: async function() {
        if (this.ucitavanje || this.izazovUToku) return;

        if (!this.serverDostupan()) {
            UIManager.prikaziObavestenje(
                "Dnevni izazov",
                "Za dnevni izazov je potrebna internet veza i prijavljen profil, jer se igra zaključava na serveru jednom dnevno.",
                null,
                "U redu"
            );
            return;
        }

        this.ucitavanje = true;
        try {
            const odgovor = await this.pozoviServer('dnevniIzazovPokreni');
            this.primeniServerStanje(odgovor);

            if (!odgovor.uspeh) {
                const vecOdigrano = odgovor.kod === 'VEC_ODIGRANO';
                UIManager.prikaziObavestenje(
                    vecOdigrano ? "Već si odigrao!" : "Dnevni izazov",
                    vecOdigrano
                        ? (odgovor.poruka || "Dnevni izazov možeš igrati samo jednom dnevno. Vrati se sutra za nove nagrade!")
                        : (odgovor.kod === 'PROFIL_NIJE_PRIJAVLJEN'
                            ? "Profil se još povezuje sa serverom. Sačekaj trenutak i pokušaj ponovo."
                            : (odgovor.poruka || "Dnevni izazov trenutno nije moguće pokrenuti. Pokušaj ponovo.")),
                    null,
                    "U redu"
                );
                return;
            }

            this.izazovUToku = true;
            this.zavrsavanjeUToku = false;
            if (typeof KeyboardManager !== 'undefined') {
                KeyboardManager.hideKeyboard();
            }

            // Polja se pripremaju dok uvod traje, a tastatura ostaje skrivena dok igrač ne izabere polje.
            this.pripremiPrikazIgre();

            const preostaloDoStarta = this.pocetakIgreAt
                ? Math.max(0, this.pocetakIgreAt - this.sadaServer())
                : 0;

            if (!odgovor.nastavak && preostaloDoStarta > 700) {
                this.prikaziIntro(
                    preostaloDoStarta,
                    () => this.prikaziSobuIspodUvoda(),
                    () => this.pokreniTajmerIUnos()
                );
            } else {
                this.pokreniIgruIzServera();
            }
        } catch (error) {
            UIManager.prikaziObavestenje(
                "Dnevni izazov",
                "Server trenutno ne može da potvrdi dnevni izazov. Proveri internet i pokušaj ponovo.",
                null,
                "U redu"
            );
        } finally {
            this.ucitavanje = false;
        }
    },

    brojZadataka: function() {
        return this.dnevniPodaci?.zadaci?.length || 4;
    },

    prikaziIntro: function(preostaloDoStarta, callback, callbackPoZatvaranju = null) {
        const overlay = document.getElementById('dnevni-intro-overlay');
        const trajanje = Math.max(4200, Math.min(6000, Math.ceil(preostaloDoStarta) || this.introTrajanjeMs));
        const trajanjeZatvaranja = Math.min(420, trajanje);

        if (!overlay) {
            setTimeout(() => {
                callback();
                if (typeof callbackPoZatvaranju === 'function') callbackPoZatvaranju();
            }, trajanje);
            return;
        }

        const oznaka = document.getElementById('dnevni-intro-broj-pojmova');
        if (oznaka) {
            const broj = this.brojZadataka();
            const oblik = broj === 1 ? 'POJAM' : broj <= 4 ? 'POJMA' : 'POJMOVA';
            oznaka.textContent = this.formatirajTekst(`${broj} ${oblik}`);
        }

        clearTimeout(this.introTajmer);
        overlay.style.setProperty('--daily-intro-ms', `${trajanje}ms`);
        overlay.classList.remove('closing');
        overlay.classList.add('active');
        overlay.setAttribute('aria-hidden', 'false');

        this.introTajmer = setTimeout(() => {
            // Soba je već spremna ispod završnog fade-a, pa se meni nikada ne pojavi između.
            callback();
            requestAnimationFrame(() => overlay.classList.add('closing'));
            setTimeout(() => {
                overlay.classList.remove('active', 'closing');
                overlay.setAttribute('aria-hidden', 'true');
                if (typeof callbackPoZatvaranju === 'function') callbackPoZatvaranju();
            }, trajanjeZatvaranja);
        }, Math.max(0, trajanje - trajanjeZatvaranja));
    },

    prikaziSobuIspodUvoda: function() {
        UIManager.prikaziEkran('dnevni-izazov-screen');
        this.pokreniBlagiUlazakUSobu();
    },

    pokreniTajmerIUnos: function() {
        this.pokreniTajmerDoRoka(this.rokAt || (this.sadaServer() + 60000));
    },

    pokreniIgruIzServera: function() {
        if (!this.dnevniPodaci || !Array.isArray(this.dnevniPodaci.zadaci)) return;

        this.prikaziSobuIspodUvoda();
        this.pokreniTajmerIUnos();
    },

    pripremiPrikazIgre: function() {
        this.prikaziZadatke();
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('dnevni-izazov-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('dnevni-entering');
        void ekran.offsetWidth;
        ekran.classList.add('dnevni-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('dnevni-entering'), 720);
    },

    prikaziZadatke: function() {
        const kontejner = document.getElementById('dnevni-izazov-polja');
        if (!kontejner || !this.dnevniPodaci) return;

        let html = '';
        this.dnevniPodaci.zadaci.forEach((zadatak, index) => {
            const nazivZadatka = this.nazivKategorije(zadatak);
            const kategorijaHtml = this.renderujKategoriju(zadatak, 'category-label category-label--daily');
            const slovo = this.escapeHtml(zadatak.slovo);
            html += `
            <div class="input-group dnevni-input-group">
                <label>
                    <span class="dnevni-zadatak-naziv">${kategorijaHtml}</span>
                    <span class="dnevni-zadatak-slovo">Slovo: ${slovo}</span>
                </label>
                <input type="text" id="dnevni-input-${index}" class="game-input" data-kategorija="${this.escapeHtml(zadatak.kategorija)}" placeholder="${this.escapeHtml(nazivZadatka)} na ${slovo}..." autocomplete="off" autocorrect="off" spellcheck="false">
            </div>
            `;
        });
        html += `
            <button type="button" id="dnevni-potvrdi-unos" class="btn-finish dnevni-potvrdi-unos" disabled aria-disabled="true">
                POTVRDI UNOS
            </button>
        `;
        kontejner.innerHTML = html;
        this.primeniPismoNaElement(kontejner);
        const skrolKontejner = kontejner.closest('.dnevni-izazov-inputs');
        if (skrolKontejner) {
            skrolKontejner.scrollTop = 0;
            skrolKontejner.style.paddingBottom = '';
        }
        this.azurirajAktivniZadatak(0);

        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.bindInputs();
        }

        setTimeout(() => {
            const inputs = document.querySelectorAll('#dnevni-izazov-polja .game-input');

            inputs.forEach((input, index) => {
                const osveziAktivniPrikaz = function() {
                    DnevniIzazovManager.azurirajAktivniZadatak(index);
                    if (typeof KeyboardManager !== 'undefined') {
                        setTimeout(() => KeyboardManager.scrollInputIntoView(input), 220);
                    }
                };

                input.addEventListener('focus', function() {
                    if (typeof KeyboardManager !== 'undefined') {
                        KeyboardManager.setActiveInput(input);
                    }
                    osveziAktivniPrikaz();
                });
                input.addEventListener('zemljopis:active-input', osveziAktivniPrikaz);
                input.addEventListener('input', () => this.azurirajDugmePotvrde());

                input.addEventListener('keypress', function(e) {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        if (index < inputs.length - 1) {
                            inputs[index + 1].focus();
                        } else {
                            input.blur();
                            if (typeof KeyboardManager !== 'undefined') {
                                KeyboardManager.hideKeyboard();
                            }
                        }
                    }
                });
            });

            const dugmePotvrde = document.getElementById('dnevni-potvrdi-unos');
            if (dugmePotvrde) {
                dugmePotvrde.addEventListener('click', () => this.potvrdiUnos());
            }
            this.azurirajDugmePotvrde();
        }, 100);
    },

    azurirajAktivniZadatak: function(index) {
        const el = document.getElementById('dnevni-aktivni-zadatak');
        const zadaci = this.dnevniPodaci ? this.dnevniPodaci.zadaci : [];
        const zadatak = zadaci[index];
        if (!el || !zadatak) return;

        el.innerHTML = `
            <span class="dnevni-aktivni-redni">ZADATAK ${index + 1}/${zadaci.length}</span>
            <span class="dnevni-aktivni-pojam">${this.renderujKategoriju(zadatak, 'category-label category-label--daily-active')}</span>
            <span class="dnevni-aktivni-slovo">Slovo: ${this.escapeHtml(zadatak.slovo)}</span>
        `;
        this.primeniPismoNaElement(el);

        document.querySelectorAll('#dnevni-izazov-polja .dnevni-input-group').forEach((grupa, i) => {
            grupa.classList.toggle('active-dnevni-zadatak', i === index);
        });
    },

    pokreniTajmerDoRoka: function(rokAt) {
        this.rokAt = Number(rokAt) || (this.sadaServer() + 60000);
        clearInterval(this.tajmerInterval);

        const azuriraj = () => {
            const preostaloMs = this.rokAt - this.sadaServer();
            this.preostaloVreme = Math.max(0, Math.ceil(preostaloMs / 1000));
            this.azurirajTajmerUI();

            if (preostaloMs <= 0) {
                clearInterval(this.tajmerInterval);
                if (this.izazovUToku && !this.zavrsavanjeUToku) {
                    if (typeof KeyboardManager !== 'undefined') {
                        KeyboardManager.hideKeyboard();
                    }
                    this.zavrsiIzazov();
                }
            }
        };

        azuriraj();
        this.tajmerInterval = setInterval(azuriraj, 500);
    },

    proveriIstekVremena: function() {
        if (
            this.izazovUToku
            && !this.zavrsavanjeUToku
            && this.rokAt
            && this.sadaServer() >= this.rokAt
        ) {
            this.zavrsiIzazov();
        }
    },

    azurirajTajmerUI: function() {
        const el = document.getElementById('dnevni-tajmer');
        if (!el) return;

        let m = parseInt(this.preostaloVreme / 60, 10);
        let s = parseInt(this.preostaloVreme % 60, 10);
        m = m < 10 ? "0" + m : m;
        s = s < 10 ? "0" + s : s;

        el.innerText = m + ":" + s;

        if (this.preostaloVreme <= 10 && this.preostaloVreme > 0) {
            el.style.color = "#ff0000";
            el.style.borderColor = "rgba(255, 0, 0, 0.4)";
            el.style.transform = this.preostaloVreme % 2 === 0 ? "scale(1.08)" : "scale(1)";
        } else {
            el.style.color = "#ff416c";
            el.style.borderColor = "rgba(255, 65, 108, 0.3)";
            el.style.transform = "scale(1)";
        }
    },

    prikupiOdgovore: function() {
        const odgovori = {};
        const zadaci = this.dnevniPodaci ? this.dnevniPodaci.zadaci : [];

        zadaci.forEach((zadatak, index) => {
            const inputEl = document.getElementById(`dnevni-input-${index}`);
            odgovori[zadatak.kategorija] = inputEl ? inputEl.value.trim() : "";
        });
        return odgovori;
    },

    sviOdgovoriSuPopunjeni: function() {
        const zadaci = this.dnevniPodaci ? this.dnevniPodaci.zadaci : [];
        return zadaci.length > 0 && zadaci.every((zadatak, index) => {
            const inputEl = document.getElementById(`dnevni-input-${index}`);
            return Boolean(inputEl && inputEl.value.trim());
        });
    },

    azurirajDugmePotvrde: function() {
        const dugme = document.getElementById('dnevni-potvrdi-unos');
        if (!dugme) return;

        const omoguceno = this.izazovUToku
            && !this.zavrsavanjeUToku
            && this.sviOdgovoriSuPopunjeni();
        dugme.disabled = !omoguceno;
        dugme.setAttribute('aria-disabled', String(!omoguceno));
    },

    potvrdiUnos: function() {
        if (!this.sviOdgovoriSuPopunjeni() || this.zavrsavanjeUToku) return;
        this.zavrsiIzazov();
    },

    zakljucajPolja: function() {
        document.querySelectorAll('#dnevni-izazov-polja .game-input').forEach(input => {
            input.disabled = true;
        });
        this.azurirajDugmePotvrde();
    },

    obojiPoljaPoServeru: function(provera) {
        if (!Array.isArray(provera)) return;

        provera.forEach(stavka => {
            const inputEl = document.getElementById(`dnevni-input-${stavka.index}`);
            if (inputEl && typeof UIManager !== 'undefined') {
                UIManager.zakljucajIObojiPolje(inputEl, Boolean(stavka.tacno));
            }
        });
    },

    prikaziKosovoPorukuAkoTreba: function() {
        if (typeof KosovoPorukaManager === 'undefined') return false;

        const inputEl = document.querySelector('#dnevni-izazov-polja .game-input[data-kategorija="drzava"]');
        return KosovoPorukaManager.ponoviURedu(inputEl);
    },

    azurirajLokalneNagrade: function(odgovor) {
        if (typeof odgovor.dukati === 'number' && typeof RiznicaManager !== 'undefined') {
            RiznicaManager.dukati = RiznicaManager.normalizujDukate(odgovor.dukati, RiznicaManager.dukati);
            RiznicaManager.snimiStanje();
        }

        if (odgovor.kvartal && typeof KvartalniNivoManager !== 'undefined') {
            KvartalniNivoManager.statistika = {
                sezonskiPojmovi: odgovor.kvartal.sezonskiPojmovi || 0,
                svaVremenaPojmovi: odgovor.kvartal.svaVremenaPojmovi || 0
            };
            localStorage.setItem('zemljopis_kvartal', JSON.stringify(KvartalniNivoManager.statistika));
            KvartalniNivoManager.azurirajBedzUMeniju();
        }
    },

    zavrsiIzazov: async function() {
        if (this.zavrsavanjeUToku || !this.dnevniPodaci) return;

        this.zavrsavanjeUToku = true;
        this.izazovUToku = false;
        clearInterval(this.tajmerInterval);
        this.zakljucajPolja();

        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        try {
            const odgovor = await this.pozoviServer('dnevniIzazovZavrsi', {
                datumId: this.dnevniPodaci.datumId,
                odgovori: this.prikupiOdgovore()
            });

            if (!odgovor.uspeh) {
                throw new Error(odgovor.kod || 'DNEVNI_ZAVRSETAK_NEUSPEO');
            }

            this.primeniServerStanje(odgovor);
            const rezultat = odgovor.rezultat || {};
            this.poslednjiRezultat = rezultat;
            this.obojiPoljaPoServeru(rezultat.provera);
            this.azurirajLokalneNagrade(odgovor);
            const prikaziKosovoPoruku = this.prikaziKosovoPorukuAkoTreba();

            setTimeout(
                () => this.prikaziRezimeDnevnogIzazova(rezultat),
                prikaziKosovoPoruku && typeof KosovoPorukaManager !== 'undefined'
                    ? KosovoPorukaManager.vremePreRezimea
                    : 900
            );
        } catch (error) {
            this.zavrsavanjeUToku = false;
            UIManager.prikaziObavestenje(
                "Dnevni izazov",
                "Rezultat nije upisan na server. Ostani na ovom ekranu i pokušaj ponovo dok se veza ne vrati.",
                () => {
                    UIManager.zatvoriObavestenje();
                    this.zavrsiIzazov();
                },
                "Pokušaj ponovo"
            );
        }
    },

    napraviRezultatPoruku: function(rezultat, statusTekst = "") {
        const ukupnoTacnih = Math.max(0, Number(rezultat.tacniPojmovi) || 0);
        const osvojenoDukata = Math.max(0, Number(rezultat.osvojenoDukata) || 0);
        const bonusPerfektno = Math.max(0, Number(rezultat.bonusPerfektno) || 0);
        const bonusDnevniNiz = Math.max(0, Number(rezultat.bonusDnevniNiz) || 0);
        const dnevniNiz = Math.max(0, Number(rezultat.dnevniNiz) || 0);
        const x2Preuzet = Boolean(rezultat.x2Preuzet);
        const x2BonusDukata = Math.max(0, Number(rezultat.x2BonusDukata) || 0);
        const ukupnoDukata = Math.max(
            osvojenoDukata + x2BonusDukata,
            Number(rezultat.ukupnoDukata) || 0
        );

        const broj = this.brojZadataka();
        let poruka = `Pronašao/la si <b>${ukupnoTacnih}/${broj}</b> tačnih pojmova.<br><br>`;

        if (osvojenoDukata > 0) {
            if (bonusPerfektno > 0) {
                poruka += `Bonus za ${broj}/${broj}: <b style="color:#38ef7d;">+${bonusPerfektno}</b><br>`;
            }
            if (bonusDnevniNiz > 0) {
                poruka += `Dnevni niz (${dnevniNiz} dana): <b style="color:#38ef7d;">+${bonusDnevniNiz}</b><br>`;
            }
            poruka += `Osvojena nagrada: <br><b style="color:#f5af19; font-size:1.5rem; text-shadow: 0 0 10px rgba(245,175,25,0.4);">+${osvojenoDukata} <img class="dukat-ikona" src="assets/dukat-clay-3d.png" alt="dukata"></b>`;

            if (x2Preuzet) {
                poruka += `<span class="dnevni-result-total">2× bonus: <b>+${x2BonusDukata}</b><br>Ukupno preuzeto: <b>${ukupnoDukata} <img class="dukat-ikona" src="assets/dukat-clay-3d.png" alt="dukata"></b></span>`;
            } else {
                poruka += `
                    <span class="dnevni-result-actions">
                        <button type="button" id="dnevni-x2-btn" class="dnevni-result-x2-btn">
                            <img class="filmska-klapa-ikona" src="assets/filmska-klapa-clay-3d.png" alt="" decoding="async">
                            <span>2× nagrada</span>
                        </button>
                    </span>
                `;
            }
        } else {
            poruka += rezultat.razlog === "isteklo_vreme"
                ? `Vreme je isteklo pre predaje odgovora. Vrati se sutra za novi izazov.`
                : `Nažalost, nisi uspeo/la da osvojiš dukate. Više sreće sutra!`;
        }

        poruka += `<span id="dnevni-x2-status" class="dnevni-result-status">${statusTekst || ""}</span>`;
        return poruka;
    },

    poveziDnevniX2Dugme: function() {
        const dugme = document.getElementById('dnevni-x2-btn');
        if (!dugme) return;

        dugme.disabled = this.x2PreuzimanjeUToku;
        dugme.addEventListener('click', () => this.duplirajDnevnuNagradu());
    },

    postaviDnevniX2Status: function(tekst, zauzeto = false) {
        const status = document.getElementById('dnevni-x2-status');
        const dugme = document.getElementById('dnevni-x2-btn');
        if (status) status.textContent = this.formatirajTekst(tekst || "");
        if (dugme) dugme.disabled = Boolean(zauzeto);
    },

    osveziDnevniRezultatModal: function(rezultat, statusTekst = "") {
        this.poslednjiRezultat = {
            ...(this.poslednjiRezultat || {}),
            ...(rezultat || {})
        };

        const porukaEl = document.getElementById('modal-message');
        if (!porukaEl) return;

        porukaEl.innerHTML = this.napraviRezultatPoruku(this.poslednjiRezultat, statusTekst);
        this.primeniPismoNaElement(porukaEl);
        this.poveziDnevniX2Dugme();
    },

    duplirajDnevnuNagradu: function() {
        if (this.x2PreuzimanjeUToku) return;

        const rezultat = this.poslednjiRezultat || (this.dnevniPodaci && this.dnevniPodaci.rezultat) || {};
        const osvojenoDukata = Math.max(0, Number(rezultat.osvojenoDukata) || 0);
        if (!this.dnevniPodaci || osvojenoDukata < 1 || rezultat.x2Preuzet) {
            this.postaviDnevniX2Status("2× nagrada nije dostupna za ovaj rezultat.", false);
            return;
        }

        if (typeof TokeniManager === 'undefined' || typeof TokeniManager.prikaziReklamu !== 'function') {
            this.postaviDnevniX2Status("Nagrađena reklama trenutno nije spremna.", false);
            return;
        }

        this.x2PreuzimanjeUToku = true;
        this.postaviDnevniX2Status("Pripremam nagrađenu reklamu...", true);

        const pokrenuto = TokeniManager.prikaziReklamu('rewarded', {
            naslov: this.formatirajTekst('2× DNEVNA NAGRADA'),
            opis: this.formatirajTekst('Odgledaj reklamu do kraja da dupliraš dnevnu nagradu.'),
            onUspeh: async () => {
                try {
                    this.postaviDnevniX2Status("Upisujem 2× nagradu na server...", true);
                    const odgovor = await this.pozoviServer('dnevniIzazovDuplirajNagradu', {
                        datumId: this.dnevniPodaci.datumId
                    });

                    if (!odgovor.uspeh) {
                        throw new Error(odgovor.kod || 'DNEVNI_X2_NEUSPEO');
                    }

                    this.primeniServerStanje(odgovor);
                    this.azurirajLokalneNagrade(odgovor);
                    const noviRezultat = odgovor.rezultat || {
                        ...rezultat,
                        x2Preuzet: true,
                        x2BonusDukata: odgovor.x2BonusDukata || osvojenoDukata,
                        ukupnoDukata: osvojenoDukata + (odgovor.x2BonusDukata || osvojenoDukata)
                    };
                    const bonus = Math.max(0, Number(noviRezultat.x2BonusDukata) || 0);

                    this.x2PreuzimanjeUToku = false;
                    this.osveziDnevniRezultatModal(noviRezultat, `2× nagrada preuzeta: +${bonus} dukata.`);
                } catch (error) {
                    this.x2PreuzimanjeUToku = false;
                    this.postaviDnevniX2Status("Server nije upisao 2× nagradu. Pokušaj ponovo dok je rezultat otvoren.", false);
                }
            },
            onNeuspeh: (poruka) => {
                this.x2PreuzimanjeUToku = false;
                this.postaviDnevniX2Status(poruka || "Reklama nije završena, 2× nije preuzet.", false);
            }
        });

        if (!pokrenuto) {
            this.x2PreuzimanjeUToku = false;
            this.postaviDnevniX2Status("Nagrađena reklama trenutno nije dostupna.", false);
        }
    },

    prikaziRezimeDnevnogIzazova: function(rezultat) {
        this.poslednjiRezultat = rezultat || {};
        const kartica = document.getElementById('dnevni-rezime-kartica');
        const dugmeDalje = document.getElementById('dnevni-rezime-dalje');
        const zadaci = this.dnevniPodaci && Array.isArray(this.dnevniPodaci.zadaci)
            ? this.dnevniPodaci.zadaci
            : [];
        const proveraPoIndeksu = new Map(
            (Array.isArray(this.poslednjiRezultat.provera) ? this.poslednjiRezultat.provera : [])
                .map(stavka => [Number(stavka.index), stavka])
        );
        const ukupnoTacnih = Math.max(0, Number(this.poslednjiRezultat.tacniPojmovi) || 0);

        if (kartica) {
            const redovi = zadaci.map((zadatak, index) => {
                const stavka = proveraPoIndeksu.get(index) || {};
                const tacno = Boolean(stavka.tacno);
                const odgovor = this.formatirajTekst(UIManager.odgovorZaPrikaz(
                    zadatak.kategorija || zadatak.id, tacno, stavka.odgovor || '—', zadatak.slovo
                ));
                const kategorijaHtml = this.renderujKategoriju(
                    zadatak,
                    'category-label category-label--daily-summary'
                );

                return `
                    <div class="solo-answer-row ${tacno ? 'is-correct' : 'is-wrong'}">
                        <span class="solo-answer-category">${kategorijaHtml}</span>
                        <span class="solo-answer-value">${this.escapeHtml(odgovor)}${UIManager.oznakaGradaHtml(zadatak.kategorija || zadatak.id, tacno, stavka.odgovor, zadatak.slovo)}</span>
                        <span class="solo-answer-status" aria-label="${tacno ? 'Tačno' : 'Netačno'}">
                            <i class="${tacno ? 'potvrdi-ikona' : 'otkazi-ikona'}" aria-hidden="true"></i>
                            <span class="solo-answer-status-text">${tacno ? 'TAČNO' : 'NETAČNO'}</span>
                        </span>
                    </div>
                `;
            }).join('');

            const opis = this.poslednjiRezultat.razlog === 'isteklo_vreme'
                ? 'Vreme je isteklo'
                : 'Odgovori su provereni';
            kartica.innerHTML = `
                <h3>DNEVNI IZAZOV</h3>
                <p class="solo-summary-count">
                    <span>${opis}</span>
                    <span>Tačno: <b>${ukupnoTacnih}/${this.brojZadataka()}</b></span>
                </p>
                <div class="solo-answer-review">${redovi}</div>
            `;
            this.primeniPismoNaElement(kartica);
        }

        if (dugmeDalje) {
            const novoDugme = dugmeDalje.cloneNode(true);
            dugmeDalje.replaceWith(novoDugme);
            novoDugme.addEventListener('click', () => this.prikaziRezultat(this.poslednjiRezultat));
        }

        UIManager.prikaziEkran('dnevni-rezime-screen');
    },

    prikaziRezultat: function(rezultat) {
        this.poslednjiRezultat = rezultat || {};
        this.x2PreuzimanjeUToku = false;
        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        UIManager.prikaziObavestenje(
            "Dnevni Izazov Završen!",
            this.napraviRezultatPoruku(this.poslednjiRezultat),
            () => {
                UIManager.prikaziEkran('main-menu');
            },
            "Preuzmi nagradu i izađi"
        );
        this.poveziDnevniX2Dugme();
    }
};

document.addEventListener('DOMContentLoaded', () => {
    DnevniIzazovManager.init();
});
