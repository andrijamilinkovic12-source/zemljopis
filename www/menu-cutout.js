// Android returns physical pixels relative to the WebView, even outside the menu.
(() => {
    const root = document.documentElement;
    const menu = document.getElementById('main-menu');
    const panel = menu.querySelector('.status-bar');
    let sequence = 0;
    async function position() {
        const request = ++sequence;
        const native = window.Capacitor?.Plugins?.DisplayLayout;
        if (!native) return;
        try {
            const cutout = await native.topCutout();
            if (request !== sequence) return;
            const scale = window.innerWidth / cutout.width;
            const top = Math.ceil(cutout.safeTop * scale) || 0;
            const half = window.innerWidth / 2;
            const gap = Math.ceil(Math.max(half - cutout.left * scale, cutout.right * scale - half)) + 8;
            root.style.setProperty('--kamera-vrh', top + 'px');
            // Only the middle column of the round bar may sit under a small camera.
            root.classList.toggle('kamera-centar', top > 0 && cutout.left < cutout.right &&
                gap <= 38 && window.innerHeight > window.innerWidth && window.innerWidth <= 600);
            if (!menu.clientWidth) return;
            const origin = menu.getBoundingClientRect();
            const side = Math.min(188, Math.floor(half - gap - 9));
            const split = top > 0 && side >= 138 && cutout.left < cutout.right &&
                window.innerHeight > window.innerWidth && Math.abs(origin.left + origin.width / 2 - half) < 2;
            panel.classList.toggle('status-split', split);
            if (split) {
                panel.style.setProperty('--krilo', side + 'px');
                panel.style.setProperty('--razmak', 2 * gap + 'px');
            }
            // Keep the rest of the menu in flow, including the reserved safe area.
            panel.style.top = split ? (8 - origin.top - parseFloat(getComputedStyle(menu).paddingTop)) + 'px' : '';
        } catch {
            if (request !== sequence) return;
            root.classList.remove('kamera-centar');
            panel.classList.remove('status-split');
            panel.style.removeProperty('top');
        }
    }
    new ResizeObserver(position).observe(menu);
    window.addEventListener('resize', position);
    window.addEventListener('focus', position);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) position(); });
})();
