import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const faza = process.argv[2];
if (!faza) {
    const dir = mkdtempSync(join(tmpdir(),'synthetic-match-'));
    for (const ime of ['pad','restart']) {
        const r = spawnSync(process.execPath,[fileURLToPath(import.meta.url),ime],{
            env:{...process.env,ZEMLJOPIS_TEST_DNEVNIK:dir},encoding:'utf8',timeout:20000
        });
        assert.equal(r.status,0,ime + ' ' + r.stderr.replace(/.*[\\/]/g,''));
        assert.equal(readdirSync(dir).length,ime==='pad'?2:0);
    }
    rmdirSync(dir);
    console.log('Dva procesa, potvrđeno vraćanje, rang-liste i statistike OK.');
} else {
    dotenv.config=()=>({});
    Object.assign(process.env,{KVARTALNI_TEST_CIKLUS:'2026-Q4',ZEMLJOPIS_TEST_MODE:'true',MONGO_URI:'mongodb://127.0.0.1/synthetic'});
    const api=(await import('../server.js')).default;
    const {naplate,ishodi,evidentirajKraj,obradiIshod}=api.ekonomijaTestApi;
    const {io,onlineIgraci,kvizSobe}=api.duelTestApi;
    const {sobe,povratak}=api.sobaTestApi;
    const I=mongoose.model('Igrac'),R=mongoose.model('RezervacijaTokena');
    assert.equal(mongoose.connection.readyState,0);
    const par=['a','b'].map(id=>({id,playerId:id,bazaId:id}));
    const rezervacije=new Map(), izvestaji=[], upisi=new Set(), liste=new Set();
    const rezultat=(id,kviz)=>({partijaId:id,rezervacija:id,status:'zavrsena',
        tipSobe:'javna',igraci:par,ucesniciMeca:par,pobednikPlayerIds:['a'],
        zavrseneSveRunde:!kviz,serverPoeni:{a:25,b:15},tacniPoRundama:{a:{1:1}},
        rezultati:{a:{ukupnoPoena:30},b:{ukupnoPoena:20}},
        indeksRunde:6,indeksPitanja:0,rundaZakljucena:true,
        runde:Array.from({length:7},()=>({pitanja:[{}]}))});
    mongoose.connection.transaction=async fn=>fn({});
    R.create=async ([p])=>rezervacije.set(p._id,p);
    R.updateOne=async ({_id},u)=>{assert.equal(u.$set.ishod.rezervacija,_id);return {matchedCount:1};};
    R.deleteOne=async ({_id})=>rezervacije.delete(_id);
    R.findOneAndDelete=async ({_id})=>{
        const p=rezervacije.get(_id);rezervacije.delete(_id);return p;
    };
    R.find=()=>({limit:()=>({lean:()=>[...rezervacije.values()]})});
    let povrati=0;
    I.findOneAndUpdate=async f=>({_id:f._id,playerId:f._id,tokeni:2});
    I.updateMany=async (f,u)=>{
        assert.equal(f['povratiTokena.id'].$ne,'nezavrsen');
        assert.equal(u[0].$set.povratMeca.$cond[1],'nezavrsen');
        povrati++;
    };
    I.findById=id=>({playerId:id,povratMeca:'nezavrsen',tokeni:3,
        select:()=>({lean:async()=>({topListaObradjeniMecevi:liste.has('multi'+id)?['multi']:[],
            kvizTopLista:{topListaObradjeniMecevi:liste.has('kviz'+id)?['kviz']:[]}})})});
    io.to=id=>({emit:(ime,p)=>izvestaji.push([id,ime,p])});
    I.bulkWrite=async ops=>{
        for (const {updateOne:o} of ops) {
            const polje=o.filter.onlineObradjeniMecevi?'onlineObradjeniMecevi':'onlineObradjenePobede';
            const id=o.filter[polje].$ne;
            assert.equal(o.update.$push[polje].$each[0],id);
            upisi.add(id+polje+o.filter.playerId);
        }
    };
    I.updateOne=async(f,u)=>{
        const naziv=Object.keys(f).find(k=>k.endsWith('topListaObradjeniMecevi'));
        const id=f[naziv].$ne;
        assert.equal(naziv.startsWith('kviz'),id==='kviz');
        assert.deepEqual(u[0].$set[naziv].$concatArrays[1],[id]);
        if (f._id==='b' && faza==='pad') throw Error('prekid');
        const pre=liste.size;
        liste.add(id+f._id);
        return {modifiedCount:liste.size-pre};
    };
    if (faza==='pad') {
        for (const id of ['multi','kviz']) evidentirajKraj(rezultat(id,id==='kviz'),id==='kviz'?'zavrseno':undefined);
        await new Promise(r=>setImmediate(r));
        assert.equal(ishodi.poslovi().length,2);
        assert.equal(upisi.size,6);
        assert.equal(liste.size,2);
    } else {
        for (const p of par) onlineIgraci[p.id]=p;
        for (const id of ['multi','kviz','nezavrsen'])
            rezervacije.set(id,{_id:id,igraci:['a','b'],datum:'dan'});
        for (const id of ['multi','kviz']) {
            for (const p of par) upisi.add(id+'onlineObradjeniMecevi'+p.playerId);
            upisi.add(id+'onlineObradjenePobedea');
            liste.add(id+'a');
        }
        await naplate.oporavi();
        await naplate.oporavi();
        assert.equal(povrati,1);
        assert.equal(izvestaji.filter(([,k])=>k==='povratMeca').length,2);
        assert.equal(rezervacije.size,2);
        const red=ishodi.poslovi();
        assert.equal(red.length,2);
        await Promise.all([...red,...red].map(obradiIshod));
        assert.equal(upisi.size,6);
        assert.equal(liste.size,4);
        assert.equal(rezervacije.size,0);
        assert.equal(ishodi.poslovi().length,0);
        const soba=sobe.ziva={partijaId:'ziva',status:'u_igri',igraci:par};
        await naplate.grupa(par,()=>true,()=>soba);
        assert.ok(soba.rezervacija);
        await naplate.oporavi();
        assert.equal(povrati,1);
        await naplate.potvrdi(soba.rezervacija);
        delete sobe.ziva;
        const veza=id=>{
            const s=Object.assign(new EventEmitter(),{id,data:{},leave(){},join(){},use(fn){this.filter=fn;}});
            for(const fn of io.of('/').listeners('connection')) fn(s);
            return s;
        };
        // Stvarna prijava na već potvrđeni profil. Bez povezivanja sa bazom.
        const profil={_id:'x',playerId:'x',googleUid:'synthetic',nadimak:'Test',
            lokalnaMigracijaZavrsena:true,prijatelji:[],zahteviPrijateljstva:[]};
        mongoose.model('LigaStanje').findOne=async()=>({aktivniCiklus:'2026-Q4'});
        I.updateMany=async()=>({});
        I.findOne=()=>({select:()=>({lean:async()=>null})});
        I.findById=()=>Object.assign(Promise.resolve(profil),{select:()=>({lean:async()=>null})});
        const prvi=veza('s1'),drugi=veza('s2'),treci=veza('s3');
        let dokaz,novi,stanje;
        prvi.on('dokazVeze',x=>dokaz=x);
        drugi.on('dokazVeze',x=>novi=x);
        drugi.on('stanjeMeca',x=>stanje=x);
        api.sobaTestApi.prijaviOnlineIgraca(prvi,profil);
        const probaj=async(s,d)=>{
            let o;
            await s.listeners('obnoviVezu')[0](d,p=>o=p);
            return o;
        };
        sobe.X={id:'X',partijaId:'X',status:'u_igri',rundaId:'X1',igraci:[{...onlineIgraci.s1},par[1]],
            odgovoriOveRunde:[],ucesniciMeca:[],pozvaniSocketIds:[]};
        prvi.emit('disconnect');
        assert.ok((await probaj(treci,'nije-dokaz')).istek);
        assert.ok((await probaj(drugi,dokaz)).uspeh);
        assert.equal(stanje.mod,'multi');
        assert.equal(sobe.X.igraci[0].id,'s2');
        assert.ok((await probaj(treci,dokaz)).istek);
        drugi.emit('odjaviProfil',()=>{});
        assert.ok((await probaj(treci,novi)).istek);
        assert.equal(povratak.prekidi.size,0);
        const ceka=veza('ceka');
        onlineIgraci.ceka={...par[0],id:'ceka'};
        ceka.connected=true;
        io.sockets.sockets.set(ceka.id,ceka);
        let idSobe;
        ceka.emit('traziJavnuSobu',{brojIgraca:2,zahtevId:'test-cekanje'},o=>idSobe=o.kodSobe);
        assert.ok(idSobe && sobe[idSobe]);
        ceka.emit('disconnect');
        assert.equal(sobe[idSobe],undefined);
        for (const kviz of [true,false]) {
            const grupa=kviz?kvizSobe:sobe;
            const s=veza('a');
            onlineIgraci.a=par[0];
            grupa.R={id:'R',status:'u_igri',igraci:par.map(p=>({...p})),odgovoriOveRunde:[],
                ucesniciMeca:[],rezultati:{},timeoutTragovi:[],pozvaniSocketIds:[]};
            let odbijen;
            s.filter(['traziJavnuSobu',{},o=>odbijen=o],()=>assert.fail());
            assert.equal(odbijen.uspeh,false);
            s.emit('disconnect');
            assert.equal(grupa.R.igraci.length,2);
            const nova=veza('nova');
            onlineIgraci.nova={...par[0],id:'nova'};
            povratak.vrati(nova);
            assert.equal(grupa.R.igraci[0].id,'nova');
            const r=grupa.R;
            nova.emit(kviz?'kviz:napusti':'napustiSobu');
            assert.equal(r.status,'zavrsena');
            assert.equal(povratak.prekidi.size,0);
            clearTimeout(r.timeoutBrisanje);
            delete grupa.R;
        }
    }
}
