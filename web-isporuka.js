'use strict';

// Samo dokumenti i izbor Google naloga smeju u okvir igre. Samostalno brisanje ostaje izdvojeno.
function zastiti(req, res, next) {
    const dokument = req.path === '/google-izbor.html' || req.path === '/uslovi.html' || req.path === '/politika-privatnosti.html';
    res.setHeader('X-Frame-Options', dokument ? 'SAMEORIGIN' : 'DENY');
    res.setHeader('Content-Security-Policy', "frame-ancestors " + (dokument ? "'self'" : "'none'"));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    // Render završava TLS. Kratak probni period samo za naš javni host.
    if (req.hostname === 'zemljopis.onrender.com' &&
        (req.secure || req.headers?.['x-forwarded-proto'] === 'https')) {
        res.setHeader('Strict-Transport-Security', 'max-age=300');
    }
    next();
}

function nepoznato(_req, res) {
    res.set('Cache-Control', 'no-store').status(404).type('text').send('404');
}

module.exports = { zastiti, nepoznato };
