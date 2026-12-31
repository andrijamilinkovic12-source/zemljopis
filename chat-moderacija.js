'use strict';
const {randomUUID,createHash}=require('node:crypto');
const DAN=86400000;
const odbij=(poruka='Radnja nije dostupna.')=>({uspeh:false,kod:'NEDOSTUPNO',poruka});
const akcije=['blokiraj','odblokiraj','blokade','prijavi','predmeti','odluka','mere','ukiniMeru'];
const razlozi=require('./www/chat-razlozi');
const oznaka=(id,autor)=>createHash('sha256').update(JSON.stringify(['cet',id,autor])).digest('hex');
function seme(m,opcije){
    const blokade=new m.Schema({_id:String,od:String,ka:String},opcije('chat_blokade'));
    blokade.index({od:1,ka:1},{unique:true});blokade.index({ka:1});
    const prijave=new m.Schema({_id:String,soba:String,predmet:String,vrsta:String,autor:String,
        podnosilac:String,dokaz:String,razlog:String,izuzeti:[String],vreme:Date,isticeAt:Date,
        odluka:String,moderator:String,reseno:Date},opcije('chat_privatne_prijave'));
    prijave.index({predmet:1,podnosilac:1},{unique:true});
    prijave.index({isticeAt:1},{expireAfterSeconds:0});
    prijave.index({odluka:1,vreme:1});
    // Odluke nemaju dokaz, naziv, identitet podnosioca ni tekst razgovora.
    const odluke=new m.Schema({_id:String,autor:String,moderator:String,mera:String,vreme:Date,isticeAt:Date,izuzeti:[String],ukinuto:Date},
        opcije('chat_privatne_odluke'));
    odluke.index({isticeAt:1},{expireAfterSeconds:0});
    odluke.index({autor:1,mera:1});
    return {blokade,privatne_prijave:prijave,privatne_odluke:odluke};
}
function skladiste({Blokada:B,PrivatnaPrijava:P,PrivatnaOdluka:O,Poruka,Igrac,Soba},session){
    if(!B && !P && !O) return null; // Stare izolovane simulacije 22–26.
    if(!B || !P || !O) throw Error('Nepotpuno skladište moderacije');
    const lista=(model,q)=>model.find(q).session(session).lean();
    return {
        veze:id=>lista(B,{$or:[{od:id},{ka:id}]}),
        dodaj:b=>B.create([b],{session}),
        ukloni:q=>B.deleteMany(q,{session}),
        prijave:(q,sada)=>lista(P,{...q,isticeAt:{$gt:new Date(sada)}}),
        async prijavi(p){
            await P.deleteMany({predmet:p.predmet,isticeAt:{$lte:p.vreme}},{session});
            await P.create([p],{session});
        },
        async resi(p,mera,moderator,sada,izuzeti){
            const zabrana=mera==='ban' || mera==='mute24h';
            await P.updateMany({predmet:p.predmet,odluka:null},
                {$set:{odluka:mera,moderator,reseno:new Date(sada)}},{session});
            await O.create([{_id:p._id,autor:p.autor,mera,moderator,vreme:new Date(sada),
                izuzeti:zabrana?izuzeti.map(i=>oznaka(p._id,i)):[],
                isticeAt:mera==='ban'?null:new Date(sada+(mera==='mute24h'?91:90)*DAN)}],{session});
        },
        async mere(id,sada){
            const aktivni=await Igrac.find({spojenUPlayerId:null,$or:[
                {chatBanovanAt:{$ne:null}},{chatUmutkanDo:{$gt:new Date(sada)}}]})
                .select('playerId nadimak chatBanovanAt chatUmutkanDo').session(session).lean();
            const odluke=await lista(O,{autor:{$in:aktivni.map(x=>x.playerId)},ukinuto:null,
                $or:[{mera:'ban',isticeAt:null},{mera:'mute24h',vreme:{$gt:new Date(sada-DAN)}}]});
            return aktivni.filter(x=>x.playerId!==id && !odluke.some(o=>o.autor===x.playerId &&
                o.izuzeti?.includes(oznaka(o._id,id)))).map(x=>({
                    autor:x.playerId,ime:x.nadimak,mera:x.chatBanovanAt?'ban':'mute24h',
                    id:oznaka(id,[x.playerId,x.chatBanovanAt,x.chatUmutkanDo]),
                    do:x.chatBanovanAt?null:+x.chatUmutkanDo
                }));
        },
        async opozovi(mera,id,sada){
            const autor=mera.autor,vreme=new Date(sada),isticeAt=new Date(sada+90*DAN);
            const r=await Igrac.updateOne({playerId:autor,spojenUPlayerId:null},{$set:{
                chatBanovanAt:null,chatBanovanRazlog:'',chatUmutkanDo:null,chatPrijaveOd:vreme}},{session});
            if(!r.matchedCount) throw Error('Nedostupan profil');
            await O.updateMany({autor,ukinuto:null,$or:[{mera:'ban',isticeAt:null},
                {mera:'mute24h',vreme:{$gt:new Date(sada-DAN)}}]},{$set:{ukinuto:vreme,isticeAt}},{session});
            // Zabrana može poticati iz perioda globalnog četa.
            if(mera.mera==='ban') await Igrac.db?.models?.ChatOdluka?.updateMany(
                {playerId:autor,akcija:'ban',stanje:'primenjeno',resenoAt:null},
                {$set:{resenoAt:vreme}},{session});
            await O.create([{_id:randomUUID(),autor,moderator:id,mera:'ukini',vreme,isticeAt}],{session});
        },
        ukini:(autor,sada)=>O.updateMany({autor,mera:'ban',isticeAt:null},
            {$set:{isticeAt:new Date(sada+90*DAN)}},{session}),
        ukloniPoruku:p=>Poruka.deleteMany({_id:p.predmet,soba:p.soba},{session}),
        async sankcija(autor,akcija,sada){
            const mera=akcija==='ban'?{chatBanovanAt:new Date(sada),chatBanovanRazlog:'Privatni čet'}:
                {chatUmutkanDo:new Date(sada+DAN)};
            const r=await Igrac.updateOne({playerId:autor,spojenUPlayerId:null,chatBanovanAt:null},
                {$set:mera},{session});
            if(!r.matchedCount) throw Error('Profil nije dostupan');
        },
        async obrisi(ids){
            const i={$in:ids};
            await Soba.updateMany({autorNaziva:i},{$set:{autorNaziva:null,idNaziva:null}},{session});
            await Soba.updateMany({ucesniciNaziva:i},{$pull:{ucesniciNaziva:i}},{session});
            await Poruka.updateMany({ucesnici:i},{$pull:{ucesnici:i}},{session});
            await O.deleteMany({autor:i},{session});
            await O.updateMany({moderator:i},{$set:{moderator:null}},{session});
            await B.deleteMany({$or:[{od:i},{ka:i}]},{session});
            await P.deleteMany({$or:[{autor:i},{podnosilac:i}]},{session});
            await P.updateMany({moderator:i},{$set:{moderator:null}},{session});
            await P.updateMany({izuzeti:i},{$pull:{izuzeti:i}},{session});
        },
        async spoji(od,ka){
            await Soba.updateMany({autorNaziva:od},{$set:{autorNaziva:ka}},{session});
            await Soba.updateMany({ucesniciNaziva:od},{$addToSet:{ucesniciNaziva:ka}},{session});
            await Poruka.updateMany({ucesnici:od},{$addToSet:{ucesnici:ka}},{session});
            const veze=await this.veze(od);
            for(const b of veze){
                const a=b.od===od?ka:b.od,c=b.ka===od?ka:b.ka;
                if(a!==c && !(await lista(B,{od:a,ka:c})).length)
                    await this.dodaj({_id:randomUUID(),od:a,ka:c});
            }
            await B.deleteMany({$or:[{od},{ka:od}]},{session});
            await P.updateMany({izuzeti:od},{$addToSet:{izuzeti:ka}},{session});
            await O.updateMany({autor:od},{$set:{autor:ka}},{session});
            await P.updateMany({autor:od},{$set:{autor:ka}},{session});
            for(const p of await lista(P,{podnosilac:od})){
                if((await lista(P,{podnosilac:ka,predmet:p.predmet})).length || p.autor===ka)
                    await P.deleteMany({_id:p._id},{session});
                else await P.updateOne({_id:p._id},{$set:{podnosilac:ka}},{session});
            }
            await P.deleteMany({autor:ka,podnosilac:ka},{session});
        }
    };
}
async function pripremi(db,id){
    const veze=await db.mod?.veze(id)||[];
    db.skriveni=new Set(veze.filter(b=>b.od===id).map(b=>b.ka));
    db.bezKontakta=new Set(veze.map(b=>b.od===id?b.ka:b.od));
    db.bezSignala=new Set(veze.filter(b=>b.ka===id).map(b=>b.od));
}
function prioritet(p,otvorene,sada){
    const ostale=otvorene.filter(x=>x.autor===p.autor && +x.vreme>sada-DAN);
    const isti=ostale.filter(x=>x.soba===p.soba);
    const vise=new Set(ostale.map(x=>x.soba)).size>1;
    const razliciti=new Set(ostale.map(x=>x.podnosilac)).size;
    return (new Set(isti.map(x=>x.podnosilac)).size>=3?2:razliciti>=2?1:0)+(vise?1:0);
}
async function moderiraj(db,id,d,st,sada,akcija){
    if(!st.moderator) return odbij();
    const m=db.mod;
    if(akcija==='mere' || akcija==='ukiniMeru'){
        const aktivne=await m.mere(id,sada);
        if(akcija==='mere') return {uspeh:true,mere:aktivne.map(({autor,...red})=>red)};
        const izabrana=aktivne.find(x=>x.id===d.id);
        if(!izabrana || d.potvrda!==true) return odbij('Mera više nije dostupna.');
        await m.opozovi(izabrana,id,sada);
        const [sankcija]=await db.profili([izabrana.autor]);
        return {uspeh:true,sankcija,poruka:'Mera je ukinuta.'};
    }
    const sve=await m.prijave({odluka:null},sada);
    const sobe=new Map((await db.poId([...new Set(sve.map(p=>p.soba))])).map(s=>[s._id,s]));
    const izuzeti=new Set(sve.filter(p=>p.autor===id || p.podnosilac===id || p.izuzeti.includes(id) ||
        sobe.get(p.soba)?.clanovi.includes(id)).map(p=>p.predmet));
    const dostupne=sve.filter(p=>!izuzeti.has(p.predmet));
    if(akcija==='predmeti'){
        const red=new Map();
        for(const p of dostupne){
            if(!red.has(p.predmet)) red.set(p.predmet,{id:p._id,vrsta:p.vrsta,dokaz:p.dokaz,
                razlozi:[],prioritet:prioritet(p,sve,sada),vreme:+p.vreme});
            const r=red.get(p.predmet);
            if(!r.razlozi.includes(p.razlog)) r.razlozi.push(p.razlog);
        }
        return {uspeh:true,predmeti:[...red.values()].sort((a,b)=>b.prioritet-a.prioritet || a.vreme-b.vreme)};
    }
    const p=dostupne.find(x=>x._id===d.id);
    if(!p || d.potvrda!==true || !['odbaci','ukloni','mute24h','ban'].includes(d.mera) ||
        (d.mera==='ukloni' && p.vrsta!=='poruka')) return odbij();
    const s=sobe.get(p.soba),ids=new Set(s?.clanovi||[]);
    let sankcija;
    if(d.mera!=='odbaci' && p.vrsta==='poruka') await m.ukloniPoruku(p);
    if(['mute24h','ban'].includes(d.mera)){
        await m.sankcija(p.autor,d.mera,sada);
        if(d.mera==='ban') await require('./chat-profili').ukloni(db,p.autor,sada,ids);
        [sankcija]=await db.profili([p.autor]);
    }
    const ucesnici=new Set(sve.filter(x=>x.predmet===p.predmet).flatMap(x=>x.izuzeti));
    await m.resi(p,d.mera,id,sada,[...ucesnici]);
    return {uspeh:true,poruka:'Odluka je evidentirana.',obavesti:[...ids],sankcija};
}
async function obradi({db,id,d,st,sada,akcija}){
    const m=db.mod;
    if(!m) return odbij();
    if(['predmeti','odluka','mere','ukiniMeru'].includes(akcija)) return moderiraj(db,id,d,st,sada,akcija);
    if(akcija==='blokade' || akcija==='odblokiraj'){
        const moje=(await m.veze(id)).filter(b=>b.od===id);
        if(akcija==='blokade'){
            const imena=new Map((await db.profili(moje.map(b=>b.ka))).map(p=>[p.playerId,p.nadimak]));
            return {uspeh:true,blokade:moje.map(b=>({id:b._id,ime:imena.get(b.ka)||'Igrač'}))};
        }
        const b=moje.find(x=>x._id===d.id);
        if(!b || d.potvrda!==true) return odbij();
        await m.ukloni({_id:b._id,od:id});
        return {uspeh:true,poruka:'Blokada je uklonjena.',obavesti:[id],osveziBlokade:id};
    }
    if(typeof d.sobaId!=='string') return odbij();
    const [s]=await db.poId([d.sobaId]);
    const c=s?.clanOd.find(x=>x.profil===id);
    if(!s?.aktivna || !s.clanovi.includes(id) || !c?.oznaka || c.oznaka!==d.clanstvo) return odbij();
    const naziv=d.vrsta==='naziv';
    const p=naziv?null:(await db.razgovor.istorija(s._id,Math.max(c.posle,s.redPoruke-75),sada))
        .find(p=>p._id===d.id && +p.isticeAt>sada);
    const autor=naziv?s.autorNaziva:p?.autor;
    if(!autor || autor===id || db.skriveni.has(autor) || (naziv && d.id!==s.idNaziva)) return odbij();
    if(akcija==='blokiraj'){
        if(!p || d.potvrda!==true) return odbij();
        await m.dodaj({_id:randomUUID(),od:id,ka:autor});
        for(const v of await db.vezane(id,sada)) if(v.stanje==='ceka' && (v.vlasnik===autor || v.primalac===autor))
            await db.resi(v,'ponistena',sada);
        return {uspeh:true,poruka:'Igrač je blokiran.',obavesti:[id,autor],par:[id,autor],osveziBlokade:id};
    }
    if(!razlozi.includes(d.razlog)) return odbij('Izaberi razlog prijave.');
    const predmet=naziv?s.idNaziva:p._id;
    const ranije=await m.prijave({predmet},sada);
    if(ranije.some(x=>x.podnosilac===id || x.odluka)) return odbij('Prijava je već evidentirana.');
    await m.prijavi({_id:randomUUID(),soba:s._id,predmet,vrsta:naziv?'naziv':'poruka',
        autor,podnosilac:id,dokaz:naziv?s.naziv:p.tekst,razlog:d.razlog,
        izuzeti:[...new Set([...s.clanovi,...(p?.ucesnici||s.ucesniciNaziva||[])])],
        vreme:new Date(sada),isticeAt:new Date(sada+90*DAN),odluka:null});
    return {uspeh:true,poruka:'Prijava je poslata na pregled.'};
}
module.exports={akcije,seme,skladiste,pripremi,obradi,oznaka};
