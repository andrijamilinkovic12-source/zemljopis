// game.js - Glavna logika koja upravlja tokom igre sa MULTIPLAYER (Socket.IO) integracijom

const Game = {
    // === MULTIPLAYER VARIJABLE ===
    // Lokalni pregled na portu 3000 koristi lokalni backend; Android i produkcija ostaju na Renderu.
    socketURL: window.location.protocol === 'http:' && window.location.port === '3000'
        ? window.location.origin
        : 'https://zemljopis.onrender.com',
    socket: null,
    profilPrijavljen: false,
    trenutnaSoba: null,
    jeHost: false,
    odustajanjeOdSobeNaCekanju: false,

    // === LOKALNE VARIJABLE ===
    trenutniMod: '',
    tipOnlineModa: '',
    zadatoSlovo: '',
    tajmerInterval: null,
    preostaloVreme: 120, 
    trenutnaRunda: 1, 
    ukupanScore: 0,   
    ukupnoTacnihOdgovora: 0, 
    brojIgracaUSobi: 0, 
    rezultatiProtivnika: {}, 
    iskoriscenaSlova: [], 
    rundaUToku: false, 
    kazneniPoeni: 0, 
    antiCheatTimeout: null, 
    partijaId: null,
    ishodOnlineMecaPoslat: false,
    aktivniIgraciNaKraju: null,
    odstupanjeServerVremena: 0,
    vremeSinhronizovano: false,
    procenjeniRtt: null,
    procenjenaGreskaSata: null,
    sinhronizacijaVremenaGeneracija: 0,
    tajmerPocetkaRunde: null,
    rafPocetkaRunde: null,
    tajmerPregledaRunde: null,
    krajRundeAt: 0,
    aktivnaRundaId: null,

    aktivniPozivSobe: null,
    naplataSoloUToku: false,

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

    formatirajTekst: function(tekst) {
        if (typeof PodesavanjaManager !== 'undefined' && typeof PodesavanjaManager.formatirajTekst === 'function') {
            return PodesavanjaManager.formatirajTekst(tekst);
        }
        return tekst === null || typeof tekst === 'undefined' ? "" : String(tekst);
    },

    nazivKategorije: function(kategorija, fallback) {
        if (typeof CategoryIcons !== 'undefined' && typeof CategoryIcons.naziv === 'function') {
            return CategoryIcons.naziv(kategorija, fallback);
        }
        return fallback || kategorija || "";
    },

    renderujKategoriju: function(kategorija, naziv, labelClass = 'category-label') {
        if (typeof CategoryIcons !== 'undefined' && typeof CategoryIcons.labelHtml === 'function') {
            return CategoryIcons.labelHtml(kategorija, naziv, { labelClass });
        }

        return `<span class="${this.escapeHtml(labelClass)}"><span class="category-label-text">${this.escapeHtml(this.formatirajTekst(naziv || kategorija || ""))}</span></span>`;
    },

    init: function() {
        this.podesiTastaturu();
        document.addEventListener('input', e => {
            if (this.rundaUToku && e.target.matches?.('#game-board .game-input')) this.sacuvajTablu();
        });
        window.addEventListener('pagehide', () => { if (this.rundaUToku) this.sacuvajTablu(); });
        this.poveziSeNaServer();
        
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                this.ulazakUPozadinu();
            } else if (document.visibilityState === 'visible') {
                if (this.antiCheatTimeout) {
                    clearTimeout(this.antiCheatTimeout);
                    this.antiCheatTimeout = null;
                }
                this.proveriPozadinu();
                this.proveriIstekSoloRundePoRealnomVremenu();
            }
        });

        if (typeof window !== 'undefined') {
            window.addEventListener('focus', () => this.proveriIstekSoloRundePoRealnomVremenu());
            window.addEventListener('pageshow', () => this.proveriIstekSoloRundePoRealnomVremenu());

            const capacitorApp = window.Capacitor
                && window.Capacitor.Plugins
                && window.Capacitor.Plugins.App;
            if (capacitorApp && typeof capacitorApp.addListener === 'function') {
                try {
                    capacitorApp.addListener('appStateChange', (stanje = {}) => {
                        if (stanje.isActive === false) this.ulazakUPozadinu();
                        else {
                            this.proveriPozadinu();
                            this.proveriIstekSoloRundePoRealnomVremenu();
                        }
                    });
                } catch (error) {
                    console.warn('Capacitor appStateChange listener nije dostupan:', error);
                }
            }
        }

        // Uvod ostaje kao ulazni ekran dok korisnik ne izabere Google ili gosta.
        this.odloziZaSesiju(() => {
            const splashScreen = document.getElementById('splash-screen');
            if (splashScreen) splashScreen.classList.add('login-ready');
            if (typeof PodesavanjaManager !== 'undefined') PodesavanjaManager.postaviSetupPoruku("");
        }, 4800);
    },

    // Jedna instanca veze pripada samo jednoj sesiji. I povratak na isti
    // nalog dobija novi objekat, pa ne može prihvatiti stare potvrde.
    vezaZaSesiju(raw) {
        let aktivna = true;
        const omotaci = new WeakMap();
        const cuvaj = fn => (...args) => { if (aktivna) return fn(...args); };
        const posalji = (ms, ime, ...args) => {
            if (!aktivna) return;
            if (typeof args.at(-1) === 'function') args[args.length - 1] = cuvaj(args.at(-1));
            (ms == null ? raw : raw.timeout(ms)).emit(ime, ...args);
        };
        const veza = {
            get connected() { return aktivna && raw.connected; },
            get id() { return aktivna ? raw.id : undefined; },
            on(ime, fn) {
                if (!aktivna) return;
                const poziv = omotaci.get(fn) || cuvaj(fn);
                omotaci.set(fn, poziv);
                raw.on(ime, poziv);
            },
            off(ime, fn) {
                if (!fn) raw.off(ime);
                else if (omotaci.has(fn)) raw.off(ime, omotaci.get(fn));
            },
            emit: (...args) => posalji(null, ...args),
            timeout: ms => ({ emit: (...args) => posalji(ms, ...args) }),
            odjavi() {
                if (!aktivna) return Promise.resolve(false);
                aktivna = false;
                return new Promise(resolve => {
                    const kraj = uspeh => {
                        raw.disconnect();
                        resolve(uspeh);
                    };
                    if (!raw.connected) return kraj(false);
                    raw.timeout(2500).emit('odjaviProfil', (greska, odgovor) =>
                        kraj(!greska && odgovor?.uspeh === true));
                });
            }
        };
        return veza;
    },

    odloziZaSesiju(fn, ms) {
        const veza = this.socket;
        return setTimeout(() => { if (veza === this.socket) fn(); }, ms);
    },

    prekiniNeuspeluPrijavu() {
        // Posle isteka zahteva server još može poslati podatke na staru vezu.
        SinhronizacijaManager.evidentiraj();
        SinhronizacijaManager.zaustaviZaPromenuProfila();
        this.zavrsiSesiju();
        this.poveziSeNaServer();
    },

    zavrsiSesiju() {
        this.odlozenMec = null;
        this.dokazVeze = this.prekidMeca = this.sakrivenOd = this.odustaoOffline = null;
        this.soloProveren = this.trazenjeSobe = this.onlineMec = this.obnovaUToku = false;
        this.pokusajiVeze = 0;
        clearTimeout(this.novaPrijava);
        this.skloniPorukuVeze();
        this.sinhronizacijaVremenaGeneracija++;
        const potvrda = this.socket?.odjavi?.();
        this.socket = null;
        this.profilPrijavljen = this.prijavaProfilaUToku = false;
        this.zaustaviTajmereRunde();
        clearTimeout(this.antiCheatTimeout);
        Object.assign(this, { trenutnaSoba: null, jeHost: false, aktivniPozivSobe: null,
            odustajanjeOdSobeNaCekanju: false, tipOnlineModa: '', ishodOnlineMecaPoslat: false,
            krajRundeAt: 0, preostaloVreme: 120, partijaId: null, aktivnaRundaId: null, aktivniIgraciNaKraju: null,
            rezultatiProtivnika: {}, iskoriscenaSlova: [], ukupanScore: 0, ukupnoTacnihOdgovora: 0,
            rundaUToku: false, trenutnaRunda: 1, trenutniMod: '', zadatoSlovo: '',
            naplataSoloUToku: false, bonusMeca: null, kazneniPoeni: 0, brojIgracaUSobi: 0 });
        return potvrda;
    },

    poveziSeNaServer: function() {
        if (typeof io !== 'undefined') {
            this.socket = this.vezaZaSesiju(io(this.socketURL, { forceNew: true }));
            
            if (typeof GlobalChatManager !== 'undefined') {
                GlobalChatManager.poveziSokete(this.socket);
            }

            if (typeof KvizManager !== 'undefined') {
                KvizManager.poveziSokete(this.socket);
            }

            this.socket.on('dokazVeze', dokaz => { this.dokazVeze = dokaz; });
            this.socket.on('disconnect', () => this.prekinutaVeza());
            this.socket.on('stanjeMeca', p => this.primiStanjeMeca(p));
            this.socket.on('vezaMeca', p => {
                if (p.tip === 'povratak') {
                    const tabela = this.rezultatiProtivnika;
                    if (tabela?.[p.id]) {
                        tabela[p.novi] = tabela[p.id];
                        delete tabela[p.id];
                    }
                    if (p.novi !== this.socket.id) this.porukaVeze('Igrač se vratio u meč.');
                } else this.porukaVeze('Igrač je izgubio vezu. Povratak', p.doAt - p.serverVreme);
            });
            this.socket.on('izbacenPozadina', () => {
                if (this.onlineMec) this.izbaciZbogVremena();
            });
            this.socket.on('povratMeca', id => {
                const k = 'zemljopis_povrat_' + PodesavanjaManager.postavke.playerId;
                if (localStorage.getItem(k) === id) return;
                this.porukaVeze('Meč je tehnički prekinut. Server je potvrdio povrat tokena.');
                localStorage.setItem(k, id);
            });
            this.socket.on('connect', () => {
                this.vremeSinhronizovano = false;
                this.sinhronizujVremeSaServerom();
                if (this.dokazVeze) this.obnoviVezu();
                else this.prijaviSacuvanProfil();
            });

            this.socket.on('podaciProfila', (podaci) => {
                if (!podaci?.playerId) return;
                const settings = PodesavanjaManager;
                if (podaci.googlePovezan && settings.postavke.profilTip !== 'google')
                    settings.zapamtiGosta();
                const prethodni = settings.postavke.playerId;
                if (prethodni !== podaci.playerId && (prethodni || !settings.postavke.profilZavrsen)) {
                    SinhronizacijaManager.zaustaviZaPromenuProfila();
                    SinhronizacijaManager.ocistiLokalniNapredakZaDrugiProfil(!prethodni);
                    settings.postavke.profilZavrsen = false;
                }

                if (typeof PodesavanjaManager !== 'undefined' && podaci) {
                    if (podaci.nadimak) PodesavanjaManager.postavke.nadimak = podaci.nadimak;
                    if (podaci.avatar) PodesavanjaManager.postavke.avatar = podaci.avatar;
                    if (podaci.playerId) PodesavanjaManager.postavke.playerId = podaci.playerId;
                    PodesavanjaManager.postavke.profilTip = podaci.googlePovezan ? "google" : "lokalni";
                    PodesavanjaManager.postavke.googleUid = podaci.googleUid || null;
                    PodesavanjaManager.primeniPostavkeGlobalno();
                    PodesavanjaManager.snimiULokalnuMemoriju();
                    if (typeof PodesavanjaManager.azurirajProfilOpcije === "function") {
                        PodesavanjaManager.azurirajProfilOpcije();
                    }
                }
                
                const dukatiEl = document.getElementById('meni-dukati');
                const tokeniEl = document.getElementById('meni-tokeni');
                const tokeniVelikoEl = document.getElementById('tokeni-stanje-veliko');
                
                const imaCloudRiznicu = Boolean(podaci.sinhronizacija?.imaPodatke);
                if (typeof RiznicaManager !== 'undefined') {
                    RiznicaManager.besplatanTestRezim = podaci.testRiznica === true;
                    if (!imaCloudRiznicu) {
                        RiznicaManager.postaviPocetneDukateAkoNemaStanja(podaci.dukati);
                    } else {
                        RiznicaManager.azurirajPrikazDukata();
                    }
                } else if (dukatiEl) {
                    dukatiEl.innerText = podaci.dukati;
                }
                if (typeof TokeniManager !== 'undefined') {
                    TokeniManager.testReklame = podaci.testReklame === true;
                    TokeniManager.reklameDostupne = podaci.reklameDostupne === true;
                    TokeniManager.postaviServerskoStanje(
                        podaci.tokeni,
                        podaci.sinhronizacija?.napredak?.tokeni?.datum, podaci.sinhronizacija?.napredak?.tokeni?.revizija
                    );
                } else {
                    if (tokeniEl) tokeniEl.innerText = `${podaci.tokeni}/3`;
                    if (tokeniVelikoEl) tokeniVelikoEl.innerText = podaci.tokeni;
                }
                if (typeof SinhronizacijaManager !== 'undefined') {
                    SinhronizacijaManager.obradiProfil(podaci);
                    if (typeof TokeniManager !== 'undefined') TokeniManager.oporaviNagrade?.();
                    if (typeof GlobalChatManager !== 'undefined') GlobalChatManager.ucitajUtisaneIgrace();
                }
            });

            this.socket.on('osveziMojeKvartalnePodatke', (podaci) => {
                if (typeof KvartalniNivoManager !== 'undefined') {
                    KvartalniNivoManager.primiMojePodatke(podaci);
                }
            });

            this.socket.on('kvartalnaTopListaServer', (podaci) => {
                if (typeof KvartalniNivoManager !== 'undefined') {
                    KvartalniNivoManager.primiTopListe(podaci);
                }
            });

            this.socket.on('azurirajBrojOnline', (broj) => {
                const el = document.getElementById('meni-online');
                if (el) el.innerText = broj;
            });

            this.socket.on('listaOnlineIgraca', (lista) => {
                if (typeof OnlineIgraciManager !== 'undefined') {
                    OnlineIgraciManager.renderLista(lista);
                }
            });

            this.socket.on('zahtevZaPrijateljstvo', (podaci) => {
                if (typeof OnlineIgraciManager !== 'undefined') {
                    OnlineIgraciManager.prikaziZahtev(podaci);
                }
            });

            this.socket.on('odgovorPrijateljstvo', (podaci) => {
                if (podaci.prihvaceno && typeof OnlineIgraciManager !== 'undefined') {
                    OnlineIgraciManager.uspesnoDodatPrijatelj(podaci);
                } else if (!podaci.prihvaceno) {
                    UIManager.prikaziObavestenje("Odbijeno", `<b data-zadrzi-izvorno-pismo="true" style="color:#ff416c;">${podaci.imePrijatelja}</b> je odbio/la tvoj zahtev za prijateljstvo.`, null, "U redu");
                }
            });

            this.socket.on('sinhronizacijaPrijatelja', (podaci) => {
                if (typeof SobaPrijateljaManager !== 'undefined') {
                    SobaPrijateljaManager.primiSinhronizaciju(podaci);
                }
            });

            this.socket.on('noviOfflineZahtev', (zahtev) => {
                const imePosiljaoca = typeof zahtev === "string" ? zahtev : zahtev.ime;
                UIManager.prikaziObavestenje(
                    "Novi zahtev!", 
                    `Igrač <b data-zadrzi-izvorno-pismo="true" style="color:#f5af19;">${imePosiljaoca}</b> ti je poslao zahtev za prijateljstvo!`,
                    () => {
                        if (typeof SobaPrijateljaManager !== 'undefined') SobaPrijateljaManager.otvoriEkran();
                    }, 
                    "Pogledaj"
                );
                this.socket.emit('traziOsvezenjePrijatelja');
            });

            this.socket.on('pozivUSobu', (podaci) => {
                if (TokeniManager.nakonDopune || document.querySelector('#confirm-modal.dopuna-tokena.active')) {
                    this.socket.emit('odbijPozivUSobu', { kodSobe: podaci.kodSobe });
                    return;
                }
                const modal = document.getElementById('game-invite-modal');
                if (modal) {
                    this.aktivniPozivSobe = podaci;
                    document.getElementById('game-invite-name').innerText = podaci.hostIme;
                    document.getElementById('btn-prihvati-igru').onclick = () => {
                        modal.classList.remove('active');
                        this.aktivniPozivSobe = null;
                        this.pridruziSeSobiDirektno(podaci.kodSobe); 
                    };
                    modal.classList.add('active');
                }
            });

            this.socket.on('pozivUSobuOtkazan', (podaci = {}) => {
                this.aktivniPozivSobe = null;
                const modal = document.getElementById('game-invite-modal');
                if (modal) modal.classList.remove('active');
                UIManager.prikaziObavestenje(
                    "Poziv je otkazan",
                    `Host <b data-zadrzi-izvorno-pismo="true" style="color:#f5af19;">${podaci.ime || "sobe"}</b> je zatvorio sobu pre početka meča.`,
                    null,
                    "U redu"
                );
            });

            this.socket.on('dogadjajSobe', (dogadjaj) => {
                this.obradiDogadjajSobe(dogadjaj);
            });

            this.socket.on('noviIgracUSobi', (podaci) => {
                if (podaci && podaci._dogadjajSobe) return;
                if (this.jeHost) {
                    if (podaci.brojIgraca < podaci.max) {
                        UIManager.prikaziObavestenje(
                            "Nova prijava",
                            `Tvoj prijatelj se povezao!<br><br>Trenutno igrača: <b style="color:#f5af19; font-size: 1.2rem;">${podaci.brojIgraca}/${podaci.max}</b><br><br>Čekamo ostale...`,
                            null, 
                            "Čekam..."
                        );
                    } else {
                        UIManager.prikaziObavestenje(
                            "Soba je puna!",
                            `Svi igrači su uspešno ušli! (<b style="color:#38ef7d;">${podaci.max}/${podaci.max}</b>)<br><br>Meč može da počne.`,
                            () => { this.socket.emit('pokreniIgru', this.trenutnaSoba); },
                            "Započni igru"
                        );
                    }
                } else {
                    if (podaci.brojIgraca === podaci.max) {
                        UIManager.prikaziObavestenje(
                            "Soba je puna!", 
                            "Svi igrači su tu! Čekamo hosta da pokrene meč...", 
                            null, 
                            "Spreman sam"
                        );
                    }
                }
            });

            this.socket.on('hostJeNapustioSobu', (podaci = {}) => {
                if (podaci && podaci._dogadjajSobe) return;
                this.rundaUToku = false;
                this.zaustaviTajmereRunde();
                this.trenutnaSoba = null;
                this.jeHost = false;
                UIManager.prikaziObavestenje(
                    "Soba je zatvorena",
                    `Host <b style="color:#f5af19;">${podaci.ime || "sobe"}</b> je napustio sobu pre početka meča.<br><br>Soba više nije aktivna.`,
                    () => this.povratakUMeni(),
                    "Nazad u meni"
                );
            });

            this.socket.on('igraPocela', (podaci) => {
                UIManager.zatvoriObavestenje();
                this.onlineMec = true;
                this.pokreniIgru('multi', podaci.slovo, podaci);
            });

            this.socket.on('tokeniAzurirani', (podaci = {}) => {
                if (typeof TokeniManager !== 'undefined') {
                    TokeniManager.postaviServerskoStanje(podaci.stanje, podaci.datum, podaci.revizija);
                }
            });

            this.socket.on('pocetakMecaOdbijen', (podaci = {}) => {
                if (podaci.kod === 'NEMA_TOKENA') {
                    const kod = podaci.kodSobe;
                    if (this.trenutnaSoba !== kod) return;
                    TokeniManager.postaviServerskoStanje(0);
                    return this.dopunaZaIgru(() => {
                        if (this.trenutnaSoba === kod) this.socket.emit('nastaviPosleDopune', kod);
                    }, () => {
                        if (this.trenutnaSoba === kod) this.napustiAktivnuSobu('bez_tokena');
                    });
                }
                UIManager.prikaziObavestenje(
                    'Meč nije počeo',
                    podaci.poruka || 'Jedan od igrača nema token za ovaj meč.',
                    null,
                    'U redu'
                );
            });

            this.socket.on('sviOdgovoriPrikupjeni', (odgovoriSobe, vremenskiPlan = {}) => {
                if (vremenskiPlan.partijaId && vremenskiPlan.partijaId !== this.partijaId) return;
                if (vremenskiPlan.rundaId && vremenskiPlan.rundaId === this.obradjenaRundaId) return;
                if (vremenskiPlan.poslednjaRunda) this.onlineMec = false;
                this.obradjenaRundaId = vremenskiPlan.rundaId;
                UIManager.zatvoriObavestenje();
                
                this.rundaUToku = false;
                this.zaustaviTajmereRunde();
                
                if (typeof KeyboardManager !== 'undefined') {
                    KeyboardManager.hideKeyboard();
                }

                const inputs = document.querySelectorAll('#game-board .game-input');
                inputs.forEach(input => input.disabled = true);

                this.obradiMultiplayerOdgovore(odgovoriSobe, vremenskiPlan);
            });

            this.socket.on('sledecaRundaPocinje', (podaci) => {
                UIManager.zatvoriObavestenje();
                this.trenutnaRunda = podaci.runda;
                this.zapocniRundu(podaci.slovo, podaci);
            });

            this.socket.on('azuriranjeJavneSobe', (podaci) => {
                if (podaci && podaci._dogadjajSobe) return;
                this.prikaziCekanjeJavneSobe(podaci.brojIgraca, podaci.max);
            });

            this.socket.on('igracNapustioSobu', (podaci) => {
                if (podaci && podaci._dogadjajSobe) return;
                if (podaci.uIgri && podaci.ime) {
                    let razlogTekst = "je napustio meč.";
                    if (podaci.razlog === 'varanje' || podaci.razlog === 'anti_cit') razlogTekst = "je izbačen zbog izlaska iz aplikacije (zaštita od varanja).";
                    else if (podaci.razlog === 'diskonekt') razlogTekst = "je izgubio konekciju sa serverom.";
                    
                    UIManager.prikaziObavestenje(
                        "Igrač izbačen/napustio",
                        `<b data-zadrzi-izvorno-pismo="true" style="color:#ff416c;">${podaci.ime}</b> ${razlogTekst}<br><br>U meču je ostalo igrača: <b style="color:#f5af19;">${podaci.ostaloIgraca}</b>.`,
                        null,
                        "Nastavi igru"
                    );
                } else if (podaci.ime && this.trenutnaSoba === podaci.kodSobe) {
                    const broj = `${podaci.ostaloIgraca}/${podaci.max || this.brojIgracaUSobi}`;
                    const naslov = podaci.javna ? "Igrač je odustao" : "Igrač je napustio sobu";
                    const poruka = `<b data-zadrzi-izvorno-pismo="true" style="color:#f5af19;">${podaci.ime}</b> je izašao pre početka meča.<br><br>Igrača u sobi: <b style="color:#f5af19;">${broj}</b>.`;
                    UIManager.prikaziObavestenje(
                        naslov,
                        podaci.javna
                            ? `${poruka}<br><br>Čekamo novog protivnika.`
                            : `${poruka}<br><br>${this.jeHost ? "Možeš nastaviti da čekaš ostale igrače." : "Čekamo da host pokrene meč."}`,
                        () => {
                            if (podaci.javna) {
                                this.prikaziCekanjeJavneSobe(podaci.ostaloIgraca, podaci.max);
                            }
                        },
                        podaci.javna ? "Nastavi čekanje" : "U redu"
                    );
                }
            });

            this.socket.on('pobedaZbogNapustanja', (podaci = {}) => {
                if (podaci && podaci._dogadjajSobe) return;
                if (this.aktivniIgraciNaKraju) return;

                this.rundaUToku = false;
                this.zaustaviTajmereRunde();
                
                if (typeof KeyboardManager !== 'undefined') {
                    KeyboardManager.hideKeyboard();
                }
                document.querySelectorAll('#game-board .game-input').forEach(input => input.disabled = true);
                
                if (typeof TrofejiManager !== 'undefined') TrofejiManager.azurirajNapredak('pobede', 1);
                
                UIManager.prikaziObavestenje(
                    '<span class="pehar-ikona" aria-hidden="true"></span>AUTOMATSKA POBEDA',
                    `${podaci.napustioIme ? `<b style='color:#ff416c'>${podaci.napustioIme}</b> je poslednji napustio meč.<br><br>` : ""}Svi protivnici su napustili meč ili su izbačeni.<br><br><b style='color:#38ef7d'>Ostao si jedini igrač i osvojio 1. mesto!</b>`,
                    () => {
                        this.trenutnaSoba = null;
                        this.jeHost = false;
                        this.povratakUMeni();
                    },
                    "Završi" 
                );
            });

        } else {
            console.error("Socket.IO nije učitan! Proveri index.html");
        }
    },

    lokalnoMonotonoSada: function() {
        if (
            typeof performance !== 'undefined'
            && Number.isFinite(performance.timeOrigin)
            && typeof performance.now === 'function'
        ) {
            return performance.timeOrigin + performance.now();
        }
        return Date.now();
    },

    sinhronizujVremeSaServerom: function(opcije = {}, callback = () => {}) {
        if (typeof opcije === 'function') {
            callback = opcije;
            opcije = {};
        }

        if (!this.socket || !this.socket.connected) {
            callback({ uspeh: false });
            return;
        }

        const generacija = ++this.sinhronizacijaVremenaGeneracija;
        const brojPokusaja = Math.max(3, Number(opcije.brojPokusaja) || 7);
        const razmakMs = Math.max(35, Number(opcije.razmakMs) || 70);
        const timeoutMs = Math.max(600, Number(opcije.timeoutMs) || 1400);
        const uzorci = [];
        let zavrseniPokusaji = 0;
        let zavrseno = false;

        const zavrsiSinhronizaciju = () => {
            if (zavrseno || generacija !== this.sinhronizacijaVremenaGeneracija) return;
            if (zavrseniPokusaji < brojPokusaja) return;
            zavrseno = true;

            if (uzorci.length === 0) {
                callback({ uspeh: false });
                return;
            }

            uzorci.sort((a, b) => a.rtt - b.rtt);
            const najbolji = uzorci.slice(0, Math.min(3, uzorci.length));
            const odstupanja = najbolji
                .map(uzorak => uzorak.odstupanje)
                .sort((a, b) => a - b);
            const srednjiIndeks = Math.floor(odstupanja.length / 2);
            const preciznoOdstupanje = odstupanja.length % 2 === 1
                ? odstupanja[srednjiIndeks]
                : (odstupanja[srednjiIndeks - 1] + odstupanja[srednjiIndeks]) / 2;

            this.odstupanjeServerVremena = preciznoOdstupanje;
            this.procenjeniRtt = najbolji[0].rtt;
            this.procenjenaGreskaSata = Math.ceil(najbolji[0].rtt / 2);
            this.vremeSinhronizovano = true;

            callback({
                uspeh: true,
                rtt: this.procenjeniRtt,
                procenjenaGreska: this.procenjenaGreskaSata
            });
        };

        for (let i = 0; i < brojPokusaja; i++) {
            this.odloziZaSesiju(() => {
                if (
                    generacija !== this.sinhronizacijaVremenaGeneracija
                    || !this.socket
                    || !this.socket.connected
                ) {
                    zavrseniPokusaji++;
                    zavrsiSinhronizaciju();
                    return;
                }

                const poslatoAt = this.lokalnoMonotonoSada();
                this.socket.timeout(timeoutMs).emit('sinhronizujVreme', (greska, odgovor) => {
                    const primljenoAt = this.lokalnoMonotonoSada();
                    const serverVreme = Number(odgovor && odgovor.serverVreme);

                    if (!greska && Number.isFinite(serverVreme)) {
                        uzorci.push({
                            rtt: primljenoAt - poslatoAt,
                            odstupanje: serverVreme - ((poslatoAt + primljenoAt) / 2)
                        });
                    }

                    zavrseniPokusaji++;
                    zavrsiSinhronizaciju();
                });
            }, i * razmakMs);
        }
    },

    serverSada: function() {
        return this.lokalnoMonotonoSada() + this.odstupanjeServerVremena;
    },

    zaustaviTajmereRunde: function() {
        clearTimeout(this.tajmerPocetkaRunde);
        clearInterval(this.tajmerInterval);
        clearInterval(this.tajmerPregledaRunde);
        if (this.rafPocetkaRunde && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.rafPocetkaRunde);
        }
        this.tajmerPocetkaRunde = null;
        this.tajmerInterval = null;
        this.tajmerPregledaRunde = null;
        this.rafPocetkaRunde = null;
        this.krajRundeAt = 0;
    },

    proveriIstekSoloRundePoRealnomVremenu: function() {
        if (
            !this.rundaUToku
            || this.trenutniMod !== 'solo'
            || !this.krajRundeAt
        ) {
            return false;
        }

        const sada = Date.now();
        const preostalo = Math.max(0, Math.ceil((this.krajRundeAt - sada) / 1000));

        if (preostalo !== this.preostaloVreme) {
            this.preostaloVreme = preostalo;
            UIManager.azurirajTajmer(this.preostaloVreme);
        }

        if (sada >= this.krajRundeAt) {
            clearInterval(this.tajmerInterval);
            this.tajmerInterval = null;
            this.zavrsiRundu(true);
            return true;
        }

        return false;
    },

    uskladiVremeIzDogadjaja: function(podaci = {}) {
        const serverVreme = Number(podaci.serverVreme);
        if (Number.isFinite(serverVreme)) {
            const gruboOdstupanje = serverVreme - this.lokalnoMonotonoSada();
            if (!this.vremeSinhronizovano) {
                this.odstupanjeServerVremena = gruboOdstupanje;
            }
        }
    },

    zakaziPoServerskomVremenu: function(ciljAt, callback) {
        clearTimeout(this.tajmerPocetkaRunde);
        if (this.rafPocetkaRunde && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.rafPocetkaRunde);
        }

        const proveriFino = () => {
            if (this.serverSada() >= ciljAt) {
                this.rafPocetkaRunde = null;
                callback();
                return;
            }

            if (typeof requestAnimationFrame === 'function') {
                this.rafPocetkaRunde = requestAnimationFrame(proveriFino);
            } else {
                this.tajmerPocetkaRunde = this.odloziZaSesiju(proveriFino, 16);
            }
        };

        const zakaziGrubo = () => {
            const preostalo = ciljAt - this.serverSada();
            if (preostalo <= 220) {
                proveriFino();
                return;
            }
            this.tajmerPocetkaRunde = this.odloziZaSesiju(zakaziGrubo, Math.max(25, preostalo - 180));
        };

        zakaziGrubo();
    },

    skloniPorukuVeze() {
        clearInterval(this.odbrojavanjeVeze);
        clearTimeout(this.sakrivanjeVeze);
        if (typeof document !== 'undefined') document.getElementById('status-veze-meca')?.remove?.();
    },

    porukaVeze(tekst, ms = 0) {
        this.skloniPorukuVeze();
        const traka = document.createElement('div');
        traka.id = 'status-veze-meca';
        traka.setAttribute('role', 'status');
        traka.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 8px);left:5%;width:90%;box-sizing:border-box;padding:10px 14px;border-radius:16px;background:#162942;color:white;text-align:center;z-index:999999;pointer-events:none';
        document.body.appendChild(traka);
        const kraj = Date.now() + ms;
        const prikazi = () => {
            const n = Math.ceil((kraj - Date.now()) / 1000);
            traka.textContent = tekst + (n > 0 ? ' · ' + n + ' s' : '');
            if (n <= 0) this.skloniPorukuVeze();
        };
        if (ms > 0) {
            this.odbrojavanjeVeze = setInterval(prikazi, 250);
            prikazi();
        } else {
            traka.textContent = tekst;
            this.sakrivanjeVeze = setTimeout(() => this.skloniPorukuVeze(), 5500);
        }
    },

    prekinutaVeza() {
        this.obnovaUToku = this.prijavaProfilaUToku = false;
        this.odlozenMec = null;
        clearTimeout(this.novaPrijava);
        const kviz = typeof KvizManager !== 'undefined' && KvizManager;
        const ceka = this.trenutnaSoba || this.aktivniPozivSobe || kviz?.cekanjeUToku || this.trazenjeSobe;
        this.aktivniPozivSobe = null;
        document.getElementById('game-invite-modal')?.classList.remove('active');
        this.trazenjeSobe = false;
        if (this.onlineMec || kviz?.mecUToku) {
            this.prekidMeca = this.onlineMec ? 'multi' : 'kviz';
            if (this.onlineMec && this.rundaUToku) this.sacuvajTablu();
            this.porukaVeze('Veza je prekinuta. Pokušavamo povratak', 20000);
        } else if (ceka) {
            if (kviz?.cekanjeUToku) kviz.resetujPrikaz();
            this.trenutnaSoba = null;
            this.jeHost = this.odustajanjeOdSobeNaCekanju = false;
            UIManager.zatvoriObavestenje();
            this.porukaVeze('Veza je prekinuta. Čekanje i pozivi su otkazani.');
        }
    },

    ponoviPrijavu(fn) {
        clearTimeout(this.novaPrijava);
        const vreme = Math.min(8000, 500 * 2 ** (this.pokusajiVeze || 0));
        this.pokusajiVeze = (this.pokusajiVeze || 0) + 1;
        this.novaPrijava = this.odloziZaSesiju(() => { if (this.socket?.connected) fn(); }, vreme);
    },

    obnoviVezu() {
        if (!this.socket?.connected || this.obnovaUToku || !this.dokazVeze) return;
        this.obnovaUToku = true;
        const id = this.socket.id;
        this.socket.timeout(4000).emit('obnoviVezu', this.dokazVeze, (err, odgovor) => {
            if (id !== this.socket.id) return;
            this.obnovaUToku = false;
            if (odgovor?.uspeh) { this.profilPrijavljen = true; this.preuzmiOdlozenMec(); return; }
            if (err || !odgovor?.istek) return this.ponoviPrijavu(() => this.obnoviVezu());
            this.dokazVeze = null;
            const profil = PodesavanjaManager.postavke;
            if (profil.profilTip === 'google' || profil.googleUid) {
                this.profilPrijavljen = false;
                this.primiStanjeMeca({ poruka: 'Sesija je istekla. Prijavi se ponovo preko Google naloga.' });
                PodesavanjaManager.prikaziObavezniProfil();
            } else this.prijaviProfilKljuc(profil.profilKljuc);
        });
    },

    primiStanjeMeca(p) {
        this.pokusajiVeze = 0;
        clearTimeout(this.novaPrijava);
        const prekid = this.prekidMeca;
        this.obnovaUToku = false;
        this.prekidMeca = null;
        if (!p.mod) {
            if (prekid && !p.zauzet) {
                if (prekid === 'kviz') KvizManager.resetujPrikaz();
                else { this.trenutnaSoba = null; this.povratakUMeni(); }
            }
            if (p.poruka || prekid) this.porukaVeze(p.poruka || (p.zauzet ?
                'Čekamo potvrdu prekida prethodne veze.' : 'Aktivan meč više nije dostupan.'));
            return;
        }
        if (!this.profilPrijavljen) {
            this.odlozenMec = p;
            return;
        }
        if (this.odustaoOffline === p.sobaId) {
            this.odustaoOffline = null;
            return this.socket.emit(p.mod === 'kviz' ? 'kviz:napusti' : 'napustiSobu', 'odustao');
        }
        UIManager.zatvoriObavestenje();
        this.uskladiVremeIzDogadjaja(p);
        this.porukaVeze('Veza je vraćena. Meč se nastavlja.');
        if (p.mod === 'kviz') return KvizManager.obnoviMec(p);
        if (this.partijaId === p.partijaId) p.lokalnaUpozorenja = this.kazneniPoeni;
        this.onlineMec = true;
        this.trenutnaSoba = p.sobaId;
        this.brojIgracaUSobi = p.tabela.length;
        const t = this.ucitajTablu('multi');
        if (!p.poslato && t?.rundaId === p.rundaId && t.partijaId === p.partijaId) {
            p.odgovori = t.odgovori;
            p.ponoviPredaju = t.poslato;
        }
        this.pokreniIgru('multi', p.slovo, { ...p, nastavak: true });
        if (!document.hidden) {
            this.proveriPozadinu();
            this.javiPozadinu(false);
        }
    },

    preuzmiOdlozenMec() {
        const p = this.odlozenMec;
        if (!p || !this.profilPrijavljen) return false;
        this.odlozenMec = null;
        this.primiStanjeMeca(p);
        return true;
    },

    ulazakUPozadinu() {
        if (!this.rundaUToku) return;
        this.sacuvajTablu();
        if (this.trenutniMod !== 'multi' || this.sakrivenOd) return;
        this.sakrivenOd = Date.now();
        this.javiPozadinu(true);
        this.detektujVaralicu();
        if (!this.rundaUToku) return;
        this.antiCheatTimeout = this.odloziZaSesiju(() => {
            if (this.sakrivenOd && this.rundaUToku) this.izbaciZbogVremena();
        }, 7000);
    },

    javiPozadinu(skriven) {
        if (this.socket?.connected && this.onlineMec)
            this.socket.emit('pozadinaRunde', { skriven, rundaId: this.aktivnaRundaId });
    },

    proveriPozadinu() {
        if (!this.sakrivenOd) return;
        clearTimeout(this.antiCheatTimeout);
        const trajanje = Date.now() - this.sakrivenOd;
        this.sakrivenOd = null;
        if (this.trenutniMod !== 'multi' || !this.rundaUToku) return;
        if (trajanje >= 7000) this.izbaciZbogVremena();
        else this.javiPozadinu(false);
    },

    prijaviProfilKljuc: function(profilKljuc, oporavakPosleReinstalacije = false) {
        if (!this.socket || !this.socket.connected || !profilKljuc || this.prijavaProfilaUToku) return;
        this.prijavaProfilaUToku = true;
        const vezaId = this.socket.id;
        this.socket.timeout(10000).emit(
            'prijavaProfila',
            { profilKljuc },
            (greska, odgovor) => {
                if (vezaId !== this.socket.id) return;
                this.prijavaProfilaUToku = false;
                if (greska || !odgovor || !odgovor.uspeh) {
                    this.profilPrijavljen = false;
                    if (greska || odgovor?.kod === 'GRESKA_SERVERA')
                        this.ponoviPrijavu(() => this.prijaviProfilKljuc(profilKljuc, oporavakPosleReinstalacije));
                    if (!oporavakPosleReinstalacije || (odgovor && odgovor.kod !== 'PROFIL_NIJE_PRONADJEN')) {
                        console.warn("Profil nije potvrđen na serveru.", odgovor || greska);
                    }
                    return;
                }

                this.profilPrijavljen = true;
                if (odgovor.profil) {
                    PodesavanjaManager.postavke.profilKljuc = profilKljuc;
                    PodesavanjaManager.postavke.nadimak = odgovor.profil.nadimak;
                    PodesavanjaManager.postavke.avatar = odgovor.profil.avatar;
                    PodesavanjaManager.postavke.playerId = odgovor.profil.playerId || PodesavanjaManager.postavke.playerId;
                    PodesavanjaManager.postavke.profilTip = odgovor.profil.googlePovezan ? "google" : "lokalni";
                    PodesavanjaManager.postavke.googleUid = odgovor.profil.googleUid || null;
                    PodesavanjaManager.postavke.profilZavrsen = true;
                    PodesavanjaManager.snimiULokalnuMemoriju();
                    PodesavanjaManager.primeniPostavkeGlobalno();
                    if (typeof PodesavanjaManager.azurirajProfilOpcije === "function") {
                        PodesavanjaManager.azurirajProfilOpcije();
                    }
                    this.preuzmiOdlozenMec();
                    if (typeof PodesavanjaManager.poveziStabilniProfilKljuc === "function") {
                        PodesavanjaManager.poveziStabilniProfilKljuc();
                    }
                }
            }
        );
    },

    prijaviSacuvanProfil: function() {
        if (!this.socket || !this.socket.connected || typeof PodesavanjaManager === 'undefined') {
            this.profilPrijavljen = false;
            return;
        }

        if (PodesavanjaManager.postavke.googleUid || PodesavanjaManager.postavke.profilTip === "google") {
            // Google profil se nikada ne otvara samo na osnovu lokalnog ključa uređaja.
            // Potvrda Google identiteta je obavezna posle instalacije, brisanja podataka i odjave.
            this.profilPrijavljen = false;
            return;
        }

        if (this.profilPrijavljen && PodesavanjaManager.profilKompletan()) {
            this.prijaviProfilKljuc(PodesavanjaManager.postavke.profilKljuc, false);
            return;
        }

        // Nepoznatog gosta tražimo tek kada korisnik izabere gosta.
        this.profilPrijavljen = false;
    },

    mojeIme: function() {
        return typeof PodesavanjaManager !== 'undefined'
            ? PodesavanjaManager.postavke.nadimak
            : "";
    },

    postaviTipOnlineModa: function(podaci = {}) {
        if (this.trenutniMod === 'solo') {
            this.tipOnlineModa = '';
            return;
        }

        if (podaci.tipSobe === 'javna' || podaci.javna === true) {
            this.tipOnlineModa = 'multi';
            return;
        }

        if (podaci.tipSobe === 'poziv' || podaci.tipSobe === 'kod' || podaci.javna === false) {
            this.tipOnlineModa = 'prijatelji';
            return;
        }

        if (!this.tipOnlineModa) this.tipOnlineModa = 'multi';
    },

    odbijPozivUSobu: function() {
        const poziv = this.aktivniPozivSobe;
        this.aktivniPozivSobe = null;
        const modal = document.getElementById('game-invite-modal');
        if (modal) modal.classList.remove('active');

        if (poziv && this.socket) {
            this.socket.emit('odbijPozivUSobu', { kodSobe: poziv.kodSobe });
        }
    },

    obradiDogadjajSobe: function(dogadjaj) {
        if (!dogadjaj || !dogadjaj.tip || !dogadjaj.soba) return;
        const soba = dogadjaj.soba;
        const kodSobe = dogadjaj.kodSobe || soba.kodSobe;
        const broj = `${soba.brojIgraca}/${soba.max}`;

        if (
            this.trenutnaSoba
            && kodSobe
            && this.trenutnaSoba !== kodSobe
            && dogadjaj.tip !== "poziv_odbijen"
            && dogadjaj.tip !== "soba_zatvorena"
        ) {
            return;
        }

        if (dogadjaj.tip === "igrac_usao") {
            if (dogadjaj.ime === this.mojeIme()) return;

            if (soba.status !== "cekanje") return;

            if (soba.brojIgraca >= soba.max) {
                if (this.jeHost) {
                    UIManager.prikaziObavestenje(
                        "Soba je puna!",
                        `Svi igrači su uspešno ušli! (<b style="color:#38ef7d;">${broj}</b>)<br><br>Meč može da počne.`,
                        () => { this.socket.emit('pokreniIgru', this.trenutnaSoba); },
                        "Započni igru"
                    );
                } else {
                    UIManager.prikaziObavestenje(
                        "Soba je puna!",
                        "Svi igrači su tu! Čekamo hosta da pokrene meč...",
                        null,
                        "Spreman sam"
                    );
                }
                return;
            }

            UIManager.prikaziObavestenje(
                soba.javna ? "Protivnik se povezao" : "Igrač se povezao",
                `<b data-zadrzi-izvorno-pismo="true" style="color:#38ef7d;">${dogadjaj.ime}</b> je ušao u sobu.<br><br>Igrača u sobi: <b style="color:#f5af19;">${broj}</b>.`,
                () => {
                    if (soba.javna) this.prikaziCekanjeJavneSobe(soba.brojIgraca, soba.max);
                },
                soba.javna ? "Nastavi čekanje" : "U redu"
            );
            return;
        }

        if (dogadjaj.tip === "igrac_napustio") {
            if (soba.uIgri) {
                if (soba.brojIgraca <= 1) return;

                UIManager.prikaziObavestenje(
                    dogadjaj.razlogNaslov || "Igrač je napustio meč",
                    `<b data-zadrzi-izvorno-pismo="true" style="color:#ff416c;">${dogadjaj.ime}</b> ${dogadjaj.razlogTekst || "je napustio meč."}<br><br>U meču je ostalo igrača: <b style="color:#f5af19;">${soba.brojIgraca}</b>.`,
                    null,
                    "Nastavi igru"
                );
                return;
            }

            if (soba.status === "zavrsena") {
                UIManager.prikaziObavestenje(
                    dogadjaj.razlogNaslov || "Igrač je završio meč",
                    `<b data-zadrzi-izvorno-pismo="true" style="color:#f5af19;">${dogadjaj.ime}</b> ${dogadjaj.razlogTekst || "je završio meč."}<br><br>Konačni rezultati ostaju sačuvani.`,
                    null,
                    "U redu"
                );
                return;
            }

            const sobaSpremna = !soba.javna && soba.brojIgraca >= soba.max && soba.max >= 2;
            const mozePokretanje = sobaSpremna && this.jeHost;
            UIManager.prikaziObavestenje(
                soba.javna ? "Igrač je odustao" : "Igrač je napustio sobu",
                `<b data-zadrzi-izvorno-pismo="true" style="color:#f5af19;">${dogadjaj.ime}</b> ${dogadjaj.razlogTekst || "je napustio sobu."}<br><br>Igrača u sobi: <b style="color:#f5af19;">${broj}</b>.${soba.javna ? "<br><br>Čekamo novog protivnika." : ""}${sobaSpremna ? `<br><br>${this.jeHost ? "Soba je sada spremna za početak." : "Soba je sada spremna. Čekamo hosta da pokrene meč."}` : ""}`,
                () => {
                    if (mozePokretanje) {
                        this.socket.emit('pokreniIgru', this.trenutnaSoba);
                        return;
                    }
                    if (soba.javna) this.prikaziCekanjeJavneSobe(soba.brojIgraca, soba.max);
                },
                mozePokretanje ? "Započni igru" : (soba.javna ? "Nastavi čekanje" : "U redu")
            );
            return;
        }

        if (dogadjaj.tip === "soba_zatvorena") {
            this.rundaUToku = false;
            this.zaustaviTajmereRunde();
            this.trenutnaSoba = null;
            this.jeHost = false;
            UIManager.prikaziObavestenje(
                dogadjaj.naslov || "Soba je zatvorena",
                dogadjaj.poruka || "Soba je zatvorena jer nema više igrača koji mogu da uđu.",
                () => this.povratakUMeni(),
                "Nazad u meni"
            );
            return;
        }

        if (dogadjaj.tip === "host_zatvorio_sobu") {
            this.rundaUToku = false;
            this.zaustaviTajmereRunde();
            this.trenutnaSoba = null;
            this.jeHost = false;
            UIManager.prikaziObavestenje(
                "Soba je zatvorena",
                `Host <b data-zadrzi-izvorno-pismo="true" style="color:#f5af19;">${dogadjaj.ime || "sobe"}</b> je napustio sobu pre početka meča.<br><br>Soba više nije aktivna.`,
                () => {
                    this.trenutnaSoba = null;
                    this.jeHost = false;
                    this.povratakUMeni();
                },
                "Nazad u meni"
            );
            return;
        }

        if (dogadjaj.tip === "automatska_pobeda") {
            this.onlineMec = false;
            if (this.aktivniIgraciNaKraju) return;
            const poslednjiIzlazak = dogadjaj.razlogTekst || "je poslednji napustio meč.";
            this.rundaUToku = false;
            this.zaustaviTajmereRunde();
            if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();
            document.querySelectorAll('#game-board .game-input').forEach(input => input.disabled = true);
            if (typeof TrofejiManager !== 'undefined') TrofejiManager.azurirajNapredak('pobede', 1);

            UIManager.prikaziObavestenje(
                '<span class="pehar-ikona" aria-hidden="true"></span>AUTOMATSKA POBEDA',
                `${dogadjaj.napustioIme ? `<b data-zadrzi-izvorno-pismo="true" style='color:#ff416c'>${dogadjaj.napustioIme}</b> ${poslednjiIzlazak}<br><br>` : ""}Svi protivnici su napustili meč ili su izbačeni.<br><br><b style='color:#38ef7d'>Ostao si jedini igrač i osvojio 1. mesto!</b>`,
                () => {
                    this.trenutnaSoba = null;
                    this.jeHost = false;
                    this.povratakUMeni();
                },
                "Završi"
            );
            return;
        }

        if (dogadjaj.tip === "poziv_odbijen") {
            const sobaSpremna = dogadjaj.sobaSpremna && soba.brojIgraca >= 2;
            const mozePokretanje = sobaSpremna && this.jeHost;
            UIManager.prikaziObavestenje(
                "Poziv odbijen",
                `<b data-zadrzi-izvorno-pismo="true" style="color:#f5af19;">${dogadjaj.ime}</b> je odbio poziv za sobu.<br><br>Igrača u sobi: <b style="color:#f5af19;">${broj}</b>.${sobaSpremna ? `<br><br>${this.jeHost ? "Soba je i dalje spremna za početak." : "Soba je i dalje spremna. Čekamo hosta da pokrene meč."}` : "<br><br>Čekamo ostale pozvane igrače."}`,
                mozePokretanje ? () => this.socket.emit('pokreniIgru', this.trenutnaSoba) : null,
                mozePokretanje ? "Započni igru" : "U redu"
            );
        }

        if (dogadjaj.tip === "pozvani_nedostupan") {
            const sobaSpremna = dogadjaj.sobaSpremna && soba.brojIgraca >= 2;
            const mozePokretanje = sobaSpremna && this.jeHost;
            UIManager.prikaziObavestenje(
                "Pozvani igrač nije dostupan",
                `<b data-zadrzi-izvorno-pismo="true" style="color:#f5af19;">${dogadjaj.ime}</b> ${dogadjaj.razlogTekst || "nije više na mreži."}<br><br>Igrača u sobi: <b style="color:#f5af19;">${broj}</b>.${sobaSpremna ? `<br><br>${this.jeHost ? "Soba je i dalje spremna za početak." : "Soba je i dalje spremna. Čekamo hosta da pokrene meč."}` : "<br><br>Čekamo ostale pozvane igrače."}`,
                mozePokretanje ? () => this.socket.emit('pokreniIgru', this.trenutnaSoba) : null,
                mozePokretanje ? "Započni igru" : "U redu"
            );
        }
    },

    dopunaZaIgru: function(nastavi, odustani) {
        TokeniManager.ponudiDopunu('Za igru ti je potreban 1 token. Posle dopune nastavljamo automatski.', () => {
            UIManager.prikaziEkran('main-menu');
            nastavi();
        }, odustani);
    },

    prikaziCekanjeJavneSobe: function(brojIgraca, max) {
        UIManager.prikaziObavestenje(
            "Traženje protivnika...",
            `Pronađena soba! Čekamo ostale...<br><br>Igrača: <b style="color:#f5af19; font-size: 1.2rem;">${brojIgraca} / ${max}</b><br><br>Igra počinje automatski kada se soba napuni.`,
            () => {
                this.zatraziNapustanjeOnlineModa('odustao', true);
            },
            "Odustani"
        );
    },

    profilSpremanZaIgru: function() {
        if (typeof PodesavanjaManager === 'undefined') return false;
        return PodesavanjaManager.zahtevajProfil();
    },

    traziSobu: function(brojIgraca) {
        if (this.trazenjeSobe) return;
        if (!this.profilSpremanZaIgru()) return;
        if (!this.socket?.connected || this.obnovaUToku) return this.porukaVeze('Sačekaj vezu sa serverom.');

        brojIgraca = Number(brojIgraca);
        if (!Number.isInteger(brojIgraca) || brojIgraca < 2 || brojIgraca > 5) {
            UIManager.prikaziObavestenje("Neispravan broj igrača", "Izaberi sobu za 2 do 5 igrača.", null, "U redu");
            return;
        }

        if (typeof TokeniManager !== 'undefined' && !TokeniManager.imaTokena()) {
            this.dopunaZaIgru(() => this.traziSobu(brojIgraca));
            return;
        }

        this.brojIgracaUSobi = brojIgraca;
        this.tipOnlineModa = 'multi';
        let mojNadimak = typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.postavke.nadimak : "Igrač";

        UIManager.prikaziObavestenje(
            "Traženje protivnika...", 
            `Tražim slobodnu sobu za ${brojIgraca} igrača...<br><br>Igrača: <b style="color:#f5af19; font-size: 1.2rem;">1 / ${brojIgraca}</b>`, 
            () => { 
                this.zatraziNapustanjeOnlineModa('odustao', true);
            },
            "Odustani"
        );

        this.trazenjeSobe = true;
        this.socket.emit('traziJavnuSobu', { brojIgraca: brojIgraca, ime: mojNadimak }, (odgovor) => {
            this.trazenjeSobe = false;
            if (odgovor.uspeh) {
                this.trenutnaSoba = odgovor.kodSobe;
                this.jeHost = odgovor.isHost;
                if (this.odustajanjeOdSobeNaCekanju) {
                    this.socket.emit('napustiSobu', 'odustao');
                    this.trenutnaSoba = null;
                    this.jeHost = false;
                    this.odustajanjeOdSobeNaCekanju = false;
                }
            } else {
                this.odustajanjeOdSobeNaCekanju = false;
                this.tipOnlineModa = '';
                UIManager.zatvoriObavestenje();
                this.porukaVeze(odgovor.poruka || 'Pretraga je prekinuta.');
            }
        });
    },

    kreirajPrivatnuSobu: function(brojIgraca) {
        if (!this.profilSpremanZaIgru()) return;
        if (!this.socket?.connected || this.obnovaUToku) return this.porukaVeze('Sačekaj vezu sa serverom.');

        brojIgraca = Number(brojIgraca);
        if (!Number.isInteger(brojIgraca) || brojIgraca < 2 || brojIgraca > 5) {
            UIManager.prikaziObavestenje("Neispravan broj igrača", "Izaberi sobu za 2 do 5 igrača.", null, "U redu");
            return;
        }

        if (typeof TokeniManager !== 'undefined' && !TokeniManager.imaTokena()) {
            this.dopunaZaIgru(() => this.kreirajPrivatnuSobu(brojIgraca));
            return;
        }

        this.brojIgracaUSobi = brojIgraca;
        this.tipOnlineModa = 'prijatelji';
        this.jeHost = true;

        UIManager.prikaziObavestenje("Kreiranje...", "Pravim sobu na serveru...", null, "...");

        this.socket.emit('kreirajSobu', brojIgraca, (odgovor) => {
            if (odgovor.uspeh) {
                this.trenutnaSoba = odgovor.kodSobe;
                UIManager.prikaziObavestenje(
                    "Soba je kreirana!",
                    `Tvoj kod sobe je:<br><br><b style="font-size: 2.5rem; color: #f5af19; letter-spacing: 5px; text-shadow: 0 0 10px rgba(245,175,25,0.4);">${odgovor.kodSobe}</b><br><br>Pošalji ovaj kod prijateljima.<br><br>Igrača: <b style="color:#f5af19;">1/${brojIgraca}</b>`,
                    null, 
                    "Čekam ostale..." 
                );
            } else {
                this.tipOnlineModa = '';
                this.jeHost = false;
                UIManager.prikaziObavestenje("Greška", odgovor.poruka || "Sobu trenutno nije moguće kreirati.", null, "U redu");
            }
        });
    },

    pridruziSeSobi: function() {
        if (!this.profilSpremanZaIgru()) return;
        if (!this.socket?.connected || this.obnovaUToku) return this.porukaVeze('Sačekaj vezu sa serverom.');

        const input = document.getElementById('room-code-input');
        const kod = input ? input.value.trim().toUpperCase() : '';

        if (kod.length < 3) {
            UIManager.prikaziObavestenje("Greška", "Moraš uneti ispravan kod sobe!", null, "U redu");
            return;
        }

        if (typeof TokeniManager !== 'undefined' && !TokeniManager.imaTokena()) {
            this.dopunaZaIgru(() => this.pridruziSeSobiDirektno(kod));
            return;
        }

        this.jeHost = false;
        this.tipOnlineModa = 'prijatelji';
        let mojNadimak = typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.postavke.nadimak : "Igrač";

        UIManager.prikaziObavestenje("Povezivanje...", "Proveravam kod na serveru...", null, "...");

        this.socket.emit('pridruziSeSobi', { kodSobe: kod, ime: mojNadimak }, (odgovor) => {
            if (odgovor.uspeh) {
                this.trenutnaSoba = kod;
                UIManager.prikaziObavestenje(
                    "Uspešno!",
                    `Povezan si u sobu: <b style="color:#38ef7d">${kod}</b><br><br>Čekamo da Host započne meč...`,
                    null,
                    "Čekam..." 
                );
                if (input) input.value = ''; 
            } else {
                this.tipOnlineModa = '';
                UIManager.prikaziObavestenje("Greška", odgovor.poruka, null, "Pokušaj ponovo");
            }
        });
    },

    pridruziSeSobiDirektno: function(kodSobe) {
        if (!this.profilSpremanZaIgru()) return;
        if (!this.socket?.connected || this.obnovaUToku) return this.porukaVeze('Sačekaj vezu sa serverom.');

        if (typeof TokeniManager !== 'undefined' && !TokeniManager.imaTokena()) {
            this.dopunaZaIgru(() => this.pridruziSeSobiDirektno(kodSobe), () => this.socket.emit("odbijPozivUSobu", { kodSobe }));
            return;
        }

        this.jeHost = false;
        this.tipOnlineModa = 'prijatelji';
        let mojNadimak = typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.postavke.nadimak : "Igrač";

        UIManager.prikaziObavestenje("Povezivanje...", "Ulazim u sobu tvog prijatelja...", null, "...");

        this.socket.emit('pridruziSeSobi', { kodSobe: kodSobe, ime: mojNadimak }, (odgovor) => {
            if (odgovor.uspeh) {
                this.trenutnaSoba = kodSobe;
                UIManager.prikaziObavestenje(
                    "Uspešno!",
                    `Uspešno si ušao u sobu!<br><br>Čekamo da Host započne meč...`,
                    null,
                    "Čekam..." 
                );
            } else {
                this.tipOnlineModa = '';
                UIManager.prikaziObavestenje("Greška", odgovor.poruka, null, "Zatvori");
            }
        });
    },

    kreirajPrivatnuSobuIPozovi: function() {
        if (!this.profilSpremanZaIgru()) return;
        if (!this.socket?.connected || this.obnovaUToku) return this.porukaVeze('Sačekaj vezu sa serverom.');

        const pozvani = typeof izabraniPrijateljiZaSobu !== 'undefined' ? [...izabraniPrijateljiZaSobu] : [];
        this.kreirajPrivatnuSobuIPozoviSaListom(pozvani);
    },

    kreirajPrivatnuSobuIPozoviSaListom: function(pozvani) {
        if (!this.socket?.connected || this.obnovaUToku) return this.porukaVeze('Sačekaj vezu sa serverom.');
        pozvani = [...new Set(
            (Array.isArray(pozvani) ? pozvani : [])
                .map(ime => String(ime || "").trim())
                .filter(Boolean)
        )];

        if (pozvani.length > 4) {
            UIManager.prikaziObavestenje("Previše igrača", "Možeš pozvati najviše četiri prijatelja.", null, "U redu");
            return;
        }

        if (pozvani.length === 0) {
            UIManager.prikaziObavestenje("Nema prijatelja", "Moraš dodati barem jednog prijatelja u slot da bi započeo igru!", null, "U redu");
            return;
        }

        if (typeof TokeniManager !== 'undefined' && !TokeniManager.imaTokena()) {
            this.dopunaZaIgru(() => this.kreirajPrivatnuSobuIPozoviSaListom(pozvani));
            return;
        }

        let brojIgraca = pozvani.length + 1;

        this.brojIgracaUSobi = brojIgraca;
        this.tipOnlineModa = 'prijatelji';
        this.jeHost = true;

        UIManager.prikaziObavestenje("Kreiranje...", "Pravim sobu i šaljem pozivnice prijateljima...", null, "...");

        this.socket.emit('kreirajSobuIPozovi', { pozvani: pozvani }, (odgovor) => {
            if (odgovor.uspeh) {
                this.trenutnaSoba = odgovor.kodSobe;
                brojIgraca = odgovor.brojIgraca || brojIgraca;
                this.brojIgracaUSobi = brojIgraca;

                const nedostupni = Array.isArray(odgovor.nedostupniPozvani)
                    ? odgovor.nedostupniPozvani
                    : [];
                let poruka = `Pozivnice su uspešno poslate!<br><br>Čekamo tvoje prijatelje da prihvate poziv.<br><br>Igrača u sobi: <b style="color:#f5af19;">1/${brojIgraca}</b>`;
                if (nedostupni.length > 0) {
                    poruka += `<br><br><span style="color:#f5af19;">Nisu trenutno dostupni:</span> ${nedostupni.join(", ")}`;
                }

                UIManager.prikaziObavestenje(
                    "Soba je spremna!",
                    poruka,
                    null, 
                    "Čekam ostale..." 
                );
                
                if (typeof hidePlayerSelect === 'function') hidePlayerSelect(); 
            } else {
                this.trenutnaSoba = null;
                this.jeHost = false;
                this.tipOnlineModa = '';
                UIManager.prikaziObavestenje(
                    "Poziv nije poslat",
                    odgovor.poruka || "Nijedan pozvani prijatelj trenutno nije dostupan.",
                    null,
                    "U redu"
                );
            }
        });
    },

    evidentirajTrofejeRunde(broj) {
        if (typeof TrofejiManager === 'undefined') return;
        const id = this.partijaId + ':' + this.trenutnaRunda;
        const k = this.kljucTable(this.trenutniMod) + '_trofeji';
        try { if (localStorage.getItem(k) === id) return; } catch { /* Skladište nije dostupno. */ }
        TrofejiManager.azurirajNapredak('pojmovi', broj);
        if (broj === 7) TrofejiManager.azurirajNapredak('perfektno', 1);
        try { localStorage.setItem(k, id); } catch { /* Ostaje lokalni napredak. */ }
    },

    kljucTable(mod) {
        const id = PodesavanjaManager.postavke.playerId;
        return id && 'zemljopis_tabla_' + mod + '_' + id;
    },

    ucitajTablu(mod) {
        try { return JSON.parse(localStorage.getItem(this.kljucTable(mod))); } catch { return null; }
    },

    sacuvajTablu(pregled = null, tacnih = 0, poslato = false) {
        const mod = this.trenutniMod;
        const kljuc = this.kljucTable(mod);
        if (!kljuc || !this.partijaId || !this.aktivnaRundaId) return false;
        const odgovori = {};
        document.querySelectorAll('#game-board .game-input').forEach(input => {
            odgovori[input.getAttribute('data-kategorija')] = input.value;
        });
        try {
            localStorage.setItem(kljuc, JSON.stringify({
                partijaId: this.partijaId, rundaId: this.aktivnaRundaId, runda: this.trenutnaRunda,
                slovo: this.zadatoSlovo, slova: this.iskoriscenaSlova, krajRundeAt: this.krajRundeAt,
                ukupno: this.ukupnoTacnihOdgovora, poeni: this.ukupanScore,
                odgovori, pregled, tacnih, poslato
            }));
            return true;
        } catch { this.porukaVeze('Nema prostora za čuvanje partije.'); return false; }
    },

    ponudiSolo() {
        const t = this.ucitajTablu('solo');
        if (!t?.partijaId?.startsWith('solo_') || !t.slovo || !Array.isArray(t.slova) ||
            !Number.isInteger(t.runda) || t.runda < 1 || t.runda > 6) return false;
        const kljuc = this.kljucTable('solo'), veza = this.socket;
        const vazi = () => veza === this.socket && kljuc === this.kljucTable('solo') &&
            this.ucitajTablu('solo')?.partijaId === t.partijaId;
        UIManager.prikaziPotvrdu('Nedovršena Solo partija',
            'Runda ' + t.runda + ' od 6. Nastavak ne troši novi token. Odustajanjem zadržavaš završene runde.',
            () => {
                if (!vazi()) return;
                this.pokreniIgru('solo', t.slovo, { ...t, nastavak: true, tokenNaplacen: true });
            }, 'Nastavi', 'Odustani', { odustani: () => {
                if (!vazi()) return;
                localStorage.removeItem(kljuc);
                localStorage.removeItem('zemljopis_solo_' + PodesavanjaManager.postavke.playerId);
            } });
        return true;
    },

    pokreniIgru: function(mod, zadatoSlovoSaServera = null, podaciRunde = {}) {
        if (!this.profilSpremanZaIgru()) return;
        if (mod === 'solo' && !podaciRunde.tokenNaplacen) {
            if (this.naplataSoloUToku || this.ponudiSolo()) return;
            if (!this.socket?.connected) return this.porukaVeze('Za novu partiju potrebna je veza.');
            const playerId = PodesavanjaManager.postavke.playerId;
            if (!playerId) return;
            const kljuc = 'zemljopis_solo_' + playerId;
            const partijaId = localStorage.getItem(kljuc) || 'solo_' + crypto.randomUUID();
            localStorage.setItem(kljuc, partijaId);
            this.naplataSoloUToku = true;
            this.socket.timeout(12000).emit('potrosiTokenZaSolo', { playerId, partijaId }, (greska, odgovor) => {
                this.naplataSoloUToku = false;
                if (greska || !odgovor?.uspeh) {
                    if (!greska && odgovor?.kod === 'NEMA_TOKENA') {
                        TokeniManager.postaviServerskoStanje(0);
                        return this.dopunaZaIgru(() => this.pokreniIgru('solo'));
                    }
                    UIManager.prikaziObavestenje('Solo partija nije pokrenuta',
                        odgovor?.poruka || 'Proveri vezu i pokušaj ponovo.');
                    return;
                }
                if (typeof TokeniManager !== 'undefined') {
                    TokeniManager.postaviServerskoStanje(odgovor.tokeni, odgovor.datum, odgovor.revizija);
                }
                if (odgovor.partijaId !== partijaId || odgovor.playerId !== playerId) return;
                this.pokreniIgru('solo', zadatoSlovoSaServera, { ...podaciRunde, partijaId, tokenNaplacen: true });
                if (this.ucitajTablu('solo')?.partijaId === partijaId) localStorage.removeItem(kljuc);
            });
            return;
        }
        // Server je već atomski proverio i naplatio token pre 'igraPocela'.
        // Ovde samo otvaramo potvrđeni meč; ne skidamo token drugi put.

        this.trenutniMod = mod;
        this.postaviTipOnlineModa(podaciRunde);
        this.partijaId = podaciRunde.partijaId
            || `partija_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        this.ishodOnlineMecaPoslat = false;
        this.aktivniIgraciNaKraju = null;
        this.obradjenaRundaId = null;
        this.bonusMeca = null;
        this.trenutnaRunda = Number(podaciRunde.runda) || 1;
        this.ukupanScore = 0;   
        this.ukupnoTacnihOdgovora = 0; 
        this.iskoriscenaSlova = []; 
        
        this.kazneniPoeni = 0;
        if (!podaciRunde.nastavak) this.sakrivenOd = null;
        if (this.antiCheatTimeout) {
            clearTimeout(this.antiCheatTimeout);
            this.antiCheatTimeout = null;
        }
        this.azurirajAntiCheatUI(); 
        
        this.rezultatiProtivnika = {}; 
        
        if (podaciRunde.nastavak) {
            this.zaustaviTajmereRunde();
            if (mod === 'solo') {
                this.iskoriscenaSlova = podaciRunde.slova.slice(0, -1);
                this.ukupnoTacnihOdgovora = podaciRunde.ukupno;
                this.ukupanScore = podaciRunde.poeni;
                if (podaciRunde.pregled) {
                    this.iskoriscenaSlova.push(podaciRunde.slovo);
                    this.zadatoSlovo = podaciRunde.slovo;
                    this.aktivnaRundaId = podaciRunde.rundaId;
                    this.rundaUToku = false;
                    return this.prikaziRezimeRunde(podaciRunde.pregled, podaciRunde.tacnih);
                }
            } else {
                this.kazneniPoeni = Math.max(podaciRunde.upozorenja || 0, podaciRunde.lokalnaUpozorenja || 0);
                this.azurirajAntiCheatUI();
                for (const i of podaciRunde.tabela) {
                    if (i.id !== this.socket.id) this.rezultatiProtivnika[i.id] = i;
                    else { this.ukupanScore = i.poeni; this.ukupnoTacnihOdgovora = i.tacniPojmovi; }
                }
            }
        }
        this.zapocniRundu(zadatoSlovoSaServera, podaciRunde);
    },

    zapocniRundu: function(zadatoSlovoSaServera = null, podaciRunde = {}) {
        clearTimeout(this.tajmerPocetkaRunde);
        this.tajmerPocetkaRunde = null;

        this.generacijaTable = (this.generacijaTable || 0) + 1;
        const onlineRunda = this.trenutniMod === 'multi' && zadatoSlovoSaServera;
        if (onlineRunda) {
            this.uskladiVremeIzDogadjaja(podaciRunde);
            this.postaviTipOnlineModa(podaciRunde);
            if (podaciRunde.partijaId) this.partijaId = podaciRunde.partijaId;
        }

        if (!podaciRunde.nastavak && (this.trenutniMod === 'solo' || !zadatoSlovoSaServera)) {
            this.zadatoSlovo = BazaPodataka.izvuciSlovo(this.iskoriscenaSlova);
        } else {
            this.zadatoSlovo = zadatoSlovoSaServera;
        }

        this.iskoriscenaSlova.push(this.zadatoSlovo);
        this.rundaUToku = false;
        this.aktivnaRundaId = onlineRunda || podaciRunde.nastavak
            ? (podaciRunde.rundaId || `${this.trenutnaSoba}:${this.trenutnaRunda}`)
            : `solo:${this.trenutnaRunda}:${Date.now()}`;
        this.krajRundeAt = onlineRunda || podaciRunde.nastavak ? Number(podaciRunde.krajRundeAt) || 0 : 0;

        UIManager.pripremiPolja();
        UIManager.podesiTabluZaIgru(this.trenutniMod, this.zadatoSlovo, this.tipOnlineModa);
        UIManager.azurirajRundu(this.trenutnaRunda); 
        document.querySelectorAll('#game-board .game-input').forEach(input => {
            input.disabled = true;
        });
        
        if (podaciRunde.nastavak) {
            document.querySelectorAll('#game-board .game-input').forEach(input => {
                input.value = podaciRunde.odgovori?.[input.getAttribute('data-kategorija')] || '';
            });
        }
        if (!onlineRunda && !podaciRunde.nastavak) this.sacuvajTablu();
        let prikazRezultata = this.trenutniMod === 'solo'
            ? this.ukupnoTacnihOdgovora
            : this.ukupanScore;
        let arrayZaLiveStatistiku = Object.values(this.rezultatiProtivnika).map(p => ({ ime: p.ime, poeni: p.poeni }));
        UIManager.azurirajLiveStatistiku(prikazRezultata, this.trenutniMod, arrayZaLiveStatistiku.length > 0 ? arrayZaLiveStatistiku : this.brojIgracaUSobi);
        
        const prikaziTablu = () => {
            UIManager.prikaziEkran('game-board');
        };

        const pokreniBlagiUlazakNaTablu = () => {
            const tabla = document.getElementById('game-board');
            if (!tabla || this.trenutnaRunda !== 1) return;

            tabla.classList.remove('game-mode-entry-soft');
            void tabla.offsetWidth;
            tabla.classList.add('game-mode-entry-soft');
            this.odloziZaSesiju(() => tabla.classList.remove('game-mode-entry-soft'), 1180);
        };

        const generacija = this.generacijaTable;
        const rundaIdPriZakazivanju = this.aktivnaRundaId;
        const pokreniIgruNaTabli = () => {
            if (generacija !== this.generacijaTable || this.aktivnaRundaId !== rundaIdPriZakazivanju) return;

            clearInterval(this.tajmerPregledaRunde);
            this.tajmerPregledaRunde = null;
            prikaziTablu();
            document.querySelectorAll('#game-board .game-input').forEach(input => {
                input.disabled = false;
            });
            if (onlineRunda && podaciRunde.poslato) {
                this.rundaUToku = false;
                document.querySelectorAll('#game-board .game-input').forEach(input => input.disabled = true);
                if (podaciRunde.pregled) {
                    this.obradjenaRundaId = podaciRunde.rundaId;
                    this.obradiMultiplayerOdgovore(podaciRunde.pregled, podaciRunde);
                } else this.porukaVeze('Odgovori su primljeni. Čekamo ostale igrače.');
                return;
            }
            this.rundaUToku = true;
            if (onlineRunda && document.hidden) {
                if (!this.sakrivenOd) this.ulazakUPozadinu();
                else this.javiPozadinu(true);
                if (!this.rundaUToku) return;
            }
            if (onlineRunda && podaciRunde.ponoviPredaju) return this.zavrsiRundu(true);
            if (onlineRunda && this.krajRundeAt > 0) {
                this.pokreniTajmerDoServerskogRoka(this.krajRundeAt);
            } else {
                this.pokreniTajmer(120, podaciRunde.nastavak && podaciRunde.krajRundeAt);
                if (this.rundaUToku) this.sacuvajTablu();
            }

            this.odloziZaSesiju(() => {
                const prviUnos = document.querySelector('#game-board .game-input');
                if (prviUnos) prviUnos.focus();
            }, 100);
        };

        const pocetakRundeAt = onlineRunda ? Number(podaciRunde.pocetakRundeAt) : 0;
        let animacijaSpremna = podaciRunde.nastavak || this.trenutnaRunda !== 1;
        let vremeSpremno = podaciRunde.nastavak || !onlineRunda || !Number.isFinite(pocetakRundeAt) || pocetakRundeAt <= 0;
        let pocetakZakazan = false;

        const pokusajZakazivanja = () => {
            if (generacija !== this.generacijaTable || pocetakZakazan || !animacijaSpremna || !vremeSpremno) return;
            pocetakZakazan = true;

            if (onlineRunda && Number.isFinite(pocetakRundeAt) && pocetakRundeAt > 0) {
                this.zakaziPoServerskomVremenu(pocetakRundeAt, pokreniIgruNaTabli);
            } else {
                pokreniIgruNaTabli();
            }
        };

        if (!podaciRunde.nastavak && this.trenutnaRunda === 1) {
            UIManager.pokreniTranzicijuVrata(prikaziTablu, () => {
                animacijaSpremna = true;
                pokusajZakazivanja();
            }, {
                mod: this.trenutniMod,
                tipOnlineModa: this.tipOnlineModa,
                onPocetakOtvaranja: pokreniBlagiUlazakNaTablu
            });
        }

        if (onlineRunda && !vremeSpremno) {
            this.sinhronizujVremeSaServerom(
                { brojPokusaja: 7, razmakMs: 70, timeoutMs: 1400 },
                () => {
                    vremeSpremno = true;
                    pokusajZakazivanja();
                }
            );
        } else {
            vremeSpremno = true;
            pokusajZakazivanja();
        }
    },

    zavrsiRundu: function(preskociPotvrdu = false) {
        if (!this.rundaUToku) return; 

        if (this.trenutniMod !== 'solo' && !preskociPotvrdu) {
            UIManager.prikaziPotvrdu(
                "ZAVRŠI RUNDU?",
                "Da li želiš da predaš odgovore pre isteka vremena?<br><br><span style='color:#f5af19; font-size:0.85rem;'>Ostali igrači će i dalje igrati dok im ne istekne vreme.</span>",
                () => { this.zavrsiRundu(true); }
            );
            return;
        }

        this.rundaUToku = false; 

        if (this.antiCheatTimeout) { clearTimeout(this.antiCheatTimeout); this.antiCheatTimeout = null; }
        clearInterval(this.tajmerInterval);
        this.tajmerInterval = null;
        this.krajRundeAt = 0;
        
        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        const inputs = document.querySelectorAll('#game-board .game-input');

        let mojNadimak = typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.postavke.nadimak : "Igrač";

        if (this.trenutniMod === 'solo') {
            let tacnihOveRunde = 0; 
            let prikaziKosovoPoruku = false;
            let pregledIgraca = {
                'ja': { ime: mojNadimak, ukupnoPoena: 0, ukupnoTacnih: 0, odgovori: [], isMe: true }
            };
            
            inputs.forEach(input => {
                const kategorija = input.getAttribute('data-kategorija');
                const nazivKategorije = this.nazivKategorije(kategorija, input.previousElementSibling.textContent.trim());
                const mojOdgovor = input.value.trim();
                const isCorrect = BazaPodataka.proveriPojam(kategorija, mojOdgovor, this.zadatoSlovo);
                
                UIManager.zakljucajIObojiPolje(input, isCorrect);

                if (isCorrect) tacnihOveRunde++;
                if (!prikaziKosovoPoruku && typeof KosovoPorukaManager !== 'undefined') {
                    prikaziKosovoPoruku = KosovoPorukaManager.ponoviURedu(input);
                }
                pregledIgraca['ja'].odgovori.push({
                    kategorijaId: kategorija,
                    kategorija: nazivKategorije,
                    odgovor: mojOdgovor || "-",
                    boja: isCorrect ? 'green' : 'red',
                    poeni: isCorrect ? 'TAČNO' : 'NETAČNO'
                });
            });

            pregledIgraca['ja'].ukupnoPoena = tacnihOveRunde;
            pregledIgraca['ja'].ukupnoTacnih = tacnihOveRunde;

            this.ukupnoTacnihOdgovora += tacnihOveRunde;
            UIManager.azurirajLiveStatistiku(this.ukupnoTacnihOdgovora, this.trenutniMod, []);
            
            this.evidentirajTrofejeRunde(tacnihOveRunde);

            if (typeof KvartalniNivoManager !== 'undefined') {
                KvartalniNivoManager.dodajPojmove(
                    tacnihOveRunde,
                    `${this.partijaId}:r${this.trenutnaRunda}`
                );
            }

            this.sacuvajTablu(pregledIgraca, tacnihOveRunde);
            this.odloziZaSesiju(() => {
                window.Zvuci?.pusti(tacnihOveRunde > 0 ? 'poen' : 'kraj');
                this.prikaziRezimeRunde(pregledIgraca, tacnihOveRunde);
            }, prikaziKosovoPoruku && typeof KosovoPorukaManager !== 'undefined'
                ? KosovoPorukaManager.vremePreRezimea
                : 1200);

        } else {
            let mojiOdgovori = {};
            inputs.forEach(input => {
                const kategorija = input.getAttribute('data-kategorija');
                mojiOdgovori[kategorija] = input.value.trim();
                input.disabled = true;
            });

            UIManager.prikaziObavestenje(
                "Odgovori poslati!",
                "Slanje tvojih odgovora na server...<br><br>Čekamo ostale igrače da završe.",
                null,
                "..." 
            );

            const opremljeniEfekat = typeof RiznicaManager !== 'undefined'
                ? RiznicaManager.vratiOpremljeniEfekatId()
                : 'ef_nista';

            // Rezervno polje omogućava prikaz efekta i dok sobu još opslužuje starija verzija servera.
            mojiOdgovori.__efekat = opremljeniEfekat;

            this.sacuvajTablu(null, 0, true);
            if (!this.socket.connected || this.prekidMeca) return;
            this.socket.emit('posaljiOdgovore', {
                kodSobe: this.trenutnaSoba,
                odgovori: mojiOdgovori,
                efekat: opremljeniEfekat,
                runda: this.trenutnaRunda,
                rundaId: this.aktivnaRundaId
            });
        }
    },

    obradiMultiplayerOdgovore: function(odgovoriSobeSaServera, vremenskiPlan = {}) {
        this.uskladiVremeIzDogadjaja(vremenskiPlan);
        if (Number.isFinite(Number(vremenskiPlan.sledecaRundaPocinjeAt))) {
            this.sinhronizujVremeSaServerom({
                brojPokusaja: 5,
                razmakMs: 80,
                timeoutMs: 1400
            });
        }

        let pregledIgraca = {};
        let scoreOveRunde = {}; 
        let tacniOveRunde = {};
        let prikaziKosovoPoruku = false;

        odgovoriSobeSaServera.forEach(p => {
            let isMe = p.idIgraca === this.socket.id;
            pregledIgraca[p.idIgraca] = {
                ime: p.ime,
                ukupnoPoena: 0,
                odgovori: [],
                isMe: isMe,
                efekat: p.efekat || p.odgovori?.__efekat || 'ef_nista'
            };
            scoreOveRunde[p.idIgraca] = 0;
            tacniOveRunde[p.idIgraca] = 0;

            if (!isMe && !this.rezultatiProtivnika[p.idIgraca]) {
                this.rezultatiProtivnika[p.idIgraca] = {
                    ime: p.ime,
                    poeni: 0,
                    tacniPojmovi: 0,
                    efekat: p.efekat || p.odgovori?.__efekat || 'ef_nista'
                };
            }
        });

        const inputs = document.querySelectorAll('#game-board .game-input');
        
        inputs.forEach(input => {
            const kategorija = input.getAttribute('data-kategorija');
            const nazivKategorije = this.nazivKategorije(kategorija, input.previousElementSibling.textContent.trim());
            
            let odgovoriZaKategoriju = [];

            odgovoriSobeSaServera.forEach(p => {
                let odgovorIgraca = p.odgovori[kategorija] || "";
                let isCorrect = BazaPodataka.proveriPojam(kategorija, odgovorIgraca, this.zadatoSlovo);
                if (isCorrect) tacniOveRunde[p.idIgraca]++;

                if (p.idIgraca === this.socket.id) {
                    UIManager.zakljucajIObojiPolje(input, isCorrect);
                    if (!prikaziKosovoPoruku && typeof KosovoPorukaManager !== 'undefined') {
                        prikaziKosovoPoruku = KosovoPorukaManager.ponoviURedu(input);
                    }
                }

                odgovoriZaKategoriju.push({
                    id: p.idIgraca,
                    odgovor: odgovorIgraca,
                    tacan: isCorrect
                });
            });

            let obradjeniOdgovori = this.obracunajKategoriju(kategorija, odgovoriZaKategoriju);
            
            obradjeniOdgovori.forEach(unos => {
                let statusBoja = 'red'; 
                if (unos.tacan && unos.odgovor !== "") {
                    if (unos.poeni >= 15) statusBoja = 'green';
                    else if (unos.poeni === 10 || unos.poeni === 5) statusBoja = 'yellow';
                }

                scoreOveRunde[unos.id] += unos.poeni;

                pregledIgraca[unos.id].odgovori.push({
                    kategorijaId: kategorija,
                    kategorija: nazivKategorije,
                    odgovor: unos.odgovor || "-",
                    boja: statusBoja,
                    poeni: unos.poeni > 0 ? `+${unos.poeni}` : '0'
                });
            });
        });

        Object.keys(scoreOveRunde).forEach(socketId => {
            if (tacniOveRunde[socketId] === 7) {
                scoreOveRunde[socketId] += 10;
                pregledIgraca[socketId].odgovori.push({
                    kategorijaId: 'bonus',
                    kategorija: "Bonus",
                    odgovor: "Perfektna runda",
                    boja: 'green',
                    poeni: '+10'
                });
            }
        });

        let arrayZaLiveStatistiku = [];
        // Server šalje i prazne odgovore aktivnih igrača, pa odsutni više nisu u meču.
        for (const id of Object.keys(this.rezultatiProtivnika)) {
            if (!pregledIgraca[id]) delete this.rezultatiProtivnika[id];
        }
        for (let socketId in pregledIgraca) {
            pregledIgraca[socketId].ukupnoPoena = scoreOveRunde[socketId];

            if (pregledIgraca[socketId].isMe) {
                this.ukupanScore += scoreOveRunde[socketId];
                this.ukupnoTacnihOdgovora += tacniOveRunde[socketId];
            } else {
                this.rezultatiProtivnika[socketId].poeni += scoreOveRunde[socketId];
                this.rezultatiProtivnika[socketId].tacniPojmovi =
                    (this.rezultatiProtivnika[socketId].tacniPojmovi || 0) + tacniOveRunde[socketId];
                this.rezultatiProtivnika[socketId].efekat = pregledIgraca[socketId].efekat;
                arrayZaLiveStatistiku.push({ ime: this.rezultatiProtivnika[socketId].ime, poeni: this.rezultatiProtivnika[socketId].poeni });
            }
        }

        this.evidentirajTrofejeRunde(tacniOveRunde[this.socket.id] || 0);
        UIManager.azurirajLiveStatistiku(this.ukupanScore, 'multi', arrayZaLiveStatistiku);

        if (vremenskiPlan.poslednjaRunda) {
            const aktivniIgraci = Object.entries(pregledIgraca);
            this.aktivniIgraciNaKraju = new Set(aktivniIgraci.map(([socketId]) => socketId));
            const sviKonacniPoeni = aktivniIgraci.map(([socketId, igrac]) => (
                igrac.isMe
                    ? this.ukupanScore
                    : Number(this.rezultatiProtivnika[socketId]?.poeni) || 0
            ));
            const najboljiKonacniRezultat = Math.max(...sviKonacniPoeni);
            this.prijaviIshodOnlineMeca(najboljiKonacniRezultat > 0 && this.ukupanScore === najboljiKonacniRezultat);
        }

        const najboljiRezultat = Math.max(...Object.values(scoreOveRunde));
        const pobedniciRunde = Object.keys(scoreOveRunde)
            .filter(socketId => najboljiRezultat > 0 && scoreOveRunde[socketId] === najboljiRezultat)
            .map(socketId => ({
                ime: pregledIgraca[socketId].ime,
                poeni: scoreOveRunde[socketId],
                efekat: pregledIgraca[socketId].efekat,
                isMe: pregledIgraca[socketId].isMe
            }));

        const prikaz = this.generacijaTable;
        const istaTabla = () => prikaz === this.generacijaTable;
        if (vremenskiPlan.nastavak) return this.prikaziRezimeRunde(pregledIgraca, 0, vremenskiPlan);
        this.odloziZaSesiju(() => {
            if (!istaTabla()) return;
            UIManager.prikaziEfekatPobednikaRunde(
                pobedniciRunde,
                this.trenutnaRunda,
                () => istaTabla() && this.prikaziRezimeRunde(pregledIgraca, 0, vremenskiPlan)
            );
        }, prikaziKosovoPoruku && typeof KosovoPorukaManager !== 'undefined'
            ? KosovoPorukaManager.vremePreRezimea
            : 900);
    },

    obracunajKategoriju: function(kategorija, odgovoriIgraca) {
        let frekvencijaOdgovora = {};
        let ukupanBrojTacnihOdgovora = 0;

        odgovoriIgraca.forEach(unos => {
            if (unos.tacan && unos.odgovor.trim() !== "") {
                let formatiranOdgovor = BazaPodataka.standardizujPojam(kategorija, unos.odgovor, this.zadatoSlovo);
                frekvencijaOdgovora[formatiranOdgovor] = (frekvencijaOdgovora[formatiranOdgovor] || 0) + 1;
                ukupanBrojTacnihOdgovora++;
            }
        });

        odgovoriIgraca.forEach(unos => {
            unos.poeni = 0; 
            if (unos.tacan && unos.odgovor.trim() !== "") {
                let formatiranOdgovor = BazaPodataka.standardizujPojam(kategorija, unos.odgovor, this.zadatoSlovo);
                let brojPonavljanja = frekvencijaOdgovora[formatiranOdgovor];

                if (brojPonavljanja >= 2) {
                    unos.poeni = 5; 
                } else if (brojPonavljanja === 1) {
                    if (ukupanBrojTacnihOdgovora === 1) unos.poeni = 15;
                    else unos.poeni = 10; 
                }
            }
        });

        return odgovoriIgraca;
    },

    imeIgracaZaRezime: function(igrac) {
        return `<span class="player-identity${igrac.isMe ? ' is-me' : ''}"><span data-zadrzi-izvorno-pismo="true">${this.escapeHtml(igrac.ime)}</span></span>`;
    },

    odgovorZaRezimeHtml: function(odg) {
        const tacno = odg.boja === 'green' || odg.boja === 'yellow';
        const args = [odg.kategorijaId, tacno, odg.odgovor, this.zadatoSlovo];
        const tekst = this.escapeHtml(this.formatirajTekst(UIManager.odgovorZaPrikaz(...args)));
        return `<span class="kosovo-rezime-odgovor">${tekst}</span>${UIManager.oznakaGradaHtml(...args)}`;
    },

    prikaziRezimeRunde: function(pregledIgraca, tacnihOveRunde, vremenskiPlan = {}) {
        UIManager.prikaziEkran('round-summary-screen');
        
        const carousel = document.getElementById('summary-carousel');
        const leaderboardContainer = document.getElementById('round-leaderboard-container');
        const swipeHint = document.getElementById('summary-swipe-hint');
        carousel.innerHTML = '';
        carousel.scrollLeft = 0;
        carousel.scrollTop = 0;
        carousel.classList.toggle('solo-summary-carousel', this.trenutniMod === 'solo');
        if (swipeHint) {
            swipeHint.style.display = this.trenutniMod === 'solo' ? 'none' : 'block';
        }

        let sviIgraci = Object.values(pregledIgraca);
        sviIgraci.sort((a, b) => (a.isMe === b.isMe) ? 0 : a.isMe ? -1 : 1);

        if (this.trenutniMod === 'multi') {
            let trenutnaTabela = [];
            let mojNadimak = typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.postavke.nadimak : "Igrač";
            trenutnaTabela.push({ ime: mojNadimak, poeni: this.ukupanScore, isMe: true });
            
            for (let socketId in this.rezultatiProtivnika) {
                trenutnaTabela.push({ ime: this.rezultatiProtivnika[socketId].ime, poeni: this.rezultatiProtivnika[socketId].poeni, isMe: false });
            }
            trenutnaTabela.sort((a, b) => b.poeni - a.poeni);
            
            let tabelaHtml = `<div style="padding: 0 1rem; margin-top: min(0.4rem, 0.8vh); margin-bottom: min(0.4rem, 0.8vh);">
                <div style="background: rgba(0,0,0,0.4); border: 1px solid rgba(255,255,255,0.1); border-radius: 12px; padding: min(0.5rem, 1vh); box-shadow: 0 4px 10px rgba(0,0,0,0.2);">
                    <div style="color: #38ef7d; font-size: min(0.75rem, 1.5vh); font-weight: 800; text-transform: uppercase; margin-bottom: min(0.4rem, 0.8vh); text-align: center; letter-spacing: 1px;"><i class="grafikon-ikona" aria-hidden="true"></i> Trenutni poredak</div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: min(0.4rem, 0.8vh);">`;
            
            let mesto = 1;
            trenutnaTabela.forEach((igrac, idx) => {
                if (idx && igrac.poeni !== trenutnaTabela[idx - 1].poeni) mesto = idx + 1;
                let bgBoja = igrac.isMe ? 'rgba(56,239,125,0.15)' : 'rgba(255,255,255,0.05)';
                let bojaTeksta = igrac.isMe ? '#38ef7d' : '#fff';
                let fw = igrac.isMe ? '800' : '600';
                let border = igrac.isMe ? '1px solid rgba(56,239,125,0.3)' : '1px solid transparent';
                
                tabelaHtml += `
                    <div style="background: ${bgBoja}; color: ${bojaTeksta}; font-weight: ${fw}; border: ${border}; font-size: min(0.75rem, 1.5vh); padding: min(0.3rem, 0.6vh) min(0.5rem, 1vw); border-radius: 6px; display: flex; justify-content: space-between; align-items: center;">
                        <span class="round-player-rank">${trenutnaTabela[0].poeni > 0 ? mesto + '.' : '—'} ${this.imeIgracaZaRezime(igrac)}</span>
                        <span>${igrac.poeni}</span>
                    </div>`;
            });
            tabelaHtml += `</div></div></div>`;
            
            if (leaderboardContainer) {
                leaderboardContainer.innerHTML = tabelaHtml;
                leaderboardContainer.style.display = 'block';
            }
            
        } else {
            if (leaderboardContainer) leaderboardContainer.style.display = 'none';
        }

        sviIgraci.forEach(igrac => {
            if (this.trenutniMod === 'solo') {
                let soloListaHtml = '';
                igrac.odgovori.forEach(odg => {
                    const jeKosovoRezime = odg.kategorijaId === 'drzava'
                        && typeof KosovoPorukaManager !== 'undefined'
                        && KosovoPorukaManager.jeKosovoOdgovor(odg.odgovor);
                    const tacno = !jeKosovoRezime && odg.boja === 'green';
                    const kategorijaHtml = this.renderujKategoriju(odg.kategorijaId, odg.kategorija, 'category-label category-label--summary');
                    soloListaHtml += `
                        <div class="solo-answer-row ${tacno ? 'is-correct' : 'is-wrong'} ${jeKosovoRezime ? 'is-kosovo-special' : ''}">
                            <span class="solo-answer-category">${kategorijaHtml}</span>
                            <span class="solo-answer-value kosovo-rezime-vrednost" data-kategorija="${odg.kategorijaId}">${this.odgovorZaRezimeHtml(odg)}</span>
                            ${jeKosovoRezime
                                ? '<span class="solo-answer-status kosovo-zero-status" aria-label="0 poena"><span>0</span></span>'
                                : `<span class="solo-answer-status" aria-label="${tacno ? 'Tačno' : 'Netačno'}">
                                    <i class="${tacno ? 'potvrdi-ikona' : 'otkazi-ikona'}" aria-hidden="true"></i>
                                    <span class="solo-answer-status-text">${tacno ? 'TAČNO' : 'NETAČNO'}</span>
                                </span>`}
                        </div>
                    `;
                });

                carousel.innerHTML += `
                    <div class="summary-card solo-summary-card solo-summary-detailed">
                        <h3>SOLO RUNDA ${this.trenutnaRunda}</h3>
                        <p class="solo-summary-count" role="status" aria-live="polite">
                            Tačno u rundi: <b>${tacnihOveRunde}/7</b>
                            <span>Ukupno: <b>${this.ukupnoTacnihOdgovora}/42</b></span>
                        </p>
                        <div class="solo-answer-review">
                            ${soloListaHtml}
                        </div>
                    </div>
                `;
                return;
            }

            let listHtml = '';
            igrac.odgovori.forEach(odg => {
                const jeKosovoRezime = odg.kategorijaId === 'drzava'
                    && typeof KosovoPorukaManager !== 'undefined'
                    && KosovoPorukaManager.jeKosovoOdgovor(odg.odgovor);
                let colorHex = '#ff416c'; 
                if (odg.boja === 'green') colorHex = '#38ef7d'; 
                else if (odg.boja === 'yellow') colorHex = '#f5af19'; 

                const statusBadge = jeKosovoRezime
                    ? 0
                    : this.trenutniMod === 'solo'
                    ? (odg.boja === 'green' ? 'TAČNO' : 'NETAČNO')
                    : odg.poeni;
                const kategorijaHtml = this.renderujKategoriju(odg.kategorijaId, odg.kategorija, 'category-label category-label--round');
                listHtml += `
                    <div class="round-answer-row ${jeKosovoRezime ? 'is-kosovo-special' : ''}" style="display: flex; justify-content: space-between; align-items: center; padding: min(0.35rem, 0.7vh) 0; border-bottom: 1px solid rgba(255,255,255,0.05);">
                        <span class="round-answer-category" style="font-size: min(0.65rem, 1.3vh); color: #a0aec0; width: 30%; text-transform: uppercase;">${kategorijaHtml}</span>
                        <span class="round-answer-value kosovo-rezime-vrednost" data-kategorija="${odg.kategorijaId}" style="font-size: min(0.85rem, 1.7vh); font-weight: 800; color: ${colorHex}; flex: 1; min-width: 0; text-align: left; padding-left: 0.5rem; text-transform: uppercase; letter-spacing: 0.5px; white-space: nowrap; overflow: hidden;">${this.odgovorZaRezimeHtml(odg)}</span>
                        <span class="round-answer-status ${jeKosovoRezime ? 'kosovo-zero-status' : ''}" aria-label="${jeKosovoRezime ? '0 poena' : statusBadge}" style="font-size: min(0.72rem, 1.45vh); font-weight: 800; color: ${jeKosovoRezime ? '#f5af19' : colorHex}; background: ${jeKosovoRezime ? 'rgba(245,175,25,0.12)' : 'rgba(0,0,0,0.3)'}; padding: min(0.15rem, 0.3vh) min(0.3rem, 0.6vw); border-radius: 6px;">${statusBadge}</span>
                    </div>
                `;
            });

            let cardHtml = `
                <div class="summary-card">
                    <h3>${this.imeIgracaZaRezime(igrac)}</h3>
                    <p style="text-align: center; color: #38ef7d; font-weight: 800; font-size: min(0.9rem, 1.8vh); margin-bottom: min(0.3rem, 0.6vh); padding-bottom: min(0.3rem, 0.6vh); border-bottom: 1px solid rgba(56,239,125,0.2);">
                        ${this.trenutniMod === 'solo' ? `Tačno u rundi: ${tacnihOveRunde}/7` : `Osvojeno: +${igrac.ukupnoPoena} poena`}
                    </p>
                    <div class="round-answer-review">
                        ${listHtml}
                    </div>
                </div>
            `;
            carousel.innerHTML += cardHtml;
        });

        if (typeof KosovoPorukaManager !== 'undefined') {
            KosovoPorukaManager.dodajURezime(carousel);
        }

        const staroDugme = document.getElementById('btn-next-round');
        const btnNext = staroDugme.cloneNode(true);
        staroDugme.replaceWith(btnNext); 

        btnNext.disabled = true;
        btnNext.style.background = 'rgba(255,255,255,0.1)';
        btnNext.style.color = '#a0aec0';
        btnNext.style.boxShadow = 'none';

        const sledecaRunda = this.trenutnaRunda < 6;
        const tekstDugmeta = sledecaRunda ? "Sledeća Runda" : "Završi Igru";
        btnNext.classList.toggle('napred-ikona', sledecaRunda);
        const automatskiServerskiStartAt = this.trenutniMod === 'multi'
            ? Number(vremenskiPlan.sledecaRundaPocinjeAt)
            : 0;
        const imaServerskiRaspored = Number.isFinite(automatskiServerskiStartAt)
            && automatskiServerskiStartAt > 0
            && sledecaRunda;

        clearInterval(this.tajmerPregledaRunde);

        if (imaServerskiRaspored) {
            const osveziServerskoOdbrojavanje = () => {
                const preostalo = Math.max(
                    0,
                    Math.ceil((automatskiServerskiStartAt - this.serverSada()) / 1000)
                );
                btnNext.disabled = true;
                btnNext.innerText = preostalo > 0
                    ? `Sledeća runda za ${preostalo}s`
                    : "Sinhronizujem zajednički start...";
                btnNext.style.background = 'rgba(255,255,255,0.1)';
                btnNext.style.color = '#a0aec0';
                btnNext.style.boxShadow = 'none';
            };

            osveziServerskoOdbrojavanje();
            this.tajmerPregledaRunde = setInterval(osveziServerskoOdbrojavanje, 200);
        } else {
            let preostalo = this.trenutniMod === 'solo' ? 3 : 10;
            btnNext.innerText = `Sačekaj (${preostalo}s)`;

            this.tajmerPregledaRunde = setInterval(() => {
                preostalo--;
                if (preostalo > 0) {
                    btnNext.innerText = `Sačekaj (${preostalo}s)`;
                    return;
                }

                clearInterval(this.tajmerPregledaRunde);
                this.tajmerPregledaRunde = null;
                btnNext.disabled = false;
                btnNext.innerText = tekstDugmeta;
                btnNext.style.background = 'linear-gradient(45deg, #11998e, #38ef7d)';
                btnNext.style.color = '#000';
                btnNext.style.boxShadow = '0 4px 15px rgba(56, 239, 125, 0.3)';
            }, 1000);
        }

        btnNext.addEventListener('click', () => {
            if (imaServerskiRaspored) return;

            if (this.trenutnaRunda < 6) {
                if (this.trenutniMod === 'multi') {
                    btnNext.disabled = true;
                    btnNext.innerText = "Čekamo ostale igrače...";
                    btnNext.style.background = 'rgba(255,255,255,0.1)';
                    btnNext.style.color = '#a0aec0';
                    btnNext.style.boxShadow = 'none';
                    
                    this.socket.emit(
                        'spremanZaSledecuRundu',
                        this.trenutnaSoba,
                        {
                            runda: this.trenutnaRunda,
                            rundaId: this.aktivnaRundaId
                        }
                    );
                } else {
                    this.trenutnaRunda++; 
                    this.zapocniRundu();  
                }
            } else {
                this.zavrsiIgruKonacno();
            }
        });
    },

    zavrsiIgruKonacno: function() {
        try { localStorage.removeItem(this.kljucTable(this.trenutniMod)); }
        catch { /* Nedostupno skladište ne sme zaustaviti završetak. */ }
        let mojNadimak = typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.postavke.nadimak : "Igrač";

        if (typeof TrofejiManager !== 'undefined') {
            TrofejiManager.azurirajNapredak('partije', 1);
        }

        if (this.trenutniMod === 'multi') {
            let sviIgraci = [];
            const mojEfekat = typeof RiznicaManager !== 'undefined'
                ? RiznicaManager.vratiOpremljeniEfekatId()
                : 'ef_nista';

            sviIgraci.push({
                ime: mojNadimak,
                poeni: this.ukupanScore,
                tacniPojmovi: this.ukupnoTacnihOdgovora,
                efekat: mojEfekat,
                isMe: true
            });
            
            for (let socketId in this.rezultatiProtivnika) {
                if (
                    this.aktivniIgraciNaKraju
                    && !this.aktivniIgraciNaKraju.has(socketId)
                ) {
                    continue;
                }
                const protivnik = this.rezultatiProtivnika[socketId];
                sviIgraci.push({
                    ime: protivnik.ime,
                    poeni: protivnik.poeni,
                    tacniPojmovi: protivnik.tacniPojmovi || 0,
                    efekat: protivnik.efekat || 'ef_nista',
                    isMe: false
                });
            }
            
            sviIgraci.sort((a, b) => b.poeni - a.poeni);

            const najboljiRezultat = sviIgraci.length > 0 ? sviIgraci[0].poeni : 0;
            const jaSamPobednik = najboljiRezultat > 0 && sviIgraci.some(igrac => igrac.isMe && igrac.poeni === najboljiRezultat);

            if (typeof TrofejiManager !== 'undefined' && jaSamPobednik) {
                TrofejiManager.azurirajNapredak('pobede', 1);
            }

            UIManager.prikaziKonacniPlasman(
                sviIgraci,
                6,
                this.ukupnoTacnihOdgovora,
                {
                    onPomnozi: (mnozilac, tipReklame) => this.pomnoziPojmoveNaKraju(mnozilac, tipReklame),
                    onZavrsi: () => this.napustiAktivnuSobu('zavrsio')
                }
            );
        } else {
            UIManager.prikaziKrajTreninga(mojNadimak, this.ukupnoTacnihOdgovora,
                RiznicaManager.vratiOpremljeniEfekatId(), () => this.povratakUMeni());
        }
    },

    pokreniTajmer: function(sekunde, rok) {
        sekunde = Math.max(0, Math.floor(Number(sekunde) || 0));
        this.krajRundeAt = Number(rok) || Date.now() + (sekunde * 1000);
        this.preostaloVreme = sekunde;
        clearInterval(this.tajmerInterval);
        UIManager.azurirajTajmer(this.preostaloVreme);

        const osvezi = () => {
            if (!this.rundaUToku) return;

            const sada = Date.now();
            const preostalo = Math.max(0, Math.ceil((this.krajRundeAt - sada) / 1000));

            if (preostalo !== this.preostaloVreme) {
                this.preostaloVreme = preostalo;
                UIManager.azurirajTajmer(this.preostaloVreme);
            }

            if (sada >= this.krajRundeAt) {
                clearInterval(this.tajmerInterval);
                this.tajmerInterval = null;
                this.zavrsiRundu(true);
            }
        };

        osvezi();
        if (this.rundaUToku) {
            this.tajmerInterval = setInterval(osvezi, 250);
        }
    },

    pokreniTajmerDoServerskogRoka: function(krajRundeAt) {
        clearInterval(this.tajmerInterval);
        this.krajRundeAt = Number(krajRundeAt) || 0;

        const osvezi = () => {
            const preostalo = Math.max(0, Math.ceil((this.krajRundeAt - this.serverSada()) / 1000));
            if (preostalo !== this.preostaloVreme) {
                this.preostaloVreme = preostalo;
                UIManager.azurirajTajmer(this.preostaloVreme);
            }

            if (preostalo <= 0) {
                clearInterval(this.tajmerInterval);
                this.tajmerInterval = null;
                this.zavrsiRundu(true);
            }
        };

        this.preostaloVreme = -1;
        osvezi();
        if (this.rundaUToku) {
            this.tajmerInterval = setInterval(osvezi, 250);
        }
    },

    prijaviIshodOnlineMeca: function(pobeda) {
        if (
            this.ishodOnlineMecaPoslat
            || this.trenutniMod !== 'multi'
            || !this.socket
            || !this.trenutnaSoba
            || !this.partijaId
        ) {
            return;
        }

        this.ishodOnlineMecaPoslat = true;
        const kodSobe = this.trenutnaSoba;
        const partijaId = this.partijaId;
        let pokusaj = 0;

        const posalji = () => {
            pokusaj++;
            this.socket.timeout(6000).emit(
                'upisiIshodOnlineMeca',
                {
                    kodSobe,
                    partijaId,
                    pobeda: Boolean(pobeda)
                },
                (greska, odgovor) => {
                    if (!greska && odgovor && odgovor.uspeh) return;
                    if (pokusaj < 3 && this.partijaId === partijaId) {
                        this.odloziZaSesiju(posalji, 700 * pokusaj);
                    }
                }
            );
        };

        posalji();
    },

    povratakUMeni: function() {
        this.onlineMec = false;
        this.sakrivenOd = null;
        this.generacijaTable = (this.generacijaTable || 0) + 1;
        this.aktivnaRundaId = null;
        this.zaustaviTajmereRunde();
        if (this.antiCheatTimeout) {
            clearTimeout(this.antiCheatTimeout);
            this.antiCheatTimeout = null;
        }
        this.rundaUToku = false; 
        UIManager.prikaziEkran('main-menu');
    },

    napustiAktivnuSobu: function(razlog = "napustio", prikaziPoruku = false) {
        const bioUMecu = this.trenutniMod === 'multi';
        const imaoAktivnuSobu = Boolean(this.trenutnaSoba);
        if (this.socket && this.trenutnaSoba) {
            if (this.socket.connected) this.socket.emit('napustiSobu', razlog);
            else this.odustaoOffline = this.trenutnaSoba;
        }
        if (imaoAktivnuSobu) {
            this.odustajanjeOdSobeNaCekanju = false;
        }
        this.trenutnaSoba = null;
        this.jeHost = false;
        this.povratakUMeni();

        if (prikaziPoruku) {
            UIManager.prikaziObavestenje(
                bioUMecu ? "Meč napušten" : "Soba napuštena",
                bioUMecu
                    ? "Napustio si meč. Ostali igrači su obavešteni u realnom vremenu."
                    : "Napustio si sobu. Ostali igrači su obavešteni u realnom vremenu.",
                null,
                "U redu"
            );
        }
    },

    pomnoziPojmoveNaKraju: function(mnozilac, tipReklame) {
        const { partijaId, ukupnoTacnihOdgovora: osnovica } = this;
        const { playerId } = PodesavanjaManager.postavke;
        if (!partijaId || !osnovica || this.trenutniMod !== 'multi'
            || !((mnozilac === 5 && tipReklame === 'interstitial')
                || (mnozilac === 10 && tipReklame === 'rewarded'))) return;

        if (!playerId || !this.socket?.connected || typeof TokeniManager === 'undefined') {
            UIManager.azurirajKonacniBonus({ status: 'greska', poruka: 'Proveri vezu i prijavu pa pokušaj ponovo.' });
            return;
        }
        const generacija = SinhronizacijaManager.generacijaProfila;
        let zahtev = this.bonusMeca;
        if (zahtev?.partijaId !== partijaId || zahtev.playerId !== playerId || zahtev.generacija !== generacija) {
            zahtev = this.bonusMeca = { partijaId, playerId, generacija };
        }
        if (zahtev.uToku || zahtev.preuzet) return;
        zahtev.uToku = true;
        const aktivan = () => this.bonusMeca === zahtev && this.partijaId === partijaId
            && PodesavanjaManager.postavke.playerId === playerId
            && SinhronizacijaManager.generacijaProfila === generacija;
        const greska = poruka => {
            zahtev.uToku = false;
            if (aktivan()) UIManager.azurirajKonacniBonus({ status: 'greska', poruka, ponovi: zahtev.mnozilac });
        };
        const potvrdi = () => {
            if (!aktivan()) return;
            UIManager.azurirajKonacniBonus({ status: 'upis' });
            this.socket.timeout(10000).emit('preuzmiBonusMeca', { partijaId, mnozilac: zahtev.mnozilac, potvrda: zahtev.potvrda }, (err, odgovor) => {
                zahtev.uToku = false;
                if (!aktivan()) return;
                if (err || odgovor?.uspeh !== true || odgovor.partijaId !== partijaId
                    || odgovor.playerId !== playerId || odgovor.osnovica !== osnovica
                    || ![5, 10].includes(odgovor.mnozilac)
                    || !Number.isFinite(odgovor.statistika?.sezonskiPojmovi)
                    || !Number.isFinite(odgovor.statistika?.svaVremenaPojmovi)) {
                    KvartalniNivoManager.posaljiDogadjajeNaCekanju();
                    return greska('Upis nije potvrđen. Pokušaj ponovo bez nove reklame.');
                }
                KvartalniNivoManager.primiMojePodatke(odgovor.statistika);
                TokeniManager.potvrdiNagradu?.(zahtev.potvrda);
                zahtev.preuzet = true;
                UIManager.azurirajKonacniBonus({
                    status: 'preuzet', bonus: odgovor.duplikat ? 0 : osnovica * (odgovor.mnozilac - 1),
                    ukupno: osnovica * odgovor.mnozilac
                });
            });
        };
        if (zahtev.mnozilac) return potvrdi();

        UIManager.azurirajKonacniBonus({ status: 'reklama' });
        const pokrenuta = TokeniManager.prikaziReklamu(tipReklame, {
            vrsta: 'mec' + mnozilac, cilj: partijaId,
            zahtevaPotvrdu: true,
            onUspeh: rezultat => {
                if (!aktivan() || !zahtev.uToku || zahtev.mnozilac) return;
                zahtev.potvrda = rezultat?.potvrda;
                zahtev.mnozilac = rezultat?.vrsta ? Number(rezultat.vrsta.slice(3)) : mnozilac;
                potvrdi();
            },
            onNeuspeh: greska
        });
        if (!pokrenuta && zahtev.uToku) greska('Reklama trenutno nije dostupna.');
    },

    zatraziNapustanjeOnlineModa: function(razlog = "napustio", forsirajPotvrdu = false) {
        const bioUMecu = this.trenutniMod === 'multi';
        const imaAktivnuSobu = Boolean(this.trenutnaSoba);

        if (!bioUMecu && !imaAktivnuSobu && !forsirajPotvrdu) {
            this.povratakUMeni();
            return;
        }

        UIManager.prikaziPotvrdu(
            bioUMecu ? "Napusti meč?" : "Napusti sobu?",
            bioUMecu
                ? "Da li si siguran da želiš da napustiš meč?<br><br>Ostali igrači će odmah dobiti obaveštenje da si napustio meč."
                : "Da li si siguran da želiš da napustiš sobu?<br><br>Ostali igrači će odmah dobiti obaveštenje da si napustio sobu.",
            () => {
                if (!this.trenutnaSoba && forsirajPotvrdu) {
                    this.odustajanjeOdSobeNaCekanju = true;
                }
                this.napustiAktivnuSobu(razlog, true);
            },
            bioUMecu ? "Napusti meč" : "Napusti sobu",
            "Ostani",
            { oprez: true }
        );
    },

    zatraziIzlazIzMeca: function() {
        if (this.trenutniMod === 'solo') {
            UIManager.prikaziPotvrdu(
                "Napusti igru?",
                "Da li si siguran da želiš da napustiš solo partiju?<br><br>Nezavršena runda neće biti upisana. Već završene runde ostaju sačuvane u kvartalnom nivou.",
                () => { localStorage.removeItem(this.kljucTable('solo')); this.povratakUMeni(); },
                "Napusti igru",
                "Ostani",
                { oprez: true }
            );
            return;
        }

        this.zatraziNapustanjeOnlineModa('napustio');
    },

    podesiTastaturu: function() {
        const inputs = document.querySelectorAll('#game-board .game-input');
        inputs.forEach((input, index) => {
            input.addEventListener('keypress', function(e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (index < inputs.length - 1) inputs[index + 1].focus();
                    else input.blur();
                }
            });
        });
    },

    detektujVaralicu: function() {
        if (this.rundaUToku && this.trenutniMod === 'multi') {
            this.kazneniPoeni++;
            this.azurirajAntiCheatUI();
            
            if (this.kazneniPoeni >= 2) {
                this.izbaciZbogVremena();
            } else {
                UIManager.prikaziObavestenje(
            "Upozorenje zaštite od varanja",
                    "Izlazak iz aplikacije tokom runde nije dozvoljen. Ako se ponovi, bićeš izbačen iz meča i ostali igrači će dobiti obaveštenje.",
                    null,
                    "Razumem"
                );
            }
        }
    },

    izbaciZbogVremena: function() {
        this.onlineMec = false;
        this.sakrivenOd = null;
        clearTimeout(this.antiCheatTimeout);
        this.rundaUToku = false;
        this.zaustaviTajmereRunde();
        
        if (this.socket) {
            if (this.socket.connected) this.socket.emit('napustiSobu', 'anti_cit');
            else this.odustaoOffline = this.trenutnaSoba;
        }
        this.trenutnaSoba = null;
        this.jeHost = false;

        UIManager.prikaziObavestenje(
            "Izbacivanje zbog varanja",
            "Izbačen si iz meča jer si napustio aplikaciju tokom runde. Ostali igrači su obavešteni u realnom vremenu.",
            () => {
                this.povratakUMeni();
            },
            "Nazad u meni"
        );
    },

    azurirajAntiCheatUI: function() {
        const statusEl = document.getElementById('anti-cheat-status');
        if (!statusEl) return;
        
        if (this.kazneniPoeni === 0) {
            statusEl.innerHTML = '<i class="stit-ikona" aria-hidden="true"></i> Zaštita od varanja: <span>u igri</span>';
        } else if (this.kazneniPoeni === 1) {
            statusEl.innerHTML = '<i class="upozorenje-ikona" aria-hidden="true"></i> Zaštita od varanja: <span style="color:#f5af19;">upozorenje</span>';
        } else {
            statusEl.innerHTML = '<i class="zabrana-ikona" aria-hidden="true"></i> Zaštita od varanja: <span style="color:#ff416c;">izbačen</span>';
        }
    }
};

Game.init();

const StatusBarMotion = {
    uvodniTajmeri: [],
    ulazakUToku: false,
    inicijalizovano: false,

    otkaziUvodneTajmere: function() {
        this.uvodniTajmeri.forEach((tajmer) => clearTimeout(tajmer));
        this.uvodniTajmeri = [];
    },

    reanimate: function(value) {
        if (!value) return;

        value.classList.remove('status-value-pending');
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            value.classList.remove('status-value-reveal');
            return;
        }

        value.classList.remove('status-value-reveal');
        void value.offsetWidth;
        value.classList.add('status-value-reveal');
    },

    pokreniUlazak: function() {
        const vrednosti = [
            document.getElementById('meni-dukati'),
            document.getElementById('meni-tokeni'),
            document.getElementById('meni-online'),
            document.getElementById('meni-chat')
        ].filter(Boolean);
        if (!vrednosti.length) return;

        this.otkaziUvodneTajmere();
        this.ulazakUToku = true;

        vrednosti.forEach((value) => {
            value.classList.remove('status-value-reveal');
            value.classList.add('status-value-pending');
        });

        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            vrednosti.forEach((value) => value.classList.remove('status-value-pending'));
            this.ulazakUToku = false;
            return;
        }

        vrednosti.forEach((value, index) => {
            const tajmer = setTimeout(() => {
                this.reanimate(value);
            }, 120 + (index * 145));
            this.uvodniTajmeri.push(tajmer);
        });

        const krajUlaska = setTimeout(() => {
            this.ulazakUToku = false;
            this.uvodniTajmeri = [];
        }, 1020);
        this.uvodniTajmeri.push(krajUlaska);
    },

    init: function() {
        if (this.inicijalizovano) return;
        this.inicijalizovano = true;

        document.querySelectorAll('.status-value').forEach((value) => {
            const prilagodiBroj = () => value.style.setProperty('--digits', Math.max(3, value.textContent.trim().length));
            prilagodiBroj();
            const observer = new MutationObserver(() => {
                prilagodiBroj();
                if (this.ulazakUToku && value.classList.contains('status-value-pending')) return;
                this.reanimate(value);
            });
            observer.observe(value, { childList: true, characterData: true, subtree: true });
        });
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => StatusBarMotion.init(), { once: true });
} else {
    StatusBarMotion.init();
}
