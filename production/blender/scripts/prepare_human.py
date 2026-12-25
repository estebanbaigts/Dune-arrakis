"""The free human body that the Fremen are built on: from the packages of MakeHuman to one small file.

    python -I prepare_human.py <human_full_size.json> <targets.npz>

Base mesh and shape targets: MakeHuman (www.makehumancommunity.org), graphical assets released as CC0. Neither its clothes, its hair, its skins nor its skeleton are used:
bones, weights, faces, suits and cloaks are ours. The file keeps the shapes of adults only."""
import json, re, sys
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parents[1] / "assets/human/human.npz"
KEEP = ("macrodetails", "armslegs", "bodyshapes", "cheek", "chin", "ears", "eyebrows", "eyes", "forehead", "head", "hip", "measure", "mouth", "neck", "nose", "stomach", "torso", "expression/units/caucasian")


def main(mesh, targets):
    j = json.load(open(mesh))
    v = np.array(j["vertices"], np.float32).reshape(-1, 3)
    f = np.array(j["faces"], np.int32).reshape(-1, 10)                               # four points, a part, four points of its map
    uv = np.array(j["uvs"][0], np.float32).reshape(-1, 2)
    names = [m["DbgName"] for m in j["materials"]]
    joints = j["metadata"]["joint_pos_idxs"]
    out = dict(points=v, quads=f[:, 1:5].astype(np.uint16), part=f[:, 5].astype(np.uint8), uv=uv, corner=f[:, 6:10].astype(np.uint16), parts=np.array(names),
               joints=np.array(list(joints)), joint_at=np.cumsum([0] + [len(k) for k in joints.values()]), joint_of=np.concatenate([np.array(k, np.uint16) for k in joints.values()]))
    z = np.load(targets, allow_pickle=False)
    shapes, at, index, vector = [], [0], [], []
    for n in z.files:
        if not n.endswith(".index"):
            continue
        name = n[len("targets/"):-len(".index")]
        if not name.startswith(KEEP) or re.search(r"baby|child", name):
            continue
        shapes.append(name)
        index.append(z[n].astype(np.uint16).ravel())
        vector.append(z[n[:-6] + ".vector"].astype(np.int16).reshape(-1, 3))
        assert len(index[-1]) == len(vector[-1])
        at.append(at[-1] + len(index[-1]))
    out.update(shapes=np.array(shapes), shape_at=np.array(at), shape_index=np.concatenate(index), shape_vector=np.concatenate(vector))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(OUT, **out)
    print(len(v), "points", len(f), "faces", len(shapes), "shapes", round(OUT.stat().st_size / 1e6, 1), "MB")


main(*sys.argv[1:3])
