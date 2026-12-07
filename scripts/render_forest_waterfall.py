"""Bake the waterfall's curved water sheet and impact foam in source-image coordinates."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


BOX = (123,484,314,622)
FRAMES = 60
TAU = 2*np.pi


def smooth(value):
    t=np.clip(value,0,1)
    return t*t*(3-2*t)


def render_waterfall(original,out):
    left,top,right,bottom=BOX
    w,h=right-left,bottom-top
    original=np.asarray(original.crop(BOX).convert('RGB'),dtype=float)
    y,x=np.mgrid[top:bottom,left:right]
    # The ledge bends away from the viewer on the left, behind a mossy rock.
    rows=[489,494,498,504,510,516,525,535,545,555,565,578,589]
    near=np.interp(y,rows,[128,128,131,150,157,159,160,161,163,163,167,166,168])
    far=np.interp(y,rows,[141,167,198,207,211,214,217,220,222,225,228,229,229])
    u=(x-near)/(far-near)
    lip=495+7*u
    impact=578+6*u
    sheet_mask=(smooth((x-near)/2.6)*smooth((far-x)/2.8)
                *smooth((y-lip+5)/6)*smooth((impact+4-y)/9))
    # A horizontal approach rolls over the lip into a vertical curtain.
    # In camera space P=(x,y,z), z is the distance toward the viewer.
    # Its diminishing derivative gives the rolling top; the time of flight
    # below the lip is proportional to sqrt(distance) under gravity.
    drop=np.maximum(0,y-lip)
    # Smooth both sides of the lip so its normal stays continuous as the
    # current rounds the ledge.
    depth=-18*np.logaddexp(0,-(y-lip)/8)
    travel=np.sqrt(1+drop/7)-1+np.minimum(y-lip,0)/14
    cross=np.clip(u,-.3,1.3)
    channel=TAU*(3.05*cross+.07*np.sin(5*cross))
    foam_outline=[(165,577),(177,573),(187,576),(194,579),(206,578),(218,581),
                  (229,580),(240,576),(242,584),(254,586),(263,586),(270,593),
                  (287,592),(305,598),(307,604),(286,612),(250,615),(225,612),
                  (204,610),(201,602),(195,595),(187,590),(167,587)]
    footprint=Image.new('L',(w,h))
    ImageDraw.Draw(footprint).polygon([(a-left,b-top) for a,b in foam_outline],fill=255)
    foam_mask=np.asarray(footprint.filter(ImageFilter.GaussianBlur(1.2)),dtype=float)/255
    # Suppress refraction on any rocks peeking through the pool.
    foam_mask*=smooth((original[:,:,2]-original[:,:,0]+1)/18)
    fx=np.exp(-((x-202)/43)**4)
    foam_flow=(y-impact)*.46-(x-205)*.065
    light=np.array([-.35,-.61,.71])

    def lighting(phase):
        moving=TAU*(.95*travel)-3*phase+.40*np.sin(channel)
        relief=(1.9*np.cos(channel+.36*np.sin(moving))+
                .88*np.sin(moving+.73*np.cos(1.6*channel))+
                .43*np.cos(1.6*channel-TAU*.61*travel+2*phase))
        dzdy,dzdx=np.gradient(depth+relief)
        norm=np.sqrt(1+dzdx**2+dzdy**2)
        dot=(-dzdx*light[0]-dzdy*light[1]+light[2])/norm
        # Original lighting is the reference; local normals bend the broad
        # clay highlights and advect a few narrow pale streaks down the fall.
        sheen=18*dot+34*np.maximum(0,dot)**10
        strands=np.maximum(0,np.cos(channel+.72*np.sin(moving)))**6
        sheen+=16*strands*(.5+.5*np.cos(moving))
        sheen+=19*strands*np.maximum(0,np.cos(moving))**2*smooth(drop/15)
        drift=.75*np.sin(moving+.6*channel)
        # Three offset trains of rounded foam lobes originate at the impact
        # line, rise slightly and travel out over the pool before dispersing.
        foam=np.zeros_like(sheen)
        for i,(cx,cy) in enumerate(((173,580),(184,578),(195,583),(207,581),(221,584),(233,582))):
            age=(phase/TAU*2+i*.373)%1
            center_x=cx+(4+i%3)*age
            center_y=cy+(10+i%3)*age-9*age*(1-age)
            r2=((x-center_x)/(3.2+3*age))**2+((y-center_y)/(2.6+1.5*age))**2
            foam+=np.exp(-r2*1.5)*np.sin(np.pi*age)**2
        foam=foam*32+11*fx*np.sin(foam_flow-2*phase+.6*np.sin(.21*x))
        foam+=9*np.sin(foam_flow-2*phase)*np.exp(-((x-256)/39)**2)
        return sheen,drift,foam

    base_light,base_drift,base_foam=lighting(0)
    color_gradient=np.gradient(original,axis=1)
    mask=(sheet_mask+foam_mask)>.002
    atlas=Image.new('RGBA',(8*w,8*h))
    for i in range(FRAMES):
        sheen,drift,foam=lighting(TAU*i/FRAMES)
        change=(sheen-base_light)[...,None]*np.array([1.10,.94,.82])
        change+=color_gradient*(drift-base_drift)[...,None]
        shade=original+(sheet_mask*(.25+.75*smooth((y-lip)/13)))[...,None]*change
        shade+=(foam_mask*(foam-base_foam))[...,None]*np.array([1.0,.82,.70])
        tile=np.dstack((np.uint8(np.rint(np.clip(shade,0,255))),mask.astype('uint8')*255))
        tile[~mask]=0
        atlas.paste(Image.fromarray(tile),(i%8*w,i//8*h))
    atlas.save(out/'waterfall.png',optimize=True)
