// onlineigraci.js - Menadžer za prikaz igrača na mreži i dodavanje prijatelja

const OnlineIgraciManager = {
    introTrajanjeMs: 5200,
    introTajmer: null,
    ulazakTajmer: null,
    otvaranjeUToku: false,

    init: function() {
        // Više nam ne treba odvojena lokalna lista ovde, 
        // koristićemo SobaPrijateljaManager kao GLAVNU bazu!
    },

    otvoriEkran: function() {
        if (!Game.socket || !Game.socket.connected) {
            UIManager.prikaziObavestenje("Nema konekcije", "Povezivanje na server je u toku, sačekaj par sekundi...", null, "Zatvori");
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
        const trajanje = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 1
            : this.introTrajanjeMs;

        if (!overlay) {
            callback();
            return;
        }

        clearTimeout(this.introTajmer);
        overlay.style.setProperty('--online-igraci-intro-ms', `${trajanje}ms`);
        overlay.classList.remove('closing');
        overlay.setAttribute('aria-hidden', 'false');
        void overlay.offsetWidth;
        overlay.classList.add('active');

        this.introTajmer = setTimeout(() => {
            // Ciljni ekran se priprema iza završnog fade-a, bez povratka na meni.
            callback();
            requestAnimationFrame(() => overlay.classList.add('closing'));

            setTimeout(() => {
                overlay.classList.remove('active', 'closing');
                overlay.setAttribute('aria-hidden', 'true');
            }, trajanje === 1 ? 1 : 420);
        }, trajanje === 1 ? 1 : trajanje - 420);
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

    renderLista: function(igraci) {
        const kontejner = document.getElementById('online-igraci-lista');
        if (!kontejner) return;

        kontejner.innerHTML = '';

        if (igraci.length === 0) {
            kontejner.innerHTML = '<p class="online-igraci-empty">Trenutno si jedini igrač na mreži.</p>';
            return;
        }

        // Uzimamo glavnu listu prijatelja direktno iz Sobe Prijatelja
        let mojiPrijatelji = [];
        if (typeof SobaPrijateljaManager !== 'undefined') {
            mojiPrijatelji = SobaPrijateljaManager.prijatelji;
        }

        const redovi = document.createDocumentFragment();
        igraci.forEach(igrac => {
            // Proveravamo u GLAVNOJ listi da li smo već prijatelji
            const vecPrijatelj = mojiPrijatelji.some(p => {
                if (p.playerId && igrac.playerId) return p.playerId === igrac.playerId;
                return p.ime.toLowerCase() === igrac.ime.toLowerCase();
            });
            
            let actionHtml = '';
            if (vecPrijatelj) {
                actionHtml = `<button class="btn-prijatelj disabled" title="Već ste prijatelji" aria-label="Već ste prijatelji" disabled><img class="vec-prijatelji-ikona" src="assets/vec-prijatelji-clay-3d.png" alt="" decoding="async"></button>`;
            } else {
                // Ako nije, prikazujemo "plus" dugme
                actionHtml = `<button class="btn-prijatelj" id="btn-add-${igrac.id}" title="Dodaj za prijatelja" aria-label="Dodaj za prijatelja"><img class="dodaj-prijatelja-ikona" src="assets/dodaj-prijatelja-clay-3d.png" alt="" decoding="async"></button>`;
            }

            const avatarHtml = typeof SobaPrijateljaManager !== 'undefined'
                && typeof SobaPrijateljaManager.napraviAvatar === 'function'
                ? SobaPrijateljaManager.napraviAvatar(igrac.avatar)
                : '<img class="profil-ikona" src="assets/profil-clay-3d.png" alt="" decoding="async">';

            const red = document.createElement('div');
            red.className = 'online-igrac-red';
            red.innerHTML = '<div class="online-igrac-info"><div class="online-igrac-avatar">' + avatarHtml +
                '</div><span data-zadrzi-izvorno-pismo="true"></span></div>' + actionHtml;
            red.querySelector('.online-igrac-info > span').textContent = igrac.ime;
            if (!vecPrijatelj) red.querySelector('button').onclick = () => this.posaljiZahtev(igrac.id, igrac.ime);
            redovi.appendChild(red);
        });
        kontejner.appendChild(redovi);
    },

    posaljiZahtev: function(ciljId, ime) {
        // Menjamo izgled dugmeta u "na čekanju"
        const btn = document.getElementById(`btn-add-${ciljId}`);
        const ikonaDodavanja = btn?.firstElementChild;
        const naslovDodavanja = btn?.title;
        if (btn) {
            btn.innerHTML = '<img class="pescani-sat-ikona" src="assets/pescani-sat-clay-3d.png" alt="" decoding="async">';
            btn.title = 'Zahtev na čekanju';
            btn.setAttribute('aria-label', btn.title);
            btn.classList.add('pending');
            btn.disabled = true;
        }

        Game.socket.timeout(10000).emit('posaljiZahtevZaPrijateljstvo', { ciljId: ciljId }, (greska, odgovor) => {
            if (greska || !odgovor || !odgovor.uspeh) {
                if (btn) {
                    if (ikonaDodavanja) btn.replaceChildren(ikonaDodavanja);
                    btn.title = naslovDodavanja;
                    btn.setAttribute('aria-label', btn.title);
                    btn.classList.remove('pending');
                    btn.disabled = false;
                }
                UIManager.prikaziObavestenje(
                    "Nije poslato",
                    (odgovor && odgovor.poruka) || "Zahtev trenutno nije moguće poslati.",
                    null,
                    "U redu"
                );
                return;
            }

            UIManager.prikaziObavestenje("Zahtev poslat", `Uspešno si poslao zahtev igraču: <b data-zadrzi-izvorno-pismo="true" style="color:#38bdf8;">${ime}</b>.`, null, "U redu");
        });
    },

    prikaziZahtev: function(podaci) {
        // Prikazujemo modal kada NAMA neko pošalje zahtev
        const modal = document.getElementById('friend-request-modal');
        const nameEl = document.getElementById('friend-request-name');
        if (nameEl) nameEl.innerText = podaci.imePosiljaoca;
        
        const btnPrihvati = document.getElementById('btn-prihvati-zahtev');
        const btnOdbij = document.getElementById('btn-odbij-zahtev');
        
        btnPrihvati.onclick = () => {
            this.odgovoriNaZahtev(podaci.idPosiljaoca, podaci.imePosiljaoca, true, podaci.playerIdPosiljaoca);
            modal.classList.remove('active');
        };
        
        btnOdbij.onclick = () => {
            this.odgovoriNaZahtev(podaci.idPosiljaoca, podaci.imePosiljaoca, false, podaci.playerIdPosiljaoca);
            modal.classList.remove('active');
        };

        modal.classList.add('active');
    },

    odgovoriNaZahtev: function(idPosiljaoca, imePosiljaoca, prihvaceno, playerIdPosiljaoca = null) {
        Game.socket.timeout(10000).emit(
            'odgovorNaZahtev',
            {
                ciljId: idPosiljaoca,
                playerIdPosiljaoca,
                prihvaceno: prihvaceno
            },
            (greska, odgovor) => {
                if (greska || !odgovor || !odgovor.uspeh) {
                    UIManager.prikaziObavestenje(
                        "Nije sačuvano",
                        "Odgovor trenutno nije moguće sačuvati. Otvori Sobu prijatelja i pokušaj ponovo.",
                        null,
                        "U redu"
                    );
                    return;
                }

                if (prihvaceno) {
                    UIManager.prikaziObavestenje("Novi prijatelj!", `Ti i <b data-zadrzi-izvorno-pismo="true" style="color:#38ef7d;">${imePosiljaoca}</b> ste sada prijatelji!`, null, "Super");
                    Game.socket.emit('traziOsvezenjePrijatelja');

                    if (document.getElementById('online-igraci-screen').classList.contains('active')) {
                        Game.socket.emit('traziOnlineIgrace');
                    }
                }
            }
        );
    },

    uspesnoDodatPrijatelj: function(podaci) {
        // Poziva se kada neko PRIHVATI naš zahtev
        UIManager.prikaziObavestenje("Zahtev prihvaćen", `<b data-zadrzi-izvorno-pismo="true" style="color:#38ef7d;">${podaci.imePrijatelja}</b> je prihvatio/la tvoj zahtev za prijateljstvo!`, null, "Odlično");
        
        // ODMAH TRAŽIMO OSVEŽENJE GLAVNE SOBE PRIJATELJA
        Game.socket.emit('traziOsvezenjePrijatelja');
        
        if (document.getElementById('online-igraci-screen').classList.contains('active')) {
            Game.socket.emit('traziOnlineIgrace');
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    OnlineIgraciManager.init();
});
