'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {BSON}=require('mongoose').mongo;
const {pregled}=require('./integritet-4.cjs');
const {pripremi,proveriRed}=require('./migracija-34.cjs');
const sada=Date.now();
const profil=id=>({_id:new BSON.ObjectId(),playerId:id,profilKljuc:'proba'+id,
    nadimak:'Ime'+id,nadimakNormalizovan:'ime'+id,dukati:23,tokeni:1,
    cloudNapredak:{test:true},cloudRevizija:7,sezonskiCiklus:'k'});
const raw=x=>BSON.serialize(x);
test('Dva istekla zahteva, jedan važeći i jedna promena revizije',()=>{
    const p=profil('a');
    p.zahteviPrijateljstva=['b','c','d'].map((playerId,i)=>({playerId,poslatoAt:new Date(i===2?sada:0)}));
    for (const rev of [undefined,4]) {
        if(rev!==undefined)p.revizijaVeza=rev;
        const {posle:[q]}=pregled([p,...['b','c','d'].map(profil)],[],'k',sada);
        const op=pripremi(p,q,sada);
        assert.equal(op.broj,2);
        assert.equal(q.revizijaVeza,(rev??0)+1);
        assert.equal(op.update.$inc.revizijaVeza,1);
        assert(!('revizijaVeza' in op.update.$set));
        const posle={...q,...op.update.$set};
        proveriRed(raw(p),raw(posle),op);
        for(const greska of [{dukati:22},{tokeni:2},{revizijaVeza:0},{zahteviPrijateljstva:[]},
            {cloudRevizija:8},{verzijaProfila:2},{nadimak:'Drugo'}])
            assert.throws(()=>proveriRed(raw(p),raw({...posle,...greska}),op));
    }
});
test('Ne prepisuje polja i odbija ponavljanje ili spojen profil',()=>{
    const p={...profil('a'),revizijaVeza:8,cloudPotvrde:['potvrda'],revizijaTokena:5};
    const {posle:[q]}=pregled([p],[],'k',sada);
    const op=pripremi(p,q,sada);
    assert.deepEqual(op.update,{$set:{verzijaProfila:1,rezervacijaImena:'imea'}});
    assert.throws(()=>pripremi({...p,...op.update.$set},q,sada));
    assert.throws(()=>pripremi({...p,spojenUPlayerId:'b'},q,sada));
    assert.throws(()=>proveriRed(raw(p),raw(q),null));
});
