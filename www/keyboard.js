// keyboard.js - Custom tastatura za igru ZEMLJOPIS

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
        new ResizeObserver(() => {
            if (!tastatura.classList.contains('active') || !this.activeInput) return;
            this.rezervisiVisinu(tastatura);
            this.scrollInputIntoView(this.activeInput);
        }).observe(tastatura);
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

        // Sakrij tastaturu klikom van nje i polja
        document.addEventListener('click', (e) => {
            if (!e.target.closest('#custom-keyboard') && !e.target.classList.contains('game-input')) {
                this.hideKeyboard();
            }
        });
    },

    pritisniTaster: function(key, vibriraj) {
        if (!this.activeInput || this.activeInput.disabled) return;
        if (key === '{page}') this.prikaziZnakove(!this.znakovi);
        else if (key === '{enter}') this.handleEnter();
        else if (key === '{backspace}') this.handleBackspace();
        else this.handleKeyPress(key === '{space}' ? ' ' : key);
        if (vibriraj) {
            this.vibracijaTastera();
            window.Zvuci?.pusti('taster');
        }
    },

    vibracijaTastera: function() {
        if (PodesavanjaManager.postavke.haptika === false || PodesavanjaManager.neaktivna?.()) return;
        const medium = PodesavanjaManager.postavke.jacinaHaptike !== 'blaga';
        const native = window.Capacitor?.Plugins?.DisplayLayout;
        if (native?.keyboardTap) {
            native.keyboardTap({ medium }).catch(() => {});
        } else {
            navigator.vibrate?.(medium ? 14 : 9);
        }
    },

    bindInputs: function() {
        const inputs = document.querySelectorAll('.game-input');
        inputs.forEach(input => {
            // Sprečavamo duplo vezivanje na ista polja
            if (!input.hasAttribute('data-kb-bound')) {
                // Readonly sprečava nativnu tastaturu na telefonu
                input.setAttribute('readonly', 'readonly'); 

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
            if (groupRect.top >= containerRect.top && groupRect.bottom <= visibleBottom) return;
            const visibleHeight = Math.max(visibleBottom - containerRect.top, 80);
            const offsetInVisibleArea = Math.max((visibleHeight - groupRect.height) / 2, 8);
            const targetScroll = container.scrollTop + (groupRect.top - containerRect.top) - offsetInVisibleArea;

            container.scrollTo({
                top: Math.max(targetScroll, 0),
                behavior: inputRect.bottom > visibleBottom || inputRect.top < containerRect.top ? 'instant' : 'smooth'
            });
        }, 50);
    },

    setActiveInput: function(input) {
        if (!input || input.disabled) return;

        if (this.activeInput && this.activeInput !== input) {
            this.activeInput.classList.remove('active-keyboard-input');
        }
        if (this.activeInput !== input && this.znakovi) this.prikaziZnakove(false);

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
        this.activeInput.dispatchEvent(new CustomEvent('zemljopis:active-input', { bubbles: true }));
    },

    renderKeyboard: function() {
        const container = document.getElementById('custom-keyboard');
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

    osveziTasterUnosa: function() {
        const dugme = document.querySelector('#custom-keyboard .kb-enter');
        if (!dugme) return;
        const tabla = this.activeInput?.closest('#game-board');
        const poslednje = tabla && this.activeInput === Array.from(tabla.querySelectorAll('.game-input:not(:disabled)')).pop();
        const stanje = !tabla ? 'ok' : poslednje ? 'potvrda' : 'dalje';
        if (dugme.dataset.unos === stanje) return;
        dugme.dataset.unos = stanje;
        if (!tabla) {
            dugme.textContent = 'OK';
            dugme.removeAttribute('aria-label');
            return;
        }
        const naziv = poslednje ? 'Potvrdi unos i zatvori tastaturu' : 'Sledeća kategorija';
        dugme.setAttribute('aria-label', this.pismo === 'cirilica'
            ? (poslednje ? 'Потврди унос и затвори тастатуру' : 'Следећа категорија') : naziv);
        const ikona = new Image();
        ikona.src = poslednje ? 'assets/potvrdi-clay-3d.png' : 'assets/nazad-clay-3d.png';
        ikona.alt = '';
        dugme.replaceChildren(ikona);
    },

    handleKeyPress: function(char) {
        if (this.activeInput && !this.activeInput.disabled) {
            this.activeInput.value += char;
            this.activeInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
    },

    handleBackspace: function() {
        if (this.activeInput && !this.activeInput.disabled) {
            this.activeInput.value = this.activeInput.value.slice(0, -1);
            this.activeInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
    },

    handleEnter: function() {
        if (!this.activeInput) return;

        // Pronađi sledeće slobodno polje samo u aktivnom ekranu igre
        const scope = this.getInputScope(this.activeInput);
        const inputs = Array.from(scope.querySelectorAll('.game-input')).filter(input => !input.disabled);
        const currentIndex = inputs.indexOf(this.activeInput);
        
        if (currentIndex > -1 && currentIndex < inputs.length - 1) {
            this.setActiveInput(inputs[currentIndex + 1]);
            this.showKeyboard();
        } else if (this.activeInput.closest('#dnevni-izazov-polja')) {
            document.getElementById('dnevni-potvrdi-unos')?.click();
        } else {
            this.hideKeyboard();
        }
    },

    togglePismo: function() {
        if (typeof PodesavanjaManager !== 'undefined' && typeof PodesavanjaManager.togglePismo === 'function') {
            PodesavanjaManager.togglePismo();
        }
    },

    rezervisiVisinu: function(kb) {
        const visina = Math.ceil(kb?.offsetHeight || 260);
        document.body.style.setProperty('--keyboard-visible-height', visina + 'px');
        // Samo kviz ima fiksno dugme preko skrolujućeg sadržaja.
        const container = this.getInputScrollContainer();
        if (container?.id !== 'kviz-igra') return;
        container.dataset.kbDefaultPaddingBottom ??= container.style.paddingBottom;
        container.style.paddingBottom = (visina + 64) + 'px';
    },

    showKeyboard: function() {
        const kb = document.getElementById('custom-keyboard');
        if (kb) kb.classList.add('active');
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
        if (kb) kb.classList.remove('active');
        document.body.classList.remove('keyboard-open');
        document.body.classList.remove('kviz-keyboard-open');
        document.body.style.removeProperty('--keyboard-visible-height');

        const container = this.getInputScrollContainer();
        
        if (this.activeInput) {
            this.activeInput.classList.remove('active-keyboard-input');
            this.activeInput.blur(); // Agresivno ukidamo fokus sa polja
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
    setTimeout(() => { KeyboardManager.init(); }, 500); // Malo kašnjenje da se učitaju podešavanja
});
