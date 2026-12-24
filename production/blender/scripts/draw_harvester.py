"""Technical drawing of the spice harvester, traced from the Blender model itself: profile, top, front, back.

    python production/blender/scripts/draw_harvester.py [--out FOLDER] [--scale 74]

Same hand as draw_ornithopter.py (see there how the ink is made). One unit of the page is one unit of the plan: five metres.
Writes harvester_plan.jpg.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import build_harvester as B  # noqa: E402
import draw_ornithopter as O  # noqa: E402
import harvester_plan as P  # noqa: E402
import harvester_shader as M  # noqa: E402

VIEWS = {"side": (((0, 1, 0), (0, 0, 1), (1, 0, 0)), (-17.3, 10.6), (-0.1, 9.6)),
         "top": (((0, 1, 0), (-1, 0, 0), (0, 0, 1)), (-17.3, 10.6), (-6.4, 6.4)),
         "front": (((1, 0, 0), (0, 0, 1), (0, -1, 0)), (-6.4, 6.4), (-0.1, 9.6)),
         "back": (((-1, 0, 0), (0, 0, 1), (0, 1, 0)), (-6.4, 6.4), (-0.1, 9.6))}


def traced(name, px, out, index, views):
    kept, O.VIEWS = O.VIEWS, views
    try:
        return O.ink(*O.passes(name, 2 * px, out), 2 * px, index)[0]
    finally:
        O.VIEWS = kept


def prepare():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    mats = M.materials()
    root, rig, obs = B.assemble(mats, sc.collection)
    root.scale = (1, 1, 1)
    index = {}
    for i, (k, m) in enumerate(mats.items()):
        index[k] = i + 1
    index["glow"] = index["lamp"] = index["screen"] = index["glass"]
    for k, m in mats.items():
        m.pass_index = index[k]
        nt = m.node_tree
        nt.nodes.clear()
        nt.links.new(nt.nodes.new("ShaderNodeBsdfDiffuse").outputs[0], nt.nodes.new("ShaderNodeOutputMaterial").inputs[0])
    index["leaf"] = 999
    O.plain_scene(sc)
    return obs, index


def draw(out, px):
    t0 = time.time()
    out.mkdir(parents=True, exist_ok=True)
    rig, _, index = O.prepare()                                          # the ornithopter first, five times smaller: to compare
    O.R.pose(rig, O.F.glide(0.0))
    small = traced("side", px / P.UNIT, out, index, O.VIEWS)
    print(f"ornithopter {time.time() - t0:.0f} s", flush=True)
    obs, index = prepare()
    size = {k: O.size_of(obs, *n) for k, n in dict(all=("",), shell=("plate", "visor", "fins"), hull=("tail", "flank"), horn=("horn",), jaws=("mandible",), tracks=("track",)).items()}
    print(f"model {time.time() - t0:.0f} s", {k: [np.round(v * P.UNIT, 1).tolist() for v in s] for k, s in size.items()}, flush=True)
    page = O.Page(47.4, 34.3, px)
    where = {"side": (18.6, 16.4), "top": (18.6, 27.0), "front": (38.2, 16.4), "back": (38.2, 32.7)}
    kept, O.VIEWS = O.VIEWS, dict(VIEWS)
    for name, (x, y) in where.items():
        page.view(name, traced(name, px, out, index, VIEWS), x, y)
        print(f"{name} {time.time() - t0:.0f} s", flush=True)
    O.VIEWS = dict(VIEWS, craft=in_units(kept["side"]))
    page.view("craft", small, 3.6, 16.4 - 6.7)
    page.start_text()
    annotate(page, size)
    O.VIEWS = kept
    page.im.convert("RGB").save(out / "harvester_plan.jpg", quality=90, subsampling=0, optimize=True)
    print("drawn", page.im.size, f"{time.time() - t0:.0f} s", flush=True)


def in_units(v):
    axes, x, y = v
    return axes, tuple(k / P.UNIT for k in x), tuple(k / P.UNIT for k in y)


def annotate(page, size):
    S, T, A, K = (lambda u, v, n=n: page.at(n, u, v) for n in ("side", "top", "front", "back"))
    m = lambda v, d=0: f"{v * P.UNIT:.{d}f}".replace(".", ",") + " m"
    for n in ("side", "front", "back"):
        _, (l, r), _ = VIEWS[n]
        page.line([page.at(n, l, 0), page.at(n, r, 0)], 0.018, (0.54, 0.42, 0.28))
    page.note(S(-9.7, 7.55), S(-9.2, 9.35), "Corne : un treillis et quatre câbles\nportent la trompe")
    page.note(S(-13.9, 2.7), S(-17.2, 4.3), f"Trompe articulée,\n{P.RINGS} anneaux")
    page.note(S(-9.2, 3.05), S(-10.2, -0.75), "Passerelle vitrée, sous un sourcil d’acier")
    page.note(S(-1.35, 7.1), S(-3.0, 9.0), "Lames dorsales")
    page.note(S(P.CYCLONES[2][0], 7.2), S(1.0, 8.9), f"{len(P.CYCLONES)} cyclones :\nils trient l’épice du sable")
    page.note(S(6.4, 5.7), S(6.9, 7.6), "Cheminées : elles rejettent\nle sable trié")
    page.note(T(-13.6, 1.4), T(-16.8, 5.6), "Cloche et couronne dentée :\nelles avalent le sable")
    page.note(T(-12.2, -3.3), T(-16.8, -5.4), "Mandibules à chaîne : elles ramènent\nl’épice devant la trompe")
    page.note(T(P.LUGS[0], 0.4), T(-6.2, 6.0), "Anneaux de levage, pour le transporteur aérien")
    page.note(T(0.9, -4.9), T(0.4, -6.3), f"6 trains, 12 chenilles de {P.TRACK['shoes']} patins")
    page.note(A(3.9, 4.0), A(2.6, 7.6), "Six jambes hydrauliques :\nelles gardent la coque à plat")
    page.note(K(0.75, 3.45), K(3.2, 7.6), "Soufflantes et rampe\nde déchargement")
    lo, hi = size["all"]
    page.measure(T(lo[1], 7.0), T(hi[1], 7.0), m(hi[1] - lo[1]))
    page.measure(A(lo[0], -0.75), A(hi[0], -0.75), m(hi[0] - lo[0]))
    page.measure(A(7.3, 0), A(7.3, hi[2]), m(hi[2]))
    page.text(1.5, 3.2, "Moissonneuse d’épice", 2.4, True)
    page.text(1.55, 4.45, "Un scarabée de guerre sur chenilles, dessiné pour ce projet", 0.66, True)
    facts = [("Longueur", f"{m(hi[1] - lo[1])}, des mandibules aux crochets de poupe"), ("Largeur", f"{m(hi[0] - lo[0])} aux chenilles, {m(size['shell'][1][0] - size['shell'][0][0])} à la carapace"),
             ("Hauteur", f"{m(hi[2])} à la corne, {m(size['shell'][1][2])} aux lames dorsales"), ("Garde au sol", f"{m(size['hull'][0][2])} sous la coque")]
    for i, (a, b) in enumerate(facts):
        page.text(28.0, 1.95 + 0.78 * i, a, 0.38, color=(0.54, 0.41, 0.28))
        page.text(31.8, 1.95 + 0.78 * i, b, 0.38)
    page.text(*S(-17.2, 8.55), "Ornithoptère guetteur,", 0.27)
    page.text(*S(-17.2, 8.19), "à la même échelle", 0.27)
    for px_, py, t in ((1.5, 18.9, "Dessus"), (32.0, 6.6, "Face"), (32.0, 21.6, "Arrière")):
        page.text(px_, py, t, 0.62, True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=HERE.parent / "renders" / "lookdev")
    ap.add_argument("--scale", type=float, default=74)
    a = ap.parse_args()
    draw(a.out, a.scale)
