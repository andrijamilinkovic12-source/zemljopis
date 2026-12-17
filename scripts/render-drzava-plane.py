"""Bake the clay airplane turntable to PNG. The app only draws the finished poses."""
from pathlib import Path

import numpy as np
from PIL import Image


TILE = (160, 112)
POSES = 128
ROTOR_PHASES = 12  # Three identical blades repeat after 120 degrees.
ROTOR_TILE = 40
CORAL = (239, 69, 55)
CREAM = (255, 229, 183)
GOLD = (255, 182, 57)
NAVY = (32, 67, 110)
SKY = (110, 200, 223)


def rotation(yaw=0, pitch=0, roll=0):
    y, p, r = np.radians([yaw, pitch, roll])
    cy, cp, cr = np.cos([y, p, r])
    sy, sp, sr = np.sin([y, p, r])
    return (np.array([[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]]) @
            np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @
            np.array([[cr, 0, sr], [0, 1, 0], [-sr, 0, cr]]))


# Local axes are wingtip, nose and up. All parts rotate around one fixed pivot.
parts = []


def part(center, radii, color, orientation=None, material=None):
    axes = np.eye(3) if orientation is None else orientation
    parts.append((np.array(center), axes @ np.diag(1 / np.array(radii)), color, material))


part((0, -.08, .02), (.407, 1.36, .405), CREAM, material="hull")
part((0, .905, .02), (.378, .45, .375), CORAL)
# A raised cream lip seats the blue canopy in the fuselage.
part((0, .22, .30), (.36, .52, .208), CREAM)
part((0, .22, .32), (.324, .46, .29), NAVY, material="glass")
for side in (-1, 1):
    part((side*.84, -.045, -.075), (.91, .365, .118), CORAL,
         rotation(yaw=side*6, roll=-side*4), "wing")
    part((side*.33, -1.08, .10), (.50, .23, .085), CORAL, rotation(yaw=side*10))
    for y in (-.36, -.65):
        x = .407*np.sqrt(1 - ((y+.08)/1.36)**2 - (.145/.405)**2)
        part((side*(x-.021), y, .156), (.048, .093, .086), NAVY,
             rotation(roll=-side*23), "window")
part((0, -1.06, .31), (.095, .315, .475), CORAL, rotation(pitch=20), "fin")
hub = np.array([0, 1.38, .02])
part(hub, (.145, .142, .145), GOLD)


def render(index, rotor_phase=None):
    w, h = TILE
    # Fixed elevated camera, with lighting anchored in the scene.
    elev = np.radians(44)
    az = rotation(yaw=-index*360/POSES)
    right = np.array([1, 0, 0]) @ az.T
    down = np.array([0, np.sin(elev), -np.cos(elev)]) @ az.T
    eye = np.array([0, np.cos(elev), np.sin(elev)]) @ az.T
    geometry = parts.copy()
    if rotor_phase is None:
        patch_w, patch_h = w, h
        left = top = 0
    else:
        # Use the same camera and depth test as the hull so rear views hide the blades.
        patch_w = patch_h = ROTOR_TILE
        left = int(np.floor(w/2 + 35.5*(hub @ right) + .5)) - patch_w//2
        top = int(np.floor(h/2 + 35.5*(hub @ down) + .5)) - patch_h//2
        for blade in range(3):
            spin = rotation(roll=24 + blade*120 + rotor_phase*120/ROTOR_PHASES)
            geometry.append((hub + spin @ np.array([0, 0, .215]),
                             spin @ np.diag(1/np.array([.083, .047, .24])), GOLD, None))
    yy, xx = np.mgrid[:2*patch_h, :2*patch_w]
    x = (xx+2*left+.5-w) / 71
    y = (yy+2*top+.5-h) / 71
    light = -.42*right - .65*down + .63*eye
    origin = x[..., None]*right + y[..., None]*down
    depth = np.full(x.shape, -np.inf)
    colors = np.zeros((*x.shape, 4), dtype=np.uint8)
    for part_index, (center, inv_axes, base, material) in enumerate(geometry):
        local = (origin-center) @ inv_axes
        ray = eye @ inv_axes
        a = ray @ ray
        b = local @ ray
        disc = b*b - a*((local*local).sum(axis=2)-1)
        t = (-b + np.sqrt(np.maximum(0, disc))) / a
        visible = (disc > 0) & (t > depth)
        if not np.any(visible):
            continue
        depth[visible] = t[visible]
        if rotor_phase is not None and part_index < len(parts):
            continue
        surface = local[visible] + t[visible, None]*ray
        normal = surface @ inv_axes.T
        normal /= np.linalg.norm(normal, axis=1)[:, None]
        pigment = np.tile(base, (len(normal), 1))
        if material == "fin":
            pigment[(surface[:, 2] > .24) & (surface[:, 2] < .51)] = CREAM
        if material == "wing":
            span = np.abs(surface[:, 0])
            pigment[(span > .53) & (span < .72)] = CREAM
        if material == "glass":
            pigment[np.abs(surface[:, 1]+.10) < .061] = CREAM
        if material == "hull":
            pigment[(surface[:, 1] > .44) & (surface[:, 1] < .54)] = GOLD
        diffuse = np.maximum(0, normal @ light)
        # Soft contact shadows anchor the wing roots, cockpit and propeller.
        hit = origin[visible] + t[visible, None]*eye + .008*normal
        shade = np.zeros(len(hit))
        for other_index, (other_center, other_axes, _, _) in enumerate(geometry):
            if other_index == part_index:
                continue
            v = (hit - other_center) @ other_axes
            sun = light @ other_axes
            distance = -(v @ sun) / (sun @ sun)
            closest = np.linalg.norm(v + distance[:, None]*sun, axis=1)
            cover = np.clip((1.16 - closest)/.34, 0, 1) * np.clip(distance/.05, 0, 1)
            shade = np.maximum(shade, cover)
        half = (light+eye) / np.linalg.norm(light+eye)
        sheen = 12 * np.maximum(0, normal @ half)**9
        if material in ("glass", "window"):
            # Camera-relative softbox reflection follows the curvature through turns.
            reflection = np.maximum(0, normal @ half)**22
            pigment = pigment + (SKY - pigment)*(.42*diffuse[:, None]**3)
            sheen += 100*reflection
        grain = 1.35*np.sin(surface[:, 0]*92 + surface[:, 2]*48)*np.sin(surface[:, 1]*112)
        rgb = pigment*(.67+.35*diffuse[:, None])*(1-.18*shade[:, None]) + (sheen+grain)[:, None]
        colors[visible, :3] = np.clip(rgb, 0, 255)
        colors[visible, 3] = 255
    return Image.fromarray(colors).resize((patch_w, patch_h), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    atlas = Image.new("RGBA", (8*TILE[0], 16*TILE[1]))
    rotor = Image.new("RGBA", (32*ROTOR_TILE, 48*ROTOR_TILE))
    for index in range(POSES):
        atlas.paste(render(index), ((index%8)*TILE[0], (index//8)*TILE[1]))
        for phase in range(ROTOR_PHASES):
            cell = index*ROTOR_PHASES + phase
            rotor.paste(render(index, phase), ((cell%32)*ROTOR_TILE, (cell//32)*ROTOR_TILE))
    dest = root / "www/assets/theme-live-v3/drzava-sprites"
    atlas.save(dest / "plane-atlas.png")
    rotor.save(dest / "plane-rotor.png")
