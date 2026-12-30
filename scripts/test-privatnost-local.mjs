// Isključivo sintetičke kolekcije. Ne učitavamo server, drajver baze ili konfiguraciju.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import sift from 'sift';
import privatnost from '../privatnost.js';
const key='synthetic'.repeat(5);
const hash=createHash('sha256').update(key).digest('hex');
let db={
    igraci:[{_id:'1',playerId:'A',nadimak:'Test',googleUid:'synthetic',dukati:70,prijatelji:['B']},
        {_id:'2',playerId:'C',spojenUPlayerId:'A',dokazGosta:[hash]},
        {_id:'3',playerId:'D',spojenUPlayerId:'C'},
        {_id:'4',playerId:'B',nadimak:'Drugi',prijatelji:['A','C'],zahteviPrijateljstva:[{playerId:'D'}],dukati:700},
        {_id:'5',playerId:'G',nadimak:'GostTest',dokazGosta:[hash],uredjajGosta:'device'}],
    prijave:[{prijavljeniPlayerId:'C'},{prijaviteljPlayerId:'A'},{prijaviteljPlayerId:'B'}],
    odluke:[{playerId:'D'},{moderator:'A',playerId:'B'}],
    ciklusi:[{topTri:[{playerId:'C',ime:'Staro',pojmovi:42},{playerId:'B',ime:'Drugi'}]}],
    zastita:[],rez:[{igraci:['2']}]
};
let greska=false;
function model(k) {
    const lista=q=>db[k].filter(sift(q));
    return {
        findOne:q=>({lean:()=>lista(q)[0]}),
        find:q=>({lean:()=>lista(q)}),
        findOneAndUpdate:(q,u)=>({lean:()=>Object.assign(lista(q)[0],u.$set)}),
        exists:q=>k==='rez'?{session:()=>lista(q).length}:lista(q).length,
        updateOne:(q,u)=>db[k].push({...q,...u.$set}),
        deleteMany(q){
            if(greska && k==='igraci') throw Error();
            const x=lista(q); db[k]=db[k].filter(p=>!x.includes(p)); return {deletedCount:x.length};
        },
        updateMany(q,u,o){
            for(const p of lista(q)){
                if(k==='ciklusi') {
                    for(const i of p.topTri) if(o.arrayFilters[0]['i.playerId'].$in.includes(i.playerId)){
                        i.ime=u.$set['topTri.$[i].ime']; i.avatar=u.$set['topTri.$[i].avatar'];
                        if(u.$unset['topTri.$[i].playerId']) delete i.playerId;
                    }
                    continue;
                }
                for(const [a,b] of Object.entries(u.$pull||{})) if(p[a]) p[a]=p[a].filter(x=>!sift(b)(x));
                for(const a of Object.keys(u.$unset||{})) delete p[a];
            }
        }
    };
}
const online={},uklonjeni=[];
let aktivan=false;
const servis=privatnost.servis({Igrac:model('igraci'),ChatPrijava:model('prijave'),ChatOdluka:model('odluke'),
    KvartalniCiklus:model('ciklusi'),Zastita:model('zastita'),Rezervacija:()=>model('rez'),
    online,google:async(s,d)=>d.idToken==='fresh'?'synthetic':'other',vidljivost:()=>{},
    zauzetProfil:()=>aktivan,ukloniSesije:ids=>uklonjeni.push(...ids),
    transakcija:async fn=>{const pre=structuredClone(db);try{return await fn({});}catch(e){db=pre;throw e;}}
});
let n=0;
function veza(playerId) {
    const s=Object.assign(new EventEmitter(),{id:String(++n)});
    if(playerId) online[s.id]={playerId,bazaId:playerId==='A'?'1':'5'};
    servis.povezi(s);
    return (radnja,p={})=>new Promise(cb=>s.emit('privatnost',{radnja,playerId,...p},cb));
}
const profil=veza('A');
const pregled=(await profil('pregled')).podaci;
assert.equal(pregled.dukati,70);
assert.ok(!('googleUid' in pregled) && !('prijatelji' in pregled));
assert.ok(!(await profil('pregled',{playerId:'G'})).uspeh);
assert.equal((await profil('vidljivost',{sakrij:true})).podaci.sakrivenNaMrezi,true);
assert.ok(!(await veza('A')('pocni',{kljuc:key})).uspeh);
assert.ok(!(await veza('A')('pocni',{idToken:'wrong'})).uspeh);
assert.ok(!(await veza()('pocni',{kljuc:key})).uspeh);
const x=veza('A'), start=await x('pocni',{idToken:'fresh'});
assert.ok(start.uspeh);
assert.ok(!(await x('obrisi',{id:start.id,potvrda:true})).uspeh);
const brisi=async(v,d)=>{
    const a=await v('pocni',d); assert.ok(a.uspeh);
    const b=await v('potvrdi',{id:a.id,potvrda:true}); assert.ok(b.uspeh);
    assert.ok(!(await veza()('obrisi',{id:b.id,potvrda:true})).uspeh);
    const c=await v('obrisi',{id:b.id,potvrda:true});
    assert.ok(!(await v('obrisi',{id:b.id,potvrda:true})).uspeh);
    return c.uspeh;
};
const google=()=>brisi(veza(),{idToken:'fresh'});
assert.equal(await google(),false);
db.rez=[]; aktivan=true;
assert.equal(await google(),false);
aktivan=false; greska=true;
const pre=structuredClone(db);
assert.equal(await google(),false);
assert.deepEqual(db,pre);
assert.equal(uklonjeni.length,0);
greska=false;
assert.equal(await google(),true);
assert.deepEqual(uklonjeni,['A','C','D']);
assert.deepEqual(db.igraci.map(p=>p.playerId),['B','G']);
assert.equal(db.igraci[0].dukati,700);
assert.deepEqual(db.igraci[0].prijatelji,[]);
assert.deepEqual(db.igraci[0].zahteviPrijateljstva,[]);
assert.deepEqual(db.odluke,[{playerId:'B'}]);
assert.equal(db.prijave.length,1);
assert.deepEqual(db.ciklusi[0].topTri[0],{ime:'Obrisan igrač',pojmovi:42,avatar:'atlas'});
assert.equal(db.ciklusi[0].topTri[1].ime,'Drugi');
assert.ok(await servis.blokiran('google','synthetic'));
assert.ok(!(await veza('G')('kod',{kljuc:'wrong'})).uspeh);
const {kod}=await veza('G')('kod',{kljuc:key});
assert.ok(kod);
assert.equal(await brisi(veza(),{kod}),true);
assert.ok(!(await veza()('pocni',{kod})).uspeh);
assert.ok(await servis.blokiran('uredjaj','device'));
assert.ok(await servis.blokiran('gost',hash));
assert.equal(db.igraci.length,1);
db.igraci.push({_id:'5',playerId:'G',nadimak:'Novi',dokazGosta:[hash]});
assert.equal(await brisi(veza('G'),{kljuc:key}),true);
assert.deepEqual(db.igraci.map(p=>p.playerId),['B']);
const element=()=>({append(){},setAttribute(){}});
const ui=runInNewContext(readFileSync(new URL('../www/privatnost.js',import.meta.url),'utf8')+'\nPrivatnost',
    {document:{body:{...element(),hasAttribute:()=>false},createElement:element}});
const storage=new Map([['dnevni-odgovori_A','x'],['zemljopis_nagrade_A_osteceno','x'],['zemljopis_gost_kljuc',key],['zemljopis_izmene_v2_A','x'],['zemljopis_izmene_v2_G','y'],
    ['zemljopis_chat_utisani_v1_C_imena','x'],['zemljopis_uredjaj_v1','z']]);
const ls={getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)};
assert.ok(ui.ocisti(ls,['A','C'],{profilTip:'google'}));
assert.equal(storage.size,3);
assert.ok(ui.ocisti(ls,['G'],{profilKljuc:key}));
assert.deepEqual([...storage.keys()],['zemljopis_uredjaj_v1']);
const isteklo=sift(privatnost.istekleOdluke(new Date(100),['A']));
const stara={playerId:'A',vreme:new Date(1),akcija:'ban',stanje:'primenjeno'};
assert.ok(!isteklo(stara));
assert.ok(isteklo({...stara,playerId:'B'}));
assert.ok(isteklo({...stara,resenoAt:new Date(99)}));
assert.ok(!isteklo({...stara,resenoAt:new Date(101)}));
assert.ok(!isteklo({...stara,stanje:'u toku'}));
const tokeni=runInNewContext(readFileSync(new URL('../www/tokeni.js',import.meta.url),'utf8')+'\nTokeniManager',
    {document:{addEventListener(){}},window:{addEventListener(){}}});
tokeni.adapterReklama={};
assert.equal(tokeni.dozvoljenPrikazReklame(),false);
tokeni.adapterReklama.privatnostSpremna=()=>true;
assert.equal(tokeni.dozvoljenPrikazReklame(),true);
console.log('OK privatnost');
