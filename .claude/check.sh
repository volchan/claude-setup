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
# $1: code that runs first in the installer's node, to fake a fault.
run_with_fault() {
  printf '%s\n' "$1" > "$tmp/fault.cjs"; shift
  NODE_OPTIONS="--require \"$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")/fault.cjs\"" run "$@"
}
# A disk that fills up during the backup, then while the new files are made.
stops_without_change() {
  local broken
  for broken in copyFileSync writeFileSync; do
    new_home "full $broken" claude git
    echo mine > "$c/CLAUDE.md"; echo '{"model":"x"}' > "$c/settings.json"
    run_with_fault "require('fs').$broken = () => { throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' }); }" --lang en --skip-plugins > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q '^error: .*your files are unchanged' "$tmp/out" || return 1
    [ "$(cat "$c/CLAUDE.md" "$c/settings.json")" = "$(printf 'mine\n{"model":"x"}')" ] && [ ! -e "$c/RTK.md" ] && [ -z "$(find "$h" -name '*claude-setup-tmp')" ] || return 1
  done
  grep -q '^backup: ' "$tmp/out" && run && same home/CLAUDE.md "$c/CLAUDE.md"
}
# Ctrl-C while the new files are made.
stops_on_ctrl_c() {
  new_home interrupt claude git; echo mine > "$c/CLAUDE.md"; echo '{"model":"x"}' > "$c/settings.json"
  run_with_fault "const fs = require('fs'), write = fs.writeFileSync; fs.writeFileSync = (...a) => { write(...a); process.kill(process.pid, 'SIGINT'); }" --lang en --skip-plugins > "$tmp/out" 2>&1
  [ $? = 130 ] && grep -q '^error: .*your files are unchanged' "$tmp/out" && [ "$(cat "$c/CLAUDE.md" "$c/settings.json")" = "$(printf 'mine\n{"model":"x"}')" ] &&
    [ ! -e "$c/RTK.md" ] && [ -z "$(find "$h" -name '*claude-setup-tmp')" ] || return 1
  # Ctrl-C also stops the search for git: git is not what is missing.
  run_with_fault "require('child_process').spawnSync = (sh, args) => { if (args[1].includes('git')) process.kill(process.pid, 'SIGINT'); return {}; }" --lang en > "$tmp/out" 2>&1; [ $? = 130 ] && ! grep ACTION "$tmp/out"
}
# The hook for a session started in the folder $1, with the prompt $2.
gate() { CWD=$1 PROMPT=$2 node -e 'console.log(JSON.stringify({ cwd: process.env.CWD, tool_input: { prompt: process.env.PROMPT } }))' | sh home/hooks/herdr-design-gate.sh 2>/dev/null; }
design_gate() {
  gate /srv/game 'Fix the button in src/mods/player.ts' && gate /srv/.config/herdr-app 'Fix a typo in mods/revive' &&
    gate /srv/game 'Read ~/.config/herdr-app/DESIGN.md, then fix the button' || return 1
  gate /srv/game 'Fix the button of the herdr modal'; [ $? = 2 ] || return 1
  gate /srv/.config/herdr-app 'Fix the button in mods/revive'; [ $? = 2 ] || return 1
  gate /srv/herdr-setup 'Fix the button in mods/revive'; [ $? = 2 ]
}
# The hook in every spelling an older install or a person gave it, next to one that only looks like it.
gate_only_with_herdr() {
  new_home gate claude git
  local dir; dir=$(cygpath -m "$c" 2>/dev/null || echo "$c")
  run --lang en --skip-plugins && [ ! -e "$c/hooks/herdr-design-gate.sh" ] && settings 'assert(!JSON.stringify(s).includes("design-gate") && !("hooks" in s))' || return 1
  D=$dir node -e 'const D = process.env.D, hook = command => ({ type: "command", command });
    console.log(JSON.stringify({ hooks: { PreToolUse: [
      { matcher: "Agent", hooks: [hook(`sh ${D}/hooks/herdr-design-gate.sh`)] }, { matcher: "Agent", hooks: [hook(`sh "${D}/hooks/herdr-design-gate.sh"`), hook("mine")] },
      { matcher: "Agent", hooks: [hook("sh ~/.claude/hooks/herdr-design-gate.sh")] }, { matcher: "Agent", hooks: [hook("sh \"$HOME/.claude/hooks/herdr-design-gate.sh\"")] },
      { matcher: "Agent", hooks: [hook("sh ~/mine/herdr-design-gate.sh")] }] } }))' > "$tmp/gates.json"
  cp "$tmp/gates.json" "$c/settings.json"
  run --skip-plugins && settings 'assert.deepEqual(s.hooks.PreToolUse.flatMap(m => m.hooks.map(h => h.command)), ["mine", "sh ~/mine/herdr-design-gate.sh"])' || return 1
  mkdir -p "$h/.config/herdr-app"; cp "$tmp/gates.json" "$c/settings.json"
  run --skip-plugins && [ -x "$c/hooks/herdr-design-gate.sh" ] && settings 'assert.deepEqual(s.hooks.PreToolUse.flatMap(m => m.hooks.map(h => h.command)), [`sh "${dir}/hooks/herdr-design-gate.sh"`, "mine", "sh ~/mine/herdr-design-gate.sh"])' || return 1
  rm "$c/settings.json"; run --skip-plugins && settings 'assert.deepEqual(s.hooks.PreToolUse, [{ matcher: "Agent", hooks: [{ type: "command", command: `sh "${dir}/hooks/herdr-design-gate.sh"` }] }])'
}
# $1: shell code for the stub, which sees the arguments as $* and how often it got the same ones as $n.
failing_claude() {
  printf '#!/bin/sh\necho "claude $*" >> "$HOME/calls"\nn=$(grep -cxF "claude $*" "$HOME/calls")\n%s\n' "$1" > "$h/bin/claude"
}
calls() { grep -cF "claude plugin $1" "$h/calls"; }
retries_plugins() {
  new_home retry claude git
  # The marketplace and the plugin fail the first time only.
  failing_claude 'case "$*" in *" i-have-adhd"|*ayghri*|*ponytail@ponytail*) [ "$n" = 2 ] || { echo "x fatal: hiccup"; exit 1; } ;; esac'
  run --lang en > "$tmp/out" && ! grep '^not installed' "$tmp/out" && [ "$(calls 'marketplace add ayghri') $(calls 'install ponytail') $(calls 'install caveman')" = "2 2 1" ] || return 1
  # These fail each time.
  rm "$h/calls"
  failing_claude 'case "$*" in *" i-have-adhd"|*ayghri*|*i-have-adhd@*) echo "Adding marketplace…✘ Failed to add: no route to https://me:s@cret@github.com/x?token=s3cret via me:s@cret@proxy:80, Authorization: Basic s3cret, ghp_s3cret"; echo more; exit 1 ;; *ponytail@ponytail*) echo Installing >&2; echo "fatal: broken" >&2; exit 1 ;; esac'
  run > "$tmp/out"; [ $? = 1 ] && [ "$(calls 'marketplace add ayghri') $(calls 'install ponytail') $(calls 'install i-have-adhd')" = "2 2 1" ] && same home/CLAUDE.md "$c/CLAUDE.md" || return 1
  [ "$(sed -n '/^not installed:/,$p' "$tmp/out")" = "not installed:
  i-have-adhd: Failed to add: no route to https://github.com/x?token=*** via proxy:80, *** ***
    and its plugins: i-have-adhd@i-have-adhd
  ponytail@ponytail: fatal: broken
Everything else is installed. Run ./install.sh again to try these once more.
done: restart running Claude Code sessions" ]
}
# Without network, nothing is tried again.
stops_plugins_offline() {
  new_home offline claude git; failing_claude 'echo "fatal: could not resolve host"; exit 1'
  run --lang en > "$tmp/out"; [ $? = 1 ] && [ "$(calls 'marketplace add') $(calls install)" = "3 0" ] && grep -q '^not installed: .*network' "$tmp/out" && grep -q '^Everything else is installed' "$tmp/out" && same home/CLAUDE.md "$c/CLAUDE.md" || return 1
  # The network goes after two marketplaces, and each try then takes minutes.
  new_home halfway claude git; failing_claude '[ "$(grep -c "marketplace add" "$HOME/calls")" -le 2 ] || exit 1'
  run_with_fault 'let now = 0; Date.now = () => now += 61000;' --lang en > "$tmp/out"; [ $? = 1 ] && [ "$(calls 'marketplace add') $(calls install)" = "4 0" ] && grep -q '^not installed: .*network' "$tmp/out"
}
# The plugin is enabled by this very install: the old copies of its hooks go at once.
removes_caveman_copies() {
  new_home copies claude git
  printf '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"node ~/.claude/hooks/caveman-activate.js"}]}]}}' > "$c/settings.json"
  cat > "$h/enable.js" <<'JS'
const fs = require("fs"), file = process.env.HOME + "/.claude/settings.json", s = JSON.parse(fs.readFileSync(file, "utf8"));
s.enabledPlugins = { ...s.enabledPlugins, "caveman@caveman": true }; fs.writeFileSync(file, JSON.stringify(s));
JS
  failing_claude 'case "$*" in *caveman@caveman*) node "$HOME/enable.js" ;; esac'
  run --lang en && settings 'assert(s.enabledPlugins["caveman@caveman"] && !("SessionStart" in s.hooks))' && [ "$(backups)" = 1 ]
}
lang_errors() {
  new_home lang claude git; local args
  for args in --lang --lang=; do run "$args" > "$tmp/out" 2>&1; [ $? = 1 ] && [ "$(cat "$tmp/out")" = "--lang needs a value: en or fr" ] || return 1; done
  mkdir -p "$c/statusline/lang"; run > "$tmp/out"; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: "*"/statusline/lang must be a file"* ]] || return 1
  rmdir "$c/statusline/lang"
  [ "$(id -u)" = 0 ] || no_rights || { echo fr > "$c/statusline/lang"; chmod 000 "$c/statusline/lang"; run > "$tmp/out"; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: "*"/statusline/lang must be a file"* ]]; }
}
missing_drive() { new_home drive claude git; account=Q:/none run --lang en > "$tmp/out"; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: Q:/ must be a folder"* ]]; }
no_rights() { case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) return 0 ;; *) return 1 ;; esac; }
# Nothing but these tools on PATH, so that the package manager is the stub $1. All Windows programs, as WSL sees them,
# when there must be no node: this machine has one in a place the installer knows.
node_action() {
  local t last want=$1 rc=0; shift
  for t in bash sh dirname sed cat; do ln -sf "$(command -v "$t")" "$h/bin/$t"; done
  printf '#!/bin/sh\n[ "$1" = -r ] && echo "$KERNEL" || echo Linux\n' > "$h/bin/uname"
  printf '#!/bin/sh\n[ "$1" = -f ] && echo "/mnt/c$2"\n' > "$h/bin/readlink"; printf '#!/bin/sh\necho 1000\n' > "$h/bin/id"
  chmod +x "$h/bin/uname" "$h/bin/readlink" "$h/bin/id"
  files > "$tmp/before"; run_with_path "$h/bin" --lang en > "$tmp/out" 2>&1 || rc=$?
  last=$(tail -n 1 "$tmp/out")
  [ $rc = 2 ] && unchanged before && [ "$last" = "ACTION: $want, then run ./install.sh again" ] || { echo "expected: $want (exit $rc)"; cat "$tmp/out"; return 1; }
}
asks_for_node() {
  local manager command candidate
  export KERNEL=5.15.0-microsoft-standard-WSL2
  while IFS='|' read -r manager candidate command; do
    # The release of this machine decides for dnf and apk: only a system without the file, macOS, has none.
    [ ! -e /etc/os-release ] || case "$manager" in dnf|apk) continue ;; esac
    new_home "node $manager ${candidate//[!0-9]/}" claude git sudo "$manager"
    [ -z "$candidate" ] || { printf '#!/bin/sh\necho "nodejs:"\necho "  Candidate: %s"\n' "$candidate" > "$h/bin/apt-cache"; chmod +x "$h/bin/apt-cache"; }
    node_action "install Node.js 18+ inside WSL ($command)" || return 1
  done <<'CASES'
apt-get|18.19.0+dfsg-6~deb12u2|sudo apt update && sudo apt install nodejs
apt-get|1:22.1.0-1|sudo apt update && sudo apt install nodejs
apt-get|12.22.9~dfsg-1ubuntu3|https://nodejs.org
dnf||sudo dnf install nodejs
apk||sudo apk add nodejs
pacman||sudo pacman -Syu nodejs
zypper||sudo zypper install nodejs
other||https://nodejs.org
CASES
  # An old one, in a place no package manager owns.
  KERNEL=6.8.0-generic
  new_home oldnode claude git sudo pacman; printf '#!/bin/sh\necho 16.20.2\n' > "$h/bin/node"
  WSL_DISTRO_NAME="" node_action "update Node.js to 18+, $h/bin/node is 16.20.2 (with the tool that installed it, or from https://nodejs.org)"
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
check "design gate" design_gate
check "install adds the design gate only with herdr" gate_only_with_herdr
check "install tries a failed plugin again and lists it" retries_plugins
check "install without network does not insist" stops_plugins_offline
check "install removes caveman's old hooks at once" removes_caveman_copies
check "install explains a missing or unreadable language" lang_errors
check "install runs no third-party script" no_third_party_script
check "install refuses a bad settings.json" refuses_bad_settings
check "install saves what it replaces" saves_replaced_files
check "install keeps a skill it does not ship here" keeps_other_showcase
check "install finds claude" finds_claude
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) echo "skip  install with links and file rights, install in WSL, Ctrl-C, no Node.js (Windows)"; check "install explains a missing drive" missing_drive ;; *) check "install stopped by Ctrl-C changes nothing" stops_on_ctrl_c; check "install without a recent Node.js gives the command" asks_for_node; check "install in WSL refuses the Windows claude" refuses_windows_claude; check "install with links and file rights" links_and_rights ;; esac
check "quota rule" quota_rule
check "documented address" documented_address
if command -v shellcheck >/dev/null; then check "shellcheck" shellcheck -S warning install.sh .claude/check.sh home/statusline/statusline.sh home/hooks/*.sh; else echo "skip  shellcheck (not installed)"; fi
[ $fail = 0 ] && echo "all checks passed"
exit $fail
