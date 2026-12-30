'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');

// Jedan slučajan ključ po kopiji. Omotač ključa pripada Windows korisniku.
function dpapi(podaci, otvori) {
    const naredba = `
        $ErrorActionPreference='Stop'
        Add-Type -AssemblyName System.Security
        $ulaz=[Convert]::FromBase64String([Console]::ReadLine())
        $rez=[Security.Cryptography.ProtectedData]::${otvori ? 'Unprotect' : 'Protect'}(
            $ulaz,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
        [Console]::Write([Convert]::ToBase64String($rez))
    `;
    const exe = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
    const r = spawnSync(exe, ['-NoProfile','-NonInteractive','-Command',naredba], {
        input: podaci.toString('base64') + '\n', windowsHide: true, timeout: 15000
    });
    assert(r.status === 0 && r.stdout.length, 'DPAPI');
    return Buffer.from(r.stdout.toString().trim(), 'base64');
}

const potpis = Buffer.from('ZEM-BSON-1');
function zapakuj(sadrzaj, kljuc) {
    assert(sadrzaj.length > 0);
    const iv = crypto.randomBytes(12);
    const sifra = crypto.createCipheriv('aes-256-gcm', kljuc, iv);
    sifra.setAAD(potpis);
    const telo = Buffer.concat([sifra.update(sadrzaj), sifra.final()]);
    return Buffer.concat([potpis, iv, sifra.getAuthTag(), telo]);
}
function otvori(paket, kljuc) {
    const n = potpis.length;
    assert(paket.length > n + 28 && paket.subarray(0,n).equals(potpis), 'FORMAT');
    const sifra = crypto.createDecipheriv('aes-256-gcm', kljuc, paket.subarray(n,n+12));
    sifra.setAAD(potpis);
    sifra.setAuthTag(paket.subarray(n+12,n+28));
    return Buffer.concat([sifra.update(paket.subarray(n+28)), sifra.final()]);
}
function ucitaj({ kopija, omot }) {
    const kljuc = dpapi(fs.readFileSync(omot), true);
    try { return otvori(fs.readFileSync(kopija), kljuc); }
    finally { kljuc.fill(0); }
}
function sacuvaj(izvoz, direktorijum, kljucevi) {
    assert.notEqual(fs.realpathSync(direktorijum), fs.realpathSync(kljucevi));
    const id = crypto.randomUUID();
    const kopija = path.join(direktorijum, id + '.zmbak');
    const omot = path.join(kljucevi, id + '.zmkey');
    const privremena = kopija + '.partial';
    const kljuc = crypto.randomBytes(32);
    const opcije = { flag:'wx', mode:0o600, flush:true };
    try {
        fs.writeFileSync(omot, dpapi(kljuc, false), opcije);
        fs.writeFileSync(privremena, zapakuj(izvoz, kljuc), opcije);
        const proba = ucitaj({ kopija:privremena, omot });
        try { assert(proba.equals(izvoz), 'SADRZAJ'); }
        finally { proba.fill(0); }
        fs.renameSync(privremena, kopija);
        return { kopija, omot };
    } finally { kljuc.fill(0); }
}

// Samo predlog rotacije. Ne briše ni kopije ni ključeve.
function rotacija(zapisi, sada) {
    const dan = 86400000;
    const pravila = [[7, t=>Math.floor(t/dan)], [4, t=>Math.floor((t/dan+3)/7)],
        [3, t=>new Date(t).toISOString().slice(0,7)]];
    const sacuvati = new Set();
    const sortirani = [...zapisi].sort((a,b)=>b.vreme-a.vreme);
    for (const x of sortirani) {
        assert(Number.isSafeInteger(x.vreme) && x.vreme >= 0 && x.vreme <= sada);
        if (!x.proverena || (x.migracija && (!x.potvrdjena || sada-x.potvrdjena < 30*dan)))
            sacuvati.add(x);
    }
    for (const [limit, period] of pravila) {
        const vidjeni = new Set();
        for (const x of sortirani) {
            if (!x.proverena || vidjeni.has(period(x.vreme))) continue;
            sacuvati.add(x);
            vidjeni.add(period(x.vreme));
            if (vidjeni.size === limit) break;
        }
    }
    return sortirani.filter(x=>!sacuvati.has(x));
}
module.exports = { zapakuj, otvori, sacuvaj, ucitaj, rotacija, dpapi };
