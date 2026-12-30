// onlineigraci.js - Menadžer za prikaz igrača na mreži i dodavanje prijatelja

// Samo pretraga koristi ovaj oblik nadimka. Registracija zadržava svoj ključ.
const PretragaNadimka = {
    kljuc(tekst) {
        return PravilaNadimka.kljuc(tekst).normalize('NFD')
            .replace(/\p{M}/gu, '').replace(/đ/g, 'dj');
    },

    filtriraj(uredjeni, tekst) {
        const upit = this.kljuc(tekst);
        if (!upit) return uredjeni;
        // Stabilne grupe čuvaju redosled dostupnosti i imena iz cele liste.
        const grupe = [[], [], []];
        for (const p of uredjeni) {
            const ime = this.kljuc(p.ime);
            const indeks = ime.indexOf(upit);
            if (indeks >= 0) grupe[ime === upit ? 0 : indeks === 0 ? 1 : 2].push(p);
        }
        return grupe.flat();
    }
};

const OnlineIgraciManager = {
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,

    igraci: [],
    redni: 0,
    init() {
        const polje = document.getElementById('online-upit');
        const obrisi = document.getElementById('online-obrisi');
        if (!polje || !obrisi || this.polje) return;
        this.polje = polje;
        polje.value = '';
        const promena = () => {
            obrisi.hidden = !polje.value;
            this.osvezi(true);
        };
        polje.addEventListener('input', promena);
        polje.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !e.isComposing) {
                e.preventDefault();
                polje.blur();
            }
        });
        obrisi.addEventListener('pointerdown', e => e.preventDefault());
        obrisi.addEventListener('click', () => {
            polje.value = '';
            promena();
            polje.focus({ preventScroll:true });
        });
    },

    izlaz() {
        if (this.polje) {
            this.polje.blur();
            this.polje.value = '';
            document.getElementById('online-obrisi').hidden = true;
        }
        this.redni++;
        this.ceka = false;
        this.igraci = [];
        this.poruka = '';
        document.getElementById('online-igraci-lista')?.replaceChildren?.();
        const broj = document.getElementById('online-broj');
        if (broj) broj.textContent = '';
    },

    ponisti(poruka = '') {
        this.redni++;
        this.ceka = false;
        this.igraci = [];
        this.poruka = poruka;
        this.osvezi();
    },

    ucitaj(novo = false) {
        const socket = Game.socket, id = socket?.id;
        const playerId = PodesavanjaManager.postavke.playerId;
        if (!socket?.connected || !playerId) return this.ponisti('Čekamo vezu sa serverom.');
        if (this.ceka && !novo) return;
        if (novo || this.poruka === undefined) this.ponisti('Učitavanje igrača…');
        const redni = ++this.redni;
        this.ceka = true;
        socket.timeout(8000).emit('traziOnlineIgrace', { playerId, redni }, (greska, o) => {
            if (redni !== this.redni || socket !== Game.socket || socket.id !== id ||
                !socket.connected || playerId !== PodesavanjaManager.postavke.playerId) return;
            this.ceka = false;
            if (greska || !o?.uspeh || o.playerId !== playerId || o.redni !== redni || !Array.isArray(o.igraci))
                return this.ponisti('Lista nije učitana. Pokušavamo ponovo…');
            SobaPrijateljaManager.onlinePrimljeno = performance.now();
            this.poruka = '';
            this.renderLista(o.igraci);
        });
    },

    otvoriEkran: function() {
        if (!Game.socket || !Game.socket.connected) {
            UIManager.prikaziObavestenje("Nema veze sa serverom", "Povezujemo se sa serverom. Sačekaj nekoliko sekundi…", null, "Zatvori");
            return;
        }

        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;
        if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();

        // Tražimo najsvežiju listu od servera
        this.ucitaj(true);

        this.prikaziIntro(() => {
            UIManager.prikaziEkran('online-igraci-screen');
            this.pokreniBlagiUlazakUSobu();
            this.otvaranjeUToku = false;
        });
    },

    prikaziIntro: function(callback) {
        const overlay = document.getElementById('online-igraci-intro-overlay');
        window.Animacije.soba(this, overlay, '--online-igraci-intro-ms', callback, { brzo: true });
    },

    pokreniBlagiUlazakUSobu: function() {
        const ekran = document.getElementById('online-igraci-screen');
        if (!ekran) return;

        clearTimeout(this.ulazakTajmer);
        ekran.classList.remove('online-igraci-entering');
        void ekran.offsetWidth;
        ekran.classList.add('online-igraci-entering');
        this.ulazakTajmer = setTimeout(() => ekran.classList.remove('online-igraci-entering'), 720);
    },

    renderLista(igraci) {
        const moj = PodesavanjaManager.postavke.playerId;
        this.igraci = igraci.filter(p => p.playerId && p.playerId !== moj && !p.sakrivenNaMrezi && p.online !== false)
            .sort(SobaPrijateljaManager.poredak);
        this.osvezi();
    },

    osvezi(noviUpit = false) {
        const lista = document.getElementById('online-igraci-lista');
        if (!lista) return;
        const soba = SobaPrijateljaManager;
        const vrh = noviUpit ? 0 : lista.scrollTop;
        const rezultat = PretragaNadimka.filtriraj(this.igraci, this.polje?.value || '');
        lista.replaceChildren();
        const info = document.getElementById('online-broj');
        const stanje = this.poruka || (!this.igraci.length ? 'Trenutno nema drugih vidljivih igrača.' :
            !rezultat.length ? 'Nema rezultata za ovu pretragu.' : '');
        if (info) {
            const broj = this.poruka ? '' : rezultat.length + ' / ' + this.igraci.length;
            if (info.textContent !== broj) info.textContent = broj;
            info.setAttribute('aria-label', PodesavanjaManager.formatirajTekst(stanje ||
                'Pronađeno ' + rezultat.length + ' od ' + this.igraci.length + ' vidljivih igrača'));
        }
        if (stanje) {
            const p = document.createElement('p');
            p.className = 'online-igraci-empty';
            p.textContent = PodesavanjaManager.formatirajTekst(stanje);
            lista.append(p);
        }
        for (const p of rezultat) {
            const isti = z => z.playerId === p.playerId;
            const primljen = soba.zahtevi.find(isti);
            const poslat = soba.poslati.some(isti);
            const prijatelj = soba.prijatelji.find(isti);
            const red = document.createElement('div');
            red.className = 'online-igrac-red';
            red.innerHTML = '<div class="online-igrac-info"><div class="online-igrac-avatar">'+
                soba.napraviAvatar(p.avatar)+'</div><div><bdi data-zadrzi-izvorno-pismo="true"></bdi><small></small></div></div>';
            red.querySelector('bdi').textContent = p.ime;
            red.querySelector('small').textContent = soba.status(p);
            const dugme = document.createElement('button');
            dugme.className = 'btn-prijatelj';
            const nepotvrdjen = prijatelj?.obostrano === false;
            const potvrdjen = prijatelj && !nepotvrdjen;
            const naslov = potvrdjen ? 'Već ste prijatelji' : primljen ? 'Odgovori na zahtev' :
                poslat ? 'Zahtev na čekanju' : nepotvrdjen ? 'Potvrdi prijateljstvo' : 'Dodaj za prijatelja';
            dugme.title = PodesavanjaManager.formatirajTekst(naslov);
            dugme.setAttribute('aria-label', dugme.title);
            const ikona = potvrdjen ? 'vec-prijatelji' : primljen ? 'soba-prijatelja-zahtevi' :
                poslat ? 'pescani-sat' : 'dodaj-prijatelja';
            dugme.innerHTML = '<img width="28" height="28" src="assets/'+ikona+'-clay-3d.png" alt="">';
            dugme.disabled = !!potvrdjen || (poslat && !primljen);
            dugme.classList.toggle('disabled',dugme.disabled);
            dugme.onclick = () => nepotvrdjen ? soba.potvrdiVezu(p.playerId) : primljen ? soba.prikaziZahtev(primljen) :
                soba.posalji('posaljiZahtevZaPrijateljstvo',{playerId:p.playerId});
            red.append(dugme);
            lista.append(red);
        }
        lista.scrollTop = vrh;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    OnlineIgraciManager.init();
});
