// zemljopis-kviz.js - Online Zemljopis kviz, sedam različitih rundi 1 na 1.
// Server je jedini izvor rešenja, vremena i bodova.

const KvizManager = {
    socket: null,
    sobaId: null,
    cekanjeUToku: false,
    mecUToku: false,
    odgovorPoslat: false,
    indeksRunde: -1,
    indeksPitanja: -1,
    aktivnaRunda: null,
    krajRundeAt: 0,
    tajmer: null,
    nastavakAt: 0,
    pauzaTajmer: null,
    introTrajanjeMs: 1800,
    introTajmer: null,
    ulazakTajmer: null,
    pocetakMecaAt: 0,
    pocetakMecaTajmer: null,
    uvodMecaAktivan: false,
    uvodMecaTajmer: null,
    obavestenjeVezeTajmer: null,
    otvaranjeUToku: false,
    mojeIme: 'Igrač',
    mojAvatar: 'atlas',
    protivnik: null,
    rezultat: {},
    rezultatiPoRundama: {},
    informacijeRundi: {},

    init: function() {
        if (this.inicijalizovano) return;
        this.inicijalizovano = true;
    },

    poveziSokete: function(socket) {
        if (!socket || this.socket === socket) return;
        this.socket = socket;
        KvizPoziv.povezi(socket);

        socket.on('kviz:mecOdbijen', odgovor => this.odbijenMec(odgovor));
        socket.on('kviz:pronadjenMec', (podaci = {}) => this.primiPronadjenMec(podaci));
        socket.on('kviz:runda', (podaci = {}) => this.primiRundu(podaci));
        socket.on('kviz:trag', (podaci = {}) => this.primiTrag(podaci));
        socket.on('kviz:pitanjeZakljuceno', (podaci = {}) => this.primiPitanjeZakljuceno(podaci));
        socket.on('kviz:rezultatRunde', (podaci = {}) => this.primiRezultatRunde(podaci));
        socket.on('kviz:krajMeca', (podaci = {}) => this.primiKrajMeca(podaci));
        socket.on('kviz:put', (podaci = {}) => this.primiPotvrduPuta(podaci));
        socket.on('kviz:protivnikNapustio', (podaci = {}) => this.primiPredaju(podaci));
        socket.on('disconnect', () => this.primiPrekidVeze());
        socket.on('connect', () => this.primiPovratakVeze());
    },

    otvoriEkran: function() {
        if (typeof PodesavanjaManager !== 'undefined' && !PodesavanjaManager.zahtevajProfil()) return;
        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;
        this.resetujPrikaz();
        this.prikaziIntro(() => {
            UIManager.prikaziEkran('zemljopis-kviz-screen');
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('zemljopis-kviz-intro-overlay');
        const smanjeniPokret = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const trajanje = smanjeniPokret ? 420 : this.introTrajanjeMs;
        const trajanjeZatvaranja = smanjeniPokret ? 160 : Math.min(420, trajanje);

        if (!overlay) {
            setTimeout(callback, trajanje);
            return;
        }

        clearTimeout(this.introTajmer);
        overlay.style.setProperty('--soba-prijatelja-intro-ms', `${trajanje}ms`);
        overlay.classList.remove('closing');
        overlay.classList.add('active');
        overlay.setAttribute('aria-hidden', 'false');

        this.introTajmer = setTimeout(() => {
            callback();
            requestAnimationFrame(() => overlay.classList.add('closing'));
            setTimeout(() => {
                overlay.classList.remove('active', 'closing');
                overlay.setAttribute('aria-hidden', 'true');
            }, trajanjeZatvaranja);
        }, Math.max(0, trajanje - trajanjeZatvaranja));
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('zemljopis-kviz-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('kviz-entering');
        void ekran.offsetWidth;
        ekran.classList.add('kviz-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('kviz-entering'), 720);
    },

    dopunaZaKviz: function(prijateljski = false) {
        TokeniManager.ponudiDopunu(prijateljski
            ? 'Za duel ti je potreban 1 token. Posle dopune izaberi prijatelja za novi poziv.'
            : 'Za kviz ti je potreban 1 token. Posle dopune ponovo tražimo protivnika.', () => {
            this.resetujPrikaz();
            UIManager.prikaziEkran('zemljopis-kviz-screen');
            if (prijateljski) KvizPoziv.lista();
            else this.traziMec();
        });
    },

    odbijenMec: function(odgovor) {
        if (!this.cekanjeUToku) return;
        this.cekanjeUToku = false;
        this.prikaziCekanje(false);
        if (odgovor.kod === 'NEMA_TOKENA') {
            TokeniManager.postaviServerskoStanje(0);
            return this.dopunaZaKviz();
        }
        this.postaviStatus(odgovor.poruka || 'Meč trenutno nije moguće pronaći.', true);
    },

    traziMec: function() {
        if (typeof PodesavanjaManager !== 'undefined' && !PodesavanjaManager.zahtevajProfil()) return;
        if (!this.socket || !this.socket.connected) {
            this.postaviStatus('Povezivanje sa serverom još nije završeno. Pokušaj ponovo za trenutak.', true);
            return;
        }
        if (this.cekanjeUToku || this.mecUToku) return;

        if (!TokeniManager.imaTokena()) return this.dopunaZaKviz();
        this.cekanjeUToku = true;
        this.prikaziCekanje(true);
        this.postaviStatus('', false);

        this.socket.emit('kviz:traziMec', (odgovor = {}) => {
            if (!odgovor.uspeh) this.odbijenMec(odgovor);
        });
    },

    otkaziCekanje: function() {
        if (!this.cekanjeUToku) return;
        this.socket?.emit('kviz:otkaziCekanje');
        this.cekanjeUToku = false;
        this.prikaziCekanje(false);
        this.postaviStatus('Pretraga je zaustavljena.', false);
    },

    primiPronadjenMec: function(podaci) {
        this.prijateljski = Boolean(podaci.prijateljski);
        if (this.prijateljski) {
            KvizPoziv.zatvori();
            UIManager.prikaziEkran('zemljopis-kviz-screen');
        }
        this.cekanjeUToku = false;
        this.mecUToku = true;
        this.sobaId = podaci.sobaId || null;
        this.protivnik = podaci.protivnik || {};
        this.mojeIme = podaci.ja?.ime || this.imeIgraca();
        this.mojAvatar = podaci.ja?.avatar || window.PodesavanjaManager?.postavke?.avatar || 'atlas';
        this.rezultat = {};
        this.rezultatiPoRundama = {};
        this.informacijeRundi = {};
        this.pocetakMecaAt = Number(podaci.pocetakMecaAt) || (this.serverSada() + 3200);
        this.prikaziCekanje(false);
        this.prikaziSekciju('igra');
        this.vratiKvizNaPocetak();
        this.postaviTekst('kviz-moje-ime', this.mojeIme);
        this.postaviTekst('kviz-protivnik-ime', this.protivnik.ime || 'Igrač');
        this.postaviAvatareDuela();
        this.prikaziUvodMeca();
        this.postaviTekst('kviz-moji-poeni', '0');
        this.postaviTekst('kviz-protivnik-poeni', '0');
        this.prikaziNapredak(0, 1);
        this.postaviTekst('kviz-kategorija', 'DUEL POČINJE');
        this.postaviTekst('kviz-pitanje', 'Protivnik je pronađen. Spremi se za prvi izazov!');
        this.postaviTekst('kviz-answer-status', 'Očekuje te sedam potpuno različitih izazova.');
        this.ocistiSadrzajRunde();
        this.pokreniOdbrojavanjePocetka();
    },

    primiRundu: function(podaci) {
        if (!this.mecUToku || podaci.sobaId !== this.sobaId || !podaci.runda) return;
        this.skloniTastaturuKviza();
        this.zaustaviOdbrojavanjePocetka();
        this.sakrijUvodMeca();
        this.sakrijObavestenjeVeze();
        this.sakrijPauzuRunde();
        this.vratiKvizNaPocetak();
        this.slanjeOdgovora = null;
        this.odgovorPoslat = false;
        this.indeksRunde = Number(podaci.indeksRunde);
        this.indeksPitanja = Number(podaci.indeksPitanja);
        this.aktivnaRunda = podaci.runda;
        this.postaviInfoDugmeRunde(this.aktivnaRunda?.tip, this.aktivnaRunda?.naziv);
        this.krajRundeAt = Number(podaci.krajRundeAt) || 0;

        const ukupnoPitanja = Number(podaci.ukupnoPitanja) || 1;
        const rednoPitanje = (Number(podaci.indeksPitanja) || 0) + 1;
        this.postaviTekst('kviz-kategorija', this.aktivnaRunda.kategorija || this.aktivnaRunda.naziv || 'ZEMLJOPIS');
        this.postaviTekst('kviz-pitanje', this.aktivnaRunda.pitanje || 'Zadatak nije dostupan.');
        this.postaviTekst('kviz-answer-status', this.kratkoUputstvoRunde(this.aktivnaRunda.tip));
        this.prikaziNapredak(rednoPitanje, ukupnoPitanja);
        this.renderujRundu(this.aktivnaRunda);
        this.poveziKvizTastaturu();
        requestAnimationFrame(() => this.vratiKvizNaPocetak());
        this.pokreniTajmer();
    },

    primiTrag: function(podaci) {
        if (
            !this.mecUToku
            || podaci.sobaId !== this.sobaId
            || Number(podaci.indeksRunde) !== this.indeksRunde
            || Number(podaci.indeksPitanja) !== this.indeksPitanja
            || this.aktivnaRunda?.tip !== 'misterija'
        ) return;

        const izazov = this.aktivnaRunda.izazovi?.[Number(podaci.indeksIzazova)];
        if (!izazov) return;
        const tragovi = Array.isArray(izazov.tragovi) ? izazov.tragovi : [];
        if (!tragovi.includes(podaci.tekst)) tragovi.push(podaci.tekst);
        izazov.tragovi = tragovi;
        this.prikaziTragoveMisterije();
    },

    renderujRundu: function(runda) {
        const sadrzaj = this.sadrzajRunde();
        if (!sadrzaj) return;
        document.getElementById('kviz-igra')?.setAttribute('data-kviz-runda', runda.tip || '');
        sadrzaj.replaceChildren();

        if (runda.tip === 'brzopotezne') return this.renderujBrzopotezne(sadrzaj, runda);
        if (runda.tip === 'spojnice') return this.renderujSpojnice(sadrzaj, runda);
        if (runda.tip === 'anagram') return this.renderujAnagram(sadrzaj, runda);
        if (runda.tip === 'uljez') return this.renderujUljeza(sadrzaj, runda);
        if (runda.tip === 'misterija') return this.renderujMisteriju(sadrzaj, runda);
        if (runda.tip === 'emoji') return this.renderujEmoji(sadrzaj, runda);
        if (runda.tip === 'pikado') return this.renderujPikado(sadrzaj, runda);

        this.postaviTekst('kviz-answer-status', 'Ovaj tip runde trenutno nije dostupan.', true);
    },

    kratkoUputstvoRunde: function(tip) {
        const uputstva = {
            brzopotezne: 'Upiši tri pojma i pošalji odgovor.',
            spojnice: 'Dodirni pojam levo, zatim njegov par desno.',
            anagram: 'Prvi tačan odgovor donosi +1.',
            uljez: 'Prvi tačan odgovor donosi +1.',
            misterija: 'Pogodi pojam na osnovu tragova.',
            emoji: 'Prvi tačan odgovor donosi +1.',
            pikado: 'Dodirni kartu i prevuci pin za precizniji položaj.'
        };
        return uputstva[tip] || 'Odgovori pre isteka vremena.';
    },

    renderujBrzopotezne: function(kontejner, runda) {
        const forma = this.napraviFormu(kontejner, 'kviz-triples-form');
        const grupe = [];
        (runda.izazovi || []).forEach((izazov, indeksIzazova) => {
            const kartica = this.napraviKarticuIzazova(forma, izazov.naziv, `Upiši ${izazov.trazeno || 3} različita pojma.`);
            const polja = [];
            for (let indeks = 0; indeks < (izazov.trazeno || 3); indeks++) {
                const polje = document.createElement('input');
                polje.className = 'kviz-text-input game-input';
                polje.type = 'text';
                polje.maxLength = 40;
                polje.autocomplete = 'off';
                polje.placeholder = `Pojam ${indeks + 1}`;
                polje.setAttribute('aria-label', `${izazov.naziv || `Izazov ${indeksIzazova + 1}`}, pojam ${indeks + 1}`);
                this.zadrziFokusUKvizEkranu(polje);
                polja.push(polje);
                kartica.appendChild(polje);
            }
            grupe.push(polja);
        });
        this.dodajDugmeZaSlanje(forma, 'POŠALJI', () => {
            this.posaljiOdgovor({ grupe: grupe.map(polja => polja.map(polje => polje.value)) });
        });
    },

    renderujSpojnice: function(kontejner, runda) {
        const forma = this.napraviFormu(kontejner, 'kviz-matching-form');
        const spojeno = {};
        const redovi = new Map();
        let redniBroj = 0;
        (runda.izazovi || []).forEach(izazov => {
            const kartica = this.napraviKarticuIzazova(forma, izazov.naziv);
            const tabla = document.createElement('div');
            tabla.className = 'kviz-match-board';
            const levaKolona = document.createElement('div');
            levaKolona.className = 'kviz-match-column kviz-match-left-column';
            const lista = document.createElement('div');
            lista.className = 'kviz-match-rows';
            const banka = document.createElement('div');
            banka.className = 'kviz-match-column kviz-match-bank';
            const izbori = document.createElement('div');
            izbori.className = 'kviz-match-options';
            izbori.setAttribute('role', 'group');
            izbori.setAttribute('aria-label', 'Ponuđeni pojmovi za spajanje');
            const dugmiciIzbora = [];
            let aktivniRed = null;

            const osveziIzbor = () => {
                redovi.forEach((red, indeks) => {
                    const izabrano = spojeno[indeks];
                    red.red.classList.toggle('active', indeks === aktivniRed);
                    red.levo.classList.toggle('filled', Boolean(izabrano));
                    red.odgovor.textContent = izabrano || 'IZABERI PAR DESNO';
                    red.levo.setAttribute('aria-label', izabrano ? `${red.izvor}: izabrani par ${izabrano}` : `${red.izvor}: izaberi par`);
                });
                dugmiciIzbora.forEach(dugme => {
                    const koristiSe = Object.values(spojeno).includes(dugme.dataset.kvizPojam);
                    dugme.classList.toggle('used', koristiSe);
                    dugme.setAttribute('aria-pressed', String(koristiSe));
                });
            };

            (izazov.levo || []).forEach(pojam => {
                const red = document.createElement('section');
                red.className = 'kviz-match-row';
                const levo = document.createElement('button');
                levo.type = 'button';
                levo.className = 'kviz-match-source';
                const nazivPojma = document.createElement('strong');
                nazivPojma.className = 'kviz-match-source-label';
                nazivPojma.textContent = pojam;
                const trenutniRed = redniBroj++;
                const odgovor = document.createElement('span');
                odgovor.className = 'kviz-match-answer';
                odgovor.textContent = 'IZABERI PAR DESNO';
                const aktivirajRed = () => {
                    aktivniRed = trenutniRed;
                    osveziIzbor();
                };
                levo.addEventListener('click', aktivirajRed);
                levo.append(nazivPojma, odgovor);
                red.appendChild(levo);
                redovi.set(trenutniRed, { red, levo, odgovor, izvor: pojam });
                lista.appendChild(red);
            });
            (izazov.opcije || []).forEach(opcija => {
                const izbor = document.createElement('button');
                izbor.type = 'button';
                izbor.className = 'kviz-match-choice';
                izbor.textContent = opcija;
                izbor.dataset.kvizPojam = opcija;
                izbor.setAttribute('aria-pressed', 'false');
                izbor.addEventListener('click', () => {
                    if (aktivniRed === null) return;
                    Object.entries(spojeno).forEach(([indeks, vrednost]) => {
                        if (vrednost === opcija && Number(indeks) !== aktivniRed) delete spojeno[indeks];
                    });
                    spojeno[aktivniRed] = opcija;
                    aktivniRed = null;
                    osveziIzbor();
                });
                dugmiciIzbora.push(izbor);
                izbori.appendChild(izbor);
            });
            banka.append(izbori);
            levaKolona.append(lista);
            tabla.append(levaKolona, banka);
            kartica.append(tabla);
            osveziIzbor();
        });
        this.dodajDugmeZaSlanje(forma, 'POTVRDI SPAJANJE', () => this.posaljiOdgovor({ spojeno }),
            () => Object.keys(spojeno).length > 0);
    },

    renderujAnagram: function(kontejner, runda) {
        const forma = this.napraviFormu(kontejner, 'kviz-anagram-form');
        const odgovori = [];
        (runda.izazovi || []).forEach((izazov, indeksIzazova) => {
            const kartica = this.napraviKarticuIzazova(forma, izazov.naziv);
            const odgovor = [];
            const prikazOdgovora = document.createElement('div');
            prikazOdgovora.className = 'kviz-anagram-answer';
            prikazOdgovora.textContent = '—';
            const slova = document.createElement('div');
            slova.className = 'kviz-anagram-tiles';
            const brojSlova = izazov.slova?.length || 1;
            const brojRedova = Math.ceil(brojSlova / 5);
            slova.style.gridTemplateColumns = 'repeat(' + Math.ceil(brojSlova / brojRedova) + ', minmax(0, 1fr))';
            const dugmici = [];
            const osveziOdgovor = () => { prikazOdgovora.textContent = odgovor.length ? odgovor.join('') : '—'; };
            (izazov.slova || []).forEach((slovo, indeks) => {
                const dugme = document.createElement('button');
                dugme.type = 'button';
                dugme.className = 'kviz-anagram-tile';
                dugme.style.setProperty('--kviz-wave-delay', `${(indeks + (indeksIzazova * 5)) * 85}ms`);
                const znak = document.createElement('span');
                znak.textContent = slovo;
                dugme.append(znak);
                dugme.addEventListener('click', () => {
                    odgovor.push(slovo);
                    dugme.disabled = true;
                    osveziOdgovor();
                });
                dugmici.push(dugme);
                slova.appendChild(dugme);
            });
            const akcije = document.createElement('div');
            akcije.className = 'kviz-anagram-actions';
            const reset = document.createElement('button');
            reset.type = 'button';
            reset.className = 'kviz-anagram-reset';
            reset.textContent = 'ISPOČETKA';
            reset.addEventListener('click', () => {
                odgovor.splice(0);
                dugmici.forEach(dugme => { dugme.disabled = false; });
                osveziOdgovor();
            });
            akcije.appendChild(reset);
            kartica.append(prikazOdgovora, slova, akcije);
            odgovori.push(odgovor);
        });
        this.dodajDugmeZaSlanje(forma, 'PROVERI ANAGRAM', () => this.posaljiOdgovor({ tekstovi: odgovori.map(odgovor => odgovor.join('')) }),
            () => odgovori.every((unos, i) => unos.length === runda.izazovi[i].slova.length));
    },

    postaviPin: function(pin, { x, y }) {
        // Uz ivice okreni telo pina ka unutrašnjosti karte, oko nepomičnog vrha.
        const bok = x < 5 ? 1 : x > 95 ? -1 : 0;
        const ugao = y < 20 ? 180 - bok * 45 : bok * 45;
        pin.style.left = `${x}%`;
        pin.style.top = `${y}%`;
        pin.style.transform = `rotate(${ugao}deg)`;
        pin.hidden = false;
    },

    renderujPikado: function(kontejner, runda) {
        const forma = this.napraviFormu(kontejner, 'kviz-pikado-form');
        const koordinate = Array((runda.izazovi || []).length).fill(null);
        const mape = {
            francuska: { datoteka: 'kviz-pikado-francuska.svg', naziv: 'Francuske' },
            srbija: { datoteka: 'kviz-pikado-srbija.svg', naziv: 'Srbije' },
            italija: { datoteka: 'kviz-pikado-italija.svg', naziv: 'Italije' },
            nemacka: { datoteka: 'kviz-pikado-nemacka.svg', naziv: 'Nemačke' },
            grcka: { datoteka: 'kviz-pikado-grcka.svg', naziv: 'Grčke' },
            portugal: { datoteka: 'kviz-pikado-portugal.svg', naziv: 'Portugala' },
            spanija: { datoteka: 'kviz-pikado-spanija.svg', naziv: 'Španije' },
            irska: { datoteka: 'kviz-pikado-irska.svg', naziv: 'Irske' },
            'ujedinjeno-kraljevstvo': { datoteka: 'kviz-pikado-ujedinjeno-kraljevstvo.svg', naziv: 'Ujedinjenog Kraljevstva' },
            ceska: { datoteka: 'kviz-pikado-ceska.svg', naziv: 'Češke' },
            madjarska: { datoteka: 'kviz-pikado-madjarska.svg', naziv: 'Mađarske' },
            rumunija: { datoteka: 'kviz-pikado-rumunija.svg', naziv: 'Rumunije' },
            austrija: { datoteka: 'kviz-pikado-austrija.svg', naziv: 'Austrije' },
            hrvatska: { datoteka: 'kviz-pikado-hrvatska.svg', naziv: 'Hrvatske' },
            'severna-makedonija': { datoteka: 'kviz-pikado-severna-makedonija.svg', naziv: 'Severne Makedonije' },
            poljska: { datoteka: 'kviz-pikado-poljska.svg', naziv: 'Poljske' },
            danska: { datoteka: 'kviz-pikado-danska.svg', naziv: 'Danske' },
            evropa: { datoteka: 'kviz-pikado-europa.svg', naziv: 'Evrope' }
        };
        (runda.izazovi || []).forEach((izazov, indeks) => {
            const prikazMape = mape[izazov.mapa || runda.mapa] || mape.evropa;
            const kartica = this.napraviKarticuIzazova(forma, izazov.naziv, `Postavi pin za grad: ${izazov.grad}.`);
            const mapa = document.createElement('button');
            mapa.type = 'button';
            mapa.className = 'kviz-map-picker';
            mapa.setAttribute('aria-label', `Postavi ili prevuci pin za ${izazov.grad} na mapi ${prikazMape.naziv}`);
            const slika = document.createElement('img');
            slika.src = `assets/${prikazMape.datoteka}?v=plava1`;
            slika.alt = `Karta ${prikazMape.naziv} bez naziva`;
            slika.draggable = false;
            const pin = document.createElement('span');
            pin.className = 'kviz-map-pin';
            pin.hidden = true;
            pin.setAttribute('aria-hidden', 'true');
            // Samo bočne margine mogu da izađu iz kadra. Pin i slika dele isti koordinatni sistem.
            const platno = document.createElement('span');
            platno.className = 'kviz-map-platno';
            const kljuc = izazov.mapa || runda.mapa;
            const uske = ['srbija', 'italija', 'nemacka', 'irska', 'portugal', 'ujedinjeno-kraljevstvo', 'danska'];
            const srednje = ['francuska', 'hrvatska', 'grcka', 'poljska'];
            platno.style.setProperty('--sirina-karte', uske.includes(kljuc) ? '170%' : srednje.includes(kljuc) ? '140%' : '100%');
            platno.append(slika, pin);
            mapa.append(platno);
            let prst = null;
            const postavi = (x, y) => {
                if (mapa.disabled || this.odgovorPoslat) return;
                const okvir = slika.getBoundingClientRect();
                const vidljivo = mapa.getBoundingClientRect();
                if (!okvir.width || !okvir.height) return;
                const granica = (v, min, max) => Math.max(min, Math.min(max, v));
                const levo = Math.max(okvir.left, vidljivo.left + mapa.clientLeft);
                const desno = Math.min(okvir.right, vidljivo.left + mapa.clientLeft + mapa.clientWidth);
                koordinate[indeks] = {
                    x: 100 * (granica(x, levo, desno) - okvir.left) / okvir.width,
                    y: 100 * (granica(y, okvir.top, okvir.bottom) - okvir.top) / okvir.height
                };
                this.postaviPin(pin, koordinate[indeks]);
                zakljucaj.disabled = !koordinate.every(Boolean);
            };
            mapa.addEventListener('pointerdown', e => {
                if (!e.isPrimary || e.button !== 0 || mapa.disabled || prst) return;
                mapa.setPointerCapture(e.pointerId);
                const prethodni = koordinate[indeks];
                const okvir = slika.getBoundingClientRect();
                const dx = prethodni ? okvir.left + prethodni.x * okvir.width / 100 - e.clientX : 0;
                const dy = prethodni ? okvir.top + prethodni.y * okvir.height / 100 - e.clientY : 0;
                const uhvacen = prethodni && Math.abs(dx) < 19 && dy >= -8 && dy <= 40;
                prst = { id: e.pointerId, dx: uhvacen ? dx : 0, dy: uhvacen ? dy : 0, x: e.clientX, y: e.clientY };
                if (!uhvacen) postavi(e.clientX, e.clientY);
            });
            const pomeri = e => {
                if (prst?.id !== e.pointerId) return;
                if (Math.hypot(e.clientX - prst.x, e.clientY - prst.y) > 3) prst.pomeren = true;
                if (prst.pomeren) postavi(e.clientX + prst.dx, e.clientY + prst.dy);
            };
            mapa.addEventListener('pointermove', pomeri);
            mapa.addEventListener('pointerup', e => {
                if (prst?.id !== e.pointerId) return;
                pomeri(e);
                if (!prst.pomeren) postavi(e.clientX, e.clientY);
                prst = null;
            });
            mapa.addEventListener('lostpointercapture', e => {
                if (prst?.id === e.pointerId) prst = null;
            });
            mapa.addEventListener('keydown', e => {
                const korak = { ArrowUp: [0,-1], ArrowDown: [0,1], ArrowLeft: [-1,0], ArrowRight: [1,0] }[e.key];
                if (!korak) return;
                e.preventDefault();
                const okvir = slika.getBoundingClientRect();
                const { x, y } = koordinate[indeks] || { x: 50, y: 50 };
                postavi(okvir.left + x * okvir.width / 100 + korak[0], okvir.top + y * okvir.height / 100 + korak[1]);
            });
            mapa.addEventListener('click', e => {
                if (e.detail || koordinate[indeks]) return;
                const okvir = slika.getBoundingClientRect();
                postavi(okvir.left + okvir.width / 2, okvir.top + okvir.height / 2);
            });
            kartica.append(mapa);
        });
        const akcije = document.createElement('div');
        akcije.className = 'kviz-pikado-actions';
        const zakljucaj = document.createElement('button');
        zakljucaj.type = 'button';
        zakljucaj.className = 'kviz-round-submit';
        zakljucaj.textContent = 'ZAKLJUČAJ PIN';
        zakljucaj.disabled = true;
        zakljucaj.addEventListener('click', () => this.posaljiOdgovor({ koordinate }));
        akcije.appendChild(zakljucaj);
        forma.appendChild(akcije);
    },

    renderujUljeza: function(kontejner, runda) {
        const forma = this.napraviFormu(kontejner, 'kviz-uljez-form');
        const indeksi = Array((runda.izazovi || []).length).fill(null);
        (runda.izazovi || []).forEach((izazov, indeksIzazova) => {
            const kartica = this.napraviKarticuIzazova(forma, izazov.naziv, izazov.pitanje);
            const lista = document.createElement('div');
            lista.className = 'kviz-choice-list';
            (izazov.opcije || []).forEach((opcija, indeks) => {
                const dugme = document.createElement('button');
                dugme.type = 'button';
                dugme.className = 'kviz-option';
                const oznaka = document.createElement('span');
                oznaka.textContent = String.fromCharCode(65 + indeks);
                const tekst = document.createElement('b');
                tekst.textContent = opcija;
                dugme.append(oznaka, tekst);
                dugme.addEventListener('click', () => {
                    lista.querySelectorAll('.kviz-option').forEach(opcijaDugme => opcijaDugme.classList.remove('selected'));
                    dugme.classList.add('selected');
                    indeksi[indeksIzazova] = indeks;
                });
                lista.appendChild(dugme);
            });
            kartica.appendChild(lista);
        });
        this.dodajDugmeZaSlanje(forma, 'POTVRDI ULJEZA', () => this.posaljiOdgovor({ indeksi }),
            () => indeksi.every(Number.isInteger));
    },

    renderujMisteriju: function(kontejner, runda) {
        const forma = this.napraviFormu(kontejner, 'kviz-misterija-form');
        const polja = [];
        (runda.izazovi || []).forEach((izazov, indeks) => {
            const kartica = this.napraviKarticuIzazova(forma, izazov.naziv);
            const tragovi = document.createElement('div');
            tragovi.className = 'kviz-clues';
            tragovi.dataset.kvizTragovi = String(indeks);
            const polje = document.createElement('input');
            polje.className = 'kviz-text-input game-input';
            polje.type = 'text';
            polje.maxLength = 60;
            polje.autocomplete = 'off';
            polje.placeholder = 'Upiši rešenje';
            this.zadrziFokusUKvizEkranu(polje);
            kartica.append(tragovi, polje);
            polja.push(polje);
        });
        this.prikaziTragoveMisterije();
        this.dodajDugmeZaSlanje(forma, 'POGODI POJAM', () => this.posaljiOdgovor({ tekstovi: polja.map(polje => polje.value) }));
    },

    renderujEmoji: function(kontejner, runda) {
        const forma = this.napraviFormu(kontejner, 'kviz-emoji-form');
        const polja = [];
        (runda.izazovi || []).forEach(izazov => {
            const kartica = this.napraviKarticuIzazova(forma, izazov.naziv);
            const emoji = document.createElement('div');
            emoji.className = 'kviz-emoji-clue';
            emoji.textContent = izazov.emoji || '🗺️';
            const polje = document.createElement('input');
            polje.className = 'kviz-text-input game-input';
            polje.type = 'text';
            polje.maxLength = 60;
            polje.autocomplete = 'off';
            polje.placeholder = 'Upiši pojam';
            this.zadrziFokusUKvizEkranu(polje);
            kartica.append(emoji, polje);
            polja.push(polje);
        });
        this.dodajDugmeZaSlanje(forma, 'POŠALJI ODGOVOR', () => this.posaljiOdgovor({ tekstovi: polja.map(polje => polje.value) }));
    },

    napraviKarticuIzazova: function(kontejner, naziv, pitanje = '') {
        const kartica = document.createElement('section');
        kartica.className = 'kviz-challenge-card';
        const naslov = document.createElement('h4');
        naslov.className = 'kviz-challenge-title';
        naslov.textContent = naziv || 'IZAZOV';
        kartica.appendChild(naslov);
        if (pitanje) {
            const tekst = document.createElement('p');
            tekst.className = 'kviz-challenge-copy';
            tekst.textContent = pitanje;
            kartica.appendChild(tekst);
        }
        kontejner.appendChild(kartica);
        return kartica;
    },

    napraviFormu: function(kontejner, klasa) {
        const forma = document.createElement('form');
        forma.className = `kviz-round-form ${klasa}`;
        forma.addEventListener('submit', dogadjaj => dogadjaj.preventDefault());
        kontejner.appendChild(forma);
        return forma;
    },

    dodajDugmeZaSlanje: function(forma, oznaka, akcija, spremno) {
        const dugme = document.createElement('button');
        dugme.type = 'button';
        dugme.className = 'kviz-round-submit';
        dugme.textContent = oznaka;
        const polja = [...forma.querySelectorAll('.kviz-text-input')];
        const imaOdgovor = spremno || (() => polja.some(polje => polje.value.trim()));
        const osvezi = () => {
            dugme.disabled = this.odgovorPoslat || !imaOdgovor();
        };
        forma.addEventListener('input', osvezi);
        forma.addEventListener('click', osvezi);
        dugme.addEventListener('click', () => {
            if (imaOdgovor()) akcija();
        });
        forma.appendChild(dugme);
        osvezi();
        return dugme;
    },

    prikaziTragoveMisterije: function() {
        const izazovi = this.aktivnaRunda?.izazovi || [];
        document.querySelectorAll('[data-kviz-tragovi]').forEach(kontejner => {
            const indeksIzazova = Number(kontejner.dataset.kvizTragovi);
            const tragovi = izazovi[indeksIzazova]?.tragovi || [];
            kontejner.replaceChildren();
            tragovi.forEach((trag, indeks) => {
                const stavka = document.createElement('p');
                stavka.className = 'kviz-clue';
                const oznaka = document.createElement('b');
                oznaka.textContent = `TRAG ${indeks + 1}`;
                const tekst = document.createElement('span');
                tekst.textContent = trag;
                stavka.append(oznaka, tekst);
                kontejner.appendChild(stavka);
            });
        });
    },

    posaljiOdgovor: function(odgovor) {
        if (!this.mecUToku || this.odgovorPoslat || !this.sobaId || !this.socket || this.indeksRunde < 0) return;
        if (this.serverSada() >= this.krajRundeAt) {
            this.onemoguciUnosRunde();
            this.postaviTekst('kviz-answer-status', 'Vreme je isteklo. Čekamo rezultat pitanja.');
            return;
        }
        this.odgovorPoslat = true;
        this.onemoguciUnosRunde();
        const paket = {
            sobaId: this.sobaId, indeksRunde: this.indeksRunde, indeksPitanja: this.indeksPitanja,
            pitanjeId: this.aktivnaRunda.id, odgovor: JSON.parse(JSON.stringify(odgovor))
        };
        this.slanjeOdgovora = paket;
        const aktivno = () => this.mecUToku && this.slanjeOdgovora === paket
            && this.sobaId === paket.sobaId && this.indeksRunde === paket.indeksRunde
            && this.indeksPitanja === paket.indeksPitanja && this.aktivnaRunda?.id === paket.pitanjeId
            && this.serverSada() < this.krajRundeAt;
        const posalji = (ponovi = true) => {
            if (!aktivno()) return;
            this.postaviTekst('kviz-answer-status', 'Šaljem odgovor…');
            let zavrseno = false;
            this.socket.timeout(1800).emit('kviz:odgovori', paket, (greska, potvrda) => {
                if (zavrseno || !aktivno()) return;
                zavrseno = true;
                const isti = ['sobaId', 'indeksRunde', 'indeksPitanja', 'pitanjeId']
                    .every(k => potvrda?.[k] === paket[k]);
                if (!greska && isti && potvrda.uspeh === true) {
                    this.slanjeOdgovora = null;
                    this.postaviTekst('kviz-answer-status', 'Odgovor je prihvaćen. Čekamo protivnika…');
                    return;
                }
                if (ponovi && (greska || !isti)) return posalji(false);
                this.postaviTekst('kviz-answer-status', isti && !greska
                    ? 'Odgovor nije primljen. ' : 'Prijem nije potvrđen. ');
                const dugme = document.createElement('button');
                dugme.type = 'button';
                dugme.textContent = 'Pošalji isti odgovor ponovo';
                dugme.onclick = () => {
                    if (dugme.disabled) return;
                    dugme.disabled = true;
                    posalji(false);
                };
                document.getElementById('kviz-answer-status')?.append(dugme);
            });
        };
        posalji();
    },

    primiPitanjeZakljuceno: function(podaci) {
        if (
            !this.mecUToku
            || podaci.sobaId !== this.sobaId
            || Number(podaci.indeksRunde) !== this.indeksRunde
            || Number(podaci.indeksPitanja) !== this.indeksPitanja
        ) return;
        this.zaustaviTajmer();
        this.slanjeOdgovora = null;
        this.odgovorPoslat = true;
        this.onemoguciUnosRunde();
        const rezultati = Array.isArray(podaci.rezultati) ? podaci.rezultati : [];
        this.osveziRezultateIgraca(rezultati);
        const mojRezultat = rezultati.find(rezultat => rezultat.playerId === this.igracId()) || {};
        const protivnickiRezultat = rezultati.find(rezultat => rezultat.playerId !== this.igracId()) || {};
        this.prikaziPregled(podaci, mojRezultat, protivnickiRezultat, false);
    },

    primiRezultatRunde: function(podaci) {
        if (!this.mecUToku || podaci.sobaId !== this.sobaId || Number(podaci.indeksRunde) !== this.indeksRunde) return;
        this.zaustaviTajmer();
        this.vratiKvizNaPocetak();
        this.slanjeOdgovora = null;
        this.odgovorPoslat = true;
        this.onemoguciUnosRunde();

        const rezultati = Array.isArray(podaci.rezultati) ? podaci.rezultati : [];
        this.osveziRezultateIgraca(rezultati);
        this.rezultatiPoRundama[Number(podaci.indeksRunde)] = rezultati;
        this.informacijeRundi[Number(podaci.indeksRunde)] = { tip: podaci.tip, naziv: podaci.naziv };

        const mojRezultat = rezultati.find(rezultat => rezultat.playerId === this.igracId()) || {};
        const protivnickiRezultat = rezultati.find(rezultat => rezultat.playerId !== this.igracId()) || {};
        this.prikaziPregled(podaci, mojRezultat, protivnickiRezultat, true);
    },

    osveziRezultateIgraca: function(rezultati) {
        rezultati.forEach(rezultat => {
            this.rezultat[rezultat.playerId] = rezultat;
            if (rezultat.playerId === this.igracId()) this.postaviTekst('kviz-moji-poeni', String(rezultat.ukupnoPoena || 0));
            else this.postaviTekst('kviz-protivnik-poeni', String(rezultat.ukupnoPoena || 0));
        });
    },

    nazivZaResenje(naziv) {
        const runda = this.aktivnaRunda;
        if (!naziv || runda?.kategorija !== 'GRADOVI' || runda.tip === 'spojnice') return naziv;
        const slovo = runda.pitanje?.match(/na slovo ([A-ZČĆŽŠĐ]+)/i)?.[1];
        return UIManager.odgovorZaPrikaz('grad', true, naziv, slovo);
    },

    dodajOznakuGrada(element, naziv) {
        const runda = this.aktivnaRunda;
        if (!naziv || runda?.kategorija !== 'GRADOVI' || runda.tip === 'spojnice') return;
        const slovo = runda.pitanje?.match(/na slovo ([A-ZČĆŽŠĐ]+)/i)?.[1];
        const oznaka = UIManager.oznakaGradaHtml('grad', true, naziv, slovo);
        if (oznaka) element.insertAdjacentHTML('beforeend', oznaka);
    },

    runde: {
        brzopotezne: {
            naziv: 'BRZOPOTEZNE TROJKE', kratko: 'Trojke', slika: 'munja-clay-3d.png', varijanta: 'speed',
            objasnjenje: '4 pitanja po 45 s. Upiši do tri različita pojma po pitanju i pošalji ih zajedno. Svaki tačan pojam vredi 1 bod. Ponavljanja se računaju jednom. Ako bar jedan tvoj tačan pojam protivnik nema, dobijaš još 1 bod po pitanju.'
        },
        spojnice: {
            naziv: 'GEOGRAFSKE SPOJNICE', kratko: 'Spojnice', slika: 'kviz-spojnice-clay-3d.png', varijanta: 'links',
            objasnjenje: '2 zadatka po 55 s. Izaberi pojam levo, zatim par desno. Poveži do šest parova i potvrdi izbor. Svaki tačan par vredi 1 bod, čak i ako ne spojiš sve.'
        },
        anagram: {
            naziv: 'MUTNA VODA', kratko: 'Mutna voda', slika: 'kviz-voda-clay-3d.png', varijanta: 'water',
            objasnjenje: '4 pitanja po 30 s. Dodirni sva slova redom i potvrdi anagram. Samo potpuno tačan pojam vredi 3 boda. Prvi tačan odgovor donosi još 1 bod. Ako oba stignu u istoj milisekundi, nema bonusa.'
        },
        uljez: {
            naziv: 'PRONAĐI ULJEZA', kratko: 'Uljez', slika: 'splash-predmet-detail.png', varijanta: 'odd',
            objasnjenje: '4 pitanja po 25 s. Izaberi jedan od četiri pojma koji ne pripada grupi i potvrdi izbor. Tačan odgovor vredi 2 boda. Prvi tačan odgovor donosi još 1 bod. Ako oba stignu u istoj milisekundi, nema bonusa.'
        },
        misterija: {
            naziv: 'KO SAM JA?', kratko: 'Ko sam ja?', slika: 'upitnik-clay-3d.png', varijanta: 'mystery',
            objasnjenje: '4 pitanja po 33 s. Upiši pojam i pošalji jedan odgovor. Tragovi se otkrivaju na početku, posle 11 i posle 22 s. Pogodak vredi 3, 2 ili 1 bod prema broju otkrivenih tragova.'
        },
        emoji: {
            naziv: 'EMODŽI GEOGRAFIJA', kratko: 'Emodži', slika: 'kviz-emoji-clay-3d.png', varijanta: 'emoji',
            objasnjenje: '4 pitanja po 28 s. Prepoznaj pojam iz emodžija, upiši ga i pošalji. Tačan odgovor vredi 3 boda. Prvi tačan odgovor donosi još 1 bod. Ako oba stignu u istoj milisekundi, nema bonusa.'
        },
        pikado: {
            naziv: 'GEOGRAFSKI PIKADO', kratko: 'Geografski pikado', slika: 'pin-meta-clay-3d.png', varijanta: 'dart',
            objasnjenje: '6 lokacija po 40 s. Postavi ili prevuci pin i potvrdi položaj. Na skali karte od 0 do 100 po obe ose, udaljenost do 3 donosi 8 bodova, do 6 donosi 6, do 10 donosi 4, a do 15 donosi 2. Dalji pogoci vrede 0.'
        }
    },

    napraviPregledRundi: function() {
        const lista = document.getElementById('kviz-runde');
        if (!lista || lista.childElementCount) return;
        Object.entries(this.runde).forEach(([tip, opis], indeks) => {
            const dugme = document.createElement('button');
            dugme.type = 'button';
            dugme.className = 'kviz-round-link';
            dugme.setAttribute('aria-label', `Runda ${indeks + 1}. ${opis.naziv}. Pravila`);
            const slika = new Image();
            slika.src = 'assets/' + opis.slika;
            slika.alt = '';
            slika.decoding = 'async';
            const oznaka = document.createElement('small');
            oznaka.textContent = tip === 'pikado' ? '7 · FINALE' : 'RUNDA ' + (indeks + 1);
            const ime = document.createElement('b');
            ime.textContent = opis.kratko;
            dugme.append(slika, oznaka, ime);
            dugme.addEventListener('click', () => this.prikaziInfoRunde(tip));
            lista.append(dugme);
        });
    },

    opisRunde: function(tip, naziv) {
        const opisi = this.runde;
        const podrazumevano = opisi.misterija;
        return {
            naziv: naziv || opisi[tip]?.naziv || 'ZEMLJOPIS KVIZ',
            slika: opisi[tip]?.slika || podrazumevano.slika,
            varijanta: opisi[tip]?.varijanta || 'default',
            objasnjenje: opisi[tip]?.objasnjenje || 'Odgovori na zadatak pre isteka vremena i osvoji što više poena.'
        };
    },

    postaviInfoDugmeRunde: function(tip, naziv) {
        const dugme = document.getElementById('kviz-round-info-btn');
        const slika = document.getElementById('kviz-round-info-icon');
        const opis = this.opisRunde(tip, naziv);

        if (slika) {
            slika.src = `assets/${opis.slika}`;
            slika.alt = '';
        }
        if (dugme) dugme.setAttribute('aria-label', `Pravila runde: ${opis.naziv}`);
    },

    prikaziInfoRunde: function(tip = this.mecUToku ? this.aktivnaRunda?.tip : null) {
        const opis = this.runde[tip];
        const naslov = opis?.naziv || 'ZEMLJOPIS KVIZ';
        const pravila = opis?.objasnjenje || 'Za duel je potreban jedan token po igraču. Rešavate istih 28 pitanja u sedam rundi. Odgovor mora stići serveru pre isteka vremena. Ako izostane potvrda, možeš ponovo poslati isti odgovor. Više bodova donosi pobedu, a isti zbir znači remi.';
        UIManager.prikaziObavestenje(naslov, pravila, null, 'RAZUMEM');
    },

    izvorAvatara: function(avatar) {
        const dozvoljeni = new Set([
            'atlas', 'luna', 'orion', 'tara', 'niko', 'mila', 'sava', 'zara', 'vuk', 'iris', 'leo', 'nova',
            'ada', 'hana', 'mina', 'ema', 'sofija', 'nina', 'luka', 'viktor', 'andrej', 'marko', 'filip', 'stefan'
        ]);
        const identifikator = dozvoljeni.has(avatar) ? avatar : 'atlas';
        return `assets/avatars/${identifikator}-clay-soft-matte-3d.png`;
    },

    postaviAvatareDuela: function() {
        const mojiAvatar = document.getElementById('kviz-moj-avatar');
        const protivnickiAvatar = document.getElementById('kviz-protivnik-avatar');
        if (mojiAvatar) mojiAvatar.src = this.izvorAvatara(this.mojAvatar);
        if (protivnickiAvatar) protivnickiAvatar.src = this.izvorAvatara(this.protivnik?.avatar || 'atlas');
    },

    prikaziKrajnjuTabeluRundi: function(tabela = document.getElementById('kviz-final-rounds')) {
        if (!tabela) return;
        tabela.replaceChildren();
        Object.keys(this.rezultatiPoRundama).map(Number).sort((a, b) => a - b).forEach((indeks, redniBroj) => {
            const rezultati = this.rezultatiPoRundama[indeks] || [];
            const podaciRunde = this.informacijeRundi[indeks] || {};
            const opis = this.opisRunde(podaciRunde.tip, podaciRunde.naziv);
            const ja = rezultati.find(rezultat => rezultat.playerId === this.igracId()) || {};
            const protivnik = rezultati.find(rezultat => rezultat.playerId !== this.igracId()) || {};
            const red = document.createElement('article');
            red.className = 'kviz-final-round-row';
            red.style.setProperty('--kviz-final-delay', `${120 + redniBroj * 40}ms`);
            const a = Number(ja.poeniRunde) || 0;
            const b = Number(protivnik.poeniRunde) || 0;
            red.setAttribute('aria-label', `Runda ${indeks + 1}, ${opis.naziv}: ${a} prema ${b}`);
            const ikona = new Image();
            ikona.src = 'assets/' + opis.slika;
            ikona.alt = '';
            const naziv = document.createElement('span');
            naziv.className = 'kviz-final-round-name';
            naziv.textContent = this.runde[podaciRunde.tip]?.kratko || opis.naziv;
            const moji = document.createElement('b');
            moji.textContent = a;
            const njihovi = document.createElement('b');
            njihovi.textContent = b;
            if (a !== b) (a > b ? moji : njihovi).classList.add('kv-vise-poena');
            red.append(moji, ikona, naziv, njihovi);
            tabela.appendChild(red);
        });
    },

    prikaziPregled(podaci, ja, rival, krajRunde) {
        const pauza = document.getElementById('kviz-pauza-runde');
        const okvir = document.getElementById('kviz-pregled');
        const tekst = s => PodesavanjaManager.formatirajTekst(s);
        const dodaj = (roditelj, tag, klasa, s = '') => {
            const el = document.createElement(tag);
            el.className = klasa;
            el.textContent = s;
            roditelj.append(el);
            return el;
        };
        const tip = podaci.tip;
        const runda = this.runde[tip];
        const resenje = podaci.resenje || {};
        const igraci = [ja, rival].map((p, i) => ({
            ime: p.ime || (i ? this.protivnik?.ime : this.mojeIme),
            avatar: this.izvorAvatara(i ? this.protivnik?.avatar : this.mojAvatar),
            unos: podaci.povratneInformacije?.find(x => x.playerId === p.playerId)
        }));
        okvir.replaceChildren();
        okvir.dataset.tip = krajRunde ? 'rezultat' : tip;
        const zaglavlje = dodaj(okvir, 'header', 'kv-zaglavlje');
        const ikona = dodaj(zaglavlje, 'img', '');
        ikona.alt = '';
        ikona.src = 'assets/' + runda.slika;
        const opis = krajRunde ? 'Rezultat ' + (this.indeksRunde + 1) + '/7'
            : 'Pitanje ' + (this.indeksPitanja + 1) + ' / ' + podaci.ukupnoPitanja;
        dodaj(zaglavlje, 'b', '', tekst(runda.kratko + ' · ' + opis));
        const igraciRed = () => {
            const red = dodaj(okvir, 'div', 'kv-imena');
            igraci.forEach(({ ime, avatar, unos }, i) => {
                const igrac = dodaj(red, 'div', i ? 'kv-rival' : 'kv-ja');
                const portret = dodaj(igrac, 'img', '');
                portret.src = avatar;
                portret.alt = '';
                dodaj(igrac, 'bdi', '', ime).dataset.zadrziIzvornoPismo = 'true';
                if (!krajRunde) dodaj(igrac, 'b', '', '+' + (unos?.poeni || 0));
            });
            if (!krajRunde && igraci.some(p => p.unos?.vremeOdgovoraMs !== undefined)) {
                const vremena = dodaj(okvir, 'div', 'kv-vremena');
                igraci.forEach(({ unos }) => {
                    const ms = unos?.vremeOdgovoraMs;
                    const prikaz = Number.isFinite(ms) ? (ms / 1000).toFixed(3).replace('.', ',') + ' s' : 'Bez odgovora';
                    const polje = dodaj(vremena, 'div', '', tekst(prikaz));
                    if (unos?.bonusBrzina) {
                        const oznaka = dodaj(polje, 'strong', '');
                        dodaj(oznaka, 'i', 'munja-ikona').setAttribute('aria-hidden', 'true');
                        oznaka.append('+1');
                        oznaka.setAttribute('aria-label', tekst('Bonus za brzinu +1, uračunat u poene'));
                    }
                });
            }
        };
        if (krajRunde) {
            igraciRed();
            this.prikaziKrajnjuTabeluRundi(dodaj(okvir, 'div', 'kv-bodovi'));
            const skor = dodaj(okvir, 'div', 'kv-zbir');
            dodaj(skor, 'b', 'kv-ja', ja.ukupnoPoena || 0);
            dodaj(skor, 'span', '', tekst('Ukupno'));
            dodaj(skor, 'b', 'kv-rival', rival.ukupnoPoena || 0);
        } else {
            const pitanje = this.aktivnaRunda;
            const zadatak = tip === 'emoji' ? pitanje.emoji : tip === 'misterija' ? pitanje.izazovi?.[0]?.tragovi?.at(-1) : pitanje.pitanje;
            dodaj(okvir, 'h3', 'kv-zadatak', tekst(zadatak || pitanje.pitanje));
            const unosi = igraci.map(p => p.unos?.stavke || []);
            const mojUnos = igraci[0].unos;
            if (mojUnos?.poeni > 0) window.Zvuci?.pusti('poen');
            else if (mojUnos?.vremeOdgovoraMs != null) window.Zvuci?.pusti('promasaj');
            const upis = (red, unos) => {
                const prazan = !unos?.odgovor || unos.odgovor === '—';
                const polje = dodaj(red, 'div', prazan ? 'kv-prazno' : unos.tacno ? 'kv-tacno' : 'kv-greska');
                if (!prazan) dodaj(polje, 'span', '', unos.tacno ? '✓' : '×');
                const rec = dodaj(polje, 'bdi', '', prazan ? '—' : unos.odgovor);
                rec.dataset.zadrziIzvornoPismo = 'true';
                if (prazan) rec.setAttribute('aria-label', tekst('Bez odgovora'));
            };
            if (tip === 'spojnice') {
                igraciRed();
                const lista = dodaj(okvir, 'div', 'kv-parovi');
                for (const [i, par] of resenje.parovi.entries()) {
                    const red = dodaj(lista, 'div', 'kv-par');
                    dodaj(red, 'strong', '', tekst(par.levo + ' → ' + par.desno));
                    unosi.forEach(stavke => upis(red, stavke[i]));
                }
            } else {
                const primeri = tip === 'brzopotezne';
                dodaj(okvir, 'small', 'kv-natpis', tekst(primeri ? 'Primeri tačnih odgovora' : tip === 'pikado' ? 'Cilj' : 'Tačan odgovor'));
                const tacno = dodaj(okvir, 'div', 'kv-resenje');
                const reci = primeri ? resenje.prihvaceni.slice(0, 3) : [resenje.odgovor || resenje.uljez || resenje.grad];
                reci.forEach((rec, i) => {
                    if (i) tacno.append(' · ');
                    const deo = dodaj(tacno, 'span', '', tekst(this.nazivZaResenje(rec)));
                    this.dodajOznakuGrada(deo, rec);
                });
                if (resenje.objasnjenje) dodaj(okvir, 'p', 'kv-razlog', tekst(resenje.objasnjenje));
                if (tip === 'pikado') {
                    const mapa = dodaj(okvir, 'div', 'kv-pogoci');
                    const slika = dodaj(mapa, 'img', '');
                    slika.src = this.sadrzajRunde().querySelector('.kviz-map-picker img').src;
                    slika.alt = tekst('Položaj cilja i oba pogotka');
                    [resenje.cilj, unosi[0][0]?.pin, unosi[1][0]?.pin].forEach((pin, i) => {
                        if (!pin) return;
                        const tacka = dodaj(mapa, 'i', ['kv-cilj', 'kv-ja', 'kv-rival'][i]);
                        tacka.style.left = pin.x + '%';
                        tacka.style.top = pin.y + '%';
                    });
                }
                igraciRed();
                for (let i = 0; i < (primeri ? 3 : 1); i++) {
                    const red = dodaj(okvir, 'div', 'kv-upisi');
                    unosi.forEach(stavke => upis(red, stavke[i]));
                }
            }
        }
        const dalje = krajRunde ? (podaci.poslednje ? 'Konačan rezultat' : 'Sledeća runda')
            : podaci.poslednjePitanje ? 'Rezultat runde' : 'Sledeće pitanje';
        this.postaviTekst('kviz-pauza-nastavak', tekst(dalje + ' za'));
        this.nastavakAt = Number(podaci.nastavakAt) || 0;
        document.getElementById('kviz-igra').classList.add('kviz-round-paused');
        pauza.hidden = false;
        this.vratiKvizNaPocetak();
        this.pokreniPauzaTajmer();
    },

    sakrijPauzuRunde() {
        this.zaustaviPauzaTajmer();
        this.nastavakAt = 0;
        document.getElementById('kviz-pauza-runde').hidden = true;
        document.getElementById('kviz-igra').classList.remove('kviz-round-paused');
    },

    vratiKvizNaPocetak: function() {
        const igra = document.getElementById('kviz-igra');
        if (igra) igra.scrollTop = 0;
        this.vratiGlobalniKvizNaVrh();
    },

    vratiGlobalniKvizNaVrh: function() {
        const kvizEkran = document.getElementById('zemljopis-kviz-screen');
        if (kvizEkran) kvizEkran.scrollTop = 0;
        document.body.scrollTop = 0;
        document.documentElement.scrollTop = 0;
        window.scrollTo(0, 0);
    },

    zadrziFokusUKvizEkranu: function(polje) {
        polje.addEventListener('focus', () => {
            // Android ponekad otvori tastaturu tako što pomeri ceo dokument.
            // Sadržaj runde sada ima svoj skrol, pa globalni ekran ostaje na vrhu.
            window.setTimeout(() => this.vratiGlobalniKvizNaVrh(), 80);
        });
    },

    poveziKvizTastaturu: function() {
        const polja = this.sadrzajRunde()?.querySelectorAll('.kviz-text-input.game-input') || [];
        polja.forEach(polje => {
            polje.readOnly = true;
            polje.setAttribute('inputmode', 'none');
            polje.setAttribute('enterkeyhint', 'next');
        });
        if (typeof KeyboardManager !== 'undefined' && typeof KeyboardManager.bindInputs === 'function') {
            KeyboardManager.bindInputs();
        }
    },

    oznakaIshoda: function(tip, naslov, slika, vrednost) {
        const oznaka = document.createElement('div');
        oznaka.className = 'kviz-oznaka ' + tip;
        const naziv = document.createElement('small');
        naziv.textContent = PodesavanjaManager.formatirajTekst(naslov);
        const ikona = new Image();
        ikona.src = slika;
        ikona.alt = '';
        const podatak = document.createElement('b');
        if (tip === 'kviz-pobednik') {
            podatak.dataset.zadrziIzvornoPismo = 'true';
            // Prelom na granici reči u nadimku, bez menjanja samog teksta.
            const delovi = String(vrednost ?? '').split(/(?<=\p{Ll})(?=\p{Lu}|\d)/u);
            delovi.forEach((deo, i) => {
                if (i) podatak.append(document.createElement('wbr'));
                podatak.append(deo);
            });
        } else {
            podatak.textContent = vrednost;
        }
        oznaka.append(naziv, ikona, podatak);
        return oznaka;
    },

    primiPotvrduPuta: function({ sobaId, koraci, statistika, duplikat }) {
        if (!this.sobaId || sobaId !== this.sobaId) return;
        clearTimeout(this.tajmerPuta);
        const put = document.getElementById('kviz-put');
        if (!statistika) {
            put.textContent = PodesavanjaManager.formatirajTekst('Put oko sveta · Upis nije potvrđen');
            return;
        }
        put.replaceChildren(this.oznakaIshoda('kviz-koraci', 'Put oko sveta',
            'assets/sobe-mat/put.png', '+' + koraci));
        const nove = duplikat ? [] : Kolekcije.noveKartice(statistika, koraci);
        if (!duplikat && statistika.nagradaPuta) {
            put.append(this.oznakaIshoda('kviz-dukati', 'Poznata mesta', 'assets/dukat-clay-3d.png',
                '+' + statistika.nagradaPuta));
        }
        for (const grad of nove) {
            put.append(this.oznakaIshoda('kviz-kartica', 'Nova kartica', grad.slika,
                PodesavanjaManager.formatirajTekst(grad.ime)));
        }
    },

    primiKrajMeca: function(podaci) {
        if (!this.sobaId || podaci.sobaId !== this.sobaId) return;
        // Predaja može preskočiti uobičajeni pregled poslednjeg odgovora.
        this.onemoguciUnosRunde();
        this.zaustaviTajmer();
        this.sakrijPauzuRunde();
        this.mecUToku = false;
        this.cekanjeUToku = false;
        const rezultati = Array.isArray(podaci.rezultati) ? podaci.rezultati : [];
        const ja = rezultati.find(rezultat => rezultat.playerId === this.igracId()) || {};
        const protivnik = rezultati.find(rezultat => rezultat.playerId !== this.igracId()) || {};
        const jeNereseno = podaci.pobednikPlayerIds?.length !== 1 &&
            (podaci.nereseno || ja.ukupnoPoena === protivnik.ukupnoPoena);
        const pobedio = podaci.pobednikPlayerIds?.includes(this.igracId());
        const naslov = jeNereseno ? 'Nerešeno!' : (pobedio ? 'Pobeda!' : 'Poraz');

        this.prikaziSekciju('kraj');
        window.Zvuci?.pusti(jeNereseno ? 'kraj' : pobedio ? 'pobeda' : 'poraz');
        document.querySelector('#kviz-kraj .kviz-result-scroll').scrollTop = 0;
        clearTimeout(this.tajmerPuta);
        this.postaviTekst('kviz-put', '');
        if (podaci.potvrdaPuta && ja.ukupnoPoena > 0) {
            this.postaviTekst('kviz-put', PodesavanjaManager.formatirajTekst('Put oko sveta · Čekam potvrdu…'));
            this.tajmerPuta = setTimeout(() => this.primiPotvrduPuta({ sobaId: podaci.sobaId }), 15000);
        }
        this.postaviTekst('kviz-final-moji', String(ja.ukupnoPoena || 0));
        this.postaviTekst('kviz-final-protivnik', String(protivnik.ukupnoPoena || 0));
        this.postaviTekst('kviz-result-title', naslov);
        const pobednik = document.getElementById('kviz-result-copy');
        pobednik.replaceChildren();
        if (!jeNereseno) {
            pobednik.append(this.oznakaIshoda('kviz-pobednik', 'Pobednik',
                this.izvorAvatara(pobedio ? this.mojAvatar : this.protivnik?.avatar),
                pobedio ? this.mojeIme : protivnik.ime || this.protivnik?.ime || 'Protivnik'));
        }
        this.postaviTekst('kviz-result-eyebrow', podaci.razlog === 'predaja' ? 'PROTIVNIK JE NAPUSTIO MEČ' : 'REZULTAT SEDAM RUNDI');
        this.postaviTekst('kviz-final-ja', this.mojeIme);
        this.postaviTekst('kviz-final-rival', protivnik.ime || this.protivnik?.ime || 'Protivnik');
        this.prikaziKrajnjuTabeluRundi();
        document.getElementById('kviz-kraj').dataset.ishod = jeNereseno ? 'nereseno' : pobedio ? 'pobeda' : 'poraz';
        this.pokreniAnimacijuKrajaMeca();
    },

    pokreniAnimacijuKrajaMeca: function() {
        const kraj = document.getElementById('kviz-kraj');
        if (!kraj) return;
        kraj.classList.remove('kviz-match-result-enter');
        void kraj.offsetWidth;
        kraj.classList.add('kviz-match-result-enter');
    },

    primiPredaju: function(podaci) {
        if (!this.sobaId || podaci.sobaId !== this.sobaId) return;
        this.primiKrajMeca({
            ...podaci,
            razlog: 'predaja',
            pobednikPlayerIds: [this.igracId()],
            rezultati: podaci.rezultati || [
                { playerId: this.igracId(), ime: this.mojeIme, ukupnoPoena: Number(document.getElementById('kviz-moji-poeni')?.textContent) || 0 },
                { playerId: this.protivnik?.playerId || 'protivnik', ime: this.protivnik?.ime || 'Igrač', ukupnoPoena: Number(document.getElementById('kviz-protivnik-poeni')?.textContent) || 0 }
            ]
        });
    },

    igrajPonovo: function() {
        const revans = this.prijateljski && this.protivnik;
        this.resetujPrikaz();
        if (revans) return KvizPoziv.posalji(revans);
        this.traziMec();
    },

    zatraziIzlazak: function() {
        if (!this.mecUToku) {
            this.nazadUMeni();
            return;
        }
        const potvrdi = () => this.nazadUMeni();
        if (typeof UIManager !== 'undefined' && typeof UIManager.prikaziPotvrdu === 'function') {
            UIManager.prikaziPotvrdu(
                'NAPUSTI DUEL?',
                'Sigurno želiš da izađeš? Aktuelni kviz će biti prekinut, a protivnik će dobiti pobedu.',
                potvrdi,
                'NAPUSTI IGRU',
                'NASTAVI IGRU',
                { oprez: true }
            );
            return;
        }
        if (window.confirm('Sigurno želiš da napustiš aktuelni duel?')) potvrdi();
    },

    nazadUMeni: function() {
        if (this.cekanjeUToku) this.otkaziCekanje();
        if (this.mecUToku && this.sobaId) {
            if (this.socket?.connected) this.socket.emit('kviz:napusti');
            else Game.odustaoOffline = this.sobaId;
        }
        this.resetujStanje();
        UIManager.prikaziEkran('main-menu');
    },

    resetujPrikaz: function() {
        this.resetujStanje();
        this.prikaziSekciju('lobi');
        this.prikaziCekanje(false);
        this.napraviPregledRundi();
        this.postaviStatus('', false);
        this.ocistiSadrzajRunde();
        const progress = document.getElementById('kviz-progress-fill');
        if (progress) progress.style.width = '0%';
    },

    resetujStanje: function() {
        this.skloniTastaturuKviza();
        this.zaustaviTajmer();
        this.zaustaviOdbrojavanjePocetka();
        this.sakrijUvodMeca(true);
        this.sakrijObavestenjeVeze();
        this.sakrijPauzuRunde();
        this.sobaId = null;
        this.cekanjeUToku = false;
        this.mecUToku = false;
        this.slanjeOdgovora = null;
        this.odgovorPoslat = false;
        this.indeksRunde = -1;
        this.indeksPitanja = -1;
        this.aktivnaRunda = null;
        this.krajRundeAt = 0;
        this.pocetakMecaAt = 0;
        this.protivnik = null;
        this.mojAvatar = 'atlas';
        this.rezultat = {};
        this.rezultatiPoRundama = {};
        this.informacijeRundi = {};
    },

    prikaziSekciju: function(naziv) {
        const sekcije = { lobi: 'kviz-lobi', igra: 'kviz-igra', kraj: 'kviz-kraj' };
        Object.entries(sekcije).forEach(([ime, id]) => {
            const sekcija = document.getElementById(id);
            if (sekcija) sekcija.hidden = ime !== naziv;
        });
        document.getElementById('kviz-round-info-icon').src = 'assets/knjiga-clay-3d.png';
        document.getElementById('kviz-round-info-btn').setAttribute('aria-label', 'Pravila kviza');
    },

    prikaziCekanje: function(ceka) {
        document.getElementById('kviz-prijatelj-btn').hidden = ceka;
        const dugme = document.getElementById('kviz-match-btn');
        const otkazi = document.getElementById('kviz-cancel-btn');
        if (dugme) {
            dugme.disabled = ceka;
            dugme.classList.toggle('searching', ceka);
        }
        if (otkazi) otkazi.hidden = !ceka;
        document.getElementById('kviz-runde').inert = ceka;
        document.getElementById('kviz-round-info-btn').disabled = ceka;
    },

    pokreniTajmer: function() {
        this.zaustaviTajmer();
        const osvezi = () => {
            const serverSada = typeof Game !== 'undefined' && typeof Game.serverSada === 'function' ? Game.serverSada() : Date.now();
            const preostalo = Math.max(0, Math.ceil((this.krajRundeAt - serverSada) / 1000));
            UIManager.azurirajTajmer(preostalo, 'kviz-tajmer');
            if (preostalo <= 0) {
                this.onemoguciUnosRunde();
                if (this.slanjeOdgovora || !this.odgovorPoslat) {
                    this.slanjeOdgovora = null;
                    this.postaviTekst('kviz-answer-status', 'Vreme je isteklo. Čekamo rezultat pitanja.');
                }
                this.zaustaviTajmer();
            }
        };
        osvezi();
        this.tajmer = setInterval(osvezi, 180);
    },

    pokreniOdbrojavanjePocetka: function() {
        this.zaustaviOdbrojavanjePocetka();
        document.getElementById('kviz-tajmer')?.classList.remove('vreme-istice', 'vreme-isteklo');
        const osvezi = () => {
            const preostalo = Math.max(0, Math.ceil((this.pocetakMecaAt - this.serverSada()) / 1000));
            this.postaviTekst('kviz-tajmer', String(preostalo));
            this.osveziUvodMeca(preostalo);
            if (preostalo <= 0) this.zaustaviOdbrojavanjePocetka();
        };
        osvezi();
        this.pocetakMecaTajmer = setInterval(osvezi, 120);
    },

    zaustaviOdbrojavanjePocetka: function() {
        if (this.pocetakMecaTajmer) clearInterval(this.pocetakMecaTajmer);
        this.pocetakMecaTajmer = null;
    },

    prikaziUvodMeca: function() {
        const overlay = document.getElementById('kviz-match-intro');
        if (!overlay) return;

        const mojeIme = this.mojeIme || 'Igrač';
        const protivnickoIme = this.protivnik?.ime || 'Igrač';
        this.postaviTekst('kviz-match-intro-moje-ime', mojeIme);
        this.postaviTekst('kviz-match-intro-protivnik-ime', protivnickoIme);

        const mojAvatar = document.getElementById('kviz-match-intro-moj-avatar');
        const protivnickiAvatar = document.getElementById('kviz-match-intro-protivnik-avatar');
        if (mojAvatar) mojAvatar.src = this.izvorAvatara(this.mojAvatar);
        if (protivnickiAvatar) protivnickiAvatar.src = this.izvorAvatara(this.protivnik?.avatar || 'atlas');

        clearTimeout(this.uvodMecaTajmer);
        overlay.classList.remove('is-closing', 'is-active');
        void overlay.offsetWidth;
        overlay.classList.add('is-active');
        overlay.setAttribute('aria-hidden', 'false');
        this.uvodMecaAktivan = true;
        const broj = document.getElementById('kviz-match-intro-broj');
        if (broj) broj.textContent = '';
        this.osveziUvodMeca(Math.max(0, Math.ceil((this.pocetakMecaAt - this.serverSada()) / 1000)));
    },

    osveziUvodMeca: function(preostalo) {
        if (!this.uvodMecaAktivan) return;
        const broj = document.getElementById('kviz-match-intro-broj');
        if (!broj) return;

        const tekst = preostalo > 0 ? String(Math.min(3, Math.max(1, Number(preostalo)))) : 'START';
        if (broj.textContent === tekst) return;
        broj.textContent = tekst;
        broj.setAttribute('aria-label', tekst === 'START' ? 'Duel počinje' : `Početak za ${tekst}`);
        broj.classList.remove('is-ticking');
        void broj.offsetWidth;
        broj.classList.add('is-ticking');
    },

    sakrijUvodMeca: function(odmah = false) {
        const overlay = document.getElementById('kviz-match-intro');
        this.uvodMecaAktivan = false;
        clearTimeout(this.uvodMecaTajmer);
        if (!overlay) return;

        if (odmah) {
            overlay.classList.remove('is-active', 'is-closing');
            overlay.setAttribute('aria-hidden', 'true');
            return;
        }

        overlay.classList.add('is-closing');
        this.uvodMecaTajmer = setTimeout(() => {
            overlay.classList.remove('is-active', 'is-closing');
            overlay.setAttribute('aria-hidden', 'true');
        }, 230);
    },

    zaustaviTajmer: function() {
        if (this.tajmer) clearInterval(this.tajmer);
        this.tajmer = null;
    },

    pokreniPauzaTajmer: function() {
        this.zaustaviPauzaTajmer();
        const osvezi = () => {
            const preostalo = Math.max(0, Math.ceil((this.nastavakAt - this.serverSada()) / 1000));
            this.postaviTekst('kviz-pauza-tajmer', String(preostalo));
            if (preostalo <= 0) this.zaustaviPauzaTajmer();
        };
        osvezi();
        this.pauzaTajmer = setInterval(osvezi, 180);
    },

    zaustaviPauzaTajmer: function() {
        if (this.pauzaTajmer) clearInterval(this.pauzaTajmer);
        this.pauzaTajmer = null;
    },

    serverSada: function() {
        return typeof Game !== 'undefined' && typeof Game.serverSada === 'function' ? Game.serverSada() : Date.now();
    },

    primiPrekidVeze: function() {
        if (!this.mecUToku && !this.cekanjeUToku) return;
        this.prikaziObavestenjeVeze('Veza je prekinuta. Pokušavamo ponovo da se povežemo…', true);
    },

    primiPovratakVeze: function() {
        if (this.mecUToku) this.prikaziObavestenjeVeze('Proveravamo stanje duela…', true);
    },

    obnoviMec(p) {
        const paket = this.slanjeOdgovora;
        const isto = this.sobaId === p.sobaId && p.pitanje && !p.pregled &&
            this.aktivnaRunda?.id === p.pitanje.runda.id && this.indeksRunde === p.pitanje.indeksRunde &&
            this.indeksPitanja === p.pitanje.indeksPitanja;
        UIManager.prikaziEkran('zemljopis-kviz-screen');
        if (!isto) this.primiPronadjenMec(p);
        this.sakrijObavestenjeVeze();
        for (const [k, v] of Object.entries(p.istorija || {})) {
            this.rezultatiPoRundama[k] = v.rezultati;
            this.informacijeRundi[k] = { tip: v.tip, naziv: v.naziv };
        }
        if (!p.pitanje) return;
        if (!isto) this.primiRundu(p.pitanje);
        else {
            this.krajRundeAt = p.pitanje.krajRundeAt;
            this.slanjeOdgovora = null;
        }
        this.osveziRezultateIgraca(Object.entries(p.zbir).map(([playerId,v]) => ({ playerId, ...v })));
        for (const trag of p.tragovi || []) this.primiTrag(trag);
        if (p.pregled) {
            if (p.pregled.indeksPitanja == null) this.primiRezultatRunde(p.pregled);
            else this.primiPitanjeZakljuceno(p.pregled);
        } else if (p.odgovor) {
            this.odgovorPoslat = true;
            this.onemoguciUnosRunde();
            this.postaviTekst('kviz-answer-status', 'Odgovor je primljen. Čekamo protivnika…');
        } else if (isto && paket && paket.pitanjeId === this.aktivnaRunda.id) {
            this.odgovorPoslat = false;
            this.posaljiOdgovor(paket.odgovor);
        }
    },

    prikaziObavestenjeVeze: function(tekst, upozorenje = false) {
        const obavestenje = document.getElementById('kviz-connection-notice');
        if (!obavestenje) return;
        clearTimeout(this.obavestenjeVezeTajmer);
        obavestenje.textContent = tekst;
        obavestenje.classList.toggle('is-warning', upozorenje);
        obavestenje.hidden = false;
        if (!upozorenje) {
            this.obavestenjeVezeTajmer = setTimeout(() => this.sakrijObavestenjeVeze(), 2600);
        }
    },

    sakrijObavestenjeVeze: function() {
        clearTimeout(this.obavestenjeVezeTajmer);
        this.obavestenjeVezeTajmer = null;
        const obavestenje = document.getElementById('kviz-connection-notice');
        if (!obavestenje) return;
        obavestenje.hidden = true;
        obavestenje.classList.remove('is-warning');
    },

    prikaziNapredak: function(redniBroj, ukupno) {
        const popuna = document.getElementById('kviz-progress-fill');
        const brojUkupno = Math.max(1, Number(ukupno) || 1);
        const brojZavrsenih = Math.max(0, Number(redniBroj) || 0);
        this.postaviTekst('kviz-redni-broj', brojZavrsenih ? `Runda ${this.indeksRunde + 1} / ${Object.keys(this.runde).length}` : '');
        this.postaviTekst('kviz-broj-pitanja', brojZavrsenih ? `Pitanje ${brojZavrsenih} / ${brojUkupno}` : '');
        if (popuna) popuna.style.width = `${Math.min(100, (brojZavrsenih / brojUkupno) * 100)}%`;
    },

    sadrzajRunde: function() {
        return document.getElementById('kviz-runda-sadrzaj');
    },

    ocistiSadrzajRunde: function() {
        this.sadrzajRunde()?.replaceChildren();
    },

    onemoguciUnosRunde: function() {
        this.skloniTastaturuKviza();
        this.sadrzajRunde()?.querySelectorAll('button, input, select, textarea').forEach(element => { element.disabled = true; });
    },

    skloniTastaturuKviza: function() {
        const aktivnoPolje = typeof KeyboardManager !== 'undefined' ? KeyboardManager.activeInput : null;
        if (aktivnoPolje?.closest('#zemljopis-kviz-screen')) KeyboardManager.hideKeyboard();
    },

    postaviStatus: function(tekst, greska) {
        const status = document.getElementById('kviz-status');
        if (!status) return;
        status.textContent = tekst;
        status.classList.toggle('error', Boolean(greska));
    },

    postaviTekst: function(id, tekst) {
        const element = document.getElementById(id);
        if (element) element.textContent = tekst;
    },

    igracId: function() {
        return typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.postavke?.playerId : null;
    },

    imeIgraca: function() {
        return typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.postavke?.nadimak || 'Igrač' : 'Igrač';
    }
};

KvizManager.init();
