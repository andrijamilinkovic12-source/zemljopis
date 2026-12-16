(() => {
    'use strict';

    const screenIds = [
        'main-menu', 'kvartalni-nivo-screen', 'online-igraci-screen',
        'soba-prijatelja-screen', 'tokeni-screen', 'trofeji-main-screen',
        'riznica-screen', 'toplista-screen', 'podesavanja-screen',
        'global-chat-screen'
    ];
    const screens = screenIds.map((id) => document.getElementById(id)).filter(Boolean);
    const themes = new Set(['drzava', 'okean', 'grad', 'planina', 'biljka', 'zivotinja', 'predmet']);
    if (!screens.length) return;

    // Static PNG and live artwork share the full frame, outside the inset controls.
    const frame = document.body;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const clayScenes = {grad: window.GradLiveCanvas, planina: window.PlaninaLiveCanvas,
        okean: window.RekaLiveCanvas, zivotinja: window.ZivotinjaLiveCanvas, predmet: window.PredmetLiveCanvas};
    const image = document.createElement('img');
    image.className = 'theme-live-png';
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    image.decoding = 'async';
    image.hidden = true;
    image.addEventListener('load', () => { if (image.isConnected) image.hidden = false; });
    let canvasFailed = false;

    // Sample the poster edges on resize and when the city's lighting changes.
    // This avoids duplicating clouds, props and animals in the extra space.
    const rim = document.createElement('canvas');
    rim.className = 'theme-rim';
    rim.setAttribute('aria-hidden', 'true');
    const poster = new Image();
    const strips = document.createElement('canvas');
    const sample = document.createElement('canvas');
    let rimKey = '';
    let sideways, cut, margin;
    function paintRim() {
        const source = frame.dataset.tema === 'grad' && !reducedMotion.matches
            ? frame.querySelector('canvas.theme-live-png:not([hidden])') || poster : poster;
        const w = source.width, h = source.height;
        if (!w || !h) return;
        rim.width = sideways ? 64 : 32;
        rim.height = sideways ? 32 : 64;
        const ctx = rim.getContext('2d');
        if (!ctx) return;
        const dx = sideways ? 0 : w * cut, dy = sideways ? h * cut : 0;
        // Diffuse the colors progressively towards the outside of the display.
        strips.width = sideways ? 2 : 64;
        strips.height = sideways ? 64 : 2;
        const edges = strips.getContext('2d');
        const sampler = sample.getContext('2d');
        if (!sampler || !edges) return;
        for (const i of [0, 1]) {
            if (sideways) edges.drawImage(source, i*(w-4),dy,4,h-2*dy, i,0,1,64);
            else edges.drawImage(source, dx,i*(h-4),w-2*dx,4, 0,i,64,1);
            for (let j = 0; j < margin; j++) {
                const n = Math.round(2 + 24 * (j / margin) ** 2);
                sample.width = sideways ? 1 : n;
                sample.height = sideways ? n : 1;
                sampler.imageSmoothingQuality = 'high';
                if (sideways) sampler.drawImage(strips, i,0,1,64, 0,0,1,n);
                else sampler.drawImage(strips, 0,i,64,1, 0,0,n,1);
                const pos = i ? 63-j : j;
                if (sideways) ctx.drawImage(sample, pos,0,1,32);
                else ctx.drawImage(sample, 0,pos,32,1);
            }
        }
        if (!rim.isConnected) frame.prepend(rim);
    }
    frame.addEventListener('scene-light', () => {
        if (rim.isConnected) queueMicrotask(paintRim);
    });

    function fitScene() {
        const theme = frame.dataset.tema;
        const w = frame.clientWidth, h = frame.clientHeight;
        if (!w || !h || !frame.classList.contains('theme-live-png-enabled')) return;
        const ratio = theme === 'predmet' || theme === 'zivotinja' ? 1051 / 1497 : 941 / 1672;
        // Keep edge details in view, allowing only a small crop on either side.
        const bleed = theme === 'predmet' || theme === 'zivotinja' ? 1.045 : 1.09;
        const width = Math.min(Math.max(w, h * ratio), Math.min(w, h * ratio) * bleed);
        const height = width / ratio;
        const gap = Math.max(w - width, h - height);
        const fade = Math.min(32, gap / 2);
        const axis = width < w - 1 ? 'right' : 'bottom';
        const key = [theme, w, h, reducedMotion.matches].join(':');
        if (key !== rimKey) {
            rimKey = key;
            rim.remove();
            const src = getComputedStyle(frame).getPropertyValue('--theme-bg-image').match(/url\(['"]?([^'")]+)/)?.[1];
            if (gap >= 1 && src) {
                cut = Math.max(0, 1 - Math.min(w/width, h/height)) / 2;
                sideways = axis === 'right';
                margin = Math.min(32, Math.ceil(64 * (gap/2 + fade + 48) / ((sideways ? w : h) + 48)));
                poster.onload = paintRim;
                if (poster.getAttribute('src') !== src) poster.src = src;
                else if (poster.complete) poster.onload();
            } else poster.onload = null;
        }
        frame.style.setProperty('--scene-w', width + 'px');
        frame.style.setProperty('--scene-h', height + 'px');
        frame.style.setProperty('--scene-mask', gap < 1 ? 'none' :
            `linear-gradient(to ${axis}, transparent, black ${fade}px, black calc(100% - ${fade}px), transparent)`);
    }
    new ResizeObserver(fitScene).observe(frame, {box: 'border-box'});

    const syncScene = () => {
        const theme = frame.dataset.tema;
        // Isključi stare CSS slojeve pre prvog prikaza menija, čak i tokom prijave.
        const supported = themes.has(theme);
        frame.classList.toggle('theme-live-png-ready', supported);
        const active = supported && screens.some(screen => screen.classList.contains('active'));
        frame.classList.toggle('theme-live-png-enabled', active);
        if (active) fitScene();
        if (theme === 'drzava' && !canvasFailed && !reducedMotion.matches) {
            window.DrzavaLiveCanvas?.prefetch?.();
        }
        const animate = active && !document.hidden && !reducedMotion.matches;
        for (const [id, scene] of Object.entries(clayScenes)) {
            if (!animate || id !== theme) scene?.hide();
        }
        if (animate && Object.hasOwn(clayScenes, theme)) {
            window.DrzavaLiveCanvas?.hide();
            image.hidden = true;
            image.removeAttribute('src');
            image.remove();
            clayScenes[theme]?.show(frame);
            return;
        }
        if (animate) {
            if (theme === 'drzava' && !canvasFailed && window.DrzavaLiveCanvas?.show(frame)) {
                image.hidden = true;
                image.removeAttribute('src');
                image.remove();
                return;
            }
            window.DrzavaLiveCanvas?.hide();
            if (image.parentElement !== frame) frame.appendChild(image);
            const source = theme === 'drzava'
                ? 'assets/theme-live-v3/drzava-live.png?v=13'
                : 'assets/theme-live-v2/biljka-live.png?v=3';
            if (image.getAttribute('src') !== source) {
                image.hidden = true;
                image.src = source;
            }
        } else {
            window.DrzavaLiveCanvas?.hide();
            image.hidden = true;
            image.removeAttribute('src');
            image.remove();
        }
    };

    // A small independent surface also covers the static and APNG fallbacks.
    const compass=document.createElement('clay-compass');
    compass.setAttribute('aria-hidden','true');
    const sync=()=>{
        syncScene();
        const theme=frame.dataset.tema;
        if(!frame.classList.contains('theme-live-png-enabled') || !['drzava','predmet'].includes(theme)){
            compass.remove();
            return;
        }
        const [x,y,size,w,h]=theme==='drzava'?[737,1442,228,941,1672]:[218,492,114,1051,1497];
        compass.dataset.model=theme;
        compass.style.cssText=`position:absolute;z-index:-1;pointer-events:none;
            left:calc(50% + var(--scene-w) * ${(x-size/2)/w-.5});
            top:calc(50% + var(--scene-h) * ${(y-size/2)/h-.5});
            width:calc(var(--scene-w) * ${size/w});height:calc(var(--scene-h) * ${size/h})`;
        if(frame.lastElementChild!==compass) frame.append(compass);
        else compass.paint?.(0);
    };

    const observer = new MutationObserver(sync);
    window.addEventListener('drzava-live-failed', () => { canvasFailed = true; sync(); });
    screens.forEach((screen) => observer.observe(screen, { attributes: true, attributeFilter: ['class'] }));
    observer.observe(frame, { attributes: true, attributeFilter: ['data-tema'] });
    document.addEventListener('visibilitychange', sync);
    if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', sync);
    else reducedMotion.addListener(sync);
    sync();
})();
