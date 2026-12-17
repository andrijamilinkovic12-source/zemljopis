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
    aktivneSpojnice: null,
    spojniceTajmer: null,

    init: function() {
        if (this.inicijalizovano) return;
        this.inicijalizovano = true;
    },

    poveziSokete: function(socket) {
        if (!socket || this.socket === socket) return;
        this.socket = socket;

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

    traziMec: function() {
        if (typeof PodesavanjaManager !== 'undefined' && !PodesavanjaManager.zahtevajProfil()) return;
        if (!this.socket || !this.socket.connected) {
            this.postaviStatus('Povezivanje sa serverom još nije završeno. Pokušaj ponovo za trenutak.', true);
            return;
        }
        if (this.cekanjeUToku || this.mecUToku) return;

        this.cekanjeUToku = true;
        this.prikaziCekanje(true);
        this.postaviStatus('', false);

        this.socket.emit('kviz:traziMec', (odgovor = {}) => {
            if (odgovor.uspeh) return;
            this.cekanjeUToku = false;
            this.prikaziCekanje(false);
            this.postaviStatus(odgovor.poruka || 'Meč trenutno nije moguće pronaći.', true);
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
        clearTimeout(this.spojniceTajmer);
        this.spojniceTajmer = null;
        this.zaustaviOdbrojavanjePocetka();
        this.sakrijUvodMeca();
        this.sakrijObavestenjeVeze();
        this.sakrijPauzuRunde();
        this.vratiKvizNaPocetak();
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
            anagram: 'Složi slova — prvi tačan odgovor donosi +1.',
            uljez: 'Izaberi uljeza — prvi tačan odgovor donosi +1.',
            misterija: 'Pogodi pojam na osnovu tragova.',
            emoji: 'Prepoznaj pojam — prvi tačan odgovor donosi +1.',
            pikado: 'Položaj možeš da promeniš pre nego što zaključaš pin.'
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
        const banke = [];
        let redniBroj = 0;
        (runda.izazovi || []).forEach(izazov => {
            const kartica = this.napraviKarticuIzazova(forma, izazov.naziv);
            const uputstvo = document.createElement('p');
            uputstvo.className = 'kviz-match-instruction';
            uputstvo.textContent = 'Dodirni levi pojam, pa odgovarajući izmešani pojam desno.';
            const tabla = document.createElement('div');
            tabla.className = 'kviz-match-board';
            const levaKolona = document.createElement('div');
            levaKolona.className = 'kviz-match-column kviz-match-left-column';
            const naslovLevo = document.createElement('b');
            naslovLevo.className = 'kviz-match-bank-title';
            naslovLevo.textContent = 'LEVI POJMOVI';
            const lista = document.createElement('div');
            lista.className = 'kviz-match-rows';
            const banka = document.createElement('div');
            banka.className = 'kviz-match-column kviz-match-bank';
            const naslovBanke = document.createElement('b');
            naslovBanke.className = 'kviz-match-bank-title';
            naslovBanke.textContent = 'IZMEŠANI POJMOVI';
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
            banka.append(naslovBanke, izbori);
            banke.push(banka);
            levaKolona.append(naslovLevo, lista);
            tabla.append(levaKolona, banka);
            kartica.append(uputstvo, tabla);
            osveziIzbor();
        });
        this.aktivneSpojnice = { spojeno, redovi, banke };
        this.dodajDugmeZaSlanje(forma, 'POTVRDI SPAJANJE', () => this.posaljiOdgovor({ spojeno }));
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
        this.dodajDugmeZaSlanje(forma, 'PROVERI ANAGRAM', () => this.posaljiOdgovor({ tekstovi: odgovori.map(odgovor => odgovor.join('')) }));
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
            mapa.setAttribute('aria-label', `Postavi pin za grad ${izazov.grad} na mapi ${prikazMape.naziv}`);
            const slika = document.createElement('img');
            slika.src = `assets/${prikazMape.datoteka}`;
            slika.alt = `Nema mapa ${prikazMape.naziv}`;
            slika.draggable = false;
            const pin = document.createElement('span');
            pin.className = 'kviz-map-pin';
            pin.hidden = true;
            pin.setAttribute('aria-hidden', 'true');
            mapa.append(slika, pin);
            const status = document.createElement('p');
            status.className = 'kviz-map-status';
            status.textContent = 'Dodirni mapu da postaviš pin.';
            mapa.addEventListener('click', dogadjaj => {
                const okvir = slika.getBoundingClientRect();
                if (!okvir.width || !okvir.height) return;
                const x = Math.min(100, Math.max(0, ((dogadjaj.clientX - okvir.left) / okvir.width) * 100));
                const y = Math.min(100, Math.max(0, ((dogadjaj.clientY - okvir.top) / okvir.height) * 100));
                koordinate[indeks] = { x, y };
                this.postaviPin(pin, koordinate[indeks]);
                zakljucaj.disabled = !koordinate.every(Boolean);
                status.textContent = 'Pin je postavljen.';
            });
            kartica.append(mapa, status);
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
                    potvrdi.disabled = !indeksi.every(indeksIzbora => Number.isInteger(indeksIzbora));
                });
                lista.appendChild(dugme);
            });
            kartica.appendChild(lista);
        });
        const potvrdi = this.dodajDugmeZaSlanje(forma, 'POTVRDI ULJEZA', () => this.posaljiOdgovor({ indeksi }));
        potvrdi.disabled = true;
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

    dodajDugmeZaSlanje: function(forma, oznaka, akcija) {
        const dugme = document.createElement('button');
        dugme.type = 'button';
        dugme.className = 'kviz-round-submit';
        dugme.textContent = oznaka;
        dugme.addEventListener('click', akcija);
        forma.appendChild(dugme);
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
        this.odgovorPoslat = true;
        this.onemoguciUnosRunde();
        this.postaviTekst('kviz-answer-status', 'Odgovor je zaključan. Čekamo protivnika...');
        this.socket.emit('kviz:odgovori', {
            sobaId: this.sobaId,
            indeksRunde: this.indeksRunde,
            indeksPitanja: this.indeksPitanja,
            odgovor
        });
    },

    primiPitanjeZakljuceno: function(podaci) {
        if (
            !this.mecUToku
            || podaci.sobaId !== this.sobaId
            || Number(podaci.indeksRunde) !== this.indeksRunde
            || Number(podaci.indeksPitanja) !== this.indeksPitanja
        ) return;
        this.zaustaviTajmer();
        this.odgovorPoslat = true;
        this.onemoguciUnosRunde();
        const rezultati = Array.isArray(podaci.rezultati) ? podaci.rezultati : [];
        this.osveziRezultateIgraca(rezultati);
        const mojRezultat = rezultati.find(rezultat => rezultat.playerId === this.igracId()) || {};
        const protivnickiRezultat = rezultati.find(rezultat => rezultat.playerId !== this.igracId()) || {};
        this.prikaziPauzuPodpitanja(podaci, mojRezultat, protivnickiRezultat);
    },

    primiRezultatRunde: function(podaci) {
        if (!this.mecUToku || podaci.sobaId !== this.sobaId || Number(podaci.indeksRunde) !== this.indeksRunde) return;
        this.zaustaviTajmer();
        this.vratiKvizNaPocetak();
        this.odgovorPoslat = true;
        this.onemoguciUnosRunde();

        const rezultati = Array.isArray(podaci.rezultati) ? podaci.rezultati : [];
        this.osveziRezultateIgraca(rezultati);
        this.rezultatiPoRundama[Number(podaci.indeksRunde)] = rezultati;
        this.informacijeRundi[Number(podaci.indeksRunde)] = { tip: podaci.tip, naziv: podaci.naziv };

        const mojRezultat = rezultati.find(rezultat => rezultat.playerId === this.igracId()) || {};
        const protivnickiRezultat = rezultati.find(rezultat => rezultat.playerId !== this.igracId()) || {};
        const poruka = podaci.tip === 'brzopotezne'
            ? 'Poeni su sabrani nakon sve četiri oblasti.'
            : (podaci.tip === 'spojnice'
                ? `Tačno spojenih: ${mojRezultat.tacnih || 0}. Osvojeno: +${mojRezultat.poeniRunde || 0}.`
                : this.porukaRezultataRunde(mojRezultat, podaci));
        const prikaziPauzu = () => {
            this.postaviTekst('kviz-answer-status', poruka);
            this.prikaziPauzuRunde(podaci, mojRezultat, protivnickiRezultat, poruka);
        };
        prikaziPauzu();
    },

    prikaziIshodSpajnica: function(resenje) {
        const aktivne = this.aktivneSpojnice;
        const parovi = Array.isArray(resenje?.parovi) ? resenje.parovi : [];
        if (!aktivne || parovi.length === 0) return;
        aktivne.banke.forEach(banka => { banka.hidden = true; });
        aktivne.redovi.forEach((stavka, indeks) => {
            const tacanPar = parovi[indeks]?.desno || '';
            const izabraniPar = aktivne.spojeno[indeks] || '';
            const tacno = Boolean(izabraniPar) && izabraniPar === tacanPar;
            stavka.red.classList.remove('active');
            stavka.red.classList.add('revealed', tacno ? 'correct' : 'incorrect');
            stavka.levo.disabled = true;
            stavka.odgovor.disabled = true;
            stavka.odgovor.replaceChildren();
            const izabrano = document.createElement('span');
            izabrano.className = tacno ? 'kviz-match-result-correct' : 'kviz-match-result-wrong';
            izabrano.textContent = izabraniPar || 'NIJE SPOJENO';
            stavka.odgovor.appendChild(izabrano);
            if (!tacno) {
                const strelica = document.createElement('span');
                strelica.className = 'kviz-match-result-arrow';
                strelica.textContent = '→';
                const ispravno = document.createElement('strong');
                ispravno.className = 'kviz-match-result-correct';
                ispravno.textContent = tacanPar;
                stavka.odgovor.append(strelica, ispravno);
            }
        });
    },

    zakaziRezultatSpajnica: function(akcija) {
        clearTimeout(this.spojniceTajmer);
        this.spojniceTajmer = setTimeout(() => {
            this.spojniceTajmer = null;
            akcija();
        }, 1800);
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

    prikaziPovratneInformacije: function(podaci) {
        const okvir = document.getElementById('kviz-pauza-povratna');
        if (!okvir) return false;
        const igraci = Array.isArray(podaci.povratneInformacije) ? podaci.povratneInformacije : [];
        okvir.replaceChildren();
        if (igraci.length === 0) {
            okvir.hidden = true;
            return false;
        }
        const naslov = document.createElement('p');
        naslov.className = 'kviz-feedback-title';
        naslov.textContent = 'KAKO STE ODGOVORILI';
        const mreza = document.createElement('div');
        mreza.className = 'kviz-feedback-players';
        igraci.sort((prvi, drugi) => Number(drugi.playerId === this.igracId()) - Number(prvi.playerId === this.igracId())).forEach(igrac => {
            const kartica = document.createElement('article');
            kartica.className = `kviz-feedback-player${igrac.playerId === this.igracId() ? ' mine' : ''}`;
            const zaglavlje = document.createElement('div');
            zaglavlje.className = 'kviz-feedback-player-head';
            const ime = document.createElement('b');
            ime.textContent = igrac.ime
                || (igrac.playerId === this.igracId() ? this.mojeIme : this.protivnik?.ime)
                || 'Igrač';
            const poeni = document.createElement('span');
            poeni.textContent = `+${Number(igrac.poeni) || 0}`;
            zaglavlje.append(ime, poeni);
            const stavke = document.createElement('div');
            stavke.className = 'kviz-feedback-items';
            (igrac.stavke || []).forEach(stavka => {
                const element = document.createElement('div');
                const tacno = Boolean(stavka.tacno);
                element.className = `kviz-feedback-item ${tacno ? 'correct' : 'incorrect'}`;
                const ikona = document.createElement('i');
                ikona.className = tacno ? 'potvrdi-ikona' : 'otkazi-ikona';
                ikona.setAttribute('role', 'img');
                ikona.setAttribute('aria-label', tacno ? 'Tačno' : 'Netačno');
                if (stavka.oznaka) {
                    const oznaka = document.createElement('span');
                    oznaka.textContent = stavka.oznaka;
                    element.appendChild(oznaka);
                }
                const odgovor = document.createElement('b');
                odgovor.textContent = (tacno ? this.nazivZaResenje(stavka.odgovor) : stavka.odgovor) || '—';
                if (tacno) this.dodajOznakuGrada(odgovor, stavka.resenje || stavka.odgovor);
                element.append(ikona, odgovor);
                if (!tacno && stavka.resenje) {
                    const strelica = document.createElement('em');
                    strelica.textContent = '→';
                    const resenje = document.createElement('strong');
                    resenje.textContent = this.nazivZaResenje(stavka.resenje);
                    this.dodajOznakuGrada(resenje, stavka.resenje);
                    element.append(strelica, resenje);
                }
                stavke.appendChild(element);
            });
            kartica.append(zaglavlje, stavke);
            mreza.appendChild(kartica);
        });
        okvir.append(naslov, mreza);
        okvir.hidden = false;
        return true;
    },

    runde: {
        brzopotezne: {
            naziv: 'BRZOPOTEZNE TROJKE', kratko: 'Trojke', slika: 'munja-clay-3d.png', varijanta: 'speed',
            objasnjenje: 'U svakoj od četiri oblasti upiši tri različita pojma. Svaki tačan pojam donosi bod, a pojam koji protivnik nema donosi bonus.'
        },
        spojnice: {
            naziv: 'GEOGRAFSKE SPOJNICE', kratko: 'Spojnice', slika: 'kviz-spojnice-clay-3d.png', varijanta: 'links',
            objasnjenje: 'Poveži pojmove iz dve kolone. Isti zadatak rešavate istovremeno, a svaki tačno spojen par donosi bod.'
        },
        anagram: {
            naziv: 'MUTNA VODA', kratko: 'Mutna voda', slika: 'kviz-voda-clay-3d.png', varijanta: 'water',
            objasnjenje: 'Složi ispretumbana slova u tačan pojam. Prvi tačan odgovor osvaja +1 bonus za brzinu.'
        },
        uljez: {
            naziv: 'PRONAĐI ULJEZA', kratko: 'Uljez', slika: 'splash-predmet-detail.png', varijanta: 'odd',
            objasnjenje: 'Od četiri ponuđena pojma pronađi onaj koji ne pripada istoj grupi kao ostala tri. Prvi tačan odgovor osvaja +1 bonus za brzinu.'
        },
        misterija: {
            naziv: 'KO SAM JA?', kratko: 'Ko sam ja?', slika: 'upitnik-clay-3d.png', varijanta: 'mystery',
            objasnjenje: 'Pogodi pojam na osnovu tragova. Raniji pogodak donosi više poena.'
        },
        emoji: {
            naziv: 'EMODŽI GEOGRAFIJA', kratko: 'Emodži', slika: 'kviz-emoji-clay-3d.png', varijanta: 'emoji',
            objasnjenje: 'Pročitaj emodžije kao tragove i upiši pojam koji predstavljaju. Prvi tačan odgovor osvaja +1 bonus za brzinu.'
        },
        pikado: {
            naziv: 'GEOGRAFSKI PIKADO', kratko: 'Geografski pikado', slika: 'pin-meta-clay-3d.png', varijanta: 'dart',
            objasnjenje: 'Postavi pin što bliže traženom mestu na karti. Što si bliže, osvajaš više poena.'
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
        const pravila = opis?.objasnjenje || 'Za duel je potreban jedan token po igraču. Oba igrača rešavaju iste zadatke u sedam rundi. Pošalji odgovor pre isteka vremena. U finalu postavi pin što bliže traženom mestu. Pobeđuje igrač sa više poena.';
        UIManager.prikaziObavestenje(naslov, pravila, null, 'RAZUMEM');
    },

    postaviIkonuRunde: function(element, opis, dodatnaKlasa = '') {
        if (!element) return;
        element.className = `${dodatnaKlasa} kviz-round-icon--${opis.varijanta}`.trim();
        element.querySelector('i')?.remove();
        let slika = element.querySelector('.kviz-round-icon-image');
        if (!slika) {
            slika = document.createElement('img');
            slika.className = 'kviz-round-icon-image';
            slika.alt = '';
            slika.setAttribute('aria-hidden', 'true');
            slika.draggable = false;
            element.prepend(slika);
        }
        slika.src = `assets/${opis.slika}`;
    },

    postaviIkoneRunde: function(tip, naziv) {
        const opis = this.opisRunde(tip, naziv);
        this.postaviIkonuRunde(document.getElementById('kviz-pauza-igra-ikona'), opis, 'kviz-round-icon');
        this.postaviIkonuRunde(document.getElementById('kviz-pauza-moja-ikona'), opis, 'kviz-break-score-icon');
        this.postaviIkonuRunde(document.getElementById('kviz-pauza-protivnik-ikona'), opis, 'kviz-break-score-icon');
        const watermarkIkona = document.getElementById('kviz-pauza-watermark-ikona');
        if (watermarkIkona) watermarkIkona.src = `assets/${opis.slika}`;
        this.postaviTekst('kviz-pauza-igra-naziv', opis.naziv);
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

    napraviZaglavljeTabeleIgraca: function({ ime, avatar, moje = false }) {
        const igrac = document.createElement('article');
        igrac.className = `kviz-scoreboard-player${moje ? ' mine' : ''}`;
        const slika = document.createElement('img');
        slika.src = this.izvorAvatara(avatar);
        slika.alt = '';
        slika.draggable = false;
        const tekst = document.createElement('div');
        const naziv = document.createElement('b');
        naziv.textContent = ime || (moje ? this.mojeIme : this.protivnik?.ime) || 'Igrač';
        tekst.append(naziv);
        igrac.append(slika, tekst);
        return igrac;
    },

    prikaziAnimiranuTabeluRundi: function(mojTrenutniRezultat = {}, protivnickiTrenutniRezultat = {}) {
        const tabela = document.getElementById('kviz-pauza-tabela');
        if (!tabela) return;
        const indeksi = Object.keys(this.rezultatiPoRundama).map(Number).sort((a, b) => a - b);
        if (indeksi.length === 0) {
            tabela.hidden = true;
            return;
        }

        tabela.replaceChildren();
        tabela.style.setProperty('--broj-rundi', String(indeksi.length));
        tabela.style.setProperty('--ukupno-odlaganje', `${360 + indeksi.length * 78}ms`);
        tabela.classList.remove('kviz-scoreboard-dense', 'kviz-scoreboard-compact');
        const zaglavlje = document.createElement('div');
        zaglavlje.className = 'kviz-scoreboard-players';
        zaglavlje.append(
            this.napraviZaglavljeTabeleIgraca({
                ime: mojTrenutniRezultat.ime || this.mojeIme,
                avatar: this.mojAvatar,
                moje: true
            }),
            Object.assign(document.createElement('span'), { className: 'kviz-scoreboard-versus', textContent: 'PO RUNDAMA' }),
            this.napraviZaglavljeTabeleIgraca({
                ime: protivnickiTrenutniRezultat.ime || this.protivnik?.ime || 'Igrač',
                avatar: this.protivnik?.avatar || 'atlas'
            })
        );

        const redovi = document.createElement('div');
        redovi.className = 'kviz-scoreboard-rows';
        indeksi.forEach((indeks, redniBroj) => {
            const rezultati = this.rezultatiPoRundama[indeks] || [];
            const podaciRunde = this.informacijeRundi[indeks] || {};
            const opis = this.opisRunde(podaciRunde.tip, podaciRunde.naziv);
            const ja = rezultati.find(rezultat => rezultat.playerId === this.igracId()) || {};
            const protivnik = rezultati.find(rezultat => rezultat.playerId !== this.igracId()) || {};
            const red = document.createElement('article');
            red.className = `kviz-scoreboard-row${redniBroj === indeksi.length - 1 ? ' latest' : ''}`;
            red.style.setProperty('--ulaz-odlaganje', `${300 + redniBroj * 78}ms`);
            red.setAttribute('aria-label', `Runda ${indeks + 1}, ${opis.naziv}: ${Number(ja.poeniRunde) || 0} prema ${Number(protivnik.poeniRunde) || 0}`);
            const mojiPoeni = document.createElement('b');
            mojiPoeni.className = 'kviz-scoreboard-points mine';
            mojiPoeni.textContent = `+${Number(ja.poeniRunde) || 0}`;
            const ikona = document.createElement('div');
            ikona.className = `kviz-scoreboard-round-icon kviz-round-icon--${opis.varijanta}`;
            ikona.title = `Runda ${indeks + 1}: ${opis.naziv}`;
            const slika = document.createElement('img');
            slika.src = `assets/${opis.slika}`;
            slika.alt = '';
            slika.draggable = false;
            ikona.appendChild(slika);
            const protivnickiPoeni = document.createElement('b');
            protivnickiPoeni.className = 'kviz-scoreboard-points rival';
            protivnickiPoeni.textContent = `+${Number(protivnik.poeniRunde) || 0}`;
            red.append(mojiPoeni, ikona, protivnickiPoeni);
            redovi.appendChild(red);
        });

        const ukupno = document.createElement('div');
        ukupno.className = 'kviz-scoreboard-total-row';
        ukupno.append(
            Object.assign(document.createElement('b'), { textContent: String(Number(mojTrenutniRezultat.ukupnoPoena) || 0) }),
            Object.assign(document.createElement('span'), { textContent: 'UKUPNO' }),
            Object.assign(document.createElement('b'), { textContent: String(Number(protivnickiTrenutniRezultat.ukupnoPoena) || 0) })
        );
        tabela.append(zaglavlje, redovi, ukupno);
        tabela.hidden = false;
        tabela.classList.remove('is-animating');
        void tabela.offsetWidth;
        tabela.classList.add('is-animating');
    },

    sakrijAnimiranuTabeluRundi: function() {
        const tabela = document.getElementById('kviz-pauza-tabela');
        if (!tabela) return;
        tabela.hidden = true;
        tabela.classList.remove('is-animating');
    },

    prikaziKrajnjuTabeluRundi: function() {
        const tabela = document.getElementById('kviz-final-rounds');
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
            red.style.setProperty('--kviz-final-delay', `${260 + redniBroj * 60}ms`);
            red.setAttribute('aria-label', `Runda ${indeks + 1}, ${opis.naziv}: ${Number(ja.poeniRunde) || 0} prema ${Number(protivnik.poeniRunde) || 0}`);
            const ikona = new Image();
            ikona.src = 'assets/' + opis.slika;
            ikona.alt = '';
            const naziv = document.createElement('span');
            naziv.className = 'kviz-final-round-name';
            naziv.textContent = this.runde[podaciRunde.tip]?.kratko || opis.naziv;
            const moji = document.createElement('b');
            moji.textContent = Number(ja.poeniRunde) || 0;
            const njihovi = document.createElement('b');
            njihovi.textContent = Number(protivnik.poeniRunde) || 0;
            red.append(moji, ikona, naziv, njihovi);
            tabela.appendChild(red);
        });
    },

    pokreniAnimacijuRezultata: function(faza, klasa = '') {
        const pauza = document.getElementById('kviz-pauza-runde');
        if (!pauza) return;
        pauza.classList.remove(
            'kviz-score-animate',
            'kviz-pause-question',
            'kviz-pause-round',
            'kviz-brzopotezne-score',
            'kviz-brzopotezne-final',
            'kviz-spojnice-score',
            'kviz-spojnice-final'
        );
        if (klasa) pauza.classList.add(klasa);
        if (faza) pauza.classList.add(`kviz-pause-${faza}`);
        void pauza.offsetWidth;
        pauza.classList.add('kviz-score-animate');
    },

    postaviOznakePauze: function({ obrva, mojaOznaka, protivnickaOznaka, ukupnoOznaka, prikaziLogo = false }) {
        this.postaviTekst('kviz-pauza-obrva', obrva);
        this.postaviTekst('kviz-pauza-moji-oznaka', mojaOznaka);
        this.postaviTekst('kviz-pauza-protivnik-oznaka', protivnickaOznaka);
        this.postaviTekst('kviz-pauza-ukupno-oznaka', ukupnoOznaka);
        const logo = document.getElementById('kviz-pauza-igra-logo');
        if (logo) logo.hidden = !prikaziLogo;
    },

    prikaziPauzuPodpitanja: function(podaci, mojRezultat, protivnickiRezultat) {
        const pauza = document.getElementById('kviz-pauza-runde');
        if (!pauza) return;
        pauza.classList.remove('kviz-show-round-scoreboard');
        pauza.classList.add('kviz-podpitanje-pauza');
        pauza.dataset.kvizTip = podaci.tip || '';
        this.sakrijAnimiranuTabeluRundi();
        const redniBroj = (Number(podaci.indeksPitanja) || 0) + 1;
        const ukupno = Number(podaci.ukupnoPitanja) || 4;
        const brzo = podaci.tip === 'brzopotezne';
        const oznaka = brzo ? 'OBLAST' : (podaci.tip === 'spojnice' ? 'SPOJNICA' : 'PITANJE');
        const opis = this.opisRunde(podaci.tip, this.aktivnaRunda?.naziv || podaci.naziv);
        const pitanje = document.getElementById('kviz-pauza-pitanje');
        const napredak = document.getElementById('kviz-pauza-napredak');
        const napredakFill = document.getElementById('kviz-pauza-napredak-fill');
        if (pitanje) {
            pitanje.textContent = this.aktivnaRunda?.pitanje || 'Odgovor je zabeležen.';
            pitanje.hidden = false;
        }
        if (napredak) napredak.hidden = false;
        if (napredakFill) napredakFill.style.width = `${Math.round((redniBroj / ukupno) * 100)}%`;
        this.postaviIkoneRunde(podaci.tip, this.aktivnaRunda?.naziv);
        const imaPovratnuInformaciju = this.prikaziPovratneInformacije(podaci);
        pauza.classList.toggle('kviz-question-has-feedback', imaPovratnuInformaciju);
        this.postaviOznakePauze({
            obrva: '',
            mojaOznaka: '',
            protivnickaOznaka: '',
            ukupnoOznaka: ''
        });
        this.postaviTekst('kviz-pauza-naslov', opis.naziv);
        this.postaviTekst('kviz-pauza-podnaslov', `${oznaka} ${redniBroj}/${ukupno} · ${this.aktivnaRunda?.kategorija || 'ZEMLJOPIS'}`);
        this.postaviTekst('kviz-pauza-moji-runda', `+${Number(mojRezultat.poeniOblasti) || 0}`);
        this.postaviTekst('kviz-pauza-protivnik-runda', `+${Number(protivnickiRezultat.poeniOblasti) || 0}`);
        this.postaviTekst('kviz-pauza-ukupno', `${Number(mojRezultat.ukupnoPoena) || 0} : ${Number(protivnickiRezultat.ukupnoPoena) || 0}`);
        this.postaviTekst('kviz-pauza-poruka', '');
        this.postaviTekst('kviz-pauza-nastavak', 'SLEDEĆE PITANJE ZA');
        this.prikaziSazetakDveRunde(false);
        this.nastavakAt = Number(podaci.nastavakAt) || 0;
        pauza.hidden = false;
        document.getElementById('kviz-igra')?.classList.add('kviz-round-paused');
        this.pokreniAnimacijuRezultata(
            'question',
            brzo ? 'kviz-brzopotezne-score' : (podaci.tip === 'spojnice' ? 'kviz-spojnice-score' : '')
        );
        this.pokreniPauzaTajmer();
    },

    prikaziSazetakDveRunde: function(prikazi) {
        const okvir = document.getElementById('kviz-pauza-sazetak-rundi');
        if (!okvir) return;
        if (!prikazi) {
            okvir.hidden = true;
            return;
        }
        const rezultatRunde = indeksRunde => {
            const rezultati = this.rezultatiPoRundama[indeksRunde] || [];
            const ja = rezultati.find(rezultat => rezultat.playerId === this.igracId()) || {};
            const protivnik = rezultati.find(rezultat => rezultat.playerId !== this.igracId()) || {};
            return `${Number(ja.poeniRunde) || 0} : ${Number(protivnik.poeniRunde) || 0}`;
        };
        this.postaviTekst('kviz-pauza-runda-1', rezultatRunde(0));
        this.postaviTekst('kviz-pauza-runda-2', rezultatRunde(1));
        okvir.hidden = false;
    },

    prikaziPauzuRunde: function(podaci, mojRezultat, protivnickiRezultat, poruka) {
        const pauza = document.getElementById('kviz-pauza-runde');
        if (!pauza) return;
        pauza.classList.remove('kviz-podpitanje-pauza');
        pauza.classList.remove('kviz-question-has-feedback');
        delete pauza.dataset.kvizTip;
        const pitanjePauze = document.getElementById('kviz-pauza-pitanje');
        const napredakPauze = document.getElementById('kviz-pauza-napredak');
        if (pitanjePauze) pitanjePauze.hidden = true;
        if (napredakPauze) napredakPauze.hidden = true;
        const poslednje = Boolean(podaci.poslednje);
        const brzo = podaci.tip === 'brzopotezne';
        const spojnice = podaci.tip === 'spojnice';
        this.postaviIkoneRunde(podaci.tip, podaci.naziv);
        this.prikaziPovratneInformacije(podaci);
        this.postaviOznakePauze(brzo ? {
            obrva: 'KONAČAN REZULTAT PRVE IGRE',
            mojaOznaka: '',
            protivnickaOznaka: '',
            ukupnoOznaka: 'UKUPNO U MEČU',
            prikaziLogo: false
        } : {
            obrva: 'REZULTAT RUNDE',
            mojaOznaka: '',
            protivnickaOznaka: '',
            ukupnoOznaka: 'UKUPNO',
            prikaziLogo: false
        });
        const brojSpojnica = Number(podaci.ukupnoPitanja) || 2;
        this.postaviTekst('kviz-pauza-naslov', brzo
            ? 'SVE 4 OBLASTI SU ZAVRŠENE'
            : (spojnice ? `SVE ${brojSpojnica} SPOJNICE SU ZAVRŠENE` : (poslednje ? 'POSLEDNJA RUNDA JE ZAVRŠENA' : `RUNDA ${Number(podaci.indeksRunde) + 1} JE ZAVRŠENA`)));
        this.postaviTekst('kviz-pauza-podnaslov', podaci.naziv || 'Zemljopis kviz');
        this.postaviTekst('kviz-pauza-moji-runda', `+${Number(mojRezultat.poeniRunde) || 0}`);
        this.postaviTekst('kviz-pauza-protivnik-runda', `+${Number(protivnickiRezultat.poeniRunde) || 0}`);
        this.postaviTekst('kviz-pauza-ukupno', `${Number(mojRezultat.ukupnoPoena) || 0} : ${Number(protivnickiRezultat.ukupnoPoena) || 0}`);
        this.postaviTekst('kviz-pauza-poruka', poruka);
        this.postaviTekst('kviz-pauza-nastavak', poslednje ? 'KONAČAN REZULTAT ZA' : (brzo ? 'SLEDEĆA IGRA ZA' : 'SLEDEĆA RUNDA ZA'));
        this.prikaziSazetakDveRunde(false);
        this.prikaziAnimiranuTabeluRundi(mojRezultat, protivnickiRezultat);
        this.nastavakAt = Number(podaci.nastavakAt) || 0;
        pauza.hidden = false;
        pauza.classList.add('kviz-show-round-scoreboard');
        document.getElementById('kviz-igra')?.classList.add('kviz-round-paused');
        this.pokreniAnimacijuRezultata(
            'round',
            brzo ? 'kviz-brzopotezne-final' : (spojnice ? 'kviz-spojnice-final' : '')
        );
        this.pokreniPauzaTajmer();
    },

    sakrijPauzuRunde: function() {
        this.zaustaviPauzaTajmer();
        this.nastavakAt = 0;
        const pauza = document.getElementById('kviz-pauza-runde');
        if (pauza) pauza.hidden = true;
        if (pauza) pauza.classList.remove('kviz-podpitanje-pauza', 'kviz-question-has-feedback');
        if (pauza) delete pauza.dataset.kvizTip;
        const pitanjePauze = document.getElementById('kviz-pauza-pitanje');
        const napredakPauze = document.getElementById('kviz-pauza-napredak');
        if (pitanjePauze) pitanjePauze.hidden = true;
        if (napredakPauze) napredakPauze.hidden = true;
        if (pauza) pauza.classList.remove(
            'kviz-score-animate',
            'kviz-pause-question',
            'kviz-pause-round',
            'kviz-brzopotezne-score',
            'kviz-brzopotezne-final',
            'kviz-spojnice-score',
            'kviz-spojnice-final'
        );
        const logo = document.getElementById('kviz-pauza-igra-logo');
        if (logo) logo.hidden = true;
        this.prikaziSazetakDveRunde(false);
        this.sakrijAnimiranuTabeluRundi();
        if (pauza) pauza.classList.remove('kviz-show-round-scoreboard');
        document.getElementById('kviz-igra')?.classList.remove('kviz-round-paused');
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

    porukaRezultataRunde: function(mojRezultat, podaci) {
        if (!mojRezultat.poslat) return 'Vreme je isteklo pre slanja odgovora.';
        const bonusBrzine = Number(mojRezultat.bonusBrzina) ? ' + bonus za brzinu!' : '';
        if (podaci.tip === 'brzopotezne') {
            const bonus = Number(mojRezultat.bonus) ? ' + bonus za originalnost!' : '';
            return `Tačnih pojmova: ${mojRezultat.tacnih || 0}. Osvojeno: +${mojRezultat.poeniRunde || 0}.${bonus}`;
        }
        if (podaci.tip === 'pikado') {
            const udaljenost = typeof mojRezultat.udaljenost === 'number' ? ` Udaljenost pina: ${mojRezultat.udaljenost}.` : '';
            return mojRezultat.tacno
                ? `Odličan pogodak! Osvojeno: +${mojRezultat.poeniRunde || 0}.${udaljenost}`
                : `Pin je predaleko za poene.${udaljenost}`;
        }
        return mojRezultat.tacno
            ? `Tačno! Osvojeno: +${mojRezultat.poeniRunde || 0}.${bonusBrzine}`
            : 'Ovog puta odgovor nije tačan.';
    },

    prikaziResenjeRunde: function(tip, resenje) {
        const kontejner = this.sadrzajRunde();
        if (!kontejner) return;
        kontejner.querySelector('.kviz-round-solution')?.remove();
        const okvir = document.createElement('div');
        okvir.className = 'kviz-round-solution';
        const naslov = document.createElement('b');
        naslov.textContent = 'REŠENJE';
        const tekst = document.createElement('span');

        if (tip === 'brzopotezne') {
            tekst.textContent = 'Prihvaćeni pojmovi: ';
            (resenje.prihvaceni || []).forEach((naziv, i) => {
                tekst.append((i ? ', ' : '') + this.nazivZaResenje(naziv));
                this.dodajOznakuGrada(tekst, naziv);
            });
            tekst.append('.');
        }
        else if (tip === 'spojnice') tekst.textContent = (resenje.parovi || []).map(par => `${par.levo} — ${par.desno}`).join(' · ');
        else if (tip === 'uljez') tekst.textContent = `${resenje.uljez || ''}. ${resenje.objasnjenje || ''}`;
        else if (tip === 'misterija' || tip === 'emoji' || tip === 'anagram') {
            tekst.textContent = `Odgovor: ${this.nazivZaResenje(resenje.odgovor) || ''}`;
            this.dodajOznakuGrada(tekst, resenje.odgovor);
            tekst.append('.');
        }
        else if (tip === 'pikado') {
            tekst.textContent = `Zlatni pin pokazuje gde se nalazi ${resenje.grad || 'traženo mesto'}.`;
            const mapa = kontejner.querySelector('.kviz-map-picker');
            if (mapa && resenje.cilj) {
                mapa.querySelector('.kviz-map-target')?.remove();
                const cilj = document.createElement('span');
                cilj.className = 'kviz-map-target';
                this.postaviPin(cilj, resenje.cilj);
                cilj.setAttribute('aria-label', `Tačna lokacija: ${resenje.grad || ''}`);
                mapa.appendChild(cilj);
            }
        }
        okvir.append(naslov, tekst);
        kontejner.appendChild(okvir);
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
        podatak.textContent = vrednost;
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
            'assets/put-oko-sveta-clay-3d-navy-v2.png', '+' + koraci));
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
        const ikona = document.getElementById('kviz-result-icon');
        if (ikona) ikona.classList.toggle('loss', !jeNereseno && !pobedio);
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
        this.resetujPrikaz();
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
                'NASTAVI IGRU'
            );
            return;
        }
        if (window.confirm('Sigurno želiš da napustiš aktuelni duel?')) potvrdi();
    },

    nazadUMeni: function() {
        if (this.cekanjeUToku) this.otkaziCekanje();
        if (this.mecUToku && this.sobaId) this.socket?.emit('kviz:napusti');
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
        this.zaustaviTajmer();
        this.zaustaviOdbrojavanjePocetka();
        this.sakrijUvodMeca(true);
        this.sakrijObavestenjeVeze();
        this.sakrijPauzuRunde();
        this.sobaId = null;
        this.cekanjeUToku = false;
        this.mecUToku = false;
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
        this.aktivneSpojnice = null;
        clearTimeout(this.spojniceTajmer);
        this.spojniceTajmer = null;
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
            this.postaviTekst('kviz-tajmer', String(preostalo));
            if (preostalo <= 0) {
                this.onemoguciUnosRunde();
                if (!this.odgovorPoslat) this.postaviTekst('kviz-answer-status', 'Vreme je isteklo. Čekamo rezultat runde...');
                this.zaustaviTajmer();
            }
        };
        osvezi();
        this.tajmer = setInterval(osvezi, 180);
    },

    pokreniOdbrojavanjePocetka: function() {
        this.zaustaviOdbrojavanjePocetka();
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
        if (!this.mecUToku && !this.cekanjeUToku) return;
        const aktivanMec = this.mecUToku;
        this.resetujPrikaz();
        this.postaviStatus(
            aktivanMec
                ? 'Prethodni duel je prekinut zbog prekida veze. Spreman/na si za novi duel.'
                : 'Veza je vraćena. Spreman/na si za novi duel.',
            false
        );
        this.prikaziObavestenjeVeze(
            aktivanMec
                ? 'Veza je vraćena. Prethodni duel je prekinut zbog prekida veze.'
                : 'Veza je vraćena. Možeš ponovo da potražiš duel.'
        );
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
        this.sadrzajRunde()?.querySelectorAll('button, input, select, textarea').forEach(element => { element.disabled = true; });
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
