// Samo za namensku lokalnu instancu. Uvoz modula ne otvara vezu.
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync, readdirSync, rmdirSync, realpathSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pauza } from 'node:timers/promises';

export function uslov(ok, kod) {
    if (!ok) throw new Error(kod);
}
export function dozvola(e, args) {
    uslov(args.length === 1 && args[0] === '--izolovano' &&
        e.ZEMLJOPIS_NAMENSKI_RS === 'zemljopis_local_test' &&
        e.NODE_ENV === 'test' && e.ZEMLJOPIS_LOKALNA_INTEGRACIJA === 'true' &&
        !e.MONGO_URI && !e.TEST_SERVER_URL && !e.ZEMLJOPIS_TEST_MODE &&
        !e.NODE_OPTIONS && !e.NODE_PATH && !e.ZEMLJOPIS_INTEGRACIJA, 'IZOLACIJA');
}
export function gost(nadimak, avatar = 'atlas') {
    const oznaka = () => randomBytes(32).toString('hex');
    return {nadimak, avatar, profilKljuc: 'g2_'+oznaka(), uredjaj: oznaka()};
}
export async function prijavi(ack, s, profil, id) {
    const r = await ack(s, 'prijavaProfila', {profilKljuc:profil.profilKljuc});
    uslov(r.uspeh && r.profil.playerId === id, 'POVRATAK_PROFILA');
    return r;
}
export async function promeni(ack, s, id, nadimak, avatar) {
    const r = await ack(s, 'izmeniNadimak', {izmenaPlayerId:id, nadimak, avatar});
    uslov(r.uspeh && r.profil.playerId === id, 'PROMENA_IMENA');
    return r;
}
export function proveriRS(h) {
    const lokalno = /^(127\.0\.0\.1|localhost):27017$/;
    uslov(h?.setName === 'zemljopis_local_test' && h.isWritablePrimary === true &&
        h.hosts?.length === 1 && lokalno.test(h.hosts[0]) && h.me === h.hosts[0] &&
        h.primary === h.me && !h.passives?.length && !h.arbiters?.length &&
        h.logicalSessionTimeoutMinutes > 0 && h.maxWireVersion >= 8, 'TOPOLOGIJA');
}
export function proveriCilj(conn, id) {
    uslov(/^[0-9a-f]{32}$/.test(id) && conn.readyState === 1 && conn.host === '127.0.0.1' &&
        conn.port === 27017 && conn.name === 'zemljopis_test_'+id && conn.db.databaseName === conn.name,
        'CILJ');
}
export function proveriBaze(imena, ime, postoji) {
    uslov(imena.every(n=>['admin','config','local'].includes(n) || (postoji && n===ime)) &&
        imena.includes(ime) === postoji, 'BAZE');
}
export async function klijent() {
    const izvor = readFileSync(new URL('../node_modules/socket.io/client-dist/socket.io.esm.min.js', import.meta.url));
    return import('data:text/javascript;base64,'+izvor.toString('base64'));
}
export async function cekaj(provera, rok=7000) {
    const kraj = Date.now()+rok;
    do {
        if (await provera()) return;
        await pauza(100);
    } while (Date.now()<kraj);
    throw Error('ISTEK_PROVERE');
}
export async function zaustavi(p) {
    if (!p || p.exitCode != null || p.signalCode != null || !p.pid) return;
    await new Promise((resolve,reject)=>{
        const t=setTimeout(()=>reject(Error('SERVER_NIJE_ZATVOREN')),8000);
        p.once('exit',()=>{ clearTimeout(t); resolve(); });
        p.kill();
    });
}

export async function proveriVlasnistvo(conn,id,marker,postoji) {
    proveriCilj(conn,id);
    const admin=conn.db.admin();
    proveriRS(await admin.command({hello:1}));
    const baze=await admin.listDatabases({nameOnly:true,authorizedDatabases:false});
    proveriBaze(baze.databases.map(b=>b.name),conn.name,postoji);
    if (postoji) uslov(await conn.db.collection('provera_vlasnika').countDocuments({_id:marker}) === 1,'VLASNIK');
}

export async function ocistiBazu(conn,id,marker) {
    await proveriVlasnistvo(conn,id,marker,true);
    uslov(await conn.db.dropDatabase(),'CISCENJE');
    await proveriVlasnistvo(conn,id,marker,false);
}

export async function probaTransakcije(conn,c,marker) {
    await conn.transaction(async session=>{
        const r=await c.updateOne({_id:marker},{$set:{potvrda:true}},{session});
        uslov(r.matchedCount===1,'TRANSAKCIJA');
    },{readConcern:{level:'snapshot'},writeConcern:{w:'majority'}});
    uslov((await c.findOne({_id:marker}))?.potvrda===true,'TRAJNOST');
}

export function okruzenje(izolacija, db, povezi) {
    dozvola(process.env,process.argv.slice(2));
    uslov(process.connected && process.channel,'POTREBAN_POKRETAC');
    const id=izolacija.env.ZEMLJOPIS_INTEGRACIJA, marker=randomUUID();
    const conn=db.connection;
    const dir=join(realpathSync(tmpdir()),'zemljopis-test-'+id);
    const socketi=new Set();
    let aktivan, vlasnik=false, direktorijum=false, spremno=false, prekid=false;
    const proveri=postoji=>proveriVlasnistvo(conn,id,marker,postoji);
    function prekini() {
        prekid=true;
        process.exitCode=1;
        for(const s of socketi) s.disconnect();
        const p=aktivan?.proces ?? aktivan;
        if (p && p.exitCode===null && p.signalCode===null) p.kill();
    }
    process.once('message',prekini);
    process.once('disconnect',prekini);
    process.channel.unref();
    async function pocni() {
        uslov(!prekid && typeof WebSocket === 'function','NODE_WEBSOCKET');
        await povezi();
        await proveri(false);
        const c=await conn.db.createCollection('provera_vlasnika');
        await c.insertOne({_id:marker});
        vlasnik=true;
        await proveri(true);
        await probaTransakcije(conn,c,marker);
        mkdirSync(dir,{mode:0o700});
        direktorijum=true;
        spremno=true;
    }
    async function start(pokreni) {
        uslov(spremno && !aktivan,'START');
        await proveri(true);
        uslov(!prekid,'PREKID');
        aktivan=pokreni();
        const p=aktivan.proces ?? aktivan;
        p.on('error',()=>{process.exitCode=1;});
        return aktivan;
    }
    function io(izvor) {
        return (url,opts)=>{
            uslov(!prekid && aktivan && /^http:\/\/127\.0\.0\.1:\d+$/.test(url),'LOKALNI_KLIJENT');
            const s=izvor(url,{...opts,reconnection:false});
            socketi.add(s);
            return s;
        };
    }
    async function stop() {
        for(const s of socketi) s.disconnect();
        socketi.clear();
        const p=aktivan?.proces ?? aktivan;
        await zaustavi(p);
        aktivan=null;
    }
    async function kraj() {
        try {
            await stop();
            if (vlasnik) await ocistiBazu(conn,id,marker);
            uslov(!prekid,'PREKID');
        } finally {
            try { await db.disconnect(); }
            finally {
                process.off('message',prekini);
                process.off('disconnect',prekini);
                if (direktorijum && !aktivan) {
                    uslov(realpathSync(dir)===dir,'DNEVNIK_PUTANJA');
                    const fajlovi=readdirSync(dir,{withFileTypes:true});
                    uslov(fajlovi.every(f=>f.isFile() && /^(?:(?:mec-)?[a-f0-9]{64}\.json|[a-f0-9-]{36}\.tmp)$/.test(f.name)), 'NEPOZNAT_DNEVNIK');
                    for (const f of fajlovi) unlinkSync(join(dir,f.name));
                    rmdirSync(dir);
                }
            }
        }
    }
    return {pocni,start,stop,kraj,io,igrac:playerId=>conn.db.collection('igracs').findOne({playerId})};
}
