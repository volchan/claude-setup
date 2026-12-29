#!/usr/bin/env bash
# Installs, restores or removes this Claude Code setup on macOS, Linux or Windows (Git Bash). It only asks
# questions in a terminal, when the config does not have this setup yet.
# Exit codes: 0 done, 1 error, 2 the person must act (last line starts with "ACTION:"), 130 cancelled at a question.
# Usage: ./install.sh [--uninstall | --restore [id]] [--dry-run] [--take names] [--replace] [--lang en|fr] [--claude-lang language] [--plain] [--skip-plugins] [--account name | --here] [--doctor] [--help]
# Finds Node.js and claude, then setup/install.mjs does the work.
set -euo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
case "$(uname -s)" in
  Darwin) os=macos ;;
  Linux) os=linux ;;
  MINGW*|MSYS*|CYGWIN*) os=windows ;;
  *) echo "Unsupported OS: $(uname -s)" >&2; exit 1 ;;
esac

# With sudo, everything would go in root's home, or belong to root in the person's own.
if [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ] && [ "$(id -u)" = 0 ]; then
  writes=1
  for option; do case "$option" in --doctor|--dry-run|--help) writes="" ;; esac; done
  if [ -n "$writes" ]; then echo "ACTION: run the same command again without sudo, as $SUDO_USER: this setup only writes in your own Claude dir"; exit 2; fi
fi

# Without --account or CLAUDE_CONFIG_DIR, the same command is about the first account. After get.sh, there is no ./install.sh to run.
again="./install.sh"; if [[ " $*" == *" --account"* || "${CLAUDE_CONFIG_DIR:-$HOME/.claude}" != "$HOME/.claude" || -n "${VOLCHAN_CODE_COMMAND:-}" ]]; then again="the same command"; fi

# In WSL, PATH also lists the Windows programs: they would write in the Windows profile, not in this one.
windows_program() {
  local p
  [ "$os" = linux ] || return 1
  case "$(uname -r)${WSL_DISTRO_NAME:+microsoft}" in *[Mm]icrosoft*) ;; *) return 1 ;; esac
  p=$(readlink -f "$1") || return 1
  # /c instead of /mnt/c: wsl.conf can move the drives.
  case "$p" in /mnt/[a-z]/*|/[a-z]/*|*.exe) return 0 ;; *) return 1 ;; esac
}
# Reads paths, one per line, and sets $found to the first program that runs here. Reads them all: where SIGPIPE is ignored, as
# in some CI, what writes them would else print an error.
find_program() {
  local p; found="" inside=""
  while IFS= read -r p; do
    { [ -z "$found" ] && [ -f "$p" ] && [ -x "$p" ]; } || continue
    if windows_program "$p"; then inside=" inside WSL"; else found=$p; fi
  done
}

has() { command -v "$1" >/dev/null 2>&1; }
# The command that gives Node.js 18+ on this system, or nothing: older releases only have an older one.
node_command() {
  local root="sudo " version ID="" VERSION_ID="" PLATFORM_ID=""
  case "$os" in
    macos) if has brew; then echo "brew install node"; fi; return ;;
    windows) if has winget; then echo "winget install OpenJS.NodeJS.LTS"; fi; return ;;
  esac
  if [ "$(id -u)" = 0 ]; then root=""; elif ! has sudo && has doas; then root="doas "; fi
  # shellcheck source=/dev/null
  if [ -r /etc/os-release ]; then . /etc/os-release; fi
  if has apt-get; then
    version=$(LC_ALL=C apt-cache policy nodejs 2>/dev/null | sed -n 's/^ *Candidate: \([0-9]*:\)*\([0-9]*\).*/\2/p') || version=""
    # A fresh WSL or container has no package list yet.
    if [ -z "$version" ]; then case "$ID ${VERSION_ID%%.*}" in "debian 1"[2-9]|"ubuntu 2"[4-9]) version=18 ;; esac; fi
    if [ "${version:-0}" -ge 18 ]; then echo "${root}apt update && ${root}apt install nodejs"; fi
  elif has dnf; then
    case "$PLATFORM_ID" in platform:el[89]) ;; *) echo "${root}dnf install nodejs" ;; esac
  elif has apk; then
    case "$VERSION_ID" in 3.[0-9]|3.[0-9].*|3.1[0-6]|3.1[0-6].*) ;; *) echo "${root}apk add nodejs" ;; esac
  elif has pacman; then echo "${root}pacman -Syu nodejs"
  elif has zypper; then echo "${root}zypper install nodejs"
  fi
}

# The same places the status line wrapper looks for node.
find_program < <(echo "/c/Program Files/nodejs/node"; type -aP node || true; printf '%s\n' "$HOME/.local/bin/node" /opt/homebrew/bin/node /usr/local/bin/node)
node=$found node_is="Node.js" node_how="" action=""
if [ -z "$node" ]; then
  how=$(node_command)
  node_is="Node.js 18+$inside" node_how=${how:-https://nodejs.org}
  action="install $node_is ($node_how)"
else
  version=$("$node" -p process.versions.node 2>/dev/null) || version=""
  if ! [ "${version%%.*}" -ge 18 ] 2>/dev/null; then
    # The command only helps when it replaces this very program.
    case "$os $node $(readlink "$node" || true)" in
      "linux /usr/bin/node "*|"linux /bin/node "*|"windows /c/Program Files/nodejs/node "*|macos*/Cellar/node/*) how=$(node_command) ;;
      *) how="" ;;
    esac
    node_is="Node.js 18+, you have ${version:-a broken one}" node_how=${how:-https://nodejs.org}
    action="update Node.js to 18+, $node is ${version:-broken} (${how:-with the tool that installed it, or from https://nodejs.org})"
  fi
fi

on_path=""; case ":$PATH:" in *":$HOME/.local/bin:"*) on_path=1 ;; esac
# Claude Code's own installer puts it in ~/.local/bin, often before that folder is on PATH.
find_program < <(echo "$HOME/.local/bin/claude"; type -aP claude || true)
if [ "$found" = "$HOME/.local/bin/claude" ]; then PATH="$PATH:$HOME/.local/bin"; fi
terminal=""; if [ -t 0 ]; then terminal=1; if [ -t 1 ]; then terminal=2; fi; fi

# One line of what this setup needs: what, and how to get it when it is missing.
need() {
  if [ -z "$2" ]; then printf '  %s✓%s %s\n' "$green" "$end" "$1"; else printf '  %s✗%s %-30s%s%s%s\n' "$yellow" "$end" "$1" "$cyan" "$2" "$end"; fi
}
# A person at a terminal who installs reads all that is missing at once.
installs=$terminal
for option; do case "$option" in --doctor|--dry-run|--help|--uninstall|--restore*) installs="" ;; esac; done
git_how=""; if ! has git; then git_how=https://git-scm.com; fi
claude_how=""; if [ -z "$found" ]; then claude_how=https://code.claude.com; fi
if [ "$installs" = 2 ] && [ -n "$git_how$node_how$claude_how" ]; then
  green="" yellow="" cyan="" end=""
  if [ -z "${NO_COLOR:-}" ] && [ "${TERM:-dumb}" != dumb ]; then green=$'\e[32m' yellow=$'\e[33m' cyan=$'\e[36m' end=$'\e[0m'; fi
  printf '\n  Volchan code needs more than what is here.\n\n'
  need git "$git_how"
  need "$node_is" "$node_how"
  need "Claude Code$inside" "$claude_how"
  printf '\nACTION: install what is marked ✗, then run %s again. Nothing was written.\n' "$again"; exit 2
fi
if [ -n "$action" ]; then echo "ACTION: $action, then run $again again"; exit 2; fi

# Windows node wants Windows paths. Only bash knows a Git Bash window is a terminal.
winpath() { if [ "$os" = windows ]; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
exec "$node" "$(winpath "$repo/setup/install.mjs")" "$(winpath "${CLAUDE_CONFIG_DIR:-$HOME/.claude}")" "$found" "$inside" "$terminal" "$on_path" "$@"
