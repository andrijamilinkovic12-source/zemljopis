// game.js - Glavna logika koja upravlja tokom igre sa MULTIPLAYER (Socket.IO) integracijom

const Game = {
    // === MULTIPLAYER VARIJABLE ===
    // Razvoj i QA nemaju rezervnu adresu produkcije. Web koristi svoje poreklo.
    socketURL: (() => {
        const { protocol, hostname, origin } = window.location;
        if (!['http:', 'https:'].includes(protocol)) return null;
        if (window.Capacitor?.getPlatform?.() === 'android' && hostname === 'localhost') {
            return 'https://localhost:3000';
        }
        return origin || null;
    })(),
    socket: null,
    profilPrijavljen: false,
    trenutnaSoba: null,
    jeHost: false,
    cekanje: null,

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
        document.addEventListener('input', e => {
            if (this.rundaUToku && e.target.matches?.('#game-board .game-input')) this.sacuvajTablu();
        });
        window.addEventListener('pagehide', () => { if (this.rundaUToku) this.sacuvajTablu(); });
        this.poveziSeNaServer();
        
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                this.ulazakUPozadinu();
            } else if (document.visibilityState === 'visible') {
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
                            if (typeof TokeniManager !== 'undefined') TokeniManager.osveziTokene?.();
                            this.proveriPozadinu();
                            this.proveriIstekSoloRundePoRealnomVremenu();
                        }
                    });
                } catch (error) {
                    console.warn('Capacitor appStateChange listener nije dostupan:', error);
                }
            }
        }
    },

    // Jedna instanca veze pripada samo jednoj sesiji. I povratak na isti
    // nalog dobija novi objekat, pa ne može prihvatiti stare potvrde.
    vezaZaSesiju(raw) {
        let aktivna = true;
        const omotaci = new WeakMap();
        // Samo zahtevi prijave moraju završiti čekanje i kada se sesija zatvori.
        // Naknadne odgovore stare veze i dalje odbacujemo.
        const prekidi = new Set();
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
            timeout: (ms, zavrsiPriOdjavi = false) => ({ emit: (...args) => {
                if (!zavrsiPriOdjavi) return posalji(ms, ...args);
                const odgovor = args.pop();
                const prekid = () => odgovor(new Error('Sesija je zatvorena.'));
                if (!aktivna) return prekid();
                prekidi.add(prekid);
                posalji(ms, ...args, (...podaci) => {
                    if (prekidi.delete(prekid)) odgovor(...podaci);
                });
            } }),
            odjavi() {
                if (!aktivna) return Promise.resolve(false);
                aktivna = false;
                for (const prekid of prekidi) prekid();
                prekidi.clear();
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
        try { SinhronizacijaManager.evidentiraj(); }
        catch { PodesavanjaManager.postaviSetupPoruku('Proveri lokalno čuvanje pre ponovne prijave.', 'error'); }
        SinhronizacijaManager.zaustaviZaPromenuProfila();
        this.zavrsiSesiju();
        this.poveziSeNaServer();
    },

    zavrsiSesiju() {
        const prijava = document.getElementById('profil-setup-submit');
        if (prijava) prijava.disabled = false;
        this.skloniCekanje();
        this.skloniPozivSobe();
        if (typeof KvizPoziv !== 'undefined') KvizPoziv.zatvori();
        this.odlozenMec = null;
        this.dokazVeze = this.prekidMeca = this.upozorenjeZaMec = this.odustaoOffline = null;
        this.soloProveren = this.trazenjeSobe = this.onlineMec = this.obnovaUToku = false;
        this.pokusajiVeze = 0;
        clearTimeout(this.novaPrijava);
        clearTimeout(this.osvezavanjeProfila);
        this.novaPrijava = this.osvezavanjeProfila = null;
        this.skloniPorukuVeze();
        this.sinhronizacijaVremenaGeneracija++;
        const potvrda = this.socket?.odjavi?.();
        this.socket = null;
        this.obradjenGoogle = null;
        this.obnovaGoogleZa = this.googlePrekidZa = null;
        if (typeof GoogleAuthManager !== 'undefined') GoogleAuthManager.prekiniCekanjeObnove?.();
        this.profilPrijavljen = this.prijavaProfilaUToku = false;
        this.zaustaviTajmereRunde();
        Object.assign(this, { trenutnaSoba: null, jeHost: false, aktivniPozivSobe: null,
            tipOnlineModa: '', ishodOnlineMecaPoslat: false,
            krajRundeAt: 0, preostaloVreme: 120, partijaId: null, aktivnaRundaId: null, aktivniIgraciNaKraju: null,
            rezultatiProtivnika: {}, iskoriscenaSlova: [], ukupanScore: 0, ukupnoTacnihOdgovora: 0,
            rundaUToku: false, trenutnaRunda: 1, trenutniMod: '', zadatoSlovo: '',
            naplataSoloUToku: false, bonusMeca: null, kazneniPoeni: 0, brojIgracaUSobi: 0 });
        return potvrda;
    },

    poveziSeNaServer: function() {
        if (this.socketURL && typeof io !== 'undefined') {
            this.socket = this.vezaZaSesiju(io(this.socketURL, { forceNew: true }));
            
            if (typeof GlobalChatManager !== 'undefined') {
                GlobalChatManager.poveziSokete(this.socket);
            }

            if (typeof KvizManager !== 'undefined') {
                KvizManager.poveziSokete(this.socket);
            }

            const novaVeza=this.socket;
            if (typeof PrijemPoziva !== 'undefined') PrijemPoziva.povezi(novaVeza);
            novaVeza.on('verzijaUslova',v=>{novaVeza.verzijaUslova=v;});
            this.socket.on('dokazVeze', dokaz => { this.dokazVeze = dokaz; });
            this.socket.on('isteklaGoogleSesija', () => {
                if (PodesavanjaManager.postavke.profilTip === 'google')
                    void PodesavanjaManager.zavrsiOdjavu(true);
            });
            this.socket.on('disconnect', () => {
                novaVeza.verzijaUslova=null;
                if(typeof ZemljopisLegal!=='undefined') ZemljopisLegal.otkazi();
                if (typeof RiznicaManager !== 'undefined') RiznicaManager.postaviTest?.(false);
                UIManager.osveziDostupnostBonusa?.();
                this.prekinutaVeza();
            });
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
            this.socket.on('upozorenjePozadina', p => {
                if (!this.istiMec(p)) return;
                if (this.onlineMec) {
                    this.kazneniPoeni = 1;
                    this.azurirajAntiCheatUI();
                }
                this.upozorenjeZaMec = p;
                if (!document.hidden) this.prikaziUpozorenjeMeca();
            });
            this.socket.on('izbacenPozadina', p => {
                if (!this.istiMec(p)) return;
                this.skloniPorukuVeze();
                if (this.onlineMec) {
                    this.trenutnaSoba = null;
                    this.jeHost = false;
                    this.povratakUMeni();
                } else {
                    KvizManager.resetujPrikaz();
                    UIManager.prikaziEkran('main-menu');
                }
                this.upozorenjeZaMec = null;
                document.getElementById('confirm-modal')?.classList.remove('active');
                UIManager.prikaziObavestenje('Meč je napušten',
                    'Razlog isključenja je izlazak iz aplikacije tokom odgovaranja. Token se ne vraća.',null,'U redu');
            });
            this.socket.on('povratMeca', ({ id, playerId } = {}) => {
                if (!id || playerId !== PodesavanjaManager.postavke.playerId) return;
                const k = 'zemljopis_povrat_' + PodesavanjaManager.postavke.playerId;
                if (localStorage.getItem(k) === id) return;
                this.porukaVeze(id.startsWith('solo_') ? 'Solo igra nije potvrđena. Token je vraćen.' : 'Meč je tehnički prekinut. Server je potvrdio povrat tokena.');
                localStorage.setItem(k, id);
            });
            this.socket.on('connect', () => {
                this.vremeSinhronizovano = false;
                this.sinhronizujVremeSaServerom();
                if (this.dokazVeze) this.obnoviVezu();
                else this.prijaviSacuvanProfil();
            });

            this.socket.on('profilObrisan', p => { if(typeof Privatnost!=='undefined') void Privatnost.ukloni(p.ids,true); });
            this.socket.on('izmenaProfila', p => {
                if (this.profilPrijavljen && PodesavanjaManager.primiIzmenu(p) === false)
                    UIManager.prikaziObavestenje('Profil','Server je potvrdio izmenu. Lokalno čuvanje nije uspelo.');
                if (p?.avatar && p.playerId === PodesavanjaManager.postavke.playerId &&
                    document.querySelector('#kvartalni-nivo-screen.active') && KvartalniNivoManager.aktivniTab === 'sezona')
                    KvartalniNivoManager.renderEkran();
            });
            novaVeza.on('ponistiJavnuListu', () => {
                if (novaVeza !== this.socket || typeof OnlineIgraciManager === 'undefined') return;
                const lista = OnlineIgraciManager;
                const otvorena = lista.otvaranjeUToku || document.querySelector('#online-igraci-screen.active');
                if (!otvorena) return;
                lista.ponisti('Učitavanje igrača…');
                if (novaVeza.connected && !document.hidden) lista.ucitaj(true);
            });
            this.socket.on('osveziPrikazeProfila', () => {
                clearTimeout(this.osvezavanjeProfila);
                const socket = this.socket;
                const id = PodesavanjaManager.postavke.playerId;
                this.osvezavanjeProfila = setTimeout(() => {
                    if (!socket.connected || socket !== this.socket || !this.profilPrijavljen || id !== PodesavanjaManager.postavke.playerId) return;
                    if (document.querySelector('#online-igraci-screen.active')) OnlineIgraciManager.ucitaj(true);
                    if (document.querySelector('#soba-prijatelja-screen.active')) SobaPrijateljaManager.ucitajVeze();
                    if (document.querySelector('#toplista-screen.active')) TopListaManager.ucitajListu(TopListaManager.strana?.od);
                    if (document.querySelector('#kvartalni-nivo-screen.active') && KvartalniNivoManager.aktivniTab !== 'sezona' && KvartalniNivoManager.strana)
                        KvartalniNivoManager.ucitajListu(KvartalniNivoManager.strana.od);
                }, 300);
            });
            novaVeza.primeniPodatkeProfila = (podaci) => {
                if (!podaci?.playerId || novaVeza !== this.socket) return;
                if (this.obnovaGoogleZa && (podaci.playerId !== this.obnovaGoogleZa || !podaci.googlePovezan))
                    throw Error('Pogrešan profil pri obnovi.');
                const settings = PodesavanjaManager;
                if (podaci.googlePovezan && settings.postavke.profilTip !== 'google' &&
                    settings.zapamtiGosta() === false) throw Error('Pristup gostu nije sačuvan.');
                const prethodni = settings.postavke.playerId;
                const sync = SinhronizacijaManager;
                if ((prethodni !== podaci.playerId && (prethodni || !settings.postavke.profilZavrsen)) ||
                    (sync.playerId && sync.playerId !== podaci.playerId) || sync.ciscenjeNaCekanju) {
                    if (sync.spreman && sync.playerId === prethodni && settings.sacuvajPreOdjave() === false)
                        throw Error('Prethodni profil nije sačuvan.');
                    SinhronizacijaManager.zaustaviZaPromenuProfila();
                    if (sync.ocistiLokalniNapredakZaDrugiProfil(!prethodni) === false)
                        throw Error('Lokalni podaci nisu razdvojeni.');
                    settings.postavke.profilZavrsen = false;
                }

                if (typeof PodesavanjaManager !== 'undefined' && podaci) {
                    if (podaci.nadimak) PodesavanjaManager.postavke.nadimak = podaci.nadimak;
                    if (podaci.avatar) PodesavanjaManager.postavke.avatar = podaci.avatar;
                    if (podaci.playerId) PodesavanjaManager.postavke.playerId = podaci.playerId;
                    PodesavanjaManager.postavke.profilTip = podaci.googlePovezan ? "google" : "lokalni";
                    if (podaci.googlePovezan) {
                        settings.postavke.profilKljuc = null;
                        settings.postavke.profilZavrsen = true;
                    }
                    PodesavanjaManager.primeniPostavkeGlobalno();
                    if (settings.snimiULokalnuMemoriju() === false) throw Error('Profil nije sačuvan na uređaju.');
                    if (typeof PodesavanjaManager.azurirajProfilOpcije === "function") {
                        PodesavanjaManager.azurirajProfilOpcije();
                    }
                }
                
                const dukatiEl = document.getElementById('meni-dukati');
                const tokeniEl = document.getElementById('meni-tokeni');
                const tokeniVelikoEl = document.getElementById('tokeni-stanje-veliko');
                
                const imaCloudRiznicu = Boolean(podaci.sinhronizacija?.imaPodatke);
                if (typeof RiznicaManager !== 'undefined') {
                    if (!imaCloudRiznicu) {
                        RiznicaManager.postaviPocetneDukateAkoNemaStanja(podaci.dukati);
                    } else {
                        RiznicaManager.azurirajPrikazDukata();
                    }
                } else if (dukatiEl) {
                    dukatiEl.innerText = podaci.dukati;
                }
                if (typeof TokeniManager !== 'undefined') {
                    TokeniManager.testKviz = podaci.testKviz === true;
                    if (typeof KvizManager !== 'undefined') KvizManager.osveziTrening();
                    TokeniManager.testReklame = podaci.testReklame === true;
                    TokeniManager.reklameDostupne = podaci.reklameDostupne === true;
                    TokeniManager.postaviServerskoStanje(
                        podaci.tokeni,
                        podaci.sinhronizacija?.napredak?.tokeni?.datum, podaci.sinhronizacija?.napredak?.tokeni?.revizija, podaci.sinhronizacija?.napredak?.tokeni?.dopune, podaci.vremeTokena
                    );
                } else {
                    if (tokeniEl) tokeniEl.innerText = `${podaci.tokeni}/5`;
                    if (tokeniVelikoEl) tokeniVelikoEl.innerText = podaci.tokeni;
                }
                if (typeof SinhronizacijaManager !== 'undefined') {
                    SinhronizacijaManager.obradiProfil(podaci);
                    this.obradjenGoogle = podaci.googlePovezan ? { veza:this.socket, socketId:novaVeza.id, id:podaci.playerId,
                        revizija:podaci.sinhronizacija?.revizija } : null;
                    if (typeof TokeniManager !== 'undefined') TokeniManager.oporaviNagrade?.();
                    UIManager.osveziDostupnostBonusa?.();
                    if (typeof GlobalChatManager !== 'undefined') GlobalChatManager.ucitajUtisaneIgrace();
                }
                if (typeof OnlineIgraciManager !== 'undefined' && document.querySelector('#online-igraci-screen.active'))
                    OnlineIgraciManager.ucitaj(true);
                if (typeof SobaPrijateljaManager !== 'undefined' && document.querySelector('#soba-prijatelja-screen.active'))
                    SobaPrijateljaManager.ucitajVeze();
                if (typeof RiznicaManager !== 'undefined') RiznicaManager.postaviTest?.(podaci.testRiznica);
                if (podaci.potrebniUslovi && typeof ZemljopisLegal!=='undefined')
                    void ZemljopisLegal.proveri(podaci,novaVeza);
            };
            novaVeza.on('podaciProfila', podaci => {
                try { novaVeza.primeniPodatkeProfila(podaci); }
                catch {
                    // Na zatvorenoj vezi kasne potvrde više ne mogu otvoriti meni.
                    SinhronizacijaManager.zaustaviZaPromenuProfila();
                    this.prekiniNeuspeluPrijavu();
                    PodesavanjaManager.proveraGosta = false;
                    if (typeof GoogleAuthManager !== 'undefined') {
                        GoogleAuthManager.zavrsiPokusaj(GoogleAuthManager.aktivanPokusaj, 'greska-profila');
                    }
                    document.getElementById('google-povezivanje')?.close?.();
                    PodesavanjaManager.postaviLoginDugmad(false);
                    UIManager.prikaziEkran('splash-screen',true);
                    PodesavanjaManager.postaviSetupPoruku('Prijava je zaustavljena. Proveri prostor na uređaju pa pokušaj ponovo. Nemoj brisati podatke igre.', 'error');
                }
            });

            this.socket.on('osveziMojeKvartalnePodatke', (podaci) => {
                if (podaci?.bonusProfil) {
                    if (podaci.bonusProfil !== PodesavanjaManager.postavke.playerId) return;
                    const { bonusProfil, ...stanje } = podaci;
                    podaci = stanje;
                }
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

            this.socket.on('zahtevZaPrijateljstvo', p => {
                const soba = SobaPrijateljaManager;
                if (soba.otvoren || soba.bezPrekida()) soba.red.push(p.zahtevId);
            });
            this.socket.on('odgovorPrijateljstvo', p => {
                if (!SobaPrijateljaManager.bezPrekida()) return;
                UIManager.prikaziObavestenje(p.prihvaceno ? 'Zahtev prihvaćen' : 'Zahtev odbijen',
                    this.porukaOZahtevu(p), null, 'U redu');
            });
            this.socket.on('sinhronizacijaPrijatelja', p => SobaPrijateljaManager.primiSinhronizaciju(p));

            this.socket.on('pozivUSobu', p => {
                if (!PrijemPoziva.dostupan()) {
                    return this.socket.emit('odbijPozivUSobu', { pozivId: p.pozivId, nedostupan: true });
                }
                PrijemPoziva.odbroj(document.getElementById('igra-rok'), p.rok);
                this.aktivniPozivSobe = p;
                document.getElementById('game-invite-name').textContent = p.hostIme;
                document.getElementById('btn-prihvati-igru').onclick = () => this.prihvatiPozivSobe(p.pozivId);
                document.getElementById('game-invite-modal').classList.add('active');
            });
            this.socket.on('pozivUSobuOtkazan', p => {
                if (this.aktivniPozivSobe?.pozivId !== p.pozivId) return;
                this.skloniPozivSobe();
                this.porukaVeze(p.poruka);
            });
            this.socket.on('cekanjeSobe', p => {
                const c = this.cekanje;
                if (!c || c.zahtevId !== p.zahtevId) return;
                Object.assign(c, p);
                this.trenutnaSoba = p.kodSobe;
                this.jeHost = p.domacin;
                this.brojIgracaUSobi = p.max;
                this.prikaziCekanje();
            });
            this.socket.on('sobaZatvorena', p => {
                if (this.cekanje?.zahtevId !== p.zahtevId) return;
                this.zavrsiCekanje(p.poruka);
            });
            this.socket.on('dogadjajSobe', d => this.obradiDogadjajSobe(d));

            this.socket.on('igraPocela', (podaci) => {
                if (!this.cekanje || this.trenutnaSoba !== podaci.kodSobe) return;
                this.skloniCekanje();
                UIManager.zatvoriObavestenje();
                this.onlineMec = true;
                this.pokreniIgru('multi', podaci.slovo, podaci);
            });

            this.socket.on('tokeniAzurirani', (podaci = {}) => {
                if (!podaci.playerId || podaci.playerId !== PodesavanjaManager.postavke.playerId) return;
                if (typeof TokeniManager !== 'undefined') {
                    TokeniManager.postaviServerskoStanje(podaci.stanje, podaci.datum, podaci.revizija, podaci.dopune);
                }
            });

            this.socket.on('pocetakMecaOdbijen', (podaci = {}) => {
                if (!this.cekanje || podaci.kodSobe !== this.trenutnaSoba) return;
                if (podaci.kod === 'NEMA_TOKENA') {
                    const kod = podaci.kodSobe;
                    this.cekanje.dopuna = true;
                    document.getElementById('soba-cekanje').close();
                    if (this.trenutnaSoba !== kod) return;
                    // Dopuna prvo traži sveže stanje od servera.
                    const dopuni = podaci.rok
                        ? (da, ne) => PrijemPoziva.dopuni(kod, podaci.rok, da, ne)
                        : (da, ne) => TokeniManager.ponudiDopunu('Za igru ti je potreban 1 token.', da, ne);
                    return dopuni(() => {
                        if (this.trenutnaSoba !== kod || !this.cekanje) return;
                        UIManager.prikaziEkran('main-menu');
                        if (this.trenutnaSoba === kod && this.cekanje) {
                            this.cekanje.dopuna = false;
                            this.prikaziCekanje();
                            this.socket.emit('nastaviPosleDopune', kod);
                        }
                    }, () => {
                        if (this.trenutnaSoba === kod) this.otkaziCekanjeSobe();
                    });
                }
                this.cekanje.rok = podaci.rok;
                this.cekanje.poruka = podaci.poruka;
                this.prikaziCekanje();
            });

            this.socket.on('sviOdgovoriPrikupjeni', (odgovoriSobe, vremenskiPlan = {}) => {
                if (vremenskiPlan.partijaId && vremenskiPlan.partijaId !== this.partijaId) return;
                if (vremenskiPlan.rundaId && vremenskiPlan.rundaId === this.obradjenaRundaId) return;
                if (vremenskiPlan.poslednjaRunda) this.onlineMec = false;
                document.getElementById('confirm-modal')?.classList.remove('active');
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
            UIManager.azurirajTajmer(this.preostaloVreme, 'timer-display', this.aktivnaRundaId);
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
        this.odbrojavanjeVeze = this.sakrivanjeVeze = null;
        if (typeof document !== 'undefined') document.getElementById('status-veze-meca')?.remove?.();
    },

    porukaOZahtevu({ imePrijatelja, prihvaceno }) {
        const ime = this.escapeHtml(imePrijatelja);
        return `<b data-zadrzi-izvorno-pismo="true">${ime}</b> ` +
            (prihvaceno ? 'prihvata zahtev za prijateljstvo.' : 'odbija zahtev za prijateljstvo.');
    },

    porukaVeze(tekst, ms = 0, nadimak = '') {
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
            if (nadimak) {
                const ime = document.createElement('span');
                ime.setAttribute('data-zadrzi-izvorno-pismo', 'true');
                ime.textContent = nadimak;
                traka.append(ime, ' ' + this.formatirajTekst(tekst));
            } else {
                traka.textContent = tekst;
            }
            this.sakrivanjeVeze = setTimeout(() => this.skloniPorukuVeze(), 5500);
        }
    },

    prekinutaVeza() {
        if (typeof GoogleAuthManager !== 'undefined') GoogleAuthManager.prekiniCekanjeObnove?.();
        if (typeof SobaPrijateljaManager !== 'undefined') SobaPrijateljaManager.prekidVeze();
        if (typeof OnlineIgraciManager !== 'undefined') OnlineIgraciManager.ponisti('Čekamo vezu sa serverom.');
        const brojOnline = document.getElementById('meni-online');
        if (brojOnline) brojOnline.innerText = '…';
        this.obnovaUToku = this.prijavaProfilaUToku = false;
        this.odlozenMec = null;
        clearTimeout(this.novaPrijava);
        const kviz = typeof KvizManager !== 'undefined' && KvizManager;
        const ceka = this.trenutnaSoba || this.aktivniPozivSobe || kviz?.cekanjeUToku || this.trazenjeSobe;
        this.skloniCekanje();
        this.skloniPozivSobe();
        this.trazenjeSobe = false;
        if (this.onlineMec || kviz?.mecUToku) {
            this.prekidMeca = this.onlineMec ? 'multi' : 'kviz';
            if (this.onlineMec && this.rundaUToku) this.sacuvajTablu();
            this.porukaVeze('Veza je prekinuta. Pokušavamo ponovo da se povežemo', 20000);
        } else if (ceka) {
            if (kviz?.cekanjeUToku) kviz.resetujPrikaz();
            this.trenutnaSoba = null;
            this.jeHost = false;
            UIManager.zatvoriObavestenje();
            this.porukaVeze('Veza je prekinuta. Čekanje i pozivi su otkazani.');
        }
    },

    ponoviPrijavu(fn) {
        clearTimeout(this.novaPrijava);
        const granica = Math.min(8000, 500 * 2 ** (this.pokusajiVeze || 0));
        // Prva provera i rokovi ostaju isti. Razmakni kasnija ponavljanja posle zajednickog prekida.
        const vreme = granica === 500 ? granica : Math.floor(granica * (0.9 + Math.random() * 0.1));
        this.pokusajiVeze = (this.pokusajiVeze || 0) + 1;
        const veza = this.socket, vezaId = veza?.id;
        this.novaPrijava = this.odloziZaSesiju(() => {
            if (veza === this.socket && veza?.connected && veza.id === vezaId) fn();
        }, vreme);
    },

    obnoviVezu() {
        if (!this.socket?.connected || this.obnovaUToku || !this.dokazVeze) return;
        this.obnovaUToku = true;
        const veza = this.socket, id = veza.id;
        this.socket.timeout(4000).emit('obnoviVezu', this.odustaoOffline ? { dokaz:this.dokazVeze, odustaoOffline:this.odustaoOffline } : this.dokazVeze, (err, odgovor) => {
            if (veza !== this.socket || id !== veza.id) return;
            this.obnovaUToku = false;
            if (odgovor?.uspeh) {
                this.profilPrijavljen = true;
                this.googlePrekidZa = null;
                this.nastaviPoslePrijave();
                return;
            }
            if (err || !odgovor?.istek) {
                if (this.pokusajiVeze === 2) this.porukaVeze('Veza još nije obnovljena. Ponovo pokušavamo da učitamo tvoj profil.');
                return this.ponoviPrijavu(() => this.obnoviVezu());
            }
            this.dokazVeze = null;
            const profil = PodesavanjaManager.postavke;
            if (profil.profilTip === 'google') {
                this.profilPrijavljen = false;
                this.googlePrekidZa = profil.playerId;
                void GoogleAuthManager.obnoviSesiju(true);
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
            if (!p.zauzet) this.odustaoOffline = null;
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
            return this.socket.emit(p.mod === 'kviz' ? 'kviz:napusti' : 'napustiSobu', { sobaId:p.sobaId });
        }
        UIManager.zatvoriObavestenje();
        this.uskladiVremeIzDogadjaja(p);
        this.porukaVeze('Veza je vraćena. Meč se nastavlja.');
        if (p.mod === 'kviz') {
            KvizManager.obnoviMec(p);
            if (document.hidden) this.javiPozadinu(true);
            else if (p.upozorenja) this.porukaVeze('Imaš jedno upozorenje. Sledeći izlazak od 2 sekunde završava meč.');
            return;
        }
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
        }
    },

    nastaviPoslePrijave() {
        if (this.preuzmiOdlozenMec()) return;
        if (typeof CetSobe !== 'undefined') CetSobe.obnoviAkoTreba?.();
    },

    preuzmiOdlozenMec() {
        const p = this.odlozenMec;
        if (!p || !this.profilPrijavljen) return false;
        this.odlozenMec = null;
        this.primiStanjeMeca(p);
        return true;
    },

    istiMec(p) {
        if (!p?.sobaId) return false;
        if (this.onlineMec) return this.trenutnaSoba === p.sobaId && this.partijaId === p.partijaId;
        return typeof KvizManager !== 'undefined' && KvizManager.mecUToku && KvizManager.sobaId === p.sobaId;
    },

    prikaziUpozorenjeMeca() {
        if (this.istiMec(this.upozorenjeZaMec))
            this.porukaVeze('Upozorenje zbog izlaska iz aplikacije. Sledeći izlazak od 2 sekunde završava meč.');
        this.upozorenjeZaMec = null;
    },

    ulazakUPozadinu() {
        if (this.rundaUToku) this.sacuvajTablu();
        this.javiPozadinu(true);
    },

    javiPozadinu(skriven) {
        if (typeof CetSobe !== 'undefined') CetSobe.pozadina?.(skriven);
        if (typeof PrijemPoziva !== 'undefined') {
            const povratak = PrijemPoziva.pozadina && !skriven;
            PrijemPoziva.pozadina = skriven;
            PrijemPoziva.javi();
            if (povratak) PrijemPoziva.osveziListe();
        }
        if (!this.socket?.connected) return;
        const k = typeof KvizManager !== 'undefined' && KvizManager;
        if (k?.mecUToku && k.vrstaMeca !== 'trening' && k.aktivnaRunda && (!skriven || !k.odgovorPoslat)) {
            this.socket.emit('pozadinaRunde', { skriven, sobaId:k.sobaId, rundaId:k.aktivnaRunda.id });
        } else if (this.onlineMec && (!skriven || this.rundaUToku) && this.trenutniMod === 'multi') {
            this.socket.emit('pozadinaRunde', { skriven, sobaId:this.trenutnaSoba, rundaId:this.aktivnaRundaId });
        }
    },

    proveriPozadinu() {
        if (document.hidden) return;
        this.javiPozadinu(false);
        this.prikaziUpozorenjeMeca();
    },

    prijaviProfilKljuc: function(profilKljuc, oporavakPosleReinstalacije = false) {
        if (!this.socket || !this.socket.connected || !profilKljuc || this.prijavaProfilaUToku) return;
        this.prijavaProfilaUToku = true;
        const vezaId = this.socket.id;
        this.socket.timeout(10000).emit(
            'prijavaProfila',
            { profilKljuc, lokalniId:PodesavanjaManager.postavke.playerId },
            (greska, odgovor) => {
                if (vezaId !== this.socket.id) return;
                this.prijavaProfilaUToku = false;
                if (greska || !odgovor || !odgovor.uspeh) {
                    this.profilPrijavljen = false;
                    if (!greska && odgovor?.kod==='OBRISAN' && typeof Privatnost!=='undefined' &&
                        odgovor.obrisanId && odgovor.obrisanId===PodesavanjaManager.postavke.playerId &&
                        PodesavanjaManager.postavke.profilKljuc===profilKljuc)
                        return void Privatnost.ukloni([PodesavanjaManager.postavke.playerId],true);
                    if (!greska && ['GOOGLE_PRIJAVA_OBAVEZNA','OBRISAN','PROFIL_NIJE_PRONADJEN'].includes(odgovor?.kod)) {
                        this.prekiniNeuspeluPrijavu();
                        UIManager.prikaziEkran('splash-screen',true);
                        PodesavanjaManager.postaviSetupPoruku(odgovor.kod === 'GOOGLE_PRIJAVA_OBAVEZNA'
                            ? 'Profil je povezan. Prijavi se preko Google naloga.'
                            : 'Pristup gostu nije potvrđen. Proveri izabrani profil. Lokalni podaci su zadržani.', 'error');
                        return;
                    }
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
                    PodesavanjaManager.postavke.profilZavrsen = true;
                    PodesavanjaManager.snimiULokalnuMemoriju();
                    PodesavanjaManager.primeniPostavkeGlobalno();
                    if (typeof PodesavanjaManager.azurirajProfilOpcije === "function") {
                        PodesavanjaManager.azurirajProfilOpcije();
                    }
                    this.nastaviPoslePrijave();

                }
            }
        );
    },

    prijaviSacuvanProfil: function() {
        if (!this.socket || !this.socket.connected || typeof PodesavanjaManager === 'undefined') {
            this.profilPrijavljen = false;
            return;
        }

        if (PodesavanjaManager.postavke.profilTip === "google") {
            // Lokalni profil sam po sebi ne daje pristup.
            if (!this.profilPrijavljen && typeof GoogleAuthManager !== 'undefined')
                void GoogleAuthManager.obnoviSesiju(!!this.googlePrekidZa &&
                    this.googlePrekidZa === PodesavanjaManager.postavke.playerId);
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

        if (podaci.tipSobe === 'poziv' || podaci.javna === false) {
            this.tipOnlineModa = 'prijatelji';
            return;
        }

        if (!this.tipOnlineModa) this.tipOnlineModa = 'multi';
    },

    skloniPozivSobe() {
        if (typeof PrijemPoziva !== 'undefined') PrijemPoziva.zavrsiDopunu(this.aktivniPozivSobe?.pozivId);
        this.aktivniPozivSobe = null;
        if (typeof PrijemPoziva !== 'undefined') PrijemPoziva.odbroj(document.getElementById('igra-rok'));
        document.getElementById('game-invite-modal')?.classList.remove('active');
    },

    odbijPozivUSobu: function() {
        const poziv = this.aktivniPozivSobe;
        this.skloniPozivSobe();
        if (poziv && this.socket) {
            this.socket.emit('odbijPozivUSobu', { pozivId: poziv.pozivId });
        }
    },

    obradiDogadjajSobe: function(dogadjaj) {
        if (!dogadjaj || !dogadjaj.tip || !dogadjaj.soba) return;
        const soba = dogadjaj.soba;
        if (this.trenutnaSoba && this.trenutnaSoba !== dogadjaj.kodSobe) return;
        if (dogadjaj.tip === "igrac_napustio") {
            if (soba.uIgri) {
                if (soba.brojIgraca <= 1) return;

                this.porukaVeze((dogadjaj.razlogTekst || 'je napustio meč.') +
                    ' Broj preostalih igrača · ' + soba.brojIgraca, 0, dogadjaj.ime);
                return;
            }

            return;
        }

        if (dogadjaj.tip === "automatska_pobeda") {
            this.onlineMec = false;
            if (this.aktivniIgraciNaKraju) return;
            document.getElementById?.('confirm-modal')?.classList.remove('active');
            const poslednjiIzlazak = dogadjaj.razlogTekst || "je poslednji napustio meč.";
            this.rundaUToku = false;
            this.zaustaviTajmereRunde();
            if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();
            document.querySelectorAll('#game-board .game-input').forEach(input => input.disabled = true);

            UIManager.prikaziObavestenje(
                '<span class="pehar-ikona" aria-hidden="true"></span>AUTOMATSKA POBEDA',
                `${dogadjaj.napustioIme ? `<b data-zadrzi-izvorno-pismo="true" style='color:#ff416c'>${this.escapeHtml(dogadjaj.napustioIme)}</b> ${this.escapeHtml(poslednjiIzlazak)}<br><br>` : ""}Svi protivnici su napustili meč ili su isključeni.<br><br><b style='color:#38ef7d'>Prvo mesto pripada tebi!</b>`,
                () => {
                    this.trenutnaSoba = null;
                    this.jeHost = false;
                    this.povratakUMeni();
                },
                "Završi"
            );
            return;
        }

    },

    dopunaZaIgru: function(nastavi, odustani) {
        TokeniManager.ponudiDopunu('Za igru ti je potreban 1 token. Posle dopune nastavljamo automatski.', () => {
            UIManager.prikaziEkran('main-menu');
            nastavi();
        }, odustani);
    },

    skloniCekanje() {
        if (typeof PrijemPoziva !== 'undefined') PrijemPoziva.zavrsiDopunu(this.cekanje?.kodSobe);
        clearTimeout(this.cekanje?.tajmer);
        if (typeof PrijemPoziva !== 'undefined') PrijemPoziva.odbroj(document.getElementById('soba-rok'));
        this.cekanje = null;
        this.trazenjeSobe = false;
        document.getElementById('soba-cekanje')?.close?.();
    },

    zavrsiCekanje(poruka) {
        this.skloniCekanje();
        this.trenutnaSoba = null;
        this.jeHost = false;
        this.tipOnlineModa = '';
        if (poruka) this.porukaVeze(poruka);
    },

    nastaviCekanje() {
        const c = this.cekanje;
        if (!c || !c.javna) return;
        clearTimeout(c.tajmer);
        c.izbor = false;
        c.tajmer = setTimeout(() => {
            if (this.cekanje !== c) return;
            c.izbor = true;
            this.prikaziCekanje();
        }, 30000);
        this.prikaziCekanje();
    },

    prikaziCekanje() {
        const c = this.cekanje, d = document.getElementById('soba-cekanje');
        if (!c || !d || c.dopuna) return;
        const tekst = t => PodesavanjaManager.formatirajTekst(t);
        const izbor = c.javna && c.izbor && c.broj < c.max;
        d.querySelector('h2').textContent = tekst(Termini.rezimi[c.javna ? 'multi' : 'prijatelji'].naziv);
        d.querySelector('strong').textContent = tekst('Igrača u sobi') + ' · ' + c.broj + ' / ' + c.max;
        d.querySelector('p').textContent = tekst(c.otkazivanje ? 'Otkazujemo…' : izbor ?
            'Još čekamo protivnike. Ako nastaviš, zadržavaš mesto.' :
            [c.poruka, c.javna ? 'Meč počinje kada se soba popuni.' : c.pozivi ?
                'Čekamo odgovore na pozive · ' + c.pozivi : c.domacin ?
                'Kada svi budu spremni, pokreni meč.' : 'Čekamo domaćina.'].filter(Boolean).join(' '));
        PrijemPoziva.odbroj(document.getElementById('soba-rok'), c.rok);
        d.querySelector('section').hidden = !izbor;
        d.querySelector('#soba-start').hidden = !(c.domacin && c.spremna);
        d.querySelector('#soba-izlaz').textContent = tekst(c.domacin ? 'Zatvori sobu' : c.javna ? 'Odustani' : 'Napusti sobu');
        d.querySelectorAll('button').forEach(b => b.disabled = !!c.otkazivanje);
        if (!d.open) d.showModal();
    },

    otkaziCekanjeSobe(izbor) {
        const c = this.cekanje;
        if (!c || c.otkazivanje) return;
        c.otkazivanje = true;
        this.prikaziCekanje();
        this.socket.timeout(8000).emit('otkaziCekanjeSobe', c.zahtevId, (greska, o) => {
            if (this.cekanje !== c) return;
            if (greska || o?.zahtevId !== c.zahtevId) {
                c.otkazivanje = false;
                c.poruka = 'Otkazivanje nije potvrđeno. Pokušaj ponovo.';
                return this.prikaziCekanje();
            }
            this.zavrsiCekanje();
            if (izbor) showPlayerSelect(izbor);
        });
    },

    udjiUCekanje(dogadjaj, podaci, max) {
        if (this.cekanje) return;
        const javna = dogadjaj === 'traziJavnuSobu';
        const c = this.cekanje = { zahtevId: crypto.randomUUID(), javna, broj: 1, max,
            domacin: dogadjaj === 'kreirajSobuIPozovi', poruka: 'Povezivanje…' };
        this.trazenjeSobe = true;
        this.tipOnlineModa = javna ? 'multi' : 'prijatelji';
        if (typeof hidePlayerSelect === 'function') hidePlayerSelect();
        UIManager.prikaziEkran('main-menu');
        if (javna) this.nastaviCekanje();
        else this.prikaziCekanje();
        const odgovor = o => {
            if (this.cekanje !== c || c.otkazivanje) return;
            if (!o?.uspeh) return this.zavrsiCekanje(o?.poruka || 'Soba nije dostupna.');
            this.trenutnaSoba = o.kodSobe;
        };
        const paket = { ...podaci, zahtevId: c.zahtevId };
        if (javna) return this.socket.emit(dogadjaj, paket, odgovor);
        this.socket.timeout(8000).emit(dogadjaj, paket, (greska, o) => {
            if (!greska) return odgovor(o);
            if (this.cekanje === c && !c.kodSobe) this.otkaziCekanjeSobe();
        });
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

        this.udjiUCekanje('traziJavnuSobu', { brojIgraca }, brojIgraca);
    },

    prihvatiPozivSobe(pozivId) {
        if (!this.aktivniPozivSobe || this.aktivniPozivSobe.pozivId !== pozivId) return;
        if (!this.socket?.connected || this.obnovaUToku) return this.odbijPozivUSobu();
        document.getElementById('game-invite-modal')?.classList.remove('active');
        if (!TokeniManager.imaTokena()) {
            return PrijemPoziva.dopuni(pozivId, this.aktivniPozivSobe.rok, () => {
                UIManager.prikaziEkran('main-menu');
                this.prihvatiPozivSobe(pozivId);
            }, () => {
                if (this.aktivniPozivSobe?.pozivId === pozivId) this.odbijPozivUSobu();
            });
        }
        this.skloniPozivSobe();
        this.udjiUCekanje('prihvatiPozivUSobu', { pozivId }, 2);
    },

    kreirajPrivatnuSobuIPozovi: function() {
        if (!this.profilSpremanZaIgru()) return;
        if (!this.socket?.connected || this.obnovaUToku) return this.porukaVeze('Sačekaj vezu sa serverom.');

        if (typeof proveriIzborPrijatelja === 'function' && !proveriIzborPrijatelja()) {
            SobaPrijateljaManager.ucitajVeze();
            return this.porukaVeze('Proveri označena mesta i sačekaj potvrdu dostupnosti prijatelja.');
        }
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
            UIManager.prikaziObavestenje("Izbor prijatelja", "Izaberi bar jednog prijatelja za početak meča.", null, "U redu");
            return;
        }

        if (typeof TokeniManager !== 'undefined' && !TokeniManager.imaTokena()) {
            this.dopunaZaIgru(() => this.kreirajPrivatnuSobuIPozoviSaListom(pozvani));
            return;
        }

        this.udjiUCekanje('kreirajSobuIPozovi', { pozvani, ceoIzbor:true }, pozvani.length + 1);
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
        // Uvek citaj zive vrednosti, ukljucujuci programski vracene odgovore.
        const polja = document.getElementById('game-board')?.getElementsByClassName?.('game-input')
            ?? document.querySelectorAll('#game-board .game-input');
        for (let i = 0, n = polja.length; i < n; i++) {
            const input = polja[i];
            odgovori[input.getAttribute('data-kategorija')] = input.value;
        }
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
        UIManager.prikaziPotvrdu('Nedovršena solo igra',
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
            const veza = this.socket, aktivan = TokeniManager.cuvarProfila();
            const priprema = kljuc + '_priprema';
            let partijaId;
            try {
                partijaId = localStorage.getItem(kljuc) || 'solo_' + crypto.randomUUID();
                localStorage.setItem(kljuc, partijaId);
            } catch { return this.porukaVeze('Nema prostora za čuvanje partije.'); }
            this.naplataSoloUToku = true;
            const posalji = potvrdi => veza.timeout(12000).emit(potvrdi ? 'potvrdiSoloPocetak' : 'potrosiTokenZaSolo',
                { playerId, partijaId }, (greska, o) => {
                    if (!aktivan() || veza !== this.socket || localStorage.getItem(kljuc) !== partijaId) return;
                    this.naplataSoloUToku = false;
                    if (greska || o?.playerId !== playerId || o.partijaId !== partijaId)
                        return this.porukaVeze('Proveri vezu i nastavi istu solo igru.');
                    if (Number.isInteger(o.tokeni)) TokeniManager.postaviServerskoStanje(o.tokeni, o.datum, o.revizija, o.dopune);
                    if (!o.uspeh) {
                        if (o.kod === 'NEMA_TOKENA') return this.dopunaZaIgru(() => this.pokreniIgru('solo'));
                        if (o.kod === 'SOLO_ISTEKLO') {
                            localStorage.removeItem(kljuc);
                            localStorage.removeItem(priprema);
                            return this.porukaVeze('Rezervacija je istekla. Proveri stanje i pokreni novu partiju.');
                        }
                        return this.porukaVeze(o.kod === 'SOLO_CEKA' ? 'Prethodni zahtev za početak solo igre još čeka potvrdu.' : 'Pokušaj ponovo sa istom partijom.');
                    }
                    let slovo;
                    try {
                        const nacrt = JSON.parse(localStorage.getItem(priprema) || 'null');
                        slovo = nacrt?.partijaId === partijaId && nacrt.slovo || BazaPodataka.izvuciSlovo([]);
                        localStorage.setItem(priprema, JSON.stringify({ partijaId, slovo }));
                    } catch { return this.porukaVeze('Početak nije sačuvan. Pokušaj ponovo.'); }
                    if (o.rezervisano) {
                        if (potvrdi) return this.porukaVeze('Potvrda početka još nije stigla.');
                        this.naplataSoloUToku = true;
                        return posalji(true);
                    }
                    this.pokreniIgru('solo', slovo, { ...podaciRunde, partijaId, tokenNaplacen: true, pripremljeno: true });
                    if (this.ucitajTablu('solo')?.partijaId === partijaId) {
                        localStorage.removeItem(kljuc);
                        localStorage.removeItem(priprema);
                    }
                });
            posalji(false);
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
        this.potvrdjeniEfekat = 'ef_nista';
        this.iskoriscenaSlova = []; 
        
        this.kazneniPoeni = 0;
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
                this.kazneniPoeni = podaciRunde.upozorenja || 0;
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

        if (!podaciRunde.nastavak && !podaciRunde.pripremljeno && (this.trenutniMod === 'solo' || !zadatoSlovoSaServera)) {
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

            window.Animacije.tabla(tabla);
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
            if (onlineRunda) {
                this.javiPozadinu(!!document.hidden);
                if (!this.rundaUToku) return;
            }
            if (onlineRunda && podaciRunde.ponoviPredaju) return this.zavrsiRundu(true);
            if (this.trenutnaRunda === 1 && !podaciRunde.nastavak)
                window.Haptika?.igra('pocetak', [this.trenutniMod, this.partijaId || this.aktivnaRundaId]);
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
                "Da li želiš da predaš odgovore pre isteka vremena?<br><br><span style='color:#f5af19; font-size:0.85rem;'>Ostali igrači mogu da odgovaraju dok ne predaju odgovore ili dok vreme ne istekne.</span>",
                () => { this.zavrsiRundu(true); }
            );
            return;
        }

        this.rundaUToku = false; 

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
            
            if (typeof KvartalniNivoManager !== 'undefined') {
                KvartalniNivoManager.dodajPojmove(
                    tacnihOveRunde,
                    `${this.partijaId}:r${this.trenutnaRunda}`
                );
            }

            this.sacuvajTablu(pregledIgraca, tacnihOveRunde);
            this.odloziZaSesiju(() => {
                window.Zvuci?.pusti(tacnihOveRunde > 0 ? 'poen' : 'kraj', ['runda', this.aktivnaRundaId]);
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

            this.porukaVeze('Šaljemo odgovore…');

            const opremljeniEfekat = typeof RiznicaManager !== 'undefined'
                ? RiznicaManager.vratiOpremljeniEfekatId()
                : 'ef_nista';

            // Rezervno polje omogućava prikaz efekta i dok sobu još opslužuje starija verzija servera.
            mojiOdgovori.__efekat = opremljeniEfekat;

            this.sacuvajTablu(null, 0, true);
            if (!this.socket.connected || this.prekidMeca) return;
            this.posaljiSaPotvrdom({
                kodSobe: this.trenutnaSoba,
                odgovori: mojiOdgovori,
                efekat: opremljeniEfekat,
                runda: this.trenutnaRunda,
                rundaId: this.aktivnaRundaId
            });
        }
    },

    posaljiSaPotvrdom(paket, pokusaj = 1) {
        const veza = this.socket, vezaId = veza?.id;
        const vazi = () => this.socket === veza && veza?.connected && veza.id === vezaId && !this.prekidMeca &&
            this.onlineMec && this.trenutnaSoba === paket.kodSobe && this.aktivnaRundaId === paket.rundaId &&
            this.obradjenaRundaId !== paket.rundaId;
        if (!vazi()) return;
        veza.timeout(900).emit('posaljiOdgovore', paket, (greska, o) => {
            if (!vazi()) return;
            if (greska && pokusaj < 3) return this.posaljiSaPotvrdom(paket,pokusaj+1);
            const primljeno = !greska && o?.uspeh && o.kodSobe === paket.kodSobe && o.rundaId === paket.rundaId;
            this.porukaVeze(primljeno ? 'Odgovori su primljeni. Čekamo ostale igrače.' :
                'Prijem odgovora nije potvrđen. Čekamo rezultat runde.');
        });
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
                efekat: p.efekat || 'ef_nista'
            };
            scoreOveRunde[p.idIgraca] = 0;
            tacniOveRunde[p.idIgraca] = 0;

            if (!isMe && !this.rezultatiProtivnika[p.idIgraca]) {
                this.rezultatiProtivnika[p.idIgraca] = {
                    ime: p.ime,
                    poeni: 0,
                    tacniPojmovi: 0,
                    efekat: p.efekat || 'ef_nista'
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
                    UIManager.zakljucajIObojiPolje(input, isCorrect, odgovorIgraca);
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
                    odgovor: Termini.bonus,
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
                this.potvrdjeniEfekat = pregledIgraca[socketId].efekat;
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
                () => istaTabla() && this.prikaziRezimeRunde(pregledIgraca, 0, vremenskiPlan),
                this.aktivnaRundaId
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
        if (odg.kategorijaId === 'bonus') return this.escapeHtml(this.formatirajTekst(Termini.bonus));
        const tacno = odg.boja === 'green' || odg.boja === 'yellow';
        const args = [odg.kategorijaId, tacno, odg.odgovor, this.zadatoSlovo];
        const naziv = UIManager.nazivIzBaze(...args);
        const dodatak = naziv && naziv !== odg.odgovor
            ? ` → <span data-zadrzi-izvorno-pismo="true">${this.escapeHtml(naziv)}</span>` : '';
        return `<span class="kosovo-rezime-odgovor" data-zadrzi-izvorno-pismo="true">${this.escapeHtml(odg.odgovor)}</span>${dodatak}${UIManager.oznakaGradaHtml(...args)}`;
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
                    <div class="round-ranking-caption" style="color: #38ef7d; text-transform: uppercase; margin-bottom: min(0.4rem, 0.8vh); text-align: center; letter-spacing: 1px;"><i class="grafikon-ikona" aria-hidden="true"></i> Trenutni poredak</div>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: min(0.4rem, 0.8vh);">`;
            
            let mesto = 1;
            trenutnaTabela.forEach((igrac, idx) => {
                if (idx && igrac.poeni !== trenutnaTabela[idx - 1].poeni) mesto = idx + 1;
                let bgBoja = igrac.isMe ? 'rgba(56,239,125,0.15)' : 'rgba(255,255,255,0.05)';
                let bojaTeksta = igrac.isMe ? '#38ef7d' : '#fff';
                let border = igrac.isMe ? '1px solid rgba(56,239,125,0.3)' : '1px solid transparent';
                
                tabelaHtml += `
                    <div class="round-ranking-row ${igrac.isMe ? 'is-me' : ''}" style="background: ${bgBoja}; color: ${bojaTeksta}; border: ${border}; padding: min(0.3rem, 0.6vh) min(0.5rem, 1vw); border-radius: 6px; display: flex; justify-content: space-between; align-items: center;">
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
                            <span class="solo-answer-value kosovo-rezime-vrednost" data-kosovo="${jeKosovoRezime}" data-kategorija="${odg.kategorijaId}">${this.odgovorZaRezimeHtml(odg)}</span>
                            ${jeKosovoRezime
                                ? '<span class="solo-answer-status kosovo-zero-status" role="img" aria-label="0 poena"><span>0</span></span>'
                                : odg.odgovor === '-' ? '<span class="solo-answer-status" role="img" aria-label="Bez odgovora">—</span>'
                                : `<span class="solo-answer-status" role="img" aria-label="${tacno ? 'Tačno' : 'Netačno'}">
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
                        <span class="round-answer-category" style="color: #a0aec0; width: 30%; text-transform: uppercase;">${kategorijaHtml}</span>
                        <span class="round-answer-value kosovo-rezime-vrednost" data-kosovo="${jeKosovoRezime}" data-kategorija="${odg.kategorijaId}" style="color: ${colorHex}; flex: 1; min-width: 0; text-align: left; padding-left: 0.5rem; text-transform: uppercase;">${this.odgovorZaRezimeHtml(odg)}</span>
                        <span class="round-answer-status ${jeKosovoRezime ? 'kosovo-zero-status' : ''}" role="img" aria-label="${jeKosovoRezime ? '0 poena' : odg.kategorijaId === 'bonus' ? statusBadge : (odg.odgovor === '-' ? 'Bez odgovora' : odg.boja === 'red' ? 'Netačno' : 'Tačno') + ', ' + statusBadge}" style="color: ${jeKosovoRezime ? '#f5af19' : colorHex}; background: ${jeKosovoRezime ? 'rgba(245,175,25,0.12)' : 'rgba(0,0,0,0.3)'}; padding: min(0.15rem, 0.3vh) min(0.3rem, 0.6vw); border-radius: 6px;">${statusBadge}</span>
                    </div>
                `;
            });

            let cardHtml = `
                <div class="summary-card">
                    <h3>${this.imeIgracaZaRezime(igrac)}</h3>
                    <p class="round-score-heading" style="text-align: center; color: #38ef7d; margin-bottom: min(0.3rem, 0.6vh); padding-bottom: min(0.3rem, 0.6vh); border-bottom: 1px solid rgba(56,239,125,0.2);">
                        ${this.trenutniMod === 'solo' ? `Tačno u rundi: ${tacnihOveRunde}/7` : `Osvojeno: +${Termini.broj(igrac.ukupnoPoena, 'poen')}`}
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
        const tekstDugmeta = sledecaRunda ? "Sledeća runda" : "Završi igru";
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
                    ? `Sledeća runda za ${preostalo} s`
                    : "Usklađujemo početak sledeće runde…";
                btnNext.style.background = 'rgba(255,255,255,0.1)';
                btnNext.style.color = '#a0aec0';
                btnNext.style.boxShadow = 'none';
            };

            osveziServerskoOdbrojavanje();
            this.tajmerPregledaRunde = setInterval(osveziServerskoOdbrojavanje, 200);
        } else {
            let preostalo = this.trenutniMod === 'solo' ? 3 : 10;
            btnNext.innerText = `Sačekaj (${preostalo} s)`;

            this.tajmerPregledaRunde = setInterval(() => {
                preostalo--;
                if (preostalo > 0) {
                    btnNext.innerText = `Sačekaj (${preostalo} s)`;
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
                    btnNext.innerText = "Čekamo ostale igrače…";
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

        if (this.trenutniMod === 'multi') {
            let sviIgraci = [];
            const mojEfekat = this.potvrdjeniEfekat || 'ef_nista';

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

            UIManager.prikaziKonacniPlasman(
                sviIgraci,
                6,
                this.ukupnoTacnihOdgovora,
                {
                    partijaId: this.partijaId || this.aktivnaRundaId,
                    ucesnici: this.brojIgracaUSobi,
                    dostupan: m => TokeniManager.dostupanBonus(m, this.partijaId),
                    onPomnozi: (mnozilac, tipReklame) => this.pomnoziPojmoveNaKraju(mnozilac, tipReklame),
                    onPonovo: this.tipOnlineModa === 'prijatelji' ? () => {
                        this.napustiAktivnuSobu('zavrsio');
                        showPlayerSelect('private');
                    } : null,
                    onZavrsi: () => this.napustiAktivnuSobu('zavrsio')
                }
            );
        } else {
            UIManager.prikaziKrajTreninga(mojNadimak, this.ukupnoTacnihOdgovora,
                RiznicaManager.vratiOpremljeniEfekatId(), () => this.povratakUMeni(), this.aktivnaRundaId);
        }
    },

    pokreniTajmer: function(sekunde, rok) {
        sekunde = Math.max(0, Math.floor(Number(sekunde) || 0));
        this.krajRundeAt = Number(rok) || Date.now() + (sekunde * 1000);
        this.preostaloVreme = sekunde;
        clearInterval(this.tajmerInterval);
        const prikaz = rok ? Math.max(0, Math.ceil((this.krajRundeAt - Date.now()) / 1000)) : sekunde;
        UIManager.azurirajTajmer(prikaz, 'timer-display', this.aktivnaRundaId);

        const osvezi = () => {
            if (!this.rundaUToku) return;

            const sada = Date.now();
            const preostalo = Math.max(0, Math.ceil((this.krajRundeAt - sada) / 1000));

            if (preostalo !== this.preostaloVreme) {
                this.preostaloVreme = preostalo;
                UIManager.azurirajTajmer(this.preostaloVreme, 'timer-display', this.aktivnaRundaId);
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
                UIManager.azurirajTajmer(this.preostaloVreme, 'timer-display', this.aktivnaRundaId);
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
        this.upozorenjeZaMec = null;
        this.generacijaTable = (this.generacijaTable || 0) + 1;
        this.aktivnaRundaId = null;
        this.zaustaviTajmereRunde();
        this.rundaUToku = false; 
        UIManager.prikaziEkran('main-menu');
    },

    napustiAktivnuSobu: function(razlog = "napustio", prikaziPoruku = false) {
        const bioUMecu = this.trenutniMod === 'multi';
        if (this.socket && this.trenutnaSoba) {
            if (this.socket.connected) this.socket.emit('napustiSobu', { sobaId:this.trenutnaSoba });
            else this.odustaoOffline = this.trenutnaSoba;
        }

        this.trenutnaSoba = null;
        this.jeHost = false;
        this.povratakUMeni();

        if (prikaziPoruku) {
            UIManager.prikaziObavestenje(
                bioUMecu ? "Meč napušten" : "Soba napuštena",
                bioUMecu
                    ? (this.odustaoOffline ? "Odluka o izlasku biće poslata kada se veza vrati." : "Meč je napušten. Token se ne vraća.")
                    : "Izlazak iz sobe je potvrđen. Ostali igrači su odmah obavešteni.",
                null,
                "U redu"
            );
        }
    },

    // Ručna potvrda i oporavak koriste ista pravila i isti prikaz.
    obradiPotvrduBonusa(o, partijaId, playerId, potvrda) {
        if (playerId !== PodesavanjaManager.postavke.playerId) return false;
        const zahtev = this.bonusMeca;
        const prikazi = this.partijaId === partijaId && this.trenutniMod === 'multi'
            && (!zahtev || (zahtev.playerId === playerId && zahtev.partijaId === partijaId
                && zahtev.generacija === SinhronizacijaManager.generacijaProfila));
        if (o?.kod === 'NEMA_PRAVA' || o?.kod === 'NEPOTVRDJENA_REKLAMA') {
            TokeniManager.potvrdiNagradu(potvrda);
            if (prikazi && !zahtev?.preuzet) {
                this.bonusMeca = { partijaId, playerId, generacija: SinhronizacijaManager.generacijaProfila, odbijen: true };
                UIManager.azurirajKonacniBonus({ status: 'odbijen', poruka: o.kod === 'NEMA_PRAVA'
                    ? 'Bonus nije dostupan za ovaj meč.' : 'Server nije prihvatio potvrdu reklame.' });
            }
            return true;
        }
        if (o?.uspeh !== true || o.partijaId !== partijaId || o.playerId !== playerId
            || !Number.isInteger(o.osnovica) || o.osnovica < 1 || o.osnovica > 42
            || !([2,3].includes(o.mnozilac) || (o.duplikat && [5,10].includes(o.mnozilac)))
            || !Number.isFinite(o.statistika?.sezonskiPojmovi)
            || !Number.isFinite(o.statistika?.svaVremenaPojmovi)) return false;
        KvartalniNivoManager.primiMojePodatke(o.statistika);
        TokeniManager.potvrdiNagradu?.(potvrda);
        if (prikazi && !zahtev?.preuzet) {
            if (!o.duplikat) window.Zvuci?.pusti('nagrada', ['bonus-meca', partijaId]);
            this.bonusMeca = Object.assign(zahtev || { playerId, partijaId,
                generacija: SinhronizacijaManager.generacijaProfila }, { preuzet: true, uToku: false });
            UIManager.azurirajKonacniBonus({
                status: 'preuzet', bonus: o.duplikat ? 0 : o.osnovica * (o.mnozilac - 1),
                ukupno: o.osnovica * o.mnozilac, samoUkupno: o.samoUkupno, osnovica: o.osnovica
            });
        }
        return true;
    },

    pomnoziPojmoveNaKraju: function(mnozilac, tipReklame) {
        const { partijaId, ukupnoTacnihOdgovora: osnovica } = this;
        const { playerId } = PodesavanjaManager.postavke;
        if (!partijaId || !osnovica || this.trenutniMod !== 'multi'
            || ![2, 3].includes(mnozilac) || tipReklame !== 'rewarded') return;

        if (!playerId || !this.socket?.connected || typeof TokeniManager === 'undefined') {
            UIManager.azurirajKonacniBonus({ status: 'greska', poruka: 'Proveri vezu i prijavu pa pokušaj ponovo.' });
            return;
        }
        const generacija = SinhronizacijaManager.generacijaProfila;
        let zahtev = this.bonusMeca;
        if (zahtev?.partijaId !== partijaId || zahtev.playerId !== playerId || zahtev.generacija !== generacija) {
            zahtev = this.bonusMeca = { partijaId, playerId, generacija };
        }
        if (zahtev.uToku || zahtev.preuzet || zahtev.odbijen) return;
        if (!zahtev.potvrda && TokeniManager.dostupanBonus && !TokeniManager.dostupanBonus(mnozilac, partijaId)) {
            UIManager.azurirajKonacniBonus({ status: 'greska', poruka: 'Reklama trenutno nije dostupna.' });
            return;
        }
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
            this.socket.timeout(10000).emit('preuzmiBonusMeca', { playerId, partijaId, mnozilac: zahtev.mnozilac, potvrda: zahtev.potvrda }, (err, odgovor) => {
                zahtev.uToku = false;
                if (!aktivan()) return;
                if (zahtev.preuzet || this.bonusMeca !== zahtev) return;
                if (!err && this.obradiPotvrduBonusa(odgovor, partijaId, playerId, zahtev.potvrda)) return;
                KvartalniNivoManager.posaljiDogadjajeNaCekanju();
                greska(odgovor?.kod === 'CEKA_OBRACUN'
                    ? 'Čeka se obračun rundi. Potvrda je sačuvana. Nije potrebna nova reklama.'
                    : 'Upis nije potvrđen. Pokušaj ponovo bez nove reklame.');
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
        const sobaId = this.trenutnaSoba;
        const imaAktivnuSobu = Boolean(sobaId);

        if (!bioUMecu && !imaAktivnuSobu && !forsirajPotvrdu) {
            this.povratakUMeni();
            return;
        }

        UIManager.prikaziPotvrdu(
            bioUMecu ? "Napusti meč?" : "Napusti sobu?",
            bioUMecu
                ? "Izlaskom gubiš pravo na pobedu i token se ne vraća. Ako ostane jedan igrač, on dobija pobedu. Potvrđeni koraci ostaju."
                : "Želiš li da napustiš sobu?<br><br>Ostali igrači će odmah dobiti obaveštenje o tvom izlasku iz sobe.",
            () => {
                if (this.trenutnaSoba === sobaId && this.onlineMec) this.napustiAktivnuSobu(razlog, true);
            },
            bioUMecu ? "Napusti meč" : "Napusti sobu",
            "Ostani",
            { oprez: true, povratak: true }
        );
    },

    zatraziIzlazIzMeca: function() {
        if (this.trenutniMod === 'solo') {
            UIManager.prikaziPotvrdu(
                "Napusti igru?",
                "Želiš li da napustiš solo igru?<br><br>Nezavršena runda neće biti upisana. Već završene runde ostaju sačuvane u kvartalnom nivou.",
                () => { localStorage.removeItem(this.kljucTable('solo')); this.povratakUMeni(); },
                "Napusti igru",
                "Ostani",
                { oprez: true, povratak: true }
            );
            return;
        }

        this.zatraziNapustanjeOnlineModa('napustio');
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
