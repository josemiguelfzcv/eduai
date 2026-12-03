#!/usr/bin/env python3
"""
Derives, from the approved Lyceum olive picture, everything the Tree of Knowledge's cinematic scene needs to treat
that one picture as a place with depth:

  plate.webp        the approved picture itself, re-encoded (nothing repainted, nothing cut)
  maps.png          R: how near each pixel is (a depth estimate), G: how much it sways (foliage), B: where light shafts are
  occlusion.webp    alpha = what a medallion may show through: clear where foliage hangs in front of its limb
  surface.webp      alpha = the bark, where a medallion's shadow can fall
  light.webp        the picture's own light, blurred: laid over each medallion so the scene's light crosses it too
  energy-*.webp     per limb: the bark's own grooves along that limb and its strand of the trunk, as the path the
                    golden light takes
  scene.json        where the limbs run, where medallions sit on them and how they face, the pedestal's face, the sun

Every position is measured on the picture. Nothing here invents wood, leaves or light that the picture doesn't have.

  python3 scripts/art/tree_plate_maps.py <approved.png> <out dir> --depth <depth.npy | depth model .onnx> [--debug check.jpg]

then the pictures go to public/images/lyceo/tree/olive/ and scene.json to app/lib/knowledge-tree/plate/olive.json.

It is an art-preparation tool, run by hand when the approved picture changes: not part of the app, its build or
its tests. It needs numpy, opencv-python and Pillow; and, only to estimate depth, onnxruntime with Depth Anything V2
*Small* (Apache-2.0; the Base and Large weights are non-commercial and must not be used here):
https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vits_dynamic.onnx
The estimate runs on this machine; no service is called.

What a person marks by eye is in SUN, TRUNK, LIMBS and PEDESTAL below, in pixels of a 1672 x 941 picture. A larger
picture of the same composition needs those numbers scaled with it, and nothing else changed.
"""
import argparse
import json
import math
import os

import cv2
import numpy as np
from PIL import Image

# ---------------------------------------------------------------------------------------------------------------
# What a person marked on the picture, by eye: roughly where each limb runs (the script then centres each line on
# the bark), where a medallion sits on it, and where smaller ones sit along it. Pixels of the approved picture.
# ---------------------------------------------------------------------------------------------------------------

SUN = (385, 292)

# The whole trunk, from the roots up to where the limbs leave it: the golden light climbs all of it.
TRUNK = {"path": [(1085, 668), (1090, 600), (1085, 520), (1070, 440), (1062, 370), (1068, 318)], "width": 330}

# Limbs in the order they are taken as a course grows: the first area of a course takes the first limb. "trunk" is
# the strand of the trunk that feeds the limb, from the roots up: the way the golden light takes to reach it.
#
# Five limbs. The picture has a sixth thick one (upper left, from about (860, 336) up to (310, 55)); it is left
# free because the page's heading sits over that part of the picture.
LIMBS = [
    {
        "id": "crown",
        "trunk": [(1005, 655), (968, 560), (950, 480), (962, 410), (990, 352)],
        "path": [(1000, 345), (975, 280), (945, 225), (910, 165), (880, 110), (850, 55), (825, 10)],
        "subs": {"west": {"from": 4, "path": [(868, 96), (820, 66), (770, 62), (720, 72), (668, 96)]}},
        "anchor": {"at": (907, 160), "size": 74, "label": "right"},
        "slots": [
            {"at": (870, 92), "on": "main", "label": "right"},
            {"at": (738, 68), "on": "west", "label": "below"},
            {"at": (962, 255), "on": "main", "label": "left"},
        ],
    },
    {
        "id": "east-high",
        "trunk": [(1150, 648), (1196, 582), (1176, 520), (1112, 466), (1046, 430), (1022, 395), (1036, 356)],
        "path": [(1085, 322), (1140, 286), (1172, 240), (1192, 196), (1218, 150), (1252, 110), (1292, 80)],
        "subs": {},
        "anchor": {"at": (1192, 198), "size": 74, "label": "left"},
        "slots": [
            {"at": (1150, 274), "on": "main", "label": "left"},
            {"at": (1236, 126), "on": "main", "label": "left"},
            # Tucked between two leaves that hang in front of the limb: they cover its edges.
            {"at": (1300, 96), "on": "main", "label": "right", "size": 46},
        ],
    },
    {
        "id": "west",
        "trunk": [(985, 655), (972, 560), (940, 480), (900, 400), (862, 336), (806, 276)],
        "path": [(792, 264), (742, 250), (696, 254), (646, 276), (596, 298), (546, 284), (500, 256), (456, 237), (400, 226), (340, 216), (282, 209), (218, 207)],
        "subs": {},
        "anchor": {"at": (588, 294), "size": 74, "label": "below"},
        "slots": [
            {"at": (694, 254), "on": "main", "label": "above"},
            {"at": (470, 242), "on": "main", "label": "above"},
            {"at": (352, 217), "on": "main", "label": "below"},
        ],
    },
    {
        "id": "east",
        "trunk": [(1255, 648), (1226, 560), (1196, 482), (1162, 412)],
        "path": [(1150, 350), (1196, 306), (1250, 282), (1310, 273), (1360, 258), (1386, 222), (1396, 182), (1420, 150), (1460, 124)],
        "subs": {"far": {"from": 4, "path": [(1372, 256), (1430, 252), (1490, 240), (1545, 216), (1600, 207), (1650, 212)]}},
        "anchor": {"at": (1322, 272), "size": 74, "label": "below"},
        "slots": [
            {"at": (1396, 188), "on": "main", "label": "left"},
            {"at": (1474, 246), "on": "far", "label": "below"},
            {"at": (1582, 209), "on": "far", "label": "below"},
        ],
    },
    {
        "id": "west-low",
        "trunk": [(985, 655), (975, 560), (946, 492)],
        "path": [(905, 446), (850, 426), (800, 428), (750, 445), (700, 452), (655, 437), (600, 425), (548, 452)],
        "subs": {"hook": {"from": 4, "path": [(700, 456), (672, 486), (647, 516), (615, 545), (566, 560)]}},
        "anchor": {"at": (792, 428), "size": 74, "label": "below"},
        "slots": [
            {"at": (700, 452), "on": "main", "label": "above"},
            {"at": (612, 426), "on": "main", "label": "above"},
            {"at": (640, 522), "on": "hook", "label": "right"},
        ],
    },
]

# The pedestal's front face, between its two laurels: the lower edge of its cornice and the upper edge of its base,
# measured on the picture (they meet far to the left: the face recedes that way).
PEDESTAL = {
    "top": (838.0, -0.115),  # y at x = 600, slope
    "bottom": (933.0, -0.027),
    "x0": 640,
    "x1": 1082,
    "band": (0.22, 0.78),  # the share of the face's height the inscription takes
    "aspect": 8.2,  # width : height of that band on the stone itself (it is seen at an angle)
}

CHILD_SIZE = 44
LEG_WIDTH = 92
REF_DEPTH = 0.21


def smooth_poly(points, step=6.0):
    """A polyline through the points (Catmull-Rom), resampled every `step` pixels."""
    p = np.array(points, np.float32)
    if len(p) < 3:
        dense = np.linspace(p[0], p[-1], 40)
    else:
        ext = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
        out = []
        for i in range(1, len(ext) - 2):
            p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
            for t in np.linspace(0, 1, 24, endpoint=False):
                t2, t3 = t * t, t * t * t
                out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
        out.append(ext[-2])
        dense = np.array(out, np.float32)
    seg = np.linalg.norm(np.diff(dense, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(s[-1] / step) + 1)
    at = np.linspace(0, s[-1], n)
    return np.stack([np.interp(at, s, dense[:, 0]), np.interp(at, s, dense[:, 1])], axis=1).astype(np.float32)


def centre_on_bark(line, dist, reach=20):
    """Moves each point of a line across the limb to where the bark is widest around it; returns the line and widths."""
    out = []
    widths = []
    h, w = dist.shape
    for i, p in enumerate(line):
        a = line[max(0, i - 2)]
        b = line[min(len(line) - 1, i + 2)]
        t = b - a
        n = np.array([-t[1], t[0]], np.float32)
        n /= np.linalg.norm(n) + 1e-6
        best, best_v = p, -1.0
        for s in np.linspace(-reach, reach, 2 * reach + 1):
            q = p + n * s
            x, y = int(round(q[0])), int(round(q[1]))
            if 0 <= x < w and 0 <= y < h:
                v = dist[y, x] - abs(s) * 0.28  # prefer staying near the line that was marked
                if v > best_v:
                    best_v, best = v, q
        out.append(best)
        x, y = int(round(best[0])), int(round(best[1]))
        widths.append(2.0 * float(dist[min(h - 1, max(0, y)), min(w - 1, max(0, x))]))
    out = np.array(out, np.float32)
    k = np.ones(7, np.float32) / 7
    for c in range(2):
        padded = np.pad(out[:, c], 3, mode="edge")
        out[:, c] = np.convolve(padded, k, mode="valid")
    wd = np.convolve(np.pad(np.array(widths, np.float32), 3, mode="edge"), k, mode="valid")
    return out, wd


def nearest(line, at):
    d = np.linalg.norm(line - np.array(at, np.float32), axis=1)
    return int(np.argmin(d))


def path_d(points, digits=1):
    n = (lambda v: str(int(round(float(v))))) if digits == 0 else (lambda v: str(round(float(v), digits)))
    return "M" + " L".join(f"{n(x)} {n(y)}" for x, y in points)


def length(points):
    return float(np.linalg.norm(np.diff(np.array(points, np.float32), axis=0), axis=1).sum())


def tube_mask(shape, line, widths, scale=1.0, floor=14.0):
    """A soft mask around a line: 1 on it, falling to 0 at the limb's edge."""
    h, w = shape
    core = np.zeros((h, w), np.uint8)
    for i in range(len(line) - 1):
        r = max(floor, widths[i] * 0.5 * scale)
        cv2.line(core, tuple(np.round(line[i]).astype(int)), tuple(np.round(line[i + 1]).astype(int)), 255, int(max(1, round(2 * r))), cv2.LINE_AA)
    soft = cv2.GaussianBlur(core, (0, 0), 5).astype(np.float32) / 255.0
    return soft


def estimate_depth(img_bgr, model, size=(1022, 574)):
    import onnxruntime as ort

    rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
    x = cv2.resize(rgb, size, interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255.0
    x = (x - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
    session = ort.InferenceSession(model, providers=["CPUExecutionProvider"])
    y = session.run(None, {session.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[0]
    y = np.squeeze(y).astype(np.float32)
    return cv2.resize(y, (img_bgr.shape[1], img_bgr.shape[0]), interpolation=cv2.INTER_CUBIC)


def save_alpha_webp(path, alpha, rgb=(255, 255, 255), quality=90):
    a = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    h, w = a.shape
    out = np.zeros((h, w, 4), np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = rgb
    out[..., 3] = a
    Image.fromarray(out, "RGBA").save(path, "WEBP", quality=quality, method=6, exact=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("picture")
    ap.add_argument("out")
    ap.add_argument("--depth", required=True, help="a saved depth estimate (.npy) or the depth model (.onnx)")
    ap.add_argument("--debug", default=None, help="where to write a picture of what was measured")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    img = cv2.imread(args.picture)
    H, W = img.shape[:2]
    if args.depth.endswith(".onnx"):
        depth = estimate_depth(img, args.depth)
    else:
        depth = np.load(args.depth)
    depth = (depth - depth.min()) / (depth.max() - depth.min())  # 0 far … 1 nearest

    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV).astype(np.float32)
    L, a = lab[..., 0], lab[..., 1] - 128
    hue, sat = hsv[..., 0], hsv[..., 1]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    def clean(m, open_k, close_k):
        m = m.astype(np.uint8) * 255
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (open_k, open_k)))
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close_k, close_k)))
        return m > 0

    # The pedestal (stone, not wood): everything under its upper edge.
    slab = np.where(xx < 1300, 826 - 0.1464 * (xx - 417), 697 + 0.35 * (xx - 1300))
    pedestal = (yy > slab - 3) & (xx > 405)
    marble = (L > 150) & (sat < 135) & (a > 5)
    bark = clean((hue < 19.5) & (a > 5.0) & (sat > 120) & (L < 165) & ~marble & (depth > 0.09) & (depth < 0.5) & ~pedestal, 3, 7)
    foliage = clean((hue >= 19.5) & (hue < 70) & (sat > 55) & ~bark, 3, 3)
    sky = (L > 175) & (sat < 95) & (depth < 0.1)
    dist = cv2.distanceTransform(bark.astype(np.uint8), cv2.DIST_L2, 5)
    depth_soft = cv2.GaussianBlur(depth, (0, 0), 3)

    # ---- limbs: centre the marked lines on the bark ----
    trunk_line = smooth_poly(TRUNK["path"], 8)
    limbs = []
    for spec in LIMBS:
        main, main_w = centre_on_bark(smooth_poly(spec["path"]), dist)
        lines = {"main": (main, main_w)}
        forks = {}
        for name, sub in spec["subs"].items():
            line, wd = centre_on_bark(smooth_poly(sub["path"]), dist, reach=14)
            fork = nearest(main, line[0])
            lines[name] = (line, wd)
            forks[name] = fork
        leg = smooth_poly(list(spec["trunk"]) + [tuple(float(v) for v in main[0])])
        limbs.append({"spec": spec, "lines": lines, "forks": forks, "leg": leg})

    def describe(at, size, limb, on, floor=50.0, fit=0.98):
        """A medallion on a limb: its place on the bark, how large it reads there, how the bark faces under it."""
        line, wd = limb["lines"][on]
        i = nearest(line, at)
        x, y = float(line[i][0]), float(line[i][1])
        xi, yi = int(round(x)), int(round(y))
        r = max(12, int(size * 0.5))
        box = (slice(max(0, yi - r), yi + r), slice(max(0, xi - r), xi + r))
        d = float(depth_soft[yi, xi])
        # The bark's slope under it: a plane through the depth estimate of the bark it covers. Nearer on the right →
        # the bark faces left there, and the medallion with it.
        ys, xs = np.mgrid[max(0, yi - r) : min(H, yi + r), max(0, xi - r) : min(W, xi + r)]
        keep = bark[ys, xs] & (np.abs(depth_soft[ys, xs] - d) < 0.06) & (((xs - xi) ** 2 + (ys - yi) ** 2) <= r * r)
        gx = gy = 0.0
        if keep.sum() > 30:
            A = np.stack([(xs[keep] - xi).astype(np.float32), (ys[keep] - yi).astype(np.float32), np.ones(int(keep.sum()), np.float32)], axis=1)
            sol, *_ = np.linalg.lstsq(A, depth_soft[ys, xs][keep], rcond=None)
            gx, gy = float(sol[0]), float(sol[1])
        tilt = 900.0
        ry = float(np.clip(-math.degrees(math.atan(gx * tilt)), -18, 18))
        rx = float(np.clip(math.degrees(math.atan(gy * tilt)), -18, 18))
        # Perspective: nearer wood carries a larger medallion. And none is much wider than the limb it sits on.
        scale = float(np.clip((d / REF_DEPTH) ** 0.55, 0.78, 1.18))
        size = max(floor, min(size * scale, float(wd[i]) * fit))
        lum = float(L[box][bark[box]].mean() / 255.0) if bark[box].any() else float(L[box].mean() / 255.0)
        to_sun = np.array([SUN[0] - x, SUN[1] - y], np.float32)
        to_sun /= np.linalg.norm(to_sun) + 1e-6
        # Where its light comes from on screen: the sun's side, and from above (the picture is lit high from the left).
        light = to_sun * 0.6 + np.array([0.0, -0.8], np.float32)
        light /= np.linalg.norm(light) + 1e-6
        j0, j1 = max(0, i - 3), min(len(line) - 1, i + 3)
        heading = math.degrees(math.atan2(float(line[j1][1] - line[j0][1]), float(line[j1][0] - line[j0][0])))
        return {
            "x": round(x, 1),
            "y": round(y, 1),
            "size": round(size, 1),
            "depth": round(d, 4),
            "rx": round(rx, 1),
            "ry": round(ry, 1),
            "lit": round(lum, 3),
            "light": [round(float(light[0]), 3), round(float(light[1]), 3)],
            "width": round(float(wd[i]), 1),
            "heading": round(heading, 1),
            "index": i,
            "on": on,
        }

    def route(limb, on, index):
        """The way the light takes to a point of a limb: up its strand of the trunk, along the limb, then its fork."""
        main = limb["lines"]["main"][0]
        if on == "main":
            return np.vstack([limb["leg"][:-1], main[: index + 1]])
        line = limb["lines"][on][0]
        return np.vstack([limb["leg"][:-1], main[: limb["forks"][on] + 1], line[: index + 1]])

    # ---- occlusion: foliage nearer than the limb a medallion sits on hides it ----
    visible = np.ones((H, W), np.float32)
    scene_limbs = []
    energy_all = np.zeros((H, W), np.float32)

    # The bark's own grooves: the thin lines that are darker than the wood right beside them. The golden light is
    # drawn in these and nowhere else, so it follows the wood as the picture has it.
    Lb = cv2.GaussianBlur(L, (0, 0), 0.8)
    groove = np.clip((cv2.GaussianBlur(L, (0, 0), 2.6) - Lb - 3.0) / 14.0, 0, 1) ** 1.3
    bark_soft = cv2.GaussianBlur(bark.astype(np.float32), (0, 0), 1.2)

    def veins(tube):
        fine = groove * bark_soft * tube
        halo = cv2.GaussianBlur(fine, (0, 0), 3.0) * 0.9
        sheen = cv2.GaussianBlur(tube * bark_soft, (0, 0), 7.0) * 0.2
        return np.clip(fine + halo + sheen, 0, 1)

    def save_energy(name, e):
        ys, xs = np.where(e > 0.02)
        if len(xs) == 0:
            return None
        pad = 10
        x0, x1 = max(0, xs.min() - pad), min(W, xs.max() + pad + 1)
        y0, y1 = max(0, ys.min() - pad), min(H, ys.max() + pad + 1)
        crop = e[y0:y1, x0:x1]
        # White-gold at the core of each groove, deeper gold around it.
        t = np.clip(crop, 0, 1)[..., None]
        rgb = (1 - t) * np.array([255, 150, 34], np.float32) + t * np.array([255, 222, 132], np.float32)
        out = np.dstack([rgb, np.clip(crop * 255.0, 0, 255)[..., None]]).astype(np.uint8)
        Image.fromarray(out, "RGBA").save(os.path.join(args.out, f"energy-{name}.webp"), "WEBP", quality=82, method=6)
        return {"src": f"energy-{name}.webp", "x": int(x0), "y": int(y0), "width": int(x1 - x0), "height": int(y1 - y0)}

    trunk_tube = tube_mask((H, W), trunk_line, np.full(len(trunk_line), TRUNK["width"], np.float32), 1.0)
    trunk_tube *= (yy > 300).astype(np.float32) * (~pedestal).astype(np.float32)
    trunk_energy = veins(trunk_tube) * np.clip((yy - 290) / 60.0, 0, 1)
    trunk_sprite = save_energy("trunk", trunk_energy)
    energy_all = np.maximum(energy_all, trunk_energy)

    for limb in limbs:
        spec = limb["spec"]
        tube = np.zeros((H, W), np.float32)
        for name, (line, wd) in limb["lines"].items():
            tube = np.maximum(tube, tube_mask((H, W), line, wd, 1.05))
        # Its strand of the trunk: narrower than the trunk, so the light reads as one stream toward this limb.
        leg_tube = tube_mask((H, W), limb["leg"], np.full(len(limb["leg"]), LEG_WIDTH, np.float32), 1.0) * (~pedestal).astype(np.float32)
        e = veins(np.maximum(tube, leg_tube * 0.9))
        sprite = save_energy(spec["id"], e)
        energy_all = np.maximum(energy_all, e)

        anchor = describe(spec["anchor"]["at"], spec["anchor"]["size"], limb, "main")
        anchor["label"] = spec["anchor"]["label"]
        slots = []
        for s in spec["slots"]:
            m = describe(s["at"], s.get("size", CHILD_SIZE), limb, s["on"], floor=float(s.get("size", 32.0)), fit=1.0)
            m["label"] = s["label"]
            slots.append(m)

        for m in [anchor, *slots]:
            r = m["size"] * 1.25
            near = (depth_soft > m["depth"] + 0.045) & foliage
            near = cv2.dilate(near.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
            disc = ((xx - m["x"]) ** 2 + (yy - m["y"]) ** 2) < r * r
            visible[disc & near] = 0.0
            m["hidden"] = round(float((disc & near).sum() / max(1, disc.sum())), 3)
            way = route(limb, m["on"], m["index"])
            m["route"] = path_d(np.vstack([way[:-1:3], way[-1:]]) if len(way) > 9 else way, 0)
            m["routeLength"] = round(length(way), 1)
            del m["index"]

        pts = np.array([[anchor["x"], anchor["y"]]] + [[s["x"], s["y"]] for s in slots], np.float32)
        scene_limbs.append(
            {
                "id": spec["id"],
                "anchor": anchor,
                "slots": slots,
                "path": path_d(limb["lines"]["main"][0][::3], 0),
                "tube": round(float(max(LEG_WIDTH, np.percentile(limb["lines"]["main"][1], 80))), 1),
                "frame": {
                    "x": round(float(pts[:, 0].min()), 1),
                    "y": round(float(pts[:, 1].min()), 1),
                    "width": round(float(pts[:, 0].max() - pts[:, 0].min()), 1),
                    "height": round(float(pts[:, 1].max() - pts[:, 1].min()), 1),
                },
                "energy": sprite,
            }
        )

    # ---- the picture itself ----
    Image.open(args.picture).convert("RGB").save(os.path.join(args.out, "plate.webp"), "WEBP", quality=90, method=6)

    # ---- maps for the living plate: depth, sway, light shafts (half size: they are smooth) ----
    near_leaf = cv2.dilate(foliage.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))) > 0
    sway = (foliage | (sky & near_leaf)).astype(np.float32)
    sway[pedestal & (depth < 0.55)] = 0  # ivy on the stone stays put
    sway *= np.clip(0.55 + depth * 1.1, 0.5, 1.0)  # nearer fronds move more
    sway = cv2.GaussianBlur(sway, (0, 0), 3.0)
    sway *= 1.0 - cv2.GaussianBlur(cv2.erode(bark.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 2.0)
    dsun = np.sqrt((xx - SUN[0]) ** 2 + (yy - SUN[1]) ** 2)
    shafts = np.clip((L - 150) / 90.0, 0, 1) * np.clip(1.0 - dsun / 520.0, 0, 1) ** 1.4
    shafts = cv2.GaussianBlur(shafts, (0, 0), 6.0)
    maps = np.dstack([np.clip(shafts, 0, 1), np.clip(sway, 0, 1), np.clip(cv2.GaussianBlur(depth, (0, 0), 2.0), 0, 1)])  # BGR on disk
    maps = cv2.resize((maps * 255).astype(np.uint8), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    cv2.imwrite(os.path.join(args.out, "maps.png"), maps, [cv2.IMWRITE_PNG_COMPRESSION, 9])

    # ---- what hides a medallion, where its shadow falls, the light that crosses it ----
    # Leaves near the camera are out of focus in the picture: what they cover, they cover softly.
    vis_soft = cv2.GaussianBlur(visible, (0, 0), 2.2)
    save_alpha_webp(os.path.join(args.out, "occlusion.webp"), vis_soft, (255, 255, 255), 92)
    surface = cv2.GaussianBlur(bark.astype(np.float32), (0, 0), 1.4)
    save_alpha_webp(os.path.join(args.out, "surface.webp"), cv2.resize(surface, (W // 2, H // 2), interpolation=cv2.INTER_AREA), (0, 0, 0), 88)
    light = cv2.GaussianBlur(img, (0, 0), 9.0)
    light = cv2.resize(light, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    Image.fromarray(cv2.cvtColor(light, cv2.COLOR_BGR2RGB)).save(os.path.join(args.out, "light.webp"), "WEBP", quality=80, method=6)

    # ---- the pedestal's face: the four corners of the band the course's name is carved in ----
    def edge(line, x):
        return line[0] + line[1] * (x - 600.0)

    quad = []
    for x in (PEDESTAL["x0"], PEDESTAL["x1"]):
        top, bottom = edge(PEDESTAL["top"], x), edge(PEDESTAL["bottom"], x)
        quad.append((x, top + PEDESTAL["band"][0] * (bottom - top), top + PEDESTAL["band"][1] * (bottom - top)))
    (xl, tl, bl), (xr, tr, br) = quad
    band_h = 100
    pedestal_out = {
        "quad": [[xl, round(tl, 1)], [xr, round(tr, 1)], [xr, round(br, 1)], [xl, round(bl, 1)]],
        "box": {"width": round(band_h * PEDESTAL["aspect"]), "height": band_h},
        "depth": round(float(depth_soft[int((tl + bl) / 2), int((xl + xr) / 2)]), 4),
    }

    scene = {
        "id": "lyceum-olive-v1",
        "size": {"width": W, "height": H},
        "sun": {"x": SUN[0], "y": SUN[1]},
        "plate": "plate.webp",
        "maps": "maps.png",
        "occlusion": "occlusion.webp",
        "surface": "surface.webp",
        "light": "light.webp",
        "depth": {"tree": REF_DEPTH, "far": round(float(np.percentile(depth, 8)), 4), "near": round(float(np.percentile(depth, 99)), 4)},
        "trunk": {"path": path_d(trunk_line[::2], 0), "width": TRUNK["width"], "length": round(length(trunk_line), 1), "energy": trunk_sprite},
        "pedestal": pedestal_out,
        "limbs": scene_limbs,
    }
    with open(os.path.join(args.out, "scene.json"), "w") as f:
        json.dump(scene, f, indent=2)
        f.write("\n")

    if args.debug:
        vis = img.copy()
        vis[bark] = (0.7 * vis[bark] + 0.3 * np.array([40, 60, 255])).astype(np.uint8)
        e3 = (energy_all[..., None] * np.array([120, 235, 255], np.float32)).astype(np.float32)
        vis = np.clip(vis.astype(np.float32) + e3, 0, 255).astype(np.uint8)
        for limb, out in zip(limbs, scene_limbs):
            for name, (line, wd) in limb["lines"].items():
                cv2.polylines(vis, [np.round(line).astype(np.int32)], False, (255, 255, 255), 1, cv2.LINE_AA)
            cv2.polylines(vis, [np.round(limb["leg"]).astype(np.int32)], False, (255, 160, 255), 1, cv2.LINE_AA)
            for m in [out["anchor"], *out["slots"]]:
                c = (int(round(m["x"])), int(round(m["y"])))
                cv2.circle(vis, c, int(m["size"] / 2), (0, 255, 0) if m is out["anchor"] else (255, 200, 0), 2, cv2.LINE_AA)
                cv2.putText(vis, f"{m['rx']:.0f},{m['ry']:.0f} h{m['hidden']:.2f}", (c[0] + 18, c[1] - 14), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1, cv2.LINE_AA)
        q = np.array(pedestal_out["quad"], np.int32)
        cv2.polylines(vis, [q], True, (0, 255, 255), 1, cv2.LINE_AA)
        vis[visible < 0.5] = (255, 0, 255)
        cv2.imwrite(args.debug, vis, [cv2.IMWRITE_JPEG_QUALITY, 88])

    for f in sorted(os.listdir(args.out)):
        print(f"{os.path.getsize(os.path.join(args.out, f)):9d}  {f}")


if __name__ == "__main__":
    main()
