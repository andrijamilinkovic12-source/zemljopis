// Android returns physical pixels relative to the WebView, even outside the menu.
(() => {
    const root = document.documentElement;
    const menu = document.getElementById('main-menu');
    const panel = menu.querySelector('.status-bar');
    const lastRow = menu.querySelector('.icon-menu-row');
    // Animated backgrounds extend beyond the viewport. Only controls need scrolling.
    function fitMenu() {
        if (!menu.clientHeight) return;
        const bottom = lastRow.getBoundingClientRect().bottom + menu.scrollTop;
        menu.classList.toggle('meni-staje', bottom <= menu.getBoundingClientRect().bottom + 0.5);
    }
    let sequence = 0;
    function clearLayout() {
        for (const edge of ['vrh', 'levo', 'desno', 'dno']) root.style.removeProperty('--kamera-' + edge);
        root.classList.remove('kamera-centar');
        panel.classList.remove('status-split');
        panel.style.removeProperty('top');
        fitMenu();
    }
    async function position() {
        const request = ++sequence;
        const native = window.Capacitor?.Plugins?.DisplayLayout;
        if (!native) return clearLayout();
        try {
            const cutout = await native.topCutout();
            if (request !== sequence) return;
            if (!(cutout.width > 0)) return clearLayout();
            const scale = window.innerWidth / cutout.width;
            const inset = value => Math.ceil((value || 0) * scale);
            const left = inset(cutout.safeLeft);
            const right = inset(cutout.safeRight);
            root.style.setProperty('--kamera-levo', left + 'px');
            root.style.setProperty('--kamera-desno', right + 'px');
            root.style.setProperty('--kamera-dno', inset(cutout.safeBottom) + 'px');
            const top = Math.ceil(cutout.safeTop * scale) || 0;
            const half = window.innerWidth / 2;
            const gap = Math.ceil(Math.max(half - cutout.left * scale, cutout.right * scale - half)) + 8;
            root.style.setProperty('--kamera-vrh', top + 'px');
            // Only the middle column of the round bar may sit under a small camera.
            root.classList.toggle('kamera-centar', !left && !right && top > 0 && cutout.left < cutout.right &&
                gap <= 38 && window.innerHeight > window.innerWidth && window.innerWidth <= 600);
            if (!menu.clientWidth) return;
            const origin = menu.getBoundingClientRect();
            const side = Math.min(188, Math.floor(half - gap - 9));
            const split = !left && !right && top > 0 && side >= 138 && cutout.left < cutout.right &&
                window.innerHeight > window.innerWidth && Math.abs(origin.left + origin.width / 2 - half) < 2;
            panel.classList.toggle('status-split', split);
            if (split) {
                panel.style.setProperty('--krilo', side + 'px');
                panel.style.setProperty('--razmak', 2 * gap + 'px');
            }
            // Keep the rest of the menu in flow, including the reserved safe area.
            panel.style.top = split ? (8 - menu.getBoundingClientRect().top - parseFloat(getComputedStyle(menu).paddingTop)) + 'px' : '';
            fitMenu();
        } catch {
            if (request !== sequence) return;
            clearLayout();
        }
    }
    if (typeof ResizeObserver === 'function') new ResizeObserver(position).observe(menu);
    else requestAnimationFrame(position);
    const controls = typeof ResizeObserver === 'function' ? new ResizeObserver(fitMenu) : null;
    for (const element of [panel, lastRow, menu.querySelector('.top-header-menu'), menu.querySelector('.main-actions')]) {
        if (element) controls?.observe(element);
    }
    window.addEventListener('resize', position);
    window.addEventListener('focus', position);
    window.addEventListener('pageshow', position);
    window.screen.orientation?.addEventListener('change', () => requestAnimationFrame(position));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) position(); });
})();
