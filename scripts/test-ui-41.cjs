// Izolovan DOM. Bez pokretanja Game.init, mreže, prijave i trajne memorije.
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = file => readFileSync(path.join(__dirname, '../www', file), 'utf8');

async function run() {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
    try {
        const page = await browser.newPage({ offline: true, viewport: {width:360,height:740} });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', r => r.abort());
        await page.setContent(read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
            .replace(/<link[^>]*>/gi,'').replace(/\s(?:src|href)="[^"]*"/gi,''));
        await page.addStyleTag({content: read('style.css')});
        await page.addScriptTag({content: `
            const PodesavanjaManager = {postavke:{playerId:'test',pismo:'latinica',haptika:false},
                formatirajTekst:s=>s, primeniPismoNaElement(){}, profilKompletan:()=>true,
                zavrsiOdjavu(){throw Error('Nenamerna odjava')}};
            const GoogleAuthManager={}, TokeniManager={otkaziNastavak(){}}, SrpskoPismo={prikaz:s=>s};
            const Termini={rezimi:{dnevni:{naziv:'Dnevni izazov'}}};
            const IzdanjeUslova={status:'nacrt'};
            const q=s=>document.querySelector(s);
            const provera=(uslov,opis)=>{if(!uslov)throw Error(opis)};
            const ekran=id=>UIManager.prikaziEkran(id);
            const nazad=()=>window.zemljopisNazad();
        `});
        for (const name of ['game','zemljopis-kviz','globalchat','dnevniizazov','managers','keyboard',
            'pravni-dokumenti','privatnost','kviz-pozivi','navigacija']) {
            let src=read(name+'.js');
            if (name==='game'||name==='zemljopis-kviz') {
                const start=src.search(/^(Game|KvizManager)\.init\(\);/m);
                assert.ok(start>0);
                src=src.slice(0,start);
            }
            await page.addScriptTag({content:src});
        }
        await page.evaluate(() => {
            KeyboardManager.init();
            provera(nazad()===false,'Početni ekran');
            ekran('main-menu');
            provera(nazad()===false,'Meni');
            GoogleAuthManager.povezivanjeUToku=true;
            provera(nazad()===true,'Povezivanje');
            GoogleAuthManager.povezivanjeUToku=false;
            const explorer=document.createElement('button');
            explorer.className='kvartal-explorer-back';
            explorer.onclick=()=>explorer.remove();
            ekran('kvartalni-nivo-screen');
            q('.screen.active').append(explorer);
            nazad();
            provera(!explorer.isConnected && q('#kvartalni-nivo-screen.active'),'Povratak na mapu');
            ekran('main-menu');
            const g=q('#google-povezivanje');
            g.showModal();
            ZemljopisLegal.pitaj('test',true);
            ZemljopisLegal.prikazi('uslovi');
            nazad();
            provera(g.open && q('.pravni-okvir[open]') && !q('.citanje[open]'),'Samo dokument');
            nazad();
            provera(q('.pravni-okvir[open]'),'Odjava samo na dugme');
            ZemljopisLegal.prikazi('privacy');
        });
        await page.keyboard.press('Escape');
        await page.evaluate(async()=>{
            provera(!q('.citanje[open]') && q('.pravni-okvir[open]'),'Escape dokument');
            ZemljopisLegal.otkazi();
            q('#google-povezivanje').close();
            Privatnost.otvori();
            const p=q('#privatnost-panel');
            [...p.querySelectorAll('button')].find(b=>b.textContent==='Ukloni sa ovog uređaja').click();
            nazad();
            provera(p.open && p.querySelector('h2').textContent==='Samo lokalno uklanjanje','Obrada privatnosti');
            await new Promise(r=>setTimeout(r,0));
            nazad();
            provera(p.open && p.querySelector('h2').textContent==='Nalog i privatnost','Podmeni privatnosti');
            // Drugi dijalog je ranije u DOM-u.
            q('#chat-panel').showModal();
            nazad();
            provera(p.open && !q('#chat-panel').open,'Redosled otvaranja');
            nazad();
            GlobalChatManager.potvrdiPrijavuPoruke({ime:'Test',tekst:'Primer'});
            q('#chat-panel section button').click();
            nazad();
            provera(q('#chat-panel').open && !q('#chat-panel section div button'),'Nazad iz razloga');
            nazad();
            provera(!q('dialog[open]'),'Zatvaranje četa');
            for (const [id,manager,method] of [['soba-cekanje',Game,'otkaziCekanjeSobe'],
                ['kviz-izbor',KvizManager,'otkaziCekanje']]) {
                const d=document.getElementById(id), original=manager[method];
                let calls=0;
                manager[method]=()=>calls++;
                d.showModal();
                nazad();
                provera(calls===1 && d.open,'Sačekaj ishod otkazivanja '+id);
                d.close();
                manager[method]=original;
            }
            let otkazan=0;
            q('#kviz-poziv-ne').onclick=()=>{otkazan++;q('#kviz-poziv').close()};
            q('#kviz-poziv').showModal();
            nazad();
            provera(otkazan===1,'Kviz poziv');
            q('#friend-request-modal').classList.add('active');
            nazad();
            provera(q('#friend-request-modal.active'),'Zahtev čeka odluku');
            q('#friend-request-modal').classList.remove('active');
            ekran('game-board');
            q('#round-winner-effect').classList.add('active');
            nazad();
            provera(!q('#confirm-modal.active'),'Prelaz pobednika');
            q('#round-winner-effect').classList.remove('active');
            Game.trenutniMod='solo';
            const p1=q('#unos-drzava');
            p1.maxLength=40;
            p1.click();
            for (const znak of ['LJ','NJ','DŽ']) {
                p1.value='A'.repeat(39);
                KeyboardManager.handleKeyPress(znak);
                provera(p1.value.length===39,'Granica '+znak);
                p1.value='A'.repeat(38);
                KeyboardManager.handleKeyPress(znak);
                provera(p1.value.endsWith(znak),'Ceo digraf');
                KeyboardManager.handleBackspace();
                provera(p1.value.length===38,'Brisanje digrafa');
            }
            p1.value='';
            q('#unos-grad').disabled=true;
        });
        await page.keyboard.press('a');
        await page.keyboard.press('Enter');
        await page.evaluate(()=>{
            provera(q('#unos-drzava').value==='A' && document.activeElement===q('#unos-reka'),'Fizički unos i dalje');
            q('#unos-predmet').click();
        });
        await page.keyboard.press('Enter');
        await page.evaluate(async()=>{
            const kb=q('#custom-keyboard');
            provera(kb.inert && !kb.classList.contains('active') && !KeyboardManager.activeInput,'Poslednji Enter');
            kb.querySelector('button').focus();
            provera(!kb.contains(document.activeElement),'Fokus skrivene tastature');
            q('#unos-drzava').click();
            UIManager.prikaziObavestenje('Provera','Poruka');
            await Promise.resolve();
            provera(kb.inert && document.activeElement===q('#modal-btn'),'Fokus i tastatura ispod obaveštenja');
            nazad();
            await Promise.resolve();
            q('#unos-drzava').click();
            q('#game-board .btn-close').click();
            provera(kb.inert && !q('#confirm-modal.active') && q('#unos-drzava').value==='A','Samo tastatura');
            for(const mod of ['solo','multi']) {
                Game.trenutniMod=mod;
                nazad();
                await Promise.resolve();
                provera(q('#confirm-modal.active') && q('#game-board').inert,'Potvrda '+mod);
                nazad();
                await Promise.resolve();
                provera(!q('#confirm-modal.active') && !q('#game-board').inert,'Ostani '+mod);
            }
            ekran('zemljopis-kviz-screen');
            KvizManager.mecUToku=true;
            q('#kviz-igra').hidden=false;
            const k=document.createElement('input');
            k.className='game-input';
            q('#kviz-igra').append(k);
            KeyboardManager.bindInputs();
            k.click();
            KeyboardManager.handleEnter();
            provera(kb.inert && KvizManager.mecUToku,'Kviz bez predaje');
            nazad(); provera(q('#confirm-modal.active'),'Duel'); nazad();
            await Promise.resolve();
            ekran('dnevni-izazov-screen');
            const dnevni=DnevniIzazovManager;
            dnevni.izazovUToku=true;
            nazad();
            provera(q('#nazad-poruka') && dnevni.izazovUToku,'Dnevni traje');
            const unos=document.createElement('input');
            unos.className='game-input';
            q('#dnevni-izazov-polja').append(unos);
            KeyboardManager.bindInputs();
            unos.click();
            const potvrdi=q('#dnevni-potvrdi-unos');
            let broj=0;
            potvrdi.onclick=()=>broj++;
            KeyboardManager.handleEnter();
            provera(broj===0,'Zaključan odgovor');
            potvrdi.disabled=false;
            potvrdi.setAttribute('aria-disabled','false');
            unos.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',repeat:true}));
            provera(broj===0,'Ponovljen Enter');
            unos.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
            provera(broj===1,'Jedna potvrda');
            dnevni.izazovUToku=false;
            ekran('round-summary-screen');
            q('#btn-next-round').onclick=()=>broj++;
            nazad(); q('#btn-next-round').disabled=false; nazad();
            provera(broj===1 && q('#round-summary-screen.active'),'Bez preskakanja pregleda');
            dnevni.dnevniPodaci={zadaci:[]};
            let rezultati=0;
            dnevni.napraviRezultatPoruku=()=>{rezultati++;return 'Rezultat'};
            dnevni.prikaziRezimeDnevnogIzazova({osvojenoDukata:100});
            TokeniManager.reklamaUToku=true;
            nazad();
            TokeniManager.reklamaUToku=false;
            provera(rezultati===0,'Reklama');
            nazad();nazad();
            provera(rezultati===1 && q('#custom-modal.active'),'Dalje samo jednom');
            dnevni.x2PreuzimanjeUToku=true;
            nazad();q('#modal-btn').click();
            provera(q('#custom-modal.active') && rezultati===1,'Obračun');
            dnevni.x2PreuzimanjeUToku=false;
            q('#modal-btn').click();
            provera(q('#main-menu.active'),'Završetak');
        });
        // Zaseban DOM koristi stvarni prikaz rezimea i preslovljavanje bez pokretanja igre.
        const rezime = await browser.newPage({offline:true,viewport:{width:360,height:740}});
        rezime.on('pageerror',e=>errors.push(e.message));
        await rezime.route('**/*',r=>r.abort());
        await rezime.setContent(read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
            .replace(/<link[^>]*>/gi,'').replace(/\s(?:src|href|on\w+)="[^"]*"/gi,''));
        await rezime.addStyleTag({content:read('style.css')});
        for (const name of ['termini','pismo','podesavanja','category-icons','kosovo-poruka','managers','game']) {
            const src=read(name+'.js');
            if (name==='game') assert.ok(src.indexOf('Game.init();')>0);
            await rezime.addScriptTag({content:name==='game'?src.split('Game.init();')[0]:src});
        }
        for (const cir of [false,true]) for (const mod of ['solo','multi']) {
            await rezime.evaluate(({cir,mod})=>{
                PodesavanjaManager.profilKompletan=()=>true;
                Object.assign(PodesavanjaManager.postavke,{pismo:cir?'cirilica':'latinica',nadimak:'Test'});
                Object.assign(Game,{trenutniMod:mod,trenutnaRunda:1,zadatoSlovo:'K',ukupanScore:0,
                    ukupnoTacnihOdgovora:0,rezultatiProtivnika:{}});
                const odgovor={kategorijaId:'drzava',kategorija:'Država',odgovor:cir?'Косово':'Kosovo',boja:'red',poeni:0};
                Game.prikaziRezimeRunde([{ime:'Test',isMe:true,ukupnoPoena:0,odgovori:[odgovor]}],0);
                clearInterval(Game.tajmerPregledaRunde);
                PodesavanjaManager.primeniPismoNaElement(document.querySelector('#summary-carousel'));
            },{cir,mod});
            const red=rezime.locator('#round-summary-screen.active #summary-carousel .is-kosovo-special');
            await red.waitFor({state:'visible',timeout:3000});
            assert.equal(await red.count(),1);
            assert.equal(await red.locator('.kosovo-rezime-odgovor').textContent(),cir?'Косово':'Kosovo');
            assert.equal(await red.locator('.kosovo-poruka-rezime').count(),1);
            const status=red.locator('.kosovo-zero-status');
            assert.ok(await status.isVisible());
            assert.equal((await status.innerText()).trim(),'0');
            assert.equal(await status.getAttribute('role'),'img');
            assert.equal(await status.getAttribute('aria-label'),cir?'0 поена':'0 poena');
            assert.doesNotMatch(await red.innerText(),/tačno|тачно/iu);
            assert.equal(await red.locator('.potvrdi-ikona,.otkazi-ikona,.solo-answer-status-text').count(),0);
        }
        assert.deepEqual(errors,[]);
        console.log('UI 41 OK');
    } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
