"""Technical drawing of the ornithopter, traced from the Blender model itself: profile, top, front.

    python production/blender/scripts/draw_ornithopter.py [--out FOLDER] [--scale 66]

Blender gives, for each view, what every pixel shows (orientation, depth, material). The ink follows the folds, the
steps in depth and the borders between materials; then come a light wash, the measures and the names. The drawing
can therefore never disagree with the model. Writes ornithopter_plan.jpg.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import build_ornithopter as B  # noqa: E402
import flight as F  # noqa: E402
import rig as R  # noqa: E402
import thopter_plan as P  # noqa: E402
import thopter_shader as TS  # noqa: E402

FONTS = HERE.parent / "assets" / "fonts"
INK, WASH, COPPER, PAPER = (0.155, 0.100, 0.066), (0.80, 0.68, 0.50), (0.80, 0.47, 0.20), (0.945, 0.910, 0.845)
Y = lambda s: s - P.CG                                                   # from a station along the craft to its y
# right, up, back of the picture in craft axes; what it frames: from left to right, from bottom to top (metres)
VIEWS = {"side": (((0, 1, 0), (0, 0, 1), (1, 0, 0)), (Y(-1.6), Y(23.6)), (-3.75, 7.6)),
         "top": (((0, 1, 0), (-1, 0, 0), (0, 0, 1)), (Y(-1.6), Y(23.6)), (-15.0, 15.0)),
         "front": (((1, 0, 0), (0, 0, 1), (0, -1, 0)), (-15.0, 15.0), (-3.75, 7.6))}


def passes(view, px, folder):
    """Orientation, depth and material seen by each pixel of one view."""
    import OpenEXR
    axes, (l, r), (b, t) = VIEWS[view]
    sc = bpy.context.scene
    cam = bpy.data.objects.get("CAM_" + view)
    if cam is None:
        cam = bpy.data.objects.new("CAM_" + view, bpy.data.cameras.new("CAM_" + view))
        sc.collection.objects.link(cam)
    sc.camera = cam
    m = Matrix([(*c, 0) for c in np.array(axes, float).T] + [(0, 0, 0, 1)])
    mid = np.array(axes[0]) * (l + r) / 2 + np.array(axes[1]) * (b + t) / 2 + np.array(axes[2]) * 40.0
    m.translation = mid
    cam.matrix_world = m
    c = cam.data
    c.type, c.ortho_scale, c.clip_end = "ORTHO", max(r - l, t - b), 200.0
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = round((r - l) * px), round((t - b) * px), 100
    f = Path(folder) / f"_plan_{view}.exr"
    sc.render.filepath = str(f)
    bpy.ops.render.render(write_still=True)
    ch = {k: v.pixels for part in OpenEXR.File(str(f)).parts for k, v in part.channels.items()}
    key = lambda s: next(v for k, v in ch.items() if s in k)
    f.unlink()
    n = np.stack([key("Normal." + c) for c in "XYZ"], -1).astype(np.float32)
    return n @ np.array(axes, np.float32).T, np.minimum(np.asarray(key("Depth"), np.float32), 100.0), np.round(key("Material Index")).astype(int)


def ink(n, z, m, px, index):
    """Lines and wash of one view, on paper; half the size of what comes in."""
    leaf, sky = m == index["leaf"], m == 0
    e, s = np.zeros(z.shape, np.float32), np.zeros(z.shape, np.float32)
    for ax in (0, 1):
        roll = lambda a, k=-1: np.roll(a, k, ax)
        m2 = roll(m)
        both = leaf & roll(leaf)
        fold = np.clip((1 - np.sum(n * roll(n), -1) - 0.05) / 0.30, 0, 1) * ~(sky & roll(sky))
        e = np.maximum(e, np.where(both, 0.35 * fold, fold))
        e = np.maximum(e, (m != m2) * np.where(leaf | roll(leaf), 0.45, 0.90))
        lap = np.abs(roll(z) - 2 * z + roll(z, 1)) * px / 2                 # step in depth, blind to slanted planes; 1 = a pixel deep
        s = np.maximum(s, np.where(both, 0, np.clip((lap - 2.5) / 6.0, 0, 1)) * ~(sky & roll(sky)))
        s = np.maximum(s, (sky != roll(sky)) * 1.5)
    s = nd.gaussian_filter(nd.maximum_filter(s, 3), 0.8)
    line = np.clip(np.maximum(0.80 * e, s), 0, 1)
    h, w = z.shape[0] // 2, z.shape[1] // 2
    down = lambda a: a[:2 * h, :2 * w].reshape(h, 2, w, 2, *a.shape[2:]).mean((1, 3))
    line, solid, copper = down(line), down((~sky).astype(np.float32)), down(leaf.astype(np.float32))
    glass, bronze = down((m == index["glass"]).astype(np.float32)), down((m == index["bronze"]).astype(np.float32))
    light = np.array([-0.45, 0.62, 0.64], np.float32)
    shade = nd.gaussian_filter(down(np.clip(0.95 - n @ light, 0, 1.4) * ~sky), 1.0)
    lit = lambda c, k: 1 - k[..., None] * (1 - np.array(c, np.float32))
    c = np.ones((h, w, 3), np.float32)
    c *= lit(WASH, 0.75 * solid * np.clip(shade, 0, 1))
    c *= lit((0.72, 0.63, 0.52), 0.55 * solid * np.clip(shade - 0.62, 0, 1))
    c *= lit(COPPER, 0.50 * copper + 0.35 * bronze)
    c *= lit((0.62, 0.50, 0.36), 0.55 * glass)
    return c * (1 - line[..., None]) + np.array(INK, np.float32) * line[..., None], solid


def paper(h, w):
    rng = np.random.default_rng(3)
    grain = nd.gaussian_filter(rng.normal(size=(h, w)).astype(np.float32), 1.1)
    fibre = nd.gaussian_filter(rng.normal(size=(h, w)).astype(np.float32), (0.7, 5))
    return np.array(PAPER, np.float32) * (1 + 0.010 * grain / grain.std() + 0.008 * fibre / fibre.std())[..., None]


class Page:
    """The sheet, in metres of the craft."""

    def __init__(self, w, h, px):
        self.px, self.a = px, paper(int(h * px), int(w * px))
        self.places = {}

    def view(self, name, picture, x, y, scale=1.0):
        """x, y: where the origin of the craft stands on the page."""
        _, (l, r), (b, t) = VIEWS[name]
        i, j = int((y - t * scale) * self.px), int((x + l * scale) * self.px)
        h, w = min(picture.shape[0], self.a.shape[0] - i), min(picture.shape[1], self.a.shape[1] - j)
        self.a[i:i + h, j:j + w] *= picture[:h, :w]
        if scale == 1.0:
            self.places[name] = (x, y)

    def start_text(self):
        self.im = Image.fromarray((np.clip(self.a, 0, 1) * 255 + 0.5).astype(np.uint8))
        self.d = ImageDraw.Draw(self.im)

    def at(self, name, u, v):
        x, y = self.places[name]
        return x + u, y - v

    def font(self, size, serif=False):
        f = ImageFont.truetype(str(FONTS / ("IbarraRealNova-Bold-latin.ttf" if serif else "B612-Regular-latin.ttf")), int(size * self.px))
        return f

    def text(self, x, y, t, size=0.30, serif=False, anchor="ls", color=INK):
        self.d.text((x * self.px, y * self.px), t, font=self.font(size, serif), fill=tuple(int(255 * c) for c in color), anchor=anchor)

    def line(self, pts, w=0.014, color=INK):
        self.d.line([(x * self.px, y * self.px) for x, y in pts], fill=tuple(int(255 * c) for c in color), width=max(1, round(w * self.px)))

    def note(self, at, to, t, side=1):
        """A name, on the right of the point `to` (side=-1: on its left), and a line from its nearest edge to what it names."""
        c, rows, size = (0.66, 0.34, 0.16), t.split("\n"), 0.27
        w = max(self.d.textlength(row, font=self.font(size)) for row in rows) / self.px
        x0 = to[0] + 0.12 if side > 0 else to[0] - 0.12 - w
        if x0 - 0.1 < at[0] < x0 + w + 0.1:                                  # right above or below the name
            end = (min(max(at[0], x0 + 0.3), x0 + w - 0.3), to[1] + 0.36 * len(rows) - 0.12 if at[1] > to[1] else to[1] - 0.28)
        else:
            end = (x0 - 0.12 if at[0] < x0 else x0 + w + 0.12, to[1])
        self.line([at, end], 0.018, c)
        k = 0.055 * self.px
        self.d.ellipse([at[0] * self.px - k, at[1] * self.px - k, at[0] * self.px + k, at[1] * self.px + k], fill=tuple(int(255 * v) for v in c))
        for i, row in enumerate(rows):
            self.text(to[0] + 0.12 * side, to[1] + 0.10 + 0.36 * i, row, size, anchor="ls" if side > 0 else "rs")

    def measure(self, a, b, t):
        self.line([a, b], 0.014)
        flat = abs(a[1] - b[1]) < abs(a[0] - b[0])
        for q in (a, b):
            self.line([(q[0], q[1] - 0.16), (q[0], q[1] + 0.16)] if flat else [(q[0] - 0.16, q[1]), (q[0] + 0.16, q[1])], 0.016)
        x, y = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        w = self.d.textlength(t, font=self.font(0.32)) / self.px / 2 + 0.12
        self.d.rectangle([(x - w) * self.px, (y - 0.24) * self.px, (x + w) * self.px, (y + 0.24) * self.px], fill=tuple(int(255 * v) for v in PAPER))
        self.text(x, y, t, 0.32, anchor="mm")


def plain_scene(sc):
    """One look per pixel, no light: what the drawing needs and nothing else."""
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.pixel_filter_type, c.filter_width, c.max_bounces = 1, False, False, "BLACKMAN_HARRIS", 0.01, 0
    vl = sc.view_layers[0]
    vl.use_pass_normal = vl.use_pass_z = vl.use_pass_material_index = True
    sc.render.use_persistent_data = True
    s = sc.render.image_settings
    s.media_type = "MULTI_LAYER_IMAGE"
    s.file_format, s.color_depth = "OPEN_EXR_MULTILAYER", "32"


def prepare():
    """The craft on its legs, wings spread, in a scene where only shapes matter."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    mats = TS.materials("military")
    rig, obs = B.assemble(mats, sc.collection)
    R.pose(rig, F.ready())
    index = {}
    for i, (k, m) in enumerate(mats.items()):
        m.pass_index = index[k] = i + 1
    for k, m in mats.items():                                            # nothing is see-through on a drawing
        nt = m.node_tree
        nt.nodes.clear()
        nt.links.new(nt.nodes.new("ShaderNodeBsdfDiffuse").outputs[0], nt.nodes.new("ShaderNodeOutputMaterial").inputs[0])
    plain_scene(sc)
    return rig, obs, index


def size_of(obs, *names):
    """Smallest and largest corner of the pieces whose names start so, as they stand: metres in craft axes."""
    dg = bpy.context.evaluated_depsgraph_get()
    lo, hi = np.full(3, 1e9), np.full(3, -1e9)
    for n, o in obs.items():
        if n.startswith(names):
            e = o.evaluated_get(dg)
            m = e.to_mesh()
            v = np.empty(3 * len(m.vertices), np.float32)
            m.vertices.foreach_get("co", v)
            v = v.reshape(-1, 3) @ np.array(e.matrix_world.to_3x3()).T + np.array(e.matrix_world.translation)
            lo, hi = np.minimum(lo, v.min(0)), np.maximum(hi, v.max(0))
            e.to_mesh_clear()
    return lo, hi


def draw(out, px):
    t0 = time.time()
    out.mkdir(parents=True, exist_ok=True)
    rig, obs, index = prepare()
    hull, guns, fins = (size_of(obs, *n) for n in (("head", "thorax", "tail"), ("gun",), ("fin",)))
    size = dict(nose=hull[0][1], tail=hull[1][1], muzzle=guns[0][1], fins=fins[1][1], spines=size_of(obs, "spines")[1][2], span=2 * max(d["hinge"][1] + d["length"] for d in P.WINGS.values()))
    print(f"model {time.time() - t0:.0f} s", {k: round(float(v), 2) for k, v in size.items()}, flush=True)
    page = Page(60.0, 45.2, px)
    where = {"side": (11.4, 9.0), "top": (11.4, 28.6), "front": (43.6, 9.0)}
    for name, (x, y) in where.items():
        picture, _ = ink(*passes(name, 2 * px, out), 2 * px, index)
        page.view(name, picture, x, y)
        print(f"{name} {time.time() - t0:.0f} s", flush=True)
    for name, pose, (x, y) in (("side", F.glide(0.0), (35.2, 39.6)), ("top", F.parked(), (49.6, 39.3))):      # half size
        R.pose(rig, pose)
        picture, _ = ink(*passes(name, 0.92 * px, out), 0.92 * px, index)
        page.view(name, picture, x, y, 0.46)
        print(f"{name}, small {time.time() - t0:.0f} s", flush=True)
    page.start_text()
    annotate(page, size)
    page.im.convert("RGB").save(out / "ornithopter_plan.jpg", quality=90, subsampling=0, optimize=True)
    print("drawn", page.im.size, f"{time.time() - t0:.0f} s", flush=True)


def annotate(page, size):
    S = lambda s, z: page.at("side", Y(s), z)
    T = lambda s, x: page.at("top", Y(s), -x)
    A = lambda x, z: page.at("front", x, z)
    G = P.GROUND
    fr = lambda v, d=1: f"{v:.{d}f}".replace(".", ",") + " m"
    (_, side, _), (_, front, _) = VIEWS["side"], VIEWS["front"]
    for a, b in ((page.at("side", side[0], G), page.at("side", side[1], G)), (A(front[0], G), A(front[1], G))):
        page.line([a, b], 0.018, (0.54, 0.42, 0.28))
    page.note(S(1.55, 0.18), S(-1.5, 3.4), "Cockpit blindé : deux yeux\nà facettes sous un sourcil d’acier")
    page.note(S(0.2, -1.28), S(-1.5, -3.25), "Deux canons sous la mâchoire")
    page.note(S(5.15, 1.98), S(2.6, 4.9), "Plaques d’épaule")
    page.note(S(8.14, 2.75), S(6.3, 5.6), "Neuf épines dorsales")
    page.note(S(10.9, 0.46), S(14.2, -0.75), "Réacteur d’appoint")
    page.note(S(15.3, 0.62), S(15.4, 2.6), "Queue de scorpion : sept anneaux\narticulés, un dard au bout")
    page.note(S(11.62, -1.30), S(14.2, -1.75), "Six pattes : hanche tournante, cuisse en treillis,\ntibia télescopique à épines")
    page.note(A(1.9, 1.9), A(-1.8, 5.0), "Un moteur à manivelle par aile")
    fore, mid, hind = (P.WINGS[w] for w in ("fore", "mid", "hind"))
    page.note(T(fore["hinge"][0] - 1.6, -7.4), T(0.6, -8.2), "Nodus : l’aile plie\nà mi-longueur", -1)
    page.note(T(mid["hinge"][0] + 0.1, -13.1), T(mid["hinge"][0] + 2.6, -13.9), "Masselotte et\nfeu de position")
    page.note(T(hind["hinge"][0] + 1.9, -7.0), T(15.4, -9.0), "Lamelles de métal entre les nervures :\nfermées en descendant, ouvertes en montant")
    page.note(T(6.6, 2.4), T(-1.4, 5.2), "Prise d’air\net filtre à sable")
    page.measure(T(size["nose"] + P.CG, 15.0), T(size["tail"] + P.CG, 15.0), fr(size["tail"] - size["nose"]))
    page.measure(A(-size["span"] / 2, G - 0.85), A(size["span"] / 2, G - 0.85), fr(size["span"]))
    page.measure(A(-14.8, G), A(-14.8, size["spines"]), fr(size["spines"] - G))
    x = 31.3
    page.text(x, 19.6, "Ornithoptère", 3.1, True)
    page.text(x + 0.1, 21.0, "Une machine de guerre à six ailes, dessinée pour ce projet", 0.78, True)
    lo, hi = P.flap(np.arange(360.0)).min(), P.flap(np.arange(360.0)).max()
    beats = [m["beats"] * F.FPS / m["frames"] for m in F.MODES.values()]
    facts = [("Longueur", f"{fr(size['tail'] - size['nose'])} ({fr(size['fins'] - size['muzzle'])} des canons aux dérives)"), ("Envergure", fr(size["span"])), ("Hauteur, épines comprises", fr(size["spines"] - G)),
             ("Équipage", "2 pilotes, 4 passagers"), ("Ailes", "6, de " + ", ".join(f"{d['length']:.1f}".replace(".", ",") for d in P.WINGS.values()) + " m, repliables"),
             ("Battement", f"de {lo:.0f}° à +{hi:.0f}°, trois paires décalées d’un tiers".replace("-", "−")), ("Cadence", f"{min(beats):.1f} à {max(beats):.0f} coups par seconde".replace(".", ",")),
             ("Armement", "2 canons sous la mâchoire"), ("Pattes", "6, repliées en vol")]
    for i, (a, b) in enumerate(facts):
        page.text(x + 0.1, 23.3 + 0.98 * i, a, 0.46, color=(0.54, 0.41, 0.28))
        page.text(x + 7.4, 23.3 + 0.98 * i, b, 0.46)
    for px_, py, t in ((1.5, 1.9, "Profil"), (1.5, 15.1, "Dessus"), (31.3, 1.9, "Face"), (31.3, 34.5, "En vol, pattes repliées"), (45.6, 34.5, "Au repos, ailes repliées")):
        page.text(px_, py, t, 0.72, True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=str(HERE.parent / "documentation"))
    ap.add_argument("--scale", type=int, default=66, help="pixels per metre")
    a = ap.parse_args()
    draw(Path(a.out), a.scale)
