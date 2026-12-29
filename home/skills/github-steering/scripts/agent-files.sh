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
  case $HOME in /mnt/*) stop "the home folder is on the Windows side: $HOME" ;; esac
  for name in gh git; do
    real=$(command -v "$name") && real=$(readlink -f "$real") || stop "$name is not installed in this Linux"
    case $real in /mnt/* | *.exe) stop "$name is a Windows program: $real. Install the Linux one" ;; esac
  done
fi

fill() {
  rm -f "$2"
  sed -e "s|<id>|$id|g" -e "s|<board id>|$board|g" -e "s|<owner>|$owner|g" -e "s|<D>|$D|g" -e "s|<T>|$T|g" -e "s|<gh>|$gh|g" "$here/$1" > "$2"
}
mkdir -p "$D/bin" "$D/gh"
chmod 700 "$D"
fill "$wrapper" "$D/bin/gh"
chmod 755 "$D/bin/gh"
rm -f "$D/bin/gh-board"
[ -z "${2-}" ] || ln -s gh "$D/bin/gh-board"
if [ "$wrapper" = agent-gh-linux.sh ]; then
  fill agent-store-token.sh "$D/bin/store-token"
  chmod 755 "$D/bin/store-token"
fi
fill agent-settings.json "$D/settings.local.json"
# In WSL, a gh.exe or git.exe that someone types gets the false login too.
if [ -n "$wsl" ]; then
  sed 's|:$PATH\\"|& WSLENV=\\"GH_CONFIG_DIR/p:GIT_CONFIG_COUNT:$WSLENV\\"|' "$D/settings.local.json" > "$D/settings.new"
  mv -f "$D/settings.new" "$D/settings.local.json"
fi
# A gh that misses the wrapper is refused, instead of taking the full login.
echo 'version: 1' > "$D/gh/config.yml"
rm -f "$D/gh/hosts.yml"
printf 'github.com:\n    user: %s\n    oauth_token: use-the-wrapper\n    git_protocol: https\n' "$owner" > "$D/gh/hosts.yml"
chmod 400 "$D/gh/hosts.yml"
echo "Written in $D, for $gh"
