// node scripts/build-splash-relief.mjs
// A periodic height field for the clay globe. Only the coastlines matter.
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const assets = new URL('../www/assets/', import.meta.url);
const { features } = JSON.parse(readFileSync(new URL('world-boundaries.geojson', assets)));
const w = 768, h = w / 2;
let heights = new Float32Array(w*h);
function fill(ring) {
    const rows = new Map();
    for (let i=1; i<ring.length; i++) {
        const [x0,y0] = ring[i-1], [x1,y1] = ring[i];
        const a = (90-y0)*h/180, b = (90-y1)*h/180;
        for (let y = Math.ceil(Math.min(a,b)-.5); y+.5 < Math.max(a,b); y++) {
            const lon = x0 + (x1-x0)*(y+.5-a)/(b-a);
            if (!rows.has(y)) rows.set(y, []);
            rows.get(y).push(Math.round((180+lon)*w/360));
        }
    }
    for (const [y, xs] of rows) {
        xs.sort((a,b)=>a-b);
        for (let i=0; i+1<xs.length; i+=2) heights.fill(1, y*w+xs[i], y*w+xs[i+1]);
    }
}
for (const {geometry} of features) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const [coast] of polygons) fill(coast);
}
// Smooth small islands and round the rim of the land masses.
for (let pass=0; pass<12; pass++) {
    const next = new Float32Array(w*h);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
        const k=y*w+x;
        next[k]=(2*heights[k]+(pass%2
            ? heights[k+(x===0?w-1:-1)]+heights[k+(x===w-1?1-w:1)]
            : heights[y?k-w:k]+heights[y===h-1?k:k+w]))/4;
    }
    heights = next;
}
const pixels = Buffer.alloc((w+1)*h);
for (let i=0; i<w*h; i++) pixels[1+i+Math.floor(i/w)] = Math.round(255*heights[i]);
const word = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
function chunk(name, payload) {
    const data = Buffer.concat([Buffer.from(name),payload]);
    return Buffer.concat([word(payload.length),data,word(crc32(data))]);
}
writeFileSync(new URL('splash-globe-relief.png', assets), Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR', Buffer.concat([word(w),word(h),Buffer.from([8,0,0,0,0])])),
    chunk('IDAT', deflateSync(pixels,{level:9})),chunk('IEND',Buffer.alloc(0))
]));
