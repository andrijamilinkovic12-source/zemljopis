// riznica.js - Upravljanje prodavnicom i dukatima

const RiznicaManager = {
    dukati: 500, // Početni poklon za novi profil.
    aktivnaKategorija: 'teme', // Defaultna je sada teme
    besplatanTestRezim: false,
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,

    podaci: {
        teme: [
            { id: 'tema_drzava', naziv: 'Država', cena: 0, kupljeno: true, opremljeno: true, slikaTeme: 'assets/riznica-tema-drzava-clay-3d.png' },
            { id: 'tema_grad', naziv: 'Grad', cena: 1000, kupljeno: false, opremljeno: false, slikaTeme: 'assets/riznica-tema-grad-clay-3d.png' },
            { id: 'tema_okean', naziv: 'Reka', cena: 800, kupljeno: false, opremljeno: false, slikaTeme: 'assets/riznica-tema-reka-clay-3d.png' },
            { id: 'tema_planina', naziv: 'Planina', cena: 900, kupljeno: false, opremljeno: false, slikaTeme: 'assets/riznica-tema-planina-clay-3d.png' },
            { id: 'tema_biljka', naziv: 'Biljka', cena: 850, kupljeno: false, opremljeno: false, slikaTeme: 'assets/riznica-tema-biljka-clay-3d.png' },
            { id: 'tema_zivotinja', naziv: 'Životinja', cena: 0, kupljeno: true, opremljeno: false, slikaTeme: 'assets/riznica-tema-zivotinja-clay-3d.png' },
            { id: 'tema_predmet', naziv: 'Predmet', cena: 850, kupljeno: false, opremljeno: false, slikaTeme: 'assets/riznica-tema-predmet-clay-3d.png' }
        ],
        efekti: [
            { id: 'ef_nista', naziv: 'Bez efekta', cena: 0, kupljeno: true, opremljeno: true, slika: 'assets/riznica-efekat-nista-clay-3d-v2.png' },
            { id: 'ef_konfete', naziv: 'Konfete pobede', cena: 300, kupljeno: false, opremljeno: false, slika: 'assets/riznica-efekat-konfete-clay-3d-v2.png' },
            { id: 'ef_vatromet', naziv: 'Vatromet', cena: 800, kupljeno: false, opremljeno: false, slika: 'assets/riznica-efekat-vatromet-clay-3d-v2.png' },
            { id: 'ef_zvezdana_prasina', naziv: 'Zvezdana prašina', cena: 600, kupljeno: false, opremljeno: false, slika: 'assets/riznica-efekat-zvezdana-prasina-clay-3d-v2.png' },
            { id: 'ef_snezna_mecava', naziv: 'Snežna mećava', cena: 750, kupljeno: false, opremljeno: false, slika: 'assets/riznica-efekat-snezna-mecava-clay-3d-v2.png' },
            { id: 'ef_munje', naziv: 'Električne munje', cena: 1000, kupljeno: false, opremljeno: false, slika: 'assets/riznica-efekat-munje-clay-3d-v2.png' }
        ],
        tastature: [
            { id: 'tastatura_izvorna', naziv: 'Izvorna', cena: 0, kupljeno: true, opremljeno: true, skin: 'izvorna' },
            { id: 'tastatura_zalazak', naziv: 'Zalazak', cena: 450, kupljeno: false, opremljeno: false, skin: 'zalazak' },
            { id: 'tastatura_led', naziv: 'Polarni led', cena: 700, kupljeno: false, opremljeno: false, skin: 'led' },
            { id: 'tastatura_svemir', naziv: 'Duboki svemir', cena: 950, kupljeno: false, opremljeno: false, skin: 'svemir' },
            { id: 'tastatura_kraljevska', naziv: 'Kraljevska', cena: 1200, kupljeno: false, opremljeno: false, skin: 'kraljevska' },
            { id: 'tastatura_mahovina', naziv: 'Šumska mahovina', cena: 550, kupljeno: false, opremljeno: false, skin: 'mahovina' },
            { id: 'tastatura_lava', naziv: 'Živa lava', cena: 850, kupljeno: false, opremljeno: false, skin: 'lava' },
            { id: 'tastatura_arkada', naziv: 'Retro arkada', cena: 1000, kupljeno: false, opremljeno: false, skin: 'arkada' },
            { id: 'tastatura_sakura', naziv: 'Sakura', cena: 750, kupljeno: false, opremljeno: false, skin: 'sakura' },
            { id: 'tastatura_monohrom', naziv: 'Monohrom', cena: 650, kupljeno: false, opremljeno: false, skin: 'monohrom' }
        ]
    },

    async postaviTest(dozvoljeno) {
        const zahtev = this.proveraTesta = {};
        this.zatvoriPregled();
        const w = globalThis.window;
        // Nativna aplikacija nikada ne koristi izuzetak za lokalni pregledač.
        this.besplatanTestRezim = dozvoljeno === true &&
            ['localhost', '127.0.0.1', '[::1]'].includes(w?.location?.hostname) &&
            !w.Capacitor && !/Android|; wv\)/i.test(w.navigator?.userAgent || '');
        if (globalThis.document?.querySelector?.('#riznica-screen.active')) this.osveziPrikaz();
        if (dozvoljeno !== true || !w?.Capacitor || typeof SinhronizacijaManager === 'undefined') return;
        const sync = SinhronizacijaManager;
        const { playerId, generacijaProfila } = sync;
        if (!playerId || !sync.spreman) return;
        try {
            if (w.Capacitor.getPlatform?.() !== 'android') return;
            const status = await w.Capacitor.Plugins?.DisplayLayout?.debugStatus?.();
            if (status?.debug !== true || this.proveraTesta !== zahtev || !sync.spreman ||
                sync.playerId !== playerId || sync.generacijaProfila !== generacijaProfila) return;
        } catch {
            return; // Stariji dodatak ili nedostupna nativna potvrda.
        }
        this.besplatanTestRezim = true;
        if (globalThis.document?.querySelector?.('#riznica-screen.active')) this.osveziPrikaz();
    },

    resetujProfil() {
        this.postaviTest(false);
        this.dukati = 500;
        this.podaci = JSON.parse(pocetnaRiznica);
        document.body?.setAttribute?.('data-tema', 'drzava');
        this.primeniSkinTastature();
        this.azurirajPrikazDukata();
    },

    init: function() {
        this.zatvoriPregled();
        let zapis;
        try { zapis = JSON.parse(localStorage.getItem('zemljopis_riznica')); } catch { /* Oštećen zapis. */ }
        this.podaci = JSON.parse(pocetnaRiznica);
        this.dukati = this.normalizujDukate(zapis?.dukati ?? 500, 500);
        for (const [kat, katalog] of Object.entries(this.podaci)) {
            const lista = zapis?.podaci?.[kat];
            if (!Array.isArray(lista)) continue;
            for (const a of katalog) {
                a.kupljeno = !a.cena || lista.some(x => x?.id === a.id && x.kupljeno === true);
            }
            const izabrano = katalog.find(a => a.kupljeno && lista.some(x => x?.id === a.id && x.opremljeno === true));
            for (const a of katalog) a.opremljeno = a === (izabrano || katalog[0]);
        }
        if (typeof PodesavanjaManager !== 'undefined' && PodesavanjaManager.stariProfilBezTeme) {
            PodesavanjaManager.stariProfilBezTeme = false;
            const tema = this.podaci.teme.find(a => a.opremljeno && a.kupljeno);
            if (tema) PodesavanjaManager.postavke.tema = tema.id.slice(5);
            PodesavanjaManager.snimiULokalnuMemoriju();
        }
        this.normalizujTeme();
        this.snimiStanje();
        this.primeniSkinTastature();
    },

    normalizujTeme: function() {
        const redosledTema = ['tema_drzava', 'tema_grad', 'tema_okean', 'tema_planina', 'tema_biljka', 'tema_zivotinja', 'tema_predmet'];
        this.podaci.teme = redosledTema
            .map(id => this.podaci.teme.find(tema => tema.id === id))
            .filter(Boolean);

        const osnovnaTema = this.podaci.teme.find(tema => tema.id === 'tema_drzava');
        if (osnovnaTema) {
            osnovnaTema.cena = 0;
            osnovnaTema.kupljeno = true;
        }

        const aktivnaTema = typeof PodesavanjaManager !== 'undefined'
            ? `tema_${PodesavanjaManager.postavke.tema}`
            : null;
        const ciljnaTema = this.podaci.teme.some(tema => tema.id === aktivnaTema && tema.kupljeno) ? aktivnaTema : 'tema_drzava';
        if (typeof PodesavanjaManager !== 'undefined') {
            const p = PodesavanjaManager, tema = ciljnaTema.slice(5);
            if (p.postavke.tema !== tema) {
                p.postavke.tema = tema;
                p.snimiULokalnuMemoriju();
            }
            document.body?.setAttribute?.('data-tema', tema);
            p.azurirajDugmadTeme?.();
        }
        this.podaci.teme.forEach(tema => {
            tema.opremljeno = tema.id === ciljnaTema;
        });
    },

    normalizujDukate: function(vrednost, podrazumevano = this.dukati) {
        const broj = Number(vrednost);
        if (!Number.isFinite(broj)) return podrazumevano;
        return Math.max(0, Math.floor(broj));
    },

    imaLokalnoStanje: function() {
        return localStorage.getItem('zemljopis_riznica') !== null;
    },

    postaviPocetneDukateAkoNemaStanja: function(dukati) {
        if (this.imaLokalnoStanje()) {
            this.init();
            this.azurirajPrikazDukata();
            return false;
        }

        this.dukati = this.normalizujDukate(dukati, this.dukati);
        this.snimiStanje();
        return true;
    },

    snimiStanje: function() {
        this.dukati = this.normalizujDukate(this.dukati, 0);
        try { localStorage.setItem('zemljopis_riznica', JSON.stringify({
            dukati: this.dukati,
            podaci: this.podaci
        })); } catch { return false; }
        this.azurirajPrikazDukata();
        if (typeof SinhronizacijaManager !== "undefined" && SinhronizacijaManager.spreman
            && !SinhronizacijaManager.primenaUToku && typeof TrofejiManager !== "undefined")
            TrofejiManager.proveriRiznicu();
        if (typeof SinhronizacijaManager !== "undefined") {
            try { SinhronizacijaManager.zakaziSlanje(); } catch { return false; }
        }
    },

    jeOtkljucano: function(artikal) {
        return artikal.kupljeno === true;
    },

    vratiOpremljeniEfekat: function() {
        return this.podaci.efekti.find(a => a.opremljeno && a.kupljeno) || this.podaci.efekti[0];
    },

    vratiOpremljeniEfekatId: function() {
        const efekat = this.vratiOpremljeniEfekat();
        return efekat ? efekat.id : 'ef_nista';
    },

    vratiOpremljenuTastaturu: function() {
        return this.podaci.tastature.find(a => a.opremljeno && a.kupljeno) || this.podaci.tastature[0];
    },

    primeniSkinTastature: function() {
        const tastatura = this.vratiOpremljenuTastaturu();
        document.body.setAttribute('data-tastatura', tastatura ? tastatura.skin : 'izvorna');
    },

    otvoriEkran: function() {
        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;

        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        this.prikaziIntro(() => {
            UIManager.prikaziEkran('riznica-screen');
            this.azurirajPrikazDukata();
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });

        // Slike prve kartice učitavaju se iza uvoda. Ostale čekaju izbor igrača.
        this.promeniKategoriju('teme');
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('riznica-intro-overlay');
        window.Animacije.soba(this, overlay, '--riznica-intro-ms', callback);
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('riznica-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('riznica-entering');
        void ekran.offsetWidth;
        ekran.classList.add('riznica-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('riznica-entering'), 720);
    },

    azurirajPrikazDukata: function() {
        for (const id of ['meni-dukati', 'riznica-dukati']) {
            const iznos = document.getElementById(id);
            if (iznos) iznos.textContent = this.dukati;
        }
    },

    promeniKategoriju: function(novaKategorija) {
        this.aktivnaKategorija = novaKategorija;

        const tabovi = ['teme', 'efekti', 'tastature', 'avatari'];
        tabovi.forEach(tab => {
            const btn = document.getElementById('tab-' + tab);
            if (!btn) return;
            btn.classList.toggle('active', tab === novaKategorija);
            btn.setAttribute('aria-pressed', String(tab === novaKategorija));
        });
        this.osveziPrikaz();
        document.getElementById('riznica-sadrzaj')?.scrollTo(0, 0);
    },

    osveziPrikaz: function() {
        const kontejner = document.getElementById('riznica-sadrzaj');
        if (!kontejner) return;

        const prikazujuSeAvatari = this.aktivnaKategorija === 'avatari';
        kontejner.classList.toggle('riznica-sadrzaj--avatari', prikazujuSeAvatari);

        let html = '';

        if (this.aktivnaKategorija === 'teme' || this.aktivnaKategorija === 'efekti') {
            html = this.generisiHTMLTrgovine(this.aktivnaKategorija);
        } else if (this.aktivnaKategorija === 'tastature') {
            html = this.generisiHTMLTastatura();
        } else if (this.aktivnaKategorija === 'avatari') {
            html = this.generisiHTMLAvatara();
        }
        kontejner.innerHTML = html;

        if (this.aktivnaKategorija === 'avatari' && typeof PodesavanjaManager !== 'undefined') {
            PodesavanjaManager.renderujAvatare('riznica-avatar-lista');
            this.prikaziPutnika();
        }
    },

    cekaKupovinu(kat, id) {
        if (typeof SinhronizacijaManager === 'undefined' || !SinhronizacijaManager.playerId) return false;
        const red = SinhronizacijaManager.procitajRed();
        return [red.poslato?.napredak, red.nacrt].some(p => p?.operacije?.some(o => o.kat === kat && o.id === id));
    },

    zatvoriPregled() {
        const prikaz = this.pregled;
        if (!prikaz) return;
        this.pregled = null;
        prikaz.stop?.();
        prikaz.dijalog.remove();
        if (prikaz.test) {
            const tema = this.podaci.teme.find(a => a.kupljeno && a.opremljeno);
            document.body.setAttribute('data-tema', tema?.id.slice(5) || 'drzava');
            this.primeniSkinTastature();
        }
    },

    pregledaj(kat, id, dugme) {
        const a = this.podaci[kat]?.find(x => x.id === id);
        if (!a || a.kupljeno || this.cekaKupovinu(kat, id)) return;
        this.zatvoriPregled();
        const test = this.besplatanTestRezim;
        const dijalog = document.createElement('dialog');
        this.pregled = { dijalog, test };
        dijalog.className = 'riznica-pregled';
        dijalog.setAttribute('aria-labelledby', 'riznica-pregled-naslov');
        dijalog.innerHTML = `<h3 id="riznica-pregled-naslov">${test ? 'Testiranje' : 'Pregled'} · ${a.naziv}</h3>
            <p>${test ? 'Privremeni prikaz bez naplate.' : 'Zaključano · ' + Termini.broj(a.cena, 'dukat')}</p>
            <button class="menu-btn btn-secondary">Zatvori</button>`;
        const slika = dugme.closest('.riznica-kartica, .tastatura-kartica')
            ?.querySelector('.riznica-artikal-slika, .tastatura-preview');
        if (slika) dijalog.prepend(slika.cloneNode(true));
        dijalog.querySelector('button').onclick = () => this.zatvoriPregled();
        dijalog.oncancel = () => this.zatvoriPregled();
        if (!test) {
            const kupi = document.createElement('button');
            kupi.className = 'menu-btn btn-primary';
            kupi.textContent = 'Kupi za ' + Termini.broj(a.cena, 'dukat');
            kupi.onclick = () => {
                if (this.pregled?.dijalog !== dijalog) return;
                this.zatvoriPregled();
                this.kupiPredmet(kat, id);
            };
            dijalog.append(kupi);
        }
        document.body.append(dijalog);
        dijalog.showModal();
        if (!test) return;
        if (kat === 'teme') document.body.setAttribute('data-tema', id.slice(5));
        if (kat === 'tastature') document.body.setAttribute('data-tastatura', a.skin);
        if (kat === 'efekti') this.pregled.stop = window.EfektiPobede?.pokreni(dijalog, [{ efekat: id }]);
    },

    prikaziAkciju: function(kategorija, artikal) {
        const tastatura = kategorija === 'tastature';
        const klasa = tastatura ? 'tastatura-akcija' : 'riznica-akcija';
        if (!this.jeOtkljucano(artikal)) {
            if (this.cekaKupovinu(kategorija, artikal.id))
                return `<button class="menu-btn ${klasa}" disabled aria-label="${artikal.naziv}, čeka potvrdu">Čeka potvrdu</button>`;
            return `<button class="menu-btn ${klasa} ${tastatura ? 'kupi' : 'riznica-kupi'}"
                aria-label="${this.besplatanTestRezim ? 'Testiranje' : 'Pregled'} · ${artikal.naziv}${this.besplatanTestRezim ? '' : ', zaključano, ' + Termini.broj(artikal.cena, 'dukat')}"
                onclick="RiznicaManager.pregledaj('${kategorija}', '${artikal.id}', this)">
                ${this.besplatanTestRezim ? 'Testiranje' : artikal.cena + ' <img src="assets/dukat-clay-3d.png" alt="' + Termini.oblik(artikal.cena, 'dukat') + '">'}</button>`;
        }
        if (artikal.opremljeno) {
            return `<div class="${tastatura ? 'tastatura-opremljena' : 'riznica-opremljeno'}"><i class="potvrdi-ikona" aria-hidden="true"></i> Opremljeno</div>`;
        }
        return `<button class="menu-btn ${klasa}" aria-label="Opremi ${artikal.naziv}"
            onclick="RiznicaManager.opremiPredmet('${kategorija}', '${artikal.id}')">Opremi</button>`;
    },

    generisiHTMLTrgovine: function(kategorija) {
        let html = `<div class="riznica-grid${kategorija === 'teme' ? ' riznica-grid-teme' : ''}">`;
        const ikonaKategorije = document.querySelector(`#tab-${kategorija} img`)?.getAttribute('src')
            || 'assets/upitnik-clay-3d.png';

        if (kategorija === 'teme') {
            html += `
                <div class="riznica-kartica riznica-teme-uvod">
                    <img src="${ikonaKategorije}" alt="" decoding="async">
                    <h4>${this.podaci.teme.length} tema</h4>
                    <p>Izaberi onu koja ti se najviše sviđa.</p>
                </div>
            `;
        }
        
        this.podaci[kategorija].forEach(artikal => {
            const otkljucano = this.jeOtkljucano(artikal);
            let rezerva = ikonaKategorije;
            if (kategorija === 'teme') {
                const tema = artikal.id === 'tema_okean' ? 'reka' : artikal.id.replace(/^tema_/, '');
                rezerva = window.CategoryIcons?.podaci(tema)?.src || ikonaKategorije;
            }
            const slika = artikal.slikaTeme || artikal.slika || rezerva;

            html += `
                <div class="riznica-kartica${artikal.opremljeno ? ' opremljena' : ''}${!otkljucano ? ' zakljucana' : ''}">
                    <div>
                        <img class="riznica-artikal-slika" src="${slika}" data-rezerva="${rezerva}" alt="" aria-hidden="true" decoding="async">
                        <h4 class="riznica-artikal-naziv">${artikal.naziv}</h4>
                    </div>
                    ${this.prikaziAkciju(kategorija, artikal)}
                </div>
            `;
        });
        
        html += '</div>';
        return html;
    },

    generisiHTMLTastatura: function() {
        let html = '<div class="tastature-grid">';
        const jeCirilica = document.body.dataset.pismo === 'cirilica';
        const raspored = jeCirilica ? KeyboardManager.cyrillicLayout : KeyboardManager.latinLayout;
        const prikaziRed = (slova) => slova.map(slovo => `<span>${slovo}</span>`).join('');

        this.podaci.tastature.forEach(artikal => {
            html += `
                <div class="tastatura-kartica${artikal.opremljeno ? ' opremljena' : ''}${!this.jeOtkljucano(artikal) ? ' zakljucana' : ''}">
                    <div class="tastatura-preview" aria-hidden="true" data-tastatura="${artikal.skin}">
                        <div class="tastatura-preview-red">${prikaziRed(raspored[0].slice(0, 6))}</div>
                        <div class="tastatura-preview-red">${prikaziRed(raspored[1].slice(0, 6))}</div>
                        <div class="tastatura-preview-red">
                            ${prikaziRed(raspored[2].slice(0, 5))}
                            <span class="spec"><img src="assets/brisanje-clay-3d.png" alt="" decoding="async"></span>
                        </div>
                        <div class="tastatura-preview-red donji">
                            <span class="spec">123</span>
                            <span class="spec razmak"><img src="assets/levo-desno-clay-3d.png" alt="" decoding="async"></span>
                            <span class="enter">OK</span>
                        </div>
                    </div>
                    <div class="tastatura-kartica-dno">
                        <h4>${artikal.naziv}</h4>
                        ${this.prikaziAkciju('tastature', artikal)}
                    </div>
                </div>`;
        });

        html += '</div>';
        return html;
    },

    prikaziPutnika: function() {
        const prikaz = document.getElementById('riznica-putnik');
        if (!prikaz) return;
        const avatar = PodesavanjaManager.getAvatarPodaci();
        prikaz.querySelector('h3').textContent = PodesavanjaManager.formatirajTekst(avatar.naziv);
        prikaz.querySelector('p').textContent = PodesavanjaManager.statusAvatara() || PodesavanjaManager.formatirajTekst('Tvoj avatar u igri Put oko sveta');
        window.Putnici?.pregled(prikaz.querySelector('canvas'), avatar.id);
    },

    generisiHTMLAvatara: function() {
        return `
            <section class="riznica-avatari" aria-label="Izaberi avatar">
                <header class="riznica-avatar-zaglavlje" id="riznica-putnik">
                    <canvas width="120" height="168" aria-hidden="true"></canvas>
                    <div aria-live="polite">
                        <h3></h3>
                        <p>Tvoj avatar u igri Put oko sveta</p>
                    </div>
                </header>
                <div class="riznica-avatar-kolekcija">
                    <div class="avatar-grid riznica-avatar-grid" id="riznica-avatar-lista" aria-label="Izbor avatara"></div>
                </div>
            </section>
        `;
    },

    kupiPredmet: function(kategorija, predmetId) {
        if (this.besplatanTestRezim || this.cekaKupovinu(kategorija, predmetId)) return;
        let artikal = this.podaci[kategorija].find(p => p.id === predmetId);
        
        if (artikal && !artikal.kupljeno) {
            if (this.dukati >= artikal.cena) {
                SinhronizacijaManager.zatraziOperaciju(kategorija, predmetId);
                this.osveziPrikaz();
            } else {
                UIManager.prikaziObavestenje("Nemaš dovoljno dukata", `Ovaj predmet košta ${Termini.broj(artikal.cena, 'dukat')}, a ti imaš ${Termini.broj(this.dukati, 'dukat')}. Odigraj još nekoliko partija!`, null, "U redu");
            }
        }
    },

    opremiPredmet: function(kategorija, predmetId, prikaziPotvrdu = true) {
        let artikal = this.podaci[kategorija].find(p => p.id === predmetId);
        if (!artikal || !this.jeOtkljucano(artikal)) return;

        if (kategorija === 'teme') {
            PodesavanjaManager.promeniTemu(artikal.id.slice(5), prikaziPotvrdu);
            this.osveziPrikaz();
            return;
        }
        this.podaci[kategorija].forEach(p => p.opremljeno = false);
        artikal.opremljeno = true;
        
        if (kategorija === 'tastature') {
            this.primeniSkinTastature();
        }
        
        this.snimiStanje();
        this.osveziPrikaz();
        if (prikaziPotvrdu && kategorija === this.aktivnaKategorija) {
            document.querySelector('#riznica-sadrzaj .opremljena .potvrdi-ikona')?.classList.add('nova-potvrda');
        }
    }
};

const pocetnaRiznica = JSON.stringify(RiznicaManager.podaci);
if (typeof module !== 'undefined' && module.exports) module.exports = RiznicaManager.podaci;
else document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('riznica-sadrzaj')?.addEventListener('error', ({ target: slika }) => {
        if (slika.matches('.avatar-option > img.avatar-clay-portrait')) {
            slika.className = 'profil-ikona';
            slika.src = 'assets/profil-clay-3d.png';
        } else if (!window.CategoryIcons && slika.matches('img.riznica-artikal-slika')) {
            const rezerva = slika.dataset.rezerva;
            if (rezerva && rezerva !== slika.getAttribute('src')) slika.src = rezerva;
            else slika.style.visibility = 'hidden';
        }
    }, true);
    RiznicaManager.init();
});
