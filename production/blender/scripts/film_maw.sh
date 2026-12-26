#!/bin/bash
# The whole film of the Gouffre. Stopped and started again, each part goes on from where it was.
#
#   bash production/blender/scripts/film_maw.sh frames            Blender: the Gouffre and the desert (100 s a frame on four cores, 6.6 GB of memory)
#   bash production/blender/scripts/film_maw.sh sand [shot ...]   the sand in the air, at the same time: it waits for the frames it needs (35 minutes a shot)
#   bash production/blender/scripts/film_maw.sh film              the sound, then one file
#
# PY: the Python that has Blender in it. OUT: where the frames are kept (2 GB).
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
PY="${PY:-python}"
OUT="${OUT:-$HERE/../cache/films/gouffre}"
mkdir -p "$OUT" && cd "$HERE" || exit 1
case "${1:-}" in
  frames)
    # one frame out of so many: lib/maw_between makes the others; in the first shot it leaves a ghost between two silhouettes, so Blender makes them all
    for q in "arms ::2" "crest ::4" "roar ::3" "swallow $(seq -s, 0 3 48),$(seq -s, 50 118)" "whirl ::5" "brink ::1"; do
      read -r shot frames <<< "$q"
      "$PY" film_maw.py maw --shot "$shot" --frames "$frames" --folder "$OUT" --res 1280x720 --samples 8 --fine 1 2>&1 | grep --line-buffered "to move\|ready\|DONE\|rror\|File\|line"
    done ;;
  sand)
    shift
    [ $# -gt 0 ] || set -- arms crest roar swallow whirl brink
    for shot in "$@"; do
      "$PY" film_maw.py sand --shot "$shot" --folder "$OUT" --res 1280x720 --grains 2500000 --cell 25 --keep 12 --patient 20000 2>&1 | tail -2
    done ;;
  film)
    "$PY" film_maw.py sound --folder "$OUT" --out "$OUT/film.wav" && "$PY" film_maw.py film --folder "$OUT" --sound "$OUT/film.wav" --out "$OUT/gouffre.mp4" --res 1920x1080 ;;
  *) sed -n 2,10p "$HERE/$(basename "$0")" ;;
esac
