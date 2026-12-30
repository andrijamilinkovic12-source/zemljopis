// Izolovani vlasnici tajmera, bez pokretanja servera ili mreže.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const read = name => readFileSync(join(__dirname, '..', name),'utf8');
const server = read('server.js');
const funkcija = ime => {
    const pocetak = server.indexOf(ime);
    assert.ok(pocetak > 0);
    return server.slice(pocetak,server.indexOf('\n}', pocetak)+2);
};
async function proveri() {
    const chatOgranicenjaPoIgracu = new Map(), nastavciVeze = new Map();
    const poslovi = new Set();
    const sat = {
        setTimeout(fn,ms) {
            const id = {fn,ms,unref(){return this;}};
            poslovi.add(id);
            return id;
        },
        clearTimeout:id=>poslovi.delete(id)
    };
    let zavrsi, broj=0;
    const ctx = vm.createContext({...sat, chatOgranicenjaPoIgracu, nastavciVeze,
        CHAT_MIN_RAZMAK_MS:1200, CHAT_MAX_PORUKA_U_MINUTU:8, ChatFilter:{kljucPoruke:x=>x},
        mongoose:{connection:{readyState:1}}, oznakaKvartala:()=>1, onlineIgraci:{},
        osigurajAktivniKvartal:()=>new Promise(r=>{broj++;zavrsi=r;})});
    vm.runInContext(['function ocistiOgranicenjaChata','function proveriOgranicenjeChata',
        'function sacuvajNastavakVeze','async function proveriPromenuKvartala']
        .map(funkcija).join('\n')+'\nlet promenaKvartalaUToku=false;',ctx);
    for(let i=0;i<1000;i++) ctx.proveriOgranicenjeChata(i,'test',100000);
    ctx.proveriOgranicenjeChata(1001,'test',159000);
    ctx.ocistiOgranicenjaChata(159999);
    assert.equal(chatOgranicenjaPoIgracu.size,1001);
    ctx.ocistiOgranicenjaChata(160000);
    assert.equal(chatOgranicenjaPoIgracu.size,1);
    assert.equal(ctx.proveriOgranicenjeChata(1001,'test',161000).kod,'CHAT_DUPLIKAT');
    for (let i=0;i<100;i++) {
        const n={socket:{}};
        nastavciVeze.set(i,n);
        ctx.sacuvajNastavakVeze(i,n);
        assert.equal(n.socket,null);
        assert.equal(n.tajmer.ms,120000);
        if (i===0) nastavciVeze.set(i,{nova:true});
        n.tajmer.fn();
        poslovi.delete(n.tajmer);
    }
    assert.equal(nastavciVeze.size,1);
    const posao=ctx.proveriPromenuKvartala();
    await ctx.proveriPromenuKvartala();
    assert.equal(broj,1);
    zavrsi(1);
    await posao;

    const zahtevi=[];
    const m=vm.runInNewContext(read('www/kvartalninivo.js')+'\nKvartalniNivoManager',
        {...sat,document:{addEventListener(){}},AbortController,
            fetch:(_, {signal})=>new Promise((resolve,reject)=>{
                signal.addEventListener('abort',reject);
                zahtevi.push({signal,resolve});
            })});
    for(let i=0;i<40;i++){
        const stari=m.ucitajGranice();
        assert.equal(stari,m.ucitajGranice());
        m.otpustiGranice();
        assert.ok(zahtevi.at(-1).signal.aborted);
        const novi=m.ucitajGranice();
        assert.equal(await stari,null);
        assert.equal(novi,m.graniceUToku);
        zahtevi.at(-1).resolve({ok:true,json:()=>({type:'FeatureCollection',features:[{}]})});
        assert.ok(await novi);
        m.otpustiGranice();
        assert.equal(poslovi.size,0);
    }
    const elementi=new Map();
    const document=Object.assign(new EventTarget(),{
        hidden:false, querySelectorAll:()=>[], body:{classList:{toggle(){}}},
        getElementById(id) {
            if(!elementi.has(id)) elementi.set(id,Object.assign(new EventTarget(),{
                replaceChildren(){},showModal(){this.open=true;}, close(){this.open=false;}
            }));
            return elementi.get(id);
        }
    });
    const window=Object.assign(new EventTarget(),{matchMedia:()=>({matches:false})});
    const kontekst=vm.createContext({...sat,document,window,Event,
        TokeniManager:{imaTokena:()=>true},PodesavanjaManager:{formatirajTekst:x=>x,zvukPauziran:()=>false}});
    vm.runInContext(read('www/animacije.js'),kontekst);
    const pozivi=vm.runInContext(read('www/kviz-pozivi.js')+'\nKvizPoziv',kontekst);
    kontekst.PodesavanjaManager.postavke={playerId:'a'};
    kontekst.Game={socket:{id:'a',connected:true,on(){},timeout(){return this;},emit(ime,cb){cb(null,[]);}}};
    pozivi.povezi(kontekst.Game.socket);
    for(let i=0;i<20;i++){
        pozivi.lista();
        assert.equal(poslovi.size,1);
        pozivi.zatvori();
        assert.equal(poslovi.size,0);
        document.hidden=true;
        document.dispatchEvent(new Event('visibilitychange'));
        pozivi.lista();
        pozivi.zatvori();
        assert.deepEqual([...poslovi].map(t=>t.ms),[60000]);
        document.hidden=false;
        document.dispatchEvent(new Event('visibilitychange'));
        assert.equal(poslovi.size,0);
    }
    console.log('53 OK — ograničenja četa, nastavak veze, kvartal, 40 povrataka na mapu i 20 ciklusa poziva.');
}
proveri().catch(e=>{console.error(e);process.exitCode=1;});
