#!/bin/sh
# Writes, in ~/.config/<owner>-<repo>-agents, the files that give the Claude sessions of one project their reduced GitHub tokens. macOS,
# Linux and WSL. It reads no token and changes nothing in the project. The files beside this one are its templates.
# Usage: sh agent-files.sh <owner>/<repo> [<name of the board token>]
set -eu
stop() { echo "stop: $1" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
printf '%s\n' "${1-}" | grep -qxE '[A-Za-z0-9-]+/[A-Za-z0-9._-]+' || stop "usage: agent-files.sh <owner>/<repo> [<name of the board token>]"
owner=${1%%/*} id="${1%%/*}-${1#*/}-agents"
board=${2:-$id-board}
printf '%s\n' "$board" | grep -qxE '[A-Za-z0-9._-]+' || stop "a name of a token holds letters, digits, '.', '_' and '-' only"
D="$HOME/.config/$id" T="$HOME/.config/agent-tokens"
gh=$(command -v gh) || stop "gh is not installed"
case $gh in
  */.config/*-agents/bin/gh) stop "gh is already the one of a project here: start again in a terminal outside Claude" ;;
  /*) ;;
  *) stop "gh has no full path: $gh" ;;
esac
case $HOME$gh in *[\'\"\$\`\\\&\|]*) stop "a path holds one of ' \" \$ \` \\ & |: $HOME, $gh" ;; esac

wsl=
case $(uname) in
  Darwin) wrapper=agent-gh-macos.sh ;;
  Linux) wrapper=agent-gh-linux.sh
    if [ -n "${WSL_DISTRO_NAME-}" ] || grep -qis microsoft /proc/version; then wsl=yes; fi ;;
  *) stop "macOS, Linux and WSL only" ;;
esac
# A Windows program gets none of our variables, so it would use the full login. A folder of Windows keeps no rights on a file.
if [ -n "$wsl" ]; then
  for name in "$HOME" "$HOME/.config" "$D" "$T"; do
    [ -e "$name" ] || continue
    real=$(readlink -f "$name")
    case $real in /mnt/*) stop "$name is on the Windows side: $real" ;; esac
  done
  for name in gh git; do
    real=$(command -v "$name") && real=$(readlink -f "$real") || stop "$name is not installed in this Linux"
    case $real in /mnt/* | *.exe) stop "$name is a Windows program: $real. Install the Linux one" ;; esac
  done
fi

# Each file comes whole or not at all: without hosts.yml, a gh of a running session would take the full login of the keyring.
place() { chmod "$2" "$1.new"; mv -f "$1.new" "$1"; }
# In WSL, a gh.exe or git.exe that someone types gets the false login too.
windows=
[ -z "$wsl" ] || windows='s|:$PATH\\"|& WSLENV=\\"GH_CONFIG_DIR/p:GIT_CONFIG_COUNT:$WSLENV\\"|'
fill() {
  sed -e "s|<id>|$id|g" -e "s|<board id>|$board|g" -e "s|<owner>|$owner|g" -e "s|<repo-owner>|$owner|g" -e "s|<D>|$D|g" -e "s|<T>|$T|g" -e "s|<gh>|$gh|g" -e "$windows" "$here/$1" > "$2.new"
  place "$2" "$3"
}
mkdir -p "$D/bin" "$D/gh"
chmod 700 "$D"
rm -f "$D"/*.new "$D"/*/*.new
# A gh that misses the wrapper is refused, instead of taking the full login.
echo 'version: 1' > "$D/gh/config.yml"
printf 'github.com:\n    user: %s\n    oauth_token: use-the-wrapper\n    git_protocol: https\n' "$owner" > "$D/gh/hosts.yml.new"
place "$D/gh/hosts.yml" 400
fill "$wrapper" "$D/bin/gh" 755
rm -f "$D/bin/gh-board"
[ -z "${2-}" ] || ln -s gh "$D/bin/gh-board"
if [ "$wrapper" = agent-gh-linux.sh ]; then fill agent-store-token.sh "$D/bin/store-token" 755; fi
fill agent-settings.json "$D/settings.local.json" 600
echo "Written in $D, for $gh"
