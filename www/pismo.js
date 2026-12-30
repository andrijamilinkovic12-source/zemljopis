// Prikaz srpskog teksta. Ne prevodi strane nazive i ne menja bodovne ključeve.
const SrpskoPismo = (() => {
    const latinica = 'A B V G D Đ E Ž Z I J K L LJ M N NJ O P R S T Ć U F H C Č DŽ Š'.split(' ');
    const cirilica = [...'АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ'];
    const cir = new Map(latinica.map((s,i) => [s,cirilica[i]]));
    const lat = new Map(cirilica.map((s,i) => [s,latinica[i]]));
    const digrafi = {Ǆ:'DŽ',ǅ:'Dž',ǆ:'dž',Ǉ:'LJ',ǈ:'Lj',ǉ:'lj',Ǌ:'NJ',ǋ:'Nj',ǌ:'nj'};
    const razvij = s => s.normalize('NFC').replace(/[Ǆ-ǌ]/gu, c => digrafi[c]);
    const tehnicki = /^(?:Google|Android|Play|JavaScript|JSON|WebView|HTML|URL|HTTPS?|UTC|GPS|ID|API|iOS|Wi-Fi|APK|Firebase|AdMob|Socket\.IO|OAuth|Chrome|Gmail)$/i;
    function rec(s, naziv = false) {
        if (/^multiplayer$/i.test(s)) return s === 'MULTIPLAYER' ? 'МУЛТИПЛЕЈЕР' :
            s[0] === 'M' ? 'Мултиплејер' : 'мултиплејер';
        if ((!naziv && tehnicki.test(s)) || /[^a-zčćđšžǄ-ǌ]/iu.test(s) || /[qwxy]/i.test(s)) return s;
        // Granica n+j je svojstvo ove reči, ne svih nizova NJ.
        const injekcija = /^injekcij(?:a|e|i|u|om|ama)$/i.test(s);
        return razvij(s).replace(/lj|nj|dž|./giu, (deo, i) => {
            if (injekcija && i === 1) return (deo[0] === 'N' ? 'Н' : 'н') + (deo[1] === 'J' ? 'Ј' : 'ј');
            const znak = cir.get(deo.toUpperCase());
            if (!znak) return deo;
            return deo[0] === deo[0].toUpperCase() ? znak : znak.toLowerCase();
        });
    }
    // Izvorne višečlane varijante iz fonda kviza nisu uputstva za preslovljavanje.
    const straniNaziv = /\b(?:New York(?: City)?|New Zealand|South Africa|Great Barrier Reef|Grand Canyon|Buenos Aires|Rio de Janeiro|Cape Town|Victoria Falls|Niagara Falls|Felix Romuliana)\b/i;
    const adresa = /https?:\/\/[^\s<>]+|www\.[^\s<>]+|[\w.+-]+@[\w.-]+|[\w-]+\.(?:html|json|js|css|png|svg|apk)\b/;
    const oznaka = /Socket\.IO|Wi-Fi|\b[0-9]{4}-Q[1-4]\b/;
    const delovi = new RegExp([adresa, straniNaziv, oznaka, /[\p{L}\p{M}]+/].map(r => r.source).join('|'), 'giu');
    function prikaz(tekst) {
        return String(tekst ?? '').replace(delovi, s =>
            /^[\p{L}\p{M}]+$/u.test(s) ? rec(s.normalize('NFC')) : s);
    }
    function odgovor(tekst) {
        const s = String(tekst ?? '');
        const n = s.normalize('NFC');
        // Sačuvaj ceo naziv, uključujući razmake, ako ne pripada srpskom pismu.
        if (straniNaziv.test(n) || /[^a-zčćđšžǄ-ǌа-яђјљњћџ\s\p{P}\d]|[qwxy]/iu.test(n)) return s;
        return n.replace(/\p{L}+/gu, deo => rec(deo, true));
    }
    return { prikaz, odgovor, razvij,
        zasebnoNJ: s => s === 'ИНЈЕКЦИЈА',
        azbuka: Object.freeze(latinica),
        uLatinicu: s => s.replace(/[А-ЯЂЈЉЊЋЏ]/gu, c => lat.get(c) || c) };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SrpskoPismo;
