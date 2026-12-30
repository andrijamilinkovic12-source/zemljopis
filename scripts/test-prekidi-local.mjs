import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import povratak from '../povratak.js';

const noop = () => {};
let vreme = 1000, broj = 0;
const zadaci = new Map();
function zakazi(fn, ms) {
    const id = ++broj;
    zadaci.set(id, { fn, rok: vreme + ms });
    return id;
}
function dalje(ms) {
    vreme += ms;
    for (const [id,t] of zadaci) if (t.rok <= vreme) { zadaci.delete(id); t.fn(); }
}
const io = { to: () => ({ emit: noop }) };
function pripremi(kviz = false) {
    const a = { id:'pre', playerId:'A', bazaId:'a', ime:'A' };
    const b = { id:'drugi', playerId:'B', bazaId:'b', ime:'B' };
    const s = { id:'R', partijaId:'m', status:'u_igri', igraci:[{...a},{...b}], host:a.id,
        trenutnaRunda:2, rundaId:'r2', pocetakRundeAt:vreme, krajRundeAt:vreme+120000,
        odgovoriOveRunde:[{idIgraca:a.id,odgovori:{grad:'A'}}], serverPoeni:{A:15,B:10},
        tacniPoRundama:{A:{1:1}}, zadatoSlovo:'A' };
    const online = { pre:a, posle:{...a,id:'posle'}, drugi:b };
    const api = povratak({io, online, sobe:kviz?{}:{R:s}, kvizSobe:kviz?{R:s}:{},
        sada:()=>vreme, zakazi, otkazi:id=>zadaci.delete(id)});
    const dogadjaji = [];
    const vrati = (id='posle') => {
        api.vrati({id, join:k=>assert.equal(k,'R'),emit:(ime,p)=>dogadjaji.push(p)});
        return dogadjaji.at(-1);
    };
    return {api,s,a,b,vrati,online};
}
for (const kviz of [false,true]) {
    const {api,s,a,vrati,online} = pripremi(kviz);
    s.odgovori = {pre:{odgovor:{izbor:1}},drugi:{odgovor:{izbor:2}}};
    s.paketPitanja = {indeksRunde:3,indeksPitanja:1,runda:{id:'x'},krajRundeAt:s.krajRundeAt};
    s.rezultati = {A:{ukupnoPoena:15}};
    s.igraci[0].spremniOdgovori = true;
    assert.ok(api.prekini(a,()=>assert.fail()));
    assert.ok(!vrati('drugi').mod);
    online.posle.bazaId = 'pogresan';
    vrati();
    assert.equal(s.igraci[0].id,'pre');
    online.posle.bazaId = 'a';
    dalje(19999);
    const p = vrati();
    assert.equal(p.mod,kviz?'kviz':'multi');
    assert.equal(s.igraci[0].id,'posle');
    assert.equal(s.odgovori.pre,undefined);
    assert.equal(s.odgovori.posle.odgovor.izbor,1);
    if (kviz) {
        assert.equal(p.pitanje.krajRundeAt-vreme,100001);
        assert.deepEqual(p.odgovor,{izbor:1});
        assert.equal(p.zbir.A.ukupnoPoena,15);
    } else {
        assert.equal(p.tabela[0].poeni,15);
        assert.equal(p.krajRundeAt-vreme,100001);
        assert.equal(s.odgovoriOveRunde[0].idIgraca,'posle');
        assert.equal(p.odgovori.grad,'A');
    }
    dalje(5000);
    let izasli=0;
    api.prekini(online.posle,razlog=>{assert.equal(razlog,'diskonekt');izasli++;});
    dalje(20000);
    assert.equal(izasli,1);
    assert.match(vrati().poruka,/Isteklo/);
    dalje(1);
    assert.equal(izasli,1);
}
{
    const {s,a,api,vrati}=pripremi();
    api.prekini(a,()=>assert.fail());
    s.rundaZakljucena=true;
    s.preRunde={A:10};
    s.igraci[0].spremniOdgovori=true;
    const p=vrati();
    assert.equal(p.tabela[0].poeni,10);
    assert.equal(p.pregled[0].idIgraca,'posle');
}
for (const drugi of [false,true]) {
    const {api,a,s}=pripremi();
    let kazne=0;
    const promeni=skriven=>api.pozadina(a,{skriven,rundaId:s.rundaId},r=>{
        assert.equal(r,'anti_cit');kazne++;
    });
    promeni(true);dalje(6999);assert.equal(kazne,0);
    if (drugi) { promeni(false); promeni(true); dalje(1999); assert.equal(kazne,0); dalje(1); } else dalje(1);
    assert.equal(kazne,1);
}
{
    const {api,a,s,vrati}=pripremi(true);
    api.prekini(a,()=>assert.fail());
    s.status='zavrsena';s.pobednikPlayerIds=['A'];api.kraj(s);
    assert.match(vrati().poruka,/pobedom/);
    dalje(21000);
}

// Isti pragovi u obe igre, bez sabiranja dva različita kratka izlaska.
for (const kviz of [false,true]) {
    function primer() {
        const t=pripremi(kviz);
        const {s,api,a}=t;
        s.paketPitanja={runda:{id:'p1'}};
        s.pocetakPitanjaAt=vreme;
        t.kazne=[];
        t.pozadina=skriven=>api.pozadina(a,{skriven,sobaId:s.id,rundaId:kviz?'p1':s.rundaId},r=>t.kazne.push(r));
        return t;
    }
    {
        const {s,pozadina,kazne}=primer();
        for(const ms of [1999,100,2000]) {
            pozadina(true);pozadina(true);dalje(ms);pozadina(false);
            assert.equal(s.igraci[0].upozorenja||0,ms===2000?1:0);
        }
        pozadina(true);dalje(1999);pozadina(false);
        assert.deepEqual(kazne,[]);
        pozadina(true);dalje(2000);dalje(5000);
        assert.deepEqual(kazne,['anti_cit']);
    }
    {
        const {s,pozadina,kazne,api}=primer();
        pozadina(true);dalje(3000);
        api.pauziraj(s.igraci[0]);
        dalje(15000);
        s.pocetakPitanjaAt=s.pocetakRundeAt=vreme;
        api.nastavi(s,s.igraci[0]);
        dalje(3999);assert.equal(kazne.length,0);
        dalje(1);assert.deepEqual(kazne,['anti_cit']);
    }
    {
        const {s,a,pozadina,kazne,api,vrati}=primer();
        pozadina(true);dalje(1000);
        api.prekini(a,r=>kazne.push(r));dalje(8000);
        assert.equal(vrati().mod,kviz?'kviz':'multi');
        dalje(20000);assert.equal(kazne.length,0);
        assert.equal(s.igraci[0].upozorenja,undefined);
    }
    {
        const {s,a,pozadina,kazne,api}=primer();
        s.rundaZakljucena=true;pozadina(true);dalje(7200);
        s.rundaZakljucena=false;
        if(kviz) s.odgovori={[a.id]:{poslat:true}};
        else s.igraci[0].spremniOdgovori=true;
        pozadina(true);dalje(7200);
        assert.equal(kazne.length,0);
        assert.equal(s.igraci[0].upozorenja,undefined);
        api.kraj(s);
    }
    if (kviz) {
        const {s,pozadina,kazne}=primer();
        s.vrstaMeca='trening';
        pozadina(true);dalje(7500);assert.equal(kazne.length,0);
    }
}

const izvor = ime => readFileSync(new URL('../www/'+ime+'.js', import.meta.url),'utf8');
const upisi = new Map();
const storage = m => ({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
const polje = {value:'A',getAttribute:()=> 'grad', previousElementSibling:{textContent:'Grad'},focus:noop};
let izbor, koraci=0, pregled=0;
const postavke={playerId:'A',nadimak:'A'};
const ctx = {window:{location:{}},document:{addEventListener:noop,querySelectorAll:()=>[polje],querySelector:()=>null,getElementById:()=>null},
    localStorage:storage(upisi),sessionStorage:storage(new Map()),setTimeout:zakazi,clearTimeout:noop,
    clearInterval:noop,setInterval:noop,Date:{now:()=>vreme},
    PodesavanjaManager:{postavke,zahtevajProfil:()=>true},
    UIManager:new Proxy({prikaziPotvrdu(...args){izbor=args;}},{get:(o,k)=>o[k]||noop}),
    BazaPodataka:{proveriPojam:()=>true,izvuciSlovo:()=>assert.fail()},
    KvartalniNivoManager:{dodajPojmove(n,id){assert.equal(id,'solo_test1234:r2');koraci+=n;}}};
function klijent() {
    const g=vm.runInNewContext(izvor('game').split('Game.init();')[0]+'\nGame',{...ctx});
    Object.assign(g,{socket:{id:'posle'},azurirajAntiCheatUI:noop,prikaziRezimeRunde:()=>pregled++,
        nazivKategorije:()=> 'Grad',porukaVeze:noop});
    return g;
}
{
    let pokusaji=0, poruka;
    const c=klijent();
    const paket={kodSobe:'s',rundaId:'r'};
    Object.assign(c,{onlineMec:true,trenutnaSoba:'s',aktivnaRundaId:'r',porukaVeze:x=>poruka=x});
    c.socket={connected:true,timeout(){return this;},emit(k,p,cb){
        assert.equal(k,'posaljiOdgovore');assert.equal(p,paket);
        if (++pokusaji===1) cb(Error('istek'));
        else cb(null,{...p,uspeh:true,duplikat:true});
    }};
    c.posaljiSaPotvrdom(paket);
    assert.equal(pokusaji,2);assert.match(poruka,/primljeni/);
    c.aktivnaRundaId='nova';
    c.posaljiSaPotvrdom(paket);
    assert.equal(pokusaji,2);
}
let g=klijent();
Object.assign(g,{trenutniMod:'solo',partijaId:'solo_test1234',aktivnaRundaId:'r2',trenutnaRunda:2,
    ukupnoTacnihOdgovora:3,zadatoSlovo:'A',iskoriscenaSlova:['B','A'],krajRundeAt:vreme+15000});
assert.ok(g.sacuvajTablu());
postavke.playerId='B';
assert.equal(g.ponudiSolo(),false);
postavke.playerId='A';
polje.value='';
g=klijent();
assert.ok(g.ponudiSolo()); izbor[2]();
assert.equal(polje.value,'A');
assert.equal(g.krajRundeAt,vreme+15000);
assert.deepEqual([...g.iskoriscenaSlova],['B','A']);
dalje(15001);
g=klijent();g.ponudiSolo();izbor[2]();
assert.equal(g.ukupnoTacnihOdgovora,4);
assert.equal(koraci,1);
g.proveriIstekSoloRundePoRealnomVremenu();
g=klijent();g.ponudiSolo();izbor[2]();
assert.equal(koraci,1);
assert.ok(pregled);
g.ponudiSolo();izbor[5].odustani();
assert.equal(g.ucitajTablu('solo'),null);
let poziva=0;
g.socket.connected=true;
g.ponoviPrijavu(()=>poziva++);
dalje(499);assert.equal(poziva,0);
dalje(1);assert.equal(poziva,1);
g.ponoviPrijavu(()=>poziva++);
g.socket={connected:true};dalje(1000);assert.equal(poziva,1);
const dnevni=()=>vm.runInNewContext(izvor('dnevniizazov')+'\nDnevniIzazovManager',{...ctx});
const d=dnevni();
Object.assign(d,{kljucPokusaja:'dan:1',indeks:1,odgovori:{grad:'A'},dnevniPodaci:{datumId:'dan'}});
d.sacuvajPokusaj();
ctx.sessionStorage=storage(new Map());
assert.equal(JSON.parse(dnevni().nacrtDnevnog()).kljuc,'dan:1');
postavke.playerId='B';assert.equal(dnevni().nacrtDnevnog(),null);
postavke.playerId='A';d.obrisiNacrtDnevnog();assert.equal(d.nacrtDnevnog(),null);
const kv=vm.runInNewContext(izvor('zemljopis-kviz').split('KvizManager.init();')[0]+'\nKvizManager',{...ctx});
let primljen=0,ponovljen=0,prikaz=0;
Object.assign(kv,{sakrijObavestenjeVeze:noop,postaviTekst:noop,onemoguciUnosRunde:noop,
    osveziRezultateIgraca:noop,primiTrag:noop,primiPronadjenMec:noop,
    primiRundu(){primljen++;},primiRezultatRunde(){prikaz++;},posaljiOdgovor(){ponovljen++;},
    igracId:()=> 'A',sobaId:'R',aktivnaRunda:{id:'1'},indeksRunde:1,indeksPitanja:0});
const paket={sobaId:'R',pitanje:{runda:{id:'1'},indeksRunde:1,indeksPitanja:0,krajRundeAt:vreme+1000},
    zbir:{A:{ukupnoPoena:5}},odgovor:{izbor:1}};
kv.obnoviMec(paket);
assert.equal(kv.odgovorPoslat,true);
assert.equal(primljen+ponovljen,0);
kv.slanjeOdgovora={pitanjeId:'1',odgovor:{izbor:1}};
kv.obnoviMec({...paket,odgovor:undefined});
assert.equal(ponovljen,1);
kv.obnoviMec({...paket,pregled:{indeksRunde:1}});
assert.equal(prikaz,1);
kv.obnoviMec({...paket,pitanje:{...paket.pitanje,indeksPitanja:2}});
assert.equal(primljen,2);
assert.equal(ponovljen,1);
let pokusaji=0;
g.socket={connected:true,id:'x',timeout(){return this;},emit(ime,dokaz,fn){
    assert.equal(ime,'obnoviVezu');pokusaji++;
    if(pokusaji===1) fn(new Error('prekid'));
    else fn(null,{uspeh:true});
}};
g.pokusajiVeze=0;
g.dokazVeze='sinteticki';
g.obnoviVezu();
dalje(500);
assert.equal(pokusaji,2);
assert.equal(g.profilPrijavljen,true);
console.log('Prekid, rokovi, obnova, pozadina, Solo i Dnevni OK.');
