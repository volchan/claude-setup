#!/bin/sh
# usage: render.sh spec.json out.png — spec -> HTML (compose.py) -> PNG (headless Chrome, 1:1 pixels)
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
SPEC=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
OUT=$2
HTML="${OUT%.png}.html"
python3 "$HERE/compose.py" "$SPEC" "$HTML"
SIZE=$(python3 -c "import json,sys; w,h=json.load(open(sys.argv[1]))['size']; print(f'{w},{h}')" "$SPEC")
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[ -x "$CHROME" ] || CHROME="/Applications/Chromium.app/Contents/MacOS/Chromium"
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size="$SIZE" --screenshot="$OUT" "file://$HTML" 2>/dev/null
echo "$OUT"
