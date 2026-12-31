// Otvara se samo na potvrdu privatnog režima sa servera. Podaci ostaju u tekućoj sesiji.
const CetSobe = (() => {
    const t = s => PodesavanjaManager.formatirajTekst(s);
    let prozor, sesija, zahtev = 0, izbor, pokusaj, slanje = false;
    const el = id => prozor.querySelector('#cs-' + id);
    const otvoreno = () => !!prozor?.open;
    const vazi = () => otvoreno() && sesija && sesija.veza === Game.socket && Game.socket.connected &&
        sesija.id === Game.socket.id && sesija.profil === GlobalChatManager.mojPlayerId() &&
        sesija.br === GlobalChatManager.sesija;
    let direktan, dodatna, tab='sobe', sat, rokListe, vezaBroja, redBroja=0, satBroja;
    let pregledSobe=null, povratakNaDetalje=false, odlozenaPoruka=null, promenaNaCekanju=false;
    const dan=86400000;
    const igraUToku=()=>Game.rundaUToku || Game.onlineMec ||
        (typeof KvizManager!=='undefined' && (KvizManager.mecUToku || KvizManager.cekanjeUToku)) ||
        !!document.querySelector('#round-summary-screen.active,#dnevni-rezime-screen.active,#final-ranking-overlay.active,#zemljopis-kviz-screen.active #kviz-kraj:not([hidden])');
    function povratak() {
        if(!document.hidden && !igraUToku() && (promenaNaCekanju || razgovor) && vazi()) {
            promenaNaCekanju=false;
            osveziEkran();
        }
    }
    function upozorenje(deo,s,sada) {
        if(s.soloRok && s.soloRok-sada<=dan){
            const h=Math.max(0,Math.ceil((s.soloRok-sada)/3600000));
            const p=opis(deo,h ? 'Do zatvaranja sobe ostaje najviše '+h+' h. Potrebno je da još neko prihvati pozivnicu.'
                : 'Rok za pristupanje je istekao. Osveži listu.');
            p.className='cs-upozorenje';
        }
        if(s.ponuda==='primljena') opis(deo,'Ponuđeno ti je vlasništvo.').className='cs-ponuda';
        if(s.ponuda==='poslata') opis(deo,'Čeka se odgovor na prenos vlasništva.');
    }
    function detalji(id) {
        if(!vazi() || slanje) return;
        clearInterval(sat);clearTimeout(rokListe);
        tab='detalji';
        pregledSobe=id;
        povratakNaDetalje=false;
        el('naslov').textContent=t('Upravljanje sobom');
        el('sadrzaj').replaceChildren();
        el('radnje').replaceChildren(dugme('Moje sobe',nazad));
        poruka('Učitavamo članove…');
        posalji('chat:detalji',{sobaId:id},o=>{
            const s=o.soba;
            if(!o.uspeh || !s || s.id!==id || !Number.isSafeInteger(s.revizija) || !Array.isArray(s.clanovi))
                return lista(o.poruka || 'Soba nije dostupna.');
            zakazi(o);
            const doRoka=s.prenos?.rok-o.sada;
            const pocetak=performance.now();
            const telo=el('sadrzaj');
            const grupa=kartica(s.naziv);
            grupa.classList.add('cs-upravljanje');
            if(s.idNaziva && s.clanstvo && typeof CetZastita!=='undefined')
                grupa.append(CetZastita.naziv(s.id,s.clanstvo,s.idNaziva));
            grupa.dataset.revizija=String(s.revizija);
            upozorenje(grupa,s,o.sada);
            const vlasnik=s.clanovi.find(p=>p.vlasnik);
            const primalac=s.clanovi.find(p=>p.oznaka===s.prenos?.oznaka);
            function komanda(tekst,akcija,osoba) {
                const b=dugme(tekst,()=>{
                    if(!vazi() || slanje || !prozor.contains(b) || igraUToku()) return;
                    potvrdi(s,akcija,osoba,pocetak,doRoka);
                });
                b.dataset.akcija=akcija;
                if(osoba) b.setAttribute('aria-label',t(tekst)+' · '+osoba.nadimak);
                return b;
            }
            if(s.prenos){
                const ponuda=document.createElement('div');
                ponuda.className='cs-prenos';
                if(s.moja && primalac) opis(ponuda,'Ponuda za ').append(naziv(primalac.nadimak));
                if(!s.moja && vlasnik) opis(ponuda,'Ponudu šalje ').append(naziv(vlasnik.nadimak));
                const vreme=document.createElement('time');
                const prikazi=()=>{
                    const n=Math.max(0,Math.ceil((doRoka-performance.now()+pocetak)/1000));
                    vreme.textContent=t('Preostalo ')+[Math.floor(n/3600),Math.floor(n/60)%60,n%60]
                        .map(v=>String(v).padStart(2,'0')).join(':');
                };
                prikazi();sat=setInterval(prikazi,1000);
                ponuda.append(vreme);
                const radnje=document.createElement('div');
                radnje.className='cs-komande';
                if(s.moja) radnje.append(komanda('Povuci ponudu','povuci'));
                else if(s.ponuda==='primljena') radnje.append(komanda('Odbij','odbij'),komanda('Prihvati','prihvati'));
                ponuda.append(radnje);
                grupa.append(ponuda);
            }
            opis(grupa,'Članovi · '+s.clanovi.length+'/5').className='cs-grupa';
            for(const p of s.clanovi){
                const red=document.createElement('div');
                red.className='cs-clan';
                const slika=document.createElement('span');
                slika.className='cs-avatar';
                slika.setAttribute('aria-hidden','true');
                slika.innerHTML=SobaPrijateljaManager.napraviAvatar(p.avatar);
                const ime=document.createElement('div');
                ime.append(naziv(p.nadimak));
                const uloga=document.createElement('small');
                uloga.dataset.oznaka=p.oznaka;
                statusClana(uloga,p);
                ime.append(uloga);
                red.append(slika,ime);
                if(s.moja && !p.ja && !p.vlasnik && p.oznaka){
                    const radnje=document.createElement('div');
                    radnje.className='cs-komande';
                    if(!s.prenos) radnje.append(komanda('Ponudi vlasništvo','ponudi',p));
                    radnje.append(komanda('Ukloni','ukloni',p));
                    red.append(radnje);
                }
                grupa.append(red);
            }
            if(s.moja){
                if(!s.prenos && s.clanovi.length>1) opis(grupa,'Za izlazak prvo prenesi vlasništvo ili zatvori sobu.');
                const izmeni=komanda('Preimenuj','preimenuj');
                izmeni.disabled=!!s.utisan;
                grupa.append(izmeni,komanda('Zatvori sobu','zatvori'));
            } else grupa.append(komanda('Napusti sobu','napusti'));
            telo.replaceChildren(grupa);
            telo.scrollTop=0;
            poruka(s.utisan && s.moja?'Dok traje utišavanje ne možeš promeniti naziv sobe.':'');
        });
    }
    function potvrdi(s,akcija,osoba,pocetak,doRoka) {
        const tekstovi={
            preimenuj:['Promeni naziv','Sačuvaj','Unesi novi naziv od 3 do 30 znakova.'],
            ukloni:['Ukloni člana','Ukloni','Član odmah gubi pristup sobi. Prijateljstvo ostaje.'],
            napusti:['Napusti sobu','Napusti','Za povratak u sobu biće ti potrebna nova pozivnica.'],
            zatvori:['Zatvori sobu','Zatvori sobu','Svi članovi gube pristup. Otvorene pozivnice i ponuda za prenos prestaju da važe. Ovu radnju ne možeš poništiti.'],
            ponudi:['Prenos vlasništva','Pošalji ponudu','Ponuda važi 24 sata. Do prihvatanja ostaješ vlasnik, a posle prenosa ostaješ član. Otvorene pozivnice se poništavaju.'],
            povuci:['Povuci ponudu','Povuci','Prenos se otkazuje. Ostaješ vlasnik sobe.'],
            prihvati:['Prihvati vlasništvo','Prihvati','Postaješ vlasnik. Dosadašnji vlasnik ostaje član. Otvorene pozivnice se poništavaju.'],
            odbij:['Odbij ponudu','Odbij','Ostaješ član sobe. Vlasništvo se ne menja.']
        };
        const [naslov,potvrda,opisAkcije]=tekstovi[akcija];
        povratakNaDetalje=true;
        clearInterval(sat);
        el('naslov').textContent=t(naslov);
        const deo=kartica(s.naziv);
        deo.classList.add('cs-potvrda');
        if(osoba) opis(deo,'Član · ').append(naziv(osoba.nadimak));
        opis(deo,opisAkcije);
        if(s.prenos && ['ukloni','preimenuj','napusti'].includes(akcija))
            opis(deo,'Ova promena poništava ponudu za prenos vlasništva.').className='cs-upozorenje';
        if(akcija==='ponudi' || akcija==='prihvati')
            opis(deo,'Novi vlasnik mora biti prijatelj svih članova i imati manje od pet svojih soba. Ako već ima sobu istog naziva, prvo promenite naziv.');
        const paket={sobaId:s.id,revizija:s.revizija,akcija,potvrda:true};
        if(osoba) paket.oznaka=osoba.oznaka;
        const da=dugme(potvrda,()=>{
            if(promenaNaCekanju) return povratak();
            if(!vazi() || slanje || da.disabled || !prozor.contains(da) || igraUToku()) return;
            if(['prihvati','odbij','povuci'].includes(akcija) && !(performance.now()-pocetak<doRoka))
                return detalji(s.id);
            blokiraj();
            if(ime) ime.disabled=true;
            poruka('Čekamo potvrdu…');
            posalji('chat:upravljaj',paket,o=>{
                slanje=false;
                if(o.uspeh) osveziBroj();
                lista(o.poruka || (o.uspeh?'Promena je sačuvana.':'Promena nije potvrđena. Proveri stanje sobe.'));
            });
        });
        da.id='cs-potvrdi';
        if(['zatvori','napusti','ukloni'].includes(akcija)) da.className='cs-oprez';
        el('sadrzaj').replaceChildren(deo);
        el('sadrzaj').scrollTop=0;
        const ne=dugme('Odustani',nazad);
        el('radnje').replaceChildren(ne,da);
        poruka('');
        let ime;
        if(akcija==='preimenuj'){
            ime=document.createElement('input');
            ime.id='cs-novi-naziv';ime.maxLength=30;
            ime.autocomplete='off';ime.spellcheck=false;
            ime.setAttribute('autocorrect','off');
            ime.setAttribute('aria-label',t('Novi naziv sobe'));
            ime.value=s.naziv;
            ime.oninput=()=>{
                const r=NazivCetSobe.proveri(ime.value);
                da.disabled=!!r.greska || r.naziv===s.naziv;
                paket.naziv=r.naziv;
                poruka(r.greska || (Array.from(ime.value).length+'/30'));
            };
            ime.onkeydown=e=>{if(e.key==='Enter' && !e.isComposing) ime.blur();};
            deo.append(ime);
            ime.oninput();ime.focus();ime.select();
        } else ne.focus();
    }

    // Razgovor ima odvojene zahteve za istoriju i slanje. Nacrti nikad ne idu u skladište.
    let razgovor=null, nastavak=null, izRazgovora=null;
    const nacrti=new Map();
    const kljucNacrta=(profil,id)=>JSON.stringify([profil,id]);
    const ziv=r=>razgovor===r && vazi();
    function krajRazgovora(){
        if(!razgovor) return;
        clearTimeout(promeneSat);promeneSat=null;
        clearTimeout(razgovor.citanje);
        clearTimeout(razgovor.rok);
        clearTimeout(razgovor.utisan);
        clearTimeout(razgovor.istekNacrta);
        razgovor.posmatrac?.disconnect();
        razgovor.poruke.clear();
        razgovor=null;
        prozor.classList.remove('cs-razgovor');
        el('naslov').replaceChildren();
        el('poruka').onclick=null;
    }
    function vremeSobe(r){
        return r.sada+Math.max(performance.now()-r.pocetak,Date.now()-r.lokalno);
    }
    function preuzmiNeprocitane(r,o){
        if(!Array.isArray(o.neprocitaniRedovi) || o.verzijaCitanja<r.verzija) return false;
        r.verzija=o.verzijaCitanja;
        r.novo=new Set(o.neprocitaniRedovi);
        return true;
    }
    function prikazSkoka(r){
        const l=r.lista;
        r.skoci.hidden=!r.novo || l.scrollHeight-l.scrollTop-l.clientHeight<28;
    }
    function prikazaniRedovi(r){
        if(!ziv(r) || !r.novo?.size || document.hidden || !document.hasFocus() || igraUToku() ||
            r.lista.hidden || document.querySelector('dialog[open]:not(#cet-sobe)')) return [];
        const okvir=r.lista.getBoundingClientRect(), vv=window.visualViewport;
        const vrh=Math.max(okvir.top,vv?.offsetTop||0);
        const dno=Math.min(okvir.bottom,(vv?.offsetTop||0)+(vv?.height||innerHeight));
        if(dno-vrh<28) return [];
        const vidljivi=[];
        for(const p of r.lista.querySelectorAll('.cs-zapis:not(.cs-moja) p')){
            const red=Number(p.closest('article').dataset.red);
            if(!r.novo.has(red)) continue;
            const b=p.getBoundingClientRect(),od=Math.max(vrh,b.top),doY=Math.min(dno,b.bottom);
            if(doY-od<Math.min(b.height,(dno-vrh)*.85)-1 || doY<=od) continue;
            const vidi=(x,y)=>p.contains(document.elementFromPoint(x,y));
            if([b.left+2,(b.left+b.right)/2,b.right-2].every(x=>
                [od+2,(od+doY)/2,doY-2].every(y=>vidi(x,y)))) vidljivi.push(red);
        }
        return vidljivi;
    }
    function zakaziCitanje(r,ms=300){
        clearTimeout(r.citanje);
        if(!ziv(r) || !r.novo?.size || r.potvrdjuje || r.lista.hidden) return;
        r.citanje=setTimeout(()=>{
            const redovi=prikazaniRedovi(r);
            if(!redovi.length){
                if(!document.hidden) zakaziCitanje(r,900);
                return;
            }
            r.potvrdjuje=true;
            GlobalChatManager.zahtev('chat:procitaj',{
                playerId:sesija.profil,sobaId:r.id,clanstvo:r.nacrt.clanstvo,redovi
            },(greska,o)=>{
                if(!ziv(r)) return;
                r.potvrdjuje=false;
                if(['PRISTUP','SESIJA'].includes(o?.kod)) return gubitak(r,o);
                if(greska || !o?.uspeh) return zakaziCitanje(r,4000);
                if(o.sobaId!==r.id || o.clanstvo!==r.nacrt.clanstvo) return;
                if(preuzmiNeprocitane(r,o)){
                    prikaziRazgovor(r);
                    zakaziZbir();
                } else zakaziCitanje(r);
            });
        },ms);
    }
    function prikaziRazgovor(r){
        clearTimeout(r.rok);
        const sada=vremeSobe(r), lista=r.lista;
        const dole=lista.scrollHeight-lista.scrollTop-lista.clientHeight<28;
        const vrh=lista.getBoundingClientRect().top;
        const prethodni=new Map();
        for(const red of lista.querySelectorAll('.cs-zapis')){
            const okvir=red.getBoundingClientRect();
            if(okvir.bottom>vrh) prethodni.set(red.dataset.red,okvir.top-vrh);
        }
        const niz=[...r.poruke.values()].filter(p=>p.isticeAt>sada && p.red>=r.prvi)
            .sort((a,b)=>a.red-b.red).slice(-75);
        r.poruke=new Map(niz.map(p=>[p.red,p]));
        r.starije.hidden=!r.imaJos || !niz.length || niz[0].red<=r.prvi;
        const tekst=document.createDocumentFragment();
        let sidro,granica;
        for(const p of niz){
            if(!granica && !p.moja && r.novo?.has(p.red)){
                granica=opis(tekst,'Nove poruke');
                granica.className='cs-granica';
            }
            const red=document.createElement('article');
            red.className='cs-zapis'+(p.moja?' cs-moja':'');
            red.dataset.red=String(p.red);
            if(!sidro && prethodni.has(red.dataset.red)) sidro=red;
            const slika=document.createElement('span');
            slika.className='cs-avatar';
            slika.setAttribute('aria-hidden','true');
            slika.innerHTML=SobaPrijateljaManager.napraviAvatar(p.avatar);
            const oblak=document.createElement('div');
            const telo=document.createElement('p');
            telo.dataset.zadrziIzvornoPismo='true';
            const opcije=!p.moja && p.oznaka && typeof CetZastita!=='undefined';
            telo.textContent=opcije && CetZastita.skriven(p)?t('Utišana poruka'):p.tekst;
            const kada=document.createElement('time');
            const datum=new Date(p.poslatoAt);
            kada.dateTime=datum.toISOString();
            kada.textContent=datum.toLocaleTimeString('sr-RS',{hour:'2-digit',minute:'2-digit'})+
                (p.moja?t(' · ✓ Upisano'):'');
            oblak.append(naziv(p.ime),telo,kada);
            if(opcije) oblak.append(CetZastita.poruka(r,p,()=>{
                if(ziv(r)) prikaziRazgovor(r);
            }));
            red.append(slika,oblak);
            tekst.append(red);
        }
        if(!niz.length) opis(tekst,'Još nema poruka.');
        lista.replaceChildren(r.starije,tekst);
        if(granica && !r.pozicioniran) lista.scrollTop+=granica.getBoundingClientRect().top-vrh;
        else if(dole && !r.dodajeStarije && !r.dopuna) lista.scrollTop=lista.scrollHeight;
        else if(sidro) lista.scrollTop+=sidro.getBoundingClientRect().top-vrh-prethodni.get(sidro.dataset.red);
        r.pozicioniran=true;
        r.prati=lista.scrollHeight-lista.scrollTop-lista.clientHeight<28;
        prikazSkoka(r);
        zakaziCitanje(r);
        if(niz.length) r.rok=setTimeout(()=>{
            if(ziv(r)) prikaziRazgovor(r);
        },Math.max(1,Math.min(...niz.map(p=>p.isticeAt))-sada+5));
    }
    function starPokusaj(r){
        clearTimeout(r.istekNacrta);
        const n=r.nacrt;
        if(!n?.zahtevId || r.salje) return false;
        const ostalo=n.rok-vremeSobe(r);
        if(ostalo>0){
            r.istekNacrta=setTimeout(()=>{if(ziv(r)) stanjeRazgovora(r);},Math.ceil(ostalo));
            return false;
        }
        nacrti.delete(r.kljuc);
        r.unos.value=n.tekst='';
        delete n.zahtevId;
        r.obavestenje='Potvrda je istekla. Napiši novu poruku.';
        return true;
    }
    function stanjeRazgovora(r){
        starPokusaj(r);
        const n=r.nacrt;
        r.unos.disabled=!r.pise || r.salje;
        r.posalji.disabled=r.unos.disabled || !r.unos.value.trim();
        r.posalji.textContent=t(n?.zahtevId && !r.salje?'Ponovi':'Pošalji');
        r.starije.disabled=r.ucitava;
        r.ponovi.hidden=!r.greska;
        poruka(r.greska || (r.salje?'Šaljemo…':r.obavestenje ||
            (!n?'Učitavamo poruke…':!r.pise?'Trenutno možeš samo da čitaš.':
                n.zahtevId?'Slanje nije potvrđeno. Ponovi ili izmeni poruku.':'')));
    }
    function gubitak(r,o){
        nacrti.delete(r.kljuc);
        nastavak=null;
        if(o?.kod==='SESIJA') return ocistiProfil();
        lista(o?.poruka || 'Pristup razgovoru je promenjen.');
    }
    function spoji(r,o,zapisi){
        if(!r.sada || o.sada>=r.sada){
            r.sada=o.sada;r.lokalno=Date.now();r.pocetak=performance.now();
            r.prvi=Math.max(r.prvi,o.prviRed || 0);
            if(o.prviRed===0 && !Array.isArray(o.aktivniRedovi)) r.poruke.clear();
        }
        for(const p of zapisi) r.poruke.set(p.red,p);
        prikaziRazgovor(r);
    }
    function istorija(r,vrsta='novije'){
        if(!ziv(r)) return;
        if(r.ucitava){r.opet=true;return;}
        const d={playerId:sesija.profil,sobaId:r.id};
        if(r.nacrt){
            d.clanstvo=r.nacrt.clanstvo;
            if(vrsta==='starije' && r.poruke.size) d.pre=Math.min(...r.poruke.keys());
            else d.posle=r.osveziSve?0:r.red;
        }
        else d.odPrve=true;
        r.ucitava=true;r.greska='';
        stanjeRazgovora(r);
        const zahtev=++r.istorija;
        const vidjeni=new Set(r.poruke.keys());
        GlobalChatManager.zahtev('chat:istorija',d,(greska,o)=>{
            if(!ziv(r) || zahtev!==r.istorija) return;
            r.ucitava=false;
            if(!greska && (['PRISTUP','SESIJA'].includes(o?.kod) ||
                (o?.uspeh && (o.sobaId!==r.id || !o.clanstvo || (d.clanstvo && d.clanstvo!==o.clanstvo)))))
                return gubitak(r,o);
            if(greska || !o?.uspeh){
                r.greska=o?.poruka || 'Poruke nisu učitane.';
                r.prethodna=vrsta;
            } else {
                if(!r.nacrt){
                    const n=r.obnova && istekao(r.obnova)?null:nacrti.get(r.kljuc);
                    r.nacrt=n?.clanstvo===o.clanstvo?n:{clanstvo:o.clanstvo,tekst:''};
                    nacrti.delete(r.kljuc);
                    r.unos.value=r.nacrt.tekst;
                    if(r.unos.value) nacrti.set(r.kljuc,r.nacrt);
                }
                if(d.posle===0 && r.osveziSve){
                    // Odblokiranje može vratiti i raniji, još važeći red.
                    r.prvi=o.prviRed||0;
                    r.osveziSve=false;
                }
                r.lista.hidden=false;
                r.naslov.textContent=o.naziv;
                r.pise=o.mozePisati===true;
                clearTimeout(r.utisan);
                if(!r.pise && o.umutanDo>o.sada)
                    r.utisan=setTimeout(()=>{if(ziv(r)) proveriRazgovor();},Math.min(2147483647,o.umutanDo-o.sada+100));
                if(r.pise && r.odbijenoPisanje){r.obavestenje='';r.odbijenoPisanje=false;}
                // Istorija je presek. Upis potvrđen tokom čitanja može biti noviji od preseka.
                if(Array.isArray(o.aktivniRedovi)){
                    const aktivni=new Set(o.aktivniRedovi);
                    for(const red of vidjeni) if(!aktivni.has(red)) r.poruke.delete(red);
                }
                if(d.posle===undefined) r.imaJos=o.imaJos;
                r.red=Math.max(r.red,...o.poruke.map(p=>p.red));
                r.dodajeStarije=d.pre!==undefined;
                preuzmiNeprocitane(r,o);
                spoji(r,o,o.poruke);
                const sidro=r.sidro || (r.obnova?.clanstvo===o.clanstvo && r.obnova?.sidro);
                r.sidro=null;
                if(sidro){
                    const red=r.lista.querySelector('[data-red="'+sidro.red+'"]');
                    if(red){
                        r.lista.scrollTop+=red.getBoundingClientRect().top-r.lista.getBoundingClientRect().top-sidro.y;
                        r.prati=false;
                    }else if(o.imaJos && d.posle===undefined){
                        r.osveziSve=true;r.opet=true;
                        r.sidro=sidro;
                    }
                }
                r.dopuna=o.imaNovijih===true && o.poruke.length>0 && d.pre===undefined &&
                    (d.posle===undefined || r.red>d.posle);
                if(r.dopuna) r.opet=true;
                r.dodajeStarije=false;
                if(r.obnova?.clanstvo===o.clanstvo && r.obnova.red && o.poruke[0]?.red>r.obnova.red+1){
                    r.red=r.obnova.red;r.opet=true;
                }
                if(r.obnova) clearTimeout(rokNastavka);
                r.obnova=null;
            }
            stanjeRazgovora(r);
            if(r.opet){r.opet=false;istorija(r);}
        });
    }
    function posaljiTekst(r){
        if(!ziv(r) || r.posalji.disabled || r.salje || !r.pise || igraUToku()) return;
        const n=r.nacrt;
        if(starPokusaj(r)) return stanjeRazgovora(r);
        if(!n.zahtevId){
            n.zahtevId=crypto.randomUUID();
            n.rok=vremeSobe(r)+dan;
        }
        r.salje=true;r.obavestenje='';
        stanjeRazgovora(r);
        const d={playerId:sesija.profil,sobaId:r.id,clanstvo:n.clanstvo,zahtevId:n.zahtevId,tekst:n.tekst.trim()};
        GlobalChatManager.zahtev('chat:posalji',d,(greska,o)=>{
            if(!ziv(r) || n!==r.nacrt) return;
            r.salje=false;
            if(!greska && (['PRISTUP','SESIJA'].includes(o?.kod) ||
                (o?.uspeh && (o.sobaId!==r.id || n.clanstvo!==o.clanstvo)))) return gubitak(r,o);
            if(!greska && o?.uspeh && o.zapis){
                n.tekst=r.unos.value='';
                delete n.zahtevId;
                nacrti.delete(r.kljuc);
                spoji(r,o,[o.zapis]);
                // Potvrda naše poruke ne sme preskočiti tuđe poruke poslate istovremeno.
                if(r.red<o.zapis.red) istorija(r);
            } else {
                r.obavestenje=(!greska && o?.poruka) || 'Slanje nije potvrđeno. Ponovi ili izmeni poruku.';
                if(o?.kod==='UTISAN' || o?.kod==='SAM'){
                    r.pise=false;r.odbijenoPisanje=true;
                    proveriRazgovor();
                }
            }
            stanjeRazgovora(r);
        });
    }
    function otvoriRazgovor(id,ime,obnova){
        if(!vazi() || slanje || igraUToku()) return;
        clearInterval(sat);clearTimeout(rokListe);
        krajRazgovora();
        zahtev++;tab='razgovor';izRazgovora=null;
        prozor.classList.add('cs-razgovor');
        const r=razgovor={id,kljuc:kljucNacrta(sesija.profil,id),naslov:naziv(ime),poruke:new Map(),
            lista:document.createElement('section'),unos:document.createElement('textarea'),prvi:0,red:0,istorija:0,obnova};
        const podesavanja=dugme('⚙',()=>{
            if(!ziv(r)) return;
            izRazgovora={id,ime:r.naslov.textContent};
            krajRazgovora();detalji(id);
        });
        podesavanja.setAttribute('aria-label',t('Upravljanje sobom'));
        podesavanja.id='cs-zupcanik';
        el('naslov').replaceChildren(dugme('Nazad',nazad),r.naslov,podesavanja);
        r.lista.id='cs-poruke';
        r.lista.setAttribute('aria-label',t('Poruke'));
        r.starije=dugme('Učitaj starije',()=>istorija(r,'starije'));
        r.starije.id='cs-starije';
        r.ponovi=dugme('Pokušaj ponovo',()=>istorija(r,r.prethodna));
        r.ponovi.id='cs-ponovi';
        r.skoci=dugme('↓ Najnovije',()=>{
            if(!ziv(r)) return;
            r.lista.scrollTop=r.lista.scrollHeight;
            prikazSkoka(r);zakaziCitanje(r);
        });
        r.skoci.id='cs-skoci';r.skoci.hidden=true;
        el('sadrzaj').replaceChildren(r.lista,r.ponovi,r.skoci);
        r.unos.id='cs-tekst';
        r.unos.rows=2;r.unos.maxLength=180;
        r.unos.placeholder=t('Poruka…');
        r.unos.setAttribute('aria-label',t('Poruka do 180 znakova'));
        r.unos.dataset.zadrziIzvornoPismo='true';
        r.unos.autocomplete='off';
        r.unos.oninput=()=>{
            if(!ziv(r) || r.unos.disabled) return;
            const tekst=r.unos.value;
            if(r.nacrt.tekst!==tekst) delete r.nacrt.zahtevId;
            r.nacrt.tekst=tekst;
            if(tekst) nacrti.set(r.kljuc,r.nacrt);
            else nacrti.delete(r.kljuc);
            r.obavestenje='';
            stanjeRazgovora(r);
        };
        r.unos.onkeydown=e=>{
            if(e.key==='Enter' && !e.isComposing && !e.shiftKey){
                e.preventDefault();
                if(!e.repeat) posaljiTekst(r);
            }
        };
        r.posalji=dugme('Pošalji',()=>posaljiTekst(r));
        r.posalji.id='cs-posalji';
        el('radnje').replaceChildren(r.unos,r.posalji);
        r.lista.onscroll=()=>{
            r.prati=r.lista.scrollHeight-r.lista.scrollTop-r.lista.clientHeight<28;
            prikazSkoka(r);zakaziCitanje(r);
        };
        r.posmatrac=new ResizeObserver(()=>{
            if(!ziv(r) || r.lista.hidden) return;
            if(r.prati) r.lista.scrollTop=r.lista.scrollHeight;
            prikazSkoka(r);zakaziCitanje(r);
        });
        r.posmatrac.observe(r.lista);
        istorija(r);
    }
    function proveriRazgovor(){
        const r=razgovor;
        if(!r || !vazi()) return;
        r.lista.hidden=true;r.istorija++;r.ucitava=r.opet=false;r.pise=false;
        istorija(r);
    }
    // Identitet veze nije identitet prikaza. Čuvamo samo nameru, nikad stare poruke ili komande.
    const trajanje=15*60*1000, trag=[];
    let skriven=false, cekanje=null, proveraPovratka=null, rokNastavka, ponavljanje, bezFokusa=false;
    function belezi(dogadjaj){
        if(trag.length>=24) trag.shift();
        trag.push({dogadjaj,veza:!!Game.socket?.connected,pozadina:skriven || document.hidden});
    }
    function ukloniCekanje(){
        clearTimeout(rokNastavka);clearTimeout(ponavljanje);
        nastavak=proveraPovratka=null;
        if(cekanje){cekanje.close();cekanje.remove();cekanje=null;}
    }
    function istekao(n){
        return Date.now()>=n.do || performance.now()>=n.kraj;
    }
    function bezbedanEkran(n){
        return !igraUToku() && !Game.prekidMeca && !Game.cekanje &&
            !!document.querySelector(n.ekran) &&
            !document.querySelector('.modal-overlay.active,.door-overlay.active,#player-select-overlay.active,dialog[open]:not([data-cet-cekanje])');
    }
    function prikaziCekanje(){
        if(cekanje || !nastavak || document.hidden || skriven || bezFokusa || !bezbedanEkran(nastavak)) return;
        const d=cekanje=document.createElement('dialog');
        d.id='cet-sobe';d.dataset.cetCekanje='1';
        const h=document.createElement('h2');h.textContent=t('Privatne čet sobe');
        d.setAttribute('aria-label',h.textContent);
        d.append(h);
        opis(d,'Čekamo vezu i potvrdu profila…').setAttribute('role','status');
        d.append(dugme('Odustani',()=>{if(cekanje===d) zatvori();}));
        d.oncancel=e=>{e.preventDefault();if(cekanje===d && !skriven && !document.hidden && !bezFokusa) zatvori();};
        d.onclose=()=>{if(cekanje===d){d.remove();cekanje=null;obnoviAkoTreba();}};
        document.body.append(d);d.showModal();
    }
    function zapamti(p){
        const n=nastavak={...p,do:p.do??Date.now()+trajanje,kraj:p.kraj??performance.now()+trajanje,
            ekran:document.querySelector('#soba-prijatelja-screen.active')?'#soba-prijatelja-screen.active':'#main-menu.active'};
        rokNastavka=setTimeout(()=>{if(n===nastavak){belezi('istek');zatvori();}},Math.max(0,n.do-Date.now()));
        prikaziCekanje();
    }
    function cekaProfil(){
        return !Game.socket?.connected || !!Game.obnovaGoogleZa || Game.obnovaUToku || Game.profilPrijavljen===false;
    }
    function cekajOtvaranje(prijateljId){
        const profil=GlobalChatManager.mojPlayerId();
        if(!profil || igraUToku() || otvoreno()) return false;
        if(!nastavak) zapamti({profil,klik:true,prijateljId});
        belezi('klik');obnoviAkoTreba();
        return true;
    }
    function pauziraj(){
        if(!sesija || nastavak) return;
        if(sesija.profil!==GlobalChatManager.mojPlayerId()) return zatvori();
        if(sesija.obnova || razgovor?.obnova){
            const n=sesija.obnova || razgovor.obnova;
            skloni();
            zapamti(n);
            return;
        }
        const r=razgovor;
        const polozaj=r && !r.prati && [...r.lista.querySelectorAll('.cs-zapis')].find(
            x=>x.getBoundingClientRect().bottom>r.lista.getBoundingClientRect().top);
        const n={profil:sesija.profil,tab,direktan:direktan?.playerId,detalji:pregledSobe,izRazgovora:!!izRazgovora,
            privatnost:!!prozor.querySelector('#cs-zastita[data-podesavanja]'),
            lista:prozor.querySelector('.cs-lista')?.scrollTop || 0,
            id:r?.id,red:r?.red,clanstvo:r?.nacrt?.clanstvo,
            sidro:polozaj?{red:Number(polozaj.dataset.red),y:polozaj.getBoundingClientRect().top-r.lista.getBoundingClientRect().top}:null,
            obrazac:izbor?{ime:el('ime').value,upit:el('upit').value,izbor:[...izbor],soba:dodatna?.id,pokusaj}:null};
        skloni();
        zapamti(n);
    }
    function pozadina(stanje){
        skriven=!!stanje;
        if(skriven){
            if(sesija) belezi('pozadina');
            pauziraj();
        }else {
            if(document.hasFocus()) bezFokusa=false;
            obnoviAkoTreba();
        }
    }
    function prekidVeze(){
        belezi('prekid');proveraPovratka=null;
        ocistiZbir();
        pauziraj();
        odlozenaPoruka=null;redBroja++;broj(0);
        if(nastavak && !Game.socket?.connected) obnoviAkoTreba();
    }
    function obnoviAkoTreba(){
        const n=nastavak;
        if(!n) return;
        if(istekao(n) || n.profil!==GlobalChatManager.mojPlayerId()){
            belezi(istekao(n)?'istek':'profil');
            return zatvori();
        }
        if(document.hidden || skriven || bezFokusa) return;
        clearTimeout(ponavljanje);
        if(!bezbedanEkran(n)){
            ponavljanje=setTimeout(obnoviAkoTreba,1000);
            if(cekanje){cekanje.close();cekanje.remove();cekanje=null;}
            return;
        }
        prikaziCekanje();
        if(cekaProfil()){
            ponavljanje=setTimeout(obnoviAkoTreba,1000);
            return;
        }
        if(proveraPovratka) return;
        const veza=Game.socket,id=veza.id;
        const oznaka=proveraPovratka={};
        GlobalChatManager.zahtev('traziChatStatus',{},(greska,o)=>{
            if(n!==nastavak || oznaka!==proveraPovratka) return;
            proveraPovratka=null;
            if(istekao(n) || n.profil!==GlobalChatManager.mojPlayerId()) return zatvori();
            if(veza!==Game.socket || id!==veza.id || cekaProfil() || document.hidden || skriven ||
                bezFokusa || !bezbedanEkran(n)){
                ponavljanje=setTimeout(obnoviAkoTreba,1000);
                return;
            }
            if(greska || !o?.uspeh){
                if(['PRISTUP','SESIJA','PONOVNA_PRIJAVA','AZURIRAJ_CET'].includes(o?.kod)) return zatvori();
                clearTimeout(ponavljanje);
                ponavljanje=setTimeout(obnoviAkoTreba,3000);
                return;
            }
            const st=o.status;
            if(st?.playerId!==n.profil || (!n.klik && st.banovan)) return zatvori();
            if(n.klik){
                ukloniCekanje();
                return GlobalChatManager.zavrsiOtvaranje(n.prijateljId,false,o);
            }
            if(!st.pravilaPrihvacena || st.privatneSobe!==true) return zatvori();
            let prijatelj;
            if(n.direktan){
                const m=SobaPrijateljaManager;
                if(!m.potvrdeneVeze()){
                    clearTimeout(ponavljanje);ponavljanje=setTimeout(obnoviAkoTreba,2000);
                    m.ucitajVeze();return;
                }
                prijatelj=m.prijatelji.find(p=>p.obostrano && p.playerId===n.direktan);
                if(!prijatelj || st.umutan) return zatvori();
            }
            belezi('obnova');ukloniCekanje();
            otvori(prijatelj,n);
        });
    }
    document.addEventListener('visibilitychange',()=>pozadina(document.hidden));
    window.addEventListener('pagehide',()=>pozadina(true));
    window.addEventListener('pageshow',()=>{if(!document.hidden) pozadina(false);});
    window.addEventListener('blur',()=>{bezFokusa=true;});
    window.addEventListener('focus',()=>{bezFokusa=false;obnoviAkoTreba();});

    let vlasnikBroja=null, zbirSat, istekSat, listaSat, redZbira=0, statusSat, promeneSat;
    let potvrdaRezima=null;
    function privatniBrojac(){
        const status=GlobalChatManager.status;
        if(vlasnikBroja && status?.playerId===vlasnikBroja &&
            (status.banovan || status.pravilaPrihvacena===false || status.privatneSobe!==true)) ocistiZbir();
        return !!vlasnikBroja && vlasnikBroja===GlobalChatManager.mojPlayerId();
    }
    const pratiDetalje=()=>!!(vazi() && tab==='detalji' && !povratakNaDetalje && !slanje);
    const kartice=new WeakMap();
    function ocistiZbir(){
        for(const sat of [zbirSat,istekSat,listaSat,statusSat,promeneSat]) clearTimeout(sat);
        zbirSat=listaSat=statusSat=promeneSat=null;
        redZbira++;
        if(vlasnikBroja){
            const b=document.getElementById('meni-chat');
            if(b){b.textContent='0';b.classList.remove('nove-poruke');}
        }
        vlasnikBroja=potvrdaRezima=null;
    }
    function prikaziZbir(o,red){
        if(red!==redZbira || !Number.isInteger(o.ukupno)) return;
        const profil=GlobalChatManager.mojPlayerId(), status=GlobalChatManager.status;
        const veze=typeof SobaPrijateljaManager!=='undefined' && SobaPrijateljaManager.potvrdaVeza;
        if(status?.playerId===profil && (status.banovan || status.pravilaPrihvacena===false)) return ocistiZbir();
        if(!profil || !(o.privatneSobe===true || potvrdaRezima===profil ||
            (status?.playerId===profil && status.privatneSobe===true) ||
            (veze?.profil===profil && veze.socketId===Game.socket?.id && veze.privatneSobe===true))) return;
        const b=document.getElementById('meni-chat');
        if(!b) return;
        vlasnikBroja=profil;
        b.textContent=o.ukupno>99?'99+':String(o.ukupno);
        b.classList.toggle('nove-poruke',o.ukupno>0);
        clearTimeout(istekSat);
        if(o.istekPoruka>o.sada) istekSat=setTimeout(osveziAktivnost,o.istekPoruka-o.sada+80);
    }
    function zakaziZbir(){
        if(!zbirSat) zbirSat=setTimeout(()=>{zbirSat=null;osveziBroj();},120);
    }
    function aktivnost(red,s,sada){
        let info=red.querySelector('.cs-aktivnost');
        if(!info){
            info=document.createElement('div');info.className='cs-aktivnost';
            red.append(info);
        }
        const datum=new Date(s.aktivnost);
        const danas=new Date(sada);
        const juce=new Date(sada);
        juce.setDate(juce.getDate()-1);
        info.textContent=!s.aktivnost?t('Bez poruka'):
            datum.toDateString()===danas.toDateString()?
                [datum.getHours(),datum.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':'):
            datum.toDateString()===juce.toDateString()?t('Juče'):'';
        if(s.neprocitane>0){
            const oznaka=document.createElement('span');
            oznaka.textContent=String(s.neprocitane);
            oznaka.setAttribute('aria-label',t('Nepročitane poruke')+' '+s.neprocitane);
            info.append(oznaka);
        }
    }
    function osveziAktivnost(){
        zakaziZbir();
        if(!vazi() || tab!=='sobe' || izbor || direktan || slanje || listaSat) return;
        if(document.hidden || igraUToku()){promenaNaCekanju=true;return;}
        listaSat=setTimeout(()=>{
            listaSat=null;
            const deo=elAkoLista();
            if(!deo) return;
            const red=++redListe;
            GlobalChatManager.zahtev('chat:mojeSobe',{playerId:sesija.profil},(greska,o)=>{
                if(red!==redListe || deo!==elAkoLista() || greska || !o?.uspeh) return;
                const mapa=new Map([...deo.children].map(b=>[kartice.get(b),b]));
                if(o.sobe.length!==mapa.size || o.sobe.some(s=>!mapa.has(s.id))) return lista();
                for(const s of o.sobe) aktivnost(mapa.get(s.id),s,o.sada);
                // Pri dodiru, skrolovanju ili fokusu sačuvaj postojeći raspored komandi.
                if(!deo.scrollTop && !deo.contains(document.activeElement) && !deo.matches(':active,:hover'))
                    for(const s of o.sobe) deo.append(mapa.get(s.id));
            });
        },140);
    }
    let redListe=0,redStatusa=0;
    function elAkoLista(){
        return vazi() && !document.hidden && !igraUToku() && tab==='sobe' && !izbor && !direktan && !slanje ?
            el('sadrzaj').querySelector('.cs-lista'):null;
    }
    function statusClana(uloga,p){
        const stanje=({online:'Dostupan',zauzet:'Zauzet',offline:'Van mreže'})[p.status];
        uloga.textContent=t((p.vlasnik?'Vlasnik':'Član')+(p.ja?' · ti':stanje?' · '+stanje:''));
    }
    function osveziStatuse(){
        if(!pratiDetalje() || statusSat || document.hidden || igraUToku()) return;
        statusSat=setTimeout(()=>{
            statusSat=null;
            if(!pratiDetalje() || document.hidden || igraUToku()) return;
            const grupa=prozor.querySelector('.cs-upravljanje');
            if(!grupa) return;
            const red=++redStatusa;
            const id=pregledSobe;
            GlobalChatManager.zahtev('chat:detalji',{playerId:sesija.profil,sobaId:id},(greska,o)=>{
                if(red!==redStatusa || !pratiDetalje() || !prozor.contains(grupa) || greska || document.hidden || igraUToku()) return;
                if(!o?.uspeh || o.soba?.id!==id) return lista(o?.poruka);
                if(grupa.dataset.revizija!==String(o.soba.revizija)) return detalji(id);
                const podaci=new Map(o.soba.clanovi.map(p=>[p.oznaka,p]));
                for(const u of grupa.querySelectorAll('small')){
                    const p=podaci.get(u.dataset.oznaka);
                    if(p) statusClana(u,p);
                }
            });
        },160);
    }
    function broj(n,rok,sada) {
        clearTimeout(satBroja);
        const b=document.getElementById('meni-chat-pozivi');
        if(b) {
            b.hidden=!n;
            b.textContent=n?String(n):'';
            b.setAttribute('aria-label',t('Pozivnice za čet')+' '+(n || 0));
        }
        if(n && rok>sada) satBroja=setTimeout(osveziBroj,rok-sada+100);
    }
    function osveziBroj() {
        const veza=vezaBroja, profil=GlobalChatManager.mojPlayerId(), red=++redBroja;
        if(!veza?.connected || Game.socket!==veza || !profil) return broj(0);
        const id=veza.id, zbir=++redZbira;
        veza.timeout(8000).emit('chat:brojPoziva',{playerId:profil,protokol:28},(greska,o)=>{
            if(red!==redBroja || veza!==Game.socket || id!==veza.id || !veza.connected ||
                profil!==GlobalChatManager.mojPlayerId()) return;
            if(greska || !o?.uspeh) {
                broj(0);
                if(o?.kod==='PRISTUP' || o?.kod==='SESIJA') ocistiZbir();
                if(greska) satBroja=setTimeout(osveziBroj,15000);
                return;
            }
            prikaziZbir(o,zbir);
            broj(o.broj,o.rok,o.sada);
        });
    }
    function osveziEkran() {
        if(!vazi() || slanje || izbor) return;
        if(document.hidden || igraUToku()){promenaNaCekanju=true;return;}
        promenaNaCekanju=false;
        if(razgovor) proveriRazgovor();
        else if(odlozenaPoruka || tab==='sobe') lista();
        else if(tab==='detalji') detalji(pregledSobe);
        else pozivnice(tab);
    }
    function povezi(socket) {
        if(!socket || vezaBroja===socket) return;
        vezaBroja=socket;
        const aktivna=()=>vezaBroja===socket && Game.socket===socket;
        const ocisti=ocistiProfil;
        ocisti();
        socket.on('disconnect',()=>{if(aktivna()) prekidVeze();});
        socket.on('podaciProfila',()=>queueMicrotask(()=>{
            if(aktivna() && socket.connected) obnoviAkoTreba();
        }));
        socket.on('sinhronizacijaPrijatelja',p=>{
            if(!aktivna() || !socket.connected || !p?.playerId || p.playerId!==GlobalChatManager.mojPlayerId() ||
                (p.socketId && p.socketId!==socket.id)) return;
            if(p.privatneSobe===true && potvrdaRezima!==p.playerId){
                potvrdaRezima=p.playerId;
                if(!privatniBrojac()) zakaziZbir();
            }
        });
        socket.on('promenaDostupnosti',()=>{if(aktivna()) osveziStatuse();});
        function signal(p,citanje){
            if(!aktivna() || !socket.connected || !p?.playerId || p.playerId!==GlobalChatManager.mojPlayerId()) return;
            osveziAktivnost();
            const r=razgovor;
            if(!r || !ziv(r) || p.sobaId!==r.id || (r.nacrt && p.clanstvo!==r.nacrt.clanstvo)) return;
            if(document.hidden || igraUToku()){promenaNaCekanju=true;return;}
            if(!citanje && r.nacrt && p.red<=r.red) return;
            if(!r.novo) return istorija(r);
            if(!promeneSat) promeneSat=setTimeout(()=>{
                promeneSat=null;
                if(!ziv(r)) return;
                if(document.hidden || igraUToku()) promenaNaCekanju=true;
                else istorija(r);
            },100);
        }
        socket.on('chat:novePoruke',p=>signal(p,false));
        socket.on('chat:procitanost',p=>signal(p,true));
        socket.on('chatStatusAzuriran',status=>{
            if(!aktivna() || !status?.privatneSobe || status.playerId!==GlobalChatManager.mojPlayerId()) return;
            if(status.banovan || !status.pravilaPrihvacena){
                if(!nastavak?.klik) ocisti(true);
                else ocistiZbir();
            }
            else {potvrdaRezima=status.playerId;osveziBroj();}
        });
        socket.on('chat:promenaPoziva',p=>queueMicrotask(()=>{
            if(!aktivna() || !socket.connected || p?.playerId!==GlobalChatManager.mojPlayerId()) return;
            osveziBroj();
            if(razgovor) razgovor.osveziSve=true;
            // Tokom partije i rezultata menja se samo brojač.
            if(typeof p.poruka==='string' && p.poruka)
                odlozenaPoruka={profil:p.playerId,tekst:p.poruka};
            osveziEkran();
        }));
    }
    function ocistiProfil(trajno=false) {
        // Kompatibilnost sa ranijim resetom modula na prekinutoj vezi.
        if(!trajno && Game.socket?.connected===false && nastavak && nastavak.profil===GlobalChatManager.mojPlayerId()) return;
        trag.length=0;
        ocistiZbir();
        odlozenaPoruka=null;redBroja++;broj(0);zatvori();
    }
    function blokiraj() {
        slanje=true;
        for(const b of prozor.querySelectorAll('button:enabled')) { b.disabled=true; b.dataset.ceka='1'; }
    }
    function kartica(ime) {
        const deo=document.createElement('article');
        deo.className='cs-kartica';
        deo.append(naziv(ime));
        return deo;
    }
    function opis(deo,tekst) {
        const p=document.createElement('p');
        p.textContent=t(tekst);
        deo.append(p);
        return p;
    }
    function zakazi(o) {
        clearTimeout(rokListe);
        const rok=Math.min(...[o.rok,o.soba?.prenos?.rok,...(o.sobe||[o.soba])
            .flatMap(s=>[s?.soloRok,s?.soloRok-dan])].filter(r=>r>o.sada));
        if(Number.isFinite(rok)) rokListe=setTimeout(osveziEkran,Math.min(2147483647,rok-o.sada+100));
    }
    function krajAkcije(o) {
        slanje=false;
        if(o.uspeh) osveziBroj();
        return o.poruka || ({prihvacena:'Pridružio si se sobi.',odbijena:'Pozivnica je odbijena.',
            povucena:'Pozivnica je povučena.'}[o.stanje] || 'Promena nije potvrđena.');
    }
    function odgovori(p,akcija,deo) {
        if(!vazi() || slanje || !prozor.contains(deo)) return;
        blokiraj();
        poruka('Čekamo potvrdu…');
        posalji('chat:odgovori',{pozivId:p.id,akcija},o=>{
            const tekst=krajAkcije(o);
            if(o.stanje==='prihvacena') lista(tekst);
            else pozivnice(tab,tekst);
        });
    }
    function pozivnice(vrsta='primljene',obavestenje='') {
        if(!vazi() || slanje) return;
        clearInterval(sat);clearTimeout(rokListe);
        tab=vrsta;
        const deo=el('sadrzaj'),radnje=el('radnje');
        el('naslov').textContent=t('Pozivnice za čet');
        deo.replaceChildren();
        radnje.replaceChildren(dugme('Moje sobe',()=>lista()));
        poruka('Učitavamo pozivnice…');
        posalji('chat:pozivnice',{},o=>{
            if(!o.uspeh){
                poruka(o.poruka || 'Pozivnice nisu učitane.');
                radnje.append(dugme('Pokušaj ponovo',()=>pozivnice(vrsta)));
                return;
            }
            broj(o.broj,o.rok,o.sada);
            zakazi(o);
            const tabs=document.createElement('div');
            tabs.className='cs-komande';
            for(const [ime,oznaka] of [['primljene','Primljene'],['poslate','Poslate']]){
                const b=dugme(oznaka+' ('+o[ime].length+')',()=>pozivnice(ime));
                b.setAttribute('aria-pressed',String(vrsta===ime));
                tabs.append(b);
            }
            const redovi=document.createElement('div');
            redovi.className='cs-lista';
            deo.append(tabs,redovi);
            const vremena=[];
            for(const p of o[vrsta]){
                const red=kartica(p.naziv);
                if(vrsta==='primljene'){
                    opis(red,'Vlasnik · ').append(naziv(p.vlasnik));
                    const clanovi=opis(red,'Članovi '+p.clanova+'/5 · ');
                    p.clanovi.forEach((ime,i)=>{if(i)clanovi.append(', ');clanovi.append(naziv(ime));});
                } else opis(red,'Pozvan · ').append(naziv(p.primalac));
                const vreme=document.createElement('time');
                vremena.push({vreme,rok:p.rok});
                const komande=document.createElement('div');
                komande.className='cs-komande';
                if(vrsta==='primljene'){
                    const da=dugme('Prihvati',()=>odgovori(p,'prihvati',red));
                    da.className='cs-prihvati';
                    komande.append(dugme('Odbij',()=>odgovori(p,'odbij',red)),da);
                } else komande.append(dugme('Povuci',()=>odgovori(p,'povuci',red)));
                red.append(vreme,komande);
                redovi.append(red);
            }
            const pocetak=performance.now();
            const odbroj=()=>{
                for(const {vreme,rok} of vremena){
                    const preostalo=Math.max(0,Math.ceil((rok-o.sada-performance.now()+pocetak)/1000));
                    vreme.textContent=t('Preostalo ')+[Math.floor(preostalo/3600),Math.floor(preostalo/60)%60,
                        preostalo%60].map(v=>String(v).padStart(2,'0')).join(':');
                }
            };
            if(vremena.length){odbroj();sat=setInterval(odbroj,1000);}
            poruka(obavestenje || (!o[vrsta].length?'Nema pozivnica na čekanju.':''));
        });
    }
    function direktno(s,red) {
        if(!vazi() || slanje || !direktan || !prozor.contains(red)) return;
        if(pokusaj?.sobaId!==s.id) pokusaj={sobaId:s.id,zahtevId:crypto.randomUUID()};
        blokiraj();
        poruka('Šaljemo pozivnicu…');
        posalji('chat:pozovi',{...pokusaj,pozvani:[direktan.playerId]},o=>{
            slanje=false;
            if(o.uspeh) return lista('Pozivnica je poslata.');
            if(o.kod==='PONOVI'){
                for(const b of prozor.querySelectorAll('button[data-ceka]')) b.disabled=false;
                poruka(o.poruka);
            } else lista(o.poruka);
        });
    }
    function zatvori() {
        belezi('izlaz');
        ukloniCekanje();nacrti.clear();skloni();
    }
    function skloni() {
        krajRazgovora();izRazgovora=null;
        clearTimeout(rokNastavka);
        clearInterval(sat);clearTimeout(rokListe);
        document.removeEventListener('visibilitychange',povratak);
        pregledSobe=null;
        promenaNaCekanju=povratakNaDetalje=false;
        direktan=dodatna=null;
        tab='sobe';
        zahtev++;
        sesija = izbor = pokusaj = null;
        slanje = false;
        if (prozor) {
            prozor.querySelector('#cs-zastita')?.close();
            prozor.close();
            prozor.remove();
            prozor = null;
        }
    }
    function dugme(naziv, fn) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = t(naziv);
        b.onclick = fn;
        return b;
    }
    function naziv(ime) {
        const b = document.createElement('bdi');
        b.dataset.zadrziIzvornoPismo = 'true';
        b.textContent = ime;
        return b;
    }
    function poruka(tekst) { el('poruka').textContent = t(tekst); }
    function posalji(dogadjaj,paket,odgovor) {
        const red = ++zahtev;
        if (!vazi()) return zatvori();
        GlobalChatManager.zahtev(dogadjaj,{...paket,playerId:sesija.profil},(greska,o) => {
            if (red !== zahtev || !vazi()) return;
            if (o?.kod === 'PRISTUP' || o?.kod === 'SESIJA') return zatvori();
            odgovor(!greska && o ? o : {uspeh:false,kod:'PONOVI',poruka:'Nema potvrde. Pokušaj ponovo.'});
        });
    }
    function nazad() {
        if (slanje) return;
        if(tab==='detalji' && povratakNaDetalje) return detalji(pregledSobe);
        if(tab==='detalji' && izRazgovora) return otvoriRazgovor(izRazgovora.id,izRazgovora.ime);
        if(razgovor) nacrti.delete(razgovor.kljuc);
        if (izbor || tab!=='sobe') lista();
        else zatvori();
    }
    function otvori(prijatelj,n) {
        if(nastavak){
            if(cekaProfil() || igraUToku() || skriven || document.hidden) return;
            zatvori(); // Ručno otvaranje ima prednost nad ranijim pokušajem.
        }
        if (otvoreno() || !Game.socket?.connected || GlobalChatManager.status?.privatneSobe !== true) return;
        direktan=prijatelj?.playerId ? {playerId:prijatelj.playerId,ime:prijatelj.ime} : null;
        sesija = {veza:Game.socket,id:Game.socket.id,profil:GlobalChatManager.mojPlayerId(),br:GlobalChatManager.sesija};
        prozor = document.createElement('dialog');
        prozor.id = 'cet-sobe';
        prozor.setAttribute('aria-labelledby','cs-naslov');
        prozor.innerHTML = '<h2 id="cs-naslov"></h2><section id="cs-sadrzaj"></section>' +
            '<p id="cs-poruka" role="status"></p><footer id="cs-radnje"></footer>';
        document.body.append(prozor);
        const otvoreni=prozor;
        prozor.onclose=()=>{
            // Neočekivano zatvaranje WebView dijaloga ne sme izgubiti prikaz.
            if(prozor!==otvoreni || otvoreni.open) return;
            belezi('dijalog');pauziraj();obnoviAkoTreba();
        };
        prozor.oncancel = e => {
            e.preventDefault();
            if(document.hidden || skriven || bezFokusa) return;
            if (prozor?.contains(document.activeElement) && document.activeElement.matches('input,textarea')) document.activeElement.blur();
            else nazad();
        };
        document.addEventListener('visibilitychange',povratak);
        prozor.showModal();
        if(n?.id){
            rokNastavka=setTimeout(()=>{
                if(razgovor?.obnova===n) zatvori();
            },Math.max(0,n.do-Date.now()));
            return otvoriRazgovor(n.id,'',n);
        }
        if(n?.tab==='detalji' && n.detalji){
            if(n.izRazgovora) izRazgovora={id:n.detalji,ime:''};
            return detalji(n.detalji);
        }
        if(['primljene','poslate'].includes(n?.tab)) return pozivnice(n.tab);
        if(n?.obrazac || n?.privatnost){
            sesija.obnova=n;
            rokNastavka=setTimeout(()=>{if(sesija?.obnova===n) zatvori();},Math.max(0,n.do-Date.now()));
        }
        lista('',n);
    }
    function lista(obavestenje='',obnova=sesija?.obnova) {
        krajRazgovora();izRazgovora=null;
        if (!vazi()) return zatvori();
        clearInterval(sat);clearTimeout(rokListe);
        tab='sobe';
        pregledSobe=null;
        promenaNaCekanju=povratakNaDetalje=false;
        dodatna=izbor=pokusaj=null;
        slanje=false;
        el('naslov').textContent = t(direktan?'Izaberi čet sobu':'Moje čet sobe');
        const deo = el('sadrzaj'), radnje = el('radnje');
        deo.replaceChildren();
        radnje.replaceChildren(dugme('Nazad',nazad));
        poruka('Učitavamo sobe…');
        const zbir=direktan?null:++redZbira;
        posalji('chat:mojeSobe',direktan?{prijateljId:direktan.playerId}:{},o=>{
            if (!o.uspeh) {
                poruka(o.poruka || 'Lista nije učitana.');
                radnje.append(dugme('Pokušaj ponovo',()=>lista('',obnova)));
                return;
            }
            zakazi(o);
            sesija.obnova=null;
            clearTimeout(rokNastavka);
            if(!direktan){
                const aktivne=new Set(o.sobe.map(s=>kljucNacrta(sesija.profil,s.id)));
                for(const k of nacrti.keys()) if(!aktivne.has(k)) nacrti.delete(k);
            }
            if (direktan) deo.append(naziv(direktan.ime));
            else {
                broj(o.broj,o.rok,o.sada);
                prikaziZbir(o,zbir);
                const pozivi=dugme('Pozivnice ('+(o.broj||0)+')',()=>pozivnice());
                pozivi.id='cs-pozivnice';
                deo.append(pozivi);
                if(typeof CetZastita!=='undefined') deo.append(CetZastita.podesavanja());
            }
            const redovi=document.createElement('div');
            redovi.className='cs-lista';
            const grupe=direktan ? [['Moje sobe',o.sobe.filter(s=>!s.zajednicka && s.moja)],
                ['Zajedničke sobe',o.sobe.filter(s=>s.zajednicka)]] : [['',o.sobe]];
            for(const [naslov,sobe] of grupe){
                if(naslov && sobe.length) opis(redovi,naslov).className='cs-grupa';
                for(const s of sobe){
                    const red=kartica(s.naziv);
                    opis(red,(s.moja?'Vlasnik':'Član')+' · '+s.clanova+'/5');
                    kartice.set(red,s.id);
                    if(!direktan && Number.isInteger(s.neprocitane)) aktivnost(red,s,o.sada);
                    upozorenje(red,s,o.sada);
                    if(!direktan){
                        const otvori=dugme('Razgovor',()=>{
                            if(prozor?.contains(red)) otvoriRazgovor(s.id,s.naziv);
                        });
                        otvori.className='cs-otvori';
                        red.append(otvori);
                        const b=dugme(s.moja?'Upravljaj':'Članovi',()=>{
                            if(vazi() && !slanje && prozor.contains(red) && !igraUToku()) detalji(s.id);
                        });
                        b.className='cs-detalji';
                        red.append(b);
                    }
                    if(s.moja && !s.zajednicka){
                        if(s.ceka) opis(red,'Pozivnica čeka odgovor.');
                        else if(s.slobodna===0) opis(red,'Sva mesta su zauzeta.');
                        else if(s.pozivanje){
                            const b=dugme(direktan?'Pozovi':'Pozovi prijatelje',()=>{
                                if(!slanje && vazi() && prozor.contains(red)){
                                    if(direktan) direktno(s,red);
                                    else obrazac(s);
                                }
                            });
                            b.className='cs-pozovi';
                            red.append(b);
                        }
                    }
                    redovi.append(red);
                }
            }
            deo.append(redovi);
            const vest=odlozenaPoruka?.profil===sesija.profil ? odlozenaPoruka.tekst : '';
            odlozenaPoruka=null;
            poruka(vest || obavestenje || o.razlog || (!o.sobe.length ? 'Još nemaš čet sobe.' : ''));
            const nova = dugme('Napravi sobu',()=>obrazac());
            nova.disabled = !o.moze;
            radnje.append(nova);
            if(obnova?.lista) redovi.scrollTop=obnova.lista;
            if(obnova?.privatnost && typeof CetZastita!=='undefined') CetZastita.otvoriPodesavanja();
            const f=obnova?.obrazac;
            if(f && !istekao(obnova) && !GlobalChatManager.status?.umutan){
                const s=f.soba && o.sobe.find(x=>x.id===f.soba && x.moja && x.pozivanje && !x.ceka && x.slobodna>0);
                if(f.soba?s:o.moze) obrazac(s,f);
                else poruka('Proveri stanje sobe i pozivnica pre novog pokušaja.');
            }
        });
    }
    function obrazac(soba,f) {
        if (!vazi()) return;
        clearTimeout(rokListe);
        dodatna=soba;
        izbor = new Set(direktan?[direktan.playerId]:[]);
        const deo = el('sadrzaj');
        el('naslov').textContent = t(dodatna?'Pozovi prijatelje':'Nova čet soba');
        deo.innerHTML = '<label for="cs-ime"><span></span><small id="cs-duzina"></small></label>' +
            '<input id="cs-ime" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="30">' +
            '<label for="cs-upit"><span></span><small id="cs-broj"></small></label>' +
            '<input id="cs-upit" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" ' +
            'autocorrect="off" autocapitalize="none" spellcheck="false" maxlength="40">' +
            '<div id="cs-prijatelji" class="cs-lista"></div>';
        deo.querySelector('label[for="cs-ime"] span').textContent = t('Naziv sobe');
        deo.querySelector('label[for="cs-upit"] span').textContent = t('Izaberi prijatelje');
        el('upit').placeholder = t('Pretraži prijatelje…');
        for (const polje of [el('ime'),el('upit')]) polje.onkeydown = e => {
            if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); polje.blur(); }
        };
        el('ime').oninput = () => { poruka(''); provera(); };
        el('upit').oninput = () => { osveziPrijatelje(); el('prijatelji').scrollTop=0; };
        if(dodatna) {
            el('ime').value=dodatna.naziv;
            el('ime').readOnly=true;
        }
        const napravi = dugme(dodatna?'Pozovi':'Napravi',sacuvaj);
        napravi.id = 'cs-napravi';
        el('radnje').replaceChildren(dugme('Odustani',nazad),napravi);
        poruka('Pozivnice važe 24 sata. Prijatelji postaju članovi tek po prihvatanju.');
        if(f){
            if(!dodatna) el('ime').value=f.ime;
            el('upit').value=f.upit;
            izbor=new Set(f.izbor.slice(0,dodatna?.slobodna || 4));
            pokusaj=f.pokusaj;
            if(pokusaj) poruka('Proveri stanje pre ponovnog slanja.');
        }
        osveziPrijatelje();
        SobaPrijateljaManager.ucitajVeze();
        if(!f) el(dodatna?'upit':'ime').focus();
    }
    function provera() {
        const ime = el('ime').value;
        el('duzina').textContent = Array.from(ime).length + '/30';
        el('broj').textContent = izbor.size + '/' + (dodatna?.slobodna || 4);
        const greska = !dodatna && NazivCetSobe.proveri(ime).greska;
        el('napravi').disabled = slanje || !izbor.size || !!greska || !SobaPrijateljaManager.potvrdeneVeze();
        if (ime && greska) poruka(greska);
        for (const polje of prozor.querySelectorAll('input,#cs-radnje button:first-child')) polje.disabled = slanje;
    }
    function osveziPrijatelje() {
        if (!izbor || !vazi() || slanje) return;
        const m = SobaPrijateljaManager, lista = el('prijatelji'), vrh = lista.scrollTop;
        lista.replaceChildren();
        if (!m.potvrdeneVeze()) {
            lista.textContent = t(m.stanjeListe || 'Učitavamo prijatelje…');
            if (m.stanjeListe) lista.append(dugme('Osveži',()=>m.ucitajVeze()));
            return provera();
        }
        const svi = m.prijatelji.filter(p=>p.obostrano === true && p.playerId && p.playerId!==sesija.profil && !dodatna?.izuzmi?.includes(p.playerId))
            .sort(m.poredakPoziva);
        const ids = new Set(svi.map(p=>p.playerId));
        for (const id of izbor) if (!ids.has(id)) {
            izbor.delete(id);
            poruka('Lista prijatelja se promenila. Proveri izbor.');
        }
        const prikaz = PretragaNadimka.filtriraj(svi,el('upit').value);
        if (!prikaz.length) lista.textContent = t(svi.length ? 'Nema rezultata.' : 'Dodaj bar jednog obostranog prijatelja.');
        for (const p of prikaz) {
            const b = dugme('',()=>{
                if (!vazi() || slanje || !lista.contains(b) || !m.potvrdeneVeze()) return;
                if (izbor.has(p.playerId)) izbor.delete(p.playerId);
                else if (izbor.size<(dodatna?.slobodna || 4)) izbor.add(p.playerId);
                osveziPrijatelje();
                [...lista.children].find(red=>red.dataset.oznaka===p.oznaka)?.focus({preventScroll:true});
            });
            b.className = 'cs-red';
            if (p.oznaka) b.dataset.oznaka=p.oznaka;
            b.setAttribute('aria-pressed',String(izbor.has(p.playerId)));
            b.disabled = slanje || (izbor.size>=(dodatna?.slobodna || 4) && !izbor.has(p.playerId));
            b.append(naziv(p.ime),izbor.has(p.playerId)?'✓':'+');
            lista.append(b);
        }
        lista.scrollTop = vrh;
        provera();
    }
    function sacuvaj() {
        if (!vazi() || slanje || el('napravi').disabled) return;
        const naziv = NazivCetSobe.proveri(el('ime').value).naziv;
        const pozvani = [...izbor].sort();
        const kljuc = JSON.stringify([naziv,pozvani]);
        if (pokusaj?.kljuc!==kljuc) pokusaj={kljuc,zahtevId:crypto.randomUUID()};
        slanje=true;
        provera();
        poruka(dodatna?'Šaljemo pozivnice…':'Čuvamo sobu…');
        const podaci=dodatna?{sobaId:dodatna.id}:{naziv};
        posalji(dodatna?'chat:pozovi':'chat:napraviSobu',{...podaci,pozvani,zahtevId:pokusaj.zahtevId},o=>{
            slanje=false;
            if (o.uspeh) return lista(dodatna?'Pozivnice su poslate.':'Soba je napravljena. Pozivnice su sačuvane.');
            osveziPrijatelje();
            poruka(o.poruka || 'Soba nije sačuvana.');
            if (o.kod==='IZBOR') SobaPrijateljaManager.ucitajVeze();
        });
    }
    // Globalni čet traži osveženje liste kada se promeni pravo pisanja.
    function osveziListu(){
        if(razgovor) proveriRazgovor();
        else lista();
    }
    return {pozadina,obnoviAkoTreba,cekaProfil,cekajOtvaranje,dijagnostika:()=>trag.map(x=>({...x})),pratiDetalje,privatniBrojac,otvori,otvoreno,zatvori,lista:osveziListu,osveziPrijatelje,povezi,ocistiProfil};
})();
