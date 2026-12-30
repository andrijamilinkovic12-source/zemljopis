// trofeji.js - Menadžer za praćenje dostignuća van samog kviza.

const TrofejiManager = {
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,

    // Slike ne ulaze u sačuvani napredak igrača.
    ikone: {
        r1: 'dijamant-clay-3d.png',
        r2: 'zvezda-dostignuca-clay-3d-192.png',
        r3: 'sobe-mat/riznica.png?v=2',
        r4: 'riznica-teme-clay-3d-navy-v2.png',
        r5: 'riznica-efekti-clay-3d-navy-v2.png',
        r6: 'riznica-tastature-clay-3d-navy-v2.png',
        d1: 'medalja-bronzana-clay-3d.png',
        d2: 'medalja-srebrna-clay-3d.png',
        d3: 'medalja-zlatna-clay-3d.png'
    },

    // Nagrade ne prelaze cenu najjeftinijeg artikla u Riznici (300 dukata).
    // Tako trofej ubrzava napredak, ali ne preskače sledeći cenovni nivo.
    podaci: [
        // KATEGORIJA: Riznica
        { id: 'r1', tip: 'kupljeni_artikli', naziv: 'Prvi dragulj', opis: 'Kupi prvi predmet u Riznici.', uslov: 1, napredak: 0, preuzeto: false, nagrada: 25 },
        { id: 'r2', tip: 'kupljeni_artikli', naziv: 'Mali kolekcionar', opis: 'Kupi 5 predmeta u Riznici.', uslov: 5, napredak: 0, preuzeto: false, nagrada: 75 },
        { id: 'r3', tip: 'kupljeni_artikli', naziv: 'Čuvar riznice', opis: 'Kupi 12 predmeta u Riznici.', uslov: 12, napredak: 0, preuzeto: false, nagrada: 175 },
        { id: 'r4', tip: 'kupljene_teme', naziv: 'Menjač pejzaža', opis: 'Otključaj 3 teme igre.', uslov: 3, napredak: 0, preuzeto: false, nagrada: 60 },
        { id: 'r5', tip: 'kupljeni_efekti', naziv: 'Majstor proslave', opis: 'Otključaj 3 efekta pobede.', uslov: 3, napredak: 0, preuzeto: false, nagrada: 70 },
        { id: 'r6', tip: 'kupljene_tastature', naziv: 'Stil slova', opis: 'Otključaj 3 izgleda tastature.', uslov: 3, napredak: 0, preuzeto: false, nagrada: 90 },

        // KATEGORIJA: Štednja — meri se trenutno stanje, ne rezultat kviza.
        { id: 'd1', tip: 'dukati', naziv: 'Štediša', opis: 'Imaj 1.000 dukata na stanju.', uslov: 1000, napredak: 0, preuzeto: false, nagrada: 40 },
        { id: 'd2', tip: 'dukati', naziv: 'Domaćin', opis: 'Imaj 5.000 dukata na stanju.', uslov: 5000, napredak: 0, preuzeto: false, nagrada: 120 },
        { id: 'd3', tip: 'dukati', naziv: 'Tajkun', opis: 'Imaj 10.000 dukata na stanju.', uslov: 10000, napredak: 0, preuzeto: false, nagrada: 300 }
    ],

    // Poredi samo serverske snimke. Prijava postavlja polazno stanje bez najave.
    potvrdiTrofeje(profil, stanje, prijava = false) {
        if (!profil) return;
        if (!this.najava || this.najava.profil !== profil) {
            this.otkaziNajavu();
            this.najava = { profil, poznati: new Set(), cekaju: new Set() };
        }
        const red = this.najava;
        // Stariji profil može već imati saldo i kupovine bez izračunatih trofeja.
        if (prijava && stanje.riznica && typeof RiznicaManager !== 'undefined') {
            const vrednosti = this.vrednostiRiznice();
            for (const t of this.podaci) {
                if (vrednosti[t.tip] >= t.uslov) red.poznati.add(t.id);
            }
        }
        for (const t of this.podaci) {
            const zapis = stanje.trofeji?.find?.(x => x?.id === t.id);
            if (zapis?.preuzeto) red.cekaju.delete(t.id);
            if (!zapis?.preuzeto && !(zapis?.napredak >= t.uslov)) continue;
            if (!prijava && !zapis.preuzeto && !red.poznati.has(t.id)) {
                red.cekaju.add(t.id);
                red.osvezeno = false;
            }
            red.poznati.add(t.id);
        }
        if (red.cekaju.size && !red.tajmer) this.zakaziNajavu(red);
    },

    otkaziNajavu() {
        if (this.najava) clearTimeout(this.najava.tajmer);
        this.najava = null;
    },

    zakaziNajavu(red) {
        red.tajmer = setTimeout(() => {
            red.tajmer = null;
            const aktivan = () => this.najava === red && SinhronizacijaManager.spreman
                && SinhronizacijaManager.playerId === red.profil;
            if (!aktivan() || !red.cekaju.size) return;
            if (document.querySelector('#trofeji-main-screen.active') && !red.osvezeno) {
                this.osveziPrikaz();
                red.osvezeno = true;
            }
            if (document.hidden || this.otvaranjeUToku
                || !document.querySelector('#main-menu.active, #riznica-screen.active')
                || document.querySelector('dialog[open], [role="dialog"].active, .modal-overlay.active, .door-overlay.active, .circle-overlay.active, .final-ranking-overlay.active, .ad-preview-overlay.active')
                || (typeof Game !== 'undefined' && Game.rundaUToku)
                || (typeof DnevniIzazovManager !== 'undefined' && DnevniIzazovManager.izazovUToku)) {
                this.zakaziNajavu(red);
                return;
            }
            const nazivi = this.podaci.filter(t => red.cekaju.has(t.id)).map(t => t.naziv);
            red.cekaju.clear();
            UIManager.prikaziPotvrdu(nazivi.length === 1 ? 'Novi trofej!' : 'Novi trofeji!',
                nazivi.join('<br>') + (nazivi.length === 1 ? '<br>Preuzmi nagradu' : '<br>Preuzmi nagrade') + ' u Sobi trofeja.',
                () => { if (aktivan()) this.otvoriEkran(); },
                'Pogledaj trofeje', 'Kasnije', { ikona: 'assets/pehar-clay-3d.png' });
        }, 800);
    },

    resetujProfil() {
        this.otkaziNajavu();
        this.stariZapisi = [];
        for (const trofej of this.podaci) {
            trofej.napredak = 0;
            trofej.preuzeto = false;
        }
    },

    init: function() {
        this.stariZapisi = [];
        const sacuvano = localStorage.getItem('zemljopis_trofeji');
        if (sacuvano) {
            try {
                const parsirano = JSON.parse(sacuvano);
                if (Array.isArray(parsirano)) {
                    parsirano.forEach(sacuvanaStavka => {
                        if (!sacuvanaStavka) return;
                        const orgStavka = this.podaci.find(s => s.id === sacuvanaStavka.id);
                        if (!orgStavka) {
                            if (sacuvanaStavka.id) this.stariZapisi.push(sacuvanaStavka);
                            return;
                        }
                        if (Number.isFinite(sacuvanaStavka.napredak)) orgStavka.napredak = sacuvanaStavka.napredak;
                        if (typeof sacuvanaStavka.preuzeto === 'boolean') orgStavka.preuzeto = sacuvanaStavka.preuzeto;
                    });
                }
            } catch (greska) {
                console.warn('Sačuvani trofeji nisu ispravni:', greska);
            }
        }
        this.proveriRiznicu();
    },

    snimiStanje: function() {
        localStorage.setItem('zemljopis_trofeji', JSON.stringify([...this.podaci, ...(this.stariZapisi || [])]));
        if (typeof SinhronizacijaManager !== 'undefined') SinhronizacijaManager.zakaziSlanje();
    },

    azurirajNapredakNaVrednost: function(tip, vrednost) {
        let promena = false;
        const bezbednaVrednost = Math.max(0, Number(vrednost) || 0);

        this.podaci.forEach(trofej => {
            if (trofej.tip !== tip || trofej.preuzeto || bezbednaVrednost <= trofej.napredak) return;
            trofej.napredak = Math.min(trofej.uslov, bezbednaVrednost);
            promena = true;
        });
        return promena;
    },

    vrednostiRiznice() {
        const podaci = RiznicaManager.podaci || {};
        const brojKupljenih = kategorija => (podaci[kategorija] || []).filter(artikal => artikal.cena > 0 && artikal.kupljeno).length;
        const teme = brojKupljenih('teme'), efekti = brojKupljenih('efekti'), tastature = brojKupljenih('tastature');
        return {
            kupljeni_artikli: teme + efekti + tastature,
            kupljene_teme: teme, kupljeni_efekti: efekti, kupljene_tastature: tastature,
            dukati: RiznicaManager.dukati
        };
    },

    proveriRiznicu() {
        if (typeof RiznicaManager === 'undefined') return;
        let promena = false;
        Object.entries(this.vrednostiRiznice()).forEach(([tip, vrednost]) => {
            promena = this.azurirajNapredakNaVrednost(tip, vrednost) || promena;
        });
        if (promena) this.snimiStanje();
    },

    otvoriEkran: function() {
        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;
        if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();
        this.proveriRiznicu();
        this.osveziPrikaz();
        this.prikaziIntro(() => {
            UIManager.prikaziEkran('trofeji-main-screen');
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('trofeji-intro-overlay');
        window.Animacije.soba(this, overlay, '--trofeji-intro-ms', callback);
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('trofeji-main-screen');
        if (!ekran) return;
        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('trofeji-entering');
        void ekran.offsetWidth;
        ekran.classList.add('trofeji-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('trofeji-entering'), 720);
    },

    osveziPrikaz: function() {
        const kontejner = document.getElementById('trofeji-sadrzaj');
        if (!kontejner) return;
        kontejner.innerHTML = '<div id="put-trofeji"></div>' + this.podaci.map(trofej => {
            const zavrsen = trofej.napredak >= trofej.uslov;
            const procenat = Math.min((trofej.napredak / trofej.uslov) * 100, 100);
            const akcija = zavrsen && !trofej.preuzeto
                ? `<button type="button" class="trofej-preuzmi" onclick="TrofejiManager.preuzmiNagradu('${trofej.id}')">Preuzmi +${trofej.nagrada} <img class="dukat-ikona" src="assets/dukat-clay-3d.png" alt="${Termini.oblik(trofej.nagrada, 'dukat')}"></button>`
                : trofej.preuzeto
                    ? '<span class="status-zavrseno trofej-status-zavrsen"><i class="potvrdi-ikona" aria-hidden="true"></i> Završeno</span>'
                    : `<span class="trofej-nagrada">${trofej.nagrada} <img class="dukat-ikona" src="assets/dukat-clay-3d.png" alt="${Termini.oblik(trofej.nagrada, 'dukat')}"></span>`;
            return `<article class="trofej-kartica${zavrsen ? ' je-otkljucan' : ''}${trofej.preuzeto ? ' je-preuzet' : ''}">
                <div class="trofej-kartica-zaglavlje">
                    <img class="trofej-ikona" src="assets/${this.ikone[trofej.id] || 'pehar-clay-3d.png'}" alt="" decoding="async" fetchpriority="low">
                    <div class="trofej-kartica-info">
                        <h4 class="trofej-naziv">${trofej.naziv}</h4>
                        <p class="trofej-opis">${trofej.opis}</p>
                    </div>
                    <div class="trofej-akcija">${akcija}</div>
                </div>
                <div class="trofej-napredak-red"><div class="trofej-napredak" role="progressbar" aria-label="Napredak: ${trofej.naziv}" aria-valuemin="0" aria-valuemax="${trofej.uslov}" aria-valuenow="${trofej.napredak}"><span class="trofej-napredak-popuna${zavrsen ? ' zavrsen' : ''}" style="width: ${procenat}%;"></span></div><span class="trofej-napredak-vrednost">${trofej.napredak}/${trofej.uslov}</span></div>
            </article>`;
        }).join('');
        if (typeof Kolekcije !== 'undefined') Kolekcije.osvezi();
    },

    preuzmiNagradu: function(trofejId) {
        const trofej = this.podaci.find(t => t.id === trofejId);
        if (!trofej || trofej.napredak < trofej.uslov || trofej.preuzeto) return;
        SinhronizacijaManager.zatraziOperaciju('trofeji', trofejId);
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = TrofejiManager.podaci;
else document.addEventListener('DOMContentLoaded', () => TrofejiManager.init());
