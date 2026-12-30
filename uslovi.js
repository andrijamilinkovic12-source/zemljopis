'use strict';
const izdanje = require('./www/verzija-uslova');
function pravila(dokument=izdanje) {
    // Aktiviranje je odluka pri izdavanju, ne podatak koji klijent može da uključi.
    const verzija=dokument.status==='objavljeno' && dokument.verzija &&
        Number.isFinite(Date.parse(dokument.primena)) && Date.parse(dokument.primena)<=Date.now()
        ? dokument.verzija : null;
    const nedostaje=p=>!!verzija && (p?.usloviVerzija!==verzija || !p.usloviPrihvaceniAt);
    const zapis=d=>!verzija?{}:d?.verzija===verzija && d.prihvatam===true ?
        {usloviVerzija:verzija,usloviPrihvaceniAt:new Date()} : null;
    const odbij=()=>({uspeh:false,kod:'USLOVI',poruka:'Otvori važeće uslove korišćenja i potvrdi ih da nastaviš.'});
    function povezi(socket,Igrac,online) {
        if (!verzija) return;
        socket.on('prihvatiUslove',async(d,cb)=>{
            if(typeof cb!=='function') return;
            const p=online[socket.id], potvrda=zapis(d);
            const vazi=()=>p && !socket.odjavljen && !socket.disconnected &&
                online[socket.id]===p && p.playerId===d?.playerId;
            if(!potvrda || !vazi()) return cb(odbij());
            try {
                const profil={_id:p.bazaId,playerId:p.playerId,spojenUPlayerId:null};
                // Dve sesije ne mogu promeniti vreme prvog prihvatanja iste verzije.
                const r=await Igrac.updateOne({...profil,$or:[{usloviVerzija:{$ne:verzija}},
                    {usloviPrihvaceniAt:null}]},{$set:potvrda});
                if(!r.matchedCount && !await Igrac.exists({...profil,usloviVerzija:verzija,
                    usloviPrihvaceniAt:{$ne:null}})) return cb(odbij());
                if(!vazi()) return cb(odbij());
                for(const i of Object.values(online)) if(i.playerId===p.playerId) i.cekaUslove=false;
                cb({uspeh:true,verzija});
            } catch {cb(odbij());}
        });
        const dozvoljeno=new Set(['prihvatiUslove','odjaviProfil','privatnost','zatraziGoogleNonce']);
        socket.use(([ime,...args],dalje)=>{
            if(!online[socket.id]?.cekaUslove || dozvoljeno.has(ime)) return dalje();
            if(typeof args.at(-1)==='function') args.at(-1)(odbij());
        });
    }
    return {verzija,nedostaje,zapis,odbij,povezi};
}
module.exports={pravila};
