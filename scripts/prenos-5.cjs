'use strict';
// Prenosivi ključ je tajna. Nikad ga ne ispisujemo ili prosleđujemo kao argument.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {putanje,privatno,opcije}=require('./atlas-5.cjs');
const {zapakuj,otvori,dpapi}=require('./kopija-5.cjs');

function lokacije(id) {
    const par=putanje(id);
    const folder=path.join(process.env.USERPROFILE,'Zemljopis-Oporavak');
    return {...par,folder,tajna:path.join(folder,id+'.zmkey'),prenos:par.kopija+'.zmkey',
        sifrovani:path.join(folder,id+'.lozinka.zmkey')};
}
function unos(salt,nova) {
    const exe=process.env.ZEM_PWSH7 || path.join(process.env.ProgramFiles,'PowerShell','7','pwsh.exe');
    assert(path.isAbsolute(exe) && path.basename(exe).toLowerCase()==='pwsh.exe');
    const r=spawnSync(exe,['-NoProfile','-STA','-File',path.join(__dirname,'lozinka-5.ps1'),...(nova?['-Nova']:[])],
        {input:salt.toString('base64')+'\n',windowsHide:true,timeout:900000});
    if(r.status!==0) { console.error('Prozor za unos zatvoren',r.status); throw Error(); }
    const k=Buffer.from(r.stdout.toString().trim(),'base64');
    r.stdout.fill(0);
    assert(k.length===32);
    return k;
}
function otkljucaj(par,k) {
    const data=fs.readFileSync(par.sifrovani);
    const kljuc=otvori(data.subarray(32),k);
    try {return otvori(fs.readFileSync(par.kopija),kljuc);}
    finally {kljuc.fill(0);}
}
function obnovi(id,nova=false) {
    const par=lokacije(id);
    if(nova) {privatno(par.folder);assert(!fs.existsSync(par.sifrovani));}
    const salt=nova?crypto.randomBytes(32):fs.readFileSync(par.sifrovani).subarray(0,32);
    const k=unos(salt,nova);
    try {
        if(nova) {
            const kljuc=dpapi(fs.readFileSync(par.omot),true);
            try {fs.writeFileSync(par.sifrovani,Buffer.concat([salt,zapakuj(kljuc,k)]),opcije);}
            finally {kljuc.fill(0);}
        }
        return otkljucaj(par,k);
    } finally {k.fill(0);}
}
module.exports={obnovi};
