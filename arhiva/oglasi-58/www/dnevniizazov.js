// dnevniizazov.js - Server-kanonski dnevni izazov (jednom dnevno, Beograd vreme)

const DnevniIzazovManager = {
    get svaSlova() { return BazaPodataka.azbuka; },

    get sveKategorije() { return Termini.kategorije; },

    nacrtDnevnog() {
        try { return localStorage.getItem(this.kljucSesije) || sessionStorage.getItem(this.kljucSesije); }
        catch { return sessionStorage.getItem(this.kljucSesije); }
    },
    obrisiNacrtDnevnog() {
        try { localStorage.removeItem(this.kljucSesije); } finally { sessionStorage.removeItem(this.kljucSesije); }
    },
    get kljucSesije() {
        const id = typeof PodesavanjaManager !== 'undefined' && PodesavanjaManager.postavke.playerId;
        if (!id) throw new Error('Nema aktivnog profila');
        return 'dnevni-odgovori_' + id;
    },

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
        if (zadatak?.tip === 'pikado') return 'Lokacija';
        const id = zadatak ? (zadatak.kategorija || zadatak.id) : "";
        const fallback = zadatak && zadatak.naziv ? zadatak.naziv : id;
        if (typeof CategoryIcons !== 'undefined' && typeof CategoryIcons.naziv === 'function') {
            return CategoryIcons.naziv(id, fallback);
        }
        return fallback;
    },

    renderujKategoriju: function(zadatak, labelClass = 'category-label') {
        if (zadatak?.tip === 'pikado') zadatak = { ...zadatak, kategorija: 'lokacija' };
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
        if (!this.dnevniPodaci || this.dnevniPodaci.treningId) return;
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

    pozoviServer: function(dogadjaj, podaci = {}, timeoutMs = 12000) {
        return new Promise((resolve, reject) => {
            if (!this.serverDostupan()) {
                reject(new Error('SERVER_NEDOSTUPAN'));
                return;
            }

            const poslatoAt = Date.now();
            Game.socket.timeout(timeoutMs).emit(dogadjaj, podaci, (greska, odgovor) => {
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
        this.ponavljanjeDozvoljeno = Boolean(odgovor.ponavljanjeDozvoljeno);
        this.dnevniPodaci = {
            treningId: odgovor.treningId || null,
            brojPotvrda: odgovor.brojPotvrda || 0,
            potvrdjeniOdgovori: odgovor.potvrdjeniOdgovori || {},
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

    otvoriEkran: async function(trening = false) {
        const sesija = this.sesija;
        if (this.ucitavanje || this.izazovUToku) return;

        if (!this.serverDostupan()) {
            UIManager.prikaziObavestenje(
                Termini.rezimi.dnevni.naziv,
                "Za dnevni izazov je potrebna internet veza i prijavljen profil, jer se igra zaključava na serveru jednom dnevno.",
                null,
                "U redu"
            );
            return;
        }

        this.ucitavanje = true;
        try {
            let kljucPokusaja;
            try {
                kljucPokusaja = JSON.parse(this.nacrtDnevnog())?.kljuc;
            } catch { /* Oporavak iz potvrđenih odgovora radi i bez lokalne sesije. */ }
            const odgovor = await this.pozoviServer('dnevniIzazovPokreni', {
                kljucPokusaja, trening: trening === true, datumTreninga: this.dnevniPodaci?.datumId
            });
            if (sesija !== this.sesija) return;
            this.primeniServerStanje(odgovor);

            if (!odgovor.uspeh) {
                const vecOdigrano = odgovor.kod === 'VEC_ODIGRANO';
                UIManager.prikaziObavestenje(
                    vecOdigrano ? "Današnji izazov je završen!" : Termini.rezimi.dnevni.naziv,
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

            this.zavrsavanjeUToku = false;
            this.potvrdaUToku = null;
            if (odgovor.odigrano && odgovor.rezultat) {
                // Pregled regularnog rezultata ne briše nacrt aktivnog treninga.
                if (odgovor.treningId || !odgovor.ponavljanjeDozvoljeno || String(kljucPokusaja).includes(':')) {
                    try { this.obrisiNacrtDnevnog(); } catch { /* Bez lokalne sesije. */ }
                }
                this.azurirajLokalneNagrade(odgovor);
                this.prikaziRezimeDnevnogIzazova({ ...odgovor.rezultat, duplikat: odgovor.duplikat });
                return;
            }
            if (odgovor.samoPredaja || this.sadaServer() >= this.rokAt) {
                this.odgovori = { ...odgovor.potvrdjeniOdgovori };
                try {
                    const zapis = JSON.parse(this.nacrtDnevnog());
                    const kljuc = odgovor.treningId || odgovor.datumId + ':' + this.pocetakIgreAt;
                    if (zapis?.kljuc === kljuc) this.odgovori = { ...zapis.odgovori, ...this.odgovori };
                } catch { /* Ostaju serverske potvrde. */ }
                return await this.zavrsiIzazov();
            }
            this.izazovUToku = true;
            if (typeof KeyboardManager !== 'undefined') {
                KeyboardManager.hideKeyboard();
            }

            // Polja se pripremaju dok uvod traje, a tastatura ostaje skrivena dok igrač ne izabere polje.
            this.pripremiPrikazIgre();

            const preostaloDoStarta = this.pocetakIgreAt
                ? Math.max(0, this.pocetakIgreAt - this.sadaServer())
                : 0;

            if (preostaloDoStarta > 700) {
                this.prikaziIntro(
                    preostaloDoStarta,
                    () => this.prikaziSobuIspodUvoda(),
                    () => this.pokreniTajmerIUnos()
                );
            } else {
                this.pokreniIgruIzServera();
            }
        } catch (error) {
            if (sesija !== this.sesija) return;
            UIManager.prikaziObavestenje(
                Termini.rezimi.dnevni.naziv,
                "Server trenutno ne može da potvrdi dnevni izazov. Proveri internet i pokušaj ponovo.",
                null,
                "U redu"
            );
        } finally {
            if (sesija === this.sesija) this.ucitavanje = false;
        }
    },

    brojZadataka: function() {
        return this.dnevniPodaci?.zadaci?.length || 7;
    },

    prikaziIntro: function(preostaloDoStarta, callback, callbackPoZatvaranju = null) {
        const overlay = document.getElementById('dnevni-intro-overlay');
        const trajanje = Math.min(6000, Math.ceil(preostaloDoStarta) || this.introTrajanjeMs);
        const pokreni = () => window.Animacije.soba(this, overlay, '--daily-intro-ms', callback, {
            preostalo: trajanje, zavrsi: callbackPoZatvaranju
        });
        if (!overlay) return pokreni();

        const oznaka = document.getElementById('dnevni-intro-broj-pojmova');
        const trening = !!this.dnevniPodaci.treningId;
        const nagrada = overlay.querySelector('.room-item:last-child small');
        if (nagrada) nagrada.textContent = this.formatirajTekst(trening ? 'TRENING' : '35 DUKATA');
        const opis = overlay.querySelector('.room-copy');
        if (opis) opis.textContent = this.formatirajTekst(this.brojZadataka() === 7
            ? '+3 s ZA TAČNU RUNDU • OSIM POSLEDNJE'
            : trening ? 'VEŽBAJ • BEZ OGRANIČENJA' : 'BRZO • TAČNO • JEDNOM DNEVNO');
        if (oznaka) {
            const broj = this.brojZadataka();
            const oblik = Termini.oblik(broj, 'runda').toUpperCase();
            oznaka.textContent = this.formatirajTekst(`${broj} ${oblik}`);
        }

        pokreni();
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
        const trening = !!this.dnevniPodaci.treningId;
        const opis = document.querySelector('#dnevni-izazov-screen .dnevni-opis');
        if (opis) {
            opis.innerHTML = (trening ? 'Trening • Bez dodatnih nagrada' :
                'Do <b>35 dukata</b> po rundi i još <b>55</b> za 7/7.') +
                (this.brojZadataka() === 7 ? ' <b>+3 s</b> za rundu bez greške (1–6).' : '');
            this.primeniPismoNaElement(opis);
        }
        this.potvrdaUToku = null;
        this.zamrzniUnos(false);
        this.odgovori = { ...this.dnevniPodaci.potvrdjeniOdgovori };
        this.indeks = this.dnevniPodaci.brojPotvrda || 0;
        const bonus = document.getElementById('dnevni-bonus-vreme');
        if (bonus) bonus.textContent = '';
        let pocetakPitanja;
        this.kljucPokusaja = this.dnevniPodaci.treningId || this.dnevniPodaci.datumId + ':' + this.pocetakIgreAt;
        try {
            const sacuvano = JSON.parse(this.nacrtDnevnog());
            if (sacuvano?.kljuc === this.kljucPokusaja && this.dnevniPodaci.zadaci[sacuvano.indeks]
                && sacuvano.indeks >= this.indeks && sacuvano.odgovori && typeof sacuvano.odgovori === 'object') {
                this.indeks = sacuvano.indeks;
                this.odgovori = { ...sacuvano.odgovori, ...this.odgovori };
                pocetakPitanja = sacuvano.pocetakPitanja;
            }
        } catch { /* Igra radi i bez lokalnog čuvanja. */ }
        this.prikaziPitanje(pocetakPitanja);
        this.preostaloVreme = this.preostaloSekundi();
        this.azurirajTajmerUI();
    },

    preostaloSekundi: function() {
        const sada = Math.max(this.pocetakIgreAt || 0, this.sadaServer());
        return Math.max(0, Math.ceil((this.rokAt - sada) / 1000));
    },

    sacuvajUnos: function(tekst) {
        if (!this.izazovUToku || this.zavrsavanjeUToku) return;
        if (this.rokAt && this.sadaServer() >= this.rokAt) {
            this.proveriIstekVremena();
            return;
        }
        const z = this.dnevniPodaci.zadaci[this.indeks];
        this.odgovori[z.kljuc || z.kategorija] = Array.isArray(tekst) ? [...tekst] : tekst;
        this.sacuvajPokusaj();
        this.azurirajDugmePotvrde();
    },

    sacuvajPokusaj: function() {
        try {
            const zapis = JSON.stringify({
                kljuc: this.kljucPokusaja, indeks: this.indeks, odgovori: this.odgovori,
                datumId: this.dnevniPodaci?.datumId, pocetakPitanja: this.pocetakPitanja
            });
            try { localStorage.setItem(this.kljucSesije, zapis); }
            catch { /* Rezervni zapis ostaje u ovoj sesiji. */ }
            sessionStorage.setItem(this.kljucSesije, zapis);
        } catch { /* Server i dalje dobija odgovore na kraju. */ }
    },

    prikaziPitanje: function(prethodniPocetak) {
        const i = this.indeks;
        const z = this.dnevniPodaci.zadaci[i];
        const panel = document.getElementById('dnevni-aktivni-zadatak');
        const polja = document.getElementById('dnevni-izazov-polja');
        const potvrda = document.getElementById('dnevni-potvrdi-unos');
        const preskoci = document.getElementById('dnevni-preskoci');
        const poslednji = i === this.brojZadataka() - 1;
        const anagram = z.tip === 'anagram';
        const naslov = Termini.dnevnaRunda(z);
        const pitanje = z.tekst || 'Upiši pojam na slovo ' + z.slovo + '.';
        panel.dataset.tip = z.tip || 'slovo';
        const sada = this.sadaServer();
        this.pocetakPitanja = Math.max(this.pocetakIgreAt || 0,
            Number.isFinite(prethodniPocetak) ? Math.min(sada, prethodniPocetak) : sada);
        panel.innerHTML = `
            <span class="dnevni-aktivni-redni">PITANJE ${i + 1}/${this.brojZadataka()}</span>
            <span class="dnevni-aktivni-pojam">${this.renderujKategoriju(z, 'category-label category-label--daily-active')}</span>
            <span class="dnevni-aktivni-slovo">${this.escapeHtml(naslov)}</span>
            ${z.tragovi ? z.tragovi.map(t => `<span class="dnevni-pitanje dnevni-nagovestaj"><span>${this.escapeHtml(t)}</span></span>`).join('')
                : `<span class="dnevni-pitanje">${this.escapeHtml(pitanje)}</span>`}
            ${z.tip === 'emoji' ? `<strong class="dnevni-trag">${this.escapeHtml(z.trag)}</strong>` : ''}
            ${typeof z.levo === 'string' ? `<strong class="dnevni-par">${this.escapeHtml(z.levo)}</strong>` : ''}
        `;
        this.primeniPismoNaElement(panel);
        this.osveziTragove();
        preskoci.disabled = false;
        preskoci.textContent = this.formatirajTekst(poslednji ? 'PRESKOČI I ZAVRŠI' : 'PRESKOČI');
        potvrda.textContent = this.formatirajTekst(poslednji ? 'ZAVRŠI' : 'POTVRDI');
        potvrda.onclick = () => this.potvrdiUnos(false);
        preskoci.onclick = () => this.potvrdiUnos(true);
        const unos = this.odgovori[z.kljuc || z.kategorija] || '';
        if (Array.isArray(z.levo)) {
            this.prikaziSpojnice(polja, z, unos);
        } else if (z.trazeno) {
            this.prikaziTrojke(polja, z, unos);
        } else if (z.opcije) {
            polja.innerHTML = '<div class="dnevni-opcije"></div>';
            const opcije = polja.firstElementChild;
            const izaberi = vrednost => {
                Array.from(opcije.children).forEach((el, j) => el.setAttribute('aria-pressed', String(z.opcije[j] === vrednost)));
                this.sacuvajUnos(vrednost);
            };
            for (const opcija of z.opcije) {
                const dugme = document.createElement('button');
                dugme.type = 'button';
                dugme.textContent = this.formatirajTekst(opcija);
                dugme.onclick = () => izaberi(opcija);
                opcije.append(dugme);
            }
            izaberi(unos);
        } else if (z.tip === 'pikado') {
            this.prikaziPikado(polja, z, unos);
        } else if (anagram) {
            this.prikaziAnagram(polja, z, unos);
        } else {
            polja.innerHTML = `<div class="input-group dnevni-input-group active-dnevni-zadatak">
                <input type="text" id="dnevni-input-${i}" class="game-input" data-kategorija="${this.escapeHtml(z.kategorija)}"
                aria-label="Odgovor" aria-describedby="dnevni-aktivni-zadatak" placeholder="Upiši odgovor" autocomplete="off" spellcheck="false">
            </div>`;
            this.primeniPismoNaElement(polja);
            const input = polja.querySelector('input');
            input.value = unos;
            input.addEventListener('input', () => this.sacuvajUnos(input.value));

            KeyboardManager.bindInputs();
            this.sacuvajUnos(unos);
        }
    },

    prikaziTrojke: function(polja, z, unos) {
        polja.innerHTML = '<div class="dnevni-trojke"></div>';
        const unosi = Array.from({ length: z.trazeno }, (_, i) => Array.isArray(unos) ? unos[i] || '' : '');
        unosi.forEach((tekst, i) => {
            const polje = document.createElement('input');
            polje.type = 'text';
            polje.className = 'game-input';
            polje.maxLength = 40;
            polje.autocomplete = 'off';
            polje.placeholder = this.formatirajTekst('Pojam ' + (i + 1));
            polje.setAttribute('aria-label', polje.placeholder);
            polje.value = tekst;
            polje.oninput = () => {
                unosi[i] = polje.value;
                this.sacuvajUnos(unosi);
            };

            polja.firstElementChild.append(polje);
        });
        KeyboardManager.bindInputs();
        this.sacuvajUnos(unosi);
    },

    prikaziSpojnice: function(polja, z, unos) {
        polja.innerHTML = '<div class="dnevni-spojnice"></div>';
        const tabla = polja.firstElementChild;
        const parovi = z.levo.map((_, i) => Array.isArray(unos) ? unos[i] || '' : '');
        let aktivan = parovi.indexOf('');
        const osvezi = () => {
            z.levo.forEach((pojam, i) => {
                const levo = tabla.children[2 * i];
                const desno = tabla.children[2 * i + 1];
                levo.setAttribute('aria-pressed', String(i === aktivan));
                levo.querySelector('small').textContent = this.formatirajTekst(parovi[i]);
                const par = parovi.indexOf(z.opcije[i]);
                desno.classList.toggle('spojeno', par >= 0);
                desno.setAttribute('aria-pressed', String(par >= 0));
                desno.setAttribute('aria-label', this.formatirajTekst(par < 0 ? z.opcije[i] :
                    z.opcije[i] + ', spojeno sa ' + z.levo[par]));
            });
            this.sacuvajUnos(parovi);
        };
        z.levo.forEach((pojam, i) => {
            const levo = document.createElement('button');
            const desno = document.createElement('button');
            levo.type = desno.type = 'button';
            levo.textContent = this.formatirajTekst(pojam);
            levo.append(document.createElement('small'));
            desno.textContent = this.formatirajTekst(z.opcije[i]);
            levo.onclick = () => { aktivan = i; osvezi(); };
            desno.onclick = () => {
                if (aktivan < 0) return;
                const prethodni = parovi.indexOf(z.opcije[i]);
                if (prethodni !== -1) parovi[prethodni] = '';
                parovi[aktivan] = z.opcije[i];
                aktivan = parovi.indexOf('');
                osvezi();
            };
            tabla.append(levo, desno);
        });
        osvezi();
    },

    kartaHtml: function(z, pin, cilj) {
        const mapa = z.mapa === 'evropa' ? 'europa' : z.mapa;
        const oznaka = (klasa, tacka) => {
            const p = Pikado.procitaj(tacka);
            return p ? '<span class="' + klasa + '" style="left:' + p.x + '%;top:' + p.y + '%"></span>' : '';
        };
        return `<img draggable="false" alt="${this.escapeHtml(this.formatirajTekst(z.grad))}"
            src="assets/kviz-pikado-${encodeURIComponent(mapa)}.svg?rev=31d5cd11e387ae2a">
            ${oznaka('kviz-map-pin', pin)}${oznaka('kviz-map-target', cilj)}`;
    },

    prikaziPikado: function(polja, z, unos) {
        polja.innerHTML = '<button type="button" class="dnevni-karta"></button>';
        const karta = polja.firstElementChild;
        karta.setAttribute('aria-label', this.formatirajTekst('Lokacija ' + z.grad + '. Postavi ili prevuci pin.'));
        const pocetni = Pikado.procitaj(unos);
        const platno = document.createElement('span');
        platno.className = 'kviz-map-platno';
        platno.style.setProperty('--sirina-karte', Pikado.sirina(z.mapa, pocetni));
        platno.innerHTML = this.kartaHtml(z, { x: 50, y: 50 });
        karta.appendChild(platno);
        Pikado.povezi(karta, karta.querySelector('img'), karta.querySelector('.kviz-map-pin'),
            p => this.sacuvajUnos(p.x.toFixed(4) + ',' + p.y.toFixed(4)), pocetni,
            () => !this.izazovUToku || this.zavrsavanjeUToku || (this.rokAt > 0 && this.sadaServer() >= this.rokAt));
        this.sacuvajUnos(pocetni ? unos : '');
    },

    osveziTragove: function() {
        const z = this.dnevniPodaci.zadaci[this.indeks];
        if (!z?.tragovi) return;
        const proteklo = Math.max(0, this.sadaServer() - this.pocetakPitanja);
        const razmak = Math.min(4000, Math.max(0, this.rokAt - this.pocetakPitanja - 3000) / Math.max(1, z.tragovi.length - 1));
        document.querySelectorAll('#dnevni-aktivni-zadatak .dnevni-nagovestaj').forEach((el, i) => {
            const sakriven = proteklo < i * razmak;
            el.classList.toggle('ceka-trag', sakriven);
            el.setAttribute('aria-hidden', String(sakriven));
        });
    },

    prikaziAnagram: function(polja, z, unos) {
        const slova = z.trag.split(' ').map(s => BazaPodataka.normalizujUnos(s));
        unos = BazaPodataka.normalizujUnos(unos);
        // NJ pre N u Zrenjaninu. Stari tragovi sa N i J ostaju upotrebljivi.
        const prioritet = slova.map((_, i) => i).sort((a, b) => slova[b].length - slova[a].length);
        const redosled = [];
        polja.innerHTML = `<div class="dnevni-slaganje">
            <output aria-live="polite"></output>
            <div class="dnevni-plocice"></div>
            <button type="button" class="dnevni-reset">ISPOČETKA</button>
        </div>`;
        const mreza = polja.querySelector('.dnevni-plocice');
        mreza.style.gridTemplateColumns = 'repeat(' + Math.ceil(slova.length / Math.ceil(slova.length / 5)) + ', 1fr)';
        const prikazi = () => {
            const tekst = redosled.map(i => slova[i]).join('');
            polja.querySelector('output').textContent = redosled.map(i => this.formatirajTekst(slova[i])).join('') || '—';
            this.sacuvajUnos(tekst);
        };
        slova.forEach((slovo, i) => {
            const dugme = document.createElement('button');
            dugme.type = 'button';
            dugme.textContent = slovo;
            dugme.onclick = () => {
                dugme.disabled = true;
                redosled.push(i);
                prikazi();
            };
            mreza.appendChild(dugme);
        });
        polja.querySelector('.dnevni-reset').onclick = () => {
            redosled.length = 0;
            for (const dugme of mreza.children) dugme.disabled = false;
            prikazi();
        };
        this.primeniPismoNaElement(polja);
        while (unos) {
            const i = prioritet.find(j => !mreza.children[j].disabled && unos.startsWith(slova[j]));
            if (i === undefined) break;
            mreza.children[i].disabled = true;
            redosled.push(i);
            unos = unos.slice(slova[i].length);
        }
        // Sam prikaz ne sme skratiti sačuvani pokušaj pri promeni formata.
        if (unos) polja.querySelector('output').textContent = this.formatirajTekst(redosled.map(i => slova[i]).join('') + unos);
        else prikazi();
    },

    pokreniTajmerDoRoka: function(rokAt) {
        this.rokAt = Number(rokAt) || (this.sadaServer() + 60000);
        clearInterval(this.tajmerInterval);

        let cekaPocetak = !!this.pocetakIgreAt;
        const azuriraj = () => {
            if (cekaPocetak) {
                const proteklo = this.sadaServer() - this.pocetakIgreAt;
                if (proteklo >= 0) {
                    cekaPocetak = false;
                    if (proteklo < 1000) window.Haptika?.igra('pocetak', ['dnevni', this.kljucPokusaja]);
                }
            }
            this.preostaloVreme = this.preostaloSekundi();
            this.azurirajTajmerUI();
            this.osveziTragove();

            if (!this.preostaloVreme) this.proveriIstekVremena();
        };

        this.tajmerInterval = setInterval(azuriraj, 500);
        azuriraj();
    },

    zamrzniUnos: function(zakljucan) {
        const polja = document.querySelector('#dnevni-izazov-screen .dnevni-izazov-inputs');
        if (polja) polja.inert = zakljucan;
        if (zakljucan && typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();
    },

    proveriIstekVremena: function() {
        if (!this.izazovUToku || this.zavrsavanjeUToku || !this.rokAt) return;
        if (this.sadaServer() < this.rokAt) return;
        this.zamrzniUnos(true);
        if (!this.potvrdaUToku) this.zavrsiIzazov();
    },

    azurirajTajmerUI: function() {
        UIManager.azurirajTajmer(this.preostaloVreme, 'dnevni-tajmer', this.kljucPokusaja);
    },

    azurirajDugmePotvrde: function() {
        const z = this.dnevniPodaci.zadaci[this.indeks];
        const unos = this.odgovori[z.kljuc || z.kategorija];
        const dugme = document.getElementById('dnevni-potvrdi-unos');
        const kompletno = z.tip === 'anagram'
            ? !document.querySelector('.dnevni-plocice button:enabled')
            : Array.isArray(unos) ? unos.some(v => v.trim()) : Boolean(unos?.trim());
        const zakljucano = !this.izazovUToku || !kompletno;
        if (dugme.disabled === zakljucano && dugme.getAttribute('aria-disabled') === String(zakljucano)) return;
        dugme.disabled = zakljucano;
        dugme.setAttribute('aria-disabled', String(dugme.disabled));
    },

    potvrdiUnos: function(preskoci) {
        if (!this.izazovUToku || this.zavrsavanjeUToku) return;
        if (this.sadaServer() < this.pocetakIgreAt) return;
        if (this.sadaServer() >= this.rokAt) return this.proveriIstekVremena();
        if (!preskoci && document.getElementById('dnevni-potvrdi-unos').disabled) return;
        if (preskoci) this.sacuvajUnos('');
        if (this.indeks + 1 === this.brojZadataka()) return this.zavrsiIzazov();
        const tastaturaOtvorena = document.body.classList.contains('keyboard-open');
        KeyboardManager.hideKeyboard();
        this.indeks++;
        if (this.brojZadataka() === 7) this.potvrdiDnevnuRundu();
        this.prikaziPitanje();
        this.sacuvajPokusaj();
        if (tastaturaOtvorena) document.querySelector('#dnevni-izazov-polja input')?.click();
    },

    potvrdiDnevnuRundu: function() {
        const pokusaj = this.dnevniPodaci;
        const zahtev = this.pozoviServer('dnevniIzazovPotvrdi', {
            datumId: pokusaj.datumId, treningId: pokusaj.treningId,
            pocetakIgreAt: this.pocetakIgreAt, brojPotvrda: this.indeks,
            odgovori: { ...this.odgovori }
        }, 2500).then(odgovor => {
            if (pokusaj !== this.dnevniPodaci || !odgovor.uspeh || odgovor.rokAt <= this.rokAt) return;
            const dodatak = (odgovor.rokAt - this.rokAt) / 1000;
            pokusaj.rokAt = this.rokAt = odgovor.rokAt;
            if (this.izazovUToku && this.sadaServer() < this.rokAt) this.zamrzniUnos(false);
            this.preostaloVreme = this.preostaloSekundi();
            this.azurirajTajmerUI();
            const bonus = document.getElementById('dnevni-bonus-vreme');
            if (bonus) {
                bonus.textContent = this.formatirajTekst('+' + dodatak + ' s');
                clearTimeout(this.bonusTajmer);
                this.bonusTajmer = setTimeout(() => { bonus.textContent = ''; }, 1700);
            }
        }).catch(() => {
            // Sledeća potvrda šalje i prethodne odgovore. Rok određuje samo server.
        }).finally(() => {
            if (this.potvrdaUToku !== zahtev) return;
            this.potvrdaUToku = null;
            this.proveriIstekVremena();
        });
        this.potvrdaUToku = zahtev;
    },

    zakljucajPolja: function() {
        document.querySelectorAll('#dnevni-izazov-screen :is(input, button)').forEach(el => el.disabled = true);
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
        const sync = typeof SinhronizacijaManager === 'undefined' ? null : SinhronizacijaManager;
        if (typeof odgovor.dukati === 'number' && typeof RiznicaManager !== 'undefined'
            && !(odgovor.revizija < sync?.revizijaSalda)) {
            if (sync && Number.isInteger(odgovor.revizija)) sync.revizijaSalda = odgovor.revizija;
            RiznicaManager.dukati = RiznicaManager.normalizujDukate(odgovor.dukati, RiznicaManager.dukati);
            RiznicaManager.snimiStanje();
        }

        if (odgovor.kvartal && typeof KvartalniNivoManager !== 'undefined') {
            KvartalniNivoManager.primiMojePodatke(odgovor.kvartal);
        }
    },

    zavrsiIzazov: async function() {
        const sesija = this.sesija;
        if (this.zavrsavanjeUToku || !this.dnevniPodaci) return;

        this.zavrsavanjeUToku = true;
        this.izazovUToku = false;
        if (this.rokAt && this.sadaServer() >= this.rokAt) {
            this.preostaloVreme = 0;
            this.azurirajTajmerUI();
        }
        clearInterval(this.tajmerInterval);
        this.tajmerInterval = null;
        this.zakljucajPolja();

        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        try {
            if (this.potvrdaUToku) await this.potvrdaUToku;
            if (sesija !== this.sesija) return;
            const odgovor = await this.pozoviServer('dnevniIzazovZavrsi', {
                datumId: this.dnevniPodaci.datumId,
                treningId: this.dnevniPodaci.treningId,
                odgovori: { ...this.odgovori }
            });
            if (sesija !== this.sesija) return;

            if (odgovor.kod === 'DNEVNI_TRENING_NEVAZECI' || odgovor.kod === 'DNEVNI_DATUM_NEVAZECI') {
                this.zavrsavanjeUToku = false;
                UIManager.prikaziObavestenje(Termini.rezimi.dnevni.naziv, 'Ovaj pokušaj više nije aktivan.',
                    () => UIManager.prikaziEkran('main-menu'), 'Nazad u meni');
                return;
            }
            if (!odgovor.uspeh) {
                throw new Error(odgovor.kod || 'DNEVNI_ZAVRSETAK_NEUSPEO');
            }

            this.primeniServerStanje(odgovor);
            try { this.obrisiNacrtDnevnog(); } catch { /* Nema lokalne sesije. */ }
            const rezultat = { ...odgovor.rezultat, duplikat: odgovor.duplikat || odgovor.rezultat?.duplikat };
            this.poslednjiRezultat = rezultat;
            this.obojiPoljaPoServeru(rezultat.provera);
            this.azurirajLokalneNagrade(odgovor);
            const prikaziKosovoPoruku = this.prikaziKosovoPorukuAkoTreba();

            clearTimeout(this.tajmerRezimea);
            this.tajmerRezimea = setTimeout(
                () => {
                    this.tajmerRezimea = null;
                    if (sesija === this.sesija) this.prikaziRezimeDnevnogIzazova(rezultat);
                },
                prikaziKosovoPoruku && typeof KosovoPorukaManager !== 'undefined'
                    ? KosovoPorukaManager.vremePreRezimea
                    : 900
            );
        } catch (error) {
            if (sesija !== this.sesija) return;
            this.zavrsavanjeUToku = false;
            UIManager.prikaziObavestenje(
                Termini.rezimi.dnevni.naziv,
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
        const dnevniNiz = ukupnoTacnih ? Math.max(0, Number(rezultat.dnevniNiz) || 0) : 0;
        const x2Preuzet = Boolean(rezultat.x2Preuzet);
        const x2BonusDukata = Math.max(0, Number(rezultat.x2BonusDukata) || 0);
        const ukupnoDukata = Math.max(
            osvojenoDukata + x2BonusDukata,
            Number(rezultat.ukupnoDukata) || 0
        );

        const broj = this.brojZadataka();
        let poruka = `Rešene runde <b>${ukupnoTacnih}/${broj}</b><br>`;

        if (!rezultat.trening) {
            let dan = dnevniNiz + 1;
            while (dan % 3 && dan % 7) dan++;
            const bonus = dan % 14 === 0 ? 150 : dan % 7 === 0 ? 75 : 30;
            poruka += `${rezultat.samoUkupno ? 'Koraci samo za sva vremena' : 'Koraci za Put'}: <b>+${ukupnoTacnih}</b> · Niz: <b>${dnevniNiz}</b><br>`;
            if (rezultat.prekinutNiz) poruka += 'Prethodni niz je prekinut.<br>';
            poruka += `Sledeći bonus za niz: ${dan}. dan (+${bonus})<br>`;
            const datum = this.dnevniPodaci?.datumId;
            if (datum) {
                const utc = Date.parse(datum + 'T00:00:00Z') + 86400000;
                const zona = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Belgrade', hour: '2-digit', hourCycle: 'h23' });
                const ponoc = utc - Number(zona.format(utc)) * 3600000;
                const min = Math.ceil((ponoc - this.sadaServer()) / 60000);
                poruka += min > 0 ? `Novi izazov za ${Math.floor(min / 60)} h ${min % 60} min (00:00, Beograd)<br>`
                    : 'Novi izazov je dostupan.<br>';
            }
        }
        if (rezultat.trening) {
            poruka += 'Trening je završen. Tvoj dnevni rezultat ostaje sačuvan.';
        } else if (osvojenoDukata > 0) {
            if (ukupnoTacnih === 0) {
                poruka += 'Delimični pogoci donose dukate. Za korak i nastavak niza reši bar jednu celu rundu.<br>';
            }
            if (bonusPerfektno > 0) {
                poruka += `Bonus za ${broj}/${broj}: <b style="color:#38ef7d;">+${bonusPerfektno}</b><br>`;
            }
            if (bonusDnevniNiz > 0) {
                poruka += `Dnevni niz (${Termini.broj(dnevniNiz, 'dan')}): <b style="color:#38ef7d;">+${bonusDnevniNiz}</b><br>`;
            }
            poruka += `Osvojena nagrada: <br><b style="color:#f5af19; font-size:1.5rem; text-shadow: 0 0 10px rgba(245,175,25,0.4);">+${osvojenoDukata} <img class="dukat-ikona" src="assets/dukat-clay-3d.png" alt="${Termini.oblik(osvojenoDukata, 'dukat')}"></b>`;

            if (x2Preuzet) {
                poruka += `<span class="dnevni-result-total">Bonus ×2: <b>+${x2BonusDukata}</b><br>Ukupno: <b style="white-space:nowrap">${ukupnoDukata} <img class="dukat-ikona" src="assets/dukat-clay-3d.png" alt="${Termini.oblik(ukupnoDukata, 'dukat')}"></b></span>`;
            } else {
                poruka += `
                    <span class="dnevni-result-actions">
                        <button type="button" id="dnevni-x2-btn" class="dnevni-result-x2-btn">
                            <img class="filmska-klapa-ikona" src="assets/filmska-klapa-clay-3d.png" alt="" decoding="async">
                            <span>Nagrada ×2</span>
                        </button>
                    </span>
                `;
            }
        } else {
            poruka += rezultat.razlog === "isteklo_vreme"
                ? `Vreme je isteklo. Vrati se sutra za novi izazov.`
                : `Ovog puta nema osvojenih dukata. Više sreće sutra!`;
        }

        poruka += `<span id="dnevni-x2-status" class="dnevni-result-status">${this.escapeHtml(statusTekst || "")}</span>`;
        if (this.ponavljanjeDozvoljeno) {
            poruka += '<button type="button" id="dnevni-ponovi" class="dnevni-result-x2-btn">Igraj ponovo · Trening</button>';
        }
        return poruka;
    },

    poveziDnevniX2Dugme: function() {
        const ponovi = document.getElementById('dnevni-ponovi');
        if (ponovi) ponovi.onclick = () => {
            if (this.x2PreuzimanjeUToku || this.ucitavanje) return;
            UIManager.zatvoriObavestenje();
            this.otvoriEkran(true);
        };
        const dugme = document.getElementById('dnevni-x2-btn');
        if (!dugme) return;

        const datum = this.datumRezimea;
        const dostupno = typeof TokeniManager !== 'undefined' && TokeniManager.dostupanDnevniBonus(datum);
        dugme.disabled = this.x2PreuzimanjeUToku || !dostupno;
        if (typeof TokeniManager !== 'undefined' && TokeniManager.nagrade().some(p => p.vrsta === 'dnevni' && p.cilj === datum))
            dugme.textContent = 'Potvrdi bonus ×2 bez nove reklame';
        if (!dostupno && !document.getElementById('dnevni-x2-status')?.textContent)
            this.postaviDnevniX2Status('Bonus ×2 trenutno nije dostupan. Otvori rezultat ponovo kada se veza uspostavi.', true);
        if (ponovi) ponovi.disabled = this.x2PreuzimanjeUToku;
        dugme.addEventListener('click', () => this.duplirajDnevnuNagradu());
    },

    postaviDnevniX2Status: function(tekst, zauzeto = false) {
        const ponovi = document.getElementById('dnevni-ponovi');
        if (ponovi) ponovi.disabled = zauzeto;
        const status = document.getElementById('dnevni-x2-status');
        const dugme = document.getElementById('dnevni-x2-btn');
        if (status) status.textContent = this.formatirajTekst(tekst || "");
        if (dugme) dugme.disabled = Boolean(zauzeto);
    },

    osveziDnevniRezultatModal: function(rezultat, statusTekst = "", novaPotvrda = false) {
        this.poslednjiRezultat = {
            ...(this.poslednjiRezultat || {}),
            ...(rezultat || {})
        };

        const porukaEl = document.getElementById('modal-message');
        if (!porukaEl?.querySelector('#dnevni-x2-status')) return;

        porukaEl.innerHTML = this.napraviRezultatPoruku(this.poslednjiRezultat, statusTekst);
        this.primeniPismoNaElement(porukaEl);
        if (novaPotvrda && UIManager.prviPrikaz?.('dnevni-x2', this.datumRezimea) !== false)
            porukaEl.querySelector('.dukat-ikona')?.classList.add('nova-nagrada');
        this.poveziDnevniX2Dugme();
    },

    obradiDnevniBonus(o, datumId, profil, potvrda) {
        if (!profil || profil !== TokeniManager.vlasnik || o?.playerId !== profil || o.datumId !== datumId) return false;
        const isti = this.dnevniPodaci?.datumId === datumId && !this.dnevniPodaci.treningId;
        const prikazan = this.datumRezimea === datumId && !this.poslednjiRezultat?.trening &&
            !this.izazovUToku && !this.zavrsavanjeUToku && !this.dnevniPodaci?.treningId;
        if (!o.uspeh) {
            if (o.trajno !== true) return false;
            TokeniManager.potvrdiNagradu(potvrda);
            if (prikazan && !this.poslednjiRezultat?.x2Preuzet)
                this.postaviDnevniX2Status('Potvrda nije prihvaćena. Ponovo otvori rezultat.');
            return true;
        }
        const r = o.rezultat;
        if (r?.x2Preuzet !== true || !Number.isSafeInteger(r.x2BonusDukata) || r.x2BonusDukata < 1 ||
            !Number.isSafeInteger(o.dukati) || !Number.isInteger(o.revizija)) return false;
        const novaPotvrda = prikazan && !o.duplikat && !this.poslednjiRezultat?.x2Preuzet;
        this.azurirajLokalneNagrade(o);
        if (isti && this.dnevniPodaci.odigrano) {
            if (this.dnevniPodaci.rezultat) Object.assign(this.dnevniPodaci.rezultat, r);
            else Object.assign(this.dnevniPodaci, { x2Preuzet: true, x2BonusDukata: r.x2BonusDukata, ukupnoDukata: r.ukupnoDukata });
            this.snimiStanje();
        }
        TokeniManager.potvrdiNagradu(potvrda);
        if (prikazan) {
            if (novaPotvrda) window.Zvuci?.pusti('nagrada', ['dnevni-x2', datumId]);
            this.osveziDnevniRezultatModal(r, novaPotvrda ? 'Nagrada je udvostručena.' : 'Bonus je već preuzet.', novaPotvrda);
        }
        return true;
    },

    duplirajDnevnuNagradu() {
        const datumId = this.datumRezimea, r = this.poslednjiRezultat;
        if (this.x2PreuzimanjeUToku || !datumId || r?.trening || !r?.osvojenoDukata || r.x2Preuzet ||
            this.dnevniPodaci?.treningId || this.dnevniPodaci?.datumId !== datumId) return;
        if (typeof TokeniManager === 'undefined' || !TokeniManager.dostupanDnevniBonus(datumId))
            return this.postaviDnevniX2Status('Bonus ×2 trenutno nije dostupan.');
        const profil = TokeniManager.vlasnik, sesija = this.sesija, tokenSesija = TokeniManager.sesija;
        const sync = typeof SinhronizacijaManager === 'undefined' ? null : SinhronizacijaManager;
        const generacija = sync?.generacijaProfila;
        const aktivan = () => sesija === this.sesija && profil === TokeniManager.vlasnik &&
            tokenSesija === TokeniManager.sesija && sync?.generacijaProfila === generacija;
        const zavrsi = poruka => {
            if (!aktivan()) return;
            this.x2PreuzimanjeUToku = false;
            if (poruka && this.datumRezimea === datumId && !this.poslednjiRezultat?.x2Preuzet)
                this.osveziDnevniRezultatModal({}, poruka);
        };
        const upisi = async ({ potvrda, nagradaDodeljena }) => {
            if (!aktivan()) return;
            if (!potvrda?.id || nagradaDodeljena !== true) return zavrsi('Nagrada nije potvrđena.');
            this.postaviDnevniX2Status('Upisujemo nagradu ×2…', true);
            try {
                const o = await this.pozoviServer('dnevniIzazovDuplirajNagradu', {
                    datumId, playerId: profil, nagradaDodeljena, potvrda
                });
                if (!aktivan()) return;
                this.x2PreuzimanjeUToku = false;
                if (this.obradiDnevniBonus(o, datumId, profil, potvrda)) return;
            } catch { /* Potvrda ostaje u redu do odgovora servera. */ }
            zavrsi('Upis čeka potvrdu. Pokušaj ponovo bez nove reklame.');
        };
        this.x2PreuzimanjeUToku = true;
        const ranije = TokeniManager.nagrade().find(p => p.cilj === datumId && p.vrsta === 'dnevni');
        if (ranije) return upisi({ potvrda: ranije.potvrda, nagradaDodeljena: true });
        this.postaviDnevniX2Status('Pripremamo reklamu za nagradu…', true);
        if (!TokeniManager.prikaziReklamu('rewarded', {
            naslov: this.formatirajTekst('DNEVNA NAGRADA ×2'),
            opis: this.formatirajTekst('Odgledaj reklamu do kraja da udvostručiš dnevnu nagradu.'),
            zahtevaPotvrdu: true, vrsta: 'dnevni', cilj: datumId, samoPotvrdjenaNagrada: true,
            onUspeh: upisi, onNeuspeh: poruka => zavrsi(poruka || 'Reklama nije završena.')
        })) zavrsi('Reklama trenutno nije dostupna.');
    },

    prikaziRezimeDnevnogIzazova: function(rezultat) {
        this.datumRezimea = this.dnevniPodaci?.datumId;
        this.zavrsavanjeUToku = false;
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
        if (!rezultat?.duplikat) window.Zvuci?.pusti(ukupnoTacnih === 7 ? 'pobeda' : 'kraj',
            ['dnevni', rezultat?.trening ? this.kljucPokusaja : this.datumRezimea]);

        if (kartica) {
            const redovi = zadaci.map((zadatak, index) => {
                const stavka = proveraPoIndeksu.get(index) || {};
                const tacno = Boolean(stavka.tacno);
                const izvorno = s => `<bdi data-zadrzi-izvorno-pismo="true">${this.escapeHtml(s)}</bdi>`;
                const resenje = s => izvorno(UIManager.resenjeZaPrikaz(s));
                const unos = stavka.odgovor || '—';
                const odgovor = ['anagram','uljez','spojnice'].includes(zadatak.tip) ? resenje(unos) : izvorno(unos);
                const naziv = zadatak.tip ? stavka.resenje :
                    UIManager.nazivIzBaze(zadatak.kategorija || zadatak.id, tacno, unos, zadatak.slovo);
                const kategorijaHtml = zadatak.tip ? this.escapeHtml(Termini.dnevnaRunda(zadatak)) : this.renderujKategoriju(
                    zadatak,
                    'category-label category-label--daily-summary'
                );
                const delimicno = !tacno && stavka.tacnih > 0;
                const prazno = !tacno && !delimicno && !stavka.pin && !stavka.stavke?.some(s => s.odgovor && s.odgovor !== '—')
                    && ['—','-',''].includes(String(unos).trim());
                const detalji = stavka.stavke ? `<details class="dnevni-detalji">
                    <summary>Pregled odgovora</summary>
                    ${stavka.stavke.map(s => `<div><span role="img" aria-label="${s.tacno ? 'Tačno' : !s.odgovor || s.odgovor === '—' ? 'Bez odgovora' : 'Netačno'}">${s.tacno ? '✓' : !s.odgovor || s.odgovor === '—' ? '—' : '✗'}</span> ${s.levo ? this.escapeHtml(s.levo) + ' → ' : ''}${(zadatak.tip === 'spojnice' ? resenje : izvorno)(s.odgovor || '—')}
                        ${!s.tacno && s.resenje ? ' · Tačno: ' + resenje(s.resenje) : ''}</div>`).join('')}
                    ${stavka.primeri ? '<div>Primeri: ' + stavka.primeri.map(resenje).join(', ') + '</div>' : ''}
                </details>` : '';

                return `
                    <div class="solo-answer-row ${tacno ? 'is-correct' : delimicno ? 'is-partial' : 'is-wrong'}">
                        <span class="solo-answer-category">${kategorijaHtml}</span>
                        <span class="solo-answer-value">${stavka.cilj ? `<span class="dnevni-karta">${this.kartaHtml(zadatak, stavka.pin, stavka.cilj)}</span>` : odgovor}${zadatak.tip ? '' : UIManager.oznakaGradaHtml(zadatak.kategorija || zadatak.id, tacno, stavka.odgovor, zadatak.slovo)}
                            ${naziv && (!tacno || UIManager.resenjeZaPrikaz(naziv) !== unos) ? `<small class="dnevni-resenje">Tačno: ${resenje(naziv)}</small>` : ''}
                        </span>
                        ${prazno ? '<span class="solo-answer-status" role="img" aria-label="Bez odgovora">—</span>' :
                            delimicno ? '<span class="solo-answer-status" role="img" aria-label="Delimično">◐ Delimično</span>' : `<span class="solo-answer-status" role="img" aria-label="${tacno ? 'Tačno' : 'Netačno'}">
                            <i class="${tacno ? 'potvrdi-ikona' : 'otkazi-ikona'}" aria-hidden="true"></i>
                            <span class="solo-answer-status-text">${tacno ? 'TAČNO' : 'NETAČNO'}</span>
                        </span>`}
                        ${detalji}
                    </div>
                `;
            }).join('');

            const opis = this.poslednjiRezultat.razlog === 'isteklo_vreme'
                ? 'Vreme je isteklo'
                : 'Odgovori su provereni';
            kartica.innerHTML = `
                <h3>${Termini.rezimi.dnevni.naziv.toUpperCase()}</h3>
                <p class="solo-summary-count">
                    <span>${opis}</span>
                    <span>Rešeno <b>${ukupnoTacnih}/${this.brojZadataka()}</b></span>
                </p>
                <div class="solo-answer-review">${redovi}</div>
            `;
            this.primeniPismoNaElement(kartica);
        }

        if (dugmeDalje) {
            const novoDugme = dugmeDalje.cloneNode(true);
            dugmeDalje.replaceWith(novoDugme);
            novoDugme.addEventListener('click', () => {
                if (novoDugme.disabled || this.x2PreuzimanjeUToku) return;
                novoDugme.disabled = true;
                this.prikaziRezultat(this.poslednjiRezultat);
            });
        }

        UIManager.prikaziEkran('dnevni-rezime-screen');
        if (!rezultat?.duplikat && ukupnoTacnih === 7) {
            UIManager.proslaviIshod?.(document.getElementById('dnevni-rezime-screen'), 'dnevni',
                rezultat.trening ? this.kljucPokusaja : this.datumRezimea);
        }
    },

    prikaziRezultat: function(rezultat) {
        UIManager.skloniIshod?.();
        const novaNagrada = rezultat?.osvojenoDukata > 0 && !rezultat.duplikat && !rezultat.trening &&
            UIManager.prviPrikaz?.('dnevni-dukat', this.datumRezimea) !== false;
        if (novaNagrada) window.Zvuci?.pusti('nagrada', ['dnevna-nagrada', this.datumRezimea]);
        this.poslednjiRezultat = rezultat || {};
        this.x2PreuzimanjeUToku = false;
        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        UIManager.prikaziObavestenje(
            Termini.rezimi.dnevni.naziv,
            this.napraviRezultatPoruku(this.poslednjiRezultat),
            () => {
                UIManager.prikaziEkran('main-menu');
            },
            "Nazad u meni"
        );
        if (novaNagrada) document.querySelector('#modal-message .dukat-ikona')?.classList.add('nova-nagrada');
        this.poveziDnevniX2Dugme();
    }
};

document.addEventListener('DOMContentLoaded', () => {
    DnevniIzazovManager.init();
});
