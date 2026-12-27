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

# The same places the status line wrapper looks for node.
node=""
for js in "/c/Program Files/nodejs/node" "$(command -v node || true)" "$HOME/.local/bin/node" /opt/homebrew/bin/node /usr/local/bin/node; do
  [ -n "$js" ] && [ -x "$js" ] && { node=$js; break; }
done
[ -n "$node" ] || action "install Node.js 20+ (https://nodejs.org), then run ./install.sh again"
command -v git >/dev/null || action "install git, then run ./install.sh again"
command -v claude >/dev/null || action "install Claude Code (https://code.claude.com), log in once, then run ./install.sh again"

# Windows node wants a Windows path for the script and claude dir.
winpath() { if [ "$os" = windows ]; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
merge() { "$node" "$(winpath "$repo/setup/merge.mjs")" "$(winpath "$claude_dir")" "$@"; }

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
if [ "$doctor" = 1 ]; then merge doctor; exit 0; fi

# Status line language: --lang, else ask on a terminal, else keep the previous choice, else English.
lang_file="$claude_dir/statusline/lang"
if [ -z "$lang" ] && [ ! -f "$lang_file" ] && [ -t 0 ]; then
  read -r -p "Status line language [en/fr] (en): " lang || true
fi
if [ -z "$lang" ] && [ -f "$lang_file" ]; then lang=$(tr -d '[:space:]' < "$lang_file"); fi
lang=${lang:-en}
case "$lang" in en|fr) ;; *) echo "--lang must be en or fr" >&2; exit 1 ;; esac

mkdir -p "$claude_dir"
[ -f "$claude_dir/settings.json" ] && cp "$claude_dir/settings.json" "$claude_dir/settings.json.bak-claude-setup-$(date +%Y%m%d-%H%M%S)"

# Files: overwrite only what this repo ships; everything else in the Claude dir is kept.
cp -R "$repo/home/." "$claude_dir/"
# herdr-showcase drives the macOS window capture: other systems do not get it.
[ "$os" = macos ] || rm -rf "$claude_dir/skills/herdr-showcase"
chmod +x "$claude_dir/hooks/herdr-design-gate.sh" "$claude_dir/statusline/statusline.sh"

printf '%s\n' "$lang" > "$lang_file"
merge merge

if [ "$skip_plugins" = 0 ]; then
  merge plugins | tr -d '\r' | while IFS=$'\t' read -r kind a b; do
    if [ "$kind" = marketplace ]; then
      claude plugin marketplace add "$b" >/dev/null 2>&1 || claude plugin marketplace update "$a" >/dev/null 2>&1 || echo "warn: marketplace $a ($b) not added"
    else
      claude plugin install "$a" --scope user >/dev/null 2>&1 && echo "plugin $a" || echo "warn: plugin $a not installed"
    fi
  done
  merge options | tr -d '\r' | while IFS=$'\t' read -r p json; do
    printf '%s' "$json" | claude plugin configure "$p" --values-stdin >/dev/null 2>&1 || echo "warn: options of $p not set"
  done
fi

# plannotator's plugin hooks call its CLI: install it with its official script (checksum verified) when missing.
if ! command -v plannotator >/dev/null && [ "$os" != windows ]; then
  tmp=$(mktemp); curl -fsSL https://plannotator.ai/install.sh -o "$tmp" && bash "$tmp" >/dev/null 2>&1 || echo "warn: plannotator CLI not installed"; rm -f "$tmp"
fi

# herdr's revive mod wires its own Claude hooks when the herdr desktop app is here.
revive="$HOME/.config/herdr-app/mods/revive/revive.mjs"
[ -f "$revive" ] && { "$node" "$(winpath "$revive")" install --no-shell >/dev/null 2>&1 || echo "warn: revive hooks not installed"; }

command -v rtk >/dev/null || echo "note: rtk not found, the rtk hook was skipped (https://github.com/rtk-ai/rtk)"
[ "$os" = windows ] && ! command -v plannotator >/dev/null && echo "note: plannotator CLI missing: run its Windows installer (https://plannotator.ai)"
echo "done: restart running Claude Code sessions"
