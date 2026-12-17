const KvizPoziv = (() => {
    const prozor = document.getElementById('kviz-poziv');
    const el = id => document.getElementById('kviz-poziv-' + id);
    const tekst = s => PodesavanjaManager.formatirajTekst(s);
    let socket, aktivan, zahtev = 0;

    function zatvori() {
        zahtev++;
        aktivan = null;
        prozor.close();
    }

    function prikazi(naslov, opis, osoba, nazad = 'Nazad') {
        el('slika').src = osoba ? KvizManager.izvorAvatara(osoba.avatar) : 'assets/mode-pozovi-prijatelje-clay-3d-navy-v3.png';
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
        prikazi('Zemljopis kviz', poruka, null, 'U redu');
    }

    function otkazi() {
        if (aktivan) socket.emit('kviz:otkaziPoziv', aktivan);
        zatvori();
    }

    function dopuna() {
        zatvori();
        KvizManager.dopunaZaKviz(true);
    }

    function posalji(osoba) {
        if (!TokeniManager.imaTokena()) return dopuna();
        if (!socket?.connected) return kraj('Proveri internet vezu i pokušaj ponovo.');
        const red = ++zahtev;
        prikazi('Šaljem poziv', 'Duel kroz sedam rundi', osoba, 'Otkaži');
        socket.timeout(8000).emit('kviz:pozovi', osoba.playerId, (greska, odgovor) => {
            if (red !== zahtev) {
                if (odgovor?.id) socket.emit('kviz:otkaziPoziv', odgovor.id);
                return;
            }
            if (greska || !odgovor?.id) return kraj(odgovor?.poruka || 'Slanje poziva nije uspelo.');
            aktivan = odgovor.id;
            prikazi('Čekamo odgovor', 'Poziv važi 30 sekundi. Duel košta po jedan token.', osoba, 'Otkaži poziv');
            el('ne').onclick = otkazi;
        });
    }

    function lista() {
        if (!TokeniManager.imaTokena()) return dopuna();
        if (!socket?.connected) return kraj('Proveri internet vezu i pokušaj ponovo.');
        const red = ++zahtev;
        prikazi('Pozovi prijatelja', 'Učitavam prijatelje…');
        socket.timeout(8000).emit('kviz:prijatelji', (greska, lista) => {
            if (red !== zahtev) return;
            if (greska || !Array.isArray(lista)) return kraj('Učitavanje prijatelja nije uspelo.');
            el('opis').textContent = tekst(!lista.length ? 'Dodaj prijatelje u Sobi prijatelja da biste igrali kviz.' :
                lista.some(p => p.status === 'online') ? 'Izaberi protivnika. Svako koristi jedan token kad duel počne.' :
                'Trenutno nema slobodnih prijatelja na mreži.');
            const status = { online: 'Pozovi', zauzet: 'Zauzet', offline: 'Van mreže' };
            lista.sort((a, b) => Number(b.status === 'online') - Number(a.status === 'online'));
            for (const p of lista) {
                const dugme = document.createElement('button');
                const slika = new Image();
                slika.alt = '';
                slika.src = KvizManager.izvorAvatara(p.avatar);
                const ime = document.createElement('bdi');
                ime.dataset.zadrziIzvornoPismo = 'true';
                ime.textContent = p.ime;
                const opis = document.createElement('span');
                opis.textContent = tekst(status[p.status] || status.offline);
                dugme.disabled = p.status !== 'online';
                dugme.append(slika, ime, opis);
                dugme.onclick = () => posalji(p);
                el('lista').appendChild(dugme);
            }
        });
    }

    function povezi(veza) {
        socket = veza;
        socket.on('kviz:poziv', p => {
            const ekran = document.querySelector('.screen.active')?.id;
            if (!['main-menu', 'zemljopis-kviz-screen', 'soba-prijatelja-screen', 'online-igraci-screen', 'global-chat-screen',
                'trofeji-main-screen', 'kvartalni-nivo-screen', 'toplista-screen', 'riznica-screen', 'tokeni-screen'].includes(ekran)
                || TokeniManager.nakonDopune || document.hidden || KvizManager.otvaranjeUToku || KvizManager.cekanjeUToku || KvizManager.mecUToku
                || document.querySelector('dialog[open], #game-invite-modal.active, .modal-overlay.active')) {
                socket.emit('kviz:otkaziPoziv', p.id);
                return;
            }
            aktivan = p.id;
            prikazi('Poziv na kviz', 'Sedam rundi · Jedan token po igraču', p, 'Odbij');
            el('da').hidden = false;
            el('da').onclick = () => {
                socket.emit('kviz:odgovorPoziv', { id: p.id, prihvati: true });
                prikazi('Priprema duela', 'Povezujemo igrače…', p, 'Otkaži');
                el('ne').onclick = otkazi;
            };
            el('ne').onclick = () => {
                socket.emit('kviz:odgovorPoziv', { id: p.id, prihvati: false });
                zatvori();
            };
        });
        socket.on('kviz:krajPoziva', p => {
            if (aktivan !== p.id) return;
            if (p.kod === 'NEMA_TOKENA') {
                TokeniManager.postaviServerskoStanje(0);
                return dopuna();
            }
            kraj(p.poruka);
        });
        socket.on('disconnect', () => { if (prozor.open) kraj('Veza je prekinuta. Poziv je zatvoren.'); });
    }
    prozor.addEventListener('cancel', e => { e.preventDefault(); el('ne').click(); });
    return { povezi, lista, posalji, zatvori };
})();
