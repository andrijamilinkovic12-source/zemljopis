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
        await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><body data-tema="grad"><div class="screen active" id="main-menu"></div>`);
        await page.addStyleTag({content:read('style.css')});
        const html=read('index.html');
        for(const f of ['nadimak','onlineigraci','sobaprijatelja','naziv-sobe','chat-sobe','globalchat','navigacija']){
            assert.ok(html.includes('src="'+f+'.js?v='));
            await page.addScriptTag({content:read(f+'.js')});
        }
        await page.evaluate(()=>{
            const proveri=window.proveri=(ok,opis)=>{if(!ok)throw Error(opis)};
            if (!crypto.randomUUID) crypto.randomUUID=()=>String(++window.red).padStart(15,'0');
            window.red=0;
            const p=window.prijatelji=['Љиљан','Друга','Čar','Broj2','Broj10','A'.repeat(20),'Jednostrana'].map((ime,i)=>
                ({ime,playerId:'p'+i,oznaka:'ozn'+i,obostrano:i!==6,online:i!==0}));
            window.PodesavanjaManager={postavke:{playerId:'ja'},formatirajTekst:t=>t};
            window.SinhronizacijaManager={generacijaProfila:1};
            const poslato=window.poslato=[],lista=window.sobe=[];
            window.Game={socket:{id:'s',connected:true,timeout(){return this},emit(k,d,f){
                poslato.push(k);
                if(k==='traziChatStatus')return f(null,{uspeh:true,status:{playerId:'ja',sada:Date.now(),privatneSobe:true,pravilaPrihvacena:true}});
                if(k==='chat:mojeSobe')return f(null,{uspeh:true,moze:true,sobe:lista});
                if(k==='chat:napraviSobu'){window.zahtev=d;window.odgovori=f;return;}
                if(k==='traziOsvezenjePrijatelja')return d(null,{uspeh:true});
                throw Error('Neočekivan događaj '+k);
            }}};
            window.sync=prijatelji=>SobaPrijateljaManager.primiSinhronizaciju({playerId:'ja',socketId:'s',prijatelji,zahtevi:[],poslati:[]});
            window.el=id=>document.getElementById('cs-'+id);
            sync(p);
            CetSobe.otvori();
            proveri(!CetSobe.otvoreno(),'podrazumevani režim');
            GlobalChatManager.proveriIPrikazi();
            proveri(el('poruka').textContent.includes('nemaš'),'prazno');
            el('radnje').lastChild.click();
            proveri(el('napravi').disabled && el('prijatelji').children.length===6,'obavezni izbor');
        });
        const ime=page.locator('#cs-ime'),upit=page.locator('#cs-upit');
        await ime.fill('123');
        await upit.fill('lj');
        await page.locator('#cs-prijatelji button').click();
        assert.ok(await page.locator('#cs-napravi').isDisabled());
        await ime.fill('Моја екипа');
        await upit.fill('dr');
        await page.evaluate(()=>{
            proveri(el('broj').textContent==='1/4' && !el('napravi').disabled,'van mreže');
            sync([...prijatelji].reverse());
            proveri(document.activeElement===el('upit') && el('upit').value==='dr','fokus');
            el('prijatelji').firstChild.click();
            proveri(el('broj').textContent==='2/4','izbor nakon pretrage');
            sync(prijatelji.filter(p=>p.playerId!=='p1'));
            proveri(el('broj').textContent==='1/4','uklonjena veza');
        });
        await upit.fill('');
        await page.evaluate(()=>{
            sync(prijatelji);
            for(let i=0;i<3;i++)el('prijatelji').querySelector('[aria-pressed="false"]').click();
            proveri(el('prijatelji').querySelectorAll(':disabled').length===2,'limit');
        });
        for(const width of [320,390]){
            await page.setViewportSize({width,height:640});
            for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                assert.ok(await page.evaluate(tema=>{
                    document.body.dataset.tema=tema;
                    const d=document.querySelector('#cet-sobe');
                    return d.clientWidth>0 && d.scrollWidth<=d.clientWidth+1 && d.getBoundingClientRect().right<=innerWidth &&
                        el('prijatelji').scrollWidth<=el('prijatelji').clientWidth+1 && el('napravi').getBoundingClientRect().bottom<=innerHeight;
                },tema),tema+' '+width);
            }
        }
        await page.evaluate(()=>{
            el('napravi').click();el('napravi').click();
            proveri(poslato.filter(k=>k==='chat:napraviSobu').length===1,'dupli klik');
            const z=zahtev;
            proveri(z.pozvani.length===4 && z.pozvani.includes('p0') && !z.pozvani.includes('p6'),'pravi prijatelji');
            odgovori(Error('timeout'));
            el('napravi').click();
            proveri(zahtev.zahtevId===z.zahtevId,'isti pokušaj');
            sobe.push({id:'1',naziv:z.naziv,moja:true,clanova:1},{id:'2',naziv:'<i>Test</i>',moja:false,clanova:2});
            odgovori(null,{uspeh:true});
            proveri(el('sadrzaj').querySelectorAll('bdi').length===2 && !el('sadrzaj').querySelector('i'),'više soba i prikaz teksta');
            el('radnje').lastChild.click();
            el('ime').focus();window.zemljopisNazad();
            proveri(el('ime') && document.activeElement!==el('ime'),'prvo tastatura');
            window.zemljopisNazad();
            proveri(!el('ime') && CetSobe.otvoreno(),'nazad');
            GlobalChatManager.ocistiSesiju();
            proveri(!document.querySelector('#cet-sobe'),'promena profila');
        });
        assert.deepEqual(errors,[]);
        console.log('OK 22/70 UI');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1});
