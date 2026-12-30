'use strict';
require('./izolacija-55.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {merenje,ogranicenje,trosak,upozorenja}=require('../kapacitet');
const {javniKes}=require('../kes-resursa');
const fs=require('node:fs'),path=require('node:path');
test('brojevi bez URL-a, upita, privatnih podataka ili sadržaja događaja',async()=>{
    const m=merenje(),em=new EventEmitter(),c=new EventEmitter();
    m.veza(em);
    const red='2["chat","privatan sadržaj"]';
    em.emit('packetCreate',{type:'message',data:red});
    em.emit('packet',{type:'message',data:'2["traziOnlineIgrace"]'});
    em.emit('packet',{type:'ping',data:'privatno'});
    const odvezi=m.baza(c);
    c.emit('commandSucceeded',{duration:18,reply:'privatno'});
    c.emit('connectionCheckedOut');c.emit('connectionCheckedIn');
    odvezi();assert.equal(c.listenerCount('commandSucceeded'),0);
    for(const statusCode of [200,304]){
        const res=Object.assign(new EventEmitter(),{statusCode,getHeader:()=>44});
        m.http({url:'/privatno.png?privatno',method:'GET'},res,()=>res.emit('finish'));
    }
    await assert.rejects(m.posao('rang',()=>Promise.reject(Error('privatno'))));
    const r=m.presek();
    assert.equal(r.greske,1);assert.equal(r.kes304,1);assert.equal(r.http_slike,44);
    assert.equal(r.bazaP95,18);assert.equal(r.izlaz_chat,Buffer.byteLength(red));assert(r.ulaz_veze>0);
    assert(!JSON.stringify(r).includes('privat'));
    assert.equal(m.presek().http_slike,undefined);
});
test('ponovno povezivanje i gašenje uklanjaju osluškivače',()=>{
    const engine=new EventEmitter(),connection=new EventEmitter(),c=new EventEmitter();
    connection.getClient=()=>c;
    const kraj=merenje().pokreni({engine},{connection},{trajanjeMs:0},()=>{});
    connection.emit('connected');connection.emit('connected');
    assert.equal(c.listenerCount('commandSucceeded'),1);
    kraj();assert.equal(engine.listenerCount('connection'),0);
    assert.equal(connection.listenerCount('connected'),0);assert.equal(c.eventNames().length,0);
});
test('red ograničava paralelnost, odbija prelivanje i oslobađa mesto posle greške',async()=>{
    const limit=ogranicenje(1,1,1000);
    let pusti;
    const traje=limit(()=>new Promise(r=>{pusti=r;}));
    const ceka=limit(()=>42);
    await assert.rejects(limit(()=>1),/zauzet/);
    pusti();await traje;assert.equal(await ceka,42);
    await assert.rejects(limit(()=>{throw Error('test');}));
    assert.equal(await limit(()=>5),5);
});
test('istek čekanja ne izvršava zakasneli upit',async()=>{
    const limit=ogranicenje(1,1,5);
    let pusti,pozivi=0;
    const prvi=limit(()=>new Promise(r=>{pusti=r;}));
    await assert.rejects(limit(()=>pozivi++),/čeka/);
    pusti();await prvi;assert.equal(pozivi,0);
});
test('pragovi i okvirni troškovi zajedničkog prenosa',()=>{
    assert.deepEqual(upozorenja({cpuPct:69,ramPct:75,bazaOps:85,petljaP95:100}),{ramPct:1,bazaOps:2,petljaP95:2});
    assert.equal(trosak({gb:5}).mrezaUSD,0);
    assert.deepEqual(trosak({gb:55.04,mb:163.57,sati:129.72,minuti:84,server:7,disk:1}),
        {mrezaUSD:7.65,procenaUSD:14.9,prag:{prenosPct:2}});
});
test('oznaka JS zavisi od sadržaja, bez zastarelog ETag za izmenjen fajl',()=>{
    const root=path.resolve(__dirname,'../www'),file=path.join(root,'game.js');
    const kes=javniKes(root),stat=fs.statSync(file),h={};
    const res={setHeader:(k,v)=>h[k]=v};
    kes('/game.js',file,stat,res);
    assert.match(h.ETag,/^"[0-9a-f]{64}"$/);
    delete h.ETag;
    kes('/game.js',file,{mtimeMs:stat.mtimeMs+5,size:stat.size},res);
    assert(!h.ETag);
});
