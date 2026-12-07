"""Bake the three moving shelf miniatures from the original Predmet illustration."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'www/assets/predmet-clay'
PHOTO = np.asarray(Image.open(ROOT / 'www/assets/theme-live-v2/predmet.png').convert('RGB'), dtype=float)
TAU = np.pi * 2


def smooth(value):
    t = np.clip(value, 0, 1)
    return t*t*(3-2*t)


def sample(pixels, x, y):
    x = np.clip(x, 0, pixels.shape[1]-1.001)
    y = np.clip(y, 0, pixels.shape[0]-1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = (x-i)[..., None], (y-j)[..., None]
    return (1-v)*((1-u)*pixels[j, i]+u*pixels[j, i+1]) + v*((1-u)*pixels[j+1, i]+u*pixels[j+1, i+1])


def bake(name, frames, columns, rest=0):
    frames = np.uint8(np.clip(np.rint(frames), 0, 255))
    count, height, width, _ = frames.shape
    # Only draw pixels touched by the animation. The common footprint makes
    # interpolation between two opaque poses identical to a normal frame blend.
    footprint = np.any(frames != frames[rest], axis=(0, 3))
    atlas = Image.new('RGBA', (width*columns, height*((count+columns-1)//columns)))
    for i, rgb in enumerate(frames):
        rgba = np.dstack((rgb*footprint[..., None], np.uint8(footprint)*255))
        atlas.paste(Image.fromarray(rgba), (i%columns*width, i//columns*height))
    atlas.save(OUT / (name+'.png'), optimize=True)


def smoke():
    left, top = 61, 557
    y, x = np.mgrid[top:643, left:186]
    photo = PHOTO[top:643, left:186]
    # Orthographic depth of the overlapping puffs. Each lobe rocks around
    # its own centre as the column expands and rises from the crater.
    lobes = [(124, 596, 22, 22, 19), (92, 606, 17, 19, 14),
             (152, 604, 20, 18, 16), (130, 614, 16, 16, 14),
             (101, 625, 13, 17, 12), (114, 627, 16, 15, 15)]
    depth = np.zeros_like(x, dtype=float)
    for cx, cy, rx, ry, rz in lobes:
        depth = np.maximum(depth, rz*np.sqrt(np.maximum(0, 1-((x-cx)/rx)**2-((y-cy)/ry)**2)))

    # Recover the brown shelf behind the plume, following its inclined edge.
    f = np.clip((x-72)/104, 0, 1)[..., None]
    wood = ((1-f)*sample(PHOTO, x*0+72, y+.055*(72-x))
            + f*sample(PHOTO, x*0+176, y+.055*(176-x)))
    signal = photo[:, :, 2]-wood[:, :, 2]
    dist = np.minimum.reduce([((x-cx)/rx)**2+((y-cy)/ry)**2 for cx,cy,rx,ry,_ in lobes])
    lip = np.interp(x, [76,85,95,108,119,129,139,150], [637,636,636,638,639,639,638,638])
    matte = smooth((1.39-dist)/.29)*smooth((signal-8)/29)*smooth((lip+.7-y)/1.5)
    clear = smooth((1.85-dist)/.43)*smooth((lip+.7-y)/1.5)
    plate = photo+(wood-photo)*clear[..., None]
    # Premultiplied residual carries the photographed clay edges and self-shadow.
    rgba = np.dstack((photo-plate*(1-matte[..., None]), matte))
    frames = []
    for i in range(60):
        phase = TAU*i/60
        rise = (1-np.cos(phase))/2
        swing = np.sin(phase)
        sx, sy = x.astype(float), y.astype(float)
        for _ in range(5):
            z = sample(depth[..., None], sx-left, sy-top)[:, :, 0]
            h = smooth((639-sy)/43)
            dx = h*(5.8*swing + (sx-119)*.045*rise + z*.14*np.sin(phase))
            dy = -h*(7.3*rise + z*.09*rise) + h*(sx-119)*.039*swing
            sx, sy = x-dx, y-dy
        puff = sample(rgba, sx-left, sy-top)
        lit = 1 + .027*swing*(x-119)/46
        frames.append(plate*(1-puff[:, :, 3:4]) + puff[:, :, :3]*lit[..., None])
    frames[0] = photo
    bake('shelf-smoke', frames, 10)


def compass():
    left, top = 165, 442
    y, x = np.mgrid[top:544, left:264]
    photo = PHOTO[top:544, left:264]
    # Include the bevels and their shadows, stopping before the fixed hour marks.
    outline = [(208,450),(212,450),(225,469),(240,466),(243,472),(237,486),
               (251,491),(251,499),(239,506),(244,519),(239,525),(227,520),
               (223,535),(216,535),(204,519),(191,523),(188,517),(194,502),
               (179,497),(179,487),(192,479),(186,469),(189,464),(202,468)]
    silhouette = Image.new('L', (photo.shape[1], photo.shape[0]))
    ImageDraw.Draw(silhouette).polygon([(a-left,b-top) for a,b in outline], fill=255)
    mask = np.asarray(silhouette.filter(ImageFilter.GaussianBlur(.65)), dtype=float)/255
    hole = mask > .01
    face = photo.copy()
    face[hole] = [246,208,165]
    for _ in range(550):
        avg = (np.roll(face,1,0)+np.roll(face,-1,0)+np.roll(face,1,1)+np.roll(face,-1,1))*.25
        face[hole] = avg[hole]
    plate = photo + mask[..., None]*(face-photo)
    relief = photo-plate
    # Printed face axes are skewed in screen space. Rotate in the plane of
    # the dial, then reproject about the original axle.
    axes = np.array([[36., 4.7],[2.3, 43.]])
    center = np.array([218.,492.])
    u, v = np.linalg.solve(axes, np.stack((x-center[0], y-center[1])).reshape(2,-1)).reshape(2,*x.shape)
    hub = 1-smooth((np.hypot((x-218.5)/9.5,(y-491.5)/10.4)-.81)/.23)
    frames = []
    for step in range(-24,25):
        a = np.radians(step)
        s, t = u*np.cos(a)+v*np.sin(a), v*np.cos(a)-u*np.sin(a)
        sx, sy = center[0]+axes[0,0]*s+axes[0,1]*t, center[1]+axes[1,0]*s+axes[1,1]*t
        rotated = plate + sample(relief, sx-left, sy-top)
        frames.append(rotated+(photo-rotated)*hub[..., None])
    frames[24] = photo
    bake('shelf-compass', frames, 7, rest=24)


def mountains():
    left, top = 38, 189
    y, x = np.mgrid[top:295, left:229]
    photo = PHOTO[top:295, left:229]
    red, green, blue = photo.transpose(2,0,1)
    frames = [photo.copy() for _ in range(64)]
    # Follow each cap down its own ridge. Faces emerging beneath it inherit
    # the local purple rock texture and the lighting of that miniature.
    for cx, cy, end, boundary, start in [
        (70,228,274,[(38,267),(55,237),(69,222),(78,224),(89,241),(86,252),(79,274),(38,274)],.04),
        (129,192,270,[(82,254),(87,242),(118,192),(129,188),(140,192),(179,247),(182,263),(81,266)],.20),
        (199,259,304,[(182,268),(192,259),(199,255),(206,258),(228,285),(228,294),(193,294)],.37)
    ]:
        region = Image.new('L', (x.shape[1],x.shape[0]))
        ImageDraw.Draw(region).polygon([(a-left,b-top) for a,b in boundary],fill=255)
        area = np.asarray(region,dtype=float)/255
        ice = area*smooth((red-blue-1)/28)*smooth((blue-54)/43)*smooth((red-green-5)/13)
        valid = ice > .29
        ys = np.where(valid, y, -1000).max(axis=0)
        known = ys > 0
        rim = np.interp(x, x[0,known], ys[known])
        # Recover broad flutes from bare rock below the old snowline. Smooth
        # along each ray to avoid copying the former snow shadow onto the rock.
        ray = (x-cx)/np.maximum(y-cy+12, 5)
        directions = np.linspace(-1.05,1.05,181)
        sy = np.arange(end-3,end+8)[:,None] + np.zeros((1,len(directions)))
        samples = sample(PHOTO,cx+(sy-cy+12)*directions,sy)
        good = (samples[:,:,2]>samples[:,:,0]+3)&(samples[:,:,2]>samples[:,:,1]+4)
        weight = np.sum(good,axis=0)
        colors = (samples*good[...,None]).sum(axis=0)/np.maximum(weight[:,None],1)
        keep = weight >= 3
        rock = np.stack([np.interp(ray,directions[keep],colors[keep,ch]) for ch in range(3)],axis=2)
        rock += (1.2*np.sin(x*1.41+y*.49)*np.sin(y*1.22-x*.36))[...,None]
        top_y = np.where(valid,y,9999).min(axis=0)
        crest = np.interp(x,x[0,known],top_y[known])
        # Cover the old raised lip and its cast shadow, stopping at the outside
        # silhouette. The clean rock blends into the original bare lower face.
        rock_face = smooth((blue-53)/34)*smooth((rim+7-y)/5)*smooth((y-crest+1)/2)
        plate_mask = area*rock_face*known[None,:]
        # A wider footprint carries the little shadow beneath each snow lip.
        # Keep its original colours, independent of the newly uncovered rock.
        snow_rgba = np.dstack((photo*plate_mask[...,None],plate_mask))
        for i, frame in enumerate(frames):
            phase = i/64
            heat = smooth((phase-start)/.20)*(1-smooth((phase-start-.23)/.20))
            if heat <= 0: continue
            scale = 1-.59*heat
            sx, sy = cx+(x-cx)/scale, cy+(y-cy)/scale
            moved = sample(snow_rgba,sx-left,sy-top)
            inside = (sx>=left)&(sx<x[0,-1])&(sy>=top)&(sy<y[-1,0])
            moved *= (inside*area)[...,None]
            # At the original silhouette, preserve its antialiasing against
            # the wood. Register the cap exactly as the melt starts or ends.
            rock_layer = frame+(rock-frame)*plate_mask[...,None]
            target = rock_layer*(1-moved[:,:,3:4]) + moved[:,:,:3]
            frame += (target-frame)*smooth(heat*14)
    bake('shelf-snow', frames, 8)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    smoke()
    compass()
    mountains()
