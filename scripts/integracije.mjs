// Bez parametara samo prijavljuje stanje. Nema uvoza servera ili drajvera.
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dozvola, uslov } from './integracije-pomoc.mjs';

export const redosled = ['cloud-sync','friends-persistence','global-chat','quarterly-level',
    'token-room','room-notifications'].map(n=>'test-'+n+'.mjs');
const root = fileURLToPath(new URL('../',import.meta.url));

export function plan(args,e) {
    const spisak=JSON.parse(readFileSync(new URL('skup-61.json',import.meta.url))).integracije;
    uslov(JSON.stringify([...redosled].sort())===JSON.stringify([...spisak].sort()),'INVENTAR');
    if(!args.length) return [];
    dozvola(e,args);
    return [...redosled];
}
export function ishod(code, signal, oznaka) {
    return code===0 && !signal && oznaka.trim()==='OK_INTEGRACIJA';
}
async function pokreni(ime) {
    const env=Object.fromEntries(['SystemRoot','TEMP','TMP','TMPDIR','NODE_ENV',
        'ZEMLJOPIS_LOKALNA_INTEGRACIJA','ZEMLJOPIS_NAMENSKI_RS']
        .filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
    return new Promise((resolve,reject)=>{
        const p=spawn(process.execPath,['scripts/'+ime,'--izolovano'],{
            cwd:root,env,windowsHide:true,stdio:['ignore','pipe','ignore','ipc']
        });
        let izlaz='',istek=false;
        p.stdout.setEncoding('utf8');
        p.stdout.on('data',s=>{izlaz=(izlaz+s).slice(0,256);});
        const timer=setTimeout(()=>{
            istek=true;
            if(p.connected) p.send('prekid',()=>{});
        },180000);
        p.once('error',reject);
        p.once('close',(code,signal)=>{
            clearTimeout(timer);
            resolve(!istek && ishod(code,signal,izlaz));
        });
    });
}
export async function izvrsi(spisak, rad) {
    const rezultat=redosled.map(ime=>({ime,status:'NEIZVRSENO'}));
    if(spisak.length) {
        uslov(JSON.stringify(spisak)===JSON.stringify(redosled),'REDOSLED');
        for(const stavka of rezultat) {
            stavka.status='NEUSPESNO';
            try {
                if(await rad(stavka.ime)!==true) break;
            } catch { break; }
            stavka.status='OK';
        }
    }
    return rezultat;
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    try {
        const spisak=plan(process.argv.slice(2),process.env);
        const rezultat=await izvrsi(spisak,pokreni);
        for(const {ime,status} of rezultat) console.log(status,ime);
        const proslo=rezultat.filter(r=>r.status==='OK').length;
        console.log('Potvrdjeno u ovom pokretanju:',proslo+'/6');
        process.exitCode=!spisak.length?2:proslo===6?0:1;
    } catch {
        console.error('BLOKIRANO: proveriti inventar i uslove izolacije.');
        process.exitCode=1;
    }
}
