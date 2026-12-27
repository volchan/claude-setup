#!/usr/bin/env bash
# Every check of this repo, on the working copy it sits in. Writes only to a temp folder: the real HOME is never used.
# Usage: .claude/check.sh
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
fail=0
check() { local name=$1 out; shift; if out=$("$@" 2>&1); then echo "ok    $name"; else echo "FAIL  $name"; printf '%s\n' "$out" | tail -n 15; fail=1; fi; }

shell_syntax() { local f rc=0; for f in install.sh .claude/check.sh home/statusline/statusline.sh; do bash -n "$f" || rc=1; done
  for f in home/hooks/*.sh home/skills/*/scripts/*.sh; do sh -n "$f" || rc=1; done; return $rc; }
node_syntax() { find setup home \( -name '*.mjs' -o -name '*.js' \) -print0 | xargs -0 -n1 node --check; }
settings_json() { node -e 'JSON.parse(require("fs").readFileSync("setup/settings.json", "utf8"))'; }
# Tracked and new files. Fixtures use ~ or $HOME, never a real-looking home path.
personal_data() { ! git grep --untracked -nIE '/Users/[a-z]|/home/[a-z]|sk-ant-[A-Za-z0-9]|gh[pousr]_[A-Za-z0-9]{20}|BEGIN [A-Z ]*PRIVATE KEY' -- . ':!.claude/backlog.md'; }
# No pipe into grep -q: under pipefail its early exit can fail the writer.
render() { local out; out=$(echo '{"model":{"display_name":"Opus"},"context_window":{"used_percentage":40}}' |
  env -u HC_TERMINAL_ID CLAUDE_CONFIG_DIR="$tmp/render" COLUMNS=100 bash home/statusline/statusline.sh) && grep -q Opus <<<"$out"; }
# Installed twice in a HOME with a space, with stubs for claude and plannotator: no network, no real plugin.
scratch_install() {
  local h="$tmp/my home" c profile
  mkdir -p "$h/bin" "$h/.claude"
  for c in claude plannotator; do printf '#!/bin/sh\nexit 0\n' > "$h/bin/$c"; chmod +x "$h/bin/$c"; done
  printf '{"permissions":{"deny":["Read(.env)"]}}' > "$h/.claude/settings.json"
  # Node on Windows takes its home from USERPROFILE, not HOME.
  profile=$(cygpath -m "$h" 2>/dev/null || echo "$h")
  run() { env -u CLAUDE_CONFIG_DIR -u HC_SESSION -u HC_TERMINAL_ID -u CLAUDECODE HOME="$h" USERPROFILE="$profile" PATH="$h/bin:$PATH" bash install.sh "$@"; }
  run --lang en && cp "$h/.claude/settings.json" "$tmp/first.json" && run && diff "$tmp/first.json" "$h/.claude/settings.json" &&
    grep -q 'Read(.env)' "$h/.claude/settings.json"
}

check "shell syntax" shell_syntax
check "node syntax" node_syntax
check "settings.json" settings_json
check "status line tests" node home/statusline/lib.test.mjs
check "status line render" render
check "agent team" node home/skills/create-orchestrator/scripts/check-team.mjs .
check "no personal data" personal_data
check "scratch install, twice" scratch_install
if command -v shellcheck >/dev/null; then check "shellcheck" shellcheck -S warning install.sh .claude/check.sh home/statusline/statusline.sh home/hooks/*.sh; else echo "skip  shellcheck (not installed)"; fi
[ $fail = 0 ] && echo "all checks passed"
exit $fail
