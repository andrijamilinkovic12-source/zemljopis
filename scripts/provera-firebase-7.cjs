'use strict';

// Statička kontrola izvora. Ne učitava .env, Gradle svojstva ili Google JSON.
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const { poverljivaPutanja } = require('./provera-commita-2.cjs');
const root = resolve(__dirname, '..');
const read = file => readFileSync(resolve(root, file), 'utf8');
const check = (ok, label) => { if (!ok) throw Error('Proveriti: ' + label); };
const gradle = read('android/app/build.gradle');
const cap = JSON.parse(read('capacitor.config.json'));
check(cap.appId === 'com.zemljopis.app' && /applicationId\s+"com\.zemljopis\.app"/.test(gradle), 'paket');
check(cap.server.url === 'https://zemljopis.onrender.com', 'poreklo igre');
check(gradle.includes('dependsOn(checkReleaseGoogle)') &&
    gradle.includes("configuredId = oauth('GOOGLE_WEB_CLIENT_ID')") &&
    gradle.includes('productionId = web[0].client_id') &&
    gradle.includes('configuredId != productionId') &&
    gradle.includes('value != productionId'), 'odvajanje release vrednosti');

// Gradle blokovi buildTypes u ovom projektu imaju po jednu deklaraciju ID-a.
for (const [name, expected] of Object.entries({
    release: "validId(productionId) ? productionId : ''",
    internalGuest: "'\"\"'",
    debug: "localId('GOOGLE_DEBUG_WEB_CLIENT_ID')",
    qaLocal: "localId('GOOGLE_QA_WEB_CLIENT_ID')"
})) {
    const block = gradle.match(new RegExp('^([ \\t]+)' + name + '\\s*\\{([\\s\\S]*?)^\\1\\}', 'm'));
    const fields = (block?.[2] || '').split(/\r?\n/).filter(s => /^\s*buildConfigField\s+.*"GOOGLE_WEB_CLIENT_ID"/.test(s));
    check(fields.length === 1 && (name === 'internalGuest'
        ? fields[0].split(',').pop().trim() === expected : fields[0].includes(expected)), name);
}

const paths = ['android/app/google-services.json', 'android/app/src/release/google-services.json',
    'client_secret_test.json', 'test-firebase-adminsdk-test.json', 'android/local.properties',
    'android/app/test.jks', '.env'];
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore','pipe','ignore'] });
check(paths.every(poverljivaPutanja), 'kontrola putanja pre commita');
const ignored = new Set(git('check-ignore', '--no-index', '--', ...paths).split(/\r?\n/));
check(paths.every(p => ignored.has(p)), 'Git ignorisanje konfiguracija');
check(!git('ls-files', '-z').split('\0').some(p => p && poverljivaPutanja(p)), 'poverljive putanje u Git indeksu');
console.log('OK 7/70 — paket, poreklo, četiri Android varijante i Git zaštita.');
