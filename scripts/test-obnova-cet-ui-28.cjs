'use strict';
process.env.NODE_ENV='test';
process.env.ZEMLJOPIS_TEST_MODE='true';
process.env.REGRESIJA_61='browser';
require('./izolacija-61.cjs');
require('./izolacija-55.cjs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const read=f=>require('node:fs').readFileSync(require('node:path').join(__dirname,'../www',f+'.js'),'utf8');
async function proba(){
    const browser=await chromium.launch();
    try{
        const page=await browser.newPage({viewport:{width:360,height:640}});
        page.setDefaultTimeout(3500);
        const greske=[];
        page.on('pageerror',e=>greske.push(e.message));
        await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
            <div class="screen active" id="main-menu"><button><span id="meni-chat">0</span></button></div>`);
        for(const f of ['game','auth','chat-sobe','globalchat'])
            await page.addScriptTag({content:read(f).split('Game.init();')[0]});
        await page.clock.install();
        await page.evaluate(()=>{
            window.zahtevi=[];
            window.greska=true;
            window.PodesavanjaManager={postavke:{playerId:'A',profilTip:'google'},formatirajTekst:t=>t,
                postaviLoginDugmad(){},postaviSetupPoruku(){}};
            window.UIManager={prikaziEkran(){throw Error('Neočekivana promena ekrana');}};
            window.Capacitor={getPlatform:()=> 'android',Plugins:{GoogleAuth:{
                readSession:async()=>({installation:'test',token:'proba'}),writeSession:async()=>{},
                clearSession:()=>{throw Error('Ne briši potvrdu');}
            }}};
            Game.socket={id:'test',connected:true,timeout(){return this;},primeniPodatkeProfila(){},
                emit(k,d,cb){
                    zahtevi.push(k);
                    if(k==='pripremiGoogleSesiju' && greska)return cb(new Error('prekid'));
                    const status={playerId:'A',sada:Date.now(),privatneSobe:true,pravilaPrihvacena:true};
                    cb(null,{uspeh:true,token:'drugi',profil:{playerId:'A',googlePovezan:true},status,
                        sobe:[],sada:Date.now(),broj:0,ukupno:0,privatneSobe:true,moze:true});
                }};
            GlobalChatManager.proveriIPrikazi();
            void GoogleAuthManager.obnoviSesiju(true);
        });
        for(const ms of [1000,2000,4000])await page.clock.fastForward(ms);
        assert.equal(await page.evaluate(()=>zahtevi.filter(x=>x==='pripremiGoogleSesiju').length),4);
        assert.equal(await page.locator('#cs-pozivnice').count(),0);
        await page.evaluate(()=>{greska=false;});
        await page.getByRole('button',{name:/Pokušaj ponovo/}).click();
        await page.waitForSelector('#cs-pozivnice');
        assert.equal(await page.locator('dialog[open]').count(),1);
        assert.equal(await page.locator('[data-cet-cekanje]').count(),0);
        assert.equal(await page.evaluate(()=>zahtevi.filter(k=>k==='chat:mojeSobe').length),1);
        assert.deepEqual(greske,[]);
        console.log('OK 28/70: čekanje četa, ručni nastavak obnove i jedno otvaranje posle potvrde');
    }finally{await browser.close();}
}
proba().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1;});
