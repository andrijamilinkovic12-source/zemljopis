'use strict';
require('./izolacija-55.cjs');
const assert = require('node:assert/strict');
const {duelTestApi:{io,onlineIgraci:online,server},sobaTestApi:{sobe}} = require('../server');
assert.equal(server.listening,false);
let stari;
const socket={id:'veza',connected:true,data:{},on(k,f){this[k]=f},emit(k,d){if(k==='listaOnlineIgraca')stari=d},use(){},join(){},leave(){}};
io.of('/').listeners('connection').at(-1)(socket);
online.veza={id:socket.id,playerId:'ja'};
online.druga={id:'druga',playerId:'ja'};
online.sakriven={id:'sakriven',playerId:'sakriven',sakrivenNaMrezi:true};
let redni=0;
function citaj(verzija,playerId='ja'){
    let rezultat;
    socket.traziOnlineIgrace({redni:++redni,playerId,verzija},r=>rezultat=r);
    assert.equal(rezultat.uspeh,playerId==='ja');
    if(rezultat.uspeh)assert.equal(rezultat.redni,redni);
    return rezultat;
}
const velicina=p=>Buffer.byteLength(JSON.stringify(p));
let prethodni=0;
for(const n of [0,1,20,50,100,200,500,1000,5000]){
    for(let i=prethodni;i<n;i++) online[i]={id:String(i),playerId:'p'+i,ime:'Profil '+i,avatar:'atlas'};
    prethodni=n;
    const pun=citaj();
    assert.equal(pun.igraci.length,n);
    assert.ok(!('playerId' in pun));
    assert.equal(new Set(pun.igraci.map(p=>p.oznaka)).size,n);
    for (const p of pun.igraci) assert.deepEqual(Object.keys(p).sort(),['avatar','ime','oznaka']);
    socket.traziOnlineIgrace();
    assert.deepEqual(stari,pun.igraci);
    online.sakriven.ime='Test'+n;
    const kratak=citaj(pun.verzija);
    assert.ok(kratak.nepromenjeno && !('igraci' in kratak));
    assert.ok(velicina(kratak)<180);
    console.log(n,velicina(pun),velicina(kratak));
}
let r=citaj();
for(const promena of [{ime:'Izmena'},{avatar:'luna'},{sakrivenNaMrezi:true}]){
    Object.assign(online[1],promena);
    r=citaj(r.verzija);
    assert.ok(r.igraci);
}
assert.equal(r.igraci.length,4999);
sobe.proba={status:'cekanje',igraci:[online[2]]};
r=citaj(r.verzija);
assert.ok(r.nepromenjeno && !('igraci' in r));
assert.equal(citaj(r.verzija,'drugi').uspeh,false);
assert.equal(citaj().igraci.length,4999);
console.log('OK 16/70 server');
