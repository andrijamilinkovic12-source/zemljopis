(() => {
    'use strict';

    const screenIds = [
        'main-menu', 'kvartalni-nivo-screen', 'online-igraci-screen',
        'soba-prijatelja-screen', 'tokeni-screen', 'trofeji-main-screen',
        'riznica-screen', 'toplista-screen', 'podesavanja-screen',
        'global-chat-screen'
    ];
    const screens = screenIds.map((id) => document.getElementById(id)).filter(Boolean);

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
    let requested, previousState, generation = 0, poster, transition;
    let unavailable = false, retries = 0, retryTimer;

    image.addEventListener('error', () => {
        if (!image.isConnected) return;
        image.hidden = true;
        image.removeAttribute('src');
        retry();
    });
    let suspended = false;
    let runningScene = null;
    let lastFit;

    // The new strips each include 32 source pixels of overlap. Keep the
    // animated scene centred and project its edges with the very same scale.
    const standard = {ratio:941/1672, depth:244, sourceWidth:848, sides:['bottom'], zoom:1.03, wide:.90};
    const compact = {ratio:1051/1497, depth:424, sourceWidth:793, sides:['top','bottom'], zoom:1, wide:1.04};
    const scenes = {
        drzava: {...standard, edge:'#374f92'},
        grad: {...standard, edge:'#246390'},
        planina: {...standard, edge:'#326389'},
        okean: {...standard, edge:'#605587'},
        biljka: {...standard, depth:195, sourceWidth:811, sides:['top','bottom'], edge:'#305949'},
        predmet: {...compact, edge:'#765154'},
        zivotinja: {...compact, edge:'#29534e'}
    };
    const themes = new Set(Object.keys(scenes));
    function fitScene() {
        const theme = frame.dataset.scena;
        const w = frame.clientWidth, h = frame.clientHeight;
        if (!themes.has(theme) || !w || !h || !frame.classList.contains('theme-live-png-enabled')) return;
        const key = theme + '/' + w + '/' + h;
        if (lastFit === key) return;
        lastFit = key;
        const {ratio, depth, sourceWidth, zoom, wide} = scenes[theme];
        const width = Math.max(Math.min(w, h*wide), Math.min(h*ratio, w*zoom),
            h/(1/ratio+2*depth/sourceWidth));
        frame.classList.toggle('scene-wide', width < w);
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
    if (typeof ResizeObserver === 'function') new ResizeObserver(fitScene).observe(frame, {box: 'border-box'});
    else window.addEventListener('resize', fitScene);

    const syncScene = (theme, active) => {
        // Isključi stare CSS slojeve pre prvog prikaza menija, čak i tokom prijave.
        frame.classList.toggle('theme-live-png-enabled', active);
        if (active) fitScene();
        // Slojeve Države priprema show() tek za vidljivu scenu.
        const animate = active && !unavailable && !document.hidden && !suspended && !window.Animacije?.pauza && !reducedMotion.matches;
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
    function retry() {
        if (requested !== frame.dataset.scena || retries >= 1) return;
        retries++;
        retryTimer = setTimeout(() => {
            if (unavailable) requested = null;
            canvasFailed = false;
            previousState = null;
            sync();
        }, 900);
    }

    async function decode(src) {
        if (!src) return null;
        const img = new Image();
        img.src = src;
        try { await (window.RitamUredjaja?.dekodiraj(img) ?? img.decode()); return img; }
        catch { return null; }
    }

    async function prepare(theme, token) {
        const src = window.AssetPreloader?.poster?.(theme) ||
            getComputedStyle(frame).getPropertyValue('--theme-poster').match(/url[(]['"]?([^'")]+)/)?.[1];
        // Sačekaj i trake ako su u kadru. Greška trake ostavlja podlogu.
        const {ratio, sides, edge} = scenes[theme];
        const strips = frame.clientWidth < frame.clientHeight*ratio ? sides : [];
        const posao = src && window.AssetPreloader?.ucitajPoster?.(src);
        let [loaded] = await Promise.all([posao || decode(src), ...strips.map(side =>
            decode('assets/theme-extensions/' + theme + '-' + side + '.webp'))]);
        if (token !== generation) return;
        const failed = !loaded;
        if (failed && theme === 'predmet') loaded = await decode('assets/predmet-soft-matte-bg-reka-clean-v2.png');
        if (token !== generation || theme !== frame.dataset.tema) return;

        const old = frame.dataset.scena;
        if (poster && old !== theme && !reducedMotion.matches && !document.hidden && !suspended && !window.Animacije?.pauza &&
            frame.classList.contains('theme-live-png-enabled') && frame.animate) {
            const layer = document.createElement('div');
            layer.className = 'theme-previous';
            layer.style.background = 'url("' + poster.src + '") center / ' +
                frame.style.getPropertyValue('--scene-w') + ' ' + frame.style.getPropertyValue('--scene-h') +
                ' no-repeat ' + scenes[old].edge;
            frame.append(layer);
            transition = layer.animate([{opacity:1},{opacity:0}], {duration:180,easing:'ease-out'});
            const trenutna = transition;
            transition.onfinish = transition.oncancel = () => {
                layer.remove();
                if (transition === trenutna) transition = null;
            };
        }
        if (old && old !== theme) {
            runningScene?.hide();
            runningScene = null;
            (old === 'drzava' ? window.DrzavaLiveCanvas : clayScenes[old])?.release?.(() => frame.dataset.scena !== old);
        }
        poster = loaded;
        unavailable = failed;
        frame.dataset.scena = theme;
        frame.style.setProperty('--scene-edge', edge);
        frame.style.setProperty('--theme-bg-image', loaded ? 'url("' + loaded.src + '")' :
            'linear-gradient(145deg,' + edge + ',#102845)');
        lastFit = previousState = null;
        canvasFailed = false;
        sync();
        if (failed) retry();
    }

    const sync = () => {
        const choice = frame.dataset.tema;
        const active = themes.has(choice) && screens.some(s => s.classList.contains('active'));
        if (requested !== choice) {
            clearTimeout(retryTimer);
            transition?.cancel();
            requested = choice;
            if (choice !== frame.dataset.scena) retries = 0;
            generation++;
            if (themes.has(choice) && (choice !== frame.dataset.scena || unavailable)) prepare(choice, generation);
        }
        const theme = frame.dataset.scena;
        const enabled = active && !!theme && !unavailable;
        const paused = document.hidden || suspended || !!window.Animacije?.pauza;
        if (!enabled || paused || reducedMotion.matches) transition?.cancel();
        const state = [theme, active, paused, reducedMotion.matches, canvasFailed].join(':');
        if (state === previousState) return;
        previousState = state;
        syncScene(theme, enabled);
        frame.classList.toggle('theme-live-png-ready', themes.has(choice));
        frame.classList.toggle('scene-static', active && !enabled);
        if (!enabled || paused || !['drzava','predmet'].includes(theme)) {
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
    window.addEventListener('zemljopis-otpusti-resurse', () => {
        const nevidljiva = () => document.hidden || suspended || window.Animacije?.neaktivna ||
            !screens.some(s => s.classList.contains('active'));
        if (!nevidljiva()) return;
        transition?.cancel();
        runningScene?.hide();
        runningScene = poster = previousState = null;
        for (const scene of [window.DrzavaLiveCanvas, ...Object.values(clayScenes)]) {
            scene?.release?.(nevidljiva);
        }
        // CSS zadržava URL statične podloge. Sledeći sync pokreće samo izabranu scenu.
    });
    window.addEventListener('drzava-live-failed', () => { canvasFailed = true; sync(); retry(); });
    window.addEventListener('theme-live-failed', retry);
    screens.forEach((screen) => observer.observe(screen, { attributes: true, attributeFilter: ['class'] }));
    observer.observe(frame, { attributes: true, attributeFilter: ['data-tema'] });
    window.addEventListener('zemljopis-animacije', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', () => { suspended = true; sync(); });
    window.addEventListener('pageshow', () => { suspended = false; sync(); });
    if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', sync);
    else reducedMotion.addListener(sync);
    sync();
})();
