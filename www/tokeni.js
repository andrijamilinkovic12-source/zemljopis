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

    postaviServerskoStanje: function(vrednost, datum = null) {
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
    

    postaviAdapterReklama: function(adapter) {
        this.adapterReklama = adapter || null;
    },

    prikaziReklamu: function(tip, opcije = {}) {
        if (this.reklamaUToku) return false;

        const dozvoljeniTipovi = ['interstitial', 'rewarded'];
        if (!dozvoljeniTipovi.includes(tip)) return false;

        const metoda = tip === 'rewarded' ? 'prikaziRewarded' : 'prikaziInterstitial';
        if (this.adapterReklama && typeof this.adapterReklama[metoda] === 'function') {
            this.reklamaUToku = true;
            this.azurirajPrikaz();

            Promise.resolve(this.adapterReklama[metoda]())
                .then(rezultat => {
                    this.reklamaUToku = false;
                    this.azurirajPrikaz();

                    if (tip === 'rewarded' && rezultat && rezultat.nagradaDodeljena === false) {
                        if (typeof opcije.onNeuspeh === 'function') opcije.onNeuspeh('Reklama nije odgledana do kraja.');
                        return;
                    }

                    if (typeof opcije.onUspeh === 'function') opcije.onUspeh();
                })
                .catch(() => {
                    this.reklamaUToku = false;
                    this.azurirajPrikaz();
                    if (typeof opcije.onNeuspeh === 'function') opcije.onNeuspeh('Reklama trenutno nije dostupna.');
                });

            return true;
        }

        return this.prikaziTestReklamu(tip, opcije);
    },

    prikaziTestReklamu: function(tip, opcije = {}) {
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
            preostalo--;
            vreme.textContent = preostalo > 0 ? `${preostalo}s` : 'ZAVRŠENO';
        }, 1000);

        setTimeout(() => {
            clearInterval(interval);
            overlay.classList.add('closing');

            setTimeout(() => {
                overlay.classList.remove('active', 'closing');
                overlay.setAttribute('aria-hidden', 'true');
                this.reklamaUToku = false;
                this.azurirajPrikaz();
                if (typeof opcije.onUspeh === 'function') opcije.onUspeh();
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
            naslov: 'TOKEN REKLAMA',
            opis: 'Odgledaj reklamu do kraja da dobiješ +1 token za igru.',
            onUspeh: () => {
                if (typeof Game === 'undefined' || !Game.socket || !Game.socket.connected) {
                    UIManager.prikaziObavestenje("Nagrada nije sačuvana", "Poveži se sa serverom pa pokušaj ponovo.", null, "U redu");
                    return;
                }
                this.upisNagrade = true;
                this.azurirajPrikaz();
                Game.socket.timeout(12000).emit('preuzmiTokenNagradu', (greska, odgovor) => {
                    this.upisNagrade = false;
                    this.azurirajPrikaz();
                    if (greska || !odgovor || !odgovor.uspeh) {
                        UIManager.prikaziObavestenje("Nagrada nije sačuvana", "Token trenutno nije moguće dodati. Pokušaj ponovo kasnije.", null, "U redu");
                        return;
                    }
                    this.postaviServerskoStanje(odgovor.tokeni, odgovor.datum);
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
