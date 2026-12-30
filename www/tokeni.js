// tokeni.js - Menadžer za tokene i AdMob reklame

const TokeniManager = {
    tokeni: 5,
    maxTokena: 5, dopune: 0,
    get reklamaUToku() { return this._reklamaUToku ?? false; },
    set reklamaUToku(aktivna) {
        if (this.reklamaUToku === aktivna) return;
        this._reklamaUToku = aktivna;
        if (typeof PodesavanjaManager === 'undefined') return;
        PodesavanjaManager.oglasAktivan = aktivna;
        globalThis.window?.Animacije?.osvezi();
        PodesavanjaManager.upravljajMuzikom?.();
        if (!aktivna) globalThis.window?.Zvuci?.pripremi();
    },
    adapterReklama: null, testAdapter: null, stanjeOglasa: 'miruje',
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,
    
    init: function() {
        this.ucitajLokalniPrikaz();
        document.addEventListener?.('visibilitychange', () => {
            if (!document.hidden) {
                this.osveziTokene();
                this.oporaviNagrade();
                this.osveziOglase();
            }
        });
        globalThis.window?.addEventListener?.('pageshow', () => this.osveziTokene());
    },

    cuvarProfila() {
        const profil = this.vlasnik, sesija = this.sesija;
        const sync = typeof SinhronizacijaManager === 'undefined' ? null : SinhronizacijaManager;
        const generacija = sync?.generacijaProfila;
        return () => !!profil && this.vlasnik === profil && this.sesija === sesija && sync?.generacijaProfila === generacija;
    },

    zakaziObnovu(datum, sada = Date.now()) {
        if (!datum || !this.vlasnik) return;
        const utc = Date.parse(datum + 'T00:00:00Z') + 86400000;
        if (!Number.isFinite(utc)) return;
        const zona = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Belgrade', hour: '2-digit', hourCycle: 'h23' });
        const ponoc = utc - Number(zona.format(utc)) * 3600000;
        clearTimeout(this.obnova);
        const aktivan = this.cuvarProfila();
        this.obnova = setTimeout(() => {
            if (aktivan()) this.osveziTokene();
        }, Math.min(90000000, Math.max(1000, ponoc - sada + 250)));
    },

    osveziTokene(nakon) {
        const veza = typeof Game !== 'undefined' && Game.socket;
        if (!veza?.connected || !this.vlasnik) return nakon?.(false);
        const aktivan = this.cuvarProfila();
        veza.timeout(8000).emit('stanjeTokena', { playerId: this.vlasnik }, (greska, o) => {
            if (!aktivan() || Game.socket !== veza) return;
            if (greska || !o?.uspeh || o.playerId !== this.vlasnik || !Number.isInteger(o.stanje) || !o.datum) {
                clearTimeout(this.obnova);
                this.obnova = setTimeout(() => { if (aktivan()) this.osveziTokene(); }, 15000);
                return nakon?.(false);
            }
            this.postaviServerskoStanje(o.stanje, o.datum, o.revizija, o.dopune, o.serverVreme);
            nakon?.(true);
        });
    },

    normalizujTokeni: function(vrednost) {
        const broj = parseInt(vrednost, 10);
        if (Number.isNaN(broj)) return this.maxTokena;
        return Math.max(0, Math.min(this.maxTokena, broj));
    },

    postaviStanje: function(vrednost) {
        this.tokeni = this.normalizujTokeni(vrednost);
        this.snimiStanje();
    },

    postaviServerskoStanje: function(vrednost, datum = null, revizija = 0, dopune, serverVreme) {
        if (this.datum && datum && datum < this.datum) return;
        if ((!datum || datum === this.datum) && revizija < (this.revizija || 0)) return;
        if (datum && datum !== this.datum) this.dopune = 0;
        if (Number.isInteger(dopune)) this.dopune = dopune;
        if (datum && (datum !== this.datum || serverVreme || !this.obnova)) this.zakaziObnovu(datum, serverVreme);
        this.datum = datum || this.datum;
        this.revizija = revizija;
        this.tokeni = this.normalizujTokeni(vrednost);
        localStorage.setItem('zemljopis_tokeni_stanje', String(this.tokeni));
        if (datum) localStorage.setItem('zemljopis_datum_tokena', String(datum));
        this.azurirajPrikaz();
    },
    
    ucitajLokalniPrikaz: function() {
        // Lokalna memorija je samo poslednji prikaz dok se ne javi server.
        // Reset i stvarno stanje određuje server u zoni igre.
        const sacuvaniTokeni = localStorage.getItem('zemljopis_tokeni_stanje');
        if (sacuvaniTokeni !== null) {
            this.tokeni = this.normalizujTokeni(sacuvaniTokeni);
        }
        this.azurirajPrikaz();
    },
    
    snimiStanje: function() {
        this.tokeni = this.normalizujTokeni(this.tokeni);
        localStorage.setItem('zemljopis_tokeni_stanje', this.tokeni);
        this.azurirajPrikaz();
    },
    
    azurirajPrikaz: function() {
        // Ažuriranje status bara
        const meniTokeni = document.getElementById('meni-tokeni');
        if (meniTokeni) meniTokeni.innerText = `${this.tokeni}/${this.maxTokena}`;
        
        // Ažuriranje brojke na velikom ekranu
        const velikoStanje = document.getElementById('tokeni-stanje-veliko');
        if (velikoStanje) {
            velikoStanje.textContent = this.tokeni;
            const status = velikoStanje.closest?.('[role="status"]');
            if (status) status.setAttribute('aria-label', Termini.broj(this.tokeni, 'token') + ' od ' + this.maxTokena);
            const traka = document.querySelector('#tokeni-screen .tokeni-traka');
            if (traka) {
                if (traka.childElementCount !== this.maxTokena) {
                    traka.replaceChildren(...Array.from({ length: this.maxTokena }, () => document.createElement('span')));
                }
                Array.from(traka.children).forEach((deo, i) => deo.classList.toggle('pun', i < this.tokeni));
            }
        }
        
        // Ažuriranje dugmeta za gledanje reklame
        const btnReklama = document.getElementById('btn-gledaj-reklamu');
        if (btnReklama) {
            btnReklama.classList.remove('is-loading', 'is-maxed');
            if (this.reklamaUToku || this.upisNagrade) {
                btnReklama.disabled = true;
                btnReklama.innerHTML = '<img class="pescani-sat-ikona" src="assets/pescani-sat-clay-3d.png" alt="" decoding="async"> Reklama se prikazuje…';
                btnReklama.classList.add('is-loading');
        } else if (this.nagrade().some(p => p.vrsta === 'token')) {
                btnReklama.disabled = typeof Game === 'undefined' || !Game.socket?.connected;
                btnReklama.textContent = 'Potvrdi dopunu bez nove reklame';
            } else if (this.dopune >= 3) {
            btnReklama.disabled = true;
            btnReklama.textContent = 'Iskorišćene su sve 3 dopune za danas';
        } else if (this.tokeni >= this.maxTokena) {
                btnReklama.disabled = true;
                btnReklama.innerHTML = '<i class="potvrdi-ikona" aria-hidden="true"></i> Imaš sve tokene';
                btnReklama.classList.add('is-maxed');
            } else {
                const razlog = this.preprekaDopune();
                btnReklama.disabled = !!razlog;
                if (razlog) { btnReklama.textContent = razlog; return; }
            btnReklama.innerHTML = '<img class="play-ikona" src="assets/play-clay-3d.png" alt="" decoding="async" fetchpriority="low"> Gledaj reklamu (+1) · ' + (3 - this.dopune) + '/3';
            }
        }
    },
    
    imaTokena: function() {
        return this.tokeni > 0;
    },
    

    get vlasnik() {
        return typeof PodesavanjaManager === 'undefined' ? null : PodesavanjaManager.postavke.playerId;
    },

    // Neuspele izmene ostaju uz vlasnika. Pri ponovnom čitanju spajamo ih sa
    // trajnim redom, čak i ako je skladište privremeno odbijalo čitanje.
    izmeneNagrada: new Map(),
    epoheOglasa: new Map(),

    zaboraviNagrade(id) {
        this.epoheOglasa.set(id, (this.epoheOglasa.get(id) || 0) + 1);
        this.izmeneNagrada.delete(id);
        try { sessionStorage.removeItem('zemljopis_ceka_oglas_' + id); } catch {}
    },

    nagrade(id = this.vlasnik) {
        if (!id) return [];
        const k = 'zemljopis_nagrade_' + id;
        const privremeni = 'zemljopis_ceka_oglas_' + id;
        const validna = p => typeof p?.potvrda?.id === 'string' && p.potvrda.id &&
            (p.vrsta === 'token' || (typeof p.cilj === 'string' && p.cilj &&
                ['dnevni','mec2','mec3','mec5','mec10'].includes(p.vrsta)));
        const red = new Map();
        let mozeUpis = false, popravi = false;
        try {
            const s = localStorage.getItem(k);
            let lista;
            try { lista = s == null ? [] : JSON.parse(s); } catch { lista = null; }
            if (Array.isArray(lista)) for (const p of lista) {
                if (validna(p)) red.set(p.potvrda.id, p);
            }
            popravi = !Array.isArray(lista) || red.size !== lista.length;
            if (popravi) localStorage.setItem(k + '_osteceno', s);
            mozeUpis = true;
        } catch { /* Nema prepisivanja nepročitanog reda. */ }
        let izmene = this.izmeneNagrada.get(id);
        if (!izmene) {
            izmene = new Map();
            try {
                const kopija = JSON.parse(sessionStorage.getItem(privremeni) || '[]');
                for (const [kljuc, p] of kopija) {
                    if (p === null || (validna(p) && p.potvrda.id === kljuc)) izmene.set(kljuc, p);
                }
            } catch {}
        }
        for (const [kljuc, p] of izmene) {
            if (p) red.set(kljuc, p);
            else red.delete(kljuc);
        }
        const lista = [...red.values()];
        if (mozeUpis && (popravi || izmene.size)) {
            try {
                if (lista.length) localStorage.setItem(k, JSON.stringify(lista));
                else localStorage.removeItem(k);
                this.izmeneNagrada.delete(id);
                try { sessionStorage.removeItem(privremeni); } catch {}
                return lista;
            } catch { /* Drugi pokušaj posle oslobađanja prostora. */ }
        }
        if (izmene.size) {
            this.izmeneNagrada.set(id, izmene);
            try { sessionStorage.setItem(privremeni, JSON.stringify([...izmene])); } catch {}
        }
        return lista;
    },

    izmeniNagradu(id, kljuc, zapis) {
        if (!id || !kljuc) return;
        this.nagrade(id);
        const izmene = this.izmeneNagrada.get(id) || new Map();
        izmene.set(kljuc, zapis);
        this.izmeneNagrada.set(id, izmene);
        this.nagrade(id);
    },

    upisiRed(red) {
        const id = this.vlasnik;
        for (const p of this.nagrade()) {
            if (!red.some(x => x.potvrda.id === p.potvrda.id)) this.potvrdiNagradu(p.potvrda);
        }
        for (const p of red) this.izmeniNagradu(id, p.potvrda.id, p);
    },

    potvrdiNagradu(potvrda) {
        this.izmeniNagradu(this.vlasnik, potvrda?.id, null);
        if (!this.reklamaUToku && !this.nagrade().length) this.stanjeOglasa = 'miruje';
    },

    mestaOglasa: Object.freeze({
        token: 'Dopuna tokena', dnevni: 'Dnevna nagrada ×2',
        mec2: 'Koraci ×2', mec3: 'Koraci ×3'
    }),

    adapterZaPrikaz() {
        return this.testReklame === true ? this.testAdapter : this.adapterReklama;
    },

    dostupanOglas(vrsta, tok = null) {
        if (!Object.prototype.hasOwnProperty.call(this.mestaOglasa, vrsta) || !this.reklameDostupne ||
            (this.reklamaUToku && this.aktivanOglas !== tok) || document.hidden || !this.dozvoljenPrikazReklame()) return false;
        if (typeof Game !== 'undefined' && (Game.rundaUToku || Game.socket?.connected === false)) return false;
        if (typeof KvizManager !== 'undefined' && KvizManager.mecUToku) return false;
        if (typeof DnevniIzazovManager !== 'undefined' && DnevniIzazovManager.izazovUToku) return false;
        const a = this.adapterZaPrikaz();
        try {
            if (a) return typeof a.prikaziRewarded === 'function' && (!a.dostupna || a.dostupna(vrsta) === true);
            return this.testReklame === true && !!document.getElementById('ad-preview-overlay');
        } catch { return false; }
    },

    dostupanDnevniBonus(cilj) {
        if (!this.vlasnik || !cilj || !Game.socket?.connected) return false;
        if (typeof SinhronizacijaManager !== 'undefined' && (!SinhronizacijaManager.spreman ||
            SinhronizacijaManager.playerId !== this.vlasnik)) return false;
        return this.nagrade().some(p => p.cilj === cilj && p.vrsta === 'dnevni') || this.dostupanOglas('dnevni');
    },

    dostupanBonus(m, cilj) {
        if (!this.vlasnik || !cilj || !Game.socket?.connected || ![2,3].includes(m)) return false;
        if (typeof SinhronizacijaManager !== 'undefined' && (!SinhronizacijaManager.spreman ||
            SinhronizacijaManager.playerId !== this.vlasnik)) return false;
        const zapis = this.nagrade().find(p => p.cilj === cilj && p.vrsta.startsWith('mec'));
        if (zapis) return (['mec2','mec5'].includes(zapis.vrsta) ? 2 : 3) === m;
        return this.dostupanOglas('mec' + m);
    },

    zakaziOporavak() {
        clearTimeout(this.oporavak);
        if (!this.nagrade().length || this.pokusajiOporavka >= 6) return;
        const sesija = this.sesija, profil = this.vlasnik;
        this.oporavak = setTimeout(() => {
            if (sesija === this.sesija && profil === this.vlasnik) this.oporaviNagrade(true);
        }, 15000);
    },

    oporaviNagrade(automatski = false) {
        if (!this.vlasnik || typeof Game === 'undefined' || !Game.socket?.connected || this.oporavlja) return;
        if (this.upisNagrade) { this.zakaziOporavak(); return; }
        if (typeof SinhronizacijaManager !== 'undefined' && (!SinhronizacijaManager.spreman ||
            SinhronizacijaManager.playerId !== this.vlasnik)) return;
        const red = this.nagrade();
        if (!red.length) return;
        const profil = this.vlasnik, sesija = this.sesija;
        const generacija = typeof SinhronizacijaManager === 'undefined' ? 0 : SinhronizacijaManager.generacijaProfila;
        const aktivan = () => profil === this.vlasnik && sesija === this.sesija &&
            (typeof SinhronizacijaManager === 'undefined' || generacija === SinhronizacijaManager.generacijaProfila);
        this.pokusajiOporavka = automatski ? (this.pokusajiOporavka || 0) + 1 : 0;
        this.oporavlja = true;
        let ostalo = red.length;
        const zavrsi = () => {
            if (!--ostalo) {
                this.oporavlja = false;
                this.zakaziOporavak();
            }
        };
        for (const { vrsta, cilj, potvrda } of red) {
            const token = vrsta === 'token', dnevni = vrsta === 'dnevni';
            if (!token && !dnevni && Game.bonusMeca?.partijaId === cilj && Game.bonusMeca.uToku) {
                zavrsi();
                continue;
            }
            const ime = token ? 'preuzmiTokenNagradu' : dnevni ? 'dnevniIzazovDuplirajNagradu' : 'preuzmiBonusMeca';
            const podaci = token ? { datum: cilj } : dnevni
                ? { datumId: cilj, nagradaDodeljena: true } : { partijaId: cilj, mnozilac: Number(vrsta.slice(3)) };
            Game.socket.timeout(12000).emit(ime, { ...podaci, playerId: profil, potvrda }, (greska, o) => {
                if (!aktivan()) return;
                try {
                    if (greska || !o || (o.playerId && o.playerId !== profil)) return;
                    if (dnevni) {
                        DnevniIzazovManager.obradiDnevniBonus(o, cilj, profil, potvrda);
                        return;
                    }
                    if (!token) {
                        Game.obradiPotvrduBonusa(o, cilj, profil, potvrda);
                        return;
                    }
                    this.obradiDopunu(o, potvrda, false);
                } finally { zavrsi(); }
            });
        }
    },

    dozvoljenPrikazReklame() {
        // Produkcioni adapter mora potvrditi da je završio proveru privatnosti.
        try { return this.testReklame === true || this.adapterReklama?.privatnostSpremna?.() === true; }
        catch { return false; }
    },

    // Adapter za web ili nativni most. Simulacija nikada ne poziva ovaj adapter.
    postaviAdapterReklama(adapter) {
        this.adapterReklama = adapter || null;
        this.osveziOglase();
    },

    osveziOglase() {
        this.azurirajPrikaz();
        if (typeof UIManager !== 'undefined') UIManager.osveziDostupnostBonusa?.();
    },

    odvojiOglas() {
        const tok = this.aktivanOglas;
        if (tok) {
            clearTimeout(tok.rok);
            tok.prekiniSimulaciju?.();
        }
        this.aktivanOglas = null;
        this.reklamaUToku = false;
        this.stanjeOglasa = 'miruje';
        this.testAdapter = null;
        this.testIshod = null;
    },

    prikaziReklamu(tip, opcije = {}) {
        const { vrsta, cilj } = opcije;
        const playerId = this.vlasnik;
        if (tip !== 'rewarded' || !playerId || typeof cilj !== 'string' || !cilj ||
            !Object.prototype.hasOwnProperty.call(this.mestaOglasa, vrsta) || this.reklamaUToku) return false;
        const mec = vrsta.startsWith('mec');
        const ranije = this.nagrade().find(p => p.cilj === cilj &&
            (p.vrsta === vrsta || (mec && p.vrsta.startsWith('mec'))));
        if (ranije) {
            opcije.onUspeh?.({ potvrda: ranije.potvrda, nagradaDodeljena: true, vrsta: ranije.vrsta });
            return true;
        }
        if (!this.dostupanOglas(vrsta)) return false;
        const aktivan = this.cuvarProfila();
        const epoha = this.epoheOglasa.get(playerId) || 0;
        const test = this.testReklame === true;
        const adapter = this.adapterZaPrikaz();
        const tok = this.aktivanOglas = { vrsta, cilj };
        const trenutni = () => this.aktivanOglas === tok && aktivan();
        const oslobodi = stanje => {
            if (this.aktivanOglas !== tok) return false;
            const isti = aktivan();
            clearTimeout(tok.rok);
            this.aktivanOglas = null;
            this.stanjeOglasa = isti ? stanje : 'miruje';
            this.reklamaUToku = false;
            this.azurirajPrikaz();
            return isti;
        };
        const greska = (poruka, stanje = 'greska') => {
            if (oslobodi(stanje)) opcije.onNeuspeh?.(poruka);
        };
        this.stanjeOglasa = 'ucitavanje';
        this.reklamaUToku = true;
        this.azurirajPrikaz();
        tok.rok = setTimeout(() => {
            tok.prekiniSimulaciju?.();
            greska('Isteklo je čekanje. Naknadna potvrda biće obrađena bez nove reklame.', 'istek');
        }, 90000);
        Promise.resolve().then(() => {
            if (!trenutni() || test !== (this.testReklame === true) || adapter !== this.adapterZaPrikaz() ||
                !this.dostupanOglas(vrsta, tok)) throw Error();
            this.stanjeOglasa = 'prikaz';
            if (test && !adapter) return this.prikaziTestReklamu(tok, opcije);
            return adapter.prikaziRewarded({ playerId, vrsta, cilj });
        }).then(rezultat => {
            if (rezultat?.nagradaDodeljena !== true) {
                return greska('Reklama nije završena. Nagrada nije preuzeta.', 'prekid');
            }
            const p = rezultat.potvrda;
            if (typeof p?.id !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(p.id) ||
                (test ? p.test !== true : (p.test === true || typeof p.potpis !== 'string' ||
                    !p.potpis || p.potpis.length > 2048))) {
                return greska('Nedostaje važeća potvrda nagrade.');
            }
            if ((this.epoheOglasa.get(playerId) || 0) !== epoha) { oslobodi('miruje'); return; }
            const potvrda = test ? { id: p.id, test: true } : { id: p.id, potpis: p.potpis };
            // Rezultat može stići posle isteka ili odjave. Nikada ne dira tuđi ekran.
            this.izmeniNagradu(playerId, potvrda.id, { vrsta, cilj, potvrda });
            if (this.vlasnik === playerId) {
                this.pokusajiOporavka = 0;
                this.zakaziOporavak();
            }
            if (oslobodi('potvrda')) {
                opcije.onUspeh?.({ nagradaDodeljena: true, potvrda, vrsta });
            } else if (this.vlasnik === playerId && !this.reklamaUToku) {
                this.osveziOglase();
                this.oporaviNagrade();
            }
        }).catch(() => greska('Reklama trenutno nije dostupna.'));
        return true;
    },

    prikaziTestReklamu(tok, opcije) {
        if (this.testReklame !== true || this.aktivanOglas !== tok) throw Error();
        const ishod = this.testIshod || 'uspeh';
        this.testIshod = null;
        if (ishod === 'nedostupna' || ishod === 'greska') throw Error();
        return new Promise((resolve, reject) => {
            const el = id => document.getElementById('ad-preview-' + id);
            const overlay = el('overlay'), traka = el('progress-fill'), vreme = el('time');
            const trajanje = tok.vrsta === 'mec2' ? 3 : 5;
            el('title').textContent = opcije.naslov || this.mestaOglasa[tok.vrsta];
            el('description').textContent = opcije.opis || 'Odgledaj reklamu do kraja za bonus ' +
                (tok.vrsta === 'mec2' ? '×2.' : '×3.');
            let preostalo = trajanje;
            vreme.textContent = preostalo + ' s';
            traka.style.transition = 'none';
            traka.style.transform = 'scaleX(0)';
            overlay.classList.remove('closing');
            overlay.setAttribute('aria-hidden', 'false');
            void overlay.offsetWidth;
            overlay.classList.add('active');
            requestAnimationFrame(() => {
                if (tok !== this.aktivanOglas) return;
                traka.style.transition = 'transform ' + trajanje + 's linear';
                traka.style.transform = 'scaleX(1)';
            });
            const interval = setInterval(() => {
                vreme.textContent = --preostalo > 0 ? preostalo + ' s' : 'ZAVRŠENO';
            }, 1000);
            const zatvori = () => {
                clearInterval(interval);
                overlay.classList.remove('active', 'closing');
                overlay.setAttribute('aria-hidden', 'true');
            };
            const kraj = setTimeout(() => {
                zatvori();
                if (ishod === 'prekid' || document.hidden) return resolve({ nagradaDodeljena: false });
                try {
                    resolve({ nagradaDodeljena: true, potvrda: { id: crypto.randomUUID(), test: true } });
                } catch (e) { reject(e); }
            }, ishod === 'istek' ? 95000 : trajanje * 1000);
            tok.prekiniSimulaciju = () => { clearTimeout(kraj); zatvori(); reject(Error()); };
        });
    },

    ponudiDopunu: function(poruka, nastavi, odustani, provereno = false, poziv = null) {
        if (!provereno) {
            if (this.proveraDopune) return;
            this.proveraDopune = true;
            return this.osveziTokene(ok => {
                this.proveraDopune = false;
                if (poziv && !poziv.vazi()) return;
                if (!ok) return UIManager.prikaziObavestenje('Tokeni', 'Proveri vezu i pokušaj ponovo.', odustani);
                if (this.imaTokena()) return nastavi();
                this.ponudiDopunu(poruka, nastavi, odustani, true, poziv);
            });
        }
        UIManager.zatvoriObavestenje();
        UIManager.prikaziPotvrdu('Nemaš dovoljno tokena', poruka, () => {
            if (typeof hidePlayerSelect === 'function') hidePlayerSelect();
            if (poziv && !poziv.vazi()) return;
            this.otvoriEkran({ nastavi, odustani, pozivId: poziv?.pozivId });
        }, 'Dopuni tokene', 'Odustani', {
            ikona: 'assets/status-tokeni-clay-3d-v2.png', odustani
        });
    },

    otkaziNastavak: function() {
        const akcija = this.nakonDopune;
        this.nakonDopune = null;
        akcija?.odustani?.();
    },

    otvoriEkran: function(akcija = null) {
        if (this.otvaranjeUToku) return;

        this.otvaranjeUToku = true;
        this.nakonDopune = akcija;
        this.osveziTokene();
        if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();
        this.azurirajPrikaz();

        this.prikaziIntro(() => {
            UIManager.prikaziEkran('tokeni-screen');
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('tokeni-intro-overlay');
        window.Animacije.soba(this, overlay, '--tokeni-intro-ms', callback, { brzo: true });
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('tokeni-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('tokeni-entering');
        void ekran.offsetWidth;
        ekran.classList.add('tokeni-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('tokeni-entering'), 720);
    },
    
    preprekaDopune() {
        if (!this.vlasnik || typeof Game === 'undefined' || !Game.socket?.connected) return 'Potrebna je veza sa serverom';
        if (typeof SinhronizacijaManager !== 'undefined' && (!SinhronizacijaManager.spreman ||
            SinhronizacijaManager.playerId !== this.vlasnik)) return 'Sačekaj povezivanje profila';
        if (this.tokeni >= 5) return 'Imaš sve tokene';
        if (this.dopune >= 3) return 'Iskorišćene su sve dopune';
        return this.dostupanOglas('token') ? '' : 'Reklame trenutno nisu dostupne';
    },

    obradiDopunu(o, potvrda, rucno) {
        const poruka = (naslov, opis) => UIManager.prikaziObavestenje(naslov, opis, null, 'U redu');
        if (o?.playerId !== this.vlasnik) return;
        const trajno = ['LIMIT_DOPUNE','DOPUNA_ISTEKLA','NEPOTVRDJENA_REKLAMA'].includes(o.kod);
        const stanje = Number.isInteger(o.tokeni) && o.datum && Number.isInteger(o.revizija);
        if (stanje) this.postaviServerskoStanje(o.tokeni, o.datum, o.revizija, o.dopune);
        if (!(o.uspeh && stanje) && !trajno) {
            if (rucno) poruka('Nagrada čeka potvrdu', 'Upis će se ponoviti bez nove reklame.');
            return;
        }
        const prvi = this.nagrade().some(p => p.vrsta === 'token' && p.potvrda.id === potvrda.id);
        this.potvrdiNagradu(potvrda);
        this.azurirajPrikaz();
        if (prvi && o.uspeh && !o.duplikat) globalThis.window?.Haptika?.igra('nagrada', ['token', potvrda.id]);
        const akcija = this.nakonDopune;
        if (akcija && akcija.potvrdaId === potvrda.id && this.imaTokena() && !document.hidden && stanje) {
            this.nakonDopune = null;
            UIManager.zatvoriObavestenje?.();
            return akcija.nastavi();
        }
        if (!rucno || !prvi) return;
        if (o.uspeh) UIManager.prikaziObavestenje('Dopuna potvrđena', 'Stanje tokena je ažurirano.', null, 'U redu', o.duplikat ? '' : 'token');
        else poruka('Dopuna nije dostupna', o.kod === 'DOPUNA_ISTEKLA' ? 'Počeo je novi dan. Stara dopuna nije uračunata.' :
            o.kod === 'LIMIT_DOPUNE' ? 'Imaš sve tokene ili su iskorišćene tri dopune.' : 'Potvrda reklame nije prihvaćena.');
    },

    pogledajReklamu() {
        if (this.reklamaUToku || this.upisNagrade || this.proveraReklame) return;
        const aktivan = this.cuvarProfila(), akcija = this.nakonDopune;
        const posalji = (potvrda, datum) => {
            if (!aktivan()) return;
            if (akcija && akcija === this.nakonDopune) akcija.potvrdaId = potvrda.id;
            if (!Game.socket?.connected) return UIManager.prikaziObavestenje('Nagrada čeka potvrdu', 'Upis će se ponoviti po povratku veze.');
            this.upisNagrade = true;
            this.azurirajPrikaz();
            Game.socket.timeout(12000).emit('preuzmiTokenNagradu', { playerId: this.vlasnik, potvrda, datum }, (greska, o) => {
                if (!aktivan()) return;
                this.upisNagrade = false;
                this.azurirajPrikaz();
                if (greska || !o) return UIManager.prikaziObavestenje('Nagrada čeka potvrdu', 'Upis će se ponoviti bez nove reklame.');
                this.obradiDopunu(o, potvrda, true);
            });
        };
        const zapis = this.nagrade().find(p => p.vrsta === 'token');
        if (zapis) return posalji(zapis.potvrda, zapis.cilj);
        this.proveraReklame = true;
        this.osveziTokene(ok => {
            this.proveraReklame = false;
            if (!aktivan() || akcija !== this.nakonDopune) return;
            if (ok && akcija && this.imaTokena()) {
                this.nakonDopune = null;
                return akcija.nastavi();
            }
            const razlog = ok ? this.preprekaDopune() : 'Proveri vezu sa serverom.';
            if (razlog) return UIManager.prikaziObavestenje('Dopuna nije dostupna', razlog);
            const datum = this.datum;
            const pokrenuta = this.prikaziReklamu('rewarded', {
                vrsta: 'token', cilj: datum, naslov: 'REKLAMA ZA TOKEN',
                opis: 'Odgledaj reklamu do kraja da dobiješ 1 token za igru.',
                onUspeh: ({ potvrda }) => posalji(potvrda, datum),
                onNeuspeh: poruka => {
                    if (aktivan()) UIManager.prikaziObavestenje('Reklama nije završena', poruka || 'Pokušaj ponovo kasnije.');
                }
            });
            if (!pokrenuta && aktivan()) UIManager.prikaziObavestenje('Dopuna nije dostupna', 'Pokušaj ponovo kasnije.');
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    TokeniManager.init();
});
