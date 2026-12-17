// Compile the existing illustrated badge for Android. Usage: node scripts/build-launcher.cjs
// Build-time dependency: sharp. Run from the repository root.
const fs = require('node:fs');
const sharp = require('sharp');
const res = 'android/app/src/main/res';
const densities = {mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4};

async function build() {
    const {data, info} = await sharp('www/assets/zemljopis-app-icon-512.png')
        .ensureAlpha().raw().toBuffer({resolveWithObject: true});
    if (info.width !== 512 || info.height !== 512) throw Error('Expected 512 px launcher artwork');

    // Trace only the outside of the cream divider. Looking inward avoids
    // treating the blue water and the globe as part of the launcher background.
    const radii = [];
    const steps = 1440;
    for (let i = 0; i < steps; i++) {
        const angle = i * 2 * Math.PI / steps;
        for (let r = 280; r > 220; r -= .25) {
            const x = Math.round(255.5 + r * Math.cos(angle));
            const y = Math.round(255.5 + r * Math.sin(angle));
            if (x < 0 || y < 0 || x >= 512 || y >= 512) continue;
            const p = 4 * (y * 512 + x);
            if (data[p+3] > 220 && data[p] > 100 && data[p] > data[p+2] - 10) {
                radii.push(r);
                break;
            }
        }
    }
    if (radii.length !== steps || Math.max(...radii) > 272) throw Error('Check launcher outline');
    // The farthest corner of the artwork stays inside the 33 dp safe radius.
    const points = radii.map((r, i) => {
        let sum = 0;
        for (let j = -4; j <= 4; j++) sum += radii[(i+j+steps)%steps];
        const a = i * 2 * Math.PI / steps;
        return [256 + sum/9 * Math.cos(a), 256 + sum/9 * Math.sin(a)].join(',');
    });
    const outline = Buffer.from('<svg width="512" height="512"><polygon fill="white" points="'+points.join(' ')+'"/></svg>');
    const badge = await sharp(data, {raw: info}).composite([{input: outline, blend: 'dest-in'}]).png().toBuffer();
    const shade = await sharp(outline).tint('#00102b').blur(6).linear([0,0,0,.42], [0,25,54,0]).png().toBuffer();
    const layer = await sharp({create:{width:900,height:900,channels:4,background:'#00000000'}})
        .composite([{input:shade,left:194,top:199},{input:badge,left:194,top:194}]).png().toBuffer();

    // Android 7 needs its own circular bitmap. Sample the same 72 dp viewport
    // and gradient as the newer launchers, which apply their own masks.
    const xml = fs.readFileSync(res+'/drawable/ic_launcher_background.xml','utf8');
    const stops = [...xml.matchAll(/android:offset="([.\d]+)" android:color="(#[\da-f]+)"/ig)];
    if (stops.length !== 3) throw Error('Check launcher background');
    const gradient = stops.map(([,offset,color])=>'<stop offset="'+offset+'" stop-color="'+color+'"/>').join('');
    const bg = Buffer.from('<svg width="900" height="900"><linearGradient id="b" x2="0" y2="1">'+gradient+'</linearGradient><rect width="900" height="900" fill="url(#b)"/></svg>');
    const circle = Buffer.from('<svg width="900" height="900"><circle cx="450" cy="450" r="299" fill="white"/></svg>');
    const round = await sharp(bg).composite([{input:layer},{input:circle,blend:'dest-in'}]).png().toBuffer();
    for (const [dpi, scale] of Object.entries(densities)) {
        const prefix = res+'/mipmap-'+dpi+'/ic_launcher';
        const fg = await sharp(layer).resize(108 * scale).webp({lossless:true}).toBuffer();
        const legacy = await sharp(round).extract({left:150,top:150,width:600,height:600})
            .resize(48 * scale).webp({lossless:true}).toBuffer();
        fs.writeFileSync(prefix+'_foreground.webp',fg);
        fs.writeFileSync(prefix+'_round.webp',legacy);
    }
}

build().catch(error => { console.error(error); process.exitCode = 1; });
