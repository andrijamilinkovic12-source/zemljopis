// Samo izolovane scene i simulirani Android događaji.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const root=join(__dirname,'../www');
async function proveri(){
    const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
    try {
        const page=await browser.newPage({serviceWorkers:'block'});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.route('**/*',r=>{
            const url=new URL(r.request().url());
            if(url.origin!=='https://probe.invalid')return r.abort();
            const file=url.pathname.slice(1);
            if(!file)return r.fulfill({contentType:'text/html',body:
                '<body data-tema="grad"><div id="splash-screen" class="screen active">'+
                '<div class="splash-brand-mark-3d"><img class="splash-brand-fallback" src="assets/zemljopis-splash-logo-clay-3d-v5.png">'+
                '<canvas class="splash-logo-canvas"></canvas></div></div><div id="main-menu" class="screen"></div></body>'});
            if(!/^(?:splash-logo-3d\.js|vendor\/three\.module\.js|assets\/[\w/-]+\.(?:png|webp))$/.test(file))return r.abort();
            return r.fulfill({path:join(root,file)});
        });
        await page.goto('https://probe.invalid/');
        await page.evaluate(()=>{
            window.Game={socket:null};
            const timers=new Set(), start=window.setInterval, stop=window.clearInterval;
            window.setInterval=(fn,ms)=>{const t=start(fn,ms);if(ms===5000)timers.add(t);return t;};
            window.clearInterval=t=>{timers.delete(t);stop(t);};
            window.broj=()=>timers.size;
            window.pauza=p=>{
                window.zemljopisZvukPauza=p;
                dispatchEvent(new Event('zemljopis-zvuk-stanje'));
            };
        });
        for(const f of ['animacije','sobaprijatelja','asset-preloader','grad-live-canvas','theme-live-png','putnici'])
            await page.addScriptTag({path:join(root,f+'.js')});
        await page.addScriptTag({url:'/splash-logo-3d.js',type:'module'});
        await page.waitForSelector('.is-ready',{state:'attached',timeout:8000});
        assert.equal(await page.evaluate(()=>{
            for(let i=0;i<20;i++)SobaPrijateljaManager.init();
            return broj();
        }),1);
        for(let i=0;i<4;i++){
            await page.evaluate(()=>{
                window.stariLogo=document.querySelector('.splash-logo-canvas');
                document.querySelector('#splash-screen').classList.remove('active');
                document.querySelector('#main-menu').classList.add('active');
            });
            await page.waitForFunction(()=>!stariLogo.isConnected && [...document.querySelectorAll('body > canvas')].some(c=>c.width===588&&!c.hidden),null,{timeout:8000});
            assert.ok(await page.evaluate(()=>{
                const c=[...document.querySelectorAll('body > canvas')].find(c=>c.width===588);
                dispatchEvent(new Event('zemljopis-memorija'));
                if(!c.isConnected||c.width!==588)return false;
                pauza(true);
                dispatchEvent(new Event('zemljopis-memorija'));
                window.staraScena=c;
                return broj()===0 && !c.isConnected;
            }));
            await page.waitForFunction(()=>staraScena.width===1 && staraScena.height===1);
            await page.evaluate(()=>pauza(false));
            await page.waitForFunction(()=>broj()===1 && staraScena.isConnected && !staraScena.hidden);
            await page.evaluate(()=>{
                document.querySelector('#main-menu').classList.remove('active');
                document.querySelector('#splash-screen').classList.add('active');
            });
            await page.waitForSelector('.is-ready',{state:'attached',timeout:8000});
        }
        assert.ok(await page.evaluate(()=>{
            for(let i=0;i<20;i++){
                let kraj;
                const mapa={getContainer:()=>document.body,project:()=>({x:0,y:0}),on(){},once:(tip,fn)=>{if(tip==='remove')kraj=fn;}};
                Putnici.naMapi(mapa,[[0,0],[1,1]],'atlas',null,()=>{});
                const c=document.querySelector('.putnik-na-mapi');
                kraj();
                if(c.isConnected||c.width!==1||c.slikaPutnika)return false;
            }
            return true;
        }));
        assert.deepEqual(errors,[]);
        console.log('53 OK — 4 povratka logotipa i Canvas scene, jedan interval, 20 uklanjanja putnika.');
    }finally{await browser.close();}
}
proveri().catch(e=>{console.error(e);process.exitCode=1;});
