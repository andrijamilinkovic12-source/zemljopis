// toplista.js - Upravljanje podacima i prikazom Top liste sa MongoDB integracijom

const RangListe = {
    dan: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Belgrade' }),
    ucitaj(vlasnik, kljuc, ekran, zahtev, prikazi) {
        const sesija = vlasnik[kljuc] = {};
        const id = PodesavanjaManager.postavke.playerId;
        const dan = this.dan.format();
        clearTimeout(vlasnik.tajmerListe);
        const proveri = () => {
            if (sesija !== vlasnik[kljuc] || !document.getElementById(ekran)?.classList.contains('active')) return;
            if (dan !== this.dan.format()) return vlasnik.ucitajListu();
            vlasnik.tajmerListe = setTimeout(proveri, 15000);
        };
        vlasnik.tajmerListe = setTimeout(proveri, 15000);
        const odgovor = (greska, podaci) => {
            if (sesija !== vlasnik[kljuc] || PodesavanjaManager.postavke.playerId !== id) return;
            const ok = !greska && id && podaci?.playerId === id && Array.isArray(podaci.redovi);
            if (ok && zahtev.od && (zahtev.od >= podaci.ukupno || zahtev.oznaka !== podaci.oznaka))
                return vlasnik.ucitajListu();
            prikazi(ok ? podaci : { greska: true });
        };
        if (!Game.socket?.connected) return odgovor(true);
        Game.socket.timeout(10000).emit('rang:lista', zahtev, odgovor);
    },
    navigacija(p, cilj) {
        if (!p || p.greska) return '';
        const dugme = (od, tekst) => '<button type="button" class="menu-btn" onclick="' + cilj +
            '.ucitajListu(' + od + ')">' + tekst + '</button>';
        const kraj = p.od + p.redovi.length;
        const nazad = p.od ? dugme(Math.max(0, p.od - 50), 'Prethodni') : '';
        const dalje = kraj < p.ukupno ? dugme(kraj, 'Sledeći') : '';
        return nazad || dalje ? '<div class="rang-strane">' + nazad + '<small>' + (p.od + 1) +
            '–' + kraj + ' / ' + p.ukupno + '</small>' + dalje + '</div>' : '';
    }
};

const TopListaManager = {
    medalje: [
        { src: 'assets/medalja-zlatna-clay-3d.png', alt: 'Prvo mesto' },
        { src: 'assets/medalja-srebrna-clay-3d.png', alt: 'Drugo mesto' },
        { src: 'assets/medalja-bronzana-clay-3d.png', alt: 'Treće mesto' }
    ],

    podaci: {},
    aktivnaIgra: 'zemljopis',
    aktivnaGrupa: 'globalno',
    aktivnaKategorija: 'svaVremena', // Početna kategorija
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,

    init: function() {
        const lista = document.getElementById('toplista-sadrzaj');
        const plasman = document.getElementById('toplista-moj-plasman');
        const osveziSkok = () => {
            const red = this.mojRed;
            if (!red || plasman.hidden) return;
            const vrh = red.offsetTop - lista.scrollTop;
            const vidljiv = vrh >= -1 && vrh + red.offsetHeight <= lista.clientHeight + 1;
            plasman.disabled = !this.strana.od && vidljiv && lista.scrollTop <= 1;
            plasman.classList.toggle('skok-na-vrh', vidljiv);
        };
        plasman.addEventListener('click', () => {
            if (!this.mojRed) {
                const mesto = this.strana?.mesto;
                if (mesto) this.ucitajListu(Math.floor((mesto - 1) / 50) * 50, true);
                return;
            }
            if (this.strana.od && plasman.classList.contains('skok-na-vrh')) return this.ucitajListu();
            const red = this.mojRed;
            lista.scrollTop = plasman.classList.contains('skok-na-vrh')
                ? 0
                : red.offsetTop - (lista.clientHeight - red.offsetHeight) / 2;
            osveziSkok();
        });
        lista.addEventListener('scroll', osveziSkok, { passive: true });
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(osveziSkok).observe(lista);
        this.osveziSkok = osveziSkok;
    },

    // Prikazuje glavni ekran za top listu i povlači podatke iz baze
    otvoriEkran: function() {
        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;

        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        this.prikaziIntro(() => {
            this.otvoriSadrzaj();
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    otvoriSadrzaj: function() {
        UIManager.prikaziEkran('toplista-screen');
        this.podaci = {};
        this.aktivnaGrupa = 'globalno';
        this.aktivnaKategorija = 'svaVremena';
        this.promeniIgru('zemljopis');
    },

    promeniIgru: function(igra) {
        if (igra !== 'zemljopis' && igra !== 'kviz') return;
        this.aktivnaIgra = igra;
        this.ucitajListu();
    },

    ucitajListu(od = 0, skok = false) {
        const zahtev = { igra: this.aktivnaIgra, grupa: this.aktivnaGrupa,
            lista: this.aktivnaKategorija, od, oznaka: this.strana?.oznaka };
        this.strana = { ucitavanje: true };
        this.osveziPrikaz();
        RangListe.ucitaj(this, 'podaci', 'toplista-screen', zahtev, p => {
            this.strana = p;
            this.osveziPrikaz();
            if (skok) this.mojRed?.scrollIntoView({ block: 'center' });
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('toplista-intro-overlay');
        window.Animacije.soba(this, overlay, '--toplista-intro-ms', callback);
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('toplista-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('toplista-entering');
        void ekran.offsetWidth;
        ekran.classList.add('toplista-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('toplista-entering'), 720);
    },

    promeniGrupu: function(grupa) {
        this.aktivnaGrupa = grupa;
        this.ucitajListu();
    },

    promeniKategoriju: function(period) {
        this.aktivnaKategorija = period;
        this.ucitajListu();
    },

    prikaziMojPlasman: function(lista, mojPlayerId, mojNadimak) {
        const plasman = document.getElementById('toplista-moj-plasman');
        if (!plasman) return;

        const lokalniIndex = lista.findIndex(igrac => (
            (mojPlayerId && igrac.playerId === mojPlayerId)
            || (!mojPlayerId && !igrac.playerId && igrac.ime === mojNadimak)
        ));
        const mojIndex = this.strana.mesto - 1;
        plasman.classList.remove('skok-na-vrh');
        const formatirajBroj = vrednost => new Intl.NumberFormat('sr-RS').format(vrednost);

        plasman.replaceChildren();
        plasman.hidden = false;
        plasman.classList.toggle('nije-na-listi', mojIndex === -1);

        const slika = mojIndex === -1
            ? 'assets/linijski-grafikon-clay-3d.png'
            : this.medalje[mojIndex]?.src;
        const ikona = document.createElement(slika ? 'img' : 'span');
        if (slika) {
            ikona.src = slika;
            ikona.alt = '';
        } else {
            ikona.className = 'zvezda-ikona';
        }
        ikona.setAttribute('aria-hidden', 'true');

        const sadrzaj = document.createElement('span');
        sadrzaj.className = 'toplista-moj-plasman-sadrzaj';
        sadrzaj.setAttribute('aria-live', 'polite');
        const naslov = document.createElement('small');
        naslov.textContent = 'Tvoj plasman';
        sadrzaj.append(naslov);

        if (mojIndex === -1) {
            const poruka = document.createElement('strong');
            poruka.textContent = 'Još nemaš poene na ovoj listi';
            sadrzaj.append(poruka);
        } else {
            const opis = document.createElement('strong');
            opis.textContent = `#${mojIndex + 1} od ${formatirajBroj(this.strana.ukupno)} · ${formatirajBroj(this.strana.mojBroj)} ${Termini.oblik(this.strana.mojBroj, 'poen')}`;
            sadrzaj.append(opis);
        }

        plasman.append(ikona, sadrzaj);
        plasman.disabled = mojIndex === -1;
        if (mojIndex !== -1) {
            const skok = document.createElement('span');
            skok.className = 'toplista-skok';
            skok.innerHTML = '<span class="toplista-skok-do-mene">Pronađi me</span><span class="toplista-skok-na-vrh">Na vrh ↑</span>';
            plasman.append(skok);
        }
        return lokalniIndex;
    },

    osveziPrikaz: function() {
        const kontejner = document.getElementById('toplista-sadrzaj');
        const izbor = ['igra-' + this.aktivnaIgra, 'tab-' + this.aktivnaGrupa, 'subtab-' + this.aktivnaKategorija];
        document.querySelectorAll('#toplista-screen .toplista-shell .menu-btn').forEach(btn => {
            const aktivno = izbor.includes(btn.id);
            btn.classList.toggle('active', aktivno);
            btn.setAttribute('aria-pressed', String(aktivno));
        });
        this.mojRed = null;
        kontejner.scrollTop = 0;
        const podaci = this.strana;
        if (!podaci || podaci.ucitavanje || podaci.greska) {
            document.getElementById('toplista-moj-plasman').hidden = true;
            kontejner.innerHTML = '<div class="toplista-empty"><p role="status"></p></div>';
            const panel = kontejner.firstElementChild;
            panel.firstElementChild.textContent = podaci?.greska
                ? 'Lista trenutno nije dostupna.'
                : 'Učitavanje liste…';
            if (podaci?.greska) {
                const ponovi = document.createElement('button');
                ponovi.type = 'button';
                ponovi.className = 'menu-btn toplista-ponovi';
                ponovi.textContent = 'Pokušaj ponovo';
                ponovi.addEventListener('click', () => this.promeniIgru(this.aktivnaIgra));
                panel.append(ponovi);
            }
            return;
        }
        const polje = { nedeljni: 'nedeljniPoeni', mesecni: 'mesecniPoeni', svaVremena: 'svaVremenaPoeni' }[this.aktivnaKategorija];
        const lista = podaci.redovi.map(i => ({
            playerId: i.playerId, ime: i.nadimak, avatar: i.avatar || 'atlas', poeni: i[polje]
        }));

        // Čitamo identitet lokalnog igrača da bi njegova kartica bila jasno označena.
        const mojePostavke = typeof PodesavanjaManager !== 'undefined'
            ? PodesavanjaManager.postavke
            : {};
        const mojPlayerId = mojePostavke.playerId;
        const mojNadimak = mojePostavke.nadimak || "Igrač";

        const mojIndex = this.prikaziMojPlasman(lista, mojPlayerId, mojNadimak);

        if (!lista.length) {
            kontejner.innerHTML = '<div class="toplista-empty"></div>';
            kontejner.firstChild.textContent = this.aktivnaIgra === 'kviz'
                ? 'Završi svih sedam rundi javnog duela ili duela sa prijateljem i osvoji bar jedan poen. Trening se ne računa.'
                : 'Završi javni meč ili meč sa prijateljima i osvoji bar jedan poen. Solo se ne računa.';
            return;
        }

        const escapeHtml = vrednost => String(vrednost ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');

        const avatarHtml = (avatarId) => {
            if (typeof PodesavanjaManager === 'undefined') {
                return '<img class="profil-ikona" src="assets/profil-clay-3d.png" alt="" decoding="async">';
            }

            const avatar = PodesavanjaManager.avatari.find(a => a.id === avatarId)
                || PodesavanjaManager.avatari.find(a => a.id === 'atlas')
                || PodesavanjaManager.avatari[0];
            return PodesavanjaManager.napraviAvatarSvg(avatar);
        };

        let html = '';
        lista.forEach((igrac, red) => {
            const index = podaci.od + red;
            let medalja = "";
            if (index < this.medalje.length) {
                const medaljaPodaci = this.medalje[index];
                medalja = `<img class="toplista-medalja" src="${medaljaPodaci.src}" alt="${medaljaPodaci.alt}" decoding="async">`;
            }
            else medalja = `<span class="toplista-redni-broj">${index + 1}.</span>`;

            const isMe = red === mojIndex;
            const poeni = Number.isFinite(Number(igrac.poeni)) ? Number(igrac.poeni) : 0;
            html += `
                <article class="toplista-red${isMe ? ' ja' : ''}" style="--toplista-red-delay: ${Math.min(index, 10) * 55}ms;">
                    <span class="toplista-medalja-slot">${medalja}</span>
                    <span class="toplista-avatar" aria-hidden="true">${avatarHtml(igrac.avatar)}</span>
                    <div class="toplista-igrac-podaci">
                        <span class="toplista-pozicija">${index + 1}. mesto${isMe ? ' · Ti' : ''}</span>
                        <span class="toplista-igrac" data-zadrzi-izvorno-pismo="true">${escapeHtml(igrac.ime)}</span>
                    </div>
                    <span class="toplista-poeni" aria-label="${Termini.broj(poeni, 'poen')}">
                        <b>${poeni}</b>
                        <span class="toplista-poeni-oznaka">${Termini.oblik(poeni, 'poen')}</span>
                    </span>
                </article>
            `;
        });

        kontejner.innerHTML = RangListe.navigacija(podaci, 'TopListaManager') + html;
        this.mojRed = kontejner.querySelector('.toplista-red.ja');
        this.osveziSkok();
    }
};

TopListaManager.init();
