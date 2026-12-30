'use strict';

// Poseban izolovan proces. Bez mreže, stvarnih tokena, Firebase fajla i upisa u bazu.
require('./izolacija-55.cjs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const https = require('node:https');
const {EventEmitter} = require('node:events');
const {Readable} = require('node:stream');
const mongoose = require('mongoose');
const web = '1-test.apps.googleusercontent.com';
const konfiguracija = require('../google-konfiguracija');
// U izolaciji server inače nema klijente. Ubrizgaj samo probnu publiku.
require.cache[require.resolve('../google-konfiguracija')].exports =
    () => konfiguracija({GOOGLE_CLIENT_ID:web}, {produkcija:true});
const {duelTestApi:{io,server}} = require('../server');
const {publicKey,privateKey} = crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk = {...publicKey.export({format:'jwk'}),kid:'test'};
https.get = (url, options, callback) => {
    assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');
    const stream = Readable.from([JSON.stringify({keys:[jwk]})]);
    callback(Object.assign(stream,{statusCode:200,headers:{}}));
    return Object.assign(new EventEmitter(),{setTimeout(){}});
};
const encode = x => Buffer.from(JSON.stringify(x)).toString('base64url');
function token(nonce, fields) {
    const now = Math.floor(Date.now()/1000);
    const payload = {iss:'https://accounts.google.com',sub:'synthetic-user',aud:web,
        iat:now-5,exp:now+90,nonce,...fields};
    const body = encode({alg:'RS256',kid:jwk.kid}) + '.' + encode(payload);
    return body + '.' + crypto.sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url');
}
async function run() {
    assert.equal(server.listening,false);
    let reads = 0;
    mongoose.model('Igrac').findOne = async () => { reads++; return null; };
    mongoose.model('ZastitaBrisanja').exists = async () => false;
    const socket = Object.assign(new EventEmitter(), {id:'lokalni',data:{},join(){},leave(){},use(){}});
    for (const fn of io.of('/').listeners('connection')) fn(socket);
    const call = (name,...args) => new Promise(resolve=>socket.emit(name,...args,resolve));
    const login = data => call('prijavaGoogleNaloga',data);
    for (const [fields,code] of [
        [{aud:'druga-aplikacija'},'POGRESAN_GOOGLE_CLIENT'],
        [{nonce:'druga-potvrda'},'GOOGLE_NONCE_NEISPRAVAN'],
        [{exp:1},'GOOGLE_TOKEN_ISTEKAO'],
        [{iss:'drugi-izdavalac'},'NEISPRAVAN_GOOGLE_TOKEN']
    ]) {
        const {nonce} = await call('zatraziGoogleNonce');
        assert.equal((await login({nonce,idToken:token(nonce,fields)})).kod,code);
    }
    assert.equal(reads,0);
    const {nonce} = await call('zatraziGoogleNonce');
    const data = {nonce,idToken:token(nonce)};
    const ok = await login(data);
    assert.equal(ok.kod,'GOOGLE_PROFIL_NIJE_PRONADJEN');
    assert.ok(ok.registracija);
    assert.equal((await login(data)).kod,'GOOGLE_NONCE_NEISPRAVAN');
    assert.equal(reads,1);
    assert.equal(mongoose.connection.readyState,0);
    console.log('OK 10/70 — lokalni potpis, publika, izdavalac, rok i jednokratna potvrda.');
}
run().catch(e=>{console.error('Provera Google prijave nije prošla.',e.code || e.name);process.exitCode=1;});
