#!/bin/sh
# gh with the reduced tokens of one project. Called as gh-board: the token for boards.
item="<id>"
[ "${0##*/}" != gh-board ] || item="<board id>"
GH_TOKEN=
case $(ls -ldL "<T>/$item" 2>/dev/null) in -r??------*) GH_TOKEN=$(cat "<T>/$item") ;; esac
[ -n "$GH_TOKEN" ] || { echo "gh: no token '$item', or others can read its file: the person runs <D>/bin/store-token $item" >&2; exit 1; }
export GH_TOKEN
exec "<gh>" "$@"
