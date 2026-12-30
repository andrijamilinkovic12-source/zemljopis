import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import dotenv from 'dotenv';
import T from '../www/termini.js';
import P from '../www/pismo.js';

dotenv.config = () => ({});
Object.assign(process.env, { NODE_ENV:'test', ZEMLJOPIS_TEST_MODE:'true', MONGO_URI:'mongodb://127.0.0.1:1/synthetic' });
const { kvizTestApi:k, dnevniTestApi:d } = (await import('../server.js')).default;
const read = f => readFileSync(new URL('../www/' + f, import.meta.url), 'utf8');
const ctx = { window:{}, document:{addEventListener(){}}, Termini:T, SrpskoPismo:P,
    TokeniManager:{testKviz:false}, UIManager:{prikaziObavestenje(...args){ctx.modal=args;}} };
const pm = runInNewContext(read('podesavanja.js') + '\nPodesavanjaManager',ctx);

// Proveri tekstualne čvorove i zaštićene primere bez pokretanja aplikacije.
function prikaz(html) {
    return html.split(/(<span data-zadrzi-izvorno-pismo="true">[^<]*<\/span>)/g).map((deo,i) => {
        const cvor = {nodeType:3, nodeValue:deo.replace(/<[^>]*>/g,' '),
            parentElement:{closest:s => i % 2 && s.includes('data-zadrzi-izvorno-pismo')}};
        pm.primeniPismoNaElement(cvor);
        return cvor.nodeValue;
    }).join('').replace(/\s+/g,' ').trim();
}
for (const pismo of ['latinica','cirilica']) {
    pm.postavke.pismo=pismo;
    const tekst = s => pismo === 'cirilica' ? P.prikaz(s) : s;
    pm.prikaziObavestenja();
    const [naslov,novosti,,zatvori] = ctx.modal;
    assert.equal(prikaz(naslov),tekst('Novosti'));
    assert.equal(prikaz(zatvori),tekst('Zatvori'));
    assert.doesNotMatch(novosti,/Verzija|Uskoro|Lansirana|soft matte|Šta sledi|Proširenje baze/i);
    for (const s of ['Zemljopis kviz','Dnevni izazov','Globalni čet','Put oko sveta','latinice i ćirilice'])
        assert.ok(prikaz(novosti).includes(tekst(s)),s);
    for (const trening of [false,true]) {
        ctx.TokeniManager.testKviz=trening;
        pm.prikaziPravila();
        const [ime,html,,dugme] = ctx.modal;
        const pravila = prikaz(html);
        assert.equal(prikaz(ime),tekst('Pravila igre'));
        assert.equal(prikaz(dugme),tekst('Razumem'));
        assert.equal(pravila.includes(tekst('Atlas Botom')),trening);
        assert.equal(html.match(/<b style="color:#38ef7d;">\d\./g).length,8);
        assert.ok(pravila.includes('Lj, Nj, Dž (Љ, Њ, Џ)'));
        for (const s of ['DJ','DZ','Đ','DŽ',...Object.values(T.kategorija),'najviše 120 sekundi',
            '15 poena','10 poena','5 poena','Savršena runda (7/7)','28 zadataka','Pozovi prijatelja',
            'Pozovi prijatelje','20 sekundi za povratak','78 sekundi','35 dukata','55 dukata',
            '300 pre bonusa','5 tokena','100 dukata dnevno','×2 ili ×3','12.000 koraka']) {
            assert.ok(pravila.includes(s.toUpperCase()===s ? s : tekst(s)),s);
        }
        for (const r of k.KVIZ_RUNDE) {
            const vremena = new Set(r.pitanja.map(p => p.trajanjeMs / 1000));
            assert.equal(vremena.size,1,r.tip);
            const red = r.naziv + ' (' + r.brojPitanja + ' × ' + [...vremena][0] + ' s)';
            assert.ok(pravila.includes(tekst(red)), red);
        }
        for (const dan of [14,21]) {
            assert.ok(pravila.includes(tekst(dan+'. dan '+(dan===14?'donosi ':'')+d.bonusZaDnevniNiz(dan)+' dukata')));
        }
    }
}
assert.equal(k.KVIZ_RUNDE.reduce((n,r)=>n+r.brojPitanja,0),28);
assert.deepEqual([...k.KVIZ_TIPOVI_SA_BONUSOM_BRZINE].sort(),['anagram','emoji','uljez']);
console.log('36 OK — Novosti, pravila, oba pisma, trening, broj i trajanje zadataka, bonusi.');
