// Lokalna provera prelaza između tema bez servera i naloga.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const www = path.resolve(__dirname, '../www');
const teme = ['drzava', 'grad', 'planina', 'okean', 'zivotinja', 'predmet', 'biljka'];

async function proveri() {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
    try {
        const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
        const greske = [];
        page.on('pageerror', e => greske.push(e.message));
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            const fajl = path.resolve(www, '.' + url.pathname);
            if (url.origin !== 'http://igra.test' || !fajl.startsWith(www + path.sep)) return route.abort();
            if (url.pathname === '/test.html') return route.fulfill({
                contentType: 'text/html',
                body: '<body data-tema="drzava"><div id="main-menu" class="active"></div><div id="tokeni-screen"></div></body>'
            });
            if (!fs.existsSync(fajl)) return route.abort();
            return route.fulfill({ path: fajl });
        });
        await page.goto('http://igra.test/test.html');
        await page.evaluate(() => {
            window.slike = [];
            window.Image = class extends Image {
                constructor(...args) {
                    super(...args);
                    slike.push(new WeakRef(this));
                }
            };
        });
        const html = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
        for (const [, src] of html.matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"/g)) {
            if (/asset-preloader|live-canvas|theme-live-png|reka-lily-tracks|zivotinja-clay\/layout/.test(src)) {
                await page.addScriptTag({ url: src });
            }
        }
        const spremno = () => page.waitForFunction(() =>
            document.body.dataset.scena === document.body.dataset.tema &&
            document.querySelectorAll('.theme-live-png').length === 1 &&
            document.querySelector('.theme-live-png:not([hidden])'));
        const promeni = tema => page.evaluate(t => { document.body.dataset.tema = t; }, tema);
        const proveriSobe = async () => {
            await spremno();
            await page.evaluate(() => {
                window.scena = document.querySelector('.theme-live-png');
                document.querySelector('#main-menu').classList.remove('active');
                document.querySelector('#tokeni-screen').classList.add('active');
            });
            assert.ok(await page.evaluate(() => scena === document.querySelector('.theme-live-png')));
            await page.evaluate(() => { window.scena = null; });
        };
        const cdp = await page.context().newCDPSession(page);
        async function brojSlika() {
            await cdp.send('HeapProfiler.collectGarbage');
            return page.evaluate(() => slike.filter(ref => ref.deref()).length);
        }
        await proveriSobe();
        const pocetniBroj = await brojSlika();
        for (const tema of [...teme.slice(1), 'drzava']) {
            await promeni(tema);
            await spremno();
        }
        assert.ok(await brojSlika() <= pocetniBroj, 'Zadržane su slike ranijih tema');
        for (const tema of ['grad', 'predmet', 'grad', 'zivotinja', 'planina', 'zivotinja']) await promeni(tema);
        await spremno();
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.waitForFunction(() => !document.querySelector('.theme-live-png'));
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await spremno();
        await page.evaluate(() => document.querySelector('#tokeni-screen').classList.remove('active'));
        await page.waitForFunction(() => !document.querySelector('.theme-live-png'));
        await page.evaluate(() => document.querySelector('#main-menu').classList.add('active'));
        await spremno();
        assert.deepEqual(greske, []);
        console.log('OK — sedam tema, oslobađanje slika, brzo menjanje, smanjeno kretanje i nastavak.');
    } finally {
        await browser.close();
    }
}

proveri().catch(error => { console.error(error); process.exitCode = 1; });
