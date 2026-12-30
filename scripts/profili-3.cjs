'use strict';

// Samo izgradnja agregacije. Bez konekcije, Mongoose podrazumevanih vrednosti i upisa.
const verzija = 1;
const dopune = Object.freeze({
    cloudNapredak: {}, cloudRevizija: 0, cloudPotvrde: [],
    revizijaTokena: 0, revizijaVeza: 0
});
const tip = k => ({ $type: '$' + k });
const nema = k => ({ $eq: [tip(k), 'missing'] });
const tekst = k => ({ $and: [{ $eq: [tip(k), 'string'] }, { $ne: ['$' + k, ''] }] });
const niz = put => ({ $cond: [{ $isArray: put }, put, []] });
const broj = uslov => ({ $sum: { $cond: [uslov, 1, 0] } });
const nenegativan = k => ({ $and: [{ $isNumber: '$' + k }, { $gte: ['$' + k, 0] },
    { $eq: ['$' + k, { $trunc: { $cond: [{ $isNumber: '$' + k }, '$' + k, null] } }] }] });
const veza = (localField, as) => ({ $lookup: {
    from: 'igracs', localField, foreignField: 'playerId', as,
    pipeline: [{ $match: { playerId: { $type: 'string', $ne: '' } } },
        { $project: { _id: 0, playerId: 1, spojenUPlayerId: 1, prijatelji: 1 } }]
} });

function simulacija() {
    const spoj = tekst('spojenUPlayerId');
    const imaTekst = put => ({ $anyElementTrue: [{ $map: { input: niz(put), as: 'k',
        in: { $and: [{ $eq: [{ $type: '$$k' }, 'string'] }, { $ne: ['$$k', ''] }] } } }] });
    const star = { $or: [tekst('profilKljuc'), imaTekst('$povezaniProfilKljucevi')] };
    const dokaz = imaTekst('$dokazGosta');
    const bezSpoja = { $in: [tip('spojenUPlayerId'), ['missing', 'null']] };
    const identitet = { $and: [tekst('playerId'), tekst('nadimak'), tekst('nadimakNormalizovan'),
        { $eq: [{ $size: '$_isti' }, 1] }, { $or: [star, dokaz, tekst('googleUid')] }] };
    const struktura = { $and: [
        nenegativan('dukati'), nenegativan('tokeni'),
        ...['revizijaTokena', 'revizijaVeza', 'cloudRevizija'].map(k => ({ $or: [nema(k), nenegativan(k)] })),
        ...['cloudPotvrde','prijatelji','zahteviPrijateljstva','dokazGosta','povezaniProfilKljucevi']
            .map(k => ({ $or: [nema(k), { $isArray: '$' + k }] })),
        { $in: [tip('cloudNapredak'), ['object', 'missing']] },
        // Ne pretpostavljati prazno stanje uz već potvrđen napredak.
        { $or: [{ $and: [{ $not: [nema('cloudNapredak')] }, { $not: [nema('cloudRevizija')] }] },
            { $and: [nema('cloudNapredak'), nema('cloudRevizija'), { $not: ['$lokalnaMigracijaZavrsena'] },
                { $in: [tip('cloudAzuriranAt'), ['null','missing']] }, { $eq: [{ $size: niz('$cloudPotvrde') }, 0] }] }] }
    ] };
    const kandidat = { $and: [bezSpoja, identitet, struktura, nema('verzijaProfila'),
        { $eq: ['$_greskeVeza', 0] }, { $eq: ['$_greskeZahteva', 0] }] };
    const zbirovi = { _id: null, ukupno: { $sum: 1 }, spojeni: broj(spoj),
        bezCilja: broj({ $and: [spoj, { $eq: [{ $size: '$_cilj' }, 0] }] }),
        obrazacStarogTestaBezCilja: broj({ $and: [spoj, { $eq: [{ $size: '$_cilj' }, 0] },
            { $regexMatch: { input: { $cond: [tekst('nadimak'), '$nadimak', ''] }, regex: '^Test[a-z0-9]{6}Drugi$' } }] }),
        bezIdentiteta: broj({ $and: [bezSpoja, { $not: [identitet] }] }),
        stariPristup: broj({ $and: [bezSpoja, star, { $not: [dokaz] }] }),
        saDokazom: broj({ $and: [bezSpoja, dokaz] }),
        nepravilnaStruktura: broj({ $not: [struktura] }),
        vezeZaPregled: { $sum: { $abs: '$_greskeVeza' } },
        zahteviZaPregled: { $sum: { $abs: '$_greskeZahteva' } }, kandidati: broj('$_moze'),
        vecVerzionisani: broj({ $eq: ['$verzijaProfila', verzija] }),
        izmenjenaPostojecaPolja: broj({ $not: [{ $setIsSubset: [
            { $objectToArray: '$_pre' }, { $objectToArray: '$_posle' }] }] }),
        promenjeniZasticeni: broj({ $and: [{ $not: ['$_moze'] }, { $ne: ['$_pre', '$_posle'] }] })
    };
    for (const k of Object.keys(dopune)) zbirovi[k] = broj({ $and: ['$_moze', nema(k)] });
    return [
        { $set: { _pre: '$$ROOT' } },
        veza('playerId', '_isti'), veza('spojenUPlayerId', '_cilj'), veza('prijatelji', '_veze'),
        veza('zahteviPrijateljstva.playerId', '_zahtevi'),
        { $set: {
            _greskeZahteva: { $subtract: [{ $size: niz('$zahteviPrijateljstva') }, { $size: { $filter: {
                input: '$_zahtevi', as: 'z', cond: { $and: [{ $ne: ['$$z.playerId', '$playerId'] },
                    { $not: ['$$z.spojenUPlayerId'] }, { $not: [{ $in: ['$$z.playerId', niz('$prijatelji')] }] }] }
            } } }] },
            _greskeVeza: { $subtract: [{ $size: niz('$prijatelji') }, { $size: { $filter: {
            input: '$_veze', as: 'v', cond: { $and: [{ $ne: ['$$v.playerId', '$playerId'] },
                { $not: ['$$v.spojenUPlayerId'] }, { $in: ['$playerId', niz('$$v.prijatelji')] }] }
        } } }] } } },
        { $set: { _moze: kandidat } },
        // Original ima prednost nad svim podrazumevanim poljima, uključujući saldo i istoriju.
        { $set: {
            _posle: { $cond: ['$_moze', { $mergeObjects: [{ $literal: { ...dopune, verzijaProfila: verzija } }, '$_pre'] }, '$_pre'] } } },
        { $group: zbirovi }
    ];
}

function istorija() {
    return [{ $unwind: '$topTri' }, veza('topTri.playerId', '_igrac'),
        { $group: { _id: null, plasmani: { $sum: 1 }, bezId: broj(nema('topTri.playerId')),
            anonimizovaniBezId: broj({ $and: [nema('topTri.playerId'), { $eq: ['$topTri.ime', 'Obrisan igrač'] }] }),
            bezJedinstvenogProfila: broj({ $and: [tekst('topTri.playerId'), { $ne: [{ $size: '$_igrac' }, 1] }] }),
            spojeni: broj({ $anyElementTrue: ['$_igrac.spojenUPlayerId'] }) } }];
}
module.exports = { simulacija, istorija, verzija, dopune };

// Ispisuje samo definiciju upita, nikad dokumente ili adresu baze.
if (require.main === module) {
    const upiti = new Map([['igracs', simulacija], ['kvartalniciklus', istorija]]);
    const upit = upiti.get(process.argv[2]);
    if (!upit || process.argv.length !== 3) throw Error('Izaberi igracs ili kvartalniciklus.');
    console.log(JSON.stringify(upit()));
}
