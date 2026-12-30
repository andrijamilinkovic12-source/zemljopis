"""Prepare the original study's globe material, window clouds and lamplight."""
import base64
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'www/assets/predmet-clay'
SOURCE = Image.open(ROOT/'www/assets/theme-live-v2/predmet.png').convert('RGB')
W,H = 768,384
BOX = (772,919,1018,1162)
CX,CY,RX,RY = 894.8,1040.2,121.8,120.


def smooth(x):
    x=np.clip(x,0,1)
    return x*x*(3-2*x)


def sample(a,x,y):
    x=np.clip(x,0,a.shape[1]-1.001)
    y=np.clip(y,0,a.shape[0]-1.001)
    i,j=x.astype(int),y.astype(int)
    u,v=(x-i)[...,None],(y-j)[...,None]
    return ((1-v)*((1-u)*a[j,i]+u*a[j,i+1])+v*((1-u)*a[j+1,i]+u*a[j+1,i+1]))


def basis(tilt,lat):
    t,p=np.radians([tilt,lat])
    east=np.array([np.cos(t),np.sin(t),0])
    north=np.array([np.sin(t)*np.cos(p),-np.cos(t)*np.cos(p),np.sin(p)])
    return east,north,np.cross(north,east)


def atlas_mask():
    result=Image.new('L',(W*2,H*2))
    draw=ImageDraw.Draw(result)
    features=json.loads((ROOT/'background-concepts/izvori-51/assets/world-boundaries-source.geojson').read_text(encoding='utf8'))['features']
    for feature in features:
        geom=feature['geometry']
        polygons=geom['coordinates'] if geom['type']=='MultiPolygon' else [geom['coordinates']]
        for polygon in polygons:
            for j,ring in enumerate(polygon):
                points=np.array(ring)[:,:2]
                # Unwrap rings crossing the map edge before projecting to pixels.
                lon=np.degrees(np.unwrap(np.radians(points[:,0])))
                for offset in (-360,0,360):
                    xs=(lon+180+offset)*2*W/360
                    if xs.max()<0 or xs.min()>=2*W: continue
                    ys=(90-points[:,1])*2*H/180
                    draw.polygon(list(zip(xs,ys)), fill=0 if j else 255)
    return np.asarray(result.resize((W,H),Image.Resampling.LANCZOS),dtype=float)/255


def world_coords(n,tilt,lat,lon):
    east,north,front=basis(tilt,lat)
    u=((np.arctan2(n@east,n@front)/(2*np.pi)+lon/360+.5)*W)%W
    v=(.5-np.arcsin(np.clip(n@north,-1,1))/np.pi)*H
    return u,v


def as_png(a):
    stream=io.BytesIO()
    Image.fromarray(np.uint8(np.rint(np.clip(a,0,255)))).save(stream,format='PNG',optimize=True)
    return 'data:image/png;base64,'+base64.b64encode(stream.getvalue()).decode('ascii')


def match_coastlines(mask,front,valid):
    # Register the reverse-side geography to the hand-sculpted coastlines at
    # the horizon. Nearby landmarks carry the adjustment past the limb.
    yy,xx=np.mgrid[:H,:W]
    nodes=[]
    for cy in range(16,H-16,18):
        for cx in range(16,W-16,18):
            region=np.s_[cy-12:cy+13:2,cx-12:cx+13:2]
            known=valid[region]>.75
            target=front[region][known]
            if len(target)<85 or np.std(target)<.26: continue
            best=np.inf
            shift=(0,0)
            for dy in range(-32,33,4):
                for dx in range(-52,53,4):
                    ys=np.clip(yy[region][known]+dy,0,H-1)
                    xs=(xx[region][known]+dx)%W
                    err=np.mean((mask[ys,xs]-target)**2)+.000018*(dx*dx+dy*dy)
                    if err<best: best,shift=err,(dx,dy)
            nodes.append((cx,cy,*shift))
    dx,dy,total=np.zeros_like(xx,dtype=float),np.zeros_like(xx,dtype=float),np.full(xx.shape,.08)
    for cx,cy,sx,sy in nodes:
        dist=np.minimum(np.abs(xx-cx),W-np.abs(xx-cx))
        influence=np.exp(-(dist**2+(yy-cy)**2)/(2*22**2))
        total+=influence; dx+=sx*influence; dy+=sy*influence
    return sample(np.tile(mask,(1,3))[...,None],xx+W+dx/total,yy+dy/total)[:,:,0]


def globe():
    l,t,r,b=BOX
    photo=np.asarray(SOURCE.crop(BOX),dtype=float)
    y,x=np.mgrid[t:b,l:r]
    nx,ny=(x-CX)/RX,(y-CY)/RY
    radius=np.hypot(nx,ny)
    nz=np.sqrt(np.maximum(0,1-radius**2))
    n=np.stack((nx,ny,nz),axis=-1)
    red,green,blue=photo.transpose((2,0,1))
    # Keep the brass meridian, polar spindle, and the fine rim in the photo.
    edge=smooth((1-radius)*155)
    near_metal=(radius>.972)|((y<941)&(x>924))
    sphere=edge*np.where(near_metal,smooth((green-red+25)/15),1.)
    land=smooth((green-blue-7)/47)
    sea_base=np.array([54,145,182])
    land_base=np.array([162,183,60])
    features=np.stack((np.ones_like(nx),nx,ny,nz,nx*ny,nx*nz,ny*nz,nx*nx,ny*ny,
                       np.exp(-((nx+.46)**2+(ny+.56)**2)/.13)),axis=-1)
    def illumination(select,base):
        use=select&(sphere>.99)&(radius<.985)
        f,p=features[use],photo[use]
        coef=np.linalg.lstsq(f,p,rcond=None)[0]
        for _ in range(2):
            err=np.linalg.norm(f@coef-p,axis=1)
            keep=err<np.percentile(err,79)
            coef=np.linalg.lstsq(f[keep],p[keep],rcond=None)[0]
        return np.clip(features@coef-base,-114,114)
    ocean_light=illumination((blue>green+3)&(green>red+22),sea_base)
    land_light=illumination((green>blue+63)&(red>blue+42),land_base)
    albedo=photo-(1-land[...,None])*ocean_light-land[...,None]*land_light
    geography=atlas_mask()
    # Fit the world map orientation to the hand-made front of the globe.
    # The spindle direction used for the rotation is independent of this fit.
    use=(radius[::4,::4]<.92)
    ns=n[::4,::4][use]
    labels=land[::4,::4][use]>.5
    best=0
    best_pose=(0,14,-12)
    for step,spread in [(8,32),(3,9),(1,3)]:
        center=best_pose
        for tilt in np.arange(-spread,spread+1,step)+center[0]:
            for lat in np.arange(-spread,spread+1,step)+center[1]:
                for lon in np.arange(-spread,spread+1,step)+center[2]:
                    u,v=world_coords(ns,tilt,lat,lon)
                    mapped=geography[np.clip(v.astype(int),0,H-1),u.astype(int)%W]>.5
                    score=np.mean(labels==mapped)
                    if score>best: best,best_pose=score,(tilt,lat,lon)
    yy,xx=np.mgrid[:H,:W]
    lon=(xx+.5-W/2)*2*np.pi/W
    lat=(.5-(yy+.5)/H)*np.pi
    east,north,front=basis(22,17)
    normals=(np.cos(lat)[...,None]*(np.sin(lon)[...,None]*east+np.cos(lon)[...,None]*front)
             +np.sin(lat)[...,None]*north)
    u,v=world_coords(normals,*best_pose)
    mask=sample(np.tile(geography,(1,3))[...,None],u+W,v)[:,:,0]
    px,py=CX-l+normals[:,:,0]*RX,CY-t+normals[:,:,1]*RY
    face=sample(albedo,px,py)
    fx=sample(land[...,None],px,py)[:,:,0]
    weight=smooth((normals[:,:,2]-.14)/.16)*sample(sphere[...,None],px,py)[:,:,0]
    mask=match_coastlines(mask,fx,weight)
    # A narrow raised edge gives the reverse hemisphere the clay relief
    # and matte green/blue pigments of the photographed face.
    soft=np.asarray(Image.fromarray(np.uint8(mask*255)).filter(ImageFilter.GaussianBlur(1.35)),dtype=float)/255
    dy,dx=np.gradient(soft)
    relief=np.clip((dy+.65*dx)*93,-27,20)-(1-mask)*soft*35
    grain=1.2*np.sin(1.73*xx+.79*yy)*np.sin(.43*xx-1.17*yy)
    back=sea_base+mask[...,None]*(land_base-sea_base)+(relief+grain)[...,None]
    mixture=mask+(fx-mask)*weight
    material=mixture+4*weight*(1-weight)*(smooth((mixture-.3)/.4)-mixture)
    face_detail=face-(sea_base+fx[...,None]*(land_base-sea_base))
    # Do not average blue sea and green clay into a translucent continent.
    tex=(sea_base+material[...,None]*(land_base-sea_base)
         +weight[...,None]*face_detail+(1-weight[...,None])*(back-(sea_base+mask[...,None]*(land_base-sea_base))))
    # A data-URL PNG is origin-clean even when the local file preview is
    # opened directly. Only selecting this theme loads these lookup images.
    data={'texture':as_png(tex),'material':as_png(255*material),
          'shade':as_png(np.concatenate((ocean_light+128,land_light+128))),
          'coverage':as_png(sphere*255),
          'home':as_png(photo)}
    (OUT/'globe-png.js').write_text('window.PredmetGlobePNG='+json.dumps(data,separators=(',',':'))+';\n',encoding='utf8')
    print('Globe map alignment',best_pose,round(best,3))


def windows():
    box=(794,0,1045,144)
    patch=np.asarray(SOURCE.crop(box),dtype=float)
    y,x=np.mgrid[0:144,794:1045]
    levels=[0,4,8,13,20,30,40,50,60,70,80,95,110,120,130,144]
    left=np.interp(y,levels,[908,894,884,873,861,849,839,830,823,817,812,806,802,801,799,798])
    right=np.interp(y,levels,[951,964,974,983,994,1005,1013,1020,1026,1030,1033,1036,1039,1039,1040,1041])
    arch=smooth((x-left-1)/3)*smooth((right-x-1)/3)
    # Clouds in the two side panes are partially occluded by the arch. Pin
    # displacements at its silhouette and at the snow-capped skyline.
    weights=[]
    for l,t,r,b,drift in [(845,33,956,101,14),(946,10,1042,82,8),(797,91,868,141,8)]:
        weights.append(drift*arch*smooth((x-l)/9)*smooth((r-x)/9)
                       *smooth((y-t)/6)*smooth((b-y)/10))
    motion=np.maximum.reduce(weights)
    ridge=np.interp(x,[800,846,862,883,901,918,932,947,956,964,987,1008,1021,1041],
                     [143,145,146,116,128,114,101,92,83,89,125,107,115,131])
    motion*=smooth((ridge-y-2)/7)
    h,w=y.shape
    atlas=Image.new('RGBA',(6*w,3*h))
    for i in range(17):
        phase=(i-8)/8
        tex=sample(patch,x-794-motion*phase,y+.08*motion*phase)
        tile=np.dstack((np.uint8(np.rint(tex)),np.uint8(motion>.001)*255))
        tile[motion<=.001]=0
        atlas.paste(Image.fromarray(tile),(i%6*w,i//6*h))
    atlas.save(OUT/'window.png',optimize=True)


def lamp():
    # Recover the underside of the inclined shade from its yellow material.
    # Trace the rim in each scanline so the metal exterior stays stationary.
    a=np.asarray(SOURCE,dtype=float)
    y,x=np.mgrid[:a.shape[0],:a.shape[1]]
    u,v=x-215,y-943
    along=.909*u-.417*v
    across=.417*u+.909*v
    red,green,blue=a.transpose(2,0,1)
    interior=smooth((1-(along/100)**2-(across/32)**2)*8)*smooth((red-green-4)/14)
    interior=np.maximum(interior,smooth((1-(along/100)**2-(across/32)**2)*8)*smooth((red-230)/15))
    interior*=smooth((red-175)/36)
    # A soft pool of indirect warm light falls on the pencils and desktop.
    direction=.47*u+.88*v
    side=.88*u-.47*v
    spill=np.exp(-(side/(109+.19*np.maximum(0,direction)))**2
                 -(direction/380)**2)*smooth((direction+15)/70)
    spill*=.34+.66*smooth((y-1110)/135)
    strength=np.clip(.64*interior+.43*spill,0,.69)
    overlay=np.zeros((*x.shape,4),dtype='uint8')
    overlay[:,:,:3]=[124,89,65]
    overlay[:,:,3]=np.rint(strength*255)
    overlay[overlay[:,:,3]==0]=0
    crop=Image.fromarray(overlay).crop((0,872,748,1497))
    crop.resize((561,469),Image.Resampling.LANCZOS).save(OUT/'lamplight.png',optimize=True)


if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    globe()
    windows()
    lamp()
