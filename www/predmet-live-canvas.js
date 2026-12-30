(() => {
    'use strict';

    const root = 'assets/predmet-clay/';
    const tau = 2*Math.PI;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    canvas.className = 'theme-live-png';
    canvas.setAttribute('aria-hidden','true');
    const ctx = canvas.getContext('2d',{alpha:false});
    let assets, loading, screen, request, previous = null, seconds = 0, generation = 0;

    function loadImage(url) {
        return new Promise((resolve,reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = url;
        });
    }

    function loadMaterial() {
        if (window.PredmetGlobePNG) return Promise.resolve(window.PredmetGlobePNG);
        return new Promise((resolve,reject) => {
            const script = document.createElement('script');
            script.onload = () => { script.remove(); resolve(window.PredmetGlobePNG); };
            script.onerror = error => { script.remove(); reject(error); };
            script.src = root+'globe-png.js';
            document.head.appendChild(script);
        });
    }

    async function pixels(url) {
        const img = await loadImage(url);
        const scratch = document.createElement('canvas');
        scratch.width = img.width;
        scratch.height = img.height;
        const g = scratch.getContext('2d',{willReadFrequently:true});
        g.drawImage(img,0,0);
        try { return g.getImageData(0,0,img.width,img.height); }
        finally { scratch.width = scratch.height = 1; }
    }

    async function globeRenderer() {
        const maps = await loadMaterial();
        const slojevi = ['texture','material','shade','coverage','home'].map(name=>()=>pixels(maps[name]));
        const [texture, material, shade, coverage, home] = await
            (window.RitamUredjaja?.slike(slojevi, 1) ?? Promise.all(slojevi.map(fn=>fn())));
        const surface = texture.data;
        for (let i=0; i<surface.length; i+=4) surface[i+3] = material.data[i];
        const w = home.width, h = home.height, tw = texture.width, th = texture.height;
        const tile = document.createElement('canvas');
        tile.width=w; tile.height=h;
        const g=tile.getContext('2d');
        const frame=g.createImageData(w,h);
        const dst=frame.data;
        const us=new Float32Array(w*h), vs=new Float32Array(w*h);
        const corrections=new Float32Array(w*h*3);
        const active=[];
        const tilt=22*Math.PI/180, lat=17*Math.PI/180;
        const ct=Math.cos(tilt), st=Math.sin(tilt), cp=Math.cos(lat), sp=Math.sin(lat);
        for (let y=0; y<h; y++) {
            for (let x=0; x<w; x++) {
                const p=y*w+x;
                if (coverage.data[p*4]===0) continue;
                const nx=(772+x-894.8)/121.8, ny=(919+y-1040.2)/120;
                const nz=Math.sqrt(Math.max(0,1-nx*nx-ny*ny));
                const east=nx*ct+ny*st, pole=nx*st-ny*ct;
                us[p]=(Math.atan2(east,nz*cp-pole*sp)/tau+.5)*tw-.5;
                vs[p]=Math.max(0, Math.min(th-1.001,(.5-Math.asin(Math.max(-1,Math.min(1,pole*cp+nz*sp)))/Math.PI)*th-.5));
                dst[p*4+3]=coverage.data[p*4];
                active.push(p);
            }
        }
        const offsets=Uint32Array.from(active), rowBytes=tw*4, shadeStride=w*h*4;
        const lighting=shade.data;
        function paint(turn,reference=null) {
            const shift=turn*tw;
            // Subpixel registration of the photographed front eases through the
            // home orientation. Lighting is indexed by screen normal, not longitude.
            const register=Math.max(0,1-Math.min(turn,1-turn)*90);
            for(let i=0;i<offsets.length;i++) {
                const p=offsets[i], k=p*4;
                // One revolution, with half-texel padding at the seam.
                const wrapped=us[p]-shift+2*tw;
                const u=wrapped>=2*tw ? wrapped-2*tw : wrapped>=tw ? wrapped-tw : wrapped;
                const v=vs[p];
                const col=Math.floor(u), row=Math.floor(v), du=u-col, dv=v-row;
                const a=row*rowBytes+4*col, b=col+1===tw ? row*rowBytes : a+4;
                const wa=(1-du)*(1-dv), wb=du*(1-dv), wc=(1-du)*dv, wd=du*dv;
                const land=(wa*surface[a+3]+wb*surface[b+3]+wc*surface[a+rowBytes+3]+wd*surface[b+rowBytes+3])/255;
                for(let ch=0;ch<3;ch++) {
                    const value=wa*surface[a+ch]+wb*surface[b+ch]+wc*surface[a+rowBytes+ch]+wd*surface[b+rowBytes+ch]
                        +(1-land)*lighting[k+ch]+land*lighting[k+shadeStride+ch]-128;
                    if(reference) corrections[p*3+ch]=reference[k+ch]-value;
                    dst[k+ch]=register ? value+register*corrections[p*3+ch] : value;
                }
            }
            g.putImageData(frame,0,0);
        }
        paint(0,home.data);
        return turn => {
            if (turn===0) return;
            paint(turn);
            ctx.drawImage(tile,772,919);
        };
    }

    function load() {
        if (loading) return loading;
        const slojevi = [
            ()=>loadImage('assets/theme-live-v2/predmet.png'),()=>loadImage(root+'window.png'),
            ()=>loadImage(root+'lamplight.png'),globeRenderer,
            ()=>loadImage(root+'shelf-smoke.png'),()=>loadImage(root+'shelf-snow.png')
        ];
        loading = (window.RitamUredjaja?.slike(slojevi) ?? Promise.all(slojevi.map(fn=>fn()))).then(([room,sky,lamp,globe,smoke,snow]) => {
            assets={room,sky,lamp,globe,smoke,snow};
            return true;
        }).catch(() => {loading=null; return false;});
        return loading;
    }

    function drawShelf(atlas, x, y, w, h, columns, count, position) {
        const first = Math.floor(position);
        const next = (first+1)%count;
        const blend = position-first;
        ctx.drawImage(atlas, (first%columns)*w, Math.floor(first/columns)*h, w,h, x,y,w,h);
        if (blend > 0) {
            ctx.globalAlpha = blend;
            ctx.drawImage(atlas, (next%columns)*w, Math.floor(next/columns)*h, w,h, x,y,w,h);
            ctx.globalAlpha = 1;
        }
    }

    let fullFrame = true;
    canvas.addEventListener('contextrestored', () => { fullFrame = true; });
    function render() {
        if (fullFrame) {
            ctx.drawImage(assets.room,0,0);
            fullFrame = false;
        } else {
            // Shelf, window, lamp and globe. Restore the original pixels even
            // on the neutral poses where no sprite is drawn over them.
            ctx.drawImage(assets.room,61,557,125,86,61,557,125,86);
            ctx.drawImage(assets.room,38,189,191,106,38,189,191,106);
            ctx.drawImage(assets.room,794,0,251,144,794,0,251,144);
            ctx.drawImage(assets.room,0,872,748,625,0,872,748,625);
            ctx.drawImage(assets.room,772,919,279,578,772,919,279,578);
        }
        if (seconds > 0) {
            drawShelf(assets.smoke, 61,557,125,86,10,60, (seconds%10)*6);
            const snowPose = (seconds%75)*64/75;
            // Between the last refreeze and the next thaw the poster is exact.
            if (snowPose > 2 && snowPose < 52) {
                drawShelf(assets.snow, 38,189,191,106,8,64,snowPose);
            }
        }
        const wind=Math.sin(seconds*tau/75);
        if (Math.abs(wind)>.00001) {
            const pos=8+8*wind, a=Math.floor(pos), b=Math.min(a+1,16);
            ctx.drawImage(assets.sky,(a%6)*251,Math.floor(a/6)*144,251,144,794,0,251,144);
            if(pos>a) {
                ctx.globalAlpha=pos-a;
                ctx.drawImage(assets.sky,(b%6)*251,Math.floor(b/6)*144,251,144,794,0,251,144);
                ctx.globalAlpha=1;
            }
        }
        const dim=(1-Math.cos(seconds*tau/100))/2;
        if(dim>0) {
            ctx.globalAlpha=dim;
            ctx.drawImage(assets.lamp,0,872,748,625);
            ctx.globalAlpha=1;
        }
        assets.globe((seconds%60)/60);
    }

    function tick(now) {
        if(previous===null || now-previous>=(window.RitamUredjaja?.korak(now) ?? 1000/30) - 1) {
            if(previous!==null) seconds=(seconds+(now-previous)/1000)%300;
            previous=now;
            render();
        }
        request=requestAnimationFrame(tick);
    }
    function hide() {
        generation++;
        cancelAnimationFrame(request);
        previous=null; screen=null;
        canvas.hidden=true;
        canvas.remove();
    }
    function show(target,animate=true) {
        if(!ctx || screen===target) return;
        hide();
        screen=target;
        fullFrame=true;
        const current=generation;
        if (canvas.width === 1) {
            canvas.width = 1051;
            canvas.height = 1497;
        }
        target.appendChild(canvas);
        load().then(ready=>{
            if (generation !== current) return;
            if (!ready) { hide(); window.dispatchEvent(new Event('theme-live-failed')); return; }
            render(); canvas.hidden=false;
            if(animate) request=requestAnimationFrame(tick);
        });
    }
    function seek(time) {
        seconds=time%300; previous=null;
        if(screen && !canvas.hidden) render();
    }
    async function release(stillUnused) {
        const pending = loading;
        if (pending) await pending;
        if (screen || !stillUnused() || (loading && pending !== loading)) return;
        loading = null;
        assets = null;
        canvas.width = canvas.height = 1;
    }

    window.PredmetLiveCanvas={ show, hide, release, seek};
})();
