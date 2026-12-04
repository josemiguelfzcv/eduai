#!/usr/bin/env python3
"""
Prepares the two approved props of the Tree of Knowledge's cinematic scene for the browser. Nothing is repainted:
each is cut to its own outline (the transparency it came with), made the size it is shown at, and re-encoded.

  medallion.webp     the approved medallion (a travertine face in an antique brass rim), in a square
  medallion.json     where its stone face is inside that square, so a state's material and an engraving can be laid
                     on the face and only the face
  frond.webp         the approved hanging foliage
  frond-soft.webp    the same, small and out of focus: a frond right by the lens, and the leaves the camera passes
                     through between the two views

  python3 scripts/art/tree_props.py <medallion.png> <foliage.png> <out dir>

then the pictures go to public/images/lyceo/tree/props/ and the numbers in medallion.json to MEDALLION in
app/lib/knowledge-tree/plate.ts.

An art-preparation tool, run by hand when an approved prop changes: not part of the app, its build or its tests.
It needs numpy, opencv-python and Pillow.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

MEDALLION_SIDE = 384
FROND_WIDTH = 760
FROND_SOFT_WIDTH = 420


def cut(rgba, pad=0):
    """The picture cut to what isn't transparent."""
    ys, xs = np.where(rgba[..., 3] > 8)
    x0, x1, y0, y1 = max(0, xs.min() - pad), xs.max() + 1 + pad, max(0, ys.min() - pad), ys.max() + 1 + pad
    return rgba[y0:y1, x0:x1], (int(x0), int(y0))


def premultiplied_resize(rgba, size):
    """Resized without the colour of transparent pixels bleeding into the edges."""
    f = rgba.astype(np.float32) / 255.0
    f[..., :3] *= f[..., 3:4]
    f = cv2.resize(f, size, interpolation=cv2.INTER_AREA)
    a = np.clip(f[..., 3:4], 1e-4, 1)
    f[..., :3] = np.where(f[..., 3:4] > 1e-3, f[..., :3] / a, 0)
    return np.clip(f * 255.0 + 0.5, 0, 255).astype(np.uint8)


def medallion(path, out):
    rgba = np.asarray(Image.open(path).convert("RGBA")).copy()
    alpha = rgba[..., 3]
    ys, xs = np.where(alpha > 128)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()) + 1, int(ys.min()), int(ys.max()) + 1
    side = max(x1 - x0, y1 - y0)
    # A square around its outline, the outline in the middle.
    ox = x0 - (side - (x1 - x0)) // 2
    oy = y0 - (side - (y1 - y0)) // 2
    square = np.zeros((side, side, 4), np.uint8)
    sy0, sx0 = max(0, oy), max(0, ox)
    part = rgba[sy0 : oy + side, sx0 : ox + side]
    square[sy0 - oy : sy0 - oy + part.shape[0], sx0 - ox : sx0 - ox + part.shape[1]] = part

    # Its stone face: pale and unsaturated, where the brass around it is not.
    rgb = np.ascontiguousarray(rgba[..., :3])
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    stone = ((alpha > 200) & (hsv[..., 1] < 115) & (lab[..., 2] - 128 < 28) & (lab[..., 0] > 120)).astype(np.uint8)
    stone = cv2.morphologyEx(stone, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    stone = cv2.morphologyEx(stone, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
    n, labels, stats, _ = cv2.connectedComponentsWithStats(stone)
    face = (labels == 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
    face = cv2.morphologyEx(face, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))
    contours, _ = cv2.findContours(face, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    (fx, fy), (d1, d2), angle = cv2.fitEllipse(max(contours, key=cv2.contourArea))
    # fitEllipse gives its two diameters and the angle of the first: say it as width, height and a small turn.
    turn = angle if angle <= 90 else angle - 180
    if abs(turn) > 45:
        d1, d2, turn = d2, d1, turn - 90 if turn > 0 else turn + 90

    small = premultiplied_resize(square, (MEDALLION_SIDE, MEDALLION_SIDE))
    Image.fromarray(small, "RGBA").save(os.path.join(out, "medallion.webp"), "WEBP", quality=92, method=6)
    measured = {
        "side": MEDALLION_SIDE,
        # All as shares of the square's side.
        "face": {
            "cx": round((fx - ox) / side, 4),
            "cy": round((fy - oy) / side, 4),
            "rx": round(d1 / 2 / side, 4),
            "ry": round(d2 / 2 / side, 4),
            "turn": round(float(turn), 1),
        },
        "outline": {"x": round((x0 - ox) / side, 4), "y": round((y0 - oy) / side, 4), "width": round((x1 - x0) / side, 4), "height": round((y1 - y0) / side, 4)},
    }
    with open(os.path.join(out, "medallion.json"), "w") as f:
        json.dump(measured, f, indent=2)
        f.write("\n")
    return measured


def frond(path, out):
    rgba = np.asarray(Image.open(path).convert("RGBA")).copy()
    rgba, _ = cut(rgba, pad=6)
    h, w = rgba.shape[:2]
    size = (FROND_WIDTH, round(h * FROND_WIDTH / w))
    Image.fromarray(premultiplied_resize(rgba, size), "RGBA").save(os.path.join(out, "frond.webp"), "WEBP", quality=88, method=6)
    # Out of focus: blurred while its colour is still weighted by its transparency, so no pale fringe appears.
    soft_size = (FROND_SOFT_WIDTH, round(h * FROND_SOFT_WIDTH / w))
    f = cv2.resize(rgba, soft_size, interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    f[..., :3] *= f[..., 3:4]
    f = cv2.GaussianBlur(f, (0, 0), 5.0)
    a = np.clip(f[..., 3:4], 1e-4, 1)
    f[..., :3] = np.where(f[..., 3:4] > 1e-3, f[..., :3] / a, 0)
    soft = np.clip(f * 255.0 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(soft, "RGBA").save(os.path.join(out, "frond-soft.webp"), "WEBP", quality=80, method=6)
    return {"frond": {"width": size[0], "height": size[1]}, "soft": {"width": soft_size[0], "height": soft_size[1]}}


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    out = sys.argv[3]
    os.makedirs(out, exist_ok=True)
    print(json.dumps(medallion(sys.argv[1], out)))
    print(json.dumps(frond(sys.argv[2], out)))
    for f in sorted(os.listdir(out)):
        print(f"{os.path.getsize(os.path.join(out, f)):9d}  {f}")


if __name__ == "__main__":
    main()
