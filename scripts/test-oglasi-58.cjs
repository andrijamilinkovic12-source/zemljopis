'use strict';
require('./izolacija-55.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = p => fs.readFileSync(require('node:path').join(__dirname, '..', p), 'utf8');
const ticks = () => new Promise(resolve => setImmediate(resolve));
const signed = id => ({ nagradaDodeljena: true, potvrda: { id, potpis:'synthetic' } });
function storage() {
    const data = new Map();
    return {
        getItem(k) { if (this.blockRead) throw Error(); return data.get(k) ?? null; },
        setItem(k,v) { if (this.full) throw Error(); data.set(k,v); },
        removeItem(k) { if (this.full) throw Error(); data.delete(k); }
    };
}
function setup(localStorage=storage(), sessionStorage=storage()) {
    const sent=[], ok=[], errors=[], jobs=new Map(), elements=new Map();
    let seq=0;
    function timer(fn,ms) { jobs.set(++seq,{fn,ms}); return seq; }
    function fire(ms) {
        const j=[...jobs].find(([,job])=>job.ms===ms);
        assert.ok(j,'Nedostaje tajmer '+ms);
        jobs.delete(j[0]); j[1].fn();
    }
    const document={addEventListener(){},getElementById(k){
        if(!elements.has(k)) elements.set(k,{style:{},classList:{add(){},remove(){}},setAttribute(){}});
        return elements.get(k);
    }};
    const p={playerId:'A'};
    const socket={connected:true,timeout(){return this;},emit(...a){sent.push(a);}};
    const Game={socket};
    const ctx={Game,localStorage,sessionStorage,document,PodesavanjaManager:{postavke:p},
        crypto:{randomUUID:()=> 'synthetic-test'},setTimeout:timer,clearTimeout:k=>jobs.delete(k),
        setInterval:timer,clearInterval:k=>jobs.delete(k),requestAnimationFrame:fn=>fn()};
    const t=vm.runInNewContext(read('www/tokeni.js')+'\nTokeniManager',ctx);
    Object.assign(t,{azurirajPrikaz(){},reklameDostupne:true,sesija:{}});
    const show=(vrsta='mec2',cilj='cilj',tip='rewarded')=>t.prikaziReklamu(tip,{
        vrsta,cilj,onUspeh:o=>ok.push(o),onNeuspeh:e=>errors.push(e)
    });
    function adapter(fn) { t.postaviAdapterReklama({privatnostSpremna:()=>true,prikaziRewarded:fn}); }
    return {t,p,show,fire,document,Game,adapter,ok,errors,sent,socket,localStorage,sessionStorage};
}
async function run() {
    const u=setup();
    assert.equal(u.show(),false);
    let calls=0;
    u.adapter(()=>{calls++;return signed('synthetic-'+calls);});
    assert.equal(u.show('mec2','a','interstitial'),false);
    assert.equal(u.show('mec5'),false);
    u.Game.rundaUToku=true;
    assert.equal(u.show(),false);
    u.Game.rundaUToku=false;
    u.document.hidden=true;
    assert.equal(u.show(),false);
    u.document.hidden=false;
    u.t.adapterReklama.privatnostSpremna=()=>false;
    assert.equal(u.show(),false);
    u.t.adapterReklama.privatnostSpremna=()=>true;
    assert.ok(u.show());
    u.t.adapterReklama.privatnostSpremna=()=>false;
    await ticks();
    assert.equal(calls,0);
    u.t.adapterReklama.privatnostSpremna=()=>true;
    assert.ok(u.show());
    u.Game.rundaUToku=true;
    await ticks();
    u.Game.rundaUToku=false;
    assert.equal(calls,0);
    assert.equal(u.t.reklamaUToku,false);
    for (const v of ['mec2','mec3','token','dnevni']) {
        assert.ok(u.show(v,v));
        assert.equal(u.show(v,v),false);
        await ticks();
        assert.equal(u.t.reklamaUToku,false);
        assert.ok(u.show(v,v));
    }
    assert.equal(calls,4);
    assert.equal(u.t.nagrade().length,4);
    u.t.oporaviNagrade();
    assert.deepEqual(u.sent.map(x=>x[0]),['preuzmiBonusMeca','preuzmiBonusMeca','preuzmiTokenNagradu','dnevniIzazovDuplirajNagradu']);
    assert.deepEqual(u.sent.slice(0,2).map(x=>x[1].mnozilac),[2,3]);
    for (const [, ,ack] of u.sent) ack(Error());
    assert.equal(u.t.nagrade().length,4);
    for(const v of ['mec5','mec10']) {
        const a=setup();
        a.t.upisiRed([{vrsta:v,cilj:'old',potvrda:signed('synthetic-old').potvrda}]);
        assert.ok(a.t.dostupanBonus(v==='mec5'?2:3,'old'));
        a.t.oporaviNagrade();
        assert.equal(a.sent[0][1].mnozilac,Number(v.slice(3)));
    }
    for(const result of [true,{uspeh:true},{nagradaDodeljena:false}, {nagradaDodeljena:true},
        {nagradaDodeljena:true,potvrda:{id:'synthetic-bad',test:true}}, {...signed('short')},
        {nagradaDodeljena:true,potvrda:{id:'synthetic-bad',potpis:''}}]) {
        const a=setup();a.adapter(()=>result);assert.ok(a.show());await ticks();
        assert.equal(a.errors.length,1); assert.equal(a.t.nagrade().length,0);
        assert.equal(a.t.reklamaUToku,false);
    }
    for(const action of ['late','switch','delete','new','offline']) {
        const a=setup();
        let resolve;
        a.adapter(()=>new Promise(r=>resolve=r));
        assert.ok(a.show('token','2026-12-20')); await ticks();
        if(action==='switch'||action==='delete'){
            a.t.odvojiOglas();
            if(action==='delete') a.t.zaboraviNagrade('A');
            a.p.playerId='B';
        } else {
            a.fire(90000);
            assert.equal(a.errors.length,1);
            assert.equal(a.t.reklamaUToku,false);
            if(action==='offline') a.socket.connected=false;
            if(action==='new') {
                a.adapter(()=>new Promise(()=>{}));
                assert.ok(a.show('mec3','nova'));
                await ticks();
            }
        }
        resolve(signed('synthetic-late'));resolve(signed('synthetic-dupe'));await ticks();
        assert.equal(a.ok.length,0);
        assert.equal(a.t.nagrade('A').length,action==='delete'?0:1);
        assert.equal(a.t.nagrade('B').length,0);
        assert.equal(a.sent.length,action==='late'?1:0);
        assert.equal(a.t.reklamaUToku,action==='new');
        if(action==='offline') {a.socket.connected=true;a.fire(15000);assert.equal(a.sent.length,1);}
    }
    for(const mode of ['full','read','both']) {
        let a=setup();
        a.t.upisiRed([{vrsta:'mec5',cilj:'old',potvrda:signed('synthetic-old').potvrda}]);
        a.localStorage.full=true;
        a.localStorage.blockRead=mode==='read';
        a.sessionStorage.full=mode==='both';
        a.adapter(()=>signed('synthetic-new'));
        assert.ok(a.show('dnevni')); await ticks();
        assert.equal(a.ok.length,1);
        if(mode!=='both') a=setup(a.localStorage,a.sessionStorage);
        a.localStorage.full=a.localStorage.blockRead=false;
        assert.equal(a.t.nagrade().length,2);
        a.localStorage.full=true;
        a.t.potvrdiNagradu({id:'synthetic-new'});
        a.localStorage.full=false;
        assert.equal(a.t.nagrade().length,1);
        assert.equal(a.t.nagrade()[0].vrsta,'mec5');
    }
    for(const mode of ['uspeh','prekid','greska','nedostupna','istek','pozadina']) {
        const a=setup();
        a.adapter(()=>{calls++;throw Error();});
        a.t.testReklame=true;a.t.testIshod=mode;
        assert.ok(a.show()); await ticks();
        if(mode==='pozadina') a.document.hidden=true;
        if(mode==='istek') a.fire(90000);
        else if(!['greska','nedostupna'].includes(mode)) a.fire(3000);
        await ticks();
        assert.equal(a.t.reklamaUToku,false);
        assert.equal(a.ok.length,mode==='uspeh'?1:0);
        assert.equal(a.errors.length,mode==='uspeh'?0:1);
    }
    assert.equal(calls,4);
    for(const file of ['game.js','tokeni.js','managers.js','index.html','privatnost.js','sinhronizacija.js','dnevniizazov.js']) {
        assert.ok(read('www/'+file)===read('android/app/src/main/assets/public/'+file),file);
    }
    console.log('OK 58 — četiri mesta, simulacije, prekidi, privatnost, zakašnjenje, oporavak i Android kopije');
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
