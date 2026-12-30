'use strict';
process.env.NODE_ENV='test';
process.env.ZEMLJOPIS_TEST_MODE='true';
process.env.REGRESIJA_61='browser';
require('./izolacija-61.cjs');
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'../www',f),'utf8');
async function test(){
    const browser=await chromium.launch();
    try {
        const page=await browser.newPage({viewport:{width:320,height:640}});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><body data-tema="grad">
            <span id="meni-chat-pozivi" hidden></span><div class="screen active" id="main-menu"></div>`);
        for(const f of ['style','chat-pozivi'])await page.addStyleTag({content:read(f+'.css')});
        for(const f of ['nadimak','onlineigraci','sobaprijatelja','naziv-sobe','chat-sobe','globalchat','navigacija'])
            await page.addScriptTag({content:read(f+'.js')});
        await page.evaluate(async()=>{
            window.proveri=(ok,opis)=>{if(!ok)throw Error(opis)};
            window.el=id=>document.getElementById('cs-'+id);
            window.badge=document.getElementById('meni-chat-pozivi');
            if(!crypto.randomUUID)crypto.randomUUID=()=>'test-zahtev';
            window.PodesavanjaManager={postavke:{playerId:'ja'},formatirajTekst:t=>t};
            window.SinhronizacijaManager={generacijaProfila:1};
            window.h={};window.poruke=[];
            const ime='Љ'.repeat(20),naziv='Љ'.repeat(30);
            const rok=Date.now()+150000;
            window.pozivi={uspeh:true,sada:Date.now(),rok,broj:1,primljene:[
                {id:'p',naziv,clanova:4,vlasnik:ime,clanovi:[ime,ime,ime,ime],rok}],
                poslate:[{id:'k',naziv,primalac:ime,clanova:1,rok}]};
            window.Game={rundaUToku:true,socket:{id:'s',connected:true,on(k,fn){h[k]=fn},timeout(){return this},emit(k,d,f){
                if(k==='traziOsvezenjePrijatelja')return d(null,{uspeh:true});
                poruke.push({k,d});
                if(k==='chat:brojPoziva')return f(null,{uspeh:true,broj:pozivi.broj,sada:Date.now(),rok});
                if(k==='chat:pozivnice')return f(null,pozivi);
                if(k==='chat:mojeSobe')return f(null,{uspeh:true,broj:pozivi.broj,sada:Date.now(),rok,moze:true,sobe:[
                    {id:'1',moja:true,naziv:'Klub',slobodna:1,clanova:3,pozivanje:true,izuzmi:['d']},
                    {id:'2',moja:false,naziv:'Ekipa',zajednicka:true,clanova:2}]});
                if(k==='chat:odgovori' || k==='chat:pozovi' || k==='chat:napraviSobu'){window.ack=f;return;}
                throw Error(k);
            }}};
            GlobalChatManager.status={privatneSobe:true,playerId:'ja',pravilaPrihvacena:true};
            CetSobe.povezi(Game.socket);
            h['chat:promenaPoziva']({playerId:'ja'});await Promise.resolve();
            proveri(!CetSobe.otvoreno() && !badge.hidden && badge.textContent==='1','samo brojač tokom partije');
            Game.rundaUToku=false;
            window.osoba={playerId:'b',ime:'Њива',obostrano:true,online:false};
            SobaPrijateljaManager.primiSinhronizaciju({playerId:'ja',socketId:'s',prijatelji:[osoba,
                {...osoba,playerId:'d',ime:'Test'}],zahtevi:[],poslati:[]});
            CetSobe.otvori(osoba);
            proveri(poruke.at(-1).d.prijateljId==='b' && el('sadrzaj').textContent.includes('Zajedničke sobe'),'direktan izbor');
            el('radnje').lastChild.click();
            proveri(el('broj').textContent==='1/4' && el('prijatelji').querySelector('[aria-pressed=true]').textContent.includes('Њива'),'unapred izabran');
            el('radnje').firstChild.click();
            el('sadrzaj').querySelector('.cs-pozovi').click();
            proveri(poruke.at(-1).k==='chat:pozovi' && poruke.at(-1).d.sobaId==='1' && poruke.at(-1).d.pozvani[0]==='b','direktan poziv');
            ack(null,{uspeh:true});
            CetSobe.zatvori();CetSobe.otvori();
            el('sadrzaj').querySelector('.cs-pozovi').click();
            proveri(el('prijatelji').children.length===1 && el('broj').textContent==='0/1','već pozvani i kapacitet');
            el('prijatelji').firstChild.click();el('napravi').click();
            proveri(poruke.at(-1).d.pozvani.join(',')==='b','poziv iz sobe');
            ack(null,{uspeh:true});el('pozivnice').click();
            proveri(el('sadrzaj').querySelectorAll('bdi').length===6 && !!el('sadrzaj').querySelector('time'),'pregled grupe');
        });
        for(const width of [320,390]){
            await page.setViewportSize({width,height:640});
            for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                assert.ok(await page.evaluate(t=>{
                    document.body.dataset.tema=t;
                    return [...document.querySelectorAll('#cet-sobe,.cs-lista,.cs-kartica,.cs-komande')].every(d=>
                        d.clientWidth>0 && d.scrollWidth<=d.clientWidth+1);
                },tema),tema+' '+width);
            }
        }
        await page.evaluate(()=>{
            const tabovi=()=>el('sadrzaj').firstChild;
            tabovi().lastChild.click();
            el('sadrzaj').querySelector('.cs-kartica button').click();
            proveri(poruke.at(-1).d.pozivId==='k' && poruke.at(-1).d.akcija==='povuci','povlačenje');
            pozivi.poslate=[];ack(null,{uspeh:true,stanje:'povucena'});
            tabovi().firstChild.click();
            const b=el('sadrzaj').querySelector('.cs-prihvati');b.click();b.click();
            proveri(poruke.filter(p=>p.d.akcija==='prihvati').length===1,'dupli odgovor');
            pozivi.primljene=[];pozivi.broj=0;ack(null,{uspeh:true,stanje:'prihvacena'});
            proveri(badge.hidden && el('pozivnice'),'prihvatanje');
            h.disconnect();
            proveri(badge.hidden && !CetSobe.otvoreno(),'prekid');
        });
        assert.deepEqual(errors,[]);
        console.log('OK 23/70 UI');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1});
