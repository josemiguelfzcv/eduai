#!/usr/bin/env python3
"""
The landing's cover without its lettering. The picture the founder delivered is a design of the whole page: it has
the logo, the menu, the headline and the buttons drawn into it. The page puts its own, real words and controls on
the picture, so this takes the drawn ones out and fills where they stood from the sky round them.

Nothing is generated. Each place is a smooth carrying-across of the sky at its edges (each pixel the mean of its
neighbours: the solution of Laplace's equation there, which can never go lighter or darker than its surroundings),
and the filled places get the same faint grain the sky has, so they do not look wiped. Under the two buttons, which
are wide and low, the sky is carried more sideways than up and down.

  python3 scripts/art/cover_plate.py <the cover as delivered.png> [out dir]

writes 01_cover_terrace_at_sunset_2x.webp (3336 x 2164) and 01_cover_terrace_at_sunset.webp (1668 x 1082), to
public/images/lyceo/landing by default. scripts/art/cover_scene.py then reads what moves from the larger one.

The shapes below are where the lettering stands in that design, in the pixels of a copy 2000 wide: another design
needs its own. An art-preparation tool, run by hand; it needs numpy, scipy, opencv-python and Pillow.
"""
import argparse
import os

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

Image.MAX_IMAGE_PIXELS = None
W, H = 3336, 2164
K = W / 2000.0

# (what it is, its box, how far the box is grown, the radius of its corners or None for a pill, how much more the
# sky is carried sideways than up and down)
LETTERING = [
    ('mark and wordmark', (222, 121, 476, 196), 7, 14, 1.0),
    ('menu', (646, 138, 1246, 181), 7, 14, 1.0),
    ('log in', (1324, 133, 1474, 187), 9, None, 1.0),
    ('kicker', (242, 270, 634, 297), 7, 10, 1.0),
    ('rule', (242, 334, 350, 346), 7, 8, 1.0),
    ('headline', (240, 364, 714, 566), 9, 18, 1.0),
    ('two lines', (240, 600, 808, 685), 8, 14, 1.0),
    ('get started', (240, 727, 566, 793), 14, None, 9.0),
    ('explore', (592, 727, 857, 793), 9, None, 9.0),
]


def rounded(box, grow, radius, yy, xx):
    x0, y0, x1, y1 = [v * K for v in (box[0] - grow, box[1] - grow, box[2] + grow, box[3] + grow)]
    r = (y1 - y0) / 2 if radius is None else min(radius * K, (y1 - y0) / 2, (x1 - x0) / 2)
    cx = np.clip(xx, x0 + r, x1 - r)
    cy = np.clip(yy, y0 + r, y1 - r)
    return ((xx - cx) ** 2 + (yy - cy) ** 2) <= r * r


def carry_across(region, hole, sideways):
    """Solves sideways * u_xx + u_yy = 0 inside the hole, with the picture at its edge."""
    idx = -np.ones(hole.shape, np.int64)
    n = int(hole.sum())
    idx[hole] = np.arange(n)
    ys, xs = np.nonzero(hole)
    rows, cols, vals = [np.arange(n)], [np.arange(n)], [np.full(n, 2.0 * sideways + 2.0)]
    rhs = np.zeros((n, 3))
    for dy, dx, weight in ((0, -1, sideways), (0, 1, sideways), (-1, 0, 1.0), (1, 0, 1.0)):
        ny, nx = ys + dy, xs + dx
        inside = hole[ny, nx]
        rows.append(np.arange(n)[inside])
        cols.append(idx[ny[inside], nx[inside]])
        vals.append(np.full(int(inside.sum()), -weight))
        rhs[~inside] += weight * region[ny[~inside], nx[~inside]]
    A = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(n, n)).tocsc()
    out = region.copy()
    out[hole] = np.stack([spsolve(A, rhs[:, c]) for c in range(3)], axis=1)
    return out


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('design')
    ap.add_argument('out', nargs='?', default=os.path.join(here, '..', '..', 'public', 'images', 'lyceo', 'landing'))
    args = ap.parse_args()

    design = np.asarray(Image.open(args.design).convert('RGB').resize((W, H), Image.LANCZOS)).astype(np.float64) / 255.0
    yy, xx = np.mgrid[0:H, 0:W]
    plate = design.copy()
    taken = np.zeros((H, W), bool)
    for name, box, grow, radius, sideways in LETTERING:
        hole = rounded(box, grow, radius, yy, xx)
        ys, xs = np.nonzero(hole)
        y0, y1, x0, x1 = ys.min() - 4, ys.max() + 5, xs.min() - 4, xs.max() + 5
        plate[y0:y1, x0:x1] = carry_across(plate[y0:y1, x0:x1], hole[y0:y1, x0:x1], sideways)
        taken |= hole
        print(f'{name}: {int(hole.sum())} pixels')

    # The sky round the lettering carries a faint grain: measure it there and give the filled places the same.
    ring = ndi.binary_dilation(taken, iterations=int(14 * K)) & ~ndi.binary_dilation(taken, iterations=int(4 * K))
    fine = design - cv2.GaussianBlur(design, (0, 0), 1.6)
    sigma = float(fine[ring].std())
    grain = cv2.GaussianBlur(np.random.default_rng(7).normal(0, 1, plate.shape), (0, 0), 0.8)
    grain *= sigma / grain.std()
    plate = plate + grain * cv2.GaussianBlur(taken.astype(np.float64), (0, 0), 2.0)[..., None]
    print(f'grain: {sigma * 255:.2f} levels')

    large = Image.fromarray(np.clip(plate * 255 + 0.5, 0, 255).astype(np.uint8))
    large.save(os.path.join(args.out, '01_cover_terrace_at_sunset_2x.webp'), 'WEBP', quality=86, method=6)
    large.resize((W // 2, H // 2), Image.LANCZOS).save(os.path.join(args.out, '01_cover_terrace_at_sunset.webp'), 'WEBP', quality=86, method=6)
    print('written to', args.out)


if __name__ == '__main__':
    main()
