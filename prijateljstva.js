const { randomUUID } = require('node:crypto');
const DAN = 86400000;
const granica = sada => new Date(sada - 30 * DAN);
const vazeci = (profil, sada) => (profil.zahteviPrijateljstva || [])
    .filter(z => z.playerId && +new Date(z.poslatoAt) > sada - 30 * DAN);
const identitet = z => z.zahtevId || 'stari-' + z.playerId + '-' + Number(new Date(z.poslatoAt));
const odbij = (kod, poruka) => ({ uspeh: false, kod, poruka });
const nedostupan = () => odbij('PROFIL_NIJE_PRONADJEN', 'Igrač nije pronađen.');
const polja = 'playerId nadimak avatar prijatelji zahteviPrijateljstva pauzeZahteva poslednjiZahtevAt';

// Ulazni zahtev je jedini zapis. Poslati se čitaju preko indeksa, uključujući stare zahteve.
function napravi({ Igrac, transakcija, sat = Date.now, blokirani }) {
    const poslati = (id, sada) => ({
        spojenUPlayerId: null,
        zahteviPrijateljstva: { $elemMatch: { playerId: id, poslatoAt: { $gt: granica(sada) } } }
    });
    async function promeni(ja, cilj, akcija, zahtevId, vazi) {
        if (!ja?.playerId || !cilj || !['posalji','potvrdi','prihvati','odbij','povuci','obrisi'].includes(akcija))
            return nedostupan();
        return transakcija(async session => {
            const ucitaj = filter => Igrac.findOne({ ...filter, spojenUPlayerId: null }).select(polja).session(session).lean();
            const a = await ucitaj({ _id: ja.bazaId, playerId: ja.playerId });
            const b = await ucitaj(cilj);
            if (!a || !b || !b.playerId || !vazi()) return nedostupan();
            if (blokirani && ['posalji','potvrdi','prihvati'].includes(akcija) &&
                await blokirani(a.playerId,b.playerId,session)) return nedostupan();
            if (a.playerId === b.playerId) return odbij('SOPSTVENI_PROFIL','Ne možeš poslati zahtev sebi.');
            const sada = sat();
            const pripremi = p => {
                p.prijatelji = [...new Set(p.prijatelji || [])];
                p.zahteviPrijateljstva = vazeci(p, sada);
                p.pauzeZahteva = (p.pauzeZahteva || []).filter(z => +new Date(z.doAt) > sada);
            };
            pripremi(a); pripremi(b);
            const ima = (p,q) => p.prijatelji.includes(q.playerId);
            const zahtev = (p,q) => p.zahteviPrijateljstva.find(z => z.playerId === q.playerId);
            const ukloni = (p,q) => {
                p.zahteviPrijateljstva = p.zahteviPrijateljstva.filter(z => z.playerId !== q.playerId);
            };
            const rezultat = { uspeh: true, cilj: b.playerId, imePrijatelja: b.nadimak };
            const limit = () => odbij('LIMIT_PRIJATELJA','Dostignut je limit od 200 prijatelja.');
            if (akcija === 'posalji' || akcija === 'potvrdi') {
                const postoji = ima(a,b) || ima(b,a);
                if (ima(a,b) && ima(b,a)) return odbij('VEC_PRIJATELJI','Već ste prijatelji.');
                if (postoji && akcija === 'posalji') return {
                    ...odbij('POTVRDI_VEZU','Veza nije obostrana. Pošalji zahtev za potvrdu?'), cilj:b.playerId
                };
                if (!postoji && akcija === 'potvrdi') return odbij('VEZA_PROMENJENA','Veza je promenjena. Osveži listu.');
                if (zahtev(a,b)) return { ...rezultat, kod: 'PRIMLJEN', zahtevId: identitet(zahtev(a,b)) };
                if (zahtev(b,a)) return { ...rezultat, kod: 'ZAHTEV_VEC_POSLAT', poruka: 'Zahtev je već na čekanju.' };
                if ((!ima(a,b) && a.prijatelji.length >= 200) || (!ima(b,a) && b.prijatelji.length >= 200)) return limit();
                const pauza = Math.max(0,...a.pauzeZahteva.filter(z => z.playerId === b.playerId).map(z => +new Date(z.doAt)));
                const razmak = +new Date(a.poslednjiZahtevAt || 0) + 3000;
                if (pauza > sada || (a.poslednjiZahtevAt && razmak > sada)) {
                    const doAt = Math.max(pauza,razmak);
                    const sek = Math.ceil((doAt - sada)/1000);
                    return { ...odbij(pauza > sada ? 'PAUZA' : 'PREBRZO', 'Pokušaj ponovo za ' + sek + ' s.'), doAt, sada };
                }
                if (b.zahteviPrijateljstva.length >= 100) return odbij('PUN','Igrač već ima 100 primljenih zahteva.');
                if (await Igrac.countDocuments(poslati(a.playerId, sada)).session(session) >= 50)
                    return odbij('LIMIT_POSLATIH','Već imaš 50 poslatih zahteva.');
                a.poslednjiZahtevAt = new Date(sada);
                const z = { playerId:a.playerId, poslatoAt:new Date(sada), zahtevId:randomUUID() };
                b.zahteviPrijateljstva.push(z);
                if (postoji) rezultat.poruka = 'Zahtev za potvrdu veze je poslat.';
                rezultat.kod = 'ZAHTEV_POSLAT';
                rezultat.zahtevId = z.zahtevId;
            } else if (akcija === 'obrisi') {
                if (!ima(a,b) && !ima(b,a)) return odbij('NIJE_PRIJATELJ','Prijateljstvo više ne postoji.');
                a.prijatelji = a.prijatelji.filter(id => id !== b.playerId);
                b.prijatelji = b.prijatelji.filter(id => id !== a.playerId);
                ukloni(a,b); ukloni(b,a);
            } else {
                const [od, za] = akcija === 'povuci' ? [a,b] : [b,a];
                const z = zahtev(za,od);
                if (!z || identitet(z) !== zahtevId) return odbij('ZAHTEV_NIJE_PRONADJEN','Zahtev više nije aktivan.');
                if (akcija === 'prihvati') {
                    if ((!ima(a,b) && a.prijatelji.length >= 200) || (!ima(b,a) && b.prijatelji.length >= 200)) return limit();
                    if (!ima(a,b)) a.prijatelji.push(b.playerId);
                    if (!ima(b,a)) b.prijatelji.push(a.playerId);
                } else {
                    od.pauzeZahteva.push({ playerId:za.playerId, doAt:new Date(sada + DAN) });
                }
                ukloni(a,b); ukloni(b,a);
            }
            // Oba profila učestvuju u upisu i kad se menja samo jedan zahtev.
            for (const p of [a,b].sort((x,y) => x.playerId.localeCompare(y.playerId))) {
                const { prijatelji, zahteviPrijateljstva, pauzeZahteva, poslednjiZahtevAt } = p;
                const upis = await Igrac.updateOne({ _id:p._id, playerId:p.playerId, spojenUPlayerId:null },
                    { $set:{ prijatelji, zahteviPrijateljstva, pauzeZahteva, poslednjiZahtevAt }, $inc:{ revizijaVeza:1 } }, {session});
                if (!upis.matchedCount || !vazi()) throw Error('Promenjena sesija');
            }
            return rezultat;
        });
    }
    return { promeni, poslati };
}
module.exports = { napravi, vazeci, identitet };
