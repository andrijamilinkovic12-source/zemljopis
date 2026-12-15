// node scripts/render-avatar-mini.cjs uz dostupan paket sharp.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

async function napraviMinijature() {
    const izvor = path.resolve(__dirname, '../www/assets/avatars');
    const cilj = path.join(izvor, 'mini');
    const sufiks = '-clay-soft-matte-3d.png';
    const portreti = (await fs.readdir(izvor)).filter(ime => ime.endsWith(sufiks));
    if (!portreti.length) throw new Error('Nema originalnih portreta.');
    await fs.mkdir(cilj, { recursive: true });
    let ukupno = 0;
    for (const ime of portreti) {
        const portret = sharp(path.join(izvor, ime));
        const { width, height, hasAlpha } = await portret.metadata();
        if (width !== height || width < 216 || !hasAlpha) {
            throw new Error('Očekivan je kvadratni portret sa providnom pozadinom: ' + ime);
        }
        const png = await portret.resize(216, 216, { kernel: 'lanczos3' })
            .png({ compressionLevel: 9, adaptiveFiltering: true, palette: false })
            .toFile(path.join(cilj, ime.slice(0, -sufiks.length) + '.png'));
        ukupno += png.size;
    }
    console.log(portreti.length, 'portreta, ukupno bajtova', ukupno);
}

napraviMinijature().catch(greska => {
    console.error(greska);
    process.exitCode = 1;
});
