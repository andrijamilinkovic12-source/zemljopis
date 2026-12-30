import './izolacija-55.cjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { EventEmitter } from 'node:events';
import klijenti from '../google-konfiguracija.js';
import isporuka from '../web-isporuka.js';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const origin = new URL(JSON.parse(read('capacitor.config.json')).server.url).origin;
assert.ok(origin.startsWith('https://'));
const a='1-test.apps.googleusercontent.com', b='2-test.apps.googleusercontent.com';
const prod={produkcija:true}, env={GOOGLE_CLIENT_ID:a,GOOGLE_CLIENT_IDS:b+','+a};
const log=[], warn=console.warn;
console.warn=x=>log.push(x);
try {
    assert.deepEqual(klijenti({},prod),[]);
    assert.deepEqual(klijenti({GOOGLE_CLIENT_ID:'neispravno'},prod),[]);
    assert.deepEqual(klijenti(env,prod),[a,b]);
    assert.deepEqual(klijenti({GOOGLE_CLIENT_IDS:b+','+a},prod),[b,a]);
    assert.deepEqual(klijenti(env,{}),[]);
    assert.deepEqual(klijenti({...env,GOOGLE_LOCAL_CLIENT_IDS:a},{}),[]);
    assert.deepEqual(klijenti({GOOGLE_LOCAL_CLIENT_IDS:b},{}),[b]);
    assert.deepEqual(klijenti(env,{izolovan:true}),[]);
    assert.ok(log.length===3 && log.every(x=>!x.includes(a) && !x.includes('neispravno')));
} finally { console.warn=warn; }
for (const path of ['/brisanje.html','/google-izbor.html','/google-izbor.html/','/x/google-izbor.html','/google-izbor.js']) {
    const h={}, ok=path==='/google-izbor.html';
    isporuka.zastiti({path},{setHeader:(k,v)=>h[k]=v},()=>{});
    assert.equal(h['X-Frame-Options'],ok?'SAMEORIGIN':'DENY');
    assert.equal(h['Content-Security-Policy'],ok?"frame-ancestors 'self'":"frame-ancestors 'none'");
}
const events = () => {
    const e=new EventEmitter();
    e.addEventListener=e.on;
    e.removeEventListener=e.off;
    return e;
};
const window=events(), location={origin}, veza=Object.assign(events(),{connected:true,id:'s'});
window.top=window;
let frame,dialog,timeout;
const document={body:{append(x){dialog=x;}},createElement(tag){
    const el={style:{},append(){},remove(){this.open=false;},showModal(){this.open=true;}};
    if(tag==='iframe') frame=el.contentWindow={postMessage(d,o){assert.ok(o===origin);this.data=d;}};
    return el;
}};
const web=runInNewContext(read('www/google-web.js')+'\nGoogleWeb',
    {window,location,document,setTimeout:f=>{timeout=f;},clearTimeout(){}});
assert.ok(web.dozvoljeno() && !frame);
location.origin='https://invalid.example';
await assert.rejects(web.izbor(veza,'a',a));
assert.ok(!frame);
location.origin=origin;
const send=(source,data,o=origin)=>window.emit('message',{source,origin:o,data});
const odgovor=(f,n)=>send(f,{tip:'odgovor',nonce:n,token:'synthetic'});
const first=web.izbor(veza,'a',a), old=frame;
await assert.rejects(web.izbor(veza,'b',b));
send(old,{tip:'spreman'},'https://invalid.example');
assert.ok(!old.data);
send(old,{tip:'spreman'});
assert.equal(old.data.nonce,'a');
dialog.oncancel();
await assert.rejects(first,e=>e.otkazano);
const second=web.izbor(veza,'b',a);
send(frame,{tip:'spreman'});
odgovor(old,'b');
odgovor(frame,'a');
assert.ok(dialog.open);
odgovor(frame,'b');
assert.equal((await second).idToken,'synthetic');
assert.ok(!dialog.open);
for(const stop of [()=>timeout(),()=>web.odjava(),()=>veza.emit('disconnect')]) {
    const p=web.izbor(veza,'c',a);
    stop();
    odgovor(frame,'c');
    await assert.rejects(p);
    assert.equal(window.listenerCount('message')+veza.listenerCount('disconnect'),0);
}
for(const nonce of ['jedan','dva']){
    let script,callback,broj=0;
    const out=[], parent={postMessage(d,o){assert.ok(o===origin);out.push(d);}};
    const w=events();
    w.google={accounts:{id:{initialize(d){
        broj++; assert.equal(d.auto_select,false); assert.equal(d.nonce,nonce); callback=d.callback;
    },renderButton(){}}}};
    runInNewContext(read('www/google-izbor.js'),{window:w,location,parent,top:parent,
        document:{createElement:()=>({}),head:{append:s=>{script=s;}},getElementById:()=>({replaceChildren(){}})}});
    const e={source:parent,origin,data:{tip:'izbor',nonce,webId:a}};
    w.emit('message',{...e,source:{}});
    w.emit('message',{...e,origin:'https://invalid.example'});
    assert.ok(!script);
    w.emit('message',e);
    script.onload();
    w.emit('message',e);
    assert.equal(w.listenerCount('message'),0);
    callback({credential:'synthetic'}); callback({credential:'late'});
    assert.equal(broj,1);
    assert.equal(out.length,2);
    assert.equal(out[1].token,'synthetic');
}
console.log('OK 60 konfiguracija, poreklo, zaglavlja, GIS i životni ciklus');
