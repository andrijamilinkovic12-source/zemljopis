// Offline GIS build: node scripts/build-world-relief.cjs path/to/HYP_LR_SR_W_DR.tif path/to/rivers.geojson
// Requires sharp. Source and coordinate system documented in world-boundaries.README.md.
const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');

const size = 1024;
const maxZoom = 4;
const width = size * 2 ** maxZoom;
const out = path.resolve(__dirname, '../www/assets/relief-v1');

async function build(file, rivers) {
    const source = sharp(file);
    const meta = await source.metadata();
    if (meta.width !== 16200 || meta.height !== 8100) throw Error('Expected global 45 px/degree Natural Earth raster');
    const tif = fs.readFileSync(file.replace(/\.tif$/i, '.tfw'), 'utf8').trim().split(/\s+/).map(Number);
    const expected = [1/45, 0, 0, -1/45, -180+1/90, 90-1/90];
    if (tif.length !== 6 || !expected.every((v,i) => Math.abs(tif[i]-v) < 1e-8)) throw Error('Unexpected georeferencing');
    const pixels = await source.removeAlpha().toColourspace('srgb').resize(width, meta.height, {fit:'fill'}).raw().toBuffer();
    fs.mkdirSync(out, {recursive:true});
    const features = JSON.parse(fs.readFileSync(rivers, 'utf8')).features
        .filter(f => f.properties.featurecla === 'River')
        .map(({geometry, properties}) => ({type:'Feature', geometry, properties:{rank:properties.scalerank}}));
    fs.writeFileSync(path.join(out, 'rivers.geojson'), JSON.stringify({type:'FeatureCollection', features}));

    // Reproject WGS84 to XYZ Web Mercator. Sample pixel centres in global
    // coordinates so adjacent tiles always use the same grid.
    async function tile(z,x,y) {
        let image;
        if (z === maxZoom) {
            const data = Buffer.allocUnsafe(size*size*3);
            for (let row=0; row<size; row++) {
                const t = (size*y + row + .5)/width;
                const lat = Math.atan(Math.sinh(Math.PI*(1-2*t))) * 180/Math.PI;
                const srcY = (lat-tif[5])/tif[3];
                const weight = srcY - Math.floor(srcY);
                const start = (Math.floor(srcY)*width + x*size)*3;
                for (let i=0; i<size*3; i++) {
                    data[row*size*3+i] = Math.round(pixels[start+i]*(1-weight) + pixels[start+i+width*3]*weight);
                }
            }
            image = sharp(data, {raw:{width:size,height:size,channels:3}});
        } else {
            const parts = [];
            for (let j=0; j<2; j++) for (let i=0; i<2; i++) {
                const input = await tile(z+1,2*x+i,2*y+j);
                parts.push({input, raw:{width:size/2,height:size/2,channels:3}, left:i*size/2, top:j*size/2});
            }
            const data = await sharp({create:{width:size,height:size,channels:3,background:'white'}})
                .composite(parts).removeAlpha().raw().toBuffer();
            image = sharp(data, {raw:{width:size,height:size,channels:3}});
        }
        await image.clone().webp({quality:83, effort:3}).toFile(path.join(out, z+'-'+x+'-'+y+'.webp'));
        return image.resize(size/2).raw().toBuffer();
    }
    await tile(0,0,0);
}
build(process.argv[2], process.argv[3]).catch(error => { console.error(error); process.exitCode = 1; });
