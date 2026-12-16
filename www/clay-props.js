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
    function rose(){
        const c=layer();
        c.lineJoin='round';
        for(const i of [1,3,5,7,0,2,4,6]){
            c.save();
            c.rotate(i*tau/8);
            const len=i%2?57:70;
            const [dark,mid,light]=i%2===0 ? ['#075466','#12a5b1','#82e3de']
                : i%4===1 ? ['#9d311c','#fa6842','#ffb08a'] : ['#ab591b','#f6a536','#ffe098'];
            const edge=new Path2D('M-15 0 L0 -'+len+' L15 0 Z');
            c.strokeStyle=dark;
            c.lineWidth=4;
            c.stroke(edge);
            const ridge=c.createLinearGradient(-15,0,15,0);
            [mid,light,mid,dark].forEach((color,j)=>ridge.addColorStop([0,.48,.54,1][j],color));
            c.fillStyle=ridge;
            c.fill(edge);
            c.restore();
        }
        bevel(c,19,'#fff39b','#ffba33','#b6540a');
        bevel(c,12,'#ffbf83','#ff7645','#bd3717');
        return c.canvas;
    }
    const dial=face(), hand=rose();
    function compass(c,base,x,y,a,b,d,e,angle) {
        c.save();
        c.transform(a/100,b/100,d/100,e/100,x,y);
        c.drawImage(base,-100,-100,200,200);
        c.rotate(angle);
        c.shadowColor='#54240080';
        c.shadowOffsetY=3;
        c.shadowBlur=4;
        c.drawImage(hand,-100,-100,200,200);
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
    let world=dial;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const visible=new Set();
    let timer;
    function refresh() {
        clearTimeout(timer);
        if(document.hidden || !visible.size) return;
        const t=performance.now()*tau/12000;
        const angle=reduced.matches?0:(18*Math.sin(t)+5*Math.sin(2*t))*Math.PI/180;
        for(const item of visible) item.paint(angle);
        if(!reduced.matches) timer=setTimeout(refresh,1000/30);
    }
    const observer=new IntersectionObserver(entries=>{
        for(const {target,isIntersecting} of entries){
            if(isIntersecting && target.isConnected) visible.add(target);
            else visible.delete(target);
        }
        refresh();
    });
    reduced.addEventListener('change',refresh);
    document.addEventListener('visibilitychange',refresh);

    class ClayCompass extends HTMLElement {
        connectedCallback(){
            if(!this.ctx){
                this.ctx=buffer(288);
                const surface=this.ctx.canvas;
                surface.style.cssText='display:block;width:100%;height:100%;object-fit:contain';
                this.attachShadow({mode:'open'}).append(surface);
                this.picture=this.querySelector('img');
                this.picture?.addEventListener('load',()=>this.paint(0));
            }
            this.paint(0);
            observer.observe(this);
        }
        disconnectedCallback(){
            observer.unobserve(this);
            visible.delete(this);
        }
        paint(angle){
            const c=this.ctx, img=this.picture;
            c.clearRect(0,0,288,288);
            if(img){
                if(!img.complete || !img.naturalWidth) return;
                c.drawImage(img,0,0,288,288);
                if(this.dataset.model==='daily'){
                    rim(c,143,140,85);
                    compass(c,dial,143,140,74,0,0,74,angle);
                    // Calendar sits in front of the dial.
                    c.save();
                    c.clip(new Path2D('M180 94 Q180 86 187 85 L189 75 H222 V84 H241 V151 H188 Q180 148 180 141Z'));
                    c.drawImage(img,0,0,288,288);
                    c.restore();
                }else if(img.src.includes('mode-solo-')){
                    rim(c,115,220,37);
                    compass(c,dial,115,220,32,0,0,32,angle);
                }
                return;
            }
            switch(this.dataset.model){
                case 'drzava':
                    compass(c,dial,144,144,139,-18,-25,124,angle);
                    break;
                case 'predmet':
                    compass(c,dial,144,144,116,7,13,135,angle);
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
    const ready=texture.decode().then(()=>{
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