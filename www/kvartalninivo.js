// kvartalninivo.js - Put oko sveta i Dvorana slavnih povezani sa serverom

const KvartalniNivoManager = {
    // Tvoja lična statistika
    statistika: {
        sezonskiPojmovi: 0,
        svaVremenaPojmovi: 0
    },

    // Gradovi su dati redom duž etape kao geografska dužina, širina i ime.
    nivoi: [
        {
            id: 0, ime: "Evropa", min: 0, max: 999, boja: "#74b9ff",
            gradovi: [
                [-5.99,37.39,"Sevilja"], [-3.70,40.42,"Madrid"], [-2.93,43.26,"Bilbao"],
                [2.35,48.86,"Pariz"], [-0.13,51.51,"London"], [4.90,52.37,"Amsterdam"],
                [13.40,52.52,"Berlin"], [14.44,50.08,"Prag"], [16.37,48.21,"Beč"],
                [19.04,47.50,"Budimpešta"], [20.45,44.79,"Beograd"], [23.32,42.70,"Sofija"],
                [28.98,41.01,"Istanbul"]
            ]
        },
        {
            id: 1, ime: "Azija", min: 1000, max: 2499, boja: "#f5af19",
            gradovi: [
                [28.98,41.01,"Istanbul"], [51.39,35.69,"Teheran"], [77.21,28.61,"Delhi"],
                [100.50,13.76,"Bangkok"], [103.82,1.35,"Singapur"], [116.41,39.90,"Peking"], [139.69,35.68,"Tokio"]
            ]
        },
        {
            id: 2, ime: "Australija i Okeanija", min: 2500, max: 4999, boja: "#38d9a9",
            gradovi: [
                [115.86,-31.95,"Pert"], [144.96,-37.81,"Melburn"], [151.21,-33.87,"Sidnej"],
                [147.18,-9.44,"Port Morsbi"], [174.76,-36.85,"Okland"]
            ]
        },
        {
            id: 3, ime: "Severna Amerika", min: 5000, max: 7499, boja: "#ff8a65",
            gradovi: [
                [-123.12,49.28,"Vankuver"], [-122.33,47.61,"Sijetl"], [-122.42,37.77,"San Francisko"],
                [-118.24,34.05,"Los Anđeles"], [-99.13,19.43,"Meksiko Siti"], [-82.37,23.11,"Havana"]
            ]
        },
        {
            id: 4, ime: "Južna Amerika", min: 7500, max: 9499, boja: "#9ccc65",
            gradovi: [
                [-74.07,4.71,"Bogota"], [-78.47,-.18,"Kito"], [-77.04,-12.05,"Lima"], [-68.12,-16.49,"La Paz"],
                [-70.67,-33.45,"Santijago"], [-58.38,-34.60,"Buenos Ajres"], [-43.17,-22.91,"Rio de Žaneiro"]
            ]
        },
        {
            id: 5, ime: "Afrika", min: 9500, max: Infinity, cilj: 12000, boja: "#f4c36a",
            gradovi: [
                [-7.59,33.57,"Kazablanka"], [3.06,36.75,"Alžir"], [31.24,30.04,"Kairo"], [36.82,-1.29,"Najrobi"],
                [39.21,-6.79,"Dar es Salam"], [18.42,-33.93,"Kejptaun"], [18.42,-70.5,"Antarktik"]
            ]
        }
    ],

    aktivniTab: 'sezona',
    aktivniNivoTab: 0,
    aktivniSlavniTab: 'medalje',
    ucitavanje: false,
    slanjeUToku: false,
    dogadjajiNaCekanju: [],
    poslatiDogadjaji: [],
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,
    mapLibreInstanca: null,
    antarktikPrag: 12000,
    pojmoviPreSlanja: null,

    // Ovde se smeštaju podaci koji stignu iz MongoDB/Servera
    serverPodaci: {
        sezona: [[], [], [], [], [], []],
        svaVremena: [],
        medalje: [],
        sampioni: []
    },

    init: function() {
        let sacuvano = localStorage.getItem('zemljopis_kvartal');
        if (sacuvano) {
            try {
                this.statistika = { ...this.statistika, ...JSON.parse(sacuvano) };
            } catch (error) {
                console.warn("Sačuvana kvartalna statistika nije ispravna.", error);
            }
        }
        try {
            this.dogadjajiNaCekanju = JSON.parse(
                localStorage.getItem('zemljopis_kvartal_cekanje') || "[]"
            );
            this.poslatiDogadjaji = JSON.parse(
                localStorage.getItem('zemljopis_kvartal_poslato') || "[]"
            );
        } catch (error) {
            this.dogadjajiNaCekanju = [];
            this.poslatiDogadjaji = [];
        }
        this.azurirajBedzUMeniju();
    },

    // --- SLANJE POGOĐENIH POJMOVA NA SERVER ---
    dodajPojmove: function(broj, dogadjajId = null) {
        broj = Number(broj);
        if (!Number.isInteger(broj) || broj <= 0 || broj > 7) return;

        const id = dogadjajId || `kv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        if (
            this.poslatiDogadjaji.includes(id)
            || this.dogadjajiNaCekanju.some(dogadjaj => dogadjaj.dogadjajId === id)
        ) {
            return;
        }

        // Za proslavu praga poredimo potvrđeni rezultat sa stanjem pre lokalnog uvećanja.
        this.pojmoviPreSlanja ??= this.statistika.sezonskiPojmovi;
        this.statistika.sezonskiPojmovi += broj;
        this.statistika.svaVremenaPojmovi += broj;
        this.dogadjajiNaCekanju.push({ broj, dogadjajId: id });
        localStorage.setItem('zemljopis_kvartal', JSON.stringify(this.statistika));
        this.sacuvajRedSlanja();
        if (typeof SinhronizacijaManager !== "undefined") {
            SinhronizacijaManager.zakaziSlanje();
        }
        this.azurirajBedzUMeniju();
        this.posaljiDogadjajeNaCekanju();
    },

    normalizujDogadjajId: function(vrednost, rezervnaVrednost = "dogadjaj") {
        const normalizovano = String(vrednost || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9_-]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 70);
        return normalizovano || rezervnaVrednost;
    },

    dodajDnevnePojmove: function(broj, datum) {
        const datumId = this.normalizujDogadjajId(datum, "nepoznat_datum");
        this.dodajPojmove(broj, `dnevni:${datumId}`);
    },

    dodajTurnirskePojmove: function(broj, turnirId, runda) {
        const brojRunde = Math.floor(Number(runda));
        if (!Number.isInteger(brojRunde) || brojRunde < 1) return;

        const bezbedanTurnirId = this.normalizujDogadjajId(turnirId, "turnir");
        this.dodajPojmove(broj, `turnir:${bezbedanTurnirId}:r${brojRunde}`);
    },

    dodajPojmoveUSerijama: function(broj, dogadjajId) {
        broj = Math.floor(Number(broj));
        if (!Number.isInteger(broj) || broj <= 0 || !dogadjajId) return 0;

        let preostalo = broj;
        let deo = 0;

        while (preostalo > 0) {
            const kolicina = Math.min(7, preostalo);
            this.dodajPojmove(kolicina, `${dogadjajId}:deo${deo}`);
            preostalo -= kolicina;
            deo++;
        }

        return broj;
    },

    sacuvajRedSlanja: function() {
        localStorage.setItem(
            'zemljopis_kvartal_cekanje',
            JSON.stringify(this.dogadjajiNaCekanju.slice(-100))
        );
        localStorage.setItem(
            'zemljopis_kvartal_poslato',
            JSON.stringify(this.poslatiDogadjaji.slice(-300))
        );
    },

    posaljiDogadjajeNaCekanju: function() {
        if (
            this.slanjeUToku
            || this.dogadjajiNaCekanju.length === 0
            || typeof Game === 'undefined'
            || !Game.socket
            || !Game.socket.connected
        ) {
            return;
        }

        this.slanjeUToku = true;
        const dogadjaj = this.dogadjajiNaCekanju[0];
        Game.socket.timeout(10000).emit('dodajPojmove', dogadjaj, (greska, odgovor) => {
            this.slanjeUToku = false;
            if (greska || !odgovor || !odgovor.uspeh) return;

            this.dogadjajiNaCekanju = this.dogadjajiNaCekanju
                .filter(stavka => stavka.dogadjajId !== dogadjaj.dogadjajId);
            this.poslatiDogadjaji.push(dogadjaj.dogadjajId);
            this.poslatiDogadjaji = this.poslatiDogadjaji.slice(-300);
            this.sacuvajRedSlanja();
            this.primiMojePodatke(odgovor.statistika);
            this.posaljiDogadjajeNaCekanju();

            const ekran = document.getElementById('kvartalni-nivo-screen');
            if (
                this.dogadjajiNaCekanju.length === 0
                && ekran
                && ekran.classList.contains('active')
            ) {
                this.ucitavanje = true;
                Game.socket.emit('traziKvartalneListe');
            }
        });
    },

    // --- PRIJEM PODATAKA SA SERVERA ---
    primiMojePodatke: function(podaci) {
        if (!podaci) return;
        const prethodniBroj = this.pojmoviPreSlanja ?? this.statistika.sezonskiPojmovi ?? 0;
        this.pojmoviPreSlanja = null;
        this.statistika.sezonskiPojmovi = podaci.sezonskiPojmovi || 0;
        this.statistika.svaVremenaPojmovi = podaci.svaVremenaPojmovi || 0;
        localStorage.setItem('zemljopis_kvartal', JSON.stringify(this.statistika));
        if (typeof SinhronizacijaManager !== "undefined") {
            SinhronizacijaManager.zakaziSlanje();
        }
        this.azurirajBedzUMeniju();
        const karta = document.querySelector('#kvartalni-nivo-screen.active .put-oko-sveta-route-card');
        if (karta && Number(karta.dataset.pojmovi) !== this.statistika.sezonskiPojmovi) {
            this.renderEkran();
        }
        if (prethodniBroj < this.antarktikPrag && this.statistika.sezonskiPojmovi >= this.antarktikPrag) {
            this.prikaziDolazakNaAntarktik();
        }
        this.posaljiDogadjajeNaCekanju();
    },

    prikaziDolazakNaAntarktik: function() {
        if (document.getElementById('antarktik-dolazak-overlay')) return;
        const overlay = document.createElement('div');
        overlay.id = 'antarktik-dolazak-overlay';
        overlay.className = 'antarktik-dolazak-overlay';
        overlay.setAttribute('role', 'status');
        overlay.setAttribute('aria-live', 'assertive');
        overlay.innerHTML = `
            <div class="antarktik-ledeni-sjaj"></div>
            <img class="antarktik-realisticni-led" src="assets/antarktik-led-v2.png" alt="" decoding="async" fetchpriority="high">
            <div class="antarktik-dolazak-sadrzaj">
                <div class="antarktik-kruna" aria-hidden="true"><i class="kruna-ikona"></i></div>
                <span>ZAVRŠNA TAČKA</span>
                <strong>STIGLI STE NA ANTARKTIK</strong>
                <p>Od Rta dobre nade do ledene krune sveta.</p>
            </div>
        `;
        document.body.appendChild(overlay);
        const zaustaviSneg = window.EfektiPobede?.pokreniAntarktik?.(overlay);
        requestAnimationFrame(() => overlay.classList.add('active'));
        setTimeout(() => {
            overlay.classList.remove('active');
            setTimeout(() => {
                zaustaviSneg?.();
                overlay.remove();
                const ekran = document.getElementById('kvartalni-nivo-screen');
                if (ekran?.classList.contains('active')) this.renderEkran();
            }, 500);
        }, 5200);
    },

    primiTopListe: function(podaci) {
        this.ucitavanje = false;
        this.serverPodaci = {
            sezona: Array.isArray(podaci && podaci.sezona) ? podaci.sezona : [[], [], [], [], [], []],
            svaVremena: Array.isArray(podaci && podaci.svaVremena) ? podaci.svaVremena : [],
            medalje: Array.isArray(podaci && podaci.medalje) ? podaci.medalje : [],
            sampioni: Array.isArray(podaci && podaci.sampioni) ? podaci.sampioni : []
        };
        const ekran = document.getElementById('kvartalni-nivo-screen');
        if (this.aktivniTab !== 'sezona' && ekran && (ekran.classList.contains('active') || this.otvaranjeUToku)) {
            this.renderEkran();
        }
    },

    rezervniAvatarHTML: '<img class="profil-ikona" src="assets/profil-clay-3d.png" alt="" decoding="async">',

    napraviAvatarHTML: function(avatarId) {
        if (typeof PodesavanjaManager !== 'undefined'
            && Array.isArray(PodesavanjaManager.avatari)
            && typeof PodesavanjaManager.napraviAvatarSvg === 'function') {
            const avatar = PodesavanjaManager.avatari.find(stavka => stavka.id === avatarId);
            if (avatar) return PodesavanjaManager.napraviAvatarSvg(avatar);
        }
        return this.rezervniAvatarHTML;
    },

    odrediTrenutniNivo: function(pojmovi = this.statistika.sezonskiPojmovi) {
        let trenutni = this.nivoi[0];
        let sledeci = this.nivoi[1];
        let nivoIndex = 1;

        for (let i = 0; i < this.nivoi.length; i++) {
            if (pojmovi >= this.nivoi[i].min && pojmovi <= (this.nivoi[i].max || Infinity)) {
                trenutni = this.nivoi[i];
                sledeci = this.nivoi[i + 1] || null;
                nivoIndex = i + 1;
                break;
            }
        }
        return { trenutni, sledeci, nivoIndex };
    },

    azurirajBedzUMeniju: function() {
        const info = this.odrediTrenutniNivo();
        const span = document.querySelector('.rank-btn span');
        const btn = document.querySelector('.rank-btn');
        if (span) span.innerText = info.nivoIndex;
        if (btn) {
            btn.style.borderColor = info.trenutni.boja;
            btn.style.color = info.trenutni.boja;
            btn.style.boxShadow = `0 0 20px ${info.trenutni.boja}40`;
            const label = btn.querySelector('.rank-label');
            if (label) {
                label.style.background = info.trenutni.boja;
                label.style.color = (info.nivoIndex === 1 || info.nivoIndex === 5) ? '#fff' : '#000';
            }
        }
    },

    otvoriEkran: function() {
        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;
        this.aktivniTab = 'sezona';
        const info = this.odrediTrenutniNivo();
        this.aktivniNivoTab = info.trenutni.id; 

        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }
        
        // Biblioteku i liste učitavamo tokom uvoda. Mapi je potreban vidljiv kontejner.
        this.ucitajMapLibre();
        if (typeof Game !== 'undefined' && Game.socket) {
            this.ucitavanje = true;
            Game.socket.emit('traziKvartalneListe');
        }

        this.prikaziIntro(() => {
            UIManager.prikaziEkran('kvartalni-nivo-screen');
            this.renderEkran();
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('kvartalni-nivo-intro-overlay');
        const smanjeniPokret = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const trajanje = smanjeniPokret ? 420 : this.introTrajanjeMs;
        const trajanjeZatvaranja = smanjeniPokret ? 160 : Math.min(420, trajanje);

        if (!overlay) {
            setTimeout(callback, trajanje);
            return;
        }

        clearTimeout(this.introTajmer);
        overlay.style.setProperty('--kvartalni-nivo-intro-ms', `${trajanje}ms`);
        overlay.classList.remove('closing');
        overlay.classList.add('active');
        overlay.setAttribute('aria-hidden', 'false');

        this.introTajmer = setTimeout(() => {
            // Ciljni ekran se priprema iza uvoda, bez međukadra glavnog menija.
            callback();
            requestAnimationFrame(() => overlay.classList.add('closing'));
            setTimeout(() => {
                overlay.classList.remove('active', 'closing');
                overlay.setAttribute('aria-hidden', 'true');
            }, trajanjeZatvaranja);
        }, Math.max(0, trajanje - trajanjeZatvaranja));
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('kvartalni-nivo-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('kvartalni-nivo-entering');
        void ekran.offsetWidth;
        ekran.classList.add('kvartalni-nivo-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('kvartalni-nivo-entering'), 720);
    },

    promeniTab: function(tab) {
        this.aktivniTab = tab;
        this.renderEkran();
    },
    promeniNivoTab: function(nivoId) {
        this.aktivniNivoTab = nivoId;
        this.renderEkran();
    },
    promeniSlavniTab: function(tab) {
        this.aktivniSlavniTab = tab;
        this.renderEkran();
    },

    procenatEtape: function(nivo, pojmovi = this.statistika.sezonskiPojmovi) {
        const krajEtape = nivo.cilj || nivo.max;
        if (krajEtape === Infinity) return 100;
        const raspon = krajEtape - nivo.min;
        if (raspon <= 0) return 100;
        return Math.max(0, Math.min(100, ((pojmovi - nivo.min) / raspon) * 100));
    },

    renderMapaPutaHTML: function(info) {
        const nivo = info.trenutni;
        const procenat = this.procenatEtape(nivo);
        const antarktikDostignut = nivo.ime === 'Afrika' && this.statistika.sezonskiPojmovi >= (nivo.cilj || Infinity);
        const sledecaEtapa = antarktikDostignut
            ? 'Kruna Antarktika je osvojena'
            : nivo.cilj
            ? 'Sledeće odredište: Antarktik'
            : info.sledeci
            ? `Sledeća etapa: ${info.sledeci.ime}`
            : 'Završio si put oko sveta!';
        const doCilja = antarktikDostignut
            ? 'Koraci se sada skupljaju na završnoj tački'
            : nivo.cilj
            ? `Do Antarktika: ${nivo.cilj - this.statistika.sezonskiPojmovi}`
            : nivo.max === Infinity
            ? 'Završna etapa'
            : `Preostalo koraka: ${info.sledeci.min - this.statistika.sezonskiPojmovi}`;

        return `
            <section class="put-oko-sveta-route-card" data-pojmovi="${this.statistika.sezonskiPojmovi}" style="--put-boja: ${nivo.boja}; --put-napredak: ${procenat};">
                <div class="put-oko-sveta-route-heading">
                    <div>
                        <span>AKTUELNA ETAPA</span>
                        <h3>${nivo.ime}</h3>
                    </div>
                    <button type="button" class="putnik-ponovi" data-zadrzi-izvorno-pismo="true" ${procenat ? '' : 'disabled'}>
                        <img src="assets/igraj-ponovo-clay-3d.png" alt=""><bdi></bdi>
                    </button>
                    <b>${Math.round(procenat)}%</b>
                </div>
                <div id="put-oko-sveta-viewport" class="put-oko-sveta-viewport" aria-label="Interaktivna mapa sveta. Uvećaj ili pomeraj prstima.">
                    <div id="put-oko-sveta-vektorska-mapa" class="put-oko-sveta-vektorska-mapa" role="img" aria-label="Vektorska mapa sveta: ${nivo.ime}"></div>
                    <button type="button" class="put-prosiri" aria-label="Otvori mapu preko celog ekrana" aria-haspopup="dialog" disabled>
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>
                            <path d="M5 5l14 14M19 5 5 19"/>
                        </svg>
                    </button>
                    <div class="put-zum" role="group" aria-label="Uvećanje mape">
                        <button type="button" aria-label="Uvećaj mapu">+</button>
                        <button type="button" aria-label="Umanji mapu">−</button>
                    </div>
                    <button type="button" class="put-reljef" aria-pressed="false" disabled>
                        <svg viewBox="0 0 24 20" width="21" height="18" aria-hidden="true">
                            <path fill="#66d7b3" d="M0 18 7 6l7 12Z"/>
                            <path fill="#84cfff" d="M5 18 14 1l10 17Z"/>
                            <path fill="white" d="m10 9 4-8 5 9-4-2-2 2Z"/>
                        </svg>Reljef
                    </button>
                    <span class="put-reljef-status" role="status"></span>
                </div>
                <div class="put-prijatelji bez-prijatelja" role="group" aria-label="Prijatelji na putu">
                    <button type="button">Moj put</button>
                    <div class="put-prijatelji-lista"></div>
                </div>
                <div class="put-oko-sveta-route-footer">
                    <span>${doCilja}</span>
                    <b>${sledecaEtapa}</b>
                </div>
            </section>
        `;
    },

    nazivStanice: function(tacka) {
        return typeof PodesavanjaManager === 'undefined' ? tacka[2] : PodesavanjaManager.formatirajTekst(tacka[2]);
    },

    // Ista kilometraža određuje i rang-listu i kraj zelene putanje na karti.
    putNaEtapi: function(pojmovi, nivo) {
        const tacke = nivo.gradovi.map(([x, y]) => [x, y]);
        const km = [0];
        for (let i = 1; i < tacke.length; i++) {
            km.push(km[i-1] + this.rastojanjeIzmedjuTacakaKm(tacke[i-1], tacke[i]));
        }
        const kilometri = km[km.length - 1] * (this.procenatEtape(nivo, pojmovi) / 100);
        const sledeca = km.findIndex(d => d > kilometri);
        const put = sledeca < 0 ? tacke : tacke.slice(0, sledeca);
        if (sledeca > 0 && kilometri > km[sledeca - 1]) {
            const a = tacke[sledeca - 1], b = tacke[sledeca];
            const t = (kilometri - km[sledeca - 1]) / (km[sledeca] - km[sledeca - 1]);
            // MapLibre spaja stanice pravim linijama u Merkatorovoj projekciji.
            const y = lat => Math.asinh(Math.tan(lat * Math.PI / 180));
            const lat = Math.atan(Math.sinh(y(a[1]) + t * (y(b[1]) - y(a[1])))) * 180 / Math.PI;
            put.push([a[0] + t * (b[0] - a[0]), lat]);
        }
        return { tacke, put, sledeca, kilometri };
    },

    polozajIgracaNaEtapi: function(pojmovi, nivo) {
        const { kilometri, sledeca } = this.putNaEtapi(pojmovi, nivo);
        const lokacija = sledeca < 0 ? this.nazivStanice(nivo.gradovi.at(-1))
            : kilometri === 0 ? this.nazivStanice(nivo.gradovi[0]) : `ka ${this.nazivStanice(nivo.gradovi[sledeca])}`;
        return { kilometri, lokacija };
    },

    formatirajKilometre: function(kilometri) {
        return new Intl.NumberFormat('sr-RS').format(Math.round(kilometri));
    },

    dodajNaziveStajalista: function(mapa, nivo, tacke, cilj, portreti) {
        const okvir = mapa.getContainer();
        const oznake = nivo.gradovi.map(grad => {
            const element = document.createElement('span');
            element.className = 'put-oko-sveta-oznaka-grada';
            element.textContent = this.nazivStanice(grad);
            okvir.appendChild(element);
            return element;
        });
        const mestaOznaka = [];
        // Biramo slobodnu stranu tačke i čuvamo prostor za putnika kad stane.
        const osvezi = () => {
            const w = okvir.clientWidth, h = okvir.clientHeight;
            const centri = tacke.map(t => mapa.project(t));
            const zauzeto = centri.map(p => [p.x - 6, p.y - 6, p.x + 6, p.y + 6]);
            zauzeto.push(...portreti);
            const p = mapa.project(cilj), v = Putnici.visinaNaMapi(w);
            zauzeto.push([p.x - .24*v, p.y - v, p.x + .24*v, p.y + 1]);
            const mere = oznake.map(el => [el.offsetWidth, el.offsetHeight]);
            oznake.forEach((el, i) => {
                const {x, y} = centri[i];
                const [a, b] = mere[i];
                const smer = x < w / 2 ? -1 : 1;
                const mesta = [[smer,0],[-smer,0],[0,1],[0,-1],[smer,1],[-smer,-1],[smer,-1],[-smer,1]];
                const mesto = mesta.map(([dx,dy]) => {
                    const levo = Math.round(x + dx * (a / 2 + Math.ceil(.24*v) + 2) - a / 2);
                    const vrh = Math.round(y + dy * (b / 2 + 8) - b / 2);
                    return [levo, vrh, levo+a, vrh+b];
                }).find(([l,t,r,d]) => l >= 2 && t >= 2 && r < w-2 && d < h-2
                    && !zauzeto.some(([x1,y1,x2,y2]) => l < x2+1 && r > x1-1 && t < y2+1 && d > y1-1));
                mestaOznaka[i] = mesto;
                el.style.visibility = mesto ? 'visible' : 'hidden';
                if (mesto) {
                    zauzeto.push(mesto);
                    el.style.transform = `translate(${mesto[0]}px, ${mesto[1]}px)`;
                }
            });
        };
        osvezi();
        mapa.on('move', osvezi);
        mapa.on('resize', osvezi);
        // Dok putnik prolazi, sklanjamo samo oznaku ispod njega, bez merenja DOM-a po kadru.
        return (x, y, v) => oznake.forEach((el, i) => {
            const m = mestaOznaka[i];
            if (!m) return;
            const preklop = x + .24*v > m[0] && x - .24*v < m[2] && y > m[1] && y - v < m[3];
            const opacity = preklop ? '0' : '';
            if (el.style.opacity !== opacity) el.style.opacity = opacity;
        });
    },

    rastojanjeIzmedjuTacakaKm: function(prva, druga) {
        const uRadijane = vrednost => vrednost * Math.PI / 180;
        const [duzina1, sirina1] = prva;
        const [duzina2, sirina2] = druga;
        const deltaSirina = uRadijane(sirina2 - sirina1);
        const deltaDuzina = uRadijane(duzina2 - duzina1);
        const a = Math.sin(deltaSirina / 2) ** 2
            + Math.cos(uRadijane(sirina1)) * Math.cos(uRadijane(sirina2)) * Math.sin(deltaDuzina / 2) ** 2;
        return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    },

    ucitajMapLibre: function() {
        if (this.ucitavanjeMapLibre) return this.ucitavanjeMapLibre;

        const ucitaj = element => new Promise(resolve => {
            element.onload = () => resolve(true);
            element.onerror = () => {
                element.remove();
                resolve(false);
            };
            // Pravila igre za mapu treba da ostanu posle stilova biblioteke.
            document.head.insertBefore(element, document.querySelector('link[href^="style.css"]'));
        });
        const stil = document.createElement('link');
        stil.rel = 'stylesheet';
        stil.href = 'vendor/maplibre-gl.css';
        const skripta = document.createElement('script');
        skripta.src = 'vendor/maplibre-gl.js';
        this.ucitavanjeMapLibre = Promise.all([
            document.querySelector('link[href="vendor/maplibre-gl.css"]')?.sheet || ucitaj(stil),
            window.maplibregl || ucitaj(skripta)
        ]).then(([stilSpreman, skriptaSpremna]) => {
            const spremno = Boolean(stilSpreman && skriptaSpremna && window.maplibregl);
            if (!spremno) this.ucitavanjeMapLibre = null;
            return spremno;
        });
        return this.ucitavanjeMapLibre;
    },

    prikaziPrijateljeNaPutu: function(mapa, prikaziEtapu, ponovi, portreti, mojCilj) {
        const socket = typeof Game !== 'undefined' && Game.socket;
        const okvir = mapa.getContainer().parentElement;
        const panel = okvir.parentElement.querySelector('.put-prijatelji');
        const moje = panel.querySelector('button');
        if (!socket) {
            ponovi.addEventListener('click', prikaziEtapu);
            moje.onclick = prikaziEtapu;
            return;
        }
        const traka = panel.querySelector('.put-prijatelji-lista');
        const sloj = document.createElement('div');
        sloj.className = 'put-prijatelji-mapa';
        okvir.appendChild(sloj);
        let putnici = [], izabran = null, zahtev = 0;

        // Bliske putnike grupišemo u pikselima, tako da se razdvoje pri zumiranju.
        const rasporedi = () => {
            portreti.length = 0;
            const visina = Putnici.visinaNaMapi(okvir.clientWidth);
            const ja = mapa.project(mojCilj);
            sloj.style.setProperty('--visina-putnika', visina + 'px');
            const grupe = [];
            for (const p of putnici) {
                const { x, y } = mapa.project(p.cilj);
                p.pin.hidden = true;
                if (x < 0 || x > okvir.clientWidth || y < 0 || y > okvir.clientHeight) continue;
                let grupa = grupe.find(g => Math.abs(g.x - x) < 40 && Math.abs(g.y - y) < 42);
                if (!grupa) {
                    grupa = { x, y, clanovi: [] };
                    grupe.push(grupa);
                }
                grupa.clanovi.push(p);
            }
            for (const { clanovi } of grupe) {
                const p = clanovi.includes(izabran) ? izabran : clanovi[0];
                const { x, y } = mapa.project(p.cilj);
                // Kada delimo tačku, prijatelj staje odmah pored mog putnika.
                const razmak = visina * .62;
                const blizu = Math.abs(x - ja.x) < razmak && Math.abs(y - ja.y) < visina * .8;
                const strana = ja.x < razmak + 20 ? 1 : ja.x > okvir.clientWidth - razmak - 20 ? -1 : x < ja.x ? -1 : 1;
                const cx = blizu ? ja.x + strana * razmak : x;
                portreti.push([cx - 18, y - visina, cx + (clanovi.length > 1 ? 28 : 18), y + 2]);
                p.pin.hidden = false;
                if (p === izabran) {
                    p.sirinaImena ||= p.pin.querySelector('bdi').offsetWidth;
                    const pola = p.sirinaImena / 2;
                    portreti.push([cx - pola, y - visina - 22, cx + pola, y - visina + 2]);
                }
                p.pin.style.transform = `translate3d(${cx}px,${y}px,0) translate(-50%, -95.5%)`;
                p.pin.dataset.broj = clanovi.length > 1 ? '+' + (clanovi.length - 1) : '';
                p.pin.onclick = () => izaberi(clanovi[(clanovi.indexOf(izabran) + 1) % clanovi.length]);
            }
        };
        const izaberi = p => {
            izabran = p;
            for (const putnik of putnici) {
                putnik.pin.classList.toggle('izabran', putnik === p);
                putnik.dugme.setAttribute('aria-pressed', String(putnik === p));
            }
            rasporedi();
            if (!p) {
                traka.scrollLeft = 0;
                return prikaziEtapu();
            }
            traka.scrollLeft = p.dugme.offsetLeft - (traka.clientWidth - p.dugme.offsetWidth) / 2;
            mapa.easeTo({ center: p.cilj, zoom: Math.max(3, mapa.getZoom()), duration: 450 });
        };
        const popuni = lista => {
            const prethodni = izabran?.playerId;
            traka.replaceChildren();
            sloj.replaceChildren();
            panel.classList.toggle('bez-prijatelja', !lista.length);
            putnici = lista.map(({ playerId, ime, avatar, pojmovi }) => {
                const nivo = this.odrediTrenutniNivo(pojmovi).trenutni;
                const cilj = this.putNaEtapi(pojmovi, nivo).put.at(-1);
                const pin = document.createElement('button');
                pin.type = 'button';
                pin.className = 'put-prijatelj-pin';
                pin.setAttribute('aria-label', ime);
                const oznaka = document.createElement('bdi');
                oznaka.dataset.zadrziIzvornoPismo = 'true';
                oznaka.textContent = ime;
                pin.appendChild(oznaka);
                const dugme = document.createElement('button');
                dugme.type = 'button';
                dugme.innerHTML = this.napraviAvatarHTML(avatar);
                dugme.className = 'put-prijatelj-izbor';
                const imeIgraca = document.createElement('bdi');
                imeIgraca.dataset.zadrziIzvornoPismo = 'true';
                imeIgraca.textContent = ime;
                const opis = document.createElement('small');
                opis.textContent = nivo.ime + ' · ' + pojmovi;
                dugme.append(imeIgraca, opis);
                const putnik = { playerId, cilj, pin, dugme };
                dugme.onclick = () => izaberi(putnik);
                traka.appendChild(dugme);
                sloj.appendChild(pin);
                Putnici.prijatelj(pin, PodesavanjaManager.avatari.some(a => a.id === avatar) ? avatar : 'atlas');
                return putnik;
            });
            mapa.resize();
            izaberi(putnici.find(p => p.playerId === prethodni) || null);
        };
        const osvezi = () => {
            const redni = ++zahtev;
            if (!socket.connected) return popuni([]);
            socket.timeout(8000).emit('traziPrijateljeNaPutu', (greska, lista) => {
                if (redni !== zahtev || mapa !== this.mapLibreInstanca) return;
                popuni(!greska && Array.isArray(lista) ? lista : []);
            });
        };
        const vrati = () => izaberi(null);
        moje.onclick = vrati;
        ponovi.addEventListener('click', vrati);
        mapa.on('move', rasporedi);
        socket.on('sinhronizacijaPrijatelja', osvezi);
        socket.on('disconnect', osvezi);
        mapa.once('remove', () => {
            zahtev++;
            socket.off('sinhronizacijaPrijatelja', osvezi);
            socket.off('disconnect', osvezi);
            ponovi.removeEventListener('click', vrati);
            sloj.remove();
        });
        osvezi();
    },

    pripremiCeoEkran: function(mapa) {
        const karta = mapa.getContainer().closest('.put-oko-sveta-route-card');
        const dugme = karta.querySelector('.put-prosiri');
        const [plus, minus] = karta.querySelectorAll('.put-zum button');
        const panel = karta.querySelector('.put-prijatelji');
        const dijalog = document.createElement('dialog');
        dijalog.className = 'put-ceo-ekran';
        dijalog.setAttribute('aria-label', 'Put oko sveta');
        karta.after(dijalog);
        const stanjeZuma = () => {
            plus.disabled = mapa.getZoom() >= mapa.getMaxZoom();
            minus.disabled = mapa.getZoom() <= mapa.getMinZoom();
        };
        plus.onclick = () => mapa.zoomIn({ duration: 240 });
        minus.onclick = () => mapa.zoomOut({ duration: 240 });
        mapa.on('zoom', stanjeZuma);
        stanjeZuma();
        const postavi = otvoren => {
            if (otvoren) {
                dijalog.appendChild(karta);
                dijalog.showModal();
            } else {
                dijalog.close();
                dijalog.before(karta);
            }
            dugme.setAttribute('aria-label', otvoren ? 'Zatvori prikaz preko celog ekrana' : 'Otvori mapu preko celog ekrana');
            dugme.focus({ preventScroll: true });
            mapa.resize();
            const izbor = panel.querySelector('[aria-pressed="true"]');
            if (izbor) izbor.parentElement.scrollLeft = izbor.offsetLeft - (izbor.parentElement.clientWidth - izbor.offsetWidth) / 2;
        };
        dugme.disabled = false;
        dugme.onclick = () => postavi(!dijalog.open);
        dijalog.oncancel = e => {
            e.preventDefault();
            postavi(false);
        };
        mapa.once('remove', () => {
            if (dijalog.open) dijalog.close();
            dijalog.remove();
        });
    },

    pripremiReljef: function(mapa) {
        const okvir = mapa.getContainer().parentElement;
        const dugme = okvir.querySelector('.put-reljef');
        const status = okvir.querySelector('.put-reljef-status');
        const kljuc = 'zemljopis_put_reljef';
        const prikazi = aktivan => {
            status.textContent = '';
            // Klasična mapa ostaje ispod pločica i dostupna je i bez njih.
            if (aktivan && !mapa.getSource('reljef')) {
                mapa.addSource('reljef', {
                    type: 'raster', tileSize: 1024, minzoom: 0, maxzoom: 4,
                    tiles: [new URL('assets/relief-v1/', document.baseURI).href + '{z}-{x}-{y}.webp']
                });
                mapa.addLayer({
                    id: 'reljef', type: 'raster', source: 'reljef',
                    paint: { 'raster-saturation': .22, 'raster-contrast': .09, 'raster-fade-duration': 160 }
                }, 'granice-drzava');
                mapa.addSource('reke', {type: 'geojson', data: 'assets/relief-v1/rivers.geojson'});
                mapa.addLayer({
                    id: 'reke', type: 'line', source: 'reke',
                    layout: { 'line-cap': 'round', 'line-join': 'round' },
                    paint: {
                        'line-color': '#197eb9',
                        'line-opacity': ['interpolate', ['linear'], ['zoom'], 0, .32, 3, .78, 6, .9],
                        'line-width': ['interpolate', ['linear'], ['zoom'],
                            0, ['step', ['get', 'rank'], .75, 3, 0],
                            3, ['step', ['get', 'rank'], 1.35, 3, .7, 5, .28],
                            6, ['step', ['get', 'rank'], 2, 3, 1.4, 5, 1]]
                    }
                }, 'granice-drzava');
            }
            const vidljivost = aktivan ? 'visible' : 'none';
            if (mapa.getLayer('reljef')) mapa.setLayoutProperty('reljef', 'visibility', vidljivost);
            if (mapa.getLayer('reke')) mapa.setLayoutProperty('reke', 'visibility', vidljivost);
            mapa.setLayoutProperty('senka-rute', 'visibility', vidljivost);
            mapa.setPaintProperty('granice-drzava', 'line-color', aktivan ? 'rgba(26,52,76,.65)' : 'rgba(194,230,250,.78)');
            mapa.setPaintProperty('ruta', 'line-color', aktivan ? '#fff' : '#cee7fd');
            dugme.setAttribute('aria-pressed', String(aktivan));
        };
        mapa.on('error', e => {
            if (e.sourceId !== 'reljef' || dugme.getAttribute('aria-pressed') !== 'true') return;
            prikazi(false);
            status.textContent = 'Reljef nije učitan. Pokušaj ponovo.';
        });
        dugme.disabled = false;
        dugme.onclick = () => {
            const aktivan = dugme.getAttribute('aria-pressed') !== 'true';
            prikazi(aktivan);
            localStorage.setItem(kljuc, aktivan ? '1' : '0');
        };
        if (localStorage.getItem(kljuc) === '1') prikazi(true);
    },

    pripremiVektorskuMapu: async function(info, kontejner) {
        if (!kontejner?.isConnected || !await this.ucitajMapLibre()) return;
        if (!kontejner.isConnected || !kontejner.closest('.screen.active') || !kontejner.clientWidth) return;
        if (this.mapLibreInstanca?.getContainer() === kontejner) return;
        this.mapLibreInstanca?.remove();
        const nivo = info.trenutni;
        const { tacke, put, sledeca } = this.putNaEtapi(this.statistika.sezonskiPojmovi, nivo);
        const granice = tacke.reduce((b, t) => b.extend(t), new maplibregl.LngLatBounds());
        const margine = () => ({
            top: Math.min(78, kontejner.clientHeight * .35),
            bottom: kontejner.closest('.put-ceo-ekran') ? 104 : Math.min(50, kontejner.clientHeight * .22),
            left: Math.min(64, kontejner.clientWidth * .13),
            right: Math.min(64, kontejner.clientWidth * .13)
        });
        const mapa = new maplibregl.Map({
            container: kontejner,
            style: {
                version: 8,
                sources: {},
                layers: [{ id: 'okean', type: 'background', paint: { 'background-color': '#042465' } }]
            },
            bounds: granice,
            fitBoundsOptions: { padding: margine() },
            minZoom: 0,
            maxZoom: 6,
            attributionControl: false,
            renderWorldCopies: false,
            pitchWithRotate: false,
            dragRotate: false
        });
        mapa.touchZoomRotate.disableRotation();
        this.mapLibreInstanca = mapa;
        const ponovi = kontejner.closest('.put-oko-sveta-route-card').querySelector('.putnik-ponovi');
        const prikaziEtapu = () => {
            if (kontejner.clientWidth && kontejner.clientHeight) {
                mapa.fitBounds(granice, { padding: margine(), duration: 0 });
            }
        };
        mapa.once('load', () => {
            if (this.mapLibreInstanca !== mapa) return;
            const portreti = [];
            this.prikaziPrijateljeNaPutu(mapa, prikaziEtapu, ponovi, portreti, put.at(-1));
            this.pripremiCeoEkran(mapa);
            mapa.addSource('granice-sveta', { type: 'geojson', data: 'assets/world-boundaries.geojson' });
            mapa.addLayer({
                id: 'kopno-sveta', type: 'fill', source: 'granice-sveta',
                paint: { 'fill-color': '#4f9ed1', 'fill-opacity': 0.96 }
            });
            mapa.addLayer({
                id: 'granice-drzava', type: 'line', source: 'granice-sveta',
                paint: { 'line-color': 'rgba(194, 230, 250, 0.78)', 'line-width': 0.85 }
            });
            const linija = (id, coordinates, boja) => {
                if (coordinates.length < 2) return;
                mapa.addSource(id, { type: 'geojson', data: {
                    type:'Feature', properties:{}, geometry:{ type:'LineString', coordinates }
                }});
                mapa.addLayer({
                    id, type: 'line', source: id,
                    layout: { 'line-cap': 'round', 'line-join': 'round' },
                    paint: { 'line-color': boja, 'line-width': 3.2, 'line-dasharray': [.25,1.35] }
                });
            };
            linija('ruta', tacke, '#cee7fd');
            mapa.addLayer({
                id: 'senka-rute', type: 'line', source: 'ruta',
                layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
                paint: { 'line-color': 'rgba(6,38,70,.75)', 'line-width': 5.5 }
            }, 'ruta');
            linija('predjeno', put, '#45e6ab');
            const stanice = tacke.map((coordinates, i) => ({
                type: 'Feature',
                properties: { stanje: i === sledeca ? 'aktuelan' : sledeca < 0 || i < sledeca ? 'zavrsen' : 'buduci' },
                geometry: { type:'Point', coordinates }
            }));
            mapa.addSource('stanice', {type:'geojson', data:{type:'FeatureCollection', features:stanice}});
            mapa.addLayer({
                id:'stanice', type:'circle', source:'stanice',
                paint: {
                    'circle-radius':['match',['get','stanje'],'aktuelan',5.5,4],
                    'circle-color':['match',['get','stanje'],'aktuelan','#ffbe41','zavrsen','#18c998','#173a63'],
                    'circle-stroke-width':1.5, 'circle-stroke-color':'#e1f6ff'
                }
            });
            this.pripremiReljef(mapa);
            // Prvi korak tek kada su kopno, putanja i sve stanice nacrtani.
            mapa.once('idle', () => {
                if (this.mapLibreInstanca !== mapa) return;
                const osveziOznake = this.dodajNaziveStajalista(mapa, nivo, tacke, put.at(-1), portreti);
                const id = typeof PodesavanjaManager !== 'undefined' ? PodesavanjaManager.getAvatarId() : 'atlas';
                Putnici.naMapi(mapa, put, id, ponovi, osveziOznake);
            });
        });
    },

    renderEkran: function() {
        const sadrzaj = document.getElementById('kvartalni-nivo-sadrzaj');
        if (this.mapLibreInstanca) {
            this.mapLibreInstanca.remove();
            this.mapLibreInstanca = null;
        }
        
        let html = `
            <div class="kvartal-main-tabs" role="tablist" aria-label="Put oko sveta">
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniTab === 'sezona' || this.aktivniTab === 'istrazivaci' ? 'active' : ''}" onclick="KvartalniNivoManager.promeniTab('sezona')">
                    <clay-compass data-model="travel" aria-hidden="true"></clay-compass>Moj put
                </button>
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniTab === 'svaVremena' ? 'active' : ''}" onclick="KvartalniNivoManager.promeniTab('svaVremena')">
                    <img src="assets/put-rekordi-clay-3d.png" alt="" decoding="async">Rekordi
                </button>
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniTab === 'slavni' ? 'active' : ''}" onclick="KvartalniNivoManager.promeniTab('slavni')">
                    <img src="assets/medalja-zlatna-clay-3d.png" alt="" decoding="async">Dvorana slavnih
                </button>
            </div>
        `;

        if (this.aktivniTab === 'sezona') html += this.renderSezonaHTML();
        else if (this.aktivniTab === 'istrazivaci') html += this.renderIstraživaceHTML();
        else if (this.aktivniTab === 'svaVremena') html += this.renderSvaVremenaHTML();
        else if (this.aktivniTab === 'slavni') html += this.renderSlavniHTML();

        sadrzaj.className = `kvartalni-nivo-lista kvartalni-nivo-${this.aktivniTab}`;
        sadrzaj.innerHTML = html;
        const ponovi = sadrzaj.querySelector('.putnik-ponovi');
        if (ponovi) {
            const profil = typeof PodesavanjaManager === 'undefined' ? null : PodesavanjaManager;
            const ime = String(profil?.postavke?.nadimak || '').trim() || profil?.formatirajTekst('Gost') || 'Gost';
            ponovi.querySelector('bdi').textContent = ime;
            ponovi.title = ime;
            const opis = 'Ponovi put od početka etape';
            ponovi.setAttribute('aria-label', (profil?.formatirajTekst(opis) || opis) + ': ' + ime);
        }
        const mapa = sadrzaj.querySelector('#put-oko-sveta-vektorska-mapa');
        sadrzaj.scrollTop = 0;
        const ekran = document.getElementById('kvartalni-nivo-screen');
        if (ekran) ekran.scrollTop = 0;
        document.body.scrollTop = 0;
        document.documentElement.scrollTop = 0;
        requestAnimationFrame(() => {
            if (mapa?.closest('.screen.active')) this.pripremiVektorskuMapu(this.odrediTrenutniNivo(), mapa);
            sadrzaj.scrollTop = 0;
            if (ekran) ekran.scrollTop = 0;
            document.body.scrollTop = 0;
            document.documentElement.scrollTop = 0;
            window.scrollTo(0, 0);
        });
    },

    renderSezonaHTML: function() {
        const info = this.odrediTrenutniNivo();
        let html = `
            <section class="kvartal-summary-card" style="--kvartal-nivo-boja: ${info.trenutni.boja};">
                <div class="kvartal-summary-copy">
                    <span class="kvartal-eyebrow">Tvoj istraživački rang</span>
                    <strong class="kvartal-current-level">${info.trenutni.ime}</strong>
                    <span class="kvartal-route-copy">Etapa ${info.nivoIndex} od ${this.nivoi.length} na putu oko sveta</span>
                </div>
                <div class="kvartal-summary-score">
                    <strong>${this.statistika.sezonskiPojmovi}</strong>
                    <span><i class="potvrdi-ikona" aria-hidden="true"></i> koraka</span>
                </div>
            </section>
        `;

        html += this.renderMapaPutaHTML(info);

        const izabraniNivo = info.trenutni;
        html += `
            <button type="button" class="menu-btn kvartal-explorers-button napred-ikona" onclick="KvartalniNivoManager.otvoriIstraživace()">
                <span class="kvartal-explorers-button-copy">
                    <img src="assets/istrazivaci-clay-3d.png" width="192" height="124" alt="" decoding="async">
                    <span>
                        <b>Istraživači: <span>${izabraniNivo.ime}</span></b>
                        <small>Rang-lista po pređenom putu</small>
                    </span>
                </span>
            </button>
        `;

        return html;
    },

    otvoriIstraživace: function() {
        this.aktivniTab = 'istrazivaci';
        this.renderEkran();
    },

    renderIstraživaceHTML: function() {
        const info = this.odrediTrenutniNivo();
        const nivo = info.trenutni;
        const listaIgraca = [...(this.serverPodaci.sezona[nivo.id] || [])]
            .sort((prvi, drugi) => (Number(drugi.pojmovi) || 0) - (Number(prvi.pojmovi) || 0)
                || String(prvi.ime || '').localeCompare(String(drugi.ime || ''), 'sr'));
        let html = `
            <section class="kvartal-explorer-list-card" style="--kvartal-nivo-boja: ${nivo.boja};">
                <header class="kvartal-explorer-list-heading">
                    <div>
                        <span>RANG-LISTA RUTE</span>
                        <h3>Istraživači: ${nivo.ime}</h3>
                        <p>Najviše pređenih kilometara je na vrhu liste.</p>
                    </div>
                    <button type="button" class="menu-btn kvartal-explorer-back nazad-ikona" onclick="KvartalniNivoManager.promeniTab('sezona')">
                        Nazad
                    </button>
                </header>
        `;

        html += `<div class="kvartal-explorer-list-scroll">`;
        if (listaIgraca.length === 0) {
            html += `<div class="kvartal-empty-state">${this.ucitavanje ? 'Učitavanje istraživača...' : 'Još nema istraživača na ovoj ruti.'}</div>`;
        } else {
            html += `<div class="kvartal-explorer-list-labels"><span>ISTRAŽIVAČ</span><span>PREĐENO / LOKACIJA</span></div>`;
            listaIgraca.forEach((igrac, indeks) => {
                const put = this.polozajIgracaNaEtapi(igrac.pojmovi, nivo);
                html += `
                    <article class="kvartal-ranking-row kvartal-explorer-list-row">
                        <div class="kvartal-ranking-player">
                            <b class="kvartal-ranking-position ${indeks < 3 ? 'top-three' : ''}">${indeks + 1}.</b>
                            <div class="kvartal-avatar kvartal-avatar-level">${this.napraviAvatarHTML(igrac.avatar)}</div>
                            <span class="kvartal-player-name">${igrac.ime}</span>
                        </div>
                        <div class="kvartal-explorer-distance">
                            <strong>${this.formatirajKilometre(put.kilometri)} km</strong>
                            <span>${put.lokacija}</span>
                        </div>
                    </article>
                `;
            });
        }
        return `${html}</div></section>`;
    },

    renderSvaVremenaHTML: function() {
        let html = `
            <div class="kvartal-heading">
                <img class="kvartal-all-time-icon" src="assets/put-rekordi-clay-3d.png" alt="" aria-hidden="true" decoding="async">
                <h3>Svetski rekorderi</h3>
                <p>Najviše pređenih koraka u istoriji igre.</p>
            </div>
            <section class="kvartal-ranking-card kvartal-all-time-card">
        `;

        if (!this.serverPodaci.svaVremena || this.serverPodaci.svaVremena.length === 0) {
            html += `<div class="kvartal-empty-state">${this.ucitavanje ? 'Učitavanje podataka sa servera...' : 'Još nema upisanih rezultata.'}</div>`;
        } else {
            const medalje = [
                { src: 'assets/medalja-zlatna-clay-3d.png', alt: 'Prvo mesto' },
                { src: 'assets/medalja-srebrna-clay-3d.png', alt: 'Drugo mesto' },
                { src: 'assets/medalja-bronzana-clay-3d.png', alt: 'Treće mesto' }
            ];

            this.serverPodaci.svaVremena.forEach((igrac, index) => {
                const kruna = index === 0 ? '<i class="kruna-ikona kvartal-crown" aria-hidden="true"></i>' : '';
                const medalja = index < medalje.length
                    ? `<img class="kvartal-all-time-medal" src="${medalje[index].src}" alt="${medalje[index].alt}" decoding="async">`
                    : `<b class="kvartal-ranking-position">${index + 1}.</b>`;

                html += `
                    <article class="kvartal-ranking-row kvartal-all-time-row ${index === 0 ? 'first-place' : ''}">
                        <div class="kvartal-ranking-player">
                            <span class="kvartal-all-time-medal-slot">${medalja}</span>
                            <div class="kvartal-avatar kvartal-avatar-all-time ${index < 3 ? 'top-three' : ''}">
                                ${this.napraviAvatarHTML(igrac.avatar)}
                                ${kruna}
                            </div>
                            <span class="kvartal-player-name">${igrac.ime}</span>
                        </div>
                        <strong class="kvartal-row-score all-time">${igrac.pojmovi}</strong>
                    </article>
                `;
            });
        }
        html += `</section>`;
        return html;
    },

    renderSlavniHTML: function() {
        let html = `
            <div class="kvartal-legend-tabs" role="tablist" aria-label="Slavni igrači">
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniSlavniTab === 'medalje' ? 'active' : ''}" onclick="KvartalniNivoManager.promeniSlavniTab('medalje')"><img class="kvartal-legend-tab-icon" src="assets/medalja-zlatna-clay-3d.png" alt="" aria-hidden="true" decoding="async"> Medalje</button>
                <button type="button" class="menu-btn kvartal-tab ${this.aktivniSlavniTab === 'sampioni' ? 'active' : ''}" onclick="KvartalniNivoManager.promeniSlavniTab('sampioni')"><img class="kvartal-legend-tab-icon" src="assets/pehar-clay-3d.png" alt="" aria-hidden="true" decoding="async"> Pobednici</button>
            </div>
        `;

        if (this.aktivniSlavniTab === 'medalje') {
            html += `<p class="kvartal-info-copy">Igrači koji su završili u TOP 3 tokom bilo koje ekspedicije.</p>`;
            
            if (!this.serverPodaci.medalje || this.serverPodaci.medalje.length === 0) {
                html += `<div class="kvartal-empty-card"><div class="kvartal-empty-state">Čekamo prve osvajače medalja...</div></div>`;
            } else {
                this.serverPodaci.medalje.forEach((igrac, index) => {
                    html += `
                        <article class="kvartal-medal-card">
                            <div class="kvartal-medal-player">
                                <b class="kvartal-medal-position">${index + 1}.</b>
                                <div class="kvartal-avatar kvartal-avatar-medal">${this.napraviAvatarHTML(igrac.avatar)}</div>
                                <span class="kvartal-player-name">${igrac.ime}</span>
                            </div>
                            <div class="kvartal-medal-counts">
                                <div class="kvartal-medal-count gold"><img class="kvartal-medal-count-icon" src="assets/medalja-zlatna-clay-3d.png" alt="Zlatna medalja" decoding="async"><b>${igrac.zlato || 0}</b></div>
                                <div class="kvartal-medal-count silver"><img class="kvartal-medal-count-icon" src="assets/medalja-srebrna-clay-3d.png" alt="Srebrna medalja" decoding="async"><b>${igrac.srebro || 0}</b></div>
                                <div class="kvartal-medal-count bronze"><img class="kvartal-medal-count-icon" src="assets/medalja-bronzana-clay-3d.png" alt="Bronzana medalja" decoding="async"><b>${igrac.bronza || 0}</b></div>
                            </div>
                        </article>
                    `;
                });
            }
        } else {
            html += `<p class="kvartal-info-copy">Osvajači prvog mesta na kraju svake tromesečne ekspedicije.</p>`;
            
            if (!this.serverPodaci.sampioni || this.serverPodaci.sampioni.length === 0) {
                html += `<div class="kvartal-empty-card"><div class="kvartal-empty-state">Čekamo prve pobednike ekspedicije...</div></div>`;
            } else {
                this.serverPodaci.sampioni.forEach(igrac => {
                    html += `
                        <article class="kvartal-champion-card">
                            <div class="kvartal-champion-trophy">
                                <img class="kvartal-champion-trophy-icon" src="assets/pehar-clay-3d.png" alt="Pehar šampiona" decoding="async">
                            </div>
                            <div class="kvartal-champion-copy">
                                <div class="kvartal-champion-cycle">${igrac.ciklus}</div>
                                <div class="kvartal-champion-player">
                                    <div class="kvartal-avatar kvartal-avatar-champion">${this.napraviAvatarHTML(igrac.avatar)}</div>
                                    <span class="kvartal-player-name">${igrac.ime}</span>
                                </div>
                                <div class="kvartal-champion-score"><b>${igrac.poeni}</b> koraka ukupno</div>
                            </div>
                        </article>
                    `;
                });
            }
        }

        return html;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('kvartalni-nivo-sadrzaj')?.addEventListener('error', (dogadjaj) => {
        if (dogadjaj.target.matches('.kvartal-avatar > img.avatar-clay-portrait')) {
            dogadjaj.target.outerHTML = KvartalniNivoManager.rezervniAvatarHTML;
        }
    }, true);
    setTimeout(() => { KvartalniNivoManager.init(); }, 500);
});
