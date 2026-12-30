'use strict';

// Lokalna provera posle Gradle obrade resursa, bez ispisa poverljivih vrednosti.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const config = 'android/app/src/release/google-services.json';
const generated = 'android/app/build/generated';
const res = generated + '/res/processReleaseGoogleServices/values/values.xml';
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const check = (ok, label) => { if (!ok) throw new Error(label); };
let stage = 'lokalni JSON';
try {
    const json = JSON.parse(read(config));
    const client = json.client[0];
    const pkg = 'com.zemljopis.app';
    check(json.project_info.project_id === 'zemljopis-igra' && json.client.length === 1 &&
        client.client_info.android_client_info.package_name === pkg, stage);
    stage = 'OAuth Android i Web';
    const android = client.oauth_client.filter(o => o.client_type === 1);
    const web = client.oauth_client.filter(o => o.client_type === 3);
    check(android.length === 1 && android[0].android_info.package_name === pkg &&
        /^[a-f0-9]{40}$/i.test(android[0].android_info.certificate_hash) && web.length === 1, stage);
    stage = 'Git zaštita';
    const git = (...args) => execFileSync('git', args, {cwd:root, stdio:['ignore','pipe','ignore'], encoding:'utf8'});
    for (const file of [config, res]) {
        check(!git('ls-files', '--', file).trim(), stage);
        git('check-ignore', '-q', '--', file);
    }
    stage = 'generisani release resursi';
    const xml = read(res);
    const entries = {
        google_app_id:client.client_info.mobilesdk_app_id,
        default_web_client_id:web[0].client_id,
        google_api_key:client.api_key[0].current_key,
        project_id:json.project_info.project_id
    };
    for (const [name, value] of Object.entries(entries)) {
        check(value && xml.includes('name="' + name + '"') &&
            xml.split('name="' + name + '"')[1].split('</string>')[0].endsWith('>' + value), stage);
    }
    if (process.argv.includes('--release-id')) {
        stage = 'podudaranje release BuildConfig i Firebase Web klijenta';
        const java = read(generated + '/source/buildConfig/release/com/zemljopis/app/BuildConfig.java');
        check(java.match(/GOOGLE_WEB_CLIENT_ID\s*=\s*"([^"]+)";/)?.[1] === entries.default_web_client_id, stage);
    }
    for (const variant of ['debug','qaLocal','internalGuest']) {
        stage = 'izolacija ' + variant;
        const name = variant[0].toUpperCase() + variant.slice(1);
        const source = read(generated + '/source/buildConfig/' + variant + '/com/zemljopis/app/BuildConfig.java');
        check(!Object.values(entries).some(v => source.includes(v)), stage);
        if (variant === 'internalGuest') check(/GOOGLE_WEB_CLIENT_ID\s*=\s*"";/.test(source), stage);
        for (const dir of ['process' + name + 'GoogleServices','google-services/' + variant]) {
            check(!fs.existsSync(path.join(root,generated,'res',dir,'values/values.xml')), stage);
        }
    }
    console.log('OK 9/70 — Firebase, OAuth, release XML, Git i izolacija tri varijante.');
} catch {
    console.error('Provera 9/70 nije prošla — ' + stage);
    process.exitCode = 1;
}
