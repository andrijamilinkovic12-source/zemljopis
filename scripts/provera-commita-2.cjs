'use strict';
// Provera Git indeksa, bez čitanja lokalnog .env i bez ispisa sadržaja ili putanja.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const git = (...args) => execFileSync('git', args, {
    cwd: root, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024
});

function poverljivaPutanja(ime) {
    const deo = path.posix.basename(ime);
    if (/(^|\/)(dump|mongo-backups)\//i.test(ime) ||
        /\.(?:(?:bson|archive|metadata\.json)(?:\.gz)?|zmbak(?:\.partial)?|zmkey)$/i.test(deo)) return true;
    return /^zemljopis$/i.test(ime) || /(^|\/)secrets\//i.test(ime) ||
        (/^\.env(?:\.|$)/i.test(deo) && ime !== '.env.example') ||
        /^(?:\.envrc|\.npmrc|google-services\.json|GoogleService-Info\.plist|credentials\.json|application_default_credentials\.json|(?:signing|keystore|local)\.properties)$/i.test(deo) ||
        /(?:firebase-adminsdk|service-?account|client_secret).*\.json$/i.test(deo) ||
        /\.(?:pem|key|jwk|p8|p12|pfx|jks|keystore)$/i.test(deo);
}

function poverljivTekst(tekst) {
    return /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|mongodb(?:\+srv)?:\/\/[^/\s"'@]+@|GOCSPX-[\w-]{16,}|gh[pousr]_[\w]{30,}|github_pat_[\w]{30,}|AIza[\w-]{35}/i.test(tekst) ||
        /(?:^|\n)\s*["']?(?:MONGO_URI|client_secret|private_key|storePassword|keyPassword|_authToken)["']?\s*[:=]\s*["']?[^\s"'#]{6,}/i.test(tekst);
}

function proveri() {
    const stavke = git('diff', '--cached', '--name-only', '-z', '--no-renames', '--diff-filter=ACMT')
        .toString().split('\0').filter(Boolean);
    let spornih = 0;
    for (const ime of stavke) {
        if (poverljivaPutanja(ime)) { spornih++; continue; }
        const blob = git('cat-file', 'blob', ':' + ime);
        if (!blob.subarray(0, 8192).includes(0) && poverljivTekst(blob.toString())) spornih++;
    }
    console.log('Fajlova u proveri:', stavke.length, 'Za ručni pregled:', spornih);
    if (spornih) process.exitCode = 1;
}
if (require.main === module) {
    try { proveri(); }
    catch { console.error('Provera Git indeksa nije završena.'); process.exitCode = 2; }
}
module.exports = { poverljivaPutanja, poverljivTekst };
