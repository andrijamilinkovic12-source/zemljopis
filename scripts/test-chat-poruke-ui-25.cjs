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
            if(!crypto.randomUUID)crypto.randomUUID=()=>crypto.getRandomValues(new Uint32Array(4)).join('-');
            window.h={};window.slanja=[];window.upiti=[];
            window.q=s=>document.querySelector('#cet-sobe '+s);
            window.sada=1700000000000;window.clanstvo='abc';window.pise=true;
            window.naziv='Љ'.repeat(30);
            window.zapis=red=>({red,id:'m'+red,ime:'Đ'.repeat(20),avatar:'atlas',moja:red%2===0,
                tekst:red===60?'<b>Љиљана</b>':'Ч'.repeat(180),poslatoAt:sada-100,isticeAt:sada+86399900});
            window.sve=Array.from({length:60},(_,i)=>zapis(i+1));
            window.Game={socket:{id:'s',connected:true,on(k,fn){h[k]=fn},timeout(){return this},emit(k,d,f){
                if(k==='traziChatStatus')return f(null,{uspeh:true,status:statusSobe});
                proveri(d.playerId==='ja','profil');
                if(k==='chat:brojPoziva')return f(null,{uspeh:true,broj:0,sada});
                if(k==='chat:mojeSobe')return f(null,{uspeh:true,sada,sobe:[{id:'s',naziv,clanova:2}]});
                if(k==='chat:detalji')return f(null,{uspeh:true,sada,soba:{id:'s',naziv,revizija:3,clanovi:[]}});
                proveri(d.sobaId==='s','soba');
                if(k==='chat:istorija'){
                    upiti.push(d);
                    if(window.odlozi){window.kasni=f;return}
                    if(window.zabrana || (d.clanstvo && d.clanstvo!==clanstvo))
                        return f(null,{uspeh:false,kod:'PRISTUP',poruka:'Nema pristupa'});
                    const deo=sve.filter(p=>p.red<(d.pre??Infinity) && p.red>(d.posle??0));
                    const n=d.posle===undefined?25:75;
                    const rezultat={uspeh:true,sobaId:'s',naziv,clanstvo,sada,prviRed:sve[0]?.red||0,
                        aktivniRedovi:sve.map(p=>p.red),umutanDo:window.umutanDo,
                        mozePisati:pise,poruke:deo.slice(-n),imaJos:deo.length>n};
                    if(window.zadrzi){window.dostavi=()=>f(null,rezultat);return}
                    return f(null,rezultat);
                }
                if(k==='chat:posalji'){slanja.push(d);window.ack=f;return}
                throw Error(k);
            }}};
            window.statusSobe={privatneSobe:true,playerId:'ja',pravilaPrihvacena:true,sada};
            GlobalChatManager.status=statusSobe;
            CetSobe.povezi(Game.socket);
            window.otvori=()=>{CetSobe.otvori();q('.cs-otvori').click()};
            window.upisi=tekst=>{el('tekst').value=tekst;el('tekst').dispatchEvent(new Event('input'))};
            window.signal=(red,izmena={})=>h['chat:novePoruke']({red,playerId:'ja',sobaId:'s',clanstvo,...izmena});
            window.promena=async()=>{h['chat:promenaPoziva']({playerId:'ja'});await Promise.resolve()};
            window.broj=()=>document.querySelectorAll('.cs-zapis').length;
            window.cekanje=ms=>new Promise(f=>setTimeout(f,ms));
            otvori();
            proveri(broj()===25 && el('tekst').maxLength===180 && !upiti[0].clanstvo,'prva stranica');
            proveri(q('[data-red="60"] p').textContent==='<b>Љиљана</b>' && !q('.cs-zapis p b'),'tekst');
            const visina=()=>q('[data-red="36"]').getBoundingClientRect().top;
            const lista=el('poruke');
            lista.scrollTop=20;
            const y=visina();
            el('starije').click();
            proveri(broj()===50 && upiti.at(-1).pre===36 && upiti.at(-1).clanstvo==='abc','starije');
            proveri(Math.abs(visina()-y)<2,'sidro');
            el('starije').click();
            proveri(broj()===60 && el('starije').hidden,'početak');
            const n=upiti.length;
            signal(61,{playerId:'drugi'});signal(61,{sobaId:'druga'});signal(61,{clanstvo:'staro'});signal(60);
            proveri(n===upiti.length,'izolacija događaja');
            sve.push(zapis(61));signal(61);
            proveri(broj()===61 && upiti.at(-1).posle===60 && Math.abs(visina()-y)<2,'poruka bez skoka');
            upisi('Тест');el('posalji').click();el('posalji').click();
            proveri(slanja.length===1 && slanja[0].tekst==='Тест','jedno slanje');
            ack(true);
            proveri(el('poruka').textContent.includes('nije potvrđeno') && el('tekst').value==='Тест','nepotvrđeno');
            el('posalji').click();proveri(slanja[1].zahtevId===slanja[0].zahtevId,'isti pokušaj');
            sve.push(zapis(62));signal(62);
            ack(null,{uspeh:true,sobaId:'s',sada,clanstvo,zapis:sve.at(-1),prviRed:1});
            proveri(broj()===62 && !el('tekst').value && q('[data-red="62"] time').textContent.includes('✓'),'potvrda');
            for(let i=63;i<=80;i++)sve.push(zapis(i));
            sve=sve.slice(-75);signal(80);
            proveri(broj()===75 && !q('[data-red="5"]'),'ograničenje');
            sve[0].isticeAt=sada+60;el('zupcanik').click();
            proveri(q('.cs-clan')===null && !el('poruke') && q('[data-akcija="napusti"]'),'upravljanje');
            q('#cs-radnje button').click();
            proveri(broj()===25,'povratak');
            sve.at(-1).isticeAt=sada+60;await promena();
            el('zupcanik').click();q('#cs-radnje button').click();
            await cekanje(110);proveri(!q('[data-red="80"]'),'istek');
            pise=false;await promena();proveri(el('tekst').disabled && broj()>0,'čitanje');
            pise=true;await promena();
            upisi('Nacrt');el('posalji').click();
            const id=slanja.at(-1).zahtevId;
            Game.socket.connected=false;h.disconnect();CetSobe.ocistiProfil();
            proveri(!CetSobe.otvoreno(),'prekid');
            sve=Array.from({length:75},(_,i)=>zapis(i+36));
            Game.socket.id='s2';Game.socket.connected=true;
            GlobalChatManager.azurirajStanjePisanja=()=>{};
            h.podaciProfila();await Promise.resolve();
            proveri(el('tekst')?.value==='Nacrt' && slanja.length===3 && q('[data-red="81"]'),'oporavak');
            el('posalji').click();proveri(id===slanja.at(-1).zahtevId,'ponavljanje posle prekida');ack(true);
            clanstvo='novo';await promena();
            proveri(!el('tekst') && !broj(),'gubitak članstva');
            otvori();proveri(!el('tekst').value,'novo članstvo');
            upisi('Privatno');window.odlozi=true;signal(111);CetSobe.ocistiProfil();
            kasni(null,{uspeh:true,clanstvo,sobaId:'s',sada,poruke:sve});
            proveri(!broj() && !CetSobe.otvoreno(),'zakašnjeli odgovor');
            window.odlozi=false;otvori();proveri(!el('tekst').value,'brisanje nacrta');
            sve=sve.filter(p=>p.red!==99);await promena();
            proveri(!q('[data-red="99"]') && q('[data-red="100"]'),'brisanje iz sredine');
            window.zadrzi=true;signal(111);
            upisi('Potvrda');el('posalji').click();
            sve.push(zapis(111));ack(null,{uspeh:true,sobaId:'s',sada,clanstvo,zapis:sve.at(-1),prviRed:36});
            const prethodniOdgovor=dostavi;
            prethodniOdgovor();
            proveri(q('[data-red="111"]') && prethodniOdgovor!==dostavi,'stari presek ne briše noviji upis');
            window.zadrzi=false;dostavi();
            proveri(q('[data-red="111"]'),'potvrda tokom čitanja');
            pise=false;window.umutanDo=sada+40;
            GlobalChatManager.primeniStatus({...statusSobe,umutan:true});
            proveri(el('tekst').disabled && broj()>0,'privremeno utišavanje');
            pise=true;window.umutanDo=null;await cekanje(200);
            proveri(!el('tekst').disabled,'istek utišavanja');
            upisi('Stari pokušaj');el('posalji').click();ack(true);
            const preIsteka=slanja.length;
            sada+=86401000;sve=[];await promena();el('posalji').click();
            proveri(!el('tekst').value && slanja.length===preIsteka && broj()===0,'istek ponavljanja');
            sve=[zapis(112),zapis(113)];
            window.odlozi=true;signal(113);kasni(true);
            proveri(!el('ponovi').hidden,'greška istorije');
            window.odlozi=false;el('ponovi').click();
            proveri(el('ponovi').hidden && broj()===2,'ponavljanje istorije');
            upisi('Na čekanju');el('posalji').click();ack(true);
            Game.socket.connected=false;h.disconnect();CetSobe.ocistiProfil();
            sada+=86401000;sve=[zapis(114),zapis(115)];
            Game.socket.id='s3';Game.socket.connected=true;
            h.podaciProfila();await Promise.resolve();
            proveri(!el('tekst').value && el('posalji').disabled,'istekao pokušaj posle prekida');
            el('tekst').focus();
            document.querySelector('#cet-sobe').dispatchEvent(new Event('cancel',{cancelable:true}));
            proveri(el('tekst') && document.activeElement!==el('tekst'),'nazad tastatura');
            CetSobe.zatvori();
        });
        for(const [width,height] of [[320,360],[390,720]]){
            await page.setViewportSize({width,height});
            await page.evaluate(()=>{
                for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                    document.body.dataset.tema=tema;
                    for(window.cir of [false,true]){
                        otvori();
                        proveri(el('posalji').textContent===(cir?'Пошаљи':'Pošalji'),'pismo');
                        proveri(q('.cs-zapis bdi').textContent==='Đ'.repeat(20),'nadimak');
                        for(const b of [el('naslov'),el('poruke'),el('radnje'),q('.cs-zapis')])
                            proveri(b.scrollWidth<=b.clientWidth+1,tema+' '+b.id);
                        proveri(el('radnje').getBoundingClientRect().bottom<=innerHeight && el('poruke').clientHeight>60,'visina');
                        CetSobe.zatvori();
                    }
                }
            });
        }
        assert.deepEqual(errors,[]);
        console.log('OK 25/70 UI, 28 rasporeda');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1});
