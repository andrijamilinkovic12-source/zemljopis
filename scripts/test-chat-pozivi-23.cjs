'use strict';
require('./izolacija-55.cjs');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {EventEmitter}=require('node:events');
process.env.CHAT_TEST_UVEK_TRAZI_PRAVILA='false';
const api=require('../server');
const {io,onlineIgraci,server}=api.duelTestApi;
const {sobe}=require('../chat-sobe').seme(mongoose);
assert.ok(sobe.indexes().some(([k,v])=>k.clanskaMesta && v.unique));
const profili={},poruke=[];
const svi='abcdefghijk'.split('');
for(const id of svi) profili[id]={_id:id,playerId:id,nadimak:'Test '+id,privatniCetPravilaAt:new Date(),privatniCetPravilaVerzija:'privatni-1',
    prijatelji:svi.filter(p=>p!==id)};
let stanje={sobe:[],pozivi:[]},red=Promise.resolve(),sad=Date.now(),kvar=false,kodUpisa=null;
function transakcija(fn){
    const posao=red.then(async()=>{
        if(kvar){kvar=false;throw Error('prekid');}
        const {sobe,pozivi}=structuredClone(stanje);
        const rezultat=await fn({
            profili:ids=>structuredClone(ids.map(id=>profili[id]).filter(Boolean)),
            sobe:id=>sobe.filter(s=>s.aktivna && s.clanovi.includes(id)),
            poId:ids=>sobe.filter(s=>s.aktivna && ids.includes(s._id)),
            ranije:(id,z)=>sobe.find(s=>s.vlasnik===id && s.zahtevId===z),
            isti:(id,z)=>pozivi.filter(p=>p.vlasnik===id && p.zahtevId===z),
            vezane:id=>pozivi.filter(p=>p.vlasnik===id || p.primalac===id),
            poziv:id=>pozivi.find(p=>p._id===id),
            pozivnice:ids=>pozivi.filter(p=>ids.includes(p.primalac)&&p.stanje==='ceka'),
            resi:(p,stanje,sada)=>{assert.equal(p.stanje,'ceka');Object.assign(p,{stanje,resena:new Date(sada)});},
            clanovi:()=>kodUpisa?.(),
            upisi:(s,pp)=>{sobe.push(s);pozivi.push(...pp);},
            dopuni:(s,pp)=>pozivi.push(...pp)
        });
        stanje={sobe,pozivi};return rezultat;
    });
    red=posao.catch(()=>{});return posao;
}
io.to=id=>({emit:(k,p)=>poruke.push({id,k,p})});
const servis=api.ukljuciCetSobeZaTest(transakcija,()=>sad);
function veza(id,playerId=id){
    const s=Object.assign(new EventEmitter(),{id,data:{},connected:true,use(){}});
    onlineIgraci[id]={id,citaChat:true,playerId,bazaId:playerId};
    for(const init of io.of('/').listeners('connection'))init(s);
    return s;
}
const [a,b,c,d,e,f,g,h]=svi.map(id=>veza(id));
const b2=veza('druga','b'),a2=veza('treca','a');
let broj=0;
const call=(s,k,d={})=>new Promise(r=>s.emit('chat:'+k,{protokol:28,playerId:onlineIgraci[s.id].playerId,...d},r));
const kreiraj=(s,pozvani)=>call(s,'napraviSobu',{naziv:'Test '+(++broj),pozvani,zahtevId:'zahtev-23-'+broj});
const pozovi=(s,sobaId,pozvani,zahtevId='pozivi-23-'+(++broj))=>call(s,'pozovi',{sobaId,pozvani,zahtevId});
const odgovor=(s,pozivId,akcija)=>call(s,'odgovori',{pozivId,akcija});
const prekini=(a,b)=>{for(const [x,y] of [[a,b],[b,a]])profili[x].prijatelji=profili[x].prijatelji.filter(i=>i!==y);};
async function test(){
    const soba=(await kreiraj(a,['b','c'])).soba.id;
    assert.deepEqual(poruke.map(p=>p.id).sort(),['a','b','c','druga','treca']);
    for(const {id,k,p} of poruke){
        assert.equal(k,'chat:promenaPoziva');assert.deepEqual(p,{playerId:onlineIgraci[id].playerId});
    }
    const [p]=(await call(b,'pozivnice')).primljene;
    assert.deepEqual(Object.keys(p).sort(),['clanova','clanovi','id','naziv','rok','vlasnik']);
    assert.deepEqual(p.clanovi,['Test a']);
    assert.equal((await call(b2,'brojPoziva')).broj,1);
    assert.equal((await call(a,'pozivnice')).poslate.length,2);
    assert.ok((await call(a,'mojeSobe',{prijateljId:'b'})).sobe[0].ceka);
    assert.ok(!(await odgovor(c,p.id,'prihvati')).uspeh);
    assert.ok(!(await odgovor(b,p.id,'povuci')).uspeh);
    assert.equal((await pozovi(a,soba,['b'])).kod,'DUPLI_POZIV');
    profili.b.chatUmutkanDo=new Date(sad+1000);
    const rez=await Promise.all([odgovor(b,p.id,'prihvati'),odgovor(b2,p.id,'odbij')]);
    assert.deepEqual(rez.map(x=>x.uspeh),[true,false]);
    assert.ok((await odgovor(b2,p.id,'prihvati')).uspeh);
    assert.deepEqual(stanje.sobe[0].clanovi,['a','b']);
    assert.equal(+stanje.sobe[0].clanOd[1].od,sad);
    assert.ok((await call(b,'mojeSobe',{prijateljId:'a'})).sobe[0].zajednicka);
    assert.equal((await pozovi(b,soba,['d'])).kod,'UTISAN');
    sad+=2000;
    assert.ok(!(await pozovi(b,soba,['d'])).uspeh);
    const pc=(await call(c,'pozivnice')).primljene[0];
    assert.ok((await odgovor(c,pc.id,'odbij')).uspeh);
    assert.equal((await kreiraj(a,['c'])).kod,'PAUZA');
    assert.equal((await pozovi(a,soba,['c'])).kod,'PAUZA');
    sad+=86400000;
    assert.ok((await pozovi(a,soba,['c','d'],'ponovi-23')).uspeh);
    assert.ok((await pozovi(a,soba,['d','c'],'ponovi-23')).uspeh);
    const ishodi=await Promise.all([pozovi(a,soba,['e']),pozovi(a2,soba,['f'])]);
    assert.equal(ishodi.filter(x=>x.uspeh).length,1);
    const pd=(await call(d,'pozivnice')).primljene[0];
    assert.ok((await odgovor(a,pd.id,'povuci')).uspeh);
    assert.ok(!(await odgovor(d,pd.id,'prihvati')).uspeh);
    const pe=(await call(e,'pozivnice')).primljene[0];
    profili.e.chatBanovanAt=new Date();
    assert.equal((await odgovor(e,pe.id,'prihvati')).kod,'PRISTUP');
    assert.equal((await call(a,'mojeSobe')).sobe[0].slobodna,2);
    sad+=86400000;
    assert.equal((await call(c,'brojPoziva')).broj,0);
    assert.equal((await call(a,'mojeSobe')).sobe[0].slobodna,3);
    await pozovi(a,soba,['d']);
    for(const osoba of ['b','d']){
        prekini('a',osoba);kvar=true;
        await assert.rejects(servis.razdvoji('a',osoba));
    }
    assert.equal((await call(b,'mojeSobe')).sobe.length,0);
    assert.ok(!(await odgovor(b,p.id,'prihvati')).uspeh);
    assert.equal((await call(a,'mojeSobe')).sobe[0].slobodna,4);
    assert.equal((await call(d,'brojPoziva')).broj,0);
    await pozovi(a,soba,['f','g']);
    prekini('a','g');
    assert.equal((await call(a,'mojeSobe')).sobe[0].slobodna,3);
    const pf=(await call(f,'pozivnice')).primljene[0];
    let brisanje;
    kodUpisa=()=>{kodUpisa=null;prekini('a','f');brisanje=servis.razdvoji('a','f');};
    assert.ok(!(await odgovor(f,pf.id,'prihvati')).uspeh);
    await brisanje;
    assert.equal((await call(f,'mojeSobe')).sobe.length,0);
    for(let i=0;i<9;i++)stanje.sobe.push({_id:'kvota-'+i,aktivna:true,vlasnik:'i',clanovi:['i','h'],
        clanskaMesta:['h:'+(i+1)],kreirana:new Date(sad)});
    const novi=await kreiraj(g,['h']);assert.ok(novi.uspeh);
    const ph=(await call(h,'pozivnice')).primljene[0];
    const paralelno=await Promise.all([odgovor(h,ph.id,'prihvati'),kreiraj(veza('drugi-h','h'),['k'])]);
    assert.equal(paralelno.filter(p=>p.uspeh).length,1);
    assert.equal((await call(h,'mojeSobe')).sobe.length,10);
    assert.equal(server.listening,false);assert.equal(mongoose.connection.readyState,0);
    console.log('OK 23/70 — pozivnice, pristup, rokovi, obaveštenja i konkurentni odgovori.');
}
test().catch(e=>{console.error(e.message.split('\n')[0],e.stack.match(/test-chat-pozivi-23.cjs:\d+/)?.[0]);process.exitCode=1});
