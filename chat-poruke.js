'use strict';
const {randomUUID,createHash}=require('node:crypto');
const Aktivnost=require('./chat-aktivnost');
const Filter=require('./www/chat-filter');
const DAN=86400000, LIMIT=75, STRANA=25;
const greska=(kod,poruka)=>({uspeh:false,kod,poruka});
const pristup=()=>greska('PRISTUP','Razgovor više nije dostupan.');
const otisak=s=>createHash('sha256').update(s).digest('hex');

function seme(mongoose,opcije){
    const tekst={type:String,required:true}, datum={type:Date,required:true};
    const broj={type:Number,min:1,required:true};
    const poruke=new mongoose.Schema({
        _id:tekst,soba:tekst,red:broj,autor:tekst,ime:tekst,avatar:tekst,
        ucesnici:[String],tekst,clanstvo:tekst,zahtevId:tekst,poslatoAt:datum,isticeAt:datum
    },opcije('chat_poruke'));
    poruke.index({soba:1,red:1},{unique:true});
    poruke.index({autor:1,zahtevId:1},{unique:true});
    poruke.index({isticeAt:1},{expireAfterSeconds:0});
    // I nakon izbacivanja 76. poruke iz istorije ostaje kratkotrajna potvrda bez teksta.
    const potvrde=new mongoose.Schema({
        _id:tekst,autor:tekst,zahtevId:tekst,redAutora:broj,otisak:tekst,poslatoAt:datum,isticeAt:datum
    },opcije('chat_potvrde'));
    potvrde.index({autor:1,zahtevId:1},{unique:true});
    potvrde.index({autor:1,redAutora:-1},{unique:true});
    potvrde.index({isticeAt:1},{expireAfterSeconds:0});
    return {poruke,potvrde};
}
function skladiste({Soba,Poruka,Potvrda},session){
    return {
        pregled:(ciljevi,sada)=>Poruka.find({$or:ciljevi,isticeAt:{$gt:new Date(sada)}})
            .select('soba red autor poslatoAt isticeAt -_id').session(session).lean(),
        async obelezi(s,c){
            // Transakcija čita i menja isti dokument. Ne poništava otvorene potvrde upravljanja.
            const r=await Soba.updateOne({_id:s._id,aktivna:true,revizija:s.revizija,
                clanOd:{$elemMatch:{profil:c.profil,oznaka:c.oznaka}}},
                {$set:{clanOd:s.clanOd}},{session});
            if(r.matchedCount!==1) throw Error('Članstvo je promenjeno.');
        },
        istorija:(soba,od,sada)=>Poruka.find({soba,red:{$gt:od},isticeAt:{$gt:new Date(sada)}})
            .sort({red:-1}).limit(LIMIT).session(session).lean(),
        potvrda:(autor,zahtevId)=>Potvrda.findOne({autor,zahtevId}).session(session).lean(),
        poslednje:autor=>Potvrda.find({autor}).sort({redAutora:-1}).limit(8).session(session).lean(),
        async snimi(s,p,potvrda){
            // Upis u dokument sobe serijalizuje slanje sa promenama članstva.
            const r=await Soba.updateOne({_id:s._id,aktivna:true,revizija:s.revizija,
                redPoruke:s.redPoruke,clanovi:p.autor},{$inc:{redPoruke:1}},{session});
            if(r.matchedCount!==1) throw Error('Promenjena soba');
            await Potvrda.create([potvrda],{session});
            await Poruka.create([p],{session});
            await Poruka.deleteMany({soba:s._id,$or:[{red:{$lte:p.red-LIMIT}},
                {isticeAt:{$lte:p.poslatoAt}}]},{session});
        },
        zatvori:soba=>Poruka.deleteMany({soba},{session}),
        async obrisi(ids){
            const autor={$in:ids};
            const sobe=await Poruka.distinct('soba',{autor}).session(session);
            await Poruka.deleteMany({autor},{session});
            await Potvrda.deleteMany({autor},{session});
            return sobe;
        }
    };
}
function pristupanje(s,profil,sada){
    return {profil,od:new Date(sada),posle:s.redPoruke,oznaka:randomUUID(),procitanoDo:s.redPoruke,vidjeni:[],verzijaCitanja:0};
}
function prikaz(p,id){
    return {id:p._id,red:p.red,ime:p.ime,avatar:p.avatar,moja:p.autor===id,tekst:p.tekst,
        poslatoAt:+p.poslatoAt,isticeAt:+p.isticeAt};
}
function ogranicenje(lista,sada,otisak){
    const prethodna=lista[0];
    if(!prethodna) return;
    const razmak=sada-Number(prethodna.poslatoAt);
    if(razmak<1200) return greska('CHAT_PREBRZO','Sačekaj trenutak pre sledeće poruke.');
    if(lista.length>=8 && +lista[7].poslatoAt>sada-60000)
        return greska('CHAT_OGRANICENJE','Možeš poslati do 8 poruka u minutu u svim sobama zajedno.');
    if(razmak<30000 && prethodna.otisak===otisak)
        return greska('CHAT_DUPLIKAT','Istu poruku ne možeš poslati više puta zaredom.');
}
async function obradi({db,sobe,profil,d,st,sada,akcija,avatar,tekst}){
    const id=profil.playerId, s=sobe.find(x=>x._id===d.sobaId && x.aktivna && x.clanovi.includes(id));
    const c=s?.clanOd.find(x=>x.profil===id);
    const salje=akcija==='posalji';
    if(!c?.oznaka || !Number.isSafeInteger(c.posle) || c.posle<0 || c.posle>s.redPoruke ||
        ((salje || akcija==='procitaj' || d.clanstvo!==undefined || d.pre!==undefined || d.posle!==undefined) && d.clanstvo!==c.oznaka))
        return pristup();
    const baza=db.razgovor;
    const odgovor={uspeh:true,sobaId:s._id,clanstvo:c.oznaka,sada};
    const granica=Math.max(c.posle,s.redPoruke-LIMIT);
    if(!salje){
        if((d.pre!==undefined && d.posle!==undefined) ||
            [d.pre,d.posle].some(n=>n!==undefined && (!Number.isSafeInteger(n)||n<0)))
            return greska('ZAHTEV','Neispravan zahtev za istoriju.');
        const sve=(await baza.istorija(s._id,granica,sada)).filter(p=>!db.skriveni?.has(p.autor));
        if(akcija==='procitaj') return Aktivnost.procitaj(baza,s,c,d,odgovor,sve);
        const neprocitaniRedovi=Aktivnost.neprocitani(c,sve);
        const odPrve=d.odPrve===true && d.pre===undefined && d.posle===undefined && neprocitaniRedovi.length>0;
        // Niz iz skladišta je opadajući. Pomeri početnu stranu samo ako je prva nepročitana izvan nje.
        const pocetak=odPrve?Math.max(0,sve.findIndex(p=>p.red===neprocitaniRedovi[0])-STRANA+1):0;
        const izbor=sve.slice(pocetak).filter(p=>(d.pre===undefined || p.red<d.pre) && (d.posle===undefined || p.red>d.posle));
        const limit=d.posle===undefined?STRANA:LIMIT;
        return {...odgovor,naziv:s.naziv,
            ...(db.mod && s.autorNaziva!==id && !db.skriveni.has(s.autorNaziva)?{idNaziva:s.idNaziva}:{}),
            mozePisati:!st.umutan && s.clanovi.length>=2,
            neprocitaniRedovi,verzijaCitanja:c.verzijaCitanja||0,imaNovijih:pocetak>0,
            aktivniRedovi:sve.map(p=>p.red),umutanDo:st.umutanDo?Date.parse(st.umutanDo):null,
            prviRed:sve.at(-1)?.red||0,imaJos:izbor.length>limit,
            poruke:izbor.slice(0,limit).reverse().map(p=>({...prikaz(p,id),
                ...(db.mod && p.autor!==id?{oznaka:require('./chat-moderacija').oznaka(id,p.autor)}:{})}))};
    }
    const zahtevId=d.zahtevId;
    if(typeof zahtevId!=='string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(zahtevId))
        return greska('ZAHTEV','Proveri slanje poruke.');
    const unos=tekst.normalizuj(d.tekst);
    if(!tekst.validan(unos)) return greska('DUZINA','Poruka mora imati od 1 do 180 znakova.');
    const sadrzaj=tekst.proveri(unos);
    if(!sadrzaj.dozvoljeno) return greska(sadrzaj.kod,'Deljenje linkova nije dozvoljeno.');
    const stara=await baza.potvrda(id,zahtevId);
    if(stara){
        const sve=await baza.istorija(s._id,granica,sada);
        const p=sve.find(x=>x._id===stara._id && x.clanstvo===c.oznaka && x.autor===id);
        if(!p || p.tekst!==sadrzaj.tekst) return greska('ZAHTEV','Zahtev je već obrađen. Osveži razgovor.');
        return {...odgovor,zapis:prikaz(p,id),prviRed:sve.at(-1).red};
    }
    if(st.umutan) return greska('UTISAN','Slanje poruka je privremeno onemogućeno.');
    if(s.clanovi.length<2) return greska('SAM','Sačekaj da se još neko pridruži sobi.');
    const poslednje=await baza.poslednje(id);
    const kljuc=otisak(Filter.kljucPoruke(unos));
    const zabrana=ogranicenje(poslednje,sada,kljuc);
    if(zabrana) return zabrana;
    const osnova={_id:randomUUID(),autor:id,zahtevId,poslatoAt:new Date(sada),isticeAt:new Date(sada+DAN)};
    const p={...osnova,ucesnici:[...s.clanovi],soba:s._id,clanstvo:c.oznaka,red:s.redPoruke+1,
        ime:profil.nadimak,avatar:avatar(profil),tekst:sadrzaj.tekst};
    // Jedinstven red autora štiti zajednički limit i pri paralelnim upisima u različite sobe.
    await baza.snimi(s,p,{...osnova,redAutora:(poslednje[0]?.redAutora||0)+1,otisak:kljuc});
    const sve=await baza.istorija(s._id,Math.max(c.posle,p.red-LIMIT),sada);
    return {...odgovor,zapis:prikaz(p,id),prviRed:sve.at(-1)?.red||p.red,
        dostava:{sobaId:s._id,red:p.red,clanovi:s.clanOd.filter(x=>!db.bezSignala?.has(x.profil))}};
}
module.exports={seme,skladiste,pristupanje,obradi};
