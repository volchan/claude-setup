#!/usr/bin/env bash
# Installs this Claude Code setup on macOS, Linux or Windows (Git Bash). Non-interactive.
# Exit codes: 0 done, 1 error, 2 the person must act (last line starts with "ACTION:").
# Usage: ./install.sh [--doctor] [--skip-plugins] [--lang en|fr]
set -euo pipefail

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
claude_dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
case "$(uname -s)" in
  Darwin) os=macos ;;
  Linux) os=linux ;;
  MINGW*|MSYS*|CYGWIN*) os=windows ;;
  *) echo "Unsupported OS: $(uname -s)" >&2; exit 1 ;;
esac

action() { echo "ACTION: $*"; exit 2; }

doctor=0 skip_plugins=0 lang=""
while [ $# -gt 0 ]; do
  case "$1" in
    --doctor) doctor=1 ;;
    --skip-plugins) skip_plugins=1 ;;
    --lang) lang="${2:-}"; shift ;;
    --lang=*) lang="${1#--lang=}" ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
  shift
done

# In WSL, PATH also lists the Windows programs: they would write in the Windows profile, not in this one.
windows_program() {
  local p
  [ "$os" = linux ] || return 1
  case "$(uname -r)${WSL_DISTRO_NAME:+microsoft}" in *[Mm]icrosoft*) ;; *) return 1 ;; esac
  p=$(readlink -f "$1") || return 1
  # /c instead of /mnt/c: wsl.conf can move the drives.
  case "$p" in /mnt/[a-z]/*|/[a-z]/*|*.exe) return 0 ;; *) return 1 ;; esac
}
# Reads paths, one per line, and sets $found to the first program that runs here.
find_program() {
  local p; found="" inside=""
  while IFS= read -r p; do
    { [ -f "$p" ] && [ -x "$p" ]; } || continue
    if windows_program "$p"; then inside=" inside WSL"; else found=$p; return; fi
  done
}

# The same places the status line wrapper looks for node.
find_program < <(echo "/c/Program Files/nodejs/node"; type -aP node || true; printf '%s\n' "$HOME/.local/bin/node" /opt/homebrew/bin/node /usr/local/bin/node)
node=$found
[ -n "$node" ] || action "install Node.js 18+$inside (https://nodejs.org), then run ./install.sh again"
# Claude Code's own installer puts it in ~/.local/bin, often before that folder is on PATH.
find_program < <(echo "$HOME/.local/bin/claude"; type -aP claude || true)
claude=$found
if [ "$claude" = "$HOME/.local/bin/claude" ]; then PATH="$PATH:$HOME/.local/bin"; fi

# Windows node wants a Windows path for the script and claude dir.
winpath() { if [ "$os" = windows ]; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
merge() { CLAUDE_FOUND="$claude" "$node" "$(winpath "$repo/setup/merge.mjs")" "$(winpath "$claude_dir")" "$@"; }

if [ "$doctor" = 1 ]; then merge doctor; exit 0; fi
command -v git >/dev/null || action "install git, then run ./install.sh again"
[ -n "$claude" ] || action "install Claude Code$inside (https://code.claude.com), then run ./install.sh again"

# Status line language: --lang, else ask on a terminal, else keep the previous choice, else English.
lang_file="$claude_dir/statusline/lang"
if [ -z "$lang" ] && [ ! -f "$lang_file" ] && [ -t 0 ]; then
  read -r -p "Status line language [en/fr] (en): " lang || true
fi
if [ -z "$lang" ] && [ -f "$lang_file" ]; then lang=$(tr -d '[:space:]' < "$lang_file"); fi
lang=${lang:-en}
case "$lang" in en|fr) ;; *) echo "--lang must be en or fr" >&2; exit 1 ;; esac

backup="$claude_dir/claude-setup/backups/$(date +%Y%m%d-%H%M%S)-$$"
# Where a file really is: a link stays a link, its target is what gets written.
target() { if [ -L "$1" ]; then "$node" -p 'fs.realpathSync(process.argv[1])' "$(winpath "$1")" 2>/dev/null; else printf '%s\n' "$1"; fi; }
must_be_writable() {
  local p
  p=$(target "$1") || action "$1 is a link to a missing file: repair or remove it, then run ./install.sh again"
  if [ -e "$p" ] && ! { [ -f "$p" ] && [ -r "$p" ] && [ -w "$p" ]; }; then
    action "$p must be a file you can read and write: fix it or move it away, then run ./install.sh again"
  fi
  while p=$(dirname "$p"); [ ! -e "$p" ] && [ ! -L "$p" ]; do :; done
  { [ -d "$p" ] && [ -w "$p" ]; } || action "$p must be a folder you can write in: fix it or move it away, then run ./install.sh again"
}

# Everything that could stop the install midway is checked before the first write.
must_be_writable "$lang_file"
must_be_writable "$backup/settings.json"
mkdir -p "$claude_dir"
merge check
changed=()
while IFS= read -r f; do
  # herdr-showcase drives the macOS window capture: other systems do not get it.
  case "$f" in skills/herdr-showcase/*) [ "$os" = macos ] || continue ;; esac
  if [ -f "$claude_dir/$f" ] && [ "$(cksum < "$repo/home/$f")" = "$(cksum < "$claude_dir/$f")" ]; then continue; fi
  must_be_writable "$claude_dir/$f"
  changed+=("$f")
done < <(cd "$repo/home" && find . -type f ! -name .DS_Store | sed 's|^\./||')

# Only what this repo ships is written, and what it replaces is saved first. New files are made next to the old ones, then
# renamed: a full disk or Ctrl-C before that leaves the person's files as they were.
staged=() stopped="your files are unchanged"
trap 'rm -f ${staged[@]+"${staged[@]}"}; [ -z "$stopped" ] || echo "error: the install stopped before the end, $stopped" >&2' EXIT
merge backup "$(winpath "$backup")"
for f in ${changed[@]+"${changed[@]}"}; do
  [ -e "$claude_dir/$f" ] || continue
  (umask 077 && mkdir -p "$(dirname "$backup/$f")")
  cp -p "$claude_dir/$f" "$backup/$f"
done
if [ -d "$backup" ]; then echo "backup: the files this install replaces are in $backup"; fi
for f in ${changed[@]+"${changed[@]}"}; do
  dest=$(target "$claude_dir/$f"); tmp="$dest.claude-setup-tmp"
  staged+=("$tmp")
  mkdir -p "$(dirname "$dest")"
  # The first copy gives the new file the rights of the one it replaces.
  if [ -e "$dest" ]; then cp -p "$dest" "$tmp"; else cp "$repo/home/$f" "$tmp"; fi
  cat "$repo/home/$f" > "$tmp"
done
stopped="some files may be installed: run ./install.sh again to finish"
merge merge
for tmp in ${staged[@]+"${staged[@]}"}; do mv -f "$tmp" "${tmp%.claude-setup-tmp}"; done
chmod +x "$claude_dir/hooks/herdr-design-gate.sh" "$claude_dir/statusline/statusline.sh"
printf '%s\n' "$lang" > "$lang_file"
stopped=""

if [ "$skip_plugins" = 0 ]; then
  merge plugins | tr -d '\r' | while IFS=$'\t' read -r kind a b; do
    if [ "$kind" = marketplace ]; then
      "$claude" plugin marketplace add "$b" >/dev/null 2>&1 || "$claude" plugin marketplace update "$a" >/dev/null 2>&1 || echo "warn: marketplace $a ($b) not added"
    else
      "$claude" plugin install "$a" --scope user >/dev/null 2>&1 && echo "plugin $a" || echo "warn: plugin $a not installed"
    fi
  done
fi

# plannotator's plugin hooks call its CLI: the person installs it, this script runs no third-party installer.
if ! command -v plannotator >/dev/null && merge enabled plannotator@plannotator; then
  if [ "$os" = windows ]; then
    echo "note: the plannotator plugin needs its CLI. In PowerShell, run: & ([scriptblock]::Create((irm https://plannotator.ai/install.ps1))) -Minimal"
  else
    echo "note: the plannotator plugin needs its CLI. Run: curl -fsSL https://plannotator.ai/install.sh | bash -s -- --minimal"
  fi
fi

# herdr's revive mod wires its own Claude hooks when the herdr desktop app is here.
revive="$HOME/.config/herdr-app/mods/revive/revive.mjs"
[ -f "$revive" ] && { "$node" "$(winpath "$revive")" install --no-shell >/dev/null 2>&1 || echo "warn: revive hooks not installed"; }

command -v rtk >/dev/null || echo "note: rtk not found, the rtk hook was skipped (https://github.com/rtk-ai/rtk)"
echo "done: restart running Claude Code sessions"
