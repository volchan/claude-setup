#!/bin/sh
# usage: scene.sh <mod> <out.png> [width height json]
#   With width/height/json: writes json to mods/<mod>/demo.json, opens the mod as an overlay of that size
#   (mod.json "overlay"), shoots the window, closes the overlay and restores mod.json.
#   Without: just shoots the whole window (real setup, no overlay).
# The dialog is centered: its top-left is ((winW - width) / 2, (winH - height) / 2) in the shot (window.json bounds).
set -e
HOME_HERDR=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
MOD=$1; OUT=$2
if [ -z "$3" ]; then herdr-app shot "$OUT" >/dev/null; echo "$OUT"; exit 0; fi
M="$HOME_HERDR/mods/$MOD"
/bin/cp -f "$M/mod.json" "$M/.mod.json.showcase-bak"
trap '/bin/cp -f "$M/.mod.json.showcase-bak" "$M/mod.json"; rm -f "$M/.mod.json.showcase-bak"' EXIT
printf '%s\n' "$5" > "$M/demo.json"
python3 - "$M/mod.json" "$3" "$4" <<'EOF'
import json, sys
p, w, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
m = json.load(open(p)); m["overlay"] = {"width": w, "height": h}
open(p, "w").write(json.dumps(m))
EOF
sleep 2
herdr-app do mod.open --name "$MOD" >/dev/null
sleep 3
herdr-app shot "$OUT" >/dev/null
herdr-app do overlay.close >/dev/null
echo "$OUT"
