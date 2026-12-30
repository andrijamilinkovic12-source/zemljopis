// Izolovani DOM, sat, skladište i lažni izlazi. Bez stvarne vibracije.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const citaj = ime => readFileSync(new URL('../www/'+ime+'.js',import.meta.url),'utf8');
const kod = ['pismo','podesavanja','keyboard','zvuci','managers','tokeni'].map(citaj).join('\n');
function okruzenje() {
    const native=[], web=[], baza=new Map(), poslovi=new Map(), on={};
    let broj=0;
    const element=()=>({lastElementChild:{},setAttribute(k,v){this[k]=v},
        classList:{toggle(){},add(){},remove(){}},getClientRects:()=>[{}],
        addEventListener(k,f){on[k]=f}});
    const el=Object.fromEntries(['btn-haptika','btn-haptika-igre','haptika-status',
        'custom-keyboard','timer-display','kviz-tajmer','dnevni-tajmer'].map(id=>[id,element()]));
    const document={addEventListener(){},getElementById:id=>el[id],querySelector:()=>null,querySelectorAll:()=>[]};
    const adapter={keyboardTap:async({medium})=>{native.push(medium)}};
    const window={addEventListener(){},PointerEvent:class{},Capacitor:{Plugins:{DisplayLayout:adapter}}};
    const ctx={document,window,Event,localStorage:{setItem:(k,v)=>baza.set(k,v),getItem:k=>baza.get(k)},
        navigator:{vibrate:n=>web.push(n)},MutationObserver:class{},ResizeObserver:class{observe(){}},
        setTimeout:f=>{poslovi.set(++broj,f);return broj},clearTimeout:k=>poslovi.delete(k),clearInterval(){}};
    const [p,k,h,u,t]=runInNewContext(kod+'\n;[PodesavanjaManager,KeyboardManager,Haptika,UIManager,TokeniManager]',ctx);
    Object.assign(p.postavke,{playerId:'test',nivoMuzike:0,nivoEfekata:0});
    const zavrsi=()=>{while(poslovi.size){const [i,f]=poslovi.entries().next().value;poslovi.delete(i);f()}};
    return {p,k,h,u,t,native,web,baza,el,on,window,document,adapter,zavrsi};
}
{
    const {p,k,native,baza,el}=okruzenje();
    assert.equal(p.postavke.haptikaIgre,false);
    assert.equal(p.postavkeUredjaja({haptikaIgre:'true'}).haptikaIgre,false);
    p.toggleHaptika();
    assert.equal(el['btn-haptika']['aria-label'],'Vibracija tastature, isključena');
    p.toggleHaptikaIgre();
    k.vibracijaTastera();
    assert.deepEqual(native,[]);
    p.postavke.haptikaIgre=false;
    p.ucitajUredjaj();
    assert.equal(p.postavke.haptikaIgre,true);
    assert.deepEqual([...baza.keys()],[p.kljucUredjaja]);
    p.postavke.pismo='cirilica';
    p.toggleHaptika(); assert.match(el['btn-haptika']['aria-label'],/блага/);
    assert.equal(el['btn-haptika-igre']['aria-pressed'],'true');
    p.toggleHaptika(); assert.deepEqual(native,[false,true]);
}
{
    const {k,native,on,document}=okruzenje();
    Object.assign(k,{sinhronizujPismo(){},renderKeyboard(){},bindInputs(){},sledecePolje:()=>null});
    k.init();
    const polje=k.activeInput={value:'',maxLength:3,isConnected:true,closest:()=>null,dispatchEvent(){}};
    const pritisni=key=>{
        const target={dataset:{key},closest:()=>target,classList:{add(){},remove(){}}};
        const e={button:0,target,isTrusted:true,detail:1,preventDefault(){}};
        on.pointerdown(e); on.click(e);
    };
    pritisni('{backspace}'); pritisni('LJ'); pritisni('A'); pritisni('B');
    assert.equal(polje.value,'LJA'); assert.deepEqual(native,[true,true]);
    pritisni('{backspace}'); pritisni('{backspace}'); pritisni('{backspace}');
    assert.equal(polje.value,''); assert.equal(native.length,4);
    polje.closest=s=>s==='#dnevni-izazov-polja';
    pritisni('{enter}'); assert.equal(native.length,4);
    document.querySelector=s=>s.startsWith('#dnevni-potvrdi-unos')?{click(){}}:null;
    pritisni('{enter}'); assert.equal(native.length,5);
    polje.disabled=true; pritisni('K'); assert.equal(native.length,5);
}
{
    const {h,p,web,window,adapter,el}=okruzenje();
    adapter.keyboardTap=async()=>{throw Error('odbijeno')};
    await h.impuls(false); assert.deepEqual(web,[]);
    adapter.keyboardTap=async()=>({dostupno:false});
    await h.impuls(true);
    assert.match(el['haptika-status'].textContent,/nisu dostupne/);
    window.Capacitor={getPlatform:()=>'android'};
    await h.impuls(true); assert.deepEqual(web,[]);
    assert.match(el['haptika-status'].textContent,/nisu dostupne/);
    window.Capacitor=undefined;
    await h.impuls(false); await h.impuls(true); assert.deepEqual(web,[9,14]);
    p.oglasAktivan=true; await h.impuls(true); assert.equal(web.length,2);
}
{
    const {p,native,window,document}=okruzenje();
    let ms=500, osvezi;
    const dnevni=runInNewContext(citaj('dnevniizazov')+'\nDnevniIzazovManager',{
        window,document,clearInterval(){},setInterval(fn){osvezi=fn}
    });
    Object.assign(dnevni,{pocetakIgreAt:1000,kljucPokusaja:'prvi',sadaServer:()=>ms,
        azurirajTajmerUI(){},osveziTragove(){}});
    p.toggleHaptikaIgre();
    dnevni.pokreniTajmerDoRoka(61000);
    assert.deepEqual(native,[]);
    ms=1010; osvezi(); osvezi();
    dnevni.pokreniTajmerDoRoka(61000);
    dnevni.kljucPokusaja='obnovljen'; ms=15000;
    dnevni.pokreniTajmerDoRoka(61000);
    assert.deepEqual(native,[false]);
}
{
    const {p,h,u,native,window,zavrsi}=okruzenje();
    const z=window.Zvuci;
    h.igra('pocetak','staro'); assert.equal(native.length,0);
    p.postavke.haptika=false; p.toggleHaptikaIgre();
    for(let i=0;i<2;i++) h.igra('pocetak','m');
    assert.deepEqual(native,[false]);
    for(const id of ['timer-display','kviz-tajmer','dnevni-tajmer']) {
        for(const n of [7,4,2,9,5,1,0,0]) u.azurirajTajmer(n,id,'r');
        assert.deepEqual(native.slice(-2),[false,true]);
    }
    assert.equal(native.length,7);
    for(let i=0;i<2;i++){
        z.pusti('pobeda',['mec','m']); zavrsi();
        z.pusti('nagrada',['trofej','t']); zavrsi();
        h.igra('antarktik','c'); zavrsi();
    }
    assert.deepEqual(native.slice(7),[false,true,false,false,false,true]);
    z.pusti('nagrada',['kupovina','x']); z.pusti('poraz',['kviz','m']);
    assert.equal(native.length,13);
}
{
    const {h,p,t,k,native,window,document,zavrsi}=okruzenje();
    p.toggleHaptikaIgre();
    h.igra('antarktik','a'); t.reklamaUToku=true;
    k.vibracijaTastera(); h.igra('istek','r'); t.reklamaUToku=false;
    zavrsi(); h.igra('istek','r'); assert.deepEqual(native,[false]);
    for(const [obj,kljuc] of [[window,'zemljopisZvukPauza'],[document,'hidden'],
        [p,'aplikacijaSkrivena'],[p,'stranicaSkrivena']]) {
        obj[kljuc]=true; k.vibracijaTastera(); h.igra('vreme',kljuc); obj[kljuc]=false;
    }
    assert.deepEqual(native,[false]);
    h.igra('pobeda','b'); p.toggleHaptikaIgre(); zavrsi();
    assert.deepEqual(native,[false,false]);
}
const java=readFileSync(new URL('../android/app/src/main/java/com/zemljopis/app/DisplayLayoutPlugin.java',import.meta.url),'utf8');
for (const deo of ['createOneShot(14, 140)','KEYBOARD_TAP','EFFECT_CLICK','USAGE_TOUCH',
    'HAPTIC_FEEDBACK_ENABLED','web.hasWindowFocus()', 'handleOnPause()', 'handleOnResume()'])
    assert.ok(java.includes(deo),deo);
console.log('OK 47 — simulirani izlazi, nivoi, unos, šest događaja, duplikati i pauze');
