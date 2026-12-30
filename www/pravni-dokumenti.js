'use strict';
const ZemljopisLegal=(()=>{
    const stranice={uslovi:'uslovi.html',privacy:'politika-privatnosti.html',brisanje:'brisanje.html'};
    const nazivi={uslovi:'Uslovi korišćenja',privacy:'Politika privatnosti',brisanje:'Brisanje naloga'};
    const cirilica = SrpskoPismo.prikaz;
    const pismo=()=>typeof PodesavanjaManager!=='undefined' && PodesavanjaManager.postavke.pismo==='cirilica';
    const tekst=s=>pismo()?cirilica(s):s;
    function dokument(){
        const dugme=document.getElementById('pismo-dokumenta');
        const cvorovi=[];
        const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
        while(walker.nextNode()){
            const n=walker.currentNode;
            if(!n.parentElement.closest('[data-izvorno],#privatnost-panel,script,style')) cvorovi.push([n,n.nodeValue]);
        }
        const naslov=document.title;
        const url=new URL(location.href);
        // U okviru ne učitavamo stranicu za samostalno brisanje.
        if (globalThis.window?.frameElement) {
            for (const a of document.querySelectorAll('a[href="brisanje.html"]')) {
                const b=document.createElement('button');
                b.type='button'; b.className='uputstvo-brisanje';
                b.append(...a.childNodes);
                b.onclick=()=>window.frameElement?.dispatchEvent(new Event('zemljopis-brisanje'));
                a.replaceWith(b);
            }
        }
        function prikazi(cir){
            document.documentElement.lang=cir?'sr-Cyrl':'sr-Latn';
            if (document.body?.hasAttribute('data-brisanje')) {
                Privatnost.promeniPismo(cir);
                document.querySelector('aside')?.setAttribute('aria-label',cir?'Помоћ при брисању налога':'Pomoć pri brisanju naloga');
            }
            document.title=cir?cirilica(naslov):naslov;
            document.querySelector('nav')?.setAttribute('aria-label',cir?'Садржај':'Sadržaj');
            for(const [n,latinica] of cvorovi) n.nodeValue=cir?cirilica(latinica):latinica;
            dugme.textContent=cir?'Latinica':'Ћирилица';
            dugme.hidden=false;
            for(const a of document.querySelectorAll('a[href]')){
                if(a.getAttribute('href').startsWith('#')) continue;
                const link=new URL(a.href);
                if(!/\/(uslovi|politika-privatnosti|brisanje)\.html$/.test(link.pathname)) continue;
                link.searchParams.set('pismo',cir?'cirilica':'latinica');
                a.href=link.href;
            }
            dugme.onclick=()=>prikazi(!cir);
        }
        prikazi(url.searchParams.get('pismo')==='cirilica');
    }
    function okvir(){
        const d=document.createElement('dialog');
        d.className='pravni-okvir';
        document.body.append(d);
        d.onclose=()=>d.remove();
        return d;
    }
    function dugme(d,naziv,fn){
        const b=document.createElement('button');
        b.type='button'; b.textContent=tekst(naziv); b.onclick=fn;
        d.append(b); return b;
    }
    function prikazi(tip) {
        if(!Object.hasOwn(stranice,tip)) return;
        const d=okvir();
        if(tip==='brisanje') {
            const h=document.createElement('h2'), p=document.createElement('p');
            h.textContent=tekst(nazivi.brisanje);
            d.setAttribute('aria-label',h.textContent);
            p.textContent=tekst('U igri otvori Profil → Nalog i privatnost → Obriši nalog. Pre prihvatanja uslova izaberi Upravljaj podacima i brisanjem. Potrebna je mrežna veza. Otvaranje ovog uputstva ne briše podatke.');
            d.append(h,p);
            dugme(d,'Zatvori',()=>d.close());
            d.showModal();
            return;
        }
        d.classList.add('citanje');
        d.setAttribute('aria-label',tekst(nazivi[tip]));
        dugme(d,'Zatvori',()=>d.close());
        const f=document.createElement('iframe');
        f.title=tekst(nazivi[tip]);
        f.addEventListener('zemljopis-brisanje',()=>prikazi('brisanje'));
        f.src=stranice[tip]+'?pismo='+(pismo()?'cirilica':'latinica');
        d.append(f); d.showModal();
    }
    function veze(d) {
        for (const tip of Object.keys(stranice)) dugme(d,nazivi[tip],()=>prikazi(tip));
    }
    let prekid;
    function pitaj(verzija,postojeci=false){
        if(!verzija) return Promise.resolve({});
        if(prekid) prekid();
        return new Promise(resolve=>{
            const d=okvir();
            const kraj=v=>{prekid=null; d.close(); resolve(v);};
            prekid=()=>kraj(undefined);
            // Odjava postojećeg profila zahteva izričit izbor dugmeta.
            d.oncancel=e=>{ e.preventDefault(); if(!postojeci) kraj(null); };
            const h=document.createElement('h2');
            d.setAttribute('aria-label',tekst(nazivi.uslovi));
            h.textContent=tekst('Uslovi korišćenja · '+verzija);
            const p=document.createElement('p');
            p.textContent=tekst('Politika privatnosti objašnjava obradu podataka. Potvrda uslova ne daje saglasnost za oglase.');
            d.append(h,p); veze(d);
            if(postojeci) dugme(d,'Upravljaj podacima i brisanjem',()=>Privatnost.otvori());
            if(IzdanjeUslova.status==='objavljeno' && IzdanjeUslova.primena && verzija===IzdanjeUslova.verzija) {
                const l=document.createElement('label'), c=document.createElement('input');
                c.type='checkbox'; c.checked=false; c.autocomplete='off';
                l.append(c,tekst('Prihvatam uslove korišćenja, verzija '+verzija+'.')); d.append(l);
                const b=dugme(d,'Potvrdi',()=>{if(c.checked) kraj({prihvatam:true,verzija});});
                b.disabled=true;
                c.onchange=()=>{b.disabled=!c.checked;};
            } else p.textContent=tekst('Važeća verzija nije dostupna u ovom izdanju. Ažuriraj igru.');
            dugme(d,postojeci?'Odustani i odjavi se':'Odustani',()=>kraj(null));
            d.showModal();
        });
    }
    async function proveri(p,veza){
        if(!p?.potrebniUslovi) return;
        const vazi=()=>veza===Game.socket && veza.connected && p.playerId===PodesavanjaManager.postavke.playerId;
        const izbor=await pitaj(p.potrebniUslovi,true);
        if(!vazi() || izbor===undefined) return;
        if(!izbor) return PodesavanjaManager.zavrsiOdjavu();
        veza.timeout(12000).emit('prihvatiUslove',{...izbor,playerId:p.playerId},(e,o)=>{
            if(!vazi()) return;
            if(e || !o?.uspeh || o.verzija!==p.potrebniUslovi) {
                UIManager.prikaziObavestenje('Uslovi','Potvrda nije sačuvana. Pokušaj ponovo.',()=>proveri(p,veza),'U redu');
                return;
            }
            SinhronizacijaManager.sinhronizujOdmah();
            veza.emit('traziOsvezenjePrijatelja');
        });
    }
    if(document.getElementById('pismo-dokumenta')) dokument();
    else {
        const reg=document.getElementById('google-dokumenti');
        if(reg) veze(reg);
    }
    return {prikazi,pitaj,proveri,cirilica,otkazi:()=>prekid?.()};
})();
