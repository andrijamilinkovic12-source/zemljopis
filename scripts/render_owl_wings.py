"""Articulate the owl's two textured wing surfaces and their overlapping primaries."""
import numpy as np
from PIL import Image, ImageFilter


BOX = (1,126,359,274)
LAST = 64
COLS = 8
AA = 2
Y = np.array([175,178,182,186,191,198,202,207,215,221,230,238,247,255,261,265])
LEFT = [128,119,113,108,104,99,100,96,92,95,90,88,85,86,86,91]
RIGHT = [128,139,147,151,154,156,155,154,152,149,144,137,128,117,103,91]
# The visible strip of the far wing follows the belly at rest.
FAR_Y = [196,201,206,214,223,231,240,249,257,263,268]
FAR_OUT = [232,235,237,240,242,242,239,234,227,220,209]
CHEST = [244,240,235,234,232,231,227,223,217,210,205]


def lookup(image,x,y):
    x=np.clip(x,0,image.shape[1]-1.001)
    y=np.clip(y,0,image.shape[0]-1.001)
    i,j=x.astype(int),y.astype(int)
    a,b=(x-i)[...,None],(y-j)[...,None]
    return (1-b)*((1-a)*image[j,i]+a*image[j,i+1])+b*((1-a)*image[j+1,i]+a*image[j+1,i+1])


def wing_surface(side, s, q, opening):
    # s runs from shoulder to tip; q crosses the feather fan, outer to inner.
    # Both shoulders follow the same clock, with a smoothly delayed wrist.
    sy=175+90*s
    outer,inner=np.interp(sy,Y,LEFT),np.interp(sy,Y,RIGHT)
    sx=outer+(inner-outer)*q
    near=side<0
    hy=186 if near else 205
    hx=136 if near else 233
    cy=sy if near else 196+72*s
    cx=sx if near else np.interp(cy,FAR_Y,FAR_OUT)-(sx-outer)*.70
    u=(cx-hx)*side
    v=cy-hy
    # The near and far surfaces have different rest angles to the camera.
    # Lifting the shoulder and untwisting the wrist reveals the far wing's width.
    camber=np.sin(np.pi*q)*np.sin(np.pi*s)
    twist_max=.23 if near else 1.06
    # Much of the far wing's span points into depth in the three-quarter
    # resting view. Its span and chord become visible as that shoulder turns.
    z=7*camber
    if not near:
        z+=(.93*(136-sx)-u*np.cos(twist_max))/np.sin(twist_max)
    twist=opening*twist_max
    u=u*np.cos(twist)+z*np.sin(twist)
    wrist=np.clip((s-.24)/.76,0,1)
    wrist=wrist*wrist*(3-2*wrist)
    angle=opening*(.87+.33*wrist) + .10*opening*wrist*(.5-q)
    # Extend the elbow and fan the distal feathers as the wrist comes forward.
    v+=opening*s*(13 if near else 22)
    u+=opening*s*(7 if near else 15)
    x=hx+side*(u*np.cos(angle)+v*np.sin(angle))
    y=hy+v*np.cos(angle)-u*np.sin(angle)-3*opening*camber
    # Both wrists lift clear of the perch before the primaries extend.
    y-=12*np.sin(np.pi*opening)*s
    depth=4+7*camber+opening*(5-6*s)+.05*u
    return np.stack((x,y,depth),axis=-1),sx,sy,cx,cy


def draw_mesh(buffer,depth,vertices,colors):
    # Rasterize opaque triangles with per-pixel depth and interpolated color.
    # Geometry, including overlap between feathers, controls visibility.
    for j in range(vertices.shape[0]-1):
        for i in range(vertices.shape[1]-1):
            quad=vertices[j:j+2,i:i+2].reshape(4,3)
            palette=colors[j:j+2,i:i+2].reshape(4,3)
            for indices in ([0,2,1],[1,2,3]):
                a,b,c=quad[indices]
                x0=max(0,int(np.floor(min(a[0],b[0],c[0]))))
                y0=max(0,int(np.floor(min(a[1],b[1],c[1]))))
                x1=min(buffer.shape[1],int(np.ceil(max(a[0],b[0],c[0])))+1)
                y1=min(buffer.shape[0],int(np.ceil(max(a[1],b[1],c[1])))+1)
                if x0>=x1 or y0>=y1:
                    continue
                ab,ac=b-a,c-a
                det=ab[0]*ac[1]-ab[1]*ac[0]
                if abs(det)<1e-7:
                    continue
                yy,xx=np.ogrid[y0:y1,x0:x1]
                dx,dy=xx+.5-a[0],yy+.5-a[1]
                u=(dx*ac[1]-dy*ac[0])/det
                v=(ab[0]*dy-ab[1]*dx)/det
                z=a[2]+u*ab[2]+v*ac[2]
                local=depth[y0:y1,x0:x1]
                hit=(u>=-1e-6)&(v>=-1e-6)&(u+v<=1.000001)&(z>local)
                local[hit]=z[hit]
                ca,cb,cc=palette[indices]
                buffer[y0:y1,x0:x1][hit]=ca+u[hit,None]*(cb-ca)+v[hit,None]*(cc-ca)


def render_owl_wings(original,out):
    photo=np.asarray(original.convert('RGB'),dtype=float)
    l,t,r,b=BOX
    w,h=r-l,b-t
    base=photo[t:b,l:r]
    yy,xx=np.mgrid[t:b,l:r]
    outer=np.interp(yy,Y,LEFT)
    inner=np.interp(yy,Y,RIGHT)
    near=(yy>=174)&(yy<=266)&(xx>=outer-4)&(xx<=inner+7)
    # The folded wing was photographed against cyan sky. Pad the UV island
    # with its own feather colors before filtering, including at the narrow tip.
    tx,ty=80,173
    wing_texture=photo[ty:268,tx:159].copy()
    vy,vx=np.mgrid[ty:268,tx:159]
    red,green,blue=wing_texture.transpose(2,0,1)
    feather_pixels=((vy>=Y[0])&(vy<=Y[-1])&(vx>=np.interp(vy,Y,LEFT))
                    &(vx<=np.interp(vy,Y,RIGHT))&(red-green>19)&(red-blue>32))
    interior=np.asarray(Image.fromarray(feather_pixels.astype('uint8')).filter(ImageFilter.MinFilter(3)))
    good=np.argwhere(interior!=0)
    missing=np.argwhere(interior==0)
    for chunk in np.array_split(missing,32):
        dist=np.sum((chunk[:,None,:]-good[None,:,:])**2,axis=2)
        nearest=good[np.argmin(dist,axis=1)]
        wing_texture[tuple(chunk.T)]=wing_texture[tuple(nearest.T)]
    body_edge=np.interp(yy,[175,190,210,230,249,265],[128,116,108,105,111,128])
    front=np.clip(xx-body_edge+.5,0,1)[...,None]
    sky=lookup(photo,78+.04*(xx-90),yy)
    seam=inner+5
    belly=lookup(photo,seam+.54*np.maximum(0,seam-xx),yy)
    belly*= (1-.15*np.exp(-np.maximum(0,xx-body_edge)/12))[...,None]
    feather=np.clip((inner+7-xx)/5,0,1)*near
    cleaned=sky*(1-front)+belly*front
    clean=base+(cleaned-base)*feather[...,None]
    chest=np.interp(yy,FAR_Y,CHEST)
    # Include every warm silhouette texel, even the fine brown feather tips.
    # A purely polygonal cut here leaves a stationary outline in the sky.
    far=(yy>=198)&(yy<=268)&(xx>chest)&(xx<246)&(base[...,0]>base[...,2]-14)
    clean=np.where(far[...,None],lookup(photo,250+.08*(xx-233),np.minimum(yy,262)),clean)
    # The far shoulder passes underneath the head and chest, while the wing
    # material itself stays opaque. No animation-dependent opacity is used.
    head_edge=np.interp(yy,[126,145,159,175,186,196],[246,251,253,252,250,244])
    occlusion=xx<np.where(yy<196,head_edge,chest)
    background=np.repeat(np.repeat(clean,AA,axis=0),AA,axis=1)
    blocked=np.repeat(np.repeat(occlusion,AA,axis=0),AA,axis=1)
    def project(p):
        return (p-[l,t,0])*[AA,AA,1]

    def render(opening):
        buf=background.copy()
        for side in (1,-1):
            depth=np.full(buf.shape[:2],-np.inf)
            if side==1:
                depth[blocked]=np.inf
            # Five separate rounded flight feathers slide out from beneath the
            # coverts. The tips separate, while their roots stay under the wrist.
            row,col=np.meshgrid(np.linspace(0,1,12),np.linspace(-1,1,7),indexing='ij')
            for feather in range(5):
                q=.13+.16*feather
                s=.35+.63*row
                p,_,_,_,_=wing_surface(side,s,np.full_like(s,q),opening)
                # Follow the shaft axis, not the jagged outer contour at the
                # tip. Each primary stays a single overlapping rounded vane.
                root_point=wing_surface(side,.47,q,opening)[0]
                wrist_point=wing_surface(side,.88,q,opening)[0]
                tangent=wrist_point[:2]-root_point[:2]
                tangent/=np.maximum(1e-6,np.linalg.norm(tangent,axis=-1,keepdims=True))
                perp=np.stack((-tangent[...,1],tangent[...,0]),axis=-1)
                spread=(feather-2)*3.3*opening*row**1.55
                radius=np.sin(np.pi*row)**.56*(2.5+3.2*opening)
                p[...,:2]+=perp*(side*spread+col*radius)[...,None]
                p[...,:2]+=tangent*((15-1.4*feather)*opening*row**2)[...,None]
                p[...,2]=-4+.4*feather+1.1*(1-col**2)
                pigment=np.array([135+5*feather,84+4*feather,56+2*feather])
                light=.86+.17*(1-col**2)+.055*np.cos(np.pi*row)-.035*col
                draw_mesh(buf,depth,project(p),light[...,None]*pigment)
            # High-resolution inverse texture lookup through a coarse curved
            # mesh: its interpolated UVs preserve every original feather marking.
            s,q=np.meshgrid(np.linspace(0,1,22),np.linspace(0,1,9),indexing='ij')
            p,sx,sy,cx,cy=wing_surface(side,s,q,opening)
            uv=np.zeros_like(buf)
            old=depth.copy()
            draw_mesh(uv,depth,project(p),np.stack((s,q,np.ones_like(q)),axis=-1))
            hit=depth>old
            sv,qv=uv[hit,0],uv[hit,1]
            _,sx,sy,cx,cy=wing_surface(side,sv,qv,opening)
            # Clamp fringe texels inward so the blue sky cannot tint a brown edge.
            limits=np.interp(sy,Y,LEFT),np.interp(sy,Y,RIGHT)
            sx=np.clip(sx,limits[0]+2,np.maximum(limits[0]+2,limits[1]-2))
            if side<0:
                source=lookup(wing_texture,sx-tx,sy-ty)
            else:
                source=lookup(photo,sx,sy)
                visible=np.clip(cx-np.interp(cy,FAR_Y,CHEST),0,1)
                edge=np.minimum(cx,np.interp(cy,FAR_Y,FAR_OUT)-1.5)
                far_skin=lookup(photo,edge,cy)
                source=source*(1-visible[:,None])+far_skin*visible[:,None]
            shade=1+opening*(.044*np.sin(np.pi*qv)-.037*sv)
            buf[hit]=source*shade[:,None]
        return np.asarray(Image.fromarray(np.uint8(np.clip(buf,0,255))).resize((w,h),Image.Resampling.BOX))

    # Register to the source at rest; correct subpixel edge sampling at the
    # first poses without ever making the moving feathers translucent.
    reference=render(0).astype(float)
    frames=[base.astype('uint8')]
    for i in range(1,LAST+1):
        opened=i/LAST
        frame=render(opened).astype(float)
        residual=(base-reference)*np.exp(-i/1.3) if i<9 else 0
        frames.append(np.uint8(np.rint(np.clip(frame+residual,0,255))))
    mask=np.any(np.asarray(frames)!=frames[0],axis=(0,3))
    mask[(yy>=268)&(xx>=126)&(xx<=246)]=False
    atlas=Image.new('RGBA',(COLS*w,(LAST//COLS+1)*h))
    for i,frame in enumerate(frames):
        tile=np.dstack((frame,mask.astype('uint8')*255))
        tile[~mask]=0
        atlas.paste(Image.fromarray(tile),(i%COLS*w,i//COLS*h))
    atlas.save(out/'owl-wings.png',optimize=True)
    return ['owl-wings',l,t,w,h,0,LAST,COLS]
