"""What moves on the ray and on the Enclume, and round what. Everything in Blender's axes and metres; export_ships.py turns it for the site.

    rig = ray() or anvil()
    rig.things     name -> Thing: what is drawn (a Stock), whether its mirror stands on the right, which bones carry it
    rig.bones      name -> (parent, where it turns). Names that end in _L have a twin in _R. No bone is turned as the craft is drawn
    rig.extras     what the code needs to know, measured on the craft (still in Blender's axes: see `told`)"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from swift_mesh import Stock, unit

BODY = "body"


@dataclass
class Thing:
    stock: Stock
    twin: bool = False                                                                     # only its left one is drawn
    bone: object = BODY                                                                    # the bone that carries it, or a function: points -> (names, two for each point), (weights)
    group: str = "hull"                                                                    # what hides it: the other things of its group
    look: str = ""                                                                         # the matter it is given in the browser, else by what it is made of
    share: float = 1.0                                                                     # painted smaller or larger than the rest


@dataclass
class Rig:
    name: str
    things: dict
    bones: dict
    extras: dict
    points: dict = field(default_factory=dict)                                              # marks: name -> (bone, place)


def one(*draw):
    st = Stock()
    for f in draw:
        f(st)
    return st


def split(stock, *names):
    """Some of the parts of a stock, and what is left."""
    a, b = Stock(), Stock()
    a.heaps = {k: v for k, v in stock.heaps.items() if k[0] in names}
    b.heaps = {k: v for k, v in stock.heaps.items() if k[0] not in names}
    return a, b


def between(s, at):
    """Which two of the marks `at` each s lies between, and how far."""
    i = np.clip(np.searchsorted(at, s) - 1, 0, len(at) - 2)
    t = np.clip((s - at[i]) / (at[i + 1] - at[i]), 0, 1)
    return np.stack([i, i + 1], 1), np.stack([1 - t, t], 1)


# --------------------------------------------------------------------- the ray ---
RAY = dict(lift=1.0, wave=0.0, phase=0.0, tail=(0.0, 0.0, 0.0), fan=0.0)                    # as it is drawn: wings raised, nothing ripples, the tail straight
RIBS = (2.02, 3.02, 3.34, 3.66, 3.98, 4.28, 4.56)                                          # the ribs of a wing, from the one that holds the fan to the tip
STIFF = (1.36, 2.70)                                                                       # what is one with the fan
JOINTS = 14                                                                                # of the tail


def ray():
    import ray_shape as W
    from swift_matter import SAND  # noqa: F401  the matters are those of the martinet
    skin = W.blanket(RAY)
    mid = lambda x: float(W.LEAD(x) + 0.42 * (W.TRAIL(x) - W.LEAD(x)))
    rise = lambda x, y: float(RAY["lift"] * W.RISE(x))
    ribs = [np.array([x, W.HUB[1] if i == 0 else mid(x), rise(x, 0)]) for i, x in enumerate(RIBS)]
    mouth, body = split(one(W.body, W.mouth), "inlet")
    half = one(W.head, W.torso, W.horn, W.fin)
    spine, half = split(half, "back", "belly")
    fan, wing = split(W.wing(RAY), "fan")
    marks = [W.marks(1), Stock()]
    marks[1].take(W.marks(-1), mirror=True)

    def on_wing(P):
        # between the root and the fan, on the fan, between one rib and the next
        stops = np.array([W.X0, STIFF[0], STIFF[1], *RIBS[1:]])
        names = [BODY, "rib0_L", "rib0_L", *(f"rib{i}_L" for i in range(1, len(RIBS)))]
        i, w = between(P[:, 0], stops)
        return np.array(names)[i], w

    base, long = np.array([0, float(W.Y(5.55)), 0.03]), 5.4
    way = np.array([0, math.cos(0.10), math.sin(0.10)])
    joints = np.linspace(0, 1, JOINTS + 1)[:-1] ** 1.0

    def on_tail(P):
        i, w = between((P - base) @ way / long, joints)
        return np.array([f"tail{k}" for k in range(JOINTS)])[i], w

    up = skin.frame(np.array([W.HUB[0]] * 2), np.array([W._v(*W.HUB, -1), W._v(*W.HUB, 1)]))
    axis = unit(up[1][0] - up[1][1])
    hub = (up[0][0] + up[0][1]) / 2
    f = np.array([0.34, float(W.Y(0.80)), -0.03])
    bones = {BODY: (None, (0, 0, 0)), **{f"rib{i}_L": (BODY, p) for i, p in enumerate(ribs)}, "fan_L": ("rib0_L", hub), "inlet_L": (BODY, f)}
    bones |= {f"tail{i}": (f"tail{i - 1}" if i else BODY, base + way * long * q) for i, q in enumerate(joints)}
    muzzle = np.array([1.04, -1.55, -0.30]) + unit(np.array([-0.035, -1.0, -0.01])) * 1.96
    jet, blow = np.array([0.40, float(W.Y(5.05)), 0.10]), unit(np.array([0.07, 1.0, 0.03]))
    things = dict(
        body=Thing(body), inlet=Thing(mouth, bone=lambda P: (np.where(P[:, :1] > 0, "inlet_L", "inlet_R").repeat(2, 1), np.tile((1.0, 0.0), (len(P), 1))), look="throat"),
        cabin=Thing(one(W.cabin), look="inside", share=0.6), flank=Thing(half, True), spine=Thing(spine), nozzle=Thing(one(W.nozzle), True, look="jets"),
        wing=Thing(wing, True, on_wing, "wing"), fan=Thing(fan, True, "fan_L", "fan", share=0.8), tail=Thing(W.tail(RAY), bone=on_tail, group="tail", look="sting"),
        mark_L=Thing(marks[0], group=""), mark_R=Thing(marks[1], group=""))
    e = 1e-3
    extras = dict(
        lift=RAY["lift"], root=W.X0, tip=W.XT, ribs=[dict(at=p, rise=float(W.RISE(x)), slope=float(W.RISE(x + e) - W.RISE(x - e)) / (2 * e), wave=2.2 * ((x - W.X0) / (W.XT - W.X0)) ** 1.3,
                                                          swell=2.2 * 1.3 / (W.XT - W.X0) * ((x - W.X0) / (W.XT - W.X0)) ** 0.3) for x, p in zip(RIBS, ribs)],
        ripple=dict(along=1.55, back=0.55), tail=dict(joints=[round(float(q), 4) for q in joints], long=long, base=0.10), fan=dict(axis=axis, radius=W.DUCT), jet=dict(way=blow, wide=0.25, high=0.125),
        guns=dict(way=unit(np.array([-0.035, -1.0, -0.01]))))
    points = dict(muzzle_L=(BODY, muzzle), jet_L=(BODY, jet + blow * 0.5), sting=(f"tail{JOINTS - 1}", base + way * (long + 1.02)), seat=(BODY, (0, float(W.Y(2.45)), 0.05)), eye=(BODY, (0, float(W.Y(1.40)), 0.36)),
                  down_L=("fan_L", hub - axis * 0.25), tip_L=(f"rib{len(RIBS) - 1}_L", (4.95, 3.0, 1.5)))
    return Rig("ray", things, bones, extras, points)


# ------------------------------------------------------------------ the Enclume ---
ANVIL = dict(legs=1.0, ramp=1.0, door=0.0, fire=1.0)                                       # as it is drawn: on its feet, the gangway down, the gate shut


def anvil():
    import anvil_shape as W
    V = W.V
    m, h = Stock(), Stock()
    inner = [Stock(), Stock()]
    # the same strokes, in the same order, as lib/anvil_shape.drawn: chance falls the same way
    W.waist(h), W.head(h), W.horn(h), W.tip(m), W.underneath(h, 1.0), W.foot(h, 1.0), W.portal(h), W.doors(h, 0.0)
    before = [{k: len(v) for k, v in s.heaps.items()} for s in (m, h)]
    W.hold(m, h)
    for s, was, to in zip((m, h), before, inner):                                            # what stands in the hold is apart: lamps light it
        for k, v in s.heaps.items():
            to.heaps[k], s.heaps[k] = v[was.get(k, 0):], v[:was.get(k, 0)]
        for t in (s, to):
            t.heaps = {k: v for k, v in t.heaps.items() if v}
    W.ramp(m, h, 1.0), W.deck(m), W.bridge(m), W.rear(m, h, 1.0)
    for name, (at, yaw, size) in W.TURRETS.items():
        (m if name[:4] == "deck" else h).take(W.turret(at, yaw, size, name=name))
    parts = lambda s: list(dict.fromkeys(k[0] for k in s.heaps))
    of = lambda s, *n: split(s, *n)[0]
    all_in = lambda s: (lambda t: (t.take(s, rename=lambda p: "hold"), t)[1])(Stock())
    things = dict(body=Thing(of(m, "body", "load")), flank=Thing(of(h, "body", "load"), True), hold=Thing(all_in(inner[0]), look="hold", share=0.8), cargo=Thing(all_in(inner[1]), True, look="hold", share=0.8))
    bones, points = {BODY: (None, (0, 0, 0))}, {}
    for (x, y), n in zip(W.FEET, "FB"):
        things |= {"rod_" + n: Thing(of(h, "rod_" + n), True, f"leg_{n}_L", "rod_" + n), "pad_" + n: Thing(of(h, "pad_" + n), True, f"pad_{n}_L", "pad_" + n)}
        bones |= {f"leg_{n}_L": (BODY, (x, y, 3.9)), f"pad_{n}_L": (f"leg_{n}_L", (x, y, 1.15))}
        points[f"sole_{n}_L"] = (f"pad_{n}_L", (x, y, 0.0))
    things |= dict(door=Thing(of(h, "door"), True, lambda P: (np.array([["door_L", BODY]]).repeat(len(P), 0), (lambda t: np.stack([t, 1 - t], 1))(np.clip((5.8 - P[:, 0]) / 4.8, 0, 1))), "door"), drop=Thing(of(h, "drop"), True, lambda P: (np.array([["drop", BODY]]).repeat(len(P), 0), (lambda t: np.stack([t, 1 - t], 1))(np.clip((19.4 - P[:, 2]) / 8.8, 0, 1))), "drop", look="lintel"))      # it folds up behind the lintel
    bones |= dict(door_L=(BODY, (0, -14.6, 14)), drop=(BODY, (0, -15.5, 14)))
    top, sill, jack = V(*W.HINGE), V(*W.SILL), V(*W.JACK)
    d = unit(sill - top)
    n = unit(np.cross((1.0, 0, 0), d))
    n = n * np.sign(n[2])
    L = np.linalg.norm(sill - top)
    pin = top + d * L * 0.42 + V(3.9, 0, 0) - n * 0.3
    knee = top + d * L * 0.5 - n * 0.55
    side = lambda x, k: k * V(1, 0, 0) + x
    bones |= dict(ramp_a=(BODY, top), ramp_b=("ramp_a", knee), jack_L=(BODY, jack), rod_L=(BODY, pin))
    for p, s, twin in (("tread_a", m, False), ("tread_b", m, False), ("ramp_a", h, True), ("ramp_b", h, True)):
        things[p] = Thing(of(s, "ramp_" + p[-1]), twin, "ramp_" + p[-1], "ramp")
    body_, rod_ = ram_in_two(of(h, "jack"), "jack", jack, pin, 0.30, 0.55)
    things |= dict(jack=Thing(body_, True, "jack_L", "jack"), jackrod=Thing(rod_, True, "rod_L", "jackrod"))
    # the crane
    c = V(*W.CRANE[0])
    a, b, e = (c + V(*q) for q in W.CRANE[1:])
    foot, eye = c + V(-0.6, -1.2, 3.0), a + (b - a) * 0.55 - V(0, 0, 0.3)
    bones |= dict(crane=(BODY, a), boom=("crane", a), jib=("boom", b), line=("jib", e), hook=("crane", e - V(0, 0, 5.2)), lift_a=("crane", foot), lift_b=("crane", eye))
    lift_a, lift_b = ram_in_two(of(m, "lift"), "lift", foot, eye, 0.26, 0.55)
    things |= dict(boom=Thing(of(m, "boom"), bone="boom", group="boom"), jib=Thing(of(m, "jib"), bone="jib", group="jib"), hook=Thing(of(m, "hook"), bone="hook", group="hook"), lift_a=Thing(lift_a, bone="lift_a", group="lift_a"), lift_b=Thing(lift_b, bone="lift_b", group="lift_b"),
                   cable=Thing(of(m, "cable"), bone=lambda P: (np.array([["line", "hook"]]).repeat(len(P), 0), (lambda t: np.stack([t, 1 - t], 1))(np.clip((P[:, 2] - e[2] + 5.2) / 5.2, 0, 1))), group="cable"))
    # the turrets: each on its ring, each gun on its pin
    for name, (at, yaw, size) in W.TURRETS.items():
        s, twin, tail = (m, False, "") if name[:4] == "deck" else (h, True, "_L")
        q = math.radians(yaw)
        R = size * np.array([[math.cos(q), -math.sin(q), 0], [math.sin(q), math.cos(q), 0], [0, 0, 1]])
        at = V(*at)
        bones[name + tail] = (BODY, at)
        things[name] = Thing(of(s, name), twin, name + tail, name, share=1.0)
        for g, x in (("a", -0.78), ("b", 0.78)):
            p = at + R @ V(x, *W.GUN)
            bones[f"{name}_{g}{tail}"] = (name + tail, p)
            things[f"{name}_{g}"] = Thing(of(s, f"{name}_{g}"), twin, f"{name}_{g}{tail}", f"{name}_{g}")
            points[f"{name}_muzzle_{g}{tail}"] = (f"{name}_{g}{tail}", p + R @ (unit(V(0, -1, 0.08)) * 8.0))
    top_ = of(m, "radar")
    X = np.concatenate([v[0] for heap in top_.heaps.values() for v in heap])
    bones["radar"] = (BODY, (W.FIN_X, 6.4, 0) + V(0, 0, 1) * X[:, 2].mean())
    things["radar"] = Thing(top_, bone="radar", group="radar")
    things |= dict(lifters=Thing(of(h, "lifters"), True, look="lift", share=0.7), pushers=Thing(of(h, "pushers"), True, look="jets", share=0.8), pusher=Thing(of(m, "pushers"), look="jets", share=0.8))
    left = set(parts(m)) | set(parts(h))
    known = {"body", "load", "lifters", "pushers", "door", "drop", "ramp_a", "ramp_b", "jack", "lift", "boom", "jib", "cable", "hook", "radar"} | {f"{k}_{n}" for k in ("rod", "pad") for n in "FB"} | set(W.TURRETS) | {f"{t}_{g}" for t in W.TURRETS for g in "ab"}
    assert left == known, left ^ known
    jets = [((0.0, -9.0, 4.75), (0, 0, -1), 2.1), ((5.6, -3.6, 4.75), (0, 0, -1), 2.5), ((5.6, 5.6, 4.75), (0, 0, -1), 2.5), ((0.0, 11.4, 4.75), (0, 0, -1), 2.1),
            ((0, 21.2, 33.2), (0, 1, 0), 2.3), ((6.4, 21.0, 33.2), (0, 1, 0), 2.0), ((8.4, 16.6, 7.0), (0, 1, 0), 1.0)]
    extras = dict(
        feet=dict(at=[V(x, y, 0) for x, y in W.FEET], up=3.7, out=1.4), gate=dict(leaf=W.GATE - 1.0, drop=8.6, wide=W.GATE, floor=W.FLOOR), ramp=dict(up=math.radians(110), fold=math.radians(174), pin=pin, jack=jack, top=top, sill=sill, wide=3.4),
        crane=dict(foot=foot, eye=eye, boom=a, jib=b, end=e, line=5.2), turrets={n: dict(at=V(*at), yaw=math.radians(yaw), size=s, twin=n[:4] != "deck") for n, (at, yaw, s) in W.TURRETS.items()}, guns=dict(rise=0.08),
        jets=[dict(at=V(*p), way=V(*w), radius=r, twin=p[0] > 0) for p, w, r in jets], deck=dict(high=W.DECK + 0.12, spots=[V(0, -6.5, W.DECK + 0.12), V(-2.6, 9.0, W.DECK + 0.12)], radius=[6.4, 5.6]), radar=dict(axis=V(0, 0, 1)))
    points |= dict(eye=(BODY, (7.5, 1.0, 47.0)), hold=(BODY, (0, -7.0, W.FLOOR + 0.05)))
    return Rig("anvil", things, bones, extras, points)


def ram_in_two(stock, part, a, b, r, share):
    """The body of a hydraulic ram and its rod: the rod slides out of the body. Each keeps the eye it hangs by."""
    d, L = unit(b - a), np.linalg.norm(b - a)
    out = Stock(), Stock()
    for (p, stuff), heap in stock.heaps.items():
        for V, F, uv, tone in heap:
            far = stuff == "chrome" or ((V.mean(0) - a) @ d) > L * 0.8
            if stuff == "chrome":                                                           # longer than it is drawn: it still fills the body when it is out
                s = (V - a) @ d
                V = V - d * (np.where(s < L * share + 0.02, 0.42 * L * share, 0.0))[:, None]
            out[int(far)].heaps.setdefault((p, stuff), []).append((V, F, uv, tone))
    return out
