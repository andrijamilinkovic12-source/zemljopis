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
            const ime = p.kljucPretrage ?? this.kljuc(p.ime);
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
    rezultat: [],
    redovi: new Map(),
    korak: 70,
    rezerva: 8,
    abeceda: new Intl.Collator('sr-Latn', { numeric:true, sensitivity:'accent' }),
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
        this.oslobodi();
        this.poruka = '';
        document.getElementById('online-igraci-lista')?.replaceChildren?.();
        const broj = document.getElementById('online-broj');
        if (broj) broj.textContent = '';
    },

    oslobodi() {
        this.redni++;
        this.ceka = false;
        this.igraci = [];
        this.rezultat = [];
        this.verzija = this.vlasnik = this.odnosi = this.dodir = null;
        this.redovi.clear();
        this.posmatrac?.disconnect();
        this.posmatrac = null;
        this.lista?.removeEventListener('scroll', this.skrol);
        this.omot = this.lista = this.skrol = null;
        if (this.kadar != null) cancelAnimationFrame(this.kadar);
        this.kadar = null;
    },

    ponisti(poruka = '') {
        this.oslobodi();
        this.poruka = poruka;
        this.osvezi();
    },

    ucitaj(novo = false) {
        const socket = Game.socket, id = socket?.id;
        const playerId = PodesavanjaManager.postavke.playerId;
        if (!socket?.connected || !playerId) return this.ponisti('Čekamo vezu sa serverom.');
        if (this.ceka && !novo) return;
        const isti = this.vlasnik?.socket === socket && this.vlasnik.id === id && this.vlasnik.playerId === playerId;
        if (!isti) {
            if (this.vlasnik && this.vlasnik.playerId !== playerId) this.izlaz();
            this.ponisti('Učitavanje igrača…');
            this.vlasnik = { socket, id, playerId };
        }
        const redni = ++this.redni;
        this.ceka = true;
        const podaci = { playerId, redni };
        if (this.verzija) podaci.verzija = this.verzija;
        socket.timeout(8000).emit('traziOnlineIgrace', podaci, (greska, o) => {
            if (redni !== this.redni || socket !== Game.socket || socket.id !== id ||
                !socket.connected || playerId !== PodesavanjaManager.postavke.playerId) return;
            this.ceka = false;
            const isto = !!podaci.verzija && o?.nepromenjeno === true && podaci.verzija === o.verzija;
            if (greska || !o?.uspeh || (o.playerId != null && o.playerId !== playerId) || o.redni !== redni || (!isto && !Array.isArray(o.igraci)))
                return this.ponisti('Lista nije učitana. Pokušavamo ponovo…');
            SobaPrijateljaManager.onlinePrimljeno = performance.now();
            if (isto) return;
            this.verzija = o.verzija;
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
        // Lokalni ključ reda je privremena oznaka tekuće prijave.
        this.igraci = igraci.filter(p => (p.oznaka || p.playerId) && p.playerId !== moj && !p.sakrivenNaMrezi && p.online !== false)
            .map(p => ({
                playerId:p.oznaka || p.playerId, oznaka:p.oznaka, ime:p.ime, avatar:p.avatar,
                kljucPretrage: PretragaNadimka.kljuc(p.ime), imeZaRed: PravilaNadimka.kljuc(p.ime)
            }))
            .sort((a,b) =>
                this.abeceda.compare(a.imeZaRed,b.imeZaRed) ||
                (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0));
        this.osvezi(false, true);
    },

    osvezi(noviUpit = false, novaLista = false) {
        const lista = document.getElementById('online-igraci-lista');
        if (!lista) return;
        const soba = SobaPrijateljaManager;
        if (!noviUpit || !this.odnosi) this.odnosi = {
            primljeni: new Map(soba.zahtevi.map(z => [z.oznaka || z.playerId,z])),
            poslati: new Set(soba.poslati.map(z => z.oznaka || z.playerId)),
            prijatelji: new Map(soba.prijatelji.map(p => [p.oznaka || p.playerId,p]))
        };
        if (!noviUpit && !novaLista && this.omot) return this.prikaziProzor(lista);

        const vrh = lista.scrollTop;
        const prethodni = Math.floor(vrh / this.korak);
        const sidro = this.rezultat[prethodni]?.playerId;
        const rezultat = this.rezultat = PretragaNadimka.filtriraj(this.igraci, this.polje?.value || '');
        const info = document.getElementById('online-broj');
        const stanje = this.poruka || (!this.igraci.length ? 'Trenutno nema drugih vidljivih igrača.' :
            !rezultat.length ? 'Nema rezultata za ovu pretragu.' : '');
        if (info) {
            const broj = this.poruka ? '' : rezultat.length + ' / ' + this.igraci.length;
            if (info.textContent !== broj) info.textContent = broj;
            const opis = PodesavanjaManager.formatirajTekst(stanje ||
                'Pronađeno ' + rezultat.length + ' od ' + this.igraci.length + ' vidljivih igrača');
            if (info.getAttribute('aria-label') !== opis) info.setAttribute('aria-label', opis);
        }
        if (stanje) {
            this.redovi.clear();
            this.omot?.replaceChildren();
            const p = document.createElement('p');
            p.className = 'online-igraci-empty';
            p.textContent = PodesavanjaManager.formatirajTekst(stanje);
            lista.replaceChildren(p);
            return;
        }
        if (!this.omot) {
            this.lista = lista;
            this.omot = document.createElement('div');
            this.omot.className = 'online-prozor';
            this.omot.setAttribute('role','list');
            this.skrol = () => {
                if (this.kadar != null || !this.omot) return;
                this.kadar = requestAnimationFrame(() => {
                    this.kadar = null;
                    if (this.omot) this.prikaziProzor(lista);
                });
            };
            lista.addEventListener('scroll', this.skrol, {passive:true});
            if (typeof ResizeObserver !== 'undefined') {
                this.posmatrac = new ResizeObserver(this.skrol);
                this.posmatrac.observe(lista);
            }
        }
        if (this.omot.parentElement !== lista) lista.replaceChildren(this.omot);
        this.omot.style.height = rezultat.length * this.korak + 'px';
        const novi = sidro && !noviUpit ? rezultat.findIndex(p => p.playerId === sidro) : -1;
        const cilj = noviUpit ? 0 : novi < 0 ? vrh : novi * this.korak + vrh % this.korak;
        if (lista.scrollTop !== cilj) lista.scrollTop = cilj;
        this.prikaziProzor(lista);
    },

    prikaziProzor(lista) {
        const vrh = lista.scrollTop;
        const od = Math.max(0, Math.floor(vrh / this.korak) - this.rezerva);
        const doIndeksa = Math.min(this.rezultat.length,
            Math.ceil((vrh + (lista.clientHeight || 600)) / this.korak) + this.rezerva);
        const vidljivi = this.rezultat.slice(od,doIndeksa);
        const ids = new Set(vidljivi.map(p => p.playerId));
        const slobodni = [];
        for (const [id, red] of this.redovi) {
            if (ids.has(id)) continue;
            if (red.dugme === document.activeElement) red.dugme.blur();
            red.el.remove();
            this.redovi.delete(id);
            slobodni.push(red);
        }
        let sledeci = this.omot.firstElementChild;
        for (const [i,p] of vidljivi.entries()) {
            const red = this.redovi.get(p.playerId) || slobodni.pop() || this.noviRed();
            this.redovi.set(p.playerId,red);
            this.azurirajRed(red,p,od+i);
            if (red.el !== sledeci) this.omot.insertBefore(red.el,sledeci);
            sledeci = red.el.nextElementSibling;
        }
    },

    noviRed() {
        const el = document.createElement('div');
        el.className = 'online-igrac-red';
        el.setAttribute('role','listitem');
        el.innerHTML = '<div class="online-igrac-info"><div class="online-igrac-avatar"></div>' +
            '<div class="online-ime"><bdi data-zadrzi-izvorno-pismo="true"></bdi></div></div>' +
            '<button type="button" class="btn-prijatelj"><img width="28" height="28" alt=""></button>';
        const dugme = el.querySelector('button');
        const red = {el, dugme, ime:el.querySelector('bdi'),
            avatar:el.querySelector('.online-igrac-avatar'), ikona:dugme.firstElementChild};
        dugme.onpointerdown = () => { this.dodir = red.akcija; };
        dugme.onkeydown = () => { this.dodir = null; };
        dugme.onpointercancel = () => { this.dodir = null; };
        dugme.onclick = e => {
            const dodir = this.dodir;
            this.dodir = null;
            if (((dodir || e.detail) && dodir !== red.akcija) || this.redovi.get(red.id) !== red || dugme.disabled) return;
            const soba = SobaPrijateljaManager;
            const z = this.odnosi.primljeni.get(red.id);
            if (z) soba.prikaziZahtev(z);
            else if (this.odnosi.prijatelji.get(red.id)?.obostrano === false) soba.potvrdiVezu(red.id);
            else soba.posalji('posaljiZahtevZaPrijateljstvo',red.oznaka ? {oznaka:red.oznaka} : {playerId:red.id});
        };
        return red;
    },

    azurirajRed(red,p,i) {
        const {el,dugme} = red;
        red.oznaka = p.oznaka;
        if (red.id !== p.playerId) red.id = el.dataset.playerId = p.playerId;
        if (red.indeks !== i) {
            red.indeks = i;
            el.style.top = i * this.korak + 'px';
            el.setAttribute('aria-posinset',i+1);
        }
        if (red.broj !== this.rezultat.length) el.setAttribute('aria-setsize',red.broj=this.rezultat.length);
        if (red.ime.textContent !== p.ime) red.ime.textContent = red.ime.title = p.ime;
        const avatar = p.avatar || 'atlas';
        if (red.slika !== avatar) {
            red.slika = avatar;
            red.avatar.innerHTML = SobaPrijateljaManager.napraviAvatar(avatar);
        }
        const z = this.odnosi.primljeni.get(red.id);
        const prijatelj = this.odnosi.prijatelji.get(red.id);
        const ceka = !z && this.odnosi.poslati.has(red.id);
        const potvrdjen = prijatelj && prijatelj.obostrano !== false;
        const naslov = potvrdjen ? 'Već ste prijatelji' : z ? 'Odgovori na zahtev' :
            ceka ? 'Zahtev na čekanju' : prijatelj ? 'Potvrdi prijateljstvo' : 'Dodaj za prijatelja';
        const opis = PodesavanjaManager.formatirajTekst(naslov);
        const akcija = JSON.stringify([red.id,p.ime,naslov,z?.zahtevId]);
        if (red.akcija !== akcija || dugme.title !== opis) {
            red.akcija = akcija;
            dugme.title = opis;
            dugme.setAttribute('aria-label',opis + ' · ' + p.ime);
            dugme.disabled = !!potvrdjen || ceka;
            dugme.classList.toggle('disabled',dugme.disabled);
            const ikona = potvrdjen ? 'vec-prijatelji' : z ? 'soba-prijatelja-zahtevi' :
                ceka ? 'pescani-sat' : 'dodaj-prijatelja';
            if (red.znak !== ikona) {
                red.znak = ikona;
                red.ikona.src = 'assets/'+ikona+'-clay-3d.png';
            }
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    OnlineIgraciManager.init();
});
