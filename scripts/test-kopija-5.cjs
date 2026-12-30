'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {zapakuj, otvori, rotacija} = require('./kopija-5.cjs');
const {poverljivaPutanja} = require('./provera-commita-2.cjs');

test('šifrovana arhiva i novo šifrovanje istog sadržaja', () => {
    const k = randomBytes(32), data = randomBytes(1200);
    const x = zapakuj(data,k);
    assert(!x.includes(data));
    assert(!x.equals(zapakuj(data,k)));
    assert(data.equals(otvori(x,k)));
});
test('odbija neispravan ključ, praznu, oštećenu i nepotpunu kopiju', () => {
    const k = randomBytes(32), a = zapakuj(randomBytes(400),k);
    assert.throws(()=>otvori(a,randomBytes(32)));
    assert.throws(()=>zapakuj(Buffer.alloc(0),k));
    assert.throws(()=>otvori(a.subarray(0,-1),k));
    for(const i of [0,12,25,100]){
        const pokvarena = Buffer.from(a);
        pokvarena[i] ^= 1;
        assert.throws(()=>otvori(pokvarena,k));
    }
});
test('7 dana, 4 nedelje, 3 meseca, bez automatskog brisanja', () => {
    const sada = Date.UTC(2026,5,17), dan = 86400000;
    const a = Array.from({length:130},(_,i)=>({vreme:sada-i*dan,proverena:true}));
    const stari = rotacija(a,sada);
    // Sreda 17. jun, prethodne nedelje završavaju 14. i 7. juna i 31. maja.
    assert.deepEqual(a.map((x,i)=>stari.includes(x)?null:i).filter(i=>i!==null),[0,1,2,3,4,5,6,10,17,48]);
    assert(stari.includes(a[120]));
    a[120].migracija = true;
    a[121].proverena = false;
    a[122].migracija = true;
    a[122].potvrdjena = sada - 29*dan;
    for(const i of [120,121,122]) assert(!rotacija(a,sada).includes(a[i]));
    assert(rotacija(a,sada+dan).includes(a[122]));
    assert.equal(a.length,130);
});
test('Git provera blokira kopije i ključeve',()=>{
    for(const put of ['a.zmbak','b.zmkey','d/test.archive.gz','dump/x','a.bson','f.metadata.json.gz','a.zmbak.partial'])
        assert( poverljivaPutanja(put) );
    assert(!poverljivaPutanja('scripts/kopija-5.cjs'));
});
