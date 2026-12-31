'use strict';
require('./izolacija-55.cjs');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
process.env.CHAT_TEST_UVEK_TRAZI_PRAVILA='false';
const api=require('../server');
const {io,onlineIgraci,server}=api.duelTestApi;
const {stroze}=require('../chat-profili');
const dan=86400000, svi=[...'abcdefghij'],poruke=[];
let sad=Date.now(),red=Promise.resolve(),baza,profili,kvar,broj=0;
function reset(){
    baza={sobe:[],pozivi:[]};
    profili=Object.fromEntries(svi.map(i=>[i,{_id:i,playerId:i,nadimak:'Test '+i,avatar:'atlas',
        privatniCetPravilaAt:new Date(),privatniCetPravilaVerzija:'privatni-1',prijatelji:svi.filter(x=>x!==i)}]));
}
const kopija=structuredClone;
function transakcija(fn){
    const posao=red.then(async()=>{
        const {sobe,pozivi}=kopija(baza);
        const aktivne=()=>sobe.filter(s=>s.aktivna);
        const upisi=(s,id=s.vlasnik)=>{
            const r=aktivne().find(x=>x._id===s._id);
            assert.equal(r.vlasnik,id); assert.equal(r.revizija,s.revizija);
            s.revizija++;Object.assign(r,kopija(s));
        };
        const rez=await fn({
            profili:ids=>kopija(ids.map(i=>profili[i]).filter(Boolean)),
            sobe:id=>kopija(aktivne().filter(s=>s.clanovi.includes(id))),
            dospele:()=>kopija(aktivne()),
            poId:ids=>kopija(aktivne().filter(s=>ids.includes(s._id))),
            ranije:(id,z)=>sobe.find(s=>s.tvorac===id && s.zahtevId===z),
            isti:(id,z)=>pozivi.filter(p=>p.vlasnik===id && p.zahtevId===z),
            vezane:id=>kopija(pozivi.filter(p=>p.vlasnik===id || p.primalac===id)),
            poziv:id=>kopija(pozivi.find(p=>p._id===id)),
            pozivnice:ids=>kopija(pozivi.filter(p=>ids.includes(p.primalac)&&p.stanje==='ceka')),
            resi:(p,stanje,sada)=>{
                const pr=pozivi.find(x=>x._id===p._id);assert.equal(pr.stanje,'ceka');
                Object.assign(pr,{stanje,resena:new Date(sada)});
            },
            clanovi:upisi,izmeni:upisi,
            upisi:(s,pp)=>{sobe.push(s);pozivi.push(...pp);},
            dopuni:(s,pp)=>{upisi(s);pozivi.push(...pp);}
        });
        if(kvar){kvar=false;throw Error('Simulacija prekida');}
        baza={sobe,pozivi};return rez;
    });
    red=posao.catch(()=>{});return posao;
}
io.to=id=>({emit:(k,p)=>poruke.push({id,k,p})});
const servis=api.ukljuciCetSobeZaTest(transakcija,()=>sad);
const veze={};
for(const id of [...svi,'b2']){
    const socket=veze[id]=Object.assign(new EventEmitter(),{id,data:{},connected:true,use(){}});
    onlineIgraci[id]={id,citaChat:true,playerId:id[0],bazaId:id[0]};
    for(const init of io.of('/').listeners('connection')) init(socket);
}
const call=(id,k,p={})=>new Promise(r=>veze[id].emit('chat:'+k,{protokol:28,playerId:id[0],...p},r));
const ok=r=>{assert.equal(r.uspeh,true,r.kod);return r;};
const napravi=async(id,naziv,pozvani=['b','c','d'])=>ok(await call(id,'napraviSobu',{naziv,pozvani,zahtevId:'soba-24-'+(++broj)})).soba.id;
const ulaz=(id,s)=>call(id,'odgovori',{akcija:'prihvati',pozivId:baza.pozivi.find(p=>p.soba===s && p.primalac===id && p.stanje==='ceka')._id});
const detalji=async(id,s)=>ok(await call(id,'detalji',{sobaId:s})).soba;
const rad=(id,s,akcija,p={})=>call(id,'upravljaj',{sobaId:s.id,revizija:s.revizija,potvrda:true,akcija,...p});
async function test(){
    reset();
    let s=await napravi('a','Ekipa');
    ok(await ulaz('b',s));ok(await ulaz('c',s));
    let r=await detalji('a',s);
    assert.deepEqual(Object.keys(r.clanovi[0]).sort(),['avatar','ja','nadimak','oznaka','vlasnik']);
    assert.equal(r.soloRok,null);
    for(const akcija of ['ukloni','zatvori','ponudi','preimenuj'])
        assert.equal((await rad('b',r,akcija,{oznaka:'3',naziv:'Novo'})).uspeh,false);
    assert.equal((await rad('a',r,'napusti')).uspeh,false);
    assert.equal((await rad('a',r,'zatvori',{potvrda:false})).uspeh,false);
    assert.equal((await rad('a',r,'ukloni',{oznaka:'1'})).uspeh,false);
    assert.equal((await call('d','detalji',{sobaId:s})).uspeh,false);
    profili.a.chatUmutkanDo=new Date(sad+dan);
    assert.equal((await rad('a',r,'preimenuj',{naziv:'Nova'})).kod,'UTISAN');
    profili.a.chatUmutkanDo=null;
    await napravi('a','Putnici',['e']);
    assert.equal((await rad('a',r,'preimenuj',{naziv:'Путници'})).kod,'DUPLIKAT');
    ok(await rad('a',r,'preimenuj',{naziv:'Тим'}));
    assert.equal((await rad('a',r,'zatvori')).uspeh,false);
    r=await detalji('a',s);
    await napravi('b','Tim',['e']);
    assert.equal((await rad('a',r,'ponudi',{oznaka:'2'})).kod,'DUPLIKAT');
    ok(await rad('a',r,'ponudi',{oznaka:'3'}));
    const stara=await detalji('c',s);
    assert.equal(stara.prenos.rok,sad+dan);
    assert.equal((await detalji('b',s)).prenos,null);
    assert.equal((await rad('a',stara,'ponudi',{oznaka:'2'})).uspeh,false);
    sad+=dan;
    assert.equal((await rad('c',stara,'prihvati')).uspeh,false);
    for(const [id,akcija] of [['c','odbij'],['a','povuci']]){
        ok(await rad('a',await detalji('a',s),'ponudi',{oznaka:'3'}));
        ok(await rad(id,await detalji(id,s),akcija));
    }
    ok(await rad('a',await detalji('a',s),'ponudi',{oznaka:'3'}));
    profili.c.prijatelji=profili.c.prijatelji.filter(i=>i!=='b');
    assert.equal((await rad('c',await detalji('c',s),'prihvati')).uspeh,false);
    profili.c.prijatelji.push('b');
    ok(await call('a','pozovi',{sobaId:s,pozvani:['f'],zahtevId:'ponovni-24'}));
    const ponuda=await detalji('c',s);
    ok(await rad('c',ponuda,'prihvati'));
    assert.equal((await rad('c',ponuda,'prihvati')).uspeh,false);
    assert.equal(baza.pozivi.find(p=>p.primalac==='f').stanje,'ponistena');
    assert.equal((await detalji('a',s)).moja,false);
    r=await detalji('c',s);
    const par=await Promise.all([rad('c',r,'ukloni',{oznaka:'2'}),rad('b2',r,'napusti')]);
    assert.equal(par.filter(x=>x.uspeh).length,1);
    assert.ok(poruke.some(x=>x.id==='b2' && x.p.poruka));
    assert.equal((await call('b','detalji',{sobaId:s})).uspeh,false);
    assert.ok(profili.b.prijatelji.includes('c'));
    sad+=100;
    ok(await call('c','pozovi',{sobaId:s,pozvani:['b'],zahtevId:'pozovi-opet'}));
    ok(await ulaz('b',s));
    assert.equal(+baza.sobe[0].clanOd.find(c=>c.profil==='b').od,sad);
    r=await detalji('c',s);kvar=true;
    assert.equal((await rad('c',r,'zatvori')).kod,'PONOVI');
    assert.ok(baza.sobe[0].aktivna);
    ok(await rad('c',r,'zatvori'));
    assert.equal(baza.sobe[0].clanskaMesta.length,0);
    reset();
    s=await napravi('a','Rok',['b']);
    ok(await ulaz('b',s));sad+=100;
    ok(await rad('b',await detalji('b',s),'napusti'));
    assert.equal((await detalji('a',s)).soloRok,sad+7*dan);
    assert.equal((await call('a','mojeSobe')).rok,sad+6*dan);
    sad+=6*dan+1;
    ok(await call('a','pozovi',{sobaId:s,pozvani:['b'],zahtevId:'kasni-poziv'}));
    sad+=dan-1;
    const restart=require('../chat-sobe').servis({transakcija,sat:()=>sad});
    await restart.odrzavaj();
    assert.equal(baza.sobe[0].aktivna,false);assert.equal(baza.pozivi.at(-1).stanje,'ponistena');
    reset();
    s=await napravi('a','Kvota',['b','c']);
    ok(await ulaz('b',s));
    for(let i=0;i<5;i++) await napravi('b','Moja '+i,['e']);
    r=await detalji('a',s);
    assert.equal((await rad('a',r,'ponudi',{oznaka:'2'})).kod,'LIMIT');
    const zatvaranje=await Promise.all([rad('a',r,'zatvori'),ulaz('c',s)]);
    assert.equal(zatvaranje.filter(x=>x.uspeh).length,1);
    assert.equal(baza.sobe[0].aktivna,false);
    reset();
    s=await napravi('a','Prenos',['b','c']);
    ok(await ulaz('b',s));ok(await ulaz('c',s));
    ok(await rad('a',await detalji('a',s),'ponudi',{oznaka:'2'}));
    const ranije=await detalji('b',s);
    profili.a.prijatelji=profili.a.prijatelji.filter(i=>i!=='b');
    await servis.razdvoji('a','b');
    assert.equal((await rad('b',ranije,'prihvati')).uspeh,false);
    assert.equal(baza.sobe[0].prenos,null);
    assert.equal(baza.sobe[0].vlasnik,'a');
    const sesija={};
    const br=poruke.length;
    const posle=await servis.profili(['c'],sesija);
    assert.equal(poruke.length,br);
    posle();
    assert.ok(poruke.length>br);
    assert.deepEqual(baza.sobe[0].clanovi,['a']);
    reset();
    for(const id of ['a','b']) for(let i=0;i<5;i++) await napravi(id,'Tim '+i,['c']);
    ok(await ulaz('c',baza.sobe[0]._id));
    const pre=kopija(profili);
    await servis.profili(['a','b'],null,{gost:profili.a,cilj:profili.b});
    assert.deepEqual(pre,profili);
    assert.equal(new Set(baza.sobe.map(x=>x.kljuc)).size,10);
    assert.equal(new Set(baza.sobe.map(x=>x.mesto)).size,10);
    assert.equal((await call('b','mojeSobe')).sobe.length,10);
    assert.equal((await call('b','mojeSobe')).moze,false);
    await servis.profili(['b']);
    assert.equal(baza.sobe.filter(x=>x.aktivna).length,0);
    reset();
    s=await napravi('a','Zajedno');
    ok(await ulaz('b',s));ok(await ulaz('c',s));
    await servis.profili(['a','b'],null,{gost:profili.a,cilj:profili.b});
    assert.deepEqual(baza.sobe[0].clanovi,['b','c']);
    assert.equal(baza.sobe[0].clanskaMesta.length,2);
    profili.a.chatBanovanAt=new Date(sad);profili.a.chatUmutkanDo=new Date(sad+dan);
    stroze(profili.b,profili.a);
    assert.equal(+profili.b.chatUmutkanDo,sad+dan);
    assert.equal((await call('c','mojeSobe')).sobe.length,0);
    assert.equal(baza.sobe[0].aktivna,false);
    assert.equal(server.listening,false);
    assert.equal(require('mongoose').connection.readyState,0);
    console.log('OK 24/70 upravljanje, vlasništvo, privatnost, rokovi, oporavak, sankcije i profili');
}
test().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>servis.zaustavi());
