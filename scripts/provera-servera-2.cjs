'use strict';
// Bez otvaranja porta, povezivanja na bazu, citanja okruzenja ili slanja signala.
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { pokretanje } = require('../rezimi');
const { zapisnik, radServera } = require('../rad-servera');
const read = f => fs.readFileSync(require('node:path').join(__dirname,'..',f),'utf8');
const source = read('server.js');
function deo(a,b) {
    const i = source.indexOf(a), j = source.indexOf(b,i);
    assert(i >= 0 && j > i);
    return source.slice(i,j);
}
const prod = { NODE_ENV:'production', MONGO_URI:'mongodb+srv://cluster.invalid/game', PORT:'3000' };
const r = pokretanje({...prod,SOCKET_CORS_ORIGINS:'https://example.invalid/, https://localhost,capacitor://localhost,ionic://localhost,https://example.invalid'},true);
assert.deepEqual(r.porekla,['https://example.invalid','https://localhost','capacitor://localhost','ionic://localhost']);
assert.deepEqual(pokretanje({...prod,CORS_ORIGINS:'https://example.invalid:443'},true).porekla,['https://example.invalid']);
assert.throws(()=>pokretanje({...prod,CORS_ORIGINS:'http://example.invalid'},true),/CORS_ORIGINS/);
for (const origin of ['*','null','https://*.invalid','https://u:p@host.invalid','https://x.invalid/path','ftp://host.invalid','https://host.invalid?x','https://host.invalid#x','https://x.invalid:99999']){
    assert.throws(()=>pokretanje({...prod,SOCKET_CORS_ORIGINS:origin},true),/SOCKET_CORS_ORIGINS/);
}
for (const extra of [{PORT:'0'},{PORT:'65536'},{PORT:'a'},{MONGO_URI:' '},{ZEMLJOPIS_TEST_MODE:'true'},
    {GOOGLE_AUTH_DEV_MODE:'true'},{ZEMLJOPIS_DNEVNIK_PUTA:'relativno'},{MONGO_URI:'mongodb://host.invalid/zemljopis_test'}])
    assert.throws(()=>pokretanje({...prod,...extra},true), /konfiguracija/);
assert(pokretanje({NODE_ENV:'test',ZEMLJOPIS_TEST_MODE:'true'},false).izolovan);
assert(pokretanje({NODE_ENV:'development',MONGO_URI:'mongodb://127.0.0.1:27017/zemljopis_dev?directConnection=true'},true).razvoj);
const dozvola=vm.runInNewContext(deo('const DOZVOLJENI_SOCKET_ORIGINI','const io = new Server')+'socketOriginJeDozvoljen',{rezim:r});
for(const o of [undefined,...r.porekla])assert(dozvola(o));
assert(!dozvola('https://other.invalid'));
const h={};
require('../web-isporuka').zastiti({path:'/uslovi.html'},{setHeader:(k,v)=>h[k]=v},()=>{});
assert.equal(h['X-Frame-Options'],'SAMEORIGIN');
assert.equal(h['X-DNS-Prefetch-Control'],'off');
function hsts(hostname,proto) {
    const headers={};
    require('../web-isporuka').zastiti({hostname,headers:{'x-forwarded-proto':proto}},
        {setHeader:(k,v)=>headers[k]=v},()=>{});
    return headers['Strict-Transport-Security'];
}
assert.equal(hsts('zemljopis.onrender.com','https'),'max-age=300');
assert.equal(hsts('zemljopis.onrender.com','http'),undefined);
assert.equal(hsts('localhost','https'),undefined);
assert.equal(deo("socket.on('prijaviChatPoruku'", "socket.on('traziOnlineIgrace'").match(/returnDocument:\s*'after'/g).length,2);
// Vidljivost se upisuje tek posle provere tipa. Neispravan zahtev ne sme otkriti profil.
assert.match(read('privatnost.js'), /if\s*\(typeof d\.sakrij!=='boolean'[^;\n]*\)\s*odbij\(\);[\s\S]*?sakrivenNaMrezi:d\.sakrij\}.*returnDocument:'after'/);
assert(!/\bnew:\s*true/.test(source+read('privatnost.js')));
let now=0;
const rows=[], output=(...args)=>rows.push(args);
const log=zapisnik({warn:output,error:output,log:output},()=>now);
for(let i=0;i<20;i++)log.error('Obrada',new Error('synthetic-detail'));
assert.equal(rows.length,1);
now=60000;log.error('Obrada');
assert.equal(rows[1][1].ponavljanja,19);
log.warn('Zbir',{gresaka:1,id:'synthetic-detail'});
assert(!JSON.stringify(rows).includes('synthetic-detail'));
assert(!/console\.\w+\(\x60/.test(source));
const rad=radServera(log), app={locals:{},get(url,fn){this[url]=fn}}, mongoose={connection:{readyState:0}};
vm.runInNewContext(deo('app.locals.rad =','app.use(express.static'),{app,rad,mongoose});
function status(url){
    let code;
    app[url]({app},{set(k,v){assert.equal(v,'no-store');return this},status(c){code=c;return this},end(){}});
    return code;
}
async function main(){
    assert.equal(status('/healthz'),204);assert.equal(status('/readyz'),503);
    mongoose.connection.readyState=1;assert.equal(status('/readyz'),204);
    const proces=new EventEmitter(), events=[], s=new EventEmitter();
    s.use=fn=>s.proveri=fn;
    rad.povezi(s);
    let finish;
    s.on('upis',()=>new Promise(r=>{finish=()=>{events.push('upis');r()}}));
    s.emit('upis');
    const done=new Promise(r=>{proces.exit=c=>{events.push(c);r()}});
    rad.signali({proces,io:{close:async()=>events.push('io')},baza:{disconnect:async()=>events.push('db')},
        zaustavi:()=>events.push('stop'),upisi:()=>[],rok:1000});
    proces.emit('SIGTERM');proces.emit('SIGINT');
    assert.equal(status('/readyz'),503);assert.equal(status('/healthz'),204);
    for(const ime of ['pokreniIgru','kviz:traziMec','traziJavnuSobu','potrosiTokenZaSolo','dnevniIzazovPokreni']){
        let error;
        s.proveri([ime,o=>error=o.kod],()=>assert.fail());
        assert.equal(error,'SERVER_PAUZA');
    }
    let passed=0;
    for(const ime of ['posaljiOdgovore','potvrdiSoloPocetak','obnoviVezu'])s.proveri([ime],()=>passed++);
    assert.equal(passed,3);
    await new Promise(r=>setImmediate(r));assert.deepEqual(events,['stop']);
    finish();await done;assert.deepEqual(events,['stop','upis','io','db',0]);
    const slow=radServera(log), p=new EventEmitter(), pending=new Promise(()=>{});
    const end=new Promise(r=>{p.exit=r});
    let closed=false;
    slow.signali({proces:p,io:{close:async()=>{}},baza:{disconnect:async()=>{closed=true}},
        zaustavi(){},upisi:()=>[pending],rok:250});
    p.emit('SIGINT');assert.equal(await end,1);assert(closed);
    console.log('OK 2/70 konfiguracija, porekla, HTTP, logovi, upisi i oba signala');
}
main().catch(e=>{console.error(e.name,e.stack.split('\n').find(x=>x.includes('provera-servera-2.cjs'))?.match(/cjs:\d+/)?.[0]);process.exitCode=1});
