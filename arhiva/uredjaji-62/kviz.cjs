'use strict';
// Samo prolaz kroz pitanja, prelaze i završni rezultat. Učesnici nemaju bazu.
const assert=require('node:assert/strict');
for(const k of Object.keys(process.env)) if(!/^(SystemRoot|TEMP|TMP|WINDIR)$/i.test(k)) delete process.env[k];
Object.assign(process.env,{NODE_ENV:'test',ZEMLJOPIS_TEST_MODE:'true',REGRESIJA_61:'node',
    MONGO_URI:'synthetic',KVARTALNI_TEST_CIKLUS:'2026-Q4'});
require('../../scripts/izolacija-61.cjs');
const {kvizTestApi,prikazKviza,duelTestApi:{io,kvizSobe,server}}=require('../../server');
assert.equal(server.listening,false);
const sat=Date.now, timer=global.setTimeout;
let vreme=sat();
Date.now=()=>vreme;
global.setTimeout=(fn,ms)=>({pozovi(){vreme+=ms;fn();},unref(){return this;}});
try {
    for(const vrstaMeca of ['javni','prijateljski','trening']){
        const testBot=vrstaMeca==='trening';
        const igraci=[{id:'a',playerId:'a',ime:'A'},{id:'b',playerId:'b',ime:'B',jeTestBot:testBot}];
        const s=kvizSobe.test={id:'test',igraci,vrstaMeca,testBot,status:'u_igri',ucesniciMeca:igraci,
            rezultati:{a:{ukupnoPoena:0,tacnih:0},b:{ukupnoPoena:0,tacnih:0}},rezultatAktivneRunde:{},
            indeksRunde:0,indeksPitanja:0,runde:kvizTestApi.pripremiKvizRunde()};
        const poruke=[];
        io.to=()=>({emit:(ime,p)=>poruke.push({ime,p})});
        prikazKviza.pokreniKvizPitanje(s);
        for(let i=0;i<28;i++){
            const r=s.runde[s.indeksRunde], p=r.pitanja[s.indeksPitanja];
            const odgovor=({
                brzopotezne:{stavke:p.prihvaceni?.slice(0,3)},
                spojnice:{spojeno:Object.fromEntries((p.parovi||[]).map((par,j)=>[j,par.desno]))},
                pikado:{koordinate:[p.cilj]},uljez:{indeksi:[p.uljezIndeks]}
            })[r.tip]||{tekstovi:[p.resenje||p.prihvaceni[0]]};
            vreme+=1000;
            assert.ok(prikazKviza.upisiKvizOdgovor(s,igraci[0],odgovor));
            assert.ok(s.odgovori.a.tacno);
            assert.equal(prikazKviza.upisiKvizOdgovor(s,igraci[0],odgovor),false);
            if(testBot) s.timeoutTestBot.pozovi();
            else assert.ok(prikazKviza.upisiKvizOdgovor(s,igraci[1],{}));
            assert.ok(s.rundaZakljucena);
            const poslednje=s.indeksPitanja===r.pitanja.length-1;
            s.timeoutSledecaRunda.pozovi();
            if(poslednje)s.timeoutSledecaRunda.pozovi();
        }
        const dogadjaji=ime=>poruke.filter(x=>x.ime===ime);
        assert.equal(dogadjaji('kviz:pitanjeZakljuceno').length,28);
        assert.equal(dogadjaji('kviz:rezultatRunde').length,7);
        const kraj=dogadjaji('kviz:krajMeca');
        assert.equal(kraj.length,1);
        assert.equal(kraj[0].p.potvrdaPuta,!testBot);
        assert.equal(kraj[0].p.razlog,'zavrseno');
        assert.equal(s.status,'zavrsena');
        assert.ok(s.rezultati.a.ukupnoPoena>0);
        if(!testBot)assert.equal(s.rezultati.b.ukupnoPoena,0);
        delete kvizSobe.test;
        console.log(vrstaMeca,'7 rundi, 28 pitanja, OK');
    }
} finally {global.setTimeout=timer;Date.now=sat;}
