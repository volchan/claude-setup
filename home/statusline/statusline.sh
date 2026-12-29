#!/usr/bin/env bash
# Status line v2 wrapper: finds node and the terminal width, which node cannot read from its stdout, a pipe.
# Claude Code exports COLUMNS; stty on the tty is only a fallback (fails when no tty is attached).
[ -z "$COLUMNS" ] && COLUMNS=$( (stty size </dev/tty) 2>/dev/null | awk '{print $2}')
export COLUMNS
# The status line runs with a minimal PATH on macOS, so also try the usual install spots.
for js in "/c/Program Files/nodejs/node" "$(command -v node)" "$HOME/.local/bin/node" /opt/homebrew/bin/node /usr/local/bin/node "$(command -v bun)" "$HOME/.bun/bin/bun"; do
  [ -n "$js" ] && [ -x "$js" ] && exec "$js" "$(dirname "${BASH_SOURCE[0]}")/e-cadre.mjs"
done
