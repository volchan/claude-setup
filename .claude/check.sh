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
# A scratch HOME with a space, a stub for each command given, and `c`, its Claude dir. No network, no real plugin.
new_home() {
  h="$tmp/$1 home" c="$tmp/$1 home/.claude"; shift
  mkdir -p "$h/bin" "$c"
  local s; for s in "$@"; do printf '#!/bin/sh\necho "%s $*" >> "$HOME/calls"\n' "$s" > "$h/bin/$s"; chmod +x "$h/bin/$s"; done
  printf '#!/bin/sh\nexec "%s" "$@"\n' "$(command -v node)" > "$h/bin/node"; chmod +x "$h/bin/node"
}
# Node on Windows takes its home from USERPROFILE, not HOME.
run_with_path() { local p=$1; shift; env -u CLAUDE_CONFIG_DIR -u HC_SESSION -u HC_TERMINAL_ID -u CLAUDECODE -u ANTHROPIC_DEFAULT_MODEL ${account:+CLAUDE_CONFIG_DIR="$account"} HOME="$h" USERPROFILE="$(cygpath -m "$h" 2>/dev/null || echo "$h")" PATH="$p" bash install.sh "$@" </dev/null; }
# Only the stubs and the system tools: what this machine has installed does not count.
run() { run_with_path "$h/bin:/usr/bin:/bin" "$@"; }
# Checks on settings.json, as `s`, and the Claude dir, as `dir`.
settings() { node -e 'const assert = require("assert"), fs = require("fs"), dir = process.argv[1], s = JSON.parse(fs.readFileSync(dir + "/settings.json", "utf8")); eval(process.argv[2])' "$(cygpath -m "$c" 2>/dev/null || echo "$c")" "$1"; }
# diff and cmp are missing on some minimal systems.
same() { [ "$(cksum < "$1")" = "$(cksum < "$2")" ] || { echo "$1 and $2 differ"; return 1; }; }
unchanged() { files > "$tmp/after"; same "$tmp/$1" "$tmp/after"; }
files() { (cd "$h" && find . ! -path ./calls | sort && find . -type f ! -path ./calls -exec cksum {} + | sort); }
backups() { find "$c/claude-setup/backups" -mindepth 1 -maxdepth 1 2>/dev/null | wc -l | tr -d ' '; }

scratch_install() {
  new_home twice claude plannotator
  printf '{"permissions":{"deny":["Read(.env)"]}}' > "$c/settings.json"
  run_with_path "$h/bin:$PATH" --lang en && files > "$tmp/first" && run_with_path "$h/bin:$PATH" && unchanged first &&
    grep -q 'Read(.env)' "$c/settings.json"
}
shipped_settings() { node -e '
  const assert = require("assert"), s = JSON.parse(require("fs").readFileSync("setup/settings.json", "utf8"));
  assert.deepEqual(s.settings, { model: "opus", effortLevel: "medium", modelSettings: { "claude-opus-5-5": { effortLevel: "high" } },
    autoCompactWindow: 400000, enableWorkflows: true, switchModelsOnFlag: false, agentPushNotifEnabled: false, tui: "fullscreen", theme: "auto",
    permissions: { allow: [] }, env: { CLAUDE_CODE_ARTIFACT_AUTO_OPEN: "0", PLANNOTATOR_PORT: "0" } });
  assert(!/understand-anything|pluginOptions|skipWorkflowUsageWarning/i.test(JSON.stringify(s)));
  assert.deepEqual(s.plugins.filter(p => !s.marketplaces[p.split("@")[1]]), [], "plugins without their marketplace")'; }
# A new install gets every setting of this setup and says which, once.
adds_defaults() {
  new_home defaults claude git
  run --lang en --skip-plugins > "$tmp/out" && settings '
    const { permissions, ...ours } = JSON.parse(fs.readFileSync("setup/settings.json", "utf8")).settings;
    const { hooks, statusLine, ...got } = s; assert.deepEqual(got, ours)' || return 1
  [ "$(grep -c '^note: settings of this setup added' "$tmp/out")" = 1 ] && grep -qF 'model=opus, effortLevel=medium, modelSettings.claude-opus-5-5.effortLevel=high, autoCompactWindow=400000, enableWorkflows=true, switchModelsOnFlag=false, agentPushNotifEnabled=false, tui=fullscreen, theme=auto, env.CLAUDE_CODE_ARTIFACT_AUTO_OPEN=0, env.PLANNOTATOR_PORT=0. To refuse one, give it another value in' "$tmp/out" || return 1
  run --skip-plugins > "$tmp/out" && ! grep 'settings of this setup' "$tmp/out"
}
fills_model_settings() {
  new_home models claude git
  echo '{"modelSettings":{"claude-opus-5-5":{"autoCompactWindow":1000000},"claude-sonnet-5":{"effortLevel":"low"}}}' > "$c/settings.json"
  run --lang en --skip-plugins && settings 'assert.deepEqual(s.modelSettings, { "claude-opus-5-5": { autoCompactWindow: 1000000, effortLevel: "high" }, "claude-sonnet-5": { effortLevel: "low" } })' || return 1
  echo '{"modelSettings":{"claude-opus-5-5":{"effortLevel":"low"}}}' > "$c/settings.json"
  run --skip-plugins && settings 'assert.deepEqual(s.modelSettings, { "claude-opus-5-5": { effortLevel: "low" } })'
}
keeps_compaction_variables() {
  new_home compaction claude git
  echo '{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"200000","CLAUDE_AUTOCOMPACT_PCT_OVERRIDE":"90"}}' > "$c/settings.json"
  run --lang en --skip-plugins && settings 'assert(!("autoCompactWindow" in s)); assert.equal(s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, "200000"); assert.equal(s.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, "90")'
}
# null, false, 0 and "" are values too. herdr-open-url makes the installer write in env.
keeps_empty_values() {
  new_home empty claude git; mkdir -p "$h/.config/herdr-app/bin"; touch "$h/.config/herdr-app/bin/herdr-open-url"
  local text
  while IFS= read -r text; do
    printf '%s' "$text" > "$c/settings.json"; cp "$c/settings.json" "$tmp/before.json"
    run --lang en --skip-plugins && settings 'const before = JSON.parse(fs.readFileSync(process.argv[1] + "/../../before.json", "utf8"));
      for (const k in before) assert.deepEqual(s[k], before[k], k)' || return 1
  done <<'CASES'
{"model":"","effortLevel":null,"modelSettings":null,"autoCompactWindow":0,"enableWorkflows":false,"switchModelsOnFlag":null,"agentPushNotifEnabled":null,"tui":"","theme":null,"env":null,"statusLine":null}
{"modelSettings":{"claude-opus-5-5":null}}
{"modelSettings":{"claude-opus-5-5":{"effortLevel":null}}}
CASES
}
keeps_default_model() {
  new_home model claude git; echo '{"env":{"ANTHROPIC_DEFAULT_MODEL":"sonnet"}}' > "$c/settings.json"
  run --lang en --skip-plugins && settings 'assert(!("model" in s) && s.theme === "auto")'
}
# Choices an older Claude Code saved in .claude.json, which a value in settings.json would hide.
keeps_older_choices() {
  new_home older claude git; echo '{"theme":"dark-daltonized","agentPushNotifEnabled":true}' > "$h/.claude.json"
  run --lang en --skip-plugins && settings 'assert(!("theme" in s) && !("agentPushNotifEnabled" in s) && s.model === "opus")' || return 1
  # A second account has its own file, and a broken one is ignored without a word.
  mkdir "$h/work"; echo '{"theme": secret-value' > "$h/work/.claude.json"
  c="$h/work"; account="$c" run --lang en --skip-plugins > "$tmp/out" 2>&1 && ! grep secret-value "$tmp/out" && settings 'assert.equal(s.theme, "auto")' || return 1
  echo '{"theme":"light"}' > "$c/.claude.json"; rm "$c/settings.json"
  account="$c" run --skip-plugins && settings 'assert(!("theme" in s) && s.agentPushNotifEnabled === false)' && [ "$(cat "$c/.claude.json")" = '{"theme":"light"}' ]
}
# What the person set stays, what this setup once added to their permissions goes, and the output says so.
keeps_choices() {
  new_home choices claude git
  cat > "$c/settings.json" <<'JSON'
{ "model": "sonnet", "effortLevel": "low", "modelSettings": { "x": { "effortLevel": "max" } }, "enableWorkflows": false,
  "autoCompactWindow": 200000, "switchModelsOnFlag": true, "agentPushNotifEnabled": true, "tui": "default", "theme": "dark",
  "env": { "PLANNOTATOR_PORT": "5000", "CLAUDE_CODE_ARTIFACT_AUTO_OPEN": "1", "CLAUDE_AUTOCOMPACT_PCT_OVERRIDE": "90" },
  "statusLine": { "type": "command", "command": "sh ~/mine.sh", "padding": 2 },
  "permissions": { "allow": ["Bash(mine *)", "Bash(rtk find *)", "Bash(node -e ' *)", "Bash(rtk find x)", "Bash(mine *)"] },
  "enabledPlugins": { "caveman@caveman": true },
  "hooks": { "SessionStart": [{ "hooks": [
    { "type": "command", "command": "node ~/tools/my-caveman-activate.js" },
    { "type": "command", "command": "node ~/work/hooks/caveman-activate.js" },
    { "type": "command", "command": "node \"$HOME/.claude/hooks/caveman-activate.js\"" }] }] } }
JSON
  cp "$c/settings.json" "$tmp/before.json"
  run --lang en --skip-plugins > "$tmp/out" || return 1
  grep -qxF "removed the permission rules an earlier version of this setup added: Bash(rtk find *), Bash(node -e ' *)" "$tmp/out" && grep -q '^note: your own status line' "$tmp/out" && settings '
    const before = JSON.parse(fs.readFileSync(process.argv[1] + "/../../before.json", "utf8"));
    for (const k of ["model", "effortLevel", "enableWorkflows", "autoCompactWindow", "switchModelsOnFlag", "agentPushNotifEnabled", "tui", "theme", "env", "statusLine", "enabledPlugins"]) assert.deepEqual(s[k], before[k], k);
    assert.deepEqual(s.permissions.allow, ["Bash(mine *)", "Bash(rtk find x)", "Bash(mine *)"]);
    assert.deepEqual(s.hooks.SessionStart[0].hooks, before.hooks.SessionStart[0].hooks.slice(0, 2))'
}
# Without the plugin, caveman's own copies are the only ones: they stay.
keeps_caveman_without_plugin() {
  new_home caveman claude git
  printf '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"node ~/.claude/hooks/caveman-activate.js"}]}]}}' > "$c/settings.json"
  run --lang en --skip-plugins && settings 'assert.equal(s.hooks.SessionStart.length, 1)'
}
own_status_line_updates() {
  new_home statusline claude git
  printf '{"statusLine":{"type":"command","command":"bash \\"/old/statusline/statusline.sh\\"","padding":2}}' > "$c/settings.json"
  run --lang en --skip-plugins && settings 'assert(s.statusLine.command.includes(dir) && s.statusLine.padding === 2)'
}
# A wrapper around ours, or a script of theirs that only has the same name, is their own.
keeps_similar_status_line() {
  new_home similar claude git; mkdir -p "$h/dotfiles/statusline"; echo mine > "$h/dotfiles/statusline/statusline.sh"
  local mine line; mine=$(cygpath -m "$h" 2>/dev/null || echo "$h")/dotfiles/statusline/statusline.sh
  for line in 'bash ~/.claude/statusline/statusline.sh | tee ~/line.log' "bash \"$mine\""; do
    LINE=$line node -e 'console.log(JSON.stringify({ statusLine: { type: "command", command: process.env.LINE } }))' > "$c/settings.json"
    run --lang en --skip-plugins && LINE=$line settings 'assert.equal(s.statusLine.command, process.env.LINE)' || return 1
  done
}
no_third_party_script() {
  new_home script claude git curl
  run --lang en --skip-plugins > "$tmp/out" && ! grep -q plannotator "$tmp/out" || return 1
  settings 's.enabledPlugins = { "plannotator@plannotator": true }; fs.writeFileSync(dir + "/settings.json", JSON.stringify(s))'
  run --skip-plugins > "$tmp/out" && [ "$(grep -c '^note: the plannotator plugin.*install' "$tmp/out")" = 1 ] && ! grep -q '^curl' "$h/calls" 2>/dev/null
}
# $1: what the last line must hold. Nothing is written, exit code 2.
refuses() {
  local rc=0 last; files > "$tmp/before"; run --lang en --skip-plugins > "$tmp/out" 2>&1 || rc=$?
  last=$(tail -n 1 "$tmp/out")
  [ $rc = 2 ] && unchanged before && [[ $last == "ACTION: "*"$1"* ]] || { echo "expected: $1 (exit $rc)"; cat "$tmp/out"; return 1; }
}
refuses_bad_settings() {
  local text where
  new_home bad claude git; echo mine > "$c/CLAUDE.md"
  while IFS='|' read -r where text; do
    printf "$text" > "$c/settings.json"; refuses "settings.json: $where" || return 1
  done <<'CASES'
it is empty|
invalid JSON at line 2, column 1|{"model": "x",\n}
invalid JSON at line 2, column 3|{\n  // mine\n  "a": 1}
invalid JSON at line 2, column 7|{"a": 1,\n "b": secret-value}
invalid JSON at line 1, column 9|{"a": [1
the whole file must be|[]
hooks must be|{"hooks": []}
hooks.Stop must be|{"hooks": {"Stop": {}}}
hooks.Stop[0].hooks must be|{"hooks": {"Stop": [{"command": "x"}]}}
permissions.allow must be|{"permissions": {"allow": "Bash(ls)"}}
env must be|{"env": "A=1"}
modelSettings.x must be|{"modelSettings": {"x": "high"}}
CASES
  printf '{"env": {"T": secret-value}}' > "$c/settings.json"; run --lang en 2>&1 | grep secret-value && return 1
  return 0
}
saves_replaced_files() {
  new_home backup claude git; mkdir "$c/commands"
  echo mine > "$c/CLAUDE.md"; echo mine > "$c/commands/tutor.md"; echo '{"model":"x"}' > "$c/settings.json"
  run --lang en --skip-plugins > "$tmp/out" || return 1
  local b; b=$(sed -n 's/^backup: .* are in //p' "$tmp/out")
  [ "$(cat "$b/CLAUDE.md" "$b/commands/tutor.md")" = "$(printf 'mine\nmine')" ] && grep -q '"x"}' "$b/settings.json" &&
    [ "$(find "$b" -type f | wc -l | tr -d ' ')" = 3 ] && same home/CLAUDE.md "$c/CLAUDE.md" || return 1
  run > "$tmp/out" && ! grep '^backup:' "$tmp/out" && [ "$(backups)" = 1 ]
}
# A disk that fills up, faked by a command that fails: `cp` during the backup, `cat` while the new files are made.
stops_without_change() {
  local broken
  for broken in cp cat; do
    new_home "full $broken" claude git "$broken"; echo 'exit 1' >> "$h/bin/$broken"
    echo mine > "$c/CLAUDE.md"; echo '{"model":"x"}' > "$c/settings.json"
    run --lang en --skip-plugins > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q '^error: .*your files are unchanged' "$tmp/out" || return 1
    [ "$(cat "$c/CLAUDE.md" "$c/settings.json")" = "$(printf 'mine\n{"model":"x"}')" ] && [ ! -e "$c/RTK.md" ] && [ -z "$(find "$h" -name '*claude-setup-tmp')" ] || return 1
  done
  grep -q '^backup: ' "$tmp/out" && rm "$h/bin/cat" && run && same home/CLAUDE.md "$c/CLAUDE.md"
}
keeps_other_showcase() {
  new_home showcase claude git; mkdir -p "$c/skills/herdr-showcase"; echo mine > "$c/skills/herdr-showcase/notes.md"
  run --lang en --skip-plugins && [ "$(cat "$c/skills/herdr-showcase/notes.md")" = mine ]
}
finds_claude() {
  new_home path claude git; mkdir -p "$h/.local/bin"; mv "$h/bin/claude" "$h/.local/bin/claude"
  run --lang en && grep -q '^claude plugin install caveman@caveman' "$h/calls" || return 1
  rm "$h/.local/bin/claude"; run > "$tmp/out"; [ $? = 2 ] || return 1
  local last; last=$(tail -n 1 "$tmp/out")
  [[ $last == "ACTION: install Claude Code"* && $last != *"log in"* ]] && run --doctor > "$tmp/out" && grep -q '"claude": false' "$tmp/out"
}
# WSL, faked: `uname` says Linux and `readlink` gives the Windows path of any `claude` but the one in ~/.local/bin.
refuses_windows_claude() {
  new_home wsl claude git
  printf '#!/bin/sh\n[ "$1" = -r ] && echo "$KERNEL" || echo Linux\n' > "$h/bin/uname"; chmod +x "$h/bin/uname"
  printf '#!/bin/sh\ncase "$2" in */.local/bin/claude|*/node) echo "$2" ;; *) echo "$WINDOWS_CLAUDE" ;; esac\n' > "$h/bin/readlink"; chmod +x "$h/bin/readlink"
  export WINDOWS_CLAUDE KERNEL=5.15.0-microsoft-standard-WSL2
  for WINDOWS_CLAUDE in /mnt/c/npm/claude /c/npm/claude /opt/claude.exe; do
    refuses "install Claude Code inside WSL" && [ ! -e "$h/calls" ] && run --doctor > "$tmp/out" && grep -q '"claude": false' "$tmp/out" || return 1
  done
  # A Linux disk mounted under /mnt is not a Windows drive, whatever its name when this is not WSL.
  WINDOWS_CLAUDE=/mnt/data/npm/claude; run --lang en --skip-plugins || return 1
  WINDOWS_CLAUDE=/mnt/d/npm/claude; KERNEL=6.8.0-generic WSL_DISTRO_NAME="" run --lang en --skip-plugins || return 1
  WINDOWS_CLAUDE=/mnt/c/npm/claude; mkdir -p "$h/.local/bin"
  printf '#!/bin/sh\necho "linux $*" >> "$HOME/calls"\n' > "$h/.local/bin/claude"; chmod +x "$h/.local/bin/claude"
  run && grep -q '^linux plugin install' "$h/calls" && ! grep '^claude ' "$h/calls"
}
# Links and file rights: Git Bash copies instead of linking and has no rights to keep.
rights() { node -p '(require("fs").statSync(process.argv[1]).mode & 0o777).toString(8)' "$1"; }
links_and_rights() {
  local d
  new_home links claude git; d="$h/dotfiles"; mkdir -p "$d/skills/tech-debt-audit"
  echo '{"env":{"T":"x"}}' > "$d/settings.json"; echo mine > "$d/CLAUDE.md"; echo mine > "$d/skills/tech-debt-audit/SKILL.md"
  chmod 600 "$d/settings.json" "$d/CLAUDE.md"
  ln -s "$d/settings.json" "$c/settings.json"; ln -s ../dotfiles/CLAUDE.md "$c/CLAUDE.md"; ln -s "$d/skills" "$c/skills"
  run --lang en --skip-plugins || return 1
  [ -L "$c/settings.json" ] && [ -L "$c/CLAUDE.md" ] && [ -L "$c/skills" ] && grep -q statusLine "$d/settings.json" && same home/CLAUDE.md "$d/CLAUDE.md" &&
    same home/skills/tech-debt-audit/SKILL.md "$d/skills/tech-debt-audit/SKILL.md" && [ "$(rights "$d/settings.json") $(rights "$d/CLAUDE.md")" = "600 600" ] &&
    [ "$(grep -rl mine "$c/claude-setup" | wc -l | tr -d ' ')" = 2 ] || return 1
  new_home new claude git; run --lang en --skip-plugins && [ "$(rights "$c/settings.json")" = 600 ] || return 1
  new_home dangling claude git; echo mine > "$c/CLAUDE.md"; ln -s "$h/gone" "$c/skills"; refuses "$c/skills must be a folder" || return 1
  new_home danglingfile claude git; ln -s "$h/gone" "$c/RTK.md"; refuses "$c/RTK.md is a link to a missing file" || return 1
  new_home danglingdir claude git; rmdir "$c"; ln -s "$h/gone" "$c"; refuses "$c must be a folder" || return 1
  new_home danglingset claude git; ln -s "$h/gone" "$c/settings.json"; refuses "settings.json: it cannot be read" || return 1
  [ "$(id -u)" = 0 ] || { new_home readonly claude git; echo mine > "$c/CLAUDE.md"; chmod 400 "$c/CLAUDE.md"; refuses "$c/CLAUDE.md must be a file" || return 1
    new_home readonlyset claude git; echo '{}' > "$c/settings.json"; chmod 400 "$c/settings.json"; refuses "settings.json: it is read-only"; }
}
quota_rule() { local s; s=$(sed -n '/^## Quota/,/^## Review/p' home/CLAUDE.md); grep -q 'Only when the snapshot holds `rate_limits`' <<<"$s" && ! grep -qE '400k|AUTO_?COMPACT' <<<"$s"; }
documented_address() { grep -q 'git clone https://github.com/volchan/claude-setup.git' README.md && grep -q 'git clone https://github.com/volchan/claude-setup.git' INSTALL.md && ! grep -n '<url>' README.md INSTALL.md; }

check "shell syntax" shell_syntax
check "node syntax" node_syntax
check "settings.json" settings_json
check "status line tests" node home/statusline/lib.test.mjs
check "status line render" render
check "agent team" node home/skills/create-orchestrator/scripts/check-team.mjs .
check "no personal data" personal_data
check "scratch install, twice" scratch_install
check "shipped settings" shipped_settings
check "install adds the settings of this setup" adds_defaults
check "install fills modelSettings per model" fills_model_settings
check "install keeps the compaction variables" keeps_compaction_variables
check "install keeps empty values" keeps_empty_values
check "install keeps ANTHROPIC_DEFAULT_MODEL" keeps_default_model
check "install keeps choices saved by an older Claude Code" keeps_older_choices
check "install keeps the person's settings" keeps_choices
check "install keeps caveman without its plugin" keeps_caveman_without_plugin
check "install updates its own status line" own_status_line_updates
check "install keeps a similar status line" keeps_similar_status_line
check "install stopped midway changes nothing" stops_without_change
check "install runs no third-party script" no_third_party_script
check "install refuses a bad settings.json" refuses_bad_settings
check "install saves what it replaces" saves_replaced_files
check "install keeps a skill it does not ship here" keeps_other_showcase
check "install finds claude" finds_claude
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) echo "skip  install with links and file rights, install in WSL (Windows)" ;; *) check "install in WSL refuses the Windows claude" refuses_windows_claude; check "install with links and file rights" links_and_rights ;; esac
check "quota rule" quota_rule
check "documented address" documented_address
if command -v shellcheck >/dev/null; then check "shellcheck" shellcheck -S warning install.sh .claude/check.sh home/statusline/statusline.sh home/hooks/*.sh; else echo "skip  shellcheck (not installed)"; fi
[ $fail = 0 ] && echo "all checks passed"
exit $fail
