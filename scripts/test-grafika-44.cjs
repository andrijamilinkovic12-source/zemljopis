// Izolovan DOM, bez inicijalizacije igre, profila, servera i pristupa mreži.
const {chromium} = require('playwright');
const {readFileSync, readdirSync, mkdirSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const www = join(__dirname, '../www');
const read = f => readFileSync(join(www, f), 'utf8');
async function run() {
    const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'});
    try {
        const page = await browser.newPage({offline:true, isMobile:true, reducedMotion:'reduce'});
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const preview = async (name,selector) => {
            if (!process.argv.includes('--pregled')) return;
            const dir = join(__dirname,'../tmp/grafika-44');
            mkdirSync(dir,{recursive:true});
            await page.locator(selector).screenshot({path:join(dir,name+'.png')});
        };
        const html = read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
            .replace(/<link[^>]*href="([^"?]+\.css)[^>]*>/g,(_,f)=>'<style>'+read(f)+'</style>')
            .replace(/<link[^>]*>/gi,'').replace(/\s(?:href|on\w+)="[^"]*"/gi,'');
        const missing = new Set();
        await page.route('**/*',route=>{
            const url = new URL(route.request().url());
            if (url.origin !== 'https://grafika.invalid') return route.abort();
            if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:html});
            const f = url.pathname.slice(1);
            if (!/^(assets|fonts)\/[\w/-]+\.(png|svg|woff2|webp)$/.test(f) || missing.has(f)) return route.abort();
            return route.fulfill({path:join(www,f)});
        });
        await page.goto('https://grafika.invalid/');
        await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
        await page.evaluate(()=>{
            document.querySelector('.screen.active').classList.remove('active');
            document.querySelector('#main-menu').classList.add('active');
            document.body.dataset.tema='drzava';
            window.Capacitor={Plugins:{DisplayLayout:{topCutout:async()=>window.cut||{}}}};
            for (const [id,value] of Object.entries({'meni-online':'125','meni-dukati':'123456','meni-chat':'99'})){
                const el=document.getElementById(id);
                el.textContent=value;
                el.style.setProperty('--digits',value.length);
            }
        });
        await page.addScriptTag({content:read('menu-cutout.js')});
        for (const [width,height,gap] of [[320,568,0],[360,740,0],[430,932,0],[768,1024,0],[844,390,0],[320,640,5],[360,740,12],[390,844,26],[430,932,16],[768,1024,20]]) {
            await page.setViewportSize({width,height});
            await page.evaluate(async ({width,gap})=>{
                window.cut={width,safeTop:gap?32:0,left:width/2-gap,right:width/2+gap};
                dispatchEvent(new Event('resize'));
                await document.fonts.ready;
                await Promise.all([...document.querySelectorAll('.status-bar img')].map(im=>im.decode()));
                await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            },{width,gap});
            const box=await page.evaluate(()=>{
                const panel=document.querySelector('.status-bar');
                const rect=el=>el.getBoundingClientRect().toJSON();
                return {split:panel.classList.contains('status-split'),bar:rect(panel),
                    fields:[...panel.querySelectorAll('.status-field')].map(el=>[rect(el),rect(el.querySelector('.status-room-icon')),rect(el.querySelector('.status-value'))])};
            });
            assert.equal(box.split,!!gap);
            assert.equal(box.fields.length,4);
            assert(box.bar.left>=-1 && box.bar.right<=width+1 && box.bar.top>=-1);
            for(const [i,[field,icon,num]] of box.fields.entries()){
                const label=JSON.stringify({width,gap,i,field,icon,num});
                assert(icon.width>20 && icon.left>=field.left && icon.right<=num.left+1 && num.right<=field.right+1,label);
                assert(icon.top>=field.top-1 && icon.bottom<=field.bottom+1,label);
                if(gap) assert(i<2?field.right<=width/2-gap:field.left>=width/2+gap,label);
            }
            if ([320,390,430].includes(width)) await preview('panel-'+width+'-'+gap,'.status-bar');
        }
        async function grafika() {
            await page.addScriptTag({content:read('termini.js')});
            await page.addScriptTag({content:read('category-icons.js')});
            await page.addScriptTag({content:read('riznica.js').replace('RiznicaManager.init();','')});
            await page.addScriptTag({content:read('kolekcije.js')});
            await page.addScriptTag({content:read('podesavanja.js').replace('PodesavanjaManager.init();','')});
            await page.addScriptTag({content:read('zemljopis-kviz.js').split('KvizManager.init();')[0]});
            await page.evaluate(()=>document.dispatchEvent(new Event('DOMContentLoaded')));
        }
        await grafika();
        const ids=await page.evaluate(()=>PodesavanjaManager.avatari.map(a=>a.id));
        assert.equal(new Set(ids).size,24);
        const files=dir=>readdirSync(join(www,'assets',dir)).filter(f=>f.endsWith('.png')).sort();
        assert.deepEqual(files('avatars/mini'),ids.map(id=>id+'.png').sort());
        assert.deepEqual(files('avatars'),ids.map(id=>id+'-clay-soft-matte-3d.png').sort());
        assert.deepEqual(files('putnici'),files('avatars/mini'));
        const models=read('../scripts/putnici-3d.mjs').split('const likovi = {')[1].split('};')[0];
        for(const id of ids) assert(models.includes(id+': [['),id);
        await page.setViewportSize({width:900,height:1000});
        await page.evaluate(async ()=>{
            const check=(ok,why)=>{if(!ok) throw Error(why)};
            const image=async(src,w,h=w)=>{
                const img=new Image();img.src=src;await img.decode();
                check(img.naturalWidth===w&&img.naturalHeight===h,src);
                return img;
            };
            const sheet=document.createElement('div');
            sheet.id='uzorci';
            sheet.style='position:fixed;inset:0 auto auto 0;width:900px;background:#19283f;z-index:999999;display:grid;grid-template-columns:repeat(6,1fr);padding:10px;gap:4px';
            document.body.append(sheet);
            const p=PodesavanjaManager;
            for(const a of p.avatari){
                const id=a.id, src=KvizManager.izvorAvatara(id);
                check(src===p.izvorAvatara(id)&&src==='assets/avatars/mini/'+id+'.png',id);
                await image(p.izvorAvatara(id,true),432);
                const mini=await image(src,216),walk=await image('assets/putnici/'+id+'.png',600,672);
                const circle=document.createElement('div');
                circle.className='kviz-match-intro-avatar';
                circle.append(mini);sheet.append(circle);
                const style=getComputedStyle(mini);
                const scale=Number(style.scale);
                const [dx,dy=0]=style.translate.split(' ').map(v=>parseFloat(v)*2.16);
                const mask=document.createElement('canvas');
                mask.width=mask.height=216;
                const pixels=mask.getContext('2d');
                pixels.drawImage(mini,0,0);
                const data=pixels.getImageData(0,0,216,216).data;
                for(let k=0;k<216*216;k++) if(data[4*k+3]>90){
                    const x=(k%216-107.5)*scale+dx, y=(Math.floor(k/216)-107.5)*scale+dy;
                    check(x*x+y*y<=108*108,'Krug '+id+' '+Math.hypot(x,y));
                }
                circle.remove();
                const frame=document.createElement('canvas');frame.width=120;frame.height=168;
                const ctx=frame.getContext('2d');
                for(let i=0;i<20;i++){
                    ctx.clearRect(0,0,120,168);
                    ctx.drawImage(walk,i%5*120,Math.floor(i/5)*168,120,168,0,0,120,168);
                    check(ctx.getImageData(0,0,120,168).data.some((v,k)=>k%4===3&&v>200),id+' '+i);
                }
                ctx.clearRect(0,0,120,168);
                ctx.drawImage(walk,120,504,120,168,0,0,120,168);
                const pair=document.createElement('div');pair.style='display:flex;align-items:center';
                mini.style='width:86px;height:86px';frame.style.width='55px';
                pair.append(mini,frame);sheet.append(pair);
            }
            check(KvizManager.izvorAvatara('__proto__')===p.izvorAvatara('atlas'),'nepoznat ID');
            const rooms=[...new Set([...document.querySelectorAll('#main-menu img[src^="assets/sobe-mat/"]')].map(i=>i.getAttribute('src').split('?')[0]))];
            check(rooms.length===13,'medaljoni');
            const row=()=>{const div=document.createElement('div');div.style='padding:7px 0;grid-column:1/-1;display:flex;justify-content:space-around;align-items:center';sheet.append(div);return div};
            const menu=row();
            for(const src of rooms){const im=await image(src,256);im.width=58;menu.append(im)}
            const cats=Object.keys(CategoryIcons.categories);
            check(cats.length===7,'kategorije');
            for(const svg of [false,true]){
                const line=row();
                for(const id of cats){
                    line.insertAdjacentHTML('beforeend',CategoryIcons.iconHtml(id));
                    const img=line.lastElementChild.firstElementChild;
                    line.lastElementChild.style='width:55px;height:55px';
                    img.loading='eager';
                    if(svg)img.dispatchEvent(new Event('error'));
                    await img.decode();
                    check(img.naturalWidth===(svg?64:512),id);
                }
            }
            const cards=row();
            for(let i=1;i<=43;i++){
                const src='assets/kolekcije/'+i;
                await image(src+'.png',512);
                const thumb=await image(src+'-m.png',240);
                if(i%5===1){thumb.width=86;cards.append(thumb)}
            }
        });
        await preview('uzorci','#uzorci');
        await page.evaluate(()=>{
            document.querySelector('#uzorci').remove();
            document.querySelector('#main-menu').classList.remove('active');
            document.querySelector('#zemljopis-kviz-screen').classList.add('active');
            document.querySelector('#kviz-lobi').hidden=true;
            document.querySelector('#kviz-igra').hidden=false;
            window.cut={};
        });
        for(const width of [320,350,351,430]) {
            await page.setViewportSize({width,height:800});
            await page.evaluate(async width=>{
                const frames=[...document.querySelectorAll('.kviz-duel-avatar')];
                const size=width<=350?30:35;
                const box=e=>e.getBoundingClientRect();
                const baseline=frames.map(box);
                if(frames.length!==2) throw Error('okviri duela');
                for(const id of [...PodesavanjaManager.avatari.map(a=>a.id),null]){
                    KvizManager.mojAvatar=id;
                    KvizManager.protivnik={avatar:id};
                    KvizManager.postaviAvatareDuela();
                    for(const [i,e] of frames.entries()){
                        const img=e.querySelector('img');
                        img.loading='eager';
                        if(!id) img.src='assets/profil-clay-3d.png';
                        await img.decode();
                        const a=box(e), b=box(img);
                        if(a.width!==size||a.height!==size||a.x!==baseline[i].x||a.y!==baseline[i].y||
                           b.left<a.left||b.right>a.right||b.top<a.top||b.bottom>a.bottom)
                            throw Error(JSON.stringify({width,id,i,a,b,base:baseline[i]}));
                    }
                }
                KvizManager.mojAvatar='nova';
                KvizManager.protivnik={avatar:'andrej'};
                KvizManager.postaviAvatareDuela();
                await Promise.all(frames.map(e=>e.querySelector('img').decode()));
            },width);
            if(width===320||width===430) await preview('duel-'+width,'.kviz-duel-bar');
        }
        missing.add('assets/avatars/mini/atlas.png');
        missing.add('assets/avatars/atlas-clay-soft-matte-3d.png');
        missing.add('assets/kolekcije/1-m.png');
        missing.add('assets/avatars/mini/iris.png');
        missing.add('assets/category-grad-clay-3d.png');
        missing.add('assets/riznica-tema-grad-clay-3d.png');
        // Nov dokument bez dekodiranih slika iz prethodne provere.
        await page.reload();
        await grafika();
        await page.evaluate(()=>{
            const img=document.querySelector('#kviz-moj-avatar');
            img.loading='eager';img.src=KvizManager.izvorAvatara('atlas');
            document.querySelector('#kviz-poziv-slika').src=KvizManager.izvorAvatara('iris');
            document.querySelector('#riznica-sadrzaj').innerHTML='<img class="riznica-artikal-slika" data-rezerva="assets/category-grad-clay-3d.png" src="assets/riznica-tema-grad-clay-3d.png">';
            document.querySelector('#album-lista').innerHTML='<img src="assets/kolekcije/1-m.png?v=2">';
        });
        assert.deepEqual(errors,[]);
        await page.waitForFunction(()=>document.querySelector('#kviz-moj-avatar').src.endsWith('/profil-clay-3d.png')&&
            document.querySelector('#kviz-poziv-slika').src.endsWith('/iris-clay-soft-matte-3d.png')&&
            document.querySelector('#riznica-sadrzaj img').src.endsWith('/category-grad.svg')&&
            document.querySelector('#album-lista img').src.endsWith('/1.png?v=2'),null,{timeout:3000});
        assert.deepEqual(errors,[]);
        console.log('44 OK — 10 panela, 13 medaljona, 7 PNG/SVG parova, 43 kartice, 24 portreta i 480 kadrova, zamene.');
    } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
