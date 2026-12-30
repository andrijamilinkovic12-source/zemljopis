import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import SrpskoPismo from '../www/pismo.js';
import Termini from '../www/termini.js';
const read = f => readFileSync(new URL('../www/'+f,import.meta.url),'utf8');
const html = read('index.html'), server = read('../server.js');
assert.equal(html.match(/Nazad u meni/g).length,10);
assert.ok(read('auth.js').includes('od 2 do 20 znakova'));
assert.ok(server.includes('Globalni čet trenutno nije dostupan.'));
assert.ok(server.includes('Prijava za ovu poruku već je poslata.'));
assert.equal(server.match(/Navedi tri pojma na slovo [A-Z]\. To mogu biti planine ili planinski masivi\./g).length,7);
assert.doesNotMatch(server,/naziv planina\.|tri planine ili planinska masiva|\+1 bonus ako/);
for(const file of ['index.html','game.js','tokeni.js','podesavanja.js','dnevniizazov.js','riznica.js','managers.js']){
    assert.doesNotMatch(read(file),/Nazad u Meni|Sledeća Runda|Završi Igru|[Gg]ost profil|[23]×|\$\{preostalo\}s|Nemate dovoljno|uspeo\/la/,file);
}
for(const znak of ['×2','×3']) {
    assert.ok(html.includes(znak));
    assert.ok(read('tokeni.js').includes(znak));
    assert.equal(SrpskoPismo.prikaz(znak),znak);
}
const potvrda=read('privatnost.js').split('Poslednja potvrda')[1].split('nazad();')[0];
for(const deo of ['odmah trajno obrisan','ne možeš poništiti','neposlate izmene','24 sata','isti Google nalog','gosta na istom uređaju','kontrolni otisci','(24 sata)','(90 dana)']) assert.ok(potvrda.includes(deo),deo);
assert.match(read('brisanje.html'),/24 sata.*isti Google nalog.*gosta na istom uređaju.*90 dana/);
let traka, modal, mapa, uputstvo;
const noop=()=>{};
const element=()=>({nodeType:1,style:{setProperty:noop},childNodes:[],
    setAttribute(k,v){this[k]=v;},getAttribute(k){return this[k];},hasAttribute(k){return k in this;},
    append(...deca){this.childNodes.push(...deca.map(d=>typeof d==='string'?{nodeType:3,nodeValue:d}:d));},
    appendChild:noop,addEventListener:noop});
const ctx={SrpskoPismo,Termini,window:{location:{}},setTimeout:noop,clearTimeout:noop,clearInterval:noop,
    document:{addEventListener:noop,getElementById:noop,createElement:element,body:{appendChild(el){traka=el;}}},
    Pikado:{sirina:()=>100,povezi:noop},UIManager:{prikaziObavestenje(...args){modal=args;}}};
const [pm,g,k]=runInNewContext([read('podesavanja.js'),read('game.js').split('Game.init();')[0],
    read('zemljopis-kviz.js').split('KvizManager.init();')[0],
    ';[PodesavanjaManager,Game,KvizManager]'].join('\n'),ctx);
k.napraviFormu=element;
k.napraviKarticuIzazova=(_f,_n,s)=>{uputstvo=s;return {append(m){mapa=m;}};};
g.zaustaviTajmereRunde=noop;
ctx.document.querySelectorAll=()=>[];
for(const pismo of ['latinica','cirilica']){
    pm.postavke.pismo=pismo;
    const ime='Lj_Test42';
    for(const prihvaceno of [true,false]){
        const msg=g.porukaOZahtevu({imePrijatelja:ime,prihvaceno});
        assert.ok(msg.includes('data-zadrzi-izvorno-pismo="true">'+ime+'</b>'));
        assert.ok(msg.includes(prihvaceno?'prihvata':'odbija'));
    }
    assert.ok(g.porukaOZahtevu({imePrijatelja:'<X>'}).includes('&lt;X&gt;'));
    g.obradiDogadjajSobe({tip:'igrac_napustio',ime,soba:{uIgri:true,brojIgraca:2},razlogTekst:'se nije vratio u roku od 20 sekundi.'});
    pm.primeniPismoNaElement(traka);
    assert.equal(traka.childNodes[0].textContent,ime);
    assert.equal(traka.childNodes[0]['data-zadrzi-izvorno-pismo'],'true');
    assert.equal(traka.childNodes[1].nodeValue,pm.formatirajTekst(' se nije vratio u roku od 20 sekundi. Broj preostalih igrača · 2'));
    g.obradiDogadjajSobe({tip:'automatska_pobeda',soba:{},napustioIme:ime,razlogTekst:'je napustio meč.'});
    assert.ok(modal[1].includes(ime+'</b> je napustio meč.'));
    assert.ok(modal[1].includes('napustili meč ili su isključeni'));
    assert.ok(modal[1].includes('Prvo mesto pripada tebi!'));
    k.renderujPikado(null,{mapa:'italija',izazovi:[{grad:'Venecija'}]});
    pm.primeniPismoNaElement(mapa);
    assert.equal(uputstvo,'Cilj je Venecija. Postavi pin.');
    assert.equal(mapa['aria-label'],pismo==='cirilica'?'Циљ је Венеција. Постави или превуци пин на карти Италије.':'Cilj je Venecija. Postavi ili prevuci pin na karti Italije.');
}
console.log('37 OK — poruke, pomoćne oznake, oba pisma, nadimci, pobeda, množitelji i upozorenja.');
