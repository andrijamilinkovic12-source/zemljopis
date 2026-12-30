// Samo lokalni DOM, stilovi i dva kontrolera prikaza, bez pokretanja igre.
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = file => readFileSync(path.join(__dirname, '../www', file), 'utf8');

async function run() {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
    try {
        const page = await browser.newPage({ offline:true, isMobile:true, hasTouch:true });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', r => r.abort());
        await page.setContent(read('index.html')
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
            .replace(/<link[^>]*href="([^"?]+\.css)[^>]*>/g, (_,f) => '<style>'+read(f)+'</style>')
            .replace(/<link[^>]*>/gi, '').replace(/\s(?:src|href|on\w+)="[^"]*"/gi, ''));
        await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
        await page.evaluate(() => {
            window.q = s => document.querySelector(s);
            window.show = id => document.querySelectorAll('.screen').forEach(e => e.classList.toggle('active', e.id===id));
            document.body.dataset.tema = 'okean';
            document.body.className = 'theme-live-png-enabled theme-live-png-ready';
            window.Capacitor = { Plugins:{ DisplayLayout:{ topCutout:async () => window.cut || {} } } };
            q('#game-board').classList.add('control-panel-compact');
            q('#dnevni-izazov-polja').innerHTML = '<div class="dnevni-input-group"><input class="game-input"></div>'.repeat(7);
            q('#kviz-lobi').hidden = true;
            q('#kviz-igra').hidden = false;
            q('#kviz-runda-sadrzaj').innerHTML = '<div class="kviz-challenge-card"><input class="kviz-text-input game-input"><button class="kviz-round-submit">Potvrdi</button></div>';
            q('#kviz-poziv-da').hidden = false;
        });
        await page.addScriptTag({ content:read('menu-cutout.js') });
        await page.addScriptTag({ content:read('keyboard.js') + '\nwindow.k = KeyboardManager; k.init();' });
        const sizes = [[320,568],[360,740],[412,850],[430,932],[568,320],[640,360],[740,360],[915,412],[600,960],[800,1280],[1280,800]];
        for (const pismo of ['latinica','cirilica']) {
            await page.evaluate(pismo => {
                k.pismo = pismo;
                k.renderKeyboard();
                const cir = pismo==='cirilica';
                q('#kviz-poziv-naslov').textContent = cir?'Позив у квиз':'Poziv u kviz';
                q('#kviz-poziv-opis').textContent = (cir?'Изабери играча. ':'Izaberi igrača. ').repeat(12);
                q('#dnevni-aktivni-zadatak').textContent = cir?'Наведи три града на Т':'Navedi tri grada na T';
                q('.kviz-round-submit').textContent = cir?'Потврди':'Potvrdi';
            },pismo);
            for (const [width,height] of sizes) {
                await page.setViewportSize({width,height});
                await page.evaluate(() => {
                    const w = innerWidth;
                    window.cut = {width:w*2, safeBottom:32, safeTop:0};
                    if (w>innerHeight) cut[w===740?'safeRight':'safeLeft']=88;
                    else Object.assign(cut, {safeTop:70,left:w-24,right:w+24});
                    show('main-menu');
                    window.dispatchEvent(new Event('pageshow'));
                });
                await page.evaluate(async () => {
                    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
                    const m=q('#main-menu');
                    const l=(cut.safeLeft||0)/2, r=innerWidth-(cut.safeRight||0)/2, b=innerHeight-16;
                    window.check = (ok,msg) => { if(!ok) throw Error(innerWidth+' '+k.pismo+' '+msg); };
                    window.inside = (e,top=0,bottom=b) => {
                        const a=e.getBoundingClientRect();
                        check(a.width && a.height && a.left>=l-1 && a.right<=r+1 && a.top>=top-1 && a.bottom<=bottom+1,
                            (e.id||e.className)+' '+[a.left,a.right,a.top,a.bottom,top,bottom].map(Math.round));
                    };
                    m.scrollTop=0;
                    inside(q('.status-bar'));
                    if(innerWidth===1280) inside(q('.icon-menu-row'));
                    if(innerWidth===360) check(q('.status-split') && document.documentElement.classList.contains('kamera-centar'),'centralni izrez');
                    check(m.scrollWidth<=m.clientWidth+1,'širina menija');
                    m.scrollTop=m.scrollHeight;
                    for(const e of m.querySelectorAll('.icon-menu-row button')) inside(e);
                    if (innerWidth>innerHeight) {
                        const buttons=[...m.querySelectorAll('.icon-menu-row button')];
                        check(buttons.length===5,'broj donjih komandi');
                        for (const btn of buttons) {
                            const a=btn.getBoundingClientRect();
                            check(!btn.disabled && btn.getAttribute('aria-label')?.trim(),'naziv i stanje komande');
                            check(btn.contains(document.elementFromPoint(a.left+a.width/2,a.top+a.height/2)),
                                'prekrivena komanda '+btn.className);
                        }
                    }
                    show('profil-setup-screen');
                    const profile=q('#profil-setup-screen');
                    profile.scrollTop=0;
                    check(q('.profile-setup-shell').getBoundingClientRect().top>=cut.safeTop/2-1,'vrh profila');
                    profile.scrollTop=profile.scrollHeight;
                    const links=q('#profil-setup-screen .login-legal-links');
                    inside(links);
                    inside(q('#profil-setup-submit'),0,links.getBoundingClientRect().top);
                    for(const [id,btn] of [['round-summary-screen','#btn-next-round'],['dnevni-rezime-screen','#dnevni-rezime-dalje']]){
                        show(id);
                        inside(q(btn));
                    }
                    for(const id of ['kviz-izbor','kviz-poziv','soba-cekanje','chat-panel','google-povezivanje']){
                        const dialog=q('#'+id);
                        dialog.showModal();
                        inside(dialog,cut.safeTop/2);
                        dialog.scrollTop=dialog.scrollHeight;
                        if(id==='kviz-poziv') inside(q('#kviz-poziv-ne'),dialog.getBoundingClientRect().top,dialog.getBoundingClientRect().bottom);
                        dialog.close();
                    }
                });
                for (const [id,input,button] of [
                    ['game-board','#unos-predmet','.action-footer button'],
                    ['dnevni-izazov-screen','#dnevni-izazov-polja > :last-child input','#dnevni-potvrdi-unos'],
                    ['zemljopis-kviz-screen','.kviz-text-input','.kviz-round-submit']
                ]) {
                    await page.evaluate(({id,input}) => {
                        show(id);
                        k.activeInput=q(input);
                        k.activeInput.value='ABC';
                        k.showKeyboard();
                    },{id,input});
                    await page.waitForTimeout(180);
                    await page.evaluate(button => {
                        const kb=q('#custom-keyboard');
                        const top=kb.getBoundingClientRect().top;
                        inside(q(button),0,top);
                        const list=k.getInputScrollContainer().getBoundingClientRect();
                        inside(k.activeInput,list.top,Math.min(list.bottom,q(button).getBoundingClientRect().top));
                        for(const key of kb.querySelectorAll('.kb-key')) if(key.offsetWidth) inside(key);
                        check(k.activeInput.value==='ABC','unos');
                        k.hideKeyboard();
                    },button);
                }
            }
        }
        // Proveri stvarni gest i uz dekoraciju koja prelazi ivice menija.
        const cdp = await page.context().newCDPSession(page);
        await page.setViewportSize({width:360,height:740});
        await page.evaluate(() => {
            show('main-menu');
            window.cut = {width:innerWidth, safeTop:36, left:8, right:42};
            window.dispatchEvent(new Event('pageshow'));
        });
        await page.evaluate(() => {
            check(!q('.status-split') && !document.documentElement.classList.contains('kamera-centar'),'bočni izrez');
            check(q('.status-bar').getBoundingClientRect().top>=36,'traka ispod izreza');
            window.cut = {};
            document.body.className = '';
            document.body.dataset.tema = 'okean';
            window.dispatchEvent(new Event('pageshow'));
        });
        for (const [width,height] of [[360,740],[412,915],[568,320]]) {
            await page.setViewportSize({width,height});
            await page.waitForTimeout(100);
            assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--kamera-vrh')),'');
            const swipe = (type,y) => cdp.send('Input.dispatchTouchEvent', {
                type, touchPoints:y ? [{x:20,y}] : []
            });
            await swipe('touchStart',height-50);
            for (let i=1;i<=8;i++) await swipe('touchMove',height-50-20*i);
            await swipe('touchEnd');
            await page.waitForTimeout(220);
            const offset=await page.evaluate(()=>q('#main-menu').scrollTop);
            if (width<height) assert.equal(offset,0,'Dekoracija je pomerila meni');
            else assert.ok(offset>0,'Meni se ne pomera na niskom ekranu');
            if (width>height) {
                for (let i=0;i<4;i++) {
                    if (await page.evaluate(()=>{const m=q('#main-menu');return m.scrollTop+m.clientHeight>=m.scrollHeight-1;})) break;
                    await swipe('touchStart',height-50);
                    for(let j=1;j<=8;j++) await swipe('touchMove',height-50-20*j);
                    await swipe('touchEnd');
                    await page.waitForTimeout(250);
                }
                const points=await page.evaluate(()=>{
                    const btns=[...q('#main-menu').querySelectorAll('.icon-menu-row button')];
                    window.dodiri=[];
                    return btns.map((btn,i)=>{
                        btn.addEventListener('click',()=>dodiri.push(i));
                        const r=btn.getBoundingClientRect();
                        check(r.top>=0 && r.bottom<=innerHeight+1,'komanda posle prevlačenja');
                        return [r.x+r.width/2,r.y+r.height/2];
                    });
                });
                for (const [x,y] of points) await page.touchscreen.tap(x,y);
                await page.waitForFunction(()=>window.dodiri.length>=5,null,{timeout:2000});
                assert.deepEqual(await page.evaluate(()=>window.dodiri),[0,1,2,3,4]);
            }
        }
        await page.evaluate(() => {
            show('game-board');
            const field=q('#unos-predmet');
            field.focus();
            field.value='ABC';
            k.showKeyboard();
        });
        for (const [width,height] of [[360,740],[568,320],[360,740]]) {
            await page.setViewportSize({width,height});
            await page.waitForTimeout(400);
            await page.evaluate(() => {
                const field=q('#unos-predmet');
                check(k.activeInput===field && document.activeElement===field && field.value==='ABC','rotacija');
                const box=k.getInputScrollContainer().getBoundingClientRect();
                const rect=field.getBoundingClientRect();
                check(rect.top>=box.top-1 && rect.bottom<=box.bottom+1,'polje posle rotacije');
            });
        }
        assert.deepEqual(errors,[]);
        console.log('UI 42 OK – 11 dimenzija, oba pisma, meni, rezimei, dijalozi i tri režima unosa.');
    } finally { await browser.close(); }
}
run().catch(e=>{ console.error(e.message); process.exitCode=1; });
