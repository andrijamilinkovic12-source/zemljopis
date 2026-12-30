'use strict';
require('./izolacija-55.cjs');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const http=require('node:http'),{ Duplex }=require('node:stream');
const {createHash}=require('node:crypto');
const express=require('express');
const root=path.join(__dirname,'..'), web=path.join(root,'www');
const pub='android/app/src/main/assets/public/';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const json=p=>JSON.parse(read(p));
const hash=p=>createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const server=read('server.js');
function check(ok,label){if(!ok)throw Error(label);}
function files(dir){
    return fs.readdirSync(path.join(root,dir),{recursive:true})
        .filter(n=>fs.statSync(path.join(root,dir,n)).isFile()).map(n=>n.split(path.sep).join('/'));
}
function android(){
    const cfg=json('capacitor.config.json');
    const same=json('android/app/src/main/assets/capacitor.config.json');
    check(require('node:util').isDeepStrictEqual(cfg,same),'Kopija glavne konfiguracije');
    const target=new URL(cfg.server.url);
    check(target.protocol==='https:' && !target.username && !target.password && !target.search &&
        !target.hash && target.pathname==='/' && server.includes(JSON.stringify(target.origin)),'Release poreklo');
    check(cfg.server.errorPath==='veza-nedostupna.html','Putanja ekrana');
    const page=read('android/app/src/release/assets/public/'+cfg.server.errorPath);
    check(page.includes('Pokušaj ponovo') && page.includes('Покушај поново') &&
        page.includes('href="'+cfg.server.url+'"') && (page.match(/href=/g)||[]).length===1 &&
        !/script|src=|refresh|index\.html|localStorage|sessionStorage/i.test(page),'Samostalna stranica');
    const activity=read('android/app/src/main/java/com/zemljopis/app/MainActivity.java');
    check(activity.includes('errorUrl.equals(webView.getUrl())') && activity.includes('window.zemljopisNazad?.()'),'Povratak sa greške');
    const gradle=read('android/app/build.gradle');
    check(['applicationId','namespace'].every(k=>gradle.includes(k+(k==='namespace'?' = ':' ')+JSON.stringify(cfg.appId))) &&
        read('android/app/src/main/res/values/strings.xml').includes('name="package_name">'+cfg.appId+'<'),'Usklađenost paketa');
    check(/release\s*\{\s*debuggable false\s*minifyEnabled true\s*shrinkResources = true/.test(gradle) &&
        /qaLocal\s*\{\s*initWith release\s*debuggable false\s*signingConfig = signingConfigs.debug/.test(gradle),'Gradle varijante');
    const pkg=json('package.json').dependencies;
    check(pkg['@capacitor/android']===pkg['@capacitor/cli'] && pkg['@capacitor/android']===pkg['@capacitor/core'],'Capacitor verzije');
    for (const name of ['main','debug','qaLocal']){
        const c=json('android/app/src/'+name+'/assets/capacitor.config.json');
        check(c.appId===cfg.appId && c.webDir==='www' && c.plugins.SystemBars.hidden===true &&
            c.server.cleartext===false && !c.server.allowNavigation && c.android.allowMixedContent===false &&
            c.android.webContentsDebuggingEnabled===(name==='debug'),'Konfiguracija '+name);
        if(name!=='main') check(!c.server.url && !c.server.errorPath,'Odvajanje '+name);
    }
    const xml=read('android/app/src/main/AndroidManifest.xml');
    check(xml.includes('android:allowBackup="false"') && xml.includes('android:usesCleartextTraffic="false"') &&
        /FileProvider"[^>]*android:exported="false"/.test(xml),'Manifest');
    const paths=read('android/app/src/main/res/xml/file_paths.xml');
    check(!/<(?:external|root)-path|path="\./.test(paths) &&
        /external-files-path[^>]*path="Pictures\/"/.test(paths) &&
        ['cache-path','external-cache-path'].every(t=>paths.includes('<'+t+' ') &&
            new RegExp('<'+t+' [^>]*path="capacitorassets/"').test(paths)),'FileProvider');
    const java='node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/';
    check(read(java+'BridgeWebChromeClient.java').includes('getExternalFilesDir(Environment.DIRECTORY_PICTURES)') &&
        read(java+'plugin/util/AssetUtil.java').includes('"/capacitorassets"'),'Proveriti nove putanje zavisnosti');
}
function reference(){
    const names=new Set(files('www')), copies=new Set(files(pub));
    for(const n of names) check(copies.has(n) && hash('www/'+n)===hash(pub+n),'Neusaglašena kopija '+n);
    for(const n of copies) check(names.has(n)||['cordova.js','cordova_plugins.js'].includes(n),'Višak u Android kopiji');
    let count=0;
    for(const n of names){
        if(!/\.(css|html)$/.test(n))continue;
        const pattern=n.endsWith('.css')?/url\(\s*["']?([^'")\s]+)/gi:/\b(?:href|src)=["']([^"']+)["']/gi;
        for(const [,value] of read('www/'+n).matchAll(pattern)){
            if(/^(?:[a-z]+:|\/\/|#|var\()/i.test(value)) continue;
            const p=decodeURIComponent(value.split(/[?#]/)[0]);
            if(!p)continue;
            const relative=path.posix.normalize(path.posix.join(path.posix.dirname(n),p));
            check(names.has(relative),'Nedostaje lokalna referenca u '+n);
            count++;
        }
    }
    const rev=require('../kes-resursa').verzije(web);
    for(const [name,v] of rev) {
        const mods=name.endsWith('.svg')?['dnevniizazov.js','zemljopis-kviz.js']:
            name.startsWith('fonts/')?['style.css']:['kvartalninivo.js'];
        for(const f of mods)check(read('www/'+f).includes((name.endsWith('.svg')?'':name)+'?rev='+v),'Zastarela revizija u '+f);
    }
    return [names.size,count,rev];
}
function documents(){
    for (const pismo of ['latinica','cirilica']){
        const elems=[];
        function createElement(tag){
            const el={tag,append(){},setAttribute(){},classList:{add(){}},showModal(){},addEventListener(k,f){this[k]=f;}};
            elems.push(el);return el;
        }
        const document={body:createElement('body'),getElementById:()=>null,createElement};
        const api=vm.runInNewContext(read('www/pismo.js')+'\n'+read('www/pravni-dokumenti.js')+'\nZemljopisLegal',
            {document,PodesavanjaManager:{postavke:{pismo}}});
        api.prikazi('brisanje');
        check(!elems.some(e=>e.tag==='iframe') && elems.some(e=>e.tag==='p' && e.textContent.includes(pismo==='latinica'?'Profil':'Профил')),'Uputstvo za brisanje');
        api.prikazi('uslovi');api.prikazi('privacy');
        const frames=elems.filter(e=>e.tag==='iframe');
        check(frames.length===2 && frames[0].src.startsWith('uslovi.html?') && frames[1].src.startsWith('politika-privatnosti.html?'),'Dokumenti');
        frames[0]['zemljopis-brisanje']();
        check(elems.filter(e=>e.tag==='iframe').length===2,'Brisanje iz dokumenta');
    }
}
// Ista Express konfiguracija kao na serveru. Zahtevi prolaze kroz memorijski tok bez porta.
function isporuka(){
    const app=express();
    const start=server.indexOf('app.use(express.static(WEB_ROOT,');
    const end=server.indexOf('\n}));',start);
    check(start>0 && end>start && server.includes('app.use(isporuka.zastiti);') &&
        server.includes('app.use(isporuka.nepoznato);') && !server.includes("res.sendFile(path.join(WEB_ROOT, 'index.html'))"),'Rute');
    app.use(require('../web-isporuka').zastiti);
    vm.runInNewContext(server.slice(start,end+5),{app,express,WEB_ROOT:web,kesJavnihResursa:require('../kes-resursa').javniKes(web)});
    app.use(require('../web-isporuka').nepoznato);
    return url=>new Promise((resolve,reject)=>{
        const stream=new Duplex({read(){},write(_chunk,_enc,done){done();}});
        const req=new http.IncomingMessage(stream);
        Object.assign(req,{method:'GET',url,headers:{},httpVersion:'1.1',httpVersionMajor:1,httpVersionMinor:1});
        const res=new http.ServerResponse(req);
        res.assignSocket(stream);
        stream.on('drain',()=>res.emit('drain'));
        const timer=setTimeout(()=>reject(Error('Istek zahteva '+url+' '+res.statusCode+' '+res.headersSent+' '+res.writableEnded)),1500);
        res.once('finish',()=>{clearTimeout(timer);resolve([res.statusCode,res.getHeaders()]);stream.destroy();});
        app.handle(req,res,()=>reject(Error('Neobrađen zahtev')));
    });
}
async function main(){
    android();documents();
    const [n,refs,rev]=reference();
    const get=isporuka();
    for (const url of ['/','/index.html','/uslovi.html?pismo=cirilica','/politika-privatnosti.html','/brisanje.html','/google-izbor.html','/game.js?v=1','/pogresno','/duboko/put/','/nema.js','/assets/']){
        const [status,h]=await get(url);
        const okvir=/^\/(uslovi|politika-privatnosti|google-izbor)\.html/.test(url);
        const missing=/^\/(pogresno|duboko|nema|assets)/.test(url);
        check(status===(missing?404:200),'Status '+url);
        check(h['x-frame-options']===(okvir?'SAMEORIGIN':'DENY') &&
            h['content-security-policy']===(okvir?"frame-ancestors 'self'":"frame-ancestors 'none'"),'Okviri '+url);
        check(h['cache-control']===(url.startsWith('/game.js')?'no-cache':'no-store'),'Keš '+url);
    }
    for(const [name,v] of rev){
        const [status,h]=await get('/'+name+'?rev='+v);
        check(status===200 && h['cache-control'].includes('immutable'),'Keš resursa');
        check((await get('/'+name+'?rev=wrong'))[1]['cache-control']==='no-cache','Pogrešna revizija');
    }
    console.log('OK 59 | kopije',n,'| reference',refs,'| verzionisani resursi',rev.size,'| rute i zaglavlja',11+2*rev.size);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
