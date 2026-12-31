'use strict';
// Bez učitavanja .env, tajnih vrednosti u argumentima ili promene postojećih indeksa.
const mongoose=require('mongoose'),baza=require('../chat-baza');
async function pokreni(){
    const arg=process.argv.slice(2);
    if(arg.length===0 || (arg.length===1 && arg[0]==='--plan')){
        for(const s of baza.plan(mongoose)) console.log(s.kolekcija,s.indeksi.length);
        return;
    }
    if(arg.length!==1 || !['--proveri','--primeni'].includes(arg[0]) || !process.env.MONGO_URI)
        throw Error('Neispravan ulaz');
    const veza=mongoose.createConnection(process.env.MONGO_URI,{autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:10000});
    try{
        await veza.asPromise();
        const r=await (arg[0]==='--primeni'?baza.pripremi:baza.proveri)(veza);
        if(!r.spremno){console.error(r.problemi.join('\n'));process.exitCode=1;}
        else console.log('Kolekcije i indeksi su spremni.');
    }finally{await veza.close();}
}
if(require.main===module) pokreni().catch(()=>{console.error('Priprema četa nije potvrđena. Proveri vezu, transakcije i plan indeksa.');process.exitCode=1;});
