#!/usr/bin/env python3
"""Cut Hans Glaser's 1561 broadsheet into the art the game is built from.

Source: Zentralbibliothek Zuerich, PAS II 12/60, https://doi.org/10.7891/e-manuscripta-91896
        Public Domain Mark 1.0. Two scans (picture, text), about 13,000 px wide.

    curl -L -o picture.jpg https://www.e-manuscripta.ch/i3f/v21/2723853/full/full/0/default.jpg
    curl -L -o text.jpg    https://www.e-manuscripta.ch/i3f/v21/2723854/full/full/0/default.jpg
    python3 -I tools/cut_print.py picture.jpg text.jpg       # needs numpy, opencv-python, pillow

Writes public/print/*, public/broadsheet-1561.jpg, public/favicon.png and src/print-atlas.json.

Every cut-out is stored as *transmittance*: the scan divided by the bare paper around it, so blank
paper is white and ink and pigment are what they take away from it. The game multiplies that over its
own sheet of paper, which is how the watercolour behaved in the first place, and why nothing has a halo.

Coordinates below are "print units": the picture scan is 1400 units wide. The manifest keeps where on the
sheet each piece came from, so the sky can be hung in Glaser's own arrangement.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "print"
UNITS = 1400
PAPER = np.array([218, 194, 162], np.float32)  # bare paper, median of nine blank spots
INK = np.array([0.25, 0.262, 0.30], np.float32)  # transmittance of a solid black
rng = np.random.default_rng(1561)


# ---------- the sheet ----------


class Sheet:
    """The picture scan plus a smooth map of how the bare paper varies across it."""

    def __init__(self, path):
        self.img = np.asarray(Image.open(path).convert("RGB"))
        self.h, self.w = self.img.shape[:2]
        self.k = self.w / UNITS
        small = cv2.resize(self.img, (self.w // 8, self.h // 8), interpolation=cv2.INTER_AREA).astype(np.float32)
        r = cv2.GaussianBlur(small, (0, 0), 1.2) / PAPER
        lum = r.mean(2)
        blank = ((lum > 0.90) & (lum < 1.12) & (np.abs(r - lum[..., None]).max(2) < 0.045)).astype(np.float32)
        size = (small.shape[1] // 12, small.shape[0] // 12)
        weight = cv2.GaussianBlur(cv2.resize(blank, size, interpolation=cv2.INTER_AREA), (0, 0), 3)
        colour = cv2.GaussianBlur(cv2.resize(small * blank[..., None], size, interpolation=cv2.INTER_AREA), (0, 0), 3)
        self.paper = (colour + PAPER * 1e-3) / (weight + 1e-3)[..., None]

    def crop(self, x0, y0, x1, y1, scale):
        """Transmittance of a region, resampled to `scale` pixels per unit."""
        k = self.k
        px = [int(round(v * k)) for v in (x0, y0, x1, y1)]
        part = self.img[max(px[1], 0) : px[3], max(px[0], 0) : px[2]]
        size = (int(round((x1 - x0) * scale)), int(round((y1 - y0) * scale)))
        part = cv2.resize(part, size, interpolation=cv2.INTER_AREA if scale < k else cv2.INTER_CUBIC).astype(np.float32)
        ph, pw = self.paper.shape[:2]
        gx = (np.linspace(x0, x1, size[0]) * k / self.w * pw - 0.5).astype(np.float32)
        gy = (np.linspace(y0, y1, size[1]) * k / self.h * ph - 0.5).astype(np.float32)
        paper = cv2.remap(self.paper, *np.meshgrid(gx, gy), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        return part / paper


# The black frame around the picture; anything touching it is trimmed here. (x, y) along its inner edge.
FRAME_TOP = [(55, 82.5), (200, 82.5), (300, 81.5), (500, 81.2), (700, 80.9), (900, 80.9), (1000, 82), (1200, 83), (1345, 85.5)]
FRAME_LEFT, FRAME_RIGHT, FRAME_BOTTOM = 67.5, 1324, 966

# Where two things touch on the block, a cut keeps them apart.
CUTS = [
    [(596, 201), (606, 197), (620, 193.2), (640, 188.6), (660, 185.4), (680, 183.6), (692, 180.5)],  # beam behind the upper crescent
    [(736, 131), (750, 135), (758, 137.6), (766, 140.2), (775, 143.2), (790, 147.4), (815, 154), (835, 160), (852, 165)],  # tube over the sun
    [(1072, 415), (1080, 423.6), (1087, 430.2), (1094, 437.8), (1100, 445.3), (1108, 455)],  # beam behind the lower crescent, right
    [(1026, 446), (1040, 452.6), (1052, 457.8), (1066, 463.6), (1080, 470.5)],  # ... and left
    [(820, 480), (830, 482.6), (838, 478), (843, 473)],
    [(1152, 548), (1160, 541.2), (1166, 536.4), (1174, 530)],  # crescent tip / great tube
    [(543, 223.4), (560, 216), (570, 211.8), (580, 207.6), (592, 202.8)],
    [(556, 412), (575, 406), (590, 402.4), (608, 400)],
    [(350, 268), (362, 262.7), (372, 256.4), (382, 250)],
    [(191, 462), (202, 481), (212, 497), (222, 513)],  # beam behind the left great tube
    [(254, 455), (262, 467), (270, 480), (278, 494)],
    [(626, 79), (633.5, 82.2), (628, 86.5), (635, 92.4), (642, 95.6), (646.6, 96)],  # splintered tube / orb
    [(1008, 127), (1030, 123.9), (1045, 121.8), (1068, 118.8)],
    [(926.6, 92), (926.6, 132)],
    [(848, 120.6), (860, 126), (868, 130.4), (878, 132.6), (892, 135.4)],
    [(1078, 695), (1089, 691), (1094, 681), (1101, 671)],  # great tube / smoke
    [(478, 571.5), (500, 571.8), (520, 572), (534, 572.6)],
    [(562, 543), (575, 545), (585, 546.8), (595, 548), (608, 550.4)],
    [(205, 336), (205, 372)],
    [(686, 478), (703, 481.4), (712, 485.2), (722, 488), (738, 493)],  # broken tube / flame
    [(1033, 588), (1033, 652)],
    [(1028, 387), (1040, 394.4), (1050, 401), (1062, 406.5)],
    [(1083, 305), (1100, 312.6), (1112, 318.6), (1127, 327.5)],
    [(383, 122.4), (400, 127), (410, 129.2), (420, 131.6), (434, 135.2)],
    [(640, 111.5), (660, 110.6), (672, 113.4), (684, 117.5), (696, 122)],  # splintered tube / blue orb
]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fill_holes(mask):
    h, w = mask.shape
    pad = np.zeros((h + 2, w + 2), np.uint8)
    pad[1:-1, 1:-1] = mask
    flood = pad.copy()
    cv2.floodFill(flood, None, (0, 0), 1)
    return ((flood == 0) | (pad == 1))[1:-1, 1:-1].astype(np.uint8)


def matte(sheet, box, scale, seeds, poly=None, minus=(), grow=0.9, threshold=0.13, close=1.6, solid=True):
    """Alpha for whatever is printed at `seeds`, found from the marks themselves.

    `poly` is a rough outline to stay inside; `minus` lists neighbours to stay out of.
    """
    x0, y0, x1, y1 = box
    ms = 3.0
    t = np.clip(sheet.crop(x0, y0, x1, y1, ms), 0, 1)
    h, w = t.shape[:2]
    pts = lambda line: np.round((np.asarray(line, np.float32) - (x0, y0)) * ms * 16).astype(np.int32)
    mark = (cv2.GaussianBlur(1 - t.min(2), (0, 0), 1.3) > threshold).astype(np.uint8)
    size = int(round(close * ms)) | 1
    mark = cv2.morphologyEx(mark, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size)))
    fence = np.zeros((h, w), np.uint8)
    for line in CUTS:
        cv2.polylines(fence, [pts(line)], False, 1, 2, cv2.LINE_8, 4)
    fx = (np.arange(w) + 0.5) / ms + x0
    fy = (np.arange(h) + 0.5) / ms + y0
    top = np.interp(fx, *zip(*FRAME_TOP))
    fence[(fy[:, None] < top[None]) | (fx[None] < FRAME_LEFT) | (fx[None] > FRAME_RIGHT) | (fy[:, None] > FRAME_BOTTOM)] = 1
    if poly is not None:
        inside = np.zeros((h, w), np.uint8)
        cv2.fillPoly(inside, [pts(poly)], 1, cv2.LINE_8, 4)
        fence[inside == 0] = 1
    for other in minus:
        cv2.fillPoly(fence, [pts(other)], 1, cv2.LINE_8, 4)
    mark[fence == 1] = 0
    mark = cv2.morphologyEx(mark, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    _, lab = cv2.connectedComponents(mark, connectivity=4)
    keep = np.zeros((h, w), np.uint8)
    for sx, sy in seeds:
        c = lab[int(np.clip((sy - y0) * ms, 0, h - 1)), int(np.clip((sx - x0) * ms, 0, w - 1))]
        if c:
            keep[lab == c] = 1
    if not keep.any():
        raise SystemExit(f"nothing printed at {seeds}")
    if solid:
        keep = fill_holes(keep)
    r = int(round(grow * ms))
    grown = cv2.dilate(keep, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
    rest = cv2.dilate(((mark == 1) & (keep == 0)).astype(np.uint8), np.ones((3, 3), np.uint8))
    grown[((fence == 1) | (rest == 1)) & (keep == 0)] = 0
    size = (int(round((x1 - x0) * scale)), int(round((y1 - y0) * scale)))
    a = cv2.resize(grown.astype(np.float32), size, interpolation=cv2.INTER_LINEAR)
    return smooth(0.3, 0.7, cv2.GaussianBlur(a, (0, 0), 0.5 * scale / ms + 0.4))


def polygon(box, scale, poly):
    """Alpha from a hand-traced outline, for figures standing against a busy background."""
    x0, y0, x1, y1 = box
    size = (int(round((x1 - x0) * scale)), int(round((y1 - y0) * scale)))
    big = np.zeros((size[1] * 2, size[0] * 2), np.uint8)
    cv2.fillPoly(big, [np.round((np.asarray(poly, np.float32) - (x0, y0)) * scale * 2 * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    a = cv2.resize(big, size, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    return smooth(0.25, 0.75, cv2.GaussianBlur(a, (0, 0), 1.1))


def ink_line(t, a, box, scale, line, width=2.6):
    """Carve a missing contour where the frame or another object cut a piece off."""
    pts = np.asarray(line, np.float32)
    seg = [pts[i] + (pts[i + 1] - pts[i]) * f for i in range(len(pts) - 1) for f in np.linspace(0, 1, 14)]
    seg = np.asarray(seg) + rng.normal(0, 0.12, (len(seg), 2))
    m = np.zeros(t.shape[:2], np.float32)
    for i in range(len(seg) - 1):
        p, q = ((seg[j] - box[:2]) * scale * 16 for j in (i, i + 1))
        w = max(1, int(round(width * scale * rng.uniform(0.86, 1.14))))
        cv2.line(m, tuple(int(v) for v in p), tuple(int(v) for v in q), 1.0, w, cv2.LINE_AA, 4)
    m = smooth(0.25, 0.75, cv2.GaussianBlur(m, (0, 0), 0.22 * scale))
    return t * (1 - m[..., None]) + INK * m[..., None], np.maximum(a, m)


def plug(t, box, scale, holes):
    """Paint out the pinholes left by the album the sheet was mounted in."""
    m = np.zeros(t.shape[:2], np.uint8)
    for x, y, r in holes:
        if box[0] < x < box[2] and box[1] < y < box[3]:
            cv2.circle(m, (int((x - box[0]) * scale), int((y - box[1]) * scale)), int(r * scale), 255, -1)
    if not m.any():
        return t
    return cv2.inpaint((np.clip(t, 0, 1) * 255).astype(np.uint8), m, 5, cv2.INPAINT_TELEA).astype(np.float32) / 255


PINHOLES = [(490.8, 400.4, 5), (918.4, 404.6, 5), (865.2, 118.2, 5), (551.4, 114.8, 5), (1050.6, 953, 5), (346, 947, 5), (1006, 827.6, 5)]


def straighten(t, a, angle):
    """Turn a piece so its long axis is level: tighter packing, and the game turns it back."""
    if not angle:
        return t, a
    h, w = a.shape
    c, s = abs(np.cos(np.radians(angle))), abs(np.sin(np.radians(angle)))
    nw, nh = int(w * c + h * s) + 2, int(h * c + w * s) + 2
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1)
    m[:, 2] += (nw / 2 - w / 2, nh / 2 - h / 2)
    return (
        cv2.warpAffine(t, m, (nw, nh), flags=cv2.INTER_CUBIC, borderValue=(1, 1, 1)),
        np.clip(cv2.warpAffine(a, m, (nw, nh), flags=cv2.INTER_LINEAR), 0, 1),
    )


def trim(t, a, pad=3):
    ys, xs = np.where(a > 0.02)
    y0, y1, x0, x1 = max(ys.min() - pad, 0), ys.max() + 1 + pad, max(xs.min() - pad, 0), xs.max() + 1 + pad
    return t[y0:y1, x0:x1], a[y0:y1, x0:x1], (x0, y0, x1, y1)


class Piece:
    def __init__(self, name, t, a, centre, angle, scale):
        full = (a.shape[1] / 2, a.shape[0] / 2)
        t, a, (x0, y0, x1, y1) = trim(t, a)
        # the trimmed centre, taken back through the straightening to sheet coordinates
        ox, oy = ((x0 + x1) / 2 - full[0]) / scale, ((y0 + y1) / 2 - full[1]) / scale
        c, s = np.cos(np.radians(angle)), np.sin(np.radians(angle))
        self.name, self.t, self.a, self.angle, self.scale = name, t, a, angle, scale
        self.x, self.y = centre[0] + ox * c - oy * s, centre[1] + ox * s + oy * c

    def rgba(self):
        clear = self.t * self.a[..., None] + (1 - self.a[..., None])
        return np.dstack([np.clip(clear, 0, 1), self.a])


def cut(sheet, name, box, seeds, angle=0, scale=3.0, poly=None, minus=(), caps=(), repair=None, **kw):
    t = plug(np.clip(sheet.crop(*box, scale), 0, 1.0), box, scale, PINHOLES)
    a = matte(sheet, box, scale, seeds, poly, minus, **kw)
    for line in caps:
        t, a = ink_line(t, a, box, scale, line)
    t, a = straighten(t, a, angle)
    if repair:
        t, a = repair(t, a, scale)
    return Piece(name, t, a, ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), angle, scale)


def trace(sheet, name, poly, scale=6.0):
    p = np.asarray(poly, np.float32)
    box = (*(p.min(0) - 2), *(p.max(0) + 2))
    t = plug(np.clip(sheet.crop(*box, scale), 0, 1.0), box, scale, PINHOLES)
    return Piece(name, t, polygon(box, scale, poly), ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), 0, scale)


# ---------- packing ----------


def pack(pieces, width, pad=6):
    """Shelf packing, tallest first. Good enough for a few dozen mostly long, thin things."""
    order = sorted(pieces, key=lambda p: -p.a.shape[0])
    shelves, y = [], pad
    spots = {}
    for p in order:
        h, w = p.a.shape
        for sh in shelves:
            if sh["x"] + w + pad <= width and h <= sh["h"]:
                break
        else:
            sh = {"x": pad, "y": y, "h": h}
            shelves.append(sh)
            y += h + pad
        spots[p.name] = (sh["x"], sh["y"])
        sh["x"] += w + pad
    height = (y + 3) // 4 * 4
    sheet = np.dstack([np.ones((height, width, 3), np.float32), np.zeros((height, width), np.float32)])
    rects = {}
    for p in pieces:
        x, y0 = spots[p.name]
        h, w = p.a.shape
        sheet[y0 : y0 + h, x : x + w] = p.rgba()
        rects[p.name] = {
            "rect": [x, y0, w, h],
            "at": [round(float(p.x), 2), round(float(p.y), 2)],
            "size": [round(w / p.scale, 2), round(h / p.scale, 2)],
            "angle": round(float(p.angle), 2),
        }
    return sheet, rects


def save_rgba(arr, name, quality):
    img = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")
    img.save(OUT / name, quality=quality, method=6, alpha_quality=92, exact=True)
    print(f"  {name}: {img.size[0]}x{img.size[1]}, {(OUT / name).stat().st_size // 1024} KB")


# ---------- what gets cut ----------

ORBS = """
salmon 240 119 21.5;brown 133 214 25.5;salmon 163 320 21;blue 93.5 337 21.5;blue 326.5 348 25;blue 506.5 330 22
brown 261 386 12.5;brown 416.5 380.5 21.5;blue 138 450 12;blue 414.5 439 12.5;salmon 372.5 485 25;blue 476 500 18.5
brown 178.5 549 25.5;salmon 107 621 21.5;blue 230.5 622 22;salmon 395.5 597 17.5;blue 506.5 600 25.5;blue 601.5 608.5 18
blue 724.5 617 22;salmon 812 595.5 19;blue 851 494.5 21.5;salmon 944.5 459.5 21;blue 561 198.5 18.5;blue 660 136 21.5
brown 518 107 21.5;brown 870 106 25.5;salmon 915 117 12;salmon 1039 148 25;blue 1151 156 21.5;salmon 1253 170 26
brown 1004.5 200 11;salmon 1296 111 12.5;blue 1304.5 218 12;blue 1145 273 18.5;brown 1213 298 26;blue 1277 368 20.5
salmon 1288 424 21;brown 1173.5 473 25.5
"""


def orbs(sheet):
    out = []
    count = {}
    for item in ORBS.replace("\n", ";").split(";"):
        if not item.strip():
            continue
        colour, x, y, r = item.split()
        x, y, r = float(x), float(y), float(r)
        count[colour] = count.get(colour, 0) + 1
        m = r + 6
        ring = [(x + (r + 5) * np.cos(a), y + (r + 5) * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 40, endpoint=False)]
        out.append(cut(sheet, f"orb-{colour}-{count[colour]}", (x - m, y - m, x + m, y + m), [(x + r - 1.6, y), (x, y + r - 1.6), (x - r + 1.6, y), (x, y)], poly=ring))
    return out


def mend_gap(x0, x1, step):
    """A beam that passes behind a crescent: carry its own wood across the gap, tapering as it goes."""

    def run(t, a, s):
        span = lambda x: np.where(a[:, int(x * s)] > 0.5)[0][[0, -1]].astype(np.float32)
        near, far = span(x0 - 5), span(x1 + 5)
        h, w = a.shape
        gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
        for c in range(int((x0 - 3) * s), int((x1 + 3) * s)):
            f = np.clip((c / s - x0) / (x1 - x0), 0, 1)
            top, bottom = near * (1 - f) + far * f
            st, sb = span(c / s + step)
            gx[:, c] = c + step * s
            gy[:, c] = st + (np.arange(h) - top) * (sb - st) / (bottom - top)
        xs = np.arange(w) / s
        inside = (smooth(x0 - 3, x0, xs) * (1 - smooth(x1, x1 + 3, xs)))[None, :]
        new = [cv2.remap(m, gx, gy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for m in (t, a)]
        return t * (1 - inside[..., None]) + new[0] * inside[..., None], a * (1 - inside) + new[1] * inside

    return run


def splinter_end(length, cut_at):
    """A beam whose far end is hidden: give it the same break as its near end, turned round."""

    def run(t, a, s):
        ys, xs = np.where(a > 0.5)
        left, right = xs.min(), int(xs.max() - cut_at * s)
        n = int(length * s)
        end_t, end_a = t[::-1, ::-1], a[::-1, ::-1]
        ex = np.where(end_a.max(0) > 0.5)[0].max()
        col = lambda arr, x: np.where(arr[:, x] > 0.5)[0].mean()
        dy = int(round(col(a, right - n) - col(end_a, ex - n)))
        join, soft = right - n, int(7 * s)
        put = lambda arr, fill: np.concatenate(
            [np.full_like(arr[:, : join - soft], fill), np.roll(arr, dy, 0)[:, ex - n - soft : ex - n - soft + arr.shape[1] - (join - soft)]], 1
        )
        end_t, end_a = put(end_t, 1.0), put(end_a, 0.0)
        end_t = np.pad(end_t, ((0, 0), (0, t.shape[1] - end_t.shape[1]), (0, 0)), constant_values=1.0)
        end_a = np.pad(end_a, ((0, 0), (0, a.shape[1] - end_a.shape[1])))
        # the wash is paler at one end of the plank than the other
        wood = lambda tt, aa: np.median(tt[:, join - soft : join + soft][aa[:, join - soft : join + soft] > 0.9], 0)
        end_t = np.clip(1 - (1 - end_t) * ((1 - wood(t, a)) / (1 - wood(end_t, end_a)))[None, None], 0, 1)
        f = smooth(join - soft, join + soft, np.arange(t.shape[1]))[None, :]
        out_t, out_a = t * (1 - f[..., None]) + end_t * f[..., None], a * (1 - f) + end_a * f
        return out_t, out_a

    return run


def sky(sheet):
    p = []
    add = lambda *a, **k: p.append(cut(sheet, *a, **k))
    # cannons and tubes
    add("tube-a", (64, 86, 384, 274), [(230, 180), (110, 118), (358, 246)], angle=25.7,
        poly=[(60, 90), (92, 91), (104, 95), (142, 108), (146, 116), (200, 145), (262, 170), (300, 196), (320, 206), (330, 213.5), (337, 220.5), (345, 226),
              (354, 227.6), (364, 229.4), (372, 234), (380, 246), (377, 253), (372, 256.4), (362, 262.7), (350, 268), (330, 262), (300, 242), (200, 190), (160, 170), (76, 136), (80, 108), (60, 107)])
    add("tube-b", (132, 336, 362, 648), [(240, 505), (170, 395), (320, 610), (172, 362)], angle=58.7)
    add("tube-c", (626, 76, 972, 200), [(800, 125), (915, 160), (660, 95)], angle=13.9,
        poly=[(641.5, 81.4), (692, 81), (966, 150), (966, 196), (940, 196), (684, 117.4), (652, 106.4), (646.4, 103), (645.8, 95.4), (632, 88.4), (633, 85), (641.4, 84.6)],
        caps=[[(642.6, 82.4), (668, 82), (696, 82.6)]])
    add("tube-d", (922, 78, 1284, 144), [(1080, 105), (940, 118), (1225, 105), (1262, 103)])
    add("tube-e", (656, 468, 1040, 652), [(840, 550), (1022, 620), (690, 492), (677, 497)], angle=20.2,
        minus=[[(684, 519), (704, 521.5), (713, 526), (713, 560), (684, 560)]])
    add("tube-f", (1026, 458, 1296, 700), [(1160, 585), (1060, 660), (1266, 486), (1275, 510)], angle=-40.8)
    # beams, "thick behind and slender before"
    add("beam-red-a", (200, 158, 542, 372), [(370, 275), (518, 190), (225, 356)], angle=-29,
        poly=[(202, 362), (204, 352), (240, 330), (300, 295), (340, 272), (350, 268), (362, 262.7), (372, 256.4), (382, 250), (400, 238), (450, 208), (518, 163), (526, 166),
              (538, 200), (500, 216), (420, 256), (340, 304), (268, 354), (258, 352), (256, 346), (232, 364)])
    add("beam-red-b", (300, 516, 788, 598), [(540, 560), (330, 540), (735, 565)], angle=4.5,
        minus=[[(690, 530), (716, 530), (716, 551), (690, 551.5)], [(690, 590.5), (716, 590.5), (716, 604), (690, 604)]])
    add("beam-red-c", (1034, 168, 1332, 294), [(1180, 230), (1300, 268), (1060, 200)], angle=15.5,
        caps=[[(1322.6, 257), (1321.6, 271), (1322.4, 284.6)]])
    add("beam-ochre-a", (304, 74, 694, 206), [(450, 122), (340, 95), (620, 180)], angle=15.2, repair=splinter_end(84, 30),
        poly=[(304, 76), (336, 76), (400, 90), (480, 119), (544, 142), (600, 164), (640, 177), (676, 186), (660, 186.5), (640, 190.5), (620, 196), (606, 200.5), (600, 197),
              (560, 182), (500, 161), (440, 144), (340, 118), (318, 104), (304, 90)])
    add("beam-ochre-b", (894, 290, 1316, 560), [(960, 505), (1200, 372), (1290, 312), (930, 535)], angle=-30.7, repair=mend_gap(175, 239, 66),
        poly=[(900, 530), (903, 522), (1034, 446), (1075, 422), (1180, 363), (1240, 330), (1295, 294), (1306, 297), (1298, 334), (1240, 364), (1200, 385), (1100, 446),
              (1070, 468), (1000, 513), (944, 552), (926, 552), (900, 536)])
    # crosses, alone and with an orb on every arm
    add("cross-a", (198, 220, 298, 318), [(249, 268)])
    add("cross-b", (546, 84, 630, 162), [(588, 122)], minus=[[(546, 145), (564, 150.5), (580, 154.5), (596, 153.5), (612, 157), (630, 162), (546, 162)]])
    add("cross-c", (938, 268, 1034, 362), [(986, 315), (986, 300)], minus=[[(938, 268), (945.4, 268), (945.4, 334), (938, 345)]])
    add("cross-d", (1172, 370, 1262, 462), [(1216, 416)])
    add("quad-a", (322, 122, 438, 236), [(378, 178), (351, 151), (407, 152), (349, 204), (402, 205)],
        poly=[(324, 122), (438, 122), (438, 236), (384, 236), (372, 228), (355, 226.8), (345, 226.2), (337, 221), (330, 214), (320, 206)])
    add("quad-b", (512, 398, 666, 556), [(590, 476), (594, 429), (543, 474), (634, 478), (584, 524)])
    add("quad-c", (1028, 304, 1136, 410), [(1081, 356), (1055, 331), (1108, 333), (1055, 381), (1107, 382)])
    add("quad-d", (982, 478, 1130, 616), [(1057, 547), (1056, 507), (1011, 550), (1101, 541), (1063, 586)])
    p += orbs(sheet)
    return p


def sun(sheet):
    box = (346, 126, 1190, 556)
    seeds = [(470, 265), (780, 330), (1000, 250), (520, 400), (1050, 420), (753, 160), (784, 448), (589, 295), (925, 295), (690, 325)]
    minus = [
        [(700, 118), (736, 130), (750, 133.6), (758, 136.4), (766, 139.6), (775, 142.8), (790, 147.4), (815, 154.6), (835, 160.6), (852, 165), (870, 170), (990, 200), (990, 110), (700, 110)],  # tube
        [(1000, 447), (1020, 446.5), (1030, 448.6), (1040, 452.6), (1052, 457.8), (1066, 463.6), (1080, 470.5), (1092, 478), (1040, 520), (930, 560), (890, 560), (890, 520)],  # beam
        [(1064, 408), (1072, 415), (1080, 423.6), (1087, 430.2), (1094, 437.8), (1100, 445.3), (1110, 457), (1200, 420), (1200, 366), (1130, 392)],  # beam, far side
        [(945.4, 284), (972, 274), (996, 274), (1030, 292), (1030, 324), (1002, 360), (972, 360), (945.4, 334)],  # cross
        [(664, 472), (690, 478.5), (703, 481.9), (712, 485.6), (722, 488.5), (738, 493.5), (800, 512), (800, 560), (640, 560), (640, 472)],  # tube
        [(692, 438), (706.5, 438), (708, 455), (706.5, 470), (706, 482), (692, 486)],  # the fold in the sheet
        [(1096, 306.5), (1104, 311), (1112, 316), (1120, 323), (1130, 331.5), (1138, 339), (1120, 345), (1096, 330)],  # splashes from blue orbs
        [(536, 227), (548, 223.5), (560, 219.5), (570, 215.3), (580, 210.9), (592, 205), (592, 196), (536, 210)],
    ]
    return cut(sheet, "sun", box, seeds, scale=3.1, minus=minus, close=1.2, grow=0.8)


def spear(sheet):
    box, scale = (62, 602, 926, 780), 2.2
    minus = [  # old paste under the block, and the fold in the sheet
        [(548, 745.5), (560, 746.5), (578, 748.5), (590, 751), (590, 775), (548, 775)],
        [(805, 742.5), (813, 745), (826, 748.8), (840, 752.6), (852, 756.5), (852, 780), (805, 780)],
        [(697, 640), (712, 640), (712, 661.8), (697, 661.8)],
    ]
    piece = cut(sheet, "spear", box, [(500, 690), (860, 690)], scale=scale, minus=minus)
    fold = np.zeros(piece.a.shape, np.uint8)
    left, top = piece.x - piece.a.shape[1] / 2 / scale, piece.y - piece.a.shape[0] / 2 / scale
    fold[int((655 - top) * scale) : int((732 - top) * scale), int((699 - left) * scale) : int((708 - left) * scale)] = 255
    fold[piece.a < 0.99] = 0
    piece.t = cv2.inpaint((piece.t * 255).astype(np.uint8), fold, 4, cv2.INPAINT_NS).astype(np.float32) / 255
    return piece


MAN_IN_BLUE = [
    (791.5, 909.5), (793.5, 908), (797, 907.3), (801, 907.3), (804.5, 908.3), (806.3, 910.3), (807.8, 912.5), (808.3, 914.3), (807.6, 915.6),
    (812, 915.3), (816.5, 915.2), (819.5, 915.6), (820.8, 914.4), (822, 912), (822.6, 910.3), (823.8, 909.2), (824.8, 909), (825.8, 909.6),
    (827, 911), (828.2, 912.5), (828.3, 914.5), (827.6, 917), (826.6, 919), (825.6, 921.3), (824.8, 922.9), (824.3, 924), (823.3, 926.5),
    (822, 928.5), (820.3, 930.2), (821.7, 933), (823, 936), (823, 938.4), (820.5, 940), (818.4, 941), (818.4, 944), (819.1, 948), (819.7, 951),
    (819.6, 953.9), (815.2, 954.1), (815.3, 956), (814.8, 959), (814.5, 962), (814.3, 964.6), (815.8, 965.8), (818.2, 967), (818.2, 968.8),
    (809.4, 968.8), (809.6, 967), (809.9, 963), (809.5, 959), (809, 956), (809.2, 953.9), (805, 953.7), (802.7, 954.2), (802.5, 955.8),
    (801, 958.5), (799.8, 961), (798, 964), (797.2, 966.6), (798.6, 967.6), (798.4, 968.8), (787, 968.8), (787, 967.4), (788.4, 966.3),
    (790.6, 965.5), (793, 964.3), (794, 962), (795.2, 958), (796.6, 953.8), (795, 953.6), (793.3, 956), (792, 958.3), (790.6, 959.4),
    (789.5, 958.7), (789.8, 957), (791.3, 954), (792.2, 952.4), (789.5, 951.6), (789, 950.5), (789.6, 948.5), (790.3, 946.5), (791.2, 945.3),
    (792.6, 944), (792.4, 941), (792.2, 938), (791.9, 935.5), (791.7, 933.8), (788.4, 931.9), (786, 930.4), (784.8, 928.3), (783.8, 926),
    (782.6, 924.5), (782.4, 922.5), (783.3, 919.8), (786, 918.9), (789, 919), (792, 918.6), (794.3, 917.7), (793, 916.7), (791.3, 915.5),
    (790.6, 913.5), (790.6, 911.3),
]
MAN_IN_RED = [
    (874.7, 893.5), (875.6, 892.4), (878, 891.8), (881, 892), (883, 892.5), (884.8, 892.2), (886.3, 892.8), (887, 894), (887.3, 895.5),
    (887.7, 897.5), (887.4, 899.4), (887.2, 900.1), (889, 900.4), (891.5, 901.2), (894, 901.9), (896.2, 901.5), (897.3, 900.3), (899, 899.5),
    (899.7, 898.3), (900.6, 896.5), (901.3, 894.5), (902.3, 892.9), (903.6, 892), (905.2, 892.4), (905.2, 893.6), (904.6, 894.4), (906.3, 895.8),
    (906.1, 896.8), (904.8, 897.3), (903.4, 898.2), (904.4, 899.6), (904.2, 901.5), (903.2, 903.8), (902.3, 905.5), (901, 907.5), (899, 909.3),
    (896.5, 910.4), (894, 910.4), (893.4, 911.2), (894, 913), (894, 915), (894.3, 917), (895.1, 919), (896.4, 921.5), (898, 924), (899.3, 926),
    (899, 927), (897.5, 926.9), (896.2, 926), (895.6, 928), (895.1, 930), (895, 932.3), (895, 935), (894.8, 938), (894.3, 941), (893.8, 944.5),
    (894.5, 945.5), (896.5, 947.3), (898, 949.3), (898.1, 951.5), (897.3, 952.3), (895.5, 951.5), (892, 950.2), (889.5, 949.4), (887.6, 948.8),
    (887.7, 946.5), (888.6, 944), (888.9, 941.5), (888.6, 939), (887.4, 937), (886.8, 935.3), (887.2, 933.4), (886, 933.2), (884, 933.1),
    (882.6, 933.1), (882.4, 935.5), (882.2, 938), (881, 941), (879.7, 943.3), (878.3, 945.5), (877.3, 948), (876.6, 949.7), (874.3, 950.4),
    (872.3, 951), (871, 950.3), (870.6, 949.5), (869.4, 949), (869.5, 948), (871, 946.6), (873, 945.3), (875.2, 944), (875.4, 942), (875, 940),
    (875.2, 937.5), (875.8, 935.5), (876.3, 933.5), (876.4, 931), (877, 928.5), (877.4, 925.4), (874, 926.2), (871, 927), (869, 927.6),
    (867.4, 926.5), (868.5, 925.4), (871, 924.5), (874, 922.5), (876.5, 920.3), (878.5, 918.3), (879.6, 916.4), (878.6, 915.7), (877, 917),
    (875, 918), (872.5, 917.7), (869.5, 917.3), (867, 916.5), (865.3, 915.3), (864.6, 914.6), (865, 914), (864.6, 912.5), (863.9, 911),
    (864.3, 910), (865.5, 910.3), (867, 911.8), (869, 912.4), (871, 912.3), (873, 911.9), (873.7, 911), (873.7, 910.3), (875, 909.4),
    (875.5, 907.8), (875.7, 905.5), (876.3, 904), (878, 903.2), (880.2, 902.5), (881.2, 901.4), (881, 900.2), (880, 899.2), (878.2, 898.6),
    (876.6, 898), (875, 897), (874.7, 895),
]
HAMLET = [(903, 889), (903, 868), (921, 850), (934, 834), (944, 826), (955, 836), (956, 844), (962, 838), (984, 830), (992, 838), (1000, 852), (1009, 852), (1021, 878), (1021, 885.6), (1000, 886.4), (960, 888.6), (930, 889.6)]
TENTS = [(1164.6, 850.4), (1164.6, 826), (1172, 818), (1176, 796), (1200, 803), (1214, 794), (1234, 794), (1256, 806), (1290, 812), (1306, 822), (1322, 822), (1323.4, 852.6), (1280, 852.4), (1230, 851)]
CHURCH = [(1067, 955.6), (1066, 930), (1071, 922), (1076, 900), (1083, 896), (1086, 903), (1108.4, 904), (1110.4, 890), (1117, 876), (1118, 858), (1123, 858), (1123, 876), (1128, 894), (1128.4, 915.6), (1141, 920), (1153, 933), (1154, 938), (1152.6, 957), (1100, 957)]
TREE_A = [(1026, 947), (1026, 934), (1033, 921), (1044, 919), (1055, 923), (1062, 934), (1061, 946), (1052, 950.4), (1036, 950.4)]
TREE_B = [(1141, 922), (1140, 912), (1147, 908.6), (1155, 910.8), (1160.4, 918), (1178, 917), (1179, 925), (1188, 930), (1196, 938), (1190, 951), (1175, 959), (1161, 959), (1152, 946), (1151, 936)]


def land(sheet):
    p = [trace(sheet, "man-blue", MAN_IN_BLUE, 8.6), trace(sheet, "man-red", MAN_IN_RED, 8.6)]
    add = lambda *a, **k: p.append(cut(sheet, *a, **k))
    add("hamlet", (900, 824, 1024, 892), [(930, 880), (980, 850), (945, 838), (1000, 886)], poly=HAMLET, scale=5.0, close=1.2)
    add("tents", (1162, 790, 1326, 856), [(1185, 840), (1180, 810), (1245, 838), (1290, 840), (1222, 800), (1212, 848)], poly=TENTS, scale=5.0, close=1.2)
    add("church", (1062, 854, 1158, 960), [(1110, 925), (1119, 890), (1100, 950)], poly=CHURCH, scale=5.4, close=1.2)
    add("tree-a", (1022, 914, 1066, 954), [(1044, 936)], poly=TREE_A, scale=5.4)
    add("tree-b", (1136, 902, 1200, 962), [(1168, 940), (1150, 920)], poly=TREE_B, scale=5.4)
    add("plume-a", (922, 690, 1118, 866), [(1000, 760), (1040, 800), (1080, 830)], scale=4.0,
        poly=[(924, 694), (1050, 694), (1066, 760), (1072, 776), (1074, 792), (1084, 797), (1090, 805), (1095, 813), (1099, 821), (1104, 826), (1107.4, 829.6), (1110, 838), (1110, 851.4), (1100, 852), (1094, 845.6), (1080, 844), (1058, 848), (1044, 846), (1036, 839), (1020, 836), (1007, 822), (990, 824), (940, 806), (924, 760)])
    add("plume-b", (1062, 666, 1182, 876), [(1120, 720), (1130, 780), (1140, 840)], scale=4.0,
        poly=[(1066, 700), (1084, 694), (1094, 682), (1102, 672), (1140, 668), (1180, 690), (1180, 760), (1166, 800), (1160, 822), (1163, 850), (1161, 861), (1150, 868), (1140, 860), (1130, 846), (1118, 834), (1101, 812), (1086, 790), (1070, 760)])
    # smoke from the chimneys of the town
    for name, poly, seed in [
        ("curl-a", [(227, 854), (244, 854), (244, 872), (241.5, 880), (239, 890), (238, 893.2), (233.2, 893.2), (231.6, 880), (226, 868)], (234, 857)),
        ("curl-b", [(177.5, 859), (191, 859), (191, 872), (186.5, 879), (187, 884.4), (182, 884.4), (179.6, 880), (180, 873), (177.5, 868)], (181, 862.4)),
        ("curl-c", [(416, 853), (429, 853), (429, 866), (426, 885.6), (422, 885.6), (418.6, 868), (416, 864)], (422, 856.4)),
    ]:
        xs, ys = zip(*poly)
        add(name, (min(xs) - 1, min(ys) - 1, max(xs) + 1, max(ys) + 1), [seed], poly=poly, scale=8.0, close=1.0, grow=0.7)
    return p


def city(sheet):
    """The whole town, with the sky lifted off from above."""
    box, scale = (67, 762, 657, 962), 5.2
    t = plug(np.clip(sheet.crop(*box, scale), 0, 1), box, scale, PINHOLES)
    s = cv2.resize(t, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    mark = (cv2.GaussianBlur(1 - s.min(2), (0, 0), 1.1) > 0.15).astype(np.uint8)
    mark = cv2.morphologyEx(mark, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    _, lab, st, _ = cv2.connectedComponentsWithStats(mark, connectivity=8)
    mark = (lab == (1 + np.argmax(st[1:, 4]))).astype(np.uint8)
    mark[-3:] = 1
    pad = np.zeros((mark.shape[0] + 2, mark.shape[1] + 2), np.uint8)
    pad[1:-1, 1:-1] = mark
    pad[-1], pad[:, 0], pad[:, -1] = 1, 0, 0
    flood = pad.copy()
    cv2.floodFill(flood, None, (mark.shape[1] // 2, 0), 2)
    land_ = (flood != 2)[1:-1, 1:-1].astype(np.uint8)
    land_ = cv2.dilate(land_, np.ones((3, 3), np.uint8)).astype(np.float32)
    a = smooth(0.3, 0.7, cv2.GaussianBlur(cv2.resize(land_, (t.shape[1], t.shape[0]), interpolation=cv2.INTER_LINEAR), (0, 0), 1.2))
    return Piece("city", t, a, ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), 0, scale)


# ---------- paper ----------


def paper_tile(text_path, size=1024):
    """A seamless sheet of the print's own rag paper, quilted from the blank foot of the text half."""
    img = np.asarray(Image.open(text_path).convert("RGB"))
    k = img.shape[1] / 1400
    strips = []
    for x0, y0, x1, y1 in [(722, 486, 1372, 600), (40, 505, 420, 604)]:
        s = img[int(y0 * k) : int(y1 * k), int(x0 * k) : int(x1 * k)].astype(np.float32)
        s = cv2.resize(s, None, fx=0.42, fy=0.42, interpolation=cv2.INTER_AREA)
        s = s / cv2.GaussianBlur(s, (0, 0), 30)
        # stains and burn specks would show up again in every repeat of the tile
        stain = np.maximum((1 - cv2.GaussianBlur(s, (0, 0), 2.2)).max(2) / 0.16, np.ptp(cv2.GaussianBlur(s, (0, 0), 5), 2) / 0.055)
        strips.append((s, stain))
    n = 190
    ramp = np.sin(np.linspace(0, np.pi, n)) ** 1.4
    window = np.outer(ramp, ramp).astype(np.float32)[..., None] + 1e-4
    acc, weight = np.zeros((size, size, 3), np.float32), np.zeros((size, size, 1), np.float32)
    for gy in range(0, size, 82):
        for gx in range(0, size, 82):
            tries = []
            for _ in range(60):
                s, stain = strips[0] if rng.random() < 0.8 else strips[1]
                y, x = rng.integers(0, s.shape[0] - n), rng.integers(0, s.shape[1] - n)
                tries.append((max(stain[y : y + n, x : x + n].max(), 0.9), len(tries), s[y : y + n, x : x + n]))
            q = np.rot90(min(tries)[2], rng.integers(0, 4) if rng.random() < 0.35 else 2 * rng.integers(0, 2))
            ys, xs = (np.arange(n) + gy + rng.integers(-9, 9)) % size, (np.arange(n) + gx + rng.integers(-9, 9)) % size
            # one patch wins outright nearly everywhere, so fibres stay whole instead of averaging to mush
            w = window**9
            acc[np.ix_(ys, xs)] += q * w
            weight[np.ix_(ys, xs)] += w
    tile = acc / weight
    wide = np.stack([cv2.GaussianBlur(np.tile(tile[..., c], (3, 3)), (0, 0), 40)[size : 2 * size, size : 2 * size] for c in range(3)], 2)
    tile = (tile / wide - 1) * 1.15 + 1
    img = Image.fromarray(np.clip(tile * 200, 0, 255).astype(np.uint8))
    img.save(OUT / "paper.webp", quality=86, method=6)
    print(f"  paper.webp: {size}x{size}, {(OUT / 'paper.webp').stat().st_size // 1024} KB")


def page(text_path):
    """The opening of the text, which turns out to be what lies behind the picture."""
    t = np.clip(Sheet(text_path).crop(30, 76, 692, 502, 2.1), 0, 1)
    img = Image.fromarray((t * 255 + 0.5).astype(np.uint8))
    img.save(OUT / "page.webp", quality=80, method=6)
    print(f"  page.webp: {img.size[0]}x{img.size[1]}, {(OUT / 'page.webp').stat().st_size // 1024} KB")


def broadsheet(pic_path, text_path, width=2400):
    """The opening image: picture above, text below, as the sheet was sold."""
    pic, txt = (Image.open(p).convert("RGB") for p in (pic_path, text_path))
    k, j = pic.size[0] / 1400, txt.size[0] / 1400
    top = pic.crop([int(v * k) for v in (20, 26, 1378, 984)])
    left = txt.crop([int(v * j) for v in (22, 22, 692, 610)])
    right = txt.crop([int(v * j) for v in (712, 70, 1380, 606)])
    top = top.resize((width, round(width * top.size[1] / top.size[0])), Image.LANCZOS)
    half = width // 2 - 8
    left = left.resize((half, round(half * left.size[1] / left.size[0])), Image.LANCZOS)
    right = right.resize((half, round(half * right.size[1] / right.size[0])), Image.LANCZOS)
    drop = round(half * 48 / 670)
    out = Image.new("RGB", (width, top.size[1] + max(left.size[1], right.size[1] + drop) + 14), (231, 214, 180))
    out.paste(top, (0, 0))
    out.paste(left, (0, top.size[1] + 14))
    out.paste(right, (width - half, top.size[1] + 14 + drop))
    dest = ROOT / "public" / "broadsheet-1561.jpg"
    out.save(dest, quality=80, optimize=True, progressive=True)
    print(f"  broadsheet-1561.jpg: {out.size[0]}x{out.size[1]}, {dest.stat().st_size // 1024} KB")


def icon(sheet, size=128):
    """The face of the sun, for the browser tab."""
    x, y, r = 783.2, 322, 97.5
    t = np.clip(sheet.crop(x - r, y - r, x + r, y + r, 4 * size / (2 * r)), 0, 1)
    side = t.shape[0]
    v, u = (np.mgrid[0:side, 0:side] + 0.5) / side * 2 - 1
    disc = smooth(1.0, 0.985, np.hypot(u, v))
    # a touch more contrast, or the eyes are lost at sixteen pixels
    rgb = np.clip((t - 0.25) * 1.2 + 0.2, 0, 1) * PAPER / 255
    img = Image.fromarray((np.dstack([rgb, disc]) * 255 + 0.5).astype(np.uint8), "RGBA").resize((size, size), Image.LANCZOS)
    dest = ROOT / "public" / "favicon.png"
    img.save(dest, optimize=True)
    print(f"  favicon.png: {size}x{size}, {dest.stat().st_size // 1024} KB")


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    OUT.mkdir(parents=True, exist_ok=True)
    sheet = Sheet(sys.argv[1])
    manifest = {}
    for name, pieces, width, quality in [
        ("sky", sky(sheet), 2048, 84),
        ("land", land(sheet), 2048, 86),
        ("sun", [sun(sheet)], 0, 84),
        ("spear", [spear(sheet)], 0, 80),
        ("city", [city(sheet)], 0, 84),
    ]:
        width = width or (pieces[0].a.shape[1] + 15) // 4 * 4
        img, rects = pack(pieces, width)
        save_rgba(img, f"{name}.webp", quality)
        manifest[name] = {"size": [img.shape[1], img.shape[0]], "pieces": rects}
    paper_tile(sys.argv[2])
    page(sys.argv[2])
    broadsheet(sys.argv[1], sys.argv[2])
    icon(sheet)
    (ROOT / "src" / "print-atlas.json").write_text(json.dumps(manifest, indent=1) + "\n")


if __name__ == "__main__":
    main()
