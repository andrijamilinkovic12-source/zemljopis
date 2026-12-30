// Izdvojeni medaljon, kompas i pejzaž, bez pokretanja igre ili servera.
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const www = join(__dirname, '../www');
const source = readFileSync(join(www,'index.html'),'utf8');
const fragment = source.slice(source.indexOf('<div id="splash-screen"'),source.indexOf('<div class="splash-logo"'));
assert.ok(fragment.includes('splash-logo-canvas'));
const modules = ['clay-props.js','splash-live.js','splash-logo-3d.js','vendor/three.module.js'];
const html = '<!doctype html><link href="style.css" rel="stylesheet"><body>'+fragment+
    '</div></div><script src="clay-props.js"></script><script src="splash-live.js"></script>'+
    '<script type="module" src="splash-logo-3d.js"></script>';

async function check() {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
    try {
        for (const fallback of [false,true]) {
            const page = await browser.newPage({ offline:true, viewport:{width:390,height:844},
                reducedMotion:fallback?'reduce':'no-preference' });
            const seen=new Set(), errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            if (fallback) await page.addInitScript(()=>{
                const get=HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext=function(type,...args){
                    return ['webgl2','webgl','experimental-webgl'].includes(type) ? null : get.call(this,type,...args);
                };
            });
            await page.route('**/*',route=>{
                const url=new URL(route.request().url());
                if(url.origin!=='https://logo.invalid') return route.abort();
                const f=url.pathname.slice(1);
                if(!f) return route.fulfill({contentType:'text/html',body:html});
                if(modules.includes(f)) seen.add(f);
                else if(f!=='style.css' && !/^(assets|fonts)\/[\w/-]+\.(png|webp|svg|woff2)$/.test(f)) return route.abort();
                return route.fulfill({path:join(www,f)});
            });
            await page.goto('https://logo.invalid/');
            await page.waitForFunction(()=>!document.querySelector('#splash-landscape').hidden &&
                document.querySelector('.splash-brand-fallback').naturalWidth>0 &&
                customElements.get('clay-compass')!==undefined);
            assert.equal(seen.size,modules.length);
            const ready=page.locator('.splash-brand-mark-3d.is-ready');
            if(fallback){
                assert.equal(await ready.count(),0);
                assert.ok(await page.locator('.splash-brand-fallback').isVisible());
                assert.equal(await page.locator('.splash-medallion').evaluate(el=>getComputedStyle(el).animationName),'none');
            } else if(await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))) {
                await ready.waitFor({state:'attached',timeout:8000});
            }
            assert.equal(errors.length,0,errors.join(' / '));
            console.log('OK 50',fallback?'smanjeni pokret i PNG':await ready.count()?'WebGL i Canvas':'Canvas i PNG, WebGL nedostupan');
            await page.close();
        }
    } finally { await browser.close(); }
}
check().catch(e=>{console.error(e.message);process.exitCode=1});
