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
    imenaUtisanih: new Map(),

    sesija: 0,
    zahtev(dogadjaj, podaci, odgovor) {
        const sesija = this.sesija, id = this.mojPlayerId();
        const veza = Game.socket;
        if (!veza?.connected) return odgovor(true);
        if(dogadjaj.startsWith('chat:') || dogadjaj==='traziChatStatus' || dogadjaj==='prihvatiChatPravila')
            podaci={...podaci,protokol:28};
        const istorija = dogadjaj === 'traziIstorijuChata';
        const prethodni = this.istorijaUToku;
        if (istorija && prethodni?.veza === veza && prethodni.socketId === veza.id &&
            prethodni.sesija === sesija && prethodni.id === id) {
            prethodni.odgovori.add(odgovor);
            return;
        }
        const red = istorija ? { veza, socketId:veza.id, sesija, id, odgovori:new Set([odgovor]) } : null;
        if (red) this.istorijaUToku = red;
        veza.timeout(8000).emit(dogadjaj, podaci, (greska, rezultat) => {
            if (red) {
                if (this.istorijaUToku !== red) return;
                this.istorijaUToku = null;
            }
            if (sesija !== this.sesija || id !== this.mojPlayerId() || veza !== Game.socket) return;
            if (rezultat?.status?.playerId === id) this.primeniStatus(rezultat.status);
            if (!red) return odgovor(greska, rezultat);
            for (const fn of red.odgovori) {
                if (sesija !== this.sesija || id !== this.mojPlayerId() || veza !== Game.socket) break;
                fn(greska, rezultat);
            }
        });
    },

    oznaciRezim(privatne){
        const t=s=>PodesavanjaManager.formatirajTekst(s);
        const meni=document.getElementById('meni-chat')?.closest?.('button');
        if(!meni) return;
        meni.title=t(privatne?'Privatne čet sobe':'Globalni čet');
        const labela=meni.querySelector('.status-label');
        if(labela) labela.textContent=meni.title+t(', nepročitane poruke');
        const naslov=document.querySelector('#global-chat-intro-overlay .room-word');
        if(naslov){
            naslov.dataset.pismoTekstLatinica=privatne?'ČET SOBE':'GLOBALNI ČET';
            naslov.dataset.pismoTekstCirilica=privatne?'ЧЕТ СОБЕ':'ГЛОБАЛНИ ЧЕТ';
            naslov.textContent=t(naslov.dataset.pismoTekstLatinica);
        }
        const opis=document.querySelector('#global-chat-intro-overlay .room-kicker');
        if(opis) opis.textContent=t(privatne?'RAZGOVARAJ SA PRIJATELJIMA':'POVEŽI SE SA SVIMA');
    },
    ocistiSesiju(privremeno=false) {
        this.prikazanaPravila=null;
        document.getElementById('chat-rules-modal')?.classList.remove('active');
        this.oznaciRezim(false);
        this.pozvaniPrijatelj = null;
        if (!privremeno && typeof CetSobe !== 'undefined') CetSobe.ocistiProfil(true);
        this.sesija++;
        this.istorijaUToku = null;
        clearTimeout(this.sat);
        globalThis.window?.Animacije?.prekini(this);
        const intro = document.getElementById('global-chat-intro-overlay');
        intro?.classList.remove('active', 'closing');
        intro?.setAttribute('aria-hidden', 'true');
        document.getElementById('chat-panel')?.close();
        document.querySelector('#chat-panel section')?.replaceChildren();
        document.getElementById('chat-messages')?.replaceChildren?.();
        this.imenaUtisanih.clear();
        this.utisaniPlayerIds.clear();
        this.poruke = [];
        this.oznaciProcitano();
        this.status = null;
        this.slanjeUToku = this.proveraUToku = this.otvaranjeUToku = this.prihvatanjeUToku = false;
        this.obnovaNijeUspela = false;
    },

    primeniStatus(status) {
        if (!status || status.playerId !== this.mojPlayerId()) return;
        this.status = status;
        this.oznaciRezim(status.privatneSobe===true);
        this.razlika = status.sada - Date.now();
        if (typeof CetSobe !== 'undefined' && CetSobe.otvoreno()) {
            if (status.banovan || !status.pravilaPrihvacena || !status.privatneSobe) CetSobe.zatvori();
            else if (status.umutan) CetSobe.lista();
        }
        if (status.banovan || !status.pravilaPrihvacena || (status.privatneSobe && this.jeChatOtvoren())) {
            this.poruke = [];
            this.oznaciProcitano();
            document.getElementById('chat-messages')?.replaceChildren();
            document.getElementById('chat-panel')?.close();
            if (this.jeChatOtvoren()) UIManager.prikaziEkran('main-menu');
        }
        this.azurirajStanjePisanja();
    },

    obnovi() {
        if (this.status?.privatneSobe || !Game.socket?.connected || !this.jeChatOtvoren()) return;
        this.cekaProfil = true;
        this.obnovaNijeUspela = false;
        this.azurirajStanjePisanja();
        this.zahtev('traziIstorijuChata', {}, (greska, odgovor) => {
            this.obnovaNijeUspela = Boolean(greska || !odgovor?.uspeh);
            this.cekaProfil = this.obnovaNijeUspela;
            if (!this.obnovaNijeUspela) this.ucitajUtisaneIgrace();
            else {
                this.poruke = [];
                this.oznaciProcitano();
            }
            this.azurirajStanjePisanja();
            if (this.chatJeVidljiv()) {
                this.prikaziSvePoruke();
                this.oznaciProcitano();
            }
        });
    },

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
        if(typeof CetSobe!=='undefined' && CetSobe.privatniBrojac?.()) return;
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
        if (this.socket) this.ocistiSesiju();
        this.socket = socket;
        if (typeof CetSobe !== 'undefined') CetSobe.povezi(socket);
        socket.on('disconnect', () => {
            if (socket !== this.socket) return;
            this.ocistiSesiju(true);
            this.cekaProfil = true;
            this.azurirajStanjePisanja();
        });
        socket.on('podaciProfila', () => Promise.resolve().then(() => {
            if (socket !== this.socket || !socket.connected) return;
            if (this.status && this.status.playerId !== this.mojPlayerId()) this.ocistiSesiju();
            this.ucitajUtisaneIgrace();
            if (this.jeChatOtvoren() && !this.status?.privatneSobe) this.obnovi();
            else {
                this.cekaProfil = false;
                this.azurirajStanjePisanja();
            }
        }));

        socket.on('uklonjenaChatPoruka', id => {
            if (socket !== this.socket) return;
            this.poruke = this.poruke.filter(p => p.id !== id);
            this.neprocitane.delete(id);
            this.osveziBrojPoruka();
            this.prikaziSvePoruke();
        });
        socket.off('istorijaChata');
        socket.off('novaGlobalnaPoruka');
        // Slušalac privatnih soba ostaje povezan. Uklanjamo samo svoju prethodnu funkciju.
        if(this.statusHandler) this.statusVeza?.off?.('chatStatusAzuriran',this.statusHandler);

        socket.on('istorijaChata', (poruke) => {
            if (socket !== this.socket || this.status?.privatneSobe) return;
            this.poruke = Array.isArray(poruke) ? poruke : [];
            this.potrebanPrikaz = true;
            if (this.chatJeVidljiv()) this.prikaziSvePoruke();
        });

        socket.on('novaGlobalnaPoruka', (poruka) => {
            if (socket !== this.socket || this.status?.privatneSobe || !poruka || !poruka.id || !poruka.playerId) return;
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

        this.statusVeza=socket;
        this.statusHandler=(status)=>{
            if (socket !== this.socket || status?.playerId !== this.mojPlayerId()) return;
            const otvoren = this.jeChatOtvoren();
            this.primeniStatus(status);
            if (status.banovan && otvoren) UIManager.prikaziObavestenje('Čet', status.poruka, null, 'U redu');
        };
        socket.on('chatStatusAzuriran',this.statusHandler);
    },

    proveriIPrikazi: function(prijateljId = null) {
        if (this.proveraUToku || this.otvaranjeUToku || this.prihvatanjeUToku) return;
        if(typeof CetSobe!=='undefined' && CetSobe.cekaProfil?.() && CetSobe.cekajOtvaranje(prijateljId)) return;
        if (!Game.socket || !Game.socket.connected) {
            UIManager.prikaziObavestenje('Nema veze sa serverom', 'Povezujemo se sa serverom. Sačekaj nekoliko sekundi…', null, 'Zatvori');
            return;
        }

        this.pozvaniPrijatelj = null;
        this.proveraUToku = true;
        this.zahtev('traziChatStatus', {}, (greska, odgovor) => this.zavrsiOtvaranje(prijateljId,greska,odgovor));
    },

    zavrsiOtvaranje(prijateljId,greska,odgovor) {
            this.proveraUToku = false;
            if (!this.mozeOtvaranje(prijateljId)) return;
            if(typeof CetSobe!=='undefined' && CetSobe.cekaProfil?.() && CetSobe.cekajOtvaranje(prijateljId)) return;
            if (greska || !odgovor || !odgovor.uspeh) {
                UIManager.prikaziObavestenje('Čet', odgovor?.poruka || 'Sačekaj da se tvoj profil prijavi, pa pokušaj ponovo.', null, 'U redu');
                return;
            }

            this.status = odgovor.status || null;
            this.obnovaNijeUspela = false;
            this.cekaProfil = false;
            this.azurirajStanjePisanja();
            if (this.status?.banovan) {
                UIManager.prikaziObavestenje('Čet', this.status.poruka || 'Slanje poruka je trenutno onemogućeno.', null, 'U redu');
                return;
            }
            if (prijateljId && !this.status?.privatneSobe) return;
            if (this.status?.pravilaPrihvacena) {
                this.otvoriChat(prijateljId);
            } else {
                this.pozvaniPrijatelj = prijateljId;
                const modal = document.getElementById('chat-rules-modal');
                const uvod = modal?.querySelector?.('#chat-rules-message p');
                if (uvod) uvod.textContent = PodesavanjaManager.formatirajTekst(this.status?.privatneSobe
                    ? 'Privatne sobe vidiš samo kao član. Za kreiranje izaberi od jednog do četiri prijatelja.'
                    : 'Ovo je Globalni čet. Razgovaraj pristojno i bezbedno.');
                const privatne=this.status?.privatneSobe===true;
                if(privatne && this.status.verzijaPravila!=='privatni-1')
                    return UIManager.prikaziObavestenje('Čet','Za nova pravila ažuriraj igru.');
                this.prikazanaPravila=privatne?{playerId:this.status.playerId,verzijaPravila:this.status.verzijaPravila}:{};
                for(const [id,tekst] of [
                    ['utisavanje','Lokalno utišavanje skriva poruke na ovom uređaju. Blokiranje važi na svim tvojim uređajima. Oba izbora menjaš u odeljku Privatnost četa.'],
                    ['mera','Prijave utiču samo na prioritet pregleda. O meri odlučuje moderator koji nije učestvovao u događaju. Utišani mogu čitati i prijavljivati.'],
                    ['rok','Soba čuva do 75 poruka iz poslednja 24 sata. Prijava sadrži samo filtrirani dokaz i razlog i čuva se 90 dana.']
                ]){
                    const p=document.getElementById('chat-pravila-'+id);
                    if(!p || !p.dataset) continue;
                    p.dataset.globalniTekst??=p.textContent;
                    p.textContent=PodesavanjaManager.formatirajTekst(privatne?tekst:p.dataset.globalniTekst);
                }
                if (modal) modal.classList.add('active');
            }
    },

    mozeOtvaranje: function(prijateljId = null) {
        return document.querySelector(prijateljId ? '#soba-prijatelja-screen.active' : '#main-menu.active') && !document.querySelector(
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
        this.zahtev('prihvatiChatPravila', this.prikazanaPravila || {}, (greska, odgovor) => {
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
            if (this.status?.banovan) return UIManager.prikaziObavestenje('Čet', this.status.poruka);
            const id = this.pozvaniPrijatelj;
            this.pozvaniPrijatelj = null;
            if (this.mozeOtvaranje(id)) this.otvoriChat(id);
        });
    },

    otvoriChat: function(prijateljId = null) {
        if (prijateljId) {
            const m = SobaPrijateljaManager;
            const p = m.prijatelji.find(x => x.playerId === prijateljId && x.obostrano);
            if (!this.status?.privatneSobe || !m.potvrdeneVeze() || !p || m.brisanjeUToku.has(prijateljId))
                return UIManager.prikaziObavestenje('Čet', 'Lista prijatelja se promenila. Proveri izbor.');
            if (this.status.umutan) return UIManager.prikaziObavestenje('Čet','Privremeno ne možeš slati pozivnice.');
            return CetSobe.otvori({playerId:p.playerId,ime:p.ime});
        }
        if (this.status?.privatneSobe === true) return CetSobe.otvori();
        if (this.otvaranjeUToku || !Game.socket || !Game.socket.connected) return;
        this.otvaranjeUToku = true;

        if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();

        this.zahtev('traziIstorijuChata', {}, (greska, odgovor) => {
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
            const sesija = this.sesija;
            this.prikaziIntro(() => {
                if (sesija !== this.sesija || this.status?.banovan || !this.status?.pravilaPrihvacena) {
                    this.otvaranjeUToku = false;
                    return;
                }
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
        window.Animacije.soba(this, overlay, '--global-chat-intro-ms', callback);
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
        this.zahtev('posaljiGlobalnuPoruku', { tekst }, (greska, odgovor) => {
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
                akcije.appendChild(this.napraviAkcijuPoruke('Moderiraj', 'chat-moderate-btn', () => this.izborMere(poruka)));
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

    panel(naslov, nazad) {
        const dialog = document.getElementById('chat-panel');
        dialog.querySelector('h2').textContent = naslov;
        const sadrzaj = document.createElement('section');
        dialog.querySelector('section').replaceWith(sadrzaj);
        const zatvori = dialog.querySelector('header button');
        zatvori.disabled = false;
        dialog.oncancel = e => {
            if (sadrzaj.inert) { e.preventDefault(); return; }
            if (sadrzaj.nazad || nazad) {
                e.preventDefault();
                const korak = sadrzaj.nazad;
                (korak || nazad)();
                if (korak !== sadrzaj.nazad || dialog.querySelector('section') !== sadrzaj)
                    window.Zvuci?.potvrdiPovratak?.();
            }
        };
        dialog.onclose = () => { if (!dialog.open) dialog.querySelector('section').replaceChildren(); };
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
        return sadrzaj;
    },

    stavka(roditelj, tekst, klik, izvorno = false) {
        const el = document.createElement(klik ? 'button' : 'p');
        if (izvorno) el.setAttribute('data-zadrzi-izvorno-pismo', 'true');
        el.textContent = tekst;
        if (klik) {
            el.type = 'button';
            el.onclick = klik;
        }
        roditelj.appendChild(el);
        return el;
    },

    razlozi: { uvrede: 'Vređanje i uznemiravanje', mrznja: 'Govor mržnje', spam: 'Spam i reklamiranje', drugo: 'Drugo' },
    akcije: { mute24h: 'Utišaj 24 h', ban: 'Blokiraj trajno', ukini: 'Ukini meru', ukloni: 'Ukloni poruku', odbaci: 'Odbaci prijavu' },

    potvrdiPrijavuPoruke(poruka) {
        const deo = this.panel('Prijavi poruku');
        this.stavka(deo, poruka.ime + ' · ' + poruka.tekst, null, true);
        this.stavka(deo, 'Izaberi razlog prijave');
        const izbor = document.createElement('div');
        for (const [razlog, naziv] of Object.entries(this.razlozi)) {
            this.stavka(deo, naziv, () => {
                deo.nazad = () => { izbor.replaceChildren(); delete deo.nazad; };
                izbor.replaceChildren();
                this.stavka(izbor, naziv);
                this.stavka(izbor, 'Pošalji prijavu', () => {
                    deo.closest('dialog').close();
                    this.zahtev('prijaviChatPoruku', { porukaId: poruka.id, razlog }, (greska, odgovor) => {
                        UIManager.prikaziObavestenje('Prijava', odgovor?.uspeh ? 'Prijava je poslata.' :
                            (odgovor?.poruka || 'Prijava nije potvrđena.'), null, 'U redu');
                    });
                });
            });
        }
        deo.appendChild(izbor);
    },

    utisajIgraca(poruka) {
        if (!poruka?.playerId) return;
        if (this.utisaniPlayerIds.size >= 200) return UIManager.prikaziObavestenje('Utišani igrači', 'Već imaš 200 utišanih igrača. Prvo ukloni nekoga sa liste.');
        const id = poruka.playerId;
        this.utisaniPlayerIds.add(id);
        this.imenaUtisanih.set(id, poruka.ime);
        if (!this.sacuvajUtisaneIgrace()) return;
        for (const p of this.poruke) if (p.playerId === id) this.neprocitane.delete(p.id);
        this.osveziBrojPoruka();
        this.prikaziSvePoruke();
        UIManager.prikaziObavestenje('Igrač je utišan', 'Poruke su skrivene na ovom uređaju. Možeš ih vratiti na listi „Utišani igrači“.', null, 'U redu');
    },

    listaUtisanih() {
        const deo = this.panel('Utišani igrači');
        if (!this.utisaniPlayerIds.size) this.stavka(deo, 'Nema utišanih igrača na ovom uređaju.');
        let i = 0;
        for (const id of this.utisaniPlayerIds) {
            i++;
            const ime = this.poruke.find(p => p.playerId === id)?.ime || this.imenaUtisanih.get(id);
            this.stavka(deo, ime || 'Igrač ' + i, null, !!ime);
            this.stavka(deo, 'Vrati prikaz poruka', () => {
                this.utisaniPlayerIds.delete(id);
                this.imenaUtisanih.delete(id);
                if (!this.sacuvajUtisaneIgrace()) return;
                this.prikaziSvePoruke();
                this.listaUtisanih();
            });
        }
    },

    pregled(vrsta = 'otvorene', strana = 0) {
        const nazivi = { otvorene: 'Prijave', resene: 'Rešene', mere: 'Aktivne mere', odluke: 'Evidencija' };
        const deo = this.panel(nazivi[vrsta]);
        for (const [tip, naziv] of Object.entries(nazivi)) this.stavka(deo, naziv, () => this.pregled(tip));
        const info = this.stavka(deo, 'Učitavanje…');
        this.zahtev('pregledModeracije', { vrsta, strana }, (greska, odgovor) => {
            if (!deo.isConnected || !deo.closest('dialog')?.open) return;
            if (!odgovor?.uspeh) { info.textContent = odgovor?.poruka || 'Pregled nije dostupan.'; return; }
            info.textContent = odgovor.redovi.length ? 'Strana ' + (strana + 1) : 'Nema stavki.';
            for (const red of odgovor.redovi) {
                const kartica = document.createElement('article');
                deo.appendChild(kartica);
                const vreme = t => new Date(t).toLocaleString('sr-Latn');
                if (vrsta === 'odluke') {
                    if (red.nadimak) this.stavka(kartica, red.nadimak, null, true);
                    this.stavka(kartica, vreme(red.vreme) + ' · ' + this.akcije[red.akcija] + ' · ' + red.stanje);
                    this.stavka(kartica, red.razlog, null, true);
                    continue;
                }
                const p = { id: red.porukaId, playerId: red.prijavljeniPlayerId || red.playerId, ime: red.prijavljeniNadimak || red.nadimak, tekst: red.tekst };
                this.stavka(kartica, p.ime, null, true);
                if (vrsta === 'mere') {
                    this.stavka(kartica, red.chatBanovanAt ? 'Trajna zabrana' : 'Utišan do ' + vreme(red.chatUmutkanDo));
                } else {
                    this.stavka(kartica, this.razlozi[red.razlog] + ' · ' + vreme(red.prijavljenoAt));
                    this.stavka(kartica, red.tekst, null, true);
                    this.stavka(kartica, red.resenoAt ? 'Rešeno · ' + this.akcije[red.odluka] : 'Otvoreno');
                }
                if (p.playerId !== this.mojPlayerId()) this.stavka(kartica, 'Moderiraj', () => this.izborMere(p, vrsta, strana));
            }
            if (strana) this.stavka(deo, 'Prethodna', () => this.pregled(vrsta, strana - 1));
            if (odgovor.dalje) this.stavka(deo, 'Sledeća', () => this.pregled(vrsta, strana + 1));
        });
    },

    izborMere(p, vrsta, strana) {
        const deo = this.panel('Odluka moderatora', vrsta ? () => this.pregled(vrsta, strana) : null);
        this.stavka(deo, p.ime, null, true);
        if (p.tekst) this.stavka(deo, p.tekst, null, true);
        const akcije = vrsta === 'mere' ? ['ukini'] : ['mute24h','ban','ukloni'];
        if (vrsta === 'otvorene') akcije.push('odbaci');
        const forma = document.createElement('div');
        for (const akcija of akcije) {
            this.stavka(deo, this.akcije[akcija], () => {
                deo.nazad = () => { forma.replaceChildren(); delete deo.nazad; };
                forma.replaceChildren();
                const unos = document.createElement('textarea');
                unos.placeholder = 'Obrazloženje odluke';
                unos.maxLength = 180;
                forma.appendChild(unos);
                const potvrdi = this.stavka(forma, 'Potvrdi · ' + this.akcije[akcija], () => {
                    const razlog = unos.value.trim();
                    if (!razlog) return unos.focus();
                    deo.inert = true;
                    deo.closest('dialog').querySelector('header button').disabled = true;
                    deo.querySelectorAll('button').forEach(b => b.disabled = true);
                    this.zahtev('moderirajChatIgraca', { playerId: p.playerId, porukaId: p.id, razlog, akcija }, (greska, odg) => {
                        if (!deo.isConnected || !deo.closest('dialog')?.open) return;
                        const rezultat = this.panel('Moderacija', () => this.pregled(vrsta, strana));
                        this.stavka(rezultat, odg?.uspeh ? 'Odluka je primenjena.' : odg?.poruka || 'Odluka nije potvrđena. Osveži pregled.');
                        this.stavka(rezultat, 'Pregled', () => this.pregled(vrsta, strana));
                    });
                });
                if (akcija === 'ban') potvrdi.setAttribute('data-oprez', '');
            });
        }
        deo.appendChild(forma);
        if (vrsta) this.stavka(deo, 'Nazad', () => window.zemljopisNazad()).setAttribute('data-nazad-zvuk', '');
    },

    get kljucUtisanih() {
        const id = PodesavanjaManager.postavke.playerId;
        return id ? 'zemljopis_chat_utisani_v1_' + id : null;
    },

    ucitajUtisaneIgrace: function() {
        this.imenaUtisanih = new Map();
        this.utisaniPlayerIds.clear();
        if (!this.kljucUtisanih) return;
        try {
            const sacuvano = JSON.parse(localStorage.getItem(this.kljucUtisanih));
            if (Array.isArray(sacuvano)) {
                const imena = JSON.parse(localStorage.getItem(this.kljucUtisanih + '_imena') || '[]');
                if (Array.isArray(imena)) this.imenaUtisanih = new Map(imena.filter(Array.isArray));
                this.utisaniPlayerIds = new Set(sacuvano.filter(playerId => typeof playerId === 'string' && playerId.length <= 100).slice(-200));
            }
        } catch (error) {
            this.utisaniPlayerIds = new Set();
        }
    },

    sacuvajUtisaneIgrace: function() {
        try {
            if (!this.kljucUtisanih) throw Error();
            localStorage.setItem(this.kljucUtisanih + '_imena', JSON.stringify([...this.imenaUtisanih]));
            localStorage.setItem(this.kljucUtisanih, JSON.stringify([...this.utisaniPlayerIds]));
            return true;
        } catch {
            this.ucitajUtisaneIgrace();
            document.getElementById('chat-panel')?.close();
            UIManager.prikaziObavestenje('Utišani igrači', 'Lista nije sačuvana na uređaju.');
            return false;
        }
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
        clearTimeout(this.sat);
        const mod = document.getElementById('chat-moderator');
        if (mod) mod.hidden = !this.status?.moderator || this.status.banovan || this.cekaProfil;
        const obnovi = document.getElementById('chat-obnovi');
        if (obnovi) obnovi.hidden = !this.obnovaNijeUspela;
        const zakljucano = this.cekaProfil || this.slanjeUToku || Boolean(this.status?.banovan || this.status?.umutan);
        if (input) {
            input.disabled = zakljucano;
            input.placeholder = this.status?.banovan || this.status?.umutan
                ? (this.status.poruka || 'Slanje poruka je trenutno onemogućeno.')
                : 'Unesi poruku…';
        }
        if (dugme) dugme.disabled = zakljucano || this.cekaProfil;
        const veza = document.getElementById('chat-veza');
        if (veza) {
            if (this.obnovaNijeUspela) {
                veza.hidden = false;
                veza.textContent = 'Čet nije osvežen. Pokušaj ponovo.';
                return;
            }
            if (this.status?.umutan && !this.cekaProfil && this.jeChatOtvoren()) {
                const ms = Date.parse(this.status.umutanDo) - Date.now() - this.razlika;
                veza.hidden = false;
                const sek = Math.max(0, Math.ceil(ms / 1000));
                const vreme = [Math.floor(sek / 3600), Math.floor(sek / 60) % 60, sek % 60];
                veza.textContent = 'Pisanje je onemogućeno još ' + vreme.map(n => String(n).padStart(2, '0')).join(':');
                this.sat = setTimeout(() => ms <= 1000 ? this.obnovi() : this.azurirajStanjePisanja(), Math.min(1000, Math.max(100, ms + 50)));
                return;
            }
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
        const visina = input.scrollHeight;
        input.style.height = `${Math.min(visina, maksimalnaVisina)}px`;
        input.style.overflowY = visina > maksimalnaVisina ? 'auto' : 'hidden';
    },

    jeChatOtvoren: function() {
        return document.getElementById('global-chat-screen')?.classList.contains('active');
    },

    skrolujDole: function() {
        const container = document.getElementById('chat-messages');
        if (container) container.scrollTop = container.scrollHeight;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    GlobalChatManager.init();
});
