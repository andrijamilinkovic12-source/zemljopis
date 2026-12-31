'use strict';
const Naziv=require('./www/naziv-sobe');
const Filter=require('./www/chat-filter');
const DAN=86400000;
const greska=(poruka,kod='PROMENA')=>({uspeh:false,kod,poruka});
const promena=()=>greska('Soba je promenjena. Osveži listu.');
const rok=s=>s.clanovi.length===1 && s.samaOd!=null ? +s.samaOd+7*DAN : null;
const red=(s,id)=>({
    revizija:s.revizija||0,soloRok:rok(s),
    ponuda:!s.prenos?null:s.vlasnik===id?'poslata':s.prenos.cilj===id?'primljena':null
});
function rokOsvezavanja(s,sada){
    const kraj=rok(s);
    return [kraj-DAN,kraj,+s.prenos?.rok].filter(t=>t>sada);
}
function izdvoji(s,id,sada){
    s.clanovi=s.clanovi.filter(i=>i!==id);
    s.clanOd=(s.clanOd||[]).filter(i=>i.profil!==id);
    s.clanskaMesta=(s.clanskaMesta||[]).filter(i=>i.slice(0,i.lastIndexOf(':'))!==id);
    if(s.clanovi.length===1) s.samaOd=new Date(sada);
    s.prenos=null;
}
async function ponisti(db,s,sada,ids){
    for(const p of await db.vezane(s.vlasnik,sada)){
        if(p.soba!==s._id || p.stanje!=='ceka') continue;
        await db.resi(p,+p.rok<=sada?'istekla':'ponistena',sada);
        ids.add(p.primalac);
    }
}
async function zatvori(db,s,sada,ids){
    for(const id of s.clanovi) ids.add(id);
    await ponisti(db,s,sada,ids);
    if(db.razgovor) await db.razgovor.zatvori(s._id);
    Object.assign(s,{aktivna:false,zatvorena:new Date(sada),prenos:null,samaOd:null,
        clanovi:[],clanOd:[],clanskaMesta:[],pozvani:[]});
    await db.izmeni(s);
}
// Ista provera pri svakom čitanju i tokom periodičnog održavanja.
async function proveriRok(db,s,sada,ids){
    if(rok(s)!=null && rok(s)<=sada){
        await zatvori(db,s,sada,ids);
        return true;
    }
    if(s.prenos && +s.prenos.rok<=sada){
        ids.add(s.vlasnik);ids.add(s.prenos.cilj);
        s.prenos=null;
        await db.izmeni(s);
    }
    return false;
}
async function naslednik(db,s,id,profili,prijatelji){
    const kandidat=profili.get(id);
    if(!kandidat || kandidat.chatBanovanAt || !s.clanovi.includes(id) || id===s.vlasnik ||
        s.clanovi.some(i=>i!==id && !prijatelji(kandidat,profili.get(i))))
        return greska('Novi vlasnik mora biti prijatelj svih ostalih članova.');
    const svoje=(await db.sobe(id)).filter(r=>r.vlasnik===id);
    if(svoje.length>=5) return greska('Član već ima pet svojih soba.','LIMIT');
    if(svoje.some(r=>r.kljuc===s.kljuc)) return greska('Prvo promeni naziv sobe. Član već ima sobu tog naziva.','DUPLIKAT');
    let mesto=1;
    while(svoje.some(r=>r.mesto===mesto)) mesto++;
    return {mesto};
}
async function obradi({db,sobe,id,d,st,sada,akcija,dodatni,prijatelji,avatar,prisustvo,ja}){
    const s=sobe.find(r=>r._id===d.sobaId && r.aktivna && r.clanovi.includes(id));
    if(!s) return promena();
    const moja=s.vlasnik===id, info=red(s,id);
    const profili=new Map((await db.profili(s.clanovi)).map(p=>[p.playerId,p]));
    if(s.clanovi.some(i=>!profili.has(i))) return promena();
    // Oznaka važi samo uz tačnu reviziju i nikad ne otkriva identitet profila.
    const oznaka=i=>String(s.clanovi.indexOf(i)+1);
    if(akcija==='detalji'){
        const dozvoljeni=s.clanovi.filter(i=>i!==id && prijatelji(profili.get(id),profili.get(i)));
        const statusi=prisustvo?.(ja,dozvoljeni);
        const clanovi=s.clanovi.map(i=>({oznaka:oznaka(i),nadimak:profili.get(i).nadimak,
            ...(statusi?.has(i)?{status:statusi.get(i)}:{}),
            avatar:avatar(profili.get(i)),vlasnik:s.vlasnik===i,ja:i===id}));
        const rokovi=rokOsvezavanja(s,sada);
        return {uspeh:true,sada,rok:rokovi.length?Math.min(...rokovi):null,soba:{...info,id:s._id,naziv:s.naziv,moja,
            ...(db.mod && s.autorNaziva!==id && !db.skriveni.has(s.autorNaziva)?
                {idNaziva:s.idNaziva,clanstvo:s.clanOd.find(c=>c.profil===id)?.oznaka}:{}),
            clanova:clanovi.length,clanovi,utisan:!!st.umutan,
            prenos:info.ponuda?{oznaka:oznaka(s.prenos.cilj),rok:+s.prenos.rok}:null}};
    }
    if(d.potvrda!==true || d.revizija!==info.revizija) return promena();
    const cilj=s.clanovi.find(i=>oznaka(i)===d.oznaka);
    const ids=new Set(s.clanovi), radnja=d.akcija;
    let poruka,vest,prethodni=s.vlasnik;
    if(radnja==='napusti' && !moja){
        izdvoji(s,id,sada);
        poruka='Napustio si sobu.';
    }else if(radnja==='ukloni' && moja && cilj && cilj!==id){
        izdvoji(s,cilj,sada);
        poruka='Član je uklonjen.';
        vest={za:[cilj],tekst:'Vlasnik te je uklonio iz sobe „'+s.naziv+'“.'};
    }else if(radnja==='preimenuj' && moja){
        if(st.umutan) return greska('Privremeno ne možeš menjati naziv sobe.','UTISAN');
        const ime=Naziv.proveri(d.naziv);
        if(ime.greska || Filter.sadrziLink(ime.naziv) || Filter.maskirajNeprimerenTekst(ime.naziv,dodatni).maskirano)
            return greska(ime.greska || 'Izaberi drugi naziv sobe.','NAZIV');
        if(sobe.some(r=>r._id!==s._id && r.vlasnik===id && r.kljuc===ime.kljuc))
            return greska('Već imaš sobu sa tim nazivom.','DUPLIKAT');
        Object.assign(s,ime,{autorNaziva:id,idNaziva:require('node:crypto').randomUUID(),ucesniciNaziva:[...s.clanovi]});
        s.prenos=null;
        for(const p of await db.vezane(id,sada)) if(p.soba===s._id && p.stanje==='ceka') ids.add(p.primalac);
        poruka='Naziv sobe je promenjen.';
    }else if(radnja==='zatvori' && moja){
        await zatvori(db,s,sada,ids);
        poruka='Soba je zatvorena.';
        vest={za:[...ids].filter(i=>i!==id),tekst:'Soba „'+s.naziv+'“ je zatvorena.'};
    }else if(radnja==='ponudi' && moja && !s.prenos && cilj && cilj!==id){
        const provera=await naslednik(db,s,cilj,profili,prijatelji);
        if(provera.kod) return provera;
        s.prenos={cilj,rok:new Date(sada+DAN)};
        poruka='Ponuda za prenos vlasništva je poslata.';
    }else if(radnja==='prihvati' && s.prenos?.cilj===id){
        const provera=await naslednik(db,s,id,profili,prijatelji);
        if(provera.kod) return provera;
        await ponisti(db,s,sada,ids);
        s.vlasnik=id;s.mesto=provera.mesto;s.prenos=null;
        poruka='Sada si vlasnik sobe.';
    }else if((radnja==='odbij' && s.prenos?.cilj===id) || (radnja==='povuci' && moja && s.prenos)){
        s.prenos=null;
        poruka=moja?'Ponuda je povučena.':'Ponuda je odbijena.';
    }else return promena();
    if(s.aktivna) await db.izmeni(s,prethodni);
    return {uspeh:true,poruka,vest,obavesti:[...ids]};
}
module.exports={red,rokOsvezavanja,izdvoji,zatvori,proveriRok,obradi,ponisti};
