'use strict';
const LIMIT=75;
const doReda=c=>Math.max(c.posle,c.procitanoDo??c.posle);
const procitano=(c,n)=>n<=doReda(c) || c.vidjeni?.includes(n);
function neprocitani(c,niz){
    return niz.filter(p=>p.autor!==c.profil && !procitano(c,p.red)).map(p=>p.red).sort((a,b)=>a-b);
}
// Ne pomeraj granicu preko preskočene poruke. Izuzeci se čuvaju samo za aktivnih 75 redova.
function saberi(c,niz,poslednji,redovi){
    const vidjeni=new Set(redovi);
    const preostali=neprocitani(c,niz).filter(n=>!vidjeni.has(n));
    c.procitanoDo=Math.max(doReda(c),preostali.length?preostali[0]-1:poslednji);
    const ostali=new Set(preostali);
    c.vidjeni=niz.filter(p=>p.red>c.procitanoDo && p.autor!==c.profil && !ostali.has(p.red)).map(p=>p.red);
    c.verzijaCitanja=(c.verzijaCitanja||0)+1;
    return preostali;
}
async function procitaj(baza,s,c,d,odgovor,sve){
    if(!Array.isArray(d.redovi) || !d.redovi.length || d.redovi.length>LIMIT ||
        d.redovi.some(n=>!Number.isSafeInteger(n) || n<=c.posle || n>s.redPoruke))
        return {uspeh:false,kod:'ZAHTEV',poruka:'Osveži razgovor.'};
    let preostali=neprocitani(c,sve);
    if(d.redovi.some(n=>preostali.includes(n))){
        preostali=saberi(c,sve,s.redPoruke,d.redovi);
        await baza.obelezi(s,c);
        odgovor.procitanoZa={playerId:c.profil,sobaId:s._id,clanstvo:c.oznaka};
    }
    return {...odgovor,neprocitaniRedovi:preostali,verzijaCitanja:c.verzijaCitanja||0};
}
// Jedan upit po osvežavanju. Ne čitamo sadržaj poruka niti šaljemo tuđu pročitanost.
async function pregled(db,sobe,id,sada){
    const stanje={privatneSobe:true,ukupno:0,istekPoruka:null,verzijaCitanja:0}, redovi=new Map();
    const ciljevi=[];
    for(const s of sobe){
        const c=s.clanOd?.find(x=>x.profil===id);
        if(!s.aktivna || !c?.oznaka || !Number.isSafeInteger(c.posle)) continue;
        redovi.set(s._id,{c,neprocitane:0,aktivnost:null});
        stanje.verzijaCitanja+=c.verzijaCitanja||0;
        if(s.redPoruke>c.posle) ciljevi.push({soba:s._id,red:{$gt:Math.max(c.posle,s.redPoruke-LIMIT)}});
    }
    if(ciljevi.length){
        for(const p of await db.razgovor.pregled(ciljevi,sada)){
            const r=redovi.get(p.soba);
            if(!r || db.skriveni?.has(p.autor) || p.red<=r.c.posle || +p.isticeAt<=sada) continue;
            r.aktivnost=Math.max(r.aktivnost||0,+p.poslatoAt);
            if(p.autor!==id && !procitano(r.c,p.red)){
                r.neprocitane++;
                stanje.ukupno++;
            }
            if(!stanje.istekPoruka || +p.isticeAt<stanje.istekPoruka) stanje.istekPoruka=+p.isticeAt;
        }
    }
    return {stanje,redovi};
}
async function spoji(db,s,od,ka,sada){
    const a=s.clanOd.find(x=>x.profil===od), b=s.clanOd.find(x=>x.profil===ka);
    const c=b||a;
    if(!c || !a || !db.razgovor) return;
    const posle=Math.max(a.posle,c.posle);
    const niz=await db.razgovor.istorija(s._id,Math.max(posle,s.redPoruke-LIMIT),sada);
    const vidjeni=niz.filter(p=>p.autor===od || p.autor===ka || procitano(a,p.red)).map(p=>p.red);
    saberi(c,niz,s.redPoruke,vidjeni);
}
module.exports={neprocitani,procitaj,pregled,spoji};
