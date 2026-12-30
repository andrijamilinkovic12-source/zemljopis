// Bez mreže, pravog audio izlaza, SDK-a oglasa i podataka uređaja.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const citaj = ime => readFileSync(new URL('../www/'+ime+'.js',import.meta.url),'utf8');
const kod = ['podesavanja','tokeni','managers','sinhronizacija','zvuci'].map(citaj).join('\n');
function proba(ceka = false) {
    let ms = 0, id = 0, nastavi;
    const tonovi = [], vrhovi = [], poslovi = new Map(), dogadjaji = {};
    const dodaj = (fn,dt,interval=0) => {
        poslovi.set(++id,{fn,at:ms+dt,interval});
        return id;
    };
    function vreme(dt) {
        const doMs = ms+dt;
        for (;;) {
            const [k,t] = [...poslovi].sort((a,b)=>a[1].at-b[1].at)[0] || [];
            if (!t || t.at>doMs) break;
            ms=t.at;
            if (t.interval) t.at+=t.interval;
            else poslovi.delete(k);
            t.fn();
        }
        ms=doMs;
    }
    class Plejer {
        paused=true; currentTime=0; duration=50; src='lokalno';
        querySelector(){return null}
        addEventListener(t,fn){this[t]=fn}
        pause(){this.paused=true}
        async play(){if(this.greska) throw Error(); this.paused=false}
    }
    class Kontekst {
        state=ceka?'suspended':'running';
        get currentTime(){return ms/1000}
        resume(){return new Promise(ok=>{nastavi=()=>{this.state='running';ok()}})}
        async suspend(){this.state='suspended'}
        createOscillator(){
            return {frequency:{setValueAtTime:hz=>tonovi.push(hz),exponentialRampToValueAtTime(){}},
                connect:n=>n, start(){},stop(){},disconnect(){}};
        }
        createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime:v=>vrhovi.push(v),
            exponentialRampToValueAtTime(){}},connect(){},disconnect(){}}}
    }
    const a=new Plejer(), prikaz={classList:{toggle(){}},getClientRects:()=>[{}]};
    const ekran={isConnected:true,matches:()=>ekran.isConnected};
    const document={hidden:false,addEventListener:(t,f)=>dogadjaji[t]=f,removeEventListener(){},
        querySelector:()=>null, querySelectorAll:q=>q.startsWith('.screen')?[ekran]:[],
        getElementById:k=>k==='bg-music'?a:k==='timer-display'?prikaz:null};
    const window={AudioContext:Kontekst};
    const [p,t,u,s]=vm.runInNewContext(kod+'\n;[PodesavanjaManager,TokeniManager,UIManager,SinhronizacijaManager]',{
        document,window,Audio:Plejer,performance:{now:()=>ms},MutationObserver:class{},
        setTimeout:dodaj,setInterval:(f,d)=>dodaj(f,d,d),
        clearInterval:k=>poslovi.delete(k),clearTimeout:k=>poslovi.delete(k)
    });
    u.prikaziObavestenje=()=>{};
    const gest=()=>dogadjaji.pointerdown({isTrusted:true});
    return {p,t,u,s,a,z:window.Zvuci,gest,tonovi,vrhovi,vreme,ekran,document,window,nastavi:()=>nastavi()};
}
for(let m=0;m<4;m++) for(let e=0;e<4;e++) {
    const {p,a,gest,z,vrhovi}=proba();
    Object.assign(p.postavke,{nivoMuzike:m,nivoEfekata:e});
    await p.upravljajMuzikom();
    gest(); z.pusti('dodir');
    assert.equal(a.paused,!m);
    assert.equal(a.paused?0:a.volume,[0,.14,.30,.48][m]);
    assert.equal(vrhovi[0]??0,.045*[0,.48,1,1.6][e]);
}
const pogledaj=()=>new Promise(ok=>setImmediate(ok));
for(const kasni of [false,true]) {
    const {gest,z,vreme,nastavi,tonovi}=proba(true);
    z.pusti('soba'); gest(); z.pusti('dodir');
    assert.equal(tonovi.length,0);
    vreme(kasni?300:40); nastavi(); await pogledaj();
    assert.equal(tonovi.length,kasni?0:1);
}
{
    const {p,a,vreme}=proba();
    await p.upravljajMuzikom();
    const b=p.audio2;
    b.greska=true; a.currentTime=49; await a.timeupdate();
    a.pause(); a.ended(); assert.equal(a.paused,false); assert.equal(a.currentTime,0);
    b.greska=false; a.currentTime=49; await a.timeupdate();
    vreme(500); assert.equal(a.volume,.15); assert.equal(b.volume,.15);
    vreme(500); assert.ok(a.paused&&!b.paused); assert.equal(b.volume,.30);
    b.currentTime=49; await b.timeupdate(); vreme(1000); assert.ok(!a.paused&&b.paused);
}
{
    const {u,gest,vreme,tonovi}=proba();
    gest();
    for(const n of [6,4,3,9,5,1,0]) {u.azurirajTajmer(n,'timer-display','a'); vreme(1000)}
    assert.deepEqual(tonovi,[698,698]);
    u.azurirajTajmer(1,'timer-display','b'); assert.equal(tonovi.length,4);
    assert.equal(u.zvukPlasmana([],2),'kraj');
    assert.equal(u.zvukPlasmana([{}],2),'poraz');
    assert.equal(u.zvukPlasmana([{}],3),'kraj');
    assert.equal(u.zvukPlasmana([{}, {isMe:true}],3),'pobeda');
}
{
    const {gest,z,tonovi,vreme,ekran}=proba();
    gest(); z.pratiPovratak(); vreme(1); assert.equal(tonovi.length,0);
    z.pratiPovratak(); z.pratiPovratak(); ekran.isConnected=false; vreme(1);
    assert.deepEqual(tonovi,[523,392]);
    z.pusti('pobeda','a'); z.pusti('dodir'); z.pusti('nagrada','b'); z.pusti('vreme','c');
    assert.equal(tonovi.length,6); vreme(670); assert.equal(tonovi.at(-1),698);
    vreme(300); assert.equal(tonovi.at(-1),2349);
    vreme(2000); z.pusti('pobeda','a'); z.pusti('nagrada','b'); assert.equal(tonovi.length,11);
}
{
    const {gest,s,tonovi,vreme}=proba();
    const zahtev=[{kat:'teme',id:'a'}],stanje={riznica:{podaci:{teme:[{id:'a',kupljeno:true}]}}};
    gest(); s.prikaziIshod(zahtev,{}); assert.equal(tonovi.length,0);
    s.prikaziIshod(zahtev,stanje); vreme(1000); s.prikaziIshod(zahtev,stanje);
    assert.equal(tonovi.length,3);
}
for(const greska of [true,false]) {
    const {gest,t,p,a,z,tonovi}=proba();
    await p.upravljajMuzikom(); gest();
    t.azurirajPrikaz=()=>{}; t.dozvoljenPrikazReklame=()=>true;
    p.postavke.playerId='test'; t.reklameDostupne=true;
    t.adapterReklama={prikaziRewarded(){if(greska) throw Error();return {nagradaDodeljena:true,potvrda:{id:'test-zvuk',potpis:'synthetic'}}}};
    assert.ok(t.prikaziReklamu('rewarded',{vrsta:'mec2',cilj:'test'})); assert.ok(a.paused);
    z.pusti('dodir'); assert.equal(tonovi.length,0);
    p.aplikacijaSkrivena=greska;
    await pogledaj(); assert.equal(a.paused,greska); assert.ok(!t.reklamaUToku);
    p.aplikacijaSkrivena=false; await p.upravljajMuzikom(); assert.ok(!a.paused);
}
{
    const {p,a,window,document,z,gest,tonovi}=proba();
    await p.upravljajMuzikom(); gest();
    window.zemljopisZvukPauza=true;
    await p.upravljajMuzikom(); z.pusti('poen'); assert.ok(a.paused);
    assert.equal(tonovi.length,0);
    document.hidden=true; window.zemljopisZvukPauza=false;
    await p.upravljajMuzikom(); assert.ok(a.paused);
    document.hidden=false; await p.upravljajMuzikom(); assert.ok(!a.paused);
    const java=readFileSync(new URL('../android/app/src/main/java/com/zemljopis/app/MainActivity.java',import.meta.url),'utf8');
    assert.match(java,/onPause\(\)\s*\{\s*setGameAudioPaused\(true\)/);
    assert.match(java,/onResume\(\)\s*\{\s*super.onResume\(\);\s*setGameAudioPaused\(false\)/);
    assert.ok(java.includes('zemljopis-zvuk-stanje') && citaj('podesavanja').includes('zemljopis-zvuk-stanje'));
}
{
    const {window,document,z,gest,tonovi,vreme}=proba();
    gest();
    const d={open:true,querySelector:k=>k==='section'?deo:{}};
    const novi=()=>({replaceWith(n){deo=n}});
    let deo=novi();
    document.getElementById=()=>d; document.createElement=novi;
    const chat=vm.runInNewContext(citaj('globalchat')+'\nGlobalChatManager',{document,window});
    chat.panel('A',()=>chat.panel('B'));
    deo.nazad=()=>{delete deo.nazad};
    const nazad=()=>{z.pratiPovratak();d.oncancel({preventDefault(){}});vreme(400)};
    deo.inert=true; nazad(); assert.equal(tonovi.length,0);
    deo.inert=false; nazad(); nazad();
    assert.deepEqual(tonovi,[523,392,523,392]);
}
{
    const {window,document,z,gest,tonovi,vreme}=proba();
    gest();
    const element=()=>({deca:[],append(...a){this.deca.push(...a)},setAttribute(k,v){this[k]=v},
        replaceChildren(){this.deca=[]},showModal(){this.open=true}});
    document.body={...element(),hasAttribute:()=>false}; document.createElement=element;
    const priv=vm.runInNewContext(citaj('privatnost')+'\nPrivatnost',{document,window,
        PodesavanjaManager:{postavke:{playerId:'test'}},Game:{socket:{}}});
    priv.otvori();
    const d=document.body.deca[0], b=t=>d.deca[2].deca.find(x=>x.textContent===t);
    const podstranica=()=>b('Ukloni sa ovog uređaja').onclick();
    const nazad=()=>{z.pratiPovratak();d.oncancel({preventDefault(){}});vreme(400)};
    const posao=podstranica(); nazad(); assert.equal(tonovi.length,0);
    await posao; nazad(); assert.equal(tonovi.length,2);
    await podstranica(); assert.equal(b('Odustani')['data-nazad-zvuk'],'');
    z.pratiPovratak(); await b('Odustani').onclick(); vreme(400);
    assert.deepEqual(tonovi,[523,392,523,392]); assert.ok(d.open);
}
{
    const {window,gest,tonovi,vreme,document}=proba(); gest();
    const dnevni=vm.runInNewContext(citaj('dnevniizazov')+'\nDnevniIzazovManager',{
        window,document,TokeniManager:{vlasnik:'test',potvrdiNagradu(){}}
    });
    const rezultat={x2Preuzet:false};
    Object.assign(dnevni,{datumRezimea:'dan',poslednjiRezultat:rezultat,
        dnevniPodaci:{odigrano:true,datumId:'dan',rezultat},
        azurirajLokalneNagrade(){},snimiStanje(){},osveziDnevniRezultatModal(){}});
    const o={uspeh:true,playerId:'test',datumId:'dan',dukati:10,revizija:1,
        rezultat:{x2Preuzet:true,x2BonusDukata:5}};
    dnevni.obradiDnevniBonus(o,'dan','test',{}); vreme(1000);
    dnevni.obradiDnevniBonus(o,'dan','test',{}); assert.equal(tonovi.length,3);
}
for(const mnozilac of [2,3]) {
    const {window,gest,tonovi,vreme}=proba(); gest();
    const deo=citaj('game').split('    obradiPotvrduBonusa(o,')[1].split('\n    },')[0];
    const igra=vm.runInNewContext('({obradiPotvrduBonusa(o,'+deo+'\n}})',{window,
        PodesavanjaManager:{postavke:{playerId:'test'}},SinhronizacijaManager:{generacijaProfila:1},
        TokeniManager:{},KvartalniNivoManager:{primiMojePodatke(){}},UIManager:{azurirajKonacniBonus(){}}});
    Object.assign(igra,{partijaId:'m',trenutniMod:'multi'});
    const o={uspeh:true,partijaId:'m',playerId:'test',osnovica:2,mnozilac,
        statistika:{sezonskiPojmovi:6,svaVremenaPojmovi:6}};
    const potvrdi=x=>igra.obradiPotvrduBonusa(x,'m','test',{});
    potvrdi({...o,uspeh:false}); assert.equal(tonovi.length,0);
    potvrdi(o); vreme(1000); igra.bonusMeca=null; potvrdi(o); vreme(1000);
    assert.equal(tonovi.length,3);
}
console.log('OK 46 — 16 kombinacija, okidači, pauze, oglasi, dijalozi i bonusi bez audio izlaza');
