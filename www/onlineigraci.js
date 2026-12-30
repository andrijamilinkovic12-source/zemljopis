// onlineigraci.js - Menadžer za prikaz igrača na mreži i dodavanje prijatelja

const OnlineIgraciManager = {
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,

    igraci: [],
    init() {},

    otvoriEkran: function() {
        if (!Game.socket || !Game.socket.connected) {
            UIManager.prikaziObavestenje("Nema veze sa serverom", "Povezujemo se sa serverom. Sačekaj nekoliko sekundi…", null, "Zatvori");
            return;
        }

        if (this.otvaranjeUToku) return;
        this.otvaranjeUToku = true;
        if (typeof KeyboardManager !== 'undefined') KeyboardManager.hideKeyboard();

        // Tražimo najsvežiju listu od servera
        Game.socket.emit('traziOnlineIgrace');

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
        if (!this.igraci.length) {
            const p = document.createElement('p');
            p.className = 'online-igraci-empty';
            p.textContent = PodesavanjaManager.formatirajTekst('Trenutno nema drugih igrača na mreži.');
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
            const naslov = prijatelj ? (prijatelj.obostrano === false ? 'Veza nije potvrđena' : 'Već ste prijatelji') :
                primljen ? 'Odgovori na zahtev' : poslat ? 'Zahtev na čekanju' : 'Dodaj za prijatelja';
            dugme.title = PodesavanjaManager.formatirajTekst(naslov);
            dugme.setAttribute('aria-label', dugme.title);
            const ikona = prijatelj ? 'vec-prijatelji' : primljen ? 'soba-prijatelja-zahtevi' :
                poslat ? 'pescani-sat' : 'dodaj-prijatelja';
            dugme.innerHTML = '<img width="28" height="28" src="assets/'+ikona+'-clay-3d.png" alt="">';
            dugme.disabled = !!prijatelj || (poslat && !primljen);
            dugme.classList.toggle('disabled',dugme.disabled);
            dugme.onclick = () => primljen ? soba.prikaziZahtev(primljen) :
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
