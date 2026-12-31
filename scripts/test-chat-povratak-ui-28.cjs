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
    try{
        const page=await browser.newPage({viewport:{width:320,height:640}});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><body data-tema="grad">
            <span id="meni-chat-pozivi" hidden></span><div class="screen active" id="main-menu"></div><div class="modal-overlay" id="drugi"></div>`);
        for(const f of ['style','chat-pozivi']) await page.addStyleTag({content:read(f+'.css')});
        for(const f of ['pismo','nadimak','onlineigraci','sobaprijatelja','naziv-sobe','chat-zastita','chat-sobe','globalchat','navigacija'])
            await page.addScriptTag({content:read(f+'.js')});
        await page.evaluate(async()=>{
            const ok=(x,t)=>{if(!x)throw Error(t);};
            const q=s=>document.querySelector(s),el=id=>q('#cs-'+id);
            const h={}, dogadjaj=(k,p)=>{for(const f of h[k]||[])f(p);};
            let sada=Date.now(),sacekaj,red=0,clanstvo='a',blok=false,odlozi=false,skriven=false;
            const komande=[];
            Date.now=()=>sada;
            Object.defineProperty(document,'hidden',{get:()=>skriven});
            const promeni=b=>{skriven=b;document.dispatchEvent(new Event('visibilitychange'));CetSobe.pozadina(b);};
            const panel=()=>{window.dispatchEvent(new Event('blur'));sada+=10000;window.dispatchEvent(new Event('focus'));};
            const pauza=ms=>{promeni(true);sada+=ms;promeni(false);};
            if(!crypto.randomUUID) crypto.randomUUID=()=>String(++red);
            window.PodesavanjaManager={postavke:{playerId:'ja'},formatirajTekst:t=>t};
            window.SinhronizacijaManager={generacijaProfila:1};
            const s={id:'s',connected:true,on(k,f){(h[k]??=[]).push(f)},off(){},timeout(){return this},
                emit(k,d,f){
                    const odgovor=x=>f(null,{uspeh:true,sada,...x});
                    if(k==='traziChatStatus'){
                        const potvrda=()=>odgovor({status:{playerId:'ja',pravilaPrihvacena:true,privatneSobe:true,banovan:blok,sada}});
                        if(odlozi){sacekaj=potvrda;return;}
                        return potvrda();
                    }
                    if(k==='chat:brojPoziva')return odgovor({broj:0});
                    if(k==='chat:mojeSobe')return odgovor({moze:true,sobe:[{id:'s',naziv:'Soba',clanova:2,moja:true}]});
                    if(k==='chat:pozivnice')return odgovor({primljene:[],poslate:[]});
                    if(k==='chat:detalji')return odgovor({soba:{id:'s',naziv:'Soba',revizija:1,clanovi:[]}});
                    if(k==='chat:blokade')return odgovor({blokade:[]});
                    if(k==='chat:istorija')return odgovor({sobaId:'s',clanstvo,naziv:'Soba',mozePisati:true,
                        poruke:Array.from({length:25},(_,i)=>({id:'m'+i,red:i+1,ime:'Test',moja:true,tekst:'proba '.repeat(8),
                            poslatoAt:sada-100,isticeAt:sada+86400000}))});
                    komande.push([k,d.zahtevId]);
                }};
            window.Game={socket:s,profilPrijavljen:true};
            const m=SobaPrijateljaManager;
            m.prijatelji=[{playerId:'p',ime:'Љиљан',obostrano:true,oznaka:'p'}];
            m.potvrdeneVeze=()=>true;m.ucitajVeze=()=>{};
            GlobalChatManager.poveziSokete(s);
            const ulaz=()=>GlobalChatManager.proveriIPrikazi();
            const prekid=()=>{s.connected=false;Game.profilPrijavljen=false;dogadjaj('disconnect');};
            const veza=async()=>{s.connected=true;s.id='s'+(++red);Game.profilPrijavljen=true;dogadjaj('podaciProfila',{playerId:'ja'});await Promise.resolve();};
            const upis=(id,v)=>{el(id).value=v;el(id).dispatchEvent(new Event('input'));};
            ulaz();
            for(const ms of [5000,60000,15000]){
                pauza(ms);ok(el('pozivnice'),'lista '+ms);
            }
            panel();ok(el('pozivnice'),'panel');
            const d=q('#cet-sobe');
            const zatvoren=new Promise(resolve=>d.addEventListener('close',resolve,{once:true}));
            window.dispatchEvent(new Event('blur'));d.close();await zatvoren;window.dispatchEvent(new Event('focus'));
            ok(el('pozivnice'),'neočekivano zatvaranje dijaloga');
            el('pozivnice').click();pauza(15000);ok(q('.cs-komande'),'primljene');
            q('.cs-komande').lastChild.click();pauza(5000);
            ok(q('.cs-komande').lastChild.getAttribute('aria-pressed')==='true','poslate');
            el('radnje').firstChild.click();q('.cs-detalji').click();pauza(15000);
            ok(q('.cs-upravljanje'),'detalji');
            el('radnje').firstChild.click();CetZastita.otvoriPodesavanja();pauza(10000);
            ok(el('zastita')?.open,'privatnost');el('zastita').lastChild.click();
            const obrazac=()=>{el('radnje').lastChild.click();upis('ime','Моја соба');upis('upit','lj');el('prijatelji').firstChild.click();};
            obrazac();panel();el('ime').blur();panel();pauza(15000);
            ok(el('ime').value==='Моја соба' && el('upit').value==='lj' && el('broj').textContent==='1/4','nacrt');
            el('napravi').click();prekid();promeni(true);await veza();
            ok(!el('ime') && !CetSobe.otvoreno(),'skriven profil');
            promeni(false);ok(el('ime').value==='Моја соба' && komande.length===1,'bez ponavljanja');
            el('napravi').click();ok(komande[1][1]===komande[0][1],'isti zahtev');
            prekid();m.prijatelji=[];await veza();ok(el('napravi').disabled && el('broj').textContent==='0/4','promena prijateljstva');
            el('radnje').firstChild.click();q('.cs-otvori').click();upis('tekst','poruka');
            const lista=el('poruke');lista.scrollTop=100;lista.dispatchEvent(new Event('scroll'));
            pauza(15000);ok(el('tekst').value==='poruka' && Math.abs(el('poruke').scrollTop-100)<3,'položaj');
            prekid();clanstvo='b';await veza();ok(!el('tekst').value,'drugo članstvo');
            upis('tekst','test');el('naslov').firstChild.click();q('.cs-otvori').click();
            ok(!el('tekst').value,'namerni izlazak iz razgovora');
            upis('tekst','test');pauza(900001);ok(!CetSobe.otvoreno(),'istek');
            ulaz();q('.cs-otvori').click();ok(!el('tekst').value,'istek nacrta');CetSobe.zatvori();
            prekid();ulaz();ok(q('[data-cet-cekanje]'),'offline klik');
            q('#drugi').classList.add('active');await veza();
            ok(q('#drugi.active') && !CetSobe.otvoreno(),'tuđi modal');
            q('#drugi').classList.remove('active');CetSobe.obnoviAkoTreba();ok(el('pozivnice'),'povratak klika');
            prekid();q('[data-cet-cekanje] button').click();await veza();ok(!CetSobe.otvoreno(),'odustajanje');
            prekid();ulaz();dogadjaj('chatStatusAzuriran',{privatneSobe:true,playerId:'ja',pravilaPrihvacena:false});
            ok(q('[data-cet-cekanje]'),'klik pre potvrde pravila');await veza();ok(el('pozivnice'),'klik posle potvrde');
            prekid();odlozi=true;await veza();const kasni=sacekaj;
            prekid();odlozi=false;await veza();kasni();ok(el('pozivnice') && q('dialog[open]')===q('#cet-sobe'),'dva prekida');
            prekid();GlobalChatManager.ocistiSesiju();await veza();ok(!q('#cet-sobe'),'odjava pri prekidu');
            Game.obnovaGoogleZa='ja';ulaz();ok(!CetSobe.otvoreno(),'obnova prijave');
            Game.obnovaGoogleZa=null;CetSobe.obnoviAkoTreba();ok(el('pozivnice'),'potvrđena prijava');
            promeni(true);sada+=900001;promeni(false);ok(!q('#cet-sobe'),'istek namere');
            ulaz();el('radnje').lastChild.click();upis('ime','Bez čuvanja');pauza(900001);ulaz();el('radnje').lastChild.click();
            ok(!el('ime').value,'istek obrasca');el('radnje').firstChild.click();
            prekid();Game.rundaUToku=true;await veza();ok(!q('#cet-sobe'),'meč');
            Game.rundaUToku=false;odlozi=true;CetSobe.obnoviAkoTreba();
            CetSobe.zatvori();sacekaj();ok(!CetSobe.otvoreno(),'kasna potvrda');
            odlozi=false;ulaz();prekid();blok=true;await veza();ok(!q('#cet-sobe'),'zabrana');
            blok=false;ulaz();promeni(true);PodesavanjaManager.postavke.playerId='drugi';promeni(false);
            ok(!q('#cet-sobe') && komande.length===2,'promena naloga');
            const trag=CetSobe.dijagnostika();
            ok(trag.length<=24 && trag.every(x=>Object.keys(x).length===3),'ograničen trag');
        });
        assert.deepEqual(errors,[]);
        console.log('OK privatni čet – povratak i zaštita nacrta');
    }finally{await browser.close();}
}
test().catch(e=>{console.error(e.message.split('\n')[0],e.stack.match(/28.cjs:\d+/)?.[0]);process.exitCode=1;});
