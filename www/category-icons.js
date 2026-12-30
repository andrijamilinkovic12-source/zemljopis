(function(window) {
    const kategorije = {
        drzava: {
            get naziv() { return Termini.kategorija.drzava; },
            src: 'assets/category-drzava-clay-3d.png',
            fallbackSrc: 'assets/category-drzava.svg'
        },
        grad: {
            get naziv() { return Termini.kategorija.grad; },
            src: 'assets/category-grad-clay-3d.png',
            fallbackSrc: 'assets/category-grad.svg'
        },
        reka: {
            get naziv() { return Termini.kategorija.reka; },
            src: 'assets/category-reka-clay-3d.png',
            fallbackSrc: 'assets/category-reka.svg'
        },
        planina: {
            get naziv() { return Termini.kategorija.planina; },
            src: 'assets/category-planina-clay-3d.png',
            fallbackSrc: 'assets/category-planina.svg'
        },
        biljka: {
            get naziv() { return Termini.kategorija.biljka; },
            src: 'assets/category-biljka-clay-3d.png',
            fallbackSrc: 'assets/category-biljka.svg'
        },
        zivotinja: {
            get naziv() { return Termini.kategorija.zivotinja; },
            src: 'assets/category-zivotinja-clay-3d.png',
            fallbackSrc: 'assets/category-zivotinja.svg'
        },
        predmet: {
            get naziv() { return Termini.kategorija.predmet; },
            src: 'assets/category-predmet-clay-3d.png',
            fallbackSrc: 'assets/category-predmet.svg'
        }
    };

    function escapeHtml(vrednost) {
        return String(vrednost === null || typeof vrednost === 'undefined' ? '' : vrednost)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatirajTekst(tekst) {
        if (
            window.PodesavanjaManager
            && typeof window.PodesavanjaManager.formatirajTekst === 'function'
        ) {
            return window.PodesavanjaManager.formatirajTekst(tekst);
        }
        return tekst === null || typeof tekst === 'undefined' ? '' : String(tekst);
    }

    function podaci(id) {
        return kategorije[String(id || '').toLowerCase()] || null;
    }

    function naziv(id, fallback) {
        const kategorija = podaci(id);
        return kategorija ? kategorija.naziv : (fallback || id || '');
    }

    function iconHtml(id, opcije = {}) {
        const kategorija = podaci(id);
        if (!kategorija) return '';

        const safeId = String(id || '').toLowerCase();
        const klasa = [
                'category-icon',
                'category-icon-slot',
                `category-icon--${safeId}`,
                opcije.iconClass || ''
            ]
            .filter(Boolean)
            .join(' ');

        return `<span class="${escapeHtml(klasa)}" data-category-id="${escapeHtml(safeId)}"><img class="category-icon-img" src="${escapeHtml(kategorija.src)}" alt="" aria-hidden="true" decoding="async" loading="lazy"></span>`;
    }

    function labelHtml(id, fallback, opcije = {}) {
        const kategorija = podaci(id);
        const labela = formatirajTekst(naziv(id, fallback));
        const klasa = opcije.labelClass || 'category-label';
        const fallbackIkonica = !kategorija && opcije.fallbackIcon
            ? `<span class="category-icon category-icon--emoji" aria-hidden="true">${escapeHtml(opcije.fallbackIcon)}</span>`
            : '';
        const ikonica = kategorija ? iconHtml(id, opcije) : fallbackIkonica;

        return `<span class="${escapeHtml(klasa)}">${ikonica}<span class="category-label-text">${escapeHtml(labela)}</span></span>`;
    }

    function enhanceLabels(root = document) {
        root.querySelectorAll('[data-category-label]').forEach(label => {
            const id = label.getAttribute('data-category-label');
            const fallback = label.getAttribute('data-category-name') || label.textContent.trim();
            label.innerHTML = labelHtml(id, fallback, {
                labelClass: 'category-label category-label--input'
            });
        });
    }

    // Isto pravilo važi za polja na tabli i naknadno generisane rezultate.
    document.addEventListener('error', event => {
        const slika = event.target;
        if (slika.matches?.('img.settings-theme-icon, img.riznica-artikal-slika')) {
            const tema = slika.closest('[data-theme-tile]')?.dataset.themeTile;
            const id = tema === 'okean' ? 'reka' : tema;
            const png = slika.dataset.rezerva || kategorije[id]?.src;
            const svg = Object.values(kategorije).find(k => k.src === png)?.fallbackSrc;
            const src = slika.getAttribute('src');
            if (svg && src === svg) slika.style.visibility = 'hidden';
            else if (png && src !== png) slika.src = png;
            else if (svg) slika.src = svg;
            else slika.style.visibility = 'hidden';
            return;
        }
        if (!slika.matches?.('img.category-icon-img')) return;
        const kategorija = podaci(slika.parentElement?.dataset.categoryId);
        if (kategorija && slika.getAttribute('src') === kategorija.src) {
            slika.src = kategorija.fallbackSrc;
        } else if (kategorija && slika.getAttribute('src') === kategorija.fallbackSrc) {
            slika.hidden = true;
            slika.parentElement.hidden = true;
        }
    }, true);

    window.CategoryIcons = {
        categories: kategorije,
        escapeHtml,
        formatirajTekst,
        podaci,
        naziv,
        iconHtml,
        labelHtml,
        enhanceLabels
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => enhanceLabels());
    } else {
        enhanceLabels();
    }
})(window);
