import assert from 'node:assert/strict';
process.env.ZEMLJOPIS_TEST_MODE = 'true';
const { prikazKviza, kvizTestApi, duelTestApi } = (await import('../server.js')).default;
const { io, kvizSobe, ocistiKvizTajmere } = duelTestApi;
const igraci = [{ id: 'a', playerId: 'prvi' }, { id: 'b', playerId: 'drugi' }];
const runde = kvizTestApi.pripremiKvizRunde();
const sada = Date.now;
const to = io.to;
let vreme = 100000;
const dogadjaji = [];
try {
    Date.now = () => vreme;
    io.to = () => ({ emit: (tip, podaci) => dogadjaji.push({ tip, podaci }) });
    for (const [indeksRunde, r] of runde.entries()) {
        const p = r.pitanja[0];
        const tacan = {
            brzopotezne: { grupe: [p.prihvaceni?.slice(0, 3)] },
            spojnice: { spojeno: { 0: p.parovi?.[0].desno } },
            uljez: { indeksi: [p.uljezIndeks] },
            pikado: { koordinate: [p.cilj] }
        }[r.tip] || { tekstovi: [p.resenje || p.prihvaceni[0]] };
        const brzina = ['anagram', 'uljez', 'emoji'].includes(r.tip);
        for (const slucaj of ['brzi', 'isto', 'istek', ...(brzina ? ['greska'] : [])]) {
            const soba = kvizSobe.proba = {
                id: 'proba', status: 'u_igri', igraci, runde, indeksRunde, indeksPitanja: 0,
                rezultati: { prvi: { ukupnoPoena: 0, tacnih: 0 }, drugi: { ukupnoPoena: 0, tacnih: 0 } },
                rezultatAktivneRunde: {}
            };
            prikazKviza.pokreniKvizPitanje(soba);
            dogadjaji.length = 0;
            vreme += 2134;
            const pogresan = r.tip === 'uljez' ? { indeksi: [(p.uljezIndeks + 1) % 4] } : { tekstovi: ['XYZ'] };
            assert.ok(prikazKviza.upisiKvizOdgovor(soba, igraci[0], slucaj === 'greska' ? pogresan : tacan));
            assert.equal(prikazKviza.upisiKvizOdgovor(soba, igraci[0], tacan), false);
            assert.equal(dogadjaji.length, 0);
            if (slucaj === 'istek') {
                vreme = soba.krajRundeAt;
                assert.equal(prikazKviza.upisiKvizOdgovor(soba, igraci[1], tacan), false);
                prikazKviza.zakljuciKvizRundu(soba, 'vreme_isteklo');
            } else {
                if (slucaj !== 'isto') vreme += 1;
                assert.ok(prikazKviza.upisiKvizOdgovor(soba, igraci[1], tacan));
            }
            assert.equal(dogadjaji.length, 1);
            assert.equal(dogadjaji[0].tip, 'kviz:pitanjeZakljuceno');
            const { povratneInformacije: info, rezultati } = dogadjaji[0].podaci;
            assert.deepEqual(info.map(i => i.vremeOdgovoraMs), [2134, slucaj === 'istek' ? null : slucaj === 'isto' ? 2134 : 2135]);
            assert.deepEqual(info.map(i => i.bonusBrzina), !brzina || slucaj === 'isto' ? [0,0] : slucaj === 'greska' ? [0,1] : [1,0]);
            assert.deepEqual(info.map(i => i.poeni), rezultati.map(i => i.ukupnoPoena));
            ocistiKvizTajmere(soba);
        }
    }
} finally {
    if (kvizSobe.proba) ocistiKvizTajmere(kvizSobe.proba);
    delete kvizSobe.proba;
    Date.now = sada;
    io.to = to;
}
console.log('OK — sedam rundi, dupla potvrda, razlika od 1 ms, isti trenutak, greška i istek.');
