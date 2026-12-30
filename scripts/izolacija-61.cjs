'use strict';
// Učitava se i u podprocesima sintetičkih testova oporavka.
if (process.env.NODE_ENV !== 'test' || process.env.ZEMLJOPIS_TEST_MODE !== 'true')
    throw Error('Nedostaje izolovani testni režim.');
const stop = () => { throw Error('Mreža ili baza nisu dozvoljene u regresiji 61.'); };
const net = require('node:net');
net.Socket.prototype.connect = net.Server.prototype.listen = global.fetch = stop;
require('node:dgram').Socket.prototype.send = stop;
for (const dns of [require('node:dns'),require('node:dns/promises')]) {
    for (const k of Object.keys(dns)) if (/^(lookup|resolve|reverse)/.test(k)) dns[k] = stop;
}
require('node:module').syncBuiltinESMExports();
require('dotenv').config = () => ({});
if (process.env.REGRESIJA_61 === 'node') {
    const db = require('mongoose');
    db.connect = db.Connection.prototype.openUri = stop;
} else if (process.env.REGRESIJA_61 === 'browser') {
    const { chromium } = require('playwright');
    const launch = chromium.launch.bind(chromium);
    chromium.launch = async () => {
        const browser = await launch({channel:'msedge',headless:true,args:[
            '--disable-background-networking','--disable-component-update','--disable-sync',
            '--disable-quic','--no-first-run','--disable-domain-reliability',
            '--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=<-loopback>',
            '--host-resolver-rules=MAP * ~NOTFOUND'
        ]});
        const page = browser.newPage.bind(browser);
        browser.newPage = async options => {
            const p = await page({...options,offline:true,serviceWorkers:'block'});
            // Lokalne page.route simulacije imaju prednost nad ovom zabranom.
            await p.context().route('**/*', r => r.abort());
            return p;
        };
        return browser;
    };
} else throw Error('Nepoznat skup provera.');
