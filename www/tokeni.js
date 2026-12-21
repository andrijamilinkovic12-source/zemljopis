// tokeni.js - Menadžer za tokene i AdMob reklame

const TokeniManager = {
    tokeni: 3,
    maxTokena: 3,
    reklamaUToku: false,
    adapterReklama: null,
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,
    
    init: function() {
        this.ucitajLokalniPrikaz();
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

    postaviServerskoStanje: function(vrednost, datum = null, revizija = 0) {
        if (this.datum && datum && datum < this.datum) return;
        if ((!datum || datum === this.datum) && revizija < (this.revizija || 0)) return;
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
                btnReklama.innerHTML = '<img class="pescani-sat-ikona" src="assets/pescani-sat-clay-3d.png" alt="" decoding="async"> Reklama se prikazuje...';
                btnReklama.classList.add('is-loading');
            } else if (this.tokeni >= this.maxTokena) {
                btnReklama.disabled = true;
                btnReklama.innerHTML = '<i class="potvrdi-ikona" aria-hidden="true"></i> Imaš sve tokene';
                btnReklama.classList.add('is-maxed');
            } else {
                btnReklama.disabled = false;
                btnReklama.innerHTML = '<img class="play-ikona" src="assets/play-clay-3d.png" alt="" decoding="async" fetchpriority="low"> Gledaj reklamu (+1)';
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
        return JSON.parse(localStorage.getItem('zemljopis_nagrade_' + this.vlasnik) || '[]');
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
        if (!this.nagrade().length) return;
        const sesija = this.sesija;
        this.oporavak = setTimeout(() => {
            if (sesija === this.sesija) this.oporaviNagrade();
        }, 15000);
    },

    oporaviNagrade() {
        if (!this.vlasnik || !Game.socket?.connected || this.oporavlja) return;
        const red = this.nagrade();
        if (!red.length) return;
        this.oporavlja = true;
        let ostalo = red.length;
        for (const { vrsta, cilj, potvrda } of red) {
            const token = vrsta === 'token', dnevni = vrsta === 'dnevni';
            const ime = token ? 'preuzmiTokenNagradu' : dnevni ? 'dnevniIzazovDuplirajNagradu' : 'preuzmiBonusMeca';
            const podaci = token ? { playerId: this.vlasnik } : dnevni
                ? { datumId: cilj, nagradaDodeljena: true } : { partijaId: cilj, mnozilac: Number(vrsta.slice(3)) };
            Game.socket.timeout(12000).emit(ime, { ...podaci, potvrda }, (greska, o) => {
                if (!greska && o?.uspeh) {
                    this.potvrdiNagradu(potvrda);
                    if (token) this.postaviServerskoStanje(o.tokeni, o.datum, o.revizija);
                    else if (dnevni) {
                        DnevniIzazovManager.azurirajLokalneNagrade(o);
                        if (DnevniIzazovManager.dnevniPodaci?.datumId === cilj && o.rezultat) {
                            DnevniIzazovManager.poslednjiRezultat = o.rezultat;
                            DnevniIzazovManager.cekaUpisBonusa = null;
                        }
                    } else KvartalniNivoManager.primiMojePodatke(o.statistika);
                }
                if (!--ostalo) {
                    this.oporavlja = false;
                    this.zakaziOporavak();
                }
            });
        }
    },

    postaviAdapterReklama: function(adapter) {
        this.adapterReklama = adapter || null;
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

            Promise.resolve().then(() => sesija === this.sesija && this.adapterReklama[metoda]({ playerId, vrsta, cilj }))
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

        naslov.textContent = opcije.naslov || (tip === 'rewarded' ? 'NAGRAĐENA REKLAMA' : 'INTERSTICIJALNA REKLAMA');
        opis.textContent = opcije.opis || (tip === 'rewarded'
            ? 'Odgledaj reklamu do kraja da preuzmeš 10x nagradu.'
            : 'Po završetku reklame preuzimaš 5x nagradu.');
        vreme.textContent = `${preostalo}s`;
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
            vreme.textContent = preostalo > 0 ? `${preostalo}s` : 'ZAVRŠENO';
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
    
    ponudiDopunu: function(poruka, nastavi, odustani) {
        UIManager.zatvoriObavestenje();
        UIManager.prikaziPotvrdu('Nemaš dovoljno tokena', poruka, () => {
            if (typeof hidePlayerSelect === 'function') hidePlayerSelect();
            this.otvoriEkran({ nastavi, odustani });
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
        if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();
        this.ucitajLokalniPrikaz();
        this.azurirajPrikaz();

        this.prikaziIntro(() => {
            UIManager.prikaziEkran('tokeni-screen');
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('tokeni-intro-overlay');
        const trajanje = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 1
            : this.introTrajanjeMs;

        if (!overlay) {
            callback();
            return;
        }

        clearTimeout(this.introTajmer);
        overlay.style.setProperty('--tokeni-intro-ms', `${trajanje}ms`);
        overlay.classList.remove('closing');
        overlay.setAttribute('aria-hidden', 'false');
        void overlay.offsetWidth;
        overlay.classList.add('active');

        this.introTajmer = setTimeout(() => {
            // Pripremi ciljnu sobu ispod završnog fade-a, bez bljeska menija.
            callback();
            requestAnimationFrame(() => overlay.classList.add('closing'));

            setTimeout(() => {
                overlay.classList.remove('active', 'closing');
                overlay.setAttribute('aria-hidden', 'true');
            }, trajanje === 1 ? 1 : 420);
        }, trajanje === 1 ? 1 : trajanje - 420);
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
    
    pogledajReklamu: function() {
        if (this.reklamaUToku || this.upisNagrade || this.tokeni >= this.maxTokena) {
            this.azurirajPrikaz();
            return;
        }

        const akcija = this.nakonDopune;
        const preReklame = this.tokeni;
        this.prikaziReklamu('rewarded', {
            vrsta: 'token',
            naslov: 'TOKEN REKLAMA',
            opis: 'Odgledaj reklamu do kraja da dobiješ +1 token za igru.',
            onUspeh: ({ potvrda }) => {
                if (typeof Game === 'undefined' || !Game.socket || !Game.socket.connected) {
                    UIManager.prikaziObavestenje("Nagrada čeka potvrdu", "Upis će se ponoviti po povratku veze.", null, "U redu");
                    return;
                }
                this.upisNagrade = true;
                this.azurirajPrikaz();
                Game.socket.timeout(12000).emit('preuzmiTokenNagradu', { playerId: this.vlasnik, potvrda }, (greska, odgovor) => {
                    this.upisNagrade = false;
                    this.azurirajPrikaz();
                    if (greska || !odgovor || !odgovor.uspeh) {
                        UIManager.prikaziObavestenje("Nagrada čeka potvrdu", "Upis će se automatski ponoviti.", null, "U redu");
                        return;
                    }
                    this.potvrdiNagradu(potvrda);
                    this.postaviServerskoStanje(odgovor.tokeni, odgovor.datum, odgovor.revizija);
                    if (akcija && this.nakonDopune !== akcija) return;
                    if (akcija && this.imaTokena()) {
                        this.nakonDopune = null;
                        akcija.nastavi();
                        return;
                    }
                    if (this.tokeni <= preReklame) {
                        UIManager.prikaziObavestenje("Stanje tokena", "Broj tokena je ostao isti.", null, "Zatvori");
                        return;
                    }
                    UIManager.prikaziObavestenje(
                        "Čestitamo!",
                        "Uspešno si odgledao reklamu i dobio <b style='color:#38ef7d; font-size:1.2rem;'>+1 token</b>!",
                        null,
                        "Zatvori", "token"
                    );
                });
            },
            onNeuspeh: poruka => {
                UIManager.prikaziObavestenje(
                    "Reklama nije završena",
                    poruka || "Pokušaj ponovo malo kasnije.",
                    null,
                    "U redu"
                );
            }
        });
    }
};

document.addEventListener('DOMContentLoaded', () => {
    TokeniManager.init();
});
