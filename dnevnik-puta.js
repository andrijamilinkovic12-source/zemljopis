const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

function unutar(koren, putanja) {
    const deo = path.relative(koren, putanja);
    return !path.isAbsolute(deo) && deo !== '..' && !deo.startsWith('..' + path.sep);
}

// Jedan proces po direktorijumu. U memoriji ostaje samo indeks trajnih zapisa.
module.exports = function otvoriDnevnik(direktorijum, javni, mecevi = false) {
    const red = new Map();
    const imeZapisa = k => (mecevi ? 'mec-' : '') + k + '.json';
    let put;
    function kljuc(p) {
        if (mecevi) {
            if (!p?.partijaId || !p.rezervacija || !Array.isArray(p.ucesniciMeca)) throw Error('Neispravan ishod');
            return createHash('sha256').update(p.partijaId).digest('hex');
        }
        if (!p.playerId || !p.bazaId || typeof p.id !== 'string' || !p.id ||
            !Number.isSafeInteger(p.broj) || p.broj <= 0) throw Error('Neispravan zapis Puta');
        return createHash('sha256').update(JSON.stringify([String(p.bazaId), p.playerId, p.id])).digest('hex');
    }
    function potvrdiDirektorijum() {
        if (process.platform === 'win32') return;
        const fd = fs.openSync(put, 'r');
        try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    }
    if (direktorijum) {
        const koren = fs.realpathSync(javni);
        if (!path.isAbsolute(direktorijum) || unutar(koren, direktorijum)) throw Error('Potreban je privatan disk');
        fs.mkdirSync(direktorijum, { recursive: true, mode: 0o700 });
        put = fs.realpathSync(direktorijum);
        if (unutar(koren, put)) throw Error('Dnevnik ne sme biti javno dostupan');
        for (const ime of fs.readdirSync(put)) {
            if (!(mecevi ? /^mec-[a-f0-9]{64}\.json$/ : /^[a-f0-9]{64}\.json$/).test(ime)) continue;
            const fajl = path.join(put, ime);
            if (!fs.lstatSync(fajl).isFile()) throw Error('Neispravan dnevnik');
            const p = JSON.parse(fs.readFileSync(fajl, 'utf8'));
            const k = kljuc(p);
            if (ime !== imeZapisa(k)) throw Error('Neispravan identifikator zapisa');
            red.set(k, p);
        }
    }
    return {
        poslovi: () => [...red.values()],
        ceka: id => [...red.values()].some(p => mecevi ? p.ucesniciMeca.some(i => i.playerId === id) : p.playerId === id),
        dodaj(podaci) {
            const { bazaId, playerId, id, broj } = podaci;
            const p = mecevi ? JSON.parse(JSON.stringify(podaci)) : { bazaId: String(bazaId), playerId, id, broj, ciklus: podaci.ciklus || null };
            const k = kljuc(p);
            if (red.has(k)) return red.get(k);
            if (put) {
                const privremeni = path.join(put, randomUUID() + '.tmp');
                const fd = fs.openSync(privremeni, 'wx', 0o600);
                try {
                    fs.writeFileSync(fd, JSON.stringify(p));
                    fs.fsyncSync(fd);
                } finally { fs.closeSync(fd); }
                fs.renameSync(privremeni, path.join(put, imeZapisa(k)));
                potvrdiDirektorijum();
            }
            red.set(k, p);
            return p;
        },
        potvrdi(p) {
            const k = kljuc(p);
            if (red.get(k) !== p) return;
            if (put) {
                // Ponovljena potvrda nakon neuspešnog fsync direktorijuma.
                fs.rmSync(path.join(put, imeZapisa(k)), { force: true });
                potvrdiDirektorijum();
            }
            red.delete(k);
        }
    };
};
