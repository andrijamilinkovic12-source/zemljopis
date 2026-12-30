// A single relief rose in dial coordinates. Project both layers together so
// rotation happens in the plane of the object, before any foreshortening.
(() => {
    'use strict';
    const tau = Math.PI*2;
    const buffer = (w,h=w) => {
        const el=document.createElement('canvas');
        el.width=w; el.height=h;
        return el.getContext('2d');
    };
    function disc(c,r,fill,x=0,y=0) {
        c.beginPath();
        c.arc(x,y,r,0,tau);
        c.fillStyle=fill;
        c.fill();
    }
    function shade(c,...colors) {
        const g=c.createLinearGradient(-45,-90,45,90);
        colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
        return g;
    }
    function bevel(c,r,...colors) {
        const g=c.createRadialGradient(-r*.28,-r*.38,0,0,0,r);
        colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
        disc(c,r,g);
    }
    function layer() {
        const c=buffer(400);
        c.translate(200,200);
        c.scale(2,2);
        return c;
    }
    function face(map) {
        const c=layer();
        disc(c,100,shade(c,'#ffed9b','#fab631','#b85a0a'));
        disc(c,97,shade(c,'#974309','#e89d36','#ffe591'));
        bevel(c,94,'#fff5df','#ffedcd','#ffe5bc','#f7d39e','#d49352');
        if(map) c.drawImage(map,-95,-95,190,190);
        c.textAlign='center';
        c.textBaseline='middle';
        c.font='900 19px Arial, sans-serif';
        c.fillStyle=map?'#fff7d6':'#83420f';
        c.shadowColor=map?'#0c3457':'#fff4c9';
        c.shadowBlur=map?5:1;
        c.shadowOffsetY=2;
        for(let i=0;i<32;i++){
            const a=i*tau/32;
            if(i%8===0) {
                c.fillText('NESW'[i/8],Math.sin(a)*81,1-Math.cos(a)*81);
            } else {
                c.save();
                c.rotate(a);
                c.beginPath();
                c.roundRect(-1.6,-89,3.2,i%4===0?12:5,1.6);
                c.fill();
                c.restore();
            }
        }
        return c.canvas;
    }
    const dial=face();
    // Unmodified 99 x 102 tile from theme-live-v2/predmet.png at (165,442).
    // The animation atlas omits the stationary hub, so use the source tile
    // for both layers. Trace the silhouette in 6x inspection coordinates.
    const shelf=new Image();
    const hand=layer(), cap=layer();
    function loadRose(){
        const outline=new Path2D(
            'M270 51 Q276 42 281 51 L342 220 L424 164 Q437 157 432 172 L385 275 '+
            'Q514 310 512 323 Q515 331 503 334 L389 362 L451 454 Q458 471 440 464 '+
            'L362 424 L343 540 Q340 554 322 546 L278 408 L187 467 Q177 472 181 456 '+
            'L222 355 L97 314 Q84 305 97 297 L208 267 L156 177 Q151 159 170 166 '+
            'L256 216 Z');
        // Map each pair of adjacent painted tips into the dial plane before
        // projecting it. Opposite tips have equal radii even on a tilted face.
        const tips=[[276,48],[432,164],[512,323],[451,464],
                    [332,550],[180,467],[91,305],[156,166]];
        const arms=tips.map(([x,y])=>[x-321,y-301]);
        const diagonal=58/Math.SQRT2;
        for(let i=0;i<8;i++){
            const [x,y]=arms[i], [u,v]=arms[(i+1)%8];
            const m=new DOMMatrix([x,y,u,v,321,301]).inverse();
            hand.save();
            hand.rotate((Math.floor(i/2)-1)*tau/4);
            if(i%2) hand.transform(diagonal,diagonal,0,66,0,0);
            else hand.transform(66,0,diagonal,diagonal,0,0);
            // Slight overlap closes the antialiased seam along each axis.
            hand.beginPath();
            hand.rect(-.01,-.01,1.1,1.1);
            hand.clip();
            hand.transform(m.a,m.b,m.c,m.d,m.e,m.f);
            hand.clip(outline);
            hand.drawImage(shelf,0,0,594,612);
            hand.restore();
        }

        // Isolate the coral button from the gold collar. The source has
        // already been photographed from the side, with an off-axis button.
        cap.beginPath();
        cap.arc(0,0,12,0,tau);
        cap.clip();
        cap.drawImage(shelf,294/6,253/6,80/6,80/6,-12,-12,24,24);
        refresh();
    }

    // The base stays at the pivot. Raise the collar along the projected
    // normal of the case, independently of the rotating hands.
    function spindle(c,liftX,liftY){
        const side=c.createLinearGradient(-20,-16,18,18);
        side.addColorStop(0,'#ffbf39');
        side.addColorStop(.55,'#d88a1b');
        side.addColorStop(1,'#924514');
        if(liftX || liftY){
            for(let i=0;i<6;i++) disc(c,21.8,side,liftX*i/6,liftY*i/6);
        }
        c.translate(liftX,liftY);
        bevel(c,21.8,'#ffe48a','#ffbf35','#f2a225','#bd641b');
        c.translate(liftX*.33,liftY*.33);
        c.shadowColor='#75330799';
        c.shadowOffsetY=1.5;
        c.shadowBlur=2;
        c.drawImage(cap.canvas,-100,-100,200,200);
    }
    function compass(c,base,x,y,a,b,d,e,angle,liftX=0,liftY=0) {
        c.save();
        c.transform(a/100,b/100,d/100,e/100,x,y);
        c.drawImage(base,-100,-100,200,200);
        c.save();
        c.rotate(angle);
        c.shadowColor='#53280c70';
        c.shadowOffsetY=3;
        c.shadowBlur=5;
        c.drawImage(hand.canvas,-100,-100,200,200);
        c.restore();
        spindle(c,liftX,liftY);
        c.restore();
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


    // UI badges have their own bezel. The shelf and beach keep the original
    // case, top loop and contact shadows painted into the PNG.
    function rim(c,x,y,r) {
        c.save();
        c.translate(x,y);
        c.scale(r/100,r/100);
        disc(c,100,shade(c,'#ffd36b','#ed9619','#9b4208'),0,4);
        disc(c,100,shade(c,'#ffefa3','#ffc334','#ed8e14'));
        disc(c,89,shade(c,'#ac4e08','#ed9d22','#ffe791'));
        c.restore();
    }
    // Stariji WebView bez izvornog posmatraca vidljivosti.
    const IntersectionObserver = window.IntersectionObserver || class {
        constructor(fn) {
            this.items = new Set();
            let pending = false;
            this.update = () => {
                if (pending || !this.items.size) return;
                pending = true;
                requestAnimationFrame(() => {
                    pending = false;
                    fn([...this.items].map(target => {
                        const r = target.getBoundingClientRect();
                        const isIntersecting = r.width > 0 && r.height > 0 && r.bottom > 0 &&
                            r.right > 0 && r.top < innerHeight && r.left < innerWidth;
                        return {target,isIntersecting};
                    }));
                });
            };
            window.addEventListener('resize',this.update);
            document.addEventListener('scroll',this.update,true);
            new MutationObserver(this.update).observe(document.body,
                {subtree:true,attributes:true,attributeFilter:['class','hidden']});
        }
        observe(el) { this.items.add(el); this.update(); }
        unobserve(el) { this.items.delete(el); }
    };
    let world=dial;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const visible=new Set();
    let frame, due;
    const step=1000/30;
    function tick(now) {
        if(document.hidden || window.Animacije?.neaktivna || !visible.size) return;
        const interval=window.RitamUredjaja?.korak(now) ?? step;
        if(now+0.5<due) {
            frame=requestAnimationFrame(tick);
            return;
        }
        due=(now-due>=interval?now:due)+interval;
        draw();
    }
    function refresh() {
        cancelAnimationFrame(frame);
        due=performance.now()+step;
        draw();
    }
    function draw() {
        if(document.hidden || window.Animacije?.neaktivna || !visible.size) return;
        const t=performance.now()*tau/12000;
        const angle=reduced.matches?0:(18*Math.sin(t)+5*Math.sin(2*t))*Math.PI/180;
        let nacrtano=false;
        for(const item of visible) {
            // Kompasi na samim vratima ostaju vidljivi preko prekrivene scene.
            if(window.Animacije?.pauza && !item.closest('.door-overlay.active')) continue;
            item.paint(angle);
            nacrtano=true;
        }
        if(nacrtano && !reduced.matches) frame=requestAnimationFrame(tick);
    }
    const observer=new IntersectionObserver(entries=>{
        for(const {target,isIntersecting} of entries){
            if(isIntersecting && target.isConnected) visible.add(target);
            else visible.delete(target);
        }
        refresh();
    });
    reduced.addEventListener('change',refresh);
    window.addEventListener('zemljopis-animacije',refresh);
    document.addEventListener('visibilitychange',refresh);

    class ClayCompass extends HTMLElement {
        connectedCallback(){
            if(!this.ctx){
                this.ctx=buffer(288);
                const surface=this.ctx.canvas;
                surface.style.cssText='display:block;width:100%;height:100%;object-fit:contain';
                this.attachShadow({mode:'open'}).append(surface);
            }
            this.paint(0);
            observer.observe(this);
        }
        disconnectedCallback(){
            observer.unobserve(this);
            visible.delete(this);
        }
        paint(angle){
            const c=this.ctx;
            c.clearRect(0,0,288,288);
            switch(this.dataset.model){
                case 'drzava':
                    compass(c,dial,144,144,139,-18,-25,124,angle,-4,-6);
                    break;
                case 'predmet':
                    compass(c,dial,144,144,116,7,13,135,angle,3,-1);
                    break;
                case 'world':
                    rim(c,144,142,139);
                    compass(c,world,144,142,122,0,0,122,angle);
                    break;
                default:
                    c.save();
                    c.translate(144,33);
                    c.lineWidth=16;
                    c.strokeStyle=shade(c,'#ffef93','#ffbc1d','#ac520c');
                    c.beginPath(); c.arc(0,0,23,0,tau); c.stroke();
                    c.restore();
                    rim(c,144,166,114);
                    compass(c,dial,144,166,99,0,0,99,angle);
            }
        }
    }
    shelf.onload=loadRose;
    shelf.src='assets/predmet-clay/compass-source.png';
    customElements.define('clay-compass',ClayCompass);

    // Reuse the same cutout for search, quiz rounds and the desk thumbnail.
    let lensIcon,deskIcon;
    function applyLens(img){
        if(!(img instanceof HTMLImageElement) || !img.naturalWidth) return;
        const src=img.getAttribute('src');
        if(src==='assets/splash-predmet-detail.png'){
            if(!lensIcon) {
                const icon=buffer(224);
                icon.drawImage(lens,-8,14);
                lensIcon=icon.canvas.toDataURL();
            }
            img.src=lensIcon;
        } else if(src==='assets/riznica-tema-predmet-clay-3d.png'){
            if(!deskIcon){
                const tile=buffer(288);
                tile.drawImage(img,0,0,288,288);
                // This handle points to the right on the book.
                tile.translate(247,140);
                tile.scale(-1,1);
                tile.drawImage(lens,0,0,122,102);
                deskIcon=tile.canvas.toDataURL();
            }
            img.src=deskIcon;
        }
    }
    const texture=new Image();
    let lens;
    texture.src='assets/splash-predmet-detail.png';
    const ready=(window.RitamUredjaja?.dekodiraj(texture) ?? texture.decode()).then(()=>{
        lens=deskLens(texture);
        document.addEventListener('load',event=>applyLens(event.target),true);
        for(const img of document.images) if(img.complete) applyLens(img);
        return lens;
    }).catch(()=>null);
    window.ClayProps={
        lens:ready,
        setMap(map){
            world=face(map);
            refresh();
        }
    };
})();
