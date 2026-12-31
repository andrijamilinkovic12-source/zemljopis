'use strict';
// Isključivo lokalna proba, bez čitanja .env ili URL-a spoljne baze.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const {randomUUID, createHash, randomBytes} = require('node:crypto');
const {spawn, spawnSync} = require('node:child_process');
const {once} = require('node:events');
const {setTimeout:pauza} = require('node:timers/promises');
const {MongoClient, BSON} = require('mongoose').mongo;
const {plan, proveriIndekse, simuliraj} = require('./integritet-4.cjs');
const {sacuvaj, ucitaj} = require('./kopija-5.cjs');
const alati = {
    mongod: '5DBBE39532F8B6D7B97159B918C283AB0DDB86F09A2C836B10BAB2B01FFF7DA0',
    mongodump: '895211F71EBD14337C93E3BAA6FFE846A6D9CB48564B86C9AE0249B5A22FBFCA',
    mongorestore: '8F7AF70B5539E6932395375AFFF81482724A94BD532B919645CA0F2104054718'
};
const host = '127.0.0.1';
let korak = 'izolacija';
async function slobodanPort() {
    const s = net.createServer();
    s.listen(0,host);
    await once(s,'listening');
    const port = s.address().port;
    await new Promise(resolve=>s.close(resolve));
    return port;
}
async function napuni(db) {
    for(const [ime,lista] of Object.entries(plan)) {
        const c = await db.createCollection(ime);
        for(const {key,...opcije} of lista.slice(1)) await c.createIndex(key,opcije);
    }
    const profil = (playerId,drugi)=>({
        playerId, nadimak:'Proba'+playerId, nadimakNormalizovan:'proba'+playerId,
        profilKljuc:randomUUID(), prijatelji:[drugi], dukati:41, tokeni:2,
        cloudRevizija:8, cloudPotvrde:['potvrda'], cloudNapredak:{nivo:3},
        nagradjenePartije:['partija'], nagradjeneReklame:['oglas'], sezonskiCiklus:'k',
        bonusiMeceva:[{partijaId:'partija',mnozilac:2}], poslednjaPrijava:new Date()
    });
    await db.collection('igracs').insertMany([profil('A','B'),profil('B','A')]);
    await db.collection('ligastanjes').insertOne({kljuc:'glavna',aktivniCiklus:'k'});
    await db.collection('kvartalniciklus').insertOne({ciklus:'pre',topTri:[
        {playerId:'A',ime:'ProbaA',pojmovi:9,pozicija:1},{ime:'Obrisan igrač',pojmovi:2,pozicija:2}
    ]});
    await db.collection('zastitabrisanjas').insertOne({_id:'blokada',do:new Date(Date.now()+86400000)});
    await db.collection('chatprijavas').insertOne({porukaId:'test',prijaviteljPlayerId:'A',prijavljeniPlayerId:'B',tekst:'Proba'});
    await db.collection('chatodlukas').insertOne({porukaId:'test',playerId:'B',vreme:new Date()});
    // rezervacijatokenas je namerno prazna, potrebno je vratiti i njenu strukturu.
}
async function presek(db) {
    const indeksi = {}, podaci = {};
    const imena = (await db.listCollections({}, {nameOnly:true}).toArray()).map(c=>c.name).sort();
    assert.deepEqual(imena,Object.keys(plan).sort());
    let ukupno = 0;
    for (const ime of imena) {
        const c = db.collection(ime);
        indeksi[ime] = await c.listIndexes().toArray();
        const dokumenti = await c.find({}, {raw:true}).sort({_id:1}).toArray();
        for (const d of dokumenti) assert(Buffer.isBuffer(d));
        podaci[ime] = dokumenti;
        ukupno += dokumenti.length;
    }
    const i = proveriIndekse(indeksi);
    assert(i.ispravno === 24 && !i.dodatni);
    return {podaci, ukupno};
}
async function proba() {
    const cet = process.argv[2] === '--sinteticki-cet';
    const velika = cet || process.argv[2] === '--sinteticki-veliki';
    assert(process.platform === 'win32' && process.argv.length === 3 && (velika || process.argv[2] === '--sinteticki'));
    assert(!process.env.MONGO_URI && !process.env.TEST_SERVER_URL && !process.env.NODE_OPTIONS);
    const baza = fs.realpathSync(path.join(process.env.LOCALAPPDATA,'Zemljopis','Oporavak5'));
    assert(!baza.toLowerCase().startsWith(path.resolve(__dirname,'..').toLowerCase()));
    const bin = {};
    for (const [ime,hash] of Object.entries(alati)) {
        bin[ime] = path.join(baza,'bin',ime+'.exe');
        assert(createHash('sha256').update(fs.readFileSync(bin[ime])).digest('hex').toUpperCase() === hash);
    }
    const port = await slobodanPort();
    const id = randomUUID().replaceAll('-','');
    const izvor = 'test_izvor_'+id, cilj = 'test_cilj_'+id;
    const folder = path.join(baza,'test-'+id);
    fs.mkdirSync(folder);
    const podfolder = n=>{const p=path.join(folder,n);fs.mkdirSync(p);return p;};
    const disk = podfolder('baza'), arhive = podfolder('arhive'), kljucevi = podfolder('kljucevi');
    const options = {cwd:folder,windowsHide:true,env:{SystemRoot:process.env.SystemRoot,
        TEMP:folder,TMP:folder,USERPROFILE:folder,LOCALAPPDATA:folder}};
    korak = 'pokretanje lokalne instance';
    const proces = spawn(bin.mongod, ['--dbpath',disk,'--bind_ip',host,'--port',String(port),
        ...(velika ? ['--replSet','test6'] : []),
        ...(cet ? ['--setParameter','ttlMonitorEnabled=false'] : []),
        '--wiredTigerCacheSizeGB','0.25','--setParameter','diagnosticDataCollectionEnabled=false',
        '--logpath',path.join(folder,'lokalni.log')], {...options,stdio:'ignore'});
    const kraj = once(proces,'exit').catch(()=>[]);
    const adresa = 'mongodb://'+host+':'+port+'/?directConnection=true';
    const klijent = new MongoClient(adresa,{serverSelectionTimeoutMS:15000,retryWrites:false});
    async function vlasnik() {
        assert(proces.pid && proces.exitCode === null && proces.signalCode === null);
        const admin = klijent.db('admin');
        const info = await admin.command({serverStatus:1});
        const cfg = (await admin.command({getCmdLineOpts:1})).parsed;
        assert(info.pid === proces.pid && cfg.storage.dbPath === disk && cfg.net.port === port);
    }
    try {
        await klijent.connect();
        korak = 'vlasništvo instance';
        await vlasnik();
        if(velika) {
            korak = 'jednočlani testni skup';
            const admin=klijent.db('admin');
            await admin.command({replSetInitiate:{_id:'test6',members:[{_id:0,host:'localhost:'+port}]}});
            for(let i=0;i<100 && !(await admin.command({hello:1})).isWritablePrimary;i++) await pauza(100);
            assert((await admin.command({hello:1})).isWritablePrimary);
        }
        const a = klijent.db(izvor), b = klijent.db(cilj);
        assert.equal((await a.listCollections().toArray()).length,0);
        korak = 'sintetički podaci';
        await napuni(a);
        if(cet){
            korak='provera kopija privatnog četa';
            await vlasnik();
            return await require('./test-kopija-28.cjs')({klijent,a,arhive,kljucevi,vlasnik});
        }
        if(velika) {
            korak='velika kopija';
            await vlasnik();
            const {sacuvajVeliku,proveriVeliku}=require('./velika-kopija-6.cjs');
            const {otvori}=require('./kopija-5.cjs');
            const {procitaj}=require('./atlas-5.cjs');
            const k=randomBytes(32);
            const par={kopija:path.join(arhive,'test.zmbak')};
            const ploca='x'.repeat(1024*1024);
            for(let i=0;i<67;i++) await a.collection('chatodlukas').insertOne({i,ploca});
            const info=await klijent.withSession({snapshot:true},s=>sacuvajVeliku(a,s,par,k));
            const manifest=procitaj(otvori(fs.readFileSync(par.kopija),k));
            const folder=par.kopija+'.delovi', ciljna=klijent.db('izolovana_'+id);
            const fajl=path.join(folder,'0.zmbak'), original=fs.readFileSync(fajl);
            const kvar=Buffer.from(original);
            kvar[kvar.length-1]^=1;
            fs.writeFileSync(fajl,kvar);
            await assert.rejects(proveriVeliku(ciljna,manifest,folder));
            assert.equal((await ciljna.listCollections().toArray()).length,0);
            fs.writeFileSync(fajl,original);
            await vlasnik();
            const r=await proveriVeliku(ciljna,manifest,folder);
            assert.equal(r.dokumenata,74);
            assert.equal(r.delovi,info.delovi);
            assert(r.delovi>1);
            console.log('OK 67 MiB, oštećen deo odbijen pre vraćanja',r);
            return;
        }
        const pre = await presek(a);
        // Regresija starog formata na izmišljenim dokumentima, bez otvaranja stvarne kopije.
        const {procitaj, struktura}=require('./atlas-5.cjs');
        const redovi=Object.fromEntries(Object.entries(pre.podaci).map(([ime,docs])=>
            [ime,docs.map(d=>d.toString('base64'))]));
        const stari={format:'ZEM-SNAPSHOT-1',trenutak:'test',indeksi:(await struktura(a)).indeksi,redovi};
        assert.deepEqual(procitaj(require('node:zlib').gzipSync(JSON.stringify(stari))),stari);
        korak = 'izvoz';
        const args = ['--uri='+adresa,'--archive','--gzip','--quiet'];
        const opt = {...options,timeout:60000,maxBuffer:32*1024*1024};
        await vlasnik();
        const dump = spawnSync(bin.mongodump,[...args,'--db='+izvor],opt);
        assert(dump.status===0 && dump.stdout.length>0);
        korak = 'šifrovanje i DPAPI';
        const par = sacuvaj(dump.stdout,arhive,kljucevi);
        dump.stdout.fill(0);
        const ulaz = ucitaj(par);
        try {
            korak = 'vraćanje';
            await vlasnik();
            assert.equal((await b.listCollections().toArray()).length,0);
            const restore = spawnSync(bin.mongorestore,[...args,'--stopOnError','--nsInclude='+izvor+'.*',
                '--nsFrom='+izvor+'.*','--nsTo='+cilj+'.*'],{...opt,input:ulaz});
            assert(restore.status===0);
        } finally { ulaz.fill(0); }
        korak = 'poređenje BSON sadržaja i indeksa';
        const posle = await presek(b);
        assert.deepEqual(posle,pre);
        assert.deepEqual(await presek(a),pre);
        const citaj = ime=>posle.podaci[ime].map(d=>BSON.deserialize(d));
        const r = simuliraj(citaj('igracs'),citaj('kvartalniciklus'),'k',Date.now());
        assert(r.stanje.anonimizovani===1 && !r.stanje.greskeVeza && !r.stanje.saldo);
        assert.equal(await b.collection('igracs').countDocuments({playerId:'A',
            nagradjenePartije:{$ne:'partija'}}),0);
        assert.equal(await b.collection('igracs').countDocuments({playerId:'A',
            nagradjeneReklame:{$ne:'oglas'}}),0);
        assert.equal(await b.collection('zastitabrisanjas').countDocuments({do:{$gt:new Date()}}),1);
        console.log('OK: BSON',posle.ukupno,'dokumenata, 7 kolekcija, 24 indeksa, nagrade, veze, anonimizacija i zaštita.');
    } finally {
        await klijent.close();
        if (proces.exitCode === null && proces.signalCode === null) proces.kill();
        await kraj;
        // Samo upravo kreirani jednokratni test folder, bez praćenja tuđih putanja.
        assert(path.dirname(folder)===baza && /^test-[a-f0-9]{32}$/.test(path.basename(folder)) &&
            fs.realpathSync(folder)===folder && !fs.lstatSync(folder).isSymbolicLink());
        fs.rmSync(folder,{recursive:true,maxRetries:4,retryDelay:300});
        assert(!fs.existsSync(folder));
    }
}
proba().catch(e=>{console.error('Neuspešna proba:',korak,e.name,e.code||'',e.stack?.match(/proba-oporavka-5.cjs:\d+/)?.[0]);process.exitCode=1;});
