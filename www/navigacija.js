// Android i Escape prate isti redosled kao kontrole na ekranu.
document.addEventListener('visibilitychange', () => {
    if (document.hidden && document.querySelector('#custom-keyboard.active')) KeyboardManager.hideKeyboard();
});

window.zemljopisNazad = function() {
    const dijalog = document.querySelector('dialog[open]');
    if (dijalog) {
        if (dijalog.dispatchEvent(new Event('cancel', { cancelable: true }))) dijalog.close();
        return true;
    }
    const modal = Array.from(document.querySelectorAll('.modal-overlay.active')).pop();
    if (modal) {
        if (modal.id === 'confirm-modal') modal.querySelector('#btn-confirm-no').click();
        else if (modal.id === 'chat-rules-modal') modal.querySelector('.btn-secondary').click();
        else if (modal.id === 'custom-modal' && modal.dataset.nazad === 'da') modal.querySelector('#modal-btn').click();
        // Pozivi i poruke koje zahtevaju odluku čekaju izričit izbor.
        return true;
    }
    if (document.querySelector('.door-overlay:is(.active,.opening), #ad-preview-overlay.active, #kviz-match-intro.active, #final-ranking-overlay.active')) return true;
    if (document.querySelector('#custom-keyboard.active')) {
        KeyboardManager.hideKeyboard();
        return true;
    }
    const ekran = document.querySelector('.screen.active');
    if (!ekran) return true;
    if (ekran.querySelector('#postavke-avatar-picker.active')) PodesavanjaManager.zatvoriAvatarPicker();
    else if (ekran.querySelector('#profil-setup-avatar-picker.active')) PodesavanjaManager.toggleSetupAvatarPicker();
    else if (ekran.querySelector('#player-select-overlay.active')) nazadIzIzbora();
    else if (ekran.id === 'zemljopis-kviz-screen') KvizManager.zatraziIzlazak();
    else if (ekran.id === 'game-board') Game.zatraziIzlazIzMeca();
    else if (ekran.id === 'main-menu' || ekran.id === 'splash-screen') return false;
    else ekran.querySelector('.settings-back-button')?.click();
    return true;
};

document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (event.repeat || window.zemljopisNazad()) event.preventDefault();
});
