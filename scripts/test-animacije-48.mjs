// Virtuelni sat, DOM i životni ciklus. Bez pokretanja aplikacije ili mreže.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read = f => readFileSync(new URL('../www/'+f, import.meta.url),'utf8');
const js = f => read(f+'.js');
const html = read('index.html');
let now=0, id=0;
const jobs=new Map();
function later(fn,ms) { jobs.set(++id,{fn,time:now+ms}); return id; }
function tick(ms) {
    const end=now+ms;
    while (jobs.size) {
        const [key,job]=[...jobs].sort((a,b)=>a[1].time-b[1].time)[0];
        if (job.time>end) break;
        now=job.time;
        jobs.delete(key);
        job.fn();
    }
    now=end;
}
function element(...names) {
    const classes=new Set(names), listeners={};
    return {
        dataset:{},style:{setProperty(k,v){this[k]=v}},
        classList:{add:(...a)=>a.forEach(k=>classes.add(k)),remove:(...a)=>a.forEach(k=>classes.delete(k)),
            contains:k=>classes.has(k),toggle:(k,on)=>on?classes.add(k):classes.delete(k)},
        setAttribute(k,v){this[k]=v},querySelector:()=>null,
        addEventListener(k,fn){listeners[k]=fn},removeEventListener(k){delete listeners[k]},
        emit(k,e={}){listeners[k]?.({target:this,...e})}
    };
}
const room=element('room-door'), doors=element(), left=element('door-left'), quiz=element();
doors.querySelector=()=>left;
const motion={matches:false};
const window=Object.assign(element(),{matchMedia:()=>motion,dispatchEvent(e){this.emit(e.type)}});
const document=Object.assign(element(),{
    body:element(),createElement:()=>element(),
    getElementById:k=>k==='door-transition'?doors:k==='kviz-match-intro'?quiz:k.endsWith('-intro-overlay')?room:null,
    querySelectorAll:s=>s==='.door-overlay'?[room,doors]:[],
    querySelector:s=>s.includes('#kviz-match-intro:is(.is-active,.is-closing)') &&
        ['is-active','is-closing'].some(k=>quiz.classList.contains(k)) ? quiz :
        s==='.screen.active'?{id:'zemljopis-kviz-screen',querySelector:()=>null}:null
});
let ad=false;
const ctx={window,document,Event,PodesavanjaManager:{zvukPauziran:()=>ad},
    setTimeout:later,clearTimeout:k=>jobs.delete(k),
    requestAnimationFrame:fn=>later(fn,16),cancelAnimationFrame:k=>jobs.delete(k),
    MutationObserver:class {constructor(fn){this.fn=fn} observe(el){el.changed=this.fn} takeRecords(){return []}}
};
runInNewContext(js('animacije'),ctx);
const a=window.Animacije;
const rooms=['globalchat','kvartalninivo','onlineigraci','podesavanja','riznica','sobaprijatelja',
    'tokeni','toplista','trofeji','zemljopis-kviz','dnevniizazov'];
for(const reduced of [false,true]) for(const name of rooms) {
    motion.matches=reduced;
    const src=js(name);
    const method=src.match(/prikaziIntro: function[\s\S]*?\n    \},/)[0];
    const owner=runInNewContext('({'+method+'})',ctx);
    owner.introTrajanjeMs=Number(src.match(/introTrajanjeMs: (\d+)/)[1]);
    owner.dnevniPodaci={};
    const daily=name==='dnevniizazov', fast=['tokeni','onlineigraci'].includes(name);
    const duration=daily?3820:reduced?(fast?2:420):name==='zemljopis-kviz'?1800:5200;
    const exit=daily||!reduced?420:fast?1:160;
    const calls=[], start=now;
    const show=()=>calls.push(now-start);
    const enter=()=>daily?owner.prikaziIntro(duration,show,show):owner.prikaziIntro(show);
    enter(); enter();
    const prop=method.match(/'(--[\w-]+-intro-ms)'/)[1];
    assert.ok(html.includes('var('+prop+','));
    assert.equal(room.style[prop],(fast&&reduced?1:duration)+'ms',name);
    tick(duration-1);
    assert.deepEqual(calls,[duration-exit],name);
    tick(1);
    assert.equal(room['aria-hidden'],'true');
    if(daily) assert.deepEqual(calls,[duration-exit,duration]);
    assert.equal(jobs.size,0);
}
motion.matches=false;
const owner={introTrajanjeMs:5200};
let count=0;
const enter=()=>a.soba(owner,room,'--test',()=>count++);
enter(); tick(4780); a.resetuj(); enter(); tick(450);
assert.equal(room.classList.contains('closing'),false);
assert.equal(room.classList.contains('active'),true);
owner.sesija={}; tick(5200);
assert.equal(count,1);
a.soba(owner,null,'--test',()=>count++); a.resetuj(); tick(5200);
assert.equal(count,1);
const board=element(),footer=element();
board.querySelector=()=>footer;
a.tabla(board); tick(1180);
footer.emit('animationend',{animationName:'drugo'});
assert.ok(board.classList.contains('game-mode-entry-soft'));
tick(80); footer.emit('animationend',{animationName:'gameModeSoftEnter'});
assert.ok(!board.classList.contains('game-mode-entry-soft'));
a.tabla(board); tick(1200); a.tabla(board); tick(200);
assert.ok(board.classList.contains('game-mode-entry-soft'));
tick(1200); assert.ok(!board.classList.contains('game-mode-entry-soft'));

room.classList.add('active');room.changed();
assert.equal(a.pauza,false);
room.emit('transitionend',{target:left,propertyName:'transform'});
assert.equal(a.pauza,true);
assert.equal(a.neaktivna,false);
ad=true;room.classList.add('closing');room.changed();
assert.equal(a.pauza,true);
assert.equal(a.neaktivna,true);
window.zemljopisZvukPauza=true;ad=false;a.osvezi();
assert.equal(a.pauza,true);
window.emit('pagehide');window.zemljopisZvukPauza=false;window.emit('zemljopis-zvuk-stanje');
assert.equal(a.pauza,true);
window.emit('pageshow');assert.equal(a.pauza,false);
document.hidden=true;document.emit('visibilitychange');assert.equal(a.pauza,true);
document.hidden=false;document.emit('visibilitychange');assert.equal(a.pauza,false);

const ui=runInNewContext(js('managers')+'\nUIManager',ctx);
ui.podesiTranzicijuVrata=ui.zaustaviProslavu=()=>{};
for(const reduced of [false,true]) for(const mod of ['solo','multi']) {
    motion.matches=reduced;
    const start=now,slide=reduced?150:1100,total=mod==='multi'?5700:reduced?1050:4250;
    const calls=[],mark=()=>calls.push(now-start);
    ui.pokreniTranzicijuVrata(mark,mark,{mod});
    ui.pokreniTranzicijuVrata(mark,mark,{mod});
    tick(slide);left.emit('transitionend',{propertyName:'transform'});
    tick(total-slide);left.emit('transitionend',{propertyName:'transform'});
    assert.deepEqual(calls,[slide,total]);
    assert.equal(jobs.size,0);
}
ui.pokreniTranzicijuVrata(assert.fail,assert.fail);
ui.resetujSesiju();tick(7000);assert.equal(jobs.size,0);
const k=runInNewContext(js('zemljopis-kviz')+'\nKvizManager',ctx);
Object.assign(k,{postaviTekst(){},osveziUvodMeca(){},serverSada:()=>0,pocetakMecaAt:3200,
    zatraziIzlazak(){count++}});
ctx.KvizManager=k;
runInNewContext(js('navigacija'),ctx);
k.prikaziUvodMeca();k.prikaziUvodMeca();
window.zemljopisNazad();k.sakrijUvodMeca();tick(200);k.sakrijUvodMeca();
document.emit('keydown',{key:'Escape',preventDefault(){}});
assert.equal(count,1);tick(30);k.sakrijUvodMeca();window.zemljopisNazad();
assert.equal(count,2);

// Stvarni izbor scene uz simulirano dekodiranje i izlaze šest platna i APNG-a.
{
    const menu=element('active'),body=element(),media=Object.assign(element(),{matches:false});
    let active=null,apng=null,release;
    const w=Object.assign(element(),{matchMedia:()=>media,Animacije:{pauza:false},AssetPreloader:{poster:x=>x}});
    for(const [name,key] of Object.entries({Drzava:'drzava',Grad:'grad',Reka:'okean',Planina:'planina',Predmet:'predmet',Zivotinja:'zivotinja'})) {
        w[name+'LiveCanvas']={show(){active=key;return true},hide(){active=null}};
    }
    Object.assign(body,{clientWidth:800,clientHeight:800,append(){},appendChild(el){el.isConnected=true;apng=el}});
    body.dataset.tema='grad';
    const d=Object.assign(element(),{body,getElementById:k=>k==='main-menu'?menu:null,
        createElement:()=>Object.assign(element(),{getAttribute(k){return this[k]},removeAttribute(k){delete this[k]},
            remove(){this.isConnected=false;if(this===apng)apng=null}})});
    const flush=()=>new Promise(resolve=>setImmediate(resolve));
    runInNewContext(js('theme-live-png'),{...ctx,window:w,document:d,ResizeObserver:class{observe(){}},
        Image:class {decode(){if(this.src==='grad' && !release)return new Promise(r=>release=r)}}});
    body.dataset.tema='planina';body.changed();await flush();release();await flush();
    assert.equal(active,'planina');
    for(const t of ['drzava','grad','planina','okean','zivotinja','predmet','biljka']) {
        body.dataset.tema=t;body.changed();await flush();
        const live=()=>apng?'biljka':active;
        assert.equal(live(),t);
        w.Animacije.pauza=true;w.emit('zemljopis-animacije');assert.equal(live(),null);
        assert.equal(body.dataset.scena,t);
        w.Animacije.pauza=false;w.emit('zemljopis-animacije');assert.equal(live(),t);
        media.matches=true;media.emit('change');assert.equal(live(),null);
        media.matches=false;media.emit('change');assert.equal(live(),t);
    }
}
assert.doesNotMatch(js('game'),/login-ready|postaviSetupPoruku\(""\)/);
assert.match(read('style.css'),/prefers-reduced-motion: reduce\) \{\s*#splash-screen :is\(\.splash-logo,[^}]*animation: none;\s*opacity: 1;/);
for(const script of ['splash-live','theme-live-png','clay-props']) {
    assert.match(js(script),/zemljopis-animacije/);
    assert.match(js(script),/Animacije\?\.pauza/);
}
assert.equal(jobs.size,0);
console.log('OK 48 — 7 tema, 11 ulaza × 2, vrata partije, tabla, kviz, promene sesije, pauze i početni ekran');
