// globalchat.js - Menadžer za bezbedni Globalni Chat

const GlobalChatManager = {
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,
    proveraUToku: false,
    prihvatanjeUToku: false,
    cekaProfil: false,
    slanjeUToku: false,
    status: null,
    poruke: [],
    neprocitane: new Set(),
    utisaniPlayerIds: new Set(),

    init: function() {
        this.ucitajUtisaneIgrace();
        const input = document.getElementById('chat-input');
        if (input) {
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    this.posaljiPoruku();
                }
            });
            input.addEventListener('input', () => this.azurirajBrojacZnakova());
        }
        this.azurirajBrojacZnakova();
        this.azurirajStanjePisanja();
        document.addEventListener('visibilitychange', () => {
            if (this.chatJeVidljiv()) {
                if (this.potrebanPrikaz) this.prikaziSvePoruke();
                this.oznaciProcitano();
            }
        });
    },

    chatJeVidljiv: function() {
        return !document.hidden && document.getElementById('global-chat-screen')?.classList.contains('active');
    },

    osveziBrojPoruka: function() {
        const broj = document.getElementById('meni-chat');
        if (!broj) return;
        broj.textContent = String(this.neprocitane.size);
        broj.classList.toggle('nove-poruke', this.neprocitane.size > 0);
    },

    oznaciProcitano: function() {
        this.neprocitane.clear();
        this.osveziBrojPoruka();
    },

    poveziSokete: function(socket) {
        if (!socket || this.socket === socket) return;
        this.socket = socket;
        socket.on('disconnect', () => {
            this.cekaProfil = true;
            this.azurirajStanjePisanja();
        });
        socket.on('connect', () => {
            if (this.cekaProfil) this.azurirajStanjePisanja();
        });
        socket.on('podaciProfila', () => {
            if (!this.cekaProfil) return;
            this.cekaProfil = false;
            this.azurirajStanjePisanja();
            if (this.jeChatOtvoren()) {
                socket.timeout(8000).emit('traziIstorijuChata', (greska, odgovor) => {
                    if (greska || !odgovor?.uspeh || !this.jeChatOtvoren()) return;
                    this.status = odgovor.status || this.status;
                    this.azurirajStanjePisanja();
                });
            }
        });

        socket.off('istorijaChata');
        socket.off('novaGlobalnaPoruka');
        socket.off('chatStatusAzuriran');

        socket.on('istorijaChata', (poruke) => {
            this.poruke = Array.isArray(poruke) ? poruke : [];
            this.potrebanPrikaz = true;
            if (this.chatJeVidljiv()) this.prikaziSvePoruke();
        });

        socket.on('novaGlobalnaPoruka', (poruka) => {
            if (!poruka || !poruka.id || !poruka.playerId) return;
            if (this.poruke.some(postojeca => postojeca.id === poruka.id)) return;
            this.poruke.push(poruka);
            if (this.poruke.length > 75) {
                const stara = this.poruke.shift();
                this.neprocitane.delete(stara.id);
                if (this.chatJeVidljiv()) {
                    const prva = document.querySelector('#chat-messages .chat-msg');
                    if (prva?.dataset.messageId === String(stara.id)) prva.remove();
                } else this.potrebanPrikaz = true;
            }
            const utisan = this.jeIgracUtisan(poruka.playerId);
            if (!utisan && poruka.playerId !== this.mojPlayerId() && !this.chatJeVidljiv()) {
                this.neprocitane.add(poruka.id);
            }
            this.osveziBrojPoruka();
            if (!utisan && this.chatJeVidljiv()) this.prikaziPorukuUUI(poruka);
            else if (!utisan) this.potrebanPrikaz = true;
        });

        socket.on('chatStatusAzuriran', (status) => {
            this.status = status || null;
            this.azurirajStanjePisanja();
            if (status && (status.banovan || status.umutan) && this.jeChatOtvoren()) {
                UIManager.prikaziObavestenje('Globalni čet', status.poruka || 'Slanje poruka je trenutno onemogućeno.', null, 'U redu');
            }
        });
    },

    proveriIPrikazi: function() {
        if (this.proveraUToku || this.otvaranjeUToku || this.prihvatanjeUToku) return;
        if (!Game.socket || !Game.socket.connected) {
            UIManager.prikaziObavestenje('Nema konekcije', 'Povezivanje na server je u toku, molim te sačekaj par sekundi...', null, 'Zatvori');
            return;
        }

        this.proveraUToku = true;
        Game.socket.timeout(8000).emit('traziChatStatus', (greska, odgovor) => {
            this.proveraUToku = false;
            if (!this.mozeOtvaranje()) return;
            if (greska || !odgovor || !odgovor.uspeh) {
                UIManager.prikaziObavestenje('Globalni čet', odgovor?.poruka || 'Sačekaj da se tvoj profil prijavi, pa pokušaj ponovo.', null, 'U redu');
                return;
            }

            this.status = odgovor.status || null;
            this.cekaProfil = false;
            this.azurirajStanjePisanja();
            if (this.status?.banovan || this.status?.umutan) {
                UIManager.prikaziObavestenje('Globalni čet', this.status.poruka || 'Slanje poruka je trenutno onemogućeno.', null, 'U redu');
                return;
            }
            if (this.status?.pravilaPrihvacena) {
                this.otvoriChat();
            } else {
                const modal = document.getElementById('chat-rules-modal');
                if (modal) modal.classList.add('active');
            }
        });
    },

    mozeOtvaranje: function() {
        return document.querySelector('#main-menu.active') && !document.querySelector(
            '.door-overlay.active, .modal-overlay.active, #player-select-overlay.active, dialog[open]'
        );
    },

    prihvatiPravila: function() {
        if (this.prihvatanjeUToku) return;
        if (!Game.socket?.connected) {
            UIManager.prikaziObavestenje('Nema konekcije', 'Pokušaj ponovo kada se veza uspostavi.');
            return;
        }
        this.prihvatanjeUToku = true;
        Game.socket.timeout(8000).emit('prihvatiChatPravila', (greska, odgovor) => {
            this.prihvatanjeUToku = false;
            if (!document.querySelector('#chat-rules-modal.active')) return;
            if (greska || !odgovor || !odgovor.uspeh) {
                UIManager.prikaziObavestenje('Pravila četa', odgovor?.poruka || 'Pravila trenutno nije moguće sačuvati.', null, 'U redu');
                return;
            }
            this.status = odgovor.status || null;
            this.azurirajStanjePisanja();
            const modal = document.getElementById('chat-rules-modal');
            if (modal) modal.classList.remove('active');
            if (this.mozeOtvaranje()) this.otvoriChat();
        });
    },

    otvoriChat: function() {
        if (this.otvaranjeUToku || !Game.socket || !Game.socket.connected) return;
        this.otvaranjeUToku = true;

        if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();

        Game.socket.timeout(8000).emit('traziIstorijuChata', (greska, odgovor) => {
            if (!this.mozeOtvaranje()) {
                this.otvaranjeUToku = false;
                return;
            }
            if (!greska && odgovor?.status) {
                this.status = odgovor.status;
                this.azurirajStanjePisanja();
            }
            if (greska || !odgovor?.uspeh) {
                this.otvaranjeUToku = false;
                UIManager.prikaziObavestenje('Globalni čet', odgovor?.poruka || 'Istoriju poruka trenutno nije moguće učitati.', null, 'U redu');
                return;
            }
            this.prikaziIntro(() => {
                UIManager.prikaziEkran('global-chat-screen');
                this.prikaziSvePoruke();
                if (this.chatJeVidljiv()) this.oznaciProcitano();
                this.pokreniBlagiUlazakUSobu();
                this.azurirajStanjePisanja();
                requestAnimationFrame(() => this.azurirajBrojacZnakova());
                this.otvaranjeUToku = false;
            });
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('global-chat-intro-overlay');
        const smanjeniPokret = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const trajanje = smanjeniPokret ? 420 : this.introTrajanjeMs;
        const trajanjeZatvaranja = smanjeniPokret ? 160 : Math.min(420, trajanje);

        if (!overlay) {
            setTimeout(callback, trajanje);
            return;
        }

        clearTimeout(this.introTajmer);
        overlay.style.setProperty('--global-chat-intro-ms', `${trajanje}ms`);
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
        const ekran = document.getElementById('global-chat-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('global-chat-entering');
        void ekran.offsetWidth;
        ekran.classList.add('global-chat-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('global-chat-entering'), 720);
    },

    posaljiPoruku: function() {
        const input = document.getElementById('chat-input');
        if (!input || this.slanjeUToku || this.status?.banovan || this.status?.umutan) return;

        const tekst = input.value.trim();
        if (!tekst || !Game.socket?.connected || this.cekaProfil) return;

        this.slanjeUToku = true;
        this.azurirajStanjePisanja();
        Game.socket.timeout(8000).emit('posaljiGlobalnuPoruku', { tekst }, (greska, odgovor) => {
            this.slanjeUToku = false;
            this.azurirajStanjePisanja();
            if (greska || !odgovor || !odgovor.uspeh) {
                if (this.chatJeVidljiv()) UIManager.prikaziObavestenje('Slanje nije potvrđeno', odgovor?.poruka || 'Proveri razgovor pre ponovnog slanja.', null, 'U redu');
                return;
            }
            if (input.value.trim() === tekst) input.value = '';
            this.azurirajBrojacZnakova();
            if (this.chatJeVidljiv() && !document.querySelector('.modal-overlay.active, dialog[open]')) input.focus();
        });
    },

    prikaziSvePoruke: function() {
        const container = document.getElementById('chat-messages');
        if (!container) return;

        container.setAttribute('aria-live', 'off');
        this.potrebanPrikaz = false;
        const fragment = document.createDocumentFragment();
        const vidljivePoruke = this.poruke.filter(poruka => !this.jeIgracUtisan(poruka.playerId));
        if (vidljivePoruke.length === 0) {
            const prazno = document.createElement('p');
            prazno.className = 'global-chat-empty';
            prazno.textContent = this.poruke.length
                ? 'Sve dostupne poruke su utišane.'
                : 'Još uvek nema poruka. Započni razgovor!';
            fragment.appendChild(prazno);
        } else {
            vidljivePoruke.forEach(poruka => this.prikaziPorukuUUI(poruka, { fragment }));
        }
        container.replaceChildren(fragment);
        container.setAttribute('aria-live', 'polite');
        this.skrolujDole();
    },

    prikaziPorukuUUI: function(poruka, opcije = {}) {
        const container = document.getElementById('chat-messages');
        if (!container || !poruka || this.jeIgracUtisan(poruka.playerId)) return;

        if (!opcije.fragment) container.querySelector('.global-chat-empty')?.remove();
        const pratiDno = !opcije.fragment && container.scrollHeight - container.scrollTop - container.clientHeight < 44;
        const jeMoja = poruka.playerId === this.mojPlayerId();
        const porukaEl = document.createElement('article');
        porukaEl.className = `chat-msg ${jeMoja ? 'mojna' : 'tudja'}`;
        porukaEl.dataset.messageId = poruka.id;
        porukaEl.dataset.playerId = poruka.playerId;

        const zaglavlje = document.createElement('div');
        zaglavlje.className = 'chat-msg-header';
        const ime = document.createElement('span');
        ime.className = 'chat-ime';
        ime.setAttribute('data-zadrzi-izvorno-pismo', 'true');
        ime.textContent = poruka.ime || 'Igrač';
        zaglavlje.appendChild(ime);
        if (jeMoja) {
            const mojaOznaka = document.createElement('span');
            mojaOznaka.className = 'chat-self-label';
            mojaOznaka.textContent = '(TI)';
            zaglavlje.appendChild(mojaOznaka);
        }
        porukaEl.appendChild(zaglavlje);

        const tekst = document.createElement('span');
        tekst.className = 'chat-tekst';
        tekst.setAttribute('data-zadrzi-izvorno-pismo', 'true');
        tekst.textContent = poruka.tekst || '';
        porukaEl.appendChild(tekst);

        if (!jeMoja) {
            const akcije = document.createElement('div');
            akcije.className = 'chat-msg-actions';
            akcije.appendChild(this.napraviAkcijuPoruke('Prijavi', 'chat-report-btn', () => this.potvrdiPrijavuPoruke(poruka)));
            akcije.appendChild(this.napraviAkcijuPoruke('Utišaj', 'chat-mute-btn', () => this.utisajIgraca(poruka)));
            if (this.status?.moderator) {
                akcije.appendChild(this.napraviAkcijuPoruke('Utišaj 24 h', 'chat-moderate-btn', () => this.potvrdiModeraciju(poruka, 'mute24h')));
                akcije.appendChild(this.napraviAkcijuPoruke('Blokiraj trajno', 'chat-moderate-btn chat-ban-btn', () => this.potvrdiModeraciju(poruka, 'ban')));
            }
            porukaEl.appendChild(akcije);
        }

        (opcije.fragment || container).appendChild(porukaEl);
        if (!opcije.fragment && (jeMoja || pratiDno)) this.skrolujDole();
    },

    napraviAkcijuPoruke: function(tekst, klasa, akcija) {
        const dugme = document.createElement('button');
        dugme.type = 'button';
        dugme.className = `chat-msg-action ${klasa}`;
        dugme.textContent = tekst;
        dugme.addEventListener('click', akcija);
        return dugme;
    },

    potvrdiPrijavuPoruke: function(poruka) {
        UIManager.prikaziPotvrdu(
            'Prijavi poruku',
            `Da li želiš da prijaviš poruku igrača ${this.escapeTekstZaPotvrdu(poruka.ime)}?`,
            () => this.prijaviPoruku(poruka),
            'Prijavi',
            'Odustani',
            { oprez: true }
        );
    },

    prijaviPoruku: function(poruka) {
        if (!Game.socket || !Game.socket.connected || !poruka?.id) return;
        Game.socket.timeout(8000).emit('prijaviChatPoruku', { porukaId: poruka.id, razlog: 'drugo' }, (greska, odgovor) => {
            UIManager.prikaziObavestenje(
                odgovor?.uspeh ? 'Prijava je poslata' : 'Prijava nije poslata',
                odgovor?.uspeh ? 'Hvala što pomažeš da čet ostane bezbedan.' : (odgovor?.poruka || 'Pokušaj ponovo malo kasnije.'),
                null,
                'U redu'
            );
        });
    },

    utisajIgraca: function(poruka) {
        if (!poruka?.playerId) return;
        this.utisaniPlayerIds.add(poruka.playerId);
        this.sacuvajUtisaneIgrace();
        this.prikaziSvePoruke();
        UIManager.prikaziObavestenje('Igrač je utišan', `Više nećeš videti poruke igrača ${this.escapeTekstZaPotvrdu(poruka.ime)} na ovom uređaju.`, null, 'U redu');
    },

    potvrdiModeraciju: function(poruka, akcija) {
        const trajno = akcija === 'ban';
        UIManager.prikaziPotvrdu(
            trajno ? 'Trajna blokada' : 'Utišavanje na 24 sata',
            trajno
                ? `Trajno blokirati igrača ${this.escapeTekstZaPotvrdu(poruka.ime)} iz globalnog četa?`
                : `Utišati igrača ${this.escapeTekstZaPotvrdu(poruka.ime)} na 24 sata?`,
            () => this.moderirajIgraca(poruka.playerId, akcija),
            trajno ? 'Blokiraj' : 'Utišaj',
            'Odustani',
            { oprez: true }
        );
    },

    moderirajIgraca: function(playerId, akcija) {
        if (!Game.socket || !Game.socket.connected) return;
        Game.socket.timeout(8000).emit('moderirajChatIgraca', { playerId, akcija }, (greska, odgovor) => {
            UIManager.prikaziObavestenje(
                odgovor?.uspeh ? 'Moderacija je primenjena' : 'Moderacija nije uspela',
                odgovor?.uspeh ? 'Igrač je obavešten o ograničenju četa.' : (odgovor?.poruka || 'Pokušaj ponovo malo kasnije.'),
                null,
                'U redu'
            );
        });
    },

    get kljucUtisanih() {
        const id = PodesavanjaManager.postavke.playerId;
        return id ? 'zemljopis_chat_utisani_v1_' + id : null;
    },

    ucitajUtisaneIgrace: function() {
        this.utisaniPlayerIds.clear();
        if (!this.kljucUtisanih) return;
        try {
            const sacuvano = JSON.parse(localStorage.getItem(this.kljucUtisanih));
            if (Array.isArray(sacuvano)) {
                this.utisaniPlayerIds = new Set(sacuvano.filter(playerId => typeof playerId === 'string' && playerId.length <= 100).slice(-200));
            }
        } catch (error) {
            this.utisaniPlayerIds = new Set();
        }
    },

    sacuvajUtisaneIgrace: function() {
        if (this.kljucUtisanih) localStorage.setItem(this.kljucUtisanih, JSON.stringify([...this.utisaniPlayerIds].slice(-200)));
    },

    jeIgracUtisan: function(playerId) {
        return Boolean(playerId && this.utisaniPlayerIds.has(playerId));
    },

    mojPlayerId: function() {
        return typeof PodesavanjaManager !== 'undefined'
            ? PodesavanjaManager.postavke.playerId
            : null;
    },

    azurirajStanjePisanja: function() {
        const input = document.getElementById('chat-input');
        const dugme = document.querySelector('.global-chat-send');
        const zakljucano = this.slanjeUToku || Boolean(this.status?.banovan || this.status?.umutan);
        if (input) {
            input.disabled = zakljucano;
            input.placeholder = this.status?.banovan || this.status?.umutan
                ? (this.status.poruka || 'Slanje poruka je trenutno onemogućeno.')
                : 'Unesi poruku...';
        }
        if (dugme) dugme.disabled = zakljucano || this.cekaProfil;
        const veza = document.getElementById('chat-veza');
        if (veza) {
            veza.hidden = !this.cekaProfil;
            veza.textContent = !this.cekaProfil ? '' : this.socket?.connected
                ? 'Čekamo potvrdu profila. Ako je potrebno, prijavi se ponovo.'
                : 'Veza je prekinuta. Čekamo ponovno povezivanje…';
        }
    },

    azurirajBrojacZnakova: function() {
        const input = document.getElementById('chat-input');
        const brojac = document.getElementById('chat-character-count');
        if (!input) return;

        const maksimum = Number(input.maxLength) > 0 ? Number(input.maxLength) : 180;
        if (brojac) brojac.textContent = `${input.value.length}/${maksimum}`;

        if (input.getClientRects().length === 0) {
            input.style.height = '';
            input.style.overflowY = 'hidden';
            return;
        }

        input.style.height = 'auto';
        const maksimalnaVisina = 128;
        input.style.height = `${Math.min(input.scrollHeight, maksimalnaVisina)}px`;
        input.style.overflowY = input.scrollHeight > maksimalnaVisina ? 'auto' : 'hidden';
    },

    jeChatOtvoren: function() {
        return document.getElementById('global-chat-screen')?.classList.contains('active');
    },

    escapeTekstZaPotvrdu: function(tekst) {
        return String(tekst || 'ovog igrača').replace(/[&<>'"]/g, znak => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
        })[znak]);
    },

    skrolujDole: function() {
        const container = document.getElementById('chat-messages');
        if (container) container.scrollTop = container.scrollHeight;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    GlobalChatManager.init();
});
