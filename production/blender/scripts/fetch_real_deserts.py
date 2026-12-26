"""Real deserts, measured from space, for the regions of the planet: great seas of sand and bare rock, at their true size.

    python production/blender/scripts/fetch_real_deserts.py [empty_quarter|great_erg|canyons|sandstone]

One height every 90 m. Produced using Copernicus WorldDEM-90 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH
2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme
by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-90.

Written to production/blender/cache/planet/real_<name>.npz (not in the repository). Row 0 is the north edge; metres.
Only their dunes, their valleys and their cliffs are used (simulate_region.py): the geography of Arrakis stays its own."""
from __future__ import annotations

import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "4")
import numpy as np  # noqa: E402
import rasterio  # noqa: E402
from rasterio.enums import Resampling  # noqa: E402

CACHE = Path(__file__).resolve().parent.parent / "cache" / "planet"
SHEET = "https://copernicus-dem-90m.s3.amazonaws.com/{n}/{n}.tif"
NAME = "Copernicus_DSM_COG_30_N{:02d}_00_E{:03d}_00_DEM"
# south, north, west, east (degrees)
PLACES = dict(empty_quarter=(18, 23, 45, 56), great_erg=(28, 33, 4, 10), canyons=(15, 18, 46, 52), sandstone=(23, 27, 6, 12))
N = 1200                                                                                     # of a degree


def fetch(name):
    s, n, w, e = PLACES[name]
    out = np.zeros(((n - s) * N, (e - w) * N), np.int16)

    def one(job):
        lat, lon = job
        try:
            with rasterio.open(SHEET.format(n=NAME.format(lat, lon))) as f:
                h = f.read(1, out_shape=(N, N), resampling=Resampling.average)
        except rasterio.errors.RasterioIOError:
            return f"no sheet {lat} {lon}"                                                   # the sea
        i, j = (n - 1 - lat) * N, (lon - w) * N
        out[i:i + N, j:j + N] = np.round(h * 4)                                              # quarters of a metre
        return ""

    with ThreadPoolExecutor(12) as pool:
        lost = [q for q in pool.map(one, [(a, b) for a in range(s, n) for b in range(w, e)]) if q]
    mid = np.cos(np.radians((s + n) / 2))
    np.savez_compressed(CACHE / f"real_{name}.npz", quarter=out, cell=np.array([111.2 / N, 111.2 / N * mid]))
    print(name, out.shape, f"{out.min() / 4:.0f} to {out.max() / 4:.0f} m", *lost, flush=True)


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    t = time.time()
    for name in sys.argv[1:] or PLACES:
        fetch(name)
        print(f"  {time.time() - t:.0f} s", flush=True)
