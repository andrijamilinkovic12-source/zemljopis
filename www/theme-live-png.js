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

    const sync = () => {
        const theme = frame.dataset.tema;
        // Isključi stare CSS slojeve pre prvog prikaza menija, čak i tokom prijave.
        const supported = themes.has(theme);
        frame.classList.toggle('theme-live-png-ready', supported);
        const active = supported && screens.some(screen => screen.classList.contains('active'));
        frame.classList.toggle('theme-live-png-enabled', active);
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
                : `assets/theme-live-v2/${theme}-live.png${theme === 'biljka' ? '?v=3' : ''}`;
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

    const observer = new MutationObserver(sync);
    window.addEventListener('drzava-live-failed', () => { canvasFailed = true; sync(); });
    screens.forEach((screen) => observer.observe(screen, { attributes: true, attributeFilter: ['class'] }));
    observer.observe(frame, { attributes: true, attributeFilter: ['data-tema'] });
    document.addEventListener('visibilitychange', sync);
    if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', sync);
    else reducedMotion.addListener(sync);
    sync();
})();
