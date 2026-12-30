import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import P from '../www/pikado.js';
process.env.ZEMLJOPIS_TEST_MODE = 'true';
const {kvizTestApi:k, dnevniTestApi:d, prikazKviza:api} = (await import('../server.js')).default;
const citaj = ime => readFileSync(new URL('../' + ime,import.meta.url),'utf8');
const reg = JSON.parse(citaj('PIKADO-33.json'));
const arhiva = JSON.parse(citaj('KVIZ-33-arhiva.json'));
const {ciljevi} = reg;
const pragoviPoena = k.pripremiKvizRunde()[6].pitanja[0].pragoviPoena;
assert.deepEqual(pragoviPoena.map(p=>[p.udaljenost,p.poeni]),[[3,8],[6,6],[10,4],[15,2]]);
assert.equal(ciljevi.length,78);
assert.equal(new Set(ciljevi.map(p=>p.mapa)).size,17);
const presek = [];
for (const [i,p] of ciljevi.entries()) {
    assert.match(reg.izvori[p.izvor],/^https:/);
    assert.ok(p.lat>35 && p.lat<57 && Math.abs(p.lon)<28);
    assert.match(citaj('www/assets/kviz-pikado-'+p.mapa+'.svg'),/viewBox="0 0 1000 620"/);
    assert.ok(Math.abs(p.x-50)*parseFloat(P.sirina(p.mapa)) < 5000);
    for (const q of ciljevi.slice(i+1)) {
        if (q.mapa!==p.mapa) continue;
        const u = Math.hypot(10*(p.x-q.x),6.2*(p.y-q.y))/Math.sqrt(62);
        const zona = [3,6,10,15].find(t=>u<=2*t);
        if (zona) presek.push([p.id,q.id,+u.toFixed(5),zona]);
    }
}
assert.deepEqual(presek,reg.preseci);
for (const [m,c] of Object.entries(reg.linearneAproksimacije)) {
    const a=ciljevi.filter(p=>p.mapa===m && p.tacka==='naselje');
    assert.equal(a.length,c.uzorak);
    const prosek=f=>a.reduce((s,p)=>s+f(p)/a.length,0);
    for (const [k,v,n,b] of [['lon','x',c.xLon,c.xPomak],['lat','y',c.yLat,c.yPomak]]) {
        const x=prosek(p=>p[k]),y=prosek(p=>p[v]);
        const nagib=prosek(p=>(p[k]-x)*(p[v]-y))/prosek(p=>(p[k]-x)**2);
        assert.ok(Math.abs(nagib-n)<1e-8 && Math.abs(y-nagib*x-b)<1e-8);
    }
}
const tolerisani = [];
for (const r of k.KVIZ_RUNDE) {
    const fond = new Map(r.pitanja.map(p=>[createHash('sha256').update(r.tip+':'+p.id).digest('hex').slice(0,24),p]));
    for (let i=0;i<r.pitanja.length;i++) {
        const z=api.dnevnoKvizPitanje(r.tip,i,()=>0.4);
        const p=fond.get(z.sifra);
        const dan=(v,staro=false)=>d.proveriDnevneZadatke([staro?{...z,pravilaKviza:undefined}:z],{[z.kljuc]:v})[0];
        const oceni=unos=>k.proceniKvizOdgovor(r.tip,{...p,pragoviPoena},unos);
        if(r.tip==='spojnice'){
            const spojeno=p.parovi.map(a=>a.desno.toUpperCase());
            assert.equal(oceni({spojeno}).poeni,6);
            assert.ok(dan(spojeno).tacno);
            spojeno[0]='';
            assert.equal(oceni({spojeno}).poeni,5);
            assert.ok(!dan(spojeno).tacno);
        }
        if(r.tip==='uljez') for (const [indeks,x] of p.opcije.entries())
            assert.equal(oceni({indeks}).tacno,dan(x).tacno);
        if (p.id==='balkan-prestonice-b') {
            const niz=['Belgrade','Budimpešta','Bukurešt'];
            assert.ok(!dan(niz).tacno && dan(niz,true).tacno);
            assert.ok(dan(['Beograd','Budapest','București']).tacno);
        }
        if (r.tip === 'emoji' || r.tip === 'misterija') for(const tekst of arhiva[r.tip+':'+p.id]||[]){
            assert.ok(!p.prihvaceni.includes(tekst));
            assert.ok(dan(tekst,true).tacno,tekst);
            assert.equal(oceni({tekst}).tacno,dan(tekst).tacno);
            if(dan(tekst).tacno) tolerisani.push(tekst);
        }
        if (r.tip!=='pikado') continue;
        const ref=ciljevi.find(a=>a.id===p.id);
        const {x,y}=p.cilj;
        assert.deepEqual([p.grad,p.mapa,x,y],[ref.naziv,ref.mapa,ref.x,ref.y]);
        for (const [u,bod] of [[3,8],[3.0001,6],[6,6],[6.0001,4],[10,4],[10.0001,2],[15,2],[15.0001,0]]) {
            for(const [dx,dy] of [[1,0],[0,1],[0.6,0.8]]){
                const pin={x:x+(x>50?-1:1)*u*dx*Math.sqrt(0.62),y:y+(y>50?-1:1)*u*dy/Math.sqrt(0.62)};
                assert.equal(oceni({koordinate:[pin]}).poeni,bod,p.grad+' '+u);
                assert.equal(dan(pin.x+','+pin.y).tacno,bod>0);
                assert.ok(Math.abs(P.rastojanje(pin,p.cilj)-u)<1e-12);
            }
        }
        const stari=(x+(x>50?-14:14))+','+y;
        assert.ok(dan(stari,true).tacno && !dan(stari).tacno);
        for(const v of [null,undefined,'',' ',false,[],{},Infinity,NaN,101,-1,'0x00']){
            assert.equal(oceni({x:v,y}).udaljenost,null);
            assert.equal(oceni({koordinate:[{x,y:v}]}).udaljenost,null);
            assert.ok(!dan(String(v)+','+y).pin);
        }
        assert.deepEqual(dan('0,0').pin,{x:0,y:0});
        assert.equal(oceni({x,y,koordinate:[null]}).udaljenost,null);
    }
}
assert.deepEqual(tolerisani.sort(),['Greenland','Olive']);
assert.equal(P.sirina('srbija'),'170%');
assert.equal(P.sirina('francuska'),'140%');
assert.equal(P.sirina('srbija',{x:0}),'100%');
assert.equal(P.sirina('srbija',{x:10}),'125%');
// Bez prikaza igre. Ista kontrola na celoj i uvećanoj karti.
for (const width of [1000,1400,1700]) {
    const h={}, sacuvano=[];
    const okvir={left:0,top:0,width:1000,right:1000,bottom:620,height:620};
    const mapa={clientWidth:1000,clientLeft:0,getBoundingClientRect:()=>okvir,
        addEventListener:(ime,f)=>h[ime]=f,setPointerCapture(){}};
    const img={getBoundingClientRect:()=>({...okvir,left:(1000-width)/2,width,right:(1000+width)/2})};
    const pin={style:{},getBoundingClientRect:()=>({left:476,right:526,top:270,bottom:320})};
    P.povezi(mapa,img,pin,p=>sacuvano.push(p),{x:50,y:50});
    const dodir=(clientX,clientY)=>({clientX,clientY,pointerId:1,isPrimary:true,button:0});
    h.pointerdown(dodir(500,280)); h.pointerup(dodir(500,280));
    assert.equal(sacuvano.length,0);
    assert.equal(pin.style.top,'50%');
    h.pointerdown(dodir(500,280)); h.pointerup(dodir(500,342));
    assert.deepEqual(sacuvano.at(-1),{x:50,y:60});
    h.pointerdown(dodir(1,100)); h.pointermove(dodir(-120,900)); h.pointerup(dodir(-120,900));
    assert.ok(Math.abs(sacuvano.at(-1).x-(50-50000/width))<0.0001);
    assert.equal(sacuvano.at(-1).y,100);
    h.keydown({key:'ArrowUp',preventDefault(){}});
    assert.ok(sacuvano.at(-1).y<100);
}
// Obnova aktivnog dnevnog pina ne sme da zumira rezime ili da obriše pokušaj.
const document={addEventListener(){},createElement:()=>({style:{setProperty(k,v){this[k]=v;}}})};
const dnevni=vm.runInNewContext(citaj('www/dnevniizazov.js')+'\nDnevniIzazovManager',{Pikado:P,document});
const kviz=vm.runInNewContext(citaj('www/zemljopis-kviz.js').split('KvizManager.init();')[0]+'\nKvizManager',{Pikado:P,document});
for(const [mapa,uvecanje] of [['srbija','170%'],['francuska','140%'],['ceska','100%']]){
    const z={grad:'Primer',mapa};
    const element=()=>({setAttribute(){},appendChild(d){this.dete=d;},addEventListener(){},
        append(sl,pin){this.dete=sl;this.pin=pin;},style:{setProperty(k,v){this[k]=v;}}});
    const pin=element(),karta=element();
    karta.querySelector=s=>s==='img'?element():pin;
    document.createElement=element;
    let unos;
    dnevni.sacuvajUnos=v=>{unos=v;};
    dnevni.prikaziPikado({firstElementChild:karta},z,'48.1234,52.08');
    assert.equal(unos,'48.1234,52.08');
    assert.equal(pin.style.left,'48.1234%');
    assert.equal(karta.dete.style['--sirina-karte'],uvecanje);
    const rezime=dnevni.kartaHtml(z,P.procitaj(unos),{x:50,y:50});
    assert.ok(!rezime.includes('platno') && rezime.includes('48.1234%') && rezime.includes('kviz-map-target'));
    assert.ok(!dnevni.kartaHtml(z,{x:null,y:10},null).includes('kviz-map-pin'));
    let izabrana;
    kviz.napraviFormu=()=>element();
    kviz.napraviKarticuIzazova=()=>({append(m){izabrana=m;}});
    kviz.renderujPikado(null,{mapa,izazovi:[z]});
    assert.equal(izabrana.dete.style['--sirina-karte'],uvecanje);
}
console.log('33 OK — 78 ciljeva, 17 karata, 1872 provere pragova po režimu, 304 preseka, stari unosi i upravljanje.');
