// keyboard.js - Custom tastatura za igru ZEMLJOPIS

// Tastatura i igra dele izlaz, ali imaju nezavisne dozvole na uređaju.
const Haptika = (() => {
    const obrasci = {
        pocetak: [false], vreme: [false], istek: [true], pobeda: [false, true],
        nagrada: [false], antarktik: [false, false, true]
    };
    const primljeno = new Set();
    let nastavak, nedostupno = false;
    function pauza() {
        clearTimeout(nastavak);
        nastavak = null;
    }
    function blokirano() {
        // Uslovi aktivnosti iz 46 ne zavise od nivoa muzike ili efekata.
        return PodesavanjaManager.zvukPauziran?.() ?? document.hidden;
    }
    function obavesti() {
        if (nedostupno) return;
        nedostupno = true;
        const opis = document.getElementById('haptika-status');
        if (opis) opis.textContent = PodesavanjaManager.formatirajTekst('Vibracije nisu dostupne na ovom uređaju.');
    }
    async function impuls(medium) {
        if (blokirano()) return;
        try {
            const cap = window.Capacitor;
            const native = cap?.Plugins?.DisplayLayout;
            if (typeof native?.keyboardTap === 'function') {
                const odgovor = await native.keyboardTap({medium});
                if (odgovor?.dostupno === false) obavesti();
                return;
            }
            // U aplikaciji nikada ne zaobilazi korisnikovu sistemsku odluku.
            if (cap?.isNativePlatform?.() || cap?.getPlatform?.() === 'android' ||
                typeof globalThis.navigator?.vibrate !== 'function') return obavesti();
            navigator.vibrate(medium ? 14 : 9);
        } catch {
            // Odbijen poziv ne ponavljaj drugim putem. Sledeći pritisak može ponovo pokušati.
        }
    }
    function igra(vrsta, id) {
        const niz = obrasci[vrsta];
        if (!niz || id == null) return;
        const profil = PodesavanjaManager.postavke.playerId;
        const kljuc = JSON.stringify([profil, vrsta, id]);
        if (primljeno.has(kljuc)) return;
        primljeno.add(kljuc);
        if (primljeno.size > 512) primljeno.delete(primljeno.values().next().value);
        if (!PodesavanjaManager.postavke.haptikaIgre || blokirano()) return;
        // Nagrada iz iste potvrde ne prekida proslavu.
        if (vrsta === 'nagrada' && nastavak != null) return;
        pauza();
        const korak = i => {
            nastavak = null;
            if (blokirano() || !PodesavanjaManager.postavke.haptikaIgre ||
                profil !== PodesavanjaManager.postavke.playerId) return;
            impuls(niz[i]);
            if (i+1 < niz.length) nastavak = setTimeout(() => korak(i+1), 110);
        };
        korak(0);
    }
    return { igra, impuls, pauza };
})();
if (typeof window !== 'undefined') window.Haptika = Haptika;

const KeyboardManager = {
    activeInput: null,
    pismo: 'latinica', 
    
    // Optimizovan srpski QWERTZ raspored sa svih 30 slova
    latinLayout: [
        ['LJ', 'NJ', 'E', 'R', 'T', 'Z', 'U', 'I', 'O', 'P', 'Š'],
        ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Č', 'Ć'],
        ['DŽ', 'C', 'V', 'B', 'N', 'M', 'Đ', 'Ž', '{backspace}']
    ],
    cyrillicLayout: [
        ['Љ', 'Њ', 'Е', 'Р', 'Т', 'З', 'У', 'И', 'О', 'П', 'Ш'],
        ['А', 'С', 'Д', 'Ф', 'Г', 'Х', 'Ј', 'К', 'Л', 'Ч', 'Ћ'],
        ['Џ', 'Ц', 'В', 'Б', 'Н', 'М', 'Ђ', 'Ж', '{backspace}']
    ],
    symbolLayout: [
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
        ['-', '–', '_', '/', ':', ';', '(', ')', "'", '"'],
        ['.', ',', '?', '!', '+', '=', '%', '°', '{backspace}']
    ],

    init: function() {
        this.sinhronizujPismo();
        this.renderKeyboard();
        this.bindInputs();
        const tastatura = document.getElementById('custom-keyboard');
        const osveziPrikaz = () => {
            if (!tastatura.classList.contains('active') || !this.activeInput) return;
            this.rezervisiVisinu(tastatura);
            this.scrollInputIntoView(this.activeInput);
        };
        if (typeof ResizeObserver === 'function') {
            const velicina = new ResizeObserver(osveziPrikaz);
            velicina.observe(tastatura);
            velicina.observe(document.body);
        } else {
            window.addEventListener('resize', () => {
                osveziPrikaz();
                this.prikaziKrajUnosa(this.activeInput);
            });
        }
        window.addEventListener('pageshow', osveziPrikaz);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) osveziPrikaz(); });
        tastatura.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            const dugme = e.target.closest('button.kb-key:enabled');
            if (!dugme) return;
            e.preventDefault(); // Fokus ostaje na polju čak i pri brzom unosu sa dva prsta.
            // Kratak dodir može da se završi pre prvog iscrtavanja :active.
            clearTimeout(dugme.tajmerDodira);
            dugme.classList.add('pritisnut');
            dugme.tajmerDodira = setTimeout(() => dugme.classList.remove('pritisnut'), 85);
            this.pritisniTaster(dugme.dataset.key, e.isTrusted);
        });
        tastatura.addEventListener('click', e => {
            // Fizička tastatura i čitači ekrana mogu poslati samo click.
            if (e.detail > 0 && window.PointerEvent) return;
            const dugme = e.target.closest('button.kb-key:enabled');
            if (dugme) this.pritisniTaster(dugme.dataset.key, e.isTrusted);
        });

        // Promena fizičkom tastaturom ili lepljenjem prekida istoriju virtuelnih tastera.
        document.addEventListener('input', e => {
            if (e.isTrusted) this.unosiTastera.delete(e.target);
        }, true);

        // Sakrij tastaturu klikom van nje i polja
        document.addEventListener('click', (e) => {
            if (!e.target.closest('#custom-keyboard, #kviz-igra .kviz-player') && !e.target.classList.contains('game-input')) {
                this.hideKeyboard();
            }
        });
    },

    pritisniTaster: function(key, vibriraj) {
        if (!this.activeInput || this.activeInput.disabled || !this.activeInput.isConnected ||
            this.activeInput.closest('[hidden], [inert], .screen:not(.active)') ||
            document.querySelector('.modal-overlay.active, dialog[open]')) return;
        let prihvaceno = true;
        if (key === '{page}') this.prikaziZnakove(!this.znakovi);
        else if (key === '{enter}') prihvaceno = this.handleEnter();
        else if (key === '{backspace}') prihvaceno = this.handleBackspace();
        else prihvaceno = this.handleKeyPress(key === '{space}' ? ' ' : key);
        if (vibriraj) {
            if (prihvaceno) this.vibracijaTastera();
            window.Zvuci?.pusti('taster');
        }
    },

    vibracijaTastera: function() {
        if (PodesavanjaManager.postavke.haptika !== false)
            Haptika.impuls(PodesavanjaManager.postavke.jacinaHaptike !== 'blaga');
    },

    prikaziKrajUnosa: function(input) {
        if (!input || input !== this.activeInput) return;
        cancelAnimationFrame(this.kadarUnosa);
        this.kadarUnosa = requestAnimationFrame(() => {
            if (!input.isConnected || input !== this.activeInput) return;
            const sirina = input.scrollWidth;
            if (sirina > input.clientWidth) input.scrollLeft = sirina;
        });
    },

    bindInputs: function() {
        const inputs = document.querySelectorAll('.game-input');
        inputs.forEach(input => {
            // Sprečavamo duplo vezivanje na ista polja
            if (!input.hasAttribute('data-kb-bound')) {
                // Readonly sprečava nativnu tastaturu na telefonu
                input.setAttribute('readonly', 'readonly');
                input.setAttribute('inputmode', 'none');
                input.addEventListener('keydown', e => this.fizickiTaster(e, input));
                input.addEventListener('input', () => this.prikaziKrajUnosa(input));

                input.addEventListener('focus', () => {
                    if (input.disabled) return;
                    this.setActiveInput(input);
                });
                
                input.addEventListener('click', (e) => {
                    e.preventDefault();
                    // Blokira otvaranje tastature ako je runda gotova i polje zaključano!
                    if (input.disabled) return; 

                    this.setActiveInput(input);
                    this.showKeyboard();
                });
                
                // Označavamo da je polje već povezano sa tastaturom
                input.setAttribute('data-kb-bound', 'true');
            }
        });
    },

    sinhronizujPismo: function() {
        if (typeof PodesavanjaManager !== 'undefined' && PodesavanjaManager.postavke.pismo) {
            this.pismo = PodesavanjaManager.postavke.pismo;
        }
    },

    getInputScope: function(input) {
        const screen = input ? input.closest('.screen') : document.querySelector('.screen.active');
        return screen || document;
    },

    getInputScrollContainer: function(input = this.activeInput) {
        if (input) {
            const kvizContainer = input.closest('#kviz-igra');
            if (kvizContainer) return kvizContainer;

            const dnevniContainer = input.closest('#dnevni-izazov-polja');
            if (dnevniContainer) return dnevniContainer;

            const gameContainer = input.closest('.inputs-container');
            if (gameContainer) return gameContainer;
        }

        const activeScreen = document.querySelector('.screen.active');
        return activeScreen ? activeScreen.querySelector('#kviz-igra, .inputs-container, #dnevni-izazov-polja') : null;
    },

    scrollInputIntoView: function(input) {
        clearTimeout(this.pomeranjePolja);
        this.pomeranjePolja = setTimeout(() => {
            if (document.hidden || !input || this.activeInput !== input || !input.isConnected) return;
            const container = this.getInputScrollContainer(input);
            if (!container) return;

            const screen = container.closest('#game-board, #dnevni-izazov-screen');
            if (screen && getComputedStyle(screen).overflowY === 'auto' &&
                screen.scrollTop + screen.clientHeight < screen.scrollHeight) {
                screen.scrollTop = screen.scrollHeight;
            }

            const inputRect = input.getBoundingClientRect();
            const group = input.closest('.input-group, .kviz-challenge-card');
            const groupRect = group ? group.getBoundingClientRect() : inputRect;
            const containerRect = container.getBoundingClientRect();
            const keyboard = document.getElementById('custom-keyboard');
            const keyboardRect = keyboard && keyboard.classList.contains('active') ? keyboard.getBoundingClientRect() : null;
            if (container.id === 'kviz-igra') {
                if (this.activeInput !== input || !input.isConnected || !keyboardRect) return;
                // U kvizu je dugme za slanje fiksirano iznad tastature.
                const submit = container.querySelector('.kviz-round-submit');
                const bar = container.querySelector('.kviz-duel-bar');
                const top = containerRect.top + (bar?.offsetHeight || 0) + 6;
                const bottom = Math.min(keyboardRect.top, submit?.getBoundingClientRect().top ?? Infinity) - 8;
                const target = groupRect.height <= bottom - top ? groupRect : inputRect;
                if (target.bottom > bottom) container.scrollTop += target.bottom - bottom;
                else if (target.top < top) container.scrollTop -= top - target.top;
                return;
            }
            if (container.id === 'dnevni-izazov-polja') {
                if (this.activeInput !== input || !input.isConnected || !keyboardRect) return;
                const red = groupRect.height <= container.clientHeight ? groupRect : inputRect;
                if (red.bottom > containerRect.bottom) container.scrollTop += red.bottom - containerRect.bottom;
                else if (red.top < containerRect.top) container.scrollTop -= containerRect.top - red.top;
                return;
            }
            const visibleBottom = keyboardRect ? Math.min(containerRect.bottom, keyboardRect.top) : containerRect.bottom;
            if (groupRect.height > visibleBottom - containerRect.top) {
                if (inputRect.bottom > visibleBottom) container.scrollTop += inputRect.bottom - visibleBottom;
                else if (inputRect.top < containerRect.top) container.scrollTop -= containerRect.top - inputRect.top;
                return;
            }
            if (groupRect.top >= containerRect.top && groupRect.bottom <= visibleBottom) return;
            const visibleHeight = visibleBottom - containerRect.top;
            const offsetInVisibleArea = (visibleHeight - groupRect.height) / 2;
            const targetScroll = container.scrollTop + (groupRect.top - containerRect.top) - offsetInVisibleArea;

            container.scrollTo({
                top: Math.max(targetScroll, 0),
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches || inputRect.bottom > visibleBottom || inputRect.top < containerRect.top ? 'instant' : 'smooth'
            });
        }, 50);
    },

    setActiveInput: function(input) {
        if (!input || input.disabled) return;

        if (this.activeInput && this.activeInput !== input) {
            this.activeInput.classList.remove('active-keyboard-input');
        }
        if (this.activeInput !== input && this.znakovi) this.prikaziZnakove(false);

        if (input !== this.activeInput && typeof ResizeObserver === 'function') {
            this.sirinaPolja ??= new ResizeObserver(() => this.prikaziKrajUnosa(this.activeInput));
            this.sirinaPolja.disconnect();
            this.sirinaPolja.observe(input);
        }
        this.activeInput = input;
        this.activeInput.classList.add('active-keyboard-input');

        if (document.activeElement !== input) {
            try {
                input.focus({ preventScroll: true });
            } catch (e) {
                input.focus();
            }
        }
        
        this.osveziTasterUnosa();
        this.scrollInputIntoView(input);
        this.prikaziKrajUnosa(input);
        this.activeInput.dispatchEvent(new CustomEvent('zemljopis:active-input', { bubbles: true }));
    },

    renderKeyboard: function() {
        const container = document.getElementById('custom-keyboard');
        this.vidljivost(container, container.classList.contains('active'));
        container.innerHTML = '';
        this.sinhronizujPismo();
        
        const slova = this.pismo === 'cirilica' ? this.cyrillicLayout : this.latinLayout;
        const napraviRed = (row, strana) => {
            const rowEl = document.createElement('div');
            rowEl.className = 'kb-row';
            if (strana) rowEl.dataset.strana = strana;
            
            row.forEach(key => {
                const keyEl = document.createElement('button');
                keyEl.className = 'kb-key';
                keyEl.type = 'button';
                keyEl.dataset.key = key;
                
                if (key === '{page}') {
                    keyEl.classList.add('kb-special', 'kb-page');
                    keyEl.setAttribute('data-zadrzi-izvorno-pismo', 'true');
                } else if (key === '{space}') {
                    keyEl.classList.add('kb-special', 'kb-space');
                    keyEl.setAttribute('aria-label', this.pismo === 'cirilica' ? 'Размак' : 'Razmak');
                    keyEl.innerHTML = '<img class="levo-desno-ikona" src="assets/levo-desno-clay-3d.png" alt="" decoding="async">';
                } else if (key === '{backspace}') {
                    keyEl.classList.add('kb-special');
                    keyEl.setAttribute('aria-label', this.pismo === 'cirilica' ? 'Обриши знак' : 'Obriši znak');
                    keyEl.innerHTML = '<img class="brisanje-ikona" src="assets/brisanje-clay-3d.png" alt="" decoding="async">';
                } else if (key === '{enter}') {
                    keyEl.classList.add('kb-special', 'kb-enter');
                    keyEl.innerText = 'OK';
                } else {
                    if (['LJ', 'NJ', 'DŽ', 'Љ', 'Њ', 'Џ'].includes(key)) {
                        keyEl.classList.add('kb-digraph');
                    }
                    keyEl.innerText = key;
                }
                
                rowEl.appendChild(keyEl);
            });
            container.appendChild(rowEl);
        };
        // Donji red ostaje na mestu i zadržava fokus pri promeni strane.
        slova.forEach(red => napraviRed(red, 'slova'));
        this.symbolLayout.forEach(red => napraviRed(red, 'znakovi'));
        napraviRed(['{page}', '{space}', '{enter}']);
        this.prikaziZnakove(false);
        this.osveziTasterUnosa();
    },

    prikaziZnakove: function(znakovi) {
        const kb = document.getElementById('custom-keyboard');
        const dugme = kb.querySelector('.kb-page');
        const cirilica = this.pismo === 'cirilica';
        this.znakovi = znakovi;
        kb.querySelectorAll('[data-strana]').forEach(red => {
            red.hidden = (red.dataset.strana === 'znakovi') !== znakovi;
        });
        dugme.textContent = znakovi ? (cirilica ? 'АБВ' : 'ABC') : '123';
        dugme.setAttribute('aria-label', znakovi
            ? (cirilica ? 'Слова' : 'Slova')
            : (cirilica ? 'Бројеви и знакови' : 'Brojevi i znakovi'));
    },

    sledecePolje: function() {
        const input = this.activeInput;
        if (!input) return null;
        const polja = Array.from(this.getInputScope(input).querySelectorAll('.game-input:not(:disabled)'))
            .filter(p => !p.closest('[inert], [hidden]') && p.getClientRects().length > 0);
        const i = polja.indexOf(input);
        return i < 0 ? null : polja[i + 1];
    },

    osveziTasterUnosa: function() {
        const dugme = document.querySelector('#custom-keyboard .kb-enter');
        if (!dugme) return;
        const polje = this.activeInput;
        const stanje = !polje ? 'ok' : this.sledecePolje() ? 'dalje'
            : polje.closest('#dnevni-izazov-polja') ? 'potvrda' : 'zatvori';
        dugme.dataset.unos = stanje;
        const naziv = {
            dalje: ['Sledeće polje', 'Следеће поље'],
            potvrda: ['Potvrdi odgovor', 'Потврди одговор'],
            zatvori: ['Zatvori tastaturu', 'Затвори тастатуру']
        }[stanje];
        if (naziv) dugme.setAttribute('aria-label', naziv[this.pismo === 'cirilica' ? 1 : 0]);
        else dugme.removeAttribute('aria-label');
        if (stanje === 'ok' || (stanje === 'zatvori' && !polje.closest('#game-board'))) {
            dugme.textContent = 'OK';
            return;
        }
        const ikona = new Image();
        ikona.src = stanje === 'dalje' ? 'assets/nazad-clay-3d.png' : 'assets/potvrdi-clay-3d.png';
        ikona.alt = '';
        dugme.replaceChildren(ikona);
    },

    fizickiTaster: function(e, polje) {
        if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey ||
            polje.disabled || polje.closest('[hidden], [inert], .screen:not(.active)') ||
            document.querySelector('dialog[open], .modal-overlay.active')) return;
        const znak = e.key.toUpperCase();
        const slovo = e.key.length === 1 && (znak === ' ' ||
            [...this.latinLayout, ...this.cyrillicLayout, ...this.symbolLayout].some(red => red.includes(znak)));
        if (!slovo && e.key !== 'Enter' && e.key !== 'Backspace') return;
        e.preventDefault();
        if (e.key === 'Enter' && e.repeat) return;
        if (this.activeInput !== polje) this.setActiveInput(polje);
        if (e.key === 'Enter') this.handleEnter();
        else if (e.key === 'Backspace') this.handleBackspace();
        else this.handleKeyPress(znak);
    },

    // Razlikuj jedan taster LJ od dva pritiska L i J.
    unosiTastera: new WeakMap(),
    istorijaTastera(polje) {
        let stanje = this.unosiTastera.get(polje);
        if (!stanje || stanje.tekst !== polje.value) {
            stanje = { tekst: polje.value, duzine: [] };
            this.unosiTastera.set(polje, stanje);
        }
        return stanje;
    },

    handleKeyPress: function(char) {
        if (this.activeInput && !this.activeInput.disabled) {
            const stanje = this.istorijaTastera(this.activeInput);
            // Digraf je jedan pritisak, ali zauzima dva mesta u HTML maxlength.
            const limit = this.activeInput.maxLength;
            if (limit >= 0 && stanje.tekst.length + char.length > limit) return;
            const pre = stanje.tekst;
            stanje.duzine.push(char.length);
            this.activeInput.value += char;
            stanje.tekst = this.activeInput.value;
            this.activeInput.dispatchEvent(new Event('input', { bubbles: true }));
            return stanje.tekst !== pre;
        }
    },

    handleBackspace: function() {
        if (this.activeInput && !this.activeInput.disabled) {
            const stanje = this.istorijaTastera(this.activeInput);
            const pre = stanje.tekst;
            const duzina = stanje.duzine.pop() || Array.from(stanje.tekst).pop()?.length || 1;
            this.activeInput.value = stanje.tekst.slice(0, -duzina);
            stanje.tekst = this.activeInput.value;
            this.activeInput.dispatchEvent(new Event('input', { bubbles: true }));
            return stanje.tekst !== pre;
        }
    },

    handleEnter: function() {
        const polje = this.activeInput;
        if (!polje || polje.disabled || !polje.isConnected || polje.closest('[inert], [hidden]')) return;
        const sledece = this.sledecePolje();
        if (sledece) {
            this.setActiveInput(sledece);
            this.showKeyboard();
        } else if (polje.closest('#dnevni-izazov-polja')) {
            const potvrdi = document.querySelector('#dnevni-potvrdi-unos:enabled:not([aria-disabled="true"])');
            if (!potvrdi) return false;
            potvrdi.click();
        } else {
            this.hideKeyboard();
        }
        return true;
    },

    vidljivost: function(kb, otvorena) {
        if (!kb) return;
        if (!otvorena && kb.contains(document.activeElement)) document.activeElement.blur();
        kb.inert = !otvorena;
        kb.setAttribute('aria-hidden', String(!otvorena));
        kb.classList.toggle('active', otvorena);
    },

    togglePismo: function() {
        if (typeof PodesavanjaManager !== 'undefined' && typeof PodesavanjaManager.togglePismo === 'function') {
            PodesavanjaManager.togglePismo();
        }
    },

    rezervisiVisinu: function(kb) {
        const visina = Math.ceil(kb?.offsetHeight || 260);
        const stil = document.body.style;
        if (stil.getPropertyValue('--keyboard-visible-height') !== visina + 'px')
            stil.setProperty('--keyboard-visible-height', visina + 'px');
        // Samo kviz ima fiksno dugme preko skrolujućeg sadržaja.
        const container = this.getInputScrollContainer();
        if (container?.id !== 'kviz-igra') return;
        container.dataset.kbDefaultPaddingBottom ??= container.style.paddingBottom;
        const potvrda = container.querySelector('.kviz-round-submit');
        const razmak = (visina + Math.max(64, (potvrda?.offsetHeight || 0) + 16)) + 'px';
        if (container.style.paddingBottom !== razmak) container.style.paddingBottom = razmak;
    },

    showKeyboard: function() {
        const kb = document.getElementById('custom-keyboard');
        this.vidljivost(kb, true);
        document.body.classList.add('keyboard-open');
        document.body.classList.toggle('kviz-keyboard-open', Boolean(this.activeInput?.closest('#zemljopis-kviz-screen')));
        
        this.rezervisiVisinu(kb);
        clearTimeout(this.posleOtvaranja);
        if (this.activeInput) {
            this.scrollInputIntoView(this.activeInput);
            this.posleOtvaranja = setTimeout(() => this.scrollInputIntoView(this.activeInput), 320);
        }
    },

    hideKeyboard: function() {
        clearTimeout(this.pomeranjePolja);
        clearTimeout(this.posleOtvaranja);
        const kb = document.getElementById('custom-keyboard');
        this.vidljivost(kb, false);
        document.body.classList.remove('keyboard-open');
        document.body.classList.remove('kviz-keyboard-open');
        document.body.style.removeProperty('--keyboard-visible-height');

        const container = this.getInputScrollContainer();
        
        if (this.activeInput) {
            this.activeInput.classList.remove('active-keyboard-input');
            this.activeInput.blur(); // Agresivno ukidamo fokus sa polja
            this.sirinaPolja?.disconnect();
            cancelAnimationFrame(this.kadarUnosa);
            this.activeInput = null;
            this.osveziTasterUnosa();
        }
        
        // Vraćamo padding u zavisnosti od ekrana
        if (container?.dataset.kbDefaultPaddingBottom !== undefined) {
            container.style.paddingBottom = container.dataset.kbDefaultPaddingBottom;
            delete container.dataset.kbDefaultPaddingBottom;
        }
    }
};

// Inicijalizuj nakon učitavanja DOM-a
document.addEventListener('DOMContentLoaded', () => {
    KeyboardManager.init();
});
