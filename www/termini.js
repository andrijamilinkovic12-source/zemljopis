// Zajednički prikaz. Ključevi ostaju nezavisni od pisma i naziva.
const Termini = (() => {
    const ime = (naziv, kratko = naziv) => Object.freeze({ naziv, kratko });
    const rezimi = {
        solo: ime('Solo igra', 'Solo'),
        multi: ime('Javni meč'),
        prijatelji: ime('Meč sa prijateljima', 'Prijatelji'),
        kviz: ime('Zemljopis kviz', 'Kviz'),
        duel: ime('Javni duel'),
        prijatelj: ime('Duel sa prijateljem'),
        dnevni: ime('Dnevni izazov')
    };
    const kategorije = [
        { id: 'drzava', ikona: '🌍', naziv: 'Država' },
        { id: 'grad', ikona: '🏙️', naziv: 'Grad' },
        { id: 'reka', ikona: '🏞️', naziv: 'Reka' },
        { id: 'planina', ikona: '⛰️', naziv: 'Planina' },
        { id: 'biljka', ikona: '🌿', naziv: 'Biljka' },
        { id: 'zivotinja', ikona: '🦁', naziv: 'Životinja' },
        { id: 'predmet', ikona: '📦', naziv: 'Predmet' }
    ].map(Object.freeze);
    const kategorija = Object.fromEntries(kategorije.map(k => [k.id, k.naziv]));
    const runde = {
        brzopotezne: ime('Brzopotezne trojke', 'Trojke'),
        spojnice: ime('Geografske spojnice', 'Spojnice'),
        anagram: ime('Mutna voda'),
        uljez: ime('Pronađi uljeza', 'Uljez'),
        misterija: ime('Ko sam ja?'),
        emoji: ime('Emodži geografija', 'Emodži'),
        pikado: ime('Geografski pikado', 'Pikado')
    };
    const oblici = {
        poen: ['poen','poena','poena'], token: ['token','tokena','tokena'],
        dukat: ['dukat','dukata','dukata'], korak: ['korak','koraka','koraka'],
        dan: ['dan','dana','dana'], igrac: ['igrač','igrača','igrača'],
        sekunda: ['sekunda','sekunde','sekundi'], runda: ['runda','runde','rundi'],
        kroz: ['rundu','runde','rundi'], tacan: ['tačan','tačna','tačnih'],
        pojam: ['tačan pojam','tačna pojma','tačnih pojmova']
    };
    function oblik(n, kljuc) {
        const broj = Math.abs(Number(n));
        const d = broj % 10;
        return oblici[kljuc][broj % 100 >= 11 && broj % 100 <= 14 ? 2 :
            d === 1 ? 0 : d >= 2 && d <= 4 ? 1 : 2];
    }
    const broj = (n, kljuc) => n + ' ' + oblik(n, kljuc);
    const dnevnaRunda = z => runde[z.tip]?.kratko || z.runda || 'Na slovo ' + z.slovo;
    return Object.freeze({ rezimi: Object.freeze(rezimi), runde: Object.freeze(runde),
        kategorije: Object.freeze(kategorije), kategorija: Object.freeze(kategorija),
        bonus: 'Savršena runda', oblik, broj, dnevnaRunda });
})();
if (typeof module !== 'undefined') module.exports = Termini;
