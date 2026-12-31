'use strict';
// Windows, samo sintetički podaci i sopstveni privremeni replica set na loopback adresi.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const net = require('node:net');
const {setTimeout: odmor} = require('node:timers/promises');
const mongoose = require('mongoose');
const baza = require('../chat-baza');
const sobe = require('../chat-sobe');
const host = '127.0.0.1';
async function slobodan(n=0){
    const portTest=net.createServer().listen(n,host);
    await once(portTest,'listening');
    const port=portTest.address().port;
    await new Promise(resolve=>portTest.close(resolve));
    return port;
}
async function testServera(rezim,dir,id,veza,pid,spreman=true,par){
    assert.equal((await veza.db.admin().command({serverStatus:1})).pid,pid);
    const port=await slobodan(),url='http://'+host+':'+port;
    const proces=spawn(process.execPath,[require.resolve('../server.js')],{cwd:dir,windowsHide:true,
        stdio:['ignore','ignore','ignore','ipc'],env:{SystemRoot:process.env.SystemRoot,TEMP:dir,TMP:dir,
            USERPROFILE:dir,LOCALAPPDATA:dir,PORT:String(port),NODE_ENV:'development',
            CHAT_REZIM:rezim,ZEMLJOPIS_INTEGRACIJA:id,MONGO_URI:require('../rezimi').testBaza(id)}});
    const kraj=once(proces,'close').catch(()=>{});
    let socket,drugi;
    try {
        await once(proces,'message',{signal:AbortSignal.timeout(15000)});
        for(let i=0;i<60;i++){
            const r=await fetch(url+'/readyz',{signal:AbortSignal.timeout(2000)});
            if(spreman && r.status===204) break;
            assert.equal(r.status,503);
            if(!spreman && i>=10) break;
            assert(i<59,'Server nije spreman');
            await odmor(100);
        }
        const {io}=await (await import('./integracije-pomoc.mjs')).klijent();
        socket=io(url,{transports:['websocket'],autoConnect:false,reconnection:false});
        const vezaSoketa=new Promise((resolve,reject)=>{
            socket.once('connect',()=>resolve(true));
            socket.once('connect_error',e=>e.message==='Servis nije spreman.'?resolve(false):reject(e));
            socket.connect();
        });
        assert.equal(await vezaSoketa,spreman);
        if(spreman){
            const odgovor=await socket.timeout(3000).emitWithAck('traziIstorijuChata',{});
            assert.equal(odgovor.uspeh,false);
            assert.equal(odgovor.kod==='AZURIRAJ_CET',rezim==='privatni');
            if(par){
                const {gost}=await import('./integracije-pomoc.mjs');
                drugi=io(url,{transports:['websocket'],reconnection:false});
                await once(drugi,'connect',{signal:AbortSignal.timeout(5000)});
                const ack=async (s,k,d={})=>{
                    const r=await s.timeout(5000).emitWithAck(k,{protokol:28,...d});
                    assert(r.uspeh,k+' '+r.kod);
                    return r;
                };
                for(const [i,s] of [socket,drugi].entries()){
                    const profil=par[i]??=gost('ProbaCet'+i);
                    const reg=profil.playerId?await ack(s,'prijavaProfila',{profilKljuc:profil.profilKljuc}):
                        await ack(s,'registrujProfil',profil);
                    profil.playerId??=reg.profil.playerId;
                    assert.equal(reg.profil.playerId,profil.playerId);
                    const {status}=await ack(s,'traziChatStatus');
                    assert.equal(!!status.privatneSobe,rezim==='privatni');
                    if(rezim==='globalni'){
                        assert(!status.pravilaPrihvacena);
                        await ack(s,'prihvatiChatPravila');
                        await ack(s,'traziIstorijuChata');
                    }else{
                        assert.equal(status.pravilaPrihvacena,!!par.sobaId);
                        assert.equal((await s.timeout(3000).emitWithAck('posaljiGlobalnuPoruku',{tekst:'Test'})).kod,'AZURIRAJ_CET');
                        if(!par.sobaId) {
                            const v={protokol:28,verzijaPravila:status.verzijaPravila};
                            assert.equal((await s.timeout(3000).emitWithAck('prihvatiChatPravila',v)).kod,'PRISTUP');
                            await ack(s,'prihvatiChatPravila',{...v,playerId:profil.playerId});
                        }
                    }
                }
                if(rezim==='privatni'){
                    const [a,b]=par.map(p=>p.playerId);
                    if(!par.sobaId){
                        assert.equal(veza.name,'zemljopis_test_'+id);
                        const igraci=veza.db.collection('igracs');
                        for(const [od,ka] of [[a,b],[b,a]])
                            assert.equal((await igraci.updateOne({playerId:od},{$addToSet:{prijatelji:ka}})).matchedCount,1);
                        const r=await ack(socket,'chat:napraviSobu',{playerId:a,pozvani:[b],naziv:'Dva gosta',zahtevId:'dva-gosta'});
                        par.sobaId=r.soba.id;
                        const pozivi=await ack(drugi,'chat:pozivnice',{playerId:b});
                        await ack(drugi,'chat:odgovori',{playerId:b,akcija:'prihvati',pozivId:pozivi.primljene[0].id});
                        const {clanstvo}=await ack(socket,'chat:istorija',{playerId:a,sobaId:par.sobaId});
                        await ack(socket,'chat:posalji',{playerId:a,sobaId:par.sobaId,clanstvo,tekst:'Pozdrav',zahtevId:'prvi-pozdrav'});
                    }
                    const istorija=await ack(drugi,'chat:istorija',{playerId:b,sobaId:par.sobaId});
                    assert.deepEqual(istorija.poruke.map(p=>p.tekst),['Pozdrav']);
                    assert.deepEqual(istorija.neprocitaniRedovi,[1]);
                }
            }
        }
        console.log('OK server',rezim,spreman?'spreman':'zaustavljen pristup');
    }finally{
        drugi?.disconnect();socket?.disconnect();
        if(proces.exitCode===null) proces.kill();
        await kraj;
    }
}
async function proba() {
    const server=process.argv[2]==='--server';
    assert(process.platform==='win32' && process.argv.length===(server?3:2) && !process.env.MONGO_URI &&
        !process.env.NODE_OPTIONS && !process.env.TEST_SERVER_URL);
    const exe=path.join(process.env.LOCALAPPDATA,'Zemljopis','Oporavak5','bin','mongod.exe');
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),
        '5dbbe39532f8b6d7b97159b918c283ab0ddb86f09a2c836b10bab2b01fff7da0');
    const port=await slobodan(server?27017:0);
    const id=crypto.randomBytes(16).toString('hex');
    const set='cet'+id;
    const root=fs.realpathSync(os.tmpdir());
    const dir=fs.mkdtempSync(path.join(root,set+'-'));
    const p=spawn(exe,['--dbpath',dir,'--bind_ip',host,'--port',String(port),'--replSet',set,
        '--wiredTigerCacheSizeGB','0.25','--oplogSize','50','--setParameter','diagnosticDataCollectionEnabled=false'],
        {cwd:dir,stdio:'ignore',windowsHide:true,env:{SystemRoot:process.env.SystemRoot,TEMP:dir,TMP:dir,USERPROFILE:dir,LOCALAPPDATA:dir}});
    const kraj=once(p,'close').catch(()=>{});
    const uri=server?require('../rezimi').testBaza(id):'mongodb://'+host+':'+port+'/'+set+'?directConnection=true';
    const opt={autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:12000};
    let veza;
    try {
        const klijent=new mongoose.mongo.MongoClient(uri,{serverSelectionTimeoutMS:12000});
        try {
            const admin=klijent.db('admin');
            const info=await admin.command({serverStatus:1});
            assert.equal(info.pid,p.pid);
            const cmd=await admin.command({getCmdLineOpts:1});
            assert.equal(fs.realpathSync(cmd.parsed.storage.dbPath),dir);
            await admin.command({replSetInitiate:{_id:set,members:[{_id:0,host:host+':'+port}]}});
            for(let n=0;!(await admin.command({hello:1})).isWritablePrimary;n++){
                assert(n<150);await odmor(100);
            }
        } finally { await klijent.close(); }
        async function nova(){
            const c=await mongoose.createConnection(uri+'&replicaSet='+set,opt).asPromise();
            veza=c;
            assert.equal((await c.db.admin().command({serverStatus:1})).pid,p.pid);
            return c.model('TestIgrac',new mongoose.Schema({playerId:String,prijatelji:[String],
                nadimak:String,dukati:Number,privatniCetPravilaAt:Date,privatniCetPravilaVerzija:String,
                chatBanovanAt:Date,chatUmutkanDo:Date,chatPrijaveOd:Date},{strict:false}),'test_igraci');
        }
        let Igrac=await nova();
        await Igrac.createCollection();
        const igraci=['a','b','c'];
        await Igrac.insertMany(igraci.map(id=>({playerId:id,nadimak:'Test '+id,dukati:43,
            prijatelji:igraci.filter(i=>i!==id),privatniCetPravilaAt:new Date(),privatniCetPravilaVerzija:'privatni-1'})));
        const pre=await Igrac.find().sort({playerId:1}).lean();
        assert.equal((await baza.proveri(veza)).spremno,false);
        await assert.rejects(baza.povezi(veza,Igrac));
        if(server) await testServera('privatni',dir,id,veza,p.pid,false);
        for(let i=0;i<2;i++) assert.deepEqual((await baza.pripremi(veza)).problemi,[]);
        const plan=baza.plan(mongoose);
        assert.equal(plan.length,7);
        console.log('OK priprema i ponavljanje:',plan.length,'kolekcija,',plan.flatMap(p=>p.indeksi).length,'indeksa');
        let sat=Date.now();
        async function servis(){
            const {transakcija}=await baza.povezi(veza,Igrac);
            return sobe.servis({transakcija,sat:()=>sat,status:p=>({
                pravilaPrihvacena:p.privatniCetPravilaVerzija==='privatni-1' && !!p.privatniCetPravilaAt,
                umutan:+p.chatUmutkanDo>sat,moderator:p.playerId==='c'}),
                tekst:{normalizuj:s=>s.trim(),validan:s=>!!s,proveri:tekst=>({dozvoljeno:true,tekst})}});
        }
        let s=await servis();
        const poziv=(playerId,akcija,d)=>s.izvrsi({playerId,bazaId:pre.find(x=>x.playerId===playerId)._id},
            {...d,playerId},()=>true,akcija);
        async function ok(...args){
            const r=await poziv(...args);
            assert(r.uspeh,args[1]+' '+r.kod);
            return r;
        }
        const novaSoba={naziv:'Proba sobe',pozvani:['b'],zahtevId:'proba-kreiranja'};
        const sobaId=(await ok('a','napraviSobu',novaSoba)).soba.id;
        assert.equal((await ok('a','napraviSobu',novaSoba)).soba.id,sobaId);
        assert.equal((await poziv('b','istorija',{sobaId})).uspeh,false);
        const poz=await veza.db.collection('chat_pozivnice').findOne({soba:sobaId});
        await ok('b','odgovori',{akcija:'prihvati',pozivId:poz._id});
        const a=(await ok('a','istorija',{sobaId})).clanstvo;
        const b=(await ok('b','istorija',{sobaId})).clanstvo;
        const unos={sobaId,clanstvo:a,tekst:'Тест',zahtevId:'poruka-28'};
        const [x,y]=await Promise.all([ok('a','posalji',unos),ok('a','posalji',unos)]);
        assert.equal(x.zapis.id,y.zapis.id);
        assert.equal((await ok('b','brojPoziva',{})).ukupno,1);
        await ok('b','procitaj',{sobaId,clanstvo:b,redovi:[1]});
        assert.equal((await ok('b','brojPoziva',{})).ukupno,0);
        const par=[];
        if(server) for(const mod of ['privatni','globalni','privatni'])
            await testServera(mod,dir,id,veza,p.pid,true,par);
        await veza.close();
        Igrac=await nova();s=await servis();
        assert.equal((await ok('a','posalji',unos)).zapis.id,x.zapis.id);
        assert.equal((await ok('b','istorija',{sobaId})).poruke.length,1);
        assert.equal((await ok('b','brojPoziva',{})).ukupno,0);
        assert.equal((await poziv('c','istorija',{sobaId})).uspeh,false);
        console.log('OK članstvo, paralelni upis, pročitanost, nova veza i servis');
        const dokaz={id:x.zapis.id,sobaId,clanstvo:b,razlog:'Ostalo',potvrda:true};
        await ok('b','prijavi',dokaz);
        assert.equal((await poziv('b','prijavi',dokaz)).uspeh,false);
        await ok('b','blokiraj',dokaz);
        assert.equal((await ok('b','istorija',{sobaId})).poruke.length,0);
        const [blok]=(await ok('b','blokade',{})).blokade;
        await ok('b','odblokiraj',{id:blok.id,potvrda:true});
        const [predmet]=(await ok('c','predmeti',{})).predmeti;
        await ok('c','odluka',{id:predmet.id,potvrda:true,mera:'ukloni'});
        assert.equal((await ok('a','istorija',{sobaId})).poruke.length,0);
        for(let n=1;n<=76;n++){
            sat+=10000;
            await ok('a','posalji',{...unos,tekst:'Primer '+n,zahtevId:'primer-28-'+n});
        }
        assert.equal(await veza.db.collection('chat_poruke').countDocuments({soba:sobaId}),75);
        assert.equal((await ok('b','brojPoziva',{})).ukupno,75);
        sat+=86400001;
        assert.equal((await ok('b','istorija',{sobaId})).poruke.length,0);
        assert.deepEqual(await Igrac.find().sort({playerId:1}).lean(),pre);
        console.log('OK moderacija, blokade, 75/24h i nepromenjeni testni profili');
        const nov=await ok('a','posalji',{...unos,zahtevId:'moderacija-28'});
        await ok('b','prijavi',{...dokaz,id:nov.zapis.id});
        const [noviPredmet]=(await ok('c','predmeti',{})).predmeti;
        await ok('c','odluka',{id:noviPredmet.id,potvrda:true,mera:'mute24h'});
        sat+=5000;
        const opet={...unos,zahtevId:'moderacija-29',tekst:'Nastavak'};
        assert.equal((await poziv('a','posalji',opet)).kod,'UTISAN');
        const [mera]=(await ok('c','mere',{})).mere;
        assert(!('autor' in mera));
        const opoziv={id:mera.id,potvrda:true};
        assert.equal((await poziv('b','ukiniMeru',opoziv)).uspeh,false);
        await ok('c','ukiniMeru',opoziv);
        assert.equal((await poziv('c','ukiniMeru',opoziv)).uspeh,false);
        await ok('a','posalji',opet);
        const sacuvano=({playerId,prijatelji,dukati})=>({playerId,prijatelji,dukati});
        assert.deepEqual((await Igrac.find().sort({playerId:1}).lean()).map(sacuvano),pre.map(sacuvano));
        console.log('OK sankcija, zabrana neovlašćenog i ponovljenog ukidanja, nastavak razgovora');
        await veza.db.collection('chat_poruke').createIndex({poslatoAt:1},{expireAfterSeconds:60});
        assert.equal((await baza.proveri(veza)).spremno,false);
        await assert.rejects(baza.pripremi(veza));
        console.log('OK odbijanje neočekivanog TTL indeksa');
    } finally {
        try { await veza?.close(); } finally {
            if(p.exitCode===null) p.kill();
            await kraj;
            assert(path.dirname(dir)===root && path.basename(dir).startsWith(set+'-') && fs.realpathSync(dir)===dir);
            fs.rmSync(dir,{recursive:true,maxRetries:5,retryDelay:200});
        }
    }
}
proba().catch(e=>{console.error(e.name,e.message.slice(0,220),e.stack.match(/test-chat-baza-28.cjs:\d+/)?.[0]);process.exitCode=1;});
