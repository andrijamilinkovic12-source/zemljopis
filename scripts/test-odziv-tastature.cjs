// Run with Playwright and a local Chromium browser. No game server is needed.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const www = path.join(__dirname, '../www');

async function test() {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
    try {
        const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><input class="game-input"><div id="custom-keyboard"></div><button id="btn-haptika"><span></span></button>');
        await page.addStyleTag({ content: 'button{height:42px;width:30px;touch-action:none;padding:0}img{width:15px}' });
        await page.addScriptTag({ path: path.join(www, 'pismo.js') });
        await page.addScriptTag({ path: path.join(www, 'podesavanja.js') });
        await page.addScriptTag({ content: fs.readFileSync(path.join(www, 'keyboard.js'), 'utf8') });
        await page.evaluate(() => {
            window.pulses = [];
            window.samples = [];
            window.Capacitor = { Plugins: { DisplayLayout: {
                keyboardTap: async ({medium}) => pulses.push(medium)
            } } };
            Object.defineProperty(window, 'localStorage', {value: {setItem() {}}});
            KeyboardManager.init();
            const field = document.querySelector('input');
            // Fokus sa fizičke tastature ne otvara panel. Dodirni polje pre provere tastera.
            field.click();
            if (document.querySelector('#custom-keyboard').inert) throw Error('Tastatura se nije otvorila');
            let start;
            document.addEventListener('pointerdown', () => { start = performance.now(); }, true);
            field.addEventListener('input', () => samples.push(performance.now() - start));
        });
        const cdp = await page.context().newCDPSession(page);
        const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints});
        const point = async (key, id = 1) => {
            const b = await page.locator('[data-key="' + key + '"]:visible').boundingBox();
            return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
        };
        const value = () => page.locator('input').inputValue();
        const a = await point('A');
        await touch('touchStart', a);
        await page.waitForTimeout(90);
        assert.equal(await value(), 'A', 'Upis mora da se desi pre podizanja prsta');
        await touch('touchStart', a, await point('S', 2));
        await touch('touchEnd');
        assert.equal(await value(), 'AS');
        for (const key of ['DŽ', '{space}', 'F', '{backspace}']) {
            await touch('touchStart', await point(key));
            await touch('touchEnd');
        }
        assert.equal(await value(), 'ASDŽ ');
        assert.deepEqual(await page.evaluate(() => pulses), Array(6).fill(true));
        await page.evaluate(() => PodesavanjaManager.toggleHaptika());
        await page.locator('[data-key="A"]').tap();
        assert.equal(await value(), 'ASDŽ A');
        assert.equal(await page.evaluate(() => pulses.length), 6);
        await page.evaluate(() => {
            PodesavanjaManager.toggleHaptika();
            PodesavanjaManager.postavke.pismo = 'cirilica';
            KeyboardManager.renderKeyboard();
        });
        await page.locator('[data-key="Љ"]').tap();
        assert.equal(await value(), 'ASDŽ AЉ');
        assert.deepEqual(await page.evaluate(() => pulses.slice(6)), [false, false]);
        await page.evaluate(() => PodesavanjaManager.toggleHaptika());
        await page.locator('[data-key="Њ"]').press('Enter');
        assert.equal(await value(), 'ASDŽ AЉЊ');
        await page.locator('.kb-page').tap();
        assert.equal(await page.locator('.kb-page').innerText(), 'АБВ');
        for (const key of ['2', '-', '3', '{backspace}']) {
            await page.locator('[data-key="' + key + '"]:visible').tap();
        }
        assert.equal(await value(), 'ASDŽ AЉЊ2-');
        await page.locator('.kb-page').tap();
        assert.equal(await page.locator('.kb-page').innerText(), '123');
        await page.locator('.kb-enter').tap();
        assert.ok(await page.evaluate(() => KeyboardManager.activeInput === null));
        assert.deepEqual(await page.evaluate(() => pulses.slice(8)), Array(9).fill(true));
        assert.deepEqual(errors, []);
        console.log('OK — pointerdown do input, ms (bez fizičke tastature i iscrtavanja):',
            await page.evaluate(() => samples.slice(0, 8)));
    } finally {
        await browser.close();
    }
}
test().catch(e => { console.error(e); process.exitCode = 1; });
