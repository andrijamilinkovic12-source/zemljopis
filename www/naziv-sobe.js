// Zasebno od pretrage nadimaka. Č i C, Đ i Dj ostaju različiti.
const NazivCetSobe = (() => {
    const imena = typeof module !== 'undefined' ? require('./nadimak') : PravilaNadimka;
    function proveri(unos) {
        if (typeof unos !== 'string' || unos.length > 180 || /[\p{Cc}\p{Cf}]/u.test(unos))
            return {greska:'Unesi ispravan naziv sobe.'};
        const naziv = imena.ocisti(unos);
        if (!/^[A-Za-zČĆŽŠĐčćžšđА-ИК-ШЂЈЉЊЋЏа-ик-шђјљњћџ0-9 _-]{3,30}$/u.test(naziv) || !/\p{L}/u.test(naziv))
            return {greska:'Unesi 3–30 znakova, uključujući bar jedno slovo. Dozvoljeni su i brojevi, razmak, crtica i donja crta.'};
        return {naziv, kljuc:imena.kljuc(naziv)};
    }
    return {proveri};
})();
if (typeof module !== 'undefined') module.exports = NazivCetSobe;
