// sobaprijatelja.js - Upravljanje prijateljima, zahtevima i oflajn dodavanjem

const SobaPrijateljaManager = {
    aktivniTab: 'lista',
    prijatelji: [], 
    zahtevi: [],
    poslati: [],
    red: [],
    obrada: new Set(),
    otvoren: null,
    poredak(a,b) {
        const rang = p => !p.online ? 2 : p.zauzet ? 1 : 0;
        return rang(a)-rang(b) || a.ime.localeCompare(b.ime,'sr-Latn');
    },
    poredakPoziva(a,b) {
        const rang = p => p.status ? (p.status === 'online' ? 0 : p.status === 'zauzet' ? 1 : 2)
            : !p.online ? 2 : p.zauzet ? 1 : 0;
        return rang(a)-rang(b) ||
            OnlineIgraciManager.abeceda.compare(PravilaNadimka.kljuc(a.ime),PravilaNadimka.kljuc(b.ime)) ||
            (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0);
    },
    potvrdeneVeze() {
        const p = this.potvrdaVeza;
        return !!(p && !this.stanjeListe && Game.socket?.connected && !Game.obnovaUToku &&
            p.veza === Game.socket && p.socketId === Game.socket.id && p.profil === PodesavanjaManager.postavke.playerId);
    },
    status(p) {
        const t = !p.online ? 'Van mreže' : p.zauzet ? 'Zauzet' : 'Dostupan';
        return PodesavanjaManager.formatirajTekst(t);
    },
    bezPrekida() {
        return !document.hidden && !Game.rundaUToku && !Game.onlineMec && !Game.cekanje &&
            !Game.obnovaUToku && !KvizManager.mecUToku && !KvizManager.cekanjeUToku &&
            !!document.querySelector('#main-menu.active,#online-igraci-screen.active,#soba-prijatelja-screen.active') &&
            !document.querySelector('#final-ranking-overlay.active,.door-overlay.active,#player-select-overlay.active,dialog[open],.modal-overlay.active,.ad-preview-overlay.active');
    },
    sledeci() {
        if (!this.red.length || this.otvoren || !this.bezPrekida()) return;
        const z = this.zahtevi.find(p => p.zahtevId === this.red[0]);
        if (!z) return;
        this.red.shift();
        this.prikaziZahtev(z);
    },
    prikaziZahtev(z) {
        if (!z || this.otvoren || !this.bezPrekida()) return;
        this.otvoren = z.zahtevId;
        document.getElementById('friend-request-name').textContent = z.ime;
        document.getElementById('btn-prihvati-zahtev').onclick = () => this.odgovoriNaZahtev(z,true);
        document.getElementById('btn-odbij-zahtev').onclick = () => this.odgovoriNaZahtev(z,false);
        document.getElementById('friend-request-modal').classList.add('active');
    },
    zatvoriZahtev() {
        this.otvoren = null;
        document.getElementById('friend-request-modal')?.classList.remove('active');
    },
    brisanjeUToku: new Set(),
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,

    istaSesija() {
        const veza = Game.socket, id = veza?.id, profil = PodesavanjaManager.postavke.playerId;
        const generacija = SinhronizacijaManager.generacijaProfila;
        return () => veza?.connected && Game.socket === veza && veza.id === id &&
            profil === PodesavanjaManager.postavke.playerId && generacija === SinhronizacijaManager.generacijaProfila;
    },

    ucitajVeze() {
        if (!Game.socket?.connected || this.citanje?.()) return;
        const vazi = this.istaSesija();
        this.citanje = vazi;
        if (!this.potvrdaVeza) this.stanjeListe = 'Učitavanje prijatelja…';
        Game.socket.timeout(8000).emit('traziOsvezenjePrijatelja', (greska, o) => {
            if (this.citanje !== vazi) return;
            this.citanje = null;
            if (!vazi()) return;
            if (greska || !o?.uspeh || !this.potvrdaVeza) {
                this.stanjeListe = 'Lista nije učitana. Pokušavamo ponovo…';
                if (typeof CetSobe !== 'undefined' && CetSobe.otvoreno()) CetSobe.osveziPrijatelje();
                if (typeof proveriIzborPrijatelja === 'function') proveriIzborPrijatelja();
                if (document.querySelector('#player-select-overlay.active #friends-dropdown:not([hidden])') &&
                    typeof pokaziPrijateljeZaPoziv === 'function') pokaziPrijateljeZaPoziv(currentSlotIndex,true);
                if (document.querySelector('#soba-prijatelja-screen.active')) this.osveziPrikaz();
            }
        });
    },

    prekidVeze() {
        this.citanje = null;
        this.stanjeListe = 'Čekamo vezu sa serverom.';
        const broj = document.getElementById('prijatelji-broj');
        if (broj) broj.textContent = '';
        document.getElementById('izbor-prijatelja')?.remove();
        document.getElementById('friends-dropdown')?.replaceChildren?.();
        this.onlinePrimljeno = this.vezePrimljene = undefined;
        this.potvrdaVeza = null;
        if (typeof proveriIzborPrijatelja === 'function') proveriIzborPrijatelja();
        this.red = [];
        this.zatvoriZahtev();
        this.obrada.clear();
        this.stanjeZahteva('');
        this.brisanjeUToku.clear();
        for (const p of this.prijatelji) {
            if (!p.obostrano) continue;
            p.online = p.zauzet = false;
            p.status = 'offline';
        }
        for (const id of ['online-igraci-lista','prijatelji-sadrzaj']) {
            const lista = document.getElementById(id);
            if (lista) lista.textContent = PodesavanjaManager.formatirajTekst('Čekamo vezu sa serverom.');
        }
    },

    poveziPretragu() {
        const polje = document.getElementById?.('prijatelji-upit');
        const obrisi = document.getElementById?.('prijatelji-obrisi');
        if (!polje || !obrisi) return;
        polje.addEventListener('input', () => {
            this.osveziPrikaz();
            document.getElementById('prijatelji-sadrzaj').scrollTop = 0;
        });
        polje.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !e.isComposing) {
                e.preventDefault();
                polje.blur();
            }
        });
        obrisi.addEventListener('pointerdown', e => e.preventDefault());
        obrisi.addEventListener('click', () => {
            polje.value = '';
            polje.dispatchEvent(new Event('input'));
            polje.focus({preventScroll:true});
        });
    },

    ocistiPretragu() {
        const polje = document.getElementById('prijatelji-upit');
        if (!polje) return;
        polje.blur();
        polje.value = '';
        document.getElementById('prijatelji-obrisi').hidden = true;
        document.getElementById('prijatelji-broj').textContent = '';
        document.getElementById('prijatelji-sadrzaj').replaceChildren();
    },

    prikazaniPrijatelji() {
        // Samo prikaz sobe menja redosled. Pozivi i zahtevi koriste svoje cele liste.
        const rang = p => !p.online ? 2 : p.zauzet ? 1 : 0;
        const uredjeni = this.prijatelji.map(p => ({
            ...p, imeZaRed:PravilaNadimka.kljuc(p.ime)
        })).sort((a,b) => rang(a)-rang(b) ||
            OnlineIgraciManager.abeceda.compare(a.imeZaRed,b.imeZaRed) ||
            (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0));
        const polje = document.getElementById('prijatelji-upit');
        return PretragaNadimka.filtriraj(uredjeni, polje?.value || '');
    },

    init: function() {
        if (this.pratiVidljivost) return;
        this.poveziPretragu();
        // Samo potvrđeni podaci tekućeg profila određuju raspoloživost i radnje.
        const dostupno = () => !document.hidden && !window.Animacije?.neaktivna &&
            Game.socket?.connected && Game.profilPrijavljen !== false && !Game.obnovaUToku;
        const izbor = '#player-select-overlay.overlay-private.active #friends-dropdown:not([hidden])';
        const lista = document.getElementById?.('friends-dropdown');
        const pratiIzbor = lista && typeof MutationObserver === 'function';
        if (pratiIzbor) {
            let otvorena = !lista.hidden;
            this.promenaIzbora = new MutationObserver(() => {
                const ulazak = !otvorena && !lista.hidden;
                otvorena = !lista.hidden;
                if (ulazak && dostupno() && document.querySelector(izbor) &&
                    (this.vezePrimljene == null || performance.now() - this.vezePrimljene >= 500))
                    this.ucitajVeze();
            });
            this.promenaIzbora.observe(lista, {attributes:true, attributeFilter:['hidden']});
        }
        const osvezi = () => {
            if (!dostupno()) return;
            const sada = performance.now();
            const online = document.querySelector('#online-igraci-screen.active');
            if (online && (this.onlinePrimljeno == null || sada - this.onlinePrimljeno >= 500))
                OnlineIgraciManager.ucitaj();

            const direktno = document.querySelector('#soba-prijatelja-screen.active,#friend-request-modal.active') ||
                document.querySelector(pratiIzbor ? izbor : '#player-select-overlay.overlay-private.active') ||
                document.querySelector('#player-select-overlay.overlay-private.active .invite-btn[data-player-id]');
            // Na javnoj listi osvežavamo samo odnose, bez prikaza dostupnosti.
            const istaSesija = this.potvrdaVeza?.veza === Game.socket &&
                this.potvrdaVeza.socketId === Game.socket.id &&
                this.potvrdaVeza.profil === PodesavanjaManager.postavke.playerId;
            const razmak = online && !direktno && istaSesija ? 15000 : 500;
            const istekao = z => z.rok <= Game.serverSada();
            if (((direktno || online) && (this.vezePrimljene == null || sada - this.vezePrimljene >= razmak)) ||
                this.zahtevi.some(istekao) || this.poslati.some(istekao))
                this.ucitajVeze();
            this.sledeci();
        };
        this.pratiVidljivost = () => {
            if (document.hidden || window.Animacije?.neaktivna) {
                clearInterval(this.osvezavanje);
                this.osvezavanje = null;
            } else if (this.osvezavanje == null) {
                this.osvezavanje = setInterval(osvezi, 5000);
            }
        };
        document.addEventListener('visibilitychange', this.pratiVidljivost);
        window.addEventListener('zemljopis-animacije', this.pratiVidljivost);
        this.pratiVidljivost();
    },

    napraviAvatar: function(avatarId) {
        if (typeof PodesavanjaManager !== 'undefined'
            && Array.isArray(PodesavanjaManager.avatari)
            && typeof PodesavanjaManager.napraviAvatarSvg === 'function') {
            const avatar = PodesavanjaManager.avatari.find(stavka => stavka.id === avatarId)
                || PodesavanjaManager.avatari[0];
            if (avatar) return PodesavanjaManager.napraviAvatarSvg(avatar);
        }

        return '<img src="assets/profil-clay-3d.png" width="192" height="192" alt="" aria-hidden="true">';
    },

    otvoriEkran: function() {
        if (!Game.socket || !Game.socket.connected) {
            UIManager.prikaziObavestenje("Nema veze sa serverom", "Potrebna je veza sa serverom.", null, "U redu");
            return;
        }
        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;

        if (typeof KeyboardManager !== 'undefined') {
            KeyboardManager.hideKeyboard();
        }

        // Podaci se učitavaju dok traje uvod, da ekran bude spreman pri ulasku.
        this.ucitajVeze();
        this.prikaziIntro(() => {
            UIManager.prikaziEkran('soba-prijatelja-screen');
            this.promeniTab('lista');
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('soba-prijatelja-intro-overlay');
        window.Animacije.soba(this, overlay, '--soba-prijatelja-intro-ms', callback);
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('soba-prijatelja-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('soba-prijatelja-entering');
        void ekran.offsetWidth;
        ekran.classList.add('soba-prijatelja-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('soba-prijatelja-entering'), 720);
    },

    promeniTab: function(tab) {
        this.aktivniTab = tab;
        for (const vrsta of ['lista', 'zahtevi', 'poslati']) {
            const dugme = document.getElementById('tab-' + vrsta + '-prijatelja');
            dugme?.classList.toggle('active', tab === vrsta);
            dugme?.setAttribute('aria-pressed', String(tab === vrsta));
        }
        
        this.osveziPrikaz();
    },

    osveziPrikaz: function() {
        const kontejner = document.getElementById('prijatelji-sadrzaj');
        if (!kontejner) return;
        
        // Ažuriraj bedž na tabu
        const badge = document.getElementById('broj-zahteva');
        if (badge) {
            badge.innerText = this.zahtevi.length;
            badge.style.display = this.zahtevi.length > 0 ? 'inline-block' : 'none';
        }

        const pretraga = document.getElementById('prijatelji-pretraga');
        const broj = document.getElementById('prijatelji-broj');
        if (pretraga) {
            pretraga.hidden = this.aktivniTab !== 'lista';
            document.getElementById('prijatelji-obrisi').hidden = !document.getElementById('prijatelji-upit').value;
        }
        if (this.stanjeListe) {
            if (broj) broj.textContent = '';
            kontejner.textContent = PodesavanjaManager.formatirajTekst(this.stanjeListe);
            return;
        }
        let html = '';
        let prikaz;
        if (this.aktivniTab === 'lista') {
            prikaz = this.prikazaniPrijatelji();
            if (broj) broj.textContent = prikaz.length + ' / ' + this.prijatelji.length;
            if (this.prijatelji.length === 0) {
                html = '<p class="soba-prijatelja-empty">Još uvek nemaš dodatih prijatelja. Potraži ih po nadimku!</p>';
            } else {
                if (!prikaz.length) {
                    const prazno = document.createElement('p');
                    prazno.className = 'soba-prijatelja-empty';
                    prazno.textContent = PodesavanjaManager.formatirajTekst('Nema rezultata za ovu pretragu.');
                    kontejner.replaceChildren(prazno);
                    return;
                }
                prikaz.forEach(p => {
                    const stanje = !p.online ? '' : p.zauzet ? 'zauzet' : 'online';
                    const isOnline = p.obostrano === true ?
                        '<span class="prijatelj-status '+stanje+'"><span class="prijatelj-status-dot"></span>'+this.status(p)+'</span>' :
                        '<span class="prijatelj-status">Veza nije potvrđena</span>';
                    const brisanje = this.brisanjeUToku.has(p.playerId);
                    html += `
                        <div class="prijatelj-kartica">
                            <div class="prijatelj-header">
                                <div class="prijatelj-avatar">${this.napraviAvatar(p.avatar)}</div>
                                <div class="prijatelj-podaci">
                                     <div class="prijatelj-ime" data-zadrzi-izvorno-pismo="true">${Game.escapeHtml(p.ime)}</div>
                                     ${isOnline}
                                 </div>
                                <button
                                    class="btn-prijatelj btn-obrisi-prijatelja"
                                    data-zadrzi-izvorno-pismo="true"
                                    title="${PodesavanjaManager.formatirajTekst('Izbriši prijatelja')}"
                                    aria-label="${PodesavanjaManager.formatirajTekst('Izbriši prijatelja')} ${Game.escapeHtml(p.ime)}"
                                    ${brisanje ? 'disabled aria-busy="true"' : ''}
                                >
                                    ${brisanje
                                        ? '<img class="pescani-sat-ikona" src="assets/pescani-sat-clay-3d.png" alt="" decoding="async">'
                                        : '<img class="korpa-ikona" src="assets/korpa-clay-3d.png" alt="" decoding="async">'}
                                </button>
                            </div>
                            ${p.obostrano === true ? `<div class="prijatelj-stats">
                                <div class="stat-box"><span>Uspešnost</span><strong>${p.indeks || '0%'}</strong></div>
                                <div class="stat-box"><span>Ukupno poena</span><strong>${p.poeni || 0}</strong></div>
                                <div class="stat-box"><span>Tačni pojmovi</span><strong>${p.pojmovi || 0}</strong></div>
                            </div>` : ''}
                        </div>
                    `;
                });
            }
        } else {
            const izlaz = this.aktivniTab === 'poslati';
            const lista = izlaz ? this.poslati : this.zahtevi;
            kontejner.replaceChildren();
            if (!lista.length) {
                const opis = document.createElement('p');
                opis.className = 'soba-prijatelja-empty';
                opis.textContent = PodesavanjaManager.formatirajTekst(izlaz ? 'Nemaš poslatih zahteva na čekanju.' : 'Nemaš novih zahteva na čekanju.');
                kontejner.append(opis);
            }
            for (const z of lista) {
                const red = document.createElement('div');
                red.className = 'online-igrac-red soba-prijatelja-zahtev-kartica';
                const podaci = document.createElement('div');
                const ime = document.createElement('bdi');
                ime.dataset.zadrziIzvornoPismo = 'true';
                ime.textContent = z.ime;
                const avatar = document.createElement('span');
                avatar.className = 'prijatelj-avatar';
                avatar.innerHTML = this.napraviAvatar(z.avatar);
                podaci.append(ime);
                red.append(avatar,podaci);
                const dugme = (naziv,akcija,klasa) => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'btn-prijatelj '+klasa;
                    b.title = PodesavanjaManager.formatirajTekst(naziv);
                    b.setAttribute('aria-label',b.title);
                    b.disabled = this.obrada.has(z.zahtevId);
                    if (izlaz) b.textContent = b.title;
                    else b.innerHTML = akcija ? '<i class="potvrdi-ikona"></i>' : '<i class="otkazi-ikona"></i>';
                    b.onclick = () => this.odgovoriNaZahtev(z,akcija);
                    red.append(b);
                };
                if (izlaz) dugme('Povuci',null,'povuci-zahtev');
                else {
                    dugme('Odbij',false,'btn-odbij-zahtev');
                    dugme('Prihvati',true,'btn-prihvati-zahtev');
                }
                kontejner.append(red);
            }
            return;
        }
        kontejner.innerHTML = html;
        kontejner.querySelectorAll('.prijatelj-kartica').forEach((kartica, i) => {
            const p = prikaz[i];
            const aktuelna = () => kontejner.contains(kartica) && this.aktivniTab === 'lista' &&
                !this.stanjeListe && this.prijatelji.some(osoba => osoba.playerId === p.playerId);
            kartica.querySelector('.btn-obrisi-prijatelja').onclick = () => {
                if (aktuelna()) this.potvrdiBrisanjePrijatelja(p.playerId);
            };
            if (p.obostrano === true) {
                const red = document.createElement('div');
                red.className = 'prijatelj-pozivi';
                const dodaj = (tip, tekst) => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.textContent = PodesavanjaManager.formatirajTekst(tekst);
                    b.setAttribute('aria-label', b.textContent + ' · ' + p.ime);
                    b.disabled = !this.potvrdeneVeze() || this.brisanjeUToku.has(p.playerId) ||
                        (tip !== 'cet' && (!p.online || p.zauzet));
                    b.onclick = () => {
                        if (!b.disabled && aktuelna()) this.pozoviSaKartice(p.playerId,tip);
                    };
                    red.append(b);
                };
                dodaj('klasika','Klasična igra');
                dodaj('kviz','Kviz');
                if (this.potvrdaVeza?.privatneSobe) dodaj('cet','Čet');
                kartica.append(red);
                return;
            }
            if (p.obostrano !== false) return;
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn-prijatelj povuci-zahtev';
            const primljen = this.zahtevi.some(z => z.playerId === p.playerId);
            b.disabled = !primljen && this.poslati.some(z => z.playerId === p.playerId);
            b.textContent = PodesavanjaManager.formatirajTekst(primljen ? 'Odgovori' : b.disabled ? 'Poslato' : 'Potvrdi vezu');
            b.onclick = () => { if (aktuelna()) this.potvrdiVezu(p.playerId); };
            kartica.append(b);
        });
    },

    pozoviSaKartice(id, tip) {
        if (!this.potvrdeneVeze() || !this.bezPrekida() ||
            !document.querySelector('#soba-prijatelja-screen.active') ||
            TokeniManager.proveraDopune || TokeniManager.nakonDopune) return;
        const prijatelj = () => this.potvrdeneVeze() && !this.brisanjeUToku.has(id) &&
            this.prijatelji.find(p => p.obostrano === true && p.playerId === id);
        const osoba = prijatelj();
        if (!osoba) return;
        if (tip === 'cet') {
            if (this.potvrdaVeza.privatneSobe) GlobalChatManager.proveriIPrikazi(id);
            return;
        }
        if (!osoba.online || osoba.zauzet || !['klasika','kviz'].includes(tip)) return;
        const vazi = this.istaSesija();
        let poslato = false;
        const posalji = () => {
            if (poslato || !vazi() || document.hidden || !TokeniManager.imaTokena()) return;
            if (document.querySelector('#tokeni-screen.active')) {
                UIManager.prikaziEkran('soba-prijatelja-screen');
                this.promeniTab('lista');
            }
            if (!document.querySelector('#soba-prijatelja-screen.active') || !this.bezPrekida()) return;
            poslato = true;
            const p = prijatelj();
            if (!p || !p.online || p.zauzet) {
                this.ucitajVeze();
                return UIManager.prikaziObavestenje('Poziv','Prijatelj trenutno nije dostupan.');
            }
            // Oba postojeća toka proveravaju prijateljstvo i dostupnost i na serveru.
            if (tip === 'kviz') KvizPoziv.posalji(p);
            else Game.kreirajPrivatnuSobuIPozoviSaListom([id]);
        };
        if (TokeniManager.imaTokena()) return posalji();
        TokeniManager.ponudiDopunu('Za igru ti je potreban 1 token. Posle dopune šaljemo poziv izabranom prijatelju.',
            posalji, undefined, false, {vazi:()=>vazi() && !!document.querySelector('#soba-prijatelja-screen.active')});
    },

    potvrdiVezu(playerId, input) {
        const z = this.zahtevi.find(p => p.playerId === playerId);
        if (z) return this.prikaziZahtev(z);
        const vazi = this.istaSesija();
        const osoba = this.prijatelji.find(p => p.playerId === playerId) ||
            (typeof OnlineIgraciManager !== 'undefined' && OnlineIgraciManager.igraci.find(p => p.playerId === playerId));
        const ime = osoba?.ime || input?.value?.trim();
        UIManager.prikaziPotvrdu('Potvrda prijateljstva',
            (ime ? '<b data-zadrzi-izvorno-pismo="true">' + Game.escapeHtml(ime) + '</b><br>' : '') +
            'Veza nije obostrana. Pošalji zahtev za potvrdu? Prijateljstvo će biti potvrđeno tek kada druga strana prihvati.',
            () => { if (vazi()) this.posalji('potvrdiJednostranuVezu', {oznaka:playerId}, input); },
            'Pošalji zahtev', 'Odustani');
    },

    preostalaPauza(o) {
        const sek = Math.ceil(Math.max(0, o.doAt - o.sada) / 1000);
        return [Math.floor(sek / 3600), Math.floor(sek / 60) % 60, sek % 60]
            .map(n => String(n).padStart(2, '0')).join(':');
    },

    stanjeZahteva(tekst, greskaUnosa = false) {
        const poruka = document.getElementById('stanje-zahteva');
        if (!poruka) return;
        poruka.textContent = PodesavanjaManager.formatirajTekst(tekst);
        const polje = document.getElementById('unos-novog-prijatelja');
        if (greskaUnosa) {
            polje.setAttribute('aria-invalid','true');
            polje.addEventListener('input', () => this.stanjeZahteva(''), {once:true});
        } else polje.removeAttribute('aria-invalid');
    },
    posaljiZahtevPoImenu() {
        const input = document.getElementById('unos-novog-prijatelja');
        const ime = input.value.trim();
        if (this.obrada.has('slanje')) return;
        if (!ime) return this.stanjeZahteva('Unesi nadimak igrača.', true);
        this.posalji('posaljiOfflineZahtev',ime,input);
    },
    posalji(dogadjaj,paket,input) {
        if (!Game.socket?.connected) {
            if (input) this.stanjeZahteva('Nema veze. Pokušaj ponovo kada se veza vrati.');
            return;
        }
        if (this.obrada.has('slanje')) return;
        if (input) this.stanjeZahteva('Šaljemo zahtev…');
        document.getElementById('izbor-prijatelja')?.remove();
        const vazi = this.istaSesija();
        this.obrada.add('slanje');
        Game.socket.timeout(10000).emit(dogadjaj,paket,(greska,o) => {
            if (!vazi()) return;
            this.obrada.delete('slanje');
            if (input) this.stanjeZahteva('');
            if (greska) this.ucitajVeze();
            if (!this.bezPrekida()) return;
            if (o?.kod === 'POTVRDI_VEZU') return this.potvrdiVezu(o.cilj,input);
            if (o?.doAt && o.sada) o.poruka = 'Do novog zahteva preostaje ' + this.preostalaPauza(o) + '.';
            if (o?.kod === 'IZBOR_IMENA' && input && input.value.trim() === paket) {
                const lista = document.createElement('div');
                lista.id = 'izbor-prijatelja';
                lista.setAttribute('role','group');
                lista.setAttribute('aria-label',PodesavanjaManager.formatirajTekst('Izbor igrača'));
                lista.textContent = PodesavanjaManager.formatirajTekst('Izaberi kome šalješ zahtev: ');
                for (const p of o.izbor) {
                    const dugme = document.createElement('button');
                    dugme.type = 'button';
                    dugme.className = 'btn-prijatelj';
                    dugme.dataset.zadrziIzvornoPismo = 'true';
                    dugme.textContent = p.ime;
                    dugme.onclick = () => {
                        if (vazi() && input.value.trim() === paket)
                            this.posalji('posaljiZahtevZaPrijateljstvo',p.izborId ? {izborId:p.izborId} : {playerId:p.playerId},input);
                    };
                    lista.append(dugme);
                }
                input.parentElement.after(lista);
                input.addEventListener('input',()=>lista.remove(),{once:true});
                return;
            }
            if (o?.uspeh && input) input.value = '';
            if (o?.kod === 'PRIMLJEN') {
                const z = this.zahtevi.find(p => p.zahtevId === o.zahtevId);
                if (z) this.prikaziZahtev(z);
                else this.red.unshift(o.zahtevId);
                return;
            }
            UIManager.prikaziObavestenje(o?.uspeh ? 'Zahtev za prijateljstvo' : 'Slanje nije potvrđeno',
                o?.poruka || (o?.uspeh ? 'Zahtev je poslat.' : 'Proveri vezu i listu poslatih zahteva.'),null,'U redu');
        });
    },
    odgovoriNaZahtev(z,prihvaceno) {
        if (this.otvoren === z.zahtevId) this.zatvoriZahtev();
        if (!Game.socket?.connected || !z.zahtevId || this.obrada.has(z.zahtevId)) return;
        this.obrada.add(z.zahtevId);
        this.osveziPrikaz();
        const vazi = this.istaSesija();
        const dogadjaj = prihvaceno === null ? 'povuciZahtev' : 'odgovorNaZahtev';
        Game.socket.timeout(10000).emit(dogadjaj,{ oznaka:z.oznaka, zahtevId:z.zahtevId, prihvaceno },(greska,o) => {
            if (!vazi()) return;
            this.obrada.delete(z.zahtevId);
            if (greska || !o?.uspeh) {
                this.ucitajVeze();
                if (this.bezPrekida()) UIManager.prikaziObavestenje('Promena nije potvrđena',o?.poruka || 'Proveri vezu.',null,'U redu');
            } else {
                const kljuc = prihvaceno === null ? 'poslati' : 'zahtevi';
                this[kljuc] = this[kljuc].filter(p => p.zahtevId !== z.zahtevId);
            }
            this.osveziPrikaz();
            this.sledeci();
        });
    },

    potvrdiBrisanjePrijatelja: function(playerIdPrijatelja) {
        const prijatelj = this.prijatelji.find(p => p.playerId === playerIdPrijatelja);
        if (!prijatelj || this.brisanjeUToku.has(playerIdPrijatelja)) return;

        const vazi = this.istaSesija();
        UIManager.prikaziPotvrdu(
            "IZBRIŠI PRIJATELJA?",
            `Želiš li da ukloniš igrača <b data-zadrzi-izvorno-pismo="true">${Game.escapeHtml(prijatelj.ime)}</b> sa liste prijatelja?<br><br>Uklanjanje važi za obe liste prijatelja.`,
            () => vazi() && this.obrisiPrijatelja(playerIdPrijatelja),
            "Izbriši",
            "Odustani",
            { oprez: true }
        );
    },

    obrisiPrijatelja: function(playerIdPrijatelja) {
        const prijatelj = this.prijatelji.find(p => p.playerId === playerIdPrijatelja);
        if (!prijatelj || this.brisanjeUToku.has(playerIdPrijatelja)) return;

        this.brisanjeUToku.add(playerIdPrijatelja);
        this.osveziPrikaz();
        UIManager.prikaziObavestenje(
            "Brisanje…",
            `Uklanjamo igrača <b data-zadrzi-izvorno-pismo="true">${Game.escapeHtml(prijatelj.ime)}</b> sa tvoje liste prijatelja.`,
            null,
            "…"
        );

        const vazi = this.istaSesija();
        Game.socket.timeout(10000).emit(
            'obrisiPrijatelja',
            prijatelj.oznaka ? { oznaka:prijatelj.oznaka } : { playerIdPrijatelja },
            (greska, odgovor) => {
                if (!vazi()) return;
                this.brisanjeUToku.delete(playerIdPrijatelja);

                if (greska || !odgovor || !odgovor.uspeh) {
                    this.osveziPrikaz();
                    UIManager.prikaziObavestenje(
                        "Nije izbrisano",
                        (odgovor && odgovor.poruka)
                            || "Prijatelja trenutno nije moguće izbrisati. Pokušaj ponovo.",
                        null,
                        "U redu"
                    );
                    return;
                }

                this.prijatelji = this.prijatelji.filter(
                    p => p.playerId !== playerIdPrijatelja
                );
                this.osveziPrikaz();
                this.ucitajVeze();

                UIManager.prikaziObavestenje(
                    "Prijatelj je izbrisan",
                    `<b data-zadrzi-izvorno-pismo="true">${Game.escapeHtml(odgovor.imePrijatelja || prijatelj.ime)}</b> više nije na tvojoj listi prijatelja.`,
                    null,
                    "U redu"
                );
            }
        );
    },
    
    primiSinhronizaciju: function(podaci) {
        if (!Game.socket?.connected || podaci.playerId !== PodesavanjaManager.postavke.playerId ||
            (podaci.socketId && podaci.socketId !== Game.socket?.id)) return;
        this.citanje = null;
        this.stanjeListe = null;
        this.vezePrimljene = performance.now();
        this.potvrdaVeza = {veza:Game.socket, socketId:Game.socket?.id, profil:podaci.playerId,
            privatneSobe:podaci.privatneSobe === true};
        // Trajni ID postoji samo za potvrđene prijatelje (pozivi i partije).
        const saKljucem = p => ({...p, playerId:p.playerId || p.oznaka});
        this.prijatelji = podaci.prijatelji.map(saKljucem).sort(this.poredak);
        this.zahtevi = podaci.zahtevi.map(saKljucem).sort(this.poredak);
        this.poslati = podaci.poslati.map(saKljucem).sort(this.poredak);
        if (typeof CetSobe !== 'undefined' && CetSobe.otvoreno()) CetSobe.osveziPrijatelje();
        const ids = new Set(this.zahtevi.map(z => z.zahtevId));
        this.red = [...new Set(this.red.filter(id => ids.has(id)))];
        if (this.otvoren && !ids.has(this.otvoren)) this.zatvoriZahtev();
        this.sledeci();
        if (document.querySelector('#online-igraci-screen.active')) OnlineIgraciManager.osvezi();
        if (typeof proveriIzborPrijatelja === 'function') proveriIzborPrijatelja();
        const izbor = document.querySelector('#player-select-overlay.active #friends-dropdown:not([hidden])');
        if (izbor) {
            const vrh = izbor.scrollTop;
            pokaziPrijateljeZaPoziv(currentSlotIndex, true);
            izbor.scrollTop = vrh;
        }
        if (document.querySelector('#soba-prijatelja-screen.active')) {
            const kontejner = document.getElementById('prijatelji-sadrzaj');
            const vrh = kontejner.scrollTop;
            this.osveziPrikaz();
            kontejner.scrollTop = vrh;
        }
        
        // Ažuriranje obaveštenja na glavnom meniju
        const mainBadge = document.getElementById('main-badge-zahtevi');
        if (mainBadge) {
            mainBadge.innerText = this.zahtevi.length;
            mainBadge.style.display = this.zahtevi.length > 0 ? 'inline-block' : 'none';
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    SobaPrijateljaManager.init();
});
