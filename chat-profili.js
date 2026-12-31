'use strict';
const U=require('./chat-upravljanje');
const {randomUUID}=require('node:crypto');
const Naziv=require('./www/naziv-sobe');

function stroze(cilj,gost){
    if(gost.chatBanovanAt && !cilj.chatBanovanAt){
        cilj.chatBanovanAt=gost.chatBanovanAt;
        cilj.chatBanovanRazlog=gost.chatBanovanRazlog;
    }
    if(+gost.chatUmutkanDo>(+cilj.chatUmutkanDo||0)) cilj.chatUmutkanDo=gost.chatUmutkanDo;
}
async function otkazi(db,id,sada,ids){
    for(const p of await db.vezane(id,sada)) if(p.stanje==='ceka'){
        ids.add(p.vlasnik);ids.add(p.primalac);
        await db.resi(p,'ponistena',sada);
    }
}
async function ukloni(db,id,sada,ids){
    for(const s of await db.sobe(id)){
        s.clanovi.forEach(i=>ids.add(i));
        if(s.vlasnik===id) await U.zatvori(db,s,sada,ids);
        else {
            U.izdvoji(s,id,sada);
            await db.izmeni(s);
        }
    }
    await otkazi(db,id,sada,ids);
}
function slobodno(zauzeta){
    let broj=1;
    while(zauzeta.has(broj)) broj++;
    zauzeta.add(broj);
    return broj;
}
// Spajanje sme da pređe redovne kvote, ali obično kreiranje i prijem ne smeju.
async function spoji(db,gost,cilj,sada,ids){
    const od=gost.playerId, ka=cilj.playerId;
    if(od===ka) throw Error('Isti profil');
    if(cilj.chatBanovanAt || gost.chatBanovanAt){
        await ukloni(db,od,sada,ids);
        await ukloni(db,ka,sada,ids);
        return;
    }
    await otkazi(db,od,sada,ids);
    const postojece=await db.sobe(ka), moje=postojece.filter(s=>s.vlasnik===ka);
    const mesta=new Set(moje.map(s=>s.mesto)), nazivi=new Set(moje.map(s=>s.kljuc));
    const clanska=new Set(postojece.flatMap(s=>s.clanskaMesta).filter(m=>m.startsWith(ka+':'))
        .map(m=>Number(m.slice(ka.length+1))));
    for(const s of await db.sobe(od)){
        if(await U.proveriRok(db,s,sada,ids)) continue;
        const stari=s.vlasnik;
        await require('./chat-aktivnost').spoji(db,s,od,ka,sada);
        s.clanovi.forEach(i=>ids.add(i));
        if(s.clanovi.includes(ka)){
            // Kada su oba profila članovi, zadrži samo presek njihovih prava čitanja.
            const a=s.clanOd.find(c=>c.profil===od), b=s.clanOd.find(c=>c.profil===ka);
            b.posle=Math.max(a.posle,b.posle);
            b.od=new Date(Math.max(+a.od,+b.od));
            b.oznaka=randomUUID();
            U.izdvoji(s,od,sada);
        }else{
            s.clanovi=s.clanovi.map(i=>i===od?ka:i);
            s.clanOd=s.clanOd.map(c=>c.profil===od?{...c,profil:ka,oznaka:randomUUID()}:c);
            s.clanskaMesta=s.clanskaMesta.map(m=>m.startsWith(od+':')?ka+':'+slobodno(clanska):m);
        }
        if(stari===od){
            s.vlasnik=ka;
            s.mesto=slobodno(mesta);
            if(nazivi.has(s.kljuc)){
                let i=2,ime;
                do {
                    const kraj=' '+i++;
                    ime=Naziv.proveri(s.naziv.slice(0,30-kraj.length).trim() + kraj);
                    if(ime.greska) ime=Naziv.proveri('Soba'+kraj);
                }while(nazivi.has(ime.kljuc));
                Object.assign(s,ime,{idNaziva:randomUUID(),ucesniciNaziva:[...s.clanovi]});
            }
            nazivi.add(s.kljuc);
        }
        s.prenos=null;
        for(const p of await db.vezane(ka,sada)){
            if(p.stanje==='ceka' && p.soba===s._id && p.primalac===ka) await db.resi(p,'ponistena',sada);
        }
        await db.izmeni(s,stari);
    }
}
module.exports={stroze,ukloni,spoji};
