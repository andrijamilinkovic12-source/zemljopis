// Samo za potvrđeni privatni režim. Nema sadržaja razgovora u lokalnoj evidenciji.
const CetZastita=(()=>{
    const t=s=>PodesavanjaManager.formatirajTekst(s);
    const pamcenje=new Map();
    function utisani(){
        const kljuc='cet-utisani-27-'+GlobalChatManager.mojPlayerId();
        if(!pamcenje.has(kljuc)){
            let lista=[];
            try{ lista=JSON.parse(localStorage.getItem(kljuc)||'[]'); }catch{}
            pamcenje.set(kljuc,new Map(Array.isArray(lista)?lista.filter(p=>Array.isArray(p) &&
                typeof p[0]==='string' && typeof p[1]==='string').slice(-200):[]));
        }
        return pamcenje.get(kljuc);
    }
    function sacuvaj(){
        try{
            localStorage.setItem('cet-utisani-27-'+GlobalChatManager.mojPlayerId(),JSON.stringify([...utisani()]));
            return true;
        }catch{return false;}
    }
    const skriven=p=>!!p.oznaka && utisani().has(p.oznaka);
    function dugme(naziv,fn){
        const b=document.createElement('button');
        b.type='button';b.textContent=t(naziv);
        b.onclick=()=>{if(b.isConnected && !b.disabled) fn();};
        return b;
    }
    function panel(pocetak,osvezi){
        const roditelj=document.getElementById('cet-sobe'),veza=Game.socket,profil=GlobalChatManager.mojPlayerId();
        if(!roditelj?.open || roditelj.dataset.cetCekanje || !veza?.connected || !GlobalChatManager.status?.privatneSobe || !profil) return;
        const id=veza.id,sesija=GlobalChatManager.sesija;
        const d=document.createElement('dialog');
        d.id='cs-zastita';
        if(!pocetak) d.dataset.podesavanja='1';
        const naslov=document.createElement('h3'),telo=document.createElement('section');
        naslov.id='cs-zastita-naslov';d.setAttribute('aria-labelledby',naslov.id);
        const povratak=dugme('Nazad',zatvori);
        d.append(naslov,telo,povratak);roditelj.append(d);
        d.showModal();
        let red=0;
        function vazi(){
            return d.isConnected && d.open && veza===Game.socket && veza.connected && id===veza.id &&
                profil===GlobalChatManager.mojPlayerId() && sesija===GlobalChatManager.sesija;
        }
        function zatvori(){d.close();d.remove();}
        d.oncancel=e=>{e.preventDefault();zatvori();};
        function prikazi(s){
            red++;naslov.textContent=t(s);telo.replaceChildren();telo.scrollTop=0;
        }
        function opis(s,izvorno=false){
            const p=document.createElement(izvorno?'bdi':'p');
            if(izvorno) p.dataset.zadrziIzvornoPismo='true';
            p.textContent=izvorno?s:t(s);
            telo.append(p);
        }
        function opcija(s,fn){telo.append(dugme(s,()=>{if(vazi()) fn();}));}
        function zahtev(akcija,paket,uspeh){
            prikazi('Sačekaj…');
            const broj=red;
            GlobalChatManager.zahtev('chat:'+akcija,{...paket,playerId:profil},(greska,o)=>{
                if(!vazi() || broj!==red) return;
                if(o?.kod==='SESIJA' || o?.kod==='PRISTUP') return CetSobe.ocistiProfil();
                if(greska || !o?.uspeh){
                    prikazi('Provera');
                    opis(o?.poruka || 'Nema potvrde. Proveri stanje pre ponovnog pokušaja.');
                    return;
                }
                uspeh(o);
            });
        }
        function potvrdi(s,opisRadnje,fn){
            prikazi(s);opis(opisRadnje);
            opcija('Odustani',zatvori);opcija('Potvrdi',fn);
        }
        function gotovo(o){
            prikazi('Obaveštenje');opis(o.poruka);
            osvezi?.();
        }
        function lokalno(oznaka,ime){
            const u=utisani();
            if(u.has(oznaka)) u.delete(oznaka);
            else if(u.size<200) u.set(oznaka,ime);
            else {prikazi('Utišani igrači');opis('Lista je puna. Ukloni nekoga sa liste.');return;}
            const trajno=sacuvaj();
            gotovo({poruka:trajno?'Promena je sačuvana na ovom uređaju.':'Promena važi samo u ovoj sesiji.'});
        }
        function prijava(paket){
            prikazi(paket.vrsta==='naziv'?'Prijavi naziv':'Prijavi poruku');
            opis('Moderator dobija samo filtrirani sadržaj i razlog. Prijava se čuva 90 dana.');
            for(const razlog of RazloziPrivatnePrijave)
                opcija(razlog[0].toUpperCase()+razlog.slice(1),()=>potvrdi('Pošalji prijavu',
                    'Izabrani razlog je '+razlog+'.',()=>zahtev('prijavi',{...paket,razlog},gotovo)));
        }
        function podesavanja(){
            zahtev('blokade',{},o=>{
                prikazi('Privatnost četa');
                opis('Utišani igrači na ovom uređaju');
                if(!utisani().size) opis('Nema utišanih igrača.');
                for(const [k,ime] of utisani()){opis(ime,true);opcija('Uključi prikaz',()=>lokalno(k,ime));}
                opis('Blokirani igrači na svim uređajima');
                if(!o.blokade.length) opis('Nema blokiranih igrača.');
                for(const b of o.blokade){
                    opis(b.ime,true);
                    opcija('Odblokiraj',()=>potvrdi('Odblokiraj igrača','Ponovo ćeš videti dostupne poruke ovog igrača.',
                        ()=>zahtev('odblokiraj',{id:b.id,potvrda:true},gotovo)));
                }
                if(GlobalChatManager.status?.moderator){
                    opcija('Pregled prijava',predmeti);
                    opcija('Aktivne mere',mere);
                }
            });
        }
        function mere(){
            zahtev('mere',{},o=>{
                prikazi('Aktivne mere');
                if(!o.mere.length) opis('Nema dostupnih mera.');
                for(const m of o.mere){
                    opis(m.ime,true);
                    opis(m.mera==='ban'?'Zabrana pristupa četu':'Utišavanje do '+new Date(m.do).toLocaleString('sr-RS'));
                    opcija('Ukini meru',()=>potvrdi('Ukini meru','Igrač ponovo može da koristi čet. Ranija članstva se ne vraćaju.',
                        ()=>zahtev('ukiniMeru',{id:m.id,potvrda:true},gotovo)));
                }
            });
        }
        function predmeti(){
            zahtev('predmeti',{},o=>{
                prikazi('Privatne prijave');
                if(!o.predmeti.length) opis('Nema dostupnih prijava.');
                for(const p of o.predmeti){
                    opis((p.vrsta==='naziv'?'Naziv sobe':'Poruka')+' · prioritet '+p.prioritet);
                    opis(p.dokaz,true);opis(p.razlozi.join(', '));
                    const mere=[['odbaci','Odbaci prijavu'],['mute24h','Utišaj na 24 sata'],['ban','Trajno zabrani čet']];
                    if(p.vrsta==='poruka') mere.splice(1,0,['ukloni','Ukloni poruku']);
                    for(const [mera,tekst] of mere)
                        opcija(tekst,()=>potvrdi(tekst,mera==='odbaci'?'Predmet će biti zatvoren bez mere.':
                            'Odluka će biti evidentirana.'+(p.vrsta==='poruka'?' Poruka će biti uklonjena.':'')+
                            (mera==='ban'?' Vlasnikove sobe će biti zatvorene.':''),
                            ()=>zahtev('odluka',{id:p.id,mera,potvrda:true},gotovo)));
                }
            });
        }
        if(!pocetak) return podesavanja();
        const {paket,p}=pocetak;
        if(!p) return prijava(paket);
        prikazi('Poruka');opis(p.ime,true);
        opcija('Prijavi',()=>prijava(paket));
        opcija(skriven(p)?'Uključi prikaz':'Utišaj na uređaju',()=>lokalno(p.oznaka,p.ime));
        opcija('Blokiraj',()=>potvrdi('Blokiraj igrača',
            'Njegove poruke se skrivaju na svim tvojim uređajima. Nema međusobnih poziva ni novih zahteva za prijateljstvo. Članstvo i prijateljstvo ostaju.',
            ()=>zahtev('blokiraj',{...paket,potvrda:true},gotovo)));
    }
    return {skriven,otvoriPodesavanja:()=>panel(null),obrisi:id=>pamcenje.delete('cet-utisani-27-'+id),
        podesavanja:()=>dugme('Privatnost četa',()=>panel(null)),
        poruka:(r,p,osvezi)=>dugme('Opcije',()=>panel({p,paket:{sobaId:r.id,clanstvo:r.nacrt.clanstvo,id:p.id,vrsta:'poruka'}},osvezi)),
        naziv:(id,clanstvo,idNaziva)=>dugme('Prijavi naziv sobe',()=>panel({paket:{sobaId:id,clanstvo,id:idNaziva,vrsta:'naziv'}}))
    };
})();
