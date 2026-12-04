#!/usr/bin/env python3
"""
The mark of Lyceo's logo, a laurel wreath round an Ionic column, taken from the cover the founder delivered, where
it is drawn into the picture (there is no drawing of it on its own yet).

In that picture the mark is about 270 x 200 pixels of an image enlarged four times, so its edges are soft. This
reads how much of each pixel is the mark's green, enlarges that smoothly and follows the half-way line with curves
(potrace's method). The wreath and the capital keep the outline found that way. The neck and the shaft, which are
plain bars, are set down as the straight bars they measure, since a traced straight line wavers.

  python3 scripts/art/logo_mark.py <the cover as delivered.png> [check.svg]

prints the size of the drawing and its path, which app/components/LyceoMark.tsx holds. An art-preparation tool, run
by hand; it needs numpy, opencv-python, Pillow and potracer. A drawing of the logo from its author would replace
both this and the path.
"""
import sys
import numpy as np, cv2
from PIL import Image
import potrace

Image.MAX_IMAGE_PIXELS = None
UNITS = 480          # the drawing's width; coordinates are whole numbers of these
UP = 4


def outline(shape):
    """Curves round a shape, as potrace finds them: (start, segments)."""
    return potrace.Bitmap(~shape).trace(turdsize=int(12 * UP * UP / 4), alphamax=1.1, opticurve=True, opttolerance=0.8)


def main():
    im = Image.open(sys.argv[1]).convert('RGB')
    s = im.size[0] / 2000.0
    # the mark, without the name beside it (in the picture at 2000 wide: x 216 to 318, y 114 to 202)
    rgb = np.asarray(im.crop(tuple(int(round(v * s)) for v in (216, 114, 318, 202)))).astype(np.float32) / 255
    h, w = rgb.shape[:2]
    # The sky behind is smooth: take it from the border of the crop. The mark's green is the darkest colour there.
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    border = np.concatenate([lum[:6].ravel(), lum[-6:].ravel(), lum[:, :6].ravel(), lum[:, -6:].ravel()])
    sky, ink = float(np.median(border)), float(np.percentile(lum, 1.0))
    part = np.clip((sky - lum) / (sky - ink), 0, 1)
    big = cv2.GaussianBlur(cv2.resize(part, (w * UP, h * UP), interpolation=cv2.INTER_CUBIC), (0, 0), 1.2 * UP / 2)
    shape = big > 0.5
    n, lab, stats, _ = cv2.connectedComponentsWithStats(shape.astype(np.uint8), connectivity=8)
    pieces = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= 60 * UP * UP / 4]     # specks are not the mark
    shape = np.isin(lab, pieces)
    ys, xs = np.nonzero(shape)
    x0, y0 = xs.min(), ys.min()
    shape = shape[y0:ys.max() + 1, x0:xs.max() + 1]
    lab = lab[y0:ys.max() + 1, x0:xs.max() + 1]
    H, W = shape.shape
    k = UNITS / W
    q = lambda v: str(int(round(v * k)))

    # The plain bars: the pieces in the middle that are not the capital (which is the widest of them).
    middle = [i for i in pieces if abs((stats[i, cv2.CC_STAT_LEFT] - x0 + stats[i, cv2.CC_STAT_WIDTH] / 2) / W - 0.5) < 0.08
              and stats[i, cv2.CC_STAT_WIDTH] < 0.6 * W and stats[i, cv2.CC_STAT_HEIGHT] < 0.8 * H]
    middle.sort(key=lambda i: stats[i, cv2.CC_STAT_TOP])
    capital, bars = middle[0], middle[1:]
    assert len(bars) == 2, f'expected the neck and the shaft under the capital, found {len(bars)} pieces'
    neck, shaft = bars
    rounded = shape & ~np.isin(lab, bars)

    path = []
    for curve in outline(rounded):
        d = [f'M{q(curve.start_point.x)} {q(curve.start_point.y)}']
        for seg in curve.segments:
            if seg.is_corner:
                d.append(f'L{q(seg.c.x)} {q(seg.c.y)}L{q(seg.end_point.x)} {q(seg.end_point.y)}')
            else:
                d.append(f'C{q(seg.c1.x)} {q(seg.c1.y)} {q(seg.c2.x)} {q(seg.c2.y)} {q(seg.end_point.x)} {q(seg.end_point.y)}')
        path.append(''.join(d) + 'Z')

    def box(i):
        m = lab == i
        cols = np.nonzero(m.any(axis=0))[0]; rows = np.nonzero(m.any(axis=1))[0]
        # the sides as most rows and columns have them (a corner's rounding is not the side)
        left = np.median([np.nonzero(r)[0].min() for r in m[rows.min():rows.max() + 1] if r.any()])
        right = np.median([np.nonzero(r)[0].max() + 1 for r in m[rows.min():rows.max() + 1] if r.any()])
        top = np.median([np.nonzero(c)[0].min() for c in m[:, cols.min():cols.max() + 1].T if c.any()])
        bottom = np.median([np.nonzero(c)[0].max() + 1 for c in m[:, cols.min():cols.max() + 1].T if c.any()])
        return left, top, right, bottom, m

    # the neck: one bar
    l, t, r, b, _ = box(neck)
    path.append(f'M{q(l)} {q(t)}H{q(r)}V{q(b)}H{q(l)}Z')
    # the shaft: four flutes joined along the top, open at the foot
    l, t, r, b, m = box(shaft)
    low = m[int(t + (b - t) * 0.5):int(t + (b - t) * 0.9), int(l):int(r)]
    filled = low.mean(axis=0) > 0.5
    edges = np.flatnonzero(np.diff(np.concatenate([[0], filled.astype(int), [0]])))
    flutes = [(l + a, l + c) for a, c in zip(edges[::2], edges[1::2])]
    assert len(flutes) == 4, f'expected four flutes, found {len(flutes)}'
    # (measured, they differ by a pixel or two from one to the next: set them evenly across the same width)
    wide = float(np.median([c - a for a, c in flutes]))
    step = (flutes[3][1] - flutes[0][0] - wide) / 3
    flutes = [(flutes[0][0] + i * step, flutes[0][0] + i * step + wide) for i in range(4)]
    # where the gaps between them begin, below the band that joins them
    gaps = [(flutes[i][1], flutes[i + 1][0]) for i in range(3)]
    starts = []
    for a, c in gaps:
        col = m[int(t):int(b), int(round((a + c) / 2))]
        starts.append(t + np.nonzero(~col)[0].min())
    band = float(np.median(starts))
    d = [f'M{q(flutes[0][0])} {q(t)}H{q(flutes[3][1])}V{q(b)}H{q(flutes[3][0])}V{q(band)}']
    for i in (2, 1, 0):
        d.append(f'H{q(flutes[i][1])}V{q(b)}H{q(flutes[i][0])}' + (f'V{q(band)}' if i else ''))
    path.append(''.join(d) + 'Z')

    d = ''.join(path)
    height = int(round(H * k))
    print(f'the mark in the picture: {W / UP:.0f} x {H / UP:.0f} pixels')
    print(f'viewBox 0 0 {UNITS} {height}')
    print(f'path ({len(d)} characters):')
    print(d)
    if len(sys.argv) > 2:
        open(sys.argv[2], 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {UNITS} {height}"><path fill="#1e321d" d="{d}"/></svg>\n')


if __name__ == '__main__':
    main()
