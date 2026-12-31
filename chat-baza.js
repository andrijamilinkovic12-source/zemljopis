'use strict';
const Sobe=require('./chat-sobe');
const imena={sobe:'Soba',pozivnice:'Pozivnica',poruke:'Poruka',potvrde:'Potvrda',
    blokade:'Blokada',privatne_prijave:'PrivatnaPrijava',privatne_odluke:'PrivatnaOdluka'};
function rezim(env=process.env){
    const izbor=env.CHAT_REZIM??'globalni';
    if(!['globalni','privatni'].includes(izbor)) throw Error('Nepoznat CHAT_REZIM');
    return izbor;
}
function plan(mongoose){
    return Object.entries(Sobe.seme(mongoose)).map(([k,sema])=>({
        model:imena[k],kolekcija:sema.options.collection,sema,
        indeksi:sema.indexes().map(([key,o])=>{
            const {background,...opcije}=o;
            return {key,...opcije};
        })
    }));
}
const isti=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const odgovara=(a,b)=>!!a.unique===!!b.unique && !!a.sparse===!!b.sparse &&
    !a.hidden && !a.collation && a.expireAfterSeconds===b.expireAfterSeconds &&
    isti(a.partialFilterExpression,b.partialFilterExpression);
async function pregled(veza){
    if(veza.readyState!==1) throw Error('Nema veze za proveru privatnog četa');
    const db=veza.db, hello=await db.command({hello:1});
    const problemi=[],dodaj=[];
    if(!(hello.setName || hello.msg==='isdbgrid') || !hello.isWritablePrimary ||
        !hello.logicalSessionTimeoutMinutes) problemi.push('Potrebna je baza sa transakcijama i dostupnim primarnim čvorom.');
    const stavke=plan(veza.base);
    // Atlas Free odbija $in u listCollections. Ispod biramo samo tačna imena iz plana.
    const lista=await db.listCollections().toArray();
    for(const {kolekcija,indeksi} of stavke){
        const c=lista.find(x=>x.name===kolekcija);
        if(c && (c.type!=='collection'||c.options?.capped||c.options?.collation)){
            problemi.push(kolekcija+' ima nekompatibilan tip ili opcije.');continue;
        }
        const postojeci=c?await db.collection(kolekcija).listIndexes().toArray():[];
        if(!c) dodaj.push({kolekcija});
        for(const indeks of indeksi){
            const uslov=postojeci.filter(p=>isti(p.key,indeks.key));
            if(!uslov.length) dodaj.push({kolekcija,indeks});
            else if(!uslov.some(x=>odgovara(x,indeks)))
                problemi.push(kolekcija+' ima neusklađen indeks '+Object.keys(indeks.key).join(', '));
        }
        for(const x of postojeci) if(!x.key._id && (x.unique || x.expireAfterSeconds!==undefined) &&
            !indeksi.some(i=>isti(x.key,i.key)&&odgovara(x,i)))
            problemi.push(kolekcija+' ima neočekivano ograničenje ili rok brisanja.');
    }
    return {problemi,dodaj};
}
async function proveri(veza){
    const {problemi,dodaj}=await pregled(veza);
    for(const {kolekcija,indeks} of dodaj) problemi.push(kolekcija+' nedostaje '+
        (indeks?'indeks '+Object.keys(indeks.key).join(', '):'kolekcija'));
    return {spremno:!problemi.length,problemi};
}
async function pripremi(veza){
    const {problemi,dodaj}=await pregled(veza);
    if(problemi.length) throw Error(problemi.join(' '));
    for(const {kolekcija,indeks} of dodaj){
        if(!indeks) await veza.db.createCollection(kolekcija);
        else {
            const {key,...opcije}=indeks;
            await veza.db.collection(kolekcija).createIndex(key,opcije);
        }
    }
    return proveri(veza);
}
async function povezi(veza,Igrac){
    const r=await proveri(veza);
    if(!r.spremno) throw Error(r.problemi.join(' '));
    if(!Igrac || Igrac.db!==veza) throw Error('Profil nije na istoj vezi.');
    const modeli={};
    for(const {model,kolekcija,sema} of plan(veza.base)){
        const ime='Cet'+model;
        const m=veza.models[ime] || veza.model(ime,sema,kolekcija);
        if(m.collection.name!==kolekcija) throw Error('Neusklađen model četa.');
        modeli[model]=m;
    }
    const transakcija=Sobe.skladiste({veza,Igrac,...modeli});
    await transakcija(async db=>{await db.sobe('__provera_spremnosti__');});
    return {modeli,transakcija};
}
module.exports={plan,proveri,pripremi,povezi,rezim};
