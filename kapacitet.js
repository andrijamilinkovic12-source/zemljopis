'use strict';
const { monitorEventLoopDelay, performance } = require('node:perf_hooks');
const MB = 1024 ** 2;
const pragovi = {
    cpuPct:[70,85], ramPct:[75,90], petljaP95:[50,100], rangP95:[250,500],
    prijateljiP95:[250,500], httpP95:[250,500], bazaP95:[250,500], greskePct:[1,3],
    bazaOps:[70,85], poolPct:[75,90], oporavakMs:[10000,15000],
    prostorPct:[70,85], prenosPct:[70,85], satiPct:[70,85], minutiPct:[70,85]
};
function upozorenja(stanje) {
    const r={};
    for(const [k,[a,b]] of Object.entries(pragovi)) {
        if(stanje[k]>=a) r[k]=stanje[k]>=b?2:1;
    }
    return r;
}
function trosak({gb,kvota=5,sati,minuti,mb,server=0,disk=0}) {
    const pct={prenosPct:100*gb/kvota,satiPct:100*sati/750,minutiPct:100*minuti/500,prostorPct:100*mb/512};
    const mreza=Math.ceil(Math.max(0,gb-kvota))*0.15;
    return {mrezaUSD:+mreza.toFixed(2), procenaUSD:+(mreza+server+disk*0.25).toFixed(2), prag:upozorenja(pct)};
}
// Red čeka samo na čitanje ranga. Ishodi, naplate i povratak u meč ne koriste ga.
function ogranicenje(max=4,velicina=512,rok=3000) {
    let radi=0;
    const red=[];
    return async function izvrsi(fn) {
        if(radi<max) radi++;
        else {
            if(red.length>=velicina) throw Error('Rang zauzet');
            await new Promise((resolve,reject)=>{
                const mesto=()=>{clearTimeout(timer);resolve();};
                const timer=setTimeout(()=>{
                    red.splice(red.indexOf(mesto),1);
                    reject(Error('Rang čeka'));
                },rok);
                red.push(mesto);
            });
        }
        try {return await fn();}
        finally {if(red.length) red.shift()(); else radi--;}
    };
}
function tipHttp(url) {
    const put=url.split('?',1)[0];
    if(/\.(png|webp|gif|svg|ico|jpe?g)$/i.test(put)) return 'slike';
    if(/\.(mp3|ogg|wav)$/i.test(put)) return 'zvuk';
    if(/\.(css|js|woff2?|geojson)$/i.test(put)) return 'web';
    return 'ostalo';
}
function tipPaketa(s) {
    const ime=typeof s==='string' && /^2\d*\["([a-zA-Z:]+)/.exec(s.slice(0,80))?.[1];
    if(!ime) return 'ostalo';
    if(/chat/i.test(ime)) return 'chat';
    if(/prijatelj|onlineigrac/i.test(ime)) return 'veze';
    if(/rang|toplist/i.test(ime)) return 'rang';
    if(/kviz|rund|mec|sob|odgovor/i.test(ime)) return 'igra';
    return 'ostalo';
}
function merenje() {
    let brojevi={}, uzorci={}, komande=0, zauzeto=0, vrh=0, pocetak=performance.now(), cpu=process.cpuUsage();
    const dodaj=(k,v=1)=>{brojevi[k]=(brojevi[k]||0)+v;};
    function meri(k,ms) {
        const a=uzorci[k]??={v:[],i:0};
        a.v[a.i++%1024]=Math.round(ms);
    }
    async function posao(k,fn) {
        const t=performance.now();
        try {return await fn();}
        catch(e){dodaj('greske');throw e;}
        finally {meri(k,performance.now()-t);dodaj('zahtevi');}
    }
    function http(req,res,next) {
        const t=performance.now(),tip=tipHttp(req.url);
        res.once('finish',()=>{
            dodaj('zahtevi');
            if(res.statusCode>=500) dodaj('greske');
            if(res.statusCode===304) dodaj('kes304');
            const n=Number(res.getHeader('content-length'));
            if(req.method!=='HEAD' && res.statusCode!==304 && Number.isSafeInteger(n) && n>0) dodaj('http_'+tip,n);
            meri('http',performance.now()-t);
        });
        next();
    }
    function veza(conn) {
        function paket(p,smer) {
            if(p.type!=='message') return;
            const data=p.data;
            const n=typeof data==='string'?Buffer.byteLength(data):data?.byteLength;
            if(n) dodaj(smer+'_'+tipPaketa(data),n);
        }
        conn.on('packet',p=>paket(p,'ulaz'));
        conn.on('packetCreate',p=>paket(p,'izlaz'));
    }
    function baza(client) {
        const dogadjaji={
            connectionCheckedOut(){vrh=Math.max(vrh,++zauzeto);},
            connectionCheckedIn(){zauzeto=Math.max(0,zauzeto-1);},
            connectionCheckOutFailed(){dodaj('poolGreske');},
            commandSucceeded({duration}){komande++;meri('baza',duration);},
            commandFailed(){komande++;dodaj('bazaGreske');}
        };
        for(const [k,fn] of Object.entries(dogadjaji)) client.on(k,fn);
        return ()=>{for(const [k,fn] of Object.entries(dogadjaji)) client.off(k,fn);};
    }
    function presek(limitCPU=0.15,petljaP95=0,oporavakMs=0,veze=0) {
        const t=performance.now(),s=Math.max(0.001,(t-pocetak)/1000), delta=process.cpuUsage(cpu);
        cpu=process.cpuUsage();pocetak=t;
        const r={...brojevi,sekundi:Math.round(s),veze,petljaP95,oporavakMs,
            cpuPct:Math.round((delta.user+delta.system)/10000/s/limitCPU),
            ramPct:Math.round(100*process.memoryUsage().rss/(512*MB)),
            bazaOps:Math.ceil(komande/s),poolPct:Math.round(vrh*100/32),
            greskePct:Math.round(100*(brojevi.greske||0)/(brojevi.zahtevi||1))};
        for(const [k,a] of Object.entries(uzorci)) {
            a.v.sort((a,b)=>a-b);
            r[k+'P95']=a.v[Math.ceil(a.v.length*0.95)-1];
        }
        brojevi={};uzorci={};komande=0;vrh=zauzeto;
        return r;
    }
    function pokreni(io,mongoose,oporavak,ispisi) {
        const h=monitorEventLoopDelay({resolution:20});
        h.enable();
        let odvezi, prethodniCpu;
        const povezi=()=>{odvezi?.();odvezi=baza(mongoose.connection.getClient());};
        mongoose.connection.on('connected',povezi);
        io.engine.on('connection',veza);
        const interval=setInterval(()=>{
            const r=presek(0.15,Math.round(h.percentile(95)/1e6),oporavak.trajanjeMs,io.engine.clientsCount);
            h.reset();
            const prag=upozorenja(r);
            // Dva uzastopna petominutna intervala za upozorenje o CPU.
            if(prethodniCpu===undefined) delete prag.cpuPct;
            else {
                r.cpu10min=Math.round((r.cpuPct+prethodniCpu)/2);
                if(r.cpu10min<pragovi.cpuPct[0]) delete prag.cpuPct;
                else prag.cpuPct=r.cpu10min>=pragovi.cpuPct[1]?2:1;
            }
            prethodniCpu=r.cpuPct;
            ispisi(r,prag);
        },300000);
        interval.unref();
        return ()=>{clearInterval(interval);h.disable();odvezi?.();mongoose.connection.off('connected',povezi);io.engine.off('connection',veza);};
    }
    return {http,veza,baza,presek,pokreni,posao};
}
module.exports={merenje,ogranicenje,trosak,upozorenja};
