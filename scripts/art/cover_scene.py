#!/usr/bin/env python3
"""
What moves in the landing's cover, read from the cover's own picture (the terrace at sunset). It writes the two
pictures the scene reads (app/components/landing/HeroScene.tsx says how):

  cover-motion.webp   red:   how far a place may be carried by the wind, as a part of the scene's full carry.
                             Above zero on leaves only, and on the sky just round them so their outlines can move:
                             nothing on the tree's wood, the hills, the temple, the pergola's stone and timber, the
                             bench or the floor. No leaf is carried farther than a part of its distance from the
                             nearest of those (LEASH), so nothing still is pulled along and nothing folds over.
                      green: where the open sky is, exact to the outline of whatever stands in front of it. The
                             clouds are changed there and nowhere else, so they pass behind everything.
                      blue:  how much of the sun's rays shows: the sky, and less over the far hills in their haze.
  cover-clouds.webp   the clouds on their own: what each adds to the sky under it, colour by colour, for the rows of
                      the picture the clouds cross, as a belt as wide as the picture that goes round. A byte is
                      (what the cloud adds + 0.6) x 255, so 153 is clear sky. Besides the picture's own clouds it
                      holds them once more, smaller, where the pergola hides the belt, waiting their turn.

  python3 scripts/art/cover_scene.py [picture] [out dir] [--check dir]

with the repository's own picture and public/images/lyceo/derived by default. `--check` also writes the marked
areas over the picture, to look at. It prints what it found, and checks that the map, read the way the scene reads
it, is exactly zero on everything that must stay still.

Nothing here paints anything: leaves, wood, stone and sky are told apart by their colour and by outlines marked by
eye, and the sky under a cloud is carried across from the clear sky round it. The outlines and colours below are
for this picture, in the pixels of a copy 2000 x 1297; another picture needs its own.

An art-preparation tool, run by hand when the cover changes: not part of the app, its build or its tests. It needs
numpy, scipy, opencv-python and Pillow.
"""
import argparse
import os
from types import SimpleNamespace

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

W, H = 2000, 1297
# How far a leaf is carried at most, in these pixels, where red is 1: the scene's own figure (see its shader).
CARRY = 34.0
# A leaf is never carried farther than this much of its distance from the nearest thing that must not move (wood,
# stone, land, the picture's edge).
LEASH = 0.62
# How much of the full carry each plant takes where it is free: the far ones less, as they are smaller.
PLANTS = {'tree': 1.0, 'bush': 0.82, 'vines': 0.6, 'shrubs': 0.3, 'olives': 0.24}
# The map is read at half this size and stretched smoothly: this far from anything still it is already zero.
MARGIN = 4.0
# The rows of the picture the clouds cross (the scene has the same two numbers).
ROWS = (268, 652)
# A byte of the belt is (what the cloud adds + LOW) x 255.
LOW = 0.6


def poly(points):
    im = Image.new('L', (W, H), 0)
    ImageDraw.Draw(im).polygon(points, fill=255)
    return np.asarray(im) > 0


def box(x0, y0, x1, y1):
    m = np.zeros((H, W), bool)
    m[y0:y1, x0:x1] = True
    return m


def pieces(mask, least=None):
    """The largest piece of a shape, or every piece of at least `least` pixels."""
    lab, n = ndi.label(mask)
    if not n:
        return mask
    sizes = ndi.sum(mask, lab, range(1, n + 1))
    keep = sizes >= (sizes.max() if least is None else least)
    return np.isin(lab, 1 + np.nonzero(keep)[0])


def without_holes(mask, upto):
    """Fills the holes of a shape that are smaller than `upto` pixels."""
    holes = ndi.binary_fill_holes(mask) & ~mask
    lab, n = ndi.label(holes)
    if not n:
        return mask
    sizes = ndi.sum(holes, lab, range(1, n + 1))
    return mask | np.isin(lab, 1 + np.nonzero(sizes <= upto)[0])


def smooth_fill(image, unknown, known):
    """Fills `unknown` so that each place is the mean of its neighbours; `known` places keep their values, and
    anything that is neither is left out (nothing flows across it). It can never go lighter or darker than what is
    round it."""
    index = -np.ones(image.shape[:2], np.int64)
    ys, xs = np.nonzero(unknown)
    index[ys, xs] = np.arange(len(ys))
    rows, cols, vals = [], [], []
    rhs = np.zeros((len(ys), image.shape[2]))
    diag = np.zeros(len(ys))
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        ny, nx = ys + dy, xs + dx
        ok = (ny >= 0) & (ny < image.shape[0]) & (nx >= 0) & (nx < image.shape[1])
        nyc, nxc = np.clip(ny, 0, image.shape[0] - 1), np.clip(nx, 0, image.shape[1] - 1)
        inner = ok & unknown[nyc, nxc]
        outer = ok & known[nyc, nxc] & ~unknown[nyc, nxc]
        diag += inner + outer
        rows.append(np.nonzero(inner)[0])
        cols.append(index[nyc[inner], nxc[inner]])
        vals.append(-np.ones(int(inner.sum())))
        np.add.at(rhs, np.nonzero(outer)[0], image[nyc[outer], nxc[outer]])
    lonely = diag == 0                    # a place with nothing round it to go by keeps what it has
    diag[lonely] = 1
    rhs[lonely] = image[ys[lonely], xs[lonely]]
    rows.append(np.arange(len(ys)))
    cols.append(np.arange(len(ys)))
    vals.append(diag)
    A = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(len(ys), len(ys))).tocsc()
    out = image.copy()
    out[ys, xs] = np.stack([spsolve(A, rhs[:, c]) for c in range(image.shape[2])], axis=1)
    return out


def read(picture):
    """Tells the picture's leaves, wood, land and sky apart, and makes the map's three colours."""
    P8 = np.asarray(Image.open(picture).convert('RGB').resize((W, H), Image.LANCZOS))
    P = P8.astype(np.float32) / 255
    hsv = cv2.cvtColor(P, cv2.COLOR_RGB2HSV)
    HUE, SAT, VAL = hsv[..., 0], hsv[..., 1], hsv[..., 2]

    # ---- the land: everything from the far ridge down. Above this line is sky, or something standing in front.
    ridge = [(0, 800), (110, 804), (200, 806), (270, 816), (330, 824), (400, 816), (470, 813), (540, 824), (620, 830),
             (700, 828), (760, 813), (800, 804), (840, 793), (868, 784), (888, 762), (905, 758), (918, 776), (940, 780),
             (952, 764), (962, 766), (975, 750), (1000, 738), (1010, 700), (1020, 668), (1032, 664), (1042, 688),
             (1052, 702), (1075, 702), (1090, 688), (1094, 656), (1150, 628), (1178, 626), (1240, 636), (1248, 620),
             (1268, 620), (1274, 636), (1286, 632), (1298, 632), (1304, 646), (1356, 664), (1356, 560), (2000, 560)]
    land = poly(ridge + [(2000, H), (0, H)])
    # That line is drawn by hand a little above the true skyline. It is brought down onto it column by column: the
    # sky is smooth, so the first row that differs sharply from the sky just above the line is the skyline (a roof,
    # a cypress, the far ridge in its haze).
    drawn = np.argmax(land[:, :1356], axis=0)
    skyline = drawn.copy()
    for x in range(0, 1356):
        top = int(drawn[x])
        if top < 12:
            continue
        differs = np.abs(P[top - 4:top + 70, x] - P[top - 8, x]).max(axis=1)
        sharp = (differs > 0.12) | (differs - np.concatenate([differs[:3], differs[:-3]]) > 0.06)
        if sharp.any():
            skyline[x] = max(top, top - 4 + int(np.argmax(sharp)))
    skyline = np.maximum(drawn, ndi.median_filter(skyline, size=5))        # (no column on its own)
    for x in range(0, 1356):
        land[drawn[x]:skyline[x], x] = False

    # ---- sky by its look: pale and bright, the glare round the sun, or the grey of a cloud's shaded side
    pale = ((SAT < 0.45) & (VAL > 0.75)) | ((VAL > 0.93) & (SAT < 0.62))
    grey = (SAT < 0.30) & (VAL > 0.70)
    skylike = ndi.binary_opening(pale | grey, iterations=1)

    # ---- the tree at the top left: its wood (held still) by the brown of its bark, the rest of it leaves
    tree_zone = poly([(0, 0), (1240, 0), (1240, 135), (700, 150), (300, 150), (215, 215), (215, 480), (0, 480)])
    bark = tree_zone & ~pale & (HUE < 31.5) & (SAT > 0.5) & (VAL < 0.62)
    bark = pieces(ndi.binary_opening(bark, iterations=3))
    wood = ndi.binary_fill_holes(ndi.binary_closing(bark, iterations=5)) & tree_zone
    wood = ndi.binary_dilation(wood, iterations=2)
    tree = ndi.binary_opening(tree_zone & ~pale & ~wood, iterations=1)

    # ---- the bush at the left edge: against the sky down to the ridge, then in front of the hills
    bush_zone_sky = poly([(0, 470), (120, 470), (275, 620), (275, 808), (0, 808)])
    bush_low = poly([(0, 808), (140, 808), (212, 834), (248, 880), (254, 1000), (214, 1040), (120, 1062), (0, 1090)])
    # in front of the hills a leaf is dark, or lit through and deep orange; the hills in their haze are neither
    hazy = (VAL > 0.70) & (SAT < 0.72)
    bush_front = ndi.binary_closing(bush_low & ~hazy, iterations=4) & bush_low
    bush_front = without_holes(ndi.binary_opening(bush_front, iterations=2), 900)
    bush = (bush_zone_sky & ~pale) | bush_front

    # ---- the vines and the bougainvillea on the pergola: only what is plainly a leaf or a flower by its colour.
    # Marble in shade and the timber of the roof are orange and brown; a leaf is greener than either, a flower
    # pinker. (Measured on this picture: lit marble has hues 21 to 27, timber up to 31, leaves from 36 up.) The
    # outline is drawn well out into the clear sky, so no leaf of the fringe is left beyond it.
    pergola = poly([(1160, 640), (1160, 360), (1300, 262), (1480, 140), (1610, 20), (1636, 0), (2000, 0), (2000, 1000),
                    (1392, 1000), (1340, 760), (1334, 640)])
    roof = poly([(1600, 520), (1760, 330), (1900, 190), (2000, 150), (2000, 470), (1740, 470), (1700, 560)])  # dark timber
    green_leaf = (HUE >= 37) & (HUE < 150) & (SAT > 0.45) & (VAL > np.where(roof, 0.22, 0.10))
    flower = ((HUE > 315) | (HUE < 8)) & (SAT > 0.55) & (VAL > 0.25)
    # seen through the arches: the forest, the balustrade and the far columns, never to move
    through = (poly([(1484, 736), (1540, 736), (1540, 1000), (1484, 1000)]) |
               poly([(1626, 700), (1742, 700), (1742, 1000), (1626, 1000)]) |
               poly([(1876, 690), (2000, 690), (2000, 1000), (1876, 1000)]))
    vines = pergola & (green_leaf | (flower & ~roof)) & ~through
    vines = ndi.binary_opening(vines, iterations=1)
    vines = ndi.binary_closing(vines, iterations=3) & pergola & ~through
    vines = pieces(without_holes(vines, 300), least=400)

    # ---- the two shrubs behind the bench: inside a loose outline, what is leaf by its colour (the hills behind
    # them in their haze are oranger, the wall and the bench are stone, the cloth is pale)
    shrub_zone = poly([(462, 995), (462, 940), (500, 905), (560, 890), (640, 888), (700, 905), (740, 890), (800, 872),
                       (880, 868), (950, 880), (1000, 905), (1015, 950), (990, 962), (988, 992), (975, 1000), (975, 1050),
                       (955, 1080), (900, 1090), (862, 1075), (856, 1040), (712, 1030), (520, 1028), (492, 992)])
    shrubs = shrub_zone & (HUE >= 33.5) & (HUE < 150) & (SAT > 0.4) & (VAL > 0.08)
    shrubs = ndi.binary_closing(ndi.binary_opening(shrubs, iterations=1), iterations=2) & shrub_zone
    shrubs = pieces(without_holes(shrubs, 200), least=150)

    # ---- the two olives by the terrace: their crowns, drawn round by hand inside their outlines (the forest behind
    # them is the same green, so colour cannot tell them apart; the stone post beside the right one is left out)
    olives = (poly([(984, 900), (996, 850), (1040, 822), (1100, 814), (1150, 826), (1186, 860), (1190, 900), (1160, 932),
                    (1100, 940), (1030, 936)]) |
              poly([(1232, 900), (1228, 870), (1245, 840), (1275, 820), (1310, 818), (1338, 835), (1346, 865), (1340, 895),
                    (1322, 905), (1322, 925), (1300, 940), (1262, 938), (1240, 925)]))

    foliage = {'tree': tree, 'bush': bush, 'vines': vines, 'shrubs': shrubs, 'olives': olives}
    leaves = np.zeros((H, W), bool)
    for m in foliage.values():
        leaves |= m

    # ---- open sky: above the land, and not the tree, the bush or anything of the pergola. By the pergola it must
    # also look like sky. Left of the first arch there is no stone, only the hanging strands, and anything as bright
    # and as little coloured as a cloud is sky or cloud (measured: the clouds stay under 0.54 in saturation, above
    # 0.74 in brightness; a lit leaf is more coloured). Among the stone only what is plainly sky counts, and only if
    # it reaches the open sky: a highlight on the marble is as pale as the sky, but shut in by stone.
    no_stone = box(1100, 150, 1385, 640)
    cloudlike = (SAT < 0.56) & (VAL > 0.70)
    zone = pergola | no_stone
    outside = ~land & ~wood & ~leaves & ~zone
    inside = zone & ~land & ~wood & ~leaves & np.where(no_stone, skylike | cloudlike, skylike)
    lab, _ = ndi.label(outside | ndi.binary_opening(inside, iterations=1))
    sky = np.isin(lab, np.unique(lab[outside])) & (lab > 0)

    # ---- the map
    allowed = leaves | sky
    # a leaf cut by the picture's edge is held there (there is nothing beyond the edge to bring in)
    xs = np.minimum(np.arange(W), W - 1 - np.arange(W))[None, :].astype(np.float32)
    ys = np.minimum(np.arange(H), H - 1 - np.arange(H))[:, None].astype(np.float32)
    free = np.clip(np.minimum(ndi.distance_transform_edt(allowed), np.minimum(xs, ys)) - MARGIN, 0, None)
    # Each plant takes its share, and what is round it a share that falls away with the distance: the sky just
    # round a leaf goes with the leaf, so its outline moves over the sky and is not cut by it.
    amount = np.zeros((H, W), np.float32)
    for name, m in foliage.items():
        if m.any():
            amount = np.maximum(amount, PLANTS[name] - ndi.distance_transform_edt(~m) * LEASH / CARRY)
    limit = np.minimum(amount, free * LEASH / CARRY) * allowed
    red = cv2.GaussianBlur(limit.astype(np.float32), (0, 0), 3.0)        # level across a leaf
    red = np.minimum(red, limit) * allowed                               # and never past what holds it

    # Open sky, exact to the outline of whatever stands in front of it.
    green = cv2.GaussianBlur(ndi.binary_erosion(sky, iterations=2).astype(np.float32), (0, 0), 1.2)

    # The sun's rays: full in the sky; over the far hills, fainter, and fading out as the land comes nearer (by how
    # far below the skyline a place is); none on anything near.
    depth = np.arange(H)[:, None] - np.concatenate([skyline, np.full(W - len(skyline), H)])[None, :]
    across = np.clip((np.arange(W) - 100) / 60.0, 0, 1) * np.clip((1010 - np.arange(W)) / 60.0, 0, 1)
    hills = 0.6 * np.clip(1 - depth / 130.0, 0, 1) * across[None, :] * (land & ~leaves & (depth >= 0))
    blue = np.clip(cv2.GaussianBlur(np.where(sky, 1.0, hills).astype(np.float32), (0, 0), 2.0), 0, 1)
    blue = np.where(leaves | wood, np.minimum(blue, green), blue)

    return SimpleNamespace(P8=P8, P=P, land=land, wood=wood, foliage=foliage, leaves=leaves, sky=sky, allowed=allowed,
                           red=red, green=green, blue=blue)


def belt_of_clouds(scene):
    """Takes the picture's clouds off its sky. Returns what they add (the belt, for the rows the clouds cross)."""
    P, sky = scene.P.astype(np.float64), scene.sky
    # Where the picture's clouds are, loosely: the rows they cross, from the first wisp to the pergola (by the
    # hanging strands only as far as the sky is still open: in the pockets between them there is too little clear
    # sky round a place to tell what is cloud).
    loose = (box(730, ROWS[0], 1440, 400) | box(730, 400, 1300, 520) | box(730, 520, 1280, ROWS[1])) & sky

    def clouds_in(over, least, grow):
        """The clouds: where the picture differs from the sky under it by more than the sky's own grain."""
        strength = cv2.GaussianBlur(np.abs(over).max(axis=2).astype(np.float32), (0, 0), 2.0)
        found = ndi.binary_opening((strength > least) & loose, iterations=1)
        return ndi.binary_dilation(found, iterations=grow) & loose

    # A first sky from all round the area; the plain clouds found against it; then a truer sky from close round
    # those, against which the faint ones show too.
    first = smooth_fill(P, loose, sky & ~loose)
    plain = clouds_in(P - first, 0.035, 18)
    second = smooth_fill(P, plain, sky & ~plain)
    cloud = clouds_in(P - second, 0.014, 12) | plain
    bare = smooth_fill(P, cloud, sky & ~cloud)
    adds = np.where(cloud[..., None], P - bare, 0.0)

    # The belt: the clouds where they stand, their ends carried on softly behind the pergola (where the picture
    # hides them), and the same clouds once more, smaller, in the part of the belt that starts out of sight, so the
    # sky is not left empty when the first ones have gone by.
    seen = ndi.binary_erosion(sky, iterations=2)            # a leaf's rim is half leaf: not sky to take a cloud from
    have = (cloud & seen).astype(np.float32)
    soft = 16.0
    carried = cv2.GaussianBlur((adds * have[..., None]).astype(np.float32), (0, 0), soft)
    weight = cv2.GaussianBlur(have, (0, 0), soft)
    away = ndi.distance_transform_edt(~(cloud & seen))
    beyond = (carried / np.maximum(weight, 1e-3)[..., None]) * (np.clip(weight * 6, 0, 1) * np.exp(-away / 50.0))[..., None]
    # Up to a leaf the cloud passes over into its carried-on end within a few pixels, so no outline of the leaves
    # is left in the cloud when it has moved out from behind them.
    inward = np.clip(ndi.distance_transform_edt(seen) / 12.0, 0, 1)[..., None]
    belt = np.where(seen[..., None], inward * adds + (1 - inward) * beyond, beyond).astype(np.float32)
    belt[:ROWS[0]] = 0
    belt[ROWS[1]:] = 0
    belt[:, :700] = 0                                         # nothing at the left: the clouds are all at the right
    top = np.clip((np.arange(H) - ROWS[0]) / 10.0, 0, 1) * np.clip((ROWS[1] - 1 - np.arange(H)) / 10.0, 0, 1)
    belt *= np.where(sky, 1.0, top[:, None])[..., None]       # (the carried-on ends fade at the belt's top and bottom)

    # The second lot: the first, a little smaller, set down where the pergola hides the belt.
    x0, x1 = 740, 1330
    first_lot = belt[ROWS[0]:ROWS[1], x0:x1]
    fade = np.clip(np.minimum(np.arange(x1 - x0) / 40.0, (x1 - x0 - 1 - np.arange(x1 - x0)) / 40.0), 0, 1)[None, :, None]
    small = cv2.resize(first_lot * fade, None, fx=0.9, fy=0.86, interpolation=cv2.INTER_AREA)
    sx, sy = 1452, ROWS[0] + 34
    room = belt[sy:sy + small.shape[0], sx:sx + small.shape[1]]
    assert room.shape == small.shape, (room.shape, small.shape)
    # only where the picture hides the belt, well clear of any open sky, and not over what the first lot left there
    clear = ndi.distance_transform_edt(~ndi.binary_dilation(sky, iterations=3))[sy:sy + small.shape[0], sx:sx + small.shape[1]]
    room += small * (np.clip(clear / 24.0, 0, 1) * np.clip(1 - np.abs(room).max(axis=2) * 40, 0, 1))[..., None]
    return SimpleNamespace(belt=belt[ROWS[0]:ROWS[1]], cloud=cloud, bare=bare)


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    public = os.path.join(here, '..', '..', 'public', 'images', 'lyceo')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('picture', nargs='?', default=os.path.join(public, 'landing', '01_cover_terrace_at_sunset_2x.webp'))
    ap.add_argument('out', nargs='?', default=os.path.join(public, 'derived'))
    ap.add_argument('--check', metavar='DIR', help='also write the marked areas over the picture, to look at')
    args = ap.parse_args()

    scene = read(args.picture)
    for name, m in scene.foliage.items():
        print(f'{name:7s} {int(m.sum()):7d} pixels   carried up to {float(scene.red[m].max()) * CARRY:4.1f}, on average {float(scene.red[m].mean()) * CARRY:4.1f}')
    still = ~scene.allowed
    gy, gx = np.gradient(scene.red * CARRY)
    print('steepest change of the carried distance from one pixel to the next:', round(float(np.hypot(gx, gy).max()), 2), '(under 1: nothing folds over)')

    # The map, at half size. Its red is whole numbers of 255ths; anything under half of one is nothing.
    rgb = np.clip(np.stack([scene.red, scene.green, scene.blue], axis=-1), 0, 1).astype(np.float32)
    small = cv2.resize(rgb, (1000, 648), interpolation=cv2.INTER_AREA)
    small8 = (small * 255 + 0.5).astype(np.uint8)
    small8[..., 0][small[..., 0] * 255 < 0.5] = 0
    motion = os.path.join(args.out, 'cover-motion.webp')
    Image.fromarray(small8).save(motion, lossless=True, quality=100, method=6)
    # Read back the way the scene reads it (stretched smoothly over the picture): still nothing on what is still?
    back = cv2.resize(np.asarray(Image.open(motion).convert('RGB')), (W, H), interpolation=cv2.INTER_LINEAR)
    worst = int(back[..., 0][still].max())
    print('as the scene reads the map, red on anything that must stay still:', worst)
    assert worst == 0, 'the map would move something that must stay still'
    for name, m in (('the tree\'s wood', scene.wood), ('the land', scene.land & ~scene.leaves)):
        assert int(back[..., 0][m].max()) == 0, name

    clouds = belt_of_clouds(scene)
    print(f'clouds: {int(clouds.cloud.sum())} pixels of sky; they add between {float(clouds.belt.min()):+.3f} and {float(clouds.belt.max()):+.3f}')
    assert clouds.belt.min() > -LOW and clouds.belt.max() < 1 - LOW
    belt8 = np.clip((clouds.belt + LOW) * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(belt8).save(os.path.join(args.out, 'cover-clouds.webp'), lossless=True, quality=100, method=6)
    print('written:', motion, 'and', os.path.join(args.out, 'cover-clouds.webp'))

    if args.check:
        os.makedirs(args.check, exist_ok=True)
        marked = scene.P8.astype(np.float32)

        def tint(m, colour, part=0.6):
            marked[m] = marked[m] * (1 - part) + np.array(colour, np.float32) * part

        tint(scene.sky, (60, 120, 255), 0.35)
        tint(scene.wood, (0, 0, 0))
        for name, colour in (('tree', (255, 40, 40)), ('bush', (255, 140, 0)), ('vines', (255, 0, 200)), ('shrubs', (0, 220, 120)), ('olives', (0, 200, 220))):
            tint(scene.foliage[name], colour)
        Image.fromarray(marked.astype(np.uint8)).save(os.path.join(args.check, 'areas.jpg'), quality=90)
        carried = scene.P8.astype(np.float32) * 0.45
        carried[..., 0] += scene.red * 255 * 0.9
        carried[..., 2] += scene.green * 110
        carried[..., 1] += scene.blue * 40
        Image.fromarray(np.clip(carried, 0, 255).astype(np.uint8)).save(os.path.join(args.check, 'map.jpg'), quality=90)
        without = np.where(clouds.cloud[..., None], clouds.bare, scene.P)
        Image.fromarray(np.clip(without * 255 + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(args.check, 'sky-without-clouds.jpg'), quality=90)


if __name__ == '__main__':
    main()
