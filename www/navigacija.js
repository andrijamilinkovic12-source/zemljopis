// Povratak obrađuje jedan sloj. Samo početak i meni predaju kontrolu Androidu.
(() => {
    const prelaz = '#antarktik-dolazak-overlay, .door-overlay:is(.active,.opening), #round-winner-effect:is(.active,.closing), #ad-preview-overlay.active, #kviz-match-intro:is(.is-active,.is-closing), #final-ranking-overlay.active';
    const tastatura = () => document.querySelector('#custom-keyboard.active');
    const modal = () => Array.from(document.querySelectorAll('.modal-overlay.active')).pop();
    const skloniTastaturu = () => {
        if (tastatura()) KeyboardManager.hideKeyboard();
    };
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) skloniTastaturu();
    });

    // Redosled u DOM-u nije redosled showModal(). Obradi i sinhrono otvaranje
    // pre nego što MutationObserver dobije priliku da pozove svoju funkciju.
    const dijalozi = Array.from(document.querySelectorAll('dialog[open]'));
    function zabelezi(promene) {
        for (const {target} of promene) {
            if (target.localName !== 'dialog') continue;
            const i = dijalozi.indexOf(target);
            if (i !== -1) dijalozi.splice(i, 1);
            if (target.open && target.isConnected) dijalozi.push(target);
        }
        if (dijalozi.length) skloniTastaturu();
    }
    const posmatrac = new MutationObserver(zabelezi);
    posmatrac.observe(document.body, {subtree: true, attributeFilter: ['open']});
    function vrh() {
        zabelezi(posmatrac.takeRecords());
        while (dijalozi.length) {
            const d = dijalozi[dijalozi.length - 1];
            if (d.open && d.isConnected) return d;
            dijalozi.pop();
        }
    }

    let prethodniFokus, blokiranEkran;
    function osveziModal() {
        const m = modal();
        if (m || document.querySelector(prelaz)) skloniTastaturu();
        if (poruka.isConnected && !poruka.closest('.screen.active')) poruka.remove();
        const ekran = m && document.querySelector('.screen.active');
        if (blokiranEkran && blokiranEkran !== ekran) {
            blokiranEkran.inert = false;
            blokiranEkran = null;
        }
        if (m) {
            prethodniFokus ??= document.activeElement;
            if (ekran && !ekran.inert) {
                ekran.inert = true;
                blokiranEkran = ekran;
            }
            if (!vrh() && !m.contains(document.activeElement)) {
                m.querySelector('button:enabled')?.focus({preventScroll: true});
            }
        } else if (prethodniFokus) {
            if (!vrh() && prethodniFokus.closest('.screen.active') && !prethodniFokus.matches('input, textarea')) {
                prethodniFokus.focus({preventScroll: true});
            }
            prethodniFokus = null;
        }
    }
    const slojevi = new MutationObserver(osveziModal);
    document.querySelectorAll('.modal-overlay, .door-overlay, #round-winner-effect, #ad-preview-overlay, #kviz-match-intro, #final-ranking-overlay, .screen')
        .forEach(el => slojevi.observe(el, {attributeFilter: ['class']}));

    // Kratka poruka ne zaustavlja odbrojavanje i ne menja rezultat.
    const poruka = document.createElement('div');
    poruka.id = 'nazad-poruka';
    poruka.setAttribute('role', 'status');
    let tajmer;
    function obavesti(ekran, tekst) {
        clearTimeout(tajmer);
        poruka.textContent = PodesavanjaManager.formatirajTekst(tekst);
        ekran.append(poruka);
        tajmer = setTimeout(() => poruka.remove(), 2200);
    }

    function zauzeto() {
        return (typeof TokeniManager !== 'undefined' && (TokeniManager.reklamaUToku || TokeniManager.upisNagrade))
            || (typeof DnevniIzazovManager !== 'undefined' && DnevniIzazovManager.x2PreuzimanjeUToku);
    }
    // I ekranske komande poštuju zaključavanje aktivnog obračuna.
    document.addEventListener('click', event => {
        if (!event.target.closest('#modal-btn, #dnevni-rezime-dalje, .settings-back-button')) return;
        if (zauzeto() || (event.target.closest('.settings-back-button') && nalogZauzet())) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);

    function nalogZauzet() {
        return (typeof GoogleAuthManager !== 'undefined' && GoogleAuthManager.povezivanjeUToku)
            || (typeof PodesavanjaManager !== 'undefined' && (PodesavanjaManager.proveraGosta || PodesavanjaManager.odjavaUToku));
    }
    window.zemljopisNazad = function() {
        if (document.querySelector('#antarktik-dolazak-overlay')) return true;
        window.Zvuci?.pratiPovratak?.();
        const d = vrh();
        if (d) {
            if (d.dispatchEvent(new Event('cancel', {cancelable: true})) && d.open) d.close();
            return true;
        }
        if (zauzeto()) return true;
        const m = modal();
        if (m) {
            if (m.id === 'game-invite-modal') Game.odbijPozivUSobu();
            else if (m.id === 'confirm-modal') m.querySelector('#btn-confirm-no').click();
            else if (m.id === 'chat-rules-modal') m.querySelector('.btn-secondary').click();
            else if (m.id === 'custom-modal' && m.dataset.nazad === 'da') m.querySelector('#modal-btn').click();
            // Zahtev za prijateljstvo i obavezne odluke čekaju izbor.
            return true;
        }
        if (document.querySelector(prelaz)) return true;
        if (tastatura()) {
            skloniTastaturu();
            return true;
        }
        const ekran = document.querySelector('.screen.active');
        if (!ekran) return true;
        if ((ekran.id === 'online-igraci-screen' && document.activeElement?.id === 'online-upit') ||
            (ekran.id === 'soba-prijatelja-screen' && document.activeElement?.id === 'prijatelji-upit')) {
            document.activeElement.blur();
            return true;
        }
        if (ekran.querySelector('#postavke-avatar-picker.active')) {
            PodesavanjaManager.zatvoriAvatarPicker();
            ekran.querySelector('#postavke-avatar-preview')?.focus({preventScroll:true});
        } else if (ekran.querySelector('#profil-setup-avatar-picker.active')) {
            PodesavanjaManager.zatvoriSetupAvatarPicker();
            ekran.querySelector('#profil-setup-avatar-preview')?.focus({preventScroll:true});
        } else if (ekran.querySelector('#player-select-overlay.active')) nazadIzIzbora();
        else if (ekran.querySelector('.kvartal-explorer-back')) ekran.querySelector('.kvartal-explorer-back').click();
        else if (nalogZauzet()) return true;
        else if (ekran.id === 'zemljopis-kviz-screen') KvizManager.zatraziIzlazak();
        else if (ekran.id === 'game-board') Game.zatraziIzlazIzMeca();
        else if (ekran.id === 'dnevni-izazov-screen') {
            if (DnevniIzazovManager.izazovUToku) obavesti(ekran, 'Izazov je u toku. Vreme i dalje teče.');
        } else if (ekran.id === 'round-summary-screen') {
            const dugme = ekran.querySelector('#btn-next-round');
            if (dugme) obavesti(ekran, dugme.disabled
                ? 'Sačekaj završetak pregleda runde.' : 'Za nastavak koristi dugme ispod rezultata.');
        } else if (ekran.id === 'dnevni-rezime-screen') ekran.querySelector('#dnevni-rezime-dalje:enabled')?.click();
        else if (ekran.id === 'main-menu' || ekran.id === 'splash-screen') return false;
        else ekran.querySelector('.settings-back-button')?.click();
        return true;
    };

    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
        if (event.repeat || window.zemljopisNazad()) event.preventDefault();
    });
})();
