const crypto = require('node:crypto');

// Potvrdu potpisuje pouzdani servis po proveri događaja kod dobavljača reklame.
// Privatni ključ ne pripada aplikaciji. U produkciji nema rezervne simulacije.
const simulacija = process.env.NODE_ENV !== 'production' &&
    (process.env.ZEMLJOPIS_TEST_MODE === 'true' ||
     (process.env.NODE_ENV === 'development' && process.env.ZEMLJOPIS_TEST_REKLAME === 'true'));
const javniKljuc = process.env.ZEMLJOPIS_REKLAME_JAVNI_KLJUC?.replace(/\\n/g, '\n');

function proveriReklamu(potvrda, playerId, vrsta, cilj) {
    if (!playerId || typeof potvrda?.id !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(potvrda.id)) return false;
    if (simulacija && potvrda.test === true) return true;
    if (!javniKljuc || typeof potvrda.potpis !== 'string' || potvrda.potpis.length > 2048) return false;
    try {
        const poruka = JSON.stringify([potvrda.id, playerId, vrsta, cilj]);
        return crypto.verify('sha256', Buffer.from(poruka), javniKljuc, Buffer.from(potvrda.potpis, 'base64'));
    } catch { return false; }
}

function napraviNaplatu({ mongoose, Igrac, danas, kvartal, osvezi, poveziMec, zasticena = () => false, obavesti, postoji, obradiKraj }) {
    const Rezervacija = mongoose.model('RezervacijaTokena', new mongoose.Schema({
        _id: String, igraci: [String], datum: String, istice: Date, proces: String, ishod: Object
    }));
    const proces = crypto.randomUUID();
    const aktivni = new Set();
    const pokrenuti = new Set();
    const revizija = { $add: [{ $ifNull: ['$revizijaTokena', 0] }, 1] };

    async function potrosi(id, datum, session, solo) {
        const filter = { _id: id, spojenUPlayerId: null,
            $or: [{ tokeniDatum: { $ne: datum } }, { tokeniDatum: datum, tokeni: { $gt: 0 } }] };
        const set = { tokeniDatum: datum, revizijaTokena: revizija,
            tokeni: { $subtract: [{ $cond: [{ $eq: ['$tokeniDatum', datum] }, '$tokeni', 5] }, 1] } };
        if (solo) {
            filter.soloNaplate = { $ne: solo };
            filter.soloRezervacija = null;
            filter['povratiTokena.id'] = { $ne: solo };
            set.soloRezervacija = { $literal: { id: solo, datum, istice: Date.now() + 120000 } };
        }
        return Igrac.findOneAndUpdate(filter, [{ $set: set }],
            { session, returnDocument: 'after', updatePipeline: true });
    }

    // Povrat pripada samo danu naplate. Novi dan već ima punu kvotu.
    function povrat(id, datum, razlog, solo = false) {
        const istiDan = { $and: [{ $eq: ['$tokeniDatum', datum] }, { $eq: [datum, danas()] }] };
        const vrati = { $and: [istiDan, { $lt: ['$tokeni', 5] }] };
        const status = { $cond: [istiDan, { $cond: [vrati, 'vracen', 'puno'] }, 'obnovljeno'] };
        return [{ $set: {
            tokeni: { $cond: [vrati, { $add: ['$tokeni', 1] }, '$tokeni'] },
            revizijaTokena: revizija,
            povratMeca: { $cond: [vrati, id, '$povratMeca'] },
            povratiTokena: { $concatArrays: [{ $ifNull: ['$povratiTokena', []] }, [{ id, datum, razlog, status }]] },
            ...(solo ? { soloRezervacija: null } : {})
        } }];
    }

    async function oslobodiSolo(igrac) {
        const r = igrac?.soloRezervacija;
        if (!r || r.istice > Date.now()) return null;
        const profil = await Igrac.findOneAndUpdate({ _id: igrac._id, spojenUPlayerId: null,
            'soloRezervacija.id': r.id, 'soloRezervacija.istice': r.istice },
            povrat(r.id, r.datum, 'solo_bez_potvrde', true), { returnDocument: 'after', updatePipeline: true });
        if (profil) {
            osvezi(null, profil);
            if (obavesti && profil.povratMeca === r.id) await obavesti({ _id: r.id, igraci: [String(igrac._id)] });
        }
        return profil;
    }

    async function solo(id, partijaId, potvrdi = false) {
        if (typeof partijaId !== 'string' || !/^solo_[a-zA-Z0-9_-]{8,80}$/.test(partijaId)) return null;
        const igrac = await Igrac.findById(id);
        if (!igrac || igrac.spojenUPlayerId) return null;
        if (igrac.soloNaplate?.includes(partijaId)) return igrac;
        const vracen = await oslobodiSolo(igrac);
        if ((vracen || igrac).povratiTokena?.some(p => p.id === partijaId)) return { kod: 'SOLO_ISTEKLO' };
        if (potvrdi) {
            const upis = await Igrac.findOneAndUpdate({ _id: id, spojenUPlayerId: null,
                'soloRezervacija.id': partijaId, 'soloRezervacija.istice': { $gt: Date.now() } },
                [{ $set: { soloRezervacija: null,
                    soloKvartali: { $concatArrays: [{ $ifNull: ['$soloKvartali', []] },
                        [{ id: partijaId, ciklus: kvartal() }]] },
                    soloNaplate: { $concatArrays: [{ $ifNull: ['$soloNaplate', []] }, [partijaId]] } } }],
                { returnDocument: 'after', updatePipeline: true });
            return upis || await Igrac.findOne({ _id: id, spojenUPlayerId: null, soloNaplate: partijaId })
                || { kod: 'SOLO_ISTEKLO' };
        }
        const rezervisan = await potrosi(id, danas(), null, partijaId);
        if (rezervisan) return rezervisan;
        const stanje = await Igrac.findById(id);
        if (!stanje || stanje.spojenUPlayerId) return null;
        if (stanje.soloNaplate?.includes(partijaId) || stanje.soloRezervacija?.id === partijaId) return stanje;
        if (stanje.povratiTokena?.some(p => p.id === partijaId)) return { kod: 'SOLO_ISTEKLO' };
        return stanje.soloRezervacija ? { kod: 'SOLO_CEKA' } : null;
    }

    async function nagrada(id, potvrdaId, datumPotvrde) {
        if (datumPotvrde !== danas()) return { kod: 'DOPUNA_ISTEKLA' };
        const datum = datumPotvrde;
        const igrac = await Igrac.findOneAndUpdate(
            { _id: id, spojenUPlayerId: null, nagradjeneReklame: { $ne: potvrdaId },
                tokeniDatum: datum, tokeni: { $lt: 5 },
                $or: [{ datumDopuna: { $ne: datum } }, { brojDopuna: { $lt: 3 } }] },
            [{ $set: {
                tokeniDatum: datum, revizijaTokena: revizija,
                datumDopuna: datum,
                brojDopuna: { $add: [1, { $cond: [{ $eq: ['$datumDopuna', datum] }, '$brojDopuna', 0] }] },
                nagradjeneReklame: { $concatArrays: [{ $ifNull: ['$nagradjeneReklame', []] }, [potvrdaId]] },
                tokeni: { $min: [5, { $add: [1, { $cond: [{ $eq: ['$tokeniDatum', datum] }, '$tokeni', 5] }] }] }
            } }], { returnDocument: 'after', updatePipeline: true });
        if (igrac) return igrac;
        const profil = await Igrac.findById(id);
        if (!profil || profil.spojenUPlayerId) return null;
        if (profil.nagradjeneReklame?.includes(potvrdaId)) return profil;
        return { odbijeno: true, profil };
    }

    async function ponisti(id, tehnicki = false) {
        let ponisten;
        await mongoose.connection.transaction(async session => {
            ponisten = null;
            const zapis = await Rezervacija.findOneAndDelete({ _id: id, ishod: null }, { session });
            if (!zapis) return;
            ponisten = zapis;
            await Igrac.updateMany({ _id: { $in: zapis.igraci }, spojenUPlayerId: null,
                'povratiTokena.id': { $ne: id } },
                povrat(id, zapis.datum, tehnicki ? 'tehnicki_prekid' : 'neuspesan_start'),
                { session, updatePipeline: true });
        });
        if (ponisten && obavesti) await obavesti(ponisten);
    }

    async function potvrdi(id) {
        await Rezervacija.deleteOne({ _id: id });
        pokrenuti.delete(id);
        aktivni.delete(id);
    }

    async function zapamtiIshod(zapis) {
        // Baza preuzima kopiju pre bilo kog delimičnog upisa statistike.
        await Rezervacija.updateOne({ _id: zapis.rezervacija },
            { $set: { ishod: zapis } }, { writeConcern: { w: 'majority', j: true } });
    }

    async function oporavi() {
        for (const id of aktivni) {
            if (postoji && !postoji(id) && !zasticena(id)) aktivni.delete(id);
        }
        for (const id of pokrenuti) await potvrdi(id);
        for (const r of await Rezervacija.find({ _id: { $nin: [...aktivni] }, $or: [
            { proces: { $ne: proces } }, { istice: { $lte: new Date() } }
        ] }).limit(100).lean()) {
            if (aktivni.has(r._id) || zasticena(r._id) || pokrenuti.has(r._id)) continue;
            if (r.ishod) await obradiKraj(r.ishod);
            else await ponisti(r._id, true);
        }
    }

    async function grupa(par, spremni, start) {
        const id = crypto.randomUUID();
        const datum = danas();
        const igraci = par.map(p => String(p.bazaId));
        const istice = new Date(Date.now() + 120000);
        if (!par.length || new Set(igraci).size !== par.length) throw new Error('Neispravna grupa');
        let stanja;
        try {
            await mongoose.connection.transaction(async session => {
                stanja = [];
                for (const p of par) {
                    const stanje = await potrosi(p.bazaId, datum, session);
                    if (!stanje) throw Object.assign(new Error('Nema tokena'), { bezTokena: p });
                    stanja.push(stanje);
                }
                if (!spremni()) throw new Error('Promenjen sastav');
                await Rezervacija.create([{ _id: id, igraci, datum, istice, proces }], { session });
            });
        } catch (e) {
            if (e.bezTokena) {
                const p = e.bezTokena;
                osvezi(p.id, await Igrac.findById(p.bazaId));
                return { uspeh: false, bezTokena: p };
            }
            throw e;
        }
        let rezultat;
        try {
            if (!spremni() || Date.now() >= istice.getTime() || datum !== danas()) throw new Error('Prekinut start');
            // Bez await između konačne provere i zakazivanja meča.
            rezultat = start();
        } catch (e) {
            await ponisti(id);
            throw e;
        }
        if (poveziMec?.(rezultat, id)) {
            aktivni.add(id);
        } else {
            pokrenuti.add(id);
            void potvrdi(id).catch(() => {});
        }
        par.forEach((p,i) => osvezi(p.id, stanja[i]));
        return { uspeh: true, rezultat };
    }
    return { grupa, solo, oslobodiSolo, nagrada, oporavi, potvrdi, zapamtiIshod };
}

module.exports = { napraviNaplatu, proveriReklamu, simulacija, dostupne: simulacija || !!javniKljuc };
