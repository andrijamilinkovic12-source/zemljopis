'use strict';
process.env.NODE_ENV='test';
process.env.ZEMLJOPIS_TEST_MODE='true';
process.env.REGRESIJA_61='browser';
require('./izolacija-61.cjs');
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'../www',f),'utf8');
async function test() {
    const browser=await chromium.launch();
    try {
        const page=await browser.newPage({viewport:{width:320,height:568}});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        const h=read('index.html');
        const deo=(a,b)=>h.slice(h.indexOf('<div id="'+a+'"'),h.indexOf('<div id="'+b+'"'));
        await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><body data-tema="grad">
            ${deo('soba-prijatelja-screen','tokeni-screen').replace('class="screen"','class="screen active"')}
            ${deo('chat-rules-modal','friend-request-modal')}
            ${h.slice(h.indexOf('<dialog id="kviz-poziv"'),h.indexOf('<div id="zemljopis-kviz-screen"'))}
            <div id="main-menu" class="screen"></div><div id="tokeni-screen" class="screen"></div>`);
        await page.addStyleTag({content:read('style.css')});
        await page.addStyleTag({content:read('chat-pozivi.css')});
        for(const f of ['nadimak','onlineigraci','sobaprijatelja','naziv-sobe','chat-sobe','globalchat','kviz-pozivi','termini','game'])
            await page.addScriptTag({content:read(f+'.js').split('Game.init();')[0]});
        await page.evaluate(()=>{
            let red=0;
            crypto.randomUUID ??= ()=>'lokalni-test-'+(++red);
            const proveri=(ok,msg)=>{if(!ok) throw Error(msg)};
            const m=SobaPrijateljaManager, q=s=>document.querySelector(s);
            window.PodesavanjaManager={postavke:{playerId:'ja'},formatirajTekst:x=>x};
            window.SinhronizacijaManager={generacijaProfila:1};
            window.KvizManager={izvorAvatara:()=>''};
            const pozivi=[];
            let nastavak,token=true,pravila=false;
            window.TokeniManager={imaTokena:()=>token,ponudiDopunu:(_,fn)=>{nastavak=fn}};
            window.UIManager={prikaziObavestenje(){},prikaziEkran(id){
                q('.screen.active').classList.remove('active');
                document.getElementById(id)?.classList.add('active');
            }};
            Game.profilPrijavljen=true;
            Game.socket={id:'s',connected:true,on(){},timeout(){return this},emit(k,d,cb){
                if(k==='traziChatStatus'||k==='prihvatiChatPravila'){
                    proveri(d.protokol===28,'protokol četa');
                    if(k==='prihvatiChatPravila'){
                        proveri(d.verzijaPravila==='privatni-1' && d.playerId==='ja','pristanak');
                        pravila=true;
                    }
                    cb(null,{uspeh:true,status:{playerId:'ja',privatneSobe:true,verzijaPravila:'privatni-1',pravilaPrihvacena:pravila}});
                }else if(k==='chat:mojeSobe'){
                    pozivi.push(['cet',d.prijateljId]);
                    cb(null,{uspeh:true,sobe:[],moze:true,sada:Date.now(),broj:0});
                }else if(k==='kviz:pozovi') pozivi.push(['kviz',d.playerId]);
                else if(k==='kreirajSobuIPozovi') {
                    proveri(d.ceoIzbor && d.pozvani.length===1,'grupa');
                    pozivi.push(['klasika',d.pozvani[0]]);
                }else if(k!=='traziOsvezenjePrijatelja') throw Error(k);
            }};
            Game.prikaziCekanje=()=>{};
            KvizPoziv.povezi(Game.socket);
            m.poveziPretragu();
            const p=['Ana','Ђорђе','Milan','Zora','Ime'].map((ime,i)=>({
                ime,playerId:'p'+i,obostrano:i!==4,online:i!==3,zauzet:i===2
            }));
            const sync=(privatneSobe=true)=>m.primiSinhronizaciju({playerId:'ja',socketId:'s',
                privatneSobe,prijatelji:p.slice().reverse(),zahtevi:[],poslati:[]});
            const filtriraj=v=>{q('#prijatelji-upit').value=v;q('#prijatelji-upit').dispatchEvent(new Event('input'))};
            const dugmad=()=>[...document.querySelectorAll('.prijatelj-pozivi button')];
            sync(false);proveri(dugmad().length===8,'globalni čet ostaje odvojen');
            sync();proveri(dugmad().length===12,'samo potvrđeni');
            for(const t of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                document.body.dataset.tema=t;
                proveri(dugmad().every(b=>b.clientWidth>0 && b.scrollWidth<=b.clientWidth+1 && b.clientHeight>=38),'raspored '+t);
            }
            filtriraj('Milan');proveri(dugmad().map(b=>+b.disabled).join('')==='110','zauzet');
            filtriraj('Zora');proveri(dugmad().map(b=>+b.disabled).join('')==='110','van mreže');
            dugmad()[2].click();proveri(q('#chat-rules-modal.active'),'prihvatanje pravila');
            GlobalChatManager.prihvatiPravila();
            proveri(pozivi.length===1 && pozivi[0].join()==='cet,p3','čet sa odsutnim prijateljem');
            q('#cs-radnje button:last-child').click();
            proveri(q('#cs-prijatelji button[aria-pressed=true] bdi')?.textContent==='Zora','izabrani prijatelj u novoj sobi');
            CetSobe.zatvori();
            filtriraj('djordje');
            const staro=dugmad()[0];sync();staro.click();proveri(pozivi.length===1,'stari klik');
            for(const i of [0,1]){
                token=false;nastavak=null;dugmad()[i].click();
                proveri(!!nastavak,'ponuda dopune');
                UIManager.prikaziEkran('tokeni-screen');filtriraj('Ana');sync();
                token=true;nastavak();nastavak();
                proveri(pozivi.length===2+i && pozivi.at(-1).join()===(i?'kviz,p1':'klasika,p1'),'cilj posle dopune');
                KvizPoziv.zatvori();Game.cekanje=null;UIManager.prikaziEkran('soba-prijatelja-screen');filtriraj('djordje');
            }
            token=false;dugmad()[1].click();p[1].zauzet=true;sync();token=true;nastavak();
            proveri(pozivi.length===3,'zauzet posle dopune');
            token=false;dugmad()[2].click();proveri(pozivi.at(-1).join()==='cet,p1','čet bez tokena');
            CetSobe.zatvori();
            p[1].zauzet=false;sync();dugmad()[0].click();SinhronizacijaManager.generacijaProfila++;token=true;nastavak();
            proveri(pozivi.length===4,'stara sesija');
        });
        assert.deepEqual(errors,[]);
        console.log('OK 23/70 direktni pozivi');
    }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1});
