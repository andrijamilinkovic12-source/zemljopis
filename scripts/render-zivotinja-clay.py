"""Bake articulated, front-textured 3D reliefs from the original forest illustration."""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from render_owl_wings import render_owl_wings
from render_forest_waterfall import render_waterfall


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'www/assets/zivotinja-clay'
ORIGINAL = Image.open(ROOT/'www/assets/theme-live-v2/zivotinja.png').convert('RGB')
WIDTH, HEIGHT = 720, 1026
SCALE = ORIGINAL.width/WIDTH
STEPS = 8  # 17 registered poses, with the exact original pixels in the middle.


def joint(outline, pivot, relief, angles, feather=7):
    return outline, pivot, relief, np.radians(angles), feather


# Coordinates are in the original composition, expressed on a 720-unit grid.
# Each bone has a silhouette, a pivot with depth, a relief thickness, and its
# pitch, yaw and roll at the extent of its motion. Feet are outside the rigs.
actors = {
    'owl': ((73,48,193,152), [
        joint([(88,111),(90,84),(98,75),(97,62),(121,72),(147,71),(163,77),
               (180,77),(177,89),(174,112),(167,131),(153,143),(111,138),(91,130)],
              (132,128,8),24,(3,12,7))]),
    'bluebird': ((550,53,619,121), [
        joint([(554,104),(565,97),(568,85),(577,78),(582,65),(594,62),
               (601,67),(604,75),(612,76),(609,83),(608,97),(604,110),(597,114),(570,111)],
              (591,113,4),12,(8,11,-9),4)]),
    'goldbird': ((614,71,698,134), [
        joint([(623,91),(631,85),(637,80),(646,79),(654,85),(659,99),
               (670,104),(684,110),(689,110),(685,119),(668,123),(647,125),(633,119),(628,105)],
              (650,123,3),12,(6,-10,10),4)]),
    'deer': ((555,251,702,396), [
        joint([(570,287),(581,286),(595,303),(591,278),(596,273),(604,288),
               (613,267),(624,261),(622,281),(614,309),(626,314),(638,301),
               (643,273),(650,269),(655,277),(650,304),(662,292),(671,288),
               (673,298),(660,313),(682,307),(693,311),(688,324),(673,340),
               (646,346),(638,361),(630,381),(605,380),(596,372),(579,366),
               (576,353),(583,337),(584,327),(572,315)],
              (618,374,9),26,(5,-10,4),8)]),
    'fox': ((0,680,97,804), [
        joint([(0,719),(12,703),(34,696),(65,693),(70,697),(62,709),
               (64,720),(73,733),(86,754),(91,778),(74,789),(39,788),(0,784)],
              (76,780,4),19,(6,12,8),8)]),
    'hedgehog': ((190,699,278,801), [
        joint([(201,732),(216,719),(234,712),(249,720),(255,727),(263,727),
               (270,730),(268,742),(261,753),(250,762),(247,779),(224,787),
               (205,775),(198,758)], (226,772,7),19,(-7,8,-5),7)]),
    'rabbit': ((576,632,699,733), [
        joint([(590,706),(595,683),(610,657),(626,644),(635,643),(637,652),
               (633,666),(618,695),(605,715)],(599,710,2),9,(12,-8,9),5),
        joint([(613,708),(629,691),(651,678),(674,672),(686,676),(685,687),
               (676,698),(654,711),(632,722),(613,722)],(619,715,2),10,(-5,8,-6),5)]),
}
clouds = {'big-cloud': (335,80,555,166), 'left-cloud': (257,185,370,238),
          'middle-cloud': (429,166,536,204), 'right-cloud': (555,151,635,191)}


def outline_distance(x,y,outline):
    near = np.full(x.shape,np.inf)
    inside = np.zeros(x.shape,dtype=bool)
    for (ax,ay),(bx,by) in zip(outline,outline[1:]+outline[:1]):
        dx,dy = bx-ax,by-ay
        k = np.clip(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy),0,1)
        near = np.minimum(near,(x-ax-k*dx)**2+(y-ay-k*dy)**2)
        if ay != by:
            inside ^= ((ay>y)!=(by>y)) & (x < ax+(y-ay)*dx/dy)
    return np.sqrt(near)*np.where(inside,1,-1)


def rotation(pitch,yaw,roll):
    a,b,c = np.cos([pitch,yaw,roll])
    d,e,f = np.sin([pitch,yaw,roll])
    return np.array([[c*b,c*e*d-f*a,c*e*a+f*d],
                     [f*b,f*e*d+c*a,f*e*a-c*d],[-e,b*d,b*a]])


def sample(a,x,y):
    x = np.clip(x,0,a.shape[1]-1.001)
    y = np.clip(y,0,a.shape[0]-1.001)
    i,j = x.astype(int),y.astype(int)
    wx,wy = (x-i)[...,None],(y-j)[...,None]
    return (1-wy)*((1-wx)*a[j,i]+wx*a[j,i+1])+wy*((1-wx)*a[j+1,i]+wx*a[j+1,i+1])


def gesture_atlas(name, box, render):
    # Only the footprint of the gesture is opaque, including in its rest pose.
    original=np.asarray(ORIGINAL.crop(box))
    frames=[original]+[render(i/(2*STEPS)) for i in range(1,2*STEPS+1)]
    mask=np.any(np.any(np.asarray(frames)!=original,axis=-1),axis=0)
    h,w=mask.shape
    atlas=Image.new('RGBA',(6*w,3*h))
    for i,frame in enumerate(frames):
        pixels=np.dstack((frame,mask.astype('uint8')*255))
        pixels[~mask]=0
        atlas.paste(Image.fromarray(pixels),(i%6*w,i//6*h))
    atlas.save(OUT/(name+'.png'),optimize=True)
    return [name,*box[:2],w,h,0]


def fox_blink():
    box=(163,927,240,976)
    plate=np.asarray(ORIGINAL,dtype=float)
    y,x=np.mgrid[box[1]:box[3],box[0]:box[2]]
    def render(amount):
        rgb=plate[y,x].copy()
        for cx,cy,rx,ry,slant in [(180.8,959.8,12.5,12.3,.04),(225.3,941.3,8.1,9.6,.34)]:
            u=(x-cx-slant*(y-cy))/rx
            v=(y-cy)/ry
            rim=np.sqrt(np.maximum(0,1-u*u))
            inside=np.clip((1-np.hypot(u,v))*rx+1,0,1)
            crease=.24*rim+.10*(1-u*u)
            upper=-rim+(crease+rim)*amount
            lower=rim-(rim-crease)*amount
            cover=np.maximum(np.clip((upper-v)*ry+.5,0,1),np.clip((v-lower)*ry+.5,0,1))
            # Borrow the lit fur just above each eye for the curved lid.
            above=sample(plate,cx-6+.66*(x-cx),cy-ry-4+.22*(y-cy))
            side=sample(plate,cx-rx-4+.19*(x-cx),cy+.65*(y-cy))
            fur=.46*above+.54*side
            fur*= (1-.12*np.maximum(v,0))[...,None]
            seam=amount*np.exp(-((v-upper)*ry/1.05)**2)*np.clip(1-u**4,0,1)
            lid=fur*(1-.63*seam[...,None])
            alpha=inside*cover
            rgb+=(lid-rgb)*alpha[...,None]
        return np.rint(rgb).clip(0,255).astype('uint8')
    return gesture_atlas('fox-blink',box,render)




def bake(name,box,bones):
    # Sample directly from the original PNG. A small fixed border around
    # the skinned relief fills newly exposed slivers during a turn.
    l,t,r,b = [round(v*SCALE) for v in box]
    original = np.asarray(ORIGINAL.crop((l,t,r,b)))
    h,w = original.shape[:2]
    py,px = np.mgrid[:h,:w]
    x,y = (px+l)/SCALE,(py+t)/SCALE
    border = np.clip(np.minimum.reduce([px,w-1-px,py,h-1-py])/(5*SCALE),0,1)
    # The tail touches the left edge of the photograph.
    if l==0:
        border = np.clip(np.minimum.reduce([w-1-px,py,h-1-py])/(5*SCALE),0,1)
    rigs=[]
    for outline,pivot,thickness,angles,feather in bones:
        distance=outline_distance(x,y,outline)
        feather=max(10,feather*1.6)
        weight=np.clip((distance+feather)/feather,0,1)
        weight=weight**2*(3-2*weight)*border
        # Rounded volume tapers at the silhouette. Rotate its surface about
        # the anatomical joint, then project back into the fixed camera.
        radius=np.clip((distance+2)/(thickness+2),0,1)
        z=thickness*(1-(1-radius)**2)
        xyz=np.stack((x-pivot[0],y-pivot[1],z-pivot[2]),axis=-1)
        rigs.append((xyz,weight,angles))
    if not bones:
        red,green,blue = original.astype(float).transpose((2,0,1))
        # Anchoring the guard area around warm branches or conifers lets a
        # cloud slide behind the foliage without moving twigs or needles.
        foreground = (red-green>65)|(green-blue>38)|((red<101)&(blue<140))
        fixed=Image.fromarray((foreground*255).astype('uint8')).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(3))
        drift = border*(1-np.asarray(fixed)/255)
    atlas = Image.new('RGBA',(6*w,3*h))
    original_float = original.astype(float)
    for i in range(2*STEPS+1):
        phase=(i-STEPS)/STEPS
        delta=np.zeros((h,w,2))
        for xyz,weight,angles in rigs:
            change=rotation(*(angles*phase*.77))-np.eye(3)
            delta += (xyz @ change[:2].T)*(weight*SCALE)[...,None]
        if not bones:
            delta[...,0]=drift*phase*(7 if name=='big-cloud' else 5)*SCALE
            delta[...,1]=drift*phase*.7*SCALE
        # Inverse orthographic lookup. Iterating the projected displacement
        # avoids cracks between neighboring points of the articulated skin.
        sx,sy=px.astype(float),py.astype(float)
        for _ in range(12):
            offset=sample(delta,sx,sy)
            sx+=.65*(px-offset[...,0]-sx)
            sy+=.65*(py-offset[...,1]-sy)
        rgb=np.rint(sample(original_float,sx,sy)).clip(0,255).astype('uint8')
        moved=np.max(np.abs(delta),axis=-1)>.003
        rgba=np.zeros((h,w,4),dtype='uint8')
        rgba[moved,:3]=rgb[moved]
        rgba[moved,3]=255
        atlas.paste(Image.fromarray(rgba),(i%6*w,i//6*h))
    # All poses need the same opaque footprint to blend registered tiles
    # without leaving an earlier pose showing through at the rest position.
    cells=[atlas.crop((i%6*w,i//6*h,(i%6+1)*w,(i//6+1)*h)) for i in range(2*STEPS+1)]
    mask=np.maximum.reduce([np.array(cell.getchannel('A')) for cell in cells])
    for i,cell in enumerate(cells):
        patch=Image.fromarray(original).convert('RGBA')
        patch.alpha_composite(cell)
        pixels=np.array(patch); pixels[:,:,3]=mask; pixels[mask==0]=0
        atlas.paste(Image.fromarray(pixels),(i%6*w,i//6*h))
    atlas.save(OUT/(name+'.png'),optimize=True)
    return [name,l,t,w,h]


if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    render_waterfall(ORIGINAL,OUT)
    parts=[bake(name,box,[]) for name,box in clouds.items()]
    parts.extend(bake(name,box,bones) for name,(box,bones) in actors.items())
    parts.extend([render_owl_wings(ORIGINAL,OUT),fox_blink()])
    (OUT/'layout.js').write_text('// Generated by scripts/render-zivotinja-clay.py\n'
                                 +'window.ZivotinjaClayParts = '+json.dumps(parts)+';\n',encoding='utf-8')
