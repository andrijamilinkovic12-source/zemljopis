// Trajni red promena za prijavljeni profil.

const SinhronizacijaManager = {
    verzijaFormata: 2,
    revizija: 0,
    revizijaSalda: 0,
    playerId: null,
    spreman: false,
    primenaUToku: false,
    zahtev: null,
    poslednje: null,
    tajmerSlanja: null,
    generacijaProfila: 0,
    kljuceviNapretka: [
        "zemljopis_riznica",
        "zemljopis_trofeji",
        "zemljopis_dnevni_izazov",
        "zemljopis_tokeni_stanje",
        "zemljopis_datum_tokena",
        "zemljopis_kvartal",
        "zemljopis_kvartal_cekanje",
        "zemljopis_kvartal_poslato",
        "zemljopis_prijatelji_detalji",
        "zemljopis_zahtevi"
    ],

    procitajJSON: function(kljuc, podrazumevano) {
        const vrednost = localStorage.getItem(kljuc);
        if (vrednost === null) return podrazumevano;

        try {
            return JSON.parse(vrednost);
        } catch (error) {
            console.warn('Lokalni zapis nije ispravan.');
            return podrazumevano;
        }
    },

    prikupiLokalniNapredak: function() {
        const postavke = typeof PodesavanjaManager !== "undefined"
            ? PodesavanjaManager.postavke
            : {};

        return {
            verzija: this.verzijaFormata,
            podesavanja: { tema: postavke.tema || "drzava" },
            riznica: this.procitajJSON("zemljopis_riznica", null),
            trofeji: this.procitajJSON("zemljopis_trofeji", []),
            dnevniIzazov: this.procitajJSON("zemljopis_dnevni_izazov", null),
            kvartal: this.procitajJSON("zemljopis_kvartal", {
                sezonskiPojmovi: 0,
                svaVremenaPojmovi: 0
            }),
        };
    },

    zaustaviZaPromenuProfila: function() {
        if (typeof RiznicaManager !== 'undefined') RiznicaManager.postaviTest?.(false);
        clearTimeout(this.tajmerSlanja);
        this.tajmerSlanja = null;
        this.zahtev = null;
        this.poslednje = null;
        this.spreman = false;
        this.generacijaProfila += 1;
        if (typeof PodesavanjaManager !== 'undefined') PodesavanjaManager.prekiniUredjivanje?.();
    },

    ocistiLokalniNapredakZaDrugiProfil(zadrziPostavke = false) {
        this.ciscenjeNaCekanju = true;
        const vlasnik = this.playerId;
        this.playerId = null;
        this.revizija = this.revizijaSalda = 0;
        let ocisceno = true;
        for (const kljuc of [...this.kljuceviNapretka,'zemljopis_chat_utisani_v1']) {
            try {
                if (kljuc.startsWith('zemljopis_kvartal_') && typeof KvartalniNivoManager !== 'undefined'
                    && KvartalniNivoManager.procitajListu?.(kljuc) === null) {
                    if (!vlasnik || !KvartalniNivoManager.procitajListu(kljuc, kljuc + '_' + vlasnik, true)) {
                        ocisceno = false;
                        continue;
                    }
                }
                localStorage.removeItem(kljuc);
            } catch { ocisceno = false; }
        }
        try { sessionStorage.removeItem('dnevni-odgovori'); } catch { /* Bez sesije. */ }
        if (!zadrziPostavke && typeof PodesavanjaManager !== "undefined") {
            Object.assign(PodesavanjaManager.postavke, {
                tema: "drzava"
            });
            PodesavanjaManager.snimiULokalnuMemoriju();
            PodesavanjaManager.primeniPostavkeGlobalno();
        }

        globalThis.window?.Animacije?.resetuj();
        const resetuj = (modul, stanje) => {
            clearTimeout(modul.introTajmer);
            clearTimeout(modul.ulazakTajmer);
            Object.assign(modul, { otvaranjeUToku: false, ...stanje });
        };
        if (typeof RiznicaManager !== "undefined") {
            resetuj(RiznicaManager);
            RiznicaManager.resetujProfil?.();
        }
        if (typeof TrofejiManager !== "undefined") {
            resetuj(TrofejiManager);
            TrofejiManager.resetujProfil?.();
        }
        if (typeof DnevniIzazovManager !== "undefined") {
            clearTimeout(DnevniIzazovManager.bonusTajmer);
            clearTimeout(DnevniIzazovManager.tajmerRezimea);
            DnevniIzazovManager.tajmerRezimea = null;
            if (DnevniIzazovManager.tajmerInterval) clearInterval(DnevniIzazovManager.tajmerInterval);
            resetuj(DnevniIzazovManager, {
                sesija: {}, dnevniPodaci: null, kljucPokusaja: null, pocetakIgreAt: 0, pocetakPitanja: 0,
                poslednjiRezultat: null, datumRezimea: null, ponavljanjeDozvoljeno: false, odgovori: {}, rokAt: 0, indeks: 0,
                potvrdaUToku: null, potvrdaReklame: null, cekaUpisBonusa: null, izazovUToku: false, ucitavanje: false,
                zavrsavanjeUToku: false, x2PreuzimanjeUToku: false, tajmerInterval: null
            });
        }
        if (typeof TokeniManager !== "undefined") {
            TokeniManager.odvojiOglas?.();
            clearTimeout(TokeniManager.oporavak);
            clearTimeout(TokeniManager.obnova);
            clearTimeout(TokeniManager.introTajmer);
            resetuj(TokeniManager, { obnova: null, proveraReklame: false, proveraDopune: false, testKviz: false, otvaranjeUToku: false, datum: null, revizija: 0, oporavlja: false, testReklame: false, reklameDostupne: false, sesija: {}, tokeni: 5, dopune: 0, nakonDopune: null, upisNagrade: false, reklamaUToku: false });
            TokeniManager.azurirajPrikaz();
        }
        if (typeof KvartalniNivoManager !== "undefined") {
            clearTimeout(KvartalniNivoManager.ponoviSlanje);
            clearTimeout(KvartalniNivoManager.tajmerProslave);
            KvartalniNivoManager.prekiniCekanjeProslave?.();
            KvartalniNivoManager.otpustiGranice?.();
            KvartalniNivoManager.prekiniDolazak?.();
            globalThis.window?.Putnici?.resetuj();
            KvartalniNivoManager.mapLibreInstanca?.remove();
            resetuj(KvartalniNivoManager, {
                statistika: { sezonskiPojmovi: 0, svaVremenaPojmovi: 0 },
                pregledArhive: null, etapaArhive: null, mapLibreInstanca: null, aktivanZahtev: null,
                poslednjiPut: null, vlasnikReda: null, redBlokiran: false, dogadjajiNaCekanju: [], poslatiDogadjaji: [], slanjeUToku: false,
                proslava: null, poslednjiZvukPuta: null, ucitavanje: false, zahtevListe: null, strana: null,
                serverPodaci: { sezona: Array.from({length: 6}, () => []), svaVremena: [], medalje: [], sampioni: [] }
            });
            KvartalniNivoManager.azurirajBedzUMeniju();
        }
        if (typeof SobaPrijateljaManager !== "undefined") {
            SobaPrijateljaManager.ocistiPretragu?.();
            resetuj(SobaPrijateljaManager, { potvrdaVeza:null, stanjeListe:null, citanje:null, onlinePrimljeno:null, vezePrimljene:null, prijatelji: [], zahtevi: [], poslati: [], red: [], otvoren: null, obrada: new Set(), brisanjeUToku: new Set() });
        }
        if (typeof TopListaManager !== 'undefined') resetuj(TopListaManager, { podaci: {}, strana: null, mojRed: null });
        if (typeof OnlineIgraciManager !== 'undefined') {
            OnlineIgraciManager.izlaz?.();
            resetuj(OnlineIgraciManager, { igraci: [], ceka:false, poruka:'' });
        }
        if (typeof KvizManager !== 'undefined') {
            clearTimeout(KvizManager.tajmerPuta);
            resetuj(KvizManager);
            KvizManager.resetujStanje();
        }
        if (typeof KvizPoziv !== 'undefined') KvizPoziv.zatvori?.();
        if (typeof GlobalChatManager !== 'undefined') GlobalChatManager.ocistiSesiju?.();
        if (typeof GlobalChatManager !== 'undefined') resetuj(GlobalChatManager, {
            poruke: [], neprocitane: new Set(), utisaniPlayerIds: new Set(), status: null,
            proveraUToku: false, prihvatanjeUToku: false, cekaProfil: false, slanjeUToku: false
        });
        if (typeof document === 'undefined') {
            this.ciscenjeNaCekanju = !ocisceno;
            return ocisceno;
        }
        document.querySelectorAll?.('#album[open],#put-arhiva[open]').forEach(el => el.close());
        document.querySelectorAll?.('#put-arhiva section,#put-arhiva p').forEach(el => el.replaceChildren());
        if (typeof Kolekcije !== 'undefined') Kolekcije.osvezi();
        if (typeof UIManager !== 'undefined') UIManager.resetujSesiju?.();
        if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();
        if (typeof GlobalChatManager !== 'undefined') GlobalChatManager.osveziBrojPoruka();
        for (const id of ['online-igraci-lista','prijatelji-sadrzaj','trofeji-sadrzaj','riznica-sadrzaj',
            'album-lista','album-serija','album-naslov','toplista-moj-plasman','toplista-sadrzaj','kvartalni-nivo-sadrzaj',
            'kviz-final-rounds','kviz-runda-sadrzaj','kviz-poziv-lista','final-ranking-list','chat-messages',
            'chat-veza','dnevni-rezime-kartica','modal-message','confirm-message','friend-request-name',
            'game-invite-name','dnevni-aktivni-zadatak','dnevni-izazov-polja','kviz-poziv-ime','kviz-poziv-opis',
            'kviz-final-ja','kviz-final-rival','kviz-final-moji','kviz-final-protivnik','kviz-put','kviz-result-copy',
            'kviz-moje-ime','kviz-protivnik-ime','kviz-match-intro-moje-ime','kviz-match-intro-protivnik-ime',
            'my-player-name','my-player-score','opponents-stats','round-leaderboard-container','summary-carousel',
            'final-bonus-status','final-total-2x','final-total-3x']) {
            const el = document.getElementById(id);
            if (el) el.textContent = '';
        }
        document.querySelectorAll?.('#chat-input,#unos-novog-prijatelja,#profil-setup-nadimak,#postavke-nadimak,#dnevni-izazov-screen input,#game-board input')
            .forEach(el => el.value = '');
        document.querySelectorAll?.('.modal-overlay').forEach(el => el.classList.remove('active'));
        document.querySelectorAll?.('#btn-prihvati-igru,#btn-prihvati-zahtev,#btn-odbij-zahtev,#btn-final-2x,#btn-final-3x,#btn-final-finish,#kviz-poziv-da,#kviz-poziv-ne')
            .forEach(el => el.onclick = null);
        document.querySelectorAll?.('#ad-preview-overlay,[id$="-intro-overlay"]').forEach(el => {
            el.classList.remove('active','closing');
            el.setAttribute('aria-hidden','true');
        });
        document.getElementById('izbor-prijatelja')?.remove();
        document.getElementById('friends-dropdown')?.replaceChildren?.();
        const bedz = document.getElementById('main-badge-zahtevi');
        if (bedz) bedz.style.display = 'none';
        const broj = document.getElementById('broj-zahteva');
        if (broj) broj.textContent = '0';
        this.ciscenjeNaCekanju = !ocisceno;
        return ocisceno;
    },

    // Red je odvojen od lokalne kopije za prikaz. Čuvamo samo polja koja
    // korisnik menja. Saldo, prijatelji, dnevni i put imaju serverske upise.
    kljucReda(profil = this.playerId) {
        return 'zemljopis_izmene_v2_' + profil;
    },

    snimak() {
        const { podesavanja, trofeji, riznica } = this.prikupiLokalniNapredak();
        const podaci = {};
        for (const kat of ['teme', 'efekti', 'tastature']) {
            const lista = riznica?.podaci?.[kat];
            // Sinhronizuje se izbor. Vlasništvo daje isključivo server.
            if (Array.isArray(lista)) podaci[kat] = lista.filter(a => a?.id).map(({id, opremljeno}) =>
                ({ id, opremljeno }));
        }
        return { podesavanja, trofeji, riznica: { podaci } };
    },

    evidentiraj(prvi = false) {
        if (!this.spreman || this.primenaUToku) return;
        if (typeof PodesavanjaManager !== 'undefined' && PodesavanjaManager.postavke.playerId
            && PodesavanjaManager.postavke.playerId !== this.playerId) return;
        const sada = this.snimak();
        const pre = this.poslednje;
        const redovi = this.redZaUpis();
        if (!redovi) return false;
        const red = redovi.nacrt ||
            { verzija: 2, podesavanja: {}, riznica: { podaci: {} }, trofeji: [] };
        if (prvi) {
            const put = this.procitajJSON('zemljopis_kvartal', null);
            const ceka = this.procitajJSON('zemljopis_kvartal_cekanje_' + this.playerId,
                this.procitajJSON('zemljopis_kvartal_cekanje', []));
            if (put && !ceka?.length) red.kvartal = {
                ciklus: put.ciklus, sezonskiPojmovi: put.sezonskiPojmovi, svaVremenaPojmovi: put.svaVremenaPojmovi
            };
        }
        let promena = prvi;
        for (const [k, v] of Object.entries(sada.podesavanja)) {
            if (prvi || v !== pre?.podesavanja[k]) {
                red.podesavanja[k] = v;
                promena = true;
            }
        }
        for (const [kat, lista] of Object.entries(sada.riznica.podaci)) {
            if (prvi || JSON.stringify(lista) !== JSON.stringify(pre?.riznica.podaci[kat])) {
                red.riznica.podaci[kat] = lista;
                promena = true;
            }
        }
        if (prvi || JSON.stringify(sada.trofeji) !== JSON.stringify(pre?.trofeji)) {
            red.trofeji = sada.trofeji;
            promena = true;
        }
        if (promena) {
            redovi.osnova ??= this.izborServera;
            redovi.nacrt = red;
            localStorage.setItem(this.kljucReda(), JSON.stringify(redovi));
        }
        this.poslednje = sada;
        return promena;
    },

    // Čuvamo samo poreklo izbora izgleda, nikada lokalni saldo ili pravo na nagradu.
    izborIzStanja(sync) {
        const p = sync.napredak || {};
        const izbor = { revizija:sync.revizija || 0, avatar:sync.avatar || 'atlas', tema:p.podesavanja?.tema || 'drzava' };
        for (const k of ['teme','efekti','tastature']) {
            const lista = p.riznica?.podaci?.[k];
            if (Array.isArray(lista)) izbor[k] = lista.find(a => a?.opremljeno)?.id;
        }
        return izbor;
    },

    uskladiIzbor(red, sync, sopstveniUpis = false) {
        const sada = this.izborIzStanja(sync);
        const pre = red?.osnova;
        this.izborServera = sada;
        if (!red || (!red.nacrt && !red.poslato)) return;
        if (!sopstveniUpis && pre && sada.revizija > pre.revizija) {
            // Ako je i drugi uređaj promenio baš ovo polje, prednost ima potvrđeni izbor.
            // Ne menjamo identifikator paketa, kupovine, zahteve za isplatu ili napredak.
            const prvi = red.poslato?.napredak;
            for (const p of [red.nacrt, prvi]) {
                if (!p) continue;
                const promenjeno = (k, poslato) => sada[k] && sada[k] !== pre[k] &&
                    !(p !== prvi && sada[k] === poslato);
                if (promenjeno('avatar', prvi?.avatar)) delete p.avatar;
                if (promenjeno('tema', prvi?.podesavanja?.tema)) {
                    delete p.podesavanja.tema;
                    delete p.riznica.podaci.teme;
                }
                for (const kat of ['teme','efekti','tastature']) {
                    const poslato = prvi?.riznica?.podaci?.[kat]?.find(a => a.opremljeno)?.id;
                    if (promenjeno(kat, poslato)) delete p.riznica.podaci[kat];
                }
            }
        }
        red.osnova = sada;
    },

    uskladi(sinhronizacija, prijava = false) {
        const server = sinhronizacija.napredak || {};
        const { poslato, nacrt } = this.procitajRed();
        const prvi = poslato?.napredak;
        const red = prvi && nacrt ? {
            podesavanja: { ...prvi.podesavanja, ...nacrt.podesavanja },
            riznica: { podaci: { ...prvi.riznica.podaci, ...nacrt.riznica.podaci } },
            trofeji: nacrt.trofeji.length ? nacrt.trofeji : prvi.trofeji
        } : nacrt || prvi;
        // Odgovor na slanje ne sme vratiti starije stanje zasebnih tokova.
        const rezultat = prijava ? { ...server } : {};
        rezultat.podesavanja = { ...server.podesavanja, ...red?.podesavanja };
        rezultat.avatar = sinhronizacija.avatar;
        const trofeji = new Map((Array.isArray(server.trofeji) ? server.trofeji : []).filter(t => t?.id).map(t => [t.id, t]));
        for (const t of red?.trofeji || []) {
            const stari = trofeji.get(t.id);
            trofeji.set(t.id, { ...t, napredak: Math.max(t.napredak || 0, stari?.napredak || 0),
                preuzeto: stari ? !!stari.preuzeto : !!t.preuzeto });
        }
        if (server.trofeji || red?.trofeji.length) rezultat.trofeji = [...trofeji.values()];
        if (server.riznica || red) {
            const podaci = { ...server.riznica?.podaci };
            for (const [kat, lista] of Object.entries(red?.riznica.podaci || {})) {
                const potvrdjeni = Array.isArray(podaci[kat]) ? podaci[kat].filter(a => a?.id) : [];
                const kupljeni = new Set(potvrdjeni.filter(a => a.kupljeno === true).map(a => a.id));
                podaci[kat] = lista.map(a => ({ id: a.id, opremljeno: a.opremljeno === true, kupljeno: kupljeni.has(a.id) }));
                for (const a of potvrdjeni) {
                    if (!lista.some(x => x.id === a.id)) podaci[kat].push(a);
                }
            }
            rezultat.riznica = { ...server.riznica, podaci };
            if (sinhronizacija.revizija < this.revizijaSalda)
                rezultat.riznica.dukati = this.procitajJSON('zemljopis_riznica', {})?.dukati;
        }
        this.revizija = sinhronizacija.revizija || 0;
        this.revizijaSalda = Math.max(this.revizijaSalda, this.revizija);
        this.primeniNapredak(rezultat);
        if (typeof TrofejiManager !== 'undefined')
            TrofejiManager.potvrdiTrofeje?.(this.playerId, server, prijava);
        this.poslednje = this.snimak();
    },

    obradiProfil(profil, opcije = {}) {
        if (!profil?.playerId) return;
        const prethodni = opcije.prethodniPlayerId || this.playerId;
        if (this.ciscenjeNaCekanju || (prethodni && prethodni !== profil.playerId)) {
            this.zaustaviZaPromenuProfila();
            if (!this.ocistiLokalniNapredakZaDrugiProfil()) throw Error('Proveri lokalno čuvanje pre promene profila.');
        }
        if (this.playerId !== profil.playerId) this.revizijaSalda = 0;
        this.playerId = profil.playerId;
        this.zahtev = null;
        clearTimeout(this.tajmerSlanja);
        this.spreman = true;
        const sync = profil.sinhronizacija || {};
        this.revizija = sync.revizija || 0;
        const red = this.redZaUpis();
        this.uskladiIzbor(red, sync);
        if (red?.poslato || red?.nacrt) localStorage.setItem(this.kljucReda(), JSON.stringify(red));
        else if (red && localStorage.getItem(this.kljucReda()) != null) localStorage.removeItem(this.kljucReda());
        if (sync.imaPodatke || red?.poslato || red?.nacrt) {
            this.uskladi(sync, true);
        } else {
            if (typeof TrofejiManager !== 'undefined')
                TrofejiManager.potvrdiTrofeje?.(this.playerId, sync.napredak || {}, true);
            this.evidentiraj(true);
        }
        this.posaljiOdmah();
        if (typeof KvartalniNivoManager !== 'undefined') KvartalniNivoManager.ucitajRed?.(profil.playerId);
    },

    ispravanRed(red) {
        const objekat = v => v && typeof v === 'object' && !Array.isArray(v);
        const tekst = v => typeof v === 'string' && v.trim().length > 0;
        const lista = (v, test) => v === undefined || (Array.isArray(v) && v.every(test));
        const stavka = a => tekst(a?.id);
        const paket = p => objekat(p) && ['verzija','avatar','podesavanja','riznica','trofeji','operacije','kvartal']
            .some(k => Object.hasOwn(p,k)) && (p.avatar === undefined || tekst(p.avatar))
            && (p.podesavanja === undefined || (objekat(p.podesavanja) &&
                (p.podesavanja.tema === undefined || tekst(p.podesavanja.tema))))
            && (p.kvartal === undefined || objekat(p.kvartal))
            && (p.riznica === undefined || (objekat(p.riznica?.podaci) &&
                ['teme','efekti','tastature'].every(k => lista(p.riznica.podaci[k], stavka))))
            && lista(p.trofeji, stavka) && lista(p.operacije, o => stavka(o) && tekst(o.kat));
        return objekat(red) && (red.nacrt !== undefined || red.poslato !== undefined)
            && (red.nacrt === undefined || paket(red.nacrt))
            && (red.poslato === undefined || (tekst(red.poslato?.id) && paket(red.poslato.napredak)));
    },

    redOstecen(id = this.playerId) {
        if (!id) return false;
        const k = this.kljucReda(id);
        try {
            const s = localStorage.getItem(k);
            return localStorage.getItem(k + '_osteceno') != null ||
                (s != null && !this.ispravanRed(JSON.parse(s)));
        } catch { return true; }
    },

    procitajRed(kljuc = this.kljucReda()) {
        return this.redZaUpis(kljuc) || {};
    },

    redZaUpis(kljuc = this.kljucReda()) {
        let zapis;
        try { zapis = localStorage.getItem(kljuc); } catch { return null; }
        if (zapis == null) return {};
        let red;
        try { red = JSON.parse(zapis); } catch { /* Sačuvaj izvorni tekst pre bilo kakve izmene. */ }
        if (!this.ispravanRed(red)) {
            const k = kljuc + '_osteceno';
            // null zaustavlja upise ako original ne može bezbedno da se izdvoji.
            try {
                if (localStorage.getItem(k) == null) localStorage.setItem(k, zapis);
                if (localStorage.getItem(k) !== zapis) return null;
            } catch { return null; }
            console.warn('Oštećen red napretka je sačuvan za proveru.');
        }
        const objekat = v => v && typeof v === 'object' && !Array.isArray(v);
        if (!objekat(red)) return {};
        if (!objekat(red.poslato?.napredak) || typeof red.poslato.id !== 'string' || !red.poslato.id.trim()) delete red.poslato;
        if (!objekat(red.nacrt)) delete red.nacrt;
        for (const p of [red.poslato?.napredak, red.nacrt]) {
            if (!p) continue;
            const tema = p.podesavanja?.tema;
            p.podesavanja = typeof tema === 'string' ? { tema } : {};
            const podaci = p.riznica?.podaci;
            p.riznica = { podaci: {} };
            for (const kat of ['teme','efekti','tastature']) {
                if (Array.isArray(podaci?.[kat])) p.riznica.podaci[kat] = podaci[kat]
                    .filter(a => a?.id).map(a => ({ id: a.id, opremljeno: a.opremljeno === true }));
            }
            p.trofeji = Array.isArray(p.trofeji) ? p.trofeji.filter(t => t?.id) : [];
            if (p.operacije) p.operacije = Array.isArray(p.operacije) ? p.operacije.filter(o => o?.id && o.kat) : [];
        }
        return red;
    },

    zatraziAvatar(id) {
        const profil = PodesavanjaManager.postavke.playerId;
        if (!profil || !PodesavanjaManager.avatari.some(a => a.id === id)) return;
        const kljuc = this.kljucReda(profil);
        const red = this.redZaUpis(kljuc);
        if (!red) return UIManager.prikaziObavestenje('Avatar', 'Red napretka čeka proveru. Izbor nije sačuvan.');
        red.nacrt ??= { verzija: 2, podesavanja: {}, riznica: { podaci: {} }, trofeji: [] };
        red.nacrt.avatar = id;
        red.osnova ??= this.izborServera;
        try { localStorage.setItem(kljuc, JSON.stringify(red)); }
        catch {
            UIManager.prikaziObavestenje('Avatar', 'Izbor nije sačuvan. Pokušaj ponovo.');
            return;
        }
        PodesavanjaManager.azurirajAvatarPreview?.();
        if (globalThis.document?.querySelector?.('#riznica-screen.active #riznica-avatar-lista')) RiznicaManager.prikaziPutnika();
        UIManager.prikaziObavestenje('Avatar', 'Izbor je sačuvan na uređaju. Avatar će se promeniti kada server potvrdi izbor.');
        if (profil === this.playerId) this.posaljiOdmah();
    },

    zatraziOperaciju(kat, id) {
        if (!this.spreman || !this.playerId || this.playerId !== PodesavanjaManager.postavke.playerId) {
            UIManager.prikaziObavestenje('Prijava', 'Sačekaj potvrdu profila.');
            return;
        }
        this.evidentiraj();
        const red = this.redZaUpis();
        if (!red) return UIManager.prikaziObavestenje('Sinhronizacija', 'Red napretka čeka proveru. Zahtev nije sačuvan.');
        red.nacrt ??= { verzija: 2, podesavanja: {}, riznica: { podaci: {} }, trofeji: [] };
        red.nacrt.operacije ??= [];
        const ranije = [...(red.poslato?.napredak.operacije || []), ...red.nacrt.operacije];
        if (!ranije.some(o => o.kat === kat && o.id === id)) {
            red.nacrt.operacije.push({ kat, id });
            red.osnova ??= this.izborServera;
            localStorage.setItem(this.kljucReda(), JSON.stringify(red));
        }
        UIManager.prikaziObavestenje('Čeka se potvrda', 'Zahtev je sačuvan. Stanje će se ažurirati kada server potvrdi upis.');
        this.posaljiOdmah();
    },

    prikaziIshod(operacije, stanje) {
        if (!operacije?.length || !stanje) return;
        const poruke = [];
        let ishod = '';
        for (const { kat, id } of operacije) {
            if (kat === 'trofeji') {
                const uspeh = stanje.trofeji?.some(t => t.id === id && t.preuzeto);
                if (uspeh && UIManager.prviPrikaz?.('trofej', id) !== false) ishod = 'dukati';
                if (uspeh) window.Zvuci?.pusti('nagrada', ['trofej', id]);
                poruke.push(uspeh ? 'Nagrada je preuzeta.' : 'Uslov za trofej nije potvrđen.');
            } else {
                const uspeh = stanje.riznica?.podaci?.[kat]?.some(a => a.id === id && a.kupljeno);
                if (uspeh && UIManager.prviPrikaz?.('kupovina', [kat, id]) !== false && !ishod) ishod = 'potvrda';
                if (uspeh) window.Zvuci?.pusti('nagrada', ['kupovina', kat, id]);
                poruke.push(uspeh ? 'Predmet je otključan.' : 'Kupovina nije odobrena. Proveri stanje dukata.');
            }
        }
        if (document.querySelector('#riznica-screen.active')) RiznicaManager.osveziPrikaz();
        if (document.querySelector('#trofeji-main-screen.active')) TrofejiManager.osveziPrikaz();
        UIManager.prikaziObavestenje('Potvrda servera', poruke.join('<br>'), null, 'U redu', ishod);
    },

    zakaziSlanje() {
        if (this.evidentiraj()) this.ponoviZa(700);
    },

    ponoviZa(ms) {
        clearTimeout(this.tajmerSlanja);
        this.tajmerSlanja = setTimeout(() => this.posaljiOdmah(), ms);
    },

    sinhronizujOdmah() {
        if (this.primenaUToku || !this.spreman) return;
        this.evidentiraj();
        clearTimeout(this.tajmerSlanja);
        this.posaljiOdmah();
    },

    posaljiOdmah() {
        if (!this.spreman || this.zahtev || typeof Game === 'undefined' || !Game.socket?.connected) return;
        const kljuc = this.kljucReda();
        const red = this.redZaUpis();
        if (!red || (!red.poslato && !red.nacrt)) return;
        // Zamrzni paket pre slanja. Sledeće izmene idu u zaseban nacrt.
        if (!red.poslato) {
            const id = globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
            red.poslato = { id, napredak: red.nacrt };
            delete red.nacrt;
            try { localStorage.setItem(kljuc, JSON.stringify(red)); }
            catch { this.ponoviZa(5000); return; }
        }
        const zahtev = this.zahtev = { playerId: this.playerId, revizija: this.revizija, ...red.poslato };
        Game.socket.timeout(12000).emit('sacuvajCloudNapredak', zahtev, (greska, odgovor) => {
            if (this.zahtev !== zahtev) return;
            this.zahtev = null;
            if (greska || !odgovor?.sinhronizacija || (odgovor.playerId && odgovor.playerId !== this.playerId)
                || (!odgovor.uspeh && odgovor.kod !== 'SUKOB_REVIZIJE')) {
                this.ponoviZa(5000);
                return;
            }
            // Promene nastale dok je zahtev putovao ostaju u redu.
            const preostalo = this.redZaUpis();
            if (!preostalo) return;
            if (odgovor.sinhronizacija.revizija < this.revizija) {
                this.ponoviZa(250);
                return;
            }
            this.uskladiIzbor(preostalo, odgovor.sinhronizacija, odgovor.uspeh && !odgovor.duplikat);
            if (!odgovor.uspeh && preostalo.poslato) {
                try { localStorage.setItem(kljuc, JSON.stringify(preostalo)); }
                catch { this.ponoviZa(5000); return; }
            }
            if (odgovor.uspeh && preostalo?.poslato?.id === zahtev.id) {
                delete preostalo.poslato;
                try {
                    if (preostalo.nacrt) localStorage.setItem(kljuc, JSON.stringify(preostalo));
                    else localStorage.removeItem(kljuc);
                } catch {
                    this.ponoviZa(5000);
                    UIManager.prikaziObavestenje('Sinhronizacija','Server je potvrdio izmenu. Ponovo ćemo pokušati da sačuvamo podatke na uređaju.');
                    return;
                }
            }
            this.uskladi(odgovor.sinhronizacija);
            if (odgovor.uspeh && zahtev.napredak.avatar && !preostalo.nacrt?.avatar) {
                PodesavanjaManager.azurirajAvatarPreview?.();
                if (odgovor.sinhronizacija.avatar !== zahtev.napredak.avatar)
                    UIManager.prikaziObavestenje('Avatar','Server nije prihvatio izbor. Izaberi ponovo.');
            }
            if (odgovor.uspeh) this.prikaziIshod(zahtev.napredak.operacije, odgovor.sinhronizacija.napredak);
            if (localStorage.getItem(kljuc)) this.ponoviZa(250);
        });
    },

    primeniNapredak: function(napredak) {
        if (!napredak || typeof napredak !== "object") return;
        this.primenaUToku = true;
        try {
            this.upisiLokalno(napredak);
        } finally {
            this.primenaUToku = false;
        }
    },

    upisiLokalno(napredak) {

        const upisiJSON = (kljuc, vrednost) => {
            if (vrednost !== null && typeof vrednost !== "undefined") {
                localStorage.setItem(kljuc, JSON.stringify(vrednost));
            }
        };

        const pm = typeof PodesavanjaManager === 'undefined' ? null : PodesavanjaManager;
        if (pm && typeof napredak.podesavanja?.tema === 'string') {
            pm.postavke.tema = napredak.podesavanja.tema === 'pustinja' ? 'planina' : napredak.podesavanja.tema;
        }
        upisiJSON("zemljopis_riznica", napredak.riznica);
        if (typeof RiznicaManager !== "undefined") {
            if (napredak.riznica) RiznicaManager.init();
            else RiznicaManager.normalizujTeme?.();
        }
        if (pm) {
            if (napredak.avatar !== pm.postavke.avatar && pm.avatari?.some(a => a.id === napredak.avatar)) {
                pm.postavke.avatar = napredak.avatar;
                pm.azurirajAvatarPreview();
                pm.azurirajProfilOpcije();
            }
            pm.snimiULokalnuMemoriju();
            pm.primeniPostavkeGlobalno();
        }
        if (typeof RiznicaManager !== 'undefined' && globalThis.document?.querySelector?.('#riznica-screen.active')) {
            RiznicaManager.osveziPrikaz();
        }

        upisiJSON("zemljopis_trofeji", napredak.trofeji);
        if (Array.isArray(napredak.trofeji) && typeof TrofejiManager !== "undefined") {
            TrofejiManager.init();
        }

        // Sažetak iz oblaka ne sadrži rok ni sve podatke aktivne partije.
        const dnevni = typeof DnevniIzazovManager !== "undefined" ? DnevniIzazovManager : null;
        if (!dnevni?.izazovUToku && !dnevni?.zavrsavanjeUToku) {
            const sazetak = napredak.dnevniIzazov;
            const lokalni = dnevni?.dnevniPodaci;
            const isti = sazetak?.datumId && lokalni?.datumId === sazetak.datumId && !lokalni.treningId;
            let stanje = sazetak;
            if (isti && lokalni.odigrano && (lokalni.rezultat || lokalni.x2Preuzet)) {
                stanje = lokalni;
                if (sazetak.x2Preuzet && !lokalni.rezultat?.x2Preuzet && lokalni.rezultat) {
                    const bonus = { x2Preuzet: true, x2BonusDukata: sazetak.x2BonusDukata, ukupnoDukata: sazetak.ukupnoDukata };
                    Object.assign(lokalni.rezultat, bonus);
                    if (dnevni.datumRezimea === sazetak.datumId && !dnevni.poslednjiRezultat?.trening)
                        dnevni.osveziDnevniRezultatModal(bonus);
                }
            }
            upisiJSON("zemljopis_dnevni_izazov", stanje);
            if (stanje && dnevni && !lokalni?.treningId) dnevni.dnevniPodaci = stanje;
        }

        if (napredak.tokeni && typeof napredak.tokeni.stanje !== 'undefined') {
            const { stanje, datum, revizija } = napredak.tokeni;
            if (typeof TokeniManager !== 'undefined') TokeniManager.postaviServerskoStanje(stanje, datum, revizija, napredak.tokeni.dopune);
            else {
                localStorage.setItem('zemljopis_tokeni_stanje', String(stanje));
                if (datum) localStorage.setItem('zemljopis_datum_tokena', datum);
            }
        }

        if (napredak.kvartal && typeof KvartalniNivoManager !== 'undefined' &&
            KvartalniNivoManager.prihvatiRedosled && !KvartalniNivoManager.prihvatiRedosled(napredak.kvartal))
            napredak = { ...napredak, kvartal: null };
        if (napredak.kvartal) upisiJSON("zemljopis_kvartal", napredak.kvartal);
        if (napredak.kvartal && typeof KvartalniNivoManager !== "undefined") {
            KvartalniNivoManager.statistika = napredak.kvartal;
            KvartalniNivoManager.azurirajBedzUMeniju();
        }

        // Veze i dostupnost dolaze iz sinhronizacije prijavljenog profila.
    }
};
