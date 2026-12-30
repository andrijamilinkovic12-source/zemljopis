import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import napraviPozive from '../kviz-pozivi.js';

function pripremi(trajanje = 30000, opcije = {}) {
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
        pokreni: par => mecevi.push(par.map(p => p.id)), ...opcije
    });
    for (const id of ['a','b','c']) {
        online[id] = { id, playerId: id, bazaId: id, ime: id };
        const soket = { id, connected: true, data: {}, primljeno: [], on(k, fn) { this[k] = fn; } };
        sockets.set(id, soket);
        pozivi.povezi(soket);
    }
    const [a,b,c] = sockets.values();
    const pozovi = (id = 'b') => new Promise(r => a['kviz:pozovi']({playerId:id,zahtevId:'zahtev-1'}, r));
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
    if (slucaj === 'bez tokena') t.a['kviz:otkaziPoziv'](id);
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
        assert.equal(dogadjaj, 'kviz:dopunaPoziva');
        assert.equal(podaci.moja, p.id === id);
        assert.equal(t.stanje.tokeni[p.id], p.id === id ? 0 : 2);
    }
    const v = t.b.primljeno.at(-1).podaci;
    t.stanje.tokeni[id] = 1;
    await t[id]['kviz:nastaviDopunu'](v.id);
    assert.equal(t.mecevi.length, 1);
    assert.equal(t.stanje.tokeni[id], 0);
}
assert.ok(!(await pripremi().pozovi('c')).id);
const t = pripremi();
t.stanje.zauzet = true;
assert.ok(!(await t.pozovi()).id);
// Isti zahtev može se otkazati i pre potvrde i kada potvrda nije stigla.
for (const pre of [true,false]) {
    const x = pripremi();
    const odgovor = x.pozovi();
    if (!pre) await odgovor;
    let potvrda;
    x.a['kviz:otkaziPoziv']('zahtev-1', p => potvrda = p);
    await odgovor;
    assert.equal(potvrda.id, 'zahtev-1');
    assert.ok(!x.pozivi.ima('a') && !x.pozivi.ima('b'));
    if (pre) assert.equal(x.b.primljeno.length,0);
}
for (const faza of ['odgovor','dopuna','naplata','profil']) {
    let sat = 100;
    const x = pripremi(30000, { sada: () => sat });
    const v = await x.pozovi();
    if (faza === 'odgovor') sat = v.rok;
    if (faza === 'profil') x.pozivi.prekini(x.a);
    if (['dopuna','naplata'].includes(faza)) x.stanje.tokeni.b = 0;
    await x.odgovori(v.id);
    if (faza === 'dopuna' || faza === 'naplata') {
        const rok = x.b.primljeno.at(-1).podaci.rok;
        assert.equal(rok,30100);
        sat += 1000;
        await x.b['kviz:nastaviDopunu'](v.id);
        assert.equal(x.b.primljeno.at(-1).podaci.rok,rok);
        x.stanje.tokeni.b = 2;
        if (faza === 'dopuna') sat = rok;
        const nastavak = x.b['kviz:nastaviDopunu'](v.id);
        sat = rok;
        await nastavak;
    }
    assert.equal(x.mecevi.length,0);
    assert.ok(!x.pozivi.ima('b'));
    assert.deepEqual(x.stanje.tokeni, {a:2,b:2});
}
for (const razlog of ['otkazi','profil','istek']) {
    const pauza = Promise.withResolvers(), stigao = Promise.withResolvers();
    let sat = 0, prvi = true, moguc;
    const x = pripremi(30000, { sada: () => sat, naplatiGrupu: async (par, spremni, start) => {
        if (razlog === 'istek' && prvi) { prvi = false; return {uspeh:false,bezTokena:par[1]}; }
        stigao.resolve();
        await pauza.promise;
        moguc = spremni();
        if (spremni()) start();
        throw Error('otkazano');
    }});
    const v = await x.pozovi();
    let zahtev = x.odgovori(v.id);
    if (razlog === 'istek') { await zahtev; zahtev = x.b['kviz:nastaviDopunu'](v.id); }
    await stigao.promise;
    if (razlog === 'istek') sat = 30000;
    else if (razlog === 'profil') x.pozivi.prekini(x.a);
    else x.b['kviz:otkaziPoziv'](v.id);
    pauza.resolve();
    await zahtev;
    assert.equal(moguc,false);
    assert.equal(x.mecevi.length,0);
    assert.ok(!x.pozivi.ima('a'));
}
// Izolovan prikaz. Nazad, odbrojavanje, slanje bez potvrde i zakašnjeli odgovor.
{
    let sat = 0, tik, modal, klasicni = 0;
    const elementi = {}, poslato = [];
    const el = id => elementi[id] ??= { id, addEventListener(k, fn){this[k]=fn;},
        close(){this.open=false;}, showModal(){this.open=true;}, dispatchEvent(e){this.cancel(e);return !e.defaultPrevented;},
        click(){this.onclick();}, replaceChildren(){} };
    const d = el('kviz-poziv');
    d.localName='dialog';
    d.isConnected=true;
    const promene=[];
    d.showModal=()=>{d.open=true;promene.push({target:d});};
    d.close=()=>{d.open=false;promene.push({target:d});};
    class MutationObserver {
        observe(){}
        takeRecords(){return promene.splice(0);}
    }
    const ctx = vm.createContext({window:{}, Event, MutationObserver, crypto, clearTimeout(){},setTimeout(fn){tik=fn;},
        document:{addEventListener(){},getElementById:el,createElement:()=>({setAttribute(){}}),
            querySelectorAll:q=>q==='.modal-overlay.active' && modal?[modal]:[],
            querySelector:q=>q==='.screen.active'?{id:'main-menu'}:q==='dialog[open]' && d.open?d:null},
        PodesavanjaManager:{formatirajTekst:x=>x}, KvizManager:{izvorAvatara:()=>''},
        TokeniManager:{imaTokena:()=>true},Game:{serverSada:()=>sat,odbijPozivUSobu(){klasicni++;}}});
    const n = ime => readFileSync(new URL('../www/'+ime+'.js',import.meta.url),'utf8');
    const k = vm.runInContext(n('termini')+'\n'+n('kviz-pozivi')+'\n'+n('navigacija')+'\nKvizPoziv',ctx);
    const s = {connected:true,on(k,f){this[k]=f;},emit(...a){poslato.push(a);},timeout(){return this;}};
    k.povezi(s);
    k.posalji({playerId:'b'});
    assert.equal(el('kviz-poziv-opis').textContent,'Duel sa prijateljem · 7 rundi');
    const [,z,odgovor] = poslato.at(-1);
    s['kviz:poziv']({id:'drugi',rok:30000});
    odgovor(null,{poruka:'Slanje je prekinuto.'});
    assert.equal(el('kviz-poziv-naslov').textContent,'Poziv na duel');
    assert.equal(el('kviz-poziv-rok').textContent,'30 s');
    sat = 2100; tik();
    assert.equal(el('kviz-poziv-rok').textContent,'28 s');
    ctx.window.zemljopisNazad();
    assert.equal(poslato.at(-1)[1].prihvati,false);
    assert.equal(poslato.at(-1)[1].id,'drugi');
    modal = el('game-invite-modal');
    ctx.window.zemljopisNazad();
    assert.equal(klasicni,1);
    k.posalji({playerId:'b'});
    const [,novi,cb] = poslato.at(-1);
    assert.notEqual(z.zahtevId,novi.zahtevId);
    cb(Error('timeout'));
    assert.equal(poslato.at(-1)[1],novi.zahtevId);
}
console.log('OK — prijateljstvo, zauzetost, prihvatanje, dupli odgovor, odbijanje, otkazivanje, prekid veze, istek i povraćaj tokena.');
