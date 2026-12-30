// Samo odabrani moduli. Nema servera, naloga, partije ili spoljne mreže.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');
const { verzije, javniKes } = require('../kes-resursa');
const root = join(__dirname, '../www');
const read = file => readFileSync(join(root, file), 'utf8');
const html = read('index.html');
const css = read('style.css');
const rev = verzije(root);
const kes = javniKes(root);
assert.equal(rev.size, 29);
for (const [file, id] of rev) {
    const url = '/' + file + '?rev=' + id;
    assert.match(kes(url, join(root, file)), /immutable/);
    assert.equal(kes(url+'0', join(root,file)), 'no-cache');
    if (file.startsWith('fonts/')) assert.ok(css.includes(url.slice(1)));
    else if (file.endsWith('.svg')) {
        for (const mod of ['zemljopis-kviz.js','dnevniizazov.js']) assert.ok(read(mod).includes('?rev='+id));
    } else assert.ok(read('kvartalninivo.js').includes(url.slice(1)));
}
for (const file of ['index.html','brisanje.html','game.js','profil','assets/privatno.svg'])
    assert.equal(kes('/'+file+'?rev=123', join(root,file)),null);

async function proveri() {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
    try {
        const page = await browser.newPage({serviceWorkers:'block'});
        const errors = [], hits = new Map();
        page.on('pageerror', e => errors.push(e.message));
        let kvar = true, pusti;
        const kasnjenje = new Promise(r => { pusti = r; });
        await page.route('**/*', async r => {
            const u = new URL(r.request().url());
            if (u.origin !== 'https://lokalno.invalid') return r.abort();
            const f = u.pathname.slice(1);
            if (!f) return r.fulfill({contentType:'text/html', body:'<!doctype html><body data-tema="grad"><div class="screen active"><div id="k"></div><div id="d"></div><div id="m"></div></div></body>'});
            if (!rev.has(f) && f !== 'assets/grad-clay/poster.png') return r.abort();
            hits.set(f, (hits.get(f)||0)+1);
            if (f.endsWith('srbija.svg')) await kasnjenje;
            if (f.endsWith('ceska.svg') || (kvar && (f.endsWith('.geojson') || f.endsWith('gl.js'))))
                return r.fulfill({status:503,body:''});
            return r.fulfill({path:join(root,f)});
        });
        await page.goto('https://lokalno.invalid/');
        await page.addStyleTag({content:'.kviz-map-picker,.dnevni-karta{width:350px;display:flex;overflow:hidden}' + read('kviz-prikaz.css')});
        const font = html.match(/<script>\s*\/\/ Pre učitavanja stilova[\s\S]*?<\/script>/)[0].slice(8,-9);
        for (const pismo of ['latinica','cirilica']) {
            await page.evaluate(pismo => localStorage.setItem('zemljopis_uredjaj_v1',JSON.stringify({pismo})), pismo);
            await page.addScriptTag({content:font});
            const put = await page.locator('link[as=font]').last().getAttribute('href');
            assert.ok(put.includes(pismo === 'cirilica' ? 'montserrat' : 'poppins'));
            assert.ok(put.endsWith('?rev='+rev.get(put.split('?')[0])));
        }
        for (const f of ['asset-preloader','pikado','dnevniizazov','zemljopis-kviz','ekspedicije','kvartalninivo'])
            await page.addScriptTag({content:read(f+'.js').split('KvizManager.init();')[0]});
        assert.ok(await page.evaluate(async () => {
            const p = AssetPreloader, url = p.poster('grad');
            const a = p.ucitajPoster(url);
            return a === p.ucitajPoster(url) && !!(await a)?.naturalWidth;
        }));
        assert.equal(hits.get('assets/grad-clay/poster.png'),1);
        await page.evaluate(() => {
            window.sada = 10;
            const d = DnevniIzazovManager, k = KvizManager;
            Object.assign(d,{izazovUToku:true, rokAt:20, sadaServer:()=>sada, sacuvajUnos:v=>window.unos=v});
            Object.assign(k,{krajRundeAt:20, serverSada:()=>sada,
                napraviFormu:e=>e, napraviKarticuIzazova:e=>e});
            const z = {grad:'Primer',mapa:'srbija'};
            d.prikaziPikado(document.querySelector('#d'),z,'');
            k.renderujPikado(document.querySelector('#k'),{izazovi:[z]});
            window.unesi = () => {
                for (const card of document.querySelectorAll('.dnevni-karta,.kviz-map-picker')) {
                    card.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp'}));
                    card.click();
                }
                return [!!window.unos, !document.querySelector('.kviz-round-submit').disabled];
            };
        });
        assert.deepEqual(await page.evaluate(()=>unesi()),[false,false]);
        pusti();
        await page.waitForFunction(()=>!document.querySelector('[data-karta]'));
        assert.equal(hits.get('assets/kviz-pikado-srbija.svg'),1);
        assert.deepEqual(errors,[]);
        assert.ok(await page.evaluate(()=> [...document.querySelectorAll('.kviz-map-platno img')].every(i=>i.width && i.height)));
        assert.deepEqual(await page.evaluate(()=>unesi()),[true,true]);
        await page.evaluate(()=>{
            const z={grad:'Primer',mapa:'srbija'};
            document.querySelector('#k').replaceChildren();
            DnevniIzazovManager.prikaziPikado(document.querySelector('#d'),z,'');
            KvizManager.renderujPikado(document.querySelector('#k'),{izazovi:[z]});
            window.sada=21;
        });
        await page.waitForFunction(()=>!document.querySelector('[data-karta]'));
        assert.deepEqual(await page.evaluate(()=>unesi()),[false,false]);
        await page.evaluate(()=>{
            window.sada=10;
            DnevniIzazovManager.prikaziPikado(document.querySelector('#d'),{grad:'Primer',mapa:'ceska'},'');
        });
        await page.waitForSelector('[data-karta=greska]',{state:'attached'});
        assert.equal(hits.get('assets/kviz-pikado-ceska.svg'),2);
        assert.equal(await page.evaluate(()=>unesi()[0]),false);
        await page.evaluate(()=>KvartalniNivoManager.pripremiVektorskuMapu({},document.querySelector('#m')));
        assert.equal(await page.locator('.put-greska').count(),1);
        kvar = false;
        assert.ok(await page.evaluate(async()=>{
            const m=KvartalniNivoManager;
            const a=m.ucitajGranice(), b=m.ucitajMapLibre();
            return a===m.ucitajGranice() && b===m.ucitajMapLibre() && (await a)?.features.length>0 && await b;
        }));
        assert.equal(hits.get('assets/world-boundaries.geojson'),2);
        assert.equal(hits.get('vendor/maplibre-gl.js'),2);
        assert.equal(hits.get('vendor/maplibre-gl.css'),1);
        // Prave granice i MapLibre, bez profila, prijatelja i animacije putnika.
        await page.evaluate(async()=>{
            const m=KvartalniNivoManager;
            const el=document.querySelector('#m');
            el.replaceChildren();
            el.parentElement.classList.add('put-oko-sveta-route-card');
            el.style.cssText='width:360px;height:300px';
            m.statistika.ciklus='2026-Q4';
            Object.assign(m,{
                putNaEtapi:()=>({tacke:[[15,42],[21,47]],put:[[15,42]],sledeca:1}),
                prikaziPrijateljeNaPutu(){},pripremiCeoEkran(){},dodajNaziveStajalista(){}
            });
            window.Putnici={naMapi(){window.putSpreman=true;}};
            await m.pripremiVektorskuMapu({trenutni:{id:'proba'}},el);
        });
        await page.waitForFunction(()=>window.putSpreman || document.querySelector('.put-greska'),null,{timeout:12000});
        assert.ok(await page.evaluate(()=>{
            const mapa=KvartalniNivoManager.mapLibreInstanca;
            const ok=window.putSpreman && mapa.isSourceLoaded('granice-sveta') && !document.querySelector('.put-greska');
            mapa?.remove();
            return ok;
        }), 'GeoJSON prikaz u WebGL-u');
        assert.deepEqual(errors,[]);
        console.log('52 OK — keš, pisma, poster, oba pikada, rok, kvar, oporavak i deljenje zahteva.');
    } finally { await browser.close(); }
}
proveri().catch(e=>{console.error(e);process.exitCode=1;});
