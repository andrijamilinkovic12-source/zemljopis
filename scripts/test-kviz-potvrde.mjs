import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

process.env.ZEMLJOPIS_TEST_MODE = 'true';
const { duelTestApi: { io, kvizSobe }, kvizTestApi: kviz, prikazKviza } = (await import('../server.js')).default;
const runde = kviz.pripremiKvizRunde();
const pikado = runde.find(r => r.tip === 'pikado');
const marsej = kviz.KVIZ_RUNDE.find(r => r.tip === 'pikado').pitanja.find(p => p.grad === 'Marsej');
for (const [r, poeni] of [[3,8], [6,6], [10,4], [15,2], [15.00001,0]]) {
    const x = marsej.cilj.x + r * Math.sqrt(0.62);
    assert.equal(kviz.proceniKvizOdgovor('pikado', {
        ...marsej, pragoviPoena: pikado.pitanja[0].pragoviPoena
    }, { x, y: 72.9 }).poeni, poeni);
}

const read = f => readFileSync(new URL('../www/' + f + '.js', import.meta.url), 'utf8');
const status = { append(btn) { this.btn = btn; } };
const document = { addEventListener() {}, getElementById: () => status, createElement: () => ({}) };
const client = vm.runInNewContext(read('zemljopis-kviz').split('KvizManager.init();')[0] + '\nKvizManager', { document });
const s = Object.assign(new EventEmitter(), { id: 'a', data: {} });
for (const connect of io.of('/').listeners('connection')) connect(s);
const soba = kvizSobe.test = {
    id: 'test', igraci: [{id: 'a'}, {id: 'b'}], status: 'u_igri', runde,
    indeksRunde: 0, indeksPitanja: 0, odgovori: {}, krajRundeAt: Date.now() + 45000
};
const pitanje = runde[0].pitanja[0];
const poslate = [];
function pocetak() {
    Object.assign(client, {
        sobaId: soba.id, aktivnaRunda: prikazKviza.napraviJavniPrikazKvizRunde(runde[0], pitanje),
        mecUToku: true, indeksRunde: 0, indeksPitanja: 0, odgovorPoslat: false,
        onemoguciUnosRunde() {}, krajRundeAt: soba.krajRundeAt,
        socket: { timeout: () => ({ emit(event, payload, ack) {
            assert.equal(event, 'kviz:odgovori');
            poslate.push({ payload: structuredClone(payload), ack });
        } }) }
    });
    poslate.length = 0;
}
function primi(payload) {
    let odgovor;
    s.emit('kviz:odgovori', payload, data => odgovor = data);
    return odgovor;
}
pocetak();
const unos = { grupe: [pitanje.prihvaceni.slice(0, 3)] };
client.posaljiOdgovor(unos);
assert.match(status.textContent, /Šaljem/);
const prvi = poslate[0];
assert.equal(primi({ ...prvi.payload, pitanjeId: runde[0].id + ':' + pitanje.id }).uspeh, false);
assert.equal(prvi.payload.pitanjeId, prikazKviza.napraviJavniPrikazKvizRunde(runde[0], pitanje).id);
assert.equal(primi({ ...prvi.payload, pitanjeId: 'drugo' }).uspeh, false);
assert.equal(primi({ ...prvi.payload, indeksPitanja: 1 }).uspeh, false);
assert.equal(primi(prvi.payload).uspeh, true);
const original = soba.odgovori.a;
unos.grupe[0][0] = 'promena';
client.posaljiOdgovor(unos);
assert.equal(poslate.length, 1);
prvi.ack(new Error('timeout'));
assert.deepEqual(poslate[1].payload, prvi.payload);
poslate[1].ack(new Error('timeout'));
assert.match(status.textContent, /nije potvrđen/);
status.btn.onclick();
assert.deepEqual(poslate[2].payload, prvi.payload);
const potvrda = primi(poslate[2].payload);
assert.ok(potvrda.duplikat);
assert.equal(primi({ ...prvi.payload, odgovor: unos }).uspeh, false);
assert.equal(soba.odgovori.a, original);
poslate[2].ack(null, potvrda);
assert.match(status.textContent, /prihvaćen/);

pocetak();
client.posaljiOdgovor(unos);
poslate[0].ack(null, { ...potvrda, indeksRunde: 2 });
assert.doesNotMatch(status.textContent, /prihvaćen/);
client.indeksPitanja++;
status.textContent = 'sledeće';
poslate[1].ack(null, potvrda);
assert.equal(status.textContent, 'sledeće');
pocetak();
client.posaljiOdgovor(unos);
poslate[0].ack(null, { ...potvrda, uspeh: false });
assert.match(status.textContent, /nije primljen/);
status.btn.onclick();
client.krajRundeAt = soba.krajRundeAt = Date.now() - 1;
poslate[1].ack(null, potvrda);
assert.doesNotMatch(status.textContent, /prihvaćen/);
soba.odgovori = {};
assert.equal(primi(prvi.payload).uspeh, false);
delete kvizSobe.test;

const skladiste = new Map();
const ctx = { setTimeout() {}, clearTimeout() {}, document, Game: { socket: { connected: true } }, PodesavanjaManager: { postavke: { playerId: 'A' } }, localStorage: { getItem: k => skladiste.get(k), setItem: (k,v) => skladiste.set(k,v) } };
const tokeni = vm.runInNewContext(read('tokeni') + '\nTokeniManager', ctx);
const dnevni = vm.runInNewContext(read('termini') + '\n' + read('dnevniizazov') + '\nDnevniIzazovManager', ctx);
Object.assign(tokeni, { azurirajPrikaz() {}, zakaziOporavak() {}, reklameDostupne: true });
let zahtev;
Object.assign(dnevni, {
    datumRezimea: 'dan', osveziDnevniRezultatModal() {}, dnevniPodaci: { datumId: 'dan' }, poslednjiRezultat: { osvojenoDukata: 100 },
    postaviDnevniX2Status() {}, pozoviServer: async (ime, podaci) => {
        zahtev = podaci;
        return { uspeh: false };
    }
});
for (const rezultat of [null, undefined, {}, { nagradaDodeljena: false }, { nagradaDodeljena: true },
    { nagradaDodeljena: true, potvrda: { id: 'synthetic', potpis: 'synthetic' } }]) {
    tokeni.adapterReklama = rezultat === null ? null : { privatnostSpremna: () => true, prikaziRewarded: () => rezultat };
    dnevni.duplirajDnevnuNagradu();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(!!zahtev, !!rezultat?.potvrda);
}
assert.equal(zahtev.nagradaDodeljena, true);
console.log('Pikado, prijem odgovora, ponavljanje, kasne potvrde i dnevna reklama OK.');
