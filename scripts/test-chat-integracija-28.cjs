'use strict';
require('./izolacija-55.cjs');
const assert=require('node:assert/strict');
process.env.CHAT_MODERATOR_PLAYER_IDS='a,g';
const {reset,pokreni,call,ok,istorija,napravi,udji,pristup,posalji,profil,io,soketi,podaci,pomeri}=require('./test-chat-poruke-25.cjs');
const mongoose=require('mongoose'),baza=require('../chat-baza');
const server=require('../server');
const raw=(id,k,d={})=>new Promise((resolve,reject)=>{
    const tajmer=setTimeout(()=>reject(Error('Nema odgovora '+k)),2000);
    soketi[id].emit(k,d,o=>{clearTimeout(tajmer);resolve(o);});
});
async function test(){
    assert.equal(baza.rezim({}),'globalni');
    assert.equal(baza.rezim({CHAT_REZIM:'privatni'}),'privatni');
    assert.throws(()=>baza.rezim({CHAT_REZIM:'greska'}));
    const plan=baza.plan(mongoose);
    assert.equal(plan.length,7);
    assert.equal(plan.flatMap(s=>s.indeksi).length,25);
    const simulacija=new Map(),v={base:mongoose,readyState:1,db:{
        command:async()=>({setName:'test',isWritablePrimary:true,logicalSessionTimeoutMinutes:30}),
        listCollections:(...args)=>{
            assert.equal(args.length,0);
            return {toArray:()=>[...simulacija.keys(),'igracs'].map(name=>({name,type:'collection'}))};
        },
        createCollection:async k=>simulacija.set(k,[]),
        collection:k=>({listIndexes:()=>({toArray:()=>simulacija.get(k)}),
            createIndex:async(key,o)=>simulacija.get(k).push({key,...o})})
    }};
    assert.equal((await baza.proveri(v)).spremno,false);
    assert.equal(simulacija.size,0);
    for(let i=0;i<2;i++) assert.ok((await baza.pripremi(v)).spremno);
    assert.equal([...simulacija.values()].flat().length,25);
    const ttl=simulacija.get('chat_poruke').find(i=>i.expireAfterSeconds===0);
    ttl.expireAfterSeconds=300;
    assert.equal((await baza.proveri(v)).spremno,false);
    await assert.rejects(baza.pripremi(v));
    ttl.expireAfterSeconds=0;v.db.command=async()=>({isWritablePrimary:true});
    assert.equal((await baza.proveri(v)).spremno,false);

    reset();
    const servis=pokreni(),signali=[];
    io.to=id=>({emit:(k,p)=>signali.push({id,k,p})});
    mongoose.model('Igrac').findById=async id=>{
        const p=profil(id);
        return {...p,save:async function(){p.privatniCetPravilaAt=this.privatniCetPravilaAt;p.privatniCetPravilaVerzija=this.privatniCetPravilaVerzija;}};
    };
    try{
        const b=profil('b');
        b.chatPravilaPrihvacenaAt=new Date();
        delete b.privatniCetPravilaAt;
        const stari=+b.chatPravilaPrihvacenaAt;
        for(const k of ['traziIstorijuChata','posaljiGlobalnuPoruku','prijaviChatPoruku',
            'pregledModeracije','moderirajChatIgraca','traziChatStatus','prihvatiChatPravila','chat:mojeSobe'])
            assert.equal((await raw('b',k,{playerId:'b'})).kod,'AZURIRAJ_CET',k);
        assert.equal((await raw('b','traziChatStatus',{protokol:28})).status.pravilaPrihvacena,false);
        assert.equal((await call('b','mojeSobe',{})).kod,'PRISTUP');
        const zahtev={protokol:28,playerId:'b',verzijaPravila:'privatni-1'};
        assert.equal((await raw('b','prihvatiChatPravila',{...zahtev,playerId:'a'})).uspeh,false);
        assert.equal((await raw('b','prihvatiChatPravila',{...zahtev,verzijaPravila:'stara'})).uspeh,false);
        assert.ok(!b.privatniCetPravilaAt);
        ok(await raw('b','prihvatiChatPravila',zahtev));
        assert.equal(+b.chatPravilaPrihvacenaAt,stari);
        assert.ok(signali.some(x=>x.id==='b2' && x.k==='chatStatusAzuriran' && x.p.pravilaPrihvacena));
        const s=await napravi(['b','c']);
        await udji('b',s);await udji('c',s);
        const a=await pristup('a',s),clanstvo=await pristup('b',s);
        for(const mera of ['mute24h','ban']){
            pomeri(31000);
            const p=ok(await posalji('a',s,a,'Proba '+mera)).zapis;
            assert.equal(ok(await call('b2','brojPoziva',{})).ukupno,1);
            ok(await call('b2','procitaj',{sobaId:s,clanstvo,redovi:[p.red]}));
            assert.equal(ok(await call('b','brojPoziva',{})).ukupno,0);
            ok(await call('b','prijavi',{id:p.id,sobaId:s,clanstvo,razlog:'Ostalo'}));
            const [pr]=ok(await call('g','predmeti',{})).predmeti;
            ok(await call('g','odluka',{id:pr.id,mera,potvrda:true}));
            if(mera==='ban') assert.equal((await call('a','mere',{})).kod,'PRISTUP');
            else assert.deepEqual(ok(await call('a','mere',{})).mere,[]);
            assert.equal((await call('b','mere',{})).uspeh,false);
            const [m]=ok(await call('g','mere',{})).mere;
            assert.ok(m && !m.autor && m.mera===mera);
            const d={id:m.id,potvrda:true};
            assert.equal((await call('b','ukiniMeru',d)).uspeh,false);
            ok(await call('g','ukiniMeru',d));
            assert.equal((await call('g','ukiniMeru',d)).uspeh,false);
            assert.ok(!profil('a').chatBanovanAt && !profil('a').chatUmutkanDo);
            assert.ok(podaci().odluke.every(o=>o.isticeAt && !o.dokaz));
            if(mera==='ban') assert.equal((await istorija('a',s)).kod,'PRISTUP');
        }
        assert.ok(!signali.some(x=>x.k==='novaGlobalnaPoruka'));
        assert.equal(mongoose.connection.readyState,0);
        assert.equal(server.duelTestApi.server.listening,false);
        console.log('OK 28/70 priprema, protokol, pristanak, dve veze, prijava, mere i ukidanje');
    }finally{servis.zaustavi();}
}
test().catch(e=>{console.error(e.message.split('\n')[0],e.stack.match(/28.cjs:\d+/)?.[0]);process.exitCode=1});
