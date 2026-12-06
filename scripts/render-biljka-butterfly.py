"""Render the butterfly in flight to registered PNG tiles for the garden APNG."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
TILE = 128
SCALE = 3
GRID = TILE*SCALE
yy, xx = np.mgrid[:GRID, :GRID]
screen_x = (xx+.5-GRID/2)/(51*SCALE)
screen_y = (yy+.5-GRID/2)/(51*SCALE)
texture = np.array(Image.open(ROOT/'background-concepts/theme-live-v2-sprites/butterfly.png')
                   .convert('RGBA').resize((768,512),Image.Resampling.LANCZOS))
# Extract the original pink patterned wings. The body and antennae have their
# own geometry so they stay round when the insect turns sideways.
ty, tx = np.mgrid[:512,:768]
gold = texture[:,:,1].astype(float) > 1.38*texture[:,:,2].astype(float)+8
central = (np.abs(tx-384)<55) | ((ty<172)&(np.abs(tx-384)<143))
texture[gold & central,3] = 0
texture[:,:,3] = np.where(texture[:,:,3]>239,255,texture[:,:,3])


def flight(t):
    c,s = np.cos(t),np.sin(t)
    edge = np.exp(-6*(1-c))
    x = 91-47*c-106*edge+9*np.sin(2*t)
    y = 780-176*s+24*np.sin(2*t+.6)
    dx = 47*s+636*edge*s+18*np.cos(2*t)
    dy = -176*c+48*np.cos(2*t+.6)
    return x,y,np.arctan2(dx,-dy/.76)


def pose(t, heading):
    c,s = np.cos(heading),np.sin(heading)
    # Model axes: right wingtip, forward along body, up. Camera axes:
    # right, down, and depth toward the viewer.
    up = np.sqrt(1-.76**2)
    camera = np.array([[c,s,0],[.76*s,-.76*c,-up],[up*s,-up*c,.76]])
    bank = .15*np.sin(t-.3)
    cb,sb = np.cos(bank),np.sin(bank)
    camera = camera @ np.array([[cb,0,-sb],[0,1,0],[sb,0,cb]])
    zbuf = np.full((GRID,GRID),-np.inf)
    pixels = np.zeros((GRID,GRID,4),dtype='uint8')
    flap = .49-.47*np.cos(12*t+.85*np.sin(2*t))

    for side in (-1,1):
        # A wing is a curved, hinged ribbon. Intersect each projected strip
        # with the camera rays and depth-test the sampled texture.
        root = np.array([side*.054,0,.012])
        for inner,outer in zip(np.linspace(.054,1,8)[:-1],np.linspace(.054,1,8)[1:]):
            bend = flap+.19*(inner-.35)+.085*np.sin(12*t-.55)*inner
            axis = np.array([side*np.cos(bend),0,np.sin(bend)])
            origin = camera @ root
            du = camera @ axis
            dv = camera[:,1]
            corners = np.array([origin+u*du+v*dv for u in (0,outer-inner) for v in (-2/3,2/3)])
            lo = np.maximum(0,np.floor(GRID/2+corners[:,:2].min(0)*51*SCALE-1).astype(int))
            hi = np.minimum(GRID,np.ceil(GRID/2+corners[:,:2].max(0)*51*SCALE+1).astype(int))
            area = np.s_[lo[1]:hi[1],lo[0]:hi[0]]
            x,y = screen_x[area]-origin[0],screen_y[area]-origin[1]
            det = du[0]*dv[1]-du[1]*dv[0]
            root += (outer-inner)*axis
            if abs(det)<.0001:
                continue
            u,v = (x*dv[1]-y*dv[0])/det,(y*du[0]-x*du[1])/det
            z = origin[2]+u*du[2]+v*dv[2]
            col = np.clip(((1+side*(inner+u))*384).astype(int),0,767)
            row = np.clip((256-v*384).astype(int),0,511)
            texel = texture[row,col]
            hit = (u>=0)&(u<=outer-inner)&(abs(v)<2/3)&(z>zbuf[area])&(texel[:,:,3]>16)
            pixels[area][hit] = texel[hit]
            shade = .96+.06*np.cos(bend) if det*side<0 else .85+.075*np.cos(bend)
            pixels[area][hit,:3] = np.clip(texel[hit,:3]*shade,0,255)
            zbuf[area][hit] = z[hit]

    def ellipsoid(center,radii,pigment):
        center = camera @ center
        bounds = np.sqrt((camera**2) @ (np.asarray(radii)**2))
        lo = np.maximum(0,np.floor(GRID/2+(center[:2]-bounds[:2])*51*SCALE-1).astype(int))
        hi = np.minimum(GRID,np.ceil(GRID/2+(center[:2]+bounds[:2])*51*SCALE+1).astype(int))
        area = np.s_[lo[1]:hi[1],lo[0]:hi[0]]
        inv = camera / np.asarray(radii)
        local = (screen_x[area]-center[0])[...,None]*inv[0]+(screen_y[area]-center[1])[...,None]*inv[1]
        ray = inv[2]
        b = local @ ray
        disc = b*b-(ray@ray)*((local*local).sum(2)-1)
        dz = (-b+np.sqrt(np.maximum(0,disc)))/(ray@ray)
        hit = (disc>0)&(center[2]+dz>zbuf[area])
        normal = (local[hit]+dz[hit,None]*ray) @ inv.T
        normal /= np.linalg.norm(normal,axis=1)[:,None]
        lighting = .75+.30*np.maximum(0,normal @ [-.39,-.63,.67])
        pixels[area][hit,:3] = np.clip(np.array(pigment)*lighting[:,None],0,255)
        pixels[area][hit,3] = 255
        zbuf[area][hit] = center[2]+dz[hit]

    for side in (-1,1):
        for u in np.linspace(0,1,26):
            center = [side*(.036+.24*u),.20+.35*u-.09*u*u,.088+.12*u]
            ellipsoid(center,(.018,.022,.017),(225,153,33))
        ellipsoid(center,(.043,.038,.036),(252,184,54))
    for y,rx,ry in [(-.36,.056,.14),(-.24,.069,.122),(-.10,.084,.122),(.04,.097,.125),(.236,.112,.119)]:
        ellipsoid([0,y,.065],(rx,ry,rx),(247,174,39))
    return Image.fromarray(pixels).resize((TILE,TILE),Image.Resampling.LANCZOS)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('frames',type=int)
    args = parser.parse_args()
    atlas = Image.new('RGBA',(12*TILE,((args.frames+11)//12)*TILE))
    centers = []
    for i in range(args.frames):
        t = 2*np.pi*i/args.frames
        x,y,heading = flight(t)
        centers.append([round(x,3),round(y,3)])
        atlas.paste(pose(t,heading),(i%12*TILE,i//12*TILE))
    atlas.save(args.folder/'poses.png')
    (args.folder/'centers.json').write_text(json.dumps(centers),encoding='utf-8')
