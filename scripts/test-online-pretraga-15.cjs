// Izolovani isečak ekrana, bez učitavanja igre, naloga ili servera.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname,'../www',f),'utf8');
const html = read('index.html');
const ekran = html.slice(html.indexOf('<div id="online-igraci-screen"'),html.indexOf('<div id="soba-prijatelja-screen"'));
async function test() {
    const browser = await chromium.launch({channel:'msedge',args:['--disable-background-networking','--no-first-run','--disable-sync']});
    try {
        const context = await browser.newContext({offline:true,serviceWorkers:'block'});
        await context.route('**/*',r=>r.abort());
        const page = await context.newPage();
        await page.setContent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'"><body data-tema="grad">'+ekran.replace('class="screen"','class="screen active"'));
        await page.addStyleTag({content:read('style.css')});
        for (const f of ['nadimak.js','sobaprijatelja.js','onlineigraci.js','navigacija.js']) await page.addScriptTag({content:read(f)});
        await page.evaluate(()=>{
            window.PodesavanjaManager={postavke:{playerId:'self'},formatirajTekst:t=>t};
            window.paketi=[];
            window.Game={socket:{connected:true,id:'s',timeout(){return this},emit(k,d,cb){paketi.push({k,d});window.odgovor=(igraci)=>cb(null,{...d,uspeh:true,igraci})}}};
            window.m=OnlineIgraciManager;
            window.igraci=['Sunce','Ča','Čar','Čaj','Moča','Čaplja','Џеп','Ђак','Љиљан','Њива'].map((ime,i)=>({playerId:String(i),ime,online:true,zauzet:i===1||i===3}));
            igraci.push({playerId:'self',ime:'Ča'},{playerId:'x',ime:'Ča',sakrivenNaMrezi:true},{playerId:'o',ime:'Ča',online:false});
            m.init();m.ucitaj();odgovor(igraci);paketi.length=0;
        });
        const upit=page.locator('#online-upit'), broj=page.locator('#online-broj');
        const redovi=page.locator('#online-igraci-lista bdi');
        assert.equal(await upit.isEditable(),true);
        assert.equal(await broj.textContent(),'10 / 10');
        for(const [q,o] of [['č',6],['Ца',5],['Чa',5],['dz',1],['dj',1],['ђаK',1],['LJ',2],['nj',1],['   ',10]]){
            await upit.fill(q);
            assert.equal(await redovi.count(),o,q);
        }
        await page.evaluate(()=>m.renderLista([{playerId:'long',ime:'ЉЊЏЂ'.repeat(5),online:true}]));
        await upit.fill('LjNjDzDj'.repeat(5));
        assert.equal((await upit.inputValue()).length,40);
        assert.equal(await redovi.count(),1);
        await page.evaluate(()=>m.renderLista(igraci));
        await upit.fill(' ca ');
        assert.deepEqual(await redovi.allTextContents(),['Ča','Čaj','Čaplja','Čar','Moča']);
        assert.equal(await page.evaluate(()=>paketi.length),0);
        await upit.evaluate(el=>el.setSelectionRange(2,2));
        await page.evaluate(()=>{m.ucitaj();odgovor(igraci.slice(0,3))});
        assert.equal(await broj.textContent(),'2 / 3');
        assert.deepEqual(await upit.evaluate(el=>[el.value,el.selectionStart,document.activeElement===el]),[' ca ',2,true]);
        assert.deepEqual(await page.evaluate(()=>paketi),[{k:'traziOnlineIgrace',d:{playerId:'self',redni:3}}]);
        await page.evaluate(()=>m.ponisti('Čekamo vezu sa serverom.'));
        assert.equal(await redovi.count(),0);
        assert.equal(await upit.inputValue(),' ca ');
        await page.evaluate(()=>{m.ucitaj(true);odgovor(igraci)});
        assert.equal(await broj.textContent(),'5 / 10');
        await upit.press('Enter');
        assert.ok(!await upit.evaluate(el=>document.activeElement===el));
        await upit.focus();
        await page.evaluate(()=>window.zemljopisNazad());
        assert.ok(!await upit.evaluate(el=>document.activeElement===el));
        assert.equal(await upit.inputValue(),' ca ');
        await page.locator('#online-obrisi').click();
        assert.equal(await redovi.count(),10);
        await upit.fill('nema');
        assert.match(await page.locator('.online-igraci-empty').textContent(),/Nema rezultata/);
        await page.evaluate(()=>m.renderLista([]));
        assert.match(await page.locator('.online-igraci-empty').textContent(),/nema drugih/);
        await page.evaluate(()=>m.renderLista(igraci));
        await upit.fill('Č');
        for(const width of [320,390]){
            await page.setViewportSize({width,height:640});
            for(const tema of ['drzava','okean','grad','planina','biljka','zivotinja','predmet']){
                assert.ok(await page.evaluate(t=>{
                    document.body.dataset.tema=t;
                    const kartica=document.querySelector('.online-pretraga');
                    const polje=document.querySelector('#online-upit');
                    return kartica.scrollWidth<=kartica.clientWidth+1 && polje.clientWidth>90 && document.querySelector('#online-igraci-lista').clientHeight>0;
                },tema),tema+' '+width);
            }
        }
        await page.evaluate(()=>{m.ucitaj();m.izlaz();odgovor(igraci)});
        assert.equal(await upit.inputValue(),'');
        assert.equal(await redovi.count(),0);
        console.log('OK 15/70');
    } finally {await browser.close()}
}
test().catch(e=>{console.error(e.message.split('\n')[0],e.stack.match(/test-online-pretraga-15.cjs:\d+/)?.[0]);process.exitCode=1});
