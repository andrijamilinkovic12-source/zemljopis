// Klijent bez mreže. Pozivi Android mosta i vreme su kontrolisani.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {setImmediate as krug} from 'node:timers/promises';
const tekst=f=>readFileSync(new URL('../www/'+f+'.js',import.meta.url),'utf8');
const kod=tekst('game').split('Game.init();')[0]+'\n'+tekst('auth')+'\n[Game,GoogleAuthManager]';
function napravi(){
    let token='proba',tajmer,dugme;
    const r={odjave:0,brisanja:0,otvaranja:0,primene:0,prijave:0,cekanja:[],pozivi:[],ekrani:[]};
    const plugin={
        async readSession(){return {installation:'test',token}},
        async writeSession(d){assert.equal(d.previous,token);token=d.token;},
        async clearSession(d){assert.equal(d.previous,token);r.brisanja++;token=null;}
    };
    const pm={postavke:{playerId:'A',profilTip:'google'},postaviLoginDugmad:x=>r.blokada=x,
        postaviSetupPoruku(){},zavrsiOdjavu(){r.odjave++;}};
    const [g,auth]=runInNewContext(kod,{
        window:{location:{},Capacitor:{getPlatform:()=> 'android',Plugins:{GoogleAuth:plugin}}},
        document:{getElementById:()=>null,body:{appendChild(el){dugme=el;}},
            createElement:()=>({style:{},setAttribute(){},remove(){dugme=null;}})},
        setTimeout(fn,ms){r.cekanja.push(ms);tajmer=fn;return fn;},
        clearTimeout(fn){if(fn===tajmer)tajmer=null;},
        CetSobe:{obnoviAkoTreba(){r.otvaranja++;},pozadina(x){r.skriven=x;}},
        PodesavanjaManager:pm,UIManager:{prikaziEkran:x=>r.ekrani.push(x)},
        localStorage:{getItem:()=>null}
    });
    g.socket={id:'prva',connected:true,timeout(){return this;},primeniPodatkeProfila(){r.primene++;},
        emit(k,d,cb){
            r.pozivi.push(k);
            if(r.greska?.(k,cb))return;
            if(k==='pripremiGoogleSesiju'){
                assert.equal(d.token,token);
                cb(null,{uspeh:true,token:token+'1'});
            }else if(k==='potvrdiGoogleSesiju'){
                assert.equal(d.token,token);
                cb(null,{uspeh:true,profil:{playerId:'A',googlePovezan:true}});
            }else assert.fail(k);
        }};
    return Object.assign(r,{g,pm,auth,plugin,dugme:()=>dugme,tajmer:()=>tajmer});
}
const prekid=(_,cb)=>{cb(new Error('prekid'));return true;};
async function nastavi(r){await krug();assert.ok(r.tajmer());r.tajmer()();}
for(const faza of ['pripremiGoogleSesiju','potvrdiGoogleSesiju']){
    const r=napravi();
    r.greska=(k,cb)=>k===faza && prekid(k,cb);
    const posao=r.auth.obnoviSesiju(true);
    await r.auth.obnoviSesiju(true);
    await nastavi(r);r.greska=null;
    await posao;
    assert.deepEqual(r.cekanja,[1000]);
    assert.deepEqual([r.odjave,r.brisanja,r.primene,r.otvaranja,r.blokada],[0,0,1,1,false]);
    assert.deepEqual(r.ekrani,[]);
}
{
    const r=napravi();
    r.greska=prekid;
    const posao=r.auth.obnoviSesiju(true);
    for(let i=0;i<3;i++)await nastavi(r);
    await posao;
    assert.deepEqual(r.cekanja,[1000,2000,4000]);
    assert.deepEqual([r.pozivi.length,r.brisanja,r.odjave,r.otvaranja,r.g.profilPrijavljen],[4,0,0,0,false]);
    assert.deepEqual(r.ekrani,[]);
    r.greska=null;r.dugme().onclick();await krug();
    assert.equal(r.otvaranja,1);
    assert.equal(r.dugme(),null);
}
for(const izmena of ['odjava','drugiProfil','prekid']){
    const r=napravi();
    r.greska=prekid;
    const posao=r.auth.obnoviSesiju(true);
    await krug();
    if(izmena==='odjava') r.pm.odjavaUToku=true;
    if(izmena==='drugiProfil') r.pm.postavke.playerId='B';
    if(izmena==='prekid') r.g.socket.connected=false;
    r.auth.prekiniCekanjeObnove();
    await posao;
    assert.equal(r.tajmer(),null);
    assert.deepEqual([r.pozivi.length,r.otvaranja,r.odjave,r.brisanja],[1,0,0,0]);
}
for(const kvar of [false,true]){
    const r=napravi();
    if(kvar)r.plugin.clearSession=async()=>{r.brisanja++;throw Error('skladište');};
    r.greska=(k,cb)=>{cb(null,{uspeh:false,kod:'PONOVNA_PRIJAVA'});return true;};
    await r.auth.obnoviSesiju(true);
    assert.deepEqual([r.odjave,r.brisanja,r.otvaranja,r.cekanja.length],[1,1,0,0]);
}
{
    const r=napravi();
    r.g.obradjenGoogle={veza:r.g.socket,id:'A',socketId:'prethodna'};
    r.g.dokazVeze='staro';
    r.greska=(k,cb)=>{cb(null,{uspeh:false,kod:'PONOVNA_PRIJAVA'});return true;};
    await r.auth.obnoviSesiju(true);
    assert.equal(r.g.profilPrijavljen,false);
    assert.equal(r.odjave,1);
}
{
    const r=napravi();
    r.greska=(k,cb)=>{
        if(k!=='potvrdiGoogleSesiju')return false;
        r.g.dokazVeze='potvrdjeno';
        r.g.obradjenGoogle={veza:r.g.socket,socketId:r.g.socket.id,id:'A'};
        return prekid(k,cb);
    };
    await r.auth.obnoviSesiju(true);
    assert.deepEqual([r.g.profilPrijavljen,r.cekanja.length,r.primene,r.otvaranja],[true,0,0,1]);
}
{
    const r=napravi();
    r.g.preuzmiOdlozenMec=()=>true;
    await r.auth.obnoviSesiju(true);
    assert.equal(r.otvaranja,0);
    r.g.javiPozadinu(true);assert.equal(r.skriven,true);
    r.g.javiPozadinu(false);assert.equal(r.skriven,false);
}
console.log('OK 28/70: obnova u obe faze, rokovi, odjava, promena profila, izgubljena potvrda, prioritet meča');
