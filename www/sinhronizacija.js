// sinhronizacija.js - Rezervna kopija napretka spremna za buduće povezivanje Google naloga

const SinhronizacijaManager = {
    verzijaFormata: 1,
    revizija: 0,
    playerId: null,
    spreman: false,
    obradaUToku: false,
    primenaUToku: false,
    slanjeNakonPrimene: false,
    slanjeUToku: false,
    slanjeNaCekanju: false,
    tajmerSlanja: null,
    profilNaCekanju: null,
    generacijaProfila: 0,
    kljuceviNapretka: [
        "zemljopis_riznica",
        "zemljopis_trofeji",
        "zemljopis_dnevni_izazov",
        "zemljopis_tokeni_stanje",
        "zemljopis_datum_tokena",
        "zemljopis_kvartal",
        "zemljopis_kvartal_cekanje",
        "zemljopis_kvartal_poslato",
        "zemljopis_prijatelji_detalji",
        "zemljopis_zahtevi"
    ],

    procitajJSON: function(kljuc, podrazumevano) {
        const vrednost = localStorage.getItem(kljuc);
        if (vrednost === null) return podrazumevano;

        try {
            return JSON.parse(vrednost);
        } catch (error) {
            console.warn(`Lokalni podatak ${kljuc} nije ispravan.`, error);
            return podrazumevano;
        }
    },

    prikupiLokalniNapredak: function() {
        const postavke = typeof PodesavanjaManager !== "undefined"
            ? PodesavanjaManager.postavke
            : {};

        return {
            verzija: this.verzijaFormata,
            podesavanja: {
                zvuk: postavke.zvuk !== false,
                nivoMuzike: postavke.nivoMuzike,
                nivoEfekata: postavke.nivoEfekata,
                tema: postavke.tema || "tamna",
                pismo: postavke.pismo || "latinica"
            },
            riznica: this.procitajJSON("zemljopis_riznica", null),
            trofeji: this.procitajJSON("zemljopis_trofeji", []),
            dnevniIzazov: this.procitajJSON("zemljopis_dnevni_izazov", null),
            kvartal: this.procitajJSON("zemljopis_kvartal", {
                sezonskiPojmovi: 0,
                svaVremenaPojmovi: 0
            }),
            prijatelji: {
                lista: this.procitajJSON("zemljopis_prijatelji_detalji", []),
                zahtevi: this.procitajJSON("zemljopis_zahtevi", [])
            }
        };
    },

    zaustaviZaPromenuProfila: function() {
        clearTimeout(this.tajmerSlanja);
        this.tajmerSlanja = null;
        this.slanjeNakonPrimene = false;
        this.slanjeUToku = false;
        this.slanjeNaCekanju = false;
        this.spreman = false;
        this.generacijaProfila += 1;
    },

    ocistiLokalniNapredakZaDrugiProfil: function() {
        this.kljuceviNapretka.forEach(kljuc => localStorage.removeItem(kljuc));

        if (typeof PodesavanjaManager !== "undefined") {
            PodesavanjaManager.postavke.zvuk = true;
            PodesavanjaManager.postavke.nivoMuzike = 2;
            PodesavanjaManager.postavke.nivoEfekata = 2;
            PodesavanjaManager.postavke.tema = "drzava";
            PodesavanjaManager.postavke.pismo = "latinica";
            PodesavanjaManager.snimiULokalnuMemoriju();
            PodesavanjaManager.primeniPostavkeGlobalno();
        }
        if (typeof RiznicaManager !== "undefined") {
            RiznicaManager.init();
            RiznicaManager.azurirajPrikazDukata();
        }
        if (typeof TrofejiManager !== "undefined") TrofejiManager.init();
        if (typeof DnevniIzazovManager !== "undefined") DnevniIzazovManager.dnevniPodaci = null;
        if (typeof TokeniManager !== "undefined") {
            TokeniManager.tokeni = 3;
            TokeniManager.azurirajPrikaz();
        }
        if (typeof KvartalniNivoManager !== "undefined") {
            KvartalniNivoManager.statistika = { sezonskiPojmovi: 0, svaVremenaPojmovi: 0 };
            KvartalniNivoManager.pregledArhive = null;
            KvartalniNivoManager.dogadjajiNaCekanju = [];
            KvartalniNivoManager.poslatiDogadjaji = [];
            KvartalniNivoManager.slanjeUToku = false;
            KvartalniNivoManager.pojmoviPreSlanja = null;
            KvartalniNivoManager.azurirajBedzUMeniju();
        }
        if (typeof SobaPrijateljaManager !== "undefined") {
            SobaPrijateljaManager.prijatelji = [];
            SobaPrijateljaManager.zahtevi = [];
        }
    },

    zavrsiObraduProfila: function() {
        this.obradaUToku = false;
        if (!this.profilNaCekanju) return;

        const sledeci = this.profilNaCekanju;
        this.profilNaCekanju = null;
        this.obradiProfil(sledeci.profil, sledeci.opcije);
    },

    obradiProfil: function(profil, opcije = {}) {
        if (!profil || !profil.playerId) return;
        if (this.obradaUToku) {
            this.profilNaCekanju = { profil, opcije };
            return;
        }
        if (this.spreman && this.playerId === profil.playerId && !opcije.prisilno) return;

        const prethodniPlayerId = opcije.prethodniPlayerId || this.playerId;
        const promenjenProfil = Boolean(prethodniPlayerId && prethodniPlayerId !== profil.playerId);
        if (promenjenProfil) {
            // Podaci su odvojeni po playerId-u. Bez ovoga bi prazan, nov Google
            // profil mogao da preuzme trofeje ili kupovine prethodnog korisnika uređaja.
            this.zaustaviZaPromenuProfila();
            this.ocistiLokalniNapredakZaDrugiProfil();
        }

        this.obradaUToku = true;
        this.playerId = profil.playerId;
        this.revizija = profil.sinhronizacija && Number.isInteger(profil.sinhronizacija.revizija)
            ? profil.sinhronizacija.revizija
            : 0;

        if (profil.sinhronizacija && profil.sinhronizacija.imaPodatke) {
            this.primeniNapredak(profil.sinhronizacija.napredak || {});
            this.spreman = true;
            if (this.slanjeNakonPrimene) {
                this.slanjeNakonPrimene = false;
                this.zakaziSlanje();
            }
            this.zavrsiObraduProfila();
            return;
        }

        this.posaljiOdmah(() => {
            this.spreman = true;
            this.zavrsiObraduProfila();
        });
    },

    zakaziSlanje: function() {
        if (this.primenaUToku) {
            this.slanjeNakonPrimene = true;
            return;
        }
        if (!this.spreman) return;
        clearTimeout(this.tajmerSlanja);
        this.tajmerSlanja = setTimeout(() => this.posaljiOdmah(), 700);
    },

    // Koristi se za važne, nepovratne promene kao što je preuzimanje nagrade trofeja.
    // Sačuvaj odmah, ali nikada ne šalji dve iste revizije paralelno.
    sinhronizujOdmah: function() {
        if (this.primenaUToku) {
            this.slanjeNakonPrimene = true;
            return;
        }
        if (!this.spreman) return;
        clearTimeout(this.tajmerSlanja);
        this.tajmerSlanja = null;
        this.posaljiOdmah();
    },

    posaljiOdmah: function(zavrseno) {
        if (
            typeof Game === "undefined"
            || !Game.socket
            || !Game.socket.connected
            || !this.playerId
        ) {
            if (typeof zavrseno === "function") zavrseno(false);
            return;
        }

        if (this.slanjeUToku) {
            this.slanjeNaCekanju = true;
            return;
        }

        const generacija = this.generacijaProfila;
        const playerId = this.playerId;
        this.slanjeUToku = true;
        Game.socket.timeout(12000).emit(
            "sacuvajCloudNapredak",
            {
                revizija: this.revizija,
                napredak: this.prikupiLokalniNapredak()
            },
            (greska, odgovor) => {
                if (generacija !== this.generacijaProfila || playerId !== this.playerId) {
                    if (typeof zavrseno === "function") zavrseno(false);
                    return;
                }

                this.slanjeUToku = false;
                if (greska || !odgovor) {
                    console.warn("Sinhronizacija napretka nije uspela.", greska);
                    if (typeof zavrseno === "function") zavrseno(false);
                } else if (odgovor.kod === "SUKOB_REVIZIJE" && odgovor.sinhronizacija) {
                    this.revizija = odgovor.sinhronizacija.revizija || 0;
                    this.primeniNapredak(odgovor.sinhronizacija.napredak || {});
                    if (typeof zavrseno === "function") zavrseno(false);
                } else {
                    if (odgovor.uspeh && odgovor.sinhronizacija) {
                        this.revizija = odgovor.sinhronizacija.revizija || this.revizija;
                        if (odgovor.playerId) this.playerId = odgovor.playerId;
                    }
                    if (typeof zavrseno === "function") zavrseno(Boolean(odgovor.uspeh));
                }

                if (this.slanjeNaCekanju) {
                    this.slanjeNaCekanju = false;
                    this.posaljiOdmah();
                }
            }
        );
    },

    primeniNapredak: function(napredak) {
        if (!napredak || typeof napredak !== "object") return;
        this.primenaUToku = true;

        const upisiJSON = (kljuc, vrednost) => {
            if (vrednost !== null && typeof vrednost !== "undefined") {
                localStorage.setItem(kljuc, JSON.stringify(vrednost));
            }
        };

        if (napredak.podesavanja && typeof PodesavanjaManager !== "undefined") {
            const dozvoljenaPodesavanja = ["tema", "pismo"];
            if (['zvuk', 'nivoMuzike', 'nivoEfekata'].some(k => Object.hasOwn(napredak.podesavanja, k))) {
                PodesavanjaManager.ucitajNivoeZvuka(napredak.podesavanja);
            }
            dozvoljenaPodesavanja.forEach(polje => {
                if (Object.prototype.hasOwnProperty.call(napredak.podesavanja, polje)) {
                    PodesavanjaManager.postavke[polje] = napredak.podesavanja[polje];
                }
            });
            PodesavanjaManager.snimiULokalnuMemoriju();
            PodesavanjaManager.primeniPostavkeGlobalno();
        }

        upisiJSON("zemljopis_riznica", napredak.riznica);
        if (napredak.riznica && typeof RiznicaManager !== "undefined") {
            RiznicaManager.init();
            RiznicaManager.azurirajPrikazDukata();
        }

        upisiJSON("zemljopis_trofeji", napredak.trofeji);
        if (Array.isArray(napredak.trofeji) && typeof TrofejiManager !== "undefined") {
            TrofejiManager.init();
        }

        // Sažetak iz oblaka ne sadrži rok ni sve podatke aktivne partije.
        const dnevni = typeof DnevniIzazovManager !== "undefined" ? DnevniIzazovManager : null;
        if (!dnevni?.izazovUToku && !dnevni?.zavrsavanjeUToku) {
            upisiJSON("zemljopis_dnevni_izazov", napredak.dnevniIzazov);
            if (napredak.dnevniIzazov && dnevni) dnevni.dnevniPodaci = napredak.dnevniIzazov;
        }

        if (napredak.tokeni) {
            if (napredak.tokeni.datum) {
                localStorage.setItem("zemljopis_datum_tokena", napredak.tokeni.datum);
            }
            if (typeof napredak.tokeni.stanje !== "undefined") {
                localStorage.setItem("zemljopis_tokeni_stanje", String(napredak.tokeni.stanje));
                if (typeof TokeniManager !== "undefined") {
                    TokeniManager.postaviServerskoStanje(
                        napredak.tokeni.stanje,
                        napredak.tokeni.datum
                    );
                }
            }
        }

        upisiJSON("zemljopis_kvartal", napredak.kvartal);
        if (napredak.kvartal && typeof KvartalniNivoManager !== "undefined") {
            KvartalniNivoManager.statistika = napredak.kvartal;
            KvartalniNivoManager.azurirajBedzUMeniju();
        }

        if (napredak.prijatelji) {
            upisiJSON("zemljopis_prijatelji_detalji", napredak.prijatelji.lista || []);
            upisiJSON("zemljopis_zahtevi", napredak.prijatelji.zahtevi || []);
            if (typeof SobaPrijateljaManager !== "undefined") {
                SobaPrijateljaManager.prijatelji = napredak.prijatelji.lista || [];
                SobaPrijateljaManager.zahtevi = napredak.prijatelji.zahtevi || [];
            }
        }

        this.primenaUToku = false;
        if (this.slanjeNakonPrimene && this.spreman) {
            this.slanjeNakonPrimene = false;
            this.zakaziSlanje();
        }
    }
};
