// Samo lokalne definicije, memorijski sat i zamene za DOM, grafiku, vezu i bazu.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read = f => readFileSync(new URL('../'+f,import.meta.url),'utf8');
const js = f => read('www/'+f+'.js');
let now=0,seq=0;
const jobs=new Map();
function later(fn,ms){jobs.set(++seq,{fn,at:now+ms});return seq}
function tick(ms){
    const end=now+ms;
    while(jobs.size){
        const [k,j]=[...jobs].sort((a,b)=>a[1].at-b[1].at)[0];
        if(j.at>end)break;
        jobs.delete(k);now=j.at;j.fn(now);
    }
    now=end;
}
const noop=()=>{};
const ctx2=new Proxy({createRadialGradient:()=>({addColorStop:noop})},{get:(t,k)=>t[k]??noop});
function el(){
    const classes=new Set(), events=new Map();
    return {style:{setProperty:noop},dataset:{},isConnected:true,clientWidth:360,clientHeight:640,
        setAttribute:noop,append:noop,replaceChildren:noop,querySelector:el,closest:el,
        appendChild(c){this.child=c},prepend(c){this.child=c},remove(){this.isConnected=false},
        classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k)},
        getContext:()=>ctx2,
        addEventListener(k,f){if(!events.has(k))events.set(k,new Set());events.get(k).add(f)},
        removeEventListener(k,f){events.get(k)?.delete(f)},
        emit(k){for(const f of [...(events.get(k)||[])])f()}};
}
const nodes=new Map(), media=el(),window=el(),document=el(),screen=el();
Object.assign(document,{body:el(),createElement:el,querySelector:s=>s.startsWith('#main-menu')||s==='.screen.active'?screen:null,
    getElementById(k){
        if(['dnevni-rezime-kartica','dnevni-rezime-dalje','antarktik-dolazak-overlay','modal-btn','btn-confirm-yes','btn-confirm-no'].includes(k))return null;
        if(!nodes.has(k))nodes.set(k,el());
        return nodes.get(k);
    }});
const anim=window.Animacije={pauza:false,neaktivna:false,zakloni(_,v){this.pauza=v;window.emit('zemljopis-animacije')}};
function pause(v){anim.neaktivna=v;anim.pauza=v||!!screen.inert;window.emit('zemljopis-animacije')}
const ctx={document,window,Termini:{broj:String},Image:class{},matchMedia:()=>media,performance:{now:()=>now},Date:{now:()=>now},
    requestAnimationFrame:f=>later(f,16),cancelAnimationFrame:k=>jobs.delete(k),setTimeout:later,clearTimeout:k=>jobs.delete(k),
    RiznicaManager:{vratiOpremljeniEfekatId:()=> 'ef_konfete'}};
const load=(f,name)=>runInNewContext(js(f)+'\n'+name,ctx);
const effects=load('efekti-pobede','window.EfektiPobede');
const ids=['ef_konfete','ef_snezna_mecava','ef_munje','ef_vatromet','ef_zvezdana_prasina'];
for(const group of [...ids.map(x=>[x]),[...ids,...ids]]){
    const target=el(),stop=effects.pokreni(target,group.map(efekat=>({efekat})));
    assert.equal(jobs.size,1);tick(32);
    pause(true);assert.equal(jobs.size,0);pause(false);assert.equal(jobs.size,1);
    media.matches=true;media.emit('change');assert.ok(target.child.hidden);
    media.matches=false;media.emit('change');stop();stop();assert.equal(jobs.size,0);
}
assert.equal(effects.pokreni(el(),[{efekat:'ef_nista'}]),undefined);
const ui=ctx.UIManager=load('managers','UIManager');
let stars=0;
window.EfektiPobede={pokreni(){stars++;return noop},pokreniAntarktik:effects.pokreniAntarktik};
ui.prikaziEkran=noop;
for(const n of [0,41,42,42])ui.prikaziKrajTreninga('',n,ids[0],noop,'s'+n);
assert.equal(stars,1);
const daily=load('dnevniizazov','DnevniIzazovManager');
daily.dnevniPodaci={datumId:'d'};
for(const [tacniPojmovi,duplikat] of [[6,false],[7,true],[7,false],[7,false]])
    daily.prikaziRezimeDnevnogIzazova({tacniPojmovi,duplikat});
assert.equal(stars,2);
let naglasci=0;
const msg=document.getElementById('modal-message');
msg.querySelector=()=>({classList:{add(){naglasci++}}});
Object.assign(daily,{napraviRezultatPoruku:()=>'',primeniPismoNaElement:noop,poveziDnevniX2Dugme:noop});
for(const fresh of [false,true,true])daily.osveziDnevniRezultatModal({},'',fresh);
assert.equal(naglasci,1);
const quiz=load('zemljopis-kviz','KvizManager');
for(const k of ['onemoguciUnosRunde','zaustaviTajmer','sakrijPauzuRunde','prikaziSekciju','prikaziCenuDuela',
    'postaviTekst','oznakaIshoda','izvorAvatara','prikaziKrajnjuTabeluRundi'])quiz[k]=noop;
quiz.igracId=()=>1;
document.querySelector=()=>el();
for(const winner of [0,2,1,1]){
    quiz.sobaId='k'+winner;
    quiz.primiKrajMeca({sobaId:quiz.sobaId,pobednikPlayerIds:winner?[winner]:[],nereseno:!winner,testBot:true});
}
assert.equal(stars,3);
const status=document.getElementById('final-bonus-status');
ui.azurirajKonacniBonus({status:'preuzet',bonus:0,ukupno:2});
assert.match(status.className,/vec-preuzet/);
ui.azurirajKonacniBonus({status:'preuzet',bonus:1,ukupno:2});
assert.doesNotMatch(status.className,/vec-preuzet/);

const putnici=load('putnici','window.Putnici');
function map(id,koraci,fail=false){
    const frame=el(),btn=el(),m={getContainer:()=>frame,project:([x,y])=>({x,y}),on:noop,once(k,f){this[k]=f}};
    putnici.naMapi(m,[[0,0],[50,50],[120,80]],'atlas',btn,noop,{id,koraci});
    frame.child.slikaPutnika[fail?'onerror':'onload']();
    return {m,btn,fig:frame.child};
}
let r=map('a',4);tick(400);
pause(true);const pos=r.fig.style.transform;tick(6000);assert.equal(r.fig.style.transform,pos);
pause(false);tick(300);assert.notEqual(r.fig.style.transform,pos);r.m.remove();
r=map('a',4);assert.equal(jobs.size,0);assert.match(r.fig.style.transform,/120px,80px/);
r.btn.emit('click');assert.equal(jobs.size,1);r.m.remove();
r=map('arhiva',4);assert.equal(jobs.size,1);r.m.remove();
r=map('a',5);assert.equal(jobs.size,1);r.m.remove();
r=map('a',6,true);assert.match(r.fig.style.transform,/120px,80px/);assert.ok(r.btn.disabled);r.m.remove();
media.matches=true;r=map('a',7);assert.equal(jobs.size,0);r.m.remove();media.matches=false;
putnici.resetuj();r=map('a',7);assert.equal(jobs.size,1);r.m.remove();assert.equal(jobs.size,0);

// Izvršava se samo rukovalac potvrde, bez učitavanja servera.
const ciklus='2027-Q1', profil={playerId:'A',bazaId:'B'};
const src=read('server.js').split("socket.on('potvrdiProslavuPuta', ")[1].split("\n    });")[0]+'\n}';
let lock=null,done=false;
const Igrac={exists:async()=>!done,async updateOne(q,u){
    assert.equal(q.trofejiPuta,ciklus);assert.equal(q.proslavePuta.$ne,ciklus);
    if(u.$set){
        assert.deepEqual(Object.keys(u.$set),['rezervacijaProslave']);
        const ok=!done&&(!lock||q.$or[2]['rezervacijaProslave.zahtev']===lock.zahtev||lock.do<=now);
        if(ok)lock=u.$set.rezervacijaProslave;
        return {matchedCount:+ok};
    }
    assert.deepEqual(Object.keys(u.$addToSet),['proslavePuta']);
    const ok=!done&&q['rezervacijaProslave.zahtev']===lock.zahtev;
    if(ok)done=true;
    return {modifiedCount:+ok};
}};
const handler=runInNewContext('('+src+')',{Igrac,onlineIgraci:{s:profil},socket:{id:'s'},oznakaKvartala:()=>ciklus,Date:ctx.Date});
const ask=(faza,zahtev='00000000000001',playerId='A')=>new Promise(resolve=>handler({faza,zahtev,playerId,ciklus},resolve));
assert.ok(!(await ask('rezervisi','00000000000001','X')).uspeh);
assert.ok((await ask('rezervisi')).uspeh);
assert.ok((await ask('rezervisi')).uspeh);
assert.ok((await ask('rezervisi','00000000000002')).ponovi);
assert.ok(!(await ask('prikazano','00000000000002')).uspeh);
assert.ok((await ask('prikazano')).uspeh);
assert.ok(!(await ask('prikazano')).uspeh);
assert.ok(!(await ask('rezervisi')).uspeh);
done=false;tick(30001);
assert.ok((await ask('rezervisi','00000000000002')).uspeh);
assert.ok(!(await ask('prikazano')).uspeh);
assert.ok((await ask('prikazano','00000000000002')).uspeh);
document.querySelector=s=>s.startsWith('#main-menu')||s==='.screen.active'?screen:null;
const phases=[];
ctx.SinhronizacijaManager={playerId:'A',generacijaProfila:1,spreman:true};
ctx.Game={socket:{connected:true,timeout(){return this},emit(_,p,cb){
    phases.push(p.faza);cb(phases.length%2?new Error('timeout'):null,{uspeh:true});
}}};
const travel=load('kvartalninivo','KvartalniNivoManager');
travel.statistika={ciklus};travel.zakaziProslavu(ciklus);travel.zakaziProslavu(ciklus);
tick(1600);assert.ok(screen.inert);assert.equal(phases.length,2);
tick(32);tick(800);
assert.deepEqual(phases,['rezervisi','rezervisi','prikazano','prikazano']);
pause(true);tick(8000);assert.ok(screen.inert);pause(false);tick(4899);assert.ok(screen.inert);
tick(1);assert.ok(!screen.inert);assert.equal(jobs.size,0);
let cancelled=0;
travel.prikaziDolazakNaAntarktik(assert.fail,()=>cancelled++,now+25000);
tick(16);travel.prekiniDolazak();tick(6000);
assert.equal(cancelled,1);assert.ok(!screen.inert);assert.equal(jobs.size,0);
console.log('OK 49 — efekti, ishodi, bonusi, putnici, rezervacija i prekidi proslave');
