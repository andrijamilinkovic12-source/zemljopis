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
    adapterReklama: null,
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,
    
    init: function() {
        this.ucitajLokalniPrikaz();
        document.addEventListener?.('visibilitychange', () => {
            if (!document.hidden) this.osveziTokene();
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

    nagrade() {
        if (!this.vlasnik) return [];
        const k = 'zemljopis_nagrade_' + this.vlasnik;
        try {
            const s = localStorage.getItem(k);
            if (!s) return [];
            let lista;
            try { lista = JSON.parse(s); } catch { lista = null; }
            const red = Array.isArray(lista) ? lista.filter(p =>
                typeof p?.potvrda?.id === 'string' && p.potvrda.id &&
                (p.vrsta === 'token' || (typeof p.cilj === 'string' && p.cilj &&
                    ['dnevni','mec2','mec3','mec5','mec10'].includes(p.vrsta)))) : [];
            if (!Array.isArray(lista) || red.length !== lista.length) {
                localStorage.setItem(k + '_osteceno', s);
                this.upisiRed(red);
            }
            return red;
        } catch { return []; }
    },

    dostupanDnevniBonus(cilj) {
        if (!this.vlasnik || !cilj || !Game.socket?.connected) return false;
        if (typeof SinhronizacijaManager !== 'undefined' && (!SinhronizacijaManager.spreman ||
            SinhronizacijaManager.playerId !== this.vlasnik)) return false;
        if (this.nagrade().some(p => p.cilj === cilj && p.vrsta === 'dnevni')) return true;
        if (!this.reklameDostupne || this.reklamaUToku || !this.dozvoljenPrikazReklame()) return false;
        if (typeof this.adapterReklama?.prikaziRewarded === 'function') {
            try {
                return !this.adapterReklama.dostupna || this.adapterReklama.dostupna('dnevni') === true;
            } catch { return false; }
        }
        return !!this.testReklame && !!document.getElementById('ad-preview-overlay');
    },

    dostupanBonus(m, cilj) {
        if (!this.vlasnik || !cilj || !Game.socket?.connected || ![2,3].includes(m)) return false;
        if (typeof SinhronizacijaManager !== 'undefined' && (!SinhronizacijaManager.spreman ||
            SinhronizacijaManager.playerId !== this.vlasnik)) return false;
        const zapis = this.nagrade().find(p => p.cilj === cilj && p.vrsta.startsWith('mec'));
        if (zapis) return (['mec2','mec5'].includes(zapis.vrsta) ? 2 : 3) === m;
        if (!this.reklameDostupne || this.reklamaUToku || !this.dozvoljenPrikazReklame()) return false;
        const metoda = m === 2 ? 'prikaziInterstitial' : 'prikaziRewarded';
        if (typeof this.adapterReklama?.[metoda] === 'function') {
            try {
                return !this.adapterReklama.dostupna || this.adapterReklama.dostupna('mec' + m) === true;
            } catch { return false; }
        }
        return !!this.testReklame && !!document.getElementById('ad-preview-overlay');
    },

    upisiRed(red) {
        const k = 'zemljopis_nagrade_' + this.vlasnik;
        if (red.length) localStorage.setItem(k, JSON.stringify(red));
        else localStorage.removeItem(k);
    },

    potvrdiNagradu(potvrda) {
        if (potvrda?.id && this.vlasnik)
            this.upisiRed(this.nagrade().filter(p => p.potvrda.id !== potvrda.id));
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
        if (!this.vlasnik || !Game.socket?.connected || this.oporavlja) return;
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

    postaviAdapterReklama: function(adapter) {
        this.adapterReklama = adapter || null;
        this.azurirajPrikaz();
        if (typeof UIManager !== 'undefined') UIManager.osveziDostupnostBonusa?.();
    },

    prikaziReklamu: function(tip, opcije = {}) {
        if (this.reklamaUToku) return false;

        const sesija = this.sesija;
        const { vrsta, cilj = '' } = opcije;
        const playerId = this.vlasnik;
        if (vrsta) {
            const ranije = this.nagrade().find(p => p.cilj === cilj && (p.vrsta === vrsta ||
                (vrsta.startsWith('mec') && p.vrsta.startsWith('mec'))));
            if (ranije) {
                opcije.onUspeh({ potvrda: ranije.potvrda, nagradaDodeljena: true, vrsta: ranije.vrsta });
                return true;
            }
            if (!playerId || !this.reklameDostupne) {
                opcije.onNeuspeh?.('Potvrđena reklama trenutno nije dostupna.');
                return false;
            }
            const uspeh = opcije.onUspeh;
            opcije = { ...opcije, zahtevaPotvrdu: true, onUspeh: rezultat => {
                if (this.sesija !== sesija || playerId !== this.vlasnik) return;
                const potvrda = rezultat?.potvrda;
                if (!potvrda?.id || (!potvrda.potpis && !(this.testReklame && potvrda.test))) {
                    opcije.onNeuspeh?.('Nedostaje potvrda nagrade.');
                    return;
                }
                this.upisiRed([...this.nagrade(), { vrsta, cilj, potvrda }]);
                this.pokusajiOporavka = 0;
                this.zakaziOporavak();
                uspeh(rezultat);
            }};
        }
        const dozvoljeniTipovi = ['interstitial', 'rewarded'];
        if (!dozvoljeniTipovi.includes(tip)) return false;

        const metoda = tip === 'rewarded' ? 'prikaziRewarded' : 'prikaziInterstitial';
        if (this.adapterReklama && typeof this.adapterReklama[metoda] === 'function') {
            this.reklamaUToku = true;
            this.azurirajPrikaz();

            Promise.resolve().then(() => {
                if (sesija !== this.sesija || !this.dozvoljenPrikazReklame()) throw Error();
                return this.adapterReklama[metoda]({ playerId, vrsta, cilj });
            })
                .then(rezultat => {
                    if (sesija !== this.sesija) return;
                    this.reklamaUToku = false;
                    this.azurirajPrikaz();

                    if (opcije.zahtevaPotvrdu && (tip === 'rewarded'
                        ? rezultat?.nagradaDodeljena !== true
                        : rezultat !== true && rezultat?.uspeh !== true)) {
                        opcije.onNeuspeh?.('Završetak reklame nije potvrđen.');
                        return;
                    }
                    if (tip === 'rewarded' && rezultat && rezultat.nagradaDodeljena === false) {
                        if (typeof opcije.onNeuspeh === 'function') opcije.onNeuspeh('Reklama nije odgledana do kraja.');
                        return;
                    }

                    if (typeof opcije.onUspeh === 'function') opcije.onUspeh(rezultat);
                })
                .catch(() => {
                    if (sesija !== this.sesija) return;
                    this.reklamaUToku = false;
                    this.azurirajPrikaz();
                    if (typeof opcije.onNeuspeh === 'function') opcije.onNeuspeh('Reklama trenutno nije dostupna.');
                });

            return true;
        }

        if (!this.testReklame) {
            opcije.onNeuspeh?.('Nagrađena reklama trenutno nije dostupna.');
            return false;
        }
        return this.prikaziTestReklamu(tip, opcije);
    },

    prikaziTestReklamu: function(tip, opcije = {}) {
        if (!this.testReklame) return false;
        const overlay = document.getElementById('ad-preview-overlay');
        const naslov = document.getElementById('ad-preview-title');
        const opis = document.getElementById('ad-preview-description');
        const vreme = document.getElementById('ad-preview-time');
        const traka = document.getElementById('ad-preview-progress-fill');

        if (!overlay || !naslov || !opis || !vreme || !traka) {
            if (typeof opcije.onNeuspeh === 'function') opcije.onNeuspeh('Prikaz reklame nije spreman.');
            return false;
        }

        const trajanje = tip === 'rewarded' ? 5 : 3;
        let preostalo = trajanje;
        const sesija = this.sesija;

        this.reklamaUToku = true;
        this.azurirajPrikaz();

        naslov.textContent = opcije.naslov || (tip === 'rewarded' ? 'REKLAMA ZA NAGRADU' : 'REKLAMA IZMEĐU PARTIJA');
        opis.textContent = opcije.opis || (tip === 'rewarded'
            ? 'Odgledaj reklamu do kraja za trostruki broj koraka (×3).'
            : 'Po završetku reklame dobijaš dvostruki broj koraka (×2).');
        vreme.textContent = `${preostalo} s`;
        traka.style.transition = 'none';
        traka.style.transform = 'scaleX(0)';

        overlay.classList.remove('closing');
        overlay.setAttribute('aria-hidden', 'false');
        void overlay.offsetWidth;
        overlay.classList.add('active');

        requestAnimationFrame(() => {
            traka.style.transition = `transform ${trajanje}s linear`;
            traka.style.transform = 'scaleX(1)';
        });

        const interval = setInterval(() => {
            if (sesija !== this.sesija) return clearInterval(interval);
            preostalo--;
            vreme.textContent = preostalo > 0 ? `${preostalo} s` : 'ZAVRŠENO';
        }, 1000);

        setTimeout(() => {
            clearInterval(interval);
            if (sesija !== this.sesija) return;
            overlay.classList.add('closing');

            setTimeout(() => {
                if (sesija !== this.sesija) return;
                overlay.classList.remove('active', 'closing');
                overlay.setAttribute('aria-hidden', 'true');
                this.reklamaUToku = false;
                this.azurirajPrikaz();
                opcije.onUspeh?.({ nagradaDodeljena: true, potvrda: { id: crypto.randomUUID(), test: true } });
            }, 360);
        }, trajanje * 1000);

        return true;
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
        if (!this.reklameDostupne || !this.dozvoljenPrikazReklame()) return 'Reklame trenutno nisu dostupne';
        try {
            if (typeof this.adapterReklama?.prikaziRewarded === 'function') {
                if (!this.adapterReklama.dostupna || this.adapterReklama.dostupna('token') === true) return '';
            } else if (this.testReklame && document.getElementById('ad-preview-overlay')) return '';
        } catch { /* Adapter još nije spreman. */ }
        return 'Reklama trenutno nije spremna';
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
            this.prikaziReklamu('rewarded', {
                vrsta: 'token', cilj: datum, naslov: 'REKLAMA ZA TOKEN',
                opis: 'Odgledaj reklamu do kraja da dobiješ 1 token za igru.',
                onUspeh: ({ potvrda }) => posalji(potvrda, datum),
                onNeuspeh: poruka => {
                    if (aktivan()) UIManager.prikaziObavestenje('Reklama nije završena', poruka || 'Pokušaj ponovo kasnije.');
                }
            });
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    TokeniManager.init();
});
