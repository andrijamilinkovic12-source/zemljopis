import * as THREE from './vendor/three.module.js';

// Sve visine su u odnosu na poluprečnik medaljona. UV koordinate ostaju
// u ravni slike, pa reljef ne pomera kartu ni pregrade između šest polja.
function napraviReljef() {
    const geometry = new THREE.RingGeometry(0, 1, 192, 96);
    const points = geometry.attributes.position;
    const luk = (d, sirina) => Math.sqrt(Math.max(0, 1 - (d / sirina) ** 2));

    for (let i = 0; i < points.count; i++) {
        const x = points.getX(i);
        const y = points.getY(i);
        const r = Math.hypot(x, y);
        const ugao = Math.atan2(y, x);
        const obod = 0.045 * luk(r - 0.955, 0.045);
        const prsten = 0.038 * luk(r - 0.382, 0.03);
        const razmak = r * Math.asin(Math.abs(Math.cos(3 * ugao))) / 3;
        const pregrada = r > 0.38 ? 0.028 * luk(razmak, 0.028) : 0;
        const globus = 0.046 * luk(r, 0.36);

        // Četiri duža i četiri kraća kraka sa izdignutim središnjim grebenom.
        const krak = Math.round(ugao / (Math.PI / 4));
        const duzina = krak % 2 === 0 ? 0.35 : 0.22;
        const otklon = Math.abs(ugao - krak * Math.PI / 4);
        const vrh = 1 - r * (Math.cos(otklon) / duzina + Math.sin(otklon) / 0.073);
        const kompas = globus + 0.06 * Math.max(0, vrh) + 0.022 * luk(r, 0.05);
        points.setZ(i, Math.max(obod, prsten, pregrada, kompas));
    }
    geometry.computeVertexNormals();
    return geometry;
}

async function initSplashLogo(signal) {
    const mark = document.querySelector('.splash-brand-mark-3d');
    const image = mark?.querySelector('.splash-brand-fallback');
    const canvas = mark?.querySelector('.splash-logo-canvas');
    if (!canvas || !image) return;

    // PNG ostaje vidljiv i ako WebGL nije podržan ili se kontekst izgubi.
    let renderer, bitmap;
    try {
        await (window.RitamUredjaja?.dekodiraj(image) ?? image.decode());
        if (signal.aborted) return;
        // Three.js čita width i height DOM slike u CSS pikselima. Bitmapa
        // zadržava punu rezoluciju teksture i pri promeni veličine ekrana.
        bitmap = await createImageBitmap(image, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
        if (signal.aborted) { bitmap.close(); return; }
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, powerPreference: 'low-power' });
    } catch {
        bitmap?.close();
        return;
    }

    const texture = new THREE.Texture(bitmap);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    // Mapiranje 1:1 čuva oštrinu sitnih motiva. Pregledač zajedno skalira
    // platno i PNG, bez promene bafera pri rotaciji telefona.
    renderer.setSize(bitmap.width, bitmap.height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
    camera.position.z = 2;
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.86 });
    const geometry = napraviReljef();
    scene.add(new THREE.Mesh(geometry, material));

    // Ilustracija već sadrži senke. Blago bočno svetlo samo naglašava reljef.
    const light = new THREE.DirectionalLight(0xffffff, 0.18 * Math.PI);
    light.position.set(-1, 1, 2);
    scene.add(new THREE.AmbientLight(0xffffff, 0.91 * Math.PI), light);

    // Lebdenje pomera ceo medaljon. Reljef se ponovo iscrtava samo za promene svetla i obnovu konteksta.
    let frame = 0, pointer = null;
    function render() {
        frame = 0;
        if (signal.aborted || renderer.getContext().isContextLost()) return;
        if (pointer) {
            const rect = mark.getBoundingClientRect();
            if (rect.width && rect.height) {
                const x = (pointer.x - rect.left) / rect.width - 0.5;
                const y = (pointer.y - rect.top) / rect.height - 0.5;
                light.position.set(-1 + x, 1 - y, 2);
            }
            pointer = null;
        }
        renderer.render(scene, camera);
        mark.classList.add('is-ready');
    }
    function scheduleRender() {
        if (!frame) frame = requestAnimationFrame(render);
    }

    canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        mark.classList.remove('is-ready');
    }, {signal});
    canvas.addEventListener('webglcontextrestored', scheduleRender, {signal});
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    mark.addEventListener('pointermove', event => {
        if (reducedMotion.matches) return;
        pointer = {x:event.clientX, y:event.clientY};
        scheduleRender();
    }, {signal});
    mark.addEventListener('pointerleave', () => {
        pointer = null;
        light.position.set(-1, 1, 2);
        scheduleRender();
    }, {signal});
    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame);
        mark.classList.remove('is-ready');
        geometry.dispose();
        material.dispose();
        texture.dispose();
        renderer.dispose();
        bitmap.close();
        // Povratak dobija novo platno, nezavisno od obnove starog konteksta.
        canvas.replaceWith(canvas.cloneNode(false));
        renderer.forceContextLoss();
    }, {once:true});
    scheduleRender();
}

const splash = document.getElementById('splash-screen');
if (splash) {
    let posao, skriven = false;
    function osveziLogo() {
        if (!splash.classList.contains('active') || skriven) {
            posao?.abort();
            posao = null;
        } else if (!posao && !document.hidden && !window.Animacije?.neaktivna) {
            posao = new AbortController();
            initSplashLogo(posao.signal);
        }
    }
    new MutationObserver(osveziLogo).observe(splash, {attributes:true, attributeFilter:['class']});
    window.addEventListener('zemljopis-otpusti-resurse', () => {
        if (document.hidden || window.Animacije?.neaktivna) {
            posao?.abort();
            posao = null;
        }
    });
    window.addEventListener('pagehide', () => { skriven = true; osveziLogo(); });
    window.addEventListener('pageshow', () => { skriven = false; osveziLogo(); });
    window.addEventListener('zemljopis-animacije', osveziLogo);
    document.addEventListener('visibilitychange', osveziLogo);
    osveziLogo();
}
