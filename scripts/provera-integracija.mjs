// Bez drajvera baze, servera, mreze, procesa i pisanja na disk.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { dozvola, gost, prijavi, promeni, proveriRS, proveriCilj, proveriBaze,
    proveriVlasnistvo, ocistiBazu, probaTransakcije, zaustavi } from './integracije-pomoc.mjs';
import { redosled, plan, ishod, izvrsi } from './integracije.mjs';
import izoluj from './izolacija-57.cjs';

const e={NODE_ENV:'test',ZEMLJOPIS_LOKALNA_INTEGRACIJA:'true',ZEMLJOPIS_NAMENSKI_RS:'zemljopis_local_test'};
const args=['--izolovano'];
assert.deepEqual(plan([],{}),[]);
assert.deepEqual(plan(args,e),redosled);
for(const a of [[],['--test'],['--izolovano','x']]) assert.throws(()=>dozvola(e,a));
for(const k of [...Object.keys(e),'MONGO_URI','TEST_SERVER_URL','ZEMLJOPIS_TEST_MODE',
    'NODE_OPTIONS','NODE_PATH','ZEMLJOPIS_INTEGRACIJA']) assert.throws(()=>dozvola({...e,[k]:'x'},args));
const a=izoluj(e), b=izoluj(e);
assert.notEqual(a.env.MONGO_URI,b.env.MONGO_URI);
assert.equal(a.env.NODE_ENV,'development');
const id=a.env.ZEMLJOPIS_INTEGRACIJA, ime='zemljopis_test_'+id;
const h={setName:e.ZEMLJOPIS_NAMENSKI_RS,isWritablePrimary:true,hosts:['127.0.0.1:27017'],
    me:'127.0.0.1:27017',primary:'127.0.0.1:27017',logicalSessionTimeoutMinutes:30,maxWireVersion:17};
proveriRS(h);
for(const delta of [{setName:null},{isWritablePrimary:false},{hosts:[]},{hosts:[...h.hosts,'drugi']},
    {passives:['drugi']},{arbiters:['drugi']},{primary:'drugi'},{logicalSessionTimeoutMinutes:null},
    {maxWireVersion:7}]) assert.throws(()=>proveriRS({...h,...delta}));
assert.throws(()=>proveriBaze([ime],ime,false));
assert.throws(()=>proveriBaze(['admin','druga'],ime,false));
assert.throws(()=>proveriBaze([],ime,true));

let prisutna=true, vlasnik=true, ukloni=true, poziva=0, uspeh=true;
const conn={name:ime,port:27017,host:'127.0.0.1',readyState:1,db:{
    databaseName:ime,
    admin:()=>({command:async()=>h,listDatabases:async()=>({databases:prisutna?[{name:ime}]:[]})}),
    collection:()=>({countDocuments:async q=>vlasnik && q._id==='moje'?1:0}),
    dropDatabase:async()=>{poziva++;if(ukloni) prisutna=false;return uspeh;}
}};
for(const delta of [{name:'druga'},{port:1234},{host:'drugi'},{readyState:0},{db:{databaseName:'druga'}}])
    assert.throws(()=>proveriCilj({...conn,...delta},id));
await assert.rejects(proveriVlasnistvo(conn,id,'moje',false));
await assert.rejects(ocistiBazu(conn,id,'tudje'));
vlasnik=false;
await assert.rejects(ocistiBazu(conn,id,'moje'));
assert.equal(poziva,0);
vlasnik=true; ukloni=false; uspeh=false;
await assert.rejects(ocistiBazu(conn,id,'moje'));
uspeh=true;
await assert.rejects(ocistiBazu(conn,id,'moje'));
ukloni=true;
await ocistiBazu(conn,id,'moje');
assert.equal(prisutna,false);
await assert.rejects(ocistiBazu(conn,id,'moje'));
assert.equal(poziva,3);
const sesija={};
const baza={transaction:async(fn,options)=>{
    assert.equal(options.writeConcern.w,'majority');
    assert.equal(options.readConcern.level,'snapshot');
    await fn(sesija);
}};
const kolekcija={
    updateOne:async(q,d,o)=>{
        assert.equal(o.session,sesija);
        assert.equal(d.$set.potvrda,true);
        return {matchedCount:q._id==='moje'?1:0};
    },
    findOne:async()=>({potvrda:true})
};
await probaTransakcije(baza,kolekcija,'moje');
await assert.rejects(probaTransakcije(baza,kolekcija,'drugo'),/TRANSAKCIJA/);
await assert.rejects(probaTransakcije(baza,{...kolekcija,findOne:async()=>null},'moje'),/TRAJNOST/);
await assert.rejects(probaTransakcije({transaction:async()=>{throw Error('NEMA_RS');}},kolekcija,'moje'),/NEMA_RS/);

const p=gost('Sinteticki');
assert.match(p.profilKljuc,/^g2_[a-f0-9]{64}$/);
assert.match(p.uredjaj,/^[a-f0-9]{64}$/);
assert.notEqual(p.uredjaj,p.profilKljuc.slice(3));
const tok=[];
const ack=async(_,event,data)=>{tok.push([event,data]);return {uspeh:true,profil:{playerId:'A'}};};
await prijavi(ack,null,p,'A');
await promeni(ack,null,'A','Novo','atlas');
assert.deepEqual(tok,[['prijavaProfila',{profilKljuc:p.profilKljuc}],
    ['izmeniNadimak',{izmenaPlayerId:'A',nadimak:'Novo',avatar:'atlas'}]]);
await assert.rejects(prijavi(ack,null,p,'B'));
const child=Object.assign(new EventEmitter(),{pid:1,kill(){queueMicrotask(()=>this.emit('exit'));}});
const spreman=a.spreman(child);
child.emit('message',{spreman:true});
await spreman;
await zaustavi(child);
assert.equal(child.listenerCount('exit'),0);

assert.equal(ishod(0,null,'OK_INTEGRACIJA'),true);
for(const uslovi of [[0,null,''],[1,null,'OK_INTEGRACIJA'],[0,'prekid','OK_INTEGRACIJA'],[0,null,'OK']])
    assert.equal(ishod(...uslovi),false);
let n=0;
assert.ok((await izvrsi([],()=>{n++;})).every(x=>x.status==='NEIZVRSENO'));
assert.equal(n,0);
await assert.rejects(izvrsi(redosled.slice(1),()=>true));
const prekid=await izvrsi(redosled,async()=>++n<2);
assert.equal(n,2);
assert.deepEqual(prekid.map(p=>p.status),['OK','NEUSPESNO',...Array(4).fill('NEIZVRSENO')]);
assert.equal((await izvrsi(redosled,async()=>{throw Error();}))[0].status,'NEUSPESNO');

for(const file of redosled) {
    const src=readFileSync(new URL(file,import.meta.url),'utf8');
    assert.ok(src.indexOf('= izoluj();')>0 && src.indexOf('= izoluj();')<src.indexOf('spawn('));
    assert.match(src,/await izolacija\.spreman/);
    assert.match(src,/await izolacija\.povezi\(mongoose\)/);
    assert.doesNotMatch(src,/dotenv|process\.env|mongoose\.connect\(|deleteMany|dropDatabase|copyFileSync|spoljasnjiServer/);
    assert.ok(src.includes("import izoluj from './izolacija-57.cjs'"));
    assert.ok(src.includes('await lab.pocni();') && src.includes('await lab.start('));
    if (file==='test-room-notifications.mjs') {
        assert.match(src,/const izlaz = sacekajDogadjaj\(socketB, 'sobaZatvorena', p => !!p\.poruka\);\s*await treci;\s*await emitAck\(socketA, 'otkaziCekanjeSobe', 'domacin-odlazi'\);\s*await Promise\.all\(\[otkazan, izlaz\]\);/);
    }
    assert.match(src,/finally \{\s+await lab\.kraj\(\);\s+\}\s+console\.log\('OK_INTEGRACIJA'\);\s*$/);
}
console.log('Samoprovera OK. Sest skripti provereno citanjem. Stvarne integracije 0/6 izvrseno.');
