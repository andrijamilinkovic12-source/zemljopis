'use strict';
require('./izolacija-55.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { pravila, pokretanje, zastavice, testPodaci } = require('../rezimi');
const izoluj = require('./izolacija-57.cjs');
const read = f => fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const local = {handshake:{address:'127.0.0.1',headers:{}}};
const dev = {NODE_ENV:'development',MONGO_URI:'mongodb://127.0.0.1:27017/zemljopis_dev?directConnection=true'};
const unit = {NODE_ENV:'test', ZEMLJOPIS_TEST_MODE:'true'};
const prod = {NODE_ENV:'production'};
const on = Object.fromEntries(zastavice.map(k=>[k,'true']));
for (const e of [prod, {}]) {
    assert.ok(pokretanje(e,true).produkcija);
    for (const k of [...zastavice,...testPodaci]) assert.throws(()=>pokretanje({...e,[k]:'true'},true),/konfiguracija/);
    for (const k of zastavice) assert.ok(pokretanje({...e,[k]:'false'},true).produkcija);
    for (const k of ['glavna','liga-2027','liga_istok']) assert.ok(pokretanje({...e,KVARTALNI_LIGA_KLJUC:k},true).produkcija);
    for (const k of ['kvartal_test_42','TEST-1']) assert.throws(()=>pokretanje({...e,KVARTALNI_LIGA_KLJUC:k},true));
}
assert.throws(()=>pokretanje({NODE_ENV:'prod'},true));
assert.throws(()=>pokretanje({...dev,MONGO_URI:'synthetic'},true));
assert.throws(()=>pokretanje({...prod,MONGO_URI:dev.MONGO_URI},true));
assert.throws(()=>pokretanje(unit,true));
assert.throws(()=>pokretanje({...unit,ZEMLJOPIS_TEST_DNEVNIK:'wrong'},false));
assert.throws(()=>pokretanje({...dev,ZEMLJOPIS_TEST_RIZNICA:'true'},true));
assert.throws(()=>pokretanje({...dev,KVARTALNI_TEST_CIKLUS:'test'},true));
assert.equal(pokretanje(unit,false).dnevnik,undefined);
assert.notEqual(pokretanje(prod,true).dnevnik,pokretanje(dev,true).dnevnik);
for (const key of ['izolovan','simulacija','kvartal','bot','dnevni','chat','riznica']) {
    assert.equal(pravila({...prod,...on})[key],false,key);
}
assert.equal(pravila({...prod,...on}).google(local),false);
const razvoj=pokretanje({...dev,...on,ZEMLJOPIS_TEST_MODE:'false'},true);
assert.ok(razvoj.bot && razvoj.dnevni && razvoj.riznica && razvoj.chat && razvoj.simulacija && razvoj.google(local));
assert.equal(razvoj.google({handshake:{address:'127.0.0.1',headers:{'x-forwarded-for':'synthetic'}}}),false);
const test=pravila({...unit,...on});
assert.ok(test.chat && test.dnevni && test.simulacija && test.google({}) && !test.bot && !test.riznica);
const config = JSON.parse(read('capacitor.config.json'));
assert.ok(config.server.url.startsWith('https://') && config.server.cleartext === false);
const client = read('www/game.js');
const route = client.match(/socketURL: ([\s\S]+?),\s+socket: null/)[1];
function target(url,android=false) {
    return vm.runInNewContext(route,{window:{location:new URL(url),Capacitor:android?{getPlatform:()=> 'android'}:undefined}});
}
assert.ok(target(config.server.url,true) === new URL(config.server.url).origin);
assert.equal(target('file:///synthetic'),null);
for(const origin of ['http://localhost:3000','http://127.0.0.1:8080','https://localhost:9000']) assert.equal(target(origin),origin);
for(const name of ['debug','qaLocal']) {
    assert.equal(JSON.parse(read('android/app/src/'+name+'/assets/capacitor.config.json')).server?.url,undefined);
    assert.equal(target('https://localhost',true),'https://localhost:3000');
}
for(const file of ['game.js','index.html']) assert.ok(read('www/'+file)===read('android/app/src/main/assets/public/'+file));
for (const n of ['cloud-sync','friends-persistence','global-chat','quarterly-level','room-notifications','token-room']) {
    const src=read('scripts/test-'+n+'.mjs');
    assert.doesNotMatch(src,/dotenv|process\.env|mongoose\.connect\(|spoljasnjiServer/);
    assert.ok(src.indexOf('= izoluj();')>0 && src.indexOf('= izoluj();')<src.indexOf('spawn('));
    assert.match(src,/await izolacija\.spreman/);
    assert.match(src,/await izolacija\.povezi\(mongoose\)/);
}
async function proveri() {
    const e={NODE_ENV:'test',ZEMLJOPIS_LOKALNA_INTEGRACIJA:'true'};
    for(const x of [{},unit,prod,{...e,MONGO_URI:'synthetic'},{...e,TEST_SERVER_URL:'synthetic'},{...e,NODE_ENV:'production'}])
        assert.throws(()=>izoluj(x));
    const a=izoluj(e), b=izoluj(e);
    assert.notEqual(a.env.MONGO_URI,b.env.MONGO_URI);
    assert.throws(()=>pokretanje({...a.env,MONGO_URI:b.env.MONGO_URI},true));
    assert.ok(pokretanje(a.env,true).razvoj);
    const db={connection:{readyState:0}, async connect(uri) {
        assert.equal(uri,a.env.MONGO_URI);
        this.connection.name=new URL(uri).pathname.slice(1);
        this.connection.host='127.0.0.1';
    }, async disconnect(){this.closed=true;}};
    await a.povezi(db);
    await assert.rejects(a.povezi({connection:{readyState:1}}));
    db.connect=async()=>{db.connection.name='wrong';};
    await assert.rejects(a.povezi(db));
    assert.ok(db.closed);
    const child=new EventEmitter();
    const ok=a.spreman(child); child.emit('message',{spreman:true}); await ok;
    const fail=b.spreman(child); child.emit('exit',1); await assert.rejects(fail);
    console.log('OK 57 — režimi, okruženja, web, Android i izolacija šest integracija');
}
proveri().catch(e=>{console.error(e.message);process.exitCode=1;});
