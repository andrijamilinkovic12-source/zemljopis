// Isti uslovi prijema i isti serverski rok za obe vrste poziva.
const PrijemPoziva = {
    odbroj(element, rok) {
        if (!element) return;
        clearTimeout(element.sat);
        element.hidden = !rok;
        if (!rok) return;
        const prikazi = () => {
            const sekunde = Math.max(0, Math.ceil((rok - Game.serverSada()) / 1000));
            element.textContent = sekunde + ' s';
            if (sekunde) element.sat = setTimeout(prikazi, 250);
        };
        prikazi();
    },
    zavrsiDopunu(id) {
        if (!id || this.dopunaId !== id) return;
        this.dopunaId = null;
        this.odbroj(document.getElementById('dopuna-rok'));
        if (TokeniManager.nakonDopune?.pozivId === id) TokeniManager.nakonDopune = null;
        document.querySelector('#confirm-modal.dopuna-tokena.active')?.classList.remove('active');
    },
    dopuni(id, rok, nastavi, odustani) {
        this.dopunaId = id;
        this.odbroj(document.getElementById('dopuna-rok'), rok);
        const vazi = () => this.dopunaId === id && Game.serverSada() < rok;
        const zavrsi = fn => () => {
            if (this.dopunaId !== id) return;
            const moze = vazi();
            this.zavrsiDopunu(id);
            if (moze) fn();
            else odustani();
        };
        TokeniManager.ponudiDopunu('Potreban je 1 token. Dopuna ne produžava prikazani rok.',
            zavrsi(nastavi), zavrsi(odustani), false, { vazi, pozivId: id });
    },
    pratiListu() {
        return !!document.querySelector('#soba-prijatelja-screen.active,#player-select-overlay.overlay-private.active') ||
            KvizPoziv.bira();
    },
    uPozadini() {
        return document.hidden || window.Animacije?.neaktivna || this.pozadina === true;
    },
    javi(odmah = false) {
        const veza = Game.socket, playerId = PodesavanjaManager.postavke.playerId;
        if (!veza?.connected || !playerId || veza !== this.veza) return;
        const moze = this.spreman() && (!Game.cekanje || (Game.cekanje.domacin && !Game.trenutnaSoba)) &&
            !document.querySelector('dialog[open]:not(#kviz-poziv):not(#soba-cekanje)') &&
            (!document.querySelector('#soba-cekanje[open]') || !!Game.cekanje?.domacin) && KvizPoziv.mozeUstupiti();
        const pratiCet = !this.uPozadini() && typeof CetSobe!=='undefined' && !!CetSobe.pratiDetalje?.();
        const prati = pratiCet || (!this.uPozadini() && this.pratiListu());
        const kljuc = [veza.id,playerId,moze,prati,pratiCet].join('|');
        const sada = performance.now();
        if (!odmah && this.poslednji === kljuc && (this.uPozadini() || sada-this.poslato < 15000)) return;
        this.poslednji = kljuc;
        this.poslato = sada;
        veza.emit('prijemPoziva',{playerId,moze:!!moze,prati,...(pratiCet?{pratiCet:true}:{})});
    },
    osveziListe() {
        if (this.uPozadini()) return;
        if (document.querySelector('#soba-prijatelja-screen.active,#player-select-overlay.overlay-private.active'))
            SobaPrijateljaManager.ucitajVeze();
        KvizPoziv.osveziIzbor();
    },
    povezi(veza) {
        this.veza = veza;
        this.poslednji = null;
        veza.on('podaciProfila', () => queueMicrotask(() => {
            if (veza === Game.socket) this.javi(true);
        }));
        veza.on('promenaDostupnosti', () => {
            if (veza === Game.socket && veza.connected) this.osveziListe();
        });
        if (this.sat) return;
        let skriven = this.uPozadini();
        const promena = () => {
            this.javi();
            if (skriven && !this.uPozadini()) this.osveziListe();
            skriven = this.uPozadini();
        };
        document.addEventListener('visibilitychange',promena);
        window.addEventListener('zemljopis-animacije',promena);
        this.posmatrac = new MutationObserver(() => this.javi());
        for (const el of document.querySelectorAll('.screen,dialog,.modal-overlay,.door-overlay,#player-select-overlay,#final-ranking-overlay'))
            this.posmatrac.observe(el,{attributes:true,attributeFilter:['class','open']});
        this.sat = setInterval(() => this.javi(),1000);
    },
    spreman() {
        const ekran = document.querySelector('.screen.active')?.id;
        if (!['main-menu', 'zemljopis-kviz-screen', 'soba-prijatelja-screen', 'online-igraci-screen', 'global-chat-screen',
            'trofeji-main-screen', 'kvartalni-nivo-screen', 'toplista-screen', 'riznica-screen', 'tokeni-screen'].includes(ekran)
            || this.uPozadini() || TokeniManager.nakonDopune || TokeniManager.proveraDopune || Game.aktivniPozivSobe ||
            Game.naplataSoloUToku || (typeof DnevniIzazovManager !== 'undefined' &&
                (DnevniIzazovManager.ucitavanje || DnevniIzazovManager.izazovUToku)) ||
            Game.onlineMec || Game.rundaUToku || Game.obnovaUToku || KvizManager.otvaranjeUToku ||
            KvizManager.cekanjeUToku || KvizManager.mecUToku ||
            document.querySelector('.modal-overlay.active, .door-overlay.active, #final-ranking-overlay.active')) return false;
        return true;
    },
    dostupan() {
        if (!this.spreman()) return false;
        // Server je već izabrao pobednički poziv. Ukloni samo nepotvrđeno slanje.
        if (Game.cekanje?.domacin && !Game.trenutnaSoba) Game.zavrsiCekanje();
        if (Game.cekanje || !KvizPoziv.ustupi() || document.querySelector('dialog[open]')) return false;
        if (document.querySelector('#player-select-overlay.active')) hidePlayerSelect();
        return true;
    }
};

const KvizPoziv = (() => {
    const prozor = document.getElementById('kviz-poziv');
    const el = id => document.getElementById('kviz-poziv-' + id);
    const tekst = s => PodesavanjaManager.formatirajTekst(s);
    let socket, aktivan, slanje, izbor, osvezavanje, zahtev = 0;
    function prekiniOsvezavanje() {
        clearTimeout(osvezavanje);
        osvezavanje = null;
        document.removeEventListener?.('visibilitychange', nastaviListu);
        globalThis.window?.removeEventListener?.('zemljopis-animacije', nastaviListu);
        nastaviListu = null;
    }
    let nastaviListu = null, osveziIzbor = null;
    const bira = () => !!izbor && prozor.open;
    const mozeUstupiti = () => prozor.open ? !!(slanje || izbor) : !aktivan;
    function ustupi() {
        if (!prozor.open) return !aktivan;
        if (!slanje && !izbor) return false;
        zatvori();
        return true;
    }

    function zatvori() {
        prekiniOsvezavanje();
        zahtev++;
        PrijemPoziva.zavrsiDopunu(aktivan);
        aktivan = slanje = izbor = osveziIzbor = null;
        PrijemPoziva.odbroj(el('rok'));
        prozor.close();
    }

    function prikazi(naslov, opis, osoba, nazad = 'Nazad') {
        prekiniOsvezavanje();
        PrijemPoziva.odbroj(el('rok'));
        el('slika').src = osoba ? KvizManager.izvorAvatara(osoba.avatar) : 'assets/sobe-mat/poziv.png';
        el('naslov').textContent = tekst(naslov);
        el('ime').textContent = osoba?.ime || '';
        el('opis').textContent = tekst(opis);
        el('lista').replaceChildren();
        el('da').hidden = true;
        el('ne').textContent = tekst(nazad);
        el('ne').onclick = zatvori;
        if (!prozor.open) prozor.showModal();
    }

    function kraj(poruka) {
        zatvori();
        prikazi(Termini.rezimi.kviz.naziv, poruka, null, 'U redu');
    }

    function otkazi() {
        const id = aktivan || slanje;
        zatvori();
        if (!id || !socket?.connected) return;
        const red = zahtev;
        socket.timeout(8000).emit('kviz:otkaziPoziv', id, (err, o) => {
            if (red === zahtev && (err || o?.id !== id || !o.otkazano)) kraj('Otkazivanje nije potvrđeno. Proveri vezu.');
        });
    }

    function dopuna() {
        zatvori();
        KvizManager.dopunaZaKviz(true);
    }

    function posalji(osoba) {
        if (!TokeniManager.imaTokena()) return dopuna();
        if (!socket?.connected) return kraj('Proveri internet vezu i pokušaj ponovo.');
        const red = ++zahtev;
        izbor = false;
        osveziIzbor = null;
        const zahtevId = slanje = crypto.randomUUID();
        prikazi('Šaljemo poziv', Termini.rezimi.prijatelj.naziv + ' · 7 rundi', osoba, 'Otkaži');
        el('ne').onclick = otkazi;
        socket.timeout(8000).emit('kviz:pozovi', { playerId: osoba.playerId, zahtevId }, (greska, odgovor) => {
            if (red !== zahtev) {
                if (odgovor?.id) socket.emit('kviz:otkaziPoziv', odgovor.id);
                return;
            }
            slanje = null;
            if (greska && socket.connected) {
                const cekanje = ++zahtev;
                prikazi('Slanje nije potvrđeno', 'Otkazujemo poziv…');
                socket.timeout(8000).emit('kviz:otkaziPoziv', zahtevId, (err, o) => {
                    if (cekanje === zahtev) kraj(!err && o?.id === zahtevId && o.otkazano
                        ? 'Poziv je otkazan.' : 'Poziv više nije aktivan ili otkazivanje nije potvrđeno.');
                });
                return;
            }
            if (greska || !odgovor?.id) return kraj(odgovor?.poruka || 'Slanje poziva nije uspelo.');
            aktivan = odgovor.id;
            prikazi('Čekamo odgovor', 'Poziv važi 30 sekundi. Duel košta po jedan token.', osoba, 'Otkaži poziv');
            PrijemPoziva.odbroj(el('rok'), odgovor.rok);
            el('ne').onclick = otkazi;
        });
    }

    function lista() {
        if (!TokeniManager.imaTokena()) return dopuna();
        if (!socket?.connected) return kraj('Proveri internet vezu i pokušaj ponovo.');
        const red = ++zahtev;
        izbor = true;
        prikazi('Pozovi prijatelja', 'Učitavamo prijatelje…');
        const veza = socket, id = socket.id, profil = PodesavanjaManager.postavke.playerId;
        const vazi = () => red === zahtev && bira() && veza === socket && veza === Game.socket &&
            veza.connected && veza.id === id && profil === PodesavanjaManager.postavke.playerId;
        let citanje = false, ponovi = false;
        const osvezi = () => {
            if (!vazi()) return;
            if (citanje) { ponovi = true; return; }
            prekiniOsvezavanje();
            if (PrijemPoziva.uPozadini()) {
                nastaviListu = () => {
                    if (PrijemPoziva.uPozadini()) return;
                    prekiniOsvezavanje();
                    osvezi();
                };
                document.addEventListener('visibilitychange', nastaviListu);
                globalThis.window?.addEventListener?.('zemljopis-animacije', nastaviListu);
                return;
            }
            citanje = true;
            socket.timeout(8000).emit('kviz:prijatelji', (greska, lista) => {
            citanje = false;
            if (!vazi()) return;
            if (ponovi) { ponovi = false; osvezi(); return; }
            if (greska || !Array.isArray(lista)) return kraj('Učitavanje prijatelja nije uspelo.');
            el('opis').textContent = tekst(!lista.length ? 'U Sobi prijatelja dodaj osobu koju želiš da pozoveš na duel.' :
                lista.some(p => p.status === 'online') ? 'Duel za rang-listu. Svako koristi jedan token kad duel počne.' :
                'Trenutno nema slobodnih prijatelja na mreži.');
            const status = { online: 'Pozovi', zauzet: 'Zauzet', offline: 'Van mreže' };
            if (lista.length > 1) lista.sort(SobaPrijateljaManager.poredakPoziva);
            const vrh = el('lista').scrollTop;
            el('lista').replaceChildren();
            for (const p of lista) {
                const dugme = document.createElement('button');
                const slika = new Image();
                slika.alt = '';
                slika.src = KvizManager.izvorAvatara(p.avatar);
                const ime = document.createElement('bdi');
                ime.dataset.zadrziIzvornoPismo = 'true';
                ime.textContent = p.ime;
                const opis = document.createElement('span');
                opis.className = p.status === 'online' ? 'online' : p.status === 'zauzet' ? 'zauzet' : 'offline';
                opis.textContent = tekst(status[p.status] || status.offline);
                dugme.disabled = p.status !== 'online';
                dugme.append(slika, ime, opis);
                dugme.onclick = () => {
                    if (vazi() && !dugme.disabled && el('lista').contains(dugme)) posalji(p);
                };
                el('lista').appendChild(dugme);
            }
            el('lista').scrollTop = vrh;
            osvezavanje = setTimeout(osvezi,5000);
            });
        };
        osveziIzbor = osvezi;
        osvezi();
    }

    function povezi(veza) {
        socket = veza;
        socket.on('kviz:poziv', p => {
            if (!PrijemPoziva.dostupan()) {
                socket.emit('kviz:odgovorPoziv', { id: p.id, prihvati: false, nedostupan: true });
                return;
            }
            zahtev++;
            aktivan = p.id;
            prikazi('Poziv na duel', 'Za rang-listu · Sedam rundi · Jedan token po igraču', p, 'Odbij');
            PrijemPoziva.odbroj(el('rok'), p.rok);
            el('da').hidden = false;
            const prihvati = () => {
                if (aktivan !== p.id || !socket.connected) return;
                socket.emit('kviz:odgovorPoziv', { id: p.id, prihvati: true });
                prikazi('Priprema duela', 'Povezujemo igrače…', p, 'Otkaži');
                el('ne').onclick = otkazi;
            };
            const odbij = () => {
                if (aktivan !== p.id) return;
                socket.emit('kviz:odgovorPoziv', { id: p.id, prihvati: false });
                zatvori();
            };
            el('ne').onclick = odbij;
            el('da').onclick = () => {
                if (TokeniManager.imaTokena()) return prihvati();
                prozor.close();
                PrijemPoziva.dopuni(p.id, p.rok, () => {
                    UIManager.prikaziEkran('main-menu');
                    prihvati();
                }, odbij);
            };
        });
        socket.on('kviz:prihvacen', p => {
            if (aktivan !== p.id) return;
            prikazi('Priprema duela', 'Povezujemo igrače…', null, 'Otkaži');
            el('ne').onclick = otkazi;
        });
        socket.on('kviz:dopunaPoziva', p => {
            if (aktivan !== p.id) return;
            prikazi('Dopuna tokena', 'Čekamo dopunu. Tvoj token nije potrošen.', null, 'Otkaži');
            el('ne').onclick = otkazi;
            PrijemPoziva.odbroj(el('rok'), p.rok);
            if (!p.moja) return;
            prozor.close();
            PrijemPoziva.dopuni(p.id, p.rok, () => {
                if (aktivan !== p.id || !socket.connected) return;
                UIManager.prikaziEkran('main-menu');
                if (!prozor.open) prozor.showModal();
                socket.emit('kviz:nastaviDopunu', p.id);
            }, () => { if (aktivan === p.id) otkazi(); });
        });
        socket.on('kviz:krajPoziva', p => {
            if (aktivan !== p.id) return;
            kraj(p.poruka);
        });
        socket.on('disconnect', () => { if (veza !== socket) return; if (prozor.open || aktivan || slanje) kraj('Veza je prekinuta. Poziv je zatvoren.'); });
    }
    prozor.addEventListener('cancel', e => { e.preventDefault(); el('ne').click(); });
    return { povezi, lista, posalji, zatvori, ustupi, bira, mozeUstupiti, osveziIzbor: () => osveziIzbor?.() };
})();
