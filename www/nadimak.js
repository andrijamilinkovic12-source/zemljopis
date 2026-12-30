// Ista pravila za novi nadimak u WebView-u i na serveru.
const PravilaNadimka = (() => {
    const slova = Object.fromEntries(Array.from('абвгдђежзијклљмнњопрстћуфхцчџш')
        .map((s,i) => [s, 'a b v g d đ e ž z i j k l lj m n nj o p r s t ć u f h c č dž š'.split(' ')[i]]));
    const ocisti = v => typeof v === 'string' ? v.normalize('NFKC').trim().replace(/\s+/gu, ' ') : '';
    const kljuc = v => ocisti(v).toLocaleLowerCase('sr').replace(/[а-яђјљњћџ]/gu, s => slova[s] || s);
    const rezervisani = new Set(['gost','igrač','administrator','admin','moderator','sistem','zemljopis','atlasbot']);
    const uputstvo = 'Unesi od 2 do 20 znakova, uključujući bar jedno slovo. Možeš koristiti i brojeve, razmak, crticu i donju crtu.';
    function greska(v) {
        const ime = ocisti(v);
        if (!/^[\p{L}\p{N}_ -]{2,20}$/u.test(ime) || !/\p{L}/u.test(ime)) return uputstvo;
        if (rezervisani.has(kljuc(ime).replace(/[_ -]/g, ''))) return 'Ovaj nadimak je rezervisan. Izaberi drugi.';
        return '';
    }
    return { ocisti, kljuc, greska };
})();
if (typeof module !== 'undefined') module.exports = PravilaNadimka;
