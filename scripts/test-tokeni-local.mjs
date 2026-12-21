import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const koren = path.resolve(__dirname, "..");

function napraviLocalStorage() {
    const mapa = new Map();
    return {
        getItem(kljuc) {
            return mapa.has(kljuc) ? mapa.get(kljuc) : null;
        },
        setItem(kljuc, vrednost) {
            mapa.set(kljuc, String(vrednost));
        },
        removeItem(kljuc) {
            mapa.delete(kljuc);
        },
        clear() {
            mapa.clear();
        }
    };
}

function napraviElement(id) {
    return {
        id,
        innerText: "",
        innerHTML: "",
        textContent: "",
        disabled: false,
        style: {},
        classList: {
            add() {},
            remove() {}
        },
        setAttribute() {},
        get offsetWidth() {
            return 1;
        }
    };
}

function napraviDocument() {
    const elementi = new Map();
    return {
        addEventListener() {},
        querySelector() { return null; },
        getElementById(id) {
            if (!elementi.has(id)) elementi.set(id, napraviElement(id));
            return elementi.get(id);
        }
    };
}

const context = {
    console,
    Date,
    Promise,
    localStorage: napraviLocalStorage(),
    document: napraviDocument(),
    requestAnimationFrame(callback) {
        callback();
    },
    setInterval() {
        return 1;
    },
    clearInterval() {},
    setTimeout(callback, ms) {
        context.__zakazanoSlanje = ms;
        return 1;
    },
    clearTimeout() {},
    UIManager: {
        prikaziEkran() {},
        prikaziObavestenje() {}
    },
    __zakazanoSlanje: null
};
context.globalThis = context;

vm.createContext(context);

function ucitajScript(relativnaPutanja, globalnoIme) {
    const fajl = path.join(koren, relativnaPutanja);
    const kod = fs.readFileSync(fajl, "utf8");
    vm.runInContext(`${kod}\nglobalThis.${globalnoIme} = ${globalnoIme};`, context, {
        filename: relativnaPutanja
    });
    return context[globalnoIme];
}

const TokeniManager = ucitajScript("www/tokeni.js", "TokeniManager");
const datumServera = "2026-12-18";

TokeniManager.init();
assert.equal(TokeniManager.tokeni, 3, "Novi igrac treba da ima 3 tokena.");
assert.equal(context.localStorage.getItem("zemljopis_datum_tokena"), null, "Telefon ne resetuje datum pre odgovora servera.");
assert.equal(context.document.getElementById("meni-tokeni").innerText, "3/3");

for (const stanje of [2, 1, 0]) {
    TokeniManager.postaviServerskoStanje(stanje, datumServera);
    assert.equal(TokeniManager.imaTokena(), stanje > 0);
    assert.equal(context.document.getElementById("meni-tokeni").innerText, stanje + "/3");
}
TokeniManager.postaviServerskoStanje(-1, datumServera);
assert.equal(TokeniManager.tokeni, 0);
context.PodesavanjaManager = { postavke: { playerId: 'test-player' } };
TokeniManager.reklameDostupne = TokeniManager.testReklame = true;
let upisi = 0;
context.Game = { socket: {
    connected: true,
    timeout() { return this; },
    emit(dogadjaj, paket, callback) {
        assert.equal(dogadjaj, "preuzmiTokenNagradu");
        upisi++;
        callback(null, { uspeh: true, tokeni: 3, datum: datumServera });
    }
} };

TokeniManager.postaviStanje(2);
let rewardPozvan = false;
TokeniManager.postaviAdapterReklama({
    prikaziRewarded: async () => {
        rewardPozvan = true;
        return { nagradaDodeljena: true, potvrda: { id:'test-token', test:true } };
    }
});
TokeniManager.pogledajReklamu();
await new Promise(resolve => setImmediate(resolve));
assert.equal(rewardPozvan, true, "Rewarded adapter treba da bude pozvan.");
assert.equal(TokeniManager.tokeni, 3, "Uspesan reward treba da doda +1 token do maksimuma.");

TokeniManager.postaviStanje(2);
TokeniManager.postaviAdapterReklama({
    prikaziRewarded: async () => ({ nagradaDodeljena: false })
});
TokeniManager.pogledajReklamu();
await new Promise(resolve => setImmediate(resolve));
assert.equal(TokeniManager.tokeni, 2, "Nedovrsena reward reklama ne sme da doda token.");
assert.equal(upisi, 1);

const SinhronizacijaManager = ucitajScript("www/sinhronizacija.js", "SinhronizacijaManager");
context.__zakazanoSlanje = null;
context.localStorage.clear();
delete context.PodesavanjaManager;
TokeniManager.datum = null;

SinhronizacijaManager.obradiProfil({
    playerId: "test-player",
    sinhronizacija: {
        revizija: 1,
        imaPodatke: true,
        napredak: {
            tokeni: {
                stanje: 0,
                datum: "2026-12-17"
            }
        }
    }
});

assert.equal(TokeniManager.tokeni, 0, "Stari lokalni datum ne sme sam da dodeli tokene.");
assert.equal(context.localStorage.getItem("zemljopis_tokeni_stanje"), "0");
assert.equal(context.__zakazanoSlanje, null);
context.DnevniIzazovManager = { izazovUToku: true, dnevniPodaci: { rokAt: 123 } };
SinhronizacijaManager.primeniNapredak({
    tokeni: { stanje: 3, datum: datumServera },
    dnevniIzazov: { odigrano: false }
});
assert.equal(TokeniManager.tokeni, 3);
assert.equal(context.localStorage.getItem("zemljopis_datum_tokena"), datumServera);
assert.equal(context.DnevniIzazovManager.dnevniPodaci.rokAt, 123);
context.DnevniIzazovManager.izazovUToku = false;
SinhronizacijaManager.primeniNapredak({ dnevniIzazov: { odigrano: true } });
assert.equal(context.DnevniIzazovManager.dnevniPodaci.odigrano, true);

console.log("OK: lokalna logika tokena, reward adapter i cloud dnevni reset rade.");
