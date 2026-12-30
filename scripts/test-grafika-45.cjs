// Izolovan DOM, bez inicijalizacije igre, profila, servera i pristupa mreži.
const {chromium} = require('playwright');
const {readFileSync, readdirSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const www = join(__dirname, '../www');
const read = f => readFileSync(join(www, f), 'utf8');
async function run() {
    const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'});
    try {
        const page = await browser.newPage({offline:true, isMobile:true, reducedMotion:'reduce'});
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const html = read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
            .replace(/<link[^>]*href="([^"?]+\.css)[^>]*>/g,(_,f)=>'<style>'+read(f)+'</style>')
            .replace(/<link[^>]*>/gi,'').replace(/\s(?:href|on\w+)="[^"]*"/gi,'');
        let delay = null;
        const missing = new Set();
        await page.route('**/*',async route=>{
            const url = new URL(route.request().url());
            if (url.origin !== 'https://grafika.invalid') return route.abort();
            if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:html});
            const f = url.pathname.slice(1);
            if (f==='assets/predmet-clay/globe-png.js') return route.fulfill({path:join(www,f)});
            if (f==='assets/missing-reka.png') return route.abort();
            if (delay && f === delay.file) await delay.wait;
            if (!/^(assets|fonts)\/[\w/-]+\.(png|svg|woff2|webp)$/.test(f) || missing.has(f)) return route.abort();
            return route.fulfill({path:join(www,f)});
        });
        await page.setViewportSize({width:393,height:852});
        await page.goto('https://grafika.invalid/');
        await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
        await page.evaluate(()=>{
            document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('active',s.id==='main-menu'));
            document.body.dataset.tema='drzava';
        });
        for (const [,src] of read('index.html').matchAll(/<script[^>]* src="([^"?]+)/g)) {
            if (/^(termini|category-icons|clay-props|.*live-canvas|theme-live-png|reka-lily-tracks|assets\/zivotinja-clay\/layout)\.js$/.test(src))
                await page.addScriptTag({content:read(src)});
        }
        const choose = t=>page.evaluate(t=>document.body.dataset.tema=t,t);
        const ready = t=>page.waitForFunction(t=>document.body.dataset.scena===t,t,{timeout:5000});
        const live = ()=>page.waitForFunction(()=>document.querySelector('.theme-live-png:not([hidden])'),null,{timeout:6000});
        const themes=['drzava','grad','planina','okean','biljka','zivotinja','predmet'];
        const shot=async()=>console.log((await page.screenshot({type:'jpeg',quality:78})).toString('base64'));
        for (const t of themes) {
            await choose(t);
            await ready(t);
            if (process.argv.includes('--slika') && process.argv.includes(t)) {
                await page.setViewportSize({width:+process.argv[4],height:+process.argv[5]});
                if (process.argv.includes('--cir')) await page.evaluate(()=>{
                    document.querySelector('.top-half .big-mode-label').textContent='ЈАВНИ МЕЧ';
                    document.querySelector('.bottom-half .big-mode-label').textContent='ПОЗОВИ ПРИЈАТЕЉЕ';
                });
                await page.waitForTimeout(350);
                await shot();
                return;
            }
            for (const [width,height] of [[568,320],[640,360],[740,360],[915,412],[320,568],[393,852],[360,900],[768,1024]]) {
                await page.setViewportSize({width,height});
                await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
                const result=await page.evaluate(()=>{
                    const q=s=>document.querySelector('#main-menu '+s);
                    const circle=q('.big-circle').getBoundingClientRect();
                    const issues=[];
                    const style=document.body.style;
                    if (parseFloat(style.getPropertyValue('--extension-h'))+1<document.body.clientHeight) issues.push('extension');
                    if(innerHeight===900) {
                        const strips=getComputedStyle(document.body,'::before').backgroundImage;
                        const id=document.body.dataset.tema;
                        if (!strips.includes(id+'-bottom.webp') ||
                            (['predmet','zivotinja','biljka'].includes(id) && !strips.includes(id+'-top.webp')))
                            issues.push('pogrešna traka');
                    }
                    for (const pair of [['JAVNI MEČ','POZOVI PRIJATELJE'],['ЈАВНИ МЕЧ','ПОЗОВИ ПРИЈАТЕЉЕ']]) {
                        document.querySelectorAll('#main-menu .circle-half .big-mode-label').forEach((label,i)=>{
                            label.textContent=pair[i];
                            const half=label.parentElement.getBoundingClientRect();
                            const range=document.createRange();
                            range.selectNodeContents(label);
                            const lines=[...range.getClientRects()];
                            if (i===1 && circle.width<=210 && lines.length!==2) issues.push('prelom');
                            if (!lines.length || lines.length>2) issues.push('lines');
                            for (const rect of lines) {
                                const dx=Math.max(circle.x+circle.width/2-rect.left,rect.right-circle.x-circle.width/2);
                                const dy=Math.max(circle.y+circle.height/2-rect.top,rect.bottom-circle.y-circle.height/2);
                                const margin=circle.width/2-Math.hypot(dx,dy);
                                if (margin<5 || rect.top<half.top || rect.bottom>half.bottom || rect.left<0 || rect.right>innerWidth)
                                    issues.push([pair[i],margin,rect.top-half.top,half.bottom-rect.bottom]);
                            }
                        });
                    }
                    return issues;
                });
                assert.deepEqual(result,[],t+' '+width+'x'+height+' '+JSON.stringify(result));
            }
        }
        const strips = readdirSync(join(www,'assets/theme-extensions')).filter(f=>f.endsWith('.webp'));
        assert.equal(strips.length,10);
        for (const f of strips) {
            const size = await page.evaluate(async file=>{
                const img = new Image();
                img.src='assets/theme-extensions/'+file;
                await img.decode();
                return [img.naturalWidth,img.naturalHeight];
            },f);
            assert.deepEqual(size,/^(zivotinja|predmet)/.test(f)?[793,456]:f.startsWith('biljka')?[811,227]:[848,276],f);
        }
        await page.setViewportSize({width:393,height:852});
        const icon=page.locator('[data-theme-tile="okean"] img');
        missing.add('assets/category-reka-clay-3d.png');
        await icon.evaluate(i=>{i.loading='eager';i.src='assets/missing-reka.png';});
        await page.waitForFunction(()=>document.querySelector('[data-theme-tile="okean"] img').src.endsWith('category-reka.svg'));
        await icon.evaluate(i=>i.decode());
        let release;
        delay={file:'assets/grad-clay/poster.png',wait:new Promise(r=>release=r)};
        const pending=page.waitForRequest(r=>r.url().endsWith(delay.file),{timeout:4000});
        await choose('grad');
        await pending;
        assert.equal(await page.evaluate(()=>document.body.dataset.scena),'predmet');
        await choose('planina');
        await ready('planina');
        release();
        delay=null;
        const cdp = await page.context().newCDPSession(page);
        await page.evaluate(()=>{
            const draw = CanvasRenderingContext2D.prototype.drawImage;
            window.draws=0;
            CanvasRenderingContext2D.prototype.drawImage=function(...args){
                if (this.canvas.classList.contains('theme-live-png')) window.draws++;
                return draw.apply(this,args);
            };
        });
        await page.emulateMedia({reducedMotion:'no-preference'});
        await live();
        await page.evaluate(()=>{window.RekaLilyTracks=undefined;});
        for (const t of themes) {
            await choose(t);
            await ready(t);
            await live();
            assert.equal(await page.locator('.theme-live-png').count(),1);
            await page.evaluate(()=>window.draws=0);
            await page.waitForTimeout(500);
            const heap = await cdp.send('Runtime.getHeapUsage');
            console.log(t,Math.round(heap.usedSize/1048576)+'MiB JS',await page.evaluate(()=>{
                const el=document.querySelector('.theme-live-png');
                return [el.naturalWidth||el.width,el.naturalHeight||el.height,window.draws];
            }));
        }
        await choose('grad');
        await ready('grad');
        await live();
        // Ubrizgaj grešku pre keša dekodiranih slika pregledača.
        await page.evaluate(()=>{
            window.fail=new Set(['assets/predmet-clay/window.png']);
            window.Image=class extends Image {
                get src(){return super.src;}
                set src(url){super.src=fail.has(url.split("?")[0])?'data:image/png;base64,AAAA':url;}
            };
        });
        await choose('predmet');
        await ready('predmet');
        await page.waitForFunction(()=>!document.querySelector('.theme-live-png'),null,{timeout:3000});
        assert.match(await page.evaluate(()=>getComputedStyle(document.body,'::after').backgroundImage),/predmet.png/);
        await choose('grad');
        await ready('grad');
        await page.evaluate(()=>fail.add('assets/theme-live-v2/predmet.png'));
        await choose('predmet');
        await ready('predmet');
        assert.match(await page.evaluate(()=>getComputedStyle(document.body).backgroundImage),/predmet-soft-matte/);
        await page.evaluate(()=>fail.add('assets/predmet-soft-matte-bg-reka-clean-v2.png'));
        await choose('grad');
        await ready('grad');
        await choose('predmet');
        await ready('predmet');
        assert.match(await page.evaluate(()=>getComputedStyle(document.body).backgroundImage),/linear-gradient/);
        await page.evaluate(()=>fail.clear());
        await live();
        for (const [theme,file] of Object.entries({
            grad:'grad-clay/square.png', planina:'planina-clay/valley.png', okean:'reka-clay/river.png',
            zivotinja:'zivotinja-clay/waterfall.png', drzava:'theme-live-v3/drzava-sprites/plane-atlas.png'
        })) {
            await page.evaluate(file=>{
                fail.clear();
                fail.add('assets/'+file);
                window.failed=false;
                window.addEventListener('theme-live-failed',()=>window.failed=true,{once:true});
            },file);
            await choose(theme);
            await ready(theme);
            if(theme==='drzava'){
                await live();
                assert.equal(await page.locator('img.theme-live-png').count(),1);
            } else {
                await page.waitForFunction(()=>window.failed,null,{timeout:3000});
                assert.equal(await page.locator('.theme-live-png:not([hidden])').count(),0);
                assert.match(await page.evaluate(()=>getComputedStyle(document.body,'::after').backgroundImage),/png/);
            }
        }
        await page.evaluate(()=>fail.clear());
        await choose('grad');
        await ready('grad');
        await live();
        await page.evaluate(()=>{
            // U testu se koristi ista greška preuzimanja kao za oštećen APNG.
            const src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
            Object.defineProperty(HTMLImageElement.prototype,'src',{
                ...src,set(value){src.set.call(this,String(value).includes('biljka-live.png')?'data:image/png;base64,AAAA':value);}
            });
        });
        await choose('biljka');
        await ready('biljka');
        await page.waitForFunction(()=>document.querySelector('img.theme-live-png[hidden]:not([src])'),null,{timeout:3000});
        assert.match(await page.evaluate(()=>getComputedStyle(document.body,'::after').backgroundImage),/biljka.png/);
        assert.deepEqual(errors,[]);
        console.log('OK 7 × 8 × 2');
    } finally {await browser.close();}
}
run().catch(e=>{console.error(e.message,e.stack.split("\n")[1]?.split("45.cjs:").pop());process.exitCode=1;});
