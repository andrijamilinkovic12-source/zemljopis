'use strict';
// Nema parametra za cilj ni uvoza .env. Klijent ima samo jedan lokalni endpoint.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: pauza } = require('node:timers/promises');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const net = require('node:net');
const fs = require('node:fs');
const { MongoClient, BSON } = require('mongoose').mongo;
const { privatno, putanje, alati, lokalno, proveriSnimak, struktura, procitaj, prijavi } = require('./atlas-5.cjs');
const { simuliraj } = require('./integritet-4.cjs');
const { ucitaj } = require('./kopija-5.cjs');
const host = '127.0.0.1';
async function portZaProbu() {
    const s = net.createServer();
    s.listen(0,host);
    await once(s,'listening');
    const port=s.address().port;
    await new Promise(resolve=>s.close(resolve));
    return port;
}
function analiza(redovi,vreme) {
    const lista=k=>redovi[k].map(x=>BSON.deserialize(Buffer.from(x,'base64')));
    const liga=lista('ligastanjes').find(x=>x.kljuc==='glavna');
    assert(liga?.aktivniCiklus);
    return simuliraj(lista('igracs'),lista('kvartalniciklus'),liga.aktivniCiklus,Date.parse(vreme)).stanje;
}
async function vrati(s,folder) {
    const imena=proveriSnimak(s.indeksi);
    const exe=path.join(alati,'mongod.exe');
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),
        '5dbbe39532f8b6d7b97159b918c283ab0ddb86f09a2c836b10bab2b01fff7da0');
    const pre=s.format==='ZEM-SNAPSHOT-1' ? analiza(s.redovi,s.vreme) : null;
    const port=await portZaProbu();
    const id=crypto.randomUUID().replaceAll('-','');
    const root=fs.realpathSync(lokalno);
    const dir=path.join(root,'izolacija-'+id);
    assert(!fs.existsSync(dir));
    privatno(dir);
    const disk=path.join(dir,'baza'), log=path.join(dir,'proba.log');
    fs.mkdirSync(disk);
    const p=spawn(exe,['--dbpath',disk,'--logpath',log,'--bind_ip',host,'--port',String(port),
        '--auth','--wiredTigerCacheSizeGB','0.25','--setParameter','ttlMonitorEnabled=false',
        '--setParameter','diagnosticDataCollectionEnabled=false'],{cwd:dir,stdio:'ignore',windowsHide:true,
        env:{SystemRoot:process.env.SystemRoot,TEMP:dir,TMP:dir,USERPROFILE:dir,LOCALAPPDATA:dir}});
    const kraj=once(p,'exit').catch(()=>[]);
    const uri='mongodb://'+host+':'+port+'/?directConnection=true';
    const opt={retryWrites:false,serverSelectionTimeoutMS:8000};
    const auth={username:'lokalni_'+id,password:crypto.randomBytes(48).toString('hex')};
    const start=new MongoClient(uri,opt);
    const client=new MongoClient(uri,{...opt,auth,authSource:'admin'});
    try {
        for(let i=0;i<150 && p.exitCode===null;i++){
            if(fs.existsSync(log) && fs.readFileSync(log,'utf8').includes('Waiting for connections')) break;
            await pauza(100);
        }
        assert(p.pid && p.exitCode===null && fs.readFileSync(log,'utf8').includes('Waiting for connections'));
        await start.connect();
        await start.db('admin').command({createUser:auth.username,pwd:auth.password,roles:['root']});
        await start.close();
        await client.connect();
        const admin=client.db('admin');
        const cfg=(await admin.command({getCmdLineOpts:1})).parsed;
        assert((await admin.command({serverStatus:1})).pid===p.pid && cfg.storage.dbPath===disk &&
            cfg.net.port===port && cfg.security.authorization==='enabled' && cfg.net.bindIp===host);
        assert.equal((await admin.command({getParameter:1,ttlMonitorEnabled:1})).ttlMonitorEnabled,false);
        const db=client.db('izolovana_'+id);
        if(s.format==='ZEM-SNAPSHOT-2')
            return await require('./velika-kopija-6.cjs').proveriVeliku(db,s,folder);
        assert.equal((await db.listCollections().toArray()).length,0);
        let ukupno=0;
        for(const ime of imena){
            const coll=await db.createCollection(ime);
            for(const i of s.indeksi[ime]){
                if(i.name==='_id_') continue;
                const {key,v,...opcije}=i;
                await coll.createIndex(key,opcije);
            }
            const docs=s.redovi[ime].map(x=>BSON.deserialize(Buffer.from(x,'base64'),{promoteValues:false}));
            if(docs.length) await coll.insertMany(docs);
            ukupno+=docs.length;
        }
        const posle=await struktura(db);
        assert.deepEqual(posle.indeksi,s.indeksi);
        const redovi={};
        for(const ime of imena) {
            const docs=await db.collection(ime).find({},{raw:true}).sort({_id:1}).toArray();
            redovi[ime]=docs.map(x=>x.toString('base64'));
            assert(redovi[ime].length===s.redovi[ime].length && redovi[ime].every((x,i)=>x===s.redovi[ime][i]));
        }
        assert.deepEqual(analiza(redovi,s.vreme),pre);
        return {dokumenata:ukupno,kolekcija:imena.length,indeksa:imena.reduce((n,ime)=>n+s.indeksi[ime].length,0),razlika:0,bezId:pre.bezId,
            bezCilja:pre.bezCilja,plasmani:pre.plasmani,bezIdPlasmana:pre.bezIdPlasmana,
            veze:pre.prijateljskeVeze,istekli:pre.istekli};
    } finally {
        await Promise.allSettled([start.close(),client.close()]);
        if(p.exitCode===null && p.signalCode===null) p.kill();
        await kraj;
        assert(path.dirname(dir)===root && /^izolacija-[a-f0-9]{32}$/.test(path.basename(dir)) &&
            fs.realpathSync(dir)===dir && !fs.lstatSync(dir).isSymbolicLink());
        fs.rmSync(dir,{recursive:true,maxRetries:6,retryDelay:400});
        assert(!fs.existsSync(dir));
    }
}
module.exports={vrati};
if(require.main===module) (async()=>{
    assert(process.argv.length===4 && !process.env.NODE_OPTIONS);
    const id=process.argv[3], par=putanje(id);
    assert(['--windows','--prenos','--nova-lozinka'].includes(process.argv[2]));
    const ulaz=process.argv[2]==='--windows' ? ucitaj(par) : require('./prenos-5.cjs').obnovi(id,process.argv[2]==='--nova-lozinka');
    let s;
    try {s=procitaj(ulaz);} finally {ulaz.fill(0);}
    console.log(JSON.stringify(await vrati(s,par.kopija+'.delovi')));
})().catch(prijavi);
