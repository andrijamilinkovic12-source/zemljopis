// node scripts/render-putnici.cjs [atlas ...] uz dostupne pakete playwright i sharp.
// Za lokalni Chromium zadaj CHROMIUM_PATH. Mreža se ne koristi.
const { chromium } = require('playwright');
const sharp = require('sharp');
const path = require('node:path');
const fs = require('node:fs');
const out = process.env.PUTNICI_OUT || path.resolve(__dirname, '../www/assets/putnici');
const moduli = {
    '/scripts/putnici-3d.mjs': path.join(__dirname, 'putnici-3d.mjs'),
    '/www/vendor/three.module.js': path.join(__dirname, '../www/vendor/three.module.js')
};

(async () => {
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args:['--enable-unsafe-swiftshader']});
    try {
        const page = await browser.newPage();
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.hostname !== 'localhost') return route.abort();
            if (url.pathname === '/') return route.fulfill({contentType:'text/html', body:'<!doctype html><body></body>'});
            if (/^\/www\/assets\/avatars\/[a-z]+-clay-soft-matte-3d\.png$/.test(url.pathname)) {
                return route.fulfill({path:path.resolve(__dirname,'..'+url.pathname)});
            }
            const file = moduli[url.pathname];
            return file ? route.fulfill({path:file,contentType:'application/javascript'}) : route.abort();
        });
        await page.goto('http://localhost/');
        const ids = await page.evaluate(async () => {
            const m = await import('/scripts/putnici-3d.mjs');
            window.render = m.napraviStudio();
            return m.putnici;
        });
        fs.mkdirSync(out, {recursive:true});
        for (const id of process.argv.length > 2 ? process.argv.slice(2) : ids) {
            if (!ids.includes(id)) throw Error(id);
            const podaci = await page.evaluate(id => window.render(id,Array.from({length:20},(_,i)=>i)),id);
            const png = await sharp(Buffer.from(podaci,'base64')).resize(600,672)
                .png({palette:true,colours:256,dither:0,effort:4,compressionLevel:9}).toBuffer();
            fs.writeFileSync(path.join(out,id+'.png'),png);
            console.log(id, png.length);
        }
    } finally {
        await browser.close();
    }
})().catch(err=>{console.error(err);process.exitCode=1});
