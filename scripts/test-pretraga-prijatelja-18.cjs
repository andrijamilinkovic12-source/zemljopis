'use strict';
process.env.NODE_ENV='test';
process.env.ZEMLJOPIS_TEST_MODE='true';
process.env.REGRESIJA_61='browser';
require('./izolacija-61.cjs');
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'../www',f),'utf8');
async function test(){
    assert.match(read('managers.js'),/soba-prijatelja-screen'\) SobaPrijateljaManager\.ocistiPretragu/);
    assert.match(read('sinhronizacija.js'),/SobaPrijateljaManager\.ocistiPretragu/);
    const browser=await chromium.launch();
    try {
        const page=await browser.newPage({viewport:{width:320,height:640}});
        const html=read('index.html');
        const ekran=html.slice(html.indexOf('<div id="soba-prijatelja-screen"'),html.indexOf('<div id="tokeni-screen"'));
        await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><body data-tema="grad">`+ekran.replace('class="screen"','class="screen active"'));
        await page.addStyleTag({content:read('style.css')});
        for(const f of ['nadimak.js','onlineigraci.js','sobaprijatelja.js','navigacija.js'])await page.addScriptTag({content:read(f)});
        await page.evaluate(()=>{
            const proveri=(ok,opis)=>{if(!ok)throw Error(opis)};
            const el=id=>document.getElementById(id);
            const polje=el('prijatelji-upit'),lista=el('prijatelji-sadrzaj'),broj=el('prijatelji-broj');
            const trazi=v=>{polje.value=v;polje.dispatchEvent(new Event('input'))};
            const imena=()=>Array.from(lista.querySelectorAll('.prijatelj-ime'),e=>e.textContent).join(',');
            const m=SobaPrijateljaManager,slanja=[];
            window.PodesavanjaManager={postavke:{playerId:'self'},formatirajTekst:t=>t};
            window.SinhronizacijaManager={generacijaProfila:1};
            window.Game={escapeHtml:t=>t,socket:{connected:true,id:'a',timeout(){return this},emit(...a){slanja.push(a)}}};
            m.poveziPretragu();
            const p=['Sunce','Ča','Чај10','Čaj2','Moča','Џеп','Ђак','Љиљан','Њива','Љ'.repeat(20),'Čar','Čas'].map((ime,i)=>({
                ime,playerId:String(i),online:i!==1,zauzet:i===10,obostrano:i!==11
            }));
            delete p[11].playerId;delete p[11].online;p[11].oznaka='tmp';
            const sync=(prijatelji,ostalo={})=>m.primiSinhronizaciju({playerId:'self',socketId:'a',prijatelji,zahtevi:[],poslati:[],...ostalo});
            sync([]);
            proveri(lista.textContent.includes('Još uvek') && broj.textContent==='0 / 0','prazna lista');
            sync(p);
            for(const [q,ime] of [['dZ','Џеп'],['dЈak','Ђак'],['ljilj','Љиљан'],['њi','Њива'],['lj'.repeat(20),p[9].ime]]){
                trazi(q);proveri(imena()===ime,'pisma '+q);
            }
            trazi('x');proveri(lista.textContent.includes('Nema rezultata'),'bez rezultata');
            trazi('Č');proveri(broj.textContent==='7 / 12' && imena().includes('Sunce'),'prvi znak');
            trazi(' cА ');polje.focus();
            proveri(imena()==='Ča,Čaj2,Чај10,Čar,Čas,Moča','prioritet i brojevi '+imena());
            proveri(!lista.querySelectorAll('.prijatelj-kartica')[4].querySelector('.prijatelj-stats,.prijatelj-status-dot'),'jednostrana');
            const klikovi=[];
            m.potvrdiBrisanjePrijatelja=id=>klikovi.push(id);
            m.potvrdiVezu=id=>klikovi.push(id);
            const stari=lista.querySelector('.btn-obrisi-prijatelja');
            stari.click();
            lista.querySelector('.povuci-zahtev').click();
            sync(p.slice().reverse().filter(x=>x.ime!=='Ča'));
            stari.click();
            lista.querySelector('.btn-obrisi-prijatelja').click();
            proveri(klikovi.join(',')==='1,tmp,3','ciljevi dugmadi');
            proveri(polje.value===' cА ' && document.activeElement===polje && broj.textContent==='5 / 11','osvežavanje');
            sync([],{socketId:'stari'});sync([],{playerId:'drugi'});
            proveri(broj.textContent==='5 / 11','zakasneli odgovor');
            window.zemljopisNazad();
            proveri(document.activeElement!==polje && polje.value===' cА ','nazad');
            m.promeniTab('poslati');
            proveri(el('prijatelji-pretraga').hidden && lista.textContent.includes('poslatih'),'poslati');
            m.promeniTab('zahtevi');
            proveri(el('prijatelji-pretraga').hidden && lista.textContent.includes('novih zahteva'),'primljeni');
            m.promeniTab('lista');
            m.prekidVeze();trazi('ca');
            proveri(!imena() && !broj.textContent && lista.textContent.includes('Čekamo'),'prekid');
            for(const stanje of ['Učitavanje prijatelja…','Lista nije učitana. Pokušavamo ponovo…']){
                m.stanjeListe=stanje;m.osveziPrikaz();proveri(lista.textContent===stanje,'stanje liste');
            }
            sync(p);proveri(broj.textContent==='6 / 12','ponovna veza');
            el('prijatelji-obrisi').click();
            proveri(!polje.value && broj.textContent==='12 / 12' && document.activeElement===polje,'brisanje');
            sync(Array.from({length:200},(_,i)=>({ime:'Primer'+i,playerId:'p'+i,obostrano:true})));
            trazi('Primer1');
            proveri(broj.textContent==='111 / 200' && !slanja.length && !el('unos-novog-prijatelja').value,'lokalno 200');
        });
        const upit=page.locator('#prijatelji-upit');
        await upit.fill('lj'.repeat(21));
        assert.equal((await upit.inputValue()).length,40);
        await upit.press('Enter');
        assert.ok(!await upit.evaluate(p=>document.activeElement===p));
        for(const width of [320,390]){
            await page.setViewportSize({width,height:640});
            for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                assert.ok(await page.evaluate(t=>{
                    document.body.dataset.tema=t;
                    const red=document.querySelector('#prijatelji-pretraga');
                    return red.scrollWidth<=red.clientWidth+1 && red.getBoundingClientRect().right<=innerWidth &&
                        document.querySelector('#prijatelji-upit').clientWidth>=120 && document.querySelector('#prijatelji-sadrzaj').clientHeight>60;
                },tema),tema+' '+width);
            }
        }
        await page.evaluate(()=>SobaPrijateljaManager.ocistiPretragu());
        assert.equal(await upit.inputValue(),'');
        assert.equal(await page.locator('#prijatelji-sadrzaj').textContent(),'');
        console.log('OK 18/70');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1});
