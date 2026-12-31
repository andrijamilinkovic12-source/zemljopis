'use strict';
const crypto = require('node:crypto');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const oznaka = (tip, vrednost) => hash(tip + ':' + vrednost);
const dan = 86400000;
// Server prima završnu predaju još 10 s nakon isteka Dnevnog.
function dnevniUToku(stanje) {
    return stanje?.status === 'u_toku' && !stanje.odigrano &&
        Number(stanje.rokAt) + 10000 >= Date.now();
}
const odbij = () => { throw Error('Nepotvrđeno'); };
const zauzet = () => { throw Object.assign(Error(),{ceka:true}); };
function pregled(p) {
    const rezultat = {nalog:p.googleUid?'Google':'Gost', brojPrijatelja:p.prijatelji?.length || 0,
        sakrivenNaMrezi:!!p.sakrivenNaMrezi};
    for (const k of ['nadimak','avatar','dukati','tokeni','sezonskiPojmovi','svaVremenaPojmovi',
        'onlinePobede','odigraniOnlineMecevi','poslednjaPrijava','chatPravilaPrihvacenaAt','privatniCetPravilaAt','privatniCetPravilaVerzija','chatUmutkanDo',
        'chatBanovanAt','usloviVerzija','usloviPrihvaceniAt','sezonskiCiklus','cloudAzuriranAt']) rezultat[k]=p[k];
    rezultat.dnevniNiz={brojDana:p.dnevniNiz?.brojDana,poslednjiDatum:p.dnevniNiz?.poslednjiDatum};
    const n=p.cloudNapredak || {};
    rezultat.tema=n.podesavanja?.tema;
    rezultat.trofeji=(n.trofeji||[]).map(({id,napredak,preuzeto})=>({id,napredak,preuzeto}));
    rezultat.riznica={};
    for (const kat of ['teme','tastature','efekti'])
        rezultat.riznica[kat]=(n.riznica?.podaci?.[kat]||[]).filter(a=>a?.kupljeno).map(a=>a.id);
    return rezultat;
}

function istekleOdluke(granica,aktivni) {
    return {stanje:{$ne:'u toku'}, $and:[
        {$or:[{resenoAt:{$lt:granica}},{resenoAt:null,vreme:{$lt:granica}}]},
        {$nor:[{akcija:'ban',stanje:'primenjeno',playerId:{$in:aktivni},resenoAt:null}]}
    ]};
}

function servis({Igrac,ChatPrijava,ChatOdluka,KvartalniCiklus,Rezervacija,Zastita,transakcija,
    zauzetProfil,ukloniSesije,opozoviSesije,google,webId,online,vidljivost,cetSobe}) {
    const kodovi=new Map(), brisanje=new Set(), izmeneVidljivosti=new Set();
    const blokiran = async (tip,v)=>!!v && !!await Zastita.exists({_id:oznaka(tip,v),do:{$gt:new Date()}});
    async function obrisanProfil(tip,v,id) {
        if (!['google','gost'].includes(tip) || typeof v!=='string' || !v ||
            typeof id!=='string' || !id.trim() || id.length>100) return false;
        return !!await Zastita.exists({_id:oznaka(tip,v),do:{$gt:new Date()},profil:hash(id)});
    }
    async function obrisi(dokaz,vazi) {
        const id=dokaz.playerId;
        if (!id || !vazi() || brisanje.has(id)) odbij();
        brisanje.add(id);
        try {
            let osveziSobe;
            const ids=await transakcija(async session=>{
                const opt={session};
                const p=await Igrac.findOne({...dokaz,spojenUPlayerId:null},null,opt).lean();
                if (!p || !vazi()) odbij();
                // Pratimo samo potvrđene povratne veze. Spisak na glavnom profilu može biti skraćen.
                const svi=[p], skup=new Set([id]);
                let red=[id];
                while(red.length) {
                    const gosti=await Igrac.find({spojenUPlayerId:{$in:red}},null,opt).lean();
                    red=[];
                    for(const g of gosti) {
                        if (!g.playerId || skup.has(g.playerId) || g.googleUid) odbij();
                        skup.add(g.playerId); red.push(g.playerId); svi.push(g);
                    }
                }
                const provera=()=> {
                    if (!vazi()) odbij();
                    if (svi.some(g=>g.soloRezervacija || g.redPuta?.length ||
                        dnevniUToku(g.dnevniIzazov) || dnevniUToku(g.dnevniTrening) ||
                        zauzetProfil(g.playerId))) zauzet();
                };
                provera();
                if (await Rezervacija().exists({igraci:{$in:svi.map(g=>String(g._id))}}).session(session)) zauzet();
                const igraci={$in:[...skup]};
                osveziSobe=await cetSobe?.()?.profili([...skup],session,null,true);
                await Igrac.updateMany({$or:[{prijatelji:igraci},{'zahteviPrijateljstva.playerId':igraci},
                    {'pauzeZahteva.playerId':igraci},{spojeniPlayerIds:igraci}]},
                    {$pull:{prijatelji:igraci,spojeniPlayerIds:igraci,zahteviPrijateljstva:{playerId:igraci},
                        pauzeZahteva:{playerId:igraci}},$inc:{revizijaVeza:1}},opt);
                await KvartalniCiklus.updateMany({'topTri.playerId':igraci},
                    {$set:{'topTri.$[i].ime':'Obrisan igrač','topTri.$[i].avatar':'atlas'},
                     $unset:{'topTri.$[i].playerId':1}}, {session,arrayFilters:[{'i.playerId':igraci}]});
                await ChatPrijava.deleteMany({$or:[{prijaviteljPlayerId:igraci},{prijavljeniPlayerId:igraci}]},opt);
                await ChatOdluka.deleteMany({playerId:igraci},opt);
                if (opozoviSesije) await opozoviSesije(igraci,opt);
                await ChatOdluka.updateMany({moderator:igraci},{$unset:{moderator:1}},opt);
                for(const g of svi) {
                    const parovi=[['google',g.googleUid],['uredjaj',g.uredjajGosta],
                        ...(g.dokazGosta||[]).map(v=>['gost',v])];
                    for (const [tip,v] of parovi) if(v) {
                        const doKada=new Date(Date.now()+(tip==='gost'?90:1)*dan);
                        const zapis={do:doKada};
                        if(tip==='google' || tip==='gost') zapis.profil=hash(g.playerId);
                        await Zastita.updateOne({_id:oznaka(tip,v)},{$set:zapis},{session,upsert:true});
                    }
                }
                provera();
                const r=await Igrac.deleteMany({_id:{$in:svi.map(g=>g._id)}},opt);
                if (r.deletedCount!==svi.length) odbij();
                provera();
                return [...skup];
            });
            for (const [k,v] of kodovi) if(ids.includes(v.dokaz.playerId)) kodovi.delete(k);
            ukloniSesije(ids,dokaz.googleUid);
            osveziSobe?.();
            return ids;
        } finally { brisanje.delete(id); }
    }

    function povezi(socket) {
        let ponuda, radi=false, sledeci=0;
        socket.on('privatnost',async(d,cb)=>{
            if(typeof cb!=='function') return;
            if(radi || !d || socket.odjavljen || socket.disconnected) return cb({uspeh:false});
            radi=true;
            const ja=online[socket.id];
            const vazi=()=>!socket.odjavljen && !socket.disconnected && online[socket.id]===ja;
            try {
                if(d.radnja==='web') return cb({uspeh:true,webId});
                if(d.radnja==='pregled' || d.radnja==='vidljivost') {
                    if(!ja || ja.playerId!==d.playerId) odbij();
                    const filter={_id:ja.bazaId,playerId:ja.playerId,spojenUPlayerId:null};
                    let p;
                    if(d.radnja==='pregled') p=await Igrac.findOne(filter).lean();
                    else {
                        if(typeof d.sakrij!=='boolean' || izmeneVidljivosti.has(ja.playerId)) odbij();
                        izmeneVidljivosti.add(ja.playerId);
                        try {
                            p=await Igrac.findOneAndUpdate(filter,{$set:{sakrivenNaMrezi:d.sakrij}},{returnDocument:'after'}).lean();
                            // Završeni upis važi za ostale uređaje i kad inicijator prekine vezu.
                            if(p) vidljivost(p);
                        } finally { izmeneVidljivosti.delete(ja.playerId); }
                    }
                    if(!vazi() || !p) odbij();
                    return cb({uspeh:true,podaci:pregled(p)});
                }
                if(d.radnja==='potvrdi' || d.radnja==='obrisi') {
                    const x=ponuda; ponuda=null;
                    if(!x || x.ja!==ja || x.rok<=Date.now() || x.id!==d.id || d.potvrda!==true) odbij();
                    if(d.radnja==='potvrdi' && !x.prva) {
                        ponuda={...x,prva:true,id:crypto.randomUUID()};
                        return cb({uspeh:true,id:ponuda.id});
                    }
                    if(!x.prva || d.radnja!=='obrisi') odbij();
                    const ids=await obrisi(x.dokaz,()=>vazi() && x.rok>Date.now());
                    return cb({uspeh:true,ids:ja?ids:undefined});
                }
                if(Date.now()<sledeci || !['pocni','kod'].includes(d.radnja)) odbij();
                sledeci=Date.now()+1000;
                ponuda=null;
                let dokaz;
                if(d.kod && !ja && typeof d.kod==='string') {
                    const k=hash(d.kod), x=kodovi.get(k); kodovi.delete(k);
                    if(!x || x.rok<=Date.now()) odbij();
                    dokaz=x.dokaz;
                } else if(d.idToken) {
                    const uid=await google(socket,d);
                    if(!uid) odbij();
                    dokaz={googleUid:uid};
                } else {
                    if(!ja || typeof d.kljuc!=='string' || !d.kljuc) odbij();
                    dokaz={googleUid:null,dokazGosta:hash(d.kljuc)};
                }
                if(ja) {
                    if(ja.playerId!==d.playerId) odbij();
                    dokaz.playerId=ja.playerId;
                }
                const p=await Igrac.findOne({...dokaz,spojenUPlayerId:null}).lean();
                if(!vazi() || !p?.playerId) odbij();
                dokaz.playerId=p.playerId;
                if(d.radnja==='kod') {
                    if(!ja || p.googleUid) odbij();
                    for(const [k,v] of kodovi) if(v.dokaz.playerId===p.playerId) kodovi.delete(k);
                    const kod=crypto.randomBytes(18).toString('hex'), k=hash(kod);
                    kodovi.set(k,{dokaz,rok:Date.now()+300000});
                    setTimeout(()=>kodovi.delete(k),300000).unref();
                    return cb({uspeh:true,kod});
                }
                ponuda={ja,dokaz,id:crypto.randomUUID(),rok:Date.now()+120000};
                cb({uspeh:true,id:ponuda.id,ime:p.nadimak,...(cetSobe?.()?{privatneSobe:true}:{})});
            } catch(e) {
                cb({uspeh:false,poruka:e.ceka?'Sačekaj završetak partije, Dnevnog i obrade napretka.':'Zahtev nije potvrđen. Proveri prijavu i pokušaj ponovo.'});
            } finally {radi=false;}
        });
    }
    return {povezi,blokiran,obrisanProfil,brisanje};
}
module.exports={servis,pregled,istekleOdluke};
