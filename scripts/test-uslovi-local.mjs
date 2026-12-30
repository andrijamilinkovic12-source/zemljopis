import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {EventEmitter} from 'node:events';
import sift from 'sift';
import modul from '../uslovi.js';
import nacrt from '../www/verzija-uslova.js';

const citaj=f=>readFileSync(new URL('../www/'+f,import.meta.url),'utf8');
assert.equal(nacrt.status,'nacrt');
const prazno=modul.pravila();
assert.equal(prazno.verzija,null);
assert.equal(prazno.nedostaje({}),false);
assert.deepEqual(prazno.zapis({prihvatam:true,verzija:'1.0'}),{});
const izdanje={status:'objavljeno',verzija:'test-1',primena:new Date(0).toISOString()};
const pravila=modul.pravila(izdanje);
const igrac={_id:'1',playerId:'A',dukati:500,tokeni:5,avatar:'atlas'};
const pre=structuredClone(igrac);
const Igrac={
    updateOne:async(q,u)=>{
        if(!sift(q)(igrac)) return {matchedCount:0};
        Object.assign(igrac,u.$set);return {matchedCount:1};
    },
    exists:async q=>sift(q)(igrac)
};
const socket=Object.assign(new EventEmitter(),{id:'s',use(fn){this.provera=fn;}});
const online={s:{bazaId:'1',playerId:'A',cekaUslove:true}};
pravila.povezi(socket,Igrac,online);
const moze=ime=>{let ok=false;socket.provera([ime],()=>ok=true);return ok;};
assert.ok(moze('privatnost') && moze('zatraziGoogleNonce') && moze('odjaviProfil'));
assert.equal(moze('kviz:traziMec'),false);
const prihvati=d=>new Promise(cb=>socket.emit('prihvatiUslove',d,cb));
const da={playerId:'A',prihvatam:true,verzija:'test-1',usloviPrihvaceniAt:0};
for(const d of [null,{...da,playerId:'B'},{...da,verzija:'test-0'},{...da,prihvatam:1},{...da,prihvatam:false}])
    assert.equal((await prihvati(d)).uspeh,false);
assert.deepEqual(igrac,pre);
assert.ok((await prihvati(da)).uspeh);
const vreme=igrac.usloviPrihvaceniAt;
assert.ok(vreme instanceof Date && +vreme>0);
assert.ok((await prihvati(da)).uspeh);
assert.equal(igrac.usloviPrihvaceniAt,vreme);
assert.equal(igrac.chatPravilaPrihvacenaAt,undefined);
assert.equal(pravila.nedostaje(igrac),false);
assert.ok(moze('kviz:traziMec'));
assert.ok(modul.pravila({...izdanje,verzija:'test-2'}).nedostaje(igrac));
assert.deepEqual(igrac,{...pre,usloviPrihvaceniAt:vreme,usloviVerzija:'test-1'});
for(const f of ['uslovi.html','politika-privatnosti.html']){
    const html=citaj(f);
    assert.ok(html.includes('NACRT 1.0') && html.includes('NIJE NA SNAZI'));
    assert.ok(html.includes('href="brisanje.html"'));
    assert.ok(!/https?:\/\//.test(html));
    for(const [,put] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
        const [strana,id]=put.split('#');
        const tekst=strana?citaj(strana):html;
        if(id)assert.ok(tekst.includes('id="'+id+'"'));
    }
}
const index=citaj('index.html');
assert.ok(!index.includes('Nastavkom prihvatate'));
for(const f of ['uslovi.html','politika-privatnosti.html','brisanje.html'])
    assert.equal(index.split('href="'+f+'"').length,3);
const elementi=[];
function element(t){
    const el={tag:t,setAttribute(){},classList:{add(){}},append(){},showModal(){},close(){},remove(){}};
    elementi.push(el);return el;
}
const document={createElement:element,body:element('body'),getElementById:()=>null};
const api=v=>runInNewContext(citaj('pismo.js')+'\n'+citaj('pravni-dokumenti.js')+'\nZemljopisLegal',{document,IzdanjeUslova:v});
const korisnik=api(izdanje);
assert.equal(korisnik.cirilica('Zemljopis – Uslovi korišćenja, Google, JSON, Android'),'Земљопис – Услови коришћења, Google, JSON, Android');
const izbor=korisnik.pitaj('test-1',true);
const polje=elementi.find(e=>e.type==='checkbox'),dugme=elementi.find(e=>e.textContent==='Potvrdi');
assert.equal(polje.checked,false);
assert.equal(dugme.disabled,true);
assert.ok(elementi.some(e=>e.textContent==='Brisanje naloga'));
assert.ok(elementi.some(e=>e.textContent==='Politika privatnosti'));
polje.checked=true;polje.onchange();
assert.equal(dugme.disabled,false);dugme.onclick();
assert.equal((await izbor).prihvatam,true);
elementi.length=0;
const ponovo=korisnik.pitaj('test-1');
assert.equal(elementi.find(e=>e.type==='checkbox').checked,false);
elementi.find(e=>e.textContent==='Odustani').onclick();
assert.equal(await ponovo,null);
elementi.length=0;
const d=api(nacrt).pitaj('1.0');
assert.ok(!elementi.some(e=>e.type==='checkbox'));
elementi.find(e=>e.textContent==='Odustani').onclick();
assert.equal(await d,null);
const dugmePisma={}, link={href:'https://test.invalid/uslovi.html#deo-8',getAttribute:()=> 'uslovi.html#deo-8'};
const cvor={nodeValue:'Zemljopis i privatnost',parentElement:{closest:()=>null}};
let prikazan=false;
const doc={title:'Zemljopis',documentElement:{},getElementById:()=>dugmePisma,
    querySelector:()=>null,querySelectorAll:()=>[link],
    createTreeWalker:()=>({currentNode:cvor,nextNode(){if(prikazan)return false;prikazan=true;return true;}})};
runInNewContext(citaj('pismo.js')+'\n'+citaj('pravni-dokumenti.js'),{document:doc,NodeFilter:{SHOW_TEXT:4},URL,
    location:{href:'https://test.invalid/politika-privatnosti.html?pismo=cirilica'}});
assert.equal(cvor.nodeValue,'Земљопис и приватност');
assert.ok(link.href.endsWith('?pismo=cirilica#deo-8'));
dugmePisma.onclick();
assert.equal(cvor.nodeValue,'Zemljopis i privatnost');
assert.ok(link.href.endsWith('?pismo=latinica#deo-8'));
console.log('OK uslovi');
