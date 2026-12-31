'use strict';
require('./izolacija-55.cjs');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {EventEmitter}=require('node:events');
const sobe=require('../chat-sobe');
const naziv=require('../www/naziv-sobe');
process.env.CHAT_BLOKIRANI_IZRAZI='uzorak';
process.env.CHAT_TEST_UVEK_TRAZI_PRAVILA='false';
const api=require('../server');
const {io,onlineIgraci,server}=api.duelTestApi;
const seme=sobe.seme(mongoose);
for(const [ime,s] of Object.entries(seme)){
    assert.equal(s.options.collection,'chat_'+ime);
    assert.equal(s.options.autoCreate,false);
    assert.equal(s.options.autoIndex,false);
    if(ime==='blokade') assert.ok(s.indexes().some(([k,i])=>i.unique && k.od && k.ka));
    else if(ime==='privatne_odluke') assert.ok(s.indexes().some(([k,i])=>k.isticeAt && i.expireAfterSeconds===0));
    else if(ime==='privatne_prijave'){
        assert.ok(s.indexes().some(([k,i])=>i.unique && k.predmet && k.podnosilac));
        assert.ok(s.indexes().some(([k,i])=>k.isticeAt && i.expireAfterSeconds===0));
    } else assert.ok(s.indexes().filter(([,i])=>i.unique).length>=2);
}
assert.ok(seme.sobe.indexes().some(([k,i])=>k.vlasnik && k.kljuc && i.unique));
assert.ok(seme.pozivnice.indexes().some(([k,i])=>k.primalac && k.mesto && i.unique));
for(const [a,b] of [['  Moja   ekipa ','МОЈА ЕКИПА'],['Кућа','Kuća'],['Ђак','Đak'],['Њива','Njiva'],['Џем','Džem'],['Лаtinica','Latinica']]){
    assert.ok(naziv.proveri(a).naziv);
    assert.equal(naziv.proveri(a).kljuc,naziv.proveri(b).kljuc);
}
for(const [a,b] of [['Đak','Djak'],['Čar','Car'],['Šah','Sah'],['Ћуп','Чуп']])
    assert.notEqual(naziv.proveri(a).kljuc,naziv.proveri(b).kljuc);
for(const n of ['  ','01','12_3','--_','ab','a'.repeat(31),'test.io','x\u200By','a\nb'])assert.ok(naziv.proveri(n).greska);
assert.equal(naziv.proveri('А'.repeat(30)).naziv.length,30);

let stanje={sobe:[],pozivi:[]},red=Promise.resolve(),kvar,sada=Date.now(),broj=0;
const profili={};
for(const id of ['a','b','c','d','e','f','g'])profili[id]={_id:id,playerId:id,privatniCetPravilaAt:new Date(),privatniCetPravilaVerzija:'privatni-1',prijatelji:[]};
for(const p of Object.values(profili))p.prijatelji=Object.keys(profili).filter(id=>id!==p.playerId);
mongoose.model('Igrac').findById=async id=>profili[id];
function transakcija(fn){
    const posao=red.then(async()=>{
        const kopija=structuredClone(stanje);
        const odgovor=await fn({
            profili:ids=>ids.map(id=>profili[id]).filter(p=>p && !p.spojenUPlayerId),
            sobe:id=>kopija.sobe.filter(s=>s.aktivna && s.clanovi.includes(id)),
            ranije:(id,z)=>kopija.sobe.find(s=>s.vlasnik===id && s.zahtevId===z),
            poId:ids=>kopija.sobe.filter(s=>ids.includes(s._id) && s.aktivna),
            resi:(p,stanje,sada)=>Object.assign(p,{stanje,resena:new Date(sada)}),
            clanovi:()=>{},
            isti:(id,z)=>kopija.pozivi.filter(p=>p.vlasnik===id && p.zahtevId===z),
            vezane:id=>kopija.pozivi.filter(p=>p.vlasnik===id || p.primalac===id),
            pozivnice:ids=>kopija.pozivi.filter(p=>ids.includes(p.primalac)&&p.stanje==='ceka'),
            upisi:(s,pp)=>{
                kopija.sobe.push(s);
                if(kvar==='sukob'){kvar=null;throw Object.assign(Error(),{code:11000});}
                if(kvar==='prekid')throw Error();
                for(const p of kopija.pozivi)if(+p.rok<=sada)p.stanje='istekla';
                kopija.pozivi.push(...pp);
                if(kvar==='odjava')a.connected=false;
            }
        });
        stanje=kopija;
        return odgovor;
    });
    red=posao.catch(()=>{});
    return posao;
}
function veza(id,playerId=id){
    const s=Object.assign(new EventEmitter(),{id,data:{},connected:true,use(){}});
    onlineIgraci[id]={id,citaChat:true,playerId,bazaId:playerId};
    for(const init of io.of('/').listeners('connection'))init(s);
    return s;
}
const call=(s,k,d={})=>new Promise(r=>s.emit(k,{protokol:28,...d},r));
const obicna=veza('stara','a');
assert.equal(obicna.listenerCount('chat:napraviSobu'),0);
api.ukljuciCetSobeZaTest(transakcija,()=>sada);
const a=veza('a'),a2=veza('a2','a'),b=veza('b');
const lista=s=>call(s,'chat:mojeSobe',{playerId:onlineIgraci[s.id].playerId});
const kreiraj=(s,naziv,pozvani=['c'],zahtevId='zahtev-22-'+(++broj))=>
    call(s,'chat:napraviSobu',{playerId:onlineIgraci[s.id].playerId,naziv,pozvani,zahtevId});
async function test(){
    assert.equal((await call(a,'traziChatStatus')).status.privatneSobe,true);
    assert.equal((await call(a,'chat:mojeSobe',{playerId:'b'})).kod,'SESIJA');
    for(const p of [[],['a'],['x'],['b','b'],['b','c','d','e','f']])
        assert.equal((await kreiraj(a,'Ekipa',p)).uspeh,false);
    assert.equal((await kreiraj(a,'Узорак')).kod,'NAZIV');
    for(const [polje,vrednost] of [['chatBanovanAt',new Date()],['chatUmutkanDo',new Date(sada+1000)],['privatniCetPravilaAt',null]]){
        const staro=profili.a[polje];profili.a[polje]=vrednost;
        assert.ok(!(await kreiraj(a,'Test')).uspeh);
        assert.equal((await lista(a)).uspeh,polje==='chatUmutkanDo');
        profili.a[polje]=staro;
    }
    profili.c.prijatelji=['b'];
    assert.equal((await kreiraj(a,'Test')).kod,'IZBOR');
    profili.c.prijatelji.push('a');
    profili.c.chatBanovanAt=new Date();
    assert.equal((await kreiraj(a,'Test')).kod,'IZBOR');
    delete profili.c.chatBanovanAt;
    kvar='prekid';assert.equal((await kreiraj(a,'Test')).kod,'PONOVI');
    assert.deepEqual(stanje,{sobe:[],pozivi:[]});
    kvar='odjava';let kasni=false;
    await a.listeners('chat:napraviSobu')[0]({protokol:28,playerId:'a',naziv:'Test',pozvani:['b'],zahtevId:'odjava-22'},()=>kasni=true);
    assert.ok(!kasni && !stanje.sobe.length);a.connected=true;
    kvar='sukob';
    const [prva,druga]=await Promise.all([kreiraj(a,'Ekipa',['c','b'],'isti-zahtev'),kreiraj(a2,'ЕКИПА',['b','c'],'isti-zahtev')]);
    assert.ok(prva.uspeh);assert.deepEqual(prva,druga);
    assert.equal(stanje.sobe.length,1);assert.equal(stanje.pozivi.length,2);
    assert.equal(+stanje.pozivi[0].rok,sada+86400000);
    assert.deepEqual(stanje.sobe[0].clanovi,['a']);
    assert.deepEqual(Object.keys(prva.soba).sort(),['clanova','id','moja','naziv']);
    assert.equal((await lista(b)).sobe.length,0);
    assert.equal((await kreiraj(a2,'Екипа')).kod,'DUPLIKAT');
    assert.equal((await kreiraj(a2,'Druga',['b'],'isti-zahtev')).kod,'ZAHTEV');
    assert.ok((await kreiraj(b,'ekipa')).uspeh);
    const rez=await Promise.all(Array.from({length:12},(_,i)=>kreiraj(i%2?a:a2,'Soba '+i)));
    assert.equal(rez.filter(p=>p.uspeh).length,4);
    assert.equal((await lista(a)).sobe.length,5);
    assert.equal((await lista(a)).moze,false);
    const d=veza('d');
    for(let i=0;i<10;i++)stanje.sobe.push({aktivna:true,_id:'s'+i,clanovi:['a','d'],vlasnik:'g',naziv:'S'+i});
    assert.equal((await kreiraj(d,'Test',['e'])).kod,'LIMIT');
    for(let i=1;i<=19;i++){
        const id='vlasnik-'+i;
        profili[id]={playerId:id,prijatelji:['e']};profili.e.prijatelji.push(id);
        stanje.sobe.push({_id:id,vlasnik:id,clanovi:[id],aktivna:true});
        stanje.pozivi.push({_id:'p'+i,soba:id,vlasnik:id,primalac:'e',stanje:'ceka',rok:new Date(sada+1),mesto:i});
    }
    const ishod=await Promise.all([kreiraj(b,'Broj jedan',['e']),kreiraj(veza('g'),'Broj dva',['e'])]);
    assert.equal(ishod.filter(p=>p.uspeh).length,1);
    sada+=86400001;
    assert.ok((await kreiraj(b,'Nova soba',['e'])).uspeh);
    assert.equal(server.listening,false);
    assert.equal(mongoose.connection.readyState,0);
    console.log('OK 22/70 — izolovane sobe, pravila, privatnost, kvote i ponavljanje.');
}
test().catch(e=>{console.error(e.message.split('\n')[0],e.stack.match(/test-chat-sobe-22.cjs:\d+/)?.[0]);process.exitCode=1});
