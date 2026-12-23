#!/usr/bin/env bash
# Lookdev pass of the erg: one hero shot under the five lighting presets,
# plus the Arrival shot in contre-jour and in the Arrakis atmosphere.
# Usage: production/blender/scripts/render_lookdev_erg.sh [python]
set -euo pipefail
PY=${1:-python}
DIR=$(cd "$(dirname "$0")" && pwd)
OUT="$DIR/../renders/lookdev"
mkdir -p "$OUT"
for light in neutral hard warm backlight arrakis; do
  "$PY" "$DIR/render_previews.py" --shot CAM_Aerial --light "$light" --material sand \
    --res 1600x900 --samples 64 --out "$OUT/erg_aerial_$light.png"
done
"$PY" "$DIR/render_previews.py" --shot CAM_Arrival --light backlight --material sand \
  --res 1600x900 --samples 64 --out "$OUT/erg_arrival_backlight.png"
"$PY" "$DIR/render_previews.py" --shot CAM_GreatDune --light warm --material sand \
  --res 1600x900 --samples 64 --out "$OUT/erg_greatdune_warm.png"
"$PY" "$DIR/render_previews.py" --shot CAM_Crest --light arrakis --material sand \
  --res 1600x900 --samples 64 --out "$OUT/erg_crest_arrakis.png"
