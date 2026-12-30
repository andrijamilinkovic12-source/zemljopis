// Sintetički model bez veze sa MongoDB-om ili mrežom.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import sift from 'sift';
import gost from '../gost.js';
import imena from '../www/nadimak.js';

const nasumicno = () => randomBytes(32).toString('hex');
const pristup = () => 'g2_' + nasumicno();
const hash = k => createHash('sha256').update(k).digest('hex');
const redovi = [];
function dodaj(x) {
    const r = { _id: redovi.length+1, playerId: String(redovi.length+1), dukati:500, tokeni:5,
        avatar:'atlas', async save(){}, ...x };
    redovi.push(r);
    return r;
}
const Igrac = {
    init: async()=>{},
    findOne: async q => redovi.find(sift(q)),
    findById: async id => redovi.find(p=>p._id===id),
    exists: async q => redovi.some(sift(q)),
    find(q) { return { limit: n=>redovi.filter(sift(q)).slice(0,n), lean: () => ({cursor: () => redovi.filter(sift(q))}) }; },
    async create(x) {
        for (const k of ['dokazGosta','uredjajGosta','rezervacijaImena']) {
            if (redovi.some(sift({[k]:x[k]}))) throw Object.assign(new Error(), {code:11000,keyPattern:{[k]:1}});
        }
        return dodaj({...x,dokazGosta:[x.dokazGosta]});
    },
    async findOneAndUpdate(q,u) {
        const r = redovi.find(sift(q));
        if (!r) return null;
        for (const [k,v] of Object.entries(u.$set)) {
            if (k==='dokazGosta.$') r.dokazGosta[r.dokazGosta.indexOf(q.dokazGosta)] = v;
            else r[k]=v;
        }
        for (const k of Object.keys(u.$unset||{})) delete r[k];
        return r;
    }
};
function veza(usloviIgre,provera={}) {
    const socket = Object.assign(new EventEmitter(),{id:'test'});
    const onlineIgraci = {};
    gost.povezi({socket,Igrac,onlineIgraci,usloviIgre,...provera,
        dozvoljenaPrijava:p=>!socket.odjavljen && (!onlineIgraci.test || onlineIgraci.test.bazaId===p._id),
        prijaviOnlineIgraca:(_,p)=>onlineIgraci.test={bazaId:p._id,playerId:p.playerId},
        podaciProfilaZaKlijenta:({nadimak,playerId,avatar})=>({nadimak,playerId,avatar}),
        osigurajIdentitetIgraca:()=>{},avatari:new Set(['atlas','luna']),izrazi:['testfilter']});
    return (ime,p)=>new Promise(resolve=>socket.emit(ime,p,resolve));
}
const prijava=p=>veza()('prijavaProfila',p);
const upis=p=>veza()('registrujProfil',p);
const novi=nadimak=>({nadimak,avatar:'atlas',profilKljuc:pristup(),uredjaj:nasumicno()});
const uklonjen=pristup();
for (const lokalniId of ['G','drugi',undefined]) {
    const v=veza(undefined,{blokiran:async(t,k)=>t==='gost' && k===hash(uklonjen),
        obrisanProfil:async(t,k,id)=>t==='gost' && k===hash(uklonjen) && id==='G'});
    const odgovor=await v('prijavaProfila',{profilKljuc:uklonjen,lokalniId});
    assert.equal(odgovor.kod,'OBRISAN');
    assert.equal(odgovor.obrisanId,lokalniId==='G'?'G':undefined);
}
for (const n of ['A','a'.repeat(21),'123','_-','A!','Gost','ГОСТ','Igrač','Играч','ADMIN','Админ',
    'Administrator','Администратор','Moderator','Модератор','Sistem','Систем','Zemljopis','Земљопис',
    'Atlas Bot','АТЛАС  БОТ','Testfilter','Тестфилтер']) {
    assert.equal((await upis(novi(n))).kod,'NEISPRAVAN_NADIMAK');
}
assert.equal(imena.kljuc('  ЉУБИЧАСТИ   ЏИН  '),'ljubičasti džin');
assert.equal(imena.greska('a'.repeat(20)),'');
assert.equal(imena.greska('A_ -9'),'');
const p=novi('Č1');
const [a,b]=await Promise.all([upis(p),upis(p)]);
assert.ok(a.uspeh && b.uspeh);
assert.equal(a.profil.playerId,b.profil.playerId);
assert.equal(redovi.length,1);
const r=redovi[0];
assert.equal(r.usloviVerzija,undefined);
assert.equal(r.usloviPrihvaceniAt,undefined);
assert.ok(!JSON.stringify(r).includes(p.profilKljuc));
Object.assign(r,{dukati:712,tokeni:1,cloudNapredak:{test:true}});
const opet=await upis({...p,nadimak:'Novi',avatar:'luna'});
assert.deepEqual(opet.profil,a.profil);
assert.deepEqual([r.dukati,r.tokeni,r.cloudNapredak.test],[712,1,true]);
assert.equal((await upis({...novi('Drugi'),uredjaj:p.uredjaj})).kod,'GOST_POSTOJI');
assert.ok(!(await prijava({profilKljuc:p.uredjaj})).uspeh);
assert.ok(!(await prijava({profilKljuc:r.dokazGosta[0]})).uspeh);
assert.equal((await upis(novi('ч1'))).kod,'NADIMAK_ZAUZET');
assert.ok((await upis(novi('C1'))).uspeh);
const v=veza();
assert.equal((await v('izmeniNadimak',{izmenaPlayerId:r.playerId,nadimak:'Test'})).kod,'POGRESAN_PROFIL');
assert.ok((await v('prijavaProfila',p)).uspeh);
assert.ok((await v('izmeniNadimak',{izmenaPlayerId:r.playerId,nadimak:'Test',avatar:'luna'})).uspeh);
assert.equal(r.avatar,'atlas');
assert.equal((await v('izmeniNadimak',{izmenaPlayerId:r.playerId,nadimak:'Drugi'})).kod,'U_TOKU');
{
    const lista=[{playerId:'a',nadimak:'Čar'},{playerId:'b',nadimak:'Чар'},{playerId:'c',nadimak:'Car'}];
    const model={find:()=>({lean:()=>({cursor:()=>lista})})};
    assert.equal((await gost.pronadjiIme(model,'Чар'))[0].playerId,'b');
    assert.equal((await gost.pronadjiIme(model,'car'))[0].playerId,'c');
    assert.equal((await gost.pronadjiIme(model,'Čаr')).length,2); // srednje slovo ćirilično
    const socket=Object.assign(new EventEmitter(),{id:'a'});
    const prvi={playerId:r.playerId,bazaId:r._id};
    const onlineIgraci={a:prvi,b:{...prvi}};
    let prijave=0, osvezeno=0;
    gost.povezi({socket,Igrac,onlineIgraci,izrazi:[],prijaviOnlineIgraca:()=>prijave++,osveziProfil:()=>osvezeno++});
    const odgovor=await new Promise(cb=>socket.emit('izmeniNadimak',{izmenaPlayerId:r.playerId,nadimak:'Promena'},cb));
    assert.ok(odgovor.uspeh);
    assert.equal(prijave,0);
    assert.equal(osvezeno,1);
    assert.equal(onlineIgraci.a,prvi);
    assert.equal(onlineIgraci.b.ime,'Promena');
    assert.deepEqual([r.dukati,r.tokeni,r.avatar],[712,1,'atlas']);
}
r.googleUid='synthetic';
delete r.uredjajGosta;
assert.equal((await prijava(p)).kod,'GOOGLE_PRIJAVA_OBAVEZNA');
assert.ok((await upis({...novi('Drugi'),uredjaj:p.uredjaj})).uspeh);

const bez=dodaj({nadimak:'Stari'});
dodaj({nadimak:'СТАРИ'});
assert.equal((await upis(novi('стари'))).kod,'NADIMAK_ZAUZET');
assert.equal(bez.dokazGosta,undefined);
const k='android_'+nasumicno().slice(0,16), drugi=nasumicno(), zamena=pristup();
const stari=dodaj({nadimak:'Gost',profilKljuc:k,povezaniProfilKljucevi:[drugi],dukati:851,tokeni:2});
assert.equal((await upis({...novi('Treći'),uredjaj:hash(k)})).kod,'GOST_POSTOJI');
assert.ok(!(await prijava({profilKljuc:k})).uspeh);
assert.ok(!(await prijava({profilKljuc:k,zamena,uredjaj:nasumicno()})).uspeh);
const prenet=await prijava({profilKljuc:k,zamena,uredjaj:hash(k)});
assert.equal(prenet.profil.playerId,stari.playerId);
assert.deepEqual([stari.nadimak,stari.dukati,stari.tokeni],['Gost',851,2]);
assert.ok(!(await prijava({profilKljuc:k,zamena:pristup(),uredjaj:hash(k)})).uspeh);
assert.ok((await prijava({profilKljuc:zamena})).uspeh);
const jos=pristup();
assert.ok((await prijava({profilKljuc:drugi,zamena:jos,uredjaj:nasumicno()})).uspeh);
assert.equal((await prijava({profilKljuc:jos})).profil.playerId,stari.playerId);
assert.ok((await prijava({profilKljuc:zamena})).uspeh);
{
    const {pravila}=await import('../uslovi.js').then(m=>m.default);
    const zahtev=veza(pravila({status:'objavljeno',verzija:'test-1',primena:new Date(0).toISOString()}));
    const profil=novi('ProbniGost');
    const n=redovi.length;
    assert.equal((await zahtev('registrujProfil',profil)).kod,'USLOVI');
    assert.equal((await zahtev('registrujProfil',{...profil,uslovi:{prihvatam:false,verzija:'test-1'}})).kod,'USLOVI');
    assert.equal(redovi.length,n);
    assert.ok((await zahtev('registrujProfil',{...profil,uslovi:{prihvatam:true,verzija:'test-1'}})).uspeh);
    assert.equal(redovi[n].usloviVerzija,'test-1');
    assert.ok(redovi[n].usloviPrihvaceniAt instanceof Date);
    assert.equal(redovi[n].dukati,500);
}
console.log('OK registracija, kolizije, filter, pristup, ponavljanje, uređaj, migracija i saldo');
