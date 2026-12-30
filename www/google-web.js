'use strict';
const GoogleWeb = (() => {
    const poreklo = 'https://zemljopis.onrender.com';
    let prekid;
    function dozvoljeno() {
        return window === window.top && location.origin === poreklo &&
            !window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() !== 'android';
    }
    function izbor(veza, nonce, webId) {
        return new Promise((resolve,reject) => {
            if (!dozvoljeno() || !veza?.connected || !webId || !nonce || prekid)
                return reject(new Error('Google prijava nije podešena za ovaj prikaz.'));
            const id = veza.id;
            const okvir = document.createElement('dialog');
            const prikaz = document.createElement('iframe');
            const nazad = document.createElement('button');
            prikaz.title = 'Google prijava';
            prikaz.src = '/google-izbor.html';
            prikaz.style.cssText = 'width:min(320px,75vw);height:90px;border:0;display:block';
            nazad.type = 'button';
            nazad.textContent = 'Odustani';
            okvir.append(prikaz,nazad);
            let gotovo = false, poslato = false;
            function kraj(greska, token) {
                if (gotovo) return;
                gotovo = true;
                clearTimeout(rok);
                window.removeEventListener('message', poruka);
                window.removeEventListener('pagehide', otkazi);
                veza.off('disconnect', otkazi);
                okvir.remove();
                prekid = null;
                if (greska) reject(greska);
                else resolve({idToken:token});
            }
            function otkazi() { kraj(Object.assign(new Error('Prijava je otkazana.'),{otkazano:true})); }
            function poruka(e) {
                if (gotovo || e.origin !== poreklo || !prikaz.contentWindow ||
                    e.source !== prikaz.contentWindow || !okvir.open) return;
                if (!veza.connected || veza.id !== id) return otkazi();
                const d = e.data;
                if (d?.tip === 'spreman' && !poslato) {
                    poslato = true;
                    e.source.postMessage({tip:'izbor',nonce,webId},poreklo);
                } else if (poslato && d?.tip === 'odgovor' && d.nonce === nonce) {
                    if (typeof d.token !== 'string' || !d.token) kraj(new Error('Google prijava nije dostupna.'));
                    else kraj(null,d.token);
                }
            }
            const rok = setTimeout(()=>kraj(new Error('Potvrda je istekla. Pokušaj ponovo.')),110000);
            prekid = nazad.onclick = okvir.oncancel = otkazi;
            veza.once('disconnect',otkazi);
            window.addEventListener('message',poruka);
            window.addEventListener('pagehide',otkazi);
            try { document.body.append(okvir); okvir.showModal(); }
            catch { otkazi(); }
        });
    }
    return {dozvoljeno,izbor,odjava(){ prekid?.(); }};
})();
