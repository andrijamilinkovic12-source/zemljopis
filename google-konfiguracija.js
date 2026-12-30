'use strict';

// Prvi klijent je web klijent igre i stranice za brisanje.
module.exports = function klijenti(env, rezim) {
    if (rezim.izolovan) return [];
    const greska = () => {
        console.warn('Google prijava je isključena. Proveri OAuth konfiguraciju izabranog režima.');
        return Object.freeze([]);
    };
    const lista = s => [...new Set((s || '').split(',').map(x => x.trim()).filter(Boolean))];
    const glavni = lista(env.GOOGLE_CLIENT_ID);
    const ostali = lista(env.GOOGLE_CLIENT_IDS);
    const produkcija = [...new Set([...glavni, ...ostali])];
    const ids = rezim.produkcija ? produkcija : lista(env.GOOGLE_LOCAL_CLIENT_IDS);
    if (rezim.produkcija) {
        if (!ids.length || (glavni.length && ostali.length && !glavni.every(id => ostali.includes(id)))) return greska();
    } else if (ids.some(id => produkcija.includes(id))) return greska();
    if (ids.some(id => !/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id))) return greska();
    return Object.freeze(ids);
};
