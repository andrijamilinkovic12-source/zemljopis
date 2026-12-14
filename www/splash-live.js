// The artwork is registered in the original PNG coordinates. The lighter sky,
// ground and open centre take up extra space on long phones.
(() => {
    'use strict';
    const screen = document.getElementById('splash-screen');
    const canvas = document.getElementById('splash-landscape');
    if (!screen || !canvas) return;
    const g = canvas.getContext('2d', {alpha:false});
    if (!g) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const tau = 2*Math.PI;
    const clamp = x => Math.min(1,Math.max(0,x));
    const smooth = value => {
        const x=clamp(value);
        return x*x*(3-2*x);
    };
    const cycle = x => .5-.5*Math.cos(tau*x);
    const buffer = (w,h) => {
        const el = document.createElement('canvas');
        el.width=w; el.height=h;
        return el.getContext('2d');
    };
    function load(name) {
        const img = new Image();
        img.decoding = 'async';
        img.src = 'assets/splash-'+name+'.png';
        return img.decode().then(()=>img);
    }

    // Orthographic projection. Cache longitude, latitude and diffuse lighting
    // once per surface sample. The light stays fixed when the globe spins.
    function makeGlobe(map, radius) {
        const w=map.width, h=map.height;
        const m=buffer(w,h);
        m.drawImage(map,0,0);
        const raw=m.getImageData(0,0,w,h).data;
        const relief=new Uint8Array(w*h*3);
        for (let y=0; y<h; y++) for(let x=0; x<w; x++) {
            const p=y*w+x, height=raw[4*p]/255;
            const land=smooth((height-.21)/.47);
            const dx=raw[(p+(x===w-1?1-w:1))*4]-raw[(p+(x?-1:w-1))*4];
            const dy=raw[(y===h-1?p:p+w)*4]-raw[(y?p-w:p)*4];
            const lip=(dy-dx)*.24-17*Math.sin(Math.PI*height);
            relief[p*3]=Math.max(0,14+145*land+lip);
            relief[p*3+1]=160+41*land+lip;
            relief[p*3+2]=Math.min(255,220-153*land+lip);
        }
        const size=radius*2, tile=buffer(size,size);
        const frame=tile.createImageData(size,size), out=frame.data;
        const count=size*size, u=new Float32Array(count), v=new Float32Array(count);
        const light=new Float32Array(count), shine=new Float32Array(count);
        const active=[];
        const tilt=.14, north=.18;
        for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
            const a=(x+.5)/radius-1, b=1-(y+.5)/radius;
            const d=Math.hypot(a,b);
            if(d>1) continue;
            const i=y*size+x, z=Math.sqrt(1-d*d);
            const east=a*Math.cos(tilt)-b*Math.sin(tilt), pole=b*Math.cos(tilt)+a*Math.sin(tilt);
            u[i]=(.5+Math.atan2(east,z*Math.cos(north)-pole*Math.sin(north))/tau)*w;
            v[i]=Math.min(h-1.001,(.5-Math.asin(pole*Math.cos(north)+z*Math.sin(north))/Math.PI)*h);
            const diffuse=Math.max(0,.49*a+.68*b+.54*z);
            light[i]=.46+.57*diffuse+.05*z;
            shine[i]=30*Math.pow(diffuse,6)+14*Math.pow(1-z,3);
            out[4*i+3]=Math.round(255*clamp((1-d)*radius*1.5));
            active.push(i);
        }
        const pixels=Uint32Array.from(active);
        return (x,y,time) => {
            const shift=w*(2-((time/26+.086)%1));
            for(let j=0;j<pixels.length;j++) {
                const i=pixels[j], tx=u[i]+shift, col=Math.floor(tx), f=tx-col;
                const row=Math.floor(v[i]), dy=v[i]-row;
                const left=3*(row*w+col%w), right=3*(row*w+(col+1)%w);
                for(let c=0;c<3;c++) {
                    const top=relief[left+c]*(1-f)+relief[right+c]*f;
                    const bottom=relief[left+c+3*w]*(1-f)+relief[right+c+3*w]*f;
                    out[4*i+c]=light[i]*(top+(bottom-top)*dy)+shine[i];
                }
            }
            tile.putImageData(frame,0,0);
            g.drawImage(tile.canvas,x-radius,y-radius);
        };
    }

    // Static ridgelines, with a receding snowline, rounded lower lip and
    // contact shadow. Each peak has its own aspect, colour and exposure.
    const peaks = [
        [190,233,64,126, 'M-80 125 L-63 84 L-48 54 L-30 24 Q-13 -1 0 0 Q15 0 31 24 L48 54 L63 84 L80 125 L89 148 H-89 L-80 125Z',
            'M-75 89 C-54 100 -53 70 -48 86 C-48 117 -26 101 -19 91 C-9 78 -14 119 10 119 C30 119 24 69 35 84 Q58 109 55 87 L76 99',
            ['#816520','#bb934d','#e3bc80','#edcf97'], 0],
        [201,1035,55,95,'M-75 95 L-51 54 L-31 24 Q-14 0 0 0 Q16 0 32 24 L52 54 L76 95 L90 112 H-90 L-75 95Z',
            'M-64 58 Q-50 70 -40 60 Q-43 87 -19 67 C-10 58 -10 89 9 88 C23 88 25 53 32 62 Q47 81 59 69',
            ['#1d6073','#397f98','#72afc9','#89c3dc'], 19],
        [96,1093,48,76,'M-64 76 L-45 44 L-33 24 Q-13 -3 0 -1 Q15 -1 33 24 L46 44 L66 76 L75 92 H-75 L-64 76Z',
            'M-55 48 Q-42 57 -31 47 C-25 38 -32 86 -8 58 Q-1 49 4 59 C29 81 23 41 29 49 Q46 65 54 49',
            ['#16545e','#398396','#6faec7','#83bed6'], 38],
        [189,140,67,114,'M-86 115 L-61 64 L-34 24 Q-16 -2 0 0 Q17 -2 35 24 L61 64 L87 115 L93 134 H-93 L-86 115Z',
            'M-74 78 C-56 106 -43 55 -34 86 C-19 125 4 99 12 83 C22 59 31 107 49 85 L52 72 L72 89',
            ['#994d15','#c36a21','#e38b41','#f6ab61'], 0],
        [293,256,26,38,'M-37 38 L-23 14 Q-12 0 -2 0 Q9 0 20 14 L36 38 L44 50 H-44 L-37 38Z',
            'M-30 21 Q-19 30 -13 23 Q-7 34 0 25 Q8 38 13 20 L30 27',
            ['#a05d25','#cf8444','#eaa665','#efb877'], 23]
    ].map(([x,y,r,h,outline,line,colors,delay])=>({
        x,y,r,h,outline:new Path2D(outline),line:new Path2D(line+' V-40 H-90 Z'), colors,delay
    }));

    function terrain(r,h,colors) {
        const fade=Math.ceil(.14*h);
        h+=fade;
        const tile=buffer(r*4,h);
        const rock=tile.createLinearGradient(r,0,3*r,0);
        colors.forEach((c,i)=>rock.addColorStop(i/3,c));
        tile.fillStyle=rock;
        tile.fillRect(0,0,4*r,h);
        const material=tile.getImageData(0,0,4*r,h);
        let seed=42;
        for(let i=0;i<4*r*h;i++) {
            seed=Math.imul(1664525,seed)+1013904223|0;
            const grain=seed/536870912;
            for(let ch=0;ch<3;ch++) material.data[4*i+ch]+=grain;
            material.data[4*i+3]=255*smooth((h-i/(4*r))/fade);
        }
        tile.putImageData(material,0,0);
        return tile.canvas;
    }

    function summit(peak,time) {
        const {x,y,r,h,outline,line,colors,delay}=peak;
        const melt=cycle((time+2-delay*.28)/32);
        if (melt===0) return;
        g.save();
        g.translate(x,y);
        g.clip(outline);
        peak.terrain ??= terrain(r,h,colors);
        g.globalAlpha=smooth(melt*14);
        g.drawImage(peak.terrain,-r*2,0);
        g.translate(0,-melt*h*.48);
        g.scale(1-.27*melt,1);
        const ice=g.createLinearGradient(-r,h*.75,r,h*.44);
        ['#a89369','#dfd6bd','#fffdf9','#f9f3e6'].forEach((c,i)=>ice.addColorStop(i/3,c));
        g.fillStyle=ice;
        g.shadowOffsetY=3;
        g.shadowColor='rgba(54,35,14,.53)';
        g.shadowBlur=4;
        g.fill(line);
        g.shadowColor='transparent';
        g.clip(line);
        for(const [width,opacity] of [[20,.03],[15,.04],[11,.05],[7,.065],[4,.08],[2,.09]]) {
            g.lineWidth=width;
            g.strokeStyle='rgba(99,67,27,'+opacity+')';
            g.stroke(line);
        }
        g.restore();
    }
    // The roof translates as one solid piece. Extrude the wall below it
    // with its original window spacing, without scaling windows or foundations.
    const buildings=[
        // x, roof, width, cornice, storey height, storeys, delay, roof profile
        [653,315,39,13,26,2,0],
        [623,357,36,12,26,1,3],
        [719,303,57,55,23,2,6,'M0 56 V50 Q0 42 6 42 H13 V31 Q13 25 18 25 H23 L25 6 Q29 -6 36 5 L38 25 H41 Q46 25 46 33 V42 H50 Q57 42 57 48 V56Z'],
        [793,343,52,46,24,1,9,'M0 50 V43 Q0 38 9 38 Q6 27 15 19 Q17 0 27 0 Q36 0 38 19 Q46 25 44 38 Q52 38 52 44 V50Z'],
        [697,385,34,13,22,1,12],
        [1356,242,72,26,20,1,0,'M0 30 V14 L31 0 L72 10 V30Z'],
        [1449,192,71,67,16,2,5,'M0 68 V55 L17 48 V36 L29 29 L36 0 L43 0 L49 29 L57 35 V47 L71 52 V68Z'],
        [1497,260,78,28,24,1,9,'M0 31 V15 L38 0 L78 10 V31Z'],
        [1285,281,71,24,25,1,13,'M0 26 V12 L29 0 L71 10 V26Z']
    ].map(([x,y,w,cap,step,floors,delay,path])=>{
        const shape=new Path2D(path || ('M0 '+(cap+1)+' V6 Q0 0 6 0 H'+(w-6)+' Q'+w+' 0 '+w+' 6 V'+(cap+1)+'Z'));
        return {x,y,w,cap,step,floors,delay,shape};
    });
    function grow(b,base,t) {
        const {x,y,w,cap,step,floors,delay,shape}=b;
        const rise=step*floors*cycle((t+1-delay*.48)/21);
        if (rise<.03) return;
        g.save();
        g.translate(x,y-rise);
        const blocks=Math.ceil(rise/step);
        for(let i=0;i<blocks;i++) {
            const h=Math.min(step,rise-i*step);
            const to=cap+i*step;
            // Grow a complete window row inside the new section of wall.
            g.drawImage(base,x,y+cap,w,2,0,to,w,h);
            if (h>step*.3) {
                g.globalAlpha=smooth((h/step-.3)/.32);
                g.drawImage(base,x,y+cap,w,step,0,to,w,h);
                g.globalAlpha=1;
            }
        }
        g.clip(shape);
        g.drawImage(base,x,y,w,cap+1,0,0,w,cap+1);
        g.restore();
    }

    // Project every streamline between the two banks of its own bend.
    // Cross-sections are ordered downstream, with gaps for the boat and bridge.
    const courses=[
        [[780,462,791,458],[799,481,816,478],[815,504,843,498],[813,523,833,538],
         [792,537,808,554],[753,555,786,574],[719,573,780,593],[708,597,760,603],
         [722,611,758,612],[749,620,763,622]],
        [[807,610,799,620],[841,618,821,652],[889,631,876,675],[934,652,904,702],[972,670,932,744]],
        [[954,1182,955,1241],[840,1193,861,1250],[766,1215,803,1270],[713,1245,763,1306],
         [676,1292,739,1322],[654,1325,739,1368],[606,1354,696,1399],[510,1381,522,1441],
         [431,1400,454,1470],[370,1438,393,1478],[306,1466,328,1473]],
        [[-5,426,-4,436],[81,427,73,437],[120,442,100,451],[150,462,137,471],[190,479,187,490]],
        [[215,480,220,496],[287,511,248,518],[298,548,252,540],[268,582,225,575],
         [267,617,217,607],[201,657,157,613],[172,680,147,676]],
        [[442,780,474,792],[532,791,497,808],[592,813,550,826],[652,846,661,861],
         [757,850,722,877],[825,861,819,927],[893,848,884,896],[962,812,978,871],[1038,801,1055,832]],
        [[1156,769,1175,802],[1230,764,1239,795],[1300,748,1312,771],[1370,708,1380,739]],
        [[1390,429,1412,434],[1410,455,1451,455],[1383,482,1405,525],[1350,511,1402,535],
         [1404,555,1416,570],[1409,600,1454,592],[1380,624,1410,641]],
        [[1485,464,1493,474],[1523,478,1524,523],[1567,481,1548,568],[1593,478,1558,620]]
    ];
    function stream(points,project,water) {
        const sides=points;
        const values=[];
        for(let j=0;j<sides.length-1;j++) {
            const a=sides[Math.max(0,j-1)], b=sides[j], c=sides[j+1], d=sides[Math.min(sides.length-1,j+2)];
            for(let k=0;k<32;k++) {
                const u=k/32;
                const pos=b.map((n,i)=>n+.5*u*(c[i]-a[i]+u*(2*a[i]-5*n+4*c[i]-d[i]+u*(3*(n-c[i])+d[i]-a[i]))));
                values.push([...project(pos[0],pos[1]),...project(pos[2],pos[3]),...pos]);
            }
        }
        // Vary the spacing and speed, taper both ends of each low ripple.
        const n=values.length;
        return t=>{
            for(let i=0;i<n/15;i++) {
                const p=(t*(48+7*Math.cos(i*7)) + i*51.67)%n;
                const len=9+5*Math.cos(4*i);
                const strength=.5+.5*Math.cos(t*1.43+i*3.83);
                const alpha=.19*strength*smooth(Math.min(p,n-p)/16);
                if(alpha<.007) continue;
                const lane=.48+.31*Math.sin(8.8*i+.43*t);
                const width=1.6+1.9*strength;
                let visible=0;
                g.beginPath();
                for(let k=-12;k<=12;k++) {
                    const q=p+len*(1-Math.abs(k)/6);
                    const index=Math.min(n-2,Math.max(0,Math.floor(q)));
                    const a=values[index], b=values[index+1], f=clamp(q-index);
                    const x=a[0]+(b[0]-a[0])*f, y=a[1]+(b[1]-a[1])*f;
                    const dx=a[2]+(b[2]-a[2])*f-x, dy=a[3]+(b[3]-a[3])*f-y;
                    const offset=lane+width*Math.sin(k*Math.PI/12)/Math.max(8,Math.hypot(dx,dy));
                    if(water(a[4]+(a[6]-a[4])*offset,a[5]+(a[7]-a[5])*offset)) visible++;
                    g.lineTo(x+dx*offset,y+dy*offset);
                }
                const amount=alpha*smooth((visible-19)/6);
                if(!amount) continue;
                g.fillStyle=i%4===0?'rgba(0,156,241,'+amount*1.4+')':'rgba(118,246,255,'+amount*2.1+')';
                g.fill();
            }
        };
    }
    // Attachment x, projected width (signed), cloth edge samples from mast
    // to tip, material, phase. Positions are in the original artwork.
    const pennants = [
        [122, 34, [560,564,567,570,574], [588,591,590,586,579], 'gold', 0],
        [789,-22, [610,610,611,611,612], [627,626,623,619,614], 'rust', 1.8],
        [600, 39, [1190,1187,1191,1195,1198], [1220,1220,1218,1212,1203], 'gold', 3.4],
        [207, 56, [421,421,425,430,435], [459,458,451,445,439], 'green', 0],
        [1264,41, [154,156,159,163,167], [185,182,179,174,170], 'gold', 3.4],
        [1475,32, [431,433,435,438,440], [454,453,450,446,443], 'gold', 1.8]
    ];

    function edgeAt(edge,u) {
        const pos=u*4, i=Math.min(3,Math.floor(pos)), f=pos-i;
        const a=edge[Math.max(0,i-1)], b=edge[i], c=edge[i+1], d=edge[Math.min(4,i+2)];
        return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
    }

    // Reveal the local surface behind each pennant. Use the colours just
    // outside its silhouette and leave the pole and its finial intact.
    function underFlag(base,x,width,top,bottom) {
        const left=Math.min(x,x+width)-4, y=Math.min(...top)-6;
        const w=Math.abs(width)+8, h=Math.max(...bottom)-y+6;
        const tile=buffer(w,h);
        tile.drawImage(base,left,y,w,h,0,0,w,h);
        const img=tile.getImageData(0,0,w,h), data=img.data;
        const original=data.slice();
        for(let col=0;col<w;col++) {
            const u=(col+left+.5-x)/width;
            if(u<.105 || u>1.085) continue;
            const a=Math.floor(edgeAt(top,clamp(u))-y)-3;
            const b=Math.ceil(edgeAt(bottom,clamp(u))-y)+2;
            // Smooth the sampled edge across the grass / sand boundary.
            const sample=(row,c)=>{
                let sum=0;
                for(let d=-3;d<=3;d++) {
                    const neighbor=Math.min(w-1,Math.max(0,col+d));
                    const v=clamp((neighbor+left+.5-x)/width);
                    const r=row===a ? Math.floor(edgeAt(top,v)-y)-3 : Math.ceil(edgeAt(bottom,v)-y)+2;
                    sum+=original[4*(r*w+neighbor)+c]*(4-Math.abs(d));
                }
                return sum/16;
            };
            for(let c=0;c<3;c++) {
                const above=sample(a,c), below=sample(b,c);
                for(let row=a+1;row<b;row++) {
                    const f=smooth((row-a)/(b-a));
                    const k=4*(row*w+col)+c;
                    const weight=clamp(Math.min(row-a,b-row)*.5);
                    data[k]=original[k]*(1-weight)+(above*(1-f)+below*f)*weight;
                }
            }
        }
        tile.putImageData(img,0,0);
        return {left,y,w,h,image:tile.canvas};
    }

    function makeFlag(base, [x,width,top,bottom,material,offset]) {
        const patch=underFlag(base,x,width,top,bottom);
        const colors={
            gold: [241,157,6], green: [59,130,23], rust: [179,83,10]
        }[material];
        const length=Math.abs(width), height=bottom[0]-top[0];
        const cloth=buffer(2*patch.w,2*(patch.h+16));
        const samples=length*2;
        const upper=new Float32Array(samples+1), lower=new Float32Array(samples+1);
        const shade=new Float32Array(samples+1);
        for(let k=0;k<=samples;k++) {
            upper[k]=edgeAt(top,k/samples)-patch.y+8;
            lower[k]=edgeAt(bottom,k/samples)-patch.y+8;
            shade[k]=35*Math.exp(-14*k/samples);
        }
        // As on the city tower, wind travels outwards with a second,
        // smaller wave. Depth changes the projection and the light on each fold.
        const pixels=cloth.createImageData(cloth.canvas.width,cloth.canvas.height);
        const rgba=pixels.data;
        return time=>{
            const phase=tau*time/2.15+offset+.18*Math.sin(time*1.61+offset);
            const breeze=.84+.16*Math.sin(time*1.27+offset);
            rgba.fill(0);
            for(let k=0;k<=samples;k++) {
                const u=k/samples, wave=7.4*u-phase, ripple=13*u-2*phase;
                const depth=u*(Math.sin(wave)+.19*Math.sin(ripple));
                const normal=u*(Math.cos(wave)+.26*Math.cos(ripple));
                const dy=height*breeze*(.19*depth+.085*u*Math.sin(phase-.6));
                const tip=Math.min(2,lower[k]-upper[k]-.6)*smooth((u-.94)/.06);
                const a=2*(upper[k]+dy)+tip, b=2*(lower[k]+dy)-tip;
                const col=width>0?8+k:2*patch.w-9-k;
                const fold=27*normal-shade[k];
                for(let j=Math.floor(a);j<b;j++) {
                    const v=clamp((j+.5-a)/(b-a));
                    const light=fold+55*clamp(1-v*3.4)**3-38*v*v;
                    const p=4*(j*cloth.canvas.width+col);
                    rgba[p]=colors[0]+light;
                    rgba[p+1]=colors[1]+light;
                    rgba[p+2]=colors[2]+light*.64;
                    rgba[p+3]=255*clamp(Math.min(j+1-a,b-j));
                }
            }
            cloth.putImageData(pixels,0,0);
            g.drawImage(patch.image,patch.left,patch.y);
            g.drawImage(cloth.canvas,patch.left,patch.y-8,patch.w,patch.h+16);
        };
    }

    // The unscaled texture tile is taken from the desk in theme-live-v2/predmet.png
    // at (192,1288), 212 × 164. Only the glass, rim and handle touch the bank.
    function deskLens(texture) {
        const tile=buffer(240,196);
        const outline=new Path2D('M64 51 C64 26 95 6 134 6 C173 6 204 26 204 51 L204 68 C204 95 167 115 133 115 Q112 115 96 108 L34 155 C16 165 -4 134 12 121 L68 85 Q64 78 64 69 Z');
        tile.translate(14,10);
        tile.fillStyle='#7a4a14';
        tile.shadowColor='rgba(61,47,12,.49)';
        tile.shadowOffsetY=7;
        tile.shadowOffsetX=-4;
        tile.shadowBlur=9;
        tile.fill(outline);
        tile.shadowBlur=3;
        tile.shadowOffsetY=3;
        tile.fill(outline);
        tile.shadowColor='transparent';
        tile.clip(outline);
        tile.drawImage(texture,0,0);
        return tile.canvas;
    }

    // Atlas rectangle, centre in the original scene, seconds to cross the sky.
    // Use a complete cloud for the one that was cut off by the left edge.
    const sky = [
        [54,48,182,128,145,108,56], [617,171,107,78,36,237,45],
        [617,171,107,78,671,199,45], [815,99,110,70,870,121,56],
        [827,275,102,61,878,300,45]
    ];
    const wideSky = [
        [12,19,220,141,122,85,63], [52,162,81,62,92,183,49],
        [941,34,173,110,1028,89,63], [1321,23,251,153,1446,99,63]
    ];

    function drawSky(wide, clouds, project, time, sunX, sunY) {
        // Wrap each cloud only while fully outside the scene. Keep enough
        // clearance above the peaks and towers for its whole flight.
        const margin=wide?130:96, span=canvas.width+2*margin;
        (wide?wideSky:sky).forEach(([x,y,w,h,cx,cy,period],i)=>{
            const start=project(cx,0)[0];
            const center=canvas.width+margin-((canvas.width+margin-start+span*(time/period))%span);
            const near=(pos,radius)=>smooth(1-Math.abs(center-project(pos,0)[0])/radius);
            let altitude=cy;
            if(wide) {
                if(i===1) altitude-=136*near(330,480)+70*near(1470,205);
                else altitude-=12*near(385,320)+8*near(195,200);
            } else {
                if(i===1 || i===4) altitude-=(cy-159)*near(192,260);
                if(i===4) altitude-=117*near(736,252);
                if(i===2) altitude-=34*near(190,210);
            }
            const height=project(0,altitude)[1]+4*Math.sin(time*tau/(10+2*i)+i);
            // Let sunlight filter through a cloud as it passes the disc.
            const distance=Math.hypot((center-sunX)/(w*.5+80),(height-sunY)/(h*.5+64));
            g.globalAlpha=1-.43*smooth(1-distance);
            g.drawImage(clouds,x,y,w,h,center-w/2,height-h/2,w,h);
        });
        g.globalAlpha=1;
    }

    function compose(wide,art) {
        const [base,clouds,sun,warm,relief,lensTexture]=art;
        const aspect=screen.clientWidth/screen.clientHeight;
        const w=base.width, h=base.height;
        // Allocate integer edge-to-edge bands. Protect the spherical globe
        // and its base; spread surplus height across the distant scenery.
        const extra=wide ? Math.max(-180,Math.round(h*aspect)-w)
                         : Math.max(-155,Math.min(660,Math.round(w/aspect)-h));
        canvas.width=w+(wide?extra:0);
        canvas.height=h+(wide?0:extra);
        const bands=wide ? (extra>0
                ? [[0,0],[630,0],[770,.1],[866,.93],[970,1],[w,1]]
                : [[0,0],[630,0],[970,1],[w,1]])
                         : [[0,0],[210,.29],[475,.38],[650,.52],[840,.52],[1028,.71],[1228,.8],[h,1]];
        const mapped=bands.map(([pos,amount])=>pos+Math.round(amount*extra));
        const map = value=>{
            let j=1;
            while (j<bands.length-1 && value>bands[j][0]) j++;
            const f=(value-bands[j-1][0])/(bands[j][0]-bands[j-1][0]);
            return mapped[j-1]+(mapped[j]-mapped[j-1])*f;
        };
        const project=(x,y)=>wide?[map(x),y]:[x,map(y)];
        // Use the cyan riverbed as the depth mask for foreground leaves and banks.
        const lookup=buffer(w>>1,h>>1);
        lookup.drawImage(base,0,0,w/2,h/2);
        const rgb=lookup.getImageData(0,0,w>>1,h>>1).data;
        const water=(x,y)=>{
            const i=4*((y>>1)*(w>>1)+(x>>1));
            return x>=0 && x<w-2 && rgb[i+2]>rgb[i]+74 && rgb[i+1]>rgb[i]+54;
        };
        const rivers=(wide?courses.slice(3):courses.slice(0,3)).map(c=>stream(c,project,water));
        const globe=relief && makeGlobe(relief,wide?105:60);
        const flags=(wide?pennants.slice(3):pennants.slice(0,3)).map(spec=>({
            x:spec[0], y:spec[2][0], draw:makeFlag(base,spec)
        }));
        const lens=lensTexture && deskLens(lensTexture);
        function local(x,y,draw) {
            const [a,b]=project(x,y);
            g.save();
            g.translate(a,b);
            g.scale(1,wide?1:(map(y+1)-b));
            g.translate(-x,-y);
            draw();
            g.restore();
        }
        return function render(time,still) {
            for(let j=1;j<bands.length;j++) {
                const p=bands[j-1][0], delta=bands[j][0]-p;
                const start=mapped[j-1], size=mapped[j]-start;
                if(wide) g.drawImage(base,p,0,delta,h,start,0,size,h);
                else g.drawImage(base,0,p,w,delta,0,start,w,size);
            }
            const daylight=cycle((time+6)/42);
            const [sx,sy]=wide?project(1173,87):project(800,214);
            const halo=g.createRadialGradient(sx,sy,25,sx,sy,133);
            halo.addColorStop(0,'rgba(255,202,79,'+(.12+.33*daylight)+')');
            halo.addColorStop(1,'rgba(255,210,102,0)');
            g.fillStyle=halo;
            g.fillRect(sx-133,sy-133,266,266);
            g.drawImage(sun,718,143,164,142,sx-82,sy-71,164,142);
            g.globalAlpha=daylight;
            g.drawImage(warm,718,143,164,142,sx-82,sy-71,164,142);
            g.globalAlpha=1;
            drawSky(wide,clouds,project,still?0:time,sx,sy);
            if(lens) {
                const [cx,cy]=project(827,1347);
                g.drawImage(lens,cx-108,cy-88,216,176);
            }
            if(still) return;
            local(190,280,()=>{
                summit(peaks[wide?3:0],time);
                if(wide) summit(peaks[4],time);
            });
            if(!wide) local(201,1100,()=>{
                summit(peaks[1],time);
                summit(peaks[2],time);
            });
            local(wide?1300:730,340,()=>{
                for(let i=wide?5:0;i<(wide?9:5);i++) grow(buildings[i],base,time);
            });
            for(const river of rivers) river(time);
            for(const flag of flags) local(flag.x,flag.y,()=>flag.draw(time));
            if (globe) globe(...(wide?project(418,208):project(100,725)),time);
        };
    }

    let frame=0, last=0, seconds=0, render, loading, orientation, size, suspended=false;
    function tick(now) {
        if (!last || now-last>=1000/30-1) {
            if(last) seconds+=Math.min(100,now-last)/1000;
            last=now;
            render(seconds,false);
        }
        frame=requestAnimationFrame(tick);
    }
    function sync() {
        cancelAnimationFrame(frame);
        frame=last=0;
        if(!screen.classList.contains('active') || document.hidden || suspended || !screen.clientWidth) {
            if(!screen.classList.contains('active')) {
                render=loading=size=null;
                canvas.hidden=true;
                canvas.width=canvas.height=1;
            }
            return;
        }
        const wide=screen.clientWidth>screen.clientHeight;
        if (!loading || orientation!==wide) {
            orientation=wide;
            render=null;
            canvas.hidden=true;
            loading=Promise.all([
                load(wide?'soft-matte-bg-landscape-reka-master-clean-v6':'soft-matte-bg-reka-master-clean-v7'),
                load('clouds-layer-'+(wide?'landscape-':'')+'clean-v4'),
                load('sun-layer-master-clean-v6'), load('sun-layer-orange-v7'),
                load('globe-relief').catch(()=>null),
                wide?null:load('predmet-detail').catch(()=>null)
            ]);
        }
        const request=loading;
        const next=screen.clientWidth+'x'+screen.clientHeight;
        request.then(art=>{
            if(loading!==request || suspended || document.hidden || !screen.classList.contains('active')) return;
            cancelAnimationFrame(frame);
            if(!render || size!==next) {
                render=compose(wide,art);
                size=next;
            }
            render(seconds,reduced.matches);
            canvas.hidden=false;
            if(!reduced.matches) frame=requestAnimationFrame(tick);
        }).catch(error=>{
            if(loading===request) {
                console.warn('Početni ekran koristi statičnu pozadinu.',error);
                canvas.hidden=true;
                loading=null;
            }
        });
    }
    new ResizeObserver(sync).observe(screen);
    new MutationObserver(sync).observe(screen,{attributes:true,attributeFilter:['class']});
    document.addEventListener('visibilitychange',sync);
    reduced.addEventListener('change',sync);
    window.addEventListener('pagehide',()=>{suspended=true;sync();});
    window.addEventListener('pageshow',()=>{suspended=false;sync();});
    sync();
})();
