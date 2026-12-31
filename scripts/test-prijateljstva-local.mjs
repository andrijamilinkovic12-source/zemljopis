import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Veze from '../prijateljstva.js';

dotenv.config = () => ({});
process.env.ZEMLJOPIS_TEST_MODE='true';
process.env.MONGO_URI='synthetic';
delete process.env.ZEMLJOPIS_TEST_DNEVNIK;
mongoose.connect = () => { throw Error('Bez mreže'); };
const api = (await import('../server.js')).default;
const I = mongoose.model('Igrac');
const {io, onlineIgraci} = api.duelTestApi;
const {sobe} = api.sobaTestApi;
const dan=86400000;
let sat=Date.now(), baza={}, kvar, niz=Promise.resolve();
function dodaj(id, prijatelji=[]) {
    return baza[id]={_id:id,playerId:id,nadimak:id,nadimakNormalizovan:id,prijatelji,zahteviPrijateljstva:[]};
}
function odgovara(p,f) {
    return Object.entries(f).every(([k,v])=>{
        if(k==='$or') return v.some(uslov=>odgovara(p,uslov));
        if(typeof v?.$exists === 'boolean') return Object.hasOwn(p,k) === v.$exists;
        if(k==='zahteviPrijateljstva') return p[k].some(z=>z.playerId===v.$elemMatch.playerId && z.poslatoAt>v.$elemMatch.poslatoAt.$gt);
        if(v?.$in) return v.$in.includes(p[k]) && p[k]!==v.$ne;
        if(k==='prijatelji') return p[k].includes(v);
        return p[k]==v;
    });
}
const upit = fn => ({
    session(){return this;}, select(){return this;}, sort(){return this;},
    lean(){return this;},
    then(resolve,reject){return Promise.resolve().then(()=>structuredClone(fn())).then(resolve,reject);},
    async *cursor(){yield* structuredClone(fn());}
});
I.findOne = f=>upit(()=>Object.values(baza).find(p=>odgovara(p,f)));
I.findById = id=>upit(()=>baza[id]);
I.find = f=>upit(()=>Object.values(baza).filter(p=>odgovara(p,f)));
I.countDocuments = f=>({session:async()=>Object.values(baza).filter(p=>odgovara(p,f)).length});
I.updateOne = async (f,u,{session})=>{
    assert.ok(session);
    if (kvar===f._id) throw Error('simulirana greška');
    if (!odgovara(baza[f._id],f)) return {matchedCount:0};
    Object.assign(baza[f._id],structuredClone(u.$set));
    return {matchedCount:1};
};
// Serijalizovan sintetički upis sa vraćanjem oba zapisa pri grešci.
mongoose.connection.transaction = fn=>{
    const posao=niz.then(async()=>{
        const kopija=structuredClone(baza);
        try { return await fn({}); } catch(e){ baza=kopija; throw e; }
    });
    niz=posao.catch(()=>{});
    return posao;
};
const odnosi=Veze.napravi({Igrac:I,transakcija:mongoose.connection.transaction,sat:()=>sat});
const promeni=(a,b,akcija='posalji',id)=>odnosi.promeni({playerId:a,bazaId:a},{playerId:b},akcija,id,()=>true);
for(const id of ['a','b','c']) dodaj(id);
const blokiraniOdnosi=Veze.napravi({Igrac:I,transakcija:mongoose.connection.transaction,sat:()=>sat,
    blokirani:async(a,b)=>[a,b].sort().join('')==='ab'});
for(const [a,b] of [['a','b'],['b','a']]){
    const r=await blokiraniOdnosi.promeni({playerId:a,bazaId:a},{playerId:b},'posalji',null,()=>true);
    assert.equal(r.kod,'PROFIL_NIJE_PRONADJEN');
}
assert.equal((await promeni('a','a')).kod,'SOPSTVENI_PROFIL');
const [prvi,drugi]=await Promise.all([promeni('a','b'),promeni('b','a')]);
assert.equal(drugi.kod,'PRIMLJEN');
assert.equal(drugi.zahtevId,prvi.zahtevId);
assert.equal((await promeni('a','b')).kod,'ZAHTEV_VEC_POSLAT');
sat+=2999;
assert.equal((await promeni('a','c')).kod,'PREBRZO');
sat++;
const c=await promeni('a','c');
assert.ok(c.uspeh);
assert.ok((await promeni('a','c','povuci',c.zahtevId)).uspeh);
kvar='b';
await assert.rejects(promeni('b','a','prihvati',prvi.zahtevId));
kvar=null;
assert.deepEqual(baza.a.prijatelji,[]);
assert.equal(baza.b.zahteviPrijateljstva.length,1);
const dva=await Promise.all(['odbij','prihvati'].map(t=>promeni('b','a',t,prvi.zahtevId)));
assert.deepEqual(dva.map(o=>o.uspeh),[true,false]);
sat+=dan-1;
for(const id of ['b','c']) assert.equal((await promeni('a',id)).kod,'PAUZA');
sat++;
const novi=await promeni('a','b');
assert.ok(novi.uspeh);
assert.equal((await promeni('b','a','prihvati',prvi.zahtevId)).uspeh,false);
sat+=30*dan;
assert.equal((await promeni('b','a','prihvati',novi.zahtevId)).uspeh,false);
assert.ok((await promeni('a','b')).uspeh);
const nizId=n=>Array.from({length:n},(_,i)=>'x'+i);
const zahtev=id=>({playerId:id,poslatoAt:new Date(sat)});
baza={}; dodaj('a',nizId(201));dodaj('b');
assert.equal((await promeni('a','b')).kod,'LIMIT_PRIJATELJA');
assert.equal(baza.a.prijatelji.length,201);
dodaj('a',['b']);
assert.equal((await promeni('b','a')).kod,'POTVRDI_VEZU');
const zahtevPotvrde=await promeni('b','a','potvrdi');
assert.ok(zahtevPotvrde.uspeh);
assert.deepEqual(baza.b.prijatelji,[]);
assert.ok((await promeni('a','b','odbij',zahtevPotvrde.zahtevId)).uspeh);
assert.deepEqual(baza.a.prijatelji,['b']);
sat+=1001;
const pauza=await promeni('b','a','potvrdi');
assert.equal(pauza.doAt-pauza.sada,dan-1001);
sat+=dan;
const povucen=await promeni('a','b','potvrdi');
assert.ok((await promeni('a','b','povuci',povucen.zahtevId)).uspeh);
assert.deepEqual(baza.a.prijatelji,['b']);
assert.deepEqual(baza.b.prijatelji,[]);
sat+=dan;
const ponovo=await promeni('a','b','potvrdi');
assert.ok(ponovo.uspeh);
assert.ok((await promeni('b','a','prihvati',ponovo.zahtevId)).uspeh);
assert.deepEqual(baza.b.prijatelji,['a']);
assert.equal((await promeni('b','a','potvrdi')).kod,'VEC_PRIJATELJI');
assert.equal((await promeni('b','a','prihvati',povucen.zahtevId)).kod,'ZAHTEV_NIJE_PRONADJEN');
assert.deepEqual(baza.b.prijatelji,['a']);
assert.equal((await promeni('b','a')).kod,'VEC_PRIJATELJI');
assert.deepEqual(baza.a.prijatelji,['b']);
dodaj('b');
dodaj('a',nizId(199));
baza.b.zahteviPrijateljstva=nizId(100).map(zahtev);
assert.equal((await promeni('a','b')).kod,'PUN');
baza.b.zahteviPrijateljstva.pop();
for(const id of nizId(50)) dodaj(id).zahteviPrijateljstva.push(zahtev('a'));
assert.equal((await promeni('a','b')).kod,'LIMIT_POSLATIH');
delete baza.x49;
const granica=await promeni('a','b');
assert.ok(granica.uspeh);
assert.equal(baza.b.zahteviPrijateljstva.length,100);
assert.ok((await promeni('b','a','prihvati',granica.zahtevId)).uspeh);
assert.equal(baza.a.prijatelji.length,200);
assert.deepEqual(baza.b.prijatelji,['a']);
assert.ok((await promeni('b','a','obrisi')).uspeh);
assert.equal(baza.a.prijatelji.length,199);

baza={};
const paketi=[];
io.to=id=>({emit:(ime,p)=>paketi.push({id,ime,p})});
function povezi(id,profil=id) {
    if (!baza[profil]) dodaj(profil);
    const s={id,data:{},connected:true,join(){},leave(){},on(k,f){this[k]=f;},emit:io.to(id).emit,use(){}};
    onlineIgraci[id]={id,playerId:profil,bazaId:profil,ime:profil};
    io.sockets.sockets.set(id,s);
    io.of('/').listeners('connection').at(-1)(s);
    return s;
}
const pozovi=async(s,k,p)=>{let o; await s[k](p,r=>o=r); await new Promise(r=>setImmediate(r)); return o;};
const zadnji=(s,k='sinhronizacijaPrijatelja')=>paketi.findLast(d=>d.id===s.id && d.ime===k)?.p;
const a=povezi('aa'), b=povezi('bb'), b2=povezi('bb2','bb');
let obavestenja=0;
const emit=io.emit;
io.emit=(k,...args)=>{if(k==='ponistiJavnuListu'){assert.equal(args.length,0);obavestenja++;}};
I.findOneAndUpdate=(f,u)=>upit(()=>Object.assign(baza[f._id],u.$set));
const sakrij=(s,sakrij)=>pozovi(s,'privatnost',{playerId:'bb',radnja:'vidljivost',sakrij});
assert.ok((await sakrij(b,true)).uspeh);
assert.ok(onlineIgraci[b.id].sakrivenNaMrezi && onlineIgraci[b2.id].sakrivenNaMrezi);
assert.equal(obavestenja,1);
assert.equal((await pozovi(a,'traziOnlineIgrace',{playerId:'aa',redni:1})).igraci.length,0);
const r=await pozovi(a,'posaljiOfflineZahtev','bb');
assert.ok(!('cilj' in r));
for(const z of [zadnji(a).poslati[0],zadnji(b2).zahtevi[0]]) {
    assert.deepEqual(Object.keys(z).sort(),['avatar','ime','oznaka','rok','zahtevId']);
}
assert.notEqual(zadnji(b2).zahtevi[0].oznaka,zadnji(b).zahtevi[0].oznaka);
assert.ok((await sakrij(b2,false)).uspeh);
assert.equal(obavestenja,2);
assert.ok(!onlineIgraci[b.id].sakrivenNaMrezi && !onlineIgraci[b2.id].sakrivenNaMrezi);
io.emit=emit;
assert.ok(r.uspeh,r.poruka);
assert.equal(zadnji(a).poslati[0].zahtevId,r.zahtevId);
assert.equal(zadnji(b2).zahtevi[0].zahtevId,r.zahtevId);
await pozovi(b,'odgovorNaZahtev',{oznaka:zadnji(b).zahtevi[0].oznaka,prihvaceno:true,zahtevId:r.zahtevId});
assert.ok(zadnji(b2).prijatelji[0].obostrano);
assert.equal(zadnji(a).poslati.length,0);
a.traziOnlineIgrace();
assert.equal(zadnji(a,'listaOnlineIgraca').length,1);
const upitListe = {playerId:a.id,redni:7};
assert.equal((await pozovi(a,'traziOnlineIgrace',{...upitListe,playerId:b.id})).uspeh,false);
const lista=await pozovi(a,'traziOnlineIgrace',upitListe);
assert.equal(lista.igraci.length,1);
assert.equal(lista.redni,7);
assert.equal(lista.igraci[0].avatar,'atlas');
assert.equal(lista.igraci[0].oznaka,zadnji(a).prijatelji[0].oznaka);
assert.deepEqual(Object.keys(lista.igraci[0]).sort(),['avatar','ime','oznaka']);
assert.deepEqual(Object.keys(zadnji(a).prijatelji[0]).sort(),
    ['avatar','ime','indeks','obostrano','online','oznaka','playerId','poeni','pojmovi','zauzet']);
for(const p of [b,b2]) onlineIgraci[p.id].sakrivenNaMrezi=true;
assert.equal((await pozovi(a,'traziOnlineIgrace',upitListe)).igraci.length,0);
assert.equal((await pozovi(a,'posaljiZahtevZaPrijateljstvo',{oznaka:lista.igraci[0].oznaka})).uspeh,false);
assert.ok(zadnji(a).prijatelji[0].obostrano);
for(const p of [b,b2]) onlineIgraci[p.id].sakrivenNaMrezi=false;
for(const t of ['poziv','cekanje','igra','kviz']) {
    const x=povezi(t+'x'), y=povezi(t+'y');
    baza[x.id].prijatelji=[y.id]; baza[y.id].prijatelji=[x.id];
    let soba;
    if(t==='kviz') {
        assert.ok((await pozovi(x,'kviz:pozovi',{playerId:y.id,zahtevId:'kviz-sl-1'})).id);
    } else {
        const o=await pozovi(x,'kreirajSobuIPozovi',{pozvani:[y.id],zahtevId:'zahtev-1'});
        soba=sobe[o.kodSobe];
        assert.ok(soba);
        if(t!=='poziv') {
            const v=zadnji(y,'pozivUSobu');
            assert.ok((await pozovi(y,'prihvatiPozivUSobu',{pozivId:v.pozivId,zahtevId:'prijem-1'})).uspeh);
            if (t==='igra') {
                api.ekonomijaTestApi.naplate.grupa=async(par,spremni,start)=>{assert.ok(spremni());start();return {uspeh:true};};
                await x.pokreniIgru(soba.id);
            }
        }
    }
    await x.traziOsvezenjePrijatelja();
    assert.equal(zadnji(x).prijatelji[0].zauzet,true);
    const javni=await pozovi(x,'traziOnlineIgrace',{playerId:x.id,redni:1});
    const prikaz=javni.igraci.find(p=>p.oznaka===zadnji(x).prijatelji[0].oznaka);
    assert.equal(prikaz.ime,y.id);
    assert.ok(!('status' in prikaz || 'zauzet' in prikaz));
    assert.ok((await pozovi(y,'obrisiPrijatelja',{playerIdPrijatelja:x.id})).uspeh);
    assert.equal(zadnji(x).prijatelji.length,0);
    if(t==='kviz') assert.ok(zadnji(x,'kviz:krajPoziva'));
    else if(t==='igra') {
        assert.equal(sobe[soba.id].status,'u_igri');
        api.sobaTestApi.ocistiTajmereSobe(soba);
    } else assert.equal(sobe[soba.id],undefined);
}
// 19/70. Isti profil na dva uređaja, promena spremnosti bez otkrivanja aktivnosti.
const {proveriStatuse,pregledPrisustva,vezaZaPoziv}=api.duelTestApi;
const spreman=(s,moze,prati=false)=>s.prijemPoziva({playerId:onlineIgraci[s.id].playerId,moze,prati});
const kvizLista=s=>new Promise(r=>s['kviz:prijatelji'](r));
const brojPromena=s=>paketi.filter(d=>d.id===s.id && d.ime==='promenaDostupnosti').length;
spreman(a,true,true);
spreman(b,false);spreman(b2,false);
b.prijemPoziva({playerId:'bb',moze:'true',prati:true});
b2.prijemPoziva({playerId:'aa',moze:true,prati:true});
assert.equal(vezaZaPoziv('bb'),undefined);
proveriStatuse();proveriStatuse();
assert.equal(brojPromena(a),1);
assert.equal(zadnji(a,'promenaDostupnosti'),undefined);
assert.equal((await kvizLista(a))[0].status,'zauzet');
await a.traziOsvezenjePrijatelja();
assert.ok(zadnji(a).prijatelji[0].zauzet);
spreman(b2,true);
proveriStatuse();
assert.equal(brojPromena(a),2);
assert.equal(vezaZaPoziv('bb').id,b2.id);
assert.equal((await kvizLista(a))[0].status,'online');
b2.connected=false;
assert.equal(pregledPrisustva()('bb').status,'zauzet');
b.connected=false;
assert.equal(pregledPrisustva()('bb').status,'offline');
b.connected=b2.connected=true;
const sada19=Date.now;
try {
    Date.now=()=>sada19()+46000;
    assert.equal(pregledPrisustva()('bb').status,'zauzet');
} finally { Date.now=sada19; }
const blokiran=povezi('blokiran');
baza.aa.prijatelji.push(blokiran.id);baza.blokiran.prijatelji=['aa'];
spreman(blokiran,false);
const grupa=await pozovi(a,'kreirajSobuIPozovi',{pozvani:['bb','blokiran'],ceoIzbor:true,zahtevId:'izbor-19'});
assert.equal(grupa.uspeh,false);
assert.match(grupa.poruka,/Niko nije pozvan/);
assert.equal(zadnji(b2,'pozivUSobu'),undefined);
const duel=await pozovi(a,'kviz:pozovi',{playerId:'bb',zahtevId:'izbor-19'});
assert.ok(duel.id);
assert.equal(zadnji(b2,'kviz:poziv').id,duel.id);
assert.equal(zadnji(b,'kviz:poziv'),undefined);
assert.equal(pregledPrisustva()('bb').status,'zauzet');
b2['kviz:odgovorPoziv']({id:duel.id,prihvati:false});
spreman(blokiran,true);
baza.blokiran.prijatelji.push('bb');baza.bb.prijatelji.push('blokiran');
const soba19=await pozovi(blokiran,'kreirajSobuIPozovi',{pozvani:['bb'],ceoIzbor:true,zahtevId:'soba-izbor-19'});
assert.ok(soba19.uspeh);
assert.equal(zadnji(b,'pozivUSobu'),undefined);
b2.odbijPozivUSobu(zadnji(b2,'pozivUSobu'));
const jedan=povezi('jedan'),drugiProfil=povezi('dva');
baza.jedan.prijatelji=['dva'];
await jedan.traziOsvezenjePrijatelja();
const nepotvrdjen=zadnji(jedan).prijatelji[0];
assert.deepEqual(Object.keys(nepotvrdjen).sort(),['avatar','ime','obostrano','oznaka']);
assert.equal(nepotvrdjen.obostrano,false);
spreman(jedan,true,true);
spreman(drugiProfil,false);
proveriStatuse();
assert.equal(brojPromena(jedan),0);
assert.deepEqual(await kvizLista(jedan),[]);
const potvrda=await pozovi(jedan,'potvrdiJednostranuVezu',{oznaka:nepotvrdjen.oznaka});
assert.ok(potvrda.uspeh);
assert.equal(zadnji(drugiProfil).zahtevi[0].zahtevId,potvrda.zahtevId);
const tri=povezi('tri'),cetiri=povezi('cetiri');
const javna=(await pozovi(tri,'traziOnlineIgrace',{playerId:'tri',redni:1})).igraci.find(p=>p.ime==='cetiri');
assert.ok(!(await pozovi(jedan,'posaljiZahtevZaPrijateljstvo',{oznaka:javna.oznaka})).uspeh);
const javniZahtev=await pozovi(tri,'posaljiZahtevZaPrijateljstvo',{oznaka:javna.oznaka});
assert.equal(javniZahtev.uspeh,true);
assert.equal(zadnji(tri).poslati[0].oznaka,javna.oznaka);
assert.equal(zadnji(cetiri).zahtevi[0].zahtevId,javniZahtev.zahtevId);
assert.ok((await pozovi(tri,'povuciZahtev',{oznaka:javna.oznaka,zahtevId:javniZahtev.zahtevId})).uspeh);
for(const sakrijCilj of [true,false]) for(const sakrijGost of [true,false]) {
    const cilj=new I({playerId:'cilj',sakrivenNaMrezi:sakrijCilj});
    const gost=new I({playerId:'gost',sakrivenNaMrezi:sakrijGost});
    api.ekonomijaTestApi.objediniProfile(cilj,gost);
    assert.equal(cilj.sakrivenNaMrezi,sakrijCilj||sakrijGost);
}
const ctx={document:{addEventListener(){},hidden:false,querySelector:q=>q.startsWith('#main-menu')?{}:null},
    Game:{},KvizManager:{}};
const klijent=vm.runInNewContext(readFileSync(new URL('../www/sobaprijatelja.js',import.meta.url),'utf8')+'\nSobaPrijateljaManager',ctx);
assert.equal(klijent.bezPrekida(),true);
ctx.Game.rundaUToku=true;
assert.equal(klijent.bezPrekida(),false);
ctx.Game.rundaUToku=false;
ctx.document.querySelector=()=>({});
assert.equal(klijent.bezPrekida(),false);
const redovi=[{ime:'A'},{ime:'B',online:true,zauzet:true},{ime:'Z',online:true},{ime:'C',online:true}];
assert.deepEqual(redovi.sort(klijent.poredak).map(p=>p.ime),['C','Z','B','A']);
assert.equal(mongoose.connection.readyState,0);
console.log('OK — prijateljstva, rokovi, ograničenja, pozivi, uređaji i redosled.');

