"""Stage 1b of the desert: bring in two real dune fields, measured from the air and from space.

    python production/blender/scripts/fetch_real_dunes.py

1. Great Sand Dunes, Colorado: airborne laser survey, one height a metre (USGS 3D Elevation Program, 2020).
   Public domain; credit: U.S. Geological Survey, National Geospatial Program.
2. Liwa, at the edge of the Empty Quarter: radar survey from space, one height every 30 m.
   Produced using Copernicus WorldDEM-30 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018
   provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the
   Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

Written to production/blender/cache/ (not in the repository, about 130 MB): real_sand_dunes.npz, real_liwa.npz.
Row 0 is the north edge. The heights are kept as they were measured; lib/real_dunes.py lays them on Arrakis.
"""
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
from rasterio.windows import from_bounds  # noqa: E402

CACHE = Path(__file__).resolve().parent.parent / "cache"
SURVEY = "CO_SanLuisJuanMiguel_2020_D20"
LASER = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/{p}/TIFF/USGS_1M_13_x{x}y{y}_{p}.tif"
SPACE = "https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif"
WEST, SOUTH, EAST, NORTH = 446000, 4173800, 456800, 4187600       # metres, UTM zone 13 north
STEP = 1.5
LAT, LON = (22.1, 22.8), (53.9, 54.6)


def sand_dunes():
    rows, cols = round((NORTH - SOUTH) / STEP), round((EAST - WEST) / STEP)
    out = np.zeros((rows, cols), np.uint16)
    low = 2300.0

    def strip(job):
        x, y, a, b = job                                          # one sheet of the survey, 10 km a side, in strips
        left, right = max(WEST, x * 10000), min(EAST, (x + 1) * 10000)
        with rasterio.open(LASER.format(p=SURVEY, x=x, y=y)) as sheet:
            shape = (round((b - a) / STEP), round((right - left) / STEP))
            h = sheet.read(1, window=from_bounds(left, a, right, b, sheet.transform), out_shape=shape,
                           resampling=Resampling.average, masked=True).filled(low)
        i, j = round((NORTH - b) / STEP), round((left - WEST) / STEP)
        out[i:i + shape[0], j:j + shape[1]] = np.clip((h - low) * 100, 0, 65535)

    jobs = []
    for x in range(WEST // 10000, (EAST - 1) // 10000 + 1):
        for y in range(SOUTH // 10000 + 1, (NORTH - 1) // 10000 + 2):
            a, top = max(SOUTH, (y - 1) * 10000), min(NORTH, y * 10000)
            while a < top:
                b = min(a + 1200, top)
                jobs.append((x, y, a, b))
                a = b
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(strip, jobs))
    np.savez(CACHE / "real_sand_dunes.npz", height_cm=out, low=low, step=STEP, west=WEST, north=NORTH)
    print(f"Great Sand Dunes: {rows} x {cols}, {out.min() / 100 + low:.0f} to {out.max() / 100 + low:.0f} m")


def liwa():
    name = "Copernicus_DSM_COG_10_N{:02d}_00_E{:03d}_00_DEM"
    n = round((LAT[1] - LAT[0]) * 3600)
    sheets = []
    for lon in (53, 54):
        with rasterio.open(SPACE.format(n=name.format(22, lon))) as sheet:
            sheets.append(sheet.read(1))
    whole = np.concatenate(sheets, 1)                             # 53 to 55 east, 22 to 23 north
    i, j = round((23 - LAT[1]) * 3600), round((LON[0] - 53) * 3600)
    h = whole[i:i + n, j:j + n].astype(np.float32)
    np.savez(CACHE / "real_liwa.npz", height=h, north=LAT[1], west=LON[0], per_degree=3600)
    print(f"Liwa: {h.shape}, {h.min():.0f} to {h.max():.0f} m")


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    t = time.time()
    for name, job in (("liwa", liwa), ("sand_dunes", sand_dunes)):
        if len(sys.argv) < 2 or name in sys.argv[1:]:
            job()
            print(f"  {time.time() - t:.0f} s")
