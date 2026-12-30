// Bez mreže i stvarnih naloga. Mongo upite izvršava sift nad kopijama testnih zapisa.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setImmediate as zavrsiKrug} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomBytes} from 'node:crypto';
import sift from 'sift';
import mongoose from 'mongoose';
import sesije from '../google-sesije.js';
const Model=sesije.model(mongoose);
assert.ok(Model.schema.indexes().some(([k,o])=>k.istice===1 && o.expireAfterSeconds===0));
assert.ok(Model.schema.indexes().some(([k])=>k.playerId===1));
const dan=86400000, tajna=()=>randomBytes(32).toString('base64url');
let vreme=Date.UTC(2026,0,1), broj=0, db=[];
const test={playerId:'A',googleUid:'test-google',googlePovezan:true,dukati:543};
const igraci={findOne:async q=>sift(q)(test)?test:null};
const tabela={
    findOne:q=>({lean:async()=>structuredClone(db.find(sift(q)))}),
    exists:q=>db.some(sift(q)),
    replaceOne(q,d){db=db.filter(x=>!sift(q)(x));db.push(structuredClone(d));},
    deleteOne(q){db=db.filter(x=>!sift(q)(x));},
    async updateOne(q,u){
        const d=db.find(sift(q));
        if(!d)return {matchedCount:0};
        Object.assign(d,u.$set);
        for(const k in u.$unset)delete d[k];
        if (u.$max?.istice>d.istice) d.istice=u.$max.istice;
        d.revizija+=u.$inc?.revizija || 0;
        return {matchedCount:1};
    }
};
// Nov servis i nova veza kao posle restarta, zajednički su samo zapisi baze.
function veza(prijavljen=false){
    const s=Object.assign(new EventEmitter(),{id:String(++broj),data:{},connected:true});
    const servis=sesije.servis(tabela,igraci,()=>vreme),online={};
    if(prijavljen){online[s.id]=test;servis.potvrdiGoogle(s,test);}
    servis.povezi(s,online,()=>true,p=>{
        online[s.id]=p;
        return {uspeh:true,profil:{playerId:p.playerId,googlePovezan:true,dukati:p.dukati}};
    });
    const pozovi=(ime,d)=>new Promise(cb=>s.emit(ime,d,cb));
    return {s,servis,pozovi,online};
}
const izdaj=async(installation=tajna())=>{
    const v=veza(true),d={installation,playerId:'A'};
    const r=await v.pozovi('zapamtiGoogleSesiju',d);
    assert.ok(r.uspeh);
    assert.equal((await v.pozovi('zapamtiGoogleSesiju',d)).uspeh,false);
    return {...d,token:r.token};
};
const pripremi=(d,v=veza())=>v.pozovi('pripremiGoogleSesiju',d);
const potvrdi=(d,v)=>v.pozovi('potvrdiGoogleSesiju',d);
async function obnova(d){
    const v=veza(), r=await pripremi(d,v);
    assert.ok(r.uspeh && !r.profil && !v.online[v.s.id]);
    const nov={...d,token:r.token};
    assert.ok((await potvrdi(nov,v)).uspeh);
    assert.ok(!(await potvrdi(nov,v)).uspeh);
    return nov;
}
const a=await izdaj(), b=await izdaj();
assert.equal(db.length,2);
for(const polje of [a.installation,a.token,b.token,test.googleUid])
    assert.ok(!JSON.stringify(db).includes(polje));
assert.ok(!(await veza().pozovi('zapamtiGoogleSesiju',a)).uspeh);
for(const promena of [{token:tajna()},{playerId:'B'},{installation:b.installation},{token:{$ne:null}}])
    assert.ok(!(await pripremi({...a,...promena})).uspeh);
// Prekid pre lokalnog upisa, zatim prekid posle upisa bez potvrde.
await pripremi(a);
const kandidat=await pripremi(a);
const c=await obnova({...a,token:kandidat.token});
assert.ok(!(await pripremi(a)).uspeh);
const v1=veza(),v2=veza();
const par=await Promise.all([pripremi(c,v1),pripremi(c,v2)]);
assert.equal(par.filter(r=>r.uspeh).length,1);
const pobednik=par[0].uspeh?v1:v2;
const d={...c,token:par.find(r=>r.uspeh).token};
assert.ok((await potvrdi(d,pobednik)).uspeh);
const ref=pobednik.s.data.trajnaSesija;
assert.ok(await pobednik.servis.postoji(ref));
await pobednik.servis.opozovi(ref);
assert.ok(!(await pripremi(d)).uspeh);
assert.ok((await pripremi(b)).uspeh);
const zamena=await izdaj(a.installation);
await pobednik.servis.opozovi(ref);
assert.ok((await pripremi(zamena)).uspeh);
let dug=await izdaj();
for(let i=0;i<3;i++){vreme+=29*dan;dug=await obnova(dug);}
assert.ok(!(await pripremi(b)).uspeh);
vreme+=3*dan;
assert.ok(!(await pripremi(dug)).uspeh);
const granica=await izdaj();
vreme+=30*dan;
assert.ok(!(await pripremi(granica)).uspeh);
const promena=await izdaj(), p=veza(), priprema=await pripremi(promena,p);
test.googleUid='drugi';
assert.ok(!(await potvrdi({...promena,token:priprema.token},p)).uspeh);
test.googleUid='test-google';

const dugo=veza(true),inst= tajna();
const trajan=await dugo.pozovi('zapamtiGoogleSesiju',{installation:inst,playerId:'A'});
for(let i=0;i<3;i++){
    vreme+=29*dan;
    assert.ok(dugo.servis.aktivnost(dugo.s));
    assert.ok(await dugo.servis.postoji(dugo.s.data.trajnaSesija));
}
vreme+=3*dan;
assert.equal(dugo.servis.aktivnost(dugo.s),false);
assert.equal((await pripremi({installation:inst,playerId:'A',token:trajan.token})).uspeh,false);

// Android most je simuliran, a JS klijent i serverski protokol su stvarni.
const read=f=>readFileSync(new URL('../www/'+f+'.js',import.meta.url),'utf8');
const src=read('game').split('Game.init();')[0]+'\n'+read('auth')+'\n[Game,GoogleAuthManager]';
const memorija={installation:tajna(),token:''};
let mreza=true,meni=0,primene=0,poruka='',zakljucano=false;
const plugin={
    readSession:async()=>({...memorija}),
    writeSession:async({previous,token})=>{assert.equal(previous,memorija.token);memorija.token=token;},
    clearSession:async({previous})=>{assert.equal(previous,memorija.token);memorija.token='';},
    signIn:()=>assert.fail('Automatska obnova ne otvara Google izbor')
};
function klijent(nova=false){
    const v=veza(nova);
    const [g,auth]=runInNewContext(src,{
        window:{location:{},Capacitor:{getPlatform:()=> 'android',Plugins:{GoogleAuth:plugin}}},
        document:{getElementById:()=>null},
        UIManager:{prikaziEkran:x=>{if(x==='main-menu') meni++;}},
        PodesavanjaManager:{postavke:{playerId:'A',profilTip:'google'},
            postaviSetupPoruku:p=>poruka=p,postaviLoginDugmad:x=>zakljucano=x},
        localStorage:{getItem:()=>null,setItem:()=>assert.fail('Lokalni upis tajne')}
    });
    g.socket={id:v.s.id,connected:true,timeout(){return this;},
        emit(ime,d,cb){
            if(ime==='obnoviVezu') return cb(null,{istek:true});
            if(!mreza)cb(new Error());else v.pozovi(ime,d).then(r=>cb(null,r));
        },
        primeniPodatkeProfila(p){assert.equal(p.dukati,543);primene++;}};
    return {g,auth,v};
}
const pocetak=klijent(true), pokusaj=pocetak.auth.zapocniPokusaj();
await pocetak.auth.zapamtiSesiju(pocetak.g.socket,test,pokusaj);
assert.equal(memorija.token.length,43);
const pre=memorija.token;
mreza=false;
const obnovljen=klijent();
await obnovljen.auth.obnoviSesiju();
assert.ok(poruka && !zakljucano && !meni && !obnovljen.g.profilPrijavljen && pre===memorija.token);
mreza=true;
obnovljen.g.prijaviSacuvanProfil();
obnovljen.g.prijaviSacuvanProfil();
await zavrsiKrug();
assert.deepEqual([meni,primene,zakljucano,obnovljen.g.profilPrijavljen],[1,1,false,true]);
assert.ok(memorija.token!==pre);
const restart=klijent();
restart.g.dokazVeze='istekao';
restart.g.obnoviVezu();
await zavrsiKrug();
assert.ok(restart.g.profilPrijavljen && !zakljucano && !restart.g.dokazVeze);
assert.deepEqual([meni,primene],[1,2]);
await restart.v.servis.opozovi(restart.v.s.data.trajnaSesija);
await klijent().auth.obnoviSesiju();
assert.ok(!memorija.token && meni===1 && !zakljucano);
await klijent().auth.obnoviSesiju();
assert.equal(meni,1);
assert.equal(mongoose.connection.readyState,0);
console.log('OK obnova, rotacija, dva uređaja, prekidi, opoziv, 30/90 dana, bez mreže i baze');
