import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import b from '../www/bazapodataka.js';
import p from '../www/pismo.js';

const citaj = f => readFileSync(new URL('../'+f, import.meta.url),'utf8');
const izvor = f => citaj('www/'+f+'.js');
const strana = JSON.parse(citaj('INTEGRITET-31.json')).stranaSlova;
let broj = 0, zasticeni = 0;
for (const [k, reci] of Object.entries(b.reci)) {
    const izvorni = new Set(strana[k]);
    const oblici = b.dozvoljeniKanonskiOblici[k] || {};
    for (const s of new Set([...reci,...Object.keys(oblici)])) {
        const prikaz = p.odgovor(s);
        if (izvorni.has(s)) {
            assert.equal(prikaz,s);
            zasticeni++;
        }
        const slovo = b.slovoZaProveru(s);
        assert.ok(b.proveriPojam(k,prikaz,slovo),s);
        assert.equal(b.standardizujPojam(k,prikaz,slovo),oblici[s] || s);
        broj++;
    }
}
assert.equal(broj,23596);
assert.equal(zasticeni,3720);
for (const [a,c] of [['injekcija','инјекција'],['INJEKCIJA','ИНЈЕКЦИЈА'],['Injekcije','Инјекције'],
    ['multiplayer','мултиплејер'],['Multiplayer','Мултиплејер'],['MULTIPLAYER','МУЛТИПЛЕЈЕР'],
    ['Ǆ ǅ ǆ Ǉ ǈ ǉ Ǌ ǋ ǌ','Џ Џ џ Љ Љ љ Њ Њ њ'],['Lidz','Лидз'],['Čačak'.normalize('NFD'),'Чачак'],
    ['Preuzmi JSON','Преузми JSON'],['Google Play Android JavaScript brisanje.html','Google Play Android JavaScript brisanje.html'],
    ['New York City','New York City'],['Sydney','Sydney'],['Nazad na https://example.invalid/test','Назад на https://example.invalid/test']]) {
    assert.equal(p.prikaz(a),c);
    assert.equal(p.prikaz(c),c);
}
for (const [k,s,sl] of [['grad','ǈubǉana','Ǉ'],['grad','ǋukasl','Ǌ'],['drzava','ǅibuti','Ǆ'],
    ['grad','Лидз','Л'],['predmet','инјекција','И'],['predmet','ињекција','И']]) {
    assert.ok(b.proveriPojam(k,s,sl),s);
}
for (const [k,s,sl] of [['grad','ЛЈУБЉАНА','Љ'],['grad','НЈУКАСЛ','Њ'],['drzava','ДЖИБУТИ','Џ'],
    ['grad','ǈubǉana','L'],['drzava','Dzibuti','DŽ'],['grad','Djevdjelija','Đ'],['grad','Cacak','Č']]) {
    assert.equal(b.proveriPojam(k,s,sl),false,s);
}

// Samo definicije, bez inicijalizacije igre, mreže i skladišta.
let posmatraj;
const ctx = {SrpskoPismo:p, BazaPodataka:b, window:{location:{}}, Event,
    document:{body:{},addEventListener(){}},
    MutationObserver: class { constructor(fn){posmatraj=fn;} observe(){} }};
const [pm,t,g,u,k] = runInNewContext([izvor('termini'),izvor('podesavanja'),izvor('keyboard'),izvor('managers'),
    izvor('game').split('Game.init();')[0],izvor('zemljopis-kviz').split('KvizManager.init();')[0],
    ';[PodesavanjaManager,KeyboardManager,Game,UIManager,KvizManager]'].join('\n'),ctx);
pm.postavke.pismo='cirilica';
pm.pokreniCirilicaPosmatraca();
const tekst = (s,cuva=false) => ({nodeType:3,nodeValue:s,parentElement:{closest:x=>cuva && x.includes('data-zadrzi-izvorno-pismo')}});
const ime=tekst('Lj_Test',true), unos=tekst('New York City',true), labela=tekst('Igrač');
const attr={alt:'Zlatna medalja',title:'Grad',placeholder:'Odgovor','aria-label':'Pitanje',value:'Izvorno'};
const el={nodeType:1,childNodes:[ime,unos,labela],getAttribute:a=>attr[a],setAttribute:(a,v)=>attr[a]=v,hasAttribute:a=>a in attr};
posmatraj([{type:'childList',addedNodes:[el]}]);
posmatraj([{type:'characterData',target:unos},{type:'attributes',target:el}]);
assert.equal(ime.nodeValue,'Lj_Test');
assert.equal(unos.nodeValue,'New York City');
assert.equal(labela.nodeValue,'Играч');
assert.deepEqual(Object.values(attr),['Златна медаља','Град','Одговор','Питање','Izvorno']);
for(const x of ['LJ','NJ','DŽ','Љ','Њ','Џ']){
    const polje=t.activeInput={value:'A',dispatchEvent(){}};
    t.handleKeyPress(x); t.handleBackspace();
    assert.equal(polje.value,'A');
    for (const c of x) t.handleKeyPress(c);
    t.handleBackspace();
    assert.equal(polje.value,'A'+x.slice(0,-1));
}
g.zadatoSlovo='P';
const lookup=u.nazivIzBaze;
u.nazivIzBaze=()=>assert.fail('Bonus nije kategorija');
assert.equal(g.odgovorZaRezimeHtml({kategorijaId:'bonus',odgovor:'Perfektna runda',boja:'green',poeni:'+10'}),'Савршена рунда');
u.nazivIzBaze=lookup;
const red = g.odgovorZaRezimeHtml({kategorijaId:'grad',odgovor:'Pariz',boja:'green'});
assert.match(red,/>Pariz</);
assert.match(red,/>ПАРИЗ</i);
for (const naziv of ['New York City','Buenos Aires','Cape Town','Grand Canyon','AVILÉS']) {
    assert.equal(u.resenjeZaPrikaz(naziv),naziv);
    assert.equal(p.prikaz(u.resenjeZaPrikaz(naziv)),naziv);
}
k.sobaId='test'; pm.postavke.playerId='a'; k.protivnik={playerId:'b'};
k.rezultat={a:{ukupnoPoena:12},b:{ukupnoPoena:7}};
k.primiKrajMeca=x=>assert.equal(x.rezultati.map(r=>r.ukupnoPoena).join(','),'12,7');
k.primiPredaju({sobaId:'test'});
// Samostalna stranica u memoriji. Samo prvi korak, bez stvarne veze ili brisanja.
function element(tag) {
    return {tag,children:[],append(...deca){this.children.push(...deca);},
        replaceChildren(...deca){this.children=deca;},
        contains(x){return this===x || this.children.some(c=>c.contains(x));},
        setAttribute(a,v){this[a]=v;},hasAttribute(a){return a==='data-brisanje';}};
}
const telo=element('body'), promena=element('button'), prozor={};
prozor.self=prozor.top=prozor;
const doc={body:telo,title:'Brisanje naloga',documentElement:{},createElement:element,
    getElementById:()=>promena,createTreeWalker:()=>({nextNode:()=>false}),querySelector:()=>null,querySelectorAll:()=>[]};
let potvrda, zahtevi=0;
const veza={connected:true,timeout(){return this;},emit(ime,podaci,cb){
    assert.equal(ime,'privatnost');
    assert.equal(podaci.radnja,'pocni');
    zahtevi++;
    potvrda=cb;
}};
runInNewContext(izvor('privatnost')+'\n'+izvor('pravni-dokumenti'),{
    window:prozor,document:doc,NodeFilter:{SHOW_TEXT:4},SrpskoPismo:p,URL,
    location:{href:'https://test.invalid/brisanje.html?pismo=cirilica'},io:()=>veza,
    setTimeout(){},clearTimeout(){}
});
const [h,opis,deo,poruka]=telo.children[0].children;
assert.equal(doc.documentElement.lang,'sr-Cyrl');
assert.equal(h.textContent,'Земљопис · Брисање налога');
const [polje,proveri]=deo.children;
assert.equal(polje.placeholder,'Једнократни код госта');
polje.value='TEST_34';
const ceka=proveri.onclick();
assert.equal(poruka.textContent,'Сачекај…');
promena.onclick();
assert.equal(polje.value,'TEST_34');
assert.equal(poruka.textContent,'Sačekaj…');
potvrda(null,{uspeh:true,ime:'Test_Lj34'});
await ceka;
promena.onclick();
assert.equal(opis.children[0].textContent,'Профил „');
assert.equal(opis.children[1].textContent,'Test_Lj34');
assert.equal(poruka.textContent,'');
promena.onclick();
assert.equal(doc.documentElement.lang,'sr-Latn');
assert.equal(opis.children[0].textContent,'Profil „');
assert.equal(zahtevi,1);
console.log('34 OK — oblici, pisma, izuzeci, zaštita teksta, tastatura, bonus na P i rezultati.');
