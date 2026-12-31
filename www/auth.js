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
        const idToken = odgovor.idToken
            || odgovor.googleIdToken
            || credential.idToken
            || credential.id_token
            || user.idToken;

        return idToken ? { idToken:String(idToken) } : null;
    },

    pokusajPrilagodjeniAdapter: async function(nonce) {
        if (
            window.ZemljopisGoogleAuth
            && typeof window.ZemljopisGoogleAuth.signIn === "function"
        ) {
            this.adapter = window.ZemljopisGoogleAuth;
            return this.normalizujOdgovor(await window.ZemljopisGoogleAuth.signIn({ nonce }));
        }
        return null;
    },

    pokusajCapacitorFirebase: async function(nonce) {
        const plugin = window.Capacitor
            && window.Capacitor.Plugins
            && window.Capacitor.Plugins.FirebaseAuthentication;
        if (!plugin || typeof plugin.signInWithGoogle !== "function") return null;

        this.adapter = plugin;
        return this.normalizujOdgovor(await plugin.signInWithGoogle({ nonce }));
    },

    pokusajCapacitorGoogle: async function(nonce, webId) {
        const plugin = window.Capacitor
            && window.Capacitor.Plugins
            && window.Capacitor.Plugins.GoogleAuth;
        if (!plugin || typeof plugin.signIn !== "function") return null;

        this.adapter = plugin;
        return this.normalizujOdgovor(await plugin.signIn({ nonce, webId }));
    },

    dohvatiGoogleIdentitet: async function(nonce) {
        const zahtev = this.googleZahtev;
        this.googleZahtev = null;
        if (zahtev && (zahtev.nonce !== nonce || zahtev.veza !== Game.socket ||
            !zahtev.veza.connected || zahtev.id !== zahtev.veza.id)) throw new Error('Veza je promenjena.');
        const android = window.Capacitor?.getPlatform?.() === 'android';
        if (!android && zahtev && typeof GoogleWeb !== 'undefined' && GoogleWeb.dozvoljeno()) {
            this.adapter = GoogleWeb;
            return GoogleWeb.izbor(zahtev.veza, nonce, zahtev.webId);
        }
        const nativni = () => this.pokusajCapacitorGoogle(nonce, zahtev?.webId);
        const pokusaji = android ? [nativni] : [
            () => this.pokusajPrilagodjeniAdapter(nonce),
            nativni,
            () => this.pokusajCapacitorFirebase(nonce)
        ];

        for (const pokusaj of pokusaji) {
            let identitet;
            try { identitet = await pokusaj(); }
            catch (error) {
                if (error?.code === 'GOOGLE_ISTEK') throw new Error('Potvrda je istekla. Pokreni prijavu ponovo.');
                if (error?.code === 'GOOGLE_PREKINUTO')
                    throw new Error('Android je prekinuo Google prijavu. Pokušaj ponovo.');
                if (error?.code === 'GOOGLE_CLIENT_ID_NIJE_PODESEN') throw new Error('Za Google prijavu ažuriraj aplikaciju preko Google Play prodavnice.');
                if (error?.code === 'GOOGLE_KLIJENT_RAZLICIT') throw new Error(this.poruka('POGRESAN_GOOGLE_CLIENT'));
                if (['GOOGLE_OTKAZANO','SIGN_IN_CANCELLED','auth/popup-closed-by-user'].includes(error?.code)
                    || error?.name === 'AbortError') throw Object.assign(new Error(), { otkazano:true });
                throw new Error('Google prijava trenutno nije dostupna. Proveri vezu i pokušaj ponovo.');
            }
            if (identitet) {
                if (zahtev && (zahtev.veza !== Game.socket || !zahtev.veza.connected || zahtev.id !== zahtev.veza.id))
                    throw new Error('Veza je promenjena.');
                return identitet;
            }
        }


        throw new Error("Google prijava nije dostupna na ovom uređaju.");
    },

    zahtevajGoogleNonce: function() {
        return new Promise((resolve, reject) => {
            if (!Game.socket || !Game.socket.connected) {
                reject(new Error("Za Google prijavu potrebna je internet veza."));
                return;
            }

            const veza = Game.socket, id = veza.id;
            veza.timeout(10000, true).emit("zatraziGoogleNonce", (greska, odgovor) => {
                if (greska || veza !== Game.socket || id !== veza.id || !veza.connected || !odgovor?.uspeh || !odgovor.nonce) {
                    if (odgovor?.kod === 'GOOGLE_AUTH_NIJE_PODESEN')
                        return reject(new Error('Google prijava nije podešena na serveru.'));
                    reject(new Error("Bezbedna potvrda Google prijave trenutno nije dostupna."));
                    return;
                }
                this.googleZahtev = {veza,id,nonce:String(odgovor.nonce),webId:odgovor.webId};
                resolve(String(odgovor.nonce));
            });
        });
    },

    poruka(kod, rezervna) {
        if (kod === 'SOLO_CEKA') return 'Nastavi započetu Solo partiju na odgovarajućem profilu pre povezivanja.';
        if (kod === 'DNEVNI_CEKA') return 'Nastavi Dnevni izazov na odgovarajućem profilu i sačekaj potvrdu rezultata.';
        if (kod === 'ISHOD_CEKA') return 'Sačekaj potvrdu rezultata i napretka na Putu oko sveta.';
        if (kod === 'DRUGA_SESIJA') return 'Zatvori igru na drugom uređaju i završi aktivni meč pre povezivanja.';
        if (kod === 'PROMENJEN_PREGLED') return 'Podaci su se promenili. Ponovo pregledaj profile pre spajanja.';
        if (['GOOGLE_NONCE_NEISPRAVAN','GOOGLE_TOKEN_ISTEKAO','NEVAZECA_POTVRDA'].includes(kod))
            return 'Potvrda je istekla. Pokreni Google prijavu ponovo.';
        if (kod === 'NEMA_KONEKCIJE') return 'Proveri internet vezu i pokušaj ponovo.';
        if (kod === 'POGRESAN_GOOGLE_CLIENT') return 'Google prijava trenutno nije dostupna u ovoj verziji. Proveri da li postoji ažuriranje.';
        if (['NEISPRAVAN_GOOGLE_TOKEN','NEISPRAVAN_GOOGLE_UID','GOOGLE_UID_SE_NE_POKLAPA'].includes(kod))
            return 'Google nije potvrdio identitet. Pokušaj ponovo.';
        return rezervna || 'Google prijava trenutno nije dostupna.';
    },

    async noviProfil(veza, registracija) {
        const sesija = veza.id;
        const dijalog = document.getElementById('google-povezivanje');
        const forma = document.getElementById('google-novi-profil');
        const ime = forma.querySelector('input');
        const grid = forma.querySelector('div');
        let avatar, poruka = 'Izaberi avatar i nadimak od 2 do 20 znakova sa bar jednim slovom.';
        ime.value = '';
        grid.replaceChildren();
        for (const lik of PodesavanjaManager.avatari) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('aria-label', lik.naziv);
            btn.setAttribute('aria-pressed', 'false');
            btn.innerHTML = PodesavanjaManager.napraviAvatarSvg(lik);
            btn.onclick = () => {
                grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
                btn.setAttribute('aria-pressed','true');
                avatar = lik.id;
            };
            grid.append(btn);
        }
        try {
            while (veza === Game.socket) {
                if (!veza.connected || veza.id !== sesija) throw new Error(this.poruka('NEMA_KONEKCIJE'));
                forma.hidden = false;
                const izbor = await this.prikaziIzbor('Novi Google profil', poruka, { napravi:'Napravi profil' });
                if (izbor === 'odustani' || veza !== Game.socket) return null;
                if (!veza.connected || veza.id !== sesija) throw new Error(this.poruka('NEMA_KONEKCIJE'));
                const nadimak = PravilaNadimka.ocisti(ime.value);
                poruka = PravilaNadimka.greska(nadimak) || (!avatar && 'Izaberi avatar.');
                if (poruka) continue;
                const uslovi=veza.verzijaUslova ? await ZemljopisLegal.pitaj(veza.verzijaUslova) : undefined;
                if((veza.verzijaUslova && !uslovi) || veza!==Game.socket || !veza.connected) return null;
                forma.hidden = true;
                this.prikaziIzbor('Registracija', 'Sačekaj potvrdu servera.');
                if (!veza.connected || veza.id !== sesija) throw new Error(this.poruka('NEMA_KONEKCIJE'));
                const idVeze = veza.id;
                const odgovor = await new Promise((resolve, reject) => {
                    veza.timeout(15000, true).emit('registrujGoogleProfil', { registracija, nadimak, avatar, uslovi }, (err, o) => {
                        if (err || !o || veza !== Game.socket || !veza.connected || idVeze !== veza.id) reject(new Error('Potvrda nije stigla. Prijavi se ponovo da proveriš profil.'));
                        else resolve(o);
                    });
                });
                if (odgovor.uspeh) return odgovor;
                poruka = this.poruka(odgovor.kod, odgovor.poruka);
                if (!['NADIMAK_ZAUZET','NEISPRAVAN_NADIMAK','NEISPRAVAN_AVATAR'].includes(odgovor.kod))
                    throw new Error(poruka);
            }
        } finally {
            ime.value = '';
            grid.replaceChildren();
            forma.hidden = true;
            dijalog.close();
        }
    },

    zapisiOdluku(id, izbor) {
        const ranije = this.procitajOdluku();
        if (ranije && ranije.playerId !== PodesavanjaManager.postavke.playerId)
            throw new Error('Prvo proveri prethodno povezivanje prijavom na odgovarajući Google nalog.');
        const vrednost = JSON.stringify({ id, izbor, playerId:PodesavanjaManager.postavke.playerId });
        try {
            localStorage.setItem('zemljopis_google_odluka', vrednost);
            if (localStorage.getItem('zemljopis_google_odluka') === vrednost) return;
        } catch { /* Ne pokretati trajnu promenu bez lokalne potvrde. */ }
        throw new Error('Nije moguće zabeležiti povezivanje. Pokušaj ponovo.');
    },

    procitajOdluku() {
        try { return JSON.parse(localStorage.getItem('zemljopis_google_odluka')); }
        catch { return null; }
    },

    obrisiOdluku(id) {
        if (!id || this.procitajOdluku()?.id !== id) return;
        try { localStorage.removeItem('zemljopis_google_odluka'); } catch { /* Potvrda je na serveru. */ }
    },

    zahtevZaVezu(veza, ime, podaci) {
        return new Promise((resolve, reject) => {
            if (veza !== Game.socket || !veza?.connected) return reject(new Error('Proveri internet vezu.'));
            const sesija = veza.id;
            veza.timeout(25000, true).emit(ime, podaci, (greska, odgovor) => {
                if (veza !== Game.socket || !veza.connected || sesija !== veza.id)
                    return reject(new Error(this.poruka('NEMA_KONEKCIJE')));
                if (greska || !odgovor?.uspeh) {
                    if (!greska && ime === 'pripremiGooglePovezivanje') {
                        try { PodesavanjaManager.ocistiPotvrdjenoBrisanje?.(odgovor,podaci.lokalniId); }
                        catch (error) { return reject(error); }
                    }
                    const e = new Error(this.poruka(odgovor?.kod, odgovor?.poruka || 'Potvrda nije stigla. Prijavi se ponovo preko Google naloga.'));
                    e.odbijeno = !greska && odgovor?.uspeh === false && !!odgovor.kod;
                    reject(e);
                } else resolve(odgovor);
            });
        });
    },

    prikaziIzbor(naslov, opis, opcije) {
        const dijalog = document.getElementById('google-povezivanje');
        const tekst = s => PodesavanjaManager.formatirajTekst(s);
        dijalog.querySelector('h2').textContent = tekst(naslov);
        const poruka = dijalog.querySelector('p');
        if (Array.isArray(opis)) {
            poruka.replaceChildren(...opis.map((s, i) => {
                if (!(i % 2)) return tekst(s);
                const ime = document.createElement('bdi');
                ime.dataset.zadrziIzvornoPismo = 'true';
                ime.textContent = s;
                return ime;
            }));
        } else poruka.textContent = tekst(opis);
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

    proveriPrenos(id) {
        const sync = SinhronizacijaManager, put = KvartalniNivoManager;
        const tokeni = typeof TokeniManager !== 'undefined' ? TokeniManager : null;
        if (!id || PodesavanjaManager.postavke.playerId !== id || !sync.spreman || sync.primenaUToku ||
            sync.playerId !== id || put.vlasnikReda !== id || (tokeni && tokeni.vlasnik !== id))
            throw new Error('Sačekaj učitavanje profila pa pokušaj ponovo.');
        const citaj = k => localStorage.getItem(k + id);
        const privremeno = k => typeof sessionStorage !== 'undefined' && sessionStorage.getItem(k + id);
        const ostecen = 'Sačuvani podaci zahtevaju proveru. Gost ostaje zaseban. Nemoj brisati podatke igre.';
        if (sync.redOstecen?.(id) || put.redOstecen?.(id) || put.redBlokiran ||
            localStorage.getItem('zemljopis_nagrade_' + id + '_osteceno') != null) throw new Error(ostecen);
        const provera = citaj('zemljopis_put_provera_');
        if (provera != null && provera !== '[]') throw new Error('Put oko sveta ima zapis za proveru. Gost ostaje zaseban.');
        if (Game.naplataSoloUToku || citaj('zemljopis_solo_') || localStorage.getItem('zemljopis_solo_' + id + '_priprema'))
            throw new Error(this.poruka('SOLO_CEKA'));
        for (const s of [citaj('dnevni-odgovori_'), privremeno('dnevni-odgovori_')]) {
            if (!s) continue;
            let datum;
            try { datum = JSON.parse(s)?.datumId; } catch { throw new Error(ostecen); }
            if (!datum || datum >= new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Belgrade'}).format(new Date()))
                throw new Error(this.poruka('DNEVNI_CEKA'));
        }
        if (tokeni?.reklamaUToku || tokeni?.upisNagrade || Game.bonusMeca?.uToku)
            throw new Error('Sačekaj završetak oglasa i potvrdu nagrade.');
        const ceka = tokeni?.nagrade(id).length || tokeni?.oporavlja || privremeno('zemljopis_ceka_oglas_');
        if (localStorage.getItem('zemljopis_nagrade_' + id + '_osteceno') != null) throw new Error(ostecen);
        return !ceka;
    },

    redoviPrazni() {
        const sync = SinhronizacijaManager, put = KvartalniNivoManager;
        const redPuta = localStorage.getItem('zemljopis_kvartal_cekanje_' + put.vlasnikReda);
        return (!redPuta || redPuta === '[]') && !sync.zahtev && !localStorage.getItem(sync.kljucReda()) &&
            !put.slanjeUToku && !put.dogadjajiNaCekanju.length;
    },

    async potvrdiRedove(veza, id) {
        const sync = SinhronizacijaManager;
        const put = KvartalniNivoManager;
        const rok = Date.now() + 30000, sesija = veza.id;
        let nagrada = false;
        while (veza === Game.socket && veza.connected && veza.id === sesija && sync.spreman && sync.playerId === id
            && put.vlasnikReda === id && Date.now() < rok) {
            nagrada = !this.proveriPrenos(id);
            if (nagrada) {
                if (typeof TokeniManager !== 'undefined') TokeniManager.oporaviNagrade();
                await new Promise(resolve => setTimeout(resolve, 500));
                continue;
            }
            sync.sinhronizujOdmah();
            put.posaljiDogadjajeNaCekanju();
            if (this.redoviPrazni() && this.proveriPrenos(id)) return;
            await new Promise(resolve => setTimeout(resolve, 250));
        }
        if (!veza.connected || veza.id !== sesija) throw new Error(this.poruka('NEMA_KONEKCIJE'));
        if (nagrada) throw new Error('Nagrada još nije potvrđena. Sačekaj potvrdu na profilu gosta pa pokušaj ponovo.');
        throw new Error('Sačekaj da se napredak i Put sačuvaju pa pokušaj ponovo. Gost je ostao odvojen.');
    },

    async poveziUzIzbor(identitet, promeniVezu) {
        const veza = Game.socket;
        const sesija = veza.id;
        const pokusaj = this.aktivanPokusaj;
        const gost = PodesavanjaManager.postavke.playerId;
        const ponuda = await this.zahtevZaVezu(veza, 'pripremiGooglePovezivanje', identitet);
        if (Game.socket !== veza) return;
        const id = ponuda.id;
        const odluka = (izbor, potvrda) => {
            if (veza.id !== sesija) throw new Error(this.poruka('NEMA_KONEKCIJE'));
            return this.zahtevZaVezu(veza, 'poveziGoogleNalog', { id, izbor, potvrda });
        };
        try {
            let izbor = ponuda.cilj
                ? await this.prikaziIzbor('Google profil već postoji',
                    ['Profil gosta „', ponuda.gost, '“ može ostati zaseban. Za spajanje sa profilom „', ponuda.cilj, '“ tražićemo još jednu potvrdu.'],
                    { odvojeno: 'Nastavi sa Google profilom', spoji: 'Spoji profile' })
                : await this.prikaziIzbor('Poveži Google nalog',
                    ['Gost „', ponuda.gost, '“ zadržava ime, avatar i napredak. Ubuduće se na taj profil prijavljuješ preko Google naloga.'],
                    { povezi: 'Poveži' });
            let potvrda;
            if (izbor === 'spoji') {
                this.prikaziIzbor('Provera napretka', 'Sačekaj pregled servera.');
                await this.potvrdiRedove(veza, gost);
                const o = await odluka('spoji');
                potvrda = o.potvrda;
                const r = o.pregled;
                if (!potvrda || !r || ![r.dukati,r.tokeni,r.teme,r.preuzeto,r.prijatelji].every(Number.isSafeInteger))
                    throw new Error('Pregled spajanja nije dostupan. Gost ostaje zaseban.');
                izbor = await this.prikaziIzbor('Trajno spajanje',
                    ['Gost „', ponuda.gost, '“ više neće biti zaseban. Ostaju ime, avatar i današnji tokeni profila „', ponuda.cilj,
                        '“. Dukati (veći saldo) ' + r.dukati + ' · Tokeni ' + r.tokeni + ' · Kupljene teme ' + r.teme +
                        ' · Preuzete nagrade za trofeje ' + r.preuzeto + ' · Prijatelji ' + r.prijatelji + '. Spajanje se ne može poništiti.'],
                    { potvrdi: 'Potvrdi trajno spajanje' });
            }
            if (izbor === 'odustani') {
                if (veza === Game.socket && veza.connected && veza.id === sesija)
                    veza.emit('poveziGoogleNalog', { id, izbor });
                return null;
            }
            this.prikaziIzbor('Čuvanje napretka', 'Sačekaj potvrdu servera.');
            if (izbor !== 'odvojeno') await this.potvrdiRedove(veza, gost);
            if (Game.socket !== veza || PodesavanjaManager.postavke.playerId !== gost) return;
            if (!veza.connected || veza.id !== sesija) throw new Error(this.poruka('NEMA_KONEKCIJE'));
            if (PodesavanjaManager.zapamtiGosta() === false) throw new Error('Pristup profilu gosta nije sačuvan. Pokušaj ponovo.');
            try { SinhronizacijaManager.evidentiraj(); }
            catch { throw new Error('Napredak nije sačuvan. Proveri prostor na uređaju pa pokušaj ponovo.'); }
            if (izbor !== 'odvojeno') {
                if (!this.proveriPrenos(gost) || !this.redoviPrazni()) throw new Error(this.poruka('ISHOD_CEKA'));
                this.zapisiOdluku(id, izbor);
            }
            SinhronizacijaManager.zaustaviZaPromenuProfila();
            let tekuca = veza;
            try {
                const rezultat = await odluka(izbor, potvrda);
                if (Game.socket !== veza) return;
                Game.zavrsiSesiju();
                Game.poveziSeNaServer();
                const nova = Game.socket;
                tekuca = nova;
                promeniVezu(nova);
                // ID nove sesije postoji tek po povezivanju.
                await this.sacekajVezu(nova);
                if (Game.socket !== nova || pokusaj !== this.aktivanPokusaj) return;
                promeniVezu(nova);
                const novaSesija = nova.id;
                const odgovor = await new Promise((resolve, reject) => {
                    nova.timeout(15000, true).emit('preuzmiGoogleProfil', { pristup: rezultat.pristup }, (greska, o) => {
                        if (greska || !o?.uspeh || !nova.connected || nova.id !== novaSesija) reject(new Error('Ponovo se prijavi preko Google naloga.'));
                        else resolve(o);
                    });
                });
                if (Game.socket !== nova) return;
                if (izbor !== 'odvojeno') {
                    PodesavanjaManager.zaboraviGosta(gost);
                    this.obrisiOdluku(id);
                }
                return odgovor;
            } catch (error) {
                if (Game.socket !== tekuca || pokusaj !== this.aktivanPokusaj) return;
                if (error.odbijeno) this.obrisiOdluku(id);
                // Posle izgubljene potvrde ne dozvoli nastavak na možda arhiviranom gostu.
                Game.prekiniNeuspeluPrijavu();
                promeniVezu(Game.socket);
                UIManager.prikaziEkran('splash-screen', true);
                throw error;
            }
        } finally {
            if (pokusaj === this.aktivanPokusaj) document.getElementById('google-povezivanje')?.close();
        }
    },

    posaljiPrijavuServeru: function(identitet) {
        return new Promise((resolve, reject) => {
            if (!Game.socket || !Game.socket.connected) {
                reject(new Error("Za Google prijavu potrebna je internet veza."));
                return;
            }

            const veza = Game.socket, id = veza.id;
            veza.timeout(15000, true).emit(
                "prijavaGoogleNaloga",
                {
                    ...identitet, odluka:this.procitajOdluku()?.id
                },
                (greska, odgovor) => {
                    if (greska || Game.socket !== veza || !veza.connected || veza.id !== id) {
                        reject(new Error("Server se nije javio. Pokušaj ponovo."));
                        return;
                    }
                    resolve(odgovor || { uspeh: false, poruka: "Google profil nije pronađen." });
                }
            );
        });
    },

    primeniProfil(odgovor) {
        const profil = odgovor?.profil;
        if (!profil?.playerId || !profil.googlePovezan) throw new Error('Google profil nije potvrđen.');
        const obradjen = Game.obradjenGoogle;
        const vecPrimenjen = obradjen?.veza === Game.socket && obradjen?.id === profil.playerId
            && (obradjen.revizija === profil.sinhronizacija?.revizija || obradjen.revizija > profil.sinhronizacija?.revizija);
        if (!vecPrimenjen && Game.socket?.primeniPodatkeProfila) {
            Game.socket.primeniPodatkeProfila(profil);
        } else if (!vecPrimenjen) {
            const prethodniPlayerId = PodesavanjaManager.postavke.playerId;
            if (PodesavanjaManager.primeniServerProfil(profil) === false) throw Error('Lokalno čuvanje nije potvrđeno.');
            SinhronizacijaManager.obradiProfil(profil, { prethodniPlayerId });
            Game.obradjenGoogle = { veza:Game.socket, id:profil.playerId, revizija:profil.sinhronizacija?.revizija };
        }
        Game.profilPrijavljen = true;
    },

    skladisteSesije() {
        const cap = globalThis.window?.Capacitor;
        const plugin = cap?.Plugins?.GoogleAuth;
        return cap?.getPlatform?.() === 'android' && plugin?.readSession &&
            plugin.writeSession && plugin.clearSession ? plugin : null;
    },

    zahtevSesije(veza, ime, podaci) {
        const id = veza.id;
        return new Promise((resolve,reject) => {
            if (!veza.connected || Game.socket !== veza) return reject(new Error());
            veza.timeout(10000,true).emit(ime,podaci,(greska,odgovor) => {
                if (greska || !veza.connected || veza !== Game.socket || id !== veza.id ||
                    (!odgovor?.uspeh && odgovor?.kod !== 'PONOVNA_PRIJAVA')) return reject(new Error());
                resolve(odgovor);
            });
        });
    },

    // Neuspešan upis ne poništava upravo potvrđenu interaktivnu prijavu.
    async zapamtiSesiju(veza, profil, pokusaj) {
        const plugin = this.skladisteSesije();
        if (!plugin || !profil?.googlePovezan || profil.potrebniUslovi) return;
        const id = veza.id;
        const aktivan = () => pokusaj === this.aktivanPokusaj && !PodesavanjaManager.odjavaUToku &&
            Game.socket === veza && veza.connected && veza.id === id &&
            PodesavanjaManager.postavke.playerId === profil.playerId;
        try {
            const {installation,token} = await plugin.readSession();
            if (!aktivan()) return;
            const r = await this.zahtevSesije(veza,'zapamtiGoogleSesiju',{installation,playerId:profil.playerId});
            if (!r.uspeh || !aktivan()) return;
            await plugin.writeSession({token:r.token,previous:token});
            this.faza(pokusaj,'sesija-sacuvana');
        } catch {
            this.faza(pokusaj,'sesija-nije-sacuvana');
        }
    },

    prekiniCekanjeObnove() {
        this.krajCekanjaObnove?.();
        this.trakaObnove?.remove();
        this.trakaObnove = null;
    },

    // Ne prepisuj poruke o meču ili druge otvorene dijaloge.
    prikaziObnovu(ponovi) {
        this.trakaObnove?.remove();
        if (!document.body || Game.onlineMec || Game.prekidMeca) return;
        const el = document.createElement(ponovi ? 'button' : 'div');
        if (ponovi) {
            el.type = 'button';
            el.onclick = ponovi;
        } else el.setAttribute('role','status');
        el.textContent = ponovi ? 'Obnova prijave nije potvrđena. Pokušaj ponovo.' : 'Obnavljamo prijavu…';
        PodesavanjaManager.primeniPismoNaElement?.(el);
        el.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 8px);left:5%;width:90%;box-sizing:border-box;padding:10px 14px;border-radius:16px;background:#162942;color:white;text-align:center;z-index:999999';
        if (!ponovi) el.style.pointerEvents = 'none';
        // Modalan dijalog onemogućava dodir dugmeta izvan njega.
        const cekanje=document.querySelector?.('dialog[open][data-cet-cekanje]');
        if (cekanje) {
            el.style.cssText='';
            cekanje.appendChild(el);
            cekanje.addEventListener('close',()=>{
                if(this.trakaObnove===el) this.prikaziObnovu(ponovi);
            },{once:true});
        } else document.body.appendChild(el);
        this.trakaObnove = el;
    },

    async proveriObnovu(plugin,veza,playerId,aktivan,pokusaj,poslePrekida) {
        const razmaci = poslePrekida ? [1000,2000,4000] : [];
        // Server šalje profil i dokaz pre potvrde. Ne rotiraj ponovo nakon izgubljene potvrde.
        const potvrdjen = () => veza.id && Game.dokazVeze && Game.obradjenGoogle?.veza === veza &&
            Game.obradjenGoogle.socketId === veza.id && Game.obradjenGoogle.id === playerId;
        for (let i=0; aktivan(); i++) {
            if (potvrdjen()) return {uspeh:true,primenjen:true};
            try {
                // Posle prekida usred rotacije uvek ponovo čitaj dokaz iz Android skladišta.
                const {installation,token} = await plugin.readSession();
                if (!aktivan()) return;
                if (!token || this.procitajOdluku()) return {nedostaje:true};
                if (potvrdjen()) return {uspeh:true,primenjen:true};
                this.faza(pokusaj,'provera-sesije');
                const priprema = await this.zahtevSesije(veza,'pripremiGoogleSesiju',{installation,token,playerId});
                if (!aktivan()) return;
                if (!priprema.uspeh) return {uspeh:false,previous:token};
                await plugin.writeSession({token:priprema.token,previous:token});
                if (!aktivan()) return;
                const odgovor = await this.zahtevSesije(veza,'potvrdiGoogleSesiju',{
                    installation,token:priprema.token,playerId
                });
                return {uspeh:odgovor.uspeh,profil:odgovor.profil,previous:priprema.token};
            } catch (e) {
                if (!aktivan()) return;
                if (potvrdjen()) return {uspeh:true,primenjen:true};
                if (i >= razmaci.length) throw e;
                this.faza(pokusaj,'ponavljanje-obnove');
                await new Promise(resolve=>{
                    const kraj=()=>{
                        clearTimeout(sat);
                        if(this.krajCekanjaObnove===kraj) this.krajCekanjaObnove=null;
                        resolve();
                    };
                    const sat=setTimeout(kraj,razmaci[i]);
                    this.krajCekanjaObnove=kraj;
                });
            }
        }
    },

    async obnoviSesiju(poslePrekida = false) {
        const pm = PodesavanjaManager, veza = Game.socket;
        const playerId = pm.postavke.playerId, id = veza?.id;
        if (!veza?.connected || pm.postavke.profilTip !== 'google' || !playerId ||
            pm.proveraGosta || pm.odjavaUToku || this.povezivanjeUToku || Game.profilPrijavljen) return;
        const plugin = this.skladisteSesije();
        if (!plugin) {
            if (poslePrekida) await pm.zavrsiOdjavu(true);
            return;
        }
        const pokusaj = this.zapocniPokusaj();
        const aktivan = () => pokusaj === this.aktivanPokusaj && !pm.odjavaUToku &&
            Game.socket === veza && veza.connected && veza.id === id &&
            pm.postavke.playerId === playerId && pm.postavke.profilTip === 'google';
        let ishod = 'obnova-prekinuta', nastaviCet = false;
        Game.obnovaGoogleZa = playerId;
        pm.postaviLoginDugmad(true);
        pm.postaviSetupPoruku(poslePrekida ? 'Obnavljamo prijavu…' : 'Proveravamo prijavu…');
        try {
            if (poslePrekida) this.prikaziObnovu();
            const odgovor = await this.proveriObnovu(plugin,veza,playerId,aktivan,pokusaj,poslePrekida);
            if (!aktivan()) return;
            if (odgovor.nedostaje) {
                ishod = 'potrebna-prijava';
                if (poslePrekida) await pm.zavrsiOdjavu(true);
                else pm.postaviSetupPoruku('Prijavi se preko Google naloga.');
                return;
            }
            if (!odgovor.uspeh) {
                ishod = 'sesija-nevazeca';
                // Odbijena sesija ostaje odbijena čak i ako uređaj ne može da ukloni zapis.
                try { await plugin.clearSession({previous:odgovor.previous}); }
                catch { this.faza(pokusaj,'brisanje-sesije-nepotvrdjeno'); }
                if (!aktivan()) return;
                if (poslePrekida) await pm.zavrsiOdjavu(true);
                else pm.postaviSetupPoruku('Prijavi se ponovo preko Google naloga.');
                return;
            }
            if (odgovor.primenjen) Game.profilPrijavljen=true;
            else {
                if (odgovor.profil?.playerId !== playerId || !odgovor.profil.googlePovezan) throw new Error();
                this.primeniProfil(odgovor);
            }
            Game.googlePrekidZa=null;
            ishod = 'sesija-obnovljena';
            pm.postaviSetupPoruku('');
            if (!Game.preuzmiOdlozenMec?.()) {
                if (!poslePrekida || document.getElementById('splash-screen')?.classList.contains('active'))
                    UIManager.prikaziEkran('main-menu');
                nastaviCet=poslePrekida;
            }
        } catch {
            // Prekid mreže nije opoziv. Posle ponovnog povezivanja pokušaj sa sačuvanim dokazom.
            if (aktivan()) {
                ishod='obnova-nepotvrdjena';
                pm.postaviSetupPoruku('Obnova prijave nije potvrđena. Proveri vezu i pokušaj ponovo.', 'error');
            }
        } finally {
            if (this.aktivanPokusaj===pokusaj && Game.obnovaGoogleZa === playerId) Game.obnovaGoogleZa = null;
            if (this.zavrsiPokusaj(pokusaj,ishod) && !pm.odjavaUToku && !pm.proveraGosta) {
                this.prekiniCekanjeObnove();
                pm.postaviLoginDugmad(false);
                if (poslePrekida && ishod==='obnova-nepotvrdjena' && !Game.profilPrijavljen)
                    this.prikaziObnovu(()=>{
                        if (Game.socket===veza && veza.connected && veza.id===id &&
                            pm.postavke.playerId===playerId && !Game.profilPrijavljen)
                            void this.obnoviSesiju(true);
                    });
                if (nastaviCet && typeof CetSobe!=='undefined') CetSobe.obnoviAkoTreba?.();
                if (Game.socket === veza && veza.connected && veza.id !== id && !Game.dokazVeze)
                    Game.prijaviSacuvanProfil();
            }
        }
    },

    async odjaviNativniNalog() {
        const plugin = this.adapter || window.Capacitor?.Plugins?.GoogleAuth;
        this.adapter = this.googleZahtev = null;
        if (typeof GoogleWeb !== 'undefined') {
            GoogleWeb.odjava();
            if (plugin === GoogleWeb) return true;
        }
        if (!plugin?.signOut) return !plugin && window.Capacitor?.getPlatform?.() !== 'android';
        let tajmer;
        try {
            return await Promise.race([
                Promise.resolve(plugin.signOut()).then(r => r !== false),
                new Promise(resolve => { tajmer = setTimeout(() => resolve(false), 5000); })
            ]);
        } catch { return false; }
        finally { clearTimeout(tajmer); }
    },

    // Kratak trag u memoriji. Bez identiteta, potvrda, sadržaja grešaka ili slanja.
    tragPrijave: [],
    faza(pokusaj, oznaka) {
        if (!pokusaj || this.aktivanPokusaj !== pokusaj) return;
        this.tragPrijave.push(oznaka);
        if (this.tragPrijave.length > 32) this.tragPrijave.shift();
    },

    async sacekajVezu(veza) {
        if (veza?.connected) return;
        if (!veza?.on) throw new Error('Za Google prijavu potrebna je internet veza.');
        await new Promise((resolve, reject) => {
            const kraj = () => {
                veza.off('connect', kraj);
                clearTimeout(rok);
                if (veza === Game.socket && veza.connected) resolve();
                else reject(new Error('Veza nije uspostavljena. Proveri internet i pokušaj ponovo.'));
            };
            const rok = setTimeout(kraj, 10000);
            veza.on('connect', kraj);
        });
    },

    zapocniPokusaj() {
        this.povezivanjeUToku = true;
        this.aktivanPokusaj = {};
        this.faza(this.aktivanPokusaj, 'pocetak');
        return this.aktivanPokusaj;
    },

    zavrsiPokusaj(pokusaj, ishod = 'kraj') {
        if (this.aktivanPokusaj !== pokusaj) return false;
        this.faza(pokusaj, ishod);
        this.aktivanPokusaj = this.googleZahtev = null;
        this.povezivanjeUToku = false;
        return true;
    },

    poveziTrenutniProfil: async function() {
        if (!this.googlePrijavaAktivna) {
            this.prikaziGoogleUPripremi();
            return;
        }
        if (this.povezivanjeUToku || PodesavanjaManager.odjavaUToku || PodesavanjaManager.proveraGosta) return;
        let veza = Game.socket;
        if (typeof PodesavanjaManager === "undefined" || !PodesavanjaManager.zahtevajProfil()) return;
        if (PodesavanjaManager.postavke.profilTip === 'google') {
            if (typeof UIManager !== "undefined") {
                UIManager.prikaziObavestenje(
                    "Google nalog je već povezan",
                    "Za promenu naloga prvo izaberi „Odjavi se“, pa se na uvodnom ekranu prijavi preko željenog Google naloga.",
                    null,
                    "U redu"
                );
            }
            return;
        }

        const pokusaj = this.zapocniPokusaj();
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
            this.primeniProfil(odgovor);
            await this.zapamtiSesiju(veza,odgovor.profil,pokusaj);
            if (Game.socket !== veza || this.aktivanPokusaj !== pokusaj) return;
            UIManager.prikaziEkran('main-menu');
        } catch (error) {
            if (Game.socket !== veza || error?.otkazano) return;
            if (typeof UIManager !== "undefined") {
                UIManager.prikaziObavestenje(
                    "Google prijava",
                    error && error.message ? error.message : "Pokušaj ponovo malo kasnije.",
                    null,
                    "U redu"
                );
            } else {
                console.warn("Google prijava nije uspela.");
            }
        } finally {
            if (this.zavrsiPokusaj(pokusaj) && typeof PodesavanjaManager !== "undefined") {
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
        const pokusaj = this.zapocniPokusaj();
        let ishod = 'prekid';
        let sesija = veza?.id;
        let poslatZahtev = false;
        const proveri = () => {
            if (this.aktivanPokusaj !== pokusaj || Game.socket !== veza ||
                !veza?.connected || veza.id !== sesija) throw new Error('Veza je promenjena. Ponovi Google prijavu.');
        };
        const promeniVezu = nova => { veza = nova; sesija = nova?.id; };
        const dugmad = Array.from(document.querySelectorAll('.login-google-action, .login-guest-action'));
        const postaviDugmad = zakljucano => {
            dugmad.forEach(dugme => {
                dugme.disabled = zakljucano;
                dugme.setAttribute('aria-busy', String(zakljucano));
            });
        };
        postaviDugmad(true);

        try {
            PodesavanjaManager.postaviSetupPoruku?.('');
            this.faza(pokusaj, 'veza');
            await this.sacekajVezu(veza);
            sesija = veza.id;
            proveri();
            if (typeof SinhronizacijaManager !== "undefined") {
                SinhronizacijaManager.zaustaviZaPromenuProfila();
            }

            this.faza(pokusaj, 'zahtev-potvrde');
            const nonce = await this.zahtevajGoogleNonce();
            proveri();
            this.faza(pokusaj, 'izbor-naloga');
            const identitet = await this.dohvatiGoogleIdentitet(nonce);
            proveri();
            this.faza(pokusaj, 'identitet-primljen');
            identitet.nonce = nonce;
            if (PodesavanjaManager.zapamtiGosta() === false)
                throw new Error('Pristup profilu gosta nije sačuvan. Proveri prostor na uređaju i pokušaj ponovo.');
            const prethodna = this.procitajOdluku();
            if (PodesavanjaManager.postavke.profilTip === 'google')
                identitet.lokalniId = PodesavanjaManager.postavke.playerId;
            const sacuvan = !prethodna && typeof localStorage !== 'undefined' &&
                (localStorage.getItem('zemljopis_gost_kljuc') || localStorage.getItem('zemljopis_gost_ceka'));
            let gost = false;
            if (sacuvan) {
                this.faza(pokusaj, 'provera-gosta');
                poslatZahtev = true;
                try {
                    gost = await PodesavanjaManager.oporaviGostProfilAkoPostoji();
                } catch (error) {
                    if (Game.socket !== veza || !veza.connected || Game.profilPrijavljen) throw error;
                    // Ne pokušavaj prenos bez potvrđenog vlasnika gosta.
                    let izbor;
                    try {
                        izbor = await this.prikaziIzbor('Gost nije potvrđen',
                            'Pristup gostu ostaje sačuvan. Želiš li da nastaviš samo sa Google nalogom?',
                            {odvojeno:'Nastavi bez spajanja'});
                    } finally { document.getElementById('google-povezivanje')?.close(); }
                    if (izbor !== 'odvojeno' || Game.socket !== veza) throw error;
                }
            }
            proveri();
            this.faza(pokusaj, gost ? 'povezivanje' : 'server');
            poslatZahtev = true;
            let odgovor = gost ? await this.poveziUzIzbor(identitet, promeniVezu)
                : await this.posaljiPrijavuServeru(identitet);
            proveri();
            if (!odgovor) {
                Game.prekiniNeuspeluPrijavu();
                veza = Game.socket;
                return;
            }

            PodesavanjaManager.ocistiPotvrdjenoBrisanje?.(odgovor,identitet.lokalniId);
            if (prethodna && odgovor.kod === 'GOOGLE_PROFIL_NIJE_PRONADJEN')
                throw new Error('Prethodna odluka nije potvrđena. Proveri izabrani Google nalog ili nastavi kao gost.');
            if (
                !odgovor.uspeh
                && odgovor.kod === 'GOOGLE_PROFIL_NIJE_PRONADJEN'
                && !sacuvan
                && typeof PodesavanjaManager !== 'undefined'
                && await PodesavanjaManager.oporaviGostProfilAkoPostoji()
                && Game.socket === veza
            ) {
                gost = true;
                this.faza(pokusaj, 'povezivanje');
                odgovor = await this.poveziUzIzbor({registracija:odgovor.registracija}, promeniVezu);
                proveri();
                if (!odgovor) {
                    Game.prekiniNeuspeluPrijavu();
                    veza = Game.socket;
                    return;
                }
            }
            proveri();
            if (!odgovor.uspeh && odgovor.kod === 'GOOGLE_PROFIL_NIJE_PRONADJEN' && odgovor.registracija) {
                this.faza(pokusaj, 'registracija');
                odgovor = await this.noviProfil(veza, odgovor.registracija);
                proveri();
                if (!odgovor) {
                    Game.prekiniNeuspeluPrijavu();
                    veza = Game.socket;
                    return;
                }
                odgovor.nov = true;
            }
            if (!odgovor.uspeh) throw new Error(this.poruka(odgovor.kod, odgovor.poruka));
            this.faza(pokusaj, 'potvrdjen-profil');
            this.primeniProfil(odgovor);
            await this.zapamtiSesiju(veza,odgovor.profil,pokusaj);
            if (Game.socket !== veza || this.aktivanPokusaj !== pokusaj) return;
            const odluka = this.procitajOdluku();
            let opis = odgovor.nov ? 'Tvoj Google profil je spreman.' : 'Tvoj profil i napredak su učitani.';
            if (odgovor.potvrdjenaOdluka && odluka && prethodna?.id === odluka.id) {
                opis = odluka.izbor === 'potvrdi' ? 'Trajno spajanje je potvrđeno.' : 'Povezivanje profila gosta je potvrđeno.';
                PodesavanjaManager.zaboraviGosta(odluka.playerId);
                this.obrisiOdluku(odluka.id);
            } else if (odluka) {
                opis += ' Prethodno povezivanje nije potvrđeno za ovaj nalog. Proveri izbor naloga.';
            }
            ishod = 'uspeh';
            if (Game.preuzmiOdlozenMec?.()) return;
            if (typeof UIManager !== 'undefined') {
                if (!odgovor.nov && !gost && !odluka && !prethodna && !odgovor.profil?.potrebniUslovi) {
                    UIManager.prikaziEkran('main-menu');
                    return;
                }
                UIManager.prikaziObavestenje(
                    odgovor.nov ? 'Profil je napravljen' : 'Prijava je uspela',
                    opis,
                    () => Game.socket === veza && UIManager.prikaziEkran('main-menu'),
                    'Nastavi'
                );
            }
        } catch (error) {
            if (this.aktivanPokusaj !== pokusaj || PodesavanjaManager.odjavaUToku) return;
            if (Game.socket !== veza || veza?.id !== sesija) {
                ishod = 'promena-veze';
                if (Game.socket === veza && poslatZahtev) Game.prekiniNeuspeluPrijavu();
                if (!Game.profilPrijavljen)
                    PodesavanjaManager.postaviSetupPoruku?.('Veza je promenjena. Ponovi Google prijavu.', 'error');
                return;
            }
            if (error?.otkazano) {
                ishod = 'bez-potvrde';
                PodesavanjaManager.postaviSetupPoruku?.('Google prijava nije završena. Možeš da pokušaš ponovo.');
                return;
            }
            ishod = 'greska';
            if (poslatZahtev) Game.prekiniNeuspeluPrijavu();
            if (typeof UIManager !== 'undefined') {
                UIManager.prikaziObavestenje(
                    'Google prijava',
                    error && error.message ? error.message : 'Pokušaj ponovo malo kasnije.',
                    null,
                    'U redu'
                );
            }
        } finally {
            if (this.zavrsiPokusaj(pokusaj, ishod) && !PodesavanjaManager.proveraGosta && !PodesavanjaManager.odjavaUToku)
                postaviDugmad(false);
        }
    }
};
