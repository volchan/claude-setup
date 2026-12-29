#!/bin/sh
# gh with the reduced tokens of one project. Called as gh-board: the token for boards.
item="<id>"
[ "${0##*/}" != gh-board ] || item="<board id>"
GH_TOKEN=$(security find-generic-password -s "$item" -a "<owner>" -w 2>/dev/null)
case $? in
  36) why="the keychain is locked for this session, see launchctl managername" ;;
  *) why="no token '$item' in the keychain" ;;
esac
[ -n "$GH_TOKEN" ] || { echo "gh: $why" >&2; exit 1; }
export GH_TOKEN
exec "<gh>" "$@"
