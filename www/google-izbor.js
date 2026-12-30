'use strict';
(() => {
    const poreklo = 'https://zemljopis.onrender.com';
    if (location.origin !== poreklo || parent === window || parent !== top) return;
    function pocni(e) {
        if (e.source !== parent || e.origin !== poreklo || e.data?.tip !== 'izbor') return;
        const {nonce,webId} = e.data;
        if (!nonce || !webId) return;
        window.removeEventListener('message',pocni);
        let gotovo = false;
        function zavrsi(token) {
            if (gotovo) return;
            gotovo = true;
            parent.postMessage({tip:'odgovor',nonce,token},poreklo);
        }
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.onerror = () => zavrsi();
        s.onload = () => {
            try {
                const g = window.google.accounts.id;
                g.initialize({client_id:webId, nonce, auto_select:false, callback:r=>zavrsi(r?.credential)});
                const polje = document.getElementById('izbor');
                polje.replaceChildren();
                g.renderButton(polje,{type:'standard',theme:'outline'});
            } catch { zavrsi(); }
        };
        document.head.append(s);
    }
    window.addEventListener('message',pocni);
    parent.postMessage({tip:'spreman'},poreklo);
})();
