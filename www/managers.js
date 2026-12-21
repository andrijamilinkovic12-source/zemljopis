// managers.js - Zadužen za kontrolu DOM-a (HTML elemenata i CSS klasa)

const UIManager = {
    odgovorZaPrikaz(kategorija, tacno, unos, slovo) {
        if (!tacno || kategorija !== 'grad') return unos;
        return BazaPodataka.nazivGradaZaPrikaz(unos, slovo);
    },

    oznakaGradaHtml(kategorija, tacno, odgovor, slovo) {
        if (!tacno || kategorija !== 'grad') return '';
        const oznaka = BazaPodataka.oznakaDrzaveGrada(odgovor, slovo);
        return oznaka ? ` <small class="grad-oznaka" data-zadrzi-izvorno-pismo="true">(${oznaka})</small>` : '';
    },

    prikaziEkran: function(ekranId, preskociProveruProfila = false) {
        if (ekranId === 'main-menu' && typeof Game !== 'undefined' && Game.preuzmiOdlozenMec?.()) return;
        const ekran = document.getElementById(ekranId);
        if (!ekran) return;
        const dozvoljeniBezProfila = ['splash-screen', 'profil-setup-screen'];
        if (
            !preskociProveruProfila
            && !dozvoljeniBezProfila.includes(ekranId)
            && typeof PodesavanjaManager !== 'undefined'
            && !PodesavanjaManager.profilKompletan()
        ) {
            PodesavanjaManager.prikaziObavezniProfil();
            return;
        }

        if (ekranId !== 'tokeni-screen' && typeof TokeniManager !== 'undefined') {
            TokeniManager.otkaziNastavak();
        }
        if (ekranId !== 'kvartalni-nivo-screen' && typeof KvartalniNivoManager !== 'undefined'
            && KvartalniNivoManager.mapLibreInstanca) {
            KvartalniNivoManager.mapLibreInstanca.remove();
            KvartalniNivoManager.mapLibreInstanca = null;
        }
        document.querySelectorAll('.screen.active').forEach(el => {
            if (el === ekran) return;
            if (el.contains(document.activeElement)) document.activeElement.blur();
            el.classList.remove('active');
        });
        if (ekranId === 'main-menu') this.zaustaviProslavu();
        ekran.classList.add('active');

        if (typeof AssetPreloader !== 'undefined') {
            AssetPreloader.pripremiEkran(ekranId);
        }

        // Statusne ikonice ostaju mirne; njihove vrednosti izlaze tek kada je meni vidljiv.
        if (ekranId === 'main-menu') {
            if (typeof Game !== 'undefined' && Game.profilPrijavljen && !Game.soloProveren &&
                !Game.onlineMec && !(typeof KvizManager !== 'undefined' && KvizManager.mecUToku)) {
                Game.soloProveren = true;
                Game.ponudiSolo?.();
            }
            requestAnimationFrame(() => {
                if (typeof StatusBarMotion !== 'undefined') {
                    StatusBarMotion.pokreniUlazak();
                }
            });
        }
        
        // Uvek sakrij tastaturu kada se menja ekran da ne bi blokirala UI
        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        // Polja ostaju u DOM-u između rundi i pamte skrol poslednjeg unosa.
        if (ekranId === 'game-board') {
            ekran.querySelector('.inputs-container').scrollTop = 0;
        }

        // --- OSIGURAČ: Resetuje zaglavljeni glavni skrol ekrana ---
        window.scrollTo(0, 0);
        document.body.scrollTop = 0;
        document.documentElement.scrollTop = 0;
    },

    podesiTranzicijuVrata: function(mod = 'solo', tipOnlineModa = '') {
        const overlay = document.getElementById('door-transition');
        if (!overlay) return;

        const prikazModa = mod === 'solo'
            ? 'solo'
            : (tipOnlineModa === 'prijatelji' ? 'prijatelji' : 'multi');
        const podaciModa = {
            solo: {
                ikona: 'assets/sobe-mat/solo.png',
                naziv: 'SOLO IGRA'
            },
            multi: {
                ikona: 'assets/sobe-mat/multi.png',
                naziv: 'MULTIPLAYER'
            },
            prijatelji: {
                ikona: 'assets/sobe-mat/poziv.png',
                naziv: 'SA PRIJATELJIMA'
            }
        }[prikazModa];

        overlay.dataset.mode = prikazModa;
        overlay.querySelector('.door-mode-icon').src = podaciModa.ikona;

        const formatiraj = tekst => (
            typeof PodesavanjaManager !== 'undefined' && typeof PodesavanjaManager.formatirajTekst === 'function'
                ? PodesavanjaManager.formatirajTekst(tekst)
                : tekst
        );
        const pismo = typeof PodesavanjaManager !== 'undefined' && PodesavanjaManager.postavke?.pismo === 'cirilica'
            ? 'cirilica'
            : 'latinica';

        overlay.querySelectorAll('[data-door-hide-cirilica]').forEach(slovo => {
            slovo.hidden = pismo === 'cirilica';
        });

        overlay.querySelector('.door-text').textContent = formatiraj(podaciModa.naziv);
    },

    resetujSesiju() {
        this.sesija = {};
        this.zaustaviProslavu();
        const vrata = document.getElementById('door-transition');
        if (vrata) {
            vrata.dataset.tranzicijaUToku = 'false';
            vrata.classList.remove('active','closing','holding','opening');
            vrata.setAttribute('aria-hidden','true');
        }
        for (const id of ['modal-btn', 'btn-confirm-no', 'btn-confirm-yes']) {
            const dugme = document.getElementById(id);
            if (dugme) dugme.replaceWith(dugme.cloneNode(true));
        }
    },

    pokreniTranzicijuVrata: function(callbackNaZatvaranju, callbackPoOtvaranju, opcije = {}) {
        const sesija = this.sesija;
        const overlay = document.getElementById('door-transition');
        const levaVrata = overlay ? overlay.querySelector('.door-left') : null;

        if (!overlay || !levaVrata) {
            if (typeof callbackNaZatvaranju === 'function') callbackNaZatvaranju();
            if (typeof callbackPoOtvaranju === 'function') callbackPoOtvaranju();
            return;
        }

        if (overlay.dataset.tranzicijaUToku === 'true') return;

        this.podesiTranzicijuVrata(opcije.mod || 'solo', opcije.tipOnlineModa || '');
        const smanjeniPokret = window.matchMedia
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const izlaz = smanjeniPokret ? 100 : 400;
        const klizanje = smanjeniPokret ? 150 : 1100;
        // Online meč počinje u istom trenutku na svim uređajima.
        const zadrzavanje = opcije.mod === 'multi'
            ? 5700 - 2 * klizanje - izlaz
            : (smanjeniPokret ? 650 : 1650);
        overlay.style.setProperty('--klizanje', klizanje + 'ms');
        overlay.style.setProperty('--zadrzavanje', zadrzavanje + 'ms');
        overlay.style.setProperty('--izlaz', izlaz + 'ms');

        const cekajTransformaciju = (element, rezervnoVreme, callback) => {
            let zavrseno = false;
            let rezervniTajmer = null;

            const zavrsi = () => {
                if (zavrseno) return;
                zavrseno = true;
                element.removeEventListener('transitionend', obradiKraj);
                clearTimeout(rezervniTajmer);
                if (sesija === this.sesija) callback();
            };

            const obradiKraj = (dogadjaj) => {
                if (dogadjaj.target === element && dogadjaj.propertyName === 'transform') zavrsi();
            };

            element.addEventListener('transitionend', obradiKraj);
            rezervniTajmer = setTimeout(zavrsi, rezervnoVreme);
        };

        overlay.dataset.tranzicijaUToku = 'true';
        overlay.setAttribute('aria-hidden', 'false');
        overlay.classList.remove('active', 'closing', 'holding', 'opening');
        void overlay.offsetWidth;
        overlay.classList.add('active', 'closing');

        cekajTransformaciju(levaVrata, klizanje + 120, () => {
            overlay.classList.remove('closing');
            overlay.classList.add('holding');

            if (typeof callbackNaZatvaranju === 'function') {
                callbackNaZatvaranju();
            }

            setTimeout(() => {
                if (sesija !== this.sesija) return;
                overlay.classList.add('opening');

                setTimeout(() => {
                    if (sesija !== this.sesija) return;
                    if (typeof opcije.onPocetakOtvaranja === 'function') {
                        opcije.onPocetakOtvaranja();
                    }
                    overlay.classList.remove('active', 'holding');

                    cekajTransformaciju(levaVrata, klizanje + 120, () => {
                        overlay.classList.remove('opening');
                        overlay.dataset.tranzicijaUToku = 'false';
                        overlay.setAttribute('aria-hidden', 'true');

                        if (typeof callbackPoOtvaranju === 'function') {
                            callbackPoOtvaranju();
                        }
                    });
                }, izlaz);
            }, zadrzavanje);
        });
    },

    zaustaviProslavu: function() {
        clearTimeout(this.tajmerEfektaPobednika);
        clearTimeout(this.tajmerZatvaranjaEfektaPobednika);
        clearTimeout(this.tajmerZatvaranjaPlasmana);
        this.zaustaviCestice?.();
        this.zaustaviCestice = null;
        for (const id of ['round-winner-effect', 'final-ranking-overlay']) {
            const overlay = document.getElementById(id);
            overlay?.classList.remove('active', 'closing');
            overlay?.setAttribute('aria-hidden', 'true');
        }
    },

    prikaziEfekatPobednikaRunde: function(pobednici, brojRunde, callback) {
        const overlay = document.getElementById('round-winner-effect');
        const naslov = document.getElementById('round-winner-title');
        const oznakaRunde = document.getElementById('round-winner-round');
        const lista = document.getElementById('round-winner-list');

        if (!overlay || !naslov || !oznakaRunde || !lista || !Array.isArray(pobednici) || pobednici.length === 0) {
            if (typeof callback === 'function') callback();
            return;
        }

        this.zaustaviProslavu();
        window.Zvuci?.pusti(pobednici.some(p => p.isMe) ? 'poen' : 'kraj');
        naslov.textContent = pobednici.length > 1 ? 'DELE PRVO MESTO' : 'NAJBOLJI U RUNDI';
        oznakaRunde.textContent = `RUNDA ${brojRunde}`;
        lista.replaceChildren();
        lista.dataset.brojPobednika = String(pobednici.length);

        for (const pobednik of pobednici) {
            const igrac = document.createElement('div');
            igrac.className = 'round-winner-player';
            const ime = document.createElement('strong');
            ime.className = 'round-winner-name';
            ime.setAttribute('data-zadrzi-izvorno-pismo', 'true');
            ime.textContent = pobednik.ime || 'Igrač';

            const poeni = document.createElement('span');
            poeni.className = 'round-winner-score';
            poeni.textContent = `+${Math.max(0, Number(pobednik.poeni) || 0)} POENA`;
            igrac.append(ime, poeni);
            lista.appendChild(igrac);
        }

        overlay.setAttribute('aria-hidden', 'false');
        void overlay.offsetWidth;
        overlay.classList.add('active');
        this.zaustaviCestice = window.EfektiPobede?.pokreni(overlay, pobednici);

        const trajanjePrikaza = 4600;

        this.tajmerEfektaPobednika = setTimeout(() => {
            overlay.classList.add('closing');

            this.tajmerZatvaranjaEfektaPobednika = setTimeout(() => {
                this.zaustaviProslavu();
                lista.replaceChildren();
                if (typeof callback === 'function') callback();
            }, 480);
        }, trajanjePrikaza);
    },

    prikaziKrajTreninga: function(ime, tacni, efekat, zavrsi) {
        this.zaustaviProslavu();
        window.Zvuci?.pusti(tacni === 42 ? 'pobeda' : 'kraj');
        const overlay = document.getElementById('final-ranking-overlay');
        overlay.classList.add('solo-finale');
        const rezultat = overlay.querySelector('.solo-finale-rezultat');
        rezultat.querySelector('strong').textContent = ime;
        rezultat.querySelector('b').textContent = tacni + ' / 42';
        rezultat.style.setProperty('--tacnost', Math.min(100, Math.max(0, tacni / 42 * 100)) + '%');
        rezultat.querySelector('button').onclick = () => {
            this.sakrijKonacniPlasman();
            zavrsi();
        };
        overlay.setAttribute('aria-hidden', 'false');
        overlay.classList.add('active');
        this.zaustaviCestice = window.EfektiPobede?.pokreni(overlay, [{ ime, efekat }]);
    },

    prikaziKonacniPlasman: function(igraci, brojRundi, mojiTacniPojmovi, akcije = {}) {
        const overlay = document.getElementById('final-ranking-overlay');
        const lista = document.getElementById('final-ranking-list');
        const osnovica = document.getElementById('final-base-concepts');
        const brojRundiEl = document.getElementById('final-round-count');
        const ukupno5x = document.getElementById('final-total-5x');
        const ukupno10x = document.getElementById('final-total-10x');
        const btn5x = document.getElementById('btn-final-5x');
        const btn10x = document.getElementById('btn-final-10x');
        const btnZavrsi = document.getElementById('btn-final-finish');

        if (!overlay || !lista || !osnovica || !brojRundiEl || !ukupno5x || !ukupno10x || !btn5x || !btn10x || !btnZavrsi) {
            if (typeof akcije.onZavrsi === 'function') akcije.onZavrsi();
            return;
        }

        this.zaustaviProslavu();
        overlay.classList.remove('solo-finale');
        const pobednici = [];
        lista.replaceChildren();
        lista.scrollTop = 0;
        lista.dataset.brojIgraca = String(Math.min(igraci.length, 5));

        const zaglavlje = overlay.querySelector('.final-ranking-header .final-ranking-kicker');
        const bezPobednika = !igraci.some(i => i.poeni > 0);
        zaglavlje.textContent = bezPobednika ? 'BEZ POBEDNIKA' : 'KRAJ MEČA';
        let prethodniPoeni = null;
        let prethodnoMesto = 0;

        igraci.forEach((igrac, indeks) => {
            const mesto = bezPobednika ? 0 : prethodniPoeni === igrac.poeni ? prethodnoMesto : indeks + 1;
            prethodniPoeni = igrac.poeni;
            prethodnoMesto = mesto;

            if (igrac.isMe && mesto) zaglavlje.textContent = mesto + '. MESTO';
            if (mesto === 1) pobednici.push(igrac);
            const red = document.createElement('article');
            red.className = 'final-ranking-player';
            red.classList.toggle('is-me', Boolean(igrac.isMe));
            red.classList.toggle('is-winner', mesto === 1);

            const oznakaMesta = document.createElement('div');
            oznakaMesta.className = `final-ranking-place place-${Math.min(mesto, 4)}`;
            if (mesto && mesto <= 3) {
                const ikona = document.createElement(mesto === 1 ? 'i' : 'img');
                if (mesto === 1) {
                    ikona.className = 'kruna-ikona';
                } else {
                    ikona.src = mesto === 2 ? 'assets/medalja-srebrna-clay-3d.png' : 'assets/medalja-bronzana-clay-3d.png';
                    ikona.alt = '';
                }
                ikona.setAttribute('aria-hidden', 'true');
                oznakaMesta.appendChild(ikona);
            }
            const brojMesta = document.createElement('span');
            brojMesta.textContent = mesto ? `${mesto}.` : '—';
            oznakaMesta.appendChild(brojMesta);

            const podaci = document.createElement('div');
            podaci.className = 'final-ranking-player-data';

            const ime = document.createElement('strong');
            ime.className = 'final-ranking-name';
            ime.setAttribute('data-zadrzi-izvorno-pismo', 'true');
            ime.textContent = igrac.ime || 'Igrač';

            const statistika = document.createElement('div');
            statistika.className = 'final-ranking-stats';

            const poeni = document.createElement('span');
            poeni.innerHTML = `<i class="zvezda-ikona" aria-hidden="true"></i> ${Math.max(0, Number(igrac.poeni) || 0)} poena`;

            const pojmovi = document.createElement('span');
            pojmovi.innerHTML = `<i class="potvrdi-ikona" aria-hidden="true"></i> ${Math.max(0, Number(igrac.tacniPojmovi) || 0)} tačnih`;

            statistika.append(poeni, pojmovi);
            podaci.append(ime, statistika);

            red.append(oznakaMesta, podaci);
            lista.appendChild(red);
        });

        window.Zvuci?.pusti(pobednici.some(p => p.isMe) ? 'pobeda' : 'kraj');
        const baza = Math.max(0, Math.floor(Number(mojiTacniPojmovi) || 0));
        osnovica.textContent = String(baza);
        brojRundiEl.textContent = String(Math.max(1, Number(brojRundi) || 6));
        ukupno5x.textContent = `${baza} → ${baza * 5} pojmova`;
        ukupno10x.textContent = `${baza} → ${baza * 10} pojmova`;

        btn5x.disabled = baza <= 0;
        btn10x.disabled = baza <= 0;
        btnZavrsi.disabled = false;
        btnZavrsi.textContent = baza > 0 ? 'ZAVRŠI BEZ BONUSA' : 'NAZAD U MENI';
        btnZavrsi.classList.toggle('nazad-ikona', baza === 0);

        btn5x.onclick = () => {
            if (typeof akcije.onPomnozi === 'function') akcije.onPomnozi(5, 'interstitial');
        };
        btn10x.onclick = () => {
            if (typeof akcije.onPomnozi === 'function') akcije.onPomnozi(10, 'rewarded');
        };
        btnZavrsi.onclick = () => {
            this.sakrijKonacniPlasman();
            if (typeof akcije.onZavrsi === 'function') akcije.onZavrsi();
        };

        this.azurirajKonacniBonus({
            status: baza > 0 ? 'spreman' : 'bez_pojmova'
        });

        overlay.setAttribute('aria-hidden', 'false');
        void overlay.offsetWidth;
        overlay.classList.add('active');
        if (pobednici.length) this.zaustaviCestice = window.EfektiPobede?.pokreni(overlay, pobednici);
    },

    azurirajKonacniBonus: function(podaci = {}) {
        const status = document.getElementById('final-bonus-status');
        const btn5x = document.getElementById('btn-final-5x');
        const btn10x = document.getElementById('btn-final-10x');
        const btnZavrsi = document.getElementById('btn-final-finish');
        if (!status || !btn5x || !btn10x || !btnZavrsi) return;

        status.closest('.final-bonus-panel').dataset.status = podaci.status || 'spreman';
        if (podaci.status === 'reklama' || podaci.status === 'upis') {
            btn5x.disabled = true;
            btn10x.disabled = true;
            btnZavrsi.disabled = true;
            status.className = 'is-loading';
            status.textContent = podaci.status === 'upis' ? 'Čekam potvrdu upisa…' : 'Reklama je u toku.';
            return;
        }

        if (podaci.status === 'preuzet') {
            btn5x.disabled = true;
            btn10x.disabled = true;
            btnZavrsi.disabled = false;
            btnZavrsi.textContent = 'NAZAD U MENI';
            btnZavrsi.classList.add('nazad-ikona');
            status.className = 'is-success';
            status.textContent = podaci.bonus
                ? `Bonus +${podaci.bonus} · Ukupno ${podaci.ukupno} pojmova`
                : `Bonus je već preuzet · Ukupno ${podaci.ukupno} pojmova`;
            return;
        }

        if (podaci.status === 'greska') {
            btn5x.disabled = podaci.ponovi === 10;
            btn10x.disabled = podaci.ponovi === 5;
            btnZavrsi.disabled = false;
            status.className = 'is-error';
            status.textContent = podaci.poruka || 'Reklama nije završena. Pokušaj ponovo.';
            return;
        }

        if (podaci.status === 'bez_pojmova') {
            btn5x.disabled = true;
            btn10x.disabled = true;
            status.className = '';
            status.textContent = 'Nema tačnih pojmova za uvećanje u ovom meču.';
            return;
        }

        status.className = '';
        status.textContent = 'Izaberi jedan bonus uz reklamu.';
    },

    sakrijKonacniPlasman: function() {
        const overlay = document.getElementById('final-ranking-overlay');
        if (!overlay) return;

        overlay.classList.add('closing');
        clearTimeout(this.tajmerZatvaranjaPlasmana);
        this.tajmerZatvaranjaPlasmana = setTimeout(() => this.zaustaviProslavu(), 360);
    },

    podesiTabluZaIgru: function(mod, slovo, tipOnlineModa = '') {
        const gameBoard = document.getElementById('game-board');
        const modeIndicator = document.getElementById('mode-indicator');
        const liveStatsPanel = document.getElementById('live-stats-panel'); 
        const antiCheatStatus = document.getElementById('anti-cheat-status'); 
        const statsHeader = document.querySelector('.stats-header'); // Selektovanje naslova panela

        gameBoard.classList.remove('solo-mode-active', 'multi-mode-active', 'friends-mode-active');
        gameBoard.classList.add('control-panel-compact');

        if (mod === 'solo') {
            gameBoard.classList.add('solo-mode-active');
            modeIndicator.textContent = 'SOLO';
            modeIndicator.className = 'mode-badge badge-solo';
            modeIndicator.title = 'Solo';
            modeIndicator.setAttribute('aria-label', 'Solo mod');
            if (liveStatsPanel) liveStatsPanel.style.display = 'block'; 
            if (antiCheatStatus) antiCheatStatus.style.display = 'none'; 
            // Dinamički menjamo naslov za Solo
            if (statsHeader) statsHeader.innerHTML = '<i class="potvrdi-ikona" aria-hidden="true"></i> TAČNI ODGOVORI';
        } else {
            const jeSobaPrijatelja = tipOnlineModa === 'prijatelji';
            gameBoard.classList.add(jeSobaPrijatelja ? 'friends-mode-active' : 'multi-mode-active');
            modeIndicator.textContent = jeSobaPrijatelja ? 'PRIJATELJI' : 'MULTI';
            modeIndicator.className = jeSobaPrijatelja ? 'mode-badge badge-friends' : 'mode-badge badge-multi';
            modeIndicator.title = jeSobaPrijatelja ? 'Prijatelji' : 'Multiplayer';
            modeIndicator.setAttribute('aria-label', jeSobaPrijatelja ? 'Prijatelji mod' : 'Multiplayer mod');
            if (liveStatsPanel) liveStatsPanel.style.display = 'none'; 
            if (antiCheatStatus) antiCheatStatus.style.display = 'block'; 
            // Vraćamo naslov za Multiplayer
            if (statsHeader) statsHeader.innerHTML = '<i class="grafikon-ikona" aria-hidden="true"></i> Uživo rezultati';
        }

        document.getElementById('target-letter').innerText = slovo;
    },

    azurirajRundu: function(brojRunde) {
        const roundEl = document.getElementById('round-number');
        if (roundEl) {
            roundEl.innerText = brojRunde;
        }
    },

    azurirajTajmer(sekunde, id = 'timer-display') {
        const prikaz = document.getElementById(id);
        if (!prikaz) return;
        const vreme = Math.max(0, Math.ceil(sekunde));
        const tekst = id === 'kviz-tajmer' ? String(vreme)
            : String(Math.floor(vreme / 60)).padStart(2, '0') + ':' + String(vreme % 60).padStart(2, '0');
        if (prikaz.textContent !== tekst) {
            if (vreme === 5 && prikaz.getClientRects().length) window.Zvuci?.pusti('vreme');
            prikaz.textContent = tekst;
        }
        prikaz.classList.toggle('vreme-istice', vreme > 0 && vreme <= 5);
        prikaz.classList.toggle('vreme-isteklo', vreme === 0);
    },

    pripremiPolja: function() {
        const inputs = document.querySelectorAll('#game-board .game-input');
        inputs.forEach(input => {
            input.value = '';
            input.disabled = false;
            input.classList.remove('input-correct', 'input-wrong');
            if (typeof KosovoPorukaManager !== 'undefined') KosovoPorukaManager.osveziZaUnos(input);
        });
    },

    zakljucajIObojiPolje: function(inputElement, isCorrect) {
        inputElement.disabled = true;
        if (isCorrect) {
            inputElement.classList.add('input-correct');
        } else {
            inputElement.classList.add('input-wrong');
        }
    },

    prikaziObavestenje: function(naslov, poruka, akcijaNakonKlika, tekstDugmeta = "U redu", ishod = '') {
        const modal = document.getElementById('custom-modal');
        modal.dataset.ishod = ishod;
        modal.dataset.nazad = typeof akcijaNakonKlika === 'function' ? 'ne' : 'da';
        const naslovEl = document.getElementById('modal-title');
        const porukaEl = document.getElementById('modal-message');
        
        naslovEl.innerHTML = naslov;
        porukaEl.innerHTML = poruka;

        const btn = document.getElementById('modal-btn');
        
        const novoDugme = btn.cloneNode(true);
        novoDugme.innerText = tekstDugmeta;
        novoDugme.classList.toggle('nazad-ikona', tekstDugmeta === 'Nazad u meni');
        novoDugme.classList.toggle('otkazi-dugme', tekstDugmeta === 'Odustani');
        novoDugme.classList.toggle('napred-ikona', tekstDugmeta === 'Nastavi' || tekstDugmeta === 'Nastavi igru');
        btn.parentNode.replaceChild(novoDugme, btn);

        if (typeof PodesavanjaManager !== 'undefined') {
            PodesavanjaManager.primeniPismoNaElement(naslovEl);
            PodesavanjaManager.primeniPismoNaElement(porukaEl);
            PodesavanjaManager.primeniPismoNaElement(novoDugme);
        }

        novoDugme.addEventListener('click', () => {
            this.zatvoriObavestenje();
            if (typeof akcijaNakonKlika === 'function') {
                akcijaNakonKlika(); 
            }
        });

        modal.classList.add('active');
        porukaEl.scrollTop = 0;
    },

    zatvoriObavestenje: function() {
        document.getElementById('custom-modal').classList.remove('active');
    },

    prikaziPotvrdu: function(naslov, poruka, akcijaPotvrde, tekstPotvrde = "Završi rundu", tekstOdustani = "Odustani", opcije = {}) {
        const modal = document.getElementById('confirm-modal');
        if (!modal) return;

        modal.classList.toggle('potvrda-oprez', Boolean(opcije.oprez));
        modal.querySelector('.confirm-icon').src = opcije.ikona || (opcije.oprez
            ? 'assets/upozorenje-clay-3d.png' : 'assets/upitnik-clay-3d.png');
        modal.classList.toggle('dopuna-tokena', Boolean(opcije.ikona));
        const naslovEl = document.getElementById('confirm-title');
        const porukaEl = document.getElementById('confirm-message');

        naslovEl.innerHTML = naslov;
        porukaEl.innerHTML = poruka;

        const btnPotvrdi = document.getElementById('btn-confirm-yes');
        const btnOdustani = document.getElementById('btn-confirm-no');

        // Kloniramo dugmiće da bismo očistili stare Event Listenere
        const novoDugmePotvrdi = btnPotvrdi.cloneNode(true);
        novoDugmePotvrdi.innerText = tekstPotvrde;
        btnPotvrdi.parentNode.replaceChild(novoDugmePotvrdi, btnPotvrdi);

        const novoDugmeOdustani = btnOdustani.cloneNode(true);
        novoDugmeOdustani.innerText = tekstOdustani;
        novoDugmeOdustani.classList.toggle('otkazi-dugme', tekstOdustani === 'Odustani');
        btnOdustani.parentNode.replaceChild(novoDugmeOdustani, btnOdustani);

        if (typeof PodesavanjaManager !== 'undefined') {
            PodesavanjaManager.primeniPismoNaElement(naslovEl);
            PodesavanjaManager.primeniPismoNaElement(porukaEl);
            PodesavanjaManager.primeniPismoNaElement(novoDugmePotvrdi);
            PodesavanjaManager.primeniPismoNaElement(novoDugmeOdustani);
        }

        // Akcija za DA
        novoDugmePotvrdi.addEventListener('click', () => {
            modal.classList.remove('active');
            if (typeof akcijaPotvrde === 'function') akcijaPotvrde();
        });

        // Akcija za NE
        novoDugmeOdustani.addEventListener('click', () => {
            modal.classList.remove('active');
            opcije.odustani?.();
        });

        modal.classList.add('active');
        porukaEl.scrollTop = 0;
    },

    azurirajLiveStatistiku: function(trenutniSkor, mod, podaciProtivnika = []) {
        // Prikaz tvog skora.
        if (mod === 'solo') {
            const tacniOdgovori = Math.max(0, Number(trenutniSkor) || 0);
            document.getElementById('my-player-name').innerText = 'Tačni odgovori';
            document.getElementById('my-player-score').innerText = `${tacniOdgovori}/42`;
        } else {
            const mojeIme = typeof PodesavanjaManager !== 'undefined'
                ? PodesavanjaManager.postavke.nadimak || 'Gost'
                : 'Gost';
            const mojeImeEl = document.getElementById('my-player-name');
            const igrac = document.createElement('span');
            igrac.className = 'player-identity is-me';
            const oznaka = document.createElement('span');
            const nadimak = document.createElement('span');
            nadimak.setAttribute('data-zadrzi-izvorno-pismo', 'true');
            nadimak.textContent = mojeIme;
            oznaka.append('Ti (', nadimak, ')');
            igrac.append(oznaka);
            mojeImeEl.replaceChildren(igrac);
            document.getElementById('my-player-score').innerText = trenutniSkor;
        }
        
        const opponentsContainer = document.getElementById('opponents-stats');
        opponentsContainer.innerHTML = ''; // Resetujemo sadržaj

        // MULTIPLAYER PRIKAZ
        if (mod === 'multi') {
            // Nova logika: podaciProtivnika je niz objekata { ime: "Pera", poeni: 20 }
            if (Array.isArray(podaciProtivnika) && podaciProtivnika.length > 0 && typeof podaciProtivnika[0] === 'object') {
                podaciProtivnika.forEach(protivnik => {
                    const red = document.createElement('div');
                    red.className = 'player-stat opponent-player';
                    const ime = document.createElement('span');
                    ime.className = 'player-name player-identity';
                    const nadimak = document.createElement('span');
                    nadimak.setAttribute('data-zadrzi-izvorno-pismo', 'true');
                    nadimak.textContent = protivnik.ime;
                    ime.append(nadimak);
                    const skor = document.createElement('span');
                    skor.className = 'player-score';
                    skor.textContent = protivnik.poeni;
                    red.append(ime, skor);
                    opponentsContainer.append(red);
                });
            } else {
                // Odbrojavanje praznih mesta (dok se igra ne učita / ako je poslat samo broj igrača)
                let brojIgraca = typeof podaciProtivnika === 'number' ? podaciProtivnika : (typeof Game !== 'undefined' ? Game.brojIgracaUSobi : 0);
                for (let i = 1; i < brojIgraca; i++) {
                    opponentsContainer.innerHTML += `
                        <div class="player-stat opponent-player">
                            <span class="player-name">Čeka se igrač...</span>
                            <span class="player-score">0</span>
                        </div>
                    `;
                }
            }
        // SOLO TRENING PRIKAZ
        } else {
            opponentsContainer.innerHTML = '';
        }
    }
};
