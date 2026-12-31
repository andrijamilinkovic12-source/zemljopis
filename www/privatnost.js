'use strict';
const Privatnost = (() => {
    const spoljna = document.body.hasAttribute('data-brisanje');
    const okvir=document.createElement(spoljna?'main':'dialog');
    okvir.id='privatnost-panel';
    okvir.setAttribute('aria-label','Nalog i privatnost');
    document.body.append(okvir);
    const naslov=document.createElement('h2'), opis=document.createElement('p'), deo=document.createElement('div'),
        poruka=document.createElement('p'), kraj=document.createElement('button');
    poruka.setAttribute('role','status');
    kraj.textContent='Zatvori';
    okvir.append(naslov,opis,deo,poruka);
    if(!spoljna) okvir.append(kraj);
    let veza, profil, vlasnik, verzija=0, aktivno=false, zavrsava=false;
    // Čuvaj samo izvorne natpise tekućeg koraka. Promena pisma ne ponavlja zahtev.
    let cir = false, statusVerzija = 0;
    const natpisi = new Map();
    function natpis(el, tekst, atribut = 'textContent') {
        if (spoljna) natpisi.set(el, {tekst, atribut});
        el[atribut] = cir ? SrpskoPismo.prikaz(tekst) : tekst;
    }
    function promeniPismo(ukljuceno) {
        if (!spoljna) return;
        cir = ukljuceno;
        okvir.setAttribute('aria-label', cir ? 'Налог и приватност' : 'Nalog i privatnost');
        for (const [el, {tekst, atribut}] of natpisi) {
            if (okvir.contains(el)) natpis(el, tekst, atribut);
            else natpisi.delete(el);
        }
    }
    function status(tekst) {
        statusVerzija++;
        natpis(poruka, tekst);
    }
    const aktivan=()=>spoljna || (profil && profil.playerId===vlasnik &&
        profil===PodesavanjaManager.postavke && veza===Game.socket);
    function reset() {
        verzija++;
        aktivno=kraj.disabled=deo.inert=false;
        deo.replaceChildren();
        opis.textContent=''; status('');
        if(!spoljna) { okvir.close(); profil=null; vlasnik=null; veza=null; }
    }
    let podstranica=false;
    kraj.setAttribute('data-nazad-zvuk','');
    kraj.onclick=reset;
    function povratakUMeni() {
        if (!podstranica || zavrsava) return;
        meni();
        window.Zvuci?.potvrdiPovratak?.();
    }
    okvir.oncancel=e=>{
        e.preventDefault();
        if(aktivno || zavrsava) return;
        if(podstranica && aktivan()) povratakUMeni();
        else reset();
    };
    function ekran(n,t) {
        podstranica=true;
        natpisi.clear();
        natpis(naslov,n);
        status('');
        if (Array.isArray(t)) {
            const ime = document.createElement('bdi');
            ime.setAttribute('data-zadrzi-izvorno-pismo','true');
            ime.textContent=t[1];
            const pre=document.createElement('span'), posle=document.createElement('span');
            natpis(pre,t[0]); natpis(posle,t[2]);
            opis.replaceChildren(pre,ime,posle);
        } else natpis(opis,t);
        deo.replaceChildren();
    }
    function dugme(ime,fn,opasno=false) {
        const b=document.createElement('button');
        b.type='button'; natpis(b,ime);
        if(fn===povratakUMeni) b.setAttribute('data-nazad-zvuk','');
        if(opasno) b.className='oprez';
        b.onclick=()=>radi(fn);
        deo.append(b);
    }
    async function radi(fn) {
        if(aktivno || !aktivan()) return;
        const v=verzija;
        aktivno=kraj.disabled=deo.inert=true;
        status('Sačekaj…');
        const cekanje=statusVerzija;
        try { await fn(); if(v===verzija && cekanje===statusVerzija) status(''); }
        catch(e){ if(v===verzija) status(e?.otkazano ? 'Potvrda je otkazana.' : e?.poruka || 'Zahtev nije potvrđen. Proveri vezu i prijavu pa pokušaj ponovo.'); }
        finally { if(v===verzija) aktivno=kraj.disabled=deo.inert=false; }
    }
    function zahtev(radnja,p={}) {
        const v=verzija, s=veza;
        return new Promise((resolve,reject)=>{
            if(!s?.connected || !aktivan()) return reject();
            const timer=setTimeout(reject,25000);
            s.timeout(24000).emit('privatnost',{radnja,playerId:profil?.playerId,...p},(e,r)=>{
                clearTimeout(timer);
                if(e || v!==verzija || !aktivan() || r?.uspeh!==true) return reject(r);
                resolve(r);
            });
        });
    }
    function nazad(){ dugme('Odustani',spoljna?web:povratakUMeni); }
    function proveriRad() {
        if(spoljna) return;
        if (!aktivan()) throw Error();
        const s=SinhronizacijaManager, d=DnevniIzazovManager, t=TokeniManager, put=KvartalniNivoManager;
        const id=profil.playerId;
        if (!id || (s.playerId && s.playerId!==id) || PodesavanjaManager.proveraGosta ||
           PodesavanjaManager.izmena || PodesavanjaManager.odjavaUToku || GoogleAuthManager.povezivanjeUToku ||
           s.zahtev || s.primenaUToku || Game.prijavaProfilaUToku || Game.obnovaUToku ||
           KvizManager.mecUToku || KvizManager.cekanjeUToku || Game.cekanje || Game.trazenjeSobe ||
           Game.aktivniPozivSobe || Game.rundaUToku || Game.onlineMec || Game.naplataSoloUToku ||
           put.slanjeUToku || (typeof SobaPrijateljaManager!=='undefined' &&
               (SobaPrijateljaManager.obrada?.size || SobaPrijateljaManager.brisanjeUToku?.size)))
            throw {poruka:'Sačekaj završetak aktivne operacije.'};
        if (d.ucitavanje || d.izazovUToku || d.zavrsavanjeUToku || d.potvrdaUToku ||
            (d.dnevniPodaci?.status==='u_toku' && !d.dnevniPodaci.odigrano &&
             Number(d.dnevniPodaci.rokAt)+10000 >= (d.sadaServer?.() ?? Date.now())))
            throw {poruka:'Sačekaj završetak Dnevnog i potvrdu rezultata.'};
        if (d.x2PreuzimanjeUToku || Game.bonusMeca?.uToku || t.reklamaUToku || t.upisNagrade ||
            t.proveraReklame || t.oporavlja || t.nagrade(id).length || t.izmeneNagrada?.get(id)?.size ||
            localStorage.getItem('zemljopis_nagrade_'+id+'_osteceno')!=null ||
            (typeof sessionStorage!=='undefined' && sessionStorage.getItem('zemljopis_ceka_oglas_'+id)))
            throw {poruka:'Prvo dovrši oglas i proveri da li su sve nagrade potvrđene.'};
        const red=s.procitajRed(s.kljucReda(id));
        const proveraPuta=localStorage.getItem('zemljopis_put_provera_'+id);
        if (red.poslato?.napredak?.operacije?.length || red.nacrt?.operacije?.length ||
            (proveraPuta && proveraPuta!=='[]') ||
            localStorage.getItem('zemljopis_solo_'+id) || localStorage.getItem('zemljopis_solo_'+id+'_priprema') ||
            put.dogadjajiNaCekanju?.length || put.redBlokiran || put.redOstecen?.(id) || s.redOstecen?.(id))
            throw {poruka:'Prvo proveri nezavršenu partiju, kupovinu ili slanje napretka.'};
    }
    async function potvrde(dokaz) {
        proveriRad();
        const r=await zahtev('pocni',dokaz);
        ekran('Brisanje naloga · 1/2',['Profil „',r.ime,'“, spojeni profili gostiju, napredak, kupljeni predmeti i prijateljstva biće trajno obrisani. Zasebni profili i sam Google nalog ostaju. Arhivski rezultati ostaju bez imena.']);
        if(r.privatneSobe){
            const upozorenje=document.createElement('p');
            natpis(upozorenje,'Pre brisanja možeš preneti vlasništvo u detaljima sobe. Sobe bez potvrđenog novog vlasnika biće zatvorene. Članstva i pozivnice se ukidaju.');
            opis.append(upozorenje);
            if(!spoljna) dugme('Upravljaj sobama',()=>{ reset(); GlobalChatManager.proveriIPrikazi(); });
        }
        nazad();
        dugme('Želim da obrišem ovaj profil',async()=>{
            proveriRad();
            const x=await zahtev('potvrdi',{id:r.id,potvrda:true});
            ekran('Poslednja potvrda · 2/2',['Profil „',r.ime,'“ biće odmah trajno obrisan. Brisanje ne možeš poništiti. Gube se i neposlate izmene. Ograničenje ponovne registracije traje 24 sata. Važi za isti Google nalog ili za registraciju gosta na istom uređaju. Radi zaštite od ponavljanja čuvaju se samo kontrolni otisci za ovu proveru (24 sata) i opozvani pristup profilu gosta (90 dana).']);
            nazad();
            dugme('Trajno obriši nalog',async()=>{
                proveriRad();
                const odgovor=await zahtev('obrisi',{id:x.id,potvrda:true});
                if(spoljna) ekran('Nalog je obrisan','Ukloni lokalne kopije sa drugih uređaja koji su bili van mreže.');
                else if (!Array.isArray(odgovor.ids) || !odgovor.ids.includes(profil.playerId))
                    throw {poruka:'Brisanje ovog profila nije potvrđeno. Proveri prijavu.'};
                else await ukloni(odgovor.ids,true);
            },true);
        },true);
    }
    function ocisti(skladiste,ids,stari) {
        let uspeh=true;
        function brisi(k,uslov) {
            try {
                if(uslov && !uslov(skladiste.getItem(k))) return;
                skladiste.removeItem(k);
                if(skladiste.getItem(k)!=null) uspeh=false;
            }
            catch { uspeh=false; }
        }
        for(const id of ids) {
            for(const prefiks of ['izmene_v2','kvartal_cekanje','kvartal_poslato','put_provera','chat_utisani_v1',
                'nagrade','povrat','solo','tabla_solo','tabla_multi','tabla_prijatelji'])
                brisi('zemljopis_'+prefiks+'_'+id);
            for (const red of ['nagrade','izmene_v2','kvartal_cekanje','kvartal_poslato','put_provera'])
                brisi('zemljopis_'+red+'_'+id+'_osteceno');
            brisi('dnevni-odgovori_'+id);
            try {
                if(typeof TokeniManager!=='undefined') TokeniManager.zaboraviNagrade?.(id);
                if(typeof sessionStorage!=='undefined') {
                    sessionStorage.removeItem('dnevni-odgovori_'+id);
                    sessionStorage.removeItem('zemljopis_ceka_oglas_'+id);
                }
            }
            catch { uspeh=false; }
            brisi('zemljopis_solo_'+id+'_priprema');
            brisi('zemljopis_chat_utisani_v1_'+id+'_imena');
            brisi('cet-utisani-27-'+id);
            if(typeof CetZastita!=='undefined') CetZastita.obrisi(id);
        }
        try {
            const vlasnik=skladiste.getItem('zemljopis_gost_vlasnik');
            const aktivni=typeof PodesavanjaManager!=='undefined' && PodesavanjaManager.postavke;
            const zasticen=aktivni?.playerId && !ids.includes(aktivni.playerId) && aktivni.profilTip!=='google'
                ? aktivni.profilKljuc : null;
            const kljuc=vlasnik ? (ids.includes(vlasnik) && skladiste.getItem('zemljopis_gost_kljuc'))
                : (stari.profilTip!=='google' && stari.profilKljuc);
            if(kljuc && kljuc!==zasticen) {
                for(const k of ['zemljopis_gost_ceka','zemljopis_gost_kljuc']) brisi(k,v=>v===kljuc);
            }
            if(uspeh) brisi('zemljopis_gost_vlasnik',v=>ids.includes(v));
        } catch { uspeh=false; }
        brisi('zemljopis_google_odluka',v=>v && ids.includes(JSON.parse(v).playerId));
        brisi('zemljopis_postavke',v=>v && ids.includes(JSON.parse(v).playerId));
        return uspeh;
    }
    // Pozivalac prethodno potvrđuje brisanje baš ovog profila na serveru.
    function ocistiObrisaniProfil(id) {
        if(typeof id!=='string' || !id.trim() || id.length>100) return false;
        try {
            const p=typeof PodesavanjaManager!=='undefined' && PodesavanjaManager.postavke;
            const zapis=p?.playerId===id?p:JSON.parse(localStorage.getItem('zemljopis_postavke')||'null');
            return ocisti(localStorage,[id],zapis?.playerId===id?zapis:{});
        } catch { return false; }
    }
    async function ukloni(ids,trajno) {
        const pm=PodesavanjaManager, stari=pm.postavke;
        if(zavrsava || !stari.playerId || !Array.isArray(ids) || !ids.includes(stari.playerId)) return false;
        zavrsava=true;
        reset();
        try {
            const ishod={};
            let lokalno=false;
            try { await pm.zavrsiOdjavu(false,true,true,ishod); } catch { /* Ukloni i preostale zapise. */ }
            try { lokalno=ocisti(localStorage,ids,stari); } catch { /* Skladište je nedostupno. */ }
            lokalno=lokalno && ishod.lokalno===true;
            const android=stari.profilTip==='google' && (globalThis.window?.Capacitor?.getPlatform?.()==='android' ||
                ishod.android===false);
            const poruke=[trajno?'Server je potvrdio brisanje naloga.':'Profil na serveru ostaje.',
                ishod.server===true?'Server je potvrdio odjavu.':'Odjava sa servera nije potvrđena.',
                lokalno?'Lokalni podaci su uklonjeni.':'Lokalno uklanjanje nije potpuno potvrđeno.'];
            if(android) poruke.push(ishod.android===true?'Android je potvrdio Google odjavu.':
                'Google odjava na Androidu nije potvrđena. Proveri izbor naloga.');
            const ok=lokalno && ishod.server===true && (stari.profilTip!=='google' || ishod.android===true);
            pm.postaviSetupPoruku(poruke.join(' '),ok?'success':'error');
            return ok;
        } finally { zavrsava=false; }
    }
    function meni() {
        const gost=profil.profilTip!=='google';
        ekran('Nalog i privatnost','Odjava čuva profil i pristup profilu gosta. Uklanjanje sa uređaja i trajno brisanje su zasebne radnje.');
        podstranica=false;
        dugme('Odjavi se',()=>{reset();PodesavanjaManager.odjaviProfil();});
        if(typeof CetZastita!=='undefined' && typeof GlobalChatManager!=='undefined' &&
            GlobalChatManager.status?.privatneSobe===true && GlobalChatManager.status.playerId===profil.playerId &&
            GlobalChatManager.status.pravilaPrihvacena && !GlobalChatManager.status.banovan)
            dugme('Privatnost četa',()=>{
                reset();
                CetSobe.otvori();
                if(CetSobe.otvoreno()) CetZastita.otvoriPodesavanja();
            });
        dugme('Moji podaci i izvoz',async()=>{
            const {podaci}=await zahtev('pregled');
            const json=JSON.stringify({...podaci,uredjaj:PodesavanjaManager.postavkeUredjaja(profil)},null,2);
            ekran('Moji podaci','Pregled profila, napretka i postavki uređaja. Izvoz ne sadrži pristupne podatke, privatne prijave ili tuđe profile.');
            const t=document.createElement('textarea');
            t.readOnly=true; t.value=json; t.rows=9; t.setAttribute('aria-label','Podaci u JSON formatu');
            deo.append(t);
            dugme('Preuzmi JSON',()=>{
                const a=document.createElement('a');
                a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
                a.download='zemljopis-podaci.json'; deo.append(a); a.click(); a.remove();
                setTimeout(()=>URL.revokeObjectURL(a.href),30000);
                status('Ako preuzimanje nije dostupno, označi i kopiraj tekst.');
                t.focus(); t.select();
            });
            dugme('Nazad',povratakUMeni);
        });
        dugme('Vidljivost i oglasi',async()=>{
            const {podaci}=await zahtev('pregled');
            ekran('Vidljivost i oglasi','Sakrivanje te uklanja sa javne liste i iz njene pretrage. Ukupan broj igrača i dalje te uključuje. Ko zna tvoj nadimak može ti poslati zahtev. Dostupnost na listi prijatelja vide samo obostrano potvrđeni prijatelji. Partije, čet i rang-liste zadržavaju svoj prikaz. '+(!TokeniManager.testReklame && typeof TokeniManager.adapterReklama?.otvoriPrivatnost==='function'?'':'Pružalac oglasa trenutno ne nudi podešavanja privatnosti.'));
            dugme(podaci.sakrivenNaMrezi?'Prikaži me na javnoj listi':'Sakrij me sa javne liste',async()=>{
                await zahtev('vidljivost',{sakrij:!podaci.sakrivenNaMrezi});
                meni(); status('Vidljivost je sačuvana.');
            });
            const a=TokeniManager.testReklame ? null : TokeniManager.adapterReklama;
            if(typeof a?.otvoriPrivatnost==='function') dugme('Privatnost oglasa',async()=>{ try { await a.otvoriPrivatnost(); } finally { TokeniManager.osveziOglase?.(); } });
            dugme('Nazad',povratakUMeni);
        });
        dugme('Uslovi korišćenja',()=>ZemljopisLegal.prikazi('uslovi'));
        dugme('Politika privatnosti',()=>ZemljopisLegal.prikazi('privacy'));
        if(gost) dugme('Kod za brisanje van igre',async()=>{
            const {kod}=await zahtev('kod',{kljuc:profil.profilKljuc});
            ekran('Jednokratni kod','Važi 5 minuta samo na stranici brisanje.html na zvaničnom sajtu igre. Ko poseduje kod može obrisati profil. Ne deli ga.');
            const t=document.createElement('input'); t.value=kod; t.readOnly=true; t.onclick=()=>t.select(); deo.append(t);
            dugme('Nazad',povratakUMeni);
        });
        dugme('Ukloni sa ovog uređaja',()=>{
            ekran('Samo lokalno uklanjanje','Neposlate izmene će se izgubiti. Profil ostaje na serveru. '+(gost?'Ako ukloniš ključ gosta, na ovom uređaju više nećeš moći da otvoriš tog gosta. Dok je vezan za uređaj, ne možeš napraviti ni novog gosta. Nadimak ne vraća pristup. Prvo poveži profil sa Google nalogom ili izaberi odjavu da sačuvaš pristup.':'Možeš se ponovo prijaviti preko Google naloga.'));
            nazad();
            dugme('Ukloni lokalne podatke',()=>{proveriRad();return ukloni([profil.playerId],false);},true);
        },true);
        dugme('Obriši nalog',async()=>{
            proveriRad();
            if(gost) return potvrde({kljuc:profil.profilKljuc});
            const nonce=await GoogleAuthManager.zahtevajGoogleNonce();
            const potvrda=await GoogleAuthManager.dohvatiGoogleIdentitet(nonce);
            if (!aktivan() || !potvrda?.idToken) throw Error();
            return potvrde({idToken:potvrda.idToken,nonce});
        },true);
    }
    function web() {
        ekran('Zemljopis · Brisanje naloga','Potvrdi vlasništvo, zatim proveri profil i potvrdi brisanje u dva koraka. Za gosta uzmi jednokratni kod u igri pod Profil → Nalog i privatnost.');
        const t=document.createElement('input');
        natpis(t,'Jednokratni kod gosta','placeholder'); t.autocomplete='off'; t.type='password';
        deo.append(t);
        dugme('Proveri kod gosta',()=>potvrde({kod:t.value.trim()}));
        dugme('Potvrdi Google nalog',async()=>{
            if (typeof GoogleWeb === 'undefined' || !GoogleWeb.dozvoljeno()) throw {poruka:'Google potvrda nije dostupna na ovom poreklu.'};
            const id = veza.id;
            const r = await new Promise((ok,ne)=>veza.timeout(10000).emit('zatraziGoogleNonce',
                (e,r)=>e || !r?.uspeh || !r.nonce || !r.webId || id !== veza.id ? ne(r?.kod === 'GOOGLE_AUTH_NIJE_PODESEN' ? {poruka:'Google potvrda nije podešena na ovom serveru.'} : undefined) : ok(r)));
            const odgovor = await GoogleWeb.izbor(veza,r.nonce,r.webId);
            if (!aktivan() || id !== veza.id) throw Error();
            return potvrde({nonce:r.nonce,idToken:odgovor.idToken});
        });
    }
    if(spoljna) {
        if(window.self!==window.top || typeof io!=='function') {
            ekran('Brisanje naloga','U igri otvori Profil → Nalog i privatnost → Obriši nalog. Pristup brisanju je dostupan i pre prihvatanja uslova. Za potvrdu vlasništva i slanje zahteva potrebna je mrežna veza. Van igre koristi samostalnu stranicu za brisanje kada bude objavljena.');
        } else { veza=io(); web(); }
    }
    return {promeniPismo,ocisti,ocistiObrisaniProfil,reset,ukloni,otvori(){
        profil=PodesavanjaManager.postavke;
        if(!profil.playerId || zavrsava) return;
        vlasnik=profil.playerId;
        veza=Game.socket; kraj.disabled=false; meni(); okvir.showModal();
    }};
})();
