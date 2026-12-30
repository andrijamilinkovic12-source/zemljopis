// Otvara se samo na potvrdu izolovanog servera. Podaci ostaju u tekućoj sesiji.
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
        if(!document.hidden && !igraUToku() && promenaNaCekanju && vazi()) {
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
                uloga.textContent=t((p.vlasnik?'Vlasnik':'Član')+(p.ja?' · ti':''));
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
        const id=veza.id;
        veza.timeout(8000).emit('chat:brojPoziva',{playerId:profil},(greska,o)=>{
            if(red!==redBroja || veza!==Game.socket || id!==veza.id || !veza.connected ||
                profil!==GlobalChatManager.mojPlayerId()) return;
            if(greska || !o?.uspeh) {
                broj(0);
                if(greska) satBroja=setTimeout(osveziBroj,15000);
                return;
            }
            broj(o.broj,o.rok,o.sada);
        });
    }
    function osveziEkran() {
        if(!vazi() || slanje || izbor) return;
        if(document.hidden || igraUToku()){promenaNaCekanju=true;return;}
        promenaNaCekanju=false;
        if(odlozenaPoruka || tab==='sobe') lista();
        else if(tab==='detalji') detalji(pregledSobe);
        else pozivnice(tab);
    }
    function povezi(socket) {
        if(!socket || vezaBroja===socket) return;
        vezaBroja=socket;
        const aktivna=()=>vezaBroja===socket && Game.socket===socket;
        const ocisti=ocistiProfil;
        ocisti();
        socket.on('disconnect',()=>{if(aktivna()) ocisti();});
        socket.on('chatStatusAzuriran',status=>{
            if(!aktivna() || !status?.privatneSobe || status.playerId!==GlobalChatManager.mojPlayerId()) return;
            if(status.banovan || !status.pravilaPrihvacena) ocisti();
            else osveziBroj();
        });
        socket.on('chat:promenaPoziva',p=>queueMicrotask(()=>{
            if(!aktivna() || !socket.connected || p?.playerId!==GlobalChatManager.mojPlayerId()) return;
            osveziBroj();
            // Tokom partije i rezultata menja se samo brojač.
            if(typeof p.poruka==='string' && p.poruka)
                odlozenaPoruka={profil:p.playerId,tekst:p.poruka};
            osveziEkran();
        }));
    }
    function ocistiProfil() { odlozenaPoruka=null; redBroja++; broj(0); zatvori(); }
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
        if (izbor || tab!=='sobe') lista();
        else zatvori();
    }
    function otvori(prijatelj) {
        if (otvoreno() || !Game.socket?.connected || GlobalChatManager.status?.privatneSobe !== true) return;
        direktan=prijatelj?.playerId ? {playerId:prijatelj.playerId,ime:prijatelj.ime} : null;
        sesija = {veza:Game.socket,id:Game.socket.id,profil:GlobalChatManager.mojPlayerId(),br:GlobalChatManager.sesija};
        prozor = document.createElement('dialog');
        prozor.id = 'cet-sobe';
        prozor.setAttribute('aria-labelledby','cs-naslov');
        prozor.innerHTML = '<h2 id="cs-naslov"></h2><section id="cs-sadrzaj"></section>' +
            '<p id="cs-poruka" role="status"></p><footer id="cs-radnje"></footer>';
        document.body.append(prozor);
        prozor.oncancel = e => {
            e.preventDefault();
            if (prozor?.contains(document.activeElement) && document.activeElement.matches('input')) document.activeElement.blur();
            else nazad();
        };
        document.addEventListener('visibilitychange',povratak);
        prozor.showModal();
        lista();
    }
    function lista(obavestenje='') {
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
        posalji('chat:mojeSobe',direktan?{prijateljId:direktan.playerId}:{},o=>{
            if (!o.uspeh) {
                poruka(o.poruka || 'Lista nije učitana.');
                radnje.append(dugme('Pokušaj ponovo',()=>lista()));
                return;
            }
            zakazi(o);
            if (direktan) deo.append(naziv(direktan.ime));
            else {
                broj(o.broj,o.rok,o.sada);
                const pozivi=dugme('Pozivnice ('+(o.broj||0)+')',()=>pozivnice());
                pozivi.id='cs-pozivnice';
                deo.append(pozivi);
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
                    upozorenje(red,s,o.sada);
                    if(!direktan){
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
        });
    }
    function obrazac(soba) {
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
        osveziPrijatelje();
        SobaPrijateljaManager.ucitajVeze();
        el(dodatna?'upit':'ime').focus();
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
    return {otvori,otvoreno,zatvori,lista,osveziPrijatelje,povezi,ocistiProfil};
})();
