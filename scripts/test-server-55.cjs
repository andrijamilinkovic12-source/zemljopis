require('./izolacija-55.cjs');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const db=require('mongoose'), root=path.resolve(__dirname,'..');
const pre=process.argv.includes('--pre'), read=f=>fs.readFileSync(path.join(root,pre?'arhiva/server-55':'',f),'utf8');
const mod={exports:{}}, load=require('node:module').createRequire(path.join(root,'server.js'));
const refs=new Function('require','module','__dirname',read('server.js')+
'\nreturn {posaljiCitaocima,oporaviEkonomiju,osveziPrijateljeZaSocket,obavesti:typeof najaviPromenuProfila==="function"?najaviPromenuProfila:null};')(load,mod,root);
const {io,onlineIgraci:online}=mod.exports.duelTestApi,{sobe}=mod.exports.sobaTestApi;
const I=db.model('Igrac'), log=console.log; console.log=()=>{};
const tick=()=>new Promise(r=>setImmediate(r));
let packet, reads=0, rooms=0, sent=0, recipients=[], list, friendPackets=0, broadcasts=0;
io.to=id=>({emit(event,data){
 if(event==='sinhronizacijaPrijatelja'){friendPackets++;packet=data}
 if(event==='chat'){sent++;recipients.push(...[id].flat())}
}});
io.emit=event=>{if(event==='osveziPrikazeProfila')broadcasts++};
const s={id:'u0',connected:true,data:{},on(k,f){this[k]=f},emit(k,d){if(k==='listaOnlineIgraca')list=d},use(){},join(){},leave(){}};
io.of('/').listeners('connection').at(-1)(s);
const report={};
async function run(){
 for(const n of [50,200,500]){
 for(let i=0;i<n;i++){
 const id='u'+i, p={id,ime:id,playerId:id,bazaId:id,citaChat:i%2===0,sakrivenNaMrezi:i===3};
 Object.defineProperty(online,id,{enumerable:true,configurable:true,get(){reads++;return p}});
 if(i%5===0){
 const room={status:'u_igri',igraci:[p]};
 Object.defineProperty(sobe,id,{enumerable:true,configurable:true,get(){rooms++;return room}});
 }
 }
 let times=[];
 for(let j=0;j<6;j++){
 reads=rooms=0;const start=performance.now();s.traziOnlineIgrace();times.push(performance.now()-start);
 assert.equal(list.length,n-2);
 for(const p of list){
 assert(!['u0','u3'].includes(p.ime));
 if(pre) assert.equal(p.zauzet,Number(p.playerId.slice(1))%5===0);
 else assert.deepEqual(Object.keys(p).sort(),['avatar','ime','oznaka']);
 }
 }
 report[n]={reads,rooms,ms:+times.slice(1).sort((a,b)=>a-b)[2].toFixed(3)};
 if(!pre)assert(reads<=3*n&&rooms<=n);
 }
 refs.posaljiCitaocima('chat',{});
 assert.deepEqual(recipients,Array.from({length:250},(_,i)=>'u'+i*2));
 report.chat={sent,received:recipients.length};
 let queries=0,active=0,peak=0,aggs=0;
 const query=value=>({select(){return this},async lean(){queries++;peak=Math.max(peak,++active);await tick();active--;return value}});
 I.findOne=()=>query({playerId:'u0',prijatelji:['u1']});
 I.find=()=>query([{playerId:'u1',prijatelji:['u0']}]);
 await Promise.all(Array.from({length:20},()=>s.traziOsvezenjePrijatelja()));
 report.friends={queries,peak,friendPackets};assert(friendPackets>0);
 I.aggregate=()=>({collation(){return this},async allowDiskUse(){aggs++;await tick();return [{redovi:[],ja:[],zbir:[]}]}});
 const demand={igra:'kviz',grupa:'globalno',lista:'svaVremena'};
 let acks=0;const rank=()=>s['rang:lista'](demand,r=>{assert.equal(r.playerId,'u0');acks++});
 await Promise.all(Array.from({length:20},rank));assert.equal(acks,20);
 report.rank={aggs,acks};await rank();assert.equal(aggs,report.rank.aggs+1);
 if(!pre){assert.equal(peak,1);assert(queries<=4);assert.equal(sent,1);assert.equal(report.rank.aggs,1);
 for(let i=0;i<20;i++)refs.obavesti();await tick();assert.equal(broadcasts,1);
 assert.equal(queries,2);
 // Promena odnosa dok prvi upit ceka mora ponovo procitati novi sastav.
 let ids=['u1'];I.findOne=()=>query({playerId:'u0',prijatelji:ids});
 const start=friendPackets, first=s.traziOsvezenjePrijatelja();
 ids=['u2'];I.find=()=>query([{playerId:'u2',prijatelji:['u0']}]);
 await Promise.all([first,refs.osveziPrijateljeZaSocket('u0')]);
 assert.equal(friendPackets,start+1);assert.deepEqual(packet.prijatelji.map(p=>p.playerId),['u2']);
 const original=I.findOne;I.findOne=()=>{throw Error('synthetic')};
 await s.traziOsvezenjePrijatelja();I.findOne=original;
 await s.traziOsvezenjePrijatelja();assert.equal(friendPackets,start+2);
 // Nijedan primalac ne znaci da nema slanja.
 for(const p of Object.values(online))p.citaChat=false;
 refs.posaljiCitaocima('chat',{});assert.equal(sent,1);
 // Zamena sesije tokom citanja mora odbaciti stari odgovor.
 const before=friendPackets, old=online.u0, pending=refs.osveziPrijateljeZaSocket('u0');
 Object.defineProperty(online,'u0',{configurable:true,enumerable:true,value:{...old}});
 await pending;assert.equal(friendPackets,before);
 }
 assert.equal(db.connection.readyState,0);
 log(JSON.stringify(report));
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
