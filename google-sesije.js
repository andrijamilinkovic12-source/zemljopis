'use strict';
const crypto = require('node:crypto');
const DAN = 86400000;
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const tajna = () => crypto.randomBytes(32).toString('base64url');
const format = s => typeof s === 'string' && /^[A-Za-z0-9_-]{43}$/.test(s);
const istek = {uspeh:false, kod:'PONOVNA_PRIJAVA'};
const prekid = {uspeh:false, kod:'POKUSAJ_KASNIJE'};

function model(db) {
    const schema = new db.Schema({
        _id: String, // heš zasebne nasumične oznake instalacije, nije Android ID
        serija: String, playerId: String, nalog: String,
        dokaz: String, sledeci: String, revizija: Number,
        kraj: Date, istice: Date
    }, {versionKey:false, collection:'google_sesije', autoCreate:false, autoIndex:false});
    schema.index({playerId:1});
    schema.index({istice:1},{expireAfterSeconds:0});
    return db.model('GoogleSesija',schema);
}

function servis(Sesija, Igrac, sada = Date.now) {
    const vazenje = kraj => new Date(Math.min(+kraj, sada()+30*DAN));
    const aktivna = () => ({istice:{$gt:new Date(sada())}, kraj:{$gt:new Date(sada())}});
    const veza = z => ({_id:z._id,serija:z.serija,playerId:z.playerId});
    const opozovi = ref => Sesija.deleteOne(veza(ref));
    const postoji = ref => Sesija.exists({...veza(ref),...aktivna()});
    const ukloni = (igraci,opt) => Sesija.deleteMany({playerId:igraci},opt);
    function aktiviraj(socket,z) {
        socket.data.trajnaSesija={...veza(z),kraj:+z.kraj,aktivnost:sada(),upis:sada()};
    }
    // Ne upisujemo svaki paket. Beležimo aktivnost najviše jednom dnevno
    // tokom duge veze i pri njenom prekidu. Nikada ne produžavamo krajnji rok.
    function aktivnost(socket,prekidVeze=false) {
        const ref=socket.data.trajnaSesija;
        if (!ref) return true;
        const t=sada();
        if (t>=ref.kraj || t>=ref.aktivnost+30*DAN) return false;
        if (!prekidVeze) ref.aktivnost=t;
        if (ref.aktivnost-ref.upis>=(prekidVeze?1:DAN)) {
            const prethodni=ref.upis;
            ref.upis=ref.aktivnost;
            const istice=new Date(Math.min(ref.kraj,ref.aktivnost+30*DAN));
            Sesija.updateOne({...veza(ref),...aktivna()},{$max:{istice}}).then(
                r=>{ if (!r.matchedCount) ref.kraj=0; },
                ()=>{ref.upis=prethodni;}
            );
        }
        return true;
    }

    // Samo neposredno posle Google provere. Obnova nikada ne otvara novi rok od 90 dana.
    function potvrdiGoogle(socket, igrac) {
        if (igrac.googleUid) socket.data.svezaPrijava = {
            id:igrac.playerId, nalog:hash(igrac.googleUid), do:sada()+60000
        };
    }

    function povezi(socket, online, dozvoljeno, prijavi) {
        const ziv = () => !socket.odjavljen && !socket.disconnected;
        const slobodan = () => ziv() && !online[socket.id];
        let radi = false, prozor = 0, broj = 0, priprema;
        function zahtev(ime, fn) {
            socket.on(ime, async (d, cb) => {
                if (typeof cb !== 'function') return;
                if (sada() >= prozor) { broj=0; prozor=sada()+60000; }
                if (!ziv() || radi || ++broj>12 || !format(d?.installation) ||
                    typeof d.playerId!=='string' || !d.playerId || d.playerId.length>128) return cb(prekid);
                radi=true;
                let odgovor;
                try { odgovor=await fn(d,hash(d.installation)); }
                catch { odgovor=prekid; }
                finally { radi=false; }
                cb(odgovor);
            });
        }

        zahtev('zapamtiGoogleSesiju',async (d,_id)=>{
            const g=socket.data.svezaPrijava;
            if (!g || g.do<=sada() || g.id!==d.playerId || online[socket.id]?.playerId!==g.id) return istek;
            delete socket.data.svezaPrijava;
            const token=tajna(), kraj=new Date(sada()+90*DAN);
            const ref={_id,serija:crypto.randomUUID(),playerId:g.id};
            const p=await Igrac.findOne({playerId:g.id});
            if (!p?.googleUid || hash(p.googleUid)!==g.nalog || p.spojenUPlayerId || !dozvoljeno(p)) return istek;
            await Sesija.replaceOne({_id},{...ref,nalog:g.nalog,dokaz:hash(token),revizija:0,
                kraj,istice:vazenje(kraj)},{upsert:true});
            if (!ziv() || !dozvoljeno(p) || online[socket.id]?.playerId!==g.id) {
                await opozovi(ref);
                return prekid;
            }
            aktiviraj(socket,{...ref,kraj});
            return {uspeh:true,token};
        });

        // Dve faze: posle prekida pre upisa važi stari dokaz, posle upisa i novi.
        // Samo potvrda novog dokaza daje profil i istovremeno poništava stari.
        zahtev('pripremiGoogleSesiju', async (d,_id)=>{
            if (!slobodan() || !format(d.token)) return istek;
            const dokaz=hash(d.token);
            const z=await Sesija.findOne({_id,playerId:d.playerId,...aktivna()}).lean();
            if (!z || (z.dokaz!==dokaz && z.sledeci!==dokaz)) return istek;
            if (!slobodan()) return prekid;
            const token=tajna(), sledeci=hash(token);
            const r=await Sesija.updateOne({...veza(z),revizija:z.revizija,...aktivna()},
                {$set:{dokaz,sledeci},$inc:{revizija:1}});
            if (!r.matchedCount || !slobodan()) return prekid;
            priprema={...veza(z),sledeci,nalog:z.nalog,revizija:z.revizija+1,kraj:z.kraj,do:sada()+60000};
            return {uspeh:true,token};
        });

        zahtev('potvrdiGoogleSesiju',async (d,_id)=>{
            const z=priprema;
            priprema=null;
            if (!slobodan() || !z || z._id!==_id || z.playerId!==d.playerId || z.do<=sada() ||
                !format(d.token) || z.sledeci!==hash(d.token)) return prekid;
            const p=await Igrac.findOne({playerId:z.playerId});
            if (!p?.googleUid || p.spojenUPlayerId || hash(p.googleUid)!==z.nalog) return istek;
            if (!slobodan() || !dozvoljeno(p)) return prekid;
            const r=await Sesija.updateOne({...veza(z),revizija:z.revizija,sledeci:z.sledeci,...aktivna()},
                {$set:{dokaz:z.sledeci,istice:vazenje(z.kraj)},$unset:{sledeci:1},$inc:{revizija:1}});
            if (!r.matchedCount || !slobodan() || !dozvoljeno(p)) return prekid;
            aktiviraj(socket,z);
            return prijavi(p);
        });
    }
    return {potvrdiGoogle,povezi,opozovi,postoji,ukloni,aktivnost};
}
module.exports={model,servis};
