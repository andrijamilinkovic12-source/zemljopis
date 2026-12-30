import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const faza = process.argv[2];
if (!faza) {
    const dir = mkdtempSync(join(tmpdir(), 'zemljopis-sinteticki-'));
    for (const korak of ['prekid', 'obnova', 'provera']) {
        const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), korak], {
            env: { ...process.env, ZEMLJOPIS_TEST_DNEVNIK: dir }, encoding: 'utf8', timeout: 20000
        });
        assert.equal(r.status, 0, 'Neuspešna faza ' + korak);
        assert.equal(readdirSync(dir).length, korak === 'prekid' ? 2 : 0);
    }
    rmdirSync(dir);
    console.log('OK — prekid, dva rezultata, obnova, ponavljanje, spajanje i čišćenje');
} else {
    dotenv.config = () => ({});
    Object.assign(process.env, { ZEMLJOPIS_TEST_MODE:'true', MONGO_URI:'mongodb://127.0.0.1/synthetic',
        KVARTALNI_TEST_CIKLUS:'2026-Q4' });
    const { ekonomijaTestApi: api, kvizTestApi: kviz } = (await import('../server.js')).default;
    const I = mongoose.model('Igrac');
    const gost = { playerId:'A', bazaId:'test' };
    const runda = { ...gost, id:'online_test:r1', broj:4 };
    const soba = { partijaId:'test', rezultati:{ A:{ ukupnoPoena:15 } } };
    const red = api.dnevnikPuta;
    assert.equal(mongoose.connection.readyState,0);
    if (faza === 'prekid') {
        let pokusaji = 0;
        I.updateOne = async (filter, u) => {
            assert.ok(red.poslovi().some(p => p.id === u.$addToSet.redPuta.id));
            pokusaji++;
            throw Error('Baza nedostupna');
        };
        await assert.rejects(kviz.upisiPutZaKviz(soba,gost));
        await assert.rejects(api.sacuvajRezultatPuta(runda));
        assert.equal(pokusaji,3);
        assert.equal(red.poslovi().length,2);
        assert.ok(red.poslovi().every(p=>p.ciklus==='2026-Q4'));
    } else if (faza === 'obnova') {
        assert.equal(red.poslovi().length,2);
        assert.throws(()=>api.objediniProfile({},gost),/Sačekaj upis Puta/);
        const p = { sezonskiCiklus:'2026-Q4', sezonskiPojmovi:0, svaVremenaPojmovi:0,
            kvartalniObradjeniDogadjaji:[], redPuta:[] };
        mongoose.model('LigaStanje').findOne=async()=>({aktivniCiklus:'2026-Q4'});
        I.updateMany=async()=>{};
        I.findById=async()=>structuredClone(p);
        I.updateOne=async(f,u,opts)=>{
            if (u.$addToSet) {
                assert.equal(f.playerId,'A');
                assert.equal(u.$addToSet.redPuta.ciklus,'2026-Q4');
                assert.equal(f._id,'test');
                assert.equal(opts.writeConcern.w,'majority');
                p.redPuta.push(u.$addToSet.redPuta);
            } else p.redPuta=p.redPuta.filter(x=>x.id!==u.$pull.redPuta.id);
            return { matchedCount:1, acknowledged:true };
        };
        I.findOneAndUpdate=async(f,u)=>{
            const id=f.kvartalniObradjeniDogadjaji.$ne;
            if (p.kvartalniObradjeniDogadjaji.includes(id)) return null;
            p.kvartalniObradjeniDogadjaji.push(id);
            p.svaVremenaPojmovi+=u.$inc.svaVremenaPojmovi;
            p.sezonskiPojmovi+=u.$inc.sezonskiPojmovi;
            return structuredClone(p);
        };
        await Promise.all([api.obnoviRedPuta(),api.obnoviRedPuta()]);
        assert.equal(p.svaVremenaPojmovi,12);
        assert.equal(red.ceka('A'),false);
        assert.ok((await api.sacuvajRezultatPuta(runda)).duplikat);
        assert.ok((await kviz.upisiPutZaKviz(soba,gost)).duplikat);
        assert.equal(p.svaVremenaPojmovi,12);
        assert.equal(p.redPuta.length,0);
    } else assert.equal(red.poslovi().length,0);
}
