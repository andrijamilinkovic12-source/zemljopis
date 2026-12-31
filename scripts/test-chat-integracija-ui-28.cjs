'use strict';
process.env.NODE_ENV='test';
process.env.ZEMLJOPIS_TEST_MODE='true';
process.env.REGRESIJA_61='browser';
require('./izolacija-61.cjs');
require('./izolacija-55.cjs');
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.env.CHAT_MODERATOR_PLAYER_IDS='g';
const {reset,pokreni,soketi,profil,io,ok,call,napravi,udji,pristup,posalji}=require('./test-chat-poruke-25.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'../www',f),'utf8');
async function test(){
    const browser=await chromium.launch(),errors=[];
    reset();
    const servis=pokreni();
    try{
        const page=await browser.newPage({viewport:{width:320,height:620}});
        page.setDefaultTimeout(3500);
        page.on('pageerror',e=>errors.push(e.message));
        const index=read('index.html');
        const deo=(a,b)=>index.slice(index.indexOf(a),index.indexOf(b,index.indexOf(a))+b.length);
        const meni=deo('<button type="button" class="status-field" onclick="GlobalChatManager','</button>');
        const pravila=deo('<div id="chat-rules-modal"','</button>\n            </div>\n        </div>\n    </div>');
        await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
            <body data-tema="grad"><div class="screen active" id="main-menu">${meni}</div>${pravila}`);
        for(const f of ['style','chat-pozivi']) await page.addStyleTag({content:read(f+'.css')});
        for(const f of ['pismo','nadimak','onlineigraci','sobaprijatelja','naziv-sobe','chat-razlozi','chat-zastita','chat-sobe','globalchat','navigacija'])
            await page.addScriptTag({content:read(f+'.js')});
        const zahtevi=[];
        require('mongoose').model('Igrac').findById=async id=>({...profil(id),save:async function(){
            Object.assign(profil(id),{privatniCetPravilaAt:this.privatniCetPravilaAt,privatniCetPravilaVerzija:this.privatniCetPravilaVerzija});
        }});
        const g=profil('g');g.chatPravilaPrihvacenaAt=new Date();delete g.privatniCetPravilaAt;
        const soba=await napravi(['b','g']);await udji('b',soba);
        io.to=id=>({emit:(k,p)=>{
            if(id==='g') page.evaluate(([k,p])=>window.primi?.(k,p),[k,p]).catch(()=>{});
        }});
        await page.exposeFunction('pozovi',async(k,d)=>{
            zahtevi.push(k);
            assert.equal(d.protokol,28);
            return new Promise((resolve,reject)=>{
                const tajmer=setTimeout(()=>reject(Error(k)),2000);
                soketi.g.emit(k,d,r=>{clearTimeout(tajmer);resolve(r);});
            });
        });
        await page.evaluate(()=>{
            window.cir=false;
            window.PodesavanjaManager={postavke:{playerId:'g'},formatirajTekst:t=>cir?SrpskoPismo.prikaz(t):t};
            window.SinhronizacijaManager={generacijaProfila:1};
            window.UIManager={prikaziObavestenje(){throw Error('Neočekivana poruka')}};
            window.h={};
            window.primi=(k,p)=>{for(const f of h[k]||[])f(p)};
            window.Game={socket:{id:'g',connected:true,on(k,f){(h[k]??=[]).push(f)},
                off(k,f){h[k]=f?(h[k]||[]).filter(x=>x!==f):[]},timeout(){return this},
                emit(k,d,f){pozovi(k,d).then(o=>f(null,o));}}};
            GlobalChatManager.poveziSokete(Game.socket);
            GlobalChatManager.poveziSokete(Game.socket);
            document.querySelector('#meni-chat').click();
        });
        await page.waitForSelector('#chat-rules-modal.active',{state:'attached'});
        assert.equal(await page.evaluate(()=>h.chatStatusAzuriran.length),2);
        await page.evaluate(()=>GlobalChatManager.prihvatiPravila());
        await page.waitForSelector('#cs-pozivnice');
        assert.ok(g.privatniCetPravilaAt);
        assert.equal(await page.locator('#main-menu button').getAttribute('title'),'Privatne čet sobe');
        await page.locator('#cs-pozivnice').click();
        await page.locator('.cs-prihvati').click();
        await page.waitForSelector('.cs-otvori');
        const clan=await pristup('a',soba);
        ok(await posalji('a',soba,clan,'Прва порука'));
        await page.waitForFunction(()=>document.querySelector('#meni-chat').textContent==='1');
        await page.locator('.cs-otvori').click();
        await page.waitForSelector('.cs-zapis');
        assert.equal(await page.locator('.cs-zapis p').textContent(),'Прва порука');
        await page.waitForFunction(()=>document.querySelector('#meni-chat').textContent==='0');
        await page.evaluate(()=>{
            primi('novaGlobalnaPoruka',{id:'x',playerId:'x'});
            primi('istorijaChata',[{id:'x'}]);
            if(GlobalChatManager.poruke.length)throw Error('Mešanje kanala');
            CetSobe.zatvori();
        });
        assert.equal(ok(await call('g','brojPoziva',{})).ukupno,0);
        for(const width of [320,390]){
            await page.setViewportSize({width,height:590});
            for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                for(const cir of [false,true]){
                    await page.evaluate(([tema,c])=>{
                        document.body.dataset.tema=tema;window.cir=c;
                        GlobalChatManager.proveriIPrikazi();
                    },[tema,cir]);
                    await page.waitForSelector('.cs-otvori');
                    assert.equal(await page.locator('#main-menu button').getAttribute('title'),cir?'Приватне чет собе':'Privatne čet sobe');
                    await page.evaluate(()=>{
                        const d=document.querySelector('#cet-sobe');
                        if(d.scrollWidth>d.clientWidth+1) throw Error('Širina');
                        CetSobe.zatvori();
                    });
                }
            }
        }
        await page.evaluate(()=>{Game.socket.connected=false;primi('disconnect')});
        assert.equal(await page.evaluate(()=>CetSobe.privatniBrojac()),false);
        assert.ok(!zahtevi.some(k=>k==='traziIstorijuChata'||k==='posaljiGlobalnuPoruku'));
        assert.deepEqual(errors,[]);
        console.log('OK 28/70 UI i server preko izolovanih događaja, 28 rasporeda');
    }finally{servis.zaustavi();await browser.close();}
}
test().catch(e=>{console.error(e.message.split('\n').slice(0,2),e.stack.match(/28.cjs:\d+/)?.[0]);process.exitCode=1});
