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
            <span id="meni-chat">0</span><span id="meni-chat-pozivi" hidden></span><div class="screen active" id="main-menu"></div>`);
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
            window.meni=document.getElementById('meni-chat');
            window.cekaj=ms=>new Promise(f=>setTimeout(f,ms));
            window.citanja=[];window.v=0;window.aktivnost=sada;window.broj=110;window.zbirovi=0;
            window.novo=Array.from({length:40},(_,i)=>i+1);
            window.sve=novo.map(red=>({red,id:String(red),ime:'Љ'.repeat(20),moja:red===3,
                tekst:'Đ'.repeat(60),poslatoAt:sada,isticeAt:sada+80000}));
            novo=novo.filter(i=>i!==3);
            window.statusClana='online';
            window.Game={socket:{id:'s',connected:true,on(k,fn){h[k]=fn},timeout(){return this},emit(k,d,f){
                proveri(d.playerId==='ja','profil');
                const o={uspeh:true,sada,ukupno:broj,broj:2,verzijaCitanja:v};
                if(k==='chat:brojPoziva'){zbirovi++;if(window.zadrzi){window.zakasneli=()=>f(null,o);return}return f(null,o)}
                if(k==='chat:mojeSobe')return f(null,{...o,sobe:[{id:'s',naziv:'Њ'.repeat(30),moja:true,
                    clanova:3,aktivnost,neprocitane:novo.length}]});
                if(k==='chat:detalji')return f(null,{...o,soba:{id:'s',moja:true,naziv:'Соба',revizija:1,
                    clanovi:[{oznaka:'1',ja:true,vlasnik:true,nadimak:'A'},
                    {oznaka:'2',nadimak:'B',status:statusClana},{oznaka:'3',nadimak:'C'}]}});
                proveri(d.sobaId==='s','soba');
                if(k==='chat:istorija'){
                    upiti.push(d);
                    const deo=d.odPrve?sve.slice(0,25):sve.filter(p=>p.red>d.posle);
                    return f(null,{...o,sobaId:'s',naziv:'Њ'.repeat(30),clanstvo,mozePisati:true,prviRed:1,
                        imaNovijih:!!d.odPrve,neprocitaniRedovi:[...novo],poruke:deo});
                }
                if(k==='chat:procitaj'){
                    proveri(d.clanstvo===clanstvo && d.redovi.length>0,'članstvo');
                    citanja.push(d.redovi);
                    novo=novo.filter(i=>!d.redovi.includes(i));
                    return f(null,{...o,sobaId:'s',clanstvo,neprocitaniRedovi:[...novo],verzijaCitanja:++v});
                }
                throw Error(k);
            }}};
            GlobalChatManager.status={playerId:'ja',privatneSobe:false};
            CetSobe.povezi(Game.socket);
            h['chat:promenaPoziva']({playerId:'ja'});await Promise.resolve();
            proveri(meni.textContent==='0' && !CetSobe.privatniBrojac(),'globalni režim');
            GlobalChatManager.status.privatneSobe=true;
            CetSobe.otvori();
            proveri(meni.textContent==='99+' && meni.classList.contains('nove-poruke') && CetSobe.privatniBrojac(),'zbir');
            proveri(document.getElementById('meni-chat-pozivi').textContent==='2','pozivnice');
            proveri(q('.cs-aktivnost span').textContent==='39','broj sobe');
            const prikaz=()=>q('.cs-aktivnost').firstChild.textContent;
            proveri(/^\d\d:\d\d$/.test(prikaz()),'danas');
            aktivnost=sada-86400000;CetSobe.lista();proveri(prikaz()==='Juče','juče');
            aktivnost=null;CetSobe.lista();proveri(prikaz()==='Bez poruka','bez vremena');
            aktivnost=sada;
            q('.cs-detalji').click();
            proveri(CetSobe.pratiDetalje() && q('[data-oznaka="2"]').textContent.includes('Dostupan') &&
                q('[data-oznaka="3"]').textContent==='Član','privatnost');
            statusClana='zauzet';h.promenaDostupnosti();await cekaj(220);
            proveri(q('[data-oznaka="2"]').textContent.includes('Zauzet'),'osvežavanje statusa');
            q('[data-akcija="zatvori"]').click();h.promenaDostupnosti();await cekaj(220);
            proveri(!CetSobe.pratiDetalje() && el('potvrdi'),'potvrda');
            q('#cs-radnje button').click();q('#cs-radnje button').click();
            q('.cs-otvori').click();
            proveri(upiti[0].odPrve && upiti[1].posle===25 && upiti[1].clanstvo===clanstvo &&
                document.querySelectorAll('.cs-zapis').length===40,'dopuna');
            const sloj=document.createElement('div');
            sloj.style.cssText='position:fixed;inset:0;background:black;z-index:99999';
            document.querySelector('#cet-sobe').append(sloj);
            await cekaj(420);
            proveri(!citanja.length,'prekriveno');
            sloj.remove();
            proveri(!el('skoci').hidden && q('.cs-granica').getBoundingClientRect().top>=el('poruke').getBoundingClientRect().top-1,'prva');
            Game.rundaUToku=true;
            broj=0;const z=zbirovi;
            for(let i=0;i<8;i++)h['chat:novePoruke']({playerId:'ja',sobaId:'s',red:41,clanstvo});
            await cekaj(1000);
            proveri(!citanja.length && upiti.length===2 && zbirovi===z+1,'partija');
            proveri(meni.textContent==='0' && !meni.classList.contains('nove-poruke'),'nula');
            Game.rundaUToku=false;
            document.dispatchEvent(new Event('visibilitychange'));
            await cekaj(440);
            proveri(citanja[0]?.includes(1) && !citanja.flat().includes(3) && !citanja.flat().includes(40),'vidljivo');
            el('skoci').click();await cekaj(480);
            proveri(citanja.flat().includes(40) && novo.includes(20),'skok čuva preskočene');
            const n=upiti.length;
            novo=[];v++;
            for(let i=0;i<5;i++)h['chat:procitanost']({playerId:'ja',sobaId:'s',clanstvo});
            await cekaj(250);
            proveri(upiti.length===n+1 && !q('.cs-granica'),'drugi uređaj');
            broj=5;h['chat:promenaPoziva']({playerId:'ja'});await Promise.resolve();
            proveri(meni.textContent==='5','noviji broj');
            window.zadrzi=true;broj=88;
            h['chat:promenaPoziva']({playerId:'ja'});await Promise.resolve();
            Game.socket.connected=false;h.disconnect();Game.socket.id='s2';Game.socket.connected=true;
            zakasneli();proveri(meni.textContent==='0' && !CetSobe.privatniBrojac(),'stari uređaj');
            h['chat:promenaPoziva']({playerId:'ja'});await Promise.resolve();
            PodesavanjaManager.postavke.playerId='drugi';
            CetSobe.ocistiProfil();zakasneli();proveri(meni.textContent==='0','drugi profil');
            PodesavanjaManager.postavke.playerId='ja';window.zadrzi=false;
            proveri(!CetSobe.privatniBrojac() && !CetSobe.otvoreno(),'odjava');
        });
        for(const [width,height] of [[320,360],[390,720]]){
            await page.setViewportSize({width,height});
            await page.evaluate(()=>{
                for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                    document.body.dataset.tema=tema;
                    for(window.cir of [false,true]){
                        novo=[1,40];CetSobe.otvori();q('.cs-otvori').click();
                        proveri(q('.cs-granica').textContent===(cir?'Нове поруке':'Nove poruke'),'pismo');
                        for(const b of [el('poruke'),el('skoci'),el('radnje')])
                            proveri(b.scrollWidth<=b.clientWidth+1,tema+' '+b.id);
                        CetSobe.zatvori();
                    }
                }
            });
        }
        assert.deepEqual(errors,[]);
        console.log('OK 26/70 UI, 28 rasporeda');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1});
