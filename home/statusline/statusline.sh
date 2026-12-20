#!/usr/bin/env bash
# Status line v2 wrapper: node's stdout is a pipe, so pass the terminal width as COLUMNS (-4 margin as before).
# Claude Code exports COLUMNS; stty on the tty is only a fallback (fails when no tty is attached).
cols=$COLUMNS
[ -z "$cols" ] && cols=$( (stty size </dev/tty) 2>/dev/null | awk '{print $2}')
export COLUMNS=$(( ${cols:-120} > 4 ? ${cols:-120} - 4 : 1 ))
# The status line runs with a minimal PATH on macOS, so also try the usual install spots.
for js in "/c/Program Files/nodejs/node" "$(command -v node)" "$HOME/.local/bin/node" /opt/homebrew/bin/node /usr/local/bin/node "$(command -v bun)" "$HOME/.bun/bin/bun"; do
  [ -n "$js" ] && [ -x "$js" ] && exec "$js" "$(dirname "${BASH_SOURCE[0]}")/e-cadre.mjs"
done
