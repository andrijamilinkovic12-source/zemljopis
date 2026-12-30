// Javni statički resursi. Verzija grupe se menja i pri promeni samo jednog člana.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function verzije(root) {
    const iz = (dir, pattern) => fs.readdirSync(path.join(root, dir))
        .filter(name => pattern.test(name)).sort().map(name => dir + '/' + name);
    const fajlovi = new Map();
    for (const grupa of [
        iz('fonts', /^(?:montserrat-cyrillic-(?:900|wght)|poppins-latin(?:-ext)?-(?:400|600|800))-normal\.woff2$/),
        iz('assets', /^kviz-pikado-[a-z-]+\.svg$/),
        ['vendor/maplibre-gl.css', 'vendor/maplibre-gl.js'],
        ['assets/world-boundaries.geojson']
    ]) {
        const hash = createHash('sha256');
        for (const ime of grupa) {
            const put = path.join(root, ime);
            if (!fs.existsSync(put)) continue;
            hash.update(ime).update(createHash('sha256').update(fs.readFileSync(put)).digest());
        }
        const rev = hash.digest('hex').slice(0, 16);
        for (const ime of grupa) fajlovi.set(ime, rev);
    }
    return fajlovi;
}

function javniKes(root) {
    const lista = verzije(root);
    // Isti sadržaj zadržava ETag i kada deploy promeni vreme fajla.
    const oznake = new Map();
    for (const ime of fs.readdirSync(root)) {
        if (!/\.(js|css)$/i.test(ime)) continue;
        const put = path.join(root, ime);
        const stat = fs.statSync(put);
        if (!stat.isFile()) continue;
        oznake.set(ime, { vreme:stat.mtimeMs, velicina:stat.size,
            etag:'"' + createHash('sha256').update(fs.readFileSync(put)).digest('hex') + '"' });
    }
    return (url, file, stat, res) => {
        const ime = path.relative(root, file).split(path.sep).join('/');
        const o = oznake.get(ime);
        if (o && stat && o.vreme === stat.mtimeMs && o.velicina === stat.size)
            res?.setHeader('ETag',o.etag);
        const rev = lista.get(ime);
        if (!rev) return null;
        return url === '/' + ime + '?rev=' + rev
            ? 'public, max-age=31536000, immutable' : 'no-cache';
    };
}

module.exports = { verzije, javniKes };
