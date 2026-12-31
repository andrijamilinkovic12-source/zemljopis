'use strict';
require('./izolacija-55.cjs');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const mongoose=require('mongoose');
const sift=require('sift').default;
process.env.CHAT_TEST_UVEK_TRAZI_PRAVILA='false';
process.env.CHAT_BLOKIRANI_IZRAZI='uzorak';
const api=require('../server');
const {io,onlineIgraci,server}=api.duelTestApi;
const {seme,skladiste}=require('../chat-sobe');
const modeli=seme(mongoose);
const dan=86400000;
let sada=Date.now(),red=Promise.resolve(),broj=0,prekid=false,baza;
const svi=[...'abcdefg'];
function reset(){
    baza={blokade:[],prijave:[],odluke:[],sobe:[],pozivnice:[],poruke:[],potvrde:[],profili:svi.map(id=>({
        _id:id,playerId:id,nadimak:'Test '+id,avatar:'atlas',privatniCetPravilaAt:new Date(),privatniCetPravilaVerzija:'privatni-1',
        prijatelji:svi.filter(x=>x!==id)
    }))};
}
// Modeli samo u memoriji. Stvarni adapter pokreće upite u simuliranoj transakciji.
function model(k){
    const lista=q=>baza[k].filter(sift(q));
    function upit(q,jedan=false){
        let a=lista(q);
        return {
            select(){return this;},session(){return this;},
            sort(p){const [x,n]=Object.entries(p)[0];a.sort((i,j)=>n*(i[x]-j[x]));return this;},
            limit(n){a=a.slice(0,n);return this;},
            lean(){return structuredClone(jedan?a[0]:a);}
        };
    }
    function promeni(a,u){
        if(u.$set) Object.assign(a,structuredClone(u.$set));
        for(const [k,v] of Object.entries(u.$pull||{})) a[k]=a[k].filter(i=>!v.$in.includes(i));
        for(const [k,v] of Object.entries(u.$addToSet||{})) if(!a[k].includes(v)) a[k].push(v);
        for(const [f,v] of Object.entries(u.$inc||{})) a[f]+=v;
    }
    function dodaj(niz){baza[k].push(...structuredClone(niz));}
    return {
        find:q=>upit(q),findOne:q=>upit(q,true),findById:id=>upit({_id:id},true),
        distinct:(key,q)=>({session:()=>[...new Set(lista(q).map(x=>x[key]))]}),
        updateOne(q,u){const a=lista(q)[0];if(a) promeni(a,u);return {matchedCount:a?1:0};},
        updateMany(q,u){lista(q).forEach(a=>promeni(a,u));},
        deleteMany(q){baza[k]=baza[k].filter(x=>!sift(q)(x));},
        create:dodaj,insertMany:dodaj
    };
}
const veza={transaction(fn){
    const posao=red.then(async()=>{
        const pre=structuredClone(baza);
        try {
            const odgovor=await fn({});
            if(prekid){prekid=false;throw Error('Prekid upisa');}
            return odgovor;
        }catch(e){baza=pre;throw e;}
    });
    red=posao.catch(()=>{});return posao;
}};
const transakcija=skladiste({veza,Igrac:model('profili'),Soba:model('sobe'),Pozivnica:model('pozivnice'),
    Poruka:model('poruke'),Potvrda:model('potvrde'),Blokada:model('blokade'),PrivatnaPrijava:model('prijave'),PrivatnaOdluka:model('odluke')});
const signali=[];
io.to=id=>({emit:(k,p)=>{if(k==='chat:novePoruke') signali.push({id,p});}});
const soketi={};
function pokreni(){
    const servis=api.ukljuciCetSobeZaTest(transakcija,()=>sada);
    for(const id of [...svi,'b2']){
        const s=soketi[id]=Object.assign(new EventEmitter(),{id,data:{},connected:true,use(){}});
        onlineIgraci[id]={id,playerId:id[0],bazaId:id[0],citaChat:true};
        for(const init of io.of('/').listeners('connection')) init(s);
    }
    return servis;
}
const call=(id,k,p)=>new Promise(r=>soketi[id].emit('chat:'+k,{protokol:28,playerId:id[0],...p},r));
const ok=r=>{assert.equal(r?.uspeh,true,r?.kod);return r;};
const istorija=(id,sobaId,p={})=>call(id,'istorija',{sobaId,...p});
const napravi=async(pozvani)=>ok(await call('a','napraviSobu',{naziv:'Soba '+(++broj),pozvani,
    zahtevId:'kreiranje-'+broj})).soba.id;
const udji=async(id,soba)=>ok(await call(id,'odgovori',{akcija:'prihvati',
    pozivId:baza.pozivnice.find(p=>p.stanje==='ceka' && p.soba===soba && p.primalac===id)._id}));
const pristup=async(id,s)=>ok(await istorija(id,s)).clanstvo;
const posalji=(id,sobaId,clanstvo,tekst,zahtevId='poruka-25-'+(++broj))=>
    call(id,'posalji',{sobaId,clanstvo,tekst,zahtevId,ime:'Lažno ime',red:123456});
const upravljaj=(id,sobaId,akcija,oznaka)=>call(id,'upravljaj',{sobaId,akcija,oznaka,
    revizija:baza.sobe.find(s=>s._id===sobaId).revizija,potvrda:true});
const profil=id=>baza.profili.find(p=>p._id===id);
async function test(){
    reset();
    for(const k of ['poruke','potvrde']){
        const s=modeli[k];
        assert.equal(s.options.autoCreate,false);assert.equal(s.options.autoIndex,false);
        assert.ok(s.indexes().some(([f,o])=>f.isticeAt && o.expireAfterSeconds===0));
    }
    let servis=pokreni();
    let s=await napravi(['b','c','d','e']),a=await pristup('a',s);
    assert.equal((await istorija('b',s)).kod,'PRISTUP');
    assert.equal((await posalji('a',s,a,'Sam')).kod,'SAM');
    await udji('b',s);
    const b=await pristup('b',s);
    assert.equal((await posalji('b',s,a,'Drugi profil')).kod,'PRISTUP');
    assert.equal((await posalji('b',s,b,'x'.repeat(181))).kod,'DUZINA');
    assert.equal((await posalji('a',s,a,'https://example.org')).uspeh,false);
    const zahtev='ponavljanje-25';
    const [prva,druga]=await Promise.all(['b','b2'].map(id=>posalji(id,s,b,'Узорак',zahtev)));
    assert.deepEqual(ok(prva),ok(druga));assert.equal(prva.zapis.tekst,'***');
    assert.equal(prva.zapis.ime,'Test b');assert.equal(baza.poruke.length,1);
    assert.deepEqual(signali.map(x=>x.id).sort(),['a','b','b2']);
    assert.ok(signali.every(x=>!x.p.tekst && x.p.clanstvo===(x.id==='a'?a:b)));
    assert.equal((await posalji('b',s,b,'Izmenjen tekst',zahtev)).kod,'ZAHTEV');
    for(const id of ['c','d','e']) await udji(id,s);
    assert.deepEqual(ok(await istorija('c',s)).poruke,[]);
    sada+=2000;
    assert.equal((await posalji('b',s,b,'uzorak')).kod,'CHAT_DUPLIKAT');
    const kljucevi=await Promise.all(svi.slice(0,5).map(i=>pristup(i,s)));
    const pet=await Promise.all(kljucevi.map((k,i)=>posalji(svi[i],s,k,'Ћирилица i latinica '+i)));
    assert.deepEqual(pet.map(p=>ok(p).zapis.red),[2,3,4,5,6]);
    assert.deepEqual(ok(await istorija('c',s)).poruke.map(p=>p.red),[2,3,4,5,6]);
    assert.equal((await istorija('f',s)).kod,'PRISTUP');
    assert.equal((await istorija('a',s,{playerId:'c'})).kod,'SESIJA');
    profil('b').chatUmutkanDo=new Date(sada+10000);
    assert.equal(ok(await istorija('b',s)).mozePisati,false);
    assert.equal((await posalji('b',s,b,'Test')).kod,'UTISAN');
    profil('b').chatUmutkanDo=null;
    const s2=await napravi(['b']);await udji('b',s2);
    const a2=await pristup('a',s2);
    assert.equal((await posalji('a',s2,a2,'Prebrzo')).kod,'CHAT_PREBRZO');
    for(let i=0;i<7;i++){sada+=1200;ok(await posalji('a',s2,a2,'Druga '+i));}
    sada+=1200;
    assert.equal((await posalji('a',s,a,'Deveta')).kod,'CHAT_OGRANICENJE');
    assert.equal(ok(await istorija('a',s)).poruke.length,6);
    ok(await upravljaj('a',s,'ponudi','2'));ok(await upravljaj('b',s,'prihvati'));
    assert.equal(await pristup('b',s),b);
    assert.equal(ok(await istorija('b',s)).poruke.length,6);
    ok(await upravljaj('c',s,'napusti'));
    assert.equal((await istorija('c',s)).kod,'PRISTUP');
    ok(await call('b','pozovi',{sobaId:s,pozvani:['c'],zahtevId:'nova-pozivnica'}));await udji('c',s);
    assert.deepEqual(ok(await istorija('c',s)).poruke,[]);
    assert.equal((await posalji('c',s,kljucevi[2],'Stara sesija')).kod,'PRISTUP');
    ok(await upravljaj('b',s,'ukloni','3'));
    assert.equal((await istorija('d',s)).kod,'PRISTUP');
    await servis.profili(['a'],null,null,true);
    assert.ok(!baza.poruke.some(p=>p.autor==='a'));
    assert.ok(!baza.potvrde.some(p=>p.autor==='a'));
    assert.ok(!ok(await istorija('b',s)).aktivniRedovi.includes(2));
    ok(await upravljaj('b',s,'zatvori'));assert.equal(baza.poruke.length,0);
    reset();
    s=await napravi(['b','c']);await udji('b',s);a=await pristup('a',s);
    prekid=true;
    assert.equal((await posalji('a',s,a,'Prva','prva-proba')).kod,'PONOVI');
    assert.equal(baza.poruke.length+baza.potvrde.length,0);
    const pocetak=sada;
    ok(await posalji('a',s,a,'Prva','prva-proba'));
    for(let i=2;i<=76;i++){
        sada+=8000;
        ok(await posalji('a',s,a,'Poruka '+i));
    }
    assert.equal(baza.poruke.length,75);
    assert.equal((await posalji('a',s,a,'Prva','prva-proba')).kod,'ZAHTEV');
    const clan=await pristup('b',s);
    const novi=ok(await istorija('b',s)),srednji=ok(await istorija('b',s,{clanstvo:clan,pre:52})),
        stari=ok(await istorija('b',s,{clanstvo:clan,pre:27}));
    assert.ok(novi.imaJos && srednji.imaJos && !stari.imaJos);
    assert.deepEqual([...stari.poruke,...srednji.poruke,...novi.poruke].map(p=>p.red),Array.from({length:75},(_,i)=>i+2));
    assert.deepEqual(Object.keys(novi.poruke[0]).sort(),['avatar','id','ime','isticeAt','moja','oznaka','poslatoAt','red','tekst']);
    servis.zaustavi();servis=pokreni();
    assert.equal(ok(await istorija('b2',s,{clanstvo:clan,posle:11})).poruke.length,65);
    sada=pocetak+dan+8000;
    assert.equal(ok(await istorija('b',s)).prviRed,3);
    sada+=dan;
    assert.deepEqual(ok(await istorija('b',s)).poruke,[]);
    ok(await posalji('a',s,a,'Pre ulaska'));
    ok(await call('a','pozovi',{sobaId:s,pozvani:['c'],zahtevId:'poziv-posle-isteka'}));
    await udji('c',s);
    const c=await pristup('c',s);
    ok(await posalji('c',s,c,'x'.repeat(180)));
    await servis.profili(['c','b'],null,{gost:profil('c'),cilj:profil('b')});
    assert.equal((await istorija('b',s,{clanstvo:clan,posle:0})).kod,'PRISTUP');
    assert.equal(ok(await istorija('b',s)).poruke.length,1);
    profil('b').chatBanovanAt=new Date();
    assert.equal((await istorija('b',s)).kod,'PRISTUP');
    assert.equal(server.listening,false);assert.equal(mongoose.connection.readyState,0);
    servis.zaustavi();
    console.log('OK 25/70 — izolovane poruke, 5 članova, filter, pristup, kvote, potvrde, restart, 75/24 h');
}
if(require.main===module) test().catch(e=>{console.error(e);process.exitCode=1;});
else module.exports={reset,pokreni,call,ok,istorija,napravi,udji,pristup,posalji,upravljaj,profil,io,soketi,
    podaci:()=>baza,vreme:()=>sada,pomeri:ms=>{sada+=ms;},prekini:()=>{prekid=true;}};
