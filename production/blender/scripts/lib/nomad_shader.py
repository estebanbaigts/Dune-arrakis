"""What the nomads of Ocrane wear, for Cycles: bleached wood of old hulls, shell and nacre, felt, sails, polished metal. The dust of the desert lies on all of it
(fremen_shader.wear). The meshes give: rest, edge, tone; lap (0 at the upper border of a lame, 1 at the lower one); high (metres above the ground)."""
from __future__ import annotations

import fremen_shader as S
from fremen_shader import add, mul, shade


def _att(t, name):
    n = t.n("ShaderNodeAttribute", f"Mesh: {name}", attribute_name=name)
    return n.outputs["Fac"] if "Fac" in n.outputs else n.outputs["Factor"]


def _stretched(t, W, way, detail=4.0, label="Grain"):
    n = t.n("ShaderNodeTexNoise", label)
    t.l(t.vmath("MULTIPLY", W["Rest"], way), (n, "Vector"))
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 1.0, detail
    return n.outputs[0]


def shell(name, dark, rose, chalk, sand=0.75):
    mat, t = S.TS._new(name)
    W, lap = S._wear(t, sand), _att(t, "lap")
    line = t.math("SINE", add(t, mul(t, lap, 95.0), mul(t, W["Cloud"], 14.0), mul(t, W["Fleck"], 5.0)))
    grown = t.map_range(line, -0.6, 0.9)
    c = t.mix_color(t.map_range(add(t, W["Cloud"], mul(t, grown, 0.16)), 0.36, 0.72), shade(dark, 1), shade(rose, 1), label="Slate and Rose")
    pale = t.math("MULTIPLY", t.map_range(add(t, lap, mul(t, W["Tone"], 0.28), mul(t, W["Fleck"], 0.35)), 0.82, 1.30), 0.85, label="Chalk below")
    c = t.mix_color(pale, c, shade(chalk, 0.85))
    c = t.mix_color(t.map_range(add(t, W["Edge"], mul(t, W["Fleck"], 0.006)), 0.0025, 0.0060, 0.9, 0.0), c, shade(chalk, 1.05), label="Chipped Border")
    h = add(t, mul(t, grown, 0.00045), mul(t, W["Fleck"], 0.0030), mul(t, W["Grain"], 0.00016))
    S._finish(t, W, c, t.map_range(W["Fleck"], 0.3, 0.7, 0.34, 0.62), height=h, Specular_IOR_Level=0.45)
    return mat


def nacre(name="MAT_Nomad_Nacre"):
    mat, t = S.TS._new(name)
    W = S._wear(t, 0.35)
    c = t.mix_color(W["Cloud"], (0.72, 0.52, 0.44, 1), (0.60, 0.60, 0.54, 1))
    b, _ = S._finish(t, W, c, t.map_range(W["Fleck"], 0.3, 0.7, 0.16, 0.34), 0.35, mul(t, W["Fleck"], 0.0010))
    if "Thin Film Thickness" in b.inputs:
        t._feed(b.inputs["Thin Film Thickness"], t.map_range(W["Cloud"], 0.25, 0.75, 260.0, 620.0))
        b.inputs["Thin Film IOR"].default_value = 1.6
    return mat


def wood(name, dark, pale, sand=0.55):
    """Planks of old hulls, silver from the sun: the grain runs along rest.z."""
    mat, t = S.TS._new(name)
    W = S._wear(t, sand)
    fine, broad = _stretched(t, W, (420.0, 420.0, 9.0), 5.0), _stretched(t, W, (60.0, 60.0, 3.0), 3.0, "Rings")
    k = t.map_range(add(t, mul(t, fine, 0.6), mul(t, broad, 0.6)), 0.42, 0.78)
    c = t.mix_color(k, shade(dark, 1), shade(pale, 1))
    c = t.mix_color(mul(t, W["Tone"], 0.45), c, shade(dark, 0.9))
    c = t.mix_color(t.map_range(W["Edge"], 0.0, 0.0035, 0.75, 0.0), c, shade(dark, 0.35), label="Tar in the Joints")
    S._finish(t, W, c, t.map_range(fine, 0.3, 0.7, 0.62, 0.86), height=add(t, mul(t, fine, 0.0011), mul(t, W["Fleck"], 0.0010)), Specular_IOR_Level=0.3)
    return mat


def felt(name, color, sand=0.5, tongues=False):
    mat, t = S.TS._new(name)
    W = S._wear(t, 0.30 if tongues else sand)
    hair = _stretched(t, W, (900.0, 900.0, 260.0), 4.0, "Fibres")
    if tongues:                                                                        # dark above, the colour of the sand below
        high = add(t, _att(t, "high"), mul(t, t.math("SUBTRACT", W["Tone"], 0.5), 0.34))
        c = t.mix_color(t.map_range(high, 0.18, 0.72), (0.400, 0.262, 0.150, 1), (0.150, 0.088, 0.055, 1), label="Sand to Umber")
        c = t.mix_color(t.map_range(high, 0.62, 1.30), c, (0.026, 0.020, 0.018, 1), label="Umber to Soot")
        c = t.mix_color(mul(t, t.map_range(_att(t, "share"), 0.55, 1.0), 0.45), c, (0.300, 0.190, 0.115, 1), label="Worn Ends")
        c = t.mix_color(t.map_range(W["Tone"], 0.0, 1.0, 0.0, 0.40), c, (0.012, 0.009, 0.008, 1))
    else:
        c = t.mix_color(W["Cloud"], shade(color, 0.7), shade(color, 1.25))
    c = t.mix_color(t.map_range(hair, 0.35, 0.65, 0.45, 0.0), c, shade((0.02, 0.015, 0.012), 1))
    S._finish(t, W, c, 0.96, height=add(t, mul(t, hair, 0.0007), mul(t, W["Fleck"], 0.0012)), Sheen_Weight=0.45, Sheen_Roughness=0.55, Specular_IOR_Level=0.10)
    return mat


def mirror(name="MAT_Nomad_Mirror"):
    mat, t = S.TS._new(name)
    W = S._wear(t, 0.10)
    r = add(t, 0.022, mul(t, t.map_range(W["Fleck"], 0.50, 0.75), 0.10))
    S._finish(t, W, t.mix_color(W["Cloud"], (0.80, 0.75, 0.68, 1), (0.88, 0.85, 0.80, 1)), r, 1.0, mul(t, W["Cloud"], 0.0010))
    return mat


def amber(name="MAT_Nomad_Amber"):
    mat, t = S.TS._new(name)
    b = t.n("ShaderNodeBsdfPrincipled", "Amber Glass")
    b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (0.86, 0.33, 0.045, 1), 0.05
    b.inputs["Transmission Weight"].default_value, b.inputs["IOR"].default_value = 0.30, 1.54
    b.inputs["Coat Weight"].default_value = 1.0
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial"), 0))
    return mat


def iris(name="MAT_Nomad_Eye"):
    """A brown eye. heat: angle from the gaze."""
    mat, t = S.TS._new(name)
    a = _att(t, "heat")
    c = t.mix_color(t.map_range(a, 0.36, 0.44), (0.070, 0.030, 0.012, 1), (0.52, 0.44, 0.38, 1))
    c = t.mix_color(t.map_range(a, 0.15, 0.18, 1.0, 0.0), c, (0.001, 0.001, 0.001, 1))
    b = t.n("ShaderNodeBsdfPrincipled", "Wet")
    t.l(c, (b, "Base Color"))
    b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.35, 1.0, 0.03
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial"), 0))
    return mat


def materials():
    """matter -> material; made when it is asked for."""
    N = "MAT_Nomad_"
    make = dict(
        skin=lambda: S.skin(N + "Skin", (0.300, 0.190, 0.135), 1.0, 0.25), eye=iris,
        ivory=lambda: S.cloth(N + "Ivory", (0.530, 0.430, 0.310), 0.0013, 0.50, 0.90, 0.35, deep=0.00022), saffron=lambda: S.cloth(N + "Saffron", (0.430, 0.190, 0.045), 0.0014, 0.40, 0.90, 0.35),
        tar=lambda: S.cloth(N + "Tar", (0.040, 0.030, 0.026), 0.0014, 0.42, 0.88, 0.30, faded=2.4),
        madder=lambda: S.cloth(N + "Madder_Sail", (0.330, 0.045, 0.026), 0.0018, 0.20, 0.90, 0.25, True, 0.42, 0.00030), saffron_sail=lambda: S.cloth(N + "Saffron_Sail", (0.520, 0.245, 0.055), 0.0018, 0.20, 0.90, 0.25, True, 0.42, 0.00030),
        ivory_sail=lambda: S.cloth(N + "Ivory_Sail", (0.600, 0.480, 0.340), 0.0018, 0.25, 0.90, 0.25, True, 0.42, 0.00030),
        ember=lambda: S.cloth(N + "Ember", (0.230, 0.026, 0.012), 0.0016, 0.30, 0.90, 0.45), wood=lambda: wood(N + "Hull", (0.130, 0.098, 0.074), (0.430, 0.350, 0.270)),
        shell=lambda: shell(N + "Shell", (0.026, 0.021, 0.023), (0.150, 0.074, 0.062), (0.600, 0.470, 0.340)), nacre=nacre, chalk=lambda: S.hide(N + "Chalk", (0.430, 0.330, 0.240), 0.46, 0.45, 0.7, 1.5),
        felt=lambda: felt(N + "Felt", (0.036, 0.028, 0.025)), tongues=lambda: felt(N + "Tongues", (0.036, 0.028, 0.025), tongues=True), mirror=mirror, amber=amber,
        horn=lambda: S.hide(N + "Horn", (0.070, 0.044, 0.030), 0.34, 0.25, 0.6, 2.2), hide=lambda: S.hide(N + "Hide", (0.105, 0.062, 0.036), 0.56, 0.55), sole=lambda: S.hide(N + "Sole", (0.040, 0.030, 0.022), 0.72, 0.9),
        thread=lambda: S.cloth(N + "Thread", (0.420, 0.320, 0.210), 0.0006, 0.30, 0.80, 0.2, deep=0.00005), metal=lambda: S.metal(N + "Gunmetal", (0.062, 0.054, 0.047), 0.36), steel=lambda: S.metal(N + "Steel", (0.165, 0.145, 0.125), 0.34),
        bronze=lambda: S.metal(N + "Bronze", (0.330, 0.190, 0.085), 0.36, patina=(0.075, 0.060, 0.040)))
    made = {}

    class Made(dict):
        def __missing__(self, k):
            self[k] = make[k]()
            return self[k]
    return Made(made)
