// Lokalni sat i zamene za slike. Ne pokrece igru ili mrezu.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const pre=process.argv.includes('--pre'), read=n=>fs.readFileSync((pre?'arhiva/uredjaji-56/':'')+'www/'+n+'.js','utf8');
const out={};
function setup(low=false){
 const document=Object.assign(new EventTarget(),{hidden:false,body:{classList:{toggle(){}}},querySelectorAll:()=>[]});
 const window=Object.assign(new EventTarget(),{matchMedia:()=>({matches:false,addEventListener(){}})});
 const ctx=vm.createContext({window,document,Event,clearTimeout,setTimeout,navigator:low?{hardwareConcurrency:2,deviceMemory:2}:{},performance:{now:()=>0}});
 vm.runInContext(read('animacije'),ctx);return ctx;
}
async function main(){
 for(const name of ['drzava','grad','planina','reka','zivotinja','predmet','splash']){
  const ctx=setup(),code=read(name==='splash'?'splash-live':name+'-live-canvas');
  const start=code.indexOf('function tick(now)'),end=code.indexOf('\n    }',start);
  assert(start>0&&end>start);
  let count=0;Object.assign(ctx,{render:()=>count++,requestAnimationFrame:()=>1,activeScreen:true,previous:null,last:0,lastTime:0,cycle:300,seconds:0,elapsed:0,LOOP_MS:100000});
  vm.runInContext(code.slice(start,end+6),ctx);
  let now=100;const phase=(n,step)=>{count=0;for(let i=0;i<n;i++){ctx.tick(now);now+=step}return count};
  const normal=phase(180,1000/60);
  phase(90,40);
  const slow=phase(100,40);
  phase(420,1000/60);
  const recovered=phase(180,1000/60);
  assert.equal(normal,90);assert.equal(recovered,90);assert.equal(slow,pre?100:50);
  ctx.window.dispatchEvent(new Event('zemljopis-memorija'));
  const pressure=phase(180,1000/60);assert.equal(pressure,pre?90:60);
  phase(600,1000/60);assert.equal(phase(180,1000/60),90);
  out[name]=[normal,slow,recovered,pressure];
 }
 for(const low of [false,true]){
  const ctx=setup(low);let active=0,peak=0,total=0;
  ctx.Image=class {set src(url){total++;peak=Math.max(peak,++active);setImmediate(()=>{active--;this.onload()})}};
  ctx.document.createElement=()=>({addEventListener(){},setAttribute(){},getContext(){return {}}});
  vm.runInContext(fs.readFileSync('www/assets/zivotinja-clay/layout.js','utf8'),ctx);
  vm.runInContext(read('zivotinja-live-canvas').replace('window.ZivotinjaLiveCanvas =','window.load=load;window.ZivotinjaLiveCanvas ='),ctx);
  assert(await ctx.window.load());assert.equal(total,ctx.window.ZivotinjaClayParts.length+2);
  out[low?'low':'normal']={peak,total};
  if(low&&!pre)assert.equal(peak,2);
  if(!low)assert.equal(peak,total);
 }
 if(!pre){
  const ctx=setup(), r=ctx.window.RitamUredjaja;
  let now=1;
  for(const hz of [60,90,120]){
    for(let i=0;i<5*hz;i++){
      now+=1000/hz;
      assert.equal(r.korak(now),1000/30);
      assert.equal(r.korak(now),1000/30);
    }
  }
  now+=3000;assert.equal(r.korak(now),1000/30);
  ctx.window.dispatchEvent(new Event('zemljopis-memorija'));
  assert.equal(r.korak(now),50);
  await assert.rejects(r.slike([async()=>{throw Error('test')},async()=>1]));
  assert.deepEqual(Array.from(await r.slike([async()=>2,async()=>1])),[2,1]);
  for(let i=0;i<300;i++)r.korak(now+=1000/60);
  assert.equal(r.stednja,false);
 }
 console.log(JSON.stringify(out));
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
