// Izolovani prikaz, nema ucitavanja game.js, naloga, servera ili udaljenih resursa.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../www'),pre=process.argv.includes('--pre');
const read=n=>fs.readFileSync(path.join(pre&&fs.existsSync('arhiva/uredjaji-56/www/'+n)?'arhiva/uredjaji-56/www':root,n),'utf8');
(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
 try{
 const page=await browser.newPage({offline:true,serviceWorkers:'block',viewport:{width:320,height:568}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{
   const u=new URL(r.request().url()),f=u.pathname.slice(1);
   if(u.origin!=='https://uredjaj.invalid')return r.abort();
   if(!f)return r.fulfill({contentType:'text/html',body:'<!doctype html><body data-tema="drzava"><div id="main-menu" class="screen active"></div><input class="game-input"><div id="custom-keyboard"></div>'});
   if(!/^(assets|fonts)\/[\w/-]+\.(png|svg|webp|woff2)$/.test(f)&&f!=='assets/predmet-clay/globe-png.js')return r.abort();
   return r.fulfill({path:path.join(root,f)});
 });
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 await page.goto('https://uredjaj.invalid/');
 await page.evaluate(legacy=>{
  for(const k of ['hardwareConcurrency','deviceMemory'])Object.defineProperty(navigator,k,{value:2});
  if(legacy){delete Array.prototype.at;delete HTMLImageElement.prototype.decode;window.ResizeObserver=window.IntersectionObserver=undefined}
  window.PodesavanjaManager={postavke:{haptika:false},zvukPauziran:()=>window.zemljopisZvukPauza};
 },process.argv.includes('--legacy'));
 await page.addStyleTag({content:read('style.css')});
 for(const f of ['animacije','pismo','keyboard','clay-props','asset-preloader','drzava-live-canvas','grad-live-canvas','planina-live-canvas','reka-lily-tracks','reka-live-canvas','assets/zivotinja-clay/layout','zivotinja-live-canvas','predmet-live-canvas','theme-live-png']){
  await page.addScriptTag({content:read(f+'.js')});
 }
 assert.deepEqual(errors,[]);
 const results={};
 for(const theme of ['drzava','grad','planina','okean','biljka','zivotinja','predmet']){
  await page.evaluate(t=>document.body.dataset.tema=t,theme);
  await page.waitForFunction(t=>{
   if(document.body.dataset.scena!==t)return false;
   const el=document.querySelector('body > .theme-live-png:not([hidden])');
   return el && (t==='biljka'?el.tagName==='IMG'&&el.naturalWidth:el.tagName==='CANVAS'&&el.width>1);
  },theme,{timeout:20000});
  results[theme]=await page.evaluate(()=>{
   const el=document.querySelector('body > .theme-live-png:not([hidden])');
   return [el.naturalWidth||el.width,el.naturalHeight||el.height];
  });
  if(theme!=='biljka')assert.deepEqual(results[theme],['zivotinja','predmet'].includes(theme)?[1051,1497]:[588,1045]);
 }
 await page.setViewportSize({width:568,height:320});
 await page.evaluate(()=>{
   KeyboardManager.init();const input=document.querySelector('input');
   input.click();KeyboardManager.pritisniTaster('DŽ',false);
   if(input.value!=='DŽ'||[1,2].at(-1)!==2)throw Error('unos');
   KeyboardManager.hideKeyboard();
 });
 for(let i=0;i<3;i++){
  await page.evaluate(()=>{window.zemljopisZvukPauza=true;dispatchEvent(new Event('zemljopis-zvuk-stanje'));dispatchEvent(new Event('zemljopis-memorija'))});
  await page.waitForFunction(()=>!document.querySelector('body > canvas.theme-live-png:not([hidden])'));
  await page.evaluate(()=>{window.zemljopisZvukPauza=false;dispatchEvent(new Event('zemljopis-zvuk-stanje'))});
  await page.waitForFunction(()=>document.querySelector('body > canvas.theme-live-png:not([hidden])')?.width===1051);
 }
 assert.equal(await page.locator('input').inputValue(),'DŽ');assert.deepEqual(errors,[]);
 console.log(JSON.stringify(results));
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
