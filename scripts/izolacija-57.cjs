'use strict';
const { randomUUID } = require('node:crypto');
const { testBaza } = require('../rezimi');

function izoluj(e = process.env) {
    if (e.NODE_ENV !== 'test' || e.ZEMLJOPIS_LOKALNA_INTEGRACIJA !== 'true' ||
        e.TEST_SERVER_URL || e.MONGO_URI || e.ZEMLJOPIS_TEST_MODE === 'true') {
        throw Error('Potrebna je zasebna lokalna integracija bez zadatog servera i baze.');
    }
    const id = randomUUID().replaceAll('-', '');
    const uri = testBaza(id);
    const env = Object.freeze({
        NODE_ENV: 'development', ZEMLJOPIS_INTEGRACIJA: id, MONGO_URI: uri,
        ...Object.fromEntries(['SystemRoot','TEMP','TMP','TMPDIR'].filter(k => e[k]).map(k => [k,e[k]]))
    });
    async function povezi(db) {
        if (db.connection.readyState !== 0 || uri !== testBaza(id)) throw Error('Baza nije izolovana.');
        await db.connect(uri, { serverSelectionTimeoutMS: 5000 });
        if (db.connection.name !== 'zemljopis_test_' + id || db.connection.host !== '127.0.0.1') {
            await db.disconnect();
            throw Error('Pogrešno odredište testa.');
        }
    }
    // Zauzet port ne sme preusmeriti test na tuđi lokalni proces.
    function spreman(proces) {
        return new Promise((resolve, reject) => {
            const kraj = ok => {
                clearTimeout(timer);
                proces.off('exit', greska);
                proces.off('error', greska);
                proces.off('message', poruka);
                if (ok) resolve();
                else reject(Error('Lokalni testni server nije potvrdio pokretanje.'));
            };
            const greska = () => kraj(false);
            const poruka = m => kraj(m?.spreman === true);
            const timer = setTimeout(greska, 15000);
            proces.once('exit', greska).once('error', greska).once('message', poruka);
        });
    }
    return Object.freeze({ env, povezi, spreman });
}
module.exports = izoluj;
