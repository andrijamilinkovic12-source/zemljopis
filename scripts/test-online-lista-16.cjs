'use strict';
process.env.NODE_ENV='test';
process.env.ZEMLJOPIS_TEST_MODE='true';
process.env.REGRESIJA_61='browser';
require('./izolacija-61.cjs');
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'../www',f),'utf8');
async function test(){
    const browser=await chromium.launch();
    try {
        const page=await browser.newPage({viewport:{width:320,height:640}});
        const html=read('index.html');
        const ekran=html.slice(html.indexOf('<div id="online-igraci-screen"'),html.indexOf('<div id="soba-prijatelja-screen"'));
        await page.setContent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'"><body data-tema="grad">'+ekran.replace('class="screen"','class="screen active"'));
        await page.addStyleTag({content:read('style.css')});
        for(const f of ['nadimak.js','sobaprijatelja.js','onlineigraci.js'])await page.addScriptTag({content:read(f)});
        const mere=await page.evaluate(async()=>{
            const proveri=(ok,opis)=>{if(!ok)throw Error(opis)};
            const m=OnlineIgraciManager,s=SobaPrijateljaManager;
            const lista=document.querySelector('#online-igraci-lista'), upit=document.querySelector('#online-upit');
            const trazi=v=>{upit.value=v;upit.dispatchEvent(new Event('input'))};
            const redovi=()=>Array.from(lista.querySelectorAll('.online-igrac-red'));
            const kadar=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            let cb,upiti=[],izbor;
            window.PodesavanjaManager={postavke:{playerId:'self'},formatirajTekst:t=>t};
            window.Game={socket:{connected:true,id:'a',timeout(){return this},emit(k,d,f){upiti.push(d);cb=o=>f(null,{uspeh:true,...d,...o})}}};
            s.posalji=(k,p)=>{izbor=p.oznaka};
            m.init();
            const profili=Array.from({length:5000},(_,i)=>({oznaka:String(i),ime:(i%2?'Тест':'Test')+i,avatar:'atlas'}));
            const mere=[];
            for(const n of [0,1,20,50,100,200,500,1000,5000]){
                const t=performance.now();
                m.ucitaj();
                cb({igraci:profili.slice(0,n).reverse(),verzija:String(n)});
                const broj=redovi().length;
                mere.push([n,broj,Math.round((performance.now()-t)*10)/10]);
                proveri(m.rezultat.length===n && broj<=Math.ceil(lista.clientHeight/m.korak)+17,'veličina '+n);
            }
            proveri(m.rezultat.every((p,i)=>p.playerId===String(i)),'oba pisma i brojevi');
            proveri(!lista.querySelector('small') && !lista.innerHTML.includes('Dostupan'),'bez statusa');
            const pocetak=redovi()[0],slika=pocetak.querySelector('.online-igrac-avatar img');
            const posmatrac=new MutationObserver(()=>{});
            posmatrac.observe(lista,{subtree:true,childList:true,attributes:true,characterData:true});
            m.ucitaj();cb({nepromenjeno:true});
            s.prijatelji=[{oznaka:'4000',playerId:'privatni',obostrano:true}];m.osvezi();
            proveri(!posmatrac.takeRecords().length,'nepotrebne DOM promene');
            s.poslati=[{oznaka:'0'}];m.osvezi();
            proveri(pocetak.querySelector('button').disabled && slika===pocetak.querySelector('.online-igrac-avatar img'),'akcija ili avatar');
            posmatrac.disconnect();
            const pre=redovi()[2].querySelector('button');
            pre.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
            lista.scrollTop=2400*m.korak+13;await kadar();
            proveri(redovi().includes(pocetak),'ponovna upotreba reda');
            pre.click();proveri(!izbor,'dodir na recikliranom redu');
            const dugme=redovi()[8].querySelector('button');
            dugme.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));dugme.click();
            proveri(izbor==='2400','izabrani profil');
            const promena=[{playerId:'novi',ime:'A',online:true},...profili];
            m.ucitaj();cb({igraci:promena,verzija:'nova'});
            proveri(lista.scrollTop===2401*m.korak+13,'sidro');
            lista.scrollTop=lista.scrollHeight;await kadar();
            proveri(redovi().at(-1).dataset.playerId==='4999','poslednji red');
            upit.focus();trazi('Тest4000');
            proveri(redovi().length===1 && redovi()[0].querySelector('button').disabled,'pretraga cele liste');
            m.ucitaj();proveri(!JSON.stringify(upiti).includes(upit.value),'privatnost');
            cb({nepromenjeno:true});
            proveri(document.activeElement===upit && redovi().length===1,'fokus');
            m.ponisti('Čekamo vezu sa serverom.');
            proveri(!m.redovi.size && !m.verzija && !redovi().length && upit.value,'prekid');
            m.ucitaj();proveri(!upiti.at(-1).verzija,'reset verzije');
            cb({igraci:profili});proveri(redovi().length===1,'obnova');
            trazi('');
            m.renderLista([{playerId:'x',ime:'W'.repeat(20)},{playerId:'b',ime:'Љ2'},{playerId:'a',ime:'Lj2'}]);
            proveri(m.rezultat[0].playerId==='a','jednaka imena');
            for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                document.body.dataset.tema=tema;
                const red=redovi().at(-1);
                proveri(red.scrollWidth<=red.clientWidth+1 && red.querySelector('button').getBoundingClientRect().right<=red.getBoundingClientRect().right+1 && red.offsetHeight<=m.korak,'uski ekran '+tema);
            }
            m.izlaz();
            proveri(!m.posmatrac && !m.omot && !m.redovi.size && !m.igraci.length && !m.rezultat.length && !upit.value,'izlaz');
            const deo=document.createElement('div');
            deo.id='prijatelji-sadrzaj';
            document.body.append(deo);
            Game.escapeHtml=t=>t;
            const test={ime:'Test',oznaka:'tmp',avatar:'atlas',playerId:'tmp',zahtevId:'z'};
            s.stanjeListe='';
            s.zahtevi=[test];
            s.poslati=[test];
            for(const tab of ['zahtevi','poslati']){
                s.aktivniTab=tab;
                s.osveziPrikaz();
                proveri(deo.querySelector('.prijatelj-avatar img') && !deo.querySelector('small,.prijatelj-status') &&
                    deo.querySelectorAll('button').length===(tab==='poslati'?1:2),'privatnost '+tab);
            }
            s.aktivniTab='lista';
            for(const obostrano of [false,true]){
                s.prijatelji=[{...test,obostrano,online:true}];
                s.osveziPrikaz();
                proveri(!!deo.querySelector('.prijatelj-stats')===obostrano &&
                    !!deo.querySelector('.prijatelj-status-dot')===obostrano,'privatnost prijatelja');
            }
            return mere;
        });
        console.log('OK 16/70 [profili, redovi, ms]',JSON.stringify(mere));
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1});
