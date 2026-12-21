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

# Landmark: the great star dune, visible from everywhere in the erg
STAR_DUNE = dict(
    center=(1450.0, 1850.0),
    height=310.0,
    arms=[
        # angle (deg from +X), length (m), sinuosity (m), steep side (+1 left / -1 right)
        (24.0, 1500.0, 110.0, +1),
        (112.0, 1050.0, 90.0, -1),
        (198.0, 1350.0, 130.0, +1),
        (287.0, 950.0, 80.0, -1),
        (155.0, 650.0, 60.0, +1),
    ],
)

# Camera anchors used to compose the lookdev shots (and, later, scenes 01-02)
ARRIVAL_CAMERA = (-1650.0, -2350.0)   # ground level, looking NNE at sunrise
