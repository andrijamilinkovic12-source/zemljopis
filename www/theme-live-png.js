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
    let previousTheme;
    let previousState;
    let suspended = false;
    let runningScene = null;
    let lastFit;

    // The new strips each include 32 source pixels of overlap. Keep the
    // animated scene centred and project its edges with the very same scale.
    const extensions = {
        predmet: [424, 793], zivotinja: [424, 793], biljka: [195, 811],
        drzava: [244, 848], grad: [244, 848], planina: [244, 848], okean: [244, 848]
    };
    function fitScene() {
        const theme = frame.dataset.tema;
        const w = frame.clientWidth, h = frame.clientHeight;
        if (!w || !h || !frame.classList.contains('theme-live-png-enabled')) return;
        const key = theme + '/' + w + '/' + h;
        if (lastFit === key) return;
        lastFit = key;
        const compact = theme === 'predmet' || theme === 'zivotinja';
        const ratio = compact ? 1051 / 1497 : 941 / 1672;
        const [depth, sourceWidth] = extensions[theme];
        // Keep the previous framing on tall phones. Cover the viewport even
        // on displays wider than the scene or taller than the full artwork.
        const width = Math.max(w, Math.min(h*ratio, w*(compact ? 1.045 : 1.09)),
            h/(1/ratio+2*depth/sourceWidth));
        const height = width / ratio;
        const scale = width/sourceWidth;
        const style = frame.style;
        style.setProperty('--scene-w', width+'px');
        style.setProperty('--scene-h', height+'px');
        style.setProperty('--extension-h', (height+2*depth*scale)+'px');
        style.setProperty('--strip-h', (depth+32)*scale+'px');
        style.setProperty('--overlap', 30*scale+'px');
        frame.classList.toggle('scene-extended',height < h);
    }
    new ResizeObserver(fitScene).observe(frame, {box: 'border-box'});

    const syncScene = (theme, active) => {
        // Isključi stare CSS slojeve pre prvog prikaza menija, čak i tokom prijave.
        frame.classList.toggle('theme-live-png-ready', themes.has(theme));
        frame.classList.toggle('theme-live-png-enabled', active);
        if (active) fitScene();
        if (!active && theme === 'drzava' && !canvasFailed && !reducedMotion.matches && !document.hidden && !suspended) {
            window.DrzavaLiveCanvas?.prefetch?.();
        }
        const animate = active && !document.hidden && !suspended && !reducedMotion.matches;
        const next = animate && (theme === 'drzava' ? !canvasFailed && window.DrzavaLiveCanvas : clayScenes[theme]);
        if (runningScene && runningScene !== next) runningScene.hide();
        runningScene = next || null;
        const fallback = animate && theme === 'drzava' && (!next || !next.show(frame));
        if (animate && (theme === 'biljka' || fallback)) {
            if (image.parentElement !== frame) frame.appendChild(image);
            const source = theme === 'drzava'
                ? 'assets/theme-live-v3/drzava-live.png?v=13'
                : 'assets/theme-live-v2/biljka-live.png?v=3';
            if (image.getAttribute('src') !== source) {
                image.hidden = true;
                image.src = source;
            }
        } else if (image.isConnected) {
            image.hidden = true;
            image.removeAttribute('src');
            image.remove();
        }
        if (next && theme !== 'drzava') next.show(frame);
    };

    // A small independent surface also covers the static and APNG fallbacks.
    const compass=document.createElement('clay-compass');
    compass.setAttribute('aria-hidden','true');
    const sync=()=>{
        const theme=frame.dataset.tema;
        // Promene klase tokom ulaska u sobu ne menjaju pozadinu.
        const active = themes.has(theme) && screens.some(s => s.classList.contains('active'));
        const state = [theme, active, document.hidden, suspended, reducedMotion.matches, canvasFailed].join(':');
        if (state === previousState) return;
        previousState = state;
        syncScene(theme, active);
        // Zadrži odabranu temu kroz partiju, oslobodi prethodnu nakon promene.
        if (previousTheme && previousTheme !== theme) {
            const old = previousTheme;
            const scene = old === 'drzava' ? window.DrzavaLiveCanvas : clayScenes[old];
            scene?.release?.(() => frame.dataset.tema !== old);
        }
        previousTheme = theme;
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
    window.addEventListener('pagehide', () => { suspended = true; sync(); });
    window.addEventListener('pageshow', () => { suspended = false; sync(); });
    if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', sync);
    else reducedMotion.addListener(sync);
    sync();
})();
