// Izvoz van aplikacije. Pokreni scripts/render-putnici.cjs uz Playwright i Sharp.
// Jedan ciklus od 16 poza, zatim četiri poze od mirovanja do polaska.
import * as T from '../www/vendor/three.module.js';

// Kontrolne tačke su u koordinatama izvornog portreta 432 × 432.
// Lice: sredina, teme, brada, nos X/Y, širina lica od sredine.
// Kontura prati donji rub kose, ušiju i brade, sleva nadesno.
// Odelo: leva ivica, sredina i desna ivica, vrh ramena, porub.
// Zatim boje šake, rukava, manžetne, pantalona i obuće.
const likovi = {
 atlas: [[213,37,263,214,204,87], [100,224,153,224,176,245,201,261,218,264,240,258,262,235,279,206,311,211], [112,198,309,305,410], 'df9857 124596 0d3068 273e61 854222'],
 mila: [[214,10,269,206,212,89], [78,284,154,289,178,274,184,260,203,269,224,268,246,257,249,277,349,282], [130,202,301,310,411], 'ffd1b5 39b2c3 fff4da 183858 203f5c'],
 vuk: [[218,24,229,224,172,76], [118,151,141,161,153,183,174,189,194,217,211,228,232,230,254,222,277,186,295,164,317,150], [101,227,350,279,406], 'ffe0bd a0cbe0 fff4e6 42567a 28466b'],
 luna: [[216,30,228,219,178,78], [65,366,96,366,117,379,136,366,145,336,151,298,164,268,203,226,221,229,242,224,259,231,286,252,306,268,327,294,339,294,347,284,372,261], [136,219,305,277,388], 'faba80 233d85 182d68 192747 302441'],
 tara: [[212,35,232,204,176,81], [87,255,136,255,175,234,187,225,203,232,219,232,246,218,255,241,283,244,319,227,344,200], [109,188,282,276,400], 'e59b60 813151 48203e 2a3049 773c24'],
 leo: [[216,20,268,222,197,91], [96,230,147,222,160,219,181,250,207,266,230,269,250,261,272,240,289,216,335,214], [123,227,330,310,409], 'c56732 ed4c39 172d50 233556 263854'],
 niko: [[210,31,260,214,212,82], [88,222,148,228,160,226,174,243,207,260,223,260,254,244,273,220,307,222,330,203], [111,203,301,300,394], 'e49850 202936 1ac9e0 1d2b3c 17243a'],
 zara: [[211,17,244,213,184,84], [78,220,161,217,178,229,204,243,220,244,242,237,271,215,295,214,334,188], [107,199,310,294,415], 'ad5b2c eca02b 98342d 2b3951 70351b'],
 orion: [[212,24,264,211,199,86], [94,226,154,223,173,246,200,262,220,265,241,256,269,233,282,209,327,205], [111,201,310,298,417], 'e47e33 fb791c 31333c 374258 232935'],
 sava: [[217,26,236,227,180,76], [111,213,161,209,175,206,195,226,217,236,237,234,260,223,282,194,317,198], [135,227,320,287,410], 'ffca96 243667 f6dbaf 192746 462823'],
 iris: [[217,34,238,212,188,77], [50,377,83,380,116,298,141,250,176,243,203,236,220,238,249,233,287,247,316,282,349,375,393,385], [109,211,331,288,401], 'ffd1a9 603685 321e4f 2b234b 382451'],
 nova: [[228,42,251,226,200,83], [90,232,147,226,173,237,193,242,213,250,232,251,254,245,280,236,317,231,356,218], [124,225,322,286,424], 'e0ccd1 59576d c79ddc 41445e 2d3656'],
 ada: [[219,15,224,229,172,86], [102,226,115,300,121,341,132,366,150,372,159,351,167,305,180,260,186,223,200,217,220,224,246,216,259,205,278,254,284,316,290,370,310,369,323,351,318,266,299,218,337,206], [140,224,299,264,373], 'd88643 b67fb3 93508d 514060 633530'],
 hana: [[230,24,261,236,207,87], [88,212,113,216,126,224,134,235,141,261,171,283,190,267,213,254,236,261,249,261,275,251,369,248], [157,241,334,312,428], 'eb9850 124bc6 28c2d2 152f56 1c365c'],
 mina: [[215,20,261,231,205,91], [31,307,102,317,151,310,177,298,180,266,201,252,219,261,241,260,266,245,296,265,307,298,388,298], [127,225,323,314,428], 'ffbd92 192548 101933 202949 352330'],
 ema: [[213,34,266,230,216,85], [66,313,112,311,143,272,170,248,190,248,211,262,231,266,253,256,284,224,312,231,322,207], [129,227,306,297,428], 'eb9c59 e96431 ae411c 3f3a48 854124'],
 sofija: [[214,13,230,208,181,80], [90,221,135,236,152,216,166,205,191,227,214,230,246,216,254,233,320,234], [140,216,308,281,401], 'c87741 8c182c 681328 392738 442433'],
 nina: [[216,14,252,222,193,82], [90,222,156,229,182,234,209,250,232,252,253,245,290,221,336,220], [140,229,307,280,422], 'b96732 e99b17 c4780e 24375d 512c21'],
 luka: [[221,17,258,220,198,84], [95,230,160,225,174,231,192,249,211,258,235,254,262,234,275,218,319,217,339,213], [123,215,326,302,418], 'd98441 174893 133372 233855 764024'],
 viktor: [[216,20,271,227,196,84], [94,208,125,200,138,218,163,224,190,257,218,270,238,269,265,249,290,208,331,207], [125,227,336,310,427], 'ffb077 c74a1b fff0cd 202b43 502c24'],
 filip: [[204,12,246,209,184,85], [93,203,150,203,170,221,194,242,216,247,235,240,257,220,276,193,309,189], [103,208,325,281,425], '9c4d2a 7a39a2 52276c 292642 29233d'],
 marko: [[212,18,265,219,203,88], [92,220,148,224,169,238,193,258,215,266,242,261,263,239,283,218,338,219], [95,217,342,305,422], 'eea75f 126172 0d4452 293c4a 884323'],
 stefan: [[216,12,241,227,175,82], [104,206,164,201,182,217,203,235,221,241,241,236,264,217,287,184,323,183], [119,231,342,292,422], 'f6aa68 e99715 bd6d10 1b2f4e 67301c'],
 andrej: [[216,18,248,219,187,84], [93,198,165,214,188,235,211,248,234,245,253,232,277,202,331,199], [129,222,341,283,425], 'd78140 fddba1 ae2825 1f2b42 442524']
};
const pi = Math.PI, {sin, cos} = Math;

const kugla = new T.SphereGeometry(1, 24, 18);
const materijali = new Map();
function grupa(roditelj, x=0,y=0,z=0) {
    const g = new T.Group();
    g.position.set(x,y,z);
    roditelj.add(g);
    return g;
}
function deo(g, boja, x,y,z, a,b,c, geo=kugla) {
    if (!materijali.has(boja)) {
        materijali.set(boja, new T.MeshStandardMaterial({color:boja,roughness:0.78}));
    }
    const m = new T.Mesh(geo, materijali.get(boja));
    m.position.set(x,y,z);
    m.scale.set(a,b,c);
    g.add(m);
    return m;
}
function obruc(g,boja,x,y,z,r,d) {
    return deo(g,boja,x,y,z,1,1,1,new T.TorusGeometry(r,d,8,32));
}
function luk(g, boja, r, ...tacke) {
    const kriva = new T.CatmullRomCurve3(tacke.map(t => new T.Vector3(...t)));
    return deo(g,boja,0,0,0,1,1,1,new T.TubeGeometry(kriva,12,r,8));
}


function obrtnoTelo(g,boja,profil,r=1) {
    const kontura=profil.map(([x,y])=>new T.Vector2(x*r,y));
    return deo(g,boja,0,0,0,1,1,1,new T.LatheGeometry(kontura,32));
}

function detaljiRukava(id,rame,lakat,s,r) {
    const znak=grupa(rame,s*.078,-.123,.119);
    znak.rotation.y=s*.55;
    if(id==='orion'){
        deo(rame,'#363844',0,.078,.014,.153,.067,.148);
        if(s===1) deo(znak,'#32313a',0,0,0,.094,.117,.034);
    }
    if(id==='niko'){
        luk(rame,'#29c9e7',.018,[s*.024,.11,.092],[s*.064,.012,.134],[s*.074,-.13,.136],[s*.02,-.193,.142],[s*.016,-.311,.138]);
        deo(lakat,'#34cced',0,-.226,0,r,.028,r);
    }
    if(id==='nova'||id==='marko'){
        if(id==='marko') obruc(znak,'#c39347',0,0,.02,.097,.014);
        for(let i=0;i<5;i++){
            const a=i*2*pi/5;
            const deoZvezde=deo(znak,id==='nova'?'#8acbee':'#e2bc78',.034*sin(a),.034*cos(a),.023,.027,.055,.019);
            deoZvezde.rotation.z=-a;
        }
    }
    if(id==='ema') deo(znak,'#b68c4b',0,0,.016,.04,.04,.019);
    if(id==='leo') deo(rame,'#1b324b',0,.092,0,.125,.058,.098);
    if(id==='vuk') deo(znak,'#fff7dc',0,.173,-.084,.108,.149,.112);
}

// Mali predmeti iz originalnih portreta vezani su za šaku, s mirnijim zamahom.
function rekvizit(id,lakat,s,mapa) {
    const levo=['ada','hana','sofija','nina','luka','viktor','marko','stefan','andrej'];
    const desno=['ema','filip'];
    if(!(s<0?levo:desno).includes(id)) return false;
    const g=grupa(lakat,s*.015,-.392,.052);
    g.rotation.set(1.12,-.31,-s*.142);
    const zlato='#ffb832', papir='#ffedc7', koza='#68371e';
    if(id==='andrej'){
        obrtnoTelo(g,zlato,[[0,-.11],[.045,-.11],[.04,.095],[.112,.146],[.15,.246],[.15,.326],[.166,.33],[.166,.36],[0,.363]]);
        obrtnoTelo(g,koza,[[0,-.163],[.134,-.163],[.125,-.098],[.09,-.067],[0,-.065]]);
        for(const a of [-1,1]) luk(g,zlato,.018,[.13*a,.305,0],[.218*a,.328,0],[.219*a,.239,0],[.089*a,.147,0]);
    } else if(id==='hana'||id==='marko'||id==='ema'){
        const kompas=id==='ema';
        deo(g,zlato,0,.089,0,.027,.139,.031);
        const r=kompas?.141:.189;
        const z=kompas?.19:.255;
        deo(g,kompas?'#ad6d22':'#2e89ae',0,z,0,r,r,kompas?.046:r);
        // Lice globusa ili kompasa je na zakrivljenoj prednjoj površini.
        const [cx,cy,poluprecnik]=kompas?[323,284,25]:id==='hana'?[96,258,39]:[211,346,40];
        povrsina(g,mapa,42,16,(u,v)=>{
            const a=2*pi*u,d=v*.926;
            const x=d*cos(a),y=d*sin(a);
            return [x*r,z+y*r,(kompas?.046:r)*Math.sqrt(1-d*d)+.006,cx+x*poluprecnik,cy-y*poluprecnik];
        });
        obruc(g,zlato,0,z,0,r+.014,.014);
        if(kompas) obruc(g,zlato,0,z+r+.035,0,.032,.012);
    } else if(id==='viktor'){
        obrtnoTelo(g,'#6acbd9',[[0,.05],[.12,.05],[.126,.09],[.052,.239],[.047,.333],[.061,.339],[.061,.36],[0,.36]]);
        obrtnoTelo(g,'#22b8d6',[[0,.07],[.129,.07],[.132,.097],[.096,.175],[0,.175]]);
        deo(g,'#dafbfe',-.05,.165,.097,.017,.06,.015);
    } else if(id==='luka'){
        g.rotation.z=.39;
        obrtnoTelo(g,papir,[[0,-.207],[.089,-.207],[.089,.455],[0,.455]]);
        for(const y of [-.105,.315]) deo(g,'#bd8031',0,y,0,.094,.027,.094);
    } else {
        const kartice=['nina','filip'].includes(id);
        const n=kartice?3:1;
        for(let i=0;i<n;i++) {
            const stranica=grupa(g,0,0,-.063+i*.018);
            stranica.rotation.z=(i-(n-1)/2)*.354;
            const w=kartice?.108:.159,h=kartice?.143:.2;
            deo(stranica,'#d89244',0,.126,-.027,1,1,1,new T.BoxGeometry(w*2+.019,h*2+.018,.048));
            deo(stranica,papir,0,.126,0,1,1,1,new T.BoxGeometry(w*2,h*2,.023));
            if(i===n-1){
                if(id==='nina') for(const a of [-1,1]) deo(stranica,'#548237',a*.033,.181,.016,.029,.067,.012).rotation.z=-a*.693;
                else if(id==='filip') {
                    luk(stranica,'#2252af',.018,[-.044,.203,.023],[0,.233,.023],[.044,.207,.023],[0,.15,.023]);
                    deo(stranica,'#2252af',0,.104,.024,.02,.02,.014);
                } else if(id==='ada'){
                    for(let k=-2;k<=2;k++) obruc(stranica,koza,k*.056,.318,.004,.031,.009).rotation.y=1.35;
                    for(let k=0;k<3;k++) deo(stranica,'#b6a189',0,.243-k*.046,.019,.11,.005,.008);
                    deo(stranica,'#f5af27',.114,.159,.053,.019,.233,.021).rotation.z=-.43;
                } else if(id==='stefan'){
                    povrsina(stranica,mapa,24,20,(u,v)=>[.218*(u-.5),.169-.214*(v-.5),.021,143+54*u,360+59*v]);
                } else {
                    deo(stranica,'#b87d38',-.111,.124,.021,.009,.201,.012);
                    deo(stranica,'#ffb44a',.072,.258,.024,.022,.07,.012);
                }
            }
        }
    }
    return true;
}

// Reljefna mreža sa UV koordinatama iz portreta. Boje portreta već sadrže
// studijsko osvetljenje, pa ga na licu i tkanini ne primenjujemo dvaput.
function povrsina(g, mapa, nx, ny, tacka) {
    const pozicije=[], uv=[], indeksi=[];
    for (let j=0; j<=ny; j++) for (let i=0; i<=nx; i++) {
        const [x,y,z,u,v] = tacka(i/nx,j/ny);
        pozicije.push(x,y,z);
        uv.push(u/432,1-v/432);
        const k=j*(nx+1)+i;
        if (i && j) indeksi.push(k-nx-2,k-1,k, k-nx-2,k,k-nx-1);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pozicije,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(indeksi);
    const materijal=new T.MeshBasicMaterial({map:mapa,side:T.DoubleSide,alphaTest:.45});
    g.add(new T.Mesh(geo,materijal));
}

function ivica(profil,x) {
    for (let i=2;i<profil.length;i+=2) {
        if(x<=profil[i]) return profil[i-1]+(profil[i+1]-profil[i-1])*(x-profil[i-2])/(profil[i]-profil[i-2]);
    }
    return profil.at(-1);
}

function glavaIzPortreta(g,id,mapa,lice,profil) {
    const [cx,teme,brada,nx,ny,r]=lice;
    const skala=Math.min(1.54/(brada-teme),.61/r);
    const centarY=(teme+brada)*.5;
    const visina=(brada-teme)*.5;
    const levo=profil[0], desno=profil.at(-2);
    // Zaobljena lobanja, vilica, zaseban volumen nosa i lukovi jagodica.
    // Duga kosa ostaje iza ramena. Sredina rotacije je u vratu.
    povrsina(g,mapa,136,100,(u,v)=>{
        const x=levo+(desno-levo)*u;
        const y=teme-6+(ivica(profil,x)-teme+6)*v;
        const a=(x-cx)/r, b=(y-centarY)/visina;
        const luk=Math.pow(Math.max(0,1-.55*a*a-.79*b*b),.74);
        const oblik=(x0,y0,w,h)=>Math.exp(-(((x-x0)/w)**2+((y-y0)/h)**2));
        const nos=.077*oblik(nx,ny,19,17)+.035*oblik(nx,ny-18,13,31);
        const obrazi=.035*(oblik(nx-38,ny,26,23)+oblik(nx+38,ny,26,23));
        const z=.121+.44*luk+nos+obrazi-.08*Math.min(1,Math.max(0,b-1));
        const duzina=Math.max(0,y-brada);
        const pramen=['iris','luna','ada'].includes(id);
        const suzenje=pramen?1-.19*Math.min(1,duzina/100):1;
        const rep=id==='hana'&&x<cx-65?Math.max(0,Math.min(1,(y-150)/106)):0;
        const odmak=pramen && (id!=='luna'||x>cx)?-.24*Math.min(1,duzina/67):0;
        return [(x-cx+Math.max(0,160-x)*.57*rep)*skala*suzenje,(-Math.max(0,duzina)*(pramen?.71:1)+Math.max(0,brada-y))*skala,z+odmak,x,y];
    });
}

// UV vrednosti za deo odeće koji na portretu zaklanjaju ruke i rekviziti.
function tkanina(id,x,y) {
    // Preslikavamo nezaklonjenu stranu revera samo na simetričnim krojevima.
    switch(id) {
        case 'marko': y=Math.min(y,302+Math.abs(x-212)*.18); break;
        case 'stefan': x=240+Math.abs(x-240)*.8; y=Math.min(y,322+.45*(x-240)); break;
        case 'ada': x=224+Math.abs(x-224)*.88; y=Math.min(y,335); break;
        case 'nina': x=226+Math.abs(x-226); break;
        case 'luka': x=Math.max(x,140+(y-264)*.32); break;
        case 'filip': x=209-Math.abs(x-209); break;
        case 'sofija': x=217+Math.abs(x-217); y=Math.min(y,331); break;
        case 'ema': x=Math.min(x,289); break;
    }
    return [x,y];
}
function odeca(g,id,mapa,lice,odelo,boja) {
    const [levo,cx,desno,rame,dno]=odelo;
    const brada=lice[2], punije=['vuk','zara','nova','niko'].includes(id);
    const polusirina=punije?.49:.458;
    // Nastavak tkanine oko leđa i ispod revera.
    deo(g,boja,0,.478,-.04,polusirina,.463,.306);
    deo(g,boja,0,.219,0,polusirina*.97,.18,.26);
    povrsina(g,mapa,88,52,(u,v)=>{
        const ugao=(u-.5)*pi;
        const s=sin(ugao);
        const x=cx+(s*.58+(u*2-1)*.42)*(s<0?cx-levo:desno-cx);
        const vrh=brada+(rame-brada)*Math.abs(s)**2.4;
        const y=vrh+(dno-vrh)*v;
        const h=.963-.221*s*s;
        const visina=h*(1-v)+(.004+.05*s*s)*v;
        const r=polusirina*(.99+.025*sin(v*pi)-.044*v);
        const dubina=.317+.033*sin(v*pi)-.064*v;
        const [tx,ty]=tkanina(id,x,y);
        return [s*r,visina,dubina*cos(ugao)+.041,tx,ty];
    });
}
function model(id,mapa) {
    const [lice,profil,kroj,paleta]=likovi[id];
    const [ten,jakna,detalj,pantalone,cipele]=paleta.split(' ').map(c=>'#'+c);
    const koren=new T.Group(), kuk=grupa(koren), trup=grupa(kuk);
    const glava=grupa(trup,0,.881,.124);
    glavaIzPortreta(glava,id,mapa,lice,profil);
    odeca(trup,id,mapa,lice,kroj,id==='andrej'?'#981923':jakna);
    deo(trup,ten,0,.923,.201,.136,.117,.141);
    deo(kuk,pantalone,0,-.015,0,.362,.201,.252);
    if(id==='marko') {
        // Kartu sveta iz ruku zamenjuje zaseban globus. Nastavak kaputa
        // ispod kragne i kaiševi zauzimaju prostor koji globus zaklanja.
        povrsina(trup,mapa,64,14,(u,v)=>{
            const a=(u-.5)*pi,s=sin(a);
            const h=.49+.18*Math.abs(s);
            return [.453*s,h*(1-v)+.008,.346*cos(a)+.055,91+9*u,341+33*v];
        });
        luk(trup,'#c99352',.014,[0,.504,.404],[0,.272,.408],[0,.016,.406]);
        for(const s of [-1,1]){
            luk(trup,'#96592d',.045,[s*.332,.803,.205],[s*.301,.59,.313],[s*.325,.024,.304]);
            deo(trup,'#eaac4b',s*.31,.39,.345,.054,.045,.023);
        }
    }
    if(id==='tara'){
        deo(trup,'#252340',0,.447,-.288,.41,.38,.21);
        deo(trup,'#403958',0,.742,-.329,.48,.137,.151);
    }
    const extremiteti=[1,-1].map(s=>{
        const rame=grupa(trup,s*.436,.624,0);
        const lakat=grupa(rame,0,-.327,0);
        const r=id==='vuk'?.177:.143;
        const manzetna=['atlas','leo','niko','orion','luna','tara','zara','sava','stefan','mina','nova','luka'].includes(id)?jakna:detalj;
        obrtnoTelo(rame,jakna,[[0,-.431],[.68,-.39],[.92,-.323],[1.05,-.134],[1.02,.022],[.8,.1],[.45,.138],[0,.151]],r);
        obrtnoTelo(lakat,jakna,[[0,-.275],[.84,-.25],[.99,-.16],[.963,-.02],[.81,.055],[.45,.099],[0,.108]],r);
        obrtnoTelo(lakat,manzetna,[[0,-.313],[.84,-.3],[.94,-.279],[.96,-.202],[.92,-.178],[0,-.17]],r);
        detaljiRukava(id,rame,lakat,s,r);
        if(id==='andrej'||id==='viktor'){
            deo(lakat,id==='andrej'?jakna:'#edb87e',0,-.24,0,r*.91,.023,r*.95);
        }
        const nosi=rekvizit(id,lakat,s,mapa);
        const gant=id==='vuk'?'#fff0dc':ten;
        deo(lakat,gant,0,-.353,.014,.101,.131,.111);
        deo(lakat,gant,-s*.07,-.329,.088,.056,.079,.055);
        const butina=grupa(kuk,s*.174,0,0);
        const koleno=grupa(butina,0,-.458,0);
        const stopalo=grupa(koleno,0,-.458,0);
        obrtnoTelo(butina,pantalone,[[0,-.57],[.093,-.54],[.14,-.49],[.153,-.403],[.185,-.163],[.19,-.02],[.15,.074],[0,.112]]);
        obrtnoTelo(koleno,pantalone,[[0,-.401],[.131,-.4],[.149,-.37],[.154,-.27],[.147,-.081],[.138,.013],[.10,.075],[0,.112]]);
        deo(koleno,pantalone,0,-.363,0,.154,.059,.154);
        deo(stopalo,cipele,0,-.024,.077,.15,.141,.239);
        deo(stopalo,'#172338',0,-.117,.074,.153,.057,.24);
        deo(stopalo,'#ffdfae',0,-.087,.085,.156,.05,.241);
        deo(stopalo,cipele,0,.064,0,.139,.121,.144);
        for (const z of [.135,.191]) deo(stopalo,detalj,0,.093-(z-.135)*.56,z,.09,.019,.028);
        return {s,nosi,rame,lakat,butina,koleno,stopalo};
    });
    // Dve noge rešavaju se inverznom kinematikom. Oslonac traje pola ciklusa.
    function poza(kadar) {
        const hod=kadar<16, t=hod?kadar/16:0;
        const okret=hod?1:(kadar-16)/3;
        // Poslednje dve poze okreta postepeno preuzimaju oslonac prvog koraka.
        const zamah=hod?1:Math.max(0,(kadar-17)/3);
        const talas=zamah*cos(2*pi*t);
        const visina=1.039-zamah*(.017+.026*cos(t*4*pi));
        koren.rotation.y=okret*1.04;
        kuk.position.set(.029*sin(2*pi*t),visina,0);
        trup.rotation.y=-.502*okret+.072*talas;
        trup.rotation.x=.03*zamah;
        // Vrat kompenzuje rotaciju ramena i ublažava klimanje pri osloncu.
        glava.rotation.set(-.015*zamah*cos(4*pi*t),-.258*okret-.063*talas,.015*talas);
        for (const {s,nosi,rame,lakat,butina,koleno,stopalo} of extremiteti) {
            const u=(t+(s<0?.5:0))%1;
            const v=Math.max(0,(u-.5)*2);
            const z=hod?(u<.5?.372*(1-4*u):-.372*cos(pi*v)):s*(.052+.32*zamah);
            const y=.175+.235*sin(pi*v)**2;
            const dy=visina-y;
            const ugao=Math.acos(Math.min(1,Math.hypot(z,dy)/.916));
            butina.rotation.x=-Math.atan2(z,dy)-ugao;
            koleno.rotation.x=2*ugao;
            stopalo.rotation.x=-butina.rotation.x-koleno.rotation.x+.52*sin(2*pi*v)*sin(pi*v);
            rame.rotation.z=s*(.148+.068*Math.abs(talas));
            rame.rotation.x=nosi?-.11+s*.18*talas:.19+s*.59*talas;
            lakat.rotation.x=nosi?-1.02-.11*s*talas:-.47+.21*s*talas;
        }
    }
    return {koren,poza};
}

export function napraviStudio() {
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    const sc=new T.Scene(), camera=new T.OrthographicCamera(-1.35,1.35,3.61,-.17,.1,30);
    camera.position.set(0,0,9);
    sc.add(new T.HemisphereLight(0xfff6f2,0xc3c8ea,1.58));
    for (const [x,y,z,snaga,boja] of [[-3,6,4,2.15,0xffe9ce],[4,2,4,.95,0xf4faff],[-2,3,-4,2.07,0xffe5b5]]) {
        const l=new T.DirectionalLight(boja,snaga);
        l.position.set(x,y,z);
        sc.add(l);
    }
    return async (id,kadrovi,skala=2)=>{
        const mapa=await new T.TextureLoader().loadAsync('/www/assets/avatars/'+id+'-clay-soft-matte-3d.png');
        mapa.colorSpace=T.SRGBColorSpace;
        const {koren,poza}=model(id,mapa);
        sc.add(koren);
        const w=120*skala,h=168*skala;
        renderer.setSize(w,h);
        const list=document.createElement('canvas');
        list.width=Math.min(5,kadrovi.length)*w;
        list.height=Math.ceil(kadrovi.length/5)*h;
        const ctx=list.getContext('2d');
        kadrovi.forEach((kadar,i)=>{
            poza(kadar);
            renderer.render(sc,camera);
            ctx.drawImage(renderer.domElement,i%5*w,Math.floor(i/5)*h);
        });
        sc.remove(koren);
        koren.traverse(m=>{
            if(m.geometry && m.geometry!==kugla) m.geometry.dispose();
            if(m.material?.map===mapa) m.material.dispose();
        });
        mapa.dispose();
        return list.toDataURL('image/png').split(',')[1];
    };
}
export const putnici=Object.keys(likovi);
