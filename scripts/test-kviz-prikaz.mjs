import assert from 'node:assert/strict';
process.env.ZEMLJOPIS_TEST_MODE = 'true';
const { prikazKviza, kvizTestApi } = (await import('../server.js')).default;
const igraci = [{ id: 'a', playerId: 'prvi' }, { id: 'b', playerId: 'drugi' }];
const runde = kvizTestApi.pripremiKvizRunde();
assert.equal(runde.length, 7);
for (const runda of runde) {
    for (const pitanje of runda.pitanja) {
        const zadatak = prikazKviza.napraviJavniPrikazKvizRunde(runda, pitanje);
        const resenje = prikazKviza.javnoResenjeKvizRunde(runda, pitanje);
        assert.ok(zadatak.pitanje && Object.keys(resenje).length);
        const tekst = 'NiŠ';
        const pin = { x: 22.3, y: 55.9 };
        const odgovor = {
            tekst, stavke: [tekst, '', ''], koordinate: [pin],
            spojeno: { 0: pitanje.parovi?.[0].desno }, indeks: pitanje.uljezIndeks
        };
        const odgovori = { a: { odgovor, ...kvizTestApi.proceniKvizOdgovor(runda.tip, pitanje, odgovor) } };
        const [prvi, drugi] = prikazKviza.napraviKvizPovratneInformacije({ igraci, odgovori }, runda, pitanje);
        assert.equal(prvi.playerId, 'prvi');
        assert.equal(drugi.playerId, 'drugi');
        assert.ok(drugi.stavke.every(s => s.odgovor === '—' && !s.tacno));
        const unos = prvi.stavke[0];
        if (runda.tip === 'pikado') {
            assert.deepEqual(unos.pin, pin);
            assert.equal(drugi.stavke[0].pin, null);
            assert.ok(resenje.cilj && !zadatak.cilj);
        } else if (runda.tip === 'spojnice') {
            assert.equal(prvi.stavke.length, resenje.parovi.length);
            assert.equal(unos.odgovor, resenje.parovi[0].desno);
        } else if (runda.tip === 'uljez') {
            assert.equal(unos.odgovor, resenje.uljez);
        } else {
            assert.equal(unos.odgovor, tekst);
        }
    }
}
console.log('OK — rešenja, izvorni unosi, neodgovorena pitanja i pinovi u svih sedam rundi.');
