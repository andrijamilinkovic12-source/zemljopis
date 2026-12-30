const {chromium}=require('playwright'), fs=require('node:fs'), assert=require('node:assert/strict');
const read=name=>fs.readFileSync((process.argv.includes('--pre')&&name!=='pismo'?'arhiva/odziv-54/':'')+'www/'+name+'.js','utf8');
(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
 try{
 const page=await browser.newPage({viewport:{width:360,height:780},serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url()==='http://local.invalid/'?r.fulfill({contentType:'text/html',body:
 '<div id="game-board">'+Array.from({length:9},(_,i)=>'<input class="game-input" data-kategorija="'+i+'">').join('')+
 '</div><input id="daily" class="game-input"><button id="dnevni-potvrdi-unos"></button><div id="quiz"><input class="game-input kviz-text-input"></div><textarea id="chat-input" maxlength="180" rows="1"></textarea><span id="chat-character-count"></span><div id="custom-keyboard"></div>'}):r.abort());
 await page.goto('http://local.invalid/');
 const game=read('game').split('Game.init();')[0];
 const fx=read('efekti-pobede');
 for(const content of ['const PodesavanjaManager={postavke:{playerId:"test",haptika:false}};',read('pismo'),read('keyboard'),game,
 read('dnevniizazov'),read('globalchat'),read('zemljopis-kviz').split('KvizManager.init();')[0],
 fx.slice(fx.indexOf('function pokreniPlatno'),fx.lastIndexOf('return { pokreni,')),
 'function bindBoard(){'+game.slice(game.indexOf("document.addEventListener('input'"),game.indexOf('this.poveziSeNaServer();'))+'}'])
 await page.addScriptTag({content});
 assert.deepEqual(errors,[]);
 const result=await page.evaluate(async compass=>{
 const check=x=>{if(!x)throw Error('check '+new Error().stack)};
 const q=s=>document.querySelector(s), k=KeyboardManager,d=DnevniIzazovManager;
 Object.assign(Game,{trenutniMod:'solo',partijaId:'solo_test',aktivnaRundaId:'r',rundaUToku:true});
 bindBoard.call(Game);
 Object.assign(d,{izazovUToku:true,zavrsavanjeUToku:false,rokAt:0,indeks:0,odgovori:{},dnevniPodaci:{zadaci:[{kljuc:'x'}]}});
 q('#daily').oninput=e=>d.sacuvajUnos(e.target.value);
 KvizManager.dodajDugmeZaSlanje(q('#quiz'),'OK',()=>{});
 q('#chat-input').oninput=()=>GlobalChatManager.azurirajBrojacZnakova();
 k.init();
 const out={},raf=requestAnimationFrame,caf=cancelAnimationFrame,next=()=>new Promise(resolve=>raf(resolve));
 for(const hz of [60,90,120]){
 let fn,count=0,reads=0;
 window.requestAnimationFrame=f=>{fn=f;return 1};window.cancelAnimationFrame=()=>{fn=null};
 const stop=pokreniPlatno(document.body,'probe',()=>[()=>count++]);
 const canvas=q('.probe');Object.defineProperty(canvas,'clientWidth',{get(){reads++;return 300}});
 for(let i=0;i<hz*5;i++)fn(100+i*1000/hz);
 out[hz]={count,reads};stop();window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf;
 }
 // Simulacija rada kompasa sa cenom od 2 ms po crtanju.
 const src=compass.slice(compass.indexOf('let world=dial;'),compass.indexOf('const observer=new IntersectionObserver'));
 const run=new Function('clock','performance','setTimeout','clearTimeout','requestAnimationFrame','cancelAnimationFrame', 'const dial=null,tau=2*Math.PI;'+src+';visible.add({paint(){clock.n++;clock.t+=2}});refresh();');
 for(const hz of [60,90,120]){
 const clock={t:100,n:0};let job;
 const schedule=(fn,ms)=>{job={fn,at:clock.t+ms};return 1},cancel=()=>job=null;
 run(clock,{now:()=>clock.t},schedule,cancel,fn=>schedule(fn,(Math.floor(clock.t*hz/1000+1e-6)+1)*1000/hz-clock.t),cancel);
 while(job&&job.at<5099.99){clock.t=job.at;const fn=job.fn;job=null;fn(clock.t)}
 out[hz].compass=clock.n;
 }
 let scrollReads=0;const height=Object.getOwnPropertyDescriptor(Element.prototype,'scrollHeight').get;
 Object.defineProperty(q('textarea'),'scrollHeight',{get(){scrollReads++;return height.call(this)}});
 const overlay=document.createElement('div');document.body.append(overlay);
 let frames=0;
 const stop=pokreniPlatno(overlay,'real',()=>[(ctx,t)=>{frames++;ctx.fillRect(t,0,10,10)}]);
 const c=q('.real');c.style.cssText='position:fixed;width:210px;height:90px';
 const key=q('[data-key="A"]');
 for(const [name,input] of Object.entries({board:q('input'),daily:q('#daily'),quiz:q('.kviz-text-input'),chat:q('textarea')})){
 if(name!=='chat')input.click();else k.hideKeyboard();
 const times=[];
 for(let i=0;i<660;i++){
 if(i%30===0){input.value='';await next()}
 const start=performance.now();
 if(name==='chat'){input.value+='A';input.dispatchEvent(new Event('input',{bubbles:true}))}
 else key.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:0}));
 const ms=performance.now()-start;if(i>=60)times.push(ms);
 check(input.value==='A'.repeat(i%30+1));
 if(name==='board')check(Game.ucitajTablu('solo').odgovori[0]===input.value);
 if(name==='daily')for(const s of [localStorage,sessionStorage])check(JSON.parse(s[d.kljucSesije]).odgovori.x===input.value);
 if(name==='quiz')check(!q('.kviz-round-submit').disabled);
 if(name==='chat')check(q('span#chat-character-count').textContent===input.value.length+'/180');
 }
 times.sort((a,b)=>a-b);
 out[name]=[times[299],times[569],times.reduce((a,b)=>a+b)/600].map(v=>+v.toFixed(4));
 }
 check(frames>0);c.style.width='220px';await next();await next();await next();check(c.width===220);
 window.Animacije={neaktivna:true};const signal=()=>dispatchEvent(new Event('zemljopis-animacije'));signal();
 const paused=frames;await next();await next();check(frames===paused);window.Animacije.neaktivna=false;signal();await next();await next();check(frames>paused);stop();check(!c.isConnected);
 dispatchEvent(new Event('pagehide'));check(Game.ucitajTablu('solo').odgovori[0]==='A'.repeat(30));
 out.scrollReads=scrollReads;
 const chat=q('textarea');
 for(const n of [12,1,15,0]){
   chat.value='a\n'.repeat(n);chat.dispatchEvent(new Event('input',{bubbles:true}));
   check(chat.style.overflowY===(n>=12?'auto':'hidden'));
 }
 const a=q('input'),b=q('input[data-kategorija="1"]');
 a.click();b.click();a.click();b.click();
 check(k.activeInput===b);a.value='RESTORED';
 Game.trenutniMod='online';
 k.pritisniTaster('DŽ',false);
 check(Game.ucitajTablu('online').odgovori[0]==='RESTORED'&&Game.ucitajTablu('online').odgovori[1]==='DŽ');
 k.pritisniTaster('{backspace}',false);
 check(Game.ucitajTablu('online').odgovori[1]==='');
 k.hideKeyboard();await new Promise(resolve=>setTimeout(resolve,400));check(!k.activeInput);
 return out;
 },read('clay-props'));
 assert.deepEqual(errors,[]);
 if(!process.argv.includes('--pre')){
   for(const hz of [60,90,120]){
     assert.equal(result[hz].count,300);assert.equal(result[hz].compass,150);
     assert.equal(result[hz].reads,1);
   }
   assert.equal(result.scrollReads,660);
 }
 console.log(JSON.stringify(result));
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});

