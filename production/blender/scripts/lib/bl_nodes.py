"""Tiny helpers to build Blender node trees from Python without the noise."""
from __future__ import annotations

import bpy


class Tree:
    """Wraps a node tree: t.n('ShaderNodeMath', operation='ADD') then t.l(a, b)."""

    def __init__(self, tree):
        self.tree = tree
        self.nodes = tree.nodes
        self.links = tree.links
        self._x = 0

    def n(self, kind, label=None, loc=None, **props):
        node = self.nodes.new(kind)
        for k, v in props.items():
            setattr(node, k, v)
        if label:
            node.label = label
            node.name = label
        if loc:
            node.location = loc
        else:
            node.location = (self._x, 0)
            self._x += 220
        return node

    def l(self, out, inp):
        """Link `out` (socket or (node, name/index)) to `inp` (socket or (node, name/index))."""
        self.links.new(_sock(out, True), _sock(inp, False))

    def math(self, op, a, b=None, c=None, clamp=False, label=None):
        node = self.n("ShaderNodeMath", label=label, operation=op, use_clamp=clamp)
        self._feed(node.inputs[0], a)
        if b is not None:
            self._feed(node.inputs[1], b)
        if c is not None:
            self._feed(node.inputs[2], c)
        return node.outputs[0]

    def vmath(self, op, a, b=None, label=None):
        node = self.n("ShaderNodeVectorMath", label=label, operation=op)
        self._feed(node.inputs[0], a)
        if b is not None:
            self._feed(node.inputs[1], b)
        out = node.outputs["Value"] if op in ("DOT_PRODUCT", "LENGTH", "DISTANCE") else node.outputs["Vector"]
        return out

    def mix_color(self, fac, a, b, blend="MIX", label=None):
        node = self.n("ShaderNodeMix", label=label, data_type="RGBA", blend_type=blend)
        self._feed(node.inputs["Factor"], fac)
        self._feed(node.inputs[6], a)
        self._feed(node.inputs[7], b)
        return node.outputs[2]

    def mix_float(self, fac, a, b, label=None):
        node = self.n("ShaderNodeMix", label=label, data_type="FLOAT")
        self._feed(node.inputs["Factor"], fac)
        self._feed(node.inputs[2], a)
        self._feed(node.inputs[3], b)
        return node.outputs[0]

    def map_range(self, v, fmin, fmax, tmin=0.0, tmax=1.0, interp="SMOOTHSTEP", clamp=True, label=None):
        node = self.n("ShaderNodeMapRange", label=label, interpolation_type=interp, clamp=clamp)
        self._feed(node.inputs["Value"], v)
        self._feed(node.inputs[1], fmin)
        self._feed(node.inputs[2], fmax)
        self._feed(node.inputs[3], tmin)
        self._feed(node.inputs[4], tmax)
        return node.outputs["Result"]

    def _feed(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.links.new(v, sock)
        elif isinstance(v, tuple) and len(v) == 2 and isinstance(v[0], bpy.types.Node):
            self.links.new(_sock(v, True), sock)
        else:
            sock.default_value = v


def _sock(s, output):
    if isinstance(s, bpy.types.NodeSocket):
        return s
    node, key = s
    return (node.outputs if output else node.inputs)[key]


def socket(tree, name, in_out, kind, default=None, min_value=None, max_value=None):
    item = tree.interface.new_socket(name=name, in_out=in_out, socket_type=kind)
    if default is not None:
        item.default_value = default
    if min_value is not None:
        item.min_value = min_value
    if max_value is not None:
        item.max_value = max_value
    return item


def set_modifier_inputs(mod, **values):
    """Set geometry-nodes modifier inputs by interface name."""
    tree = mod.node_group
    for item in tree.interface.items_tree:
        if item.item_type == "SOCKET" and item.in_out == "INPUT" and item.name in values:
            props = getattr(mod, "properties", None)
            if props is not None and hasattr(props, "inputs"):   # Blender 5.x
                getattr(props.inputs, item.identifier).value = values[item.name]
            else:                                                 # Blender 4.x
                mod[item.identifier] = values[item.name]


def modifier_input(mod, name):
    """The value of a geometry-nodes modifier input."""
    for item in mod.node_group.interface.items_tree:
        if item.item_type == "SOCKET" and item.in_out == "INPUT" and item.name == name:
            props = getattr(mod, "properties", None)
            return getattr(props.inputs, item.identifier).value if props is not None and hasattr(props, "inputs") else mod[item.identifier]
    raise KeyError(name)


def key_modifier_input(mod, name, value, frame):
    """Record the value of a geometry-nodes modifier input at a frame."""
    for item in mod.node_group.interface.items_tree:
        if item.item_type == "SOCKET" and item.in_out == "INPUT" and item.name == name:
            props = getattr(mod, "properties", None)
            if props is not None and hasattr(props, "inputs"):   # Blender 5.x
                slot = getattr(props.inputs, item.identifier)
                slot.value = value
                slot.keyframe_insert("value", frame=frame)
            else:                                                 # Blender 4.x
                mod[item.identifier] = value
                mod.keyframe_insert(f'["{item.identifier}"]', frame=frame)
