// Izolovan DOM, bez učitavanja igre, profila i mrežnih resursa.
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const read = f => readFileSync(require('node:path').join(__dirname,'../www',f),'utf8');

const loadIcons=async page=>page.evaluate(async urls=>{
    const levels=[];
    for(const src of urls){
        const image=new Image();
        image.src=src;
        await image.decode();
        const canvas=document.createElement('canvas');
        canvas.width=image.width; canvas.height=image.height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(image,0,0);
        const data=ctx.getImageData(0,0,image.width,image.height).data;
        const light=x=>x<=10?x/3294.6:((x/255+.055)/1.055)**2.4;
        const values=[];
        for(let i=0;i<data.length;i+=4) if(data[i+3]>=250){
            values.push(.05+.2126*light(data[i])+.7152*light(data[i+1])+.0722*light(data[i+2]));
        }
        values.sort((a,b)=>a-b);
        levels.push(values[Math.floor(values.length/2)]);
    }
    return levels;
},['potvrdi','papirni-avion','dodaj-prijatelja'].map(f=>'data:image/png;base64,'+readFileSync(require('node:path').join(__dirname,'../www/assets',f+'-clay-3d.png')).toString('base64')));

async function run() {
    const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'});
    try {
        const page = await browser.newPage({offline:true, isMobile:true, hasTouch:true, reducedMotion:'reduce'});
        const errors = [];
        page.on('pageerror', e=>errors.push(e.message));
        await page.route('**/*', r=>r.abort());
        await page.setContent(read('index.html')
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
            .replace(/<link[^>]*href="([^"?]+\.css)[^>]*>/g, (_,f)=>'<style>'+read(f)+'</style>')
            .replace(/<link[^>]*>/gi,'').replace(/\s(?:src|href|on\w+)="[^"]*"/gi,''));
        for(const name of ['termini','pismo','podesavanja','managers','keyboard','zemljopis-kviz','dnevniizazov','menu-cutout','sobaprijatelja','kosovo-poruka']) {
            const src=read(name+'.js').split('KvizManager.init();')[0];
            await page.addScriptTag({content:src});
        }
        await page.evaluate(()=>{
            window.q=s=>document.querySelector(s);
            window.check=(ok,msg)=>{if(!ok) throw Error(msg);};
            window.show=id=>UIManager.prikaziEkran(id,true);
            window.frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
            document.body.dataset.tema='drzava';
            PodesavanjaManager.poveziStranicePodesavanja();
            KeyboardManager.init();
            SobaPrijateljaManager.posaljiZahtevPoImenu();
            const input=q('#unos-novog-prijatelja');
            check(input.getAttribute('aria-invalid')==='true' && q('#stanje-zahteva').textContent,'Prazno ime');
            input.dispatchEvent(new Event('input'));
            check(!input.hasAttribute('aria-invalid') && !q('#stanje-zahteva').textContent,'Brisanje greške');
        });
        for(const [width,height] of [[320,568],[360,740],[568,320],[800,1280]]) {
            await page.setViewportSize({width,height});
            await page.evaluate(async()=>{
                show('main-menu');
                await frame();
                const button=q('.settings-btn');
                button.focus();
                show('podesavanja-screen');
                await frame();
                check(getComputedStyle(q('#podesavanja-screen')).animationDuration==='0.001s','Smanjeno kretanje');
                q('#kartica-0').focus();
                q('#kartica-0').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
                check(document.activeElement===q('#kartica-1') && q('#panel-0').inert && !q('#panel-1').inert,'Kartice');
                PodesavanjaManager.idiNaStranicuPodesavanja(0,false);
                q('#main-menu').scrollTop=0;
                show('main-menu');
                await frame();
                const r=button.getBoundingClientRect();
                check(document.activeElement===button && r.top>=-1 && r.bottom<=innerHeight+1,'Fokus menija '+innerWidth);
                check(!document.body.classList.contains('keyboard-open'),'Tastatura');
                show('podesavanja-screen');
                show('main-menu');
                const dialog=q('#kviz-izbor');
                dialog.showModal();
                await frame();
                check(dialog.contains(document.activeElement),'Fokus dijaloga');
                dialog.close();
            });
        }
        await page.evaluate(()=>{
            const live=q('#najava-vremena');
            for(const pismo of ['latinica','cirilica']) {
                PodesavanjaManager.postavke.pismo=pismo;
                KeyboardManager.renderKeyboard();
                check(getComputedStyle(q('.kb-key')).touchAction==='none','Dodir tastature');
                for(const [screen,id,start] of [['game-board','timer-display',120],['dnevni-izazov-screen','dnevni-tajmer',60],['zemljopis-kviz-screen','kviz-tajmer',30]]) {
                    show(screen);
                    const key=pismo+screen;
                    const pragovi=[];
                    for(const n of [start,start,29+Math.min(start-29,2),30,30,29,10,9,11,10,5,5,1,0,0]) {
                        const old=live.firstChild;
                        UIManager.azurirajTajmer(n,id,key);
                        if(live.firstChild!==old) pragovi.push(n);
                    }
                    check(pragovi.join(',')===(start>30?start+',':'')+'30,10,5,0',id+' '+pragovi);
                    check(/истекло/i.test(live.textContent)===(pismo==='cirilica'),'Pismo');
                }
                const list=q('#kviz-runda-sadrzaj');
                list.replaceChildren();
                const map=document.createElement('div');
                map.className='kviz-map-picker';
                list.append(map);
                check(getComputedStyle(map).touchAction==='none','Dodir karte');
                map.remove();
                KvizManager.renderujEmoji(list,{izazovi:[{naziv:'Grad',emoji:'🌍'}]});
                const field=list.querySelector('input');
                check(field.ariaLabel && q('#'+field.getAttribute('aria-describedby')).textContent==='🌍','Opis polja');
                list.replaceChildren();
                KvizManager.renderujUljeza(list,{izazovi:[{naziv:'Uljez',opcije:['A','B']}]});
                const options=list.querySelectorAll('.kviz-option');
                options[0].click(); options[1].click();
                check(options[0].ariaPressed==='false' && options[1].ariaPressed==='true' && options[1].classList.contains('selected'),'Uljez');
                const daily=q('#dnevni-izazov-polja');
                DnevniIzazovManager.sacuvajUnos=()=>{};
                DnevniIzazovManager.prikaziSpojnice(daily,{levo:['A','B'],opcije:['C','D']},[]);
                const pair=daily.querySelectorAll('button');
                pair[1].click();
                check(pair[1].ariaPressed==='true' && pair[2].ariaPressed==='true','Spajanje');
                pair[1].click();
                check(pair[1].ariaLabel.endsWith(pismo==='cirilica'?'Б':'B') && pair[0].ariaPressed==='true','Promena para');
                for(const status of ['slanje','uspeh','greska','istek']){
                    KvizManager.postaviTekst('kviz-answer-status',status,status);
                    const msg=q('#kviz-answer-status');
                    check(msg.dataset.stanje===status && msg.ariaLive===(status==='istek'?'off':'polite'),'Status '+status);
                }
                const input=q('#unos-predmet');
                for(const [value,correct,sign] of [['',false,'—'],['x',false,'✗'],['y',true,'✓']]){
                    UIManager.zakljucajIObojiPolje(input,correct,value);
                    check(input.getAttribute('aria-description') && input.parentElement.querySelector('.ishod-polja').textContent===sign,'Ishod');
                }
                const country=q('#unos-drzava');
                UIManager.zakljucajIObojiPolje(country,false,'Kosovo');
                check(country.parentElement.querySelector('.ishod-polja').textContent==='0','Poseban ishod');
                UIManager.pripremiPolja();
                check(!input.hasAttribute('aria-description') && !q('.ishod-polja'),'Reset');
            }
        });
        await page.keyboard.press('Tab');
        const ratios=await page.evaluate(icons=>{
            const luminance=rgb=>rgb.match(/[\d.]+/g).slice(0,3).reduce((sum,c,i)=>{
                const n=c/255;
                return sum+[.2126,.7152,.0722][i]*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
            },.05);
            const contrast=(a,b)=>Math.max(a/b,b/a);
            const minima={tekst:Infinity,ikone:Infinity,fokus:Infinity};
            for(const theme of PodesavanjaManager.dozvoljeneTeme){
                document.body.dataset.tema=theme;
                for(const s of ['#profil-setup-submit','.soba-prijatelja-add-btn','#game-board .btn-finish','#btn-next-round','#dnevni-potvrdi-unos','#kviz-poziv-da','#kviz-poziv-ne','.toplista-tab.active','#sacuvaj-nadimak','.global-chat-send','#modal-btn']){
                    const el=q(s);
                    el.disabled=false;
                    const style=getComputedStyle(el);
                    const icon=['#sacuvaj-nadimak','.global-chat-send','.soba-prijatelja-add-btn'].indexOf(s);
                    const fg=luminance(style.color);
                    const stops=style.backgroundImage.match(/rgb\([^)]+\)/g);
                    check(stops?.length>=2,'Očekivan neprovidan gradijent '+s);
                    for(const stop of stops){
                        if(icon>=0) {
                            // Medijana neprovidnih piksela je uzorak, a ne dokaz za sve detalje ikone.
                            const ratio=contrast(icons[icon],luminance(stop));
                            check(ratio>=3,theme+' ikona '+s+' '+ratio);
                            minima.ikone=Math.min(minima.ikone,ratio);
                        }
                        if(icon!==0 && icon!==1) {
                            const ratio=contrast(fg,luminance(stop));
                            check(ratio>=4.5,theme+' '+s+' '+ratio);
                            minima.tekst=Math.min(minima.tekst,ratio);
                        }
                    }
                }
                show('main-menu');
                const btn=q('.settings-btn');
                btn.focus({focusVisible:true});
                const css=getComputedStyle(btn);
                check(css.outlineStyle==='solid' && css.boxShadow.includes('inset'),'Fokus '+theme+' '+[btn.matches(':focus-visible'),css.outlineStyle,css.boxShadow]);
                minima.fokus=Math.min(minima.fokus,contrast(luminance(css.outlineColor),luminance(css.boxShadow.match(/rgb\([^)]+\)/)[0])));
            }
            return minima;
        }, await loadIcons(page));
        assert.ok(ratios.fokus>=3);
        for (const role of ['button','textbox','tab']) {
            const empty=await page.getByRole(role,{name:'',exact:true,includeHidden:true})
                .evaluateAll(list=>list.map(e=>e.id || e.className));
            assert.deepEqual(empty,[],role+' bez pristupačnog naziva');
        }
        const session=await page.context().newCDPSession(page);
        await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});
        assert.ok(await page.evaluate(()=>visualViewport.scale>=1.99));
        assert.deepEqual(errors,[]);
        console.log('UI 43 OK',ratios);
    } finally { await browser.close(); }
}
run().catch(e=>{ console.error(e.message); process.exitCode=1; });
