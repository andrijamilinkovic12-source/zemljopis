'use strict';
require('./izolacija-55.cjs');
const assert=require('node:assert/strict');
const db=require('mongoose');
const {duelTestApi:{io,onlineIgraci},sobaTestApi:{sobe}}=require('../server');
const I=db.model('Igrac');
const handler=io.of('/').listeners('connection').at(-1);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function proba(n) {
    let poruke=0,bajtovi=0,prijatelji=0,upiti=0,aktivni=0,vrh=0,agregacije=0;
    io.to=()=>({emit(ime){if(ime==='sinhronizacijaPrijatelja') prijatelji++;}});
    const napravi=v=>({select(){return this;},async lean(){upiti++;await tick();return v;}});
    I.findOne=f=>napravi({playerId:f.playerId,prijatelji:[]});
    I.find=()=>napravi([]);
    I.aggregate=()=>({collation(){return this;},option(o){assert.equal(o.maxTimeMS,5000);},
        async allowDiskUse(){agregacije++;vrh=Math.max(vrh,++aktivni);await tick();aktivni--;
            return [{redovi:[],ja:[],zbir:[]}];}});
    const soketi=Array.from({length:n},(_,i)=>{
        const id='test'+i;
        const s={id,connected:true,data:{},on(k,fn){this[k]=fn;},use(){},join(){},leave(){},
            emit(k,d){
                if(k!=='listaOnlineIgraca')return;
                assert.equal(d.length,n-1-Number(i!==3));
                assert(!d.some(x=>x.playerId===id||x.playerId==='test3'));
                poruke++;bajtovi+=Buffer.byteLength(JSON.stringify(d));
            }};
        handler(s);
        const p=onlineIgraci[id]={id,playerId:id,bazaId:id,ime:'Igrač'+i,avatar:'atlas',sakrivenNaMrezi:i===3};
        if(i%5===0) sobe[id]={status:'u_igri',igraci:[p]};
        return s;
    });
    const t=performance.now();
    for(const s of soketi) s.traziOnlineIgrace();
    const ms=performance.now()-t;
    assert.equal(poruke,n);
    await Promise.all(soketi.flatMap(s=>[s.traziOsvezenjePrijatelja(),s.traziOsvezenjePrijatelja()]));
    assert.equal(prijatelji,n);assert.equal(upiti,n*2);
    const rang=s=>s['rang:lista']({igra:'kviz',grupa:'globalno',lista:'svaVremena'},r=>{
        assert.equal(r.playerId,s.id);
    });
    await Promise.all(soketi.map(rang));
    assert.equal(agregacije,n);assert.equal(vrh,4);
    for(const {id} of soketi) {delete onlineIgraci[id];delete sobe[id];}
    assert.equal(db.connection.readyState,0);
    console.log(JSON.stringify({veze:n,ms:+ms.toFixed(2),bajtovi,upiti,agregacije,vrh}));
}
(async()=>{for(const n of [25,50,100,200,500]) await proba(n);})()
    .catch(e=>{console.error(e);process.exitCode=1;});
