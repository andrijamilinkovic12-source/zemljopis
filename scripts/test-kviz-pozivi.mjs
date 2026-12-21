import assert from 'node:assert/strict';
import napraviPozive from '../kviz-pozivi.js';

function pripremi(trajanje = 30000) {
    const online = {}, sockets = new Map(), mecevi = [];
    const io = { sockets: { sockets }, to: id => ({
        emit: (dogadjaj, podaci) => sockets.get(id).primljeno.push({ dogadjaj, podaci })
    }) };
    const stanje = { prijatelji: true, zauzet: false, tokeni: { a: 2, b: 2 } };
    const pozivi = napraviPozive({
        io, online, trajanje,
        prijatelji: async () => stanje.prijatelji ? [online.b] : [],
        zauzet: p => p.id === 'b' && stanje.zauzet,
        naplatiGrupu: async (par, spremni, start) => {
            const bezTokena = par.find(p => !stanje.tokeni[p.bazaId]);
            if (bezTokena) return { uspeh:false, bezTokena };
            if (!spremni()) throw Error('prekid');
            par.forEach(p => stanje.tokeni[p.bazaId]--);
            start();
            return { uspeh:true };
        },
        pokreni: par => mecevi.push(par.map(p => p.id))
    });
    for (const id of ['a','b','c']) {
        online[id] = { id, playerId: id, bazaId: id, ime: id };
        const soket = { id, connected: true, data: {}, primljeno: [], on(k, fn) { this[k] = fn; } };
        sockets.set(id, soket);
        pozivi.povezi(soket);
    }
    const [a,b,c] = sockets.values();
    const pozovi = (id = 'b') => new Promise(r => a['kviz:pozovi'](id, r));
    const odgovori = (id, prihvati = true, ko = b) => ko['kviz:odgovorPoziv']({ id, prihvati });
    return { a,b,c, stanje, pozivi, pozovi, odgovori, mecevi };
}

for (const slucaj of ['prihvati','odbij','otkazi','prekid','bez tokena','obrisan','istek']) {
    const t = pripremi(slucaj === 'istek' ? 15 : 30000);
    const { id } = await t.pozovi();
    assert.ok(id);
    assert.equal(t.b.primljeno[0].podaci.id, id);
    assert.deepEqual(t.stanje.tokeni, { a: 2, b: 2 });
    await t.odgovori(id, true, t.c);
    await t.odgovori(id, true, t.a);
    assert.equal(t.mecevi.length, 0);
    if (slucaj === 'prihvati') await Promise.all([t.odgovori(id), t.odgovori(id)]);
    if (slucaj === 'odbij') await t.odgovori(id, false);
    if (slucaj === 'otkazi') t.a['kviz:otkaziPoziv'](id);
    if (slucaj === 'prekid') t.b.disconnecting();
    if (slucaj === 'bez tokena') { t.stanje.tokeni.b = 0; await t.odgovori(id); }
    if (slucaj === 'obrisan') { t.stanje.prijatelji = false; await t.odgovori(id); }
    if (slucaj === 'istek') await new Promise(r => setTimeout(r, 40));
    await t.odgovori(id);
    assert.deepEqual(t.mecevi, slucaj === 'prihvati' ? [['a','b']] : []);
    assert.deepEqual(t.stanje.tokeni, slucaj === 'prihvati' ? { a: 1, b: 1 } : { a: 2, b: slucaj === 'bez tokena' ? 0 : 2 });
    assert.ok(!t.pozivi.ima('a') && !t.pozivi.ima('b'));
}
for (const id of ['a', 'b']) {
    const t = pripremi();
    t.stanje.tokeni[id] = 0;
    await t.odgovori((await t.pozovi()).id);
    for (const p of [t.a, t.b]) {
        const { dogadjaj, podaci } = p.primljeno.at(-1);
        assert.equal(dogadjaj, 'kviz:krajPoziva');
        assert.equal(podaci.kod === 'NEMA_TOKENA', p.id === id);
        assert.equal(t.stanje.tokeni[p.id], p.id === id ? 0 : 2);
    }
}
assert.ok(!(await pripremi().pozovi('c')).id);
const t = pripremi();
t.stanje.zauzet = true;
assert.ok(!(await t.pozovi()).id);
console.log('OK — prijateljstvo, zauzetost, prihvatanje, dupli odgovor, odbijanje, otkazivanje, prekid veze, istek i povraćaj tokena.');
