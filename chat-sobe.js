'use strict';
const {randomUUID}=require('node:crypto');
const Naziv=require('./www/naziv-sobe');
const Filter=require('./www/chat-filter');
const DAN=86400000;
const Upravljanje=require('./chat-upravljanje');
const Poruke=require('./chat-poruke');
const Moderacija=require('./chat-moderacija');
const Aktivnost=require('./chat-aktivnost');

// Priprema za kasniju migraciju. Nema registrovanja modela pri učitavanju modula.
function seme(mongoose) {
    const opcije=collection=>({collection,autoCreate:false,autoIndex:false,bufferCommands:false,versionKey:false});
    const tekst={type:String,required:true};
    const sobe=new mongoose.Schema({
        _id:tekst, vlasnik:tekst, naziv:tekst, kljuc:tekst, zahtevId:tekst,
        clanovi:[String], clanOd:[{_id:false,profil:String,od:Date,posle:Number,oznaka:String,
            procitanoDo:Number,vidjeni:[Number],verzijaCitanja:Number}], clanskaMesta:[String],
        redPoruke:{type:Number,default:0,min:0},
        autorNaziva:String,idNaziva:String,ucesniciNaziva:[String],
        tvorac:String, samaOd:Date, zatvorena:Date, prenos:{type:new mongoose.Schema({cilj:String,rok:Date},{_id:false}),default:null},
        revizija:{type:Number,default:0}, pozvani:[String], mesto:{type:Number,min:1,required:true},
        kreirana:{type:Date,required:true}, aktivna:{type:Boolean,required:true}
    },opcije('chat_sobe'));
    const aktivno={unique:true,partialFilterExpression:{aktivna:true}};
    sobe.index({vlasnik:1,kljuc:1},aktivno);
    sobe.index({vlasnik:1,mesto:1},aktivno);
    sobe.index({tvorac:1,zahtevId:1},{unique:true});
    sobe.index({aktivna:1,samaOd:1});
    sobe.index({aktivna:1,'prenos.rok':1});
    sobe.index({clanovi:1,aktivna:1});
    // I kreiranje i prihvatanje zauzimaju jedno od istih deset mesta profila.
    sobe.index({clanskaMesta:1},aktivno);
    const pozivnice=new mongoose.Schema({
        _id:tekst, soba:tekst, vlasnik:tekst, primalac:tekst,
        mesto:{type:Number,min:1,max:20,required:true},
        zahtevId:tekst, rok:{type:Date,required:true}, stanje:tekst, resena:Date
    },opcije('chat_pozivnice'));
    const ceka={unique:true,partialFilterExpression:{stanje:'ceka'}};
    pozivnice.index({soba:1,primalac:1},ceka);
    pozivnice.index({primalac:1,mesto:1},ceka);
    pozivnice.index({primalac:1,stanje:1,rok:1});
    pozivnice.index({vlasnik:1,stanje:1,resena:1});
    pozivnice.index({vlasnik:1,zahtevId:1,primalac:1},{unique:true});
    return {sobe,pozivnice,...Poruke.seme(mongoose,opcije),...Moderacija.seme(mongoose,opcije)};
}

// Adapter zahteva prethodno proverene kolekcije i indekse.
// Jedinstvena mesta sprečavaju prekoračenje kvota i kada dve transakcije vide isti presek.
function skladiste({veza,Igrac,Soba,Pozivnica,Poruka,Potvrda,Blokada,PrivatnaPrijava,PrivatnaOdluka}) {
    const radi=async(fn,postojeca)=>postojeca ? fn(postojeca) : veza.transaction(fn);
    return async (fn,postojeca)=>radi(async session=>fn({
        mod:Moderacija.skladiste({Blokada,PrivatnaPrijava,PrivatnaOdluka,Poruka,Igrac,Soba},session),
        razgovor:Poruke.skladiste({Soba,Poruka,Potvrda},session),
        profili:ids=>Igrac.find({playerId:{$in:ids},spojenUPlayerId:null})
            .select('playerId nadimak avatar prijatelji privatniCetPravilaAt privatniCetPravilaVerzija chatBanovanAt chatUmutkanDo').session(session).lean(),
        dospele:sada=>Soba.find({aktivna:true,$or:[{samaOd:{$lte:new Date(sada-7*DAN)}},
            {'prenos.rok':{$lte:new Date(sada)}}]}).session(session).limit(100).lean(),
        izmeni:async(s,prethodni=s.vlasnik)=>{
            const {autorNaziva,idNaziva,ucesniciNaziva,vlasnik,mesto,clanovi,clanOd,clanskaMesta,naziv,kljuc,prenos,samaOd,aktivna,zatvorena,pozvani}=s;
            const r=await Soba.updateOne({_id:s._id,aktivna:true,vlasnik:prethodni,revizija:s.revizija||0},
                {$set:{autorNaziva,idNaziva,ucesniciNaziva,vlasnik,mesto,clanovi,clanOd,clanskaMesta,naziv,kljuc,prenos,samaOd,aktivna,zatvorena,pozvani},
                    $inc:{revizija:1}},{session});
            if(r.matchedCount!==1) throw Error('Soba je promenjena.');
            s.revizija=(s.revizija||0)+1;
        },
        sobe:id=>Soba.find({aktivna:true,clanovi:id}).session(session).lean(),
        ranije:(tvorac,zahtevId)=>Soba.findOne({tvorac,zahtevId}).session(session).lean(),
        pozivnice:ids=>Pozivnica.find({primalac:{$in:ids},stanje:'ceka'}).session(session).lean(),
        poId:ids=>Soba.find({_id:{$in:ids},aktivna:true}).session(session).lean(),
        poziv:id=>Pozivnica.findById(id).session(session).lean(),
        isti:(vlasnik,zahtevId)=>Pozivnica.find({vlasnik,zahtevId}).session(session).lean(),
        vezane:(id,sada)=>Pozivnica.find({$or:[{vlasnik:id},{primalac:id}],
            $and:[{$or:[{stanje:'ceka'},{stanje:'odbijena',resena:{$gt:new Date(sada-DAN)}}]}]}).session(session).lean(),
        resi:async(p,stanje,sada)=>{
            const r=await Pozivnica.updateOne({_id:p._id,stanje:'ceka'},{$set:{stanje,resena:new Date(sada)}},{session});
            if(r.matchedCount!==1) throw Error('Pozivnica je promenjena.');
        },
        clanovi:async s=>{
            const r=await Soba.updateOne({_id:s._id,aktivna:true,vlasnik:s.vlasnik},
                {$set:{clanovi:s.clanovi,clanOd:s.clanOd,clanskaMesta:s.clanskaMesta,samaOd:s.samaOd,prenos:s.prenos},$inc:{revizija:1}},{session});
            if(r.matchedCount!==1) throw Error('Soba je promenjena.');
            s.revizija=(s.revizija||0)+1;
        },
        dopuni:async(s,pozivi,sada)=>{
            // Isti dokument zaključava promene sastava i rezervacije poslednjeg mesta.
            const r=await Soba.updateOne({_id:s._id,aktivna:true,vlasnik:s.vlasnik},{$inc:{revizija:1}},{session});
            if(r.matchedCount!==1) throw Error('Soba je promenjena.');
            await Pozivnica.updateMany({primalac:{$in:pozivi.map(p=>p.primalac)},stanje:'ceka',rok:{$lte:new Date(sada)}},
                {$set:{stanje:'istekla'}},{session});
            await Pozivnica.insertMany(pozivi,{session,ordered:true});
        },
        upisi:async(soba,pozivi)=>{
            await Pozivnica.updateMany({primalac:{$in:soba.pozvani},stanje:'ceka',rok:{$lte:soba.kreirana}},
                {$set:{stanje:'istekla'}},{session});
            await Soba.create([soba],{session});
            await Pozivnica.insertMany(pozivi,{session,ordered:true});
        }
    }),postojeca);
}

const odbij=(kod,poruka)=>({uspeh:false,kod,poruka});
const prekid=()=>odbij('SESIJA','Ponovo otvori čet.');
const nedostupan=()=>odbij('IZBOR','Proveri izbor prijatelja i pokušaj ponovo.');
const prikaz=(s,id)=>({id:s._id,naziv:s.naziv,moja:s.vlasnik===id,clanova:s.clanovi.length});
function mesto(redovi,n) {
    const zauzeta=new Set(redovi.map(r=>r.mesto));
    for(let i=1;i<=n;i++) if(!zauzeta.has(i)) return i;
}

function clanskoMesto(id,sobe) {
    const mesta=new Set(sobe.flatMap(s=>s.clanskaMesta || []));
    if(sobe.length>=10) return null;
    for(let n=1;n<=10;n++) if(!mesta.has(id+':'+n)) return id+':'+n;
}
const prijatelji=(a,b)=>!!(a && b && a.playerId!==b.playerId &&
    a.prijatelji?.includes(b.playerId) && b.prijatelji?.includes(a.playerId));
const isti=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
const tekstId=v=>typeof v==='string' && v.length>0 && v.length<=128;
const cekaju=(redovi,sada)=>redovi.filter(p=>p.stanje==='ceka' && +p.rok>sada);
const promenjeno=()=>odbij('PROMENA','Pozivnica više nije aktivna. Osveži listu.');
const ogranicenje=()=>odbij('LIMIT','Dostignut je broj soba.');
const uspesno=(podaci,obavesti=[])=>({uspeh:true,...podaci,obavesti});


// I nakon neuspeha prilikom brisanja prijateljstva proveri prava pre čitanja i računanja kvota.
async function uskladi(db,profil,sada,kandidati,razgovor) {
    const id=profil.playerId, promena=new Set();
    // Prijem jedne poruke ne zahteva čitanje svih pozivnica i drugih soba.
    const pozivi=razgovor?[]:(await db.vezane(id,sada)).filter(p=>p.stanje==='ceka');
    const ciljevi=Array.isArray(kandidati) && kandidati.length<=4 ?
        kandidati.filter(p=>tekstId(p) && profil.prijatelji?.includes(p)):[];
    if(ciljevi.length) pozivi.push(...await db.pozivnice(ciljevi));
    const jedinstveni=new Map(pozivi.map(p=>[p._id,p]));
    const sobe=new Map((razgovor || await db.sobe(id)).map(s=>[s._id,s]));
    const ostale=[...new Set(pozivi.map(p=>p.soba).filter(i=>!sobe.has(i)))];
    if(ostale.length) for(const s of await db.poId(ostale)) sobe.set(s._id,s);
    const ids=new Set(pozivi.flatMap(p=>[p.vlasnik,p.primalac]));
    for(const s of sobe.values()) for(const i of [...s.clanovi,s.vlasnik]) ids.add(i);
    const profili=new Map((await db.profili([...ids])).map(p=>[p.playerId,p]));
    const zatvorene=new Set();
    for(const s of sobe.values()){
        if(await Upravljanje.proveriRok(db,s,sada,promena) || profili.get(s.vlasnik)?.chatBanovanAt){
            if(s.aktivna) await Upravljanje.zatvori(db,s,sada,promena);
            zatvorene.add(s._id);
            sobe.delete(s._id);
            continue;
        }
        const uklonjeni=s.clanovi.filter(i=>i!==s.vlasnik && (profili.get(i)?.chatBanovanAt ||
            !prijatelji(profili.get(i),profili.get(s.vlasnik))));
        if(!uklonjeni.length) continue;
        for(const i of s.clanovi) promena.add(i);
        for(const i of uklonjeni) Upravljanje.izdvoji(s,i,sada);
        await db.clanovi(s);
    }
    for(const p of jedinstveni.values()){
        if(zatvorene.has(p.soba)) continue;
        const s=sobe.get(p.soba), a=profili.get(p.vlasnik), b=profili.get(p.primalac);
        const zabranjen=(p.vlasnik===id && db.bezKontakta?.has(p.primalac)) ||
            (p.primalac===id && db.bezKontakta?.has(p.vlasnik));
        if(!zabranjen && +p.rok>sada && s && s.vlasnik===p.vlasnik && prijatelji(a,b) && !a.chatBanovanAt && !b.chatBanovanAt &&
            !s.clanovi.includes(p.primalac)) continue;
        await db.resi(p,+p.rok<=sada?'istekla':'ponistena',sada);
        promena.add(p.vlasnik);promena.add(p.primalac);
    }
    return promena;
}

async function pregled(db,id,sada,samoBroj) {
    const vezane=await db.vezane(id,sada);
    const ceka=vezane.filter(p=>p.stanje==='ceka' && (!samoBroj || p.primalac===id));
    const sobe=await db.poId([...new Set(ceka.map(p=>p.soba))]);
    const mapa=new Map(sobe.map(s=>[s._id,s]));
    const ids=new Set(ceka.flatMap(p=>[p.vlasnik,p.primalac]));
    if(!samoBroj) for(const s of sobe) for(const i of s.clanovi) ids.add(i);
    const profili=new Map((await db.profili([...ids])).map(p=>[p.playerId,p]));
    const primljene=[],poslate=[],obavesti=new Set();
    let rok=null;
    for(const p of ceka){
        const s=mapa.get(p.soba),a=profili.get(p.vlasnik),b=profili.get(p.primalac);
        if(+p.rok<=sada || !s || s.vlasnik!==p.vlasnik || !prijatelji(a,b) ||
            a.chatBanovanAt || b.chatBanovanAt || s.clanovi.includes(p.primalac)){
            await db.resi(p,+p.rok<=sada?'istekla':'ponistena',sada);
            obavesti.add(p.vlasnik);obavesti.add(p.primalac);
            continue;
        }
        rok=Math.min(rok || Infinity,+p.rok);
        const red={id:p._id,naziv:s.naziv,rok:+p.rok,clanova:s.clanovi.length};
        if(p.primalac===id){
            if(!samoBroj){
                red.vlasnik=a.nadimak;
                red.clanovi=s.clanovi.map(i=>profili.get(i)?.nadimak || 'Igrač');
            }
            primljene.push(red);
        } else poslate.push({...red,primalac:b.nadimak});
    }
    const podaci={broj:primljene.length,sada,rok};
    if(!samoBroj) Object.assign(podaci,{primljene,poslate});
    return uspesno(podaci,[...obavesti]);
}

async function odgovor(db,id,d,sada) {
    const {pozivId,akcija}=d;
    const cilj={prihvati:'prihvacena',odbij:'odbijena',povuci:'povucena'};
    if(!tekstId(pozivId) || typeof akcija!=='string' || !Object.hasOwn(cilj,akcija)) return promenjeno();
    const p=await db.poziv(pozivId);
    if(!p || (akcija==='povuci'?p.vlasnik:p.primalac)!==id) return promenjeno();
    if(p.stanje!=='ceka'){
        if(p.stanje!==cilj[akcija]) return promenjeno();
        if(akcija==='prihvati' && !(await db.sobe(id)).some(s=>s._id===p.soba)) return promenjeno();
        return {uspeh:true,stanje:p.stanje};
    }
    const obavesti=[p.vlasnik,p.primalac];
    const [s]=await db.poId([p.soba]);
    const profili=await db.profili(obavesti);
    if(+p.rok<=sada || !s || s.vlasnik!==p.vlasnik || !prijatelji(...profili) ||
        profili.some(x=>x.chatBanovanAt) || s.clanovi.includes(p.primalac)){
        await db.resi(p,+p.rok<=sada?'istekla':'ponistena',sada);
        return {...promenjeno(),obavesti};
    }
    if(akcija==='prihvati'){
        if(s.clanovi.length>=5) return odbij('PUNA','Nema slobodnog mesta.');
        const slot=clanskoMesto(id,await db.sobe(id));
        if(!slot) return ogranicenje();
        s.clanovi.push(id);
        s.samaOd=null;
        s.prenos=null;
        (s.clanOd ||= []).push(Poruke.pristupanje(s,id,sada));
        (s.clanskaMesta ||= []).push(slot);
        await db.clanovi(s);
        for(const drugi of cekaju(await db.vezane(p.vlasnik,sada),sada))
            if(drugi.soba===s._id) obavesti.push(drugi.primalac);
        obavesti.push(...s.clanovi);
    }
    await db.resi(p,cilj[akcija],sada);
    return uspesno({stanje:cilj[akcija]},obavesti);
}

async function mojeSobe(db,profil,sobe,st,d,sada) {
    const id=profil.playerId,prijatelj=d.prijateljId;
    if(prijatelj!==undefined && (!tekstId(prijatelj) || !profil.prijatelji?.includes(prijatelj) ||
        !prijatelji(profil,(await db.profili([prijatelj]))[0]))) return nedostupan();
    const pozivi=cekaju(await db.vezane(id,sada),sada);
    const moje=sobe.filter(s=>s.vlasnik===id);
    const razlog=st.umutan?'Privremeno ne možeš praviti sobe.':moje.length>=5?'Već imaš 5 svojih soba.':
        sobe.length>=10?'Već si član 10 soba.':'';
    const redovi=[];
    const podaci=await Aktivnost.pregled(db,sobe,id,sada);
    for(const s of sobe.sort((a,b)=>b.kreirana-a.kreirana)){
        const {neprocitane=0,aktivnost=null}=podaci.redovi.get(s._id)||{};
        const red={...prikaz(s,id),...Upravljanje.red(s,id),neprocitane,aktivnost};
        if(prijatelj){
            red.zajednicka=s.clanovi.includes(prijatelj);
            if(!red.moja && !red.zajednicka) continue;
        }
        if(red.moja){
            const prim=pozivi.filter(p=>p.soba===s._id).map(p=>p.primalac);
            red.slobodna=Math.max(0,5-s.clanovi.length-prim.length);
            red.pozivanje=!st.umutan && red.slobodna>0;
            if(prijatelj) red.ceka=prim.includes(prijatelj);
            else red.izuzmi=[...s.clanovi,...prim].filter(p=>profil.prijatelji?.includes(p));
        }
        redovi.push(red);
    }
    const rokovi=[...pozivi.map(p=>+p.rok),...sobe.flatMap(s=>Upravljanje.rokOsvezavanja(s,sada))];
    redovi.sort((a,b)=>(b.aktivnost||0)-(a.aktivnost||0));
    return {uspeh:true,sobe:redovi,moze:!razlog,razlog,sada,...podaci.stanje,
        rok:rokovi.length?Math.min(...rokovi):null,
        broj:pozivi.filter(p=>p.primalac===id).length};
}

async function pozovi(db,profil,sobe,d,sada,nova,dodatni) {
    const id=profil.playerId,{zahtevId}=d;
    if(typeof zahtevId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(zahtevId)) return prekid();
    if(!Array.isArray(d.pozvani)||d.pozvani.length<1||d.pozvani.length>4 ||
        d.pozvani.some(p=>!tekstId(p)||p===id) || new Set(d.pozvani).size!==d.pozvani.length) return nedostupan();
    const pozvani=[...d.pozvani].sort();
    const sukob=()=>odbij('ZAHTEV','Proveri listu soba.');
    const stara=await db.ranije(id,zahtevId);
    let s;
    if(nova){
        const ime=Naziv.proveri(d.naziv);
        if(ime.greska || Filter.sadrziLink(ime.naziv) || Filter.maskirajNeprimerenTekst(ime.naziv,dodatni).maskirano)
            return odbij('NAZIV',ime.greska || 'Izaberi drugi naziv sobe.');
        if(stara) return stara.aktivna && stara.vlasnik===id && stara.kljuc===ime.kljuc && isti(stara.pozvani,pozvani)
            ? {uspeh:true,soba:prikaz(stara,id)} : sukob();
        if((await db.isti(id,zahtevId)).length) return sukob();
        const moje=sobe.filter(s=>s.vlasnik===id);
        if(moje.some(s=>s.kljuc===ime.kljuc)) return odbij('DUPLIKAT','Već imaš sobu sa tim nazivom.');
        const broj=mesto(moje,5),slot=clanskoMesto(id,sobe);
        if(!broj || moje.length>=5 || !slot) return ogranicenje();
        s={_id:randomUUID(),autorNaziva:id,idNaziva:randomUUID(),ucesniciNaziva:[id],vlasnik:id,tvorac:id,...ime,zahtevId,clanovi:[id],pozvani,samaOd:new Date(sada),revizija:0,
            redPoruke:0,clanOd:[Poruke.pristupanje({redPoruke:0},id,sada)],clanskaMesta:[slot],
            mesto:broj,kreirana:new Date(sada),aktivna:true};
    } else {
        s=sobe.find(s=>s._id===d.sobaId && s.vlasnik===id);
        if(!s || stara) return nedostupan();
        const prethodne=await db.isti(id,zahtevId);
        if(prethodne.length) return prethodne.every(p=>p.soba===s._id) && isti(prethodne.map(p=>p.primalac),pozvani)
            ? {uspeh:true,soba:prikaz(s,id)} : sukob();
    }
    if(pozvani.some(p=>db.bezKontakta?.has(p)||!profil.prijatelji?.includes(p)||s.clanovi.includes(p))) return nedostupan();
    const osobe=await db.profili(pozvani);
    if(osobe.length!==pozvani.length || osobe.some(p=>!prijatelji(profil,p)||p.chatBanovanAt)) return nedostupan();
    const vezane=await db.vezane(id,sada);
    const rezervacije=cekaju(vezane,sada).filter(p=>p.soba===s._id);
    if(rezervacije.some(p=>pozvani.includes(p.primalac))) return odbij('DUPLI_POZIV','Pozivnica već čeka odgovor.');
    if(s.clanovi.length+rezervacije.length+pozvani.length>5) return odbij('PUNA','Nema dovoljno mesta.');
    const pauza=vezane.find(p=>p.vlasnik===id && pozvani.includes(p.primalac) &&
        p.stanje==='odbijena' && +p.resena+DAN>sada);
    if(pauza) return odbij('PAUZA','Posle odbijanja sačekaj 24 sata pre novog poziva istom prijatelju.');
    const aktivne=cekaju(await db.pozivnice(pozvani),sada);
    const pozivi=[];
    for(const primalac of pozvani){
        const redovi=aktivne.filter(p=>p.primalac===primalac);
        const slot=mesto(redovi,20);
        if(!slot || redovi.length>=20) return nedostupan();
        pozivi.push({_id:randomUUID(),soba:s._id,vlasnik:id,primalac,mesto:slot,zahtevId,
            rok:new Date(sada+DAN),stanje:'ceka'});
    }
    if(nova) await db.upisi(s,pozivi);
    else await db.dopuni(s,pozivi,sada);
    return uspesno({soba:prikaz(s,id)},[id,...pozvani]);
}

function servis({transakcija,status,dodatni=[],sat=Date.now,obavesti=()=>{},avatar=()=> 'atlas',tekst,
    novePoruke=()=>{},procitano=()=>{},sankcionisi=()=>{},otkazi=()=>{},prisustvo}) {
    const verzije=new Map(), zaPonovniPokusaj=new Map();
    async function izvrsi(ja,d,vazi,akcija) {
        if (!ja || !vazi() || d?.playerId!==ja.playerId) return prekid();
        const id=ja.playerId;
        // Sukob poslednjeg mesta zahteva nov presek svih kvota i statusa.
        for(let pokusaj=0;pokusaj<5;pokusaj++) try {
            for(const [a,b] of [...zaPonovniPokusaj.values()]) if(a===id || b===id) await razdvoji(a,b);
            const verzija=verzije.get(id);
            const rezultat=await transakcija(async db=>{
                const [profil]=await db.profili([id]);
                if(!profil || String(profil._id)!==String(ja.bazaId) || !vazi()) return prekid();
                const sada=sat(), st=status(profil,sada,ja.id);
                if(!st.pravilaPrihvacena || st.banovan) return odbij('PRISTUP','Pristup četu nije dostupan.');
                await Moderacija.pripremi(db,id);
                const razgovor=akcija==='istorija' || akcija==='posalji' || akcija==='procitaj';
                if(razgovor && !tekstId(d.sobaId)) return odbij('PRISTUP','Razgovor nije dostupan.');
                const cilj=razgovor?(await db.poId([d.sobaId])).filter(s=>s.clanovi.includes(id)):null;
                if(razgovor && !cilj.length) return odbij('PRISTUP','Razgovor nije dostupan.');
                const promene=await uskladi(db,profil,sada,razgovor?null:d.pozvani,cilj);
                let r;
                if(Moderacija.akcije.includes(akcija)) r=await Moderacija.obradi({db,id,d,st,sada,akcija});
                else if(akcija==='brojPoziva' || akcija==='pozivnice'){
                    r=await pregled(db,id,sada,akcija==='brojPoziva');
                    if(akcija==='brojPoziva' && r.uspeh)
                        Object.assign(r,(await Aktivnost.pregled(db,await db.sobe(id),id,sada)).stanje);
                }
                else if(akcija==='odgovori') r=await odgovor(db,id,d,sada);
                else {
                    const sobe=cilj || await db.sobe(id);
                    if(razgovor) r=await Poruke.obradi({db,sobe,profil,d,st,sada,akcija,avatar,tekst});
                    else if(akcija===false || akcija==='mojeSobe') r=await mojeSobe(db,profil,sobe,st,d,sada);
                    else if(akcija==='detalji' || akcija==='upravljaj')
                        r=await Upravljanje.obradi({db,sobe,id,d,st,sada,akcija,dodatni,prijatelji,avatar,prisustvo,ja});
                    else if(st.umutan) return odbij('UTISAN','Privremeno ne možeš praviti sobe ni pozivati.');
                    else if(akcija===true || akcija==='napraviSobu'||akcija==='pozovi')
                        r=await pozovi(db,profil,sobe,d,sada,akcija!=='pozovi',dodatni);
                    else return prekid();
                }
                if(!vazi() || verzija!==verzije.get(id)) throw Error('SESIJA');
                return {...r,obavesti:[...promene,...(r.obavesti||[])]};
            });
            if(verzija!==verzije.get(id)) return promenjeno();
            const {obavesti:primaoci,vest,dostava,procitanoZa,sankcija,par,osveziBlokade,...paket}=rezultat;
            if(par) otkazi(...par);
            if(sankcija) sankcionisi(sankcija);
            if(osveziBlokade) verzije.set(id,(verzije.get(id)||0)+1);
            if(procitanoZa) procitano(procitanoZa);
            if(dostava) novePoruke(dostava);
            if(primaoci?.length) obavesti(new Set(primaoci),vest);
            return paket;
        } catch(e) {
            if(e.code===11000 && pokusaj<4) continue;
            return odbij('PONOVI','Promena nije potvrđena. Pokušaj ponovo.');
        }
    }
    async function razdvoji(a,b) {
        for(const id of [a,b]) verzije.set(id,(verzije.get(id)||0)+1);
        const kljuc=JSON.stringify([a,b].sort());
        zaPonovniPokusaj.set(kljuc,[a,b]);
        const ids=await transakcija(async db=>{
            const sada=sat(), promena=new Set([a,b]);
            for(const p of await db.vezane(a,sada)){
                if(p.stanje==='ceka' && (p.vlasnik===b || p.primalac===b))
                    await db.resi(p,'ponistena',sada);
            }
            for(const s of await db.sobe(a)){
                if(!s.clanovi.includes(b) || ![a,b].includes(s.vlasnik)) continue;
                const ukloni=s.vlasnik===a?b:a;
                Upravljanje.izdvoji(s,ukloni,sada);
                await db.clanovi(s);
                for(const i of s.clanovi) promena.add(i);
                for(const p of await db.vezane(s.vlasnik,sada)) if(p.soba===s._id && p.stanje==='ceka') promena.add(p.primalac);
            }
            return promena;
        });
        zaPonovniPokusaj.delete(kljuc);
        obavesti(ids);
    }
    function povezi(socket,online) {
        for(const akcija of ['mojeSobe','napraviSobu','pozivnice','brojPoziva','pozovi','odgovori','detalji','upravljaj','istorija','posalji','procitaj',...Moderacija.akcije]){
            socket.on('chat:'+akcija,async(d,cb)=>{
                if(typeof cb!=='function') return;
                if(d?.protokol!==28) return cb({uspeh:false,kod:'AZURIRAJ_CET',poruka:'Za pristup četu ažuriraj igru.'});
                const ja=online[socket.id];
                const vazi=()=>!!ja && socket.connected && online[socket.id]===ja && !ja.cekaUslove;
                const rezultat=await izvrsi(ja,d,vazi,akcija);
                if(vazi()) cb(rezultat);
            });
        }
    }
    // U spoljnoj transakciji obavesti uređaje tek posle uspešnog upisa profila.
    async function profili(ids,session,spajanje,brisanje=false){
        const P=require('./chat-profili');
        const promene=await transakcija(async db=>{
            const grupa=new Set(ids),sada=sat();
            if(spajanje && db.mod) await db.mod.spoji(spajanje.gost.playerId,spajanje.cilj.playerId);
            if(brisanje && db.mod) await db.mod.obrisi(ids);
            if(spajanje) await P.spoji(db,spajanje.gost,spajanje.cilj,sada,grupa);
            else for(const id of ids) await P.ukloni(db,id,sada,grupa);
            if(brisanje && db.razgovor){
                const sobe=await db.razgovor.obrisi(ids);
                if(sobe.length) for(const s of await db.poId(sobe)) s.clanovi.forEach(id=>grupa.add(id));
            }
            return grupa;
        },session);
        const zavrsi=()=>{
            for(const id of ids) verzije.set(id,(verzije.get(id)||0)+1);
            obavesti(promene);
        };
        if(session) return zavrsi;
        zavrsi();
    }
    async function odrzavaj(){
        const promene=await transakcija(async db=>{
            const ids=new Set(),sada=sat();
            if(db.dospele) for(const s of await db.dospele(sada))
                await Upravljanje.proveriRok(db,s,sada,ids);
            return ids;
        });
        if(promene.size) obavesti(promene);
    }
    let tajmer, radi=false;
    function pokreniOdrzavanje(){
        if(tajmer) return;
        tajmer=setInterval(async()=>{
            if(radi) return;
            radi=true;
            try { await odrzavaj(); }
            catch { console.warn('Održavanje soba čeka ponovni pokušaj.'); }
            finally { radi=false; }
        },60000);
        tajmer.unref();
    }
    function zaustavi(){ clearInterval(tajmer); tajmer=null; }
    async function bezKontakta(id,session){
        return transakcija(async db=>{await Moderacija.pripremi(db,id);return db.bezKontakta;},session);
    }
    const ukini=id=>transakcija(db=>db.mod?.ukini(id,sat()));
    return {ukini,bezKontakta,izvrsi,povezi,razdvoji,profili,odrzavaj,pokreniOdrzavanje,zaustavi};
}
module.exports={seme,skladiste,servis};
