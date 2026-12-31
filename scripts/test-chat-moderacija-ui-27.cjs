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
        for(const f of ['pismo','nadimak','onlineigraci','sobaprijatelja','naziv-sobe','chat-razlozi','chat-zastita','chat-sobe','globalchat','navigacija'])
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
            window.sve=[{...zapis(1),oznaka:'tok',tekst:'Љиљан'},zapis(2)];window.radnje=[];
            window.Game={socket:{id:'s',connected:true,on(k,fn){h[k]=fn},timeout(){return this},emit(k,d,f){
                if(k==='traziChatStatus')return f(null,{uspeh:true,status:statusSobe});
                proveri(d.playerId==='ja','profil');
                if(k==='chat:brojPoziva')return f(null,{uspeh:true,broj:0,sada});
                if(k==='chat:mojeSobe')return f(null,{uspeh:true,sada,sobe:[{id:'s',naziv,clanova:2}]});
                if(k==='chat:detalji')return f(null,{uspeh:true,sada,soba:{id:'s',naziv,revizija:3,clanovi:[],idNaziva:'n',clanstvo}});
                if(k==='chat:blokade')return f(null,{uspeh:true,blokade:[{id:'blok',ime:'Име'}]});
                if(k==='chat:predmeti')return f(null,{uspeh:true,predmeti:[{id:'p',vrsta:'poruka',dokaz:'***',razlozi:['Ostalo'],prioritet:2}]});
                if(['chat:blokiraj','chat:prijavi','chat:odblokiraj','chat:odluka'].includes(k)){
                    radnje.push({k,d});return f(null,{uspeh:true,poruka:'OK'});
                }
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
            window.klik=s=>{
                const b=[...document.querySelectorAll('#cet-sobe button')].find(b=>b.textContent===s);
                proveri(b,'nema '+s);b.click();
            };
            window.nazad=()=>q('#cs-zastita > button').click();
            otvori();
            proveri(!q('.cs-moja button'),'sopstvena poruka');
            klik('Opcije');klik('Prijavi');
            proveri(q('#cs-zastita section').querySelectorAll('button').length===8,'razlozi');
            klik('Deljenje ličnih podataka');klik('Potvrdi');
            proveri(radnje[0].d.id==='m1' && !radnje[0].d.tekst,'dokaz određuje server');
            nazad();klik('Opcije');klik('Utišaj na uređaju');nazad();
            proveri(q('.cs-zapis p').textContent==='Utišana poruka','utišavanje');
            klik('Opcije');klik('Uključi prikaz');nazad();
            proveri(q('.cs-zapis p').textContent==='Љиљан','vraćanje');
            klik('Opcije');klik('Blokiraj');klik('Potvrdi');nazad();
            proveri(radnje.at(-1).k==='chat:blokiraj','blokada');
            const prva=sve.shift();
            await promena();
            proveri(!q('[data-red="1"]'),'blokada sa drugog uređaja');
            sve.unshift(prva);await promena();
            proveri(q('[data-red="1"]'),'odblokiranje vraća stariji red');
            el('zupcanik').click();klik('Prijavi naziv sobe');klik('Ostalo');klik('Potvrdi');nazad();
            proveri(radnje.at(-1).d.vrsta==='naziv','naziv');
            CetSobe.zatvori();CetSobe.otvori();klik('Privatnost četa');
            proveri(!q('#cs-zastita').textContent.includes('Pregled prijava'),'neovlašćen');
            klik('Odblokiraj');klik('Potvrdi');nazad();
            proveri(radnje.at(-1).d.id==='blok','odblokiranje');
            GlobalChatManager.status.moderator=true;
            klik('Privatnost četa');klik('Pregled prijava');klik('Ukloni poruku');klik('Potvrdi');nazad();
            proveri(radnje.at(-1).d.mera==='ukloni','odluka');
            CetSobe.zatvori();
        });
        for(const width of [320,390]){
            await page.setViewportSize({width,height:560});
            await page.evaluate(()=>{
                for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                    document.body.dataset.tema=tema;
                    for(window.cir of [false,true]){
                        otvori();klik(cir?'Опције':'Opcije');klik(cir?'Пријави':'Prijavi');
                        const telo=q('#cs-zastita section');
                        proveri(telo.scrollWidth<=telo.clientWidth+1 && q('#cs-zastita').getBoundingClientRect().bottom<=innerHeight,tema);
                        h.disconnect();CetSobe.ocistiProfil();proveri(!document.querySelector('#cs-zastita'),'prekid');
                    }
                }
            });
        }
        assert.deepEqual(errors,[]);
        console.log('OK 27/70 UI, 28 rasporeda');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n').slice(0,4));process.exitCode=1});
