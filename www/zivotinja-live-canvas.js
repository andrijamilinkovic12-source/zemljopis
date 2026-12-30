(() => {
    'use strict';

    const parts = window.ZivotinjaClayParts;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    canvas.className = 'theme-live-png';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d', {alpha:false});
    const images = {};
    let loading, target, request, previous = null, seconds = 0, generation = 0;

    // Each gesture starts and settles at rest. Periods divide the five-minute loop.
    function gesture(t, period, start, duration) {
        const u = ((t-start+period)%period)/duration;
        return u < 1 ? Math.sin(Math.PI*u)**2 : 0;
    }
    const wave = (t, period) => Math.sin(2*Math.PI*t/period);
    function wingSpread(t) {
        const age = t%50-7.5;
        if (age<=0 || age>=3.5) return 0;
        const u = Math.min(1,age/1.48,(3.5-age)/1.72);
        return u*u*(3-2*u);
    }
    const motion = {
        'big-cloud': t => wave(t,75),
        'left-cloud': t => wave(t,60),
        'middle-cloud': t => wave(t,50),
        'right-cloud': t => wave(t,100),
        owl: t => gesture(t,25,.8,4.6)-.8*gesture(t,25,13,3.5),
        bluebird: t => .9*gesture(t,15,2.5,1.5)-.5*gesture(t,15,4.4,1.2),
        goldbird: t => -.9*gesture(t,15,6.1,1.9)+.65*gesture(t,15,9.6,1.6),
        deer: t => gesture(t,30,5.8,5.4)-.78*gesture(t,30,19.4,4.6),
        fox: t => gesture(t,20,6.4,5.6)*Math.sin((t-6.4)*2*Math.PI/4)
            +.7*gesture(t,20,15,3.2),
        hedgehog: t => gesture(t,12,1.2,2)-.50*gesture(t,12,3.5,1.3),
        rabbit: t => gesture(t,15,11.5,2.9)-.75*gesture(t,15,7,1.4),
        'owl-wings': wingSpread,
        'fox-blink': t => gesture(t,60,5.2,.34)+gesture(t,60,31,.38)
            +gesture(t,60,49.3,.32)
    };

    function loadImage(name, path) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = async () => {
                try {
                    if (img.decode) await img.decode();
                    images[name] = img;
                    resolve();
                } catch (error) { reject(error); }
            };
            img.onerror = reject;
            img.src = path;
        });
    }

    function load() {
        if (!Array.isArray(parts)) return Promise.resolve(false);
        if (!loading) {
            const layers = parts.map(([name]) =>
                () => loadImage(name, 'assets/zivotinja-clay/'+name+'.png'+(name==='owl-wings'?'?v=5':'')));
            layers.push(() => loadImage('forest','assets/theme-live-v2/zivotinja.png'));
            layers.push(() => loadImage('waterfall','assets/zivotinja-clay/waterfall.png'));
            const posao = window.RitamUredjaja?.slike(layers) ?? Promise.all(layers.map(fn => fn()));
            loading = posao.then(() => true).catch(() => { loading = null; return false; });
        }
        return loading;
    }

    let fullFrame = true;
    canvas.addEventListener('contextrestored', () => { fullFrame = true; });
    function render() {
        if (fullFrame) {
            ctx.drawImage(images.forest,0,0);
            fullFrame = false;
        } else {
            // Restore every pose footprint before compositing overlapping animals.
            for (const [,x,y,w,h] of parts) ctx.drawImage(images.forest,x,y,w,h,x,y,w,h);
            ctx.drawImage(images.forest,123,484,191,138,123,484,191,138);
        }
        // The falling sheet and foam travel forward together. Sixty poses at
        // 24 fps give an exact number of turns in the five-minute scene.
        const waterPose = (seconds*24)%60;
        const frame = Math.floor(waterPose);
        const next = (frame+1)%60;
        ctx.drawImage(images.waterfall,(frame%8)*191,Math.floor(frame/8)*138,191,138,123,484,191,138);
        if (waterPose>frame) {
            ctx.globalAlpha = waterPose-frame;
            ctx.drawImage(images.waterfall,(next%8)*191,Math.floor(next/8)*138,191,138,123,484,191,138);
            ctx.globalAlpha = 1;
        }
        for (const [name,x,y,w,h,rest=8,last=16,cols=6] of parts) {
            const amount = motion[name](seconds);
            if (Math.abs(amount)<.0001) continue;
            const position = Math.min(last, Math.max(0,rest+(last-rest)*amount));
            // The two opaque wings share one high-resolution pose track. Draw
            // one registered silhouette per tick through opening and closing.
            const pose = name==='owl-wings' ? Math.round(position) : position;
            const i = Math.floor(pose);
            const image = images[name];
            ctx.drawImage(image,(i%cols)*w,Math.floor(i/cols)*h,w,h,x,y,w,h);
            if (pose>i) {
                ctx.globalAlpha = pose-i;
                ctx.drawImage(image,((i+1)%cols)*w,Math.floor((i+1)/cols)*h,w,h,x,y,w,h);
                ctx.globalAlpha = 1;
            }
        }
    }

    function tick(now) {
        if (previous === null || now-previous >= (window.RitamUredjaja?.korak(now) ?? 1000/30) - 1) {
            if (previous !== null) seconds = (seconds+(now-previous)/1000)%300;
            previous = now;
            render();
        }
        request = requestAnimationFrame(tick);
    }

    function hide() {
        generation++;
        cancelAnimationFrame(request);
        previous = null;
        target = null;
        canvas.hidden = true;
        canvas.remove();
    }

    function show(screen, animate = true) {
        if (!ctx || !parts || target === screen) return;
        hide();
        target = screen;
        fullFrame = true;
        const current = generation;
        if (canvas.width === 1) {
            canvas.width = 1051;
            canvas.height = 1497;
        }
        screen.appendChild(canvas);
        load().then(ready => {
            if (generation !== current) return;
            if (!ready) { hide(); window.dispatchEvent(new Event('theme-live-failed')); return; }
            render();
            canvas.hidden = false;
            if (animate) request = requestAnimationFrame(tick);
        });
    }

    function seek(time) {
        seconds = time%300;
        previous = null;
        if (target && !canvas.hidden) render();
    }
    async function release(stillUnused) {
        const pending = loading;
        if (pending) await pending;
        if (target || !stillUnused() || (loading && pending !== loading)) return;
        loading = null;
        for (const name of Object.keys(images)) delete images[name];
        canvas.width = canvas.height = 1;
    }

    window.ZivotinjaLiveCanvas = { show, hide, release, seek};
})();
