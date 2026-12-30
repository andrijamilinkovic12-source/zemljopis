const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const src=read('www/sobaprijatelja.js');
assert.equal(src,read('android/app/src/main/assets/public/sobaprijatelja.js'));
const O='traziOnlineIgrace',F='traziOsvezenjePrijatelja';
let now=0,screen='online',period,observe,redraws=0;
const dropdown={hidden:true}, sent=[];
const document=Object.assign(new EventTarget(),{hidden:false,
 getElementById:id=>id==='friends-dropdown'?dropdown:null,
 querySelector(s){
  if(s.includes('#online-igraci-screen.active'))return screen==='online';
  if(s.includes('#soba-prijatelja-screen.active'))return screen==='friends'||screen==='modal';
  if(s.includes('#player-select-overlay'))return screen==='invite'&&!dropdown.hidden?dropdown:null;
  return null;
 }});
const window=Object.assign(new EventTarget(),{Animacije:{neaktivna:false}});
const Game={socket:{connected:true,id:'a',emit:event=>sent.push(event)},serverSada:()=>now,profilPrijavljen:true};
Game.socket.timeout=()=>({emit(event,cb){sent.push(event); cb(null,{uspeh:true})}});
const ctx={window,document,Game,Event,SinhronizacijaManager:{generacijaProfila:1},PodesavanjaManager:{postavke:{playerId:'p'}},performance:{now:()=>now},
 OnlineIgraciManager:{osvezi(){redraws++},ucitaj(){sent.push(O)}},MutationObserver:class{constructor(fn){assert(!observe);observe=fn}observe(){}},
 setInterval(fn,ms){assert.equal(ms,5000);assert(!period);period=fn;return 1},clearInterval(){period=null}};
const m=vm.runInNewContext(src+';SobaPrijateljaManager',ctx);
const sync=(playerId='p')=>m.primiSinhronizaciju({playerId,prijatelji:[],zahtevi:[],poslati:[]});
const expect=(...events)=>assert.deepEqual(sent.splice(0),events);
const tick=(...events)=>{now+=5000;period();expect(...events)};
m.init();m.init();sync();
for(let i=1;i<=12;i++){
 if(i%3===0){tick(O,F);sync()}else tick(O);
}
assert.equal(redraws,5);
sync('other');assert.equal(redraws,5);
m.poslati=[{rok:now+1000}];tick(O,F);sync();
Game.socket.id='next';tick(O,F);sync();
screen='friends';tick(F);tick(F);
screen='modal';tick(F);
screen='invite';tick();tick();
dropdown.hidden=false;observe();expect(F);observe();expect();tick(F);
dropdown.hidden=true;observe();tick();
screen='online';Game.obnovaUToku=true;tick();Game.obnovaUToku=false;
Game.profilPrijavljen=false;tick();Game.profilPrijavljen=true;
Game.socket.connected=false;tick();m.prekidVeze();Game.socket.connected=true;tick(O,F);
now+=5000;m.onlinePrimljeno=now;sync();period();expect();
document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));assert.equal(period,null);
document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));
window.Animacije.neaktivna=true;window.dispatchEvent(new Event('zemljopis-animacije'));assert.equal(period,null);
window.Animacije.neaktivna=false;window.dispatchEvent(new Event('zemljopis-animacije'));tick(O);
screen='none';tick();m.zahtevi=[{rok:now}];tick(F);
const odgovori=[];
Game.socket.timeout=()=>({emit(event,p,cb){assert.equal(event,O);odgovori.push((id='p',greska=null)=>
 cb(greska,{uspeh:true,playerId:p.playerId,redni:p.redni,igraci:[{playerId:id}]}))}});
ctx.SobaPrijateljaManager=m;
vm.runInNewContext(read('www/nadimak.js'),ctx);
const online=vm.runInNewContext(read('www/onlineigraci.js')+';OnlineIgraciManager',ctx);
online.ucitaj(true);online.ucitaj(true);
odgovori[1]('novi');odgovori[0]('stari');
assert.equal(online.igraci[0].playerId,'novi');
online.ucitaj();Game.socket.id='drugi';odgovori[2]('stara-veza');
assert.equal(online.igraci[0].playerId,'novi');
online.ucitaj(true);ctx.PodesavanjaManager.postavke.playerId='novi-profil';odgovori[3]('stari-profil');
assert.equal(online.igraci.length,0);
online.ucitaj(true);odgovori[4]('greska',true);
assert.match(online.poruka,/nije učitana/);
assert.equal(m.preostalaPauza({sada:1234,doAt:1234+3600001}),'01:00:01');
assert.equal(m.preostalaPauza({sada:1234,doAt:1234+86400000}),'24:00:00');
assert.ok(!m.napraviAvatar('nepoznat-avatar').includes('nepoznat-avatar'));
const vazi=m.istaSesija();
ctx.SinhronizacijaManager.generacijaProfila++;
assert.equal(vazi(),false);
console.log('OK 6/70 - 12 online + 4 osvezavanja odnosa u 60 s, izbor, istek, sesije, pozadina i Android kopija.');
