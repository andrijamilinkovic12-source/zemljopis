'use strict';
const path = require('node:path');
const os = require('node:os');

const zastavice = ['ZEMLJOPIS_TEST_MODE', 'ZEMLJOPIS_TEST_REKLAME', 'ZEMLJOPIS_TEST_RIZNICA',
    'CHAT_TEST_UVEK_TRAZI_PRAVILA', 'GOOGLE_AUTH_DEV_MODE', 'KVIZ_TEST_BOT', 'DNEVNI_TEST_PONAVLJANJE'];
const testPodaci = ['KVARTALNI_TEST_CIKLUS','KVARTALNI_TEST_PROFIL_PREFIX','ZEMLJOPIS_TEST_DNEVNIK',
    'TEST_SERVER_URL','ZEMLJOPIS_INTEGRACIJA','ZEMLJOPIS_LOKALNA_INTEGRACIJA'];
function pravila(e = process.env) {
    const razvoj = e.NODE_ENV === 'development';
    const izolovan = e.ZEMLJOPIS_TEST_MODE === 'true' &&
        (razvoj || e.NODE_ENV === 'test' || !e.NODE_ENV);
    const test = izolovan && e.NODE_ENV === 'test';
    const simulacija = izolovan || (razvoj && e.ZEMLJOPIS_TEST_REKLAME === 'true');
    return Object.freeze({
        razvoj, izolovan, simulacija,
        kvartal: razvoj || izolovan,
        bot: razvoj && e.KVIZ_TEST_BOT === 'true',
        dnevni: (razvoj || test) && e.DNEVNI_TEST_PONAVLJANJE === 'true',
        chat: (razvoj || test) && e.CHAT_TEST_UVEK_TRAZI_PRAVILA === 'true',
        riznica: razvoj && simulacija && e.ZEMLJOPIS_TEST_RIZNICA === 'true',
        google(socket) {
            if (e.GOOGLE_AUTH_DEV_MODE !== 'true') return false;
            return test || (razvoj && !socket?.handshake?.headers?.['x-forwarded-for'] &&
                ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(socket?.handshake?.address));
        }
    });
}

function odbij(polje) { throw Error('Nesaglasna konfiguracija Zemljopisa: ' + polje); }
function testBaza(id) {
    if (!/^[a-f0-9]{32}$/.test(id)) odbij('ZEMLJOPIS_INTEGRACIJA');
    return 'mongodb://127.0.0.1:27017/zemljopis_test_' + id + '?directConnection=true';
}

function porekla(e, produkcija) {
    const polje = e.SOCKET_CORS_ORIGINS ? 'SOCKET_CORS_ORIGINS' : 'CORS_ORIGINS';
    const lista = String(e[polje] || '').split(',').map(s => s.trim()).filter(Boolean);
    return [...new Set(lista.map(s => {
        if (!/^(?:https?|capacitor|ionic):\/\/[^/?#@\\*\s%]+\/?$/i.test(s)) odbij(polje);
        let u;
        try { u = new URL(s); } catch { odbij(polje); }
        if (produkcija && u.protocol === 'http:') odbij(polje);
        if (!u.hostname || u.port === '0' || /:\/?$/.test(s)) odbij(polje);
        if (u.protocol === 'capacitor:' || u.protocol === 'ionic:') {
            if (u.hostname !== 'localhost' || u.port) odbij(polje);
            return u.protocol + '//localhost';
        }
        return u.origin;
    }))];
}

function pokretanje(e, glavni) {
    const r = pravila(e);
    if (e.NODE_ENV && !['production','development','test'].includes(e.NODE_ENV)) odbij('NODE_ENV');
    for (const k of zastavice) {
        if (e[k] && !['true','false'].includes(e[k])) odbij(k);
    }
    if (glavni && r.izolovan) odbij('ZEMLJOPIS_TEST_MODE');
    if (e.NODE_ENV === 'test' && !r.izolovan) odbij('ZEMLJOPIS_TEST_MODE');
    const produkcija = !r.razvoj && !r.izolovan;
    if (produkcija) {
        if (e.PORT !== undefined && (!/^[1-9]\d{0,4}$/.test(e.PORT) || +e.PORT > 65535)) odbij('PORT');
        if (e.MONGO_URI !== undefined && !/^mongodb(?:\+srv)?:\/\/[^/?#\s]+(?:[/?][^\s#]*)?$/i.test(e.MONGO_URI))
            odbij('MONGO_URI');
        if (e.ZEMLJOPIS_DNEVNIK_PUTA && !path.isAbsolute(e.ZEMLJOPIS_DNEVNIK_PUTA)) odbij('ZEMLJOPIS_DNEVNIK_PUTA');
        if (e.KVARTALNI_LIGA_KLJUC && !e.KVARTALNI_LIGA_KLJUC.trim()) odbij('KVARTALNI_LIGA_KLJUC');
        for (const k of zastavice) if (e[k] === 'true') odbij(k);
        for (const k of testPodaci) if (e[k] && !(k === 'ZEMLJOPIS_LOKALNA_INTEGRACIJA' && e[k] === 'false')) odbij(k);
        if (/\/zemljopis_(dev|test)(?:_|[?]|$)/i.test(e.MONGO_URI || '')) odbij('MONGO_URI');
        if (/(?:^|[_.-])test(?:[_.-]|$)/i.test(e.KVARTALNI_LIGA_KLJUC || '')) odbij('KVARTALNI_LIGA_KLJUC');
    }
    if (!r.izolovan && e.ZEMLJOPIS_TEST_DNEVNIK) odbij('ZEMLJOPIS_TEST_DNEVNIK');
    if (e.KVARTALNI_TEST_CIKLUS && !/^\d{4}-Q[1-4]$/.test(e.KVARTALNI_TEST_CIKLUS)) odbij('KVARTALNI_TEST_CIKLUS');
    if (e.ZEMLJOPIS_TEST_RIZNICA === 'true' && !r.riznica) odbij('ZEMLJOPIS_TEST_RIZNICA');
    let dnevnik;
    if (r.izolovan) {
        dnevnik = e.ZEMLJOPIS_TEST_DNEVNIK;
        if (dnevnik && (path.dirname(dnevnik) !== path.resolve(os.tmpdir()) ||
            !/^(synthetic-match-|zemljopis-sinteticki-)[\w-]+$/.test(path.basename(dnevnik)))) odbij('ZEMLJOPIS_TEST_DNEVNIK');
    } else if (r.razvoj) {
        if (e.ZEMLJOPIS_INTEGRACIJA) {
            if (e.MONGO_URI !== testBaza(e.ZEMLJOPIS_INTEGRACIJA)) odbij('MONGO_URI');
            dnevnik = path.join(os.tmpdir(),'zemljopis-test-' + e.ZEMLJOPIS_INTEGRACIJA);
        } else {
            if (!/^mongodb:\/\/127\.0\.0\.1:27017\/zemljopis_dev\?directConnection=true$/.test(e.MONGO_URI)) odbij('MONGO_URI');
            dnevnik = path.join(os.homedir(),'.zemljopis','razvoj');
        }
    } else {
        dnevnik = e.ZEMLJOPIS_DNEVNIK_PUTA || path.join(os.homedir(),'.zemljopis','put');
    }
    return Object.freeze({...r, produkcija, dnevnik, porekla:Object.freeze(porekla(e, produkcija))});
}
module.exports = { pravila, pokretanje, testBaza, zastavice, testPodaci };
