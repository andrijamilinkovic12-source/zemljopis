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
        const html=read('index.html');
        const deo=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
        const meni=deo('<div class="big-circle">','<div class="sub-modes-row">');
        const kviz=deo('<dialog id="kviz-poziv"','<div id="zemljopis-kviz-screen"');
        await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><body data-tema="grad">
            <div id="main-menu" class="screen active">${meni}</div>${kviz}`);
        for(const f of ['style.css','kviz-pozivi.css'])await page.addStyleTag({content:read(f)});
        for(const f of ['nadimak.js','onlineigraci.js','sobaprijatelja.js','kviz-pozivi.js','termini.js'])await page.addScriptTag({content:read(f)});
        await page.addScriptTag({content:deo('let izabraniPrijateljiZaSobu','</script>')});
        await page.evaluate(()=>{
            const proveri=(ok,opis)=>{if(!ok)throw Error(opis)};
            const el=id=>document.getElementById(id);
            const poruke=[],dogadjaji={};
            window.PodesavanjaManager={postavke:{playerId:'ja'},formatirajTekst:t=>t,zahtevajProfil:()=>true};
            window.SinhronizacijaManager={generacijaProfila:1};
            window.KvizManager={izvorAvatara:()=>''};
            window.DnevniIzazovManager={};
            window.TokeniManager={imaTokena:()=>true};
            const s={id:'a',connected:true,timeout(){return this},on(k,f){dogadjaji[k]=f},emit(k,...d){poruke.push([k,...d])}};
            window.Game={socket:s};
            KvizPoziv.povezi(s);
            PrijemPoziva.povezi(s);
            const ekran=el('main-menu');
            const provera=(opis,moze)=>{
                PrijemPoziva.javi(true);
                const [k,p]=poruke.at(-1);
                proveri(k==='prijemPoziva' && p.moze===moze && Object.keys(p).sort().join(',')==='moze,playerId,prati',opis);
            };
            provera('meni',true);
            for(const id of ['game-board','dnevni-izazov-screen','final-ranking-screen']){
                ekran.id=id;provera(id,false);
            }
            ekran.id='main-menu';
            for(const [m,k] of [[DnevniIzazovManager,'izazovUToku'],[DnevniIzazovManager,'ucitavanje'],[Game,'naplataSoloUToku'],[Game,'rundaUToku'],[Game,'obnovaUToku'],[KvizManager,'mecUToku'],[TokeniManager,'proveraDopune'],[PrijemPoziva,'pozadina']]){
                m[k]=true;provera(k,false);m[k]=false;provera(k+' kraj',true);
            }
            Object.defineProperty(document,'hidden',{value:true,configurable:true});
            document.dispatchEvent(new Event('visibilitychange'));
            proveri(!poruke.at(-1)[1].moze,'pozadina');
            delete document.hidden;
            document.dispatchEvent(new Event('visibilitychange'));
            proveri(poruke.at(-1)[1].moze,'povratak');
            const m=SobaPrijateljaManager;
            const p=['Чај10','Čaj2','Sunce','Mesec','Veza'].map((ime,i)=>({ime,playerId:'p'+i,obostrano:i<4,online:i!==3,zauzet:i===2}));
            const sync=()=>m.primiSinhronizaciju({playerId:'ja',socketId:'a',prijatelji:p,zahtevi:[],poslati:[]});
            showPlayerSelect('privatna');sync();pokaziPrijateljeZaPoziv(1);
            const lista=el('friends-dropdown');
            const proveriListu=lista=>{
                const redovi=[...lista.querySelectorAll('button')];
                proveri(redovi.length===4 && redovi.map(b=>b.querySelector('bdi').textContent).join(',')==='Čaj2,Чај10,Sunce,Mesec','redosled i privatnost '+lista.id);
                proveri(redovi.map(b=>Number(b.disabled)).join('')==='0011','radnje '+lista.id);
            };
            proveriListu(lista);
            const stari=lista.firstChild;
            sync();stari.click();proveri(!izabraniPrijateljiZaSobu.length,'stari klik');
            lista.firstChild.click();
            proveri(izabraniPrijateljiZaSobu[0]==='p1' && proveriIzborPrijatelja(),'izbor');
            p[1].zauzet=true;sync();
            proveri(!proveriIzborPrijatelja() && el('invite-slot-1').classList.contains('nedostupan'),'zastareli izbor');
            p[1].zauzet=false;sync();
            s.connected=false;m.prekidVeze();
            proveri(!proveriIzborPrijatelja(),'prekid');
            s.connected=true;proveri(!proveriIzborPrijatelja(),'bez potvrde');
            sync();proveri(proveriIzborPrijatelja(),'oporavak');
            pokaziPrijateljeZaPoziv(1);
            lista.firstElementChild.click();
            proveri(!izabraniPrijateljiZaSobu.length && !el('invite-slot-1').dataset.playerId,'oslobađanje mesta');
            hidePlayerSelect();
            KvizPoziv.lista();
            const odgovor=()=>poruke.findLast(p=>p[0]==='kviz:prijatelji')[1];
            const podaci=p.filter(i=>i.obostrano).map(i=>({...i,status:!i.online?'offline':i.zauzet?'zauzet':'online'}));
            odgovor()(null,podaci);
            const duel=el('kviz-poziv-lista');
            proveriListu(duel);
            const prvo=duel.firstChild;
            dogadjaji.promenaDostupnosti();
            odgovor()(null,podaci);prvo.click();
            proveri(!poruke.some(p=>p[0]==='kviz:pozovi'),'stari kviz klik');
            dogadjaji.promenaDostupnosti();
            const kasni=odgovor();
            KvizPoziv.zatvori();kasni(null,[]);
            proveri(!el('kviz-poziv').open,'zakasneli odgovor');
            showPlayerSelect('privatna');sync();pokaziPrijateljeZaPoziv(1);
            window.duel19=()=>{hidePlayerSelect();KvizPoziv.lista();odgovor()(null,podaci)};
        });
        for(const id of ['friends-dropdown','kviz-poziv-lista']){
            if(id==='kviz-poziv-lista')await page.evaluate(()=>duel19());
            for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                assert.ok(await page.evaluate(([id,tema])=>{
                    document.body.dataset.tema=tema;
                    const lista=document.getElementById(id);
                    return lista.clientWidth>0 && lista.scrollWidth<=lista.clientWidth+1;
                },[id,tema]),id+' '+tema);
            }
        }
        assert.deepEqual(errors,[]);
        console.log('OK 19/70');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1});
