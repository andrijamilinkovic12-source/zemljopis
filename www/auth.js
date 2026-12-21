// auth.js - Google povezivanje profila i migracija lokalnog napretka u cloud

const GoogleAuthManager = {
    povezivanjeUToku: false,
    googlePrijavaAktivna: true,

    prikaziGoogleUPripremi: function() {
        const poruka = "Google prijava trenutno nije dostupna na ovom uređaju. Proveri internet i ažuriraj aplikaciju.";
        if (typeof PodesavanjaManager !== "undefined") {
            PodesavanjaManager.postaviSetupPoruku(poruka);
            PodesavanjaManager.azurirajProfilOpcije();
        }
        if (typeof UIManager !== "undefined") {
            UIManager.prikaziObavestenje("Google prijava", poruka, null, "U redu");
        }
    },

    normalizujOdgovor: function(odgovor) {
        if (!odgovor || typeof odgovor !== "object") return null;

        const user = odgovor.user || odgovor.profile || {};
        const credential = odgovor.credential || odgovor.authentication || {};
        const googleUid = odgovor.googleUid
            || odgovor.uid
            || odgovor.id
            || user.googleUid
            || user.uid
            || user.id;
        const idToken = odgovor.idToken
            || odgovor.googleIdToken
            || credential.idToken
            || credential.id_token
            || user.idToken;

        if (!googleUid && !idToken) return null;

        return {
            googleUid: googleUid ? String(googleUid) : undefined,
            idToken: idToken ? String(idToken) : undefined,
            email: odgovor.email || user.email || "",
            ime: odgovor.name || odgovor.displayName || user.name || user.displayName || ""
        };
    },

    pokusajPrilagodjeniAdapter: async function(nonce) {
        if (
            window.ZemljopisGoogleAuth
            && typeof window.ZemljopisGoogleAuth.signIn === "function"
        ) {
            return this.normalizujOdgovor(await window.ZemljopisGoogleAuth.signIn({ nonce }));
        }
        return null;
    },

    pokusajCapacitorFirebase: async function(nonce) {
        const plugin = window.Capacitor
            && window.Capacitor.Plugins
            && window.Capacitor.Plugins.FirebaseAuthentication;
        if (!plugin || typeof plugin.signInWithGoogle !== "function") return null;

        return this.normalizujOdgovor(await plugin.signInWithGoogle({ nonce }));
    },

    pokusajCapacitorGoogle: async function(nonce) {
        const plugin = window.Capacitor
            && window.Capacitor.Plugins
            && window.Capacitor.Plugins.GoogleAuth;
        if (!plugin || typeof plugin.signIn !== "function") return null;

        return this.normalizujOdgovor(await plugin.signIn({ nonce }));
    },

    dohvatiDevIdentitet: function() {
        const host = window.location && window.location.hostname;
        const lokalno = window.location.protocol === "file:"
            || host === "localhost"
            || host === "127.0.0.1"
            || host === "";

        if (!lokalno) return null;

        const sacuvan = localStorage.getItem("zemljopis_dev_google_uid") || "dev-google-player";
        const uid = window.prompt("Unesi test Google UID za lokalni razvoj:", sacuvan);
        if (!uid) return null;

        const ociscen = uid.trim();
        localStorage.setItem("zemljopis_dev_google_uid", ociscen);
        return { googleUid: ociscen };
    },

    dohvatiGoogleIdentitet: async function(nonce) {
        const pokusaji = [
            () => this.pokusajPrilagodjeniAdapter(nonce),
            () => this.pokusajCapacitorFirebase(nonce),
            () => this.pokusajCapacitorGoogle(nonce)
        ];

        for (const pokusaj of pokusaji) {
            const identitet = await pokusaj();
            if (identitet) return identitet;
        }

        const devIdentitet = this.dohvatiDevIdentitet();
        if (devIdentitet) return devIdentitet;

        throw new Error("Google prijava nije dostupna na ovom uređaju.");
    },

    zahtevajGoogleNonce: function() {
        return new Promise((resolve, reject) => {
            if (!Game.socket || !Game.socket.connected) {
                reject(new Error("Za Google prijavu potrebna je internet veza."));
                return;
            }

            Game.socket.timeout(10000).emit("zatraziGoogleNonce", (greska, odgovor) => {
                if (greska || !odgovor || !odgovor.uspeh || !odgovor.nonce) {
                    reject(new Error("Bezbedna potvrda Google prijave trenutno nije dostupna."));
                    return;
                }
                resolve(String(odgovor.nonce));
            });
        });
    },

    zahtevZaVezu(veza, ime, podaci) {
        return new Promise((resolve, reject) => {
            if (veza !== Game.socket || !veza?.connected) return reject(new Error('Proveri internet vezu.'));
            veza.timeout(25000).emit(ime, podaci, (greska, odgovor) => {
                if (greska || !odgovor?.uspeh) {
                    reject(new Error(odgovor?.poruka || 'Potvrda nije stigla. Prijavi se ponovo preko Google naloga.'));
                } else resolve(odgovor);
            });
        });
    },

    prikaziIzbor(naslov, opis, opcije) {
        const dijalog = document.getElementById('google-povezivanje');
        const tekst = s => PodesavanjaManager.formatirajTekst(s);
        dijalog.querySelector('h2').textContent = tekst(naslov);
        dijalog.querySelector('p').textContent = tekst(opis);
        const dugmad = dijalog.querySelector('section');
        dugmad.replaceChildren();
        dijalog.oncancel = e => e.preventDefault();
        if (!dijalog.open) dijalog.showModal();
        if (!opcije) return;
        return new Promise(resolve => {
            const izaberi = odluka => {
                dijalog.oncancel = e => e.preventDefault();
                dugmad.replaceChildren();
                resolve(odluka);
            };
            dijalog.oncancel = e => { e.preventDefault(); izaberi('odustani'); };
            for (const [id, naziv] of Object.entries({ ...opcije, odustani: 'Odustani' })) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'menu-btn ' + (id === 'odustani' ? 'btn-secondary' : 'btn-primary');
                btn.textContent = tekst(naziv);
                btn.onclick = () => izaberi(id);
                dugmad.append(btn);
            }
        });
    },

    async potvrdiRedove(veza, id) {
        const sync = SinhronizacijaManager;
        const put = KvartalniNivoManager;
        const rok = Date.now() + 30000;
        while (veza === Game.socket && veza.connected && sync.spreman && sync.playerId === id
            && put.vlasnikReda === id && Date.now() < rok) {
            sync.sinhronizujOdmah();
            if (typeof TokeniManager !== 'undefined' && TokeniManager.nagrade().length) {
                TokeniManager.oporaviNagrade();
                await new Promise(resolve => setTimeout(resolve, 500));
                continue;
            }
            put.posaljiDogadjajeNaCekanju();
            if (!sync.zahtev && !localStorage.getItem(sync.kljucReda())
                && !put.slanjeUToku && !put.dogadjajiNaCekanju.length) return;
            await new Promise(resolve => setTimeout(resolve, 250));
        }
        throw new Error('Sačekaj da se napredak i Put sačuvaju pa pokušaj ponovo. Gost je ostao odvojen.');
    },

    async poveziUzIzbor(identitet, promeniVezu) {
        const veza = Game.socket;
        const gost = PodesavanjaManager.postavke.playerId;
        const ponuda = await this.zahtevZaVezu(veza, 'pripremiGooglePovezivanje', identitet);
        if (Game.socket !== veza) return;
        const id = ponuda.id;
        const odluka = (izbor, potvrda) => this.zahtevZaVezu(veza, 'poveziGoogleNalog', { id, izbor, potvrda });
        try {
            let izbor = ponuda.cilj
                ? await this.prikaziIzbor('Google profil već postoji',
                    'Gost „' + ponuda.gost + '“ može ostati zaseban. Za spajanje sa profilom „' + ponuda.cilj + '“ tražićemo još jednu potvrdu.',
                    { odvojeno: 'Nastavi sa Google profilom', spoji: 'Spoji profile' })
                : await this.prikaziIzbor('Poveži Google nalog',
                    'Gost „' + ponuda.gost + '“ zadržava ime, avatar i napredak. Ubuduće se na taj profil prijavljuješ preko Google naloga.',
                    { povezi: 'Poveži' });
            let potvrda;
            if (izbor === 'spoji') {
                ({ potvrda } = await odluka('spoji'));
                izbor = await this.prikaziIzbor('Trajno spajanje',
                    'Gost „' + ponuda.gost + '“ više neće biti zaseban. Ostaju ime, avatar i današnji tokeni profila „'
                    + ponuda.cilj + '“. Zadržavaš veći saldo dukata, objedinjene kupovine i trofeje. Spajanje se ne može poništiti.',
                    { potvrdi: 'Potvrdi trajno spajanje' });
            }
            if (izbor === 'odustani') {
                veza.emit('poveziGoogleNalog', { id, izbor });
                return null;
            }
            this.prikaziIzbor('Čuvanje napretka', 'Sačekaj potvrdu servera.');
            if (izbor !== 'odvojeno') await this.potvrdiRedove(veza, gost);
            if (Game.socket !== veza || PodesavanjaManager.postavke.playerId !== gost) return;
            PodesavanjaManager.zapamtiGosta();
            SinhronizacijaManager.evidentiraj();
            SinhronizacijaManager.zaustaviZaPromenuProfila();
            try {
                const rezultat = await odluka(izbor, potvrda);
                if (Game.socket !== veza) return;
                Game.zavrsiSesiju();
                Game.poveziSeNaServer();
                const nova = Game.socket;
                promeniVezu(nova);
                // Socket.IO čeka uspostavljanje nove veze, uz ograničen rok.
                const odgovor = await new Promise((resolve, reject) => {
                    nova.timeout(15000).emit('preuzmiGoogleProfil', { pristup: rezultat.pristup }, (greska, o) => {
                        if (greska || !o?.uspeh) reject(new Error('Ponovo se prijavi preko Google naloga.'));
                        else resolve(o);
                    });
                });
                if (Game.socket !== nova) return;
                if (izbor !== 'odvojeno') localStorage.removeItem('zemljopis_gost_kljuc');
                return odgovor;
            } catch (error) {
                // Posle izgubljene potvrde ne dozvoli nastavak na možda arhiviranom gostu.
                Game.prekiniNeuspeluPrijavu();
                promeniVezu(Game.socket);
                UIManager.prikaziEkran('splash-screen', true);
                throw error;
            }
        } finally {
            document.getElementById('google-povezivanje')?.close();
        }
    },

    posaljiPrijavuServeru: function(identitet) {
        return new Promise((resolve, reject) => {
            if (!Game.socket || !Game.socket.connected) {
                reject(new Error("Za Google prijavu potrebna je internet veza."));
                return;
            }

            Game.socket.timeout(15000).emit(
                "prijavaGoogleNaloga",
                {
                    ...identitet,
                    profilKljuc: PodesavanjaManager.postavke.profilKljuc
                },
                (greska, odgovor) => {
                    if (greska) {
                        reject(new Error("Server se nije javio. Pokušaj ponovo."));
                        return;
                    }
                    resolve(odgovor || { uspeh: false, poruka: "Google profil nije pronađen." });
                }
            );
        });
    },

    primeniProfil: function(odgovor, identitet) {
        const profil = odgovor && odgovor.profil;
        if (!profil || typeof PodesavanjaManager === "undefined") return;
        const prethodniPlayerId = PodesavanjaManager.postavke.playerId;

        if (profil.nadimak) PodesavanjaManager.postavke.nadimak = profil.nadimak;
        if (profil.avatar) PodesavanjaManager.postavke.avatar = profil.avatar;
        if (profil.playerId) PodesavanjaManager.postavke.playerId = profil.playerId;
        PodesavanjaManager.postavke.profilTip = "google";
        PodesavanjaManager.postavke.googleUid = profil.googleUid || odgovor.googleUid || identitet.googleUid || null;
        PodesavanjaManager.postavke.profilZavrsen = true;
        PodesavanjaManager.snimiULokalnuMemoriju();
        PodesavanjaManager.primeniPostavkeGlobalno();
        PodesavanjaManager.azurirajProfilOpcije();

        if (typeof SinhronizacijaManager !== "undefined") {
            SinhronizacijaManager.obradiProfil(profil, { prisilno: true, prethodniPlayerId });
        }
        if (typeof Game !== "undefined") {
            Game.profilPrijavljen = true;
        }
    },

    odjaviNativniNalog: async function() {
        const plugin = window.Capacitor
            && window.Capacitor.Plugins
            && window.Capacitor.Plugins.GoogleAuth;
        if (!plugin || typeof plugin.signOut !== "function") return;

        try {
            await plugin.signOut();
        } catch (error) {
            console.warn("Native Google sesija nije očišćena.", error);
        }
    },

    poveziTrenutniProfil: async function() {
        if (!this.googlePrijavaAktivna) {
            this.prikaziGoogleUPripremi();
            return;
        }
        if (this.povezivanjeUToku || PodesavanjaManager.odjavaUToku || PodesavanjaManager.proveraGosta) return;
        let veza = Game.socket;
        if (typeof PodesavanjaManager === "undefined" || !PodesavanjaManager.zahtevajProfil()) return;
        if (PodesavanjaManager.postavke.googleUid) {
            if (typeof UIManager !== "undefined") {
                UIManager.prikaziObavestenje(
                    "Google nalog je već povezan",
                    "Za promenu naloga prvo izaberi Odjavi se, pa se na uvodnom ekranu prijavi preko željenog Google naloga.",
                    null,
                    "U redu"
                );
            }
            return;
        }

        this.povezivanjeUToku = true;
        if (typeof PodesavanjaManager.azurirajProfilOpcije === "function") {
            PodesavanjaManager.azurirajProfilOpcije();
        }

        try {
            const nonce = await this.zahtevajGoogleNonce();
            if (Game.socket !== veza) return;
            const identitet = await this.dohvatiGoogleIdentitet(nonce);
            if (Game.socket !== veza) return;
            identitet.nonce = nonce;
            const odgovor = await this.poveziUzIzbor(identitet, nova => veza = nova);
            if (Game.socket !== veza || !odgovor) return;
            this.primeniProfil(odgovor, identitet);
            UIManager.prikaziEkran('main-menu');
        } catch (error) {
            if (Game.socket !== veza) return;
            if (typeof UIManager !== "undefined") {
                UIManager.prikaziObavestenje(
                    "Google prijava",
                    error && error.message ? error.message : "Pokušaj ponovo malo kasnije.",
                    null,
                    "U redu"
                );
            } else {
                console.warn("Google prijava nije uspela.", error);
            }
        } finally {
            if (Game.socket !== veza) return;
            this.povezivanjeUToku = false;
            if (typeof PodesavanjaManager !== "undefined") {
                PodesavanjaManager.azurirajProfilOpcije();
            }
        }
    },

    prijaviPostojeciProfil: async function() {
        if (Game.profilPrijavljen) return;
        if (!this.googlePrijavaAktivna) {
            this.prikaziGoogleUPripremi();
            return;
        }
        if (this.povezivanjeUToku || PodesavanjaManager.odjavaUToku || PodesavanjaManager.proveraGosta) return;
        let veza = Game.socket;
        this.povezivanjeUToku = true;
        const dugmad = Array.from(document.querySelectorAll('.login-google-action, .login-guest-action'));
        const postaviDugmad = zakljucano => {
            dugmad.forEach(dugme => {
                dugme.disabled = zakljucano;
                dugme.setAttribute('aria-busy', String(zakljucano));
            });
        };
        postaviDugmad(true);

        try {
            if (typeof PodesavanjaManager !== 'undefined') {
                await PodesavanjaManager.osigurajStabilniProfilKljuc();
                if (Game.socket !== veza) return;
            }
            if (typeof SinhronizacijaManager !== "undefined") {
                SinhronizacijaManager.zaustaviZaPromenuProfila();
            }

            const nonce = await this.zahtevajGoogleNonce();
            if (Game.socket !== veza) return;
            const identitet = await this.dohvatiGoogleIdentitet(nonce);
            if (Game.socket !== veza) return;
            identitet.nonce = nonce;
            let odgovor = await this.posaljiPrijavuServeru(identitet);
            if (Game.socket !== veza) return;

            if (
                !odgovor.uspeh
                && odgovor.kod === 'GOOGLE_PROFIL_NIJE_PRONADJEN'
                && typeof PodesavanjaManager !== 'undefined'
                && await PodesavanjaManager.oporaviGostProfilAkoPostoji()
                && Game.socket === veza
            ) {
                odgovor = await this.poveziUzIzbor(identitet, nova => veza = nova);
                if (Game.socket !== veza) return;
                if (!odgovor) {
                    Game.prekiniNeuspeluPrijavu();
                    veza = Game.socket;
                    return;
                }
            }
            if (Game.socket !== veza) return;
            if (!odgovor.uspeh) {
                const poruka = odgovor.kod === 'GOOGLE_PROFIL_NIJE_PRONADJEN'
                    ? 'Ovaj Google nalog još nema Zemljopis profil. Napravi profil, pa ga zatim poveži sa Google nalogom u Podešavanjima.'
                    : (odgovor.poruka || 'Google prijava nije uspela.');
                throw new Error(poruka);
            }

            this.primeniProfil(odgovor, identitet);
            if (Game.preuzmiOdlozenMec?.()) return;
            if (typeof UIManager !== 'undefined') {
                UIManager.prikaziObavestenje(
                    'Profil je vraćen',
                    'Nadimak, poeni i napredak uspešno su učitani sa Google naloga.',
                    () => Game.socket === veza && UIManager.prikaziEkran('main-menu'),
                    'Nastavi'
                );
            }
        } catch (error) {
            if (Game.socket !== veza) return;
            Game.prekiniNeuspeluPrijavu();
            veza = Game.socket;
            if (typeof UIManager !== 'undefined') {
                UIManager.prikaziObavestenje(
                    'Google prijava',
                    error && error.message ? error.message : 'Pokušaj ponovo malo kasnije.',
                    null,
                    'U redu'
                );
            }
        } finally {
            if (Game.socket !== veza) return;
            this.povezivanjeUToku = false;
            postaviDugmad(false);
        }
    }
};
