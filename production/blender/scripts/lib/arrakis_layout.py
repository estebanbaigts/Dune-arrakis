"""Single source of truth for the layout of the Arrakis environment.

Shared by the heightfield composer, the Blender scene builders and the web
export (written to public/assets/environments/erg_layout.json).
Units: metres. Blender axes: +X east, +Y north, +Z up.
"""

# Hero erg: full-resolution terrain the camera can touch
HERO_EXTENT = 8192.0          # metres, square, centred on the origin
HERO_RES = 4096               # heightmap pixels per side (2 m / px)
CHUNKS = 8                    # 8 x 8 chunks of 1024 m

# Far field: horizon dunes, evaluated from the same world-space definition
FAR_EXTENT = 32768.0
FAR_RES = 2048                # 16 m / px

# Prevailing wind (direction the sand travels): west -> east
WIND_DIR = (1.0, 0.0)

# Camera anchors used to compose the lookdev shots (and, later, scenes 01-02)
ARRIVAL_CAMERA = (-1650.0, -2350.0)   # ground level, looking NNE at sunrise

# Around the arrival, the title's stones and the place where the craft rests the
# relief stays what the first version of the erg made it: the stones stand on it,
# the camera of the visit follows it. Discs (x, y, radius), then the width over
# which the new dunes take over.
KEPT = [(-1650.0, -2350.0, 620.0), (-1400.0, -1700.0, 620.0), (-1128.0, -1232.0, 560.0)]
KEPT_FADE = 620.0

# The worm's arena: a wide flat plain full of spice, closed in by a ring of great
# dunes.
ARENA = dict(center=(-1400.0, 2150.0), flat=1080.0, level=9.0)
