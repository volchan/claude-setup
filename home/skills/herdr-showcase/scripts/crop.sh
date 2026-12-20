#!/bin/sh
# usage: crop.sh in.png out.png x y width height   (window pixels, as in the shot)
set -e
sips -c "$6" "$5" --cropOffset "$4" "$3" "$1" --out "$2" >/dev/null
echo "$2"
