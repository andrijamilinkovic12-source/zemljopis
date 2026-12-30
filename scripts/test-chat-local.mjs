// In-memory adapters only. No network, database, configuration files or game launch.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import filter from '../www/chat-filter.js';

dotenv.config = () => ({});
Object.assign(process.env, { ZEMLJOPIS_TEST_MODE:'true', NODE_ENV:'test', MONGO_URI:'mongodb://127.0.0.1/synthetic',
    CHAT_MODERATOR_PLAYER_IDS:'mod', CHAT_TEST_UVEK_TRAZI_PRAVILA:'false', CHAT_BLOKIRANI_IZRAZI:'проба' });
mongoose.connect = () => { throw Error('No database'); };
const { duelTestApi: { server, io, onlineIgraci } } = (await import('../server.js')).default;
assert.equal(server.listening,false);
const users = {}, events = [], reports = [], log = [];
const I = mongoose.model('Igrac'), R = mongoose.model('ChatPrijava'), D = mongoose.model('ChatOdluka');
I.findById = async id => users[id];
I.findOne = async q => users[q.playerId];
I.findOneAndUpdate = async (q,u) => {
    const p = users[q._id];
    if (!Object.keys(q).every(k => (p[k] ?? null) === q[k])) return null;
    return Object.assign(p,u.$set);
};
R.create = async r => {
    if (reports.some(x => x.porukaId === r.porukaId && x.prijaviteljPlayerId === r.prijaviteljPlayerId))
        throw Object.assign(Error(),{code:11000});
    reports.push(r);
};
R.distinct = async (k,q) => [...new Set(reports.filter(r => r.prijavljeniPlayerId === q.prijavljeniPlayerId &&
    !r.resenoAt && r.prijavljenoAt >= q.prijavljenoAt.$gte).map(r => r[k]))];
R.exists = async q => reports.some(r => r.porukaId === q.porukaId && r.prijavljeniPlayerId === q.prijavljeniPlayerId);
R.updateMany = async (q,u) => reports.filter(r => r.porukaId === q.porukaId && !r.resenoAt).forEach(r => Object.assign(r,u.$set));
R.find = (q,fields) => {
    assert.ok(!fields.includes('prijaviteljPlayerId'));
    return { sort(){return this;},skip(){return this;},limit(){return this;},lean:async()=>reports.filter(r=>!r.resenoAt) };
};
D.create = async data => { log.push(data); return Object.assign(data,{save:async()=>{}}); };
D.updateMany = async (q,u) => {
    const redovi = log.filter(r => Object.keys(q).every(k => (r[k] ?? null) === q[k]));
    redovi.forEach(r => Object.assign(r,u.$set));
    return {matchedCount:redovi.length, modifiedCount:redovi.length};
};
io.to = ids => ({emit(event,data){
    for (const id of new Set([ids].flat())) events.push({id,event,data});
}});
const sockets = {};
for (const id of ['a','b','c','d','e','mod','pending']) {
    const sock = sockets[id] = Object.assign(new EventEmitter(),{id,data:{},use(){}});
    for (const init of io.of('/').listeners('connection')) init(sock);
    users[id] = { _id:id, playerId:id, nadimak:id, save:async()=>{} };
    onlineIgraci[id] = { id, playerId:id, bazaId:id };
    if (id !== 'pending') assert.ok((await call(id,'prihvatiChatPravila')).uspeh);
}
async function call(id,event,data={}) {
    let result;
    await sockets[id].listeners(event)[0](data,r=>result=r);
    return result;
}
const send = (id,tekst) => call(id,'posaljiGlobalnuPoruku',{tekst});
const msg = (await send('a','Proba')).poruka;
assert.equal(msg.tekst,'***');
const now = Date.now;
try {
    const t = now();
    Date.now = () => t + 2000;
    assert.equal((await send('a','ПРОБА')).kod,'CHAT_DUPLIKAT');
} finally { Date.now = now; }
assert.equal(events.filter(e=>e.event==='novaGlobalnaPoruka').length,6);
assert.ok(!events.some(e=>e.id==='pending'));
const report = id=>call(id,'prijaviChatPoruku',{porukaId:msg.id,razlog:'spam'});
assert.equal((await report('pending')).kod,'CHAT_PRAVILA_NISU_PRIHVACENA');
assert.equal((await report('a')).kod,'CHAT_SOPSTVENA_PORUKA');
await report('b');
assert.equal((await report('b')).kod,'CHAT_PRIJAVA_VEC_POSLATA');
await report('c');
assert.ok(!users.a.chatUmutkanDo);
assert.ok((await report('d')).automatskaMera);
const end = users.a.chatUmutkanDo;
await report('e');
assert.equal(users.a.chatUmutkanDo,end);
assert.ok(+end > Date.now()+86390000);
assert.equal((await send('a','Test')).kod,'CHAT_UMUTKAN');
assert.ok((await call('a','traziIstorijuChata')).uspeh);
const other = (await send('b','Dunav')).poruka;
assert.ok((await call('a','prijaviChatPoruku',{porukaId:other.id,razlog:'uvrede'})).uspeh);
assert.ok(!(await call('a','pregledModeracije')).uspeh);
const list = await call('mod','pregledModeracije');
assert.equal(list.redovi[0].tekst,'Proba');
assert.equal(list.redovi[0].razlog,'spam');
const act = (akcija,porukaId,razlog='Test')=>call('mod','moderirajChatIgraca',{playerId:'a',akcija,porukaId,razlog});
assert.ok(!(await act('ban',msg.id,'')).uspeh);
assert.ok((await act('ukini')).uspeh);
assert.ok((await act('ukloni',msg.id)).uspeh);
assert.ok(reports[0].resenoAt);
assert.ok(events.some(e=>e.event==='uklonjenaChatPoruka'));
assert.equal((await report('b')).kod,'CHAT_PORUKA_NIJE_PRONADJENA');
assert.ok((await act('mute24h')).status.umutan);
assert.ok((await act('ban')).status.banovan);
assert.equal((await call('a','traziIstorijuChata')).kod,'CHAT_BANOVAN');
events.length=0;
await send('c','Ниш');
assert.ok(!events.some(e=>e.id==='a'));
assert.ok((await act('ukini')).uspeh);
assert.ok(log.find(r => r.akcija === 'ban' && r.playerId === 'a')?.resenoAt instanceof Date);
assert.ok(onlineIgraci.a.citaChat);
assert.ok((await call('mod','moderirajChatIgraca',{playerId:'b',porukaId:other.id,akcija:'odbaci',razlog:'Test'})).uspeh);
assert.equal(reports.at(-1).odluka,'odbaci');
assert.ok(!users.b.chatBanovanAt);
assert.ok(!users.b.chatUmutkanDo);
assert.ok(log.every(l=>l.stanje==='primenjeno' && l.moderator==='mod'));
assert.equal(mongoose.connection.readyState,0);
assert.equal(filter.kljucPoruke('Љубовија Његош Џакарта Ђердап Чачак Ћуприја'),filter.kljucPoruke('Ljubovija Njegoš Džakarta Đerdap Čačak Ćuprija'));
for(const t of ['čučanj','ћирилица','Žetva','љубав','Ђак','Храст','џеп','мешано'])
    assert.equal(filter.maskirajNeprimerenTekst(filter.kljucPoruke(t),[t]).tekst,'***');
for(const t of ['example.org','пример.срб','https://example.org','www.example.org/a']) assert.ok(filter.sadrziLink(t));
for(const t of ['Sv. Nikola','Novi Sad','Čačak, Srbija','3.14']) assert.ok(!filter.sadrziLink(t));
const store = new Map(), els = {'chat-veza':{},'global-chat-screen':{classList:{contains:()=>true}}};
let timer, ack;
const ctx = { document:{addEventListener(){},getElementById:id=>els[id],querySelector:()=>null},
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
    PodesavanjaManager:{postavke:{playerId:'a'}}, Game:{socket:{connected:true,timeout(){return this;},emit(k,d,fn){ack=fn;}}},
    UIManager:{prikaziObavestenje(){}},clearTimeout(){},setTimeout(fn){timer=fn;} };
const ui = vm.runInNewContext(readFileSync(new URL('../www/globalchat.js',import.meta.url),'utf8')+';GlobalChatManager',ctx);
ui.utisajIgraca({playerId:'x',ime:'Test'});
ctx.PodesavanjaManager.postavke.playerId='b';
ui.ucitajUtisaneIgrace();
assert.ok(!ui.jeIgracUtisan('x'));
ctx.PodesavanjaManager.postavke.playerId='a';
ui.ucitajUtisaneIgrace();
assert.ok(ui.jeIgracUtisan('x'));
let restore;
ui.panel=()=>({});
ui.stavka=(_,tekst,fn)=>{ if(fn)restore=fn; };
ui.listaUtisanih();
restore();
ui.ucitajUtisaneIgrace();
assert.ok(!ui.jeIgracUtisan('x'));
const status={playerId:'a',pravilaPrihvacena:true,sada:Date.now(),umutan:true,umutanDo:new Date(Date.now()+100).toISOString()};
ui.primeniStatus(status);
timer();
ack(null,{uspeh:true,status:{...status,umutan:false}});
assert.ok(!ui.status.umutan);
ui.obnovi();
ack(true);
assert.ok(ui.obnovaNijeUspela);
ui.obnovi();
ui.ocistiSesiju();
ack(null,{uspeh:true,status});
assert.equal(ui.status,null);
console.log('OK — chat local');
