// onlineigraci.js - Menadžer za prikaz igrača na mreži i dodavanje prijatelja

const OnlineIgraciManager = {
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,

    igraci: [],
    redni: 0,
    init() {},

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
        this.igraci = igraci.sort(SobaPrijateljaManager.poredak);
        this.osvezi();
    },

    osvezi() {
        const lista = document.getElementById('online-igraci-lista');
        if (!lista) return;
        const soba = SobaPrijateljaManager;
        const vrh = lista.scrollTop;
        lista.replaceChildren();
        const info = document.querySelector('#online-igraci-screen .online-igraci-info-card');
        if (info) info.textContent = PodesavanjaManager.formatirajTekst(this.poruka ?
            'Igrači na mreži' : 'Drugi vidljivi igrači (' + this.igraci.length + ')');
        if (!this.igraci.length) {
            const p = document.createElement('p');
            p.className = 'online-igraci-empty';
            p.textContent = PodesavanjaManager.formatirajTekst(this.poruka || 'Trenutno nema drugih vidljivih igrača.');
            lista.append(p);
        }
        for (const p of this.igraci) {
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
