'use strict';
const assert = require('node:assert/strict');
const { simulacija, istorija, dopune, verzija } = require('./profili-3.cjs');

// Sintetički ulaz zamenjuje ceo dokument pre bilo kakve obrade.
// I rezultati spajanja su sintetički, bez pretrage drugih dokumenata.
function primeri() {
    const p = { playerId: 'a', nadimak: 'Primer', nadimakNormalizovan: 'primer',
        profilKljuc: 'stari', dukati: 0, tokeni: 0, arhiva: { test: [1, 2] } };
    const uzorci = [p, { ...p, cloudRevizija: 7, cloudNapredak: { test: true }, revizijaTokena: 5 },
        { ...p, spojenUPlayerId: 'b' }, { ...p, playerId: null }, { ...p, profilKljuc: null },
        { ...p, tokeni: -1 }, { ...p, cloudRevizija: 2 }, { ...p, cloudPotvrde: null },
        { ...p, verzijaProfila: 2 }, { ...p, prijatelji: ['b'] },
        { ...p, zahteviPrijateljstva: [{ playerId: 'b' }] }, { ...p, revizijaVeza: '0' }];
    const koraci = simulacija().slice(0, -1).map(k => k.$lookup
        ? { $set: { [k.$lookup.as]: { $literal: k.$lookup.as === '_isti' ? [{ playerId: 'a' }] : [] } } }
        : k);
    return [{ $limit: 1 }, { $project: { _id: 0, niz: { $literal: uzorci } } },
        { $unwind: '$niz' }, { $replaceWith: '$niz' }, ...koraci,
        { $replaceWith: { $mergeObjects: ['$_posle', { prvi: '$_moze', original: '$_pre' }] } },
        ...koraci, { $group: { _id: null, ukupno: { $sum: 1 },
            prvi: { $sum: { $cond: ['$prvi', 1, 0] } },
            ponovni: { $sum: { $cond: ['$_moze', 1, 0] } },
            greske: { $sum: { $cond: [{ $and: [
                { $eq: ['$_pre', '$_posle'] },
                { $eq: ['$prvi', { $in: ['$original', { $literal: uzorci.slice(0, 2) }] }] },
                { $eq: [{ $unsetField: { field: 'original', input: { $unsetField: { field: 'prvi', input: '$_pre' } } } },
                    { $cond: ['$prvi', { $mergeObjects: [{ $literal: { ...dopune, verzijaProfila: verzija } }, '$original'] }, '$original'] }] }
            ] }, 0, 1] } }
        } }];
}
function proveri(r) {
    assert.deepEqual(r, [{ _id: null, ukupno: 12, prvi: 2, ponovni: 0, greske: 0 }]);
}
assert.deepEqual(Object.keys(dopune).sort(), ['cloudNapredak','cloudPotvrde','cloudRevizija','revizijaTokena','revizijaVeza']);
assert.equal(verzija, 1);
for (const tok of [simulacija(), istorija(), primeri()]) {
    assert.doesNotMatch(JSON.stringify(tok), /"\$(out|merge|function|accumulator)"/);
    assert.equal(tok.at(-1).$group._id, null);
    for (const izraz of Object.values(tok.at(-1).$group).slice(1)) assert.ok('$sum' in izraz);
}
if (process.argv[2] === '--upit') console.log(JSON.stringify(primeri()));
else if (process.argv[2] === '--rezultat') proveri(JSON.parse(process.argv[3]));
else console.log('OK - lokalna provera strukture upita i dozvoljenih dopuna');
