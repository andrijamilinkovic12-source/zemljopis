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
        for(const f of ['pismo','nadimak','onlineigraci','sobaprijatelja','naziv-sobe','chat-sobe','globalchat','navigacija'])
            await page.addScriptTag({content:read(f+'.js')});
        await page.evaluate(async()=>{
            window.proveri=(ok,opis)=>{if(!ok)throw Error(opis)};
            window.el=id=>document.getElementById('cs-'+id);
            window.cir=false;
            window.PodesavanjaManager={postavke:{playerId:'ja'},formatirajTekst:t=>cir?SrpskoPismo.prikaz(t):t};
            window.SinhronizacijaManager={generacijaProfila:1};
            window.h={};window.poslato=[];
            window.q=s=>document.querySelector('#cet-sobe '+s);
            window.radnja=a=>q('[data-akcija="'+a+'"]');
            window.sada=500000;
            window.soba={id:'soba',moja:true,naziv:'Đ'.repeat(30),revizija:4,clanova:5,
                clanovi:Array.from({length:5},(_,i)=>({oznaka:String(i+1),nadimak:'Љ'.repeat(19)+i,ja:i===0,vlasnik:i===0}))};
            window.Game={socket:{id:'s',connected:true,on(k,fn){h[k]=fn},timeout(){return this},emit(k,d,f){
                proveri(d.playerId==='ja','profil');
                if(k==='chat:brojPoziva')return f(null,{uspeh:true,broj:0,sada});
                if(k==='chat:mojeSobe')return f(null,{uspeh:true,sada,sobe:[soba]});
                if(k==='chat:detalji'){
                    proveri(d.sobaId==='soba','pogrešna soba');
                    if(window.ceka){window.kasni=f;return}
                    return f(null,{uspeh:true,sada,soba:structuredClone(soba)});
                }
                if(k==='chat:upravljaj'){poslato.push(d);window.ack=f;return}
                throw Error(k);
            }}};
            GlobalChatManager.status={privatneSobe:true,playerId:'ja',pravilaPrihvacena:true};
            CetSobe.povezi(Game.socket);
            window.otvori=()=>{CetSobe.otvori();q('.cs-detalji').click()};
            window.promena=async poruka=>{h['chat:promenaPoziva']({playerId:'ja',poruka});await Promise.resolve()};
            window.posalji=a=>{
                const b=el('potvrdi'),n=poslato.length;
                b.click();b.click();
                proveri(poslato.length===n+1 && poslato[n].akcija===a && poslato[n].potvrda===true &&
                    poslato[n].revizija===soba.revizija && poslato[n].sobaId==='soba',a);
                ack(null,{uspeh:true,poruka:'OK'});
                proveri(q('.cs-detalji') && el('poruka').textContent==='OK','osvežavanje');
            };
            soba.soloRok=sada+86400001+50000;
            CetSobe.otvori();
            proveri(!q('.cs-upozorenje'),'rano upozorenje');
            soba.soloRok=sada+86400000;
            await promena();
            proveri(q('.cs-upozorenje'),'poslednja 24 sata');
            soba.soloRok=null;
            otvori();
            proveri(!radnja('napusti') && document.querySelectorAll('[data-akcija="ukloni"]').length===4,'vlasnik');
            radnja('zatvori').click();q('#cs-radnje button').click();
            proveri(!poslato.length && radnja('ukloni'),'odustani');
            radnja('ukloni').click();
            const stara=el('potvrdi');
            soba.revizija++;
            await promena();stara.click();
            proveri(!poslato.length && !el('potvrdi'),'stara potvrda');
            document.querySelectorAll('[data-akcija="ukloni"]')[2].click();
            proveri(q('.cs-potvrda p bdi').textContent===soba.clanovi[3].nadimak,'cilj');
            posalji('ukloni');
            proveri(poslato[0].oznaka==='4' && poslato[0].protokol===28 && Object.keys(poslato[0]).length===7,'lokalna oznaka');
            otvori();radnja('preimenuj').click();
            const ime=el('novi-naziv');
            ime.value='123';ime.oninput();proveri(el('potvrdi').disabled,'nevažeći naziv');
            ime.value=' Нови клуб ';ime.oninput();posalji('preimenuj');
            proveri(poslato.at(-1).naziv==='Нови клуб','naziv');
            soba.utisan=true;otvori();
            proveri(radnja('preimenuj').disabled,'utišan');
            radnja('ponudi').click();posalji('ponudi');
            proveri(poslato.at(-1).oznaka==='2','ponuđen cilj');
            soba.prenos={oznaka:'2',rok:sada+86400000};soba.ponuda='poslata';
            otvori();proveri(!radnja('ponudi') && q('time').textContent.includes('24:00:00'),'rok');
            radnja('povuci').click();posalji('povuci');
            otvori();radnja('zatvori').click();posalji('zatvori');
            soba.moja=false;soba.ponuda='primljena';soba.clanovi[0].ja=false;soba.clanovi[1].ja=true;
            for(const a of ['prihvati','odbij','napusti']){
                otvori();proveri(!radnja('zatvori') && !radnja('ukloni') && !radnja('preimenuj'),'član');
                radnja(a).click();posalji(a);
            }
            otvori();radnja('prihvati').click();
            const preIsteka=poslato.length;
            const kasnije=performance.now()+86400001;
            Object.defineProperty(performance,'now',{value:()=>kasnije,configurable:true});
            el('potvrdi').click();
            delete performance.now;
            proveri(poslato.length===preIsteka && !el('potvrdi'),'istekla ponuda');
            radnja('prihvati').click();el('potvrdi').click();
            ack(null,{uspeh:false,poruka:'Promena'});
            proveri(el('poruka').textContent==='Promena','odbijen zahtev');
            window.ceka=true;otvori();
            PodesavanjaManager.postavke.playerId='drugi';
            kasni(null,{uspeh:true,sada,soba});
            proveri(!q('.cs-clan'),'odgovor drugom profilu');
            CetSobe.ocistiProfil();
            PodesavanjaManager.postavke.playerId='ja';
            otvori();h.disconnect();kasni(null,{uspeh:true,sada,soba});
            proveri(!CetSobe.otvoreno(),'prekid');
            window.ceka=false;Game.rundaUToku=true;
            await promena('Zatvorena');
            proveri(!CetSobe.otvoreno(),'partija');
            Game.rundaUToku=false;CetSobe.otvori();
            proveri(el('poruka').textContent==='Zatvorena','odložena vest');
            CetSobe.zatvori();
            soba.moja=true;soba.utisan=false;soba.prenos=soba.ponuda=null;
            soba.clanovi[0].ja=true;soba.clanovi[1].ja=false;
        });
        for(const width of [320,390]){
            await page.setViewportSize({width,height:600});
            await page.evaluate(()=>{
                for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                    document.body.dataset.tema=tema;
                    for(window.cir of [false,true]){
                        otvori();
                        proveri(radnja('ukloni').textContent===(cir?'Уклони':'Ukloni'),'pismo');
                        proveri(q('bdi').textContent===soba.naziv,'izvorni naziv');
                        for(const akcija of ['ponudi','zatvori']){
                            for(const b of [el('sadrzaj'),el('radnje'),...document.querySelectorAll('#cet-sobe button')])
                                proveri(b.scrollWidth<=b.clientWidth+1,tema+' '+b.outerHTML.slice(0,60));
                            radnja(akcija).click();
                            proveri(el('radnje').getBoundingClientRect().bottom<=innerHeight,'potvrda');
                            q('#cs-radnje button').click();
                        }
                        CetSobe.zatvori();
                    }
                }
            });
        }
        assert.deepEqual(errors,[]);
        console.log('OK 24/70 UI, 8 radnji i 28 rasporeda');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1});
