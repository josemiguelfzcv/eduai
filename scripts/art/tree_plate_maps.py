#!/usr/bin/env python3
"""
Derives, from an approved picture of the Lyceum olive, everything the Tree of Knowledge's cinematic scene needs to
treat that one picture as a place with depth. Seven pictures are measured, each a scene of its own:

  olive        the whole tree on its pedestal (Course View): five limbs, each with the place of its medallion
  crown, east-high, west, east, west-low
               the close-up of each of those five limbs (Branch View): the picture a branch opens in, by the limb it
               took on the whole tree. Places for the parts of a branch along its wood, and smaller places beside each
               for the skills of a concept
  branch       the close-up made before the limbs had pictures of their own: kept for a limb that has none

For each it writes:

  plate.webp        the approved picture itself, re-encoded (nothing repainted, nothing cut)
  maps.png          R: how near each pixel is (a depth estimate), G: how much it sways (foliage), B: where light shafts are
  thread.png        the golden thread: R how bright (a thin vein that follows the bark's own grooves along each limb,
                    with its glow), G which limb it belongs to, B how far along the way from the roots it is
  occlusion.webp    alpha = what a medallion may show through: clear where foliage hangs in front of its limb
  surface.webp      alpha = the bark, where a medallion's shadow can fall
  light.webp        the picture's own light, blurred: laid over each medallion so the scene's light crosses it too
  energy-*.webp     per limb: the bark's own grooves along that limb and its strand of the trunk, as the path the
                    light of a confirmed skill takes
  scene.json        where the limbs run, where medallions sit on them and how they face, the pedestal's face, the sun

Every position is measured on the picture. Nothing here invents wood, leaves or light that the picture doesn't have.

  python3 scripts/art/tree_plate_maps.py <scene> <approved.png> <out dir> --depth <depth.npy | depth model .onnx> [--debug check.jpg]

then the pictures go to public/images/lyceo/tree/<scene>/ (a limb's close-up to public/images/lyceo/tree/limbs/<limb>/)
and scene.json to app/lib/knowledge-tree/plate/<scene>.json (a limb's to plate/limb-<limb>.json). Where the approved
runtime picture was delivered as a file of its own, that file replaces the plate.webp written here, byte for byte.

It is an art-preparation tool, run by hand when an approved picture changes: not part of the app, its build or
its tests. It needs numpy, opencv-python and Pillow; and, only to estimate depth, onnxruntime with Depth Anything V2
*Small* (Apache-2.0; the Base and Large weights are non-commercial and must not be used here):
https://github.com/fabio-sim/Depth-Anything-ONNX/releases/download/v2.0.0/depth_anything_v2_vits_dynamic.onnx
The estimate runs on this machine; no service is called.

What a person marks by eye is in the scene's entry of SCENES below, in pixels of a 1672 x 941 picture. A larger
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
# What a person marked on each picture, by eye: roughly where each limb runs (the script then centres each line on
# the bark), where a medallion sits on it, and where smaller ones sit along it. Pixels of the approved picture.
# ---------------------------------------------------------------------------------------------------------------

# ---- Course View: the whole tree ----
#
# The overview approved on 2026-12-04 (tree-overview-master.png): the same olive as before with a wider field around
# it. The picture it replaces sits inside this one at about 77% of its size.

# Limbs in the order they are taken as a course grows: the first area of a course takes the first limb. "trunk" is
# the strand of the trunk that feeds the limb, from the roots up: the way the golden light takes to reach it.
# "anchor" is where the limb's medallion sits. Those five places came with the approved picture (its branches.json)
# and are kept to the pixel: the script measures the bark under each, and moves none.
#
# Five limbs. The picture has two more thick ones (upper left, from about (860, 345) up to (380, 125); and straight
# up, from about (985, 220) to (1100, 5)); they are left free.
OLIVE_LIMBS = [
    {
        "id": "crown",
        "trunk": [(966, 590), (937, 517), (923, 456), (932, 402), (953, 358)],
        "path": [(961, 352), (942, 302), (918, 260), (891, 214), (868, 171), (852, 130), (848, 92), (854, 56)],
        "subs": {},
        "anchor": {"at": (870, 176), "label": "below"},
    },
    {
        "id": "east-high",
        "trunk": [(1077, 584), (1112, 534), (1096, 486), (1047, 445), (997, 417), (978, 391), (989, 361)],
        "path": [(1026, 335), (1068, 307), (1093, 272), (1112, 238), (1134, 206), (1158, 174), (1188, 146), (1220, 118)],
        "subs": {},
        "anchor": {"at": (1136, 207), "label": "below"},
    },
    {
        "id": "west",
        "trunk": [(950, 590), (940, 517), (915, 456), (884, 394), (855, 345), (811, 299)],
        "path": [(800, 289), (761, 279), (726, 281), (687, 298), (648, 313), (612, 304), (573, 284), (538, 269), (494, 259), (447, 251)],
        "subs": {},
        "anchor": {"at": (613, 300), "label": "below"},
    },
    {
        "id": "east",
        "trunk": [(1157, 584), (1135, 517), (1112, 457), (1085, 404)],
        "path": [(1076, 356), (1111, 323), (1153, 304), (1198, 298), (1245, 288), (1290, 284), (1322, 281), (1352, 272), (1384, 258), (1418, 249), (1456, 250)],
        "subs": {},
        "anchor": {"at": (1322, 283), "label": "below"},
    },
    {
        "id": "west-low",
        "trunk": [(950, 590), (942, 517), (920, 465)],
        "path": [(888, 430), (846, 414), (807, 416), (768, 428), (742, 432), (712, 430), (678, 420), (640, 414)],
        "subs": {},
        "anchor": {"at": (742, 428), "label": "below"},
    },
]

# The pedestal's front face, between its two laurels: the lower edge of its cornice and the upper edge of its base,
# measured on the picture (they meet far to the left: the face recedes that way).
OLIVE_PEDESTAL = {
    "top": (726.4, -0.0935),  # y at x = 600, slope
    "bottom": (793.4, -0.015),
    "x0": 700,
    "x1": 1000,
    "band": (0.22, 0.78),  # the share of the face's height the inscription takes
    "aspect": 7.6,  # width : height of that band on the stone itself (it is seen at an angle)
    # The upper edge of the stone, as two lines that meet at the corner of its pier: under it nothing is bark.
    "edge": {"from": 505, "corner": (1134, 628), "left": -0.116, "right": 0.169},
}


OLIVE = {
    "id": "lyceum-olive-v2",
    "kind": "course",
    "sun": (483, 310),
    # The whole trunk, from the roots up to where the limbs leave it: the light of the whole course climbs all of it.
    # "top": where the limbs part from it; its own light fades out there.
    "trunk": {"path": [(1027, 600), (1031, 548), (1027, 486), (1015, 425), (1009, 371), (1013, 332)], "width": 260, "top": 315},
    "limbs": OLIVE_LIMBS,
    "pedestal": OLIVE_PEDESTAL,
    # The approved medallion's disc: 5.4% of the picture's width, the same on every limb.
    "anchor_size": 90,
    "leg_width": 72,
    "ref_depth": 0.16,
    "bark_depth": (0.07, 0.42),
    "close_gaps": 400,
    "energy_quality": (78, 60),
    # The sunlit steps at the left have the wood's colour.
    "not_wood": [(0, 640, 520, 941)],
}

# ---- Branch View: the close-up of each limb ----
#
# Five pictures approved with the overview, each the close view of one limb of the tree: a branch of the course opens
# in the picture of the limb it took. Their compositions differ, so each has its own marks.
#
# "limbs" are the stretches of wood that carry places. "trunk" is the wood that leads to each from the side of the
# picture the tree's trunk is on: the way the golden light takes. "seats" are the places for a branch's parts, in the
# order the parts take them: spread over the wood from the first, so a branch with three parts is not all on one
# limb. Each also gets up to four smaller places beside it, along the same limb, for the skills of a concept.
# "reach" is the part of the picture's width that stays clear of the inspector on a 14-inch screen: nothing a student
# must click is placed outside it. No place is in the picture's lower left corner, where the page says where the
# student is.
CLOSE_DEFAULTS = {
    "kind": "branch",
    "seat_size": 78,
    "bead_size": 38,
    "beads": 4,
    "leg_width": 104,
    # Up close a depth estimate reads a thin branch as far away: the wood is told by its colour and by the marks.
    "bark_depth": (0.02, 0.985),
    "far_still": 0.05,
    # Gaps in the bark up to this many pixels are flecks of light, not the limb's edge.
    "close_gaps": 1800,
    "reach_y": (104, 836),
    # A limb's light is a soft glow over a whole picture's width: its file is kept light.
    "energy_quality": (78, 60),
}


def close_up(scene_id, **marks):
    return {**CLOSE_DEFAULTS, "id": scene_id, **marks}


# The west limb (the kit's "stability"): the trunk at the right, the limb sweeping left across the picture toward the
# low sun, a thinner branch rising from it at the upper left.
WEST_MAIN = [(1400, 385), (1320, 345), (1240, 325), (1160, 330), (1100, 350), (1040, 385), (980, 430), (920, 465), (860, 478), (800, 468), (740, 440), (680, 405), (620, 380), (560, 368), (500, 375), (440, 398), (380, 425), (320, 438), (260, 425), (200, 405), (140, 392), (80, 378), (20, 350)]
WEST_TRUNK = [(1640, 930), (1620, 800), (1560, 650), (1500, 520), (1460, 440)]
CLOSE_WEST = close_up(
    "lyceum-limb-west-v1",
    sun=(222, 478),
    limbs=[
        {"id": "main", "trunk": WEST_TRUNK, "path": WEST_MAIN, "subs": {}, "reach": 34},
        {
            "id": "upper",
            "trunk": WEST_TRUNK + WEST_MAIN[:10],
            "path": [(778, 440), (768, 395), (752, 345), (730, 298), (711, 261), (667, 228), (611, 211), (556, 200), (500, 183), (444, 161), (389, 150), (333, 156), (278, 183), (244, 206), (200, 217), (144, 211), (89, 189), (33, 167)],
            "subs": {},
        },
        {
            "id": "lower",
            "trunk": [(1640, 930), (1600, 780), (1520, 640), (1450, 590)],
            "path": [(1400, 572), (1300, 572), (1240, 585), (1200, 610), (1150, 650), (1100, 688), (1050, 712), (1000, 720), (950, 705), (900, 682), (850, 666), (800, 668), (760, 688)],
            "subs": {},
        },
    ],
    seats=[
        {"at": (450, 395), "on": "main", "label": "right", "fallback": "below"},
        {"at": (389, 150), "on": "upper", "label": "right", "fallback": "above"},
        {"at": (970, 437), "on": "main", "label": "right", "fallback": "below"},
        {"at": (1000, 720), "on": "lower", "label": "right", "fallback": "below"},
        {"at": (710, 425), "on": "main", "label": "right", "fallback": "below"},
    ],
    reach=(318, 1078),
    ref_depth=0.6,
    # The sunlit columns at the lower left have the wood's colour.
    not_wood=[(0, 600, 430, 941)],
)

# The crown (the kit's "modeling"): the trunk climbing from the bottom centre to the upper right, two limbs leaving
# it to the left, one above the other, the sun low behind the upper one.
CROWN_TRUNK = [(960, 930), (950, 820), (930, 700), (915, 600), (905, 520), (895, 470)]
CLOSE_CROWN = close_up(
    "lyceum-limb-crown-v1",
    sun=(75, 300),
    limbs=[
        {
            "id": "high",
            "trunk": CROWN_TRUNK,
            "path": [(860, 420), (815, 380), (765, 352), (710, 338), (655, 325), (600, 303), (550, 272), (500, 240), (450, 212), (400, 192), (350, 180), (300, 174), (250, 172), (200, 176), (150, 182), (100, 188), (50, 190), (5, 190)],
            "subs": {},
            "reach": 30,
        },
        {
            "id": "low",
            "trunk": [(960, 930), (930, 860), (885, 812)],
            "path": [(832, 784), (770, 765), (720, 760), (670, 745), (620, 722), (570, 695), (520, 668), (470, 648), (420, 638), (370, 640), (320, 648), (275, 645), (240, 620), (205, 585), (170, 555), (125, 535), (70, 522), (10, 515)],
            "subs": {},
            "reach": 30,
        },
    ],
    seats=[
        {"at": (340, 180), "on": "high", "label": "right", "fallback": "above"},
        {"at": (560, 690), "on": "low", "label": "right", "fallback": "below"},
        {"at": (855, 415), "on": "high", "label": "right", "fallback": "above"},
        {"at": (300, 648), "on": "low", "label": "right", "fallback": "below"},
        {"at": (600, 305), "on": "high", "label": "right", "fallback": "above"},
    ],
    reach=(150, 905),
    # Its lower limb is low in the picture: no smaller place under this line, so all of them fit above the panel.
    reach_y=(104, 750),
    ref_depth=0.45,
)

# The upper east limb (the kit's "time-response"): one great limb rising from the lower left to the upper right, a
# fork leaving it upward near the left.
EAST_HIGH_TRUNK = [(0, 800), (120, 760), (240, 715), (360, 665), (470, 610)]
CLOSE_EAST_HIGH = close_up(
    "lyceum-limb-east-high-v1",
    sun=(40, 200),
    limbs=[
        {
            "id": "main",
            "trunk": EAST_HIGH_TRUNK,
            "path": [(560, 600), (640, 550), (720, 505), (800, 430), (880, 380), (960, 335), (1040, 295), (1120, 260), (1200, 228), (1280, 195), (1360, 160), (1440, 125), (1520, 90), (1600, 50), (1668, 20)],
            "subs": {},
            "reach": 40,
        },
        {
            "id": "up",
            "trunk": [(0, 800), (120, 760), (240, 715), (360, 665), (450, 600), (510, 530)],
            "path": [(540, 470), (525, 420), (524, 385), (556, 333), (586, 278), (611, 222), (658, 167), (706, 111), (742, 56), (756, 5)],
            "subs": {},
            "reach": 30,
        },
    ],
    seats=[
        {"at": (600, 600), "on": "main", "label": "right", "fallback": "below"},
        {"at": (575, 340), "on": "up", "label": "right", "fallback": "above"},
        {"at": (1095, 300), "on": "main", "label": "right", "fallback": "below"},
        {"at": (652, 204), "on": "up", "label": "right", "fallback": "above"},
        {"at": (850, 445), "on": "main", "label": "right", "fallback": "below"},
    ],
    # No place right of 1150: in a short window the inspector covers what is past it, and a picture can't be moved
    # past its own edge to bring it back.
    reach=(405, 1150),
    ref_depth=0.35,
)

# The east limb (the kit's "frequency-methods"): the trunk at the left, the limb leaving it to the right and parting
# in two: one branch rising to the upper right, one running on level.
EAST_MAIN = [(120, 530), (200, 515), (280, 502), (360, 492), (440, 485), (520, 482), (590, 490), (650, 500), (710, 490), (770, 475), (830, 468), (880, 478), (930, 500), (975, 525), (1020, 535), (1060, 518), (1100, 495), (1150, 478), (1200, 470), (1260, 468)]
CLOSE_EAST = close_up(
    "lyceum-limb-east-v1",
    sun=(160, 280),
    limbs=[
        {"id": "main", "trunk": [(0, 560), (60, 545)], "path": EAST_MAIN, "subs": {}, "reach": 34},
        {
            "id": "high",
            "trunk": [(0, 560), (60, 545)] + EAST_MAIN[:5] + [(510, 455)],
            "path": [(560, 425), (610, 395), (660, 365), (705, 335), (745, 298), (785, 262), (825, 232), (865, 205), (910, 185), (960, 177), (1010, 183), (1060, 190), (1110, 186), (1160, 172), (1210, 152), (1260, 142), (1310, 148), (1370, 150)],
            "subs": {},
        },
    ],
    seats=[
        {"at": (330, 528), "on": "main", "label": "right", "fallback": "below"},
        {"at": (705, 350), "on": "high", "label": "right", "fallback": "above"},
        {"at": (850, 497), "on": "main", "label": "right", "fallback": "below"},
        {"at": (975, 180), "on": "high", "label": "right", "fallback": "above"},
        {"at": (590, 500), "on": "main", "label": "right", "fallback": "below"},
    ],
    reach=(275, 1020),
    ref_depth=0.5,
    # The sunlit temple at the lower right has the wood's colour.
    not_wood=[(1250, 640, 1672, 941)],
)

# The lower west limb (the kit's "control-design"): the trunk at the right edge, two limbs leaving it to the left,
# one above the other, the sun low behind the far end of the upper one.
CLOSE_WEST_LOW = close_up(
    "lyceum-limb-west-low-v1",
    sun=(270, 150),
    limbs=[
        {
            "id": "high",
            "trunk": [(1668, 420), (1640, 380), (1600, 345)],
            "path": [(1550, 328), (1480, 315), (1400, 300), (1320, 283), (1240, 270), (1160, 262), (1080, 262), (1010, 272), (940, 290), (870, 305), (800, 310), (740, 300), (690, 278), (640, 250), (590, 222), (540, 198), (490, 182), (440, 176), (390, 182), (340, 196), (290, 210), (240, 212), (195, 195), (150, 155), (105, 118), (50, 95), (5, 82)],
            "subs": {},
            "reach": 30,
        },
        {
            "id": "low",
            "trunk": [(1668, 520), (1640, 505), (1600, 500)],
            "path": [(1540, 515), (1470, 528), (1400, 532), (1330, 525), (1260, 515), (1190, 510), (1120, 518), (1060, 535), (1000, 560), (945, 588), (895, 605), (845, 608), (795, 595), (750, 568), (710, 535), (670, 500), (630, 475), (585, 460), (540, 455), (495, 457), (450, 465), (405, 468), (365, 450), (330, 425), (295, 400), (255, 382), (210, 376), (165, 388)],
            "subs": {},
        },
    ],
    seats=[
        {"at": (480, 182), "on": "high", "label": "right", "fallback": "above"},
        {"at": (790, 592), "on": "low", "label": "right", "fallback": "below"},
        {"at": (1010, 272), "on": "high", "label": "right", "fallback": "above"},
        {"at": (540, 455), "on": "low", "label": "right", "fallback": "below"},
        {"at": (745, 300), "on": "high", "label": "right", "fallback": "above"},
        {"at": (1045, 545), "on": "low", "label": "right", "fallback": "below"},
    ],
    # No place right of 1150 (see the upper east limb).
    reach=(425, 1150),
    ref_depth=0.47,
    # The sunlit colonnade along the bottom has the wood's colour.
    not_wood=[(0, 640, 1672, 941)],
)

# ---- Branch View: the close-up made before the limbs had pictures of their own ----
#
# The trunk is at the right, two limbs sweep from it to the left, the sun is low behind them. It is one place, shown
# for a limb that has no close-up of its own (today none: every limb of the approved overview has one).
BRANCH = {
    "id": "lyceum-branch-v1",
    "kind": "branch",
    "sun": (385, 455),
    "limbs": [
        {
            "id": "high",
            "trunk": [(1150, 935), (1160, 880), (1175, 820), (1180, 760), (1172, 700), (1150, 650), (1110, 610)],
            "path": [(1060, 568), (1000, 528), (950, 526), (900, 516), (850, 510), (800, 492), (750, 454), (700, 426), (650, 420), (600, 418), (550, 425), (500, 414), (450, 390), (400, 374), (350, 364), (300, 364), (250, 354), (200, 336), (150, 306), (100, 274)],
            "subs": {},
        },
        {
            "id": "low",
            "trunk": [(1085, 935), (1090, 890), (1085, 840), (1070, 800)],
            "path": [(1040, 765), (1000, 742), (950, 740), (900, 732), (850, 726), (800, 706), (750, 668), (700, 640), (650, 624), (600, 622), (550, 632), (500, 626), (450, 614), (400, 588), (350, 573), (325, 568)],
            "subs": {},
        },
    ],
    "seats": [
        {"at": (250, 354), "on": "high", "label": "right", "fallback": "above", "beads": "trunk"},
        {"at": (610, 622), "on": "low", "label": "right", "fallback": "below"},
        {"at": (790, 487), "on": "high", "label": "right", "fallback": "below", "beads": "tip"},
        {"at": (384, 584), "on": "low", "label": "right", "fallback": "below", "beads": "trunk"},
        {"at": (520, 419), "on": "high", "label": "right", "fallback": "above"},
        {"at": (848, 726), "on": "low", "label": "right", "fallback": "below", "beads": "tip"},
    ],
    "seat_size": 78,
    "bead_size": 38,
    "beads": 4,
    "reach": (116, 892),
    "leg_width": 104,
    "ref_depth": 0.40,
    "bark_depth": (0.2, 0.75),
    "far_still": 0.12,
    # Ivy on the trunk stays put: nothing right of this sways where the bark is near.
    "still_right_of": 1040,
}

SCENES = {
    "olive": OLIVE,
    "crown": CLOSE_CROWN,
    "east-high": CLOSE_EAST_HIGH,
    "west": CLOSE_WEST,
    "east": CLOSE_EAST,
    "west-low": CLOSE_WEST_LOW,
    "branch": BRANCH,
}

# The thread: how many pixels of way one unit of its "how far along" holds, and how each limb is told apart.
THREAD_ID_STEP = 32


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


def resample(points, step=2.0):
    """The same line, with a point every `step` pixels of way, and how far along each point is."""
    p = np.array(points, np.float32)
    seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(s[-1] / step) + 1)
    at = np.linspace(0, s[-1], n)
    return np.stack([np.interp(at, s, p[:, 0]), np.interp(at, s, p[:, 1])], axis=1).astype(np.float32), at.astype(np.float32)


def vein(line, groove, bark_soft, reach=12):
    """
    One thin way along a line of the wood that keeps to the bark's own grooves: at each step it may move one pixel
    across the limb, and it is drawn to where the grooves are deepest without straying far from the middle.
    """
    pts, _ = resample(line, 2.0)
    t = np.gradient(pts, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-6
    n = np.stack([-t[:, 1], t[:, 0]], axis=1)
    offs = np.arange(-reach, reach + 1, dtype=np.float32)
    sx = (pts[:, None, 0] + n[:, None, 0] * offs[None, :]).astype(np.float32)
    sy = (pts[:, None, 1] + n[:, None, 1] * offs[None, :]).astype(np.float32)
    g = cv2.remap(groove, sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    b = cv2.remap(bark_soft, sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    cost = -1.8 * g + 0.03 * np.abs(offs)[None, :] + 2.5 * (1.0 - b)
    m, k = cost.shape
    acc = np.zeros_like(cost)
    back = np.zeros((m, k), np.int32)
    acc[0] = cost[0]
    for i in range(1, m):
        prev = acc[i - 1]
        left = np.concatenate([[np.inf], prev[:-1]]) + 0.22
        right = np.concatenate([prev[1:], [np.inf]]) + 0.22
        stack = np.stack([left, prev, right])
        pick = np.argmin(stack, axis=0)
        acc[i] = cost[i] + stack[pick, np.arange(k)]
        back[i] = np.arange(k) + pick - 1
    j = int(np.argmin(acc[-1]))
    chosen = np.zeros(m, np.float32)
    for i in range(m - 1, -1, -1):
        chosen[i] = offs[j]
        j = int(back[i, j])
    chosen = np.convolve(np.pad(chosen, 4, mode="edge"), np.ones(9, np.float32) / 9, mode="valid")
    return pts + n * chosen[:, None]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scene", choices=sorted(SCENES))
    ap.add_argument("picture")
    ap.add_argument("out")
    ap.add_argument("--depth", required=True, help="a saved depth estimate (.npy) or the depth model (.onnx)")
    ap.add_argument("--debug", default=None, help="where to write a picture of what was measured")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    scene = SCENES[args.scene]
    course = scene["kind"] == "course"
    SUN = scene["sun"]
    LEG_WIDTH = scene["leg_width"]
    REF_DEPTH = scene["ref_depth"]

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

    marble = (L > 150) & (sat < 135) & (a > 5)
    wood = (hue < 19.5) & (a > 5.0) & (sat > 120) & (L < 165) & ~marble
    # The wood is nearer than the courtyard and farther than the leaves by the lens: how near, the scene says.
    near_lo, near_hi = scene["bark_depth"]
    if course:
        # The pedestal (stone, not wood): everything under its upper edge.
        edge = scene["pedestal"]["edge"]
        cx, cy = edge["corner"]
        slab = np.where(xx < cx, cy + edge["left"] * (xx - cx), cy + edge["right"] * (xx - cx))
        pedestal = (yy > slab - 3) & (xx > edge["from"])
    else:
        pedestal = np.zeros((H, W), bool)
    # Where a person saw that something of the wood's colour is not wood (sunlit stone, mostly): left out.
    not_wood = np.zeros((H, W), bool)
    for x0, y0, x1, y1 in scene.get("not_wood", []):
        not_wood[y0:y1, x0:x1] = True
    bark = clean(wood & (depth > near_lo) & (depth < near_hi) & ~pedestal & ~not_wood, 3, 7)
    foliage = clean((hue >= 19.5) & (hue < 70) & (sat > 55) & ~bark, 3, 3)
    sky = (L > 175) & (sat < 95) & (depth < 0.1)
    # How far inside the wood each pixel is: what a limb's middle and width are read from. A fleck of light or shade
    # in the middle of a limb is not its edge: small gaps in the bark are closed first, where the scene asks.
    solid = bark.copy()
    if scene.get("close_gaps", 0) > 0:
        count, labels, stats, _ = cv2.connectedComponentsWithStats((~bark).astype(np.uint8), connectivity=4)
        small = np.zeros(count, bool)
        small[1:] = stats[1:, cv2.CC_STAT_AREA] <= scene["close_gaps"]
        solid = bark | small[labels]
    dist = cv2.distanceTransform(solid.astype(np.uint8), cv2.DIST_L2, 5)
    depth_soft = cv2.GaussianBlur(depth, (0, 0), 3)

    # ---- limbs: centre the marked lines on the bark ----
    limbs = []
    for spec in scene["limbs"]:
        main, main_w = centre_on_bark(smooth_poly(spec["path"]), dist, reach=spec.get("reach", 20))
        lines = {"main": (main, main_w)}
        forks = {}
        for name, sub in spec["subs"].items():
            line, wd = centre_on_bark(smooth_poly(sub["path"]), dist, reach=14)
            fork = nearest(main, line[0])
            lines[name] = (line, wd)
            forks[name] = fork
        leg = smooth_poly(list(spec["trunk"]) + [tuple(float(v) for v in main[0])])
        limbs.append({"spec": spec, "lines": lines, "forks": forks, "leg": leg})
    by_id = {limb["spec"]["id"]: limb for limb in limbs}

    def describe(at, size, limb, on, floor=50.0, fit=0.98, exact=False):
        """
        A medallion on a limb: its place on the bark, how large it reads there, how the bark faces under it. `exact`:
        the place and the size were approved as given; they are kept, and only the bark under them is measured.
        """
        line, wd = limb["lines"][on]
        i = nearest(line, at)
        x, y = (float(at[0]), float(at[1])) if exact else (float(line[i][0]), float(line[i][1]))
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
        if not exact:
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
        colour_q, alpha_q = scene.get("energy_quality", (82, 100))
        Image.fromarray(out, "RGBA").save(os.path.join(args.out, f"energy-{name}.webp"), "WEBP", quality=colour_q, alpha_quality=alpha_q, method=6)
        return {"src": f"energy-{name}.webp", "x": int(x0), "y": int(y0), "width": int(x1 - x0), "height": int(y1 - y0)}

    trunk_out = None
    if course:
        TRUNK = scene["trunk"]
        trunk_line = smooth_poly(TRUNK["path"], 8)
        trunk_tube = tube_mask((H, W), trunk_line, np.full(len(trunk_line), TRUNK["width"], np.float32), 1.0)
        trunk_tube *= (yy > TRUNK["top"]).astype(np.float32) * (~pedestal).astype(np.float32)
        trunk_energy = veins(trunk_tube) * np.clip((yy - (TRUNK["top"] - 10)) / 60.0, 0, 1)
        trunk_sprite = save_energy("trunk", trunk_energy)
        energy_all = np.maximum(energy_all, trunk_energy)
        trunk_out = {"path": path_d(trunk_line[::2], 0), "width": TRUNK["width"], "length": round(length(trunk_line), 1), "energy": trunk_sprite}

    def covered(m, limb):
        """The picture's own leaves in front of a medallion: where they are, and the share of it they cover."""
        r = m["size"] * 1.25
        near = (depth_soft > m["depth"] + 0.045) & foliage
        if not course:
            # Up close a depth estimate can't tell a frond from the limb right behind it. But a leaf seen inside a
            # limb's own outline hangs in front of it, and so does what continues that leaf just past the limb's edge.
            near = near | limb["fronds"]
        near = cv2.dilate(near.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        disc = ((xx - m["x"]) ** 2 + (yy - m["y"]) ** 2) < r * r
        return disc & near, round(float((disc & near).sum() / max(1, disc.sum())), 3)

    def hide(m, limb):
        """How much of a medallion the picture's own leaves cover, and where: written into `visible`."""
        where, share = covered(m, limb)
        visible[where] = 0.0
        m["hidden"] = share

    def finish(m, limb):
        way = route(limb, m["on"], m["index"])
        m["route"] = path_d(np.vstack([way[:-1:3], way[-1:]]) if len(way) > 9 else way, 0)
        m["routeLength"] = round(length(way), 1)
        del m["index"]

    for number, limb in enumerate(limbs):
        spec = limb["spec"]
        tube = np.zeros((H, W), np.float32)
        for name, (line, wd) in limb["lines"].items():
            # A close-up's limb may run on to the picture's edge: its light stops a little past its last place.
            upto = len(line)
            if not course and name == "main" and "reach_y" in scene:
                held = [nearest(line, seat["at"]) for seat in scene["seats"] if seat["on"] == spec["id"]]
                upto = min(len(line), max(held) + 44) if held else 2
            tube = np.maximum(tube, tube_mask((H, W), line[:upto], wd[:upto], 1.05))
        # Its strand of the trunk: narrower than the trunk, so the light reads as one stream toward this limb.
        leg_tube = tube_mask((H, W), limb["leg"], np.full(len(limb["leg"]), LEG_WIDTH, np.float32), 1.0) * (~pedestal).astype(np.float32)
        e = veins(np.maximum(tube, leg_tube * 0.9))
        sprite = save_energy(spec["id"], e)
        energy_all = np.maximum(energy_all, e)
        limb["tube"] = tube
        limb["sprite"] = sprite
        if not course:
            # Leaves seen inside the limb's own outline (the gaps and notches they cut into its bark), and what
            # continues each of them for a few pixels past the limb's edge.
            filled = cv2.morphologyEx(bark.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19))) > 0
            inside = foliage & filled & ~bark & (tube > 0.5)
            inside = cv2.morphologyEx(inside.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) > 0
            fronds = inside.copy()
            for _ in range(12):
                fronds = (cv2.dilate(fronds.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & foliage
            limb["fronds"] = fronds
            continue

        anchor = describe(spec["anchor"]["at"], scene["anchor_size"], limb, "main", exact=True)
        anchor["label"] = spec["anchor"]["label"]
        at_anchor = anchor["index"]
        slots = []
        for s in spec.get("slots", []):
            m = describe(s["at"], s.get("size", scene.get("child_size", 44)), limb, s["on"], floor=float(s.get("size", 32.0)), fit=1.0)
            m["label"] = s["label"]
            slots.append(m)
        for m in [anchor, *slots]:
            hide(m, limb)
            finish(m, limb)

        # What a camera holds to go to this limb: its medallion and the wood on either side of it.
        main_line = limb["lines"]["main"][0]
        beside = main_line[max(0, at_anchor - 14) : at_anchor + 15]
        pts = np.vstack([np.array([[anchor["x"], anchor["y"]]] + [[s["x"], s["y"]] for s in slots], np.float32), beside])
        scene_limbs.append(
            {
                "id": spec["id"],
                "thread": number + 1,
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

    # ---- Branch View: the places for a branch's parts, and the smaller ones beside each ----
    scene_seats = []
    if not course:
        x_lo, x_hi = scene["reach"]
        # And the part of its height that stays clear of the top bar and of the controls along the bottom.
        y_lo, y_hi = scene.get("reach_y", (0, H))
        mains = []
        spec_of = {}
        for s in scene["seats"]:
            limb = by_id[s["on"]]
            # Up close a medallion may be wider than a thin limb, as a brooch pinned on it; but not by much.
            m = describe(s["at"], scene["seat_size"], limb, "main", floor=66.0, fit=1.5)
            m.update({"label": s["label"], "fallback": s["fallback"], "limb": s["on"]})
            spec_of[id(m)] = s
            mains.append((m, limb))
        for m, limb in mains:
            line, _ = limb["lines"]["main"]
            along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
            here = float(along[m["index"]])
            bead = float(scene["bead_size"])
            first = m["size"] / 2 + 7 + bead / 2
            beads = []
            # Nearest first. The line runs from the trunk outward, so "further along" is toward the limb's tip. A place
            # is taken on each side in turn unless the seat says which side its limb has room on.
            sides = {"tip": [1], "trunk": [-1]}.get(spec_of[id(m)].get("beads", "both"), [1, -1])
            # How far apart along the limb: a small medallion and a gap. Nearer wood carries a larger one (by up to
            # 18%), so in a limb's own picture the step allows for that and no two ever touch.
            fitted = "reach_y" in scene
            step = bead * 1.18 + 6 if fitted else bead + 8
            tries = [(side, k) for k in range(scene["beads"] + (4 if fitted else 2)) for side in sides]
            for side, k in tries:
                if len(beads) >= scene["beads"]:
                    break
                s_at = here + side * (first + k * step)
                if s_at < 0 or s_at > along[-1]:
                    continue
                at = line[int(np.argmin(np.abs(along - s_at)))]
                b = describe(at, bead, limb, "main", floor=34.0, fit=1.15)
                # Clear of every other place, whichever limb that one is on: where two limbs meet, their places are near.
                others = mains if "reach_y" in scene else [(o, ol) for o, ol in mains if ol is limb]
                clear = all(math.hypot(b["x"] - o["x"], b["y"] - o["y"]) > (b["size"] + o["size"]) / 2 + 5 for o, ol in others if o is not m)
                disc = ((xx - b["x"]) ** 2 + (yy - b["y"]) ** 2) < (b["size"] / 2) ** 2
                on_wood = float((disc & bark).sum() / max(1, disc.sum()))
                if not clear or on_wood < 0.5 or b["x"] - b["size"] / 2 < x_lo or b["x"] + b["size"] / 2 > x_hi:
                    continue
                if b["y"] - b["size"] / 2 < y_lo or b["y"] + b["size"] / 2 > y_hi:
                    continue
                # A small place the picture's leaves would mostly hide is no place for a skill: the next one along.
                if fitted and covered(b, limb)[1] > 0.12:
                    continue
                # Nor is one far from its own place: past a few steps along the limb it no longer reads as beside it.
                if fitted and math.hypot(b["x"] - m["x"], b["y"] - m["y"]) > 235:
                    continue
                beads.append(b)
            beads.sort(key=lambda b: b["x"])
            m["beads"] = beads
        for m, limb in mains:
            for b in [m, *m["beads"]]:
                hide(b, limb)
            for b in m["beads"]:
                b["label"] = "above"
                finish(b, limb)
            finish(m, limb)
            scene_seats.append(m)
        for limb in limbs:
            scene_limbs.append(
                {
                    "id": limb["spec"]["id"],
                    "thread": limbs.index(limb) + 1,
                    "path": path_d(limb["lines"]["main"][0][::3], 0),
                    "tube": round(float(np.percentile(limb["lines"]["main"][1], 60)), 1),
                    "energy": limb["sprite"],
                }
            )

    # ---- the golden thread: one vein per limb, in the bark's own grooves, from the roots to its last medallion ----
    core = np.zeros((H, W), np.float32)
    ids = np.zeros((H, W), np.uint8)
    far = np.zeros((H, W), np.float32)
    ways = []
    for number, limb in enumerate(limbs):
        main = limb["lines"]["main"][0]
        spec = limb["spec"]
        # The last medallion the limb carries: its own on the whole tree; in the close-up, the farthest place or
        # smaller place along it. The thread fades out just past it: it joins the course's parts, not the leaves.
        if course:
            ends = [nearest(main, spec["anchor"]["at"])]
        else:
            ends = [nearest(main, (p["x"], p["y"])) for m in scene_seats if m["limb"] == spec["id"] for p in [m, *m["beads"]]]
        last = max(ends) if ends else len(main) - 1
        way = np.vstack([limb["leg"][:-1], main])
        until = length(np.vstack([limb["leg"][:-1], main[: last + 1]])) + 34.0
        ways.append((number + 1, way, until, float(np.percentile(limb["lines"]["main"][1], 60))))
    span = max(min(length(way), until + 70.0) for _, way, until, _ in ways)
    groove_soft = np.clip(cv2.GaussianBlur(groove, (0, 0), 1.0) * 2.4, 0, 1)
    # Later limbs first: where two strands share the trunk, the limb taken first keeps it.
    for number, way, until, width in reversed(ways):
        v = vein(way, groove, bark_soft)
        pts, at = resample(v, 2.0)
        keep = at <= until + 70.0
        pts, at = pts[keep], at[keep]
        one = np.zeros((H, W), np.uint8)
        cv2.polylines(one, [np.round(pts * 16).astype(np.int32)], False, 255, 1 if course else 2, cv2.LINE_AA, shift=4)
        fade = np.ones((H, W), np.float32)
        r = int(max(LEG_WIDTH * 0.5, width * 0.62))
        for (x, y), s_at in zip(pts, at):
            c = (int(round(x)), int(round(y)))
            cv2.circle(ids, c, r, int(number * THREAD_ID_STEP), -1)
            cv2.circle(far, c, r, float(s_at / span), -1)
            if s_at > until:
                cv2.circle(fade, c, 14, float(max(0.0, 1.0 - (s_at - until) / 70.0)), -1)
        core = np.maximum(core, one.astype(np.float32) / 255.0 * cv2.GaussianBlur(fade, (0, 0), 3.0))
    # The vein is light seen in the bark's cracks: brighter where its way lies in a groove, fainter where it crosses
    # a ridge; the cracks right beside it take some of it; and the bark around it is warmed.
    # Seen from close, the same vein is wider on the picture, and so is the bark it warms.
    wide = 1.0 if course else 1.45
    line_soft = cv2.GaussianBlur(core, (0, 0), 0.75 * wide)
    line_soft = line_soft / max(1e-6, float(line_soft.max())) * (0.6 + 0.4 * groove_soft)
    near_vein = np.clip(cv2.GaussianBlur(core, (0, 0), 4.0 * wide) * 7.0 / wide, 0, 1)
    glow = np.clip(cv2.GaussianBlur(core, (0, 0), 7.5 * wide) * 5.2 / wide, 0, 1)
    thread = np.clip(line_soft * 0.95 + groove * near_vein * 0.55 + glow * (0.42 if course else 0.5), 0, 1) * bark_soft * (~pedestal).astype(np.float32)
    thread_map = np.dstack([np.clip(far * 255.0, 0, 255), ids.astype(np.float32), np.clip(thread * 255.0, 0, 255)]).astype(np.uint8)  # BGR on disk
    cv2.imwrite(os.path.join(args.out, "thread.png"), thread_map, [cv2.IMWRITE_PNG_COMPRESSION, 9])

    # ---- the picture itself ----
    Image.open(args.picture).convert("RGB").save(os.path.join(args.out, "plate.webp"), "WEBP", quality=90, method=6)

    # ---- maps for the living plate: depth, sway, light shafts (half size: they are smooth) ----
    near_leaf = cv2.dilate(foliage.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))) > 0
    sway = (foliage | (sky & near_leaf)).astype(np.float32)
    sway[pedestal & (depth < 0.55)] = 0  # ivy on the stone stays put
    if not course:
        # Ivy on the trunk stays put too, and so does the courtyard behind: only what hangs moves.
        on_trunk = cv2.dilate(bark.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))) > 0
        if "still_right_of" in scene:
            sway[on_trunk & (xx > scene["still_right_of"])] = 0
        sway[depth < scene["far_still"]] = 0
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
    vis_soft = cv2.GaussianBlur(visible, (0, 0), 2.2 if course else 1.4)
    save_alpha_webp(os.path.join(args.out, "occlusion.webp"), vis_soft, (255, 255, 255), 92)
    surface = cv2.GaussianBlur(bark.astype(np.float32), (0, 0), 1.4)
    save_alpha_webp(os.path.join(args.out, "surface.webp"), cv2.resize(surface, (W // 2, H // 2), interpolation=cv2.INTER_AREA), (0, 0, 0), 88)
    light = cv2.GaussianBlur(img, (0, 0), 9.0)
    light = cv2.resize(light, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    Image.fromarray(cv2.cvtColor(light, cv2.COLOR_BGR2RGB)).save(os.path.join(args.out, "light.webp"), "WEBP", quality=80, method=6)

    # ---- the pedestal's face: the four corners of the band the course's name is carved in ----
    pedestal_out = None
    if course:
        PEDESTAL = scene["pedestal"]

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

    out = {
        "id": scene["id"],
        "size": {"width": W, "height": H},
        "sun": {"x": SUN[0], "y": SUN[1]},
        "plate": "plate.webp",
        "maps": "maps.png",
        "thread": "thread.png",
        "threadSpan": round(span, 1),
        "occlusion": "occlusion.webp",
        "surface": "surface.webp",
        "light": "light.webp",
        "depth": {"tree": REF_DEPTH, "far": round(float(np.percentile(depth, 8)), 4), "near": round(float(np.percentile(depth, 99)), 4)},
    }
    if course:
        out.update({"trunk": trunk_out, "pedestal": pedestal_out, "limbs": scene_limbs})
    else:
        every = [p for m in scene_seats for p in [m, *m["beads"]]]
        x0 = min(p["x"] - p["size"] / 2 for p in every)
        x1 = max(p["x"] + p["size"] / 2 for p in every)
        y0 = min(p["y"] - p["size"] / 2 for p in every)
        y1 = max(p["y"] + p["size"] / 2 for p in every)
        out.update({"limbs": scene_limbs, "seats": scene_seats, "frame": {"x": round(x0, 1), "y": round(y0, 1), "width": round(x1 - x0, 1), "height": round(y1 - y0, 1)}})
    with open(os.path.join(args.out, "scene.json"), "w") as f:
        json.dump(out, f, indent=2)
        f.write("\n")

    if args.debug:
        # What was taken for bark, beside the picture of what was measured on it.
        cv2.imwrite(os.path.splitext(args.debug)[0] + "-bark.png", bark.astype(np.uint8) * 255)
        vis = img.copy()
        vis[bark] = (0.7 * vis[bark] + 0.3 * np.array([40, 60, 255])).astype(np.uint8)
        e3 = (energy_all[..., None] * np.array([60, 120, 130], np.float32)).astype(np.float32)
        t3 = (thread[..., None] * np.array([150, 255, 255], np.float32)).astype(np.float32)
        vis = np.clip(vis.astype(np.float32) + e3 + t3, 0, 255).astype(np.uint8)
        for limb in limbs:
            for name, (line, wd) in limb["lines"].items():
                cv2.polylines(vis, [np.round(line).astype(np.int32)], False, (255, 255, 255), 1, cv2.LINE_AA)
            cv2.polylines(vis, [np.round(limb["leg"]).astype(np.int32)], False, (255, 160, 255), 1, cv2.LINE_AA)
        marks = [(m, True) for sl in scene_limbs if "anchor" in sl for m in [sl["anchor"]]] + [(m, False) for sl in scene_limbs if "slots" in sl for m in sl["slots"]]
        marks += [(m, True) for m in scene_seats] + [(b, False) for m in scene_seats for b in m["beads"]]
        for m, big in marks:
            c = (int(round(m["x"])), int(round(m["y"])))
            cv2.circle(vis, c, int(m["size"] / 2), (0, 255, 0) if big else (255, 200, 0), 2, cv2.LINE_AA)
            cv2.putText(vis, f"{m['rx']:.0f},{m['ry']:.0f} h{m['hidden']:.2f}", (c[0] + 18, c[1] - 14), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1, cv2.LINE_AA)
        if pedestal_out:
            q = np.array(pedestal_out["quad"], np.int32)
            cv2.polylines(vis, [q], True, (0, 255, 255), 1, cv2.LINE_AA)
        vis[visible < 0.5] = (255, 0, 255)
        cv2.imwrite(args.debug, vis, [cv2.IMWRITE_JPEG_QUALITY, 88])

    for f in sorted(os.listdir(args.out)):
        print(f"{os.path.getsize(os.path.join(args.out, f)):9d}  {f}")


if __name__ == "__main__":
    main()
