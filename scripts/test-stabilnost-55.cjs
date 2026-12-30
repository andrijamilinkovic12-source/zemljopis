require('./izolacija-55.cjs');
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const pre=process.argv.includes('--pre'), read=f=>fs.readFileSync((pre?'arhiva/server-55/':'')+f,'utf8');
const src=read('server.js'), report={};
const part=(a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert(start>=0&&end>start);return src.slice(start,end)};
async function main(){
 let period,now=5000, requests=[], timers=[];
 const socket={connected:true,id:'s',timeout(){return this},emit(...a){requests.push(a)}};
 const ctx={Game:{socket},PodesavanjaManager:{postavke:{playerId:'a'}},window:{location:{protocol:'test:'},addEventListener(){}},
   document:{hidden:false,addEventListener(){},querySelector:()=>true},
   setInterval(fn){period=fn;return 1},clearTimeout(){},performance:{now:()=>now}};
 // Online lista odvojeno traži igrače, a soba osvežava veze iste sesije.
 ctx.OnlineIgraciManager={ucitaj:()=>socket.emit('traziOnlineIgrace')};
 ctx.SinhronizacijaManager={generacijaProfila:1};
 const friends=vm.runInNewContext(read('www/sobaprijatelja.js')+';SobaPrijateljaManager',ctx);
 friends.init();period();assert.equal(requests.length,2);
 if(!pre){
   const osvezi=requests.find(([ime])=>ime==='traziOsvezenjePrijatelja');
   assert.ok(osvezi);
   friends.potvrdaVeza={veza:socket,socketId:socket.id,profil:'a'};
   osvezi.at(-1)(null,{uspeh:true});
 }
 friends.onlinePrimljeno=friends.vezePrimljene=9900;now=10000;period();
 now=15000;period();report.polls=requests.length;assert.equal(requests.length,pre?6:4);
 ctx.document.hidden=true;period();assert.equal(requests.length,report.polls);
 const chat=vm.runInNewContext(read('www/globalchat.js')+';GlobalChatManager',ctx);
 chat.mojPlayerId=()=> 'a';requests=[];let delivered=0;
 const hist=()=>chat.zahtev('traziIstorijuChata',{},()=>delivered++);
 for(let i=0;i<20;i++)hist();report.history=requests.length;
 assert.equal(requests.length,pre?20:1);
 requests.forEach(a=>a.at(-1)(null,{uspeh:true}));assert.equal(delivered,20);
 hist();chat.sesija++;socket.id='other';hist();requests.at(-2).at(-1)(null,{});assert.equal(delivered,20);
 requests.at(-1).at(-1)(null,{});assert.equal(delivered,21);
 if(pre)return;
 const game=vm.runInNewContext(read('www/game.js').split('Game.init();')[0]+';Game',ctx);
 game.socket=socket;game.odloziZaSesiju=(fn,ms)=>timers.push({fn,ms});
 let retries=0;for(let i=0;i<100;i++)game.ponoviPrijavu(()=>retries++);
 assert.equal(timers[0].ms,500);assert(timers.every(t=>t.ms>=500&&t.ms<=8000));
 socket.id='new';timers.forEach(t=>t.fn());assert.equal(retries,0);
 game.ponoviPrijavu(()=>retries++);timers.at(-1).fn();assert.equal(retries,1);
 // Lokalna zamena za bazu i sat. Nema mreznog osluskivanja.
 let attempts=0,cleaned=0,ready;
 const fake={MONGO_URI:'fake',console:{warn(){}},mongoose:{connection:{readyState:0},
   connect:async()=>{if(++attempts<8)throw Error();fake.mongoose.connection.readyState=1}},
   setTimeout(fn,ms){timers.push({fn,ms});return {unref(){}}},obrisiIstekleChatPrijave(){cleaned++},
   app:{get(k,f){ready=f}}};
 vm.runInNewContext(part("app.get('/readyz'","app.use(express.static")+part('async function poveziBazu','function testKvartala'),fake);
 const status=()=>{let value;ready({}, {set(k,v){assert.equal(v,'no-store');return this},status(n){value=n;return this},end(){}});return value};
 assert.equal(status(),503);timers=[];await fake.poveziBazu();
 for(const ms of [1000,2000,4000,8000,16000,30000,30000]){
  assert.equal(timers.length,1);const t=timers.shift();assert.equal(t.ms,ms);await t.fn();
 }
 assert.equal(timers.length,0);assert.equal(cleaned,1);assert.equal(status(),204);
 fake.mongoose.connection.readyState=0;assert.equal(status(),503);report.dbAttempts=attempts;
 let jobs=0,fail=true;
 Object.assign(fake,{performance,ishodi:{poslovi:()=>[1]},rezervniIshodi:new Map(),
  obradiIshod:async()=>{jobs++;if(fail)throw Error()},naplate:{oporavi:async()=>{}},
  dnevnikPuta:{poslovi:()=>[]},Igrac:{find:()=>({limit(){return this},lean:async()=>[]})}});
 vm.runInNewContext(part('async function obnoviRedPuta','async function upisiPutZaKviz')+';this.state=stanjeOporavka',fake);
 await fake.oporaviEkonomiju();assert.equal(jobs,0);
 fake.mongoose.connection.readyState=1;
 await Promise.all(Array.from({length:20},()=>fake.oporaviEkonomiju()));
 assert.equal(jobs,1);assert.equal(fake.state.preskoceno,19);assert.equal(fake.state.gresaka,1);
 fail=false;await fake.oporaviEkonomiju();assert.equal(jobs,2);report.skipped=fake.state.preskoceno;
}
main().then(()=>console.log(JSON.stringify(report))).catch(e=>{console.error(e.message);process.exitCode=1});
