#!/usr/bin/env bash
# Every check of this repo, on the working copy it sits in. Writes only to a temp folder: the real HOME is never used.
# Usage: [CHECK_JOBS=4] .claude/check.sh, where CHECK_JOBS is how many checks run at the same time
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
unset CLAUDE_CONFIG_DIR # Run from a Claude session, it names the live config: the stubs below would write in it.
export VOLCHAN_CODE_NO_VERSION_CHECK=1 # No check asks GitHub.
unset ZDOTDIR; export SHELL=/bin/sh # The startup file of the person: ZDOTDIR leads out of a scratch HOME. The installer writes in none for sh.
all=$(mktemp -d) || exit 1; trap 'stop; rm -rf "$all"' EXIT; trap 'exit 129' HUP; trap 'exit 130' INT; trap 'exit 143' TERM
n=0 slots=${CHECK_JOBS:-$(getconf _NPROCESSORS_ONLN 2>/dev/null)}; slots=${slots:-${NUMBER_OF_PROCESSORS:-4}}
# Each check has its own temp folder and process group. The lines come in the order they end.
check() {
  while [ "$(jobs -rp | wc -l)" -ge "$slots" ]; do sleep 0.1; done
  n=$((n + 1)); names[n]=$1; set -m; one_check "$all/$n" "$@" </dev/null & set +m
}
# Ctrl-C only reaches this shell.
stop() { local p; for p in $(jobs -rp); do kill -9 -- "-$p"; done; wait; } 2>/dev/null
one_check() {
  local tmp=$1 name=$2 out; shift 2; mkdir "$tmp"; export TMPDIR="$tmp"
  if out=$("$@" 2>&1); then echo "ok    $name"; touch "$tmp.passed"; else printf 'FAIL  %s\n%s\n' "$name" "$(tail -n 15 <<<"$out")"; fi
  rm -rf "$tmp"
}

shell_syntax() { local f rc=0; for f in install.sh .claude/*.sh home/statusline/statusline.sh; do bash -n "$f" || rc=1; done
  for f in get.sh setup/terminal.sh home/skills/*/scripts/*.sh; do sh -n "$f" || rc=1; done; return $rc; }
node_syntax() { find setup home site \( -name '*.mjs' -o -name '*.js' \) -print0 | xargs -0 -n1 node --check; }
# PowerShell 5.1 reads other signs wrong.
powershell_ascii() { ! LC_ALL=C grep -n '[^ -~]' install.ps1 get.ps1 setup/terminal.ps1; }
# No browser: pages.yml has one. Twice: the page has no time and no path of the machine.
web_page() { node site/build.mjs "$tmp/one" && node site/build.mjs "$tmp/two" && same "$tmp/one/index.html" "$tmp/two/index.html"; }
settings_json() { node -e 'JSON.parse(require("fs").readFileSync("setup/settings.json", "utf8"))'; }
# Tracked and new files. Fixtures use ~ or $HOME, never a real-looking home path. .claude/private-terms of the main worktree, not in git,
# holds the maintainer's own words to keep out, one regular expression per line.
personal_data() {
  local terms; terms=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/.claude/private-terms
  ! git grep --untracked -nIE '/Users/[a-z]|/home/[a-z]|sk-ant-[A-Za-z0-9]|gh[pousr]_[A-Za-z0-9]{20}|github_pat_[A-Za-z0-9]|glpat-[A-Za-z0-9]|xox[a-z]-[0-9]|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|@(gmail|hotmail|outlook|yahoo|icloud|proton(mail)?)\.' || return 1
  [ ! -f "$terms" ] || ! git grep --untracked -nIiE -f "$terms"
}
# No pipe into grep -q: under pipefail its early exit can fail the writer.
render() { local out; out=$(echo '{"model":{"display_name":"Opus"},"context_window":{"used_percentage":40}}' |
  env -u HC_TERMINAL_ID CLAUDE_CONFIG_DIR="$tmp/render" HOME="$tmp" COLUMNS=100 bash home/statusline/statusline.sh) && grep -q Opus <<<"$out"; }
# How a stub answers --version: with the file "version" of the HOME, or nothing. It is not in "calls".
says_version='[ "$*" != --version ] || { echo asked >> "$HOME/calls.version"; [ ! -e "$HOME/version" ] || cat "$HOME/version"; exit 0; }'
# A scratch HOME with a space, or $odd in its name, a stub for each command given, and `c`, its Claude dir. No network, no real plugin.
new_home() {
  h="$tmp/$1 ${odd-home}" c="$tmp/$1 ${odd-home}/.claude"; shift
  mkdir -p "$h/bin" "$c"
  local s; for s in "$@"; do printf '#!/bin/sh\n%s\necho "%s $*" >> "$HOME/calls"\n' "$says_version" "$s" > "$h/bin/$s"; chmod +x "$h/bin/$s"; done
  printf '#!/bin/sh\nexec "%s" "$@"\n' "$(command -v node)" > "$h/bin/node"; chmod +x "$h/bin/node"
  [ -e "$h/bin/curl" ] || plannotator_script
}
# What curl downloads in this home: an installer of plannotator that notes its arguments, runs $1, then puts a program there. On Windows
# that program is node, which has --version too, and it runs nothing.
program_text='#!/bin/sh\necho "$*" >> "$HOME/calls.program"\necho plannotator 1.0.0\n'
sha_of() { node -p 'require("crypto").createHash("sha256").update(process.argv[1] ? process.argv[1].replaceAll("\\n", "\n") : require("fs").readFileSync(process.execPath)).digest("hex")' "$1"; }
plannotator_script() {
  if [ -n "$win_home" ]; then
    printf '%s\n' 'Set-Content "$env:USERPROFILE/calls.plannotator" "$args"' 'New-Item -ItemType Directory -Force "$env:LOCALAPPDATA/plannotator" | Out-Null' "Copy-Item '$(node -p process.execPath)' \"\$env:LOCALAPPDATA/plannotator/plannotator.exe\"" > "$h/plannotator"
  else
    printf '%s\n' 'echo "$*" >> "$HOME/calls.plannotator"; echo "$PLANNOTATOR_EXPECTED_SHA256 from=$PLANNOTATOR_RELEASE_DOWNLOAD_URL" >> "$HOME/calls.env"' "${1:-:}" 'mkdir -p "$HOME/.local/bin"; printf %b '"'$program_text'"' > "$HOME/.local/bin/plannotator"; chmod +x "$HOME/.local/bin/plannotator"' > "$h/plannotator"
  fi
  printf '%s\n' '#!/bin/sh' 'echo "curl $*" >> "$HOME/calls.curl"' 'while [ $# -gt 0 ]; do [ "$1" != -o ] || to=$2; shift; done' 'cp "$HOME/plannotator" "$to"' > "$h/bin/curl"; chmod +x "$h/bin/curl"
}
# Node on Windows takes its home from USERPROFILE, not HOME.
win_home=$(command -v cygpath || true)
# The program of that stub counts as reviewed, or the one whose sha256 is in $reviewed.
if [ -n "$win_home" ]; then reviewed=$(sha_of ""); else reviewed=$(sha_of "$program_text"); fi
printf '%s\n' 'const fs = require("fs"), read = fs.readFileSync, { REVIEWED } = process.env;' 'fs.readFileSync = (f, ...how) => { const data = read(f, ...how); return REVIEWED && /setup[\\/]settings\.json$/.test(String(f)) ? data.replace(/("linux-x64": ")\w+/, "$1" + REVIEWED) : data; };' > "$all/reviewed.cjs"
home_as_node() { cygpath -m "$h" 2>/dev/null || echo "$h"; }
run_with_path() { local p=$1; shift; env -u CLAUDE_CONFIG_DIR -u HC_SESSION -u HC_TERMINAL_ID -u CLAUDECODE -u ANTHROPIC_DEFAULT_MODEL ${account:+CLAUDE_CONFIG_DIR="$account"} HOME="$h" USERPROFILE="$(home_as_node)" LOCALAPPDATA="$(home_as_node)/AppData/Local" PATH="$p" bash install.sh "$@" </dev/null; }
# An earlier version $1 in the folder $2. No pipe: tar can end before git, which then fails with SIGPIPE.
unpack() { git -c core.autocrlf=false archive -o "$tmp/$1.tar" "$1" install.sh setup home && tar -x -C "$2" -f - < "$tmp/$1.tar"; }
# Only the stubs and the system tools: what this machine has installed does not count.
run() { run_with_path "$h/bin:/usr/bin:/bin" "$@"; }
# The hook that closes stdin is not for Windows.
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) stdin='' ;; *) stdin=', hooks.close-stdin' ;; esac
# The hooks of the new version message, of the notifications and of the secrets, which come after it.
newer=', hooks.new-version, hooks.notify, hooks.secret-guard.bash'; [ -n "$stdin" ] || newer+=', hooks.secret-guard.powershell'
# Checks on settings.json, as `s`, and the Claude dir, as `dir`. others(event): its hooks without those of this setup that have
# their own checks. line(hook): what it runs. gate, quota(when), bar: that of ours for herdr, for the quotas, and the status line. denied: the deny rules that this
# system gets.
settings() { node -e 'const assert = require("assert"), fs = require("fs"), dir = process.argv[1], s = JSON.parse(fs.readFileSync(dir + "/settings.json", "utf8")),
  others = ev => (s.hooks?.[ev] ?? []).filter(m => !m.hooks.some(h => /\/hooks\/(quota-check|close-stdin|volchan-new-version-notice|volchan-notify|volchan-secret-guard)\.mjs/.test(line(h)))),
  win = process.platform === "win32", shipped = () => JSON.parse(fs.readFileSync("setup/settings.json", "utf8")), denied = () => [...shipped().settings.permissions.deny, ...(win ? shipped().windows.deny : [])], line = h => [h.command, ...(h.args ?? [])].join(" "), withNode = script => win ? `node ${dir}/${script}` : `PATH="\${PATH:+$PATH:}$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin" node "${dir}/${script}"`,
  gate = withNode("hooks/herdr-design-gate.mjs"), quota = when => `${withNode("hooks/quota-check.mjs")} ${when}${win ? "" : " || exit 0"}`, bar = win ? `node "${dir}/statusline/e-cadre.mjs"` : `bash "${dir}/statusline/statusline.sh"`; eval(process.argv[2])' "$(cygpath -m "$c" 2>/dev/null || echo "$c")" "$1"; }
# diff and cmp are missing on some minimal systems.
same() { [ "$(cksum < "$1")" = "$(cksum < "$2")" ] || { echo "$1 and $2 differ"; return 1; }; }
unchanged() { files > "$tmp/after"; same "$tmp/$1" "$tmp/after"; }
files() { (cd "$h" && find . ! -path './calls*' | sort && find . -type f ! -path './calls*' -exec cksum {} + | sort); }
backups() { find "$c/volchan-code/backups" -mindepth 1 -maxdepth 1 2>/dev/null | wc -l | tr -d ' '; }

scratch_install() {
  new_home twice claude plannotator
  printf '{"permissions":{"deny":["Read(.env)"]}}' > "$c/settings.json"
  run_with_path "$h/bin:$PATH" --lang en && files > "$tmp/first" && run_with_path "$h/bin:$PATH" && unchanged first &&
    grep -q 'Read(.env)' "$c/settings.json"
}
shipped_settings() { node -e '
  const assert = require("assert"), s = JSON.parse(require("fs").readFileSync("setup/settings.json", "utf8"));
  assert.deepEqual(s.settings, { model: "opus", effortLevel: "medium",
    autoCompactWindow: 400000, switchModelsOnFlag: false, tui: "fullscreen", theme: "auto",
    permissions: {
      ask: ["git push* --force*", "git push* -f*", "git push* -uf*", "git push* +*", "git -* push* --force*", "git -* push* -f*", "git reset* --hard*", "git -* reset* --hard*", "git clean *", "git -* clean -*", "sudo *"].map(r => `Bash(${r})`),
      deny: ["~/.ssh/**", "~/.aws/**", "~/.gnupg/**", "~/.netrc", "~/.npmrc", "~/.kube/**", "~/.docker/config.json", "~/.config/gh/**", "~/.config/gcloud/**", "~/.azure/**", ".env.production"].map(r => `Read(${r})`) } });
  assert.deepEqual(s.windows, { deny: ["~/_netrc", "~/AppData/Roaming/GitHub CLI/**", "~/AppData/Roaming/gcloud/**"].map(r => `Read(${r})`) });
  assert(!/understand-anything|pluginOptions|skipWorkflowUsageWarning/i.test(JSON.stringify(s)));
  assert.deepEqual(s.plugins.filter(p => !s.marketplaces[p.split("@")[1]]), [], "plugins without their marketplace")'; }
# A new install gets every setting of this setup and says which, once.
adds_defaults() {
  new_home defaults claude git
  run --lang en --skip-plugins > "$tmp/out" && settings '
    const ours = JSON.parse(fs.readFileSync("setup/settings.json", "utf8")).settings;
    const { hooks, statusLine, ...got } = s; ours.permissions.deny = denied(); assert.deepEqual(got, ours)' || return 1
  [ "$(grep -c '^note: settings of this setup added' "$tmp/out")" = 1 ] && grep -qF 'model=opus, effortLevel=medium, autoCompactWindow=400000, switchModelsOnFlag=false, tui=fullscreen, theme=auto, statusLine, hooks.quota-check.prompt, hooks.quota-check.agent'"$stdin$newer"'. To refuse one, change it or delete it in' "$tmp/out" || return 1
  run --skip-plugins > "$tmp/out" && ! grep -i setting "$tmp/out"
}
# This setup no longer sets an effort per model. What an earlier version wrote stays until an uninstall, and a value of theirs stays.
drops_model_effort() {
  local after
  for after in high low; do
    new_home "effort $after" claude git; echo '{"modelSettings":{"claude-opus-5-5":{"autoCompactWindow":1000000}}}' > "$c/settings.json"
    past e09d9a4 --lang en --skip-plugins && AFTER=$after edit_settings 'const m = s.modelSettings["claude-opus-5-5"]; assert.equal(m.effortLevel, "high"); m.effortLevel = process.env.AFTER' || return 1
    run --skip-plugins && AFTER=$after settings 'assert.equal(s.modelSettings["claude-opus-5-5"].effortLevel, process.env.AFTER)' || return 1
    run --uninstall && AFTER=$after settings 'assert.deepEqual(s.modelSettings, { "claude-opus-5-5": { autoCompactWindow: 1000000, ...(process.env.AFTER === "low" ? { effortLevel: "low" } : {}) } })' || return 1
  done
  # Changed once, then set back by hand: theirs.
  new_home "effort back" claude git; past e09d9a4 --lang en --skip-plugins && edit_settings 's.modelSettings["claude-opus-5-5"].effortLevel = "low"' && run --skip-plugins && edit_settings 's.modelSettings["claude-opus-5-5"].effortLevel = "high"' &&
    run --skip-plugins && run --uninstall && settings 'assert.deepEqual(s, { modelSettings: { "claude-opus-5-5": { effortLevel: "high" } } })' || return 1
  # Nothing of theirs: the groups this setup made go too.
  new_home effort claude git; past e09d9a4 --lang en --skip-plugins && run --skip-plugins && run --uninstall && [ ! -e "$c/settings.json" ]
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
# The theme an older Claude Code saved in .claude.json, which a value in settings.json would hide.
keeps_older_choices() {
  new_home older claude git; echo '{"theme":"dark-daltonized"}' > "$h/.claude.json"
  run --lang en --skip-plugins && settings 'assert(!("theme" in s) && s.model === "opus")' || return 1
  # A second account has its own file, and a broken one is ignored without a word.
  mkdir "$h/work"; echo '{"theme": secret-value' > "$h/work/.claude.json"
  c="$h/work"; account="$c" run --here --lang en --skip-plugins > "$tmp/out" 2>&1 && ! grep secret-value "$tmp/out" && settings 'assert.equal(s.theme, "auto")' || return 1
  echo '{"theme":"light"}' > "$c/.claude.json"; rm "$c/settings.json"
  account="$c" run --skip-plugins && settings 'assert(!("theme" in s))' && [ "$(cat "$c/.claude.json")" = '{"theme":"light"}' ]
}
# What the person set stays, also a permission rule that an older version of this setup added elsewhere.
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
  ! grep '^removed the permission' "$tmp/out" && grep -q '^kept: your own model, .*theme, .*statusLine\. .*run ./install.sh --take model,.*,statusLine$' "$tmp/out" && settings '
    const before = JSON.parse(fs.readFileSync(process.argv[1] + "/../../before.json", "utf8"));
    for (const k of ["model", "effortLevel", "enableWorkflows", "autoCompactWindow", "switchModelsOnFlag", "agentPushNotifEnabled", "tui", "theme", "env", "statusLine", "enabledPlugins"]) assert.deepEqual(s[k], before[k], k);
    assert.deepEqual(s.permissions.allow, before.permissions.allow);
    assert.deepEqual(s.hooks.SessionStart[0].hooks, before.hooks.SessionStart[0].hooks.slice(0, 2))' || return 1
  # Also when the first install stopped after it wrote files that look like an earlier install.
  new_home choices claude git; cp "$tmp/before.json" "$c/settings.json"; rm -rf "$c/volchan-code" "$c/statusline"
  run_with_fault "const fs = require('fs'), rename = fs.renameSync; fs.renameSync = (...a) => { if (/manifest.json$/.test(a[1])) throw Object.assign(new Error('EIO'), { code: 'EIO' }); rename(...a); }" --lang en --skip-plugins > "$tmp/out" 2>&1
  [ $? = 1 ] && [ -e "$c/statusline/e-cadre.mjs" ] && run --skip-plugins > "$tmp/out" && ! grep '^removed the permission' "$tmp/out" && settings 'assert.equal(s.permissions.allow.length, 5)'
}
# Settings copied from an older install, without its files: its hook tells where the rules come from.
retires_copied_rules() {
  new_home copied claude git
  echo '{"permissions":{"allow":["Bash(mine *)","Bash(rtk find *)"]},"hooks":{"PreToolUse":[{"matcher":"Agent","hooks":[{"type":"command","command":"sh \"/gone/.claude/hooks/herdr-design-gate.sh\""}]}]}}' > "$c/settings.json"
  run --lang en --skip-plugins --dry-run > "$tmp/out" && says "removed the permission rules an earlier version of this setup added: Bash(rtk find *)" && run --lang en --skip-plugins && settings 'assert.deepEqual(s.permissions.allow, ["Bash(mine *)"])'
}
# Without the plugin, caveman's own copies are the only ones: they stay.
keeps_caveman_without_plugin() {
  new_home caveman claude git
  printf '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"node ~/.claude/hooks/caveman-activate.js"}]}]}}' > "$c/settings.json"
  run --lang en --skip-plugins && settings 'assert.equal(others("SessionStart").length, 1)'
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
  for line in 'bash ~/.claude/statusline/statusline.sh | tee ~/line.log' "bash \"$mine\"" 'sh ~/gone/statusline/statusline.sh'; do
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
# $1: what the last line must hold, then options. Nothing is written, exit code 2.
refuses() {
  local rc=0 last want=$1; shift; files > "$tmp/before"; run --lang en --skip-plugins "$@" > "$tmp/out" 2>&1 || rc=$?
  last=$(tail -n 1 "$tmp/out")
  [ $rc = 2 ] && unchanged before && [[ $last == "ACTION: "*"$want"* ]] || { echo "expected: $want (exit $rc)"; cat "$tmp/out"; return 1; }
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
permissions.ask must be|{"permissions": {"ask": "Bash(ls)"}}
permissions.deny must be|{"permissions": {"deny": {}}}
env must be|{"env": "A=1"}
modelSettings.x must be|{"modelSettings": {"x": "high"}}
CASES
  printf '{"env": {"T": secret-value}}' > "$c/settings.json"; run --lang en 2>&1 | grep secret-value && return 1
  return 0
}
saves_replaced_files() {
  new_home backup claude git; mkdir -p "$c/rules" "$c/skills/tech-debt-audit"
  echo mine > "$c/skills/tech-debt-audit/SKILL.md"; echo mine > "$c/rules/volchan-code.md"; echo '{"model":"x"}' > "$c/settings.json"
  run --lang en --skip-plugins --replace > "$tmp/out" || return 1
  local b; b=$(sed -n 's/^backup: .* are in //p' "$tmp/out")
  [ "$(cat "$b/skills/tech-debt-audit/SKILL.md" "$b/rules/volchan-code.md")" = "$(printf 'mine\nmine')" ] && grep -q '"x"}' "$b/settings.json" &&
    [ "$(find "$b" -type f ! -path '*/volchan-code/theirs.json' | wc -l | tr -d ' ')" = 3 ] && same home/rules/volchan-code.md "$c/rules/volchan-code.md" || return 1
  run > "$tmp/out" && ! grep '^backup:' "$tmp/out" && [ "$(backups)" = 1 ]
}
# $1: code that runs first in the installer's node, to fake a fault.
run_with_fault() {
  printf '%s\n' "$1" > "$tmp/fault.cjs"; shift
  NODE_OPTIONS="--require \"$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")/fault.cjs\"" run "$@"
}
# On Windows, where a program can hold a file or a folder for a moment, a rename is tried again. Elsewhere, and when it lasts, it stops there.
rename_again() {
  local held='const fs = require("fs"), rename = fs.renameSync, tries = {}; fs.renameSync = (from, to) => { if ((tries[from] = (tries[from] ?? 0) + 1) <= TIMES) throw Object.assign(new Error("EPERM"), { code: "EPERM" }); rename(from, to); };'
  new_home held claude git; run --lang en --skip-plugins && files > "$tmp/first" || return 1
  if no_rights; then run_with_fault "${held/TIMES/3}" --restore && [ ! -e "$c/rules" ] && run_with_fault "${held/TIMES/3}" --lang en --skip-plugins && [ -e "$c/rules/volchan-code.md" ] || return 1; files > "$tmp/first"; fi
  run_with_fault "${held/TIMES/99}" --restore > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q 'your files are unchanged' "$tmp/out" || return 1
  # `restoring` tells the next run where this one was going.
  files | grep -v '/backups/restoring$' > "$tmp/after"; same "$tmp/first" "$tmp/after" && run --restore && [ ! -e "$c/rules" ]
}
# A disk that fills up during the backup, then while the new files are made.
stops_without_change() {
  local broken
  for broken in copyFileSync writeFileSync; do
    new_home "full $broken" claude git
    echo mine > "$c/CLAUDE.md"; echo '{"model":"x"}' > "$c/settings.json"
    run_with_fault "require('fs').$broken = () => { throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' }); }" --lang en --skip-plugins > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q '^error: .*your files are unchanged' "$tmp/out" || return 1
    [ "$(cat "$c/CLAUDE.md" "$c/settings.json")" = "$(printf 'mine\n{"model":"x"}')" ] && [ ! -e "$c/rules/volchan-code.md" ] && [ -z "$(find "$h" -name '*volchan-code-tmp')" ] || return 1
  done
  # The failed install leaves no backup: the next one saves the original state.
  grep -q '^backup: ' "$tmp/out" && [ "$(backups)" = 0 ] && run && same home/rules/volchan-code.md "$c/rules/volchan-code.md" && grep -q '"x"' "$c/volchan-code/backups/original/settings.json"
}
# Ctrl-C while the new files are made.
stops_on_ctrl_c() {
  new_home interrupt claude git; echo mine > "$c/CLAUDE.md"; echo '{"model":"x"}' > "$c/settings.json"
  run_with_fault "const fs = require('fs'), write = fs.writeFileSync; fs.writeFileSync = (...a) => { write(...a); process.kill(process.pid, 'SIGINT'); }" --lang en --skip-plugins > "$tmp/out" 2>&1
  [ $? = 130 ] && grep -q '^error: .*your files are unchanged' "$tmp/out" && [ "$(cat "$c/CLAUDE.md" "$c/settings.json")" = "$(printf 'mine\n{"model":"x"}')" ] &&
    [ ! -e "$c/rules/volchan-code.md" ] && [ -z "$(find "$h" -name '*volchan-code-tmp')" ] || return 1
  # During the plugins: those already installed are in the record.
  new_home interruptplugins claude git; plugin_claude 'case "$*" in *install*ponytail*) kill -INT "$PPID"; sleep 1; exit 1 ;; esac'
  run --lang en > "$tmp/out" 2>&1; [ $? = 130 ] && grep -q '^error: .*your files and settings are in place.*run ./install.sh again to finish$' "$tmp/out" && manifest 'require("assert").deepEqual([m.plugins, m.marketplaces.length], [{ "caveman@caveman": { added: true } }, 6])' || return 1
  # While a marketplace, then a plugin, goes to its commit: what was there stays, and the next run finishes.
  local at; for at in 'marketplace add backnotprop' 'install ponytail'; do
    unpinned_install "interrupt $at"; plugin_claude "case \"\$*\" in *\"$at\"*) kill -INT \"\$PPID\"; sleep 1; exit 1 ;; esac"
    run > "$tmp/out" 2>&1; [ $? = 130 ] && plugins_as "$tmp/now" && { [ "$at" = 'install ponytail' ] || plugin_state 'assert.deepEqual([k.plannotator.source.ref, s.extraKnownMarketplaces.plannotator, at("caveman@caveman")], [undefined, { source: { source: "github", repo: "backnotprop/plannotator" } }, "head"])'; } &&
      plugin_state 'assert.deepEqual([at("ponytail@ponytail"), s.enabledPlugins["ponytail@ponytail"], s.pluginConfigs], ["head", false, { "ponytail@ponytail": { options: { ledger: false } } }])' || { cat "$tmp/out"; return 1; }
    plugin_claude; run > "$tmp/out" && plugin_state "$all_pinned" || { cat "$tmp/out"; return 1; }
  done
}
# What `claude` finishes just as Ctrl-C comes is in the record, whatever its exit code, also when it lasts and is ended: an uninstall after
# the next run removes it.
records_what_claude_finished() {
  local code lasts at; while read -r code lasts at; do
    rm -rf "$tmp/finished ${odd-home}"; new_home finished claude git; put settings.json '{"theme":"dark"}'
    plugin_claude "case \"\$*\" in *\"$at\"*) trap '' TERM; node \"\$HOME/claude.js\" \"\$@\"; kill -INT \"\$PPID\"; sleep $lasts; exit $code ;; esac"
    run --lang en > "$tmp/out" 2>&1; [ $? = 130 ] && if [ "$at" = 'install ponytail' ]; then manifest 'require("assert").deepEqual(m.plugins["ponytail@ponytail"], { added: true })'; else manifest 'require("assert")(m.marketplaces.includes("plannotator"))'; fi &&
      plugin_claude && run > "$tmp/out" && run --uninstall > "$tmp/out" && plugin_state 'assert.deepEqual([s.enabledPlugins ?? {}, i, k], [{}, {}, {}])' || { echo "$at, $lasts s, exit $code"; cat "$tmp/out"; return 1; }
  done <<'END'
0 0.3 marketplace add backnotprop
0 0.3 install ponytail
143 0.3 install ponytail
0 4 install ponytail
END
  # What the person had before stays theirs.
  new_home before claude git; plugin_claude "case \"\$*\" in *'install ponytail'*) trap '' TERM; node \"\$HOME/claude.js\" \"\$@\"; kill -INT \"\$PPID\"; sleep 0.3; exit 0 ;; esac"
  echo '{"enabledPlugins":{"ponytail@ponytail":true}}' > "$c/settings.json"
  run --lang en > "$tmp/out" 2>&1; [ $? = 130 ] && manifest 'require("assert").deepEqual(m.plugins["ponytail@ponytail"], {})' && plugin_claude && run > "$tmp/out" && run --uninstall > "$tmp/out" && settings 'assert.deepEqual(s.enabledPlugins, { "ponytail@ponytail": true })'
}
# What is killed can take a moment to go.
has_ended() { local i; for i in 1 2 3 4 5; do kill -0 "$1" 2>/dev/null || return 0; sleep 0.2; done; return 1; }
# A `claude` that writes what it read before, some ms after the signal: it is waited for, or ended when that is long or at a second signal
# (again), before its files are put back. closes: the terminal is gone too, so a write to it fails.
waits_for_claude_on_a_signal() {
  local signal code ms end how at
  while read -r signal code ms end how at; do
    unpinned_install "$signal $ms $at"
    cat > "$h/calls.js" <<'JS'
const fs = require("fs"), [signal, ms, how] = process.argv.slice(2), { HOME } = process.env, files = ["settings.json", "plugins/installed_plugins.json"].map(f => [`${HOME}/.claude/${f}`, fs.readFileSync(`${HOME}/.claude/${f}`)]);
fs.writeFileSync(`${HOME}/calls.pid`, `${process.pid}`);
process.on("SIGINT", () => {}).on("SIGTERM", () => {
  if (how === "again") setTimeout(() => process.kill(process.ppid, signal), 200);
  setTimeout(() => { for (const file of [...files, [`${HOME}/calls.wrote`, ""]]) fs.writeFileSync(...file); process.exit(1); }, ms);
});
process.kill(process.ppid, signal); setInterval(() => {}, 1000);
JS
    plugin_claude "case \"\$*\" in *\"$at\"*) exec node \"\$HOME/calls.js\" SIG$signal $ms $how ;; esac"
    if [ "$how" = closes ]; then echo 'process.once("SIGHUP", () => setTimeout(() => process.stdout.emit("error", new Error("EIO")), 100));' > "$tmp/fault.cjs"; NODE_OPTIONS="--require \"$tmp/fault.cjs\"" both=2 asked $'-\n-' < /dev/null > "$tmp/out" 2>&1
    else run > "$tmp/out" 2>&1; fi
    [ $? = "$code" ] && [ "$(grep -cE '^error: .*only plugins are missing|Stopped before the end' "$tmp/out")" = 1 ] && has_ended "$(cat "$h/calls.pid")" &&
      if [ "$end" = writes ]; then [ -e "$h/calls.wrote" ]; else [ ! -e "$h/calls.wrote" ]; fi &&
      if [ "$at" = 'install ponytail' ]; then plugin_state 'assert.deepEqual([at("ponytail@ponytail"), s.enabledPlugins["ponytail@ponytail"]], ["head", false])'
      else plugin_state 'assert.deepEqual(s.extraKnownMarketplaces.plannotator, { source: { source: "github", repo: "backnotprop/plannotator" } })'; fi || { echo "$signal, $ms ms, $how, $at"; cat "$tmp/out"; return 1; }
  done <<'END'
INT 130 700 writes once marketplace add backnotprop
TERM 143 700 writes once install ponytail
INT 130 6000 killed once install ponytail
INT 130 1500 killed again install ponytail
HUP 129 700 writes closes install ponytail
END
}
# The hook in every spelling an older install or a person gave it, next to one that only looks like it.
gate_only_with_herdr() {
  new_home gate claude git
  local dir; dir=$(cygpath -m "$c" 2>/dev/null || echo "$c")
  run --lang en --skip-plugins && ! compgen -G "$c/hooks/*design*" && settings 'assert(!JSON.stringify(s).includes("design-gate"))' || return 1
  D=$dir node -e 'const D = process.env.D, hook = (command, args) => ({ type: "command", command, args });
    console.log(JSON.stringify({ hooks: { PreToolUse: [
      { matcher: "Agent", hooks: [hook(`sh ${D}/hooks/herdr-design-gate.sh`)] }, { matcher: "Agent", hooks: [hook(`sh "${D}/hooks/herdr-design-gate.sh"`), hook("mine")] },
      { matcher: "Agent", hooks: [hook("sh ~/.claude/hooks/herdr-design-gate.sh")] }, { matcher: "Agent", hooks: [hook("sh \"$HOME/.claude/hooks/herdr-design-gate.sh\"")] },
      { matcher: "Agent", hooks: [hook("node", [`${D}/hooks/herdr-design-gate.mjs`])] }, { matcher: "Agent", hooks: [hook(`node "${D}/hooks/herdr-design-gate.mjs"`)] },
      { matcher: "Agent", hooks: [hook("sh ~/mine/herdr-design-gate.sh")] }, { matcher: "Agent", hooks: [hook("node", ["/srv/mine.mjs"])] }, { matcher: "Agent", hooks: [hook("node", ["/srv/mine 2.mjs"])] }] } }))' > "$tmp/gates.json"
  cp "$tmp/gates.json" "$c/settings.json"
  run --skip-plugins && settings 'assert.deepEqual(others("PreToolUse").flatMap(m => m.hooks.map(line)), ["mine", "sh ~/mine/herdr-design-gate.sh", "node /srv/mine.mjs", "node /srv/mine 2.mjs"])' || return 1
  mkdir -p "$h/.config/herdr-app"; cp "$tmp/gates.json" "$c/settings.json"
  run --skip-plugins && [ -e "$c/hooks/herdr-design-gate.mjs" ] && settings 'assert.deepEqual(others("PreToolUse").flatMap(m => m.hooks.map(line)), [gate, "mine", "sh ~/mine/herdr-design-gate.sh", "node /srv/mine.mjs", "node /srv/mine 2.mjs"])' || return 1
  rm "$c/settings.json"; run --skip-plugins && settings 'assert.deepEqual(others("PreToolUse"), [{ matcher: "Agent", hooks: [win ? { type: "command", command: "node", args: [`${dir}/hooks/herdr-design-gate.mjs`] } : { type: "command", command: gate }] }])'
}
# An update from the last version with the shell gate, and on Windows with a status line and hooks that need bash: the new forms take the
# place of the old ones, a restore and an uninstall give back what was there. Whatever the folder is called.
moves_to_node() {
  local odd="O'Brien é 5% & co"; new_home tonode claude git; mkdir -p "$h/.config/herdr-app/bin"; touch "$h/.config/herdr-app/bin/herdr-open-url"
  echo '{"hooks":{"PreToolUse":[{"matcher":"Agent","hooks":[{"type":"command","command":"node","args":["/srv/mine.mjs"],"onFailure":"block"}]}],"PostToolUse":[{"hooks":[{"type":"command","command":"mine"}]}]}}' > "$c/settings.json"; tree start
  past b218231 --lang en --skip-plugins && [ -e "$c/hooks/herdr-design-gate.sh" ] || return 1
  # A PATH that they changed stays, except on Windows: the line only works in Git Bash. Its old value is in the backup.
  [ -z "$win_home" ] || edit_settings 'const [h] = s.hooks.UserPromptSubmit[0].hooks; h.command = h.command.replace("PATH=\"", "PATH=\"/mine:")' || return 1
  state shell && cp -R "$h" "$tmp/shell gate" || return 1
  settings 'assert.match(s.statusLine.command, /^bash "/); assert.equal(others("PreToolUse")[1].hooks[0].command, `sh "${dir}/hooks/herdr-design-gate.sh"`)' || return 1
  run --skip-plugins > "$tmp/out" && says "remove: hooks/herdr-design-gate.sh" && [ ! -e "$c/hooks/herdr-design-gate.sh" ] && ! grep '^kept' "$tmp/out" || { cat "$tmp/out"; return 1; }
  [ -z "$win_home" ] || { grep -q '^note: settings updated.*hooks.quota-check.prompt' "$tmp/out" && grep -q '/mine:' "$c/volchan-code/backups/2"*/settings.json; } || { cat "$tmp/out"; return 1; }
  settings 'assert.equal(s.statusLine.command, bar); const { PostToolUse: post, UserPromptSubmit: prompt } = s.hooks, pre = s.hooks.PreToolUse.filter(m => !m.hooks[0].if), path = dir.replace(/\.claude$/, ".config/herdr-app/bin/herdr-open-url");
    assert.deepEqual(pre.map(m => m.hooks.map(line)), [["node /srv/mine.mjs"], [gate], [quota("agent")]]); assert.deepEqual(prompt.map(m => m.hooks.map(line)), [[quota("prompt")]]);
    assert.equal(pre[0].hooks[0].onFailure, "block"); assert.deepEqual(post.map(m => m.hooks.map(line)), [["mine"], [win ? `node ${path} --hook` : `"${path}" --hook`]]);
    const ours = [...pre.slice(1), ...prompt, post[1]].flatMap(m => m.hooks); assert(ours.every(h => win === "args" in h && !("onFailure" in h))); assert.deepEqual(ours.map(h => h.timeout), [undefined, 5, 5, 5])' || return 1
  # As Claude Code runs it, exit code 2 blocks, and nothing else.
  settings 'const { command, args } = s.hooks.PreToolUse[1].hooks[0], says = prompt => require("child_process").spawnSync(...(args ? [command, args] : ["sh", ["-c", command]]), { input: JSON.stringify({ tool_input: { prompt } }) }).status;
    assert.deepEqual([says("Fix the herdr button"), says("Fix the button")], [2, 0]); fs.renameSync(dir + "/hooks", dir + "/away"); const without = says("Fix the herdr button"); fs.renameSync(dir + "/away", dir + "/hooks"); assert.equal(without, 1)' || return 1
  doctor 'assert(d.statusline && d.design_gate_hook && d.quota_hook); assert.deepEqual([d.files_differ, d.settings_differ], [[], []])' && stays_after_updates && state node || return 1
  as_announced --restore && same_state shell && run --restore && same_state node && as_announced --uninstall && same_tree start || return 1
  # An uninstall that comes before any update knows the old forms.
  rm -rf "$h"; cp -R "$tmp/shell gate" "$h"; as_announced --uninstall && same_tree start || return 1
  # A gate that they changed keeps its hook, until they ask for ours.
  rm -rf "$h"; cp -R "$tmp/shell gate" "$h"; echo '# mine' >> "$c/hooks/herdr-design-gate.sh"
  run --skip-plugins > "$tmp/out" && says "kept: hooks/herdr-design-gate.sh, which you changed" && settings 'assert.deepEqual(others("PreToolUse").slice(1).flatMap(m => m.hooks.map(line)), [`sh "${dir}/hooks/herdr-design-gate.sh"`])' || return 1
  files > "$tmp/first"; run --skip-plugins && unchanged first && run --skip-plugins --take hooks.herdr-design-gate && settings 'assert.deepEqual(others("PreToolUse").slice(1).flatMap(m => m.hooks.map(line)), [gate])' || return 1
  # From a Claude dir of the other kind of system, in both ways.
  rm "$c/volchan-code/manifest.json" "$c/volchan-code/theirs.json"; rm -r "$c/volchan-code/backups"
  edit_settings 's.statusLine.command = win ? "bash \"/gone/.claude/statusline/statusline.sh\"" : "node \"C:/a b/.claude/statusline/e-cadre.mjs\"";
    const old = (script, ...words) => win ? { type: "command", command: [`PATH="/x" node "/gone/.claude/${script}"`, ...words].join(" ") } : { type: "command", command: "node", args: [`C:/a b/.claude/${script}`, ...words] };
    s.hooks = { PreToolUse: [{ matcher: "Agent", hooks: [old("hooks/herdr-design-gate.mjs"), old("hooks/quota-check.mjs", "agent")] }], UserPromptSubmit: [{ hooks: [old("hooks/quota-check.mjs", "prompt")] }] }'
  run --skip-plugins && settings 'assert.equal(s.statusLine.command, bar); assert.deepEqual(["PreToolUse", "UserPromptSubmit"].map(ev => s.hooks[ev].filter(m => !m.hooks[0].if).flatMap(m => m.hooks.map(line))), [[gate, quota("agent")], [quota("prompt")]]); assert(Object.values(s.hooks).flat().flatMap(m => m.hooks).every(h => win === "args" in h))'
}
# On Windows, Claude Code finds node by the PATH alone: install.sh does better.
node_off_path() {
  new_home nopath claude git; run --lang en --skip-plugins --dry-run > "$tmp/out" && ! grep 'node is not on your PATH' "$tmp/out" || return 1
  [ ! -x "/c/Program Files/nodejs/node" ] || { rm "$h/bin/node"; run --lang en --skip-plugins --dry-run > "$tmp/out" && grep -q '^note: node is not on your PATH' "$tmp/out"; }
}
# Someone who runs our status line without its wrapper: on Windows it is how this setup does it, elsewhere their choice.
line_without_wrapper() {
  new_home direct claude git; echo '{"statusLine":{"type":"command","command":"node ~/.claude/statusline/e-cadre.mjs","padding":1}}' > "$c/settings.json"
  run --lang en --skip-plugins && settings 'assert.deepEqual(s.statusLine, { type: "command", command: win ? bar : "node ~/.claude/statusline/e-cadre.mjs", padding: 1 })' && run --uninstall || return 1
  [ -n "$win_home" ] || settings 'assert.equal(s.statusLine.command, "node ~/.claude/statusline/e-cadre.mjs")'
}
# $1: shell code for the stub, which sees the arguments as $* and how often it got the same ones as $n.
failing_claude() {
  printf '#!/bin/sh\n%s\necho "claude $*" >> "$HOME/calls"\nn=$(grep -cxF "claude $*" "$HOME/calls")\n%s\n' "$says_version" "$1" > "$h/bin/claude"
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
  run > "$tmp/out"; [ $? = 1 ] && [ "$(calls 'marketplace add ayghri') $(calls 'install ponytail') $(calls 'install i-have-adhd')" = "2 2 0" ] && same home/rules/volchan-code.md "$c/rules/volchan-code.md" || return 1
  [ "$(sed -n '/^not installed:/,$p' "$tmp/out")" = "not installed:
  i-have-adhd: Failed to add: no route to https://github.com/x?token=*** via proxy:80, *** ***
    and its plugins: i-have-adhd@i-have-adhd
  ponytail@ponytail: fatal: broken
Everything else is installed. Run ./install.sh again to try these once more.
done: restart running Claude Code sessions" ] || return 1
  # The name of a plugin is no reason.
  new_home named claude git; failing_claude 'case "$*" in *error-debugging@*) echo "Installing plugin \"$3\"..."; echo "✘ Failed to install: broken"; exit 1 ;; esac'
  run --lang en > "$tmp/out"; says "  error-debugging@claude-code-workflows: Failed to install: broken"
}
# A program that stops in the middle of an address: the reason hides its start, and says how the program ended.
cuts_open_addresses() {
  new_home cut claude git
  failing_claude 'case "$*" in *add*caveman*) printf "fatal: https://me:hunter2" >&2; kill -9 $$ ;; *add*ponytail*) printf "me:hunter2"; exit 7 ;; *add*plannotator*) printf "fatal: no route to https://host/x" >&2; exit 1 ;; *ayghri*) echo "fatal: no route to https://host" >&2; exit 1 ;; esac'
  run --lang en > "$tmp/out" 2>&1; [ $? = 1 ] && ! grep hunter "$tmp/out" && grep -qE '^  caveman: fatal: https: \((signal SIGKILL|exit code [0-9]+)\)$' "$tmp/out" &&
    says "  ponytail: no reason given (exit code 7)" && says "  plannotator: fatal: no route to https://host/x" && says "  i-have-adhd: fatal: no route to https://host" || { cat "$tmp/out"; return 1; }
}
# Without network, nothing is tried again.
stops_plugins_offline() {
  new_home offline claude git; failing_claude 'echo "fatal: could not resolve host"; exit 1'
  run --lang en > "$tmp/out"; [ $? = 1 ] && [ "$(calls 'marketplace add') $(calls install)" = "3 0" ] && grep -q '^not installed: .*network' "$tmp/out" && grep -q '^Everything else is installed' "$tmp/out" && same home/rules/volchan-code.md "$c/rules/volchan-code.md" || return 1
  # The network goes after two marketplaces, and each try then takes minutes.
  new_home halfway claude git; failing_claude '[ "$(grep -c "marketplace add" "$HOME/calls")" -le 2 ] || exit 1'
  run_with_fault 'let now = 0; Date.now = () => now += 61000;' --lang en > "$tmp/out"; [ $? = 1 ] && [ "$(calls 'marketplace add') $(calls install)" = "4 0" ] && grep -q '^not installed: .*network' "$tmp/out"
}
# The plugin is enabled by this very install: the old copies of its hooks go at once.
removes_caveman_copies() {
  new_home copies claude git
  printf '{"statusLine":{"type":"command","command":"mine"},"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"node ~/.claude/hooks/caveman-activate.js"}]}]}}' > "$c/settings.json"
  cat > "$h/enable.js" <<'JS'
const fs = require("fs"), file = process.env.HOME + "/.claude/settings.json", s = JSON.parse(fs.readFileSync(file, "utf8"));
s.enabledPlugins = { ...s.enabledPlugins, "caveman@caveman": true }; fs.writeFileSync(file, JSON.stringify(s));
JS
  failing_claude 'case "$*" in *caveman@caveman*) node "$HOME/enable.js" ;; esac'
  run --lang en > "$tmp/out" && [ "$(grep -c '^kept: your own statusLine\.' "$tmp/out")" = 1 ] && settings 'assert(s.enabledPlugins["caveman@caveman"] && !others("SessionStart").length)' && [ "$(backups)" = 1 ]
}
# What a shell gives to the chown of the ACTION line.
taken_back() { eval "echo $(sed -n 's/^ACTION: .* belongs to another user.* sudo chown \(.*\), then run .* again$/\1/p' "$tmp/out")"; }
# A folder that a shell would not read as it is in our commands. An older install there can still go.
refuses_shell_characters() {
  local name; for name in 'a$HOME' 'a`id`' 'a"b'; do
    # Windows has no such name.
    [[ $name != *'"'* ]] || ! command -v cygpath > /dev/null || continue
    new_home "$name" claude git; refuses "or set CLAUDE_CONFIG_DIR to another one, then start the installer again" && run --doctor > /dev/null && tree start || return 1
    past 0b70be9 --lang en --skip-plugins && refuses "rename that folder" && tree old && run --restore && same_tree start && run --restore && same_tree old && run --uninstall && same_tree start || { echo "$name"; return 1; }
  done
}
lang_errors() {
  new_home "it's" claude git; local args
  for args in --lang --lang=; do run "$args" > "$tmp/out" 2>&1; [ $? = 1 ] && [ "$(cat "$tmp/out")" = "--lang needs a value: en or fr" ] || { cat "$tmp/out"; return 1; }; done
  # Nor an error of the search for node, slowed down here, where SIGPIPE is ignored.
  (trap '' PIPE; printf() { sleep 0.2; builtin printf "$@"; }; export -f printf; run --lang > "$tmp/out" 2>&1); [ "$(cat "$tmp/out")" = "--lang needs a value: en or fr" ] || { cat "$tmp/out"; return 1; }
  mkdir -p "$c/statusline/lang"; run > "$tmp/out"; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: "*"/statusline/lang must be a file"* ]] || { cat "$tmp/out"; return 1; }
  rmdir "$c/statusline/lang"
  [ "$(id -u)" = 0 ] || no_rights || { echo fr > "$c/statusline/lang"; chmod 000 "$c/statusline/lang"; run > "$tmp/out"; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: "*"/statusline/lang must be a file"* ]] || { cat "$tmp/out"; return 1; }
    # Files that a run with sudo left to root. A folder outside the Claude dir is not one to take.
    echo '{}' > "$c/settings.json"; chmod 000 "$c/settings.json"
    local option others="{ const fs = require('fs'), stat = fs.statSync; fs.statSync = (p, ...a) => { const s = stat(p, ...a); if (s && /closed|settings.json$|.lang$/.test(p)) s.uid = 1; return s; }; }"
    for option in "--lang fr" --uninstall; do run_with_fault "$others" $option > "$tmp/out"; [ $? = 2 ] && [ "$(taken_back)" = "-R $(id -un) $(cd "$c" && pwd -P)" ] || { cat "$tmp/out"; return 1; }; done
    # Nor with the HOME of someone else.
    run_with_fault "$others process.getuid = () => 2;" > "$tmp/out"; [ $? = 2 ] && ! grep chown "$tmp/out" || { cat "$tmp/out"; return 1; }
    mkdir "$h/closed" "$tmp/closed"; chmod 500 "$h/closed" "$tmp/closed"; for option in "$h/closed/dir" "$tmp/closed"; do account=$option run_with_fault "$others" > "$tmp/out"; [ $? = 2 ] && ! grep chown "$tmp/out" || { cat "$tmp/out"; return 1; }; done; }
}
# A run that writes stops before it looks for anything. One that only reads goes on, and so does root without sudo.
refuses_sudo() {
  new_home sudo claude git; printf '#!/bin/sh\necho 0\n' > "$h/bin/id"; chmod +x "$h/bin/id"; files > "$tmp/before"; local o
  export SUDO_USER=someone; for o in "--lang en" "--uninstall" "--restore original" "--replace --skip-plugins"; do
    run $o > "$tmp/out" 2>&1; [ $? = 2 ] && unchanged before && [[ $(tail -n 1 "$tmp/out") == "ACTION: "*"without sudo, as someone"* ]] || { echo "$o"; cat "$tmp/out"; return 1; }
  done
  run --doctor && run --dry-run && unchanged before || return 1
  for SUDO_USER in root ""; do run --restore > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q '^There is no backup' "$tmp/out" || return 1; done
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
  WSL_DISTRO_NAME="" node_action "update Node.js to 18+, $h/bin/node is 16.20.2 (with the tool that installed it, or from https://nodejs.org)" || return 1
  # That command alone would be about the first account.
  WSL_DISTRO_NAME="" run_with_path "$h/bin" --account work > "$tmp/out"; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: "*", then run the same command again" ]]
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
# From another folder, with a relative Claude dir and a relative folder in PATH.
starts_elsewhere() {
  new_home elsewhere git; local f; mkdir "$h/work" "$h/programs"
  printf '#!/bin/sh\n[ -d "$CLAUDE_CONFIG_DIR" ] || exit 1\necho "claude $*" >> "$HOME/calls"\n' > "$h/programs/claude"; chmod +x "$h/programs/claude"
  printf 'exec bash "%s/install.sh" "$@"\n' "$PWD" > "$h/work/install.sh"
  [ -z "${SYSTEMROOT:-}" ] || for f in sh bash git; do cp "$SYSTEMROOT/System32/whoami.exe" "$h/work/$f.exe" || return 1; done
  (cd "$h/work" && account=../.claude run_with_path "$h/bin:/usr/bin:/bin:../programs" --lang en) && grep -q '^claude plugin install caveman@caveman' "$h/calls" && settings 'assert(s.statusLine)'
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
  new_home links claude git; d="$h/dotfiles"; mkdir -p "$d/skills/tech-debt-audit" "$c/rules"
  echo '{"env":{"T":"x"}}' > "$d/settings.json"; echo mine > "$d/tutor.md"; echo mine > "$d/skills/tech-debt-audit/SKILL.md"
  chmod 600 "$d/settings.json" "$d/tutor.md"
  ln -s "$d/settings.json" "$c/settings.json"; ln -s ../../dotfiles/tutor.md "$c/rules/volchan-code.md"; ln -s "$d/skills" "$c/skills"
  # A link to a file of theirs is theirs.
  run --lang en --skip-plugins && [ "$(cat "$d/tutor.md" "$d/skills/tech-debt-audit/SKILL.md")" = "$(printf 'mine\nmine')" ] || return 1
  echo '{"env":{"T":"x"}}' > "$d/settings.json"
  run --skip-plugins --replace || return 1
  [ -L "$c/settings.json" ] && [ -L "$c/rules/volchan-code.md" ] && [ -L "$c/skills" ] && grep -q statusLine "$d/settings.json" && same home/rules/volchan-code.md "$d/tutor.md" &&
    same home/skills/tech-debt-audit/SKILL.md "$d/skills/tech-debt-audit/SKILL.md" && [ "$(rights "$d/settings.json") $(rights "$d/tutor.md")" = "600 600" ] &&
    [ "$(grep -rl mine "$c/volchan-code/backups/original" | wc -l | tr -d ' ') $(grep -rl mine "$c/volchan-code/backups/2"* | wc -l | tr -d ' ')" = "2 2" ] || return 1
  new_home new claude git; run --lang en --skip-plugins && [ "$(rights "$c/settings.json")" = 600 ] || return 1
  new_home dangling claude git; echo mine > "$c/CLAUDE.md"; ln -s "$h/gone" "$c/skills"; refuses "$c/skills must be a folder" || return 1
  new_home danglingfile claude git; mkdir "$c/rules"; ln -s "$h/gone" "$c/rules/volchan-code.md"; refuses "$c/rules/volchan-code.md is a link to a missing file" || return 1
  new_home danglingdir claude git; rmdir "$c"; ln -s "$h/gone" "$c"; refuses "$c must be a folder" || return 1
  new_home danglingset claude git; ln -s "$h/gone" "$c/settings.json"; refuses "settings.json: it cannot be read" || return 1
  [ "$(id -u)" = 0 ] || { new_home readonly claude git; mkdir "$c/rules"; echo mine > "$c/rules/volchan-code.md"; chmod 400 "$c/rules/volchan-code.md"; refuses "$c/rules/volchan-code.md must be a file" --replace || return 1
    new_home readonlyset claude git; echo '{}' > "$c/settings.json"; chmod 400 "$c/settings.json"; refuses "settings.json: it is read-only"; }
}
# The list holds what was shipped before the manifest existed, up to b9fef33, and the rules until 1840dd2 renamed them: later versions are
# in the manifest.
known_files() { node -e '
  const { execFileSync } = require("child_process"), git = (...a) => execFileSync("git", a, { maxBuffer: 1e8 }), found = {};
  const log = (...a) => String(git("log", "--format=", "--raw", "--no-renames", "--no-abbrev", ...a)).split("\n");
  for (const line of [...log("b9fef33", "--", "home"), ...log("1840dd2", "--", "home/rules/claude-setup.md")]) {
    const [, blob, f] = /^:\d+ \d+ \w+ (\w+) [AMT]\thome\/(.+)$/.exec(line) ?? [];
    if (f) (found[f] ??= new Set()).add(require("crypto").createHash("sha256").update(git("cat-file", "blob", blob).toString("latin1").replace(/\r\n/g, "\n"), "latin1").digest("hex"));
  }
  for (const f in found) found[f] = [...found[f]].sort();
  const assert = require("assert"); assert(found["CLAUDE.md"].length > 10); assert.equal(found["rules/claude-setup.md"].length, 3); assert.deepEqual(JSON.parse(require("fs").readFileSync("setup/known-files.json", "utf8")), found)'; }
# $1: file of the Claude dir, $2: its lines. The status line of this Claude dir shows the model.
put() { mkdir -p "$(dirname "$c/$1")" && printf '%s\n' "$2" > "$c/$1"; }
renders() { local out; out=$(echo '{"model":{"display_name":"Opus"}}' | env -u HC_TERMINAL_ID CLAUDE_CONFIG_DIR="$c" HOME="$h" COLUMNS=100 bash "$(cygpath -m "$c" 2>/dev/null || echo "$c")/statusline/statusline.sh" 2>&1) && grep -q Opus <<<"$out"; }
says() { grep -qxF "$1" "$tmp/out" || { echo "expected: $1"; cat "$tmp/out"; return 1; }; }
# Edits the manifest, as `m`, of the Claude dir, as `dir`.
manifest() { node -e 'const fs = require("fs"), dir = process.argv[1], file = dir + "/volchan-code/manifest.json", m = JSON.parse(fs.readFileSync(file, "utf8"));
  const hash = text => require("crypto").createHash("sha256").update(text).digest("hex"); eval(process.argv[2]); fs.writeFileSync(file, JSON.stringify(m))' "$(cygpath -m "$c" 2>/dev/null || echo "$c")" "$1"; }
# Installs a past version of this setup in a new home, $1 its commit.
old_install() {
  rm -rf "$tmp/old $1 home"; new_home "old $1" claude git rtk plannotator; mkdir -p "$tmp/$1"
  # On Windows the oldest ones look for programs with where.exe, which wants an extension.
  local system; system=$(cygpath -S 2>/dev/null); cp "$h/bin/rtk" "$h/bin/rtk.cmd"
  unpack "$1" "$tmp/$1" && (cd "$tmp/$1" && run_with_path "$h/bin:/usr/bin:/bin${system:+:$system}" --lang fr --skip-plugins)
}
updates_older_installs() {
  local v
  for v in 23fd41e 1dd6ac1 b289531 b9fef33; do
    old_install $v && [ -e "$c/CLAUDE.md" ] && cp "$c/CLAUDE.md" "$tmp/old.md" || return 1
    # A copy an older Git left with Windows line endings is the same file.
    (cd "$tmp/$v" && sed "s/\$/$(printf '\r')/" home/statusline/lib.mjs) > "$c/statusline/lib.mjs"
    run --skip-plugins > "$tmp/out" && ! grep '^kept' "$tmp/out" && says "remove: CLAUDE.md" && says "remove: RTK.md" && renders || return 1
    [ ! -e "$c/CLAUDE.md" ] && [ ! -e "$c/RTK.md" ] && ! compgen -G "$c/hooks/*design*" && [ "$(cat "$c/statusline/lang")" = fr ] || return 1
    same "$tmp/old.md" "$c/volchan-code/backups/original/CLAUDE.md" && same home/statusline/lib.mjs "$c/statusline/lib.mjs" &&
      same home/rules/volchan-code.md "$c/rules/volchan-code.md" || return 1
    files > "$tmp/first"; run --skip-plugins && unchanged first || return 1
  done
}
# An error on the $n-th rename, or on the removal of CLAUDE.md, leaves the instructions in one place. The next install moves them.
moves_rules_at_once() {
  local n places; for n in 1 2 3 4 5 6 rm; do
    old_install 23fd41e || return 1
    run_with_fault "const fs = require('fs'), fail = () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); }, rename = fs.renameSync, rm = fs.rmSync; let n = 0, held;
      fs.renameSync = (...a) => { if (a[0] === held || ++n === Number('$n')) { held = a[0]; fail(); } rename(...a); }; fs.rmSync = (f, o) => { if ('$n' === 'rm' && /CLAUDE.md$/.test(f)) fail(); rm(f, o); }" --skip-plugins > "$tmp/out" 2>&1; [ $? = 1 ] || return 1
    places=$(cd "$c" && ls CLAUDE.md rules/volchan-code.md 2>/dev/null) || true
    case "$places" in CLAUDE.md|rules/volchan-code.md) ;; *) echo "rename $n: $places"; return 1 ;; esac
    run --skip-plugins && [ ! -e "$c/CLAUDE.md" ] && same home/rules/volchan-code.md "$c/rules/volchan-code.md" || return 1
  done
  # The old CLAUDE.md is back, from a backup, without the rules that took its place: they are needed again.
  cp "$c/volchan-code/backups/original/CLAUDE.md" "$c/CLAUDE.md"; rm "$c/rules/volchan-code.md"
  run --skip-plugins && [ ! -e "$c/CLAUDE.md" ] && [ -e "$c/rules/volchan-code.md" ]
}
# From v0.10.0, where create-team was create-orchestrator: an unchanged copy moves, one that was changed or deleted stays alone.
sums_in() { (cd "$1" && find . -type f -exec cksum {} + | sort); }
renames_team_skill() {
  local old=skills/create-orchestrator new=skills/create-team v=f8e3478
  new_home fresh claude git; run --lang en --skip-plugins && [ -e "$c/$new/SKILL.md" ] && [ ! -e "$c/$old" ] || return 1
  old_install $v && run --skip-plugins > "$tmp/out" && ! grep '^kept' "$tmp/out" && same home/$old/SKILL.md "$c/$old/SKILL.md" && same home/$new/SKILL.md "$c/$new/SKILL.md" &&
    [ "$(find "$c/$old" | wc -l | tr -d ' ')" = 2 ] || return 1
  files > "$tmp/first"; run --skip-plugins && unchanged first && run --uninstall --skip-plugins && [ ! -e "$c/$old" ] && [ ! -e "$c/$new" ] || return 1
  old_install $v && run --uninstall --skip-plugins > "$tmp/out" && ! grep '^kept: skills/' "$tmp/out" && [ ! -e "$c/$old" ] || return 1
  old_install $v && echo mine >> "$c/$old/templates/orchestrator.md" && sums_in "$c/$old" > "$tmp/theirs" || return 1
  run --skip-plugins > "$tmp/out" && says "kept: $old/templates/orchestrator.md, which you changed" && grep -q "^note: $old/ is now $new/, which is not installed" "$tmp/out" &&
    [ ! -e "$c/$new" ] && sums_in "$c/$old" > "$tmp/now" && same "$tmp/theirs" "$tmp/now" || return 1
  files > "$tmp/first"; run --skip-plugins && unchanged first || return 1
  run --skip-plugins --take $new && same home/$new/SKILL.md "$c/$new/SKILL.md" && same home/$old/SKILL.md "$c/$old/SKILL.md" && [ "$(tail -n 1 "$c/$old/templates/orchestrator.md")" = mine ] &&
    [ "$(find "$c/$old" -type f | wc -l | tr -d ' ')" = 2 ] && grep -rqx mine "$c/volchan-code/backups" || return 1
  files > "$tmp/first"; run --skip-plugins && unchanged first && run --uninstall --skip-plugins && [ "$(cd "$c/$old" && find . -type f)" = ./templates/orchestrator.md ] && [ ! -e "$c/$new" ] || return 1
  old_install $v && echo mine >> "$c/$old/SKILL.md" && run --skip-plugins && [ ! -e "$c/$new" ] && run --skip-plugins --replace && same home/$old/SKILL.md "$c/$old/SKILL.md" &&
    [ -e "$c/$new/SKILL.md" ] && grep -rqx mine "$c/volchan-code/backups" || return 1
  old_install $v && rm -r "${c:?}/$old" && run --skip-plugins && files > "$tmp/first" && run --skip-plugins && unchanged first && [ ! -e "$c/$old" ] && [ ! -e "$c/$new" ] || return 1
  # One of theirs under the new name, even without a SKILL.md: no command that leads nowhere.
  old_install $v && put $new/templates/TEAM.md mine && run --skip-plugins && [ ! -e "$c/$new/SKILL.md" ] && [ -e "$c/$old/templates/TEAM.md" ] || return 1
  # A damaged record says nothing of what is ours: still one copy.
  old_install $v && echo broken > "$c/volchan-code/manifest.json" && run --skip-plugins && [ ! -e "$c/$new" ] && [ -e "$c/$old/templates/orchestrator.md" ] || return 1
  # Their own skill under the new name: the old one stays whole.
  old_install $v && put $new/SKILL.md mine && sums_in "$c/$old" > "$tmp/whole" && run --skip-plugins && [ "$(cat "$c/$new/SKILL.md")" = mine ] && sums_in "$c/$old" > "$tmp/now" && same "$tmp/whole" "$tmp/now"
}
# The screens never say that a folder goes when files stay in it, nor give two commands for one skill, nor name a file twice.
says_what_stays() {
  local both=2 old=skills/create-orchestrator new=skills/create-team v=f8e3478
  # $1: what no row "Removed" names: on the first screen, in the details, at the end.
  not_gone() { ! grep -E "^ *Removed:? .*$1" "$tmp/out"; }
  old_install $v && asked $'d\n-' --skip-plugins > "$tmp/out" 2>&1 && not_gone "($old|statusline)/" && grep -qE "^ *Updated +.*$old/" "$tmp/out" && [ -e "$c/$old/SKILL.md" ] || { cat "$tmp/out"; return 1; }
  # Alone, the file that goes is named.
  put statusline/gone.mjs x; manifest 'm.files["statusline/gone.mjs"] = hash("x\n")' || return 1
  asked - --skip-plugins > "$tmp/out" 2>&1 && says '  Removed: statusline/gone.mjs' && [ ! -e "$c/statusline/gone.mjs" ] || { cat "$tmp/out"; return 1; }
  old_install $v && echo mine >> "$c/$old/SKILL.md" && asked $'d\n-' --skip-plugins > "$tmp/out" 2>&1 && not_gone statusline/ && grep -qF "./install.sh --take $new" "$tmp/out" && ! grep -F -- "--take $old" "$tmp/out" &&
    grep -qE "^ *Notes +note: $old/ is now" "$tmp/out" || { cat "$tmp/out"; return 1; }
  asked $'d\n-' --skip-plugins --take $new > "$tmp/out" 2>&1 && not_gone "$old/" && says "  Replaced: $old/" || { cat "$tmp/out"; return 1; }
  put CLAUDE.md mine; put commands/own.md mine; asked - --skip-plugins --uninstall > "$tmp/out" 2>&1 && says '  Kept: CLAUDE.md, 1 command' && grep -q '^  Removed: 4 skills, ' "$tmp/out" || { cat "$tmp/out"; return 1; }
}
# One changed file of the status line keeps all of its old files: old and new ones do not work together.
keeps_changed_status_line() {
  old_install 23fd41e && echo '// mine' >> "$c/statusline/lib.mjs" && (cd "$c/statusline" && find . -type f -exec cksum {} + | sort) > "$tmp/mine" || return 1
  run --skip-plugins > "$tmp/out" && says "kept: statusline/lib.mjs, yours or changed by you" && (cd "$c/statusline" && find . -type f -exec cksum {} + | sort) > "$tmp/after" && same "$tmp/mine" "$tmp/after" && renders || return 1
  run --skip-plugins --replace && same home/statusline/lib.mjs "$c/statusline/lib.mjs" && renders || return 1
  # Their RTK.md was loaded by our CLAUDE.md, which goes.
  old_install b9fef33 && echo mine >> "$c/RTK.md" && run --skip-plugins > "$tmp/out" && grep -q '^note: your RTK.md is kept' "$tmp/out" && [ "$(tail -n 1 "$c/RTK.md")" = mine ] || return 1
  # A missing file would break it: it comes back.
  rm "$c/statusline/lib.mjs"; run --skip-plugins && renders
}
# Their own script where ours would go: settings.json is not pointed at it, and a line that runs it stays as written.
keeps_their_script() {
  new_home ownscript claude git; put statusline/lib.mjs mine
  run --lang en --skip-plugins && settings 'assert(!("statusLine" in s))' || return 1
  put statusline/statusline.sh '#!/usr/bin/env zsh'; echo '{"statusLine":{"type":"command","command":"~/.claude/statusline/statusline.sh"}}' > "$c/settings.json"
  run --skip-plugins && settings 'assert.equal(s.statusLine.command, "~/.claude/statusline/statusline.sh")' || return 1
  run --skip-plugins --replace && settings 'assert.equal(s.statusLine.command, bar)' && renders
}
keeps_their_files() {
  new_home theirs claude git rtk
  put CLAUDE.md '@RTK.md'; put RTK.md mine; put rules/volchan-code.md mine; put commands/own.md mine; put skills/create-team/SKILL.md mine; put rules/own.md mine
  (cd "$c" && find . -type f -exec cksum {} +) > "$tmp/theirs"
  local i; for i in 1 2; do
    run --lang en --skip-plugins > "$tmp/out" && says "kept: rules/volchan-code.md, yours or changed by you" && says "kept: skills/create-team/SKILL.md, yours or changed by you" || return 1
    (cd "$c" && while read -r sum size f; do [ "$(cksum < "$f")" = "$sum $size" ] || exit 1; done) < "$tmp/theirs" || return 1
    # Nothing of ours in their skill.
    [ "$(find "$c/skills/create-team" -type f | wc -l | tr -d ' ')" = 1 ] && [ -e "$c/skills/tech-debt-audit/SKILL.md" ] || return 1
  done
  # Replaced later, their file stays in the original backup, and their CLAUDE.md is still theirs.
  run --skip-plugins --replace && same home/rules/volchan-code.md "$c/rules/volchan-code.md" && [ "$(cat "$c/volchan-code/backups/original/rules/volchan-code.md" "$c/CLAUDE.md")" = "$(printf 'mine\n@RTK.md')" ]
}
# Their themes and the one they chose stay, also under a name of ours.
keeps_their_themes() {
  new_home "their themes" claude git; put themes/mine.json '{"name":"Mine","base":"light"}'; put themes/volchan-nord.json mine; put settings.json '{"theme":"custom:mine"}'; tree start
  local i; for i in 1 2; do
    run --lang en --skip-plugins > "$tmp/out" && says "kept: themes/volchan-nord.json, yours or changed by you" && settings 'assert.equal(s.theme, "custom:mine")' && [ "$(cat "$c/themes/volchan-nord.json")" = mine ] &&
      same home/themes/volchan-ink.json "$c/themes/volchan-ink.json" || return 1
  done
  as_announced --uninstall && ! grep 'your theme' "$tmp/out" && same_tree start || return 1
  # Theirs under a name of ours, and chosen.
  put settings.json '{"theme":"custom:volchan-nord"}'; tree start
  run --lang en --skip-plugins && cp -R "$h" "$tmp/kept" && as_announced --uninstall && ! grep 'your theme' "$tmp/out" && same_tree start || return 1
  # Ours in its place, then theirs comes back.
  local how; for how in '--take themes/volchan-nord.json' --replace; do
    rm -rf "$h"; cp -R "$tmp/kept" "$h"; run --skip-plugins $how && as_announced --uninstall && ! grep 'your theme' "$tmp/out" && same_tree start || return 1
  done
  # Through a link, ours stay, and so does the one they chose.
  new_home "linked themes" claude git; mkdir "$h/dotfiles"; ln -s "$h/dotfiles" "$c/themes"; [ -L "$c/themes" ] || return 0
  run --lang en --skip-plugins && edit_settings 's.theme = "custom:volchan-ink"' && as_announced --uninstall && ! grep 'your theme' "$tmp/out" && [ -e "$c/themes/volchan-ink.json" ] && settings 'assert.equal(s.theme, "custom:volchan-ink")'
}
# A theme of ours that they chose stays through the updates. It goes with the setup, unless they changed its file.
leaves_our_theme() {
  local was now; for now in dark light; do
    was='{}'; [ $now = dark ] || was='{"theme":"light"}'
    new_home "our theme $now" claude git; put settings.json "$was"; run --lang en --skip-plugins && edit_settings 's.theme = "custom:volchan-ink"' && run --skip-plugins --lang fr && run --skip-plugins --lang en &&
      settings 'assert.equal(s.theme, "custom:volchan-ink")' || return 1
    state chosen; as_announced --uninstall && says "note: your theme custom:volchan-ink goes with this setup. Claude Code now uses $now: /theme chooses another one" &&
      [ ! -e "$c/themes" ] && WAS=$was settings 'assert.deepEqual(s, JSON.parse(process.env.WAS))' && run --restore && same_state chosen || return 1
    # The screen does not say that it stays.
    both=2 asked - --skip-plugins --uninstall > "$tmp/out" 2>&1 && grep -q '^  Removed: .* 14 themes' "$tmp/out" && ! grep '^  Kept: ' "$tmp/out" && run --restore && same_state chosen || return 1
  done
  echo ' ' >> "$c/themes/volchan-ink.json"; rm "$c/themes/volchan-gruvbox.json"
  run --skip-plugins > "$tmp/out" && says "kept: themes/volchan-ink.json, which you changed" && says "note: themes/volchan-gruvbox.json stays deleted" || return 1
  as_announced --uninstall && ! grep 'your theme' "$tmp/out" && settings 'assert.equal(s.theme, "custom:volchan-ink")' && [ "$(ls "$c/themes")" = volchan-ink.json ] || return 1
  # Changed or deleted, then ours again or not: the theme from before comes back. One that this setup no longer has goes.
  local how; for how in '' '--take themes/volchan-ink.json' --replace; do
    new_home "theme ${#how}" claude git; put settings.json '{"theme":"light"}'; run --lang en --skip-plugins && edit_settings 's.theme = "custom:volchan-ink"' || return 1
    if [ -n "$how" ]; then echo ' ' >> "$c/themes/volchan-ink.json"; else rm "$c/themes/volchan-ink.json"; fi
    put themes/volchan-old.json old; manifest 'm.files["themes/volchan-old.json"] = hash("old\n")'; run --skip-plugins > "$tmp/out" && says "remove: themes/volchan-old.json" && run --skip-plugins $how &&
      as_announced --uninstall && [ ! -e "$c/themes" ] && settings 'assert.deepEqual(s, { theme: "light" })' || return 1
  done
  # Chosen, with its file, before this setup came.
  new_home "theme there" claude git; mkdir "$c/themes"; cp home/themes/volchan-ink.json "$c/themes/"; put settings.json '{"theme":"custom:volchan-ink"}'; run --lang en --skip-plugins && as_announced --uninstall && settings 'assert.deepEqual(s, {})'
}
# Changed, deleted and no longer shipped files, then --replace, then the backup copied back by hand.
tracks_files() {
  new_home tracks claude git; run --lang en --skip-plugins || return 1
  echo mine >> "$c/rules/volchan-code.md"; rm -r "$c/skills/tech-debt-audit"
  put commands/gone.md ours; put commands/edited.md mine; put commands/old.md theirs
  manifest 'm.files["commands/gone.md"] = hash("ours\n"); m.files["commands/edited.md"] = hash("ours\n")' && cp "$c/rules/volchan-code.md" "$tmp/mine.md"
  run --skip-plugins > "$tmp/out" && says "kept: rules/volchan-code.md, which you changed" && says "kept: commands/edited.md, which you changed" && says "remove: commands/gone.md" &&
    says "note: skills/tech-debt-audit/ stays deleted" || return 1
  same "$tmp/mine.md" "$c/rules/volchan-code.md" && [ "$(cat "$c/commands/edited.md" "$c/commands/old.md" "$c/volchan-code/backups/2"*/commands/gone.md)" = "$(printf 'mine\ntheirs\nours')" ] &&
    [ ! -e "$c/commands/gone.md" ] && [ ! -e "$c/skills/tech-debt-audit/SKILL.md" ] || return 1
  files > "$tmp/first"; run --skip-plugins && unchanged first && tree tracked || return 1
  run --skip-plugins --replace > "$tmp/out" && same home/rules/volchan-code.md "$c/rules/volchan-code.md" && [ -e "$c/skills/tech-debt-audit/SKILL.md" ] && [ "$(cat "$c/commands/edited.md")" = mine ] && run --restore && same_tree tracked || return 1
  rm "$c/rules/volchan-code.md"; run --skip-plugins > "$tmp/out" && says "note: rules/volchan-code.md stays deleted" && [ ! -e "$c/rules/volchan-code.md" ]
}
# A path of the manifest never leads out of the Claude dir, nor to a file this setup has no place for.
stays_in_claude_dir() {
  new_home paths claude git; run --lang en --skip-plugins || return 1
  echo ours > "$h/out.md"; echo ours > "$c/notes.md"; mkdir -p "$h/linked" "$c/dir" "$c/commands"; echo ours > "$h/linked/x.md"
  # Git Bash copies instead of linking.
  ln -s "$h/linked" "$c/links"; [ -L "$c/links" ] || rm -r "$c/links"
  manifest 'for (const f of ["notes.md", "../out.md", "commands/../notes.md", "commands\\\\tutor.md", "dir/../../out.md", "/etc/hosts", dir + "/../out.md", "links/x.md", "constructor", "__proto__", "."]) Object.defineProperty(m.files, f, { value: hash("ours\n"), enumerable: true })' &&
    run --skip-plugins > "$tmp/out" && ! grep -E '^(remove|kept)' "$tmp/out" && [ "$(cat "$h/out.md" "$h/linked/x.md" "$c/notes.md")" = "$(printf 'ours\nours\nours')" ] && ! grep -qE '(out|notes)\.md' "$c/volchan-code/manifest.json"
}
survives_bad_manifest() {
  new_home manifest claude git; run --lang en --skip-plugins || return 1
  echo mine >> "$c/rules/volchan-code.md"; cp "$c/rules/volchan-code.md" "$tmp/mine.md"
  local text; for text in 'not json' '' '[]' '{"format":1,"files":null}' '{"files":{}}'; do
    printf '%s' "$text" > "$c/volchan-code/manifest.json"
    run --skip-plugins > "$tmp/out" && grep -q '^note: .*manifest.json is damaged' "$tmp/out" && ! grep '^remove' "$tmp/out" && same "$tmp/mine.md" "$c/rules/volchan-code.md" || return 1
    manifest 'if (m.format !== 3 || !m.files["skills/tech-debt-audit/SKILL.md"] || m.files["rules/volchan-code.md"]) process.exit(1)' || return 1
  done
  grep -rqx 'not json' "$c/volchan-code/backups" || return 1
  echo '{"format":4}' > "$c/volchan-code/manifest.json"; refuses "newer version of this setup"
}
# The dry run says what would happen and leaves every file alone, on a new machine and on an old install.
dry_run() {
  new_home dry claude git; rmdir "$c"
  files > "$tmp/before"; run --dry-run > "$tmp/out" && unchanged before && says "add: rules/volchan-code.md" && says "add: statusline/lang" && grep -q '^settings: model, ' "$tmp/out" &&
    grep -q '^plugins: .*caveman@caveman' "$tmp/out" && [ ! -e "$h/calls" ] || return 1
  old_install 23fd41e && echo mine >> "$c/skills/tech-debt-audit/SKILL.md" || return 1
  local option; for option in "" --replace; do
    files > "$tmp/before"; run --dry-run --skip-plugins $option > "$tmp/out" && unchanged before && says "update: statusline/lib.mjs" && says "remove: CLAUDE.md" && grep -q '^backup: ' "$tmp/out" || return 1
    if [ -z "$option" ]; then says "kept: skills/tech-debt-audit/SKILL.md, yours or changed by you"; else says "replace: skills/tech-debt-audit/SKILL.md"; fi || return 1
  done
}
# The original backup and the folders this installer did not make stay, whatever the number of installs.
limits_backups() {
  new_home limits claude git; put rules/volchan-code.md mine; echo '{"model":"x"}' > "$c/settings.json"
  run --lang en --skip-plugins --replace || return 1
  local b="$c/volchan-code/backups" i lang
  mkdir -p "$b/20200101-000000-1/commands" "$b/20200101-000000-2/volchan-code" "$b/mine" "$b/20200101"; touch "$b/20200101-000000-2/volchan-code/manifest.json" "$c/settings.json.bak-claude-setup-1"
  for i in 1 2 3 4 5 6; do lang=en; [ $((i % 2)) = 0 ] || lang=fr; run --lang $lang --skip-plugins || return 1; done
  [ "$(ls -d "$b"/*/volchan-code/manifest.json | wc -l | tr -d ' ')" = 5 ] && [ ! -e "$b/20200101-000000-2" ] && [ -d "$b/20200101-000000-1" ] && [ -d "$b/mine" ] && [ -d "$b/20200101" ] &&
    [ -e "$c/settings.json.bak-claude-setup-1" ] && [ "$(cat "$b/original/rules/volchan-code.md")" = mine ] && grep -q '"x"' "$b/original/settings.json" && [ "$(find "$b" -name unfinished)" = "" ]
}
notes_rules_twice() {
  new_home rules claude git; { echo mine; cat home/rules/volchan-code.md; } > "$c/CLAUDE.md"; cp "$c/CLAUDE.md" "$tmp/mine.md"
  run --lang en --skip-plugins > "$tmp/out" && [ "$(grep -c '^note: your CLAUDE.md holds [0-9]* paragraphs' "$tmp/out")" = 1 ] && same "$tmp/mine.md" "$c/CLAUDE.md" || return 1
  echo mine > "$c/CLAUDE.md"; run --skip-plugins > "$tmp/out" && ! grep 'your CLAUDE.md' "$tmp/out"
}
# A disk that fails between two files: the next install finishes, and the backup of the first one is still there.
finishes_next_time() {
  new_home finish claude git; put rules/volchan-code.md mine
  run_with_fault "const fs = require('fs'), rename = fs.renameSync; let n = 0; fs.renameSync = (...a) => { if (++n > 6) throw Object.assign(new Error('EIO'), { code: 'EIO' }); rename(...a); }" --lang en --skip-plugins --replace > "$tmp/out" 2>&1
  [ $? = 1 ] && grep -q '^error: .*run ./install.sh again to finish' "$tmp/out" && [ ! -e "$c/volchan-code/manifest.json" ] && [ -z "$(find "$h" -name '*volchan-code-tmp')" ] || return 1
  run --skip-plugins --replace && same home/rules/volchan-code.md "$c/rules/volchan-code.md" && same home/statusline/lib.mjs "$c/statusline/lib.mjs" && [ "$(cat "$c/volchan-code/backups/original/rules/volchan-code.md")" = mine ]
}
# A copy of this repo that ships other settings: $1 changes them, as "s".
next_version() {
  rm -rf "$tmp/next"; mkdir "$tmp/next"; cp -R install.sh setup home "$tmp/next/"
  node -e 'const fs = require("fs"), f = process.argv[1], s = JSON.parse(fs.readFileSync(f, "utf8")); eval(process.argv[2]); fs.writeFileSync(f, JSON.stringify(s))' "$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")/next/setup/settings.json" "$1"
}
run_next() { (cd "$tmp/next" && run "$@"); }
# Edits settings.json, as "s". Two updates then change nothing in it, make no backup and say nothing about it.
edit_settings() { settings "$1; fs.writeFileSync(dir + '/settings.json', JSON.stringify(s))"; }
stays_after_updates() {
  local n; cp "$c/settings.json" "$tmp/mine.json"; n=$(backups)
  run --skip-plugins > "$tmp/out" && same "$tmp/mine.json" "$c/settings.json" || return 1
  files > "$tmp/first"; run --skip-plugins > "$tmp/out" && unchanged first && [ "$(backups)" = "$n" ] && ! grep -iE 'setting|^kept' "$tmp/out"
}
# What was deleted stays deleted, and --take or --replace brings it back.
keeps_deleted_settings() {
  new_home deleted claude git; mkdir -p "$h/.config/herdr-app/bin"; touch "$h/.config/herdr-app/bin/herdr-open-url"
  run --lang en --skip-plugins && cp "$c/settings.json" "$tmp/all.json" || return 1
  edit_settings 'delete s.model; delete s.theme; delete s.env.CLAUDE_CODE_ARTIFACT_AUTO_OPEN; delete s.effortLevel; delete s.statusLine; delete s.hooks' && stays_after_updates || return 1
  run --skip-plugins --take theme,env --take=hooks.herdr-design-gate > "$tmp/out" && settings 'assert(s.theme === "auto" && s.env.CLAUDE_CODE_ARTIFACT_AUTO_OPEN === "0" && !("model" in s) && !("statusLine" in s)); assert.deepEqual(s.hooks, { PreToolUse: [{ matcher: "Agent", hooks: [{ type: "command", ...(win ? { command: "node", args: [`${dir}/hooks/herdr-design-gate.mjs`] } : { command: gate }) }] }] })' || return 1
  run --skip-plugins --replace && ALL="$tmp/all.json" node -e 'const load = f => JSON.parse(require("fs").readFileSync(f, "utf8")); require("assert").deepEqual(load(process.argv[1]), load(process.env.ALL))' "$c/settings.json" || return 1
  # Whole groups, and a file that is gone altogether: that one starts again.
  edit_settings 'delete s.env; delete s.modelSettings; s.hooks = {}; delete s.permissions' && stays_after_updates || return 1
  rm "$c/settings.json"; run --skip-plugins && settings 'assert(s.model === "opus" && s.statusLine && others("PreToolUse").length === 1 && s.permissions.ask.length === 11)'
}
# A new value of this setup reaches what this setup wrote and nobody changed, and nothing else.
updates_settings() {
  new_home shipped claude git; echo '{"tui":"fullscreen","permissions":{"deny":["Bash(no *)"],"ask":["Bash(ask *)"]}}' > "$c/settings.json"
  run --lang en --skip-plugins && edit_settings 's.theme = "secret-value"; delete s.effortLevel' || return 1
  edit_settings 's.permissions = { deny: ["Bash(no *)"], ask: ["Bash(ask *)"] }'; next_version 's.settings.model = "opus-6"; s.settings.theme = "dark"; s.settings.tui = "default"; s.settings.effortLevel = "low"; s.settings.autoCompactWindow = 5; s.settings.env = { NEW: "x" }; s.settings.permissions.allow = ["Bash(no *)", "Bash(ask *)", "Bash(yes *)"]'
  run_next --skip-plugins > "$tmp/out" && says "note: settings updated to the value of this setup: model=opus-6, autoCompactWindow=5" && grep -q '^note: settings of this setup added where you had none: env.NEW=x\. ' "$tmp/out" &&
    says "kept: your own theme. To take the value of this setup, run ./install.sh --take theme" || { cat "$tmp/out"; return 1; }
  settings 'assert(s.model === "opus-6" && s.theme === "secret-value" && s.tui === "fullscreen" && !("effortLevel" in s) && s.autoCompactWindow === 5 && s.env.NEW === "x"); assert.deepEqual(s.permissions, { deny: ["Bash(no *)"], ask: ["Bash(ask *)"], allow: ["Bash(yes *)"] })' || return 1
  ! grep secret-value "$tmp/out" "$c/volchan-code/manifest.json" || return 1
  manifest 'const { deepEqual } = require("assert"), { model, theme, tui, effortLevel } = m.settings; deepEqual({ model, theme, tui, effortLevel }, { model: { wrote: "opus-6" }, theme: {}, tui: {}, effortLevel: {} })' || return 1
  # Changed once, then set back by hand: theirs.
  edit_settings 's.model = "opus"' && run --skip-plugins && edit_settings 's.model = "opus-6"' && run --skip-plugins && settings 'assert.equal(s.model, "opus-6")' || return 1
  # A value in a group is updated too.
  next_version 's.settings.env = { NEW: "y" }'; run_next --skip-plugins && settings 'assert.equal(s.env.NEW, "y")'
}
takes_settings() {
  new_home take claude git; local t option
  t='{"zeta":null,"model":"","effortLevel":null,"theme":0,"tui":false,"enableWorkflows":false,"env":{"MINE":"","PLANNOTATOR_PORT":"5"},"modelSettings":null,"statusLine":{"type":"command","command":"mine","padding":0},"permissions":{"defaultMode":"plan","deny":["a"],"ask":["b"]},"hooks":{"Stop":[{"hooks":[{"type":"command","command":"mine"}]}]}}'
  printf '%s' "$t" > "$c/settings.json"; cp "$c/settings.json" "$tmp/mine.json"; files > "$tmp/before"
  for option in modle constructor __proto__ hooks.rtk env.MINE env. '' model,,theme --dry-run; do
    run --skip-plugins --take "$option" > "$tmp/out" 2>&1; [ $? = 1 ] && unchanged before && grep -q '^--take does not know ".*model, effortLevel, .*theme, statusLine, hooks.quota-check.prompt, hooks.quota-check.agent'"$stdin$newer"'\.' "$tmp/out" || { echo "$option"; cat "$tmp/out"; return 1; }
  done
  run --take > "$tmp/out" 2>&1; [ $? = 1 ] && unchanged before || return 1
  run --lang en --skip-plugins > "$tmp/out" && settings 'const before = JSON.parse(fs.readFileSync(process.argv[1] + "/../../mine.json", "utf8"));
    const { env, autoCompactWindow, switchModelsOnFlag, ...rest } = s, { env: theirs, ...wanted } = before, { ask } = JSON.parse(fs.readFileSync("setup/settings.json", "utf8")).settings.permissions;
    for (const ev of ["SessionStart", "Notification", "PreToolUse"]) if (!others(ev).length && s.hooks[ev]) wanted.hooks[ev] = s.hooks[ev];
    wanted.permissions.deny.push(...denied()); wanted.permissions.ask.push(...ask); assert.deepEqual(rest, wanted); assert.equal(JSON.stringify(rest), JSON.stringify(wanted)); assert.deepEqual(env, theirs)' || return 1
  cp "$c/settings.json" "$tmp/mine.json"; files > "$tmp/first"
  run --skip-plugins --take model --dry-run > "$tmp/out" && unchanged first && says "settings: model" && says "note: settings updated to the value of this setup: model=opus" || return 1
  run --skip-plugins --take model > "$tmp/out" && settings 'const before = JSON.parse(fs.readFileSync(process.argv[1] + "/../../mine.json", "utf8")); assert.equal(JSON.stringify(s), JSON.stringify({ ...before, model: "opus" }))' &&
    same "$tmp/mine.json" "$c/volchan-code/backups/2"*/settings.json || return 1
  cp "$c/settings.json" "$tmp/mine.json"
  run --skip-plugins --take all > "$tmp/out" && settings 'const ours = JSON.parse(fs.readFileSync("setup/settings.json", "utf8")).settings; for (const k of ["model", "effortLevel", "theme", "tui"]) assert.deepEqual(s[k], ours[k], k);
    assert.equal(s.zeta, null); assert.deepEqual([s.env, s.enableWorkflows], [{ MINE: "", PLANNOTATOR_PORT: "5" }, false]); assert.deepEqual(s.permissions, { defaultMode: "plan", deny: ["a", ...denied()], ask: ["b", ...ours.permissions.ask] }); assert.deepEqual(s.statusLine, { type: "command", command: bar, padding: 0 }); assert.equal(s.hooks.Stop.length, 1)' || return 1
  local b; b=$(sed -n 's/^backup: .* are in //p' "$tmp/out"); cp "$b/settings.json" "$c/settings.json"; same "$tmp/mine.json" "$c/settings.json"
}
# One hook for each job, however it is written, also when the Claude dir was moved or copied. One that only looks like it stays.
one_hook_per_job() {
  new_home onehook claude git; mkdir -p "$h/.config/herdr-app/bin"; touch "$h/.config/herdr-app/bin/herdr-open-url"
  # Another Claude dir with this setup, a hook of theirs with the name of ours, and one Claude dir that is gone.
  mkdir -p "$h/work/hooks" "$h/work/statusline" "$h/mine/hooks"; touch "$h/work/hooks/herdr-design-gate.sh" "$h/work/statusline/e-cadre.mjs" "$h/mine/hooks/herdr-design-gate.sh"
  local text
  while IFS= read -r text; do
    printf '%s' "$text" > "$tmp/text"; node -e 'const [event, matcher, ...commands] = require("fs").readFileSync(0, "utf8").split("|"); console.log(JSON.stringify({ hooks: { [event]: commands.map(command => ({ matcher, hooks: [{ type: "command", command, ...(event === "PostToolUse" ? { timeout: 5 } : {}) }] })) } }))' < "$tmp/text" > "$c/settings.json"
    rm -rf "$c/volchan-code"; run --lang en --skip-plugins > "$tmp/out" && settings 'const all = Object.values(s.hooks).flat().flatMap(m => m.hooks.map(line)), count = r => all.filter(c => r.test(c)).length;
      assert.deepEqual([count(/\/hooks\/herdr-design-gate\.(sh|mjs)"?$/), count(/herdr-open-url"? --hook/)], [1, 1], all.join("\n")); assert(all.includes(gate))' && ! grep '^kept' "$tmp/out" || { echo "$text"; return 1; }
  done <<'CASES'
PreToolUse|Agent|sh "$HOME/work/hooks/herdr-design-gate.sh"|sh ~/work/hooks/herdr-design-gate.sh
PreToolUse|Agent|sh '/gone/.claude/hooks/herdr-design-gate.sh'|sh /gone/.claude/hooks/herdr-design-gate.sh|"$HOME"/.claude/hooks/herdr-design-gate.sh
PreToolUse|Agent|bash "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/hooks/herdr-design-gate.sh"|sh "$CLAUDE_CONFIG_DIR/hooks/herdr-design-gate.sh"
PostToolUse|Artifact|"$HOME/.config/herdr-app/bin/herdr-open-url" --hook|"C:/node 18/node.exe" "C:/x/herdr-open-url" --hook|~/bin/herdr-open-url --hook
CASES
  cat > "$tmp/text" <<'CASES'
sh ~/mine/hooks/herdr-design-gate.sh
sh "$DOTFILES/hooks/herdr-design-gate.sh"
sh "/srv/$TEAM/hooks/herdr-design-gate.sh"
run.sh /gone/hooks/herdr-design-gate.sh
true; sh /gone/hooks/herdr-design-gate.sh
sh /gone/run.sh /gone/hooks/herdr-design-gate.sh
echo x; herdr-open-url --hook
CASES
  node -e 'console.log(JSON.stringify({ hooks: { PreToolUse: require("fs").readFileSync(0, "utf8").trim().split("\n").map(command => ({ matcher: "Agent", hooks: [{ type: "command", command }] })) } }))' < "$tmp/text" > "$c/settings.json"
  rm -rf "$c/volchan-code"; run --skip-plugins && run --skip-plugins --take all && settings 'const mine = fs.readFileSync(dir + "/../../text", "utf8").trim().split("\n"), all = Object.values(s.hooks).flat().flatMap(m => m.hooks.map(line)); assert.equal(all.filter(c => !/close-stdin|volchan-new-version-notice|volchan-notify|volchan-secret-guard/.test(c)).length, 11, all.join("\n")); assert.deepEqual(all.slice(0, 7), mine)' || return 1
  # Dropping a double leaves the rest of the list, an empty group included.
  echo '{"hooks":{"PreToolUse":[{"matcher":"X","hooks":[]},{"matcher":"Agent","hooks":[{"type":"command","command":"sh ~/.claude/hooks/herdr-design-gate.sh"},{"type":"command","command":"sh ~/.claude/hooks/herdr-design-gate.sh"},{"type":"command","command":"mine"}]}]}}' > "$c/settings.json"
  run --skip-plugins && settings 'assert.deepEqual(s.hooks.PreToolUse.slice(0, 2).map(m => [m.matcher, m.hooks.map(line)]), [["X", []], ["Agent", [gate, "mine"]]])'
}
# The same on Windows, where no shell runs it. $1: prompt or agent.
quota_runs() {
  WHEN=$1 HOME="$h" USERPROFILE="$(home_as_node)" CLAUDE_CODE_ENTRYPOINT=cli STATUSLINE_REFRESH=1 settings 'const when = process.env.WHEN, { command, args } = Object.values(s.hooks).flat().flatMap(m => m.hooks).find(h => h.args?.at(-1) === when);
    const input = JSON.stringify({ session_id: "a", ...(when === "prompt" ? { hook_event_name: "UserPromptSubmit", prompt: "x" } : { hook_event_name: "PreToolUse", tool_name: "Agent", model: "claude-opus-5-6", tool_input: { model: "fable" } }) });
    process.exitCode = require("child_process").spawnSync(command, args, { input, stdio: ["pipe", "inherit", "inherit"] }).status'
}
# Runs a quota hook of $h as Claude Code does, by the shell $1, with no program on PATH, or with $from. $2: prompt or agent. $3: another name for node.
quota_says() {
  [ -z "$win_home" ] || { quota_runs "$2"; return; }
  local sh command input='{"session_id":"a","hook_event_name":"UserPromptSubmit","prompt":"x"}'; sh=$(command -v "$1") || return 1
  [ "$2" = prompt ] || input='{"session_id":"a","hook_event_name":"PreToolUse","tool_name":"Agent","model":"claude-opus-5-6","tool_input":{"model":"fable"}}'
  command=$(WHEN=$2 settings 'process.stdout.write(Object.values(s.hooks).flat().flatMap(m => m.hooks).find(h => h.command.endsWith(process.env.WHEN + " || exit 0")).command)') || return 1
  # Not a pipe: a hook that ends without reading, as without node, would fail the writer under pipefail. The status is the hook's.
  HOME="$h" USERPROFILE="$(cygpath -m "$h" 2>/dev/null || echo "$h")" PATH="${from-/none}" CLAUDE_CODE_ENTRYPOINT=cli STATUSLINE_REFRESH=1 "$sh" -c "${command/ node / ${3:-node} }" <<<"$input"
}
# The status line of $h measures 90% of the 5-hour quota, and the last refresh 90% of Fable's. STATUSLINE_REFRESH: it starts none.
measures() {
  rm -rf "$c/statusline-sessions"
  put statusline-sessions/quotas.json "$(node -p 'const now = Math.floor(Date.now() / 1000); JSON.stringify({ captured_at: now, model_scoped_captured_at: now, rate_limits: { model_scoped: [{ display_name: "Fable", used_percentage: 90, resets_at: now + 3600 }] } })')"
  node -p 'JSON.stringify({ session_id: "a", model: { id: "claude-opus-5-6" }, rate_limits: { five_hour: { used_percentage: 90, resets_at: Math.floor(Date.now() / 1000) + 3600 } } })' > "$tmp/input"
  HOME="$h" USERPROFILE="$(cygpath -m "$h" 2>/dev/null || echo "$h")" STATUSLINE_REFRESH=1 COLUMNS=100 bash "$c/statusline/statusline.sh" < "$tmp/input" > /dev/null
}
# A node of $h that only the PATH of the hook has. It says that it ran, unless Windows has the one that goes first.
local_node() { mkdir -p "$h/.local/bin"; printf '#!/bin/sh\n: > "$HOME/found"\nexec "%s" "$@"\n' "$(command -v node)" > "$h/.local/bin/node"; chmod +x "$h/.local/bin/node"; }
ran_node() { if [ -x "/c/Program Files/nodejs/node" ]; then [ ! -e "$h/found" ]; else [ -e "$h/found" ] && rm "$h/found"; fi; }
quota_hook() {
  new_home quota claude git; local_node
  echo '{"hooks":{"UserPromptSubmit":[{"hooks":[{"type":"command","command":"mine"}]}],"PreToolUse":[{"matcher":"Agent","hooks":[{"type":"command","command":"mine 2"}]},{"matcher":"Bash","hooks":[{"type":"command","command":"mine 3"}]}]}}' > "$c/settings.json"; tree start
  past 0b70be9 --lang en --skip-plugins && state before && run --skip-plugins > "$tmp/out" && grep -q '^note: settings of this setup added where you had none: hooks.quota-check.prompt, hooks.quota-check.agent'"$stdin$newer"'\. ' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # After theirs, in the order they gave them.
  settings 'const { UserPromptSubmit: prompt, PreToolUse: agent } = s.hooks;
    assert.deepEqual([...prompt, ...agent.filter(m => !m.hooks[0].if)].map(m => [m.matcher, m.hooks.map(line)]), [[undefined, ["mine"]], [undefined, [quota("prompt")]], ["Agent", ["mine 2"]], ["Bash", ["mine 3"]], ["Agent", [quota("agent")]]])' || return 1
  files > "$tmp/first"; run --skip-plugins > "$tmp/out" && unchanged first && ! grep -i setting "$tmp/out" && grep -q '"quota_hook": true' <<<"$(run --doctor)" && ! grep '"hooks\.' <<<"$(run --doctor)" || return 1
  cp -R "$h" "$tmp/quota kept"; state after && run --restore && same_state before && run --restore && same_state after && as_announced --uninstall && grep -q '^settings: removed.* hooks.quota-check.prompt, hooks.quota-check.agent' "$tmp/out" && same_tree start || return 1
  rm -rf "$h"; cp -R "$tmp/quota kept" "$h"
  local shell when shells="sh bash dash zsh" edit='h.command = h.command.replace("PATH=\"", "PATH=\"/mine:")'
  if [ -n "$win_home" ]; then
    shells="" edit='h.command = `node "${h.args[0]}" prompt`; delete h.args'
    measures && grep -q '"additionalContext":"5-hour quota: 90% used' <<<"$(quota_runs prompt 2>&1)" && grep -q '"permissionDecision":"ask".*Fable quota: 90% used' <<<"$(quota_runs agent 2>&1)" || { quota_runs prompt; return 1; }
  fi
  for shell in $shells; do
    command -v $shell > /dev/null || continue
    measures && grep -q '"additionalContext":"5-hour quota: 90% used' <<<"$(quota_says $shell prompt 2>&1)" && grep -q '"permissionDecision":"ask".*Fable quota: 90% used' <<<"$(quota_says $shell agent 2>&1)" && ran_node || { echo "$shell"; quota_says $shell prompt; return 1; }
    # An empty PATH is not the current folder.
    mkdir -p "$tmp/project"; printf '#!/bin/sh\n: > "$HOME/project"\n' > "$tmp/project/node"; chmod +x "$tmp/project/node"
    measures && grep -q '90% used' <<<"$(cd "$tmp/project" && from="" quota_says $shell prompt)" && [ ! -e "$h/project" ] || { echo "$shell, empty PATH"; return 1; }
    # Without node, or without the script, nothing is said and nothing waits.
    for when in prompt agent; do measures && [ -z "$(quota_says $shell $when no-such-node 2>/dev/null)" ] && quota_says $shell $when no-such-node 2>/dev/null || { echo "$shell, $when without node"; return 1; }; done
  done
  # On Windows, Claude Code itself goes on after a failure.
  [ -n "$win_home" ] || { mv "$c/hooks/quota-check.mjs" "$tmp/away"; for when in prompt agent; do quota_says sh $when > "$tmp/said" 2>/dev/null && [ ! -s "$tmp/said" ] || return 1; done; mv "$tmp/away" "$c/hooks/quota-check.mjs"; }
  # The command they changed stays, and goes with this setup.
  rm -rf "$h"; cp -R "$tmp/quota kept" "$h"
  edit_settings "const h = s.hooks.UserPromptSubmit[1].hooks[0]; $edit" && stays_after_updates && run --uninstall && same_tree start || return 1
  rm -rf "$h"; mv "$tmp/quota kept" "$h"
  # One they delete does not come back, unless they ask.
  edit_settings 's.hooks.UserPromptSubmit.pop()' && stays_after_updates && settings 'assert.equal(s.hooks.PreToolUse.filter(m => !m.hooks[0].if).length, 3)' && run --skip-plugins --take hooks.quota-check && settings 'assert.equal(s.hooks.UserPromptSubmit.length, 2)'
}
# With a status line of theirs there is nothing to read: the hook is not added, or stays silent. The same for a script of theirs with its name.
quota_hook_needs_line() {
  new_home noline claude git; echo '{"statusLine":{"type":"command","command":"mine"}}' > "$c/settings.json"; run --lang en --skip-plugins > "$tmp/out" && ! grep quota "$tmp/out" && settings 'assert(!others("SessionStart").length && !/quota-check/.test(JSON.stringify(s.hooks)))' && files > "$tmp/first" && run --skip-plugins && unchanged first || return 1
  run --skip-plugins --take hooks.quota-check > "$tmp/out" && grep -q '^note: the quota hook only comes with the status line' "$tmp/out" && unchanged first || return 1
  run --skip-plugins --take statusLine && settings 'assert(s.hooks.UserPromptSubmit && /quota-check.*agent/.test(JSON.stringify(s.hooks.PreToolUse)))' && edit_settings 's.statusLine.command = "mine"' && stays_after_updates && settings 'assert(s.hooks.UserPromptSubmit && s.hooks.PreToolUse)' || return 1
  local when; local_node; for when in prompt agent; do quota_says sh $when > "$tmp/said" 2>&1 && [ ! -s "$tmp/said" ] || { cat "$tmp/said"; return 1; }; done
  new_home noscript claude git; put hooks/quota-check.mjs mine; run --lang en --skip-plugins && settings 'assert(s.statusLine && !s.hooks?.UserPromptSubmit && !/quota-check/.test(JSON.stringify(s.hooks.PreToolUse)))' && run --skip-plugins --take hooks/quota-check.mjs && settings 'assert(s.hooks.UserPromptSubmit)' && run --uninstall && [ "$(cat "$c/hooks/quota-check.mjs")" = mine ] || return 1
  # The files of an old status line that they changed: nothing breaks.
  old_install 23fd41e && local_node && echo '// mine' >> "$c/statusline/lib.mjs" && run --skip-plugins && for when in prompt agent; do quota_says sh $when > "$tmp/said" 2>&1 && [ ! -s "$tmp/said" ] || { cat "$tmp/said"; return 1; }; done
}
# Added by an update after theirs, found by its command, and gone with this setup. Not on Windows.
stdin_hook() {
  new_home stdin claude git; local_node
  echo '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"mine"}]}]}}' > "$c/settings.json"; tree start
  past 0b70be9 --lang en --skip-plugins && run --skip-plugins || return 1
  [ -n "$stdin" ] || { settings 'assert.equal(others("SessionStart").length, 1)' && [ ! -e "$c/hooks/close-stdin.mjs" ] && grep -q '"stdin_hook": false' <<<"$(run --doctor)"; return; }
  files > "$tmp/first"; run --skip-plugins && unchanged first && grep -q '"stdin_hook": true' <<<"$(run --doctor)" || return 1
  local command; command=$(settings 'const [mine, ours, newer, ...rest] = s.hooks.SessionStart; assert(mine.hooks[0].command === "mine" && !("matcher" in ours) && newer.matcher === "startup" && !rest.length); process.stdout.write(ours.hooks[0].command)') || return 1
  HOME="$h" PATH=/none CLAUDE_ENV_FILE="$tmp/env" /bin/sh -c "$command" && ran_node && [ "$(cat "$tmp/env")" = 'exec </dev/null' ] || return 1
  HOME="$h" PATH=/none CLAUDE_ENV_FILE="$tmp/none" /bin/sh -c "${command/ node / no-such-node }" 2>/dev/null && [ ! -e "$tmp/none" ] || return 1
  cp -R "$h" "$tmp/stdin kept"; as_announced --uninstall && grep -q '^settings: removed.* hooks.close-stdin' "$tmp/out" && same_tree start || return 1
  rm -rf "$h"; cp -R "$tmp/stdin kept" "$h"
  edit_settings 's.hooks.SessionStart[1].hooks[0].command = s.hooks.SessionStart[1].hooks[0].command.replace("PATH=\"", "PATH=\"/mine:")' && stays_after_updates && run --uninstall && same_tree start || return 1
  rm -rf "$h"; mv "$tmp/stdin kept" "$h"
  edit_settings 's.hooks.SessionStart.splice(1, 1)' && stays_after_updates && run --skip-plugins --take hooks.close-stdin && settings 'assert.equal(s.hooks.SessionStart.length, 3)' || return 1
  # A script of theirs with its name does not run.
  new_home theirs claude git; put hooks/close-stdin.mjs mine; run --lang en --skip-plugins && settings 'assert.deepEqual(others("SessionStart"), [])'
}
# The install says that it asks GitHub. A script of theirs with a shorter name stays and does not run. The saved lookup goes with the rest.
new_version_hook() {
  new_home newer claude git; put hooks/new-version.mjs 'import fs from "node:fs"; fs.writeFileSync(new URL("../ran", import.meta.url), "");'; tree start
  run --lang en --skip-plugins > "$tmp/out" && says 'note: hooks.new-version asks GitHub at most once a day for a newer version of this setup. VOLCHAN_CODE_NO_VERSION_CHECK=1 under env in settings.json turns it off' || return 1
  run --skip-plugins > "$tmp/out" && ! grep 'asks GitHub' "$tmp/out" || return 1
  # A lookup of now: none starts.
  put statusline-sessions/new-version.json "$(node -p 'JSON.stringify({ captured_at: Math.floor(Date.now() / 1000), version: "9999.0.0" })')"
  HOME="$h" USERPROFILE="$(home_as_node)" CLAUDE_CODE_ENTRYPOINT=cli VOLCHAN_CODE_NO_VERSION_CHECK='' CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='' node "$c/hooks/volchan-new-version-notice.mjs" <<<'{"source":"startup"}' > "$tmp/out" &&
    grep -q 'Volchan code 9999.0.0 is available' "$tmp/out" && [ ! -e "$c/ran" ] || return 1
  run --uninstall && same_tree start
}
# An update adds it, it says what this terminal shows, and an uninstall takes only it. With a Notification hook of theirs, only on request.
notify_hook() {
  new_home notify claude git; local_node; echo '{"preferredNotifChannel":"auto","hooks":{"Stop":[{"hooks":[{"type":"command","command":"mine"}]}]}}' > "$c/settings.json"; tree start
  past 0b70be9 --lang fr --skip-plugins && run --skip-plugins > "$tmp/out" && grep -q 'hooks\.notify' "$tmp/out" && files > "$tmp/first" && run --skip-plugins && unchanged first || return 1
  settings 'const [{ matcher, hooks: [ours] }, ...rest] = s.hooks.Notification; assert(!rest.length && s.preferredNotifChannel === "auto"); assert.deepEqual(others("Stop").length, 1);
    for (const type of ["permission_prompt", "elicitation_dialog", "elicitation_url_dialog", "agent_needs_input", "quota_auto_resume_stale", "idle_prompt"]) assert(matcher.split("|").includes(type), type);
    for (const ev of ["Stop", "SubagentStop"]) assert(!/volchan-notify/.test(JSON.stringify(s.hooks[ev] ?? "")), ev);
    assert.equal(line(ours), withNode("hooks/volchan-notify.mjs") + (win ? "" : " || exit 0")); assert.equal(ours.timeout, 5)' || return 1
  if [ -z "$win_home" ]; then
    local command input='{"notification_type":"idle_prompt","message":"secret"}'; command=$(settings 'process.stdout.write(s.hooks.Notification[0].hooks[0].command)') || return 1
    HOME="$h" PATH=/none TMUX='' TERM=xterm TERM_PROGRAM=WezTerm /bin/sh -c "$command" <<<"$input" > "$tmp/said" && ran_node && grep -qF '777;notify;Claude Code;Claude a terminé' "$tmp/said" && ! grep secret "$tmp/said" || return 1
    HOME="$h" PATH=/none /bin/sh -c "${command/ node / no-such-node }" <<<"$input" > "$tmp/said" 2>/dev/null && [ ! -s "$tmp/said" ] || return 1
  fi
  as_announced --uninstall && grep -q '^settings: removed.* hooks.notify' "$tmp/out" && same_tree start || return 1
  # Deleted by the person: it stays away until they ask.
  run --lang en --skip-plugins && edit_settings 'delete s.hooks.Notification' && stays_after_updates && run --skip-plugins --take hooks.notify && settings 'assert.equal(s.hooks.Notification.length, 1)' || return 1
  local note='note: you have a hook of your own for Notification, so hooks.notify is not added: Claude would alert you twice. To add it, run ./install.sh --take hooks.notify'
  new_home alerted claude git; echo '{"hooks":{"Notification":[{"matcher":"","hooks":[{"type":"command","command":"mine"}]}]}}' > "$c/settings.json"; tree start
  run --lang en --skip-plugins > "$tmp/out" && says "$note" && settings 'assert.deepEqual(s.hooks.Notification, [{ matcher: "", hooks: [{ type: "command", command: "mine" }] }])' || return 1
  files > "$tmp/first"; run --skip-plugins > "$tmp/out" && unchanged first && ! grep 'hook of your own' "$tmp/out" || return 1
  run --skip-plugins --take hooks.notify && settings 'assert.deepEqual(s.hooks.Notification.map(m => m.hooks.length), [1, 1]); assert.equal(line(s.hooks.Notification[0].hooks[0]), "mine")' && run --uninstall && same_tree start
}
# An update adds it next to theirs, it asks before a commit with a key and lets a commit go without node, and an uninstall takes only it.
secret_guard() {
  new_home guard claude git; local_node; echo '{"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"mine"}]}]}}' > "$c/settings.json"; tree start
  past 0b70be9 --lang fr --skip-plugins && run --skip-plugins > "$tmp/out" && grep -q 'hooks\.secret-guard\.bash' "$tmp/out" && files > "$tmp/first" && run --skip-plugins && unchanged first || return 1
  settings 'const ours = s.hooks.PreToolUse.filter(m => /secret-guard/.test(JSON.stringify(m))); assert.deepEqual(s.hooks.PreToolUse[0], { matcher: "Bash", hooks: [{ type: "command", command: "mine" }] });
    assert.deepEqual(ours.map(m => [m.matcher, m.hooks.length, m.hooks[0].if, m.hooks[0].timeout, line(m.hooks[0])]), [["bash", "Bash"], ...(win ? [["powershell", "PowerShell"]] : [])].map(([word, tool]) => [tool, 1, `${tool}(git *)`, 5, `${withNode("hooks/volchan-secret-guard.mjs")} ${word}${win ? "" : " || exit 0"}`]))' || return 1
  if [ -z "$win_home" ]; then
    local command input; input=$(node -p 'JSON.stringify({ cwd: process.argv[1], tool_input: { command: "git commit -m x" } })' "$tmp/repo"); git init -q "$tmp/repo"; node -p '["gh", "p_"].join("") + "a1".repeat(18)' > "$tmp/repo/k.txt"; git -C "$tmp/repo" add k.txt
    command=$(settings 'process.stdout.write(s.hooks.PreToolUse.find(m => m.hooks[0].if).hooks[0].command)') || return 1
    HOME="$h" PATH=/none /bin/sh -c "PATH=\"\$HOME/.local/bin:/usr/bin:/bin\"; $command" <<<"$input" > "$tmp/said" && ran_node && grep -q '"ask".*Ce commit.*k\.txt:1 (clé GitHub)' "$tmp/said" && ! grep a1a1 "$tmp/said" || { cat "$tmp/said"; return 1; }
    HOME="$h" PATH=/none /bin/sh -c "${command/ node / no-such-node }" <<<"$input" > "$tmp/said" 2>/dev/null && [ ! -s "$tmp/said" ] || return 1
  fi
  as_announced --uninstall && grep -q '^settings: removed.* hooks.secret-guard.bash' "$tmp/out" && same_tree start || return 1
  # Deleted by the person: it stays away until they ask.
  run --lang en --skip-plugins && edit_settings 's.hooks.PreToolUse = s.hooks.PreToolUse.filter(m => !m.hooks[0].if)' && stays_after_updates && run --skip-plugins --take hooks.secret-guard && settings 'assert.equal(s.hooks.PreToolUse.filter(m => m.hooks[0].if).length, win ? 2 : 1)'
}
# However it is written, also from a Claude dir that was moved or copied. One of this Claude dir stays as it is written.
one_quota_hook() {
  new_home onequota claude git; mkdir -p "$h/work/hooks" "$h/work/statusline" "$h/mine/hooks"; touch "$h/work/hooks/quota-check.mjs" "$h/work/statusline/e-cadre.mjs" "$h/mine/hooks/quota-check.mjs"
  node -e 'const hooks = (...all) => all.map(command => ({ hooks: [{ type: "command", command }] }));
    console.log(JSON.stringify({ hooks: { UserPromptSubmit: hooks("node ~/mine/hooks/quota-check.mjs prompt", "true; node ~/.claude/hooks/quota-check.mjs prompt", "node ~/.claude/hooks/quota-check.mjs prompt", "node \"$HOME/work/hooks/quota-check.mjs\" prompt || exit 0"),
      PreToolUse: hooks("PATH=\"/x\" node \"/gone/.claude/hooks/quota-check.mjs\" agent || exit 0") } }))' > "$c/settings.json"
  run --lang en --skip-plugins && settings 'const all = ev => s.hooks[ev].filter(m => !m.hooks[0].if).flatMap(m => m.hooks.map(line));
    assert.deepEqual([all("UserPromptSubmit"), all("PreToolUse")], [["node ~/mine/hooks/quota-check.mjs prompt", "true; node ~/.claude/hooks/quota-check.mjs prompt", "node ~/.claude/hooks/quota-check.mjs prompt"], [quota("agent")]])'
}
# An update takes out the test that earlier versions installed, unless the person changed it: that does not stop the other files.
installs_no_test() {
  new_home notest claude git; run --lang en --skip-plugins && [ -z "$(find "$c" -name '*.test.mjs')" ] || return 1
  local v; for v in 23fd41e 0b70be9; do
    rm -rf "$h"; new_home "notest $v" claude git; past $v --lang en --skip-plugins && [ -e "$c/statusline/lib.test.mjs" ] && cp -R "$h" "$tmp/tests" || return 1
    run --skip-plugins > "$tmp/out" && says "remove: statusline/lib.test.mjs" && [ ! -e "$c/statusline/lib.test.mjs" ] || return 1
    rm -rf "$h"; mv "$tmp/tests" "$h"; echo '// mine' >> "$c/statusline/lib.test.mjs"; cp "$c/statusline/lib.test.mjs" "$tmp/mine.mjs"; run --skip-plugins > "$tmp/out" && same "$tmp/mine.mjs" "$c/statusline/lib.test.mjs" && same home/statusline/lib.mjs "$c/statusline/lib.mjs" && files > "$tmp/first" && run --skip-plugins && unchanged first && run --uninstall && same "$tmp/mine.mjs" "$c/statusline/lib.test.mjs" || return 1
  done
}
# herdr that goes and comes back is not the person's choice: its hook follows.
hook_follows_herdr() {
  new_home follows claude git; mkdir -p "$h/.config/herdr-app"; run --lang en --skip-plugins && rm -r "${h:?}/.config" && run --skip-plugins && settings 'assert.deepEqual(others("PreToolUse"), [])' || return 1
  mkdir -p "$h/.config/herdr-app"; run --skip-plugins && settings 'assert.equal(others("PreToolUse").length, 1); delete s.hooks; fs.writeFileSync(dir + "/settings.json", JSON.stringify(s))' && run --skip-plugins || return 1
  rm -r "${h:?}/.config"; run --skip-plugins; mkdir -p "$h/.config/herdr-app"; run --skip-plugins && settings 'assert(!s.hooks)'
}
# So do the settings that only its herdr-open-url needs. $1: a home with it, $2: the settings.json of the person.
with_open_url() { new_home "$1" claude git; mkdir -p "$h/.config/herdr-app/bin"; touch "$h/.config/herdr-app/bin/herdr-open-url"; chmod +x "$h/.config/herdr-app/bin/herdr-open-url"; printf '%s' "$2" > "$c/settings.json"; }
open_url_follows_herdr() {
  local left='note: herdr-open-url is no longer here, so the settings this setup had added for it are removed:' went='hooks.herdr-open-url, env.CLAUDE_CODE_ARTIFACT_AUTO_OPEN, env.PLANNOTATOR_BROWSER' own='{"env":{"MINE":"1"},"hooks":{"PostToolUse":[{"matcher":"Artifact","hooks":[{"type":"command","command":"mine"}]}]}}'
  with_open_url opens "$own"; tree start; run --lang en --skip-plugins && cp "$c/settings.json" "$tmp/with.json" && rm -r "${h:?}/.config" && files > "$tmp/before" && run --skip-plugins --dry-run > "$tmp/out" && unchanged before && says "$left $went. They come back with it" || return 1
  undoes && settings 'assert.deepEqual([s.env, s.hooks.PostToolUse], [{ MINE: "1" }, [{ matcher: "Artifact", hooks: [{ type: "command", command: "mine" }] }]])' || return 1
  files > "$tmp/first"; run --skip-plugins > "$tmp/out" && unchanged first && ! grep herdr "$tmp/out" && cp -R "$h" "$tmp/without herdr" && run --uninstall && same_tree start || return 1
  rm -rf "$h"; cp -R "$tmp/without herdr" "$h"; mkdir -p "$h/.config/herdr-app/bin"; touch "$h/.config/herdr-app/bin/herdr-open-url"
  run --skip-plugins && WITH="$tmp/with.json" settings 'const was = JSON.parse(fs.readFileSync(process.env.WITH, "utf8")); assert.deepEqual([s.env, s.hooks.PostToolUse], [was.env, was.hooks.PostToolUse])' || return 1
  # On the screen, in the two languages.
  rm -r "${h:?}/.config"; manifest 'm.speaks = "fr"'; both=2 asked - --skip-plugins > "$tmp/out" 2>&1 && grep -qE "^  Retiré: .*(3 réglages|hooks.herdr-open-url)" "$tmp/out" && grep -q "note : herdr-open-url n'est plus là" "$tmp/out" || { cat "$tmp/out"; return 1; }
  # Nothing of theirs: the group goes too.
  with_open_url alone '{}'; run --lang en --skip-plugins && rm -r "${h:?}/.config" && run --skip-plugins > "$tmp/out" && says "$left $went. They come back with it" && settings 'assert(!("env" in s) && !("PostToolUse" in s.hooks))' || return 1
  # What they changed stays, and a value that ours replaced is theirs again.
  with_open_url changed '{}'; run --lang en --skip-plugins && edit_settings 's.env = { CLAUDE_CODE_ARTIFACT_AUTO_OPEN: "1", PLANNOTATOR_BROWSER: "firefox" }; Object.assign(s.hooks.PostToolUse[0].hooks[0], { command: "~/mine/herdr-open-url --hook", args: undefined })' && rm "$h/.config/herdr-app/bin/herdr-open-url" && stays_after_updates || return 1
  with_open_url taken '{"env":{"PLANNOTATOR_BROWSER":"firefox"}}'; run --lang en --skip-plugins --take env && settings 'assert.notEqual(s.env.PLANNOTATOR_BROWSER, "firefox")' && rm -r "${h:?}/.config" && run --skip-plugins && settings 'assert.deepEqual(s.env, { PLANNOTATOR_BROWSER: "firefox" })' || return 1
  # Elsewhere on the PATH, they follow it. Where this run does not look, they stay.
  with_open_url moved '{}'; run --lang en --skip-plugins && mkdir "$h/other" && mv "$h/.config/herdr-app/bin/herdr-open-url" "$h/other/" && rm -r "${h:?}/.config" && run_with_path "$h/other:$h/bin:/usr/bin:/bin" --skip-plugins > "$tmp/out" && ! grep 'no longer here' "$tmp/out" || return 1
  settings 'assert.equal(s.env.CLAUDE_CODE_ARTIFACT_AUTO_OPEN, "0"); assert(s.env.PLANNOTATOR_BROWSER.includes("/other/herdr-open-url") && line(s.hooks.PostToolUse[0].hooks[0]).includes("/other/herdr-open-url"))' && stays_after_updates || return 1
  # Also without the hook, which they deleted.
  edit_settings 'delete s.hooks.PostToolUse' && stays_after_updates || return 1
  # A null of theirs stays one.
  with_open_url null '{"hooks":null}'; run --lang en --skip-plugins && rm -r "${h:?}/.config" && run --skip-plugins && settings 'assert(!("env" in s)); assert.strictEqual(s.hooks, null)'
}
# Nothing of rtk is in the Claude dir, but for the backups.
has_no_rtk() { ! grep -i rtk "$c/settings.json" "$c/volchan-code/manifest.json" && [ -z "$(cd "$c" && find . -iname '*rtk*' ! -path './volchan-code/backups/*')" ]; }
adds_no_rtk() {
  local program option; for program in jq rtk; do
    new_home "plain ${#program}" claude git $program; mkdir -p "$h/.config/herdr-app"
    run --lang en --skip-plugins --dry-run > "$tmp/out" && ! grep -i rtk "$tmp/out" && run --lang en --skip-plugins --replace > "$tmp/out" && ! grep -i rtk "$tmp/out" && has_no_rtk && run --doctor > "$tmp/out" && ! grep -i rtk "$tmp/out" || return 1
    for option in hooks.rtk rules/volchan-code-rtk.md; do run --skip-plugins --take $option > "$tmp/out" 2>&1; [ $? = 1 ] && [ "$(grep -io rtk "$tmp/out" | wc -l | tr -d ' ')" = 1 ] || { cat "$tmp/out"; return 1; }; done
  done
}
# From each version, with rtk still there or not: the hook and the guide go once, and an rtk that the person adds later stays.
removes_old_rtk() {
  local v gone line="note: this setup no longer adds rtk, so the hook and guide it had added are removed. An rtk you set up yourself stays"
  for v in 23fd41e 1dd6ac1 b289531 b9fef33 ea3b65e fbdcf1f 574d8b3 1326d5b; do for gone in "" 1; do
    # The second run of it leaves a copy with the hook of the first.
    old_install $v && past $v --lang en --skip-plugins && grep -q 'rtk hook claude' "$c/settings.json" && [ -n "$(find "$c" -iname '*rtk*.md')" ] && tree old || return 1
    [ -z "$gone" ] || rm "${h:?}/bin/rtk"
    run --skip-plugins --dry-run > "$tmp/out" && says "$line" && run --skip-plugins > "$tmp/out" && says "$line" && has_no_rtk && settings 'assert.deepEqual(others("PreToolUse"), [])' || { echo "$v $gone"; cat "$tmp/out"; return 1; }
    files > "$tmp/first"; run --skip-plugins > "$tmp/out" && unchanged first && ! grep -i rtk "$tmp/out" || { echo "$v $gone, again"; return 1; }
    run --restore && same_tree old && run --restore && has_no_rtk || { echo "$v $gone, restored"; return 1; }
    edit_settings 's.hooks = { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "rtk hook claude" }] }] }'; put CLAUDE.md '@RTK.md'; git show b9fef33:home/RTK.md > "$c/RTK.md"
    stays_after_updates && run --uninstall > "$tmp/out" && settings 'assert.equal(s.hooks.PreToolUse[0].hooks[0].command, "rtk hook claude")' && [ -e "$c/RTK.md" ] && [ "$(cat "$c/CLAUDE.md")" = @RTK.md ] || { echo "$v $gone, then theirs"; cat "$tmp/out"; return 1; }
  done; done
}
# Updated or not, an uninstall gives the starting folder back. These versions name a backup to the second: two in the same one
# would write over the first.
uninstalls_old_rtk() {
  local v update; for v in fbdcf1f 574d8b3 1326d5b; do for update in "" 1; do
    new_home "oldhook $v$update" claude git rtk; echo '{"theme":"dark"}' > "$c/settings.json"; tree start; past $v --lang en --skip-plugins && sleep 1 && past $v --lang fr --skip-plugins || return 1
    [ -z "$update" ] || run --skip-plugins || return 1
    state installed; as_announced --uninstall && same_tree start && run --restore && same_state installed || { echo "$v $update"; cat "$tmp/out"; return 1; }
  done; done
}
# A guide the person changed stays, under both names, with a copy in the backup. Without a record, one nobody changed is known.
keeps_changed_rtk_guide() {
  local v guide update state; for v in 574d8b3 1326d5b; do
    state=volchan-code; [ $v = 1326d5b ] || state=claude-setup
    guide=rules/$state-rtk.md; old_install $v && echo mine >> "$c/$guide" && cp "$c/$guide" "$tmp/mine.md" || return 1
    for update in "" "" --replace; do run --skip-plugins $update > "$tmp/out" && says "kept: $guide, which you changed" && same "$tmp/mine.md" "$c/$guide" && ! grep 'rtk hook claude' "$c/settings.json" || { echo "$v"; cat "$tmp/out"; return 1; }; done
    same "$tmp/mine.md" "$(ls -d "$c/volchan-code/backups/2"* | head -n 1)/$guide" && run --uninstall > "$tmp/out" && says "kept: $guide, which you changed" && same "$tmp/mine.md" "$c/$guide" || return 1
    old_install $v && rm "${c:?}/$state/manifest.json" "${c:?}/$state/theirs.json" && run --skip-plugins > "$tmp/out" && says "remove: $guide" && has_no_rtk || { echo "$v without a record"; return 1; }
  done
}
# An rtk that the person set up before, however it is written: new, with an older version that left it alone, or with one that
# put its own command in its place.
keeps_their_rtk() {
  local v first='assert.equal(s.hooks.PreToolUse[0].hooks[0].command, "rtk hook claude")' own='assert.deepEqual(s.hooks.PreToolUse.find(m => m.matcher === "Bash").hooks, [{ type: "command", command: process.env.RTK, timeout: 7 }, { type: "command", command: "mine" }])'
  while IFS= read -r RTK; do
    export RTK
    for v in "" 574d8b3 1326d5b taken; do
      rm -rf "${tmp:?}/theirhook home"; new_home theirhook claude git rtk; git show b9fef33:home/RTK.md > "$c/RTK.md"; put CLAUDE.md '@RTK.md'
      node -e 'console.log(JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: process.env.RTK, timeout: 7 }, { type: "command", command: "mine" }] }] } }))' > "$c/settings.json"; tree start
      case $v in "") ;; taken) past 1326d5b --lang en --skip-plugins --take all && grep -q '"rtk hook claude"' "$c/settings.json" || return 1 ;; *) past $v --lang en --skip-plugins || return 1 ;; esac
      run --lang en --skip-plugins && settings "$own" && run --skip-plugins --replace > "$tmp/out" && ! grep -i rtk "$tmp/out" && settings "$own" && [ -e "$c/RTK.md" ] && [ "$(cat "$c/CLAUDE.md")" = @RTK.md ] || { cat "$tmp/out" "$c/settings.json"; echo "$v: $RTK"; return 1; }
      run --uninstall && same_tree start || { echo "$v: $RTK, uninstalled"; return 1; }
    done
  done <<'CASES'
rtk hook claude
/opt/bin/rtk hook claude
"/opt/my bin/rtk" hook claude
~/bin/rtk.exe hook claude
CASES
  # An older install without a record, where a copy of the first settings.json says that it was theirs.
  for v in 23fd41e b289531; do
    new_home "theirolder $v" claude git rtk; echo '{"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"rtk hook claude"}]}]}}' > "$c/settings.json"
    past $v --lang en --skip-plugins && sleep 1 && past $v --lang fr --skip-plugins && keep_home older && run --uninstall && settings "$first" && back_home older && run --skip-plugins && settings "$first" && run --skip-plugins && settings "$first" && run --uninstall && settings "$first" || { echo "$v: theirs before"; return 1; }
  done
  # Theirs next to the one of this setup.
  old_install 1326d5b && edit_settings 's.hooks.PreToolUse.push({ matcher: "Bash", hooks: [{ type: "command", command: "/opt/rtk hook claude" }, { type: "command", command: "rtk hook claude | tee log" }] })' && run --skip-plugins &&
    settings 'assert.deepEqual(others("PreToolUse").flatMap(m => m.hooks.map(h => h.command)), ["/opt/rtk hook claude", "rtk hook claude | tee log"])' || return 1
  # The RTK.md of rtk's own installer, alone: also without this setup, and once its record is gone.
  new_home theirguide claude git; git show b9fef33:home/RTK.md > "$c/RTK.md"; tree start
  for v in --uninstall "--lang en" --skip-plugins --uninstall --uninstall --skip-plugins --restore --restore --restore; do
    # shellcheck disable=SC2086 # An option and its value.
    case $v in --lang*) run $v --skip-plugins ;; *) run $v ;; esac > "$tmp/out" && [ -e "$c/RTK.md" ] && ! grep 'earlier version' "$tmp/out" || { echo "RTK.md after $v"; cat "$tmp/out"; return 1; }
  done
  run --uninstall && same_tree start || return 1
  # An older version replaced the CLAUDE.md that imports it: both are back after an uninstall, updated or not.
  local update; for update in "" 1; do
    new_home "theirimport $update" claude git rtk; git show b9fef33:home/RTK.md > "$c/RTK.md"; put CLAUDE.md '@RTK.md'; past b9fef33 --lang en --skip-plugins && [ "$(cat "$c/CLAUDE.md")" != @RTK.md ] || return 1
    [ -z "$update" ] || run --skip-plugins || return 1
    run --uninstall && [ "$(cat "$c/CLAUDE.md")" = @RTK.md ] && [ -e "$c/RTK.md" ] || { echo "import, $update"; return 1; }
  done
}
# What a manifest claims about something this setup does not write, or that is not there, changes nothing.
ignores_false_claims() {
  new_home claims claude git; echo '{"mine":"x","theme":"x","tui":null,"env":{"MINE":"x"},"statusLine":{"type":"command","command":"mine"},"permissions":{"deny":["x"]},"hooks":{"Stop":[{"hooks":[{"type":"command","command":"mine"}]}]}}' > "$c/settings.json"
  run --lang en --skip-plugins && cp "$c/settings.json" "$tmp/mine.json" || return 1
  manifest 'for (const k of ["mine", "theme.x", "env.MINE", "permissions.deny", "permissions", "hooks.mine", "hooks.Stop", "constructor", "__proto__"]) Object.defineProperty(m.settings, k, { value: { wrote: "x" }, enumerable: true });
    m.settings.theme = { wrote: "y" }; m.settings.tui = { wrote: null }; m.settings.statusLine = m.settings["hooks.Stop"] = { wrote: "mine" }; m.settings.model = "x"; m.plugins = { "__proto__": 1, x: null }; m.marketplaces = [1, null, "x", "__proto__"]' &&
    run --skip-plugins && same "$tmp/mine.json" "$c/settings.json" || return 1
  local text; for text in '[]' null '"x"' '{"model":null,"tui":[],"theme":{"wrote":{}},"statusLine":1}'; do
    TEXT=$text manifest 'm.settings = m.plugins = m.marketplaces = JSON.parse(process.env.TEXT)' && run --skip-plugins && same "$tmp/mine.json" "$c/settings.json" || return 1
  done
}
# The settings of an install from before the manifest held them: kept, not claimed, and then the same rules.
updates_older_settings() {
  local v rule="WebFetch(domain:github.com)"
  for v in 23fd41e 1dd6ac1 b289531 b9fef33 ea3b65e; do
    old_install $v && edit_settings 's.model = "secret-value"; s.env.MINE = "x"; delete s.theme; ((s.hooks ??= {}).PreToolUse ??= []).some(m => m.hooks[0].command === "rtk hook claude") || s.hooks.PreToolUse.push({ matcher: "Bash", hooks: [{ type: "command", command: "rtk hook claude" }] })' && edit_settings "const p = s.permissions ??= {}; p.allow = [...new Set([...p.allow ?? [], '$rule', 'Bash(mine *)'])]" && cp "$c/settings.json" "$tmp/mine.json" || return 1
    cp "$c/claude-setup/manifest.json" "$tmp/old-manifest.json" 2>/dev/null
    # What is left of the old CLAUDE.md does not matter to recognise the install.
    case $v in 1dd6ac1|b9fef33) echo mine >> "$c/CLAUDE.md" ;; *) rm -f "$c/CLAUDE.md" ;; esac
    run --skip-plugins > "$tmp/out" && grep -q '^note: settings of this setup added where you had none: .*theme=auto' "$tmp/out" && says "kept: your own model. To take the value of this setup, run ./install.sh --take model" && ! grep secret-value "$tmp/out" "$c/volchan-code/manifest.json" || { cat "$tmp/out"; return 1; }
    settings 'assert(s.model === "secret-value" && s.env.MINE === "x" && s.effortLevel === "medium"); assert(!JSON.stringify(s.hooks).includes("rtk"))' && manifest 'const { deepEqual } = require("assert"); deepEqual([m.settings.model, m.settings.effortLevel, m.settings.statusLine, m.settings["hooks.rtk"], m.settings.theme], [{}, {}, process.platform === "win32" ? { wrote: `node "${dir}/statusline/e-cadre.mjs"` } : {}, undefined, { wrote: "auto" }])' || return 1
    if [ $v = ea3b65e ]; then same "$tmp/mine.json" "$c/volchan-code/backups/2"*/settings.json && OLD="$tmp/old-manifest.json" manifest 'for (const f in JSON.parse(fs.readFileSync(process.env.OLD, "utf8")).files) { if (/rtk|\.test\.|^commands\/|^skills\/create-orchestrator\/\w+\/|herdr-showcase|hud\/(config-reader|debug)\.js/.test(f)) continue; const now = f.replace("claude-setup", "volchan-code"); require("assert").equal(m.files[now], hash(fs.readFileSync(dir + "/" + now)), f); }'; else same "$tmp/mine.json" "$c/volchan-code/backups/original/settings.json"; fi || return 1
    # The rules of the older versions go once. ea3b65e had removed them: there, and later on, they are the person's.
    if [ $v = ea3b65e ]; then ! grep '^removed the permission' "$tmp/out"; else grep -q "^removed the permission rules .*$rule" "$tmp/out" && settings 'assert.deepEqual(s.permissions.allow, ["Bash(mine *)"])'; fi || return 1
    edit_settings "delete s.theme; delete s.effortLevel; delete s.statusLine; delete s.hooks; s.permissions = { allow: ['$rule'] }" && stays_after_updates || return 1
  done
  # The original state is saved whole, even when only files change.
  old_install b9fef33 && edit_settings 'delete s.hooks' && cp "$c/settings.json" "$tmp/mine.json" && run --skip-plugins && edit_settings 'delete s.permissions; delete s.hooks' && MINE="$tmp/mine.json" settings 'const mine = JSON.parse(fs.readFileSync(process.env.MINE, "utf8")); if (win) mine.statusLine.command = bar; assert.deepEqual(s, mine)' && same "$tmp/mine.json" "$c/volchan-code/backups/original/settings.json"
}
# The source of the marketplace $1, as shipped, and its commit.
source_of() { node -p 'JSON.parse(require("fs").readFileSync("setup/settings.json", "utf8")).marketplaces[process.argv[1]]' "$1"; }
pin_of() { local s; s=$(source_of "$1"); echo "${s#*#}"; }
# A claude that keeps the state of its plugins in the same files as the real one. Git Bash does not convert a path with a quote for
# node, which takes its home from USERPROFILE: some checks call this with HOME only.
plugin_claude() {
  cat > "$h/claude.js" <<JS
const fs = require("fs"), dir = process.env.CLAUDE_CONFIG_DIR || require("os").homedir() + "/.claude", sources = $(node -p 'JSON.stringify({ "claude-hud": "jarrodwatts/claude-hud", ...JSON.parse(require("fs").readFileSync("setup/settings.json", "utf8")).marketplaces })');
const [, verb, name, source] = process.argv.slice(2), marketplace = name?.split("@")[1], load = (f, v) => { try { return JSON.parse(fs.readFileSync(dir + f, "utf8")); } catch { return v; } }, save = (f, v) => fs.writeFileSync(dir + f, JSON.stringify(v));
fs.mkdirSync(dir + "/plugins", { recursive: true });
const s = load("/settings.json", {}), i = load("/plugins/installed_plugins.json", { version: 2, plugins: {} }), k = load("/plugins/known_marketplaces.json", {});
s.enabledPlugins ??= {};
if (verb === "marketplace" && name === "remove") { delete k[source]; delete s.extraKnownMarketplaces?.[source]; for (const p in i.plugins) if (p.endsWith("@" + source)) { delete i.plugins[p]; delete s.enabledPlugins[p]; } }
else if (verb === "marketplace" && name === "add") {
  const [repo, ref] = source.split("#"), n = Object.keys(sources).find(n => sources[n].split("#")[0] === repo), was = s.extraKnownMarketplaces?.[n]?.source, now = { source: "github", repo, ...(ref ? { ref } : {}) };
  if (was && was.ref !== ref) { console.error('Cannot add marketplace "' + n + '": its source doesn\'t match its extraKnownMarketplaces entry in user or managed settings'); process.exit(1); }
  k[n] = { source: now, installLocation: dir + "/plugins/marketplaces/" + n }; s.extraKnownMarketplaces = { ...s.extraKnownMarketplaces, [n]: { source: now } };
  // The skills of plannotator, as in its repository: their text says the commit.
  if (n === "plannotator") for (const [folder, names] of [["claude", ["review"]], ["core", ["review", "annotate", "last", "inbox"]], ["extra", ["compound", "setup-goal", "visual-explainer"]]]) for (const name of names) {
    const to = k[n].installLocation + "/apps/skills/" + folder + "/plannotator-" + name;
    fs.mkdirSync(to + "/references", { recursive: true });
    fs.writeFileSync(to + "/SKILL.md", "---\\nname: plannotator-" + name + "\\ndisable-model-invocation: true\\n" + (folder === "claude" ? "allowed-tools: Bash(plannotator:*)\\n" : "") + "---\\n\\n" + ref + "\\ndisable-model-invocation: true\\n");
    fs.writeFileSync(to + "/SKILL.test.ts", "test"); fs.writeFileSync(to + "/references/more.md", "more");
  }
}
// Before 2.1.358, an update leaves alone a plugin whose version did not change: here, that is ponytail.
const at = { scope: "user", gitCommitSha: k[marketplace]?.source?.ref ?? "head" };
if (verb === "update" && name !== "ponytail@ponytail") i.plugins[name] = [at];
if (verb === "install") { s.enabledPlugins[name] = true; i.plugins[name] = [...(i.plugins[name] ?? []).filter(e => e.scope !== "user"), ...((i.plugins[name] ?? []).filter(e => e.scope === "user").concat(at).slice(0, 1))]; }
if (verb === "uninstall") { delete s.enabledPlugins[name]; delete i.plugins[name]; }
save("/settings.json", s); save("/plugins/installed_plugins.json", i); save("/plugins/known_marketplaces.json", k);
JS
  failing_claude "${1:-}"'
USERPROFILE=$(cygpath -m "$HOME" 2>/dev/null || echo "$HOME") node "$(cygpath -m "$HOME/claude.js" 2>/dev/null || echo "$HOME/claude.js")" "$@"'
}
keeps_plugin_choices() {
  new_home choice claude git; plugin_claude 'case "$*" in *frontend-design@*) echo "fatal: broken"; exit 1 ;; esac'
  # On, off, in a marketplace of theirs, and on but not on this machine.
  echo '{"enabledPlugins":{"caveman@caveman":true,"ponytail@ponytail":false,"claude-hud@claude-hud":false,"x@y":true,"ruby-lsp@claude-plugins-official":true}}' > "$c/settings.json"
  put plugins/installed_plugins.json '{"version":2,"plugins":{"caveman@caveman":[{"scope":"user"}],"i-have-adhd@i-have-adhd":[{"scope":"project"}]}}'; put plugins/known_marketplaces.json '{"plannotator":{}}'
  run --lang en --dry-run > "$tmp/out" && says "marketplaces: claude-plugins-official, plannotator, claude-code-workflows, i-have-adhd" && ! grep -E '^plugins: .*(caveman|ponytail|claude-hud@)' "$tmp/out" || return 1
  local planned; planned=$(sed -n 's/^plugins: //p' "$tmp/out")
  run > "$tmp/out"; [ $? = 1 ] && [ "$(sed -n 's/^claude plugin install \(.*\) --scope user$/\1/p' "$h/calls" | awk '!seen[$0]++' | paste -sd, - | sed 's/,/, /g')" = "$planned" ] && [ "$(calls 'marketplace add') $(calls 'install frontend-design')" = "4 2" ] || return 1
  settings 'const { deepEqual } = assert, p = s.enabledPlugins; deepEqual([p["ponytail@ponytail"], p["claude-hud@claude-hud"], p["caveman@caveman"], p["x@y"], p["plannotator@plannotator"]], [false, false, true, true, true])' || return 1
  # The record holds what was not there before, and only that.
  manifest 'const { deepEqual } = require("assert"), p = m.plugins; deepEqual([p["caveman@caveman"], p["ponytail@ponytail"], p["plannotator@plannotator"], p["i-have-adhd@i-have-adhd"], p["frontend-design@claude-plugins-official"], p["x@y"], p["ruby-lsp@claude-plugins-official"]], [{}, {}, { added: true }, { added: true }, undefined, undefined, {}]);
    deepEqual(m.marketplaces, ["claude-plugins-official", "claude-code-workflows", "i-have-adhd"])' || return 1
  # The one that failed is tried again, alone. The one uninstalled is not, and the note says it once.
  rm "$h/calls"; plugin_claude; (export HOME="$h"; PATH="$h/bin:$PATH"; claude plugin uninstall plannotator@plannotator); rm "$h/calls"
  run > "$tmp/out" && says "note: not installed again, since you uninstalled them: plannotator@plannotator. To get one back, run claude plugin install <name>" &&
    [ "$(cat "$h/calls")" = "claude plugin marketplace add anthropics/claude-plugins-official
claude plugin install frontend-design@claude-plugins-official --scope user" ] || { cat "$tmp/out" "$h/calls"; return 1; }
  rm "$h/calls"; files > "$tmp/first"; run --replace > "$tmp/out" && unchanged first && ! grep 'uninstalled' "$tmp/out" && [ ! -e "$h/calls" ] || return 1
  # The marketplace goes with its plugins, and the note names it.
  (export HOME="$h"; PATH="$h/bin:$PATH"; claude plugin marketplace remove i-have-adhd); rm "$h/calls"
  run > "$tmp/out" && says "note: not installed again, since you uninstalled them: i-have-adhd@i-have-adhd. To get one back, run claude plugin marketplace add $(source_of i-have-adhd), then claude plugin install <name>" && [ ! -e "$h/calls" ] &&
    manifest 'require("assert").deepEqual(m.marketplaces, ["claude-plugins-official", "claude-code-workflows"])' || return 1
  # Turned off later: still what this setup installed.
  edit_settings 's.enabledPlugins["frontend-design@claude-plugins-official"] = false'; files > "$tmp/first"; run && unchanged first && [ ! -e "$h/calls" ] && manifest 'require("assert").deepEqual(m.plugins["frontend-design@claude-plugins-official"], { added: true })' || return 1
  # Without settings.json all starts again, and what was already on this machine is still not this setup's.
  rm "$c/settings.json"; run > "$tmp/out" && ! grep 'uninstalled' "$tmp/out" && manifest 'const p = m.plugins; require("assert").deepEqual([p["caveman@caveman"], p["frontend-design@claude-plugins-official"], p["plannotator@plannotator"]], [{}, { added: true }, { added: true }])' || return 1
  rm "$c/settings.json" "$h/calls"; run --skip-plugins && run > "$tmp/out" && ! grep 'uninstalled' "$tmp/out" && [ "$(calls install)" = 31 ] || { grep -c . "$h/calls"; calls install; tail -40 "$h/calls"; return 1; }
}
# An install of the last version without pins, with an option of a plugin, one turned off and one of the marketplace that is theirs.
unpinned_install() {
  new_home "$1" claude git; plugin_claude; past 0b70be9 --lang en > "$tmp/out" || return 1
  edit_settings 's.pluginConfigs = { "ponytail@ponytail": { options: { ledger: false } } }; s.enabledPlugins["claude-hud@claude-hud"] = s.enabledPlugins["ponytail@ponytail"] = false' &&
    rm "$h/calls" && plugins_as "$tmp/unpinned"
}
# What Claude Code knows of the plugins, in the file $1.
plugins_as() { settings 'const load = f => JSON.parse(fs.readFileSync(`${dir}/plugins/${f}.json`, "utf8"));
  console.log(JSON.stringify([s.enabledPlugins, s.extraKnownMarketplaces, s.pluginConfigs, load("known_marketplaces"), load("installed_plugins")], null, 1))' > "$1"; }
# $1: what to assert, with `at` the commit of a plugin, `ref` that of a marketplace in both files, and the shipped `pins`.
plugin_state() { settings 'const load = f => JSON.parse(fs.readFileSync(`${dir}/plugins/${f}.json`, "utf8")), i = load("installed_plugins").plugins, k = load("known_marketplaces"), shipped = JSON.parse(fs.readFileSync("setup/settings.json", "utf8")),
  pins = Object.fromEntries(Object.entries(shipped.marketplaces).map(([m, from]) => [m, from.split("#")[1]])), at = p => i[p]?.[0].gitCommitSha, ref = m => { assert.deepEqual(s.extraKnownMarketplaces[m].source, k[m].source); return k[m].source.ref; };'"$1"; }
all_pinned='for (const m in pins) assert.equal(ref(m), pins[m], m); for (const p of [...shipped.plugins, "conductor@claude-code-workflows"]) { const m = p.split("@")[1]; assert(i[p].length === 1 && (!pins[m] || at(p) === pins[m]), p); }'
shipped_pins() { node -e 'const assert = require("assert"), s = JSON.parse(require("fs").readFileSync("setup/settings.json", "utf8"));
  for (const [m, from] of Object.entries(s.marketplaces)) assert.equal(/^[\w.-]+\/[\w.-]+#[0-9a-f]{40}$/.test(from), m !== "claude-plugins-official", from);
  const [[release, hashes], ...more] = Object.entries(s.plannotatorCli), all = Object.values(hashes);
  assert(/^v\d+\.\d+\.\d+$/.test(release) && !more.length); assert.equal(Object.keys(hashes).join(), ["darwin", "linux"].flatMap(os => ["arm64", "x64"].map(cpu => `${os}-${cpu}`)).concat("win32-arm64.exe", "win32-x64.exe").join());
  assert(new Set(all).size === 6 && all.every(hash => /^[0-9a-f]{64}$/.test(hash))); assert.equal(s.plugins.length, 31)'; }
updates_to_pins() {
  unpinned_install pins || return 1
  run --dry-run > "$tmp/out" && grep -q '^plugins to bring to the commits this setup reviewed: caveman@caveman, ponytail@ponytail, ' "$tmp/out" && [ ! -e "$h/calls" ] && plugins_as "$tmp/now" && same "$tmp/unpinned" "$tmp/now" || return 1
  run > "$tmp/out" && says "plugins: now at the commits this setup reviewed: caveman, ponytail, plannotator, claude-code-workflows, i-have-adhd (29 updated)" && grep -qx 'plugin typescript-lsp@claude-plugins-official' "$tmp/out" && grep -qF '. No longer reviewed here, these follow their source: claude-hud@claude-hud. To remove one, run' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # What the person chose stays, and so does a plugin this setup no longer has.
  plugin_state "$all_pinned"' assert.deepEqual([s.pluginConfigs, ...["ponytail@ponytail", "claude-hud@claude-hud", "conductor@claude-code-workflows"].map(p => s.enabledPlugins[p])], [{ "ponytail@ponytail": { options: { ledger: false } } }, false, false, true])' || return 1
  rm "$h"/calls*; files > "$tmp/first"; run > "$tmp/out" && unchanged first && [ -z "$(ls "$h"/calls* 2>/dev/null)" ] && ! grep '^plugin' "$tmp/out" || return 1
  # The next pin is followed too, but not by a marketplace that the person took off the last one.
  next_version 's.marketplaces.caveman = s.marketplaces.caveman.replace(/#.*/, "#" + "a".repeat(40)); s.marketplaces["i-have-adhd"] = s.marketplaces["i-have-adhd"].replace(/#.*/, "#" + "b".repeat(40))'
  edit_settings 'delete s.extraKnownMarketplaces["i-have-adhd"].source.ref'
  run_next > "$tmp/out" && says "plugins: now at the commits this setup reviewed: caveman (1 updated)" && says "kept: your own marketplaces, not at a commit this setup reviewed: i-have-adhd" && [ "$(grep -c . "$h/calls")" = 2 ] &&
    plugin_state 'assert.deepEqual([ref("caveman"), at("caveman@caveman"), at("i-have-adhd@i-have-adhd")], ["a".repeat(40), "a".repeat(40), pins["i-have-adhd"]])' || { cat "$tmp/out" "$h/calls"; return 1; }
  # Uninstalled with the rest, conductor included.
  run_next --uninstall > "$tmp/out" && settings 'assert(!Object.values(s.enabledPlugins ?? {}).length)'
}
# A failure, in the marketplace or in the plugin, leaves what was there.
keeps_plugins_on_failure() {
  unpinned_install broken; plugin_claude 'case "$*" in *" marketplace "*) echo "fatal: unable to access"; exit 1 ;; esac'
  run > "$tmp/out"; [ $? = 1 ] && grep -q '^not installed: the network looks down' "$tmp/out" && says "  caveman: fatal: unable to access (the version you had stays)" && plugins_as "$tmp/now" && same "$tmp/unpinned" "$tmp/now" || { cat "$tmp/out"; diff "$tmp/unpinned" "$tmp/now"; return 1; }
  plugin_claude 'case "$*" in *" install ponytail"*) echo "fatal: no space left"; exit 1 ;; esac'
  run > "$tmp/out"; [ $? = 1 ] && says "  ponytail@ponytail: fatal: no space left (the version you had stays)" && plugin_state 'assert.deepEqual([at("ponytail@ponytail"), s.enabledPlugins["ponytail@ponytail"], !!s.pluginConfigs["ponytail@ponytail"], at("caveman@caveman")], ["head", false, true, pins.caveman])' || { cat "$tmp/out"; return 1; }
  rm "$h/calls"; plugin_claude; run > "$tmp/out" && plugin_state "$all_pinned" && [ "$(cat "$h/calls")" = "claude plugin update ponytail@ponytail --scope user
claude plugin install ponytail@ponytail --scope user" ] || return 1
  # The record of Claude Code in a format of a later version is not touched.
  unpinned_install format; plugin_claude; node -e 'const fs = require("fs"), f = process.argv[1], i = JSON.parse(fs.readFileSync(f)); i.version = 3; fs.writeFileSync(f, JSON.stringify(i))' "$c/plugins/installed_plugins.json"
  run > "$tmp/out"; [ $? = 1 ] && says "  ponytail@ponytail: Claude Code left it at another commit, update Claude Code (the version you had stays)" && [ "$(calls 'install ponytail')" = 0 ] && plugin_state 'assert.deepEqual([at("ponytail@ponytail"), at("caveman@caveman")], ["head", pins.caveman])' || { cat "$tmp/out"; return 1; }
}
# Before 2.1.324, Claude Code cannot add a marketplace at a commit: nothing is installed without one.
asks_for_newer_claude() {
  new_home oldclaude claude git; plugin_claude; echo "2.1.323 (Claude Code)" > "$h/version"
  run --lang en --dry-run > "$tmp/out" && grep -q '^plugins that need Claude Code 2.1.324 or newer: caveman@caveman, ' "$tmp/out" && [ ! -e "$h/calls" ] || return 1
  run --lang en > "$tmp/out"; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: update Claude Code, "*"2.1.323, "*"2.1.324 "*" caveman@caveman, "*"Everything else is installed" ]] && [ "$(calls 'marketplace add') $(calls install)" = "1 5" ] && same home/rules/volchan-code.md "$c/rules/volchan-code.md" || { cat "$tmp/out"; return 1; }
  asked fr > "$tmp/out" 2>&1; rm "$h"/calls*; files > "$tmp/first"; run > "$tmp/out"; [ $? = 2 ] && unchanged first && [ ! -e "$h/calls" ] || return 1
  echo "2.2.0 (Claude Code)" > "$h/version"; run > "$tmp/out" && plugin_state "${all_pinned/, \"conductor@claude-code-workflows\"/}" && [ "$(calls install)" = 26 ] || return 1
  # An older install is left as it is too, and an update says so.
  unpinned_install oldupdate; echo "2.0.99 (Claude Code)" > "$h/version"
  run > "$tmp/out"; [ $? = 2 ] && [ "$(calls 'marketplace add')" = 1 ] && plugin_state 'assert.deepEqual([ref("caveman"), at("caveman@caveman"), at("typescript-lsp@claude-plugins-official")], [undefined, "head", "head"])'
}
# A marketplace that was there before this setup, from another source, or at another commit, stays. Only what the person turned on
# themselves is installed from it.
keeps_their_marketplaces() {
  new_home theirs claude git; plugin_claude
  put plugins/known_marketplaces.json '{"caveman":{"source":{"source":"github","repo":"JuliusBrussee/caveman"}},"ponytail":{"source":{"source":"github","repo":"me/ponytail"}},"plannotator":{"source":{"source":"github","repo":"backnotprop/plannotator","ref":"v1"}}}'
  put plugins/installed_plugins.json '{"version":2,"plugins":{"caveman@caveman":[{"scope":"user","gitCommitSha":"theirs"}]}}'
  put settings.json '{"enabledPlugins":{"caveman@caveman":true,"i-have-adhd@i-have-adhd":true},"extraKnownMarketplaces":{"i-have-adhd":{"source":{"source":"github","repo":"ayghri/i-have-adhd"}}}}'
  run --lang en > "$tmp/out" && says "kept: your own marketplaces, not at a commit this setup reviewed: caveman, ponytail, plannotator, i-have-adhd. So these plugins of this setup are not installed: ponytail@ponytail, plannotator@plannotator. To install one, run claude plugin install <name>" || { cat "$tmp/out"; return 1; }
  plugin_state 'assert.deepEqual([at("caveman@caveman"), at("ponytail@ponytail"), at("i-have-adhd@i-have-adhd"), at("plannotator@plannotator"), at("unit-testing@claude-code-workflows"), k.ponytail.source.repo, k.caveman.source.ref, k["i-have-adhd"].source.ref], ["theirs", undefined, "head", undefined, pins["claude-code-workflows"], "me/ponytail", undefined, undefined])' &&
    manifest 'require("assert").deepEqual(m.marketplaces.sort(), ["claude-code-workflows", "claude-plugins-official"])' || return 1
  rm "$h/calls"; files > "$tmp/first"; run > "$tmp/out" && unchanged first && [ ! -e "$h/calls" ] || return 1
  # What settings.json names goes to a command only when it is a repository.
  new_home option claude git; plugin_claude
  put settings.json '{"enabledPlugins":{"ponytail@ponytail":true},"extraKnownMarketplaces":{"ponytail":{"source":{"source":"github","repo":"--sparse x/y"}}}}'
  run --lang en > "$tmp/out"; [ "$(calls 'marketplace add')" = 5 ] && ! grep -q sparse "$h/calls"
}
# The Claude dir with its rights, links and empty folders, but not the record of this setup. $1: the file to write it in.
tree() { node -e 'const fs = require("fs"), walk = (d, at) => fs.readdirSync(d).sort().forEach(n => { const p = d + "/" + n, s = fs.lstatSync(p); if (["volchan-code", "claude-setup"].includes(at + n)) return;
  console.log(at + n, (s.mode & 0o777).toString(8), s.isSymbolicLink() ? fs.readlinkSync(p) : s.isDirectory() ? "folder" : JSON.stringify(fs.readFileSync(p, "latin1"))); if (s.isDirectory()) walk(p, at + n + "/"); }); walk(process.argv[1], "")' "$(cygpath -m "$c" 2>/dev/null || echo "$c")" > "$tmp/$1"; }
same_tree() { tree now; same "$tmp/$1" "$tmp/now" || { diff "$tmp/$1" "$tmp/now" | cut -c1-300; return 1; }; }
# $@: --uninstall or --restore. The dry run says the same as the run, and writes nothing.
as_announced() {
  files > "$tmp/before"; run "$@" --dry-run > "$tmp/dry" && unchanged before && run "$@" > "$tmp/out" || { cat "$tmp/out"; return 1; }
  [ "$(sed 1d "$tmp/dry")" = "$(grep -vE '^(done|backups?):' "$tmp/out")" ] || { cat "$tmp/dry" "$tmp/out"; return 1; }
}
# Runs a past version, $1 its commit. fbdcf1f is the last one without theirs.json.
past() { local v=$1; shift; mkdir -p "$tmp/$v"; unpack "$v" "$tmp/$v" && (cd "$tmp/$v" && run "$@"); }
before_theirs() { past fbdcf1f "$@"; }
# A Claude dir where this setup finds something of the person nearly everywhere.
full_home() {
  new_home "$1" claude git rtk; mkdir -p "$h/.config/herdr-app/bin" "$c/skills"; touch "$h/.config/herdr-app/bin/herdr-open-url"
  printf '\xef\xbb\xbf{\r\n\t"zeta" : [1,  2], "theme":"dark","env":null, "modelSettings":{"claude-opus-5-5":{}},"permissions":{},"statusLine":{"type":"command","command":"~/.claude/statusline/statusline.sh","padding":2},\r\n"hooks":{"Stop":[],"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"/opt/rtk hook claude"},{"type":"command","command":"mine"}]},{"matcher":"Agent","hooks":[{"type":"command","command":"sh ~/.claude/hooks/herdr-design-gate.sh"}]}],"SessionStart":[{"hooks":[{"type":"command","command":"node ~/.claude/hooks/caveman-activate.js"}]}]},"enabledPlugins":{"caveman@caveman":true}}\r\n' > "$c/settings.json"
  put CLAUDE.md mine; put RTK.md mine; put skills/tech-debt-audit/SKILL.md mine; put commands/own.md mine; put rules/own.md mine; put hooks/herdr-design-gate.sh mine; put statusline/statusline.sh mine; put statusline/lib.mjs mine; put skills/tech-debt-audit/own.md mine; put statusline-input.json mine
  chmod 600 "$c/skills/tech-debt-audit/SKILL.md"; chmod 775 "$c/statusline/statusline.sh"; chmod 640 "$c/settings.json"; tree start
}
uninstall_gives_back() {
  full_home back; run --lang en --skip-plugins && run --skip-plugins --take all && run --lang fr --skip-plugins --replace && as_announced --uninstall && same_tree start && ! grep 'earlier version' "$tmp/out" || return 1
  says "restore: skills/tech-debt-audit/SKILL.md" && [[ $(tail -n 1 "$tmp/out") == "backups: "*"/volchan-code/backups. You can delete that folder."* ]] && [ ! -e "$c/volchan-code/manifest.json" ] && [ ! -e "$c/volchan-code/theirs.json" ] || return 1
  # theirs.json may hold tokens: one that an error left behind goes.
  files > "$tmp/first"; echo '{}' > "$c/volchan-code/theirs.json"; run --uninstall > "$tmp/out" && unchanged first && [[ $(cat "$tmp/out") == "nothing to remove: "* ]] || return 1
  # What the person does before the next install is theirs, and this one starts again. A private file comes back private.
  put rules/volchan-code.md mine; put skills/tech-debt-audit/SKILL.md newer; tree start
  run --skip-plugins --replace && grep -q newer "$c/volchan-code/backups/original/skills/tech-debt-audit/SKILL.md" && rm "$c/skills/tech-debt-audit/SKILL.md" && run --skip-plugins --replace && run --uninstall && same_tree start || return 1
  # The version before theirs.json, then its update. Its `original` could lose the right of the group to write.
  full_home main; chmod 755 "$c/statusline/statusline.sh"; tree start; before_theirs --lang en --skip-plugins && before_theirs --skip-plugins --take env,theme && before_theirs --skip-plugins --replace && run --skip-plugins && run --uninstall || return 1
  same_but_caveman || return 1
  # Nothing at first.
  new_home nothing claude git; tree start; run --lang en --skip-plugins && as_announced --uninstall && says "remove: settings.json, which this setup made" && same_tree start
}
# The band of ponytail is hidden once: /ponytail band shows it by removing the file.
hides_band() {
  local band="$tmp/band home/.claude/.ponytail-band"
  no_band() { [ ! -e "$c/.ponytail-band" ] || { echo "a band file: $1"; return 1; }; }
  # Refused, then broken, then there.
  new_home band claude git; plugin_claude 'case "$*" in *"install ponytail@"*) echo "fatal: broken"; exit 1 ;; esac'; tree start
  run --lang en --skip-plugins --dry-run > "$tmp/out" && ! grep ponytail-band "$tmp/out" && run --lang en --skip-plugins && no_band refused || return 1
  run > "$tmp/out"; [ $? = 1 ] && no_band broken || return 1
  plugin_claude; run --dry-run > "$tmp/out" && says "add: .ponytail-band" && no_band announced && run > "$tmp/out" && ! grep ponytail-band "$tmp/out" && [ "$(cat "$band")" = off ] || return 1
  # A run that finds it there leaves all as it is, and each way back takes it away.
  files > "$tmp/first"; run > "$tmp/out" && unchanged first && state hidden && run --lang fr && [ "$(cat "$band")" = off ] && run --restore && same_state hidden && cp -R "$h" "$tmp/kept" || return 1
  as_announced --restore original && says "remove: .ponytail-band" && no_band restored && run --restore && [ "$(cat "$band")" = off ] || return 1
  run --uninstall > "$tmp/out" && says "remove: .ponytail-band" && no_band uninstalled || return 1
  # Shown by the person, it stays shown. Hidden again by them, it is theirs.
  rm -rf "$h"; cp -R "$tmp/kept" "$h"; rm "$band"; run > "$tmp/out" && run --lang fr --replace > "$tmp/out" && no_band shown || return 1
  printf off > "$band"; run && run --uninstall > "$tmp/out" && ! grep ponytail-band "$tmp/out" && [ "$(cat "$band")" = off ] || return 1
  # What the person wrote in it stays too.
  rm -rf "$h"; cp -R "$tmp/kept" "$h"; echo mine > "$band"; run --uninstall > "$tmp/out" && says "kept: .ponytail-band, which you changed" && [ "$(cat "$band")" = mine ] || return 1
}
# They had ponytail: installed, for a project only, or only turned on.
hides_their_band() {
  no_band() { [ ! -e "$c/.ponytail-band" ] || { echo "a band file: $1, had: $had"; return 1; }; }
  hidden() { [ "$(cat "$c/.ponytail-band")" = off ] || { echo "no band file: $1, had: $had"; return 1; }; }
  local had; for had in '{"scope":"user"}' '{"scope":"project"}' ''; do
    rm -rf "$tmp/had ${odd-home}"; new_home had claude git; plugin_claude
    if [ -n "$had" ]; then put plugins/installed_plugins.json "{\"version\":2,\"plugins\":{\"ponytail@ponytail\":[$had]}}"; else rm -f "$c/plugins/installed_plugins.json"; fi
    [ "$had" = '{"scope":"project"}' ] || put settings.json '{"enabledPlugins":{"ponytail@ponytail":true}}'
    run --lang en --skip-plugins && no_band skipped && run --dry-run > "$tmp/out" && says "add: .ponytail-band" && no_band announced && run > "$tmp/out" && hidden first || return 1
    # Shown by the person, it stays shown, also after a restore.
    files > "$tmp/first"; run && unchanged first && rm "$c/.ponytail-band" && run --dry-run > "$tmp/out" && ! grep ponytail-band "$tmp/out" && run && run --lang fr --replace && no_band shown && run --restore && run && no_band restored || return 1
  done
  # An update hides it too, and a restore, then an uninstall, takes the file away.
  had=older; new_home older claude git; plugin_claude; put settings.json '{"enabledPlugins":{"ponytail@ponytail":true}}'; past 222aebc --lang en > "$tmp/out" && no_band older && run > "$tmp/out" && hidden updated &&
    run --restore > "$tmp/out" && says "remove: .ponytail-band" && no_band undone && run --restore && hidden redone && run --uninstall > "$tmp/out" && says "remove: .ponytail-band" && no_band uninstalled || return 1
  # Version 1.0.0 hid it, the person showed it, and another run of that version forgot it.
  had=shown; new_home shown claude git; plugin_claude; past 222aebc --lang en > "$tmp/out" && hidden past && rm "$c/.ponytail-band" && past 222aebc --lang fr > "$tmp/out" && run > "$tmp/out" && no_band forgotten || return 1
  # A file of their own stays, and once they show the band it stays shown. Turned off, ponytail gets none.
  had='file'; new_home own claude git; plugin_claude; put settings.json '{"enabledPlugins":{"ponytail@ponytail":true}}'; echo mine > "$c/.ponytail-band"; run --lang en && [ "$(cat "$c/.ponytail-band")" = mine ] && cp -R "$h" "$tmp/kept" &&
    run --uninstall > "$tmp/out" && ! grep ponytail-band "$tmp/out" && [ "$(cat "$c/.ponytail-band")" = mine ] && rm -rf "$h" && cp -R "$tmp/kept" "$h" && rm "$c/.ponytail-band" && run && no_band file || return 1
  # So does one that comes while the plugins install.
  had=late; new_home late claude git; plugin_claude 'case "$*" in *"install ponytail@"*) echo mine > "$HOME/.claude/.ponytail-band" ;; esac'; run --lang en && [ "$(cat "$c/.ponytail-band")" = mine ] || { echo "changed, had: $had"; return 1; }
  plugin_claude; rm "$c/.ponytail-band" && run && no_band late || return 1
  had=off; new_home off claude git; plugin_claude; put settings.json '{"enabledPlugins":{"ponytail@ponytail":false}}'; run --lang en --dry-run > "$tmp/out" && ! grep ponytail-band "$tmp/out" && run --lang en && no_band off
}
# That version kept no trace of the hook copies of caveman that it took away.
same_but_caveman() {
  settings 'const want = JSON.parse(fs.readFileSync(process.argv[1] + "/../../start", "utf8").split("\n").find(l => l.startsWith("settings.json ")).replace(/^\S+ \d+ /, "")), before = JSON.parse(want.slice(3)); delete before.hooks.SessionStart; assert.deepEqual(s, before)' &&
    grep -v '^settings.json ' "$tmp/start" > "$tmp/want" && tree now && grep -v '^settings.json ' "$tmp/now" > "$tmp/got" && same "$tmp/want" "$tmp/got"
}
# Which commands the ask rules stop. Matches as Claude Code documents it: * is any text, and a single one at the end after a
# space also matches the bare command.
ask_rules() { node -e '
  const { deepEqual } = require("assert"), rules = JSON.parse(require("fs").readFileSync("setup/settings.json", "utf8")).settings.permissions.ask.map(r => r.slice(5, -1));
  const re = r => new RegExp("^" + r.split("*").map(t => t.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*").replace(/^([^*]*) \.\*$/, (all, bare) => (bare.includes(".*") ? all : `${bare}( .*)?`)) + "$", "s");
  const asks = c => rules.some(r => re(r).test(c));
  deepEqual(["git push --force", "git push -f", "git push -f origin x", "git push origin --force", "git push origin x -f", "git push --force-with-lease", "git -C x push -f", "git -C x push origin x --force", "git -c a=b push --force",
    "git push -uf origin x", "git push origin +main", "git reset HEAD --hard", "git reset -q --hard", "git -C x reset HEAD --hard", "git reset --hard", "git reset --hard HEAD~1", "git -C x reset --hard", "git clean", "git clean -fd", "git -C x clean -fd", "sudo", "sudo ls"].filter(c => !asks(c)), []);
  deepEqual(["git push", "git push origin main", "git push -u origin my-feature", "git push --follow-tags", "git -C x push origin my-fix", "git reset HEAD x", "git status", "git commit -m clean", "git -C . commit -m '\''chore: clean up'\''", "git -C . checkout clean ok", "git -C x status", "sudoku", "ls"].filter(asks), [])'; }
# Theirs come first and stay where they are.
adds_rules() {
  new_home rules claude git; local denied; denied=$(echo '{}' > "$c/settings.json"; settings 'console.log(denied().map(r => r.slice(5, -1)).join(", "))')
  echo '{"theme":"dark","permissions":{"defaultMode":"plan","deny":["Read(.env)","Bash(sudo *)"],"allow":["Bash(git clean *)","Bash(b *)"],"ask":["Bash(npm publish *)","Bash(git reset* --hard*)","Bash(a *)"]}}' > "$c/settings.json"; tree start
  run --lang en --skip-plugins --dry-run > "$tmp/out" && grep '^note: permission rules' "$tmp/out" > "$tmp/line" && same_tree start && run --lang en --skip-plugins > "$tmp/out" && says "$(cat "$tmp/line")" &&
    says "note: permission rules added: ask before git push* --force*, git push* -f*, git push* -uf*, git push* +*, git -* push* --force*, git -* push* -f*, git -* reset* --hard*, git -* clean -*; refuse the usual ways of reading $denied. To remove one, delete it in settings.json: it stays that way" || return 1
  settings 'assert.deepEqual(s.permissions, { defaultMode: "plan", deny: ["Read(.env)", "Bash(sudo *)", ...denied()], allow: ["Bash(git clean *)", "Bash(b *)"],
    ask: ["npm publish *", "git reset* --hard*", "a *", "git push* --force*", "git push* -f*", "git push* -uf*", "git push* +*", "git -* push* --force*", "git -* push* -f*", "git -* reset* --hard*", "git -* clean -*"].map(r => `Bash(${r})`) })' || return 1
  files > "$tmp/first"; run --skip-plugins && unchanged first && cp -R "$h" "$tmp/rules kept" && as_announced --uninstall && grep -q '^settings: removed.* permissions.ask, permissions.deny$' "$tmp/out" && same_tree start || return 1
  run --restore && settings 'assert.equal(s.permissions.ask.length, 11)' && run --restore && same_tree start || return 1
  # Deleted, or moved to another list: it stays that way, also after an uninstall.
  rm -rf "$h"; cp -R "$tmp/rules kept" "$h"
  edit_settings 'const p = s.permissions; p.ask = p.ask.filter(r => r !== "Bash(git push* -f*)" && r !== "Bash(git push* --force*)"); p.allow.push("Bash(git push* --force*)"); p.deny = p.deny.filter(r => !r.includes("aws"))' && stays_after_updates && run --skip-plugins --replace && settings 'assert(!JSON.stringify(s.permissions).includes("aws"))' && run --uninstall --skip-plugins &&
    settings 'assert.deepEqual(s.permissions, { defaultMode: "plan", deny: ["Read(.env)", "Bash(sudo *)"], allow: ["Bash(git clean *)", "Bash(b *)", "Bash(git push* --force*)"], ask: ["Bash(npm publish *)", "Bash(git reset* --hard*)", "Bash(a *)"] })' || return 1
  # Without the record, an uninstall can only list them.
  rm -rf "$h"; cp -R "$tmp/rules kept" "$h"; rm -r "$c/volchan-code"; run --uninstall > "$tmp/out" && grep -qF 'may have added: ' "$tmp/out" && grep -qF ', permissions.ask Bash(git push* --force*), ' "$tmp/out" && grep -qF ', permissions.deny Read(~/.azure/**), ' "$tmp/out" && ! grep -F 'Read(.env),' "$tmp/out" || return 1
  # A run that stops before its record: what it added is known all the same.
  new_home rulesstop claude git; echo '{"permissions":{"ask":["Bash(a *)"]}}' > "$c/settings.json"; tree start
  run_with_fault "const fs = require('fs'), rename = fs.renameSync; fs.renameSync = (...a) => { if (/manifest.json$/.test(a[1])) throw Object.assign(new Error('EIO'), { code: 'EIO' }); rename(...a); }" --lang en --skip-plugins > "$tmp/out" 2>&1; [ $? = 1 ] && settings 'assert.equal(s.permissions.ask.length, 12)' && run --skip-plugins && run --uninstall && same_tree start || return 1
  # null is a value of theirs.
  local text; for text in '{"permissions":null}' '{"permissions":{"ask":null,"deny":null}}'; do
    new_home nullrules claude git; echo "$text" > "$c/settings.json"; run --lang en --skip-plugins && TEXT=$text settings 'assert.deepEqual(s.permissions, JSON.parse(process.env.TEXT).permissions)' && run --uninstall && TEXT=$text settings 'assert.deepEqual(s, JSON.parse(process.env.TEXT))' || return 1
  done
}
# The versions before these rules, updated: they come once, and go with an uninstall.
updates_to_rules() {
  local v; for v in 1326d5b 39afcfc; do
    new_home "torules $v" claude git; echo '{"permissions":{"allow":["Bash(x *)"],"ask":["Bash(y *)"]}}' > "$c/settings.json"; tree start
    past $v --lang en --skip-plugins && settings 'assert.deepEqual(s.permissions.ask, ["Bash(y *)"])' && run --skip-plugins > "$tmp/out" && grep -q '^note: permission rules added: .*sudo \*; refuse the usual ways of reading ' "$tmp/out" && settings 'assert.deepEqual([s.permissions.allow, s.permissions.ask.length, s.permissions.deny], [["Bash(x *)"], 12, denied()])' &&
      files > "$tmp/first" && run --skip-plugins > "$tmp/out" && unchanged first && ! grep 'permission rules' "$tmp/out" && grep -q '"state": "installed"' <<<"$(run --doctor)" && run --uninstall && same_tree start || { echo "$v"; return 1; }
  done
}
# What the person did since the install stays, whatever the record says of it.
uninstall_keeps_changes() {
  new_home since claude git; mkdir -p "$h/.config/herdr-app"; put plugins/installed_plugins.json '{"plugins":{"x@y":[{"scope":"user"}],"caveman@caveman":[{"scope":"user"}]}}'; put plugins/known_marketplaces.json '{"y":{}}'
  run --lang en --skip-plugins || return 1
  echo mine >> "$c/rules/volchan-code.md"; put commands/own.md mine; put skills/tech-debt-audit/own.md mine; put notes.md mine; echo mine > "$h/out.md"
  edit_settings 's.theme = "dark"; delete s.model; s.zeta = 1; (s.env ??= {}).MINE = "x"; s.hooks.Stop = [{ hooks: [{ type: "command", command: "mine" }] }]; s.hooks.PreToolUse[0].hooks.push({ type: "command", command: "mine" }); s.enabledPlugins = { "x@y": true }'
  put statusline-input.json '{"captured_at":1}'; put statusline-sessions/a.json '{"captured_at":1}'; put statusline-sessions/b.json '{"mine":1}'; put statusline-sessions/a.json.12.tmp ''; put statusline-sessions/refresh.lock ''; mkdir -p "$c/plugins/claude-hud" "$c/statusline-sessions/own.json.1.tmp"
  manifest 'for (const f of ["commands/own.md", "notes.md", "../out.md", "commands/../notes.md"]) m.files[f] = hash("mine\n"); m.settings.zeta = { wrote: 1 }; m.settings["env.MINE"] = { wrote: "x" }; m.settings["hooks.Stop"] = { wrote: "mine" }; m.plugins = { "x@y": { added: true } }; m.marketplaces = ["y"];
    const t = dir + "/volchan-code/theirs.json", o = JSON.parse(fs.readFileSync(t, "utf8")); o.settings = { hooks: {} }; o.hooks = JSON.parse(fs.readFileSync(dir + "/settings.json", "utf8")).hooks; o.wrote.zeta = 1; o.folders.push("..", "plugins/claude-hud", "commands/own"); fs.writeFileSync(t, JSON.stringify(o))'
  as_announced --uninstall && says "kept: rules/volchan-code.md, which you changed" && says "kept: commands/own.md, which this version of the setup does not know" && says "remove: 3 status line snapshots in statusline-sessions/" && grep -q '^kept: plugins/claude-hud/' "$tmp/out" && ! grep 'earlier version' "$tmp/out" || return 1
  settings 'const hook = { type: "command", command: "mine" }; assert.deepEqual(s, { theme: "dark", zeta: 1, env: { MINE: "x" }, hooks: { PreToolUse: [{ matcher: "Agent", hooks: [hook] }], Stop: [{ hooks: [hook] }] }, enabledPlugins: { "x@y": true } })' &&
    [ "$(cd "$c" && find . -type f ! -path './volchan-code/*' | sort | paste -sd' ' -)" = "./commands/own.md ./notes.md ./plugins/installed_plugins.json ./plugins/known_marketplaces.json ./rules/volchan-code.md ./settings.json ./skills/tech-debt-audit/own.md ./statusline-sessions/b.json" ] && [ -d "$c/plugins/claude-hud" ] && [ -e "$h/out.md" ] && [ ! -e "$h/calls" ] || return 1
  # A refresh that ends while the files go.
  new_home refreshing claude git; run --lang en --skip-plugins &&
    run_with_fault "const fs = require('fs'), rm = fs.rmSync; fs.rmSync = (p, o) => { if (/refresh-usage.mjs$/.test(p)) { const dir = p.replace('statusline/refresh-usage.mjs', 'statusline-sessions'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dir + '/quotas.json', '{\"captured_at\":1}'); } rm(p, o); }" --uninstall > "$tmp/out" && [ ! -e "$c/statusline-sessions" ]
}
# An install from before the manifest: its status line and hooks go, its settings are listed, and what it replaced is back.
uninstalls_older_installs() {
  rm -rf "$tmp/old b289531 home"; new_home "old b289531" claude git rtk; put CLAUDE.md mine; put commands/tutor.md mine; echo '{"permissions":{"allow":["Bash(mine *)"]}}' > "$c/settings.json"
  put plugins/installed_plugins.json '{"plugins":{"caveman@caveman":[{"scope":"user"}]}}'
  past b289531 --lang fr --skip-plugins && cp -R "$h" "$tmp/older" || return 1
  local update; for update in "" 1; do
    rm -rf "$h"; cp -R "$tmp/older" "$h"; [ -z "$update" ] || run --skip-plugins || return 1
    as_announced --uninstall && grep -q '^kept: settings that an earlier version of this setup may have added: model, .*env.PLANNOTATOR_PORT, modelSettings.claude-opus-5-5.effortLevel\. ' "$tmp/out" && grep -q '^kept: plugins that an earlier version of this setup may have added: caveman@caveman\. ' "$tmp/out" && settings 'assert(!s.statusLine && !s.hooks && s.model === "opus"); assert.deepEqual(s.permissions, { allow: ["Bash(mine *)"] })' &&
      [ "$(cd "$c" && cat CLAUDE.md commands/tutor.md && find . -type f ! -path './volchan-code/*' ! -path './plugins/*' | wc -l | tr -d ' ')" = "$(printf 'mine\nmine\n3')" ] || return 1
  done
  # The last version without backups: what it added that this one does not know any more, and the copy that has their status line.
  new_home before claude git rtk plannotator; echo '{"statusLine":{"type":"command","command":"mine"}}' > "$c/settings.json"
  past 1dd6ac1 --lang fr --skip-plugins || return 1
  local copy; copy=$(cd "$c" && ls -d settings.json.bak-claude-setup-*); cp "$c/settings.json" "$c/settings.json.bak-claude-setup-20000101-000000"; echo '{"statusLine":{"command":"later"}}' > "$c/settings.json.bak-claude-setup-29991231-000000"
  edit_settings 's.pluginConfigs = { "ponytail@ponytail": { options: {} } }'; put skills/plannotator-last/SKILL.md x; put skills/diagram/SKILL.md mine; mkdir -p "$h/.local/bin"; touch "$h/.local/bin/plannotator"
  put plugins/installed_plugins.json '{"plugins":{"understand-anything@understand-anything":[{"scope":"user"}],"plannotator-run@plannotator":[{"scope":"user"}]}}'; put plugins/known_marketplaces.json '{"understand-anything":{},"mine":{}}'
  as_announced --uninstall && grep -q "^note: your own status line, .* is in $copy\. " "$tmp/out" && grep -q '^kept: settings .* added: model, .*skipWorkflowUsageWarning, .*env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, env.PLANNOTATOR_PORT, pluginConfigs.ponytail@ponytail, modelSettings.claude-opus-5-5.effortLevel\. ' "$tmp/out" &&
    grep -q '^kept: plugins .* added: understand-anything@understand-anything\. ' "$tmp/out" && grep -q '^kept: marketplaces .* added: understand-anything\. ' "$tmp/out" && grep -q '^kept: what plannotator.* run: skills/plannotator-last, plannotator-run@plannotator, ~/.local/bin/plannotator$' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # Their own status line kept by a version whose record has no settings. What they had before it is not listed.
  new_home kept claude git rtk; echo '{"theme":"auto","statusLine":{"type":"command","command":"mine"},"enabledPlugins":{"ponytail@ponytail":true}}' > "$c/settings.json"
  past ea3b65e --lang en --skip-plugins || return 1
  put plugins/installed_plugins.json '{"plugins":{"caveman@caveman":[{"scope":"user"}],"ponytail@ponytail":[{"scope":"user"}]}}'; put plugins/known_marketplaces.json '{"caveman":{}}'
  run --skip-plugins && as_announced --uninstall && grep -q '^kept: settings .* added: model, .*tui, env.*, hooks.rtk\. ' "$tmp/out" && ! grep '^kept.*theme' "$tmp/out" && grep -q '^kept: plugins .* added: caveman@caveman\. ' "$tmp/out" && grep -q '^kept: marketplaces .* added: caveman\. ' "$tmp/out" && settings 'assert.equal(s.statusLine.command, "mine")' || { cat "$tmp/out"; return 1; }
}
uninstalls_plugins() {
  new_home unplug claude git; plugin_claude 'case "$*" in *uninstall*ponytail*) [ -e "$HOME/works" ] || { echo "✘ Failed: token=s3cret broken"; exit 1; } ;; esac'
  run --lang en --skip-plugins && edit_settings 's.enabledPlugins = Object.fromEntries(["caveman@caveman", "ponytail@ponytail", "own@caveman", "plannotator@plannotator", "claude-hud@claude-hud"].map(p => [p, true])); fs.mkdirSync(dir + "/plugins", { recursive: true });
    fs.writeFileSync(dir + "/plugins/installed_plugins.json", JSON.stringify({ plugins: Object.fromEntries(Object.keys(s.enabledPlugins).map(p => [p, [{ scope: "user" }]])) })); fs.writeFileSync(dir + "/plugins/known_marketplaces.json", JSON.stringify({ caveman: {}, ponytail: {}, plannotator: {}, "claude-hud": {} }))' &&
    manifest 'm.plugins = { "caveman@caveman": { added: true }, "ponytail@ponytail": { added: true }, "plannotator@plannotator": { added: true }, "claude-hud@claude-hud": {} }; m.marketplaces = ["caveman", "ponytail", "plannotator"]' && cp -R "$h" "$tmp/plugged" || return 1
  # Theirs, a marketplace that another plugin needs, and one that fails, which the next uninstall removes.
  run --uninstall --dry-run > "$tmp/out" && says "plugins: remove caveman@caveman, ponytail@ponytail, plannotator@plannotator" && says "marketplaces: remove ponytail, plannotator" && says "kept: marketplaces that your other plugins need: caveman" && [ ! -e "$h/calls" ] || return 1
  run --uninstall > "$tmp/out"; [ $? = 1 ] && says "  ponytail@ponytail: Failed: token=s3cret broken" && [ ! -e "$c/statusline" ] && [ "$(cat "$h/calls")" = "claude plugin uninstall caveman@caveman --scope user
claude plugin uninstall ponytail@ponytail --scope user
claude plugin uninstall plannotator@plannotator --scope user
claude plugin marketplace remove plannotator" ] || { cat "$tmp/out" "$h/calls"; return 1; }
  touch "$h/works"; rm "$h/calls"; run --uninstall > "$tmp/out" && [ "$(cat "$h/calls")" = "claude plugin uninstall ponytail@ponytail --scope user
claude plugin marketplace remove ponytail" ] && settings 'assert.deepEqual(s, { enabledPlugins: { "own@caveman": true, "claude-hud@claude-hud": true } })' && run --uninstall > "$tmp/out" && grep -q '^nothing to remove' "$tmp/out" || return 1
  # Without claude, or when told so, they stay, and a later uninstall still knows them.
  rm -rf "$h"; cp -R "$tmp/plugged" "$h"; touch "$h/works"; mv "$h/bin/claude" "$h/claude"
  run --uninstall --dry-run > "$tmp/out" && says "  claude plugin uninstall ponytail@ponytail" || return 1
  run --uninstall > "$tmp/out"; [ $? = 1 ] && says "  claude plugin uninstall ponytail@ponytail" && says "  claude plugin marketplace remove plannotator" && [ ! -e "$c/statusline" ] || return 1
  mv "$h/claude" "$h/bin/claude"; run --uninstall --skip-plugins > "$tmp/out" && grep -q '^nothing to remove' "$tmp/out" && grep -q '^note: its plugins and marketplaces are still there' "$tmp/out" && [ ! -e "$h/calls" ] || return 1
  run --lang en --skip-plugins && [ -d "$c/volchan-code/backups/original" ] && run --uninstall && [ "$(calls uninstall)" = 3 ] && settings 'assert.deepEqual(s, { enabledPlugins: { "own@caveman": true, "claude-hud@claude-hud": true } })'
}
# What 0.9.0 brought and this version does not: its own unchanged files go, the rest stays until an uninstall.
v0_9_0=a5df0dae6c3ebcbc00d15258034daf07bb88c890 retired_plugins='codebase-cleanup@claude-code-workflows, claude-hud@claude-hud, coderabbit@claude-plugins-official'
retires_from_0_9_0() {
  local note="note: this setup no longer brings these plugins, and leaves those you have: $retired_plugins. To remove one, run claude plugin uninstall <name>" f
  new_home audited claude git; plugin_claude; echo '{"theme":"dark","permissions":{"deny":["Read(mine)"]}}' > "$c/settings.json"; put commands/own.md mine; tree start
  past $v0_9_0 --lang en > "$tmp/out" && [ -e "$c/commands/tutor.md" ] && settings 'assert.deepEqual([s.enableWorkflows, s.agentPushNotifEnabled, s.env.PLANNOTATOR_PORT, s.permissions.deny.length], [true, false, "0", 5])' && cp -R "$h" "$tmp/from 0.9.0" || { cat "$tmp/out"; return 1; }
  # Nothing changed by hand.
  rm "$h/calls"; state before; run > "$tmp/out" && says "$note" && grep -q '^note: permission rules added: refuse .*~/\.netrc' "$tmp/out" && ! grep '^kept' "$tmp/out" || { cat "$tmp/out"; return 1; }
  for f in fix-code improve-comments tutor; do says "remove: commands/$f.md" && [ ! -e "$c/commands/$f.md" ] || return 1; done
  [ ! -e "$c/skills/herdr-showcase" ] && ! grep TodoWrite "$c/skills/tech-debt-audit/SKILL.md" && ! grep uninstall "$h/calls" || return 1
  settings 'assert.deepEqual([s.enableWorkflows, s.agentPushNotifEnabled, s.env, [...s.permissions.deny].sort()], [true, false, { CLAUDE_CODE_ARTIFACT_AUTO_OPEN: "0", PLANNOTATOR_PORT: "0" }, ["Read(mine)", ...denied()].sort()]); for (const p of ["codebase-cleanup@claude-code-workflows", "claude-hud@claude-hud", "coderabbit@claude-plugins-official"]) assert(s.enabledPlugins[p], p)' || return 1
  run > "$tmp/out" && says "$note" && ! grep -E '^(remove|kept)' "$tmp/out" && run --restore && same_state before && run --restore || return 1
  # A command they put back is theirs, even with our text.
  cp "$tmp/$v0_9_0/home"/commands/tutor.md "$c/commands/tutor.md" && run > "$tmp/out" && [ -e "$c/commands/tutor.md" ] && ! grep '^remove' "$tmp/out" || return 1
  run --uninstall > "$tmp/out" && grep -q '^plugins: remove .*codebase-cleanup@.*claude-hud@.*coderabbit@' "$tmp/out" && grep -q '^marketplaces: remove .*claude-hud' "$tmp/out" && [ "$(grep '^kept' "$tmp/out")" = 'kept: commands/tutor.md, yours or changed by you' ] || { cat "$tmp/out"; return 1; }
  settings 'assert.deepEqual([s.enabledPlugins ?? {}, s.extraKnownMarketplaces ?? {}], [{}, {}]); delete s.enabledPlugins; delete s.extraKnownMarketplaces; assert.deepEqual(s, { theme: "dark", permissions: { deny: ["Read(mine)"] } })' && [ "$(cat "$c/commands/own.md")" = mine ] && [ -e "$c/commands/tutor.md" ] && [ ! -e "$c/skills" ] || return 1
  # A command, two settings and two plugins that are theirs: one plugin turned off, one uninstalled, and later on installed by them.
  rm -rf "$h"; cp -R "$tmp/from 0.9.0" "$h"; echo mine >> "$c/commands/tutor.md"; cp "$c/commands/tutor.md" "$tmp/mine.md"
  edit_settings 's.enableWorkflows = false; s.env.PLANNOTATOR_PORT = "5000"; s.enabledPlugins["claude-hud@claude-hud"] = false'; (export HOME="$h"; PATH="$h/bin:$PATH"; claude plugin uninstall coderabbit@claude-plugins-official)
  run > "$tmp/out" && says "kept: commands/tutor.md, which you changed" && says "${note/, coderabbit@claude-plugins-official/}" && (export HOME="$h"; PATH="$h/bin:$PATH"; claude plugin install coderabbit@claude-plugins-official) && run > "$tmp/out" && same "$tmp/mine.md" "$c/commands/tutor.md" || { cat "$tmp/out"; return 1; }
  as_announced --uninstall > /dev/null; same "$tmp/mine.md" "$c/commands/tutor.md" && settings 'assert.deepEqual([s.enableWorkflows, s.agentPushNotifEnabled, s.env, s.enabledPlugins], [false, undefined, { PLANNOTATOR_PORT: "5000" }, { "coderabbit@claude-plugins-official": true }])' || { cat "$tmp/out"; return 1; }
}
# Nothing is removed through a link to their dotfiles: the update says so, and an uninstall still gives back the file that ours replaced.
retires_behind_links() {
  new_home retiredlink claude git; mkdir -p "$h/dotfiles"; echo mine > "$h/dotfiles/tutor.md"; ln -s "$h/dotfiles" "$c/commands"; [ -L "$c/commands" ] || return 0
  past $v0_9_0 --lang en --skip-plugins --replace && [ -e "$h/dotfiles/fix-code.md" ] || return 1
  local f i; for i in 1 2; do run --skip-plugins > "$tmp/out" || return 1
    for f in fix-code tutor; do says "kept: commands/$f.md, reached through a link: remove it yourself if you do not need it" && [ -e "$h/dotfiles/$f.md" ] || { cat "$tmp/out"; return 1; }; done; done
  run --uninstall && [ -L "$c/commands" ] && [ "$(cat "$h/dotfiles/tutor.md")" = mine ]
}
# Two versions wrote two values: each goes when it is still the one written, with a record and, listed only, without one.
retires_both_ports() {
  local port; new_home ports claude git; run --lang en --skip-plugins && cp -R "$h" "$tmp/no port" || return 1
  for port in 19432 0; do
    rm -rf "$h"; cp -R "$tmp/no port" "$h"; edit_settings "s.env = { PLANNOTATOR_PORT: '$port' }"; manifest "m.settings['env.PLANNOTATOR_PORT'] = { wrote: '$port' }"
    run --skip-plugins && settings "assert.equal(s.env.PLANNOTATOR_PORT, '$port')" && run --uninstall > "$tmp/out" && ! grep PLANNOTATOR_PORT "$c/settings.json" 2>/dev/null || { echo "$port"; cat "$tmp/out"; return 1; }
    old_install b9fef33 && edit_settings "s.env.PLANNOTATOR_PORT = '$port'" && run --uninstall > "$tmp/out" && [ "$(grep -o 'env\.PLANNOTATOR_PORT' "$tmp/out" | wc -l | tr -d ' ')" = 1 ] || { echo "$port, no record"; cat "$tmp/out"; return 1; }
    new_home ports claude git
  done
  rm -rf "$h"; cp -R "$tmp/no port" "$h"; edit_settings 's.env = { PLANNOTATOR_PORT: "19432" }'; manifest 'm.settings["env.PLANNOTATOR_PORT"] = { wrote: "0" }'
  run --skip-plugins && run --uninstall && settings 'assert.equal(s.env.PLANNOTATOR_PORT, "19432")'
}
# What only makes sense with herdr: its skill where the app is, and artifacts that do not open by themselves where its command opens them.
only_with_herdr() {
  local skill=skills/herdr-showcase/SKILL.md; new_home herdr claude git
  run --lang en --skip-plugins && [ ! -e "$c/$skill" ] && settings 'assert(!("env" in s))' && run --doctor > "$tmp/out" && ! grep ARTIFACT "$tmp/out" || return 1
  mkdir -p "$h/.config/herdr-app/bin"; run --skip-plugins && { [ "$(uname)" != Darwin ] && [ ! -e "$c/$skill" ] || same "home/$skill" "$c/$skill"; } && settings 'assert(!("env" in s))' || return 1
  touch "$h/.config/herdr-app/bin/herdr-open-url"; run --skip-plugins && settings 'assert.equal(s.env.CLAUDE_CODE_ARTIFACT_AUTO_OPEN, "0")'
}
# plannotator adds a second plugin by itself: it goes with ours, not with the one of the person.
uninstalls_companion() {
  new_home companion claude git; plugin_claude; run --lang en > "$tmp/out" && (export HOME="$h"; PATH="$h/bin:$PATH"; claude plugin install plannotator-run@plannotator) && cp -R "$h" "$tmp/with companion" || return 1
  run --uninstall > "$tmp/out" && grep -q '^plugins: remove .*plannotator-run@plannotator$' "$tmp/out" && grep -q '^marketplaces: remove .*plannotator' "$tmp/out" && settings 'assert(!Object.keys(s.enabledPlugins ?? {}).length)' || { cat "$tmp/out"; return 1; }
  rm -rf "$h"; cp -R "$tmp/with companion" "$h"; manifest 'm.plugins["plannotator@plannotator"] = {}; m.marketplaces = m.marketplaces.filter(n => n !== "plannotator")'
  run --uninstall > "$tmp/out" && settings 'assert.deepEqual(s.enabledPlugins, { "plannotator@plannotator": true, "plannotator-run@plannotator": true })'
}
# The tree and the record, which must agree.
state() { tree "$1" && node -e 'try { const fs = require("fs"), [file] = ["volchan-code", "claude-setup"].map(n => process.argv[1] + `/${n}/manifest.json`).filter(fs.existsSync), m = JSON.parse(fs.readFileSync(file, "utf8")); console.log(JSON.stringify([m.files, m.settings])); } catch { console.log("none"); }' "$c" >> "$tmp/$1"; }
same_state() { state now; same "$tmp/$1" "$tmp/now" || { diff "$tmp/$1" "$tmp/now" | cut -c1-300; return 1; }; }
# $@: options of a run. A restore gives the state before it, and another one the state after it.
undoes() { state undo0; run --skip-plugins "$@" > "$tmp/out" && state undo1 && ! same "$tmp/undo0" "$tmp/undo1" && as_announced --restore && same_state undo0 && run --restore && same_state undo1 || { echo "after: $*"; return 1; }; }
restores() {
  full_home restore; state start; undoes --lang en && undoes --lang fr --replace || return 1
  # The oldest state comes last.
  run --restore nope > "$tmp/out" 2>&1; [ $? = 1 ] && [ "$(sed -n 's/^  //p' "$tmp/out")" = "$(cd "$c/volchan-code/backups" && ls -d 2* | sort -r; echo original)" ] || return 1
  # The person's changes: an added file stays, a changed one goes back and is in the new backup.
  echo changed > "$c/skills/tech-debt-audit/SKILL.md"; echo changed > "$c/commands/own.md"; run --restore > "$tmp/out" && says "replaced: skills/tech-debt-audit/SKILL.md, which you changed since. Your version is in the backup made now" && [ "$(cat "$c/skills/tech-debt-audit/SKILL.md" "$c/commands/own.md")" = "$(printf 'mine\nchanged')" ] &&
    [ "$(cat "$(sed -n 's/^backup: the state before this restore is in \(.*\)\. .*/\1/p' "$tmp/out")/skills/tech-debt-audit/SKILL.md")" = changed ] || return 1
  echo mine > "$c/commands/own.md"; run --skip-plugins --replace && undoes --uninstall && run --restore && undoes --restore original && same_state start || return 1
  # Stopped at its very end, it has nothing left to do.
  echo original > "$c/volchan-code/backups/restoring"; run --restore && same_state start && [ ! -e "$c/volchan-code/backups/restoring" ] || return 1
  # The next install knows what is there.
  run --lang en --skip-plugins && state first && run --lang fr --skip-plugins && run --restore && run --skip-plugins && same_state first && run --uninstall && same_state start || return 1
  # Plugins are not touched, and an unknown name changes nothing.
  run --skip-plugins && edit_settings 's.enabledPlugins["x@y"] = true' && run --restore && settings 'assert(s.enabledPlugins["x@y"] && s.theme === "dark" && s.tui === undefined)' || return 1
  files > "$tmp/first"; run --restore ../original > "$tmp/out" 2>&1; [ $? = 1 ] && unchanged first && grep -qE '^  [0-9]{8}-[0-9]{6}-[0-9]+$' "$tmp/out" || return 1
  # The backup it was going to is gone: the newest one there is.
  local b="$c/volchan-code/backups"; rm -rf "$b/original"*; echo original > "$b/restoring"; run --restore && [ ! -e "$b/restoring" ]
}
# A backup from before an uninstall brings back the `original` of its own install, also when the files are the same already or
# the end of the restore runs twice.
restores_another_install() {
  local id; full_home across; run --lang en --skip-plugins --replace && run --lang fr --skip-plugins && run --uninstall && put skills/tech-debt-audit/SKILL.md newer && run --lang en --skip-plugins --replace || return 1
  id=$(cd "$c/volchan-code/backups" && ls -d 2* | head -n 1); run --restore "$id" && grep -q mine "$c/volchan-code/backups/original/skills/tech-debt-audit/SKILL.md" && run --restore "$id" > "$tmp/out" && grep -q '^nothing to restore' "$tmp/out" && echo "$id" > "$c/volchan-code/backups/restoring" && run --restore && run --uninstall && same_tree start || return 1
  # An uninstall that left plugins, gone back to, is still one: the next install saves what is there then.
  full_home left; put plugins/installed_plugins.json '{"plugins":{"ponytail@ponytail":[{"scope":"user"}]}}'; run --lang en --skip-plugins --replace && manifest 'm.plugins["ponytail@ponytail"] = { added: true }' && run --uninstall --skip-plugins && run --restore && run --restore || return 1
  put skills/tech-debt-audit/SKILL.md newer; tree start; run --lang en --skip-plugins --replace && run --uninstall --skip-plugins && same_tree start
}
# Backups of the version before theirs.json, which only hold what their run changed.
restores_older_backups() {
  full_home oldbackup; state start; before_theirs --lang en --skip-plugins && state first && before_theirs --lang fr --skip-plugins --replace || return 1
  as_announced --restore && same_state first && run --restore original && same_state start && run --restore && same_state first || return 1
  new_home oldbackup2 claude git; state start; before_theirs --lang en --skip-plugins && run --restore && same_state start || return 1
  # `original` of an older install that it did not need to change: its settings stay with its scripts.
  old_install b9fef33 && before_theirs --skip-plugins && run --restore original && [ -e "$c/CLAUDE.md" ] && [ -e "$c/statusline/lib.mjs" ] && settings 'assert(s.statusLine)'
}
# $1: the action. An error at one of these changes: nothing is lost, the last line is true, and the same command finishes.
# Then the command that an uninstall prints gives back what was there before the first attempt.
# "moves": the same command stops at each step of the copy that takes the place of a rename, which a container refuses for the
# folders of its image.
refuses_rename="{ const fs = require('fs'), rename = fs.renameSync; fs.renameSync = (...a) => { if (/backups.original[-0-9]*$/.test(a[0])) throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' }); return rename(...a); }; }"
stops_at() { run_with_fault "$refuses_rename const fs = require('fs'); for (const f of ['renameSync', 'rmSync', 'copyFileSync', 'writeFileSync']) { const real = fs[f]; fs[f] = (...a) => { if (new RegExp('$2').test([f, ...a.filter(x => typeof x === 'string')].join(' '))) throw Object.assign(new Error('EIO'), { code: 'EIO' }); return real(...a); }; }" "$1" > "$tmp/out" 2>&1; [ $? = 1 ] || { echo "$1 $2: no error"; return 1; }; }
finishes_after_errors() {
  local at id n step edit="$c/rules/volchan-code.md"; tree before; cp -Rp "$h" "$tmp/base$1"; run "$1" && tree want || return 1
  for at in 'copyFileSync .*tech-debt-audit.SKILL.md' 'renameSync .*settings.json' 'rmSync .*e-cadre.mjs$' '(renameSync|rmSync) .*volchan-code.manifest.json$' moves; do
    rm -rf "$h"; cp -Rp "$tmp/base$1" "$h"
    if [ "$at" != moves ]; then stops_at "$1" "$at" || return 1; else
      for step in 'copyFileSync .*backups.original.*tech-debt-audit.SKILL.md .*unfinished' 'renameSync .*unfinished .*backups.original' 'writeFileSync .*volchan-code-moved' 'rmSync .*backups.original[-0-9]*$'; do stops_at "$1" "$step" || return 1; done
    fi
    if [[ $at == copy* ]]; then grep -q '^error: .*your files are unchanged' "$tmp/out" && same_tree before; else grep -q "^error: .*run ./install.sh $1 again to finish" "$tmp/out"; fi || { echo "$1 $at"; cat "$tmp/out"; return 1; }
    [ -e "$c/statusline/e-cadre.mjs" ] || ! grep -qE 'bash.*statusline/statusline.sh|node.*statusline/e-cadre.mjs' "$c/settings.json" || { echo "$1 $at: settings.json runs a script that is gone"; return 1; }
    # Between the two, the person changes a file, and other attempts made newer backups than the first one.
    if [[ "$1 $at" == --uninstall*settings* ]]; then id=$(cd "$c/volchan-code/backups" && ls -d 2* | tail -n 1); echo edited > "$edit"; for n in 1 2 3 4 5; do cp -Rp "$c/volchan-code/backups/$id" "$c/volchan-code/backups/$id$n"; done; fi
    run_with_fault "$refuses_rename" "$1" > "$tmp/out" && { [[ "$1 $at" != --uninstall*settings* ]] || { [ "$(cat "$edit")" = edited ] && rm "$edit"; }; } && same_tree want && [ -z "$(find "$h" -name '*volchan-code-tmp' -o -name unfinished -o -name volchan-code-moved)" ] || { echo "$1 $at: not finished"; return 1; }
    [ "$1" = --uninstall ] || { [ ! -e "$c/volchan-code/backups/restoring" ] || { echo "$1 $at: not finished"; return 1; }; continue; }
    run $(sed -n 's/^backups: .* \.\/install\.sh \(--restore.*\) brings .*/\1/p' "$tmp/out") > "$tmp/out" && same_tree before || { echo "$1 $at: not given back"; cat "$tmp/out"; return 1; }
    [[ $at != *settings* ]] || grep -rqx edited "$c/volchan-code/backups" || { echo "$1 $at: the change of the person is lost"; return 1; }
  done
}
goes_back_after_errors() {
  # An install that stopped after it wrote settings.json, then finished, still knows what was there.
  full_home errors; run_with_fault "const fs = require('fs'), rename = fs.renameSync; fs.renameSync = (...a) => { if (/e-cadre.mjs$/.test(a[1])) throw Object.assign(new Error('EIO'), { code: 'EIO' }); rename(...a); }" --lang en --skip-plugins --replace > "$tmp/out" 2>&1
  [ $? = 1 ] && grep -q '"model": "opus"' "$c/settings.json" && run --skip-plugins --replace && run --uninstall && same_tree start || return 1
  # A first state that is copied, but not all removed yet, is not one to go back to.
  run --lang en --skip-plugins --replace && stops_at --restore 'rmSync .*backups.original[-0-9]*$' && run --restore && same_tree start || return 1
  # Nor is one that is empty: it is a first install again, which leaves a folder of theirs alone.
  mkdir -p "$c/volchan-code/backups/original" "$c/volchan-code/backups/own"; touch "$c/volchan-code/backups/own/volchan-code-moved"
  run --lang en --skip-plugins --replace && [ -e "$c/volchan-code/backups/original/settings.json" ] && rm "$c/volchan-code/backups/own/volchan-code-moved" && run --uninstall && same_tree start || return 1
  # An uninstall that stopped once `original` had its other name: the next install is a first one.
  local at o; for at in 'rmSync .*backups.original[-0-9]*$' 'rmSync .*volchan-code.manifest.json$'; do
    run --lang en --skip-plugins --replace && stops_at --uninstall "$at" && run --skip-plugins --replace && run --uninstall && same_tree start || { echo "install after --uninstall $at"; return 1; }
    # Gone back to, that state is one without this setup: the install after it adds the files.
    for o in "--skip-plugins --replace" --restore; do
      run --lang en --skip-plugins --replace && stops_at --uninstall "$at" && run $o && run --restore && same_tree start && run --skip-plugins && [ -e "$c/rules/volchan-code.md" ] && run --uninstall && same_tree start || { echo "$o, then --restore, after --uninstall $at"; return 1; }
    done
  done
  new_home replugged claude git; plugin_claude; echo '{"theme":"dark"}' > "$c/settings.json"; run --lang en && stops_at --uninstall 'rmSync .*volchan-code.manifest.json$' && cp -Rp "$h" "$tmp/stopped" && run > "$tmp/out" && says "plugin ponytail@ponytail" || return 1
  rm -rf "$h"; cp -Rp "$tmp/stopped" "$h"; run --restore && run > "$tmp/out" && says "plugin ponytail@ponytail" || return 1
  # One that ended and left the plugins: the one uninstalled since stays so.
  run --uninstall --skip-plugins && (export HOME="$h"; PATH="$h/bin:$PATH"; claude plugin uninstall ponytail@ponytail) && run > "$tmp/out" && ! grep '^plugin ponytail' "$tmp/out" || return 1
  full_home errors2
  run --lang en --skip-plugins --replace && finishes_after_errors --uninstall && run --lang en --skip-plugins --replace && finishes_after_errors --restore
}
# The last version under the name claude-setup.
old_name() { past 574d8b3 "$@"; }
# Homes to start from again, $1 its name.
keep_home() { rm -rf "$tmp/kept $1"; cp -Rp "$h" "$tmp/kept $1"; }
back_home() { rm -rf "$h"; cp -Rp "$tmp/kept $1" "$h"; }
sums() { (cd "$c/$1/backups" && find . -type f -exec cksum {} + | sort); }
# The new files and folder are there and the old ones are not, with every backup in $tmp/sums.
is_renamed() {
  same home/rules/volchan-code.md "$c/rules/volchan-code.md" && [ -z "$(cd "$c" && ls -d rules/*rtk* rules/claude-setup* claude-setup 2>/dev/null)" ] &&
    [ -e "$c/volchan-code/manifest.json" ] && [ -z "$(sums volchan-code | sort - "$tmp/sums" | uniq -d | sort - "$tmp/sums" | uniq -u)" ] || { echo "not renamed"; ls -R "$c/rules" "$c/volchan-code" | head -n 30; return 1; }
}
updates_old_name() {
  full_home renamed; tree bare; state start; old_name --lang en --skip-plugins --replace && old_name --lang fr --skip-plugins && state old && sums claude-setup > "$tmp/sums" && [ -s "$tmp/sums" ] && keep_home old || return 1
  grep -q '"state": "installed"' <<<"$(run --doctor)" && files > "$tmp/before" && run --skip-plugins --dry-run > "$tmp/out" && unchanged before && says "move: claude-setup/ to volchan-code/, with your backups" && says "add: rules/volchan-code.md" && says "remove: rules/claude-setup.md" || return 1
  run --skip-plugins > "$tmp/out" && ! grep '^kept: rules' "$tmp/out" && says "move: claude-setup/ to volchan-code/, with your backups" && is_renamed && files > "$tmp/first" && run --skip-plugins > "$tmp/out" && unchanged first && ! grep -E '^(move|note: .*(both|not used))' "$tmp/out" || return 1
  # Undone, it is the older install again, which an update still recognises.
  state new; run --restore && same_state old && grep -q '"state": "installed"' <<<"$(run --doctor)" && run --skip-plugins && is_renamed && same_state new && run --restore original && same_state start && run --restore && run --uninstall && same_tree bare || return 1
  back_home old; run --skip-plugins && run --restore && renders || return 1
  # Without an install first.
  back_home old; as_announced --uninstall && same_tree bare && run --restore && same_state old || return 1
  back_home old; as_announced --restore original && grep -q '^restore: .*/volchan-code/backups/original$' "$tmp/out" && same_state start && [ ! -e "$c/claude-setup" ] && run --restore && same_state old || return 1
  back_home old; local id; id=$(cd "$c/claude-setup/backups" && ls -d 2* | tail -n 1); as_announced "--restore=$id" && ! same_state old > /dev/null && run --restore && same_state old || return 1
  # After an uninstall of the old version, and with a first state it had not finished to rename.
  back_home old; old_name --uninstall && mkdir "$c/claude-setup/backups/original" && touch "$c/claude-setup/backups/original/claude-setup-moved" "$c/claude-setup/backups/original/x" && keep_home gone && run --restore && same_state old || return 1
  back_home gone; run --skip-plugins --replace && [ ! -e "$c/volchan-code/backups/original/x" ] && run --uninstall && same_tree bare
}
# The instructions are never there twice without a word, and what the person did to them stays.
keeps_changed_rules() {
  new_home rules claude git rtk; old_name --lang en --skip-plugins && keep_home rules && echo mine >> "$c/rules/claude-setup.md" && cp "$c/rules/claude-setup.md" "$tmp/mine.md" || return 1
  local n; for n in 1 2; do
    run --skip-plugins > "$tmp/out" && says "kept: rules/claude-setup.md, which you changed" && same "$tmp/mine.md" "$c/rules/claude-setup.md" && [ "$(ls "$c/rules")" = claude-setup.md ] || { cat "$tmp/out"; return 1; }
  done
  run --doctor > "$tmp/out" && grep -q '"rules/volchan-code.md"' "$tmp/out" && state kept && run --skip-plugins --take rules/volchan-code.md && [ "$(ls "$c/rules")" = volchan-code.md ] && run --restore && same_state kept && run --skip-plugins --replace && sums volchan-code > "$tmp/sums" && is_renamed && run --restore && run --uninstall > "$tmp/out" && says "kept: rules/claude-setup.md, which you changed" || return 1
  # Without a record nothing says whose it is, and the setup still does not come twice.
  back_home rules; echo mine >> "$c/rules/claude-setup.md"; rm -r "$c/claude-setup"; run --skip-plugins > "$tmp/out" && says "kept: rules/claude-setup.md, yours or changed by you" && [ ! -e "$c/rules/volchan-code.md" ] && run --skip-plugins --replace && [ ! -e "$c/rules/claude-setup.md" ] && grep -qx mine "$c/volchan-code/backups/original/rules/claude-setup.md" && run --uninstall && same "$tmp/mine.md" "$c/rules/claude-setup.md" || return 1
  back_home rules; rm -r "$c/claude-setup"; echo mine >> "$c/rules/claude-setup.md"; run --doctor > "$tmp/out" && ! grep '"rules": 1' "$tmp/out" || return 1
  # The first state of the oldest installs had no rules/, and its CLAUDE.md holds the same instructions.
  new_home oldest claude git rtk; past 1dd6ac1 --lang en --skip-plugins && past ea3b65e --skip-plugins && [ -e "$c/rules/claude-setup.md" ] && run --skip-plugins && run --restore original && [ -e "$c/CLAUDE.md" ] && [ ! -e "$c/rules" ] || return 1
  # Through a link, the old one is not removed.
  back_home rules; mv "$c/rules" "$h/dotfiles"; ln -s "$h/dotfiles" "$c/rules"; [ -L "$c/rules" ] || return 0
  for n in 1 2; do run --skip-plugins > "$tmp/out" && says "kept: rules/claude-setup.md, reached through a link: remove it yourself if you do not need it" && says "note: Claude loads both rules/volchan-code.md and rules/claude-setup.md: delete the one you do not need" || return 1; done
}
# Killed before or after one of these changes: every backup and the instructions are there, and the next run finishes.
finishes_the_rename() {
  new_home killed claude git rtk; echo '{"theme":"dark"}' > "$c/settings.json"; put commands/tutor.md mine; old_name --lang en --skip-plugins --replace && state old && sums claude-setup > "$tmp/sums" && keep_home old && run --skip-plugins && state new || return 1
  local at when; for at in 'renameSync .*claude-setup .*volchan-code$' 'renameSync .*unfinished ' 'renameSync .*rules.volchan-code.md$' 'rmSync .*rules.claude-setup.md$' 'rmSync .*rules.claude-setup-rtk.md$' 'renameSync .*manifest.json$'; do for when in before after; do
    back_home old; run_with_fault "const fs = require('fs'); for (const f of ['renameSync', 'rmSync']) { const real = fs[f]; fs[f] = (...a) => { const at = new RegExp('$at').test([f, ...a.filter(x => typeof x === 'string')].join(' ')); if (at && '$when' === 'after') real(...a); if (at) process.kill(process.pid, 'SIGKILL'); return real(...a); }; }" --skip-plugins > "$tmp/out" 2>&1 && { echo "$when $at: not killed"; return 1; }
    [ -n "$(cd "$c/rules" && ls claude-setup.md volchan-code.md 2>/dev/null)" ] && [ "$(cd "$c" && ls -d claude-setup volchan-code 2>/dev/null | wc -l | tr -d ' ')" = 1 ] && run --skip-plugins > "$tmp/out" && ! grep 'stays deleted' "$tmp/out" && is_renamed && same_state new && run --uninstall && [ "$(cat "$c/commands/tutor.md")" = mine ] || { echo "$when $at"; cat "$tmp/out"; return 1; }
  done; done
  # A folder that cannot be renamed is used as it is, until it can.
  back_home old; local refused="const fs = require('fs'), rename = fs.renameSync; fs.renameSync = (...a) => { if (/claude-setup$/.test(a[0])) throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' }); rename(...a); }"
  run_with_fault "$refused" --skip-plugins > "$tmp/out" && grep -q '^note: .*/claude-setup could not be renamed to volchan-code (EXDEV)' "$tmp/out" && [ ! -e "$c/volchan-code" ] && same_state new && run_with_fault "$refused" --restore && same_state old && run --skip-plugins && is_renamed
}
# Killed while it made its files, the version with the old name left them, also behind a link and next to a command.
removes_old_temps() {
  new_home temps claude git; local fault="const fs = require('fs'), rename = fs.renameSync; fs.renameSync = (...a) => { if (/unfinished$/.test(a[0])) process.kill(process.pid, 'SIGKILL'); return rename(...a); }" old=claude-setup-tmp f
  mkdir -p "$h/dotfiles" "$tmp/574d8b3" "$h/.claude-work"; echo '{}' > "$h/.claude-work/.claude.json"; echo '{}' > "$h/dotfiles/settings.json"; ln -s "$h/dotfiles/settings.json" "$c/settings.json"
  unpack 574d8b3 "$tmp/574d8b3"; (cd "$tmp/574d8b3" && run_with_fault "$fault" --lang en --skip-plugins; run_with_fault "$fault" --account work --lang en --skip-plugins) > "$tmp/out" 2>&1
  for f in "$c/rules/claude-setup.md" "$c/commands/tutor.md" "$h/.local/bin/claude-work"; do [ -e "$f.$old" ] || { echo "no $f.$old"; cat "$tmp/out"; return 1; }; done
  # Git Bash copies instead of linking.
  [ ! -L "$c/settings.json" ] || touch "$h/dotfiles/settings.json.$old"; touch "$c/commands/mine.md.$old" "$c/notes.$old"; rm "$c/commands/fix-code.md.$old"; mkdir "$c/commands/fix-code.md.$old"
  run --lang en --skip-plugins --dry-run && [ -e "$c/rules/claude-setup.md.$old" ] && run --here --lang en --skip-plugins && run --account work --lang en --skip-plugins || return 1
  [ "$(cd "$h" && find . -name "*$old" | sort)" = "$(printf './.claude/%s\n' "commands/fix-code.md.$old" "commands/mine.md.$old" "notes.$old")" ] || { (cd "$h" && find . -name "*$old"); return 1; }
}
updates_old_accounts() {
  new_home accounts claude git; old_name --lang en --skip-plugins --account work && others others || return 1; local first="$c" work="$h/.claude-work"
  refuses "but in another account, so nothing was written" && old_name --here --lang en --skip-plugins && others others && keep_home old || return 1
  # Its folder says that it is an account, and its command is still of this setup.
  c="$work"; [ ! -e "$c/.claude.json" ] && run --account work --skip-plugins > "$tmp/out" && says "move: claude-setup/ to volchan-code/, with your backups" && grep -q '^update: .*/claude-work$' "$tmp/out" && grep -q '/\.claude: \./install\.sh$' "$tmp/out" && same_others && [ ! -e "$c/claude-setup" ] && [ -e "$c/rules/volchan-code.md" ] && grep -q 'volchan-code, account work' "$h/.local/bin/claude-work" || { cat "$tmp/out"; return 1; }
  files > "$tmp/first"; run --account work --skip-plugins && unchanged first || return 1
  back_home old; run --account work --uninstall && [ ! -e "$h/.local/bin/claude-work" ] && [ ! -e "$c/rules" ] && same_others && c="$first" && run --skip-plugins > "$tmp/out" && ! grep 'other accounts' "$tmp/out" && [ -e "$c/volchan-code/manifest.json" ]
}
# With two folders, the new one counts and the other is left alone. A file or a broken link in the place of one stops before any write.
handles_both_folders() {
  new_home both claude git; old_name --lang en --skip-plugins && keep_home old && run --skip-plugins && old_name --skip-plugins --here && [ -e "$c/claude-setup/manifest.json" ] && cp -R "$c/claude-setup" "$tmp/older" || return 1
  local o name; for o in --dry-run "" --restore --uninstall; do run --skip-plugins $o > "$tmp/out" && grep -q '^note: .*/claude-setup is not used, .*/volchan-code is\.' "$tmp/out" && [ "$(cd "$c/claude-setup" && find . -type f -exec cksum {} + | sort)" = "$(cd "$tmp/older" && find . -type f -exec cksum {} + | sort)" ] || { echo "both, $o"; cat "$tmp/out"; return 1; }
    [ -n "$o" ] || [ "$(ls "$c/rules")" = volchan-code.md ] || return 1; done
  # The rules the old version wrote again go, also with an uninstall, but not once edited: loaded twice, the install says so.
  back_home old; run --skip-plugins && old_name --skip-plugins --here && [ -e "$c/rules/claude-setup.md" ] && keep_home both && run --uninstall && [ ! -e "$c/rules" ] || return 1
  back_home both; echo mine >> "$c/rules/claude-setup.md"; cp "$c/rules/claude-setup.md" "$tmp/mine.md"
  for o in 1 2; do run --skip-plugins > "$tmp/out" && says "note: Claude loads both rules/volchan-code.md and rules/claude-setup.md: delete the one you do not need" && same "$tmp/mine.md" "$c/rules/claude-setup.md" || return 1; done
  # One that holds no record does not hide the old one, and is not written over.
  back_home old; mkdir "$c/volchan-code"; echo mine > "$c/volchan-code/mine"; run --skip-plugins --dry-run > "$tmp/dry" && run --skip-plugins > "$tmp/out" && for name in dry out; do grep -q '^note: .*/claude-setup keeps its name .* already a .*/volchan-code, .* Move that one away' "$tmp/$name" && ! grep '^move:' "$tmp/$name" || return 1; done && [ "$(ls "$c/volchan-code")" = mine ] && [ -e "$c/claude-setup/backups/original" ] && [ "$(ls "$c/rules")" = volchan-code.md ] || { cat "$tmp/out"; return 1; }
  # Nor one that cannot be read.
  back_home old; mkdir "$c/volchan-code"; touch "$c/volchan-code/mine"; chmod 300 "$c/volchan-code"; run --skip-plugins > "$tmp/out"; o=$?; chmod 700 "$c/volchan-code"; [ $o = 0 ] && grep -q '^note: .*/claude-setup keeps its name' "$tmp/out" || { cat "$tmp/out"; return 1; }
  for name in claude-setup volchan-code; do
    back_home old; rm -r "$c/claude-setup"; echo mine > "$c/$name"; refuses "/$name is not a folder" && refuses "/$name is not a folder" --dry-run || return 1; rm "$c/$name"
    ln -s "$h/none" "$c/$name"; [ ! -L "$c/$name" ] || refuses "/$name is not a folder" || return 1
  done
}
# A clone of this setup in the Claude dir, under the old name: it stays there, with the record it may hold.
keeps_a_clone_there() {
  new_home clone claude git; local there="$c/claude-setup" n; mkdir "$there" && cp -R install.sh setup home "$there" && (cd "$there" && run --lang en --skip-plugins) > "$tmp/out" && ! grep '^move:' "$tmp/out" && [ -e "$there/install.sh" ] && [ -e "$c/volchan-code/manifest.json" ] || return 1
  rm -r "$c"; mkdir -p "$there"; unpack 574d8b3 "$there" && (cd "$there" && run --lang en --skip-plugins) && (cd "$there" && rm -r setup home) && cp -R install.sh setup home "$there" || return 1
  for n in 1 2; do (cd "$there" && run --skip-plugins) > "$tmp/out" && grep -q '^note: .*/claude-setup keeps its name, because a copy of this setup is in it$' "$tmp/out" && [ -e "$there/manifest.json" ] && [ ! -e "$c/volchan-code" ] && [ "$(ls "$c/rules")" = volchan-code.md ] || { cat "$tmp/out"; return 1; }; done
  # Another copy, such as the one of get.sh, leaves the clone there too.
  run --skip-plugins > "$tmp/out" && ! grep '^move:' "$tmp/out" && [ -e "$there/install.sh" ] && [ ! -e "$c/volchan-code" ] || { cat "$tmp/out"; return 1; }
}
# A link to a folder: the link gets the new name, its folder stays where it is, and all goes through it.
renames_a_link() {
  new_home linked claude git; mkdir "$h/dotfiles"; tree start; old_name --lang en --skip-plugins && old_name --lang fr --skip-plugins && state old && mv "$c/claude-setup" "$h/dotfiles/claude-setup" || return 1
  local to; for to in ../dotfiles/claude-setup "$h/dotfiles/claude-setup"; do
    ln -s "$to" "$c/claude-setup"; [ -L "$c/claude-setup" ] || return 0; keep_home linked
    run --skip-plugins > "$tmp/out" && says "move: claude-setup/ to volchan-code/, with your backups" && [ "$(readlink "$c/volchan-code")" = "$to" ] && [ ! -L "$c/claude-setup" ] && [ -e "$h/dotfiles/claude-setup/backups/original" ] && files > "$tmp/first" && run --skip-plugins && unchanged first || return 1
    run --restore && same_state old && run --uninstall && same_tree start && [ -L "$c/volchan-code" ] && run --restore && same_state old || return 1
    back_home linked; as_announced --uninstall && same_tree start && [ -L "$c/volchan-code" ] && [ -d "$h/dotfiles/claude-setup/backups" ] || return 1
    # A link of theirs from one name to the other is one folder, not two.
    back_home linked; ln -s claude-setup "$c/volchan-code"; run --skip-plugins > "$tmp/out" && ! grep 'is not used' "$tmp/out" && [ -L "$c/claude-setup" ] || return 1
    back_home linked; rm "$c/claude-setup"
  done
}
refuses_mixed_options() {
  new_home mixed claude git; local o; files > "$tmp/before"
  for o in "--here --uninstall" "--here --restore" "--here --doctor" "--here --account work" "--uninstall --restore" "--uninstall --take all" "--restore --replace" "--uninstall --lang=fr"; do run $o > "$tmp/out" 2>&1; [ $? = 1 ] && unchanged before && grep -q "^--.* and --.* cannot be used together$" "$tmp/out" || { echo "$o"; cat "$tmp/out"; return 1; }; done
  run --restore > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q '^There is no backup' "$tmp/out" && run --uninstall > "$tmp/out" && grep -q '^nothing to remove' "$tmp/out" && unchanged before || return 1
  echo '{"a": 1,}' > "$c/settings.json"; run --uninstall > "$tmp/out"; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: "*"then run ./install.sh --uninstall again" ]]
}
# Links stay, nothing is removed through them, and another account keeps its own install.
uninstalls_with_links() {
  new_home unlink claude git; mkdir -p "$h/dotfiles/skills" "$c/rules" "$h/work"; echo '{"model":"x"}' > "$h/dotfiles/settings.json"; echo mine > "$h/dotfiles/tutor.md"
  ln -s "$h/dotfiles/settings.json" "$c/settings.json"; ln -s "$h/dotfiles/skills" "$c/skills"; ln -s "$h/dotfiles/tutor.md" "$c/rules/volchan-code.md"; tree start
  account="$h/work" run --lang en --skip-plugins && (cd "$h/work" && find . -type f -exec cksum {} + | sort) > "$tmp/work" && run --lang en --skip-plugins --replace && as_announced --uninstall || return 1
  grep -q '^kept: skills/tech-debt-audit/SKILL.md, reached through a link' "$tmp/out" && [ "$(cat "$h/dotfiles/settings.json" "$h/dotfiles/tutor.md")" = "$(printf '{"model":"x"}\nmine')" ] && rm -r "$h/dotfiles/skills/"* && same_tree start || return 1
  (cd "$h/work" && find . -type f -exec cksum {} + | sort) > "$tmp/after"; same "$tmp/work" "$tmp/after" || return 1
  # Neither read nor written through a link, and a folder of theirs stays.
  local note="$c/volchan-code/backups/restoring"; echo original > "$h/out.md"; ln -sf "$h/out.md" "$note"; run --restore > "$tmp/out" && grep -q '^restore: the state saved in .*/backups/2[0-9-]*$' "$tmp/out" && [ "$(cat "$h/out.md")" = original ] && [ ! -e "$note" ] || return 1
  mkdir "$note" && echo mine > "$note/own" && run --restore && run --lang en --skip-plugins && run --uninstall && [ "$(cat "$note/own")" = mine ]
}
# Runs a program and answers its questions, $1, one per line, each once it is asked, then ends the input. ^C and ^D are the keys.
answer() {
  GIVEN=$1 node -e '
    const left = process.env.GIVEN ? process.env.GIVEN.split("\n") : [], [program, ...args] = process.argv.slice(1); let seen = "";
    const p = require("child_process").spawn(program === "node" ? process.execPath : program, args), keys = { "^C": "\x03", "^D": "\x04", "-": "\n" };
    const read = d => {
      process.stdout.write(d); seen += d;
      if (/^exit \d/m.test(seen)) p.stdin.end();
      if (!/(\): |\]: |type its name: |écris son nom: )$/.test(seen)) return;
      seen = ""; const a = left.shift(); if (a === undefined) p.stdin.end(); else p.stdin.write(keys[a] ?? a + "\n");
    };
    for (const out of [p.stdout, p.stderr]) out.setEncoding("utf8").on("data", read);
    p.stdin.on("error", () => {}); p.on("close", code => process.exit(code ?? 1));
    setTimeout(() => { console.log("still running after a minute"); process.exit(9); }, 60000).unref()' "${@:2}"
}
# In English, whatever this machine speaks.
at_home() { (unset CLAUDE_CONFIG_DIR HC_SESSION HC_TERMINAL_ID CLAUDECODE ANTHROPIC_DEFAULT_MODEL; [ -z "${account:-}" ] || export CLAUDE_CONFIG_DIR="$account"; all=$(cygpath -m "$all" 2>/dev/null || echo "$all"); export LC_ALL=C REVIEWED="$reviewed" NODE_OPTIONS="${NODE_OPTIONS:-} --require \"$all/reviewed.cjs\""; USERPROFILE=$(home_as_node) LOCALAPPDATA="$(home_as_node)/AppData/Local" HOME=$h PATH="$h/bin:/usr/bin:/bin"; export USERPROFILE LOCALAPPDATA HOME PATH; "$@"); }
# The installer as install.sh starts it on a terminal, on every system. $1: the answers, "-" for an empty one, then options. both=2: the
# output is one too, for the screens of the other modes than a first install.
asked() { local given=$1; shift; at_home answer "$given" node setup/install.mjs "$c" "$h/bin/claude" "" "${both:-1}" "" "$@"; }
# install.sh itself, or $starts, on a real terminal, which adds a last line "exit <code>".
on_terminal() {
  local given=$1 pipe=""; shift
  # On macOS, script refuses the socket that node gives as input. On Alpine, cat would hold the answers back.
  if script --version > /dev/null 2>&1; then set -- script -qec "${starts:-bash install.sh} $*" /dev/null; else pipe="cat | "; set -- script -q /dev/null ${starts:-bash install.sh} "$@"; fi
  at_home answer "$given" sh -c "$pipe"'{ "$@"; echo "exit $?"; } | cat' sh "$@"
}
# An own config with four differences: two files, model and theme. On Windows, node does not find this git.
own_config() {
  new_home "$1" claude; printf '#!/bin/sh\nexec "%s" "$@"\n' "$(command -v git)" > "$h/bin/git"; chmod +x "$h/bin/git"
  put CLAUDE.md mine; put commands/own.md mine; put rules/volchan-code.md mine; put skills/own/SKILL.md mine; put skills/create-team/SKILL.md mine
  put settings.json '{"model":"my-model","theme":"my-theme","apiKeyHelper":"secret-value"}'
}
# $1: a home, $2: answers, then the options that do the same.
same_as_options() {
  local new=$1 given=$2; shift 2; rm -rf "${tmp:?}/asked home" "${tmp:?}/options home"
  $new asked; asked "$given" --skip-plugins > "$tmp/out" 2>&1 && state asked || { cat "$tmp/out"; return 1; }
  ! grep secret-value "$tmp/out" && $new options && run --skip-plugins "$@" && state options || return 1
  # The two homes only differ by their name.
  sed 's/options home/asked home/g' "$tmp/options" > "$tmp/expected"; same "$tmp/expected" "$tmp/asked" || { echo "answers: $given"; diff "$tmp/expected" "$tmp/asked" | cut -c1-300; return 1; }
}
no_config() { new_home "$1" claude git; }
# The three languages come first. An answer that is not one is asked again, and the first language is that of the questions.
menu_like_options() {
  local count=14
  same_as_options no_config $'francais\nfr\n-\n-\n-' --lang fr --claude-lang fr && [ "$(grep -c '^Language of this installation (1 of 3)$' "$tmp/out")" = 1 ] && grep -q "^  $count réglages: Claude te répond en français, Opus, plein écran, …$" "$tmp/out" && grep -q "Barre d'état: .* en français$" "$tmp/out" || { cat "$tmp/out"; return 1; }
  same_as_options own_config $'-\n-\n-\n-' --claude-lang english && same_as_options own_config $'-\nfr\nGerman\n9\nd\n1' --lang fr --claude-lang German && grep -q '^  1) Merge: add what is missing, keep everything of yours$' "$tmp/out" && same_as_options own_config $'-\nEN\n3\nitalian\n3' --replace --claude-lang italian || return 1
  # One file and one setting taken, one of each kept, then an update.
  same_as_options own_config $'-\n-\n-\n2\nx\nd\nt\nk\nd\nt\n-' --take rules/volchan-code.md,model --claude-lang en && { grep -q '^  - mine$' "$tmp/out" || no_rights; } && grep -qx "3 of 4   the setting model" "$tmp/out" && grep -qE '^  yours +my-model$' "$tmp/out" && grep -qE '^  ours +opus$' "$tmp/out" || { cat "$tmp/out"; return 1; }
  run --skip-plugins && same_state options && same home/rules/volchan-code.md "$c/rules/volchan-code.md" && [ "$(cat "$c/skills/create-team/SKILL.md")" = mine ] && settings 'assert.deepEqual([s.model, s.theme], ["opus", "my-theme"])' || return 1
  # A folder is taken whole, by its name or by one of its files.
  local name; for name in skills/create-team skills/create-team/SKILL.md; do own_config "folder ${#name}"; run --skip-plugins --take $name && same home/skills/create-team/SKILL.md "$c/skills/create-team/SKILL.md" && [ -d "$c/skills/create-team/references" ] && [ "$(cat "$c/rules/volchan-code.md")" = mine ] || return 1; done
}
# With the output in a file, the questions and their details still show. In 80 columns.
details_on_screen() {
  own_config screen; printf '\n\n\nd\n' | at_home node setup/install.mjs "$c" "$h/bin/claude" "" 1 "" --skip-plugins > "$tmp/out" 2> "$tmp/screen"
  [ ! -s "$tmp/out" ] && ! grep -E 'secret-value|install\.sh|backup:|dry run' "$tmp/screen" && grep -qx '  In both: rules/volchan-code.md, skills/create-team/, model, theme (4 differences)' "$tmp/screen" && grep -qx '  Only yours: CLAUDE.md, 1 command, 1 skill, 1 setting (stays as it is)' "$tmp/screen" &&
    grep -q '^  Files .*hooks/quota-check.mjs' "$tmp/screen" && grep -q autoCompactWindow=400000 "$tmp/screen" &&
    node -e 'const long = require("fs").readFileSync(0, "utf8").split("\n").filter(l => l.length > 91); if (long.length) { console.log(long); process.exit(1); }' < "$tmp/screen" || { cat "$tmp/screen"; return 1; }
  # Their own status line: its command is never shown.
  put settings.json '{"statusLine":{"type":"command","command":"secret-value"}}'; asked $'-\n-\n-\n2\n-\n-\n-' --skip-plugins > "$tmp/out" 2>&1; grep -qx "3 of 3   the setting statusLine" "$tmp/out" && grep -qE '^  yours +…$' "$tmp/out" && grep -qE '^  ours +statusline/(statusline.sh|e-cadre.mjs)$' "$tmp/out" && ! grep secret-value "$tmp/out" || { cat "$tmp/out"; return 1; }
}
# How many plugins, from how many sources, before anything is installed. Their names and commits on demand, next to a config. Enter accepts.
plugins_on_screen() {
  new_home new claude git; plugin_claude; files > "$tmp/before"
  asked $'-\n-\n-\n-\nn' > "$tmp/out" 2>&1; [ $? = 130 ] && unchanged before && [ ! -e "$h/calls" ] && [ ! -e "$h/calls.curl" ] && grep -qx '  31 plugins: from 6 sources, made by others. 0.5 GB, 2 to 5 minutes' "$tmp/out" && [ "$(grep -o 'Press Enter to install' "$tmp/out" | wc -l | tr -d ' ')" = 2 ] || { cat "$tmp/out"; return 1; }
  asked $'-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && [ "$(calls install)" = 31 ] && grep -q "^note: the plannotator plugin needs its CLI.* https://raw.githubusercontent.com/backnotprop/plannotator/$(pin_of plannotator)/scripts/install\." "$tmp/out" || { cat "$tmp/out"; return 1; }
  own_config own; asked $'-\n-\n-\nd' > "$tmp/out" 2>&1; grep -q '^  Plugins .*frontend-design' "$tmp/out" && grep -qF "ayghri/i-have-adhd#$(pin_of i-have-adhd | cut -c1-7)" <(tr '\n' ' ' < "$tmp/out") && grep -qF 'web-scripting' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # From a marketplace of the person, no commit is promised.
  put settings.json '{"enabledPlugins":{"ponytail@ponytail":true},"extraKnownMarketplaces":{"ponytail":{"source":{"source":"github","repo":"DietrichGebert/ponytail"}}}}'
  asked $'-\n-\n-\nd' > "$tmp/out" 2>&1; ! grep -F "ponytail#" "$tmp/out" && [ "$(grep -cF 'i-have-adhd#' "$tmp/out")" = 1 ] || { cat "$tmp/out"; return 1; }
}
# The second account from the menu, then one that has a config already: it gets the menu too, without a third account.
menu_second_account() {
  own_config asked; files > "$tmp/before"; mkdir "$h/.claude-other"; touch "$h/.claude-other/file"; others others
  asked $'-\nfr\n-\n4\n../x\nother\nWork' --skip-plugins > "$tmp/out" 2>&1 && same_others && [ "$(grep -o 'Name for this account' "$tmp/out" | wc -l | tr -d ' ')" = 3 ] || { cat "$tmp/out"; return 1; }
  c="$h/.claude-work"; state asked; own_config options; run --skip-plugins --account work --lang fr --claude-lang en && c="$h/.claude-work" && state options && sed 's/options home/asked home/g' "$tmp/options" > "$tmp/expected" && same "$tmp/expected" "$tmp/asked" || return 1
  c="$h/.claude"; asked $'2\n-\n-\n-\n4\nwork' --skip-plugins > "$tmp/out" 2>&1; [ $? = 130 ] && grep -q '/.claude-work is already used' "$tmp/out" || return 1
  c="$h/.claude-pro"; put .claude.json '{}'; put rules/volchan-code.md mine
  asked $'-\n-\n-\n2\nt' --skip-plugins --account pro > "$tmp/out" 2>&1 && ! grep Separate "$tmp/out" && same home/rules/volchan-code.md "$c/rules/volchan-code.md" || { cat "$tmp/out"; return 1; }
}
# The setup is in the account "work" only. Each file of its status line that goes comes back with an update.
only_work() { own_config "$1"; asked $'-\n-\n-\n4\nwork' --skip-plugins > "$tmp/out" 2>&1 && says "  update   git pull && ./install.sh --account work" && others others && outdated work; }
outdated() { local a; for a; do rm "$h/.claude-$a/statusline/statusline.sh" || return 1; done; }
updated() { [ -e "$h/.claude-$1/statusline/statusline.sh" ]; }
update_after_separate() {
  only_work kept || { cat "$tmp/out"; return 1; }
  # Without a terminal: nothing, and the commands with the same options.
  refuses "run ./install.sh --account work --lang en --skip-plugins. To install in $(cygpath -m "$c" 2>/dev/null || echo "$c") too, run ./install.sh --here --lang en --skip-plugins" && refuses "./install.sh --here --lang en --skip-plugins --dry-run" --dry-run || return 1
  # In one, cancelled, looked at, then updated. The account left alone stays as it is.
  asked q > "$tmp/out" 2>&1; [ $? = 130 ] && unchanged before && grep -qxF '  It is in: ~/.claude-work' "$tmp/out" || { cat "$tmp/out"; return 1; }
  asked - --skip-plugins --dry-run > "$tmp/out" 2>&1 && unchanged before && says "add: statusline/statusline.sh" || return 1
  asked - --skip-plugins > "$tmp/out" 2>&1 && same_others && updated work && says "Updating ~/.claude-work" && [ "$(grep -c Choice "$tmp/out")" = 1 ] || { cat "$tmp/out"; return 1; }
  # Asked for, it installs here: from the question, which leads to the menu, or with the option. Then it is an update again.
  outdated work; asked 2 --dry-run --lang en --skip-plugins > "$tmp/out" 2>&1 && same_others && says "add: hooks/quota-check.mjs" && ! updated work || { cat "$tmp/out"; return 1; }
  asked $'2\n-\n-\n-\n-' --skip-plugins > "$tmp/out" 2>&1 && grep -q '1) Merge' "$tmp/out" && [ -e "$c/hooks/quota-check.mjs" ] && ! updated work || { cat "$tmp/out"; return 1; }
  run --skip-plugins > "$tmp/out" && grep -q 'account work$' "$tmp/out" && ! updated work || return 1
  # What is wrong in the config left alone does not matter to the others.
  only_work wrong && echo '{"a": 1,}' > "$c/settings.json" && refuses "run ./install.sh --account work --lang en --skip-plugins. To"
}
install_beside_another() {
  local o; for o in --here "--take model" --replace; do only_work "beside ${#o}" && run --skip-plugins $o > "$tmp/out" && [ -e "$c/hooks/quota-check.mjs" ] && ! updated work || { cat "$tmp/out"; return 1; }; done
  # One that stopped before its first file is finished by the command it gives.
  only_work stopped; run_with_fault "const fs = require('fs'), rename = fs.renameSync; let n = 0; fs.renameSync = (...a) => { if (++n > 2) throw Object.assign(new Error('EIO'), { code: 'EIO' }); rename(...a); }" --here --lang en --skip-plugins > "$tmp/out" 2>&1
  grep -q 'run ./install.sh again to finish$' "$tmp/out" && [ ! -e "$c/hooks" ] && run --skip-plugins > "$tmp/out" && [ -e "$c/hooks/quota-check.mjs" ] && ! updated work || { cat "$tmp/out"; return 1; }
  # On a terminal the option leads to the menu, where Separate still works.
  only_work menu && asked $'-\n-\n-\n4\nthird' --here --skip-plugins > "$tmp/out" 2>&1 && ! grep -q '1) Update' "$tmp/out" && updated third && [ ! -e "$c/hooks" ] || { cat "$tmp/out"; return 1; }
  # Several: all of them, also after a plugin that failed, but not after one that needs the person.
  c="$h/.claude" outdated third; refuses "run ./install.sh --account third --lang en --skip-plugins, then ./install.sh --account work --lang en --skip-plugins. To" || return 1
  printf '#!/bin/sh\nexit 1\n' > "$h/bin/claude"; asked - > "$tmp/out" 2>&1; [ $? = 1 ] && updated third && updated work && ! grep 'in other accounts' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # A signal that only this process gets while it updates the first one: on Windows it ends at once.
  outdated third work; echo "if (process.env.VOLCHAN_CODE_STARTED) process.kill(process.ppid, 'SIGTERM')" > "$tmp/kill.cjs"
  no_rights || { NODE_OPTIONS="--require \"$tmp/kill.cjs\"" asked - --skip-plugins > "$tmp/out" 2>&1; [ $? = 143 ] && updated third && ! updated work && outdated third || { cat "$tmp/out"; return 1; }; }
  echo '{"a": 1,}' > "$h/.claude-third/settings.json"; asked - --skip-plugins > "$tmp/out" 2>&1; [ $? = 2 ] && [[ $(tail -n 1 "$tmp/out") == "ACTION: "*"--account third again" ]] && ! updated work || { cat "$tmp/out"; return 1; }
}
# A folder with upper-case letters: --account only finds it where the disk ignores the case.
names_upper_case() {
  new_home upper claude git; local first="$c" work="$h/.claude-Work" how; account="$work" run --lang en --skip-plugins || return 1
  how="CLAUDE_CONFIG_DIR='$(cygpath -m "$h" 2>/dev/null || echo "$h")/.claude-Work' ./install.sh"; [ ! -e "$h/.claude-work" ] || how="./install.sh --account work"
  refuses "in another account, so nothing was written. To update that one, run $how --lang en --skip-plugins. To" || return 1
  # The update of the question reaches it, and so do the commands that this one names.
  rm "$work/statusline/statusline.sh"; asked - --skip-plugins > "$tmp/out" 2>&1 && grep -qF "note: $how --restore undoes" "$tmp/out" && [ -e "$work/statusline/statusline.sh" ] && [ ! -e "$first/statusline" ] && [ "$(find "$h" -maxdepth 1 -iname '.claude-work' | wc -l | tr -d ' ')" = 1 ] || { cat "$tmp/out"; return 1; }
  run --here --lang en --skip-plugins && run --skip-plugins > "$tmp/out" && [ "$(grep -ci 'claude-work' "$tmp/out")" = 1 ] && grep -qF "/.claude-Work: $how" "$tmp/out" || { cat "$tmp/out"; return 1; }
}
# CLAUDE_CONFIG_DIR leads to an account without the setup, and ~/.claude has it.
in_config_dir() { export CLAUDE_CONFIG_DIR="$c"; answer "$@"; }
update_from_another_dir() {
  no_config first; run --lang en --skip-plugins && rm "$c/statusline/statusline.sh" || return 1
  c="$h/.claude-work"; mkdir "$c"; echo '{}' > "$c/.claude.json"
  account=$c refuses "To update that one, run env -u CLAUDE_CONFIG_DIR ./install.sh --lang en --skip-plugins. To" || return 1
  at_home in_config_dir - node setup/install.mjs "$c" "$h/bin/claude" "" 1 "" --skip-plugins > "$tmp/out" 2>&1 && [ -e "$h/.claude/statusline/statusline.sh" ] && [ "$(ls -A "$c")" = .claude.json ] || { cat "$tmp/out"; return 1; }
}
# Neither an update, whatever it lacks, nor an option that already says what to do.
no_question() {
  local o; for o in "--take model" --replace --dry-run; do own_config "none ${#o}"; asked "" --lang en --claude-lang en --skip-plugins $o > "$tmp/out" 2>&1 && ! grep -E 'Choice|\?' "$tmp/out" || { cat "$tmp/out"; return 1; }; done
  run --skip-plugins > "$tmp/out" 2>&1 && ! grep Choice "$tmp/out" && rm "$c/statusline/lang" || return 1
  asked "" --skip-plugins > "$tmp/out" 2>&1 && ! grep -E 'Choice|Cancelled' "$tmp/out" && [ "$(cat "$c/statusline/lang")" = en ]
}
# $1: a home, then the answers before each of its questions. $with: an option.
cancels() {
  local new=$1 given end run code; shift; $new cancel; files > "$tmp/before"
  for given; do for end in "" q ^D ^C; do
    # Without a real terminal, these two are only characters.
    run=asked; case "$end" in ^*) [ -n "$has_script" ] || continue; run=on_terminal ;; esac
    $run "$given${given:+${end:+$'\n'}}$end" ${with:-} > "$tmp/out" 2>&1; code=$?; [ $run = asked ] || code=$(sed -n 's/^exit \([0-9]*\).*/\1/p' "$tmp/out")
    [ "$code" = 130 ] && unchanged before && [ "$(grep -cE "Cancelled\. Nothing was written\.|Annulé\. Rien n.a été écrit\." "$tmp/out")" = 1 ] || { echo "answers: $given, then: ${end:-end of input}"; cat "$tmp/out"; return 1; }
  done; done
}
has_script=""; no_rights || has_script=$(command -v script)
cancelled_questions() {
  local to=$'-\n-\n-'
  cancels no_config "" fr $'fr\n-' $'-\n-\n3' "$to" && cancels own_config "$to"$'\nd' "$to"$'\n2' "$to"$'\n2\nk' "$to"$'\n2\nd' "$to"$'\n2\nt\nt\nt' "$to"$'\n4'
}
# An install that lacks a file, with one of theirs, a file and a setting that they changed, and French as the language of the installer.
older_install() {
  no_config "$1"; put commands/own.md mine; both=1 asked $'fr\n-\n-\n-' --skip-plugins > "$tmp/quiet" 2>&1 && rm "$c/statusline/statusline.sh" && echo mine >> "$c/rules/volchan-code.md" && edit_settings 's.model = "my-model"' && rm -f "$h"/calls* || cat "$tmp/quiet"
}
# $1: a home, $2: options, which do the same with a yes on a terminal as without one.
same_with_yes() {
  local new=$1; shift; rm -rf "${tmp:?}/asked home" "${tmp:?}/options home"
  $new asked; both=2 asked - "$@" > "$tmp/out" 2>&1 && [ "$(grep -c '\[1\]' "$tmp/out")" = 1 ] && state asked && $new options && run "$@" > "$tmp/quiet" && state options && sed 's/options home/asked home/g' "$tmp/options" > "$tmp/expected" && same "$tmp/expected" "$tmp/asked" || { cat "$tmp/out"; return 1; }
}
installed_before() { older_install "$1"; run --skip-plugins --take model > "$tmp/quiet"; }
# Only the record changes: its folder gets its new name, and another version is in it.
older_record() {
  no_config "$1"; run --lang en --skip-plugins > "$tmp/quiet"; node -e 'const fs = require("fs"), f = process.argv[1], m = JSON.parse(fs.readFileSync(f)); m.version = "0.1.0"; fs.writeFileSync(f, JSON.stringify(m))' "$c/volchan-code/manifest.json"; mv "$c/volchan-code" "$c/claude-setup"
}
# Only the command of an account is left.
command_left() {
  no_config "$1"; run --lang en --skip-plugins --account work > "$tmp/quiet"; cp "$h/.local/bin/claude-work" "$tmp/command"; run --account work --uninstall > "$tmp/quiet"; cp "$tmp/command" "$h/.local/bin/claude-work"
}
asks_before_changes() {
  local both=2 with option
  # Nothing is written before the yes, whatever the mode. The languages are not asked again.
  cancels older_install "" d && with=--uninstall cancels older_install "" d && with='--take model' cancels older_install "" && with=--restore cancels installed_before "" d || return 1
  older_install shows; asked 2 --skip-plugins > "$tmp/out" 2>&1; [ $? = 130 ] && grep -q '^Mise à jour de ~/.claude (rien' "$tmp/out" && grep -qx '  Ajouté: statusline/' "$tmp/out" && grep -qx '  Gardé: rules/volchan-code.md, model' "$tmp/out" && grep -q '^  Version: ' "$tmp/out" && ! grep -E 'Langue|my-model' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # A folder kept for one of its files is said in words, on the screen and in the details.
  echo mine >> "$c/statusline/e-cadre.mjs"; asked $'d\nq' > "$tmp/out" 2>&1; grep -q '^  Dans statusline/, un fichier est à toi ou modifié par toi' "$tmp/out" && grep -q 'note : les autres fichiers de statusline/' "$tmp/out" || { cat "$tmp/out"; return 1; }
  same_with_yes older_install --skip-plugins && same_with_yes older_install --skip-plugins --take rules/volchan-code.md && grep -qx '  Remplacé: rules/volchan-code.md' "$tmp/out" && same_with_yes older_install --skip-plugins --replace &&
    same_with_yes installed_before --skip-plugins --restore && grep -q '^  Retour à: ' "$tmp/out" && same_with_yes older_install --skip-plugins --uninstall && grep -q '^  Gardé: rules/volchan-code.md, model, 1 commande' "$tmp/out" || return 1
  with=--skip-plugins cancels older_record "" && with='--account work --uninstall' cancels command_left "" && asked - --account work --uninstall > "$tmp/out" 2>&1 && grep -q '^Removed: ~/.local/bin/claude-work$' "$tmp/out" && [ ! -e "$h/.local/bin/claude-work" ] || { cat "$tmp/out"; return 1; }
  # The hooks that herdr's revive mod would add, but not once they are there.
  no_config revive; mkdir -p "$h/.config/herdr-app/mods/revive"; run --lang en --skip-plugins > "$tmp/quiet"; touch "$h/.config/herdr-app/mods/revive/revive.mjs"; asked q --skip-plugins > "$tmp/out" 2>&1; [ $? = 130 ] && grep -qx "  Added: the hooks of herdr's revive mod" "$tmp/out" || { cat "$tmp/out"; return 1; }
  edit_settings 's.hooks.Stop = [{ hooks: [{ type: "command", command: "node revive.mjs" }] }]'; asked "" --skip-plugins > "$tmp/out" 2>&1 && grep -q 'Up to date' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # Nothing to change: it says so, asks nothing and ends well.
  no_config same; run --lang en --skip-plugins > "$tmp/quiet"; files > "$tmp/before"
  for with in "" --dry-run; do asked "" --skip-plugins $with > "$tmp/out" 2>&1 && unchanged before && grep -q 'Up to date\. Nothing was written' "$tmp/out" && ! grep -E '\): |\]' "$tmp/out" || { cat "$tmp/out"; return 1; }; done
  run --uninstall --skip-plugins > "$tmp/quiet"; asked "" --uninstall > "$tmp/out" 2>&1 && grep -q '^nothing to remove' "$tmp/out" || { cat "$tmp/out"; return 1; }
}
# On a terminal it shows the same, says that nothing is written and has no way to go on. To a file, it stays as it was.
dry_run_on_screen() {
  local both=2 new option end
  for new in older_install installed_before no_config own_config; do for option in "" --uninstall "--take model"; do
    $new "$new ${#option}"; files > "$tmp/before"
    for end in - q ""; do
      asked $'d\n'"$end" --skip-plugins --dry-run $option > "$tmp/out" 2>&1 && unchanged before && ! grep -E '\[1\]|dry run: .* do and say' "$tmp/out" || { echo "$new $option, $end"; cat "$tmp/out"; return 1; }
      # Nothing to do has no command to do it.
      case "$new$option" in no_config--uninstall|own_config--uninstall|installed_before|installed_before--take*) ;; *) grep -qF "./install.sh --skip-plugins${option:+ $option}" "$tmp/out" || { cat "$tmp/out"; return 1; } ;; esac
    done
    both=1 asked "" --skip-plugins --dry-run $option > "$tmp/out" 2>&1 && run --skip-plugins --dry-run $option > "$tmp/quiet" && same "$tmp/quiet" "$tmp/out" || return 1
  done; done
}
# After "Update" on the question about the other accounts, each one shows what it changes. A no stops there.
updates_accounts_on_screen() {
  only_work both && asked $'-\n-\n-\n4\nthird' --here --skip-plugins > "$tmp/out" 2>&1 && outdated third && others others || { cat "$tmp/out"; return 1; }
  both=2 asked $'-\n-\nq' --skip-plugins > "$tmp/out" 2>&1; [ $? = 130 ] && updated third && ! updated work && grep -q '^Update of ~/.claude-work ' "$tmp/out" || { cat "$tmp/out"; return 1; }
  both=2 asked $'-\n-' --skip-plugins > "$tmp/out" 2>&1 && updated work && [ ! -e "$c/hooks" ] || { cat "$tmp/out"; return 1; }
}
real_terminal() {
  no_config asked; on_terminal $'fr\n-\n-\n-' --skip-plugins > "$tmp/out" 2>&1 && grep -q '^exit 0' "$tmp/out" && state asked && no_config options && run --skip-plugins --lang fr --claude-lang fr && state options && sed 's/options home/asked home/g' "$tmp/options" > "$tmp/expected" && same "$tmp/expected" "$tmp/asked" || { cat "$tmp/out"; return 1; }
  # The summary of an uninstall names what stays of this setup, in the language of the person.
  no_config speaks; on_terminal $'fr\n-\n-\n-' --skip-plugins > /dev/null 2>&1; echo mine >> "$c/rules/volchan-code.md"
  on_terminal - --uninstall --skip-plugins > "$tmp/out" 2>&1; grep -q 'gardé.*: rules/volchan-code.md, que tu as modifié' "$tmp/out" && [ -e "$c/rules/volchan-code.md" ] || { cat "$tmp/out"; return 1; }
}
# The window, in a terminal of a size that holds it. Enter, again and again. $1: the text that gets a ^C. $with: options. Leaves
# $tmp/out, and $tmp/end: what stays on the screen, without colours. The terminal must get back its cursor, its keys and its settings.
in_window() {
  local line='stty cols 100 rows 44; a=$(stty -g); bash install.sh '"${with:-}"'; code=$?; [ "$a" = "$(stty -g)" ] && echo "same settings"; echo "exit $code"' pipe=""
  if script --version > /dev/null 2>&1; then set -- "${1:-}" script -qec "$line" /dev/null; else pipe="cat | "; set -- "${1:-}" script -q /dev/null bash -c "$line"; fi
  (unset CI NO_COLOR FORCE_COLOR; export TERM=xterm COLORTERM=truecolor PIPE="$pipe"; at_home node -e '
    let [stop, ...args] = process.argv.slice(1), p = require("child_process").spawn("sh", ["-c", process.env.PIPE + "\"$@\" | cat", "sh", ...args]); let seen = "";
    p.stdin.on("error", () => {}); p.stderr.pipe(process.stderr);
    p.stdout.setEncoding("utf8").on("data", d => { process.stdout.write(d); seen += d; const stops = stop && seen.includes(stop), ends = /^exit \d/m.test(seen); if (stops || ends) clearInterval(timer); if (ends) p.stdin.end(); else if (stops) { stop = ""; p.stdin.write("\x03"); } });
    const timer = setInterval(() => { if (seen.includes("\x1b[?25l")) p.stdin.write("\r"); }, 200);
    setTimeout(() => { console.log("still running after a minute"); process.exit(9); }, 60000).unref()' "$@") > "$tmp/out" 2>&1
  node -e 'const all = require("fs").readFileSync(0, "utf8"), at = all.lastIndexOf("\x1b[?25h"), back = at > all.lastIndexOf("\x1b[?25l") && all.lastIndexOf("\x1b[?2004l") > all.lastIndexOf("\x1b[?2004h");
    console.log(require("util").stripVTControlCharacters(all.slice(at)).replace(/\r/g, "") + (back ? "\nterminal given back" : "\nthe terminal keeps the mode of the window"))' < "$tmp/out" > "$tmp/end"
  local i; for i in 'terminal given back' 'same settings'; do grep -qx "$i" "$tmp/end" || { echo "no $i"; cat "$tmp/end"; return 1; }; done
}
end_says() { local i; for i; do grep -q -- "$i" "$tmp/end" || { echo "no $i"; cat "$tmp/end"; return 1; }; done; }
full_window() {
  no_config window; in_window && end_says '^exit 0$' '✓ Volchan code is installed in ~/.claude' 'Added  .*3 skills' 'Claude: English. Status line: English' && ! grep -E '^(plugin |settings merged|ACTION)' "$tmp/end" && settings 'assert.equal(s.language, "english")' || return 1
  # A plugin that fails is named with its reason, and so is the way to finish.
  # The commands show while they run, with what they print: slowly, with codes, a secret, a line written over and a very long one.
  no_config failed; printf '%s\n' '#!/bin/sh' 'case "$*" in *install*unit-testing*) sleep 0.3; printf "\033[31m✘ no such plugin, colours: ${FORCE_COLOR:-no}\033[0m\n" >&2; exit 1 ;; *add*caveman*) ;; *) exit ;; esac' \
    'printf "Adding…"; sleep 0.3; printf "from https://me:secret@host \033[31mred\033[2J\033[0m\n10%%\r"; sleep 0.3; printf "90%%\r"; sleep 0.3; printf "%0999d\n" 7; echo "careful" >&2; sleep 0.3' > "$h/bin/claude"
  in_window && end_says '^exit 1$' '! Volchan code is installed in ~/.claude, without 1 plugin' 'Missing     unit-testing: no such plugin, colours: 1$' 'for what is missing' || return 1
  node -e 'const all = require("util").stripVTControlCharacters(require("fs").readFileSync(0, "utf8")), assert = require("assert");
    for (const text of ["● claude plugin marketplace add JuliusBrussee/caveman", "Adding…  ", "from https://host red  ", "10%  ", "90%  ", "0000…", "careful  ", "● claude plugin install unit-testing@claude-code-workflows", "× no such plugin", "30 / 31 plugins installed"]) assert(all.includes(text), text);
    assert(!all.includes("secret"));' < "$tmp/out" || return 1
  # Ctrl-C at a question, during the plugins, where all that `claude` started stops too, and once all is there.
  no_config early; files > "$tmp/before"; in_window 'Claude answers you in' && end_says '^exit 130$' 'Cancelled. Nothing was written.' && unchanged before || return 1
  no_config late; printf '#!/bin/sh\ncase "$*" in *marketplace*) ;; *install*) sleep 30 & echo "$$ $!" >> "$HOME/calls.pid"; echo started; wait ;; esac\n' > "$h/bin/claude"
  in_window started && end_says '^exit 130$' 'Stopped. 0 of 31 plugins are in' && [ -e "$c/rules/volchan-code.md" ] && [ -s "$h/calls.pid" ] || return 1
  local p; for p in $(cat "$h/calls.pid"); do ! kill -0 "$p" 2>/dev/null || { echo "claude goes on alone"; return 1; }; done
  no_config last; in_window 'Everything is in.' && end_says '^exit 130$' 'Stopped. 31 of 31 plugins are in' && ! grep 'Nothing was written' "$tmp/end"
}
# The other modes have the same window, without the opening: what they are about to do is there at once.
other_windows() {
  local with now
  for with in "" --uninstall --restore; do
    if [ "$with" = --restore ]; then installed_before "window ${#with}"; else older_install "window ${#with}"; fi
    files > "$tmp/before"; for now in Quitter 'Ctrl-C'; do in_window "$now" && end_says '^exit 130$' "Rien n.a été écrit" && unchanged before || return 1; done
    node -e 'const all = require("fs").readFileSync(0, "utf8"), before = all.slice(all.indexOf("\x1b[?25l"), all.indexOf("Quitter")).split("\x1b[?2026h").length; if (before > 3) { console.log(before + " images before the question"); process.exit(1); }' < "$tmp/out" || return 1
    with="$with --skip-plugins" in_window && end_says '^exit 0$' '✓ ' && ! grep -E '^(settings merged|remove: |restore: )' "$tmp/end" || return 1
  done
  older_install 'window dry'; files > "$tmp/before"; with=--dry-run in_window && end_says '^exit 0$' "Essai.*Rien n.a été écrit" 'Gardé  .*rules/volchan-code.md' && unchanged before || return 1
  # A plugin that comes with an update shows its progress there.
  with=""; no_config 'window plugins'; plugin_claude; run --lang en > "$tmp/quiet"; edit_settings 'delete s.enabledPlugins["ponytail@ponytail"]' && node -e 'const fs = require("fs"), f = process.argv[1], m = JSON.parse(fs.readFileSync(f)); delete m.plugins["ponytail@ponytail"]; fs.writeFileSync(f, JSON.stringify(m))' "$c/volchan-code/manifest.json"
  in_window && end_says '^exit 0$' 'Added .*ponytail' '✓ Updated' && grep -q '1 / 1' "$tmp/out" && with=--uninstall in_window && end_says '^exit 0$' '✓ Volchan code is removed' && grep -q 'plugins removed' "$tmp/out"
}
# When the program of plannotator could not be installed, the end gives the command of the note, on one line however long it is.
gives_plannotator_command() {
  no_config note; plugin_claude; run --lang en > "$tmp/out" || return 1
  local command; command=$(sed -n 's/^note: the plannotator plugin needs its CLI\. Run: //p' "$tmp/out")
  no_config end; plugin_claude; echo 'echo "error: no such release" >&2; exit 3' > "$h/plannotator"
  in_window && [ -n "$command" ] && grep -qxF "$command" "$tmp/end" && end_says '^exit 0$' 'was not installed. error: no such release' 'does not work without its program' && no_skills && no_leftovers || { cat "$tmp/end"; return 1; }
}
# The program of plannotator: $program is where its stub installer puts it, and $skills the skills that come with it.
SKILLS='plannotator-annotate plannotator-compound plannotator-last plannotator-review plannotator-setup-goal plannotator-visual-explainer'
skills_there() { (cd "$c/skills" 2>/dev/null && find . -maxdepth 1 -name 'plannotator*' | cut -c3- | sort | paste -sd ' ' -) || true; }
has_skills() { [ "$(skills_there)" = "$SKILLS" ] || { echo "skills: $(skills_there)"; return 1; }; }
no_skills() { [ -z "$(skills_there)" ] || { echo "skills: $(skills_there)"; return 1; }; }
# Nothing of the download stays, in the temp folder that at_home and run give.
no_leftovers() { ! ls -d "${TMPDIR:-/tmp}"/volchan-code-* 2>/dev/null; }
program_there() { if [ -n "$win_home" ]; then [ -e "$h/AppData/Local/plannotator/plannotator.exe" ]; else [ -x "$h/.local/bin/plannotator" ]; fi; }
no_program() { ! program_there || { echo "its program is there"; return 1; }; }
# One that is on the machine already: on PATH, as for most people.
has_program() { printf '#!/bin/sh\necho plannotator 0.1\n' > "$h/bin/plannotator"; chmod +x "$h/bin/plannotator"; }
downloads() { grep -c . "$h/calls.curl" 2>/dev/null || true; }
plannotator_program() {
  local adds_skills='note: the plannotator plugin found its CLI here, so 6 skills of plannotator are added'
  # Yes is the answer of Enter. The pinned script runs, as a file, for the program alone.
  no_config yes; plugin_claude; PLANNOTATOR_RELEASE_DOWNLOAD_URL=https://example.org asked $'-\n-\n-\n-\n-' > "$tmp/out" 2>&1 && program_there && has_skills && no_leftovers && [ "$(downloads)" = 1 ] && grep -q "/plannotator/$(pin_of plannotator)/scripts/install\." "$h/calls.curl" || { cat "$tmp/out"; return 1; }
  if [ -z "$win_home" ]; then grep -qE "^plannotator-darwin-arm64=[0-9a-f]{64} .* from=$" "$h/calls.env" || { cat "$h/calls.env"; return 1; }; fi
  grep -qiE -- '^-?-minimal +-?-non-?interactive +-?-version +v[0-9.]+ *$' <(tr '\r\n' '  ' < "$h/calls.plannotator") && ! grep 'needs its CLI' "$tmp/out" || { cat "$h/calls.plannotator"; return 1; }
  grep -q 'Plannotator: its program and 6 skills' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # An update asks nothing and downloads nothing. An uninstall keeps the program and takes the skills.
  run > "$tmp/out" && [ "$(downloads)" = 1 ] && has_skills && run --uninstall > "$tmp/out" && grep -q '^kept: .*plannotator uninstall$' "$tmp/out" && program_there && no_skills && [ ! -e "$c/skills" ] || { cat "$tmp/out"; return 1; }
  # No: nothing is downloaded, and the install succeeds. The skills come with a later run, once the program is there.
  no_config no; plugin_claude; asked $'-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && [ ! -e "$h/calls.curl" ] && no_skills && grep -q 'needs its CLI' "$tmp/out" && grep -q 'Plannotator: without its program' "$tmp/out" || { cat "$tmp/out"; return 1; }
  run > "$tmp/out" && no_skills && [ ! -e "$h/calls.curl" ] && has_program && run > "$tmp/out" && has_skills && says "$adds_skills" && run > "$tmp/out" && ! grep "$adds_skills" "$tmp/out" || { cat "$tmp/out"; return 1; }
  # Back from the summary, the question starts at the answer it had.
  no_config back; plugin_claude; asked $'-\n-\n-\n2\nb\n-\n-' > "$tmp/out" 2>&1 && [ ! -e "$h/calls.curl" ] || { cat "$tmp/out"; return 1; }
  # Without a terminal, with the program there already, or without the plugin: no question. Nothing is written by a dry run.
  no_config none; plugin_claude; run --lang en > "$tmp/out" && [ ! -e "$h/calls.curl" ] && no_skills && grep -q 'needs its CLI' "$tmp/out" || { cat "$tmp/out"; return 1; }
  no_config there; plugin_claude; has_program; files > "$tmp/before"; run --lang en --dry-run > "$tmp/out" && unchanged before && says 'add: skills/plannotator-review/' || return 1
  asked $'-\n-\n-\n-' > "$tmp/out" 2>&1 && ! grep -q 'needs its program' "$tmp/out" && [ ! -e "$h/calls.curl" ] && has_skills || { cat "$tmp/out"; return 1; }
  no_config skipped; asked $'-\n-\n-\n-' --skip-plugins > "$tmp/out" 2>&1 && ! grep -q 'needs its program' "$tmp/out" && no_skills || { cat "$tmp/out"; return 1; }
  # In a config of their own, after the choice.
  own_config merge; plugin_claude; asked $'-\n-\n-\n1\n-' > "$tmp/out" 2>&1 && program_there && has_skills && [ -e "$c/skills/own/SKILL.md" ] || { cat "$tmp/out"; return 1; }
}
# A program that fails is no failure of the install.
plannotator_program_fails() {
  local what broken='#!/bin/sh\necho error: no such libc >&2; exit 1\n' reviewed=$reviewed
  for what in 'echo "error: no such release" >&2; exit 3' 'mkdir -p "$HOME/.local/bin"; printf %b '"'$broken'"' > "$HOME/.local/bin/plannotator"; chmod +x "$HOME/.local/bin/plannotator"'; do
    no_config "fails ${#what}"; plugin_claude; echo "$what" > "$h/plannotator"; reviewed=$(sha_of "$broken")
    on_terminal $'-\n-\n-\n-\n-' > "$tmp/out" 2>&1; grep -q '^exit 0' "$tmp/out" && no_program && no_skills && no_leftovers && grep -q 'error: no such' <(tr -d '\r\n' < "$tmp/out") && grep -q -- '--minimal --version' "$tmp/out" || { cat "$tmp/out"; return 1; }
  done
  # Another program than the one of the release does not run, and goes.
  reviewed=""; no_config other; plugin_claude; on_terminal $'-\n-\n-\n-\n-' > "$tmp/out" 2>&1; grep -q '^exit 0' "$tmp/out" && [ -e "$h/calls.plannotator" ] && [ ! -e "$h/calls.program" ] && no_program && no_skills && grep -q 'itisnottheonethatthissetupreviewed' <(tr -d '\r\n ' < "$tmp/out") || { cat "$tmp/out"; return 1; }
  # One that cannot be removed is said.
  no_rights || { no_config stays; plugin_claude; echo 'chmod a-w "$HOME/.local/bin"' >> "$h/plannotator"; on_terminal $'-\n-\n-\n-\n-' > "$tmp/out" 2>&1; chmod u+w "$h/.local/bin"; program_there && [ ! -e "$h/calls.program" ] && grep -q 'thissetupcouldnot' <(tr -d '\r\n ' < "$tmp/out") || { cat "$tmp/out"; return 1; }; }
  # The download itself.
  no_config download; plugin_claude; printf '#!/bin/sh\necho "curl: (22) error 404" >&2; exit 22\n' > "$h/bin/curl"
  on_terminal $'-\n-\n-\n-\n-' > "$tmp/out" 2>&1; grep -q '^exit 0' "$tmp/out" && no_skills && no_leftovers && grep -q '(22) error 404' "$tmp/out" || { cat "$tmp/out"; return 1; }
}
# In the window: an installer that asks reaches no terminal, the end says what ~/.local/bin off PATH needs, and ^C stops the download.
plannotator_program_in_window() {
  no_config window; plugin_claude; plannotator_script 'if (read -r x < /dev/tty) 2>/dev/null; then echo asked > "$HOME/asked"; fi; echo question > /dev/tty'
  in_window && end_says '^exit 0$' '^ *export PATH="$HOME/.local/bin:$PATH"$' 'not on your PATH' && [ ! -e "$h/asked" ] && [ -x "$h/.local/bin/plannotator" ] && has_skills && ! grep '^question' "$tmp/out" || return 1
  # So does the next run, which does not ask for the program again.
  run > "$tmp/out" && ! grep 'needs its CLI' "$tmp/out" && says 'note: the plannotator plugin does not find its CLI, since ~/.local/bin is not on your PATH. Add this line to the startup file of your shell, such as ~/.zshrc or ~/.bashrc:' || { cat "$tmp/out"; return 1; }
  no_config stopped; plugin_claude; echo 'echo $$ > "$HOME/calls.pid"; echo downloading; sleep 30' > "$h/plannotator"
  in_window '  downloading' && end_says '^exit 130$' 'Stopped. 31 of 31 plugins are in' 'does not work without its program' && [ -s "$h/calls.pid" ] && ! kill -0 "$(cat "$h/calls.pid")" 2>/dev/null && no_leftovers && no_skills || return 1
  # The next run finishes: with the program there, the skills come.
  has_program; run > "$tmp/out" && has_skills || { cat "$tmp/out"; return 1; }
}
# The line for the PATH, in the startup file of the shell. startup_home NAME: a home whose shell is zsh, or $login. startup: its file. adds: an
# install where the person says yes. line_there: once, as the last line.
LINE='export PATH="$HOME/.local/bin:$PATH" # volchan-code'
TERMINAL='[ ! -f ~/.local/share/volchan-code/terminal.sh ] || . ~/.local/share/volchan-code/terminal.sh # volchan-code'
startup_home() {
  export SHELL="/bin/${login:-zsh}"; no_config "$1"; plugin_claude; startup="$h/${file:-.zshrc}"
  # The installer only asks it whether a text parses.
  [ -x /bin/zsh ] || [ -x /usr/bin/zsh ] || { printf '#!/bin/sh\nexec bash "$@"\n' > "$h/bin/zsh"; chmod +x "$h/bin/zsh"; }
}
# No to the last question, about new versions: terminal_line has its own checks.
adds() { asked $'-\n-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && program_there || { cat "$tmp/out"; return 1; }; }
line_there() { [ "$(tail -n 1 "$startup")" = "$LINE" ] && [ "$(grep -cF 'volchan-code' "$startup")" = 1 ] || { echo "no line in $startup"; cat "$startup" "$tmp/out"; return 1; }; }
# A missing file makes grep fail also when another one has the line.
no_line() { local found; found=$(grep -F volchan-code "$h"/.zshrc "$h"/.zdot/.zshrc "$h"/.bash* "$h"/.profile 2>/dev/null); [ -z "$found" ] || { echo "$found"; return 1; }; }
# What the shell $1 finds in a new terminal.
finds_program() { grep -qx "$h/.local/bin/plannotator" <<<"$(cd "$h" && env -i HOME="$h" PATH=/usr/bin:/bin "$@" 'command -v plannotator' 2>/dev/null)" || { echo "not found by: $*"; return 1; }; }
gone() { grep -qF "$1" "$tmp/out" || { echo "expected: $1"; cat "$tmp/out"; return 1; }; }
path_line_added() {
  local file="" login="" startup
  # One line, the rest as it was, and a copy in the backup. The question names the file, and so does the end.
  startup_home plain; printf 'a=1\r\n# export PATH=$HOME/.local/bin:$PATH\nb=\351\n' > "$startup"; chmod 640 "$startup"; cp -p "$startup" "$tmp/mine"
  adds && line_there && { cat "$tmp/mine"; echo "$LINE"; } > "$tmp/expected" && same "$tmp/expected" "$startup" && [ "$(ls -l "$startup" | cut -c1-10)" = -rw-r----- ] && same "$tmp/mine" "$c/volchan-code/backups/original/volchan-code/.zshrc" || return 1
  says '  Adds: one line to ~/.zshrc, to put it on your PATH' && says 'note: the plannotator plugin finds its CLI in a new terminal: a line added to ~/.zshrc puts ~/.local/bin on your PATH' && ! grep 'Add this line' "$tmp/out" && manifest 'require("assert").match(m.plannotator.path.file, /\/\.zshrc$/)' || { cat "$tmp/out"; return 1; }
  # Again, also in the terminal that lacks the folder: no second line. Deleted, it does not come back.
  cp "$startup" "$tmp/first"; run > "$tmp/out" && same "$tmp/first" "$startup" && gone 'Add this line to the startup file' && asked "" > "$tmp/out" 2>&1 && same "$tmp/first" "$startup" && gone 'in a new terminal: ~/.zshrc puts' || return 1
  cp "$tmp/mine" "$startup"; run > "$tmp/out" && asked "" > "$tmp/out" 2>&1 && same "$tmp/mine" "$startup" || return 1
  # No newline at the end: it is back after an uninstall. A file made for the line goes with it.
  startup_home cut; printf 'a=1\nb=2' > "$startup"; cp "$startup" "$tmp/mine"; adds && line_there && [ "$(sed -n 2p "$startup")" = b=2 ] && run --uninstall > "$tmp/out" && same "$tmp/mine" "$startup" || return 1
  startup_home none; adds && line_there && run --uninstall > "$tmp/out" && [ ! -e "$startup" ] || return 1
  # Through a link, which stays one.
  startup_home link; mkdir "$h/dotfiles"; echo a=1 > "$h/dotfiles/zshrc"; ln -s dotfiles/zshrc "$startup"; adds && line_there && [ -L "$startup" ] && [ ! -L "$h/dotfiles/zshrc" ] && run --uninstall > "$tmp/out" && [ -L "$startup" ] && [ "$(cat "$h/dotfiles/zshrc")" = a=1 ] || return 1
}
# Nothing is written, nor said in the question, without a terminal, with a no, with the folder on PATH, or in a file that has it or cannot be written.
path_line_not_added() {
  local file="" login="" startup
  startup_home quiet; echo a=1 > "$startup"; run --lang en > "$tmp/out" && no_line || return 1
  startup_home refused; echo a=1 > "$startup"; asked $'-\n-\n-\n2\n2\n-' > "$tmp/out" 2>&1 && no_line || return 1
  startup_home onpath; at_home answer $'-\n-\n-\n-\n2\n-' node setup/install.mjs "$c" "$h/bin/claude" "" 1 1 > "$tmp/out" 2>&1 && program_there && no_line && ! grep 'Adds: .* on your PATH' "$tmp/out" || return 1
  startup_home has; echo 'export PATH="$HOME/.local/bin:$PATH"' > "$startup"; adds && no_line && ! grep 'Adds: .* on your PATH' "$tmp/out" && gone 'in a new terminal: ~/.zshrc puts' || return 1
  # With the program there, no terminal means no question, so no yes.
  startup_home there; echo a=1 > "$startup"; program_at_home; run --lang en > "$tmp/out" && no_line && gone 'Add this line to the startup file' || return 1
  startup_home readonly; echo a=1 > "$startup"; chmod 400 "$startup"; [ -w "$startup" ] || { adds && no_line && ! grep 'Adds: .* on your PATH' "$tmp/out" && gone 'Add this line to the startup file' || return 1; }
  startup_home broken; ln -s missing "$startup"; adds && [ -L "$startup" ] && [ ! -e "$h/missing" ] && gone 'Add this line to the startup file' || return 1
  # Where the line would be a part of a command, and a file with two names, that a rename would part.
  startup_home open; printf 'cat <<E\na\n' > "$startup"; cp "$startup" "$tmp/mine"; adds && same "$tmp/mine" "$startup" && ! grep 'Adds: .* on your PATH' "$tmp/out" && gone 'Add this line to the startup file' || return 1
  startup_home hard; echo a=1 > "$startup"; ln "$startup" "$h/other"; adds && no_line && [ "$startup" -ef "$h/other" ] && gone 'Add this line to the startup file' || return 1
  # Changed by another program just before ours takes its place.
  startup_home race; echo a=1 > "$startup"; NODE_OPTIONS="--require \"$(changes_startup)\"" adds && [ "$(cat "$startup")" = $'a=1\nb=2' ] && gone 'Add this line to the startup file'
}
# A program that is in ~/.local/bin already, which the PATH lacks.
program_at_home() { mkdir -p "$h/.local/bin"; printf '#!/bin/sh\necho plannotator 0.1\n' > "$h/.local/bin/plannotator"; chmod +x "$h/.local/bin/plannotator"; }
# It is there at a first install: one question, for the line alone.
path_line_alone() {
  local file="" login="" startup title='The Plannotator plugin does not find its program'
  # Enter is yes. The same line, backup, record and end as with the program's question, and nothing is downloaded.
  startup_home yes; echo a=1 > "$startup"; cp "$startup" "$tmp/mine"; program_at_home; asked $'-\n-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && line_there && [ ! -e "$h/calls.curl" ] && gone "$title" && gone 'one line to ~/.zshrc, to put it on your PATH' &&
    same "$tmp/mine" "$c/volchan-code/backups/original/volchan-code/.zshrc" && says 'note: the plannotator plugin finds its CLI in a new terminal: a line added to ~/.zshrc puts ~/.local/bin on your PATH' && manifest 'require("assert").match(m.plannotator.path.file, /\/\.zshrc$/)' || { cat "$tmp/out"; return 1; }
  # Deleted, it does not come back with an update. An uninstall, then a first install, ask again.
  cp "$tmp/mine" "$startup"; run > "$tmp/out" && asked "" > "$tmp/out" 2>&1 && same "$tmp/mine" "$startup" && ! grep "$title" "$tmp/out" || { cat "$tmp/out"; return 1; }
  run --uninstall > "$tmp/out" && program_there && asked $'-\n-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && line_there && run --uninstall > "$tmp/out" && same "$tmp/mine" "$startup" || { cat "$tmp/out"; return 1; }
  # The uninstall of an install that brought the program leaves it: the next install asks for the line alone.
  startup_home again; adds && line_there && run --uninstall > "$tmp/out" && no_line && asked $'-\n-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && line_there && gone "$title" && [ "$(downloads)" = 1 ] || { cat "$tmp/out"; return 1; }
  # With a config of theirs, after the choice to merge.
  startup_home mine; echo a=1 > "$startup"; put CLAUDE.md mine; program_at_home; asked $'-\n-\n-\n-\n-\n2' > "$tmp/out" 2>&1 && line_there && gone "$title" || { cat "$tmp/out"; return 1; }
  startup_home no; echo a=1 > "$startup"; program_at_home; asked $'-\n-\n-\n2\n2\n-' > "$tmp/out" 2>&1 && no_line && gone "$title" && gone 'Add this line to the startup file' || return 1
  startup_home has; echo 'export PATH="$HOME/.local/bin:$PATH"' > "$startup"; program_at_home; asked $'-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && no_line && ! grep "$title" "$tmp/out" && gone 'in a new terminal: ~/.zshrc puts' || return 1
  file="" login=fish; startup_home fish; program_at_home; asked $'-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && no_line && ! grep "$title" "$tmp/out" && gone 'Add this line to the startup file'
}
# A module that adds a line to the startup file as soon as ours is ready next to it.
changes_startup() {
  printf '%s\n' 'const fs = require("fs"), write = fs.writeFileSync; fs.writeFileSync = (f, ...a) => { write(f, ...a); if (/\.zshrc\.volchan-code-tmp$/.test(f)) fs.appendFileSync(f.replace(/\.volchan-code-tmp$/, ""), "b=2\n"); };' > "$tmp/changes.cjs"; echo "$tmp/changes.cjs"
}
# The file that a new terminal reads, for each shell, and never one that hides another.
path_line_files() {
  local file login startup f
  login=zsh file=.zdot/.zshrc; startup_home zdotdir; mkdir "$h/.zdot"; (export ZDOTDIR="$h/.zdot"; adds) && line_there && [ ! -e "$h/.zshrc" ] || return 1
  # Set where we cannot see it, the file is not known.
  file=""; startup_home zshenv; echo 'ZDOTDIR=$HOME/.zdot' > "$h/.zshenv"; adds && no_line && gone 'Add this line to the startup file' || return 1
  startup_home zsh; adds && line_there && { ! command -v zsh > /dev/null || finds_program "$(command -v zsh)" -ic; } || return 1
  login=bash
  if [ "$(uname -s)" = Darwin ]; then
    for f in .bash_profile .bash_login .profile; do file=$f; startup_home "bash $f"; echo a=1 > "$startup"; echo b=1 > "$h/.profile"; adds && line_there && [ "$(grep -lF volchan-code "$h"/.bash* "$h/.profile" 2>/dev/null)" = "$startup" ] && finds_program /bin/bash -lc || return 1; done
    file=.bash_profile; startup_home "bash none"; adds && line_there || return 1
  else file=.bashrc; startup_home bash; echo a=1 > "$h/.profile"; adds && line_there && [ "$(cat "$h/.profile")" = a=1 ] && finds_program /bin/bash -ic || return 1; fi
  file=""; login=fish; startup_home fish; adds && no_line && [ ! -e "$h/.config" ] && gone 'Add this line to the startup file'
}
# An uninstall works on the file of now: never an older copy.
path_line_removed() {
  local file="" login="" startup args
  startup_home with; printf 'a=1\nb=2\n' > "$startup"; adds && line_there && cp -Rp "$h" "$tmp/with line" || return 1
  back() { rm -rf "$h"; cp -Rp "$tmp/with line" "$h"; }
  for args in --uninstall '--restore original'; do
    # Changed elsewhere, or moved: the rest does not move. A dry run says it and writes nothing.
    back; { echo "$LINE"; printf 'a=1\nc=3\n'; } > "$startup"; files > "$tmp/before"; run $args --dry-run > "$tmp/out" && unchanged before && says 'remove: the line in ~/.zshrc that puts ~/.local/bin on your PATH' || return 1
    run $args > "$tmp/out" && [ "$(cat "$startup")" = $'a=1\nc=3' ] && says 'remove: the line in ~/.zshrc that puts ~/.local/bin on your PATH' && program_there && gone 'run: ~/.local/bin/plannotator uninstall' || return 1
    grep -qxF "$LINE" "$(find "$c/volchan-code/backups" -path '*/backups/2*/volchan-code/.zshrc')" || { echo "no copy in the backup"; return 1; }
    # Changed, it is theirs. Deleted, there is nothing to do.
    back; printf 'a=1\n%s\n' "${LINE/:\$PATH/:/x:\$PATH}" > "$startup"; cp "$startup" "$tmp/mine"; run $args > "$tmp/out" && same "$tmp/mine" "$startup" && says 'kept: the line of this setup in ~/.zshrc, which you changed' || return 1
    back; echo a=2 > "$startup"; run $args > "$tmp/out" && [ "$(cat "$startup")" = a=2 ] && ! grep -F .zshrc "$tmp/out" || { cat "$tmp/out"; return 1; }
    # Other programs need it, but not a file that is none.
    back; echo x > "$h/.local/bin/env"; cp "$h/bin/claude" "$h/.local/bin/claude"; cp "$startup" "$tmp/mine"; run $args > "$tmp/out" && same "$tmp/mine" "$startup" && says 'kept: the line in ~/.zshrc that puts ~/.local/bin on your PATH, which other programs there need' || return 1
    back; echo x > "$h/.local/bin/env"; run $args > "$tmp/out" && [ "$(cat "$startup")" = $'a=1\nb=2' ] || return 1
  done
  # The plugin that stays needs the line: a later uninstall, with the plugin, takes it.
  back; run --uninstall --skip-plugins > "$tmp/out" && line_there && says 'kept: the line in ~/.zshrc that puts ~/.local/bin on your PATH, which the plannotator plugin needs' && run --uninstall > "$tmp/out" && [ "$(cat "$startup")" = $'a=1\nb=2' ] || { cat "$tmp/out"; return 1; }
  # Also when the person removed the plugins and marketplaces meanwhile: the line is then all there is to remove.
  back; run --uninstall --skip-plugins > "$tmp/out" && put plugins/installed_plugins.json '{}' && put plugins/known_marketplaces.json '{}' && rm "$c/settings.json" && run --uninstall > "$tmp/out" && [ "$(cat "$startup")" = $'a=1\nb=2' ] || { cat "$tmp/out"; return 1; }
  # What a restore brings back is the setup, not the line.
  run --restore > "$tmp/out" && [ "$(cat "$startup")" = $'a=1\nb=2' ] && [ -e "$c/rules/volchan-code.md" ] || return 1
  # A file that cannot be changed keeps the line, and the uninstall goes on.
  local stuck='kept: the line in ~/.zshrc that puts ~/.local/bin on your PATH, since the file cannot be changed. Remove it yourself if you do not need it'
  back; chmod 400 "$startup"; [ -w "$startup" ] || { run --uninstall > "$tmp/out" && line_there && says "$stuck" && [ ! -e "$c/rules/volchan-code.md" ] || return 1; }
  back; chmod 000 "$startup"; [ -r "$startup" ] || { run --uninstall > "$tmp/out" && says "$stuck" && [ ! -e "$c/rules/volchan-code.md" ] && chmod 600 "$startup" && line_there || return 1; }
  back; NODE_OPTIONS="--require \"$(changes_startup)\"" run --uninstall > "$tmp/out" && says "$stuck" && [ "$(tail -n 1 "$startup")" = b=2 ] && grep -qxF "$LINE" "$startup" && [ ! -e "$c/rules/volchan-code.md" ] || return 1
  # Another account needs it: the last one takes it away, whichever that is, and its command does not count.
  for args in "" "--account work"; do
    back; run --account work --skip-plugins --lang en > "$tmp/out" && run $args --uninstall > "$tmp/out" && line_there || return 1
    if [ -n "$args" ]; then args=""; else says 'kept: the line in ~/.zshrc that puts ~/.local/bin on your PATH, also used by ~/.claude-work' && args="--account work" || return 1; fi
    run $args --uninstall > "$tmp/out" && [ "$(cat "$startup")" = $'a=1\nb=2' ] || { echo "last: $args"; cat "$tmp/out"; return 1; }
  done
  # Its record cannot be written: the uninstall goes on, and leaves it as it was.
  back; run --account work --skip-plugins --lang en > "$tmp/out" || return 1
  local other="$h/.claude-work/volchan-code/manifest.json"; cp "$other" "$tmp/mine"; chmod 400 "$other"
  [ -w "$other" ] || { run --uninstall > "$tmp/out" && line_there && same "$tmp/mine" "$other" && [ ! -e "$c/rules/volchan-code.md" ] || return 1; }
  # Their own plugin keeps the line too, when nothing else of this setup stays, also the second time.
  startup_home own; echo a=1 > "$startup"; cp "$startup" "$tmp/mine"; program_at_home; put settings.json '{"enabledPlugins":{"plannotator@plannotator":true}}'; put plugins/installed_plugins.json '{"plugins":{"plannotator@plannotator":[{"scope":"user"}]}}'; put plugins/known_marketplaces.json '{"plannotator":{}}'
  asked $'-\n-\n-\n-\n-\n2' --skip-plugins > "$tmp/out" 2>&1 && line_there && run --uninstall --skip-plugins > "$tmp/out" && line_there || { cat "$tmp/out"; return 1; }
  run --uninstall --skip-plugins > "$tmp/out" && line_there && gone 'which the plannotator plugin needs' && run --uninstall > "$tmp/out" && same "$tmp/mine" "$startup" && [ ! -e "$c/volchan-code/manifest.json" ] || { cat "$tmp/out"; return 1; }
}
# On a real terminal, the end names the file and asks for a new terminal, in the language of the person.
path_line_in_window() {
  local file="" login="" startup
  startup_home window; echo a=1 > "$startup"; in_window && end_says '^exit 0$' 'Plannotator  *a line added to ~/.zshrc puts its program on your PATH' '1  Close the Claude Code sessions that are open, then open a new terminal' '2  Then, in one of your projects:' '3  Ask it' && [ "$(cat "$startup")" = "$(printf 'a=1\n%s\n%s' "$TERMINAL" "$LINE")" ] && ! grep -E 'export PATH|not on your PATH' "$tmp/end" || { cat "$startup"; return 1; }
  on_terminal - --uninstall > "$tmp/out" 2>&1; grep -q 'Removed .*the line in' <(tr -d '\r\n' < "$tmp/out") && [ "$(cat "$startup")" = a=1 ] || { cat "$tmp/out"; return 1; }
}
# The question about a new version when a terminal opens. Its line, last in the startup file, and what the accounts share.
shared() { echo "$h/.local/share/volchan-code"; }
asks_there() { [ "$(tail -n 1 "$startup")" = "$TERMINAL" ] && [ "$(grep -cF terminal.sh "$startup")" = 1 ] && same setup/terminal.sh "$(shared)/terminal.sh" && scripts_there || { echo "no line in $startup"; cat "$startup" "$tmp/out"; return 1; }; }
# What a terminal runs is there, and only for this person.
scripts_there() { local f; for f in volchan-terminal volchan-new-version volchan-new-version-notice volchan-new-version-lookup; do same "home/hooks/$f.mjs" "$(shared)/$f.mjs" || return 1; done; [ "$(ls -ld "$(shared)" | cut -c1-10)" = drwx------ ]; }
record_says() { node -e 'const { accounts, wants, lines } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), said = [accounts.length, wants, lines.length].join(" "); if (said !== process.argv[2]) { console.log(said); process.exit(1); }' "$(shared)/terminal.json" "$1"; }
nothing_shared() { [ ! -e "$h/.local/share" ] || { find "$h/.local"; return 1; }; }
TITLE='Ask you about new versions when a terminal opens?'
terminal_line() {
  local file="" login="" startup
  # Without a terminal, only a line that says how. It works once the person adds it, and the next install keeps it as theirs to have.
  startup_home how; printf 'a=1' > "$startup"; cp "$startup" "$tmp/mine"; run --lang en --skip-plugins > "$tmp/out" && same "$tmp/mine" "$startup" && says 'note: to be asked about a new version when a terminal opens, add this line to ~/.zshrc:' && says "  $TERMINAL" && record_says '1  0' && [ "$(cat "$(shared)/due")" = '0 0' ] || return 1
  files > "$tmp/first"; run --skip-plugins > "$tmp/out" && unchanged first || return 1
  printf 'a=1\n%s\n' "$TERMINAL" > "$startup"; run --skip-plugins > "$tmp/out" && ! grep 'to be asked about' "$tmp/out" && asks_there && record_says '1 true 1' && both=2 asked "" --skip-plugins > "$tmp/out" 2>&1 && ! grep -F "$TITLE" "$tmp/out" && run --uninstall > "$tmp/out" && [ "$(cat "$startup")" = a=1 ] && nothing_shared || { cat "$tmp/out"; return 1; }
  # An update asks once, before its summary. Yes: the line, the file as it was in the backup, and all back after an uninstall.
  startup_home yes; printf 'a=1\r\nb=\351' > "$startup"; chmod 640 "$startup"; cp -p "$startup" "$tmp/mine"; run --lang en --skip-plugins > "$tmp/out" || return 1
  both=2 asked $'-\n-' --skip-plugins > "$tmp/out" 2>&1 && asks_there && record_says '1 true 1' && gone '  Added: a line in ~/.zshrc that asks about new versions' && gone 'Updated.' && [ "$(ls -l "$startup" | cut -c1-10)" = -rw-r----- ] && same "$tmp/mine" "$(find "$c/volchan-code/backups" -path '*/backups/2*/volchan-code/.zshrc')" || { cat "$tmp/out"; return 1; }
  both=2 asked "" --skip-plugins > "$tmp/out" 2>&1 && ! grep -F "$TITLE" "$tmp/out" && gone 'Up to date. Nothing was written.' || return 1
  # Deleted, it does not come back.
  cp "$startup" "$tmp/with"; cp "$tmp/mine" "$startup"; run --skip-plugins > "$tmp/out" && both=2 asked "" --skip-plugins > "$tmp/out" 2>&1 && same "$tmp/mine" "$startup" || return 1
  cp "$tmp/with" "$startup"; files > "$tmp/before"; run --uninstall --dry-run > "$tmp/out" && unchanged before && says 'remove: the line in ~/.zshrc that asks about a new version' && run --uninstall > "$tmp/out" && same "$tmp/mine" "$startup" && nothing_shared || return 1
  # No: remembered, and nothing else to do.
  startup_home no; echo a=1 > "$startup"; run --lang en --skip-plugins > "$tmp/out" && both=2 asked $'2' --skip-plugins > "$tmp/out" 2>&1 && gone 'Up to date. Volchan code' && [ "$(cat "$startup")" = a=1 ] && record_says '1 false 0' && [ "$(backups)" = 1 ] || { cat "$tmp/out"; return 1; }
  both=2 asked "" --skip-plugins > "$tmp/out" 2>&1 && ! grep -F "$TITLE" "$tmp/out" && run --skip-plugins > "$tmp/out" && ! grep 'to be asked about' "$tmp/out" || return 1
  # Cancelled, at the question or after it, nothing is written, the answer neither.
  with=--skip-plugins both=2 cancels waiting_home "" - || return 1
  # What asks nothing else does not ask this: a dry run, and options that decide.
  waiting_home silent; files > "$tmp/before"; both=2 asked "" --skip-plugins --dry-run > "$tmp/out" 2>&1; ! grep -F "$TITLE" "$tmp/out" && unchanged before && both=2 asked - --skip-plugins --take model > "$tmp/out" 2>&1; ! grep -F "$TITLE" "$tmp/out" && record_says '1  0' || return 1
}
waiting_home() { startup_home "$1"; echo a=1 > "$startup"; run --lang en --skip-plugins > "$tmp/quiet"; }
yes_home() { waiting_home "$1"; both=2 asked $'-\n-' --skip-plugins > "$tmp/out" 2>&1 && asks_there || { cat "$tmp/out"; return 1; }; }
# Its place in the file: with the other line, in each order, in no file yet, in one that cannot get it, and changed by the person.
terminal_line_file() {
  local file="" login="" startup first text
  # A first install puts both in. The one for the PATH comes last there, and first when an update adds the other.
  for first in new update; do for text in '' a=1 $'a=1\n'; do
    startup_home "$first ${#text}"; [ -z "$text" ] || printf %s "$text" > "$startup"; [ -z "$text" ] || cp "$startup" "$tmp/mine"
    if [ $first = new ]; then asked $'-\n-\n-\n-\n-\n-' > "$tmp/out" 2>&1 && [ "$(tail -n 2 "$startup")" = "$TERMINAL"$'\n'"$LINE" ]
    else asked $'-\n-\n-\n-\n2\n-' > "$tmp/out" 2>&1 && line_there && rm -rf "$(shared)" && run > "$tmp/quiet" && both=2 asked $'-\n-' > "$tmp/out" 2>&1 && [ "$(tail -n 2 "$startup")" = "$LINE"$'\n'"$TERMINAL" ]; fi || { cat "$startup" "$tmp/out"; return 1; }
    # The other line can stay longer, for the plugin.
    run --uninstall --skip-plugins > "$tmp/out" && line_there || return 1
    run --uninstall > "$tmp/out" && { if [ -n "$text" ]; then same "$tmp/mine" "$startup"; else [ ! -e "$startup" ]; fi; } && [ ! -e "$(shared)" ] || { cat "$startup" "$tmp/out"; return 1; }
  done; done
  # No question where the line could not go in.
  startup_home open; printf 'cat <<E\na\n' > "$startup"; run --lang en --skip-plugins > "$tmp/out" && ! grep 'to be asked about' "$tmp/out" && both=2 asked "" --skip-plugins > "$tmp/out" 2>&1 && ! grep -F "$TITLE" "$tmp/out" && nothing_shared || return 1
  # Changed, it is theirs: it stays, silent without our files.
  yes_home changed; printf 'a=1\n  %s\n' "$TERMINAL" > "$startup"; cp "$startup" "$tmp/mine"; run --uninstall > "$tmp/out" && same "$tmp/mine" "$startup" && says 'kept: the line of this setup in ~/.zshrc, which you changed' && nothing_shared && [ -z "$(HOME=$h bash -eu "$startup" 2>&1)" ] || return 1
  yes_home stuck; chmod 400 "$startup"; [ -w "$startup" ] || { run --uninstall > "$tmp/out" && asks_kept 'since the file cannot be changed. Remove it yourself if you do not need it' && nothing_shared || return 1; }
  # Nothing to say about a file that never had it.
  waiting_home never; chmod 000 "$startup"; [ -r "$startup" ] || { run --uninstall > "$tmp/out" && ! grep -F .zshrc "$tmp/out" && nothing_shared || return 1; }
  # Not ours, in that folder: it stays.
  yes_home own; echo mine > "$(shared)/mine"; run --uninstall > "$tmp/out" && [ "$(ls "$(shared)")" = mine ] && [ "$(cat "$startup")" = a=1 ]
}
asks_kept() { grep -qxF "$TERMINAL" "$startup" && says "kept: the line in ~/.zshrc that asks about a new version, $1"; }
# One line and one question for all the accounts. The last one that goes takes them away.
terminal_line_accounts() {
  local file="" login="" startup args
  for args in "" "--account work"; do
    yes_home "accounts ${#args}"; run --account work --skip-plugins --lang en > "$tmp/out" && ! grep 'to be asked about' "$tmp/out" && asks_there && record_says '2 true 1' || return 1
    both=2 asked "" --account work --skip-plugins > "$tmp/out" 2>&1 && ! grep -F "$TITLE" "$tmp/out" || return 1
    run $args --uninstall > "$tmp/out" && asks_there && record_says '1 true 1' || return 1
    if [ -n "$args" ]; then asks_kept 'also used by ~/.claude' && args=""; else asks_kept 'also used by ~/.claude-work' && args="--account work"; fi || return 1
    run $args --uninstall > "$tmp/out" && [ "$(cat "$startup")" = a=1 ] && nothing_shared || return 1
  done
}
# A shell of the person, $1, on a real terminal. $2: the answer to the question, if there is one. $early: typed before it, without Enter, once
# the startup file says "type now"; its file "typed" of the HOME then says that the terminal has it. $left: what the last prompt must hold,
# $early without it. Keys go out for what is on the screen only. It leaves at that prompt.
opens() {
  local pipe=""; if script --version > /dev/null 2>&1; then set -- "$2" script -qec "exec $1" /dev/null; else pipe="cat | "; set -- "$2" script -q /dev/null $1; fi
  env -i HOME="$h" PATH="$h/bin:/usr/bin:/bin" TERM=xterm PIPE="$pipe" EARLY="${early:-}" LEFT="${left:-${early:-}}" ${with:-A=1} "$h/bin/node" -e '
    const [answer, ...args] = process.argv.slice(1), p = require("child_process").spawn("sh", ["-c", process.env.PIPE + "\"$@\" | cat", "sh", ...args]); let seen = "", timer;
    const { EARLY, LEFT, HOME } = process.env, last = ("P> " + LEFT).trimEnd();
    p.stdin.on("error", () => {}); p.stderr.pipe(process.stdout);
    p.stdout.setEncoding("utf8").on("data", d => {
      process.stdout.write(d); seen = require("util").stripVTControlCharacters(seen + d); clearTimeout(timer);
      if (EARLY && /type now\s*$/.test(seen)) { seen = ""; p.stdin.write(EARLY); }
      else if (EARLY && seen.trim() === EARLY) require("fs").writeFileSync(HOME + "/typed", "");
      else if (/N\] $/.test(seen)) { seen = ""; p.stdin.write(answer + "\n"); }
      else if (seen.trimEnd().endsWith(last)) timer = setTimeout(() => { seen = ""; if (LEFT) console.log("\n[" + LEFT + "] is on the prompt"); p.stdin.end("\x15exit\n"); }, 200); });
    if (process.env.HAS_COMMAND) p.stdin.end();
    p.on("close", () => process.exit());
    setTimeout(() => { console.log("\nstill running after a minute, waiting for the prompt [" + last + "]"); process.exitCode = 9; p.stdin.end("\x15exit\n"); setTimeout(() => process.exit(), 2000); }, 60000).unref()' "$@" > "$tmp/out" 2>&1
}
due_says() { local i; for i in {1..120}; do grep -qE "^[0-9]+ $1\$" "$(shared)/due" && return; sleep 0.5; done; echo "due after a minute: $(cat "$(shared)/due")"; return 1; }
# A day later: time to ask, but not to look.
next_day() { echo 1 > "$(shared)/asked"; echo "$(($(date +%s) + 9000)) 1" > "$(shared)/due"; }
updates_run() { [ "$(cat "$h/asked for" 2>/dev/null | wc -l | tr -d ' ')" = "$1" ]; }
terminal_question() {
  local file login startup shell with="" left="" asks='Volchan code v99.0.0 is available (you have v' count can
  for login in zsh bash newer; do
    can=1 file=.zshrc shell="/bin/zsh -i"; [ -x /bin/zsh ] || shell="/usr/bin/zsh -i"
    if [ $login != zsh ]; then if [ "$(uname -s)" = Darwin ]; then file=.bash_profile shell="/bin/bash -l"; else file=.bashrc shell="/bin/bash -i"; fi; fi
    # macOS has bash 3.2. Where another one is installed, it has its turn.
    if [ $login = newer ]; then [ "$(uname -s)" = Darwin ] && [ "$(command -v bash)" != /bin/bash ] || continue; shell="$(command -v bash) -l" login=bash; fi
    [ -x "${shell% *}" ] || continue
    [ $login = zsh ] || ${shell% *} -c '[ "${BASH_VERSINFO-0}" -ge 4 ]' || can=""
    startup_home "shell ${can:-3} $login"
    printf "PS1='P> '\n" > "$startup"; run --lang en --skip-plugins > "$tmp/quiet"; both=2 asked $'-\n-' --skip-plugins > "$tmp/out" 2>&1 && asks_there || return 1
    mkdir -p "$h/.local/bin" "$c/statusline-sessions"; cp "$h/bin/node" "$h/.local/bin/node"
    # Never the online command, nor GitHub: /etc/zshenv can put another curl first.
    printf '#!/bin/sh\necho "$*" >> "%s/asked for"\necho %s\n' "$h" "'echo \"updates [\${CLAUDE_CONFIG_DIR-}]\"; [ -t 1 ] && (: < /dev/tty) && echo on a terminal'" > "$h/stub"; chmod +x "$h/stub"
    node -e 'const fs = require("fs"), [dir, stub] = process.argv.slice(1), edit = (f, ...all) => fs.writeFileSync(f, all.reduce((text, [a, b]) => text.replaceAll(a, b), fs.readFileSync(f, "utf8")));
      edit(dir + "/volchan-new-version-notice.mjs", ["curl -fsSL", `"${stub}"`], ["wget -qO-", "false"], ["https://raw.githubusercontent.com", "http://127.0.0.1:1"]); edit(dir + "/volchan-new-version-lookup.mjs", ["https://github.com", "https://127.0.0.1:1"]);' "$(shared)" "$h/stub"
    ! grep 'curl -\|githubusercontent' "$(shared)/volchan-new-version-notice.mjs" || return 1
    # What is in a Claude dir never runs: someone else can have made that folder again.
    for count in terminal new-version new-version-notice new-version-lookup; do echo 'require("fs").writeFileSync(process.env.HOME + "/ran", "")' > "$c/hooks/volchan-$count.mjs"; done
    printf '{"captured_at":%s,"version":"99.0.0"}' "$(date +%s)" > "$c/statusline-sessions/new-version.json"
    # Just installed: the first terminal looks in the background, and the next one asks. Not for an agent, nor for one command.
    opens "$shell" n && ! grep -F "$asks" "$tmp/out" && due_says '[1-9][0-9]+' || { cat "$tmp/out"; return 1; }
    for with in CLAUDECODE=1 CI=1 VOLCHAN_CODE_NO_VERSION_CHECK=1 TERM=dumb; do opens "$shell" n && ! grep -F "$asks" "$tmp/out" || return 1; done; with=""
    with=HAS_COMMAND=1 opens "$shell -c true" n && ! grep -F "$asks" "$tmp/out" && [ ! -e "$(shared)/asked" ] || return 1
    # A node that fails, as the one of a version manager can, says nothing. No program of the current folder runs, and that folder stays.
    mkdir "$h/failing"; printf '#!/bin/sh\necho "no version is set" >&2\nexit 126\n' > "$h/failing/node"; chmod +x "$h/failing/node"
    cp "$startup" "$tmp/mine"; { echo 'PATH="$HOME/failing:$PATH"'; cat "$tmp/mine"; } > "$startup"; opens "$shell" y && ! grep -E 'no version|99.0.0' "$tmp/out" && [ ! -e "$(shared)/asked" ] || { cat "$tmp/out"; return 1; }
    for count in stty date; do printf '#!/bin/sh\necho %s >> "$HOME/planted"\nexec /bin/%s "$@"\n' $count $count > "$h/failing/$count"; chmod +x "$h/failing/$count"; done
    { echo 'cd ~/failing; PATH=".:$PATH" CDPATH=.:/; cd() { echo moved; }; chpwd() { echo moved; }; alias cd="echo moved"; zshexit() { echo bye; }; trap "echo \"in \${PWD##*/}\"; /bin/stty -a </dev/tty" EXIT'; cat "$tmp/mine"; } > "$startup"
    opens "$shell" n && gone "$asks" && gone 'in failing' && ! grep -E 'no version|moved' "$tmp/out" && [ ! -e "$h/planted" ] || { cat "$tmp/out" "$h/planted"; return 1; }
    # The instant prompt of powerlevel10k: the terminal comes back with the first prompt.
    if [ $login = zsh ]; then
      cp "$startup" "$tmp/planted"; { echo '/bin/stty rows 24 columns 80; exec {in}<&0 {out}>&1 </dev/null >/dev/null; __p9k_instant_prompt_active=1; zle-line-init() { exec <&$in >&$out; }; zle -N zle-line-init'; cat "$tmp/planted"; } > "$startup"
      # What zshexit prints is no answer. Then the terminal is as before for the commands. After the update, the cursor never goes up over its text.
      for count in n y; do
        next_day; opens "$shell" $count && gone "$asks" && gone 'in failing' && gone 'susp = ^Z;' && ! grep moved "$tmp/out" && [ ! -e "$h/planted" ] || { cat "$tmp/out" "$h/planted"; return 1; }
      done
      gone 'on a terminal' && ! sed '1,/^on a terminal/d' "$tmp/out" | grep "$(printf '\033')"'\(\[[0-9]*A\|M\)' && updates_run 1 && rm "$h/asked for" || { cat -v "$tmp/out"; return 1; }
      # Options of theirs: no error, and the terminal opens. With ignore_braces it does not ask.
      cp "$startup" "$tmp/planted"
      for count in 'setopt ignore_braces' 'setopt ksh_arrays no_unset'; do
        next_day; { head -n 1 "$tmp/planted"; echo "$count"; cat "$tmp/mine"; } > "$startup"
        opens "$shell" n && gone 'P> ' && ! grep -E 'not found|not set' "$tmp/out" && { [ "$count" = 'setopt ignore_braces' ] || gone "$asks"; } || { cat "$tmp/out"; return 1; }
      done
      # Without node, what zshexit prints is no question.
      next_day; { echo 'whence() { return 1; }; zshexit() { echo bye; }'; cat "$tmp/mine"; } > "$startup"; opens "$shell" n && ! grep 'bye bye' "$tmp/out" || { cat "$tmp/out"; return 1; }
    fi
    # A DEBUG trap that prints, for the title of the window: the terminal does not wait.
    next_day; { echo '[ -z "${BASH_VERSION-}" ] || set -T; trap "printf \"\\033]0;x\\007\"" DEBUG'; cat "$tmp/mine"; } > "$startup"; opens "$shell" n || { cat "$tmp/out"; return 1; }
    cp "$tmp/mine" "$startup"
    next_day
    if [ -n "$can" ]; then
      # Yes updates this account, with its screens. Then no question before the next day.
      opens "$shell" y && gone "$asks" && gone 'updates []' && gone 'on a terminal' && updates_run 1 && due_says '[1-9][0-9]+' || { cat "$tmp/out"; return 1; }
      opens "$shell" y && ! grep -F "$asks" "$tmp/out" || return 1
      # What is typed already is for the prompt, also without its Enter: no question, so no yes.
      next_day; cp "$startup" "$tmp/mine"; echo 'echo type now; for _ in {1..1200}; do [ -e "$HOME/typed" ] && break; sleep 0.05; done' >> "$startup"
      early=y opens "$shell" "" && gone 'Volchan code v99.0.0 is available' && ! grep -F '[y/N]' "$tmp/out" && updates_run 1 || { cat "$tmp/out"; return 1; }
      cp "$tmp/mine" "$startup"
      # The next day. Anything but yes goes on, and asks no more that day. In the language of the status line.
      next_day; echo fr > "$c/statusline/lang"
      opens "$shell" "" && gone 'Volchan code v99.0.0 est disponible (tu as la v' && gone 'jour ? [o/N]' && updates_run 1 || { cat "$tmp/out"; return 1; }
      # Another text is not lost, and does not run: zsh has it on the prompt, bash says it.
      next_day; [ $login != zsh ] || left='touch ran'; opens "$shell" 'touch ran' && updates_run 1 && [ ! -e "$h/ran" ] && [ ! -e ran ] && if [ $login = zsh ]; then gone '[touch ran] is on the prompt'; else gone 'Pas lancé : touch ran'; fi || { cat "$tmp/out"; return 1; }
      left=""
    else
      # No question where the shell cannot see what is typed already: only the command.
      opens "$shell" y && gone "$asks" && gone 'To update, run:' && gone "\"$h/stub\" http://127.0.0.1:1/volchan/volchan-code/main/get.sh | env -u CLAUDE_CONFIG_DIR sh" && ! grep -F '[y/N]' "$tmp/out" && updates_run 0 && due_says '[1-9][0-9]+' || { cat "$tmp/out"; return 1; }
    fi
    opens "$shell" y && ! grep -F 99.0.0 "$tmp/out" || return 1
    # A variable that is read-only: silent. One that is exported: a shell started from there does not have our function. One that
    # gets something before our part: that part goes all the same.
    if [ $login != zsh ]; then
      next_day; cp "$startup" "$tmp/mine"; { echo 'readonly PROMPT_COMMAND=:'; cat "$tmp/mine"; } > "$startup"; opens "$shell" n && ! grep -iE '99.0.0|readonly|volchan' "$tmp/out" || { cat "$tmp/out"; return 1; }
      { echo 'export PROMPT_COMMAND=:'; cat "$tmp/mine"; echo 'PROMPT_COMMAND="true;$PROMPT_COMMAND"; trap "declare -p PROMPT_COMMAND" EXIT'; echo "bash --norc -ic 'eval \"\$PROMPT_COMMAND\"'"; } > "$startup"; opens "$shell" n && gone 99.0.0 && ! grep -E 'not found|__volchan' "$tmp/out" || { cat "$tmp/out"; return 1; }
      cp "$tmp/mine" "$startup"
    fi
    # Damaged or gone, silent.
    for count in '1 $(touch x)' '1' '' 'x 1' '-1 1'; do echo "$count" > "$(shared)/due"; opens "$shell" y && ! grep -iE '99.0.0|error|not found|bad|volchan' "$tmp/out" && [ ! -e "$h/x" ] || return 1; done
    rm -rf "$(shared)"; opens "$shell" y && ! grep -iE 'no such|not found|volchan' "$tmp/out" && [ ! -e "$h/ran" ] || return 1
  done
}
# Another shell, which can read ~/.profile, stops at the first line.
terminal_other_shell() { local shell; for shell in dash ksh; do ! command -v $shell > /dev/null || [ "$(HOME=$tmp $shell -euc '. ./setup/terminal.sh; echo after' 2>&1)" = after ] || return 1; done; }
# Its skills: Claude can start them, the files of the person stay, and they follow the commit of the plugin.
plannotator_skills() {
  no_config skills; plugin_claude; has_program; put skills/plannotator-last/SKILL.md mine; put skills/plannotator-other/SKILL.md mine
  local review="$c/skills/plannotator-review"
  run --lang en > "$tmp/out" && [ "$(cat "$c/skills/plannotator-last/SKILL.md")" = mine ] && [ ! -e "$c/skills/plannotator-last/references" ] && [ ! -e "$review/SKILL.test.ts" ] && [ -e "$review/references/more.md" ] && [ ! -e "$c/skills/plannotator-inbox" ] || { cat "$tmp/out"; return 1; }
  # Only the header loses the line, but not that of the one that only the person starts.
  [ "$(grep -c 'disable-model-invocation' "$review/SKILL.md")" = 1 ] && [ "$(sed -n 3p "$review/SKILL.md")" = --- ] && [ "$(grep -c 'disable-model-invocation' "$c/skills/plannotator-compound/SKILL.md")" = 2 ] || { cat "$review/SKILL.md"; return 1; }
  files > "$tmp/first"; run > "$tmp/out" && unchanged first || return 1
  # The commit moves: ours follow, but not one that is changed or deleted.
  echo more >> "$c/skills/plannotator-annotate/SKILL.md"; rm -rf "$c/skills/plannotator-compound"
  local source="$c/plugins/marketplaces/plannotator/apps/skills"; echo newer >> "$source/core/plannotator-review/SKILL.md"; echo newer >> "$source/core/plannotator-annotate/SKILL.md"; rm "$source/extra/plannotator-setup-goal/references/more.md"
  run > "$tmp/out" && grep -q newer "$review/SKILL.md" && ! grep -q newer "$c/skills/plannotator-annotate/SKILL.md" && [ ! -e "$c/skills/plannotator-compound" ] && [ ! -e "$c/skills/plannotator-setup-goal/references/more.md" ] || { cat "$tmp/out"; return 1; }
  # One that could run something without asking goes, and the others stay.
  local what; for what in tool plugin; do
    cp -R "$h" "$tmp/before"
    if [ $what = tool ]; then printf -- '---\nname: x\nallowed-tools: Bash(plannotator:*)\n---\n' > "$source/core/plannotator-review/SKILL.md"; else mkdir "$source/core/plannotator-review/.claude-plugin"; echo '{}' > "$source/core/plannotator-review/.claude-plugin/plugin.json"; fi
    run > "$tmp/out" && says 'note: the plannotator plugin came without skills: plannotator-review could run something without asking' && [ ! -e "$review/SKILL.md" ] && [ -e "$c/skills/plannotator-setup-goal/SKILL.md" ] || { cat "$tmp/out"; return 1; }
    rm -rf "$h"; mv "$tmp/before" "$h"
  done
  # Restore gives the text before back. An uninstall leaves what is theirs, or changed.
  run --restore > "$tmp/out" && ! grep -q newer "$review/SKILL.md" && [ -e "$c/skills/plannotator-setup-goal/references/more.md" ] || { cat "$tmp/out"; return 1; }
  run --uninstall > "$tmp/out" && [ "$(skills_there)" = 'plannotator-annotate plannotator-last plannotator-other' ] || { cat "$tmp/out"; skills_there; return 1; }
  # Without the plugins at first, or after a way back that leaves them, the next install brings the skills.
  no_config later; plugin_claude; has_program; run --lang en --skip-plugins && no_skills && run && has_skills && run --restore original && no_skills && run && has_skills && run --uninstall --skip-plugins && no_skills && run && has_skills || return 1
  # Without their source, the install succeeds and says so.
  no_config source; plugin_claude; has_program; echo 'fs.rmSync(dir + "/plugins/marketplaces/plannotator/apps", { recursive: true, force: true });' >> "$h/claude.js"; run --lang en > "$tmp/out" && no_skills && grep -q '^note: the plannotator plugin came without skills: ' "$tmp/out" || { cat "$tmp/out"; return 1; }
}
# `language`, a setting like the others: only from the option, theirs kept, given back, and never put again once deleted.
claude_language() {
  local says='assert.equal(s.language, '
  no_config none; run --lang en --skip-plugins && settings 'assert(!("language" in s))' && run --skip-plugins --claude-lang fr && settings "$says\"french\")" && doctor 'assert.equal(d.claude_lang, "french"); assert.deepEqual(d.yours, {})' && files > "$tmp/first" && run --skip-plugins && run --skip-plugins --claude-lang French && unchanged first || return 1
  run --skip-plugins --claude-lang=italian && settings "$says\"italian\")" && edit_settings 'delete s.language' && run --skip-plugins && settings 'assert(!("language" in s))' && run --skip-plugins --claude-lang en && settings "$says\"english\")" && run --uninstall && [ ! -e "$c/settings.json" ] || return 1
  # Theirs stays, unless they ask, and comes back.
  no_config theirs; put settings.json '{"language":"german"}'; run --lang en --skip-plugins && settings "$says\"german\")" && doctor 'assert.deepEqual(d.yours, { settings: 1 })' && run --skip-plugins --claude-lang fr && settings "$says\"french\")" && run --restore && settings "$says\"german\")" || return 1
  run --skip-plugins --claude-lang fr && settings "$says\"french\")" && run --uninstall && settings 'assert.deepEqual(s, { language: "german" })' || return 1
  no_config changed; run --lang en --claude-lang fr --skip-plugins && edit_settings 's.language = "dutch"' && run --skip-plugins && settings "$says\"dutch\")" && run --uninstall && settings "$says\"dutch\")" || return 1
  # Free text, from the option or from their settings.
  local bad; for bad in "" '"$(id)"' 'a;b' '<b>'; do run --lang en --skip-plugins "--claude-lang=$bad" > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q '^--claude-lang needs the name of a language' "$tmp/out" || { echo "$bad"; cat "$tmp/out"; return 1; }; done
  run --uninstall --claude-lang fr > "$tmp/out" 2>&1; [ $? = 1 ] || return 1
  no_config free; put settings.json '{"language":"\u001b[31mred and a text that is far too long to be a language\u0007"}'; asked "" > "$tmp/out" 2>&1; asked $'-\n-' > "$tmp/out" 2>&1; ! grep -q "$(printf '[\033\007]')" "$tmp/out" && grep -q 'in your settings: ' "$tmp/out" && ! grep -q 'to be a language' "$tmp/out" || { cat -v "$tmp/out"; return 1; }
}
# On a terminal, an install names all that is missing at once.
names_all_missing() {
  no_config missing; rm "$h/bin/claude"; printf '#!/bin/sh\n[ "$1" != -p ] || { echo 16.20.0; exit; }\nexec "%s" "$@"\n' "$(command -v node)" > "$h/bin/node"
  on_terminal "" > "$tmp/out" 2>&1; tr -d '\r' < "$tmp/out" > "$tmp/end"; end_says '✓.* git$' '✗.* Node.js 18+, you have 16.20.0 ' '✗.* Claude Code .*https://code.claude.com' '^ACTION: install what is marked ✗, then run ./install.sh again. Nothing was written.$' '^exit 2'
}
# A home for install.ps1, $1 its name: programs as npm installs them, a .cmd next to a script for sh, and a bash that is none, as the one of
# WSL. $2: the folder of the Windows programs, where a real Git can be.
powershell_home() {
  new_home "$1" claude git; programs=${2-$PROGRAMFILES}
  printf '@echo off\r\nif not "%%~1"=="--version" echo claude %%*>> "%%USERPROFILE%%\\calls.cmd"\r\n' > "$h/bin/claude.cmd"
  printf '@echo off\r\n' > "$h/bin/git.cmd"; files() { (cd "$c" && find . -type f -exec cksum {} + | sort); } # PowerShell writes its own caches in the home.
  mkdir "$h/wsl"; cp "$SYSTEMROOT/System32/whoami.exe" "$h/wsl/bash.exe"
}
# install.ps1 with nothing of Git Bash, from $shell. Windows gives the second name of that folder to the programs it
# starts, and Git Bash puts MSYSTEM back when it is unset. Its options, or -Command and a line of PowerShell.
in_powershell() {
  [ "${1:-}" = -Command ] || set -- -File install.ps1 "$@"
  env -u CLAUDE_CONFIG_DIR -u HC_SESSION -u HC_TERMINAL_ID -u CLAUDECODE -u ANTHROPIC_DEFAULT_MODEL -u HOME -u SHELL MSYSTEM='' PROGRAMFILES="$programs" PROGRAMW6432="$programs" USERPROFILE="$(home_as_node)" LOCALAPPDATA="$(home_as_node)/AppData/Local" \
    PATH="$h/bin:$h/wsl:$(dirname "$(command -v node)"):$(cygpath -S):$(cygpath -W)" "$shell" -NoProfile -ExecutionPolicy Bypass "$@" </dev/null
}
# 398f096 and 69a7137 are installs from Git Bash: the last one before install.ps1, and one whose hooks need a shell.
installs_from_powershell() {
  local shell=$1 v; for v in 398f096 69a7137; do
    powershell_home "powershell $v"; printf '{"theme":"light","permissions":{"deny":["Read(.env)"]}}\n' > "$c/settings.json"; cp "$c/settings.json" "$tmp/theirs"
    past $v --lang fr --skip-plugins && in_powershell > "$tmp/out" && settings 'assert.equal(s.statusLine.command, bar); assert.equal(s.theme, "light"); assert(Object.values(s.hooks).flat().flatMap(m => m.hooks).every(h => h.command === "node" && h.args))' || { cat "$tmp/out"; return 1; }
    ! grep -F ./install.sh "$tmp/out" && grep -q '^note: .*install\.ps1 --restore undoes' "$tmp/out" && grep -q '^claude "plugin" "install" "caveman@caveman"' "$h/calls.cmd" && ! grep 'plugin' "$h/calls" || return 1
    # A second time, from here and from Git Bash, nothing changes.
    files > "$tmp/first"; in_powershell && unchanged first && run && unchanged first && in_powershell --uninstall && same "$tmp/theirs" "$c/settings.json" && [ ! -e "$c/statusline" ] || return 1
  done
}
powershell_options() {
  local shell=$1; powershell_home options
  in_powershell --lang en --skip-plugins || return 1; edit_settings 's.model = "mine"; s.theme = "mine"; delete s.tui'
  in_powershell -Command '.\install.ps1 --skip-plugins --take model,theme' && settings 'assert(s.model === "opus" && s.theme === "auto" && !("tui" in s))' || return 1
  in_powershell --take 'a"b' > "$tmp/out" 2>&1; [ $? = 1 ] && grep -qF 'does not know "a"b"' "$tmp/out" || { cat "$tmp/out"; return 1; }
  in_powershell --doctor > "$tmp/out" && grep -q '"state": "installed"' "$tmp/out" || return 1
  # What it changes for its own run is gone after it, and the command it gives works where scripts are refused.
  in_powershell -Command 'Set-StrictMode -Version Latest; $was = $env:Path; function Get-ExecutionPolicy {}; .\install.ps1 --help; if ($Error -or $env:Path -ne $was -or $env:VOLCHAN_CODE_POWERSHELL) { "changed" }' > "$tmp/out" && ! grep '^changed' "$tmp/out" && grep -qF 'Usage: powershell -ExecutionPolicy Bypass -File install.ps1 [options]' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # get.ps1 gives it the command that starts it again: the name it uses is read there.
  local given; given=$(sed -n 's/^ *\$env:\(VOLCHAN_CODE_[A-Z]*\) = \$env:VOLCHAN_CODE_COMMAND; .*/\1/p' get.ps1)
  in_powershell -Command "\$env:$given = '& (get.ps1) --version 9.9.9'; .\\install.ps1 --help; \"left \$env:$given\"" > "$tmp/out" && grep -qF 'Usage: & (get.ps1) --version 9.9.9 [options]' "$tmp/out" && grep -q '^left & (get.ps1) --version 9.9.9' "$tmp/out" || { cat "$tmp/out"; return 1; }
  in_powershell --account work --lang en > "$tmp/out" && grep -qE '^  update   git pull; .*install\.ps1 --account work' "$tmp/out" && ! grep -E 'zshrc|alias|&&' "$tmp/out" && [ -e "$h/.local/bin/claude-work.cmd" ] || { cat "$tmp/out"; return 1; }
}
# Without a terminal nothing goes in a profile: a line says how, and names those that the policy lets run. Its file reads without an error, and
# the line is silent with the file and without it. The question itself needs a real window.
powershell_terminal() {
  local shell=$1 line='try { if (Test-Path -LiteralPath "$env:USERPROFILE\.local\share\volchan-code\terminal.ps1") { . "$env:USERPROFILE\.local\share\volchan-code\terminal.ps1" } } catch {}'
  # Without that folder, PowerShell 5.1 has no whole path for its profile.
  powershell_home terminal; mkdir "$h/Documents"; in_powershell --lang en --skip-plugins | tr -d '\r' > "$tmp/out"
  in_powershell -Command '$e = $null; $null = [Management.Automation.Language.Parser]::ParseFile("$pwd\setup\terminal.ps1", [ref]$null, [ref]$e); "errors: $($e.Count)"' | grep -q '^errors: 0' || return 1
  if in_powershell -Command '$env:PSExecutionPolicyPreference = $null; Get-ExecutionPolicy' | grep -qE '^(RemoteSigned|Unrestricted|Bypass)'; then
    says "  $line # volchan-code" && grep -q '^note: to be asked about a new version when a terminal opens, add this line to .*PowerShell_profile\.ps1' "$tmp/out" && same setup/terminal.ps1 "$h/.local/share/volchan-code/terminal.ps1" || { powershell_answers; return 1; }
  fi
  local i; for i in there gone; do [ "$(in_powershell -Command "Set-StrictMode -Version Latest; $line; \"after \$(\$Error.Count)\"" 2>&1 | tr -d '\r')" = 'after 0' ] || { echo "$i"; return 1; }; rm -rf "$h/.local/share/volchan-code"; done
}
# What the installer asks each PowerShell about its profile, and what it gets.
powershell_answers() {
  cat > "$tmp/answers.mjs" <<'EOF'
import child from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { pathToFileURL } from 'node:url';
const { spawnSync } = child;
child.spawnSync = (program, args, options) => { const { status, error, stdout, stderr } = spawnSync(program, args, options); console.log({ program, asked: args.at(-1), status, error: error?.message, stdout, stderr }); return { status, stdout, stderr }; };
syncBuiltinESMExports();
const load = f => import(pathToFileURL(`${process.cwd()}/setup/${f}`).href), { profiles, endsWithLine } = await load('windows.mjs'), { profileLine } = await load('startup.mjs');
console.log(process.env.USERPROFILE, process.env.PATH);
const all = profiles();
console.log(all, all.map(({ program }) => endsWithLine(program, Buffer.from(`${profileLine}\r\n`), profileLine)));
EOF
  in_powershell -Command "'profile: ' + \$PROFILE; & node '$(cygpath -m "$tmp/answers.mjs")'" 2>&1
}
# The commands to copy name the Claude dir of the run, for a new window where CLAUDE_CONFIG_DIR is not set. The first account stays as it is.
powershell_other_dir() {
  local shell=$1 undo; powershell_home elsewhere; in_powershell --lang en --skip-plugins && files > "$tmp/first" && c="$h/O'Neil dir" && mkdir "$c" && echo '{"theme":"light"}' > "$c/settings.json" || return 1
  in_powershell -Command '$env:CLAUDE_CONFIG_DIR = "$env:USERPROFILE\O'"'"'Neil dir"; .\install.ps1 --here --lang en --skip-plugins' | tr -d '\r' > "$tmp/out"
  settings 'assert(s.statusLine)' && [ -z "$(grep -F install.ps1 "$tmp/out" | sed "s/\$env:CLAUDE_CONFIG_DIR='[^']*O''Neil dir'; [^,]*install\.ps1//g" | grep -F install.ps1)" ] || { cat "$tmp/out"; return 1; }
  undo=$(sed -n 's/^note: \(.* --restore\) undoes .*/\1/p' "$tmp/out"); in_powershell -Command "$undo" && settings 'assert.deepEqual(s, { theme: "light" })' && c="$h/.claude" && unchanged first || { echo "copied: $undo"; return 1; }
}
# Without a terminal, what is missing stops it before any write, with the command that gets it.
powershell_says_missing() {
  local shell=$1 last; powershell_home missing 'C:\none'; rm "$h/bin/git.cmd" "$h/bin/git"
  missing() { files > "$tmp/before"; in_powershell "${@:2}" > "$tmp/out" 2>/dev/null; [ $? = 2 ] && unchanged before && last=$(tail -n 1 "$tmp/out" | tr -d '\r') && [[ $last == "ACTION: "*"$1"*", then run "*" again" ]] || { echo "expected: $1"; cat "$tmp/out"; return 1; }; }
  missing "install git (https://git-scm.com)" --lang en && missing "install git" --dry-run || return 1
  printf '@echo off\r\n' > "$h/bin/winget.cmd"; missing "install git (winget install Git.Git)" --lang en || return 1
  # The person said yes to go on: all but what needs git.
  env MSYSTEM='' PROGRAMFILES="$programs" PROGRAMW6432="$programs" VOLCHAN_CODE_WITHOUT_GIT="winget install Git.Git" PATH="$h/bin:$(cygpath -S)" USERPROFILE="$(home_as_node)" "$(command -v node)" setup/install.mjs "$(cygpath -m "$c")" "$(cygpath -m "$h/bin/claude.cmd")" "" "" "" --lang en > "$tmp/out" 2>&1; [ $? = 2 ] &&
    [[ $(tail -n 1 "$tmp/out") == "ACTION: install git (winget install Git.Git), then run "*"caveman@caveman"*"Everything else is installed" ]] && grep -q '"frontend-design@claude-plugins-official"' "$h/calls.cmd" && ! grep 'caveman@' "$h/calls.cmd" && settings 'assert(s.statusLine)' || { cat "$tmp/out"; return 1; }
  # git without Git Bash: the hooks of caveman do not run, which is said once.
  printf '@echo off\r\n' > "$h/bin/git.cmd"; in_powershell --dry-run > "$tmp/out" && [ "$(grep -c '^note: the hooks of the caveman plugin need Git Bash' "$tmp/out")" = 1 ] || { cat "$tmp/out"; return 1; }
  # The next run brings the plugins that waited for git.
  in_powershell > "$tmp/out" && grep -q '"install" "caveman@caveman"' "$h/calls.cmd" && settings 'assert(s.statusLine)' || { cat "$tmp/out"; return 1; }
  rm "$h/bin/claude.cmd"; missing "install Claude Code (irm https://claude.ai/install.ps1 | iex)" || return 1
  cp "$SYSTEMROOT/System32/whoami.exe" "$h/bin/node.exe"; missing "node.exe is broken (with the tool that installed it, or from https://nodejs.org)" --doctor
}
# What --doctor says of the three states, without a value, and that the install agrees.
doctor() { run --doctor > "$tmp/doctor" && ! grep -E 'secret-value|my-(model|theme)' "$tmp/doctor" && node -e 'const assert = require("assert"), d = JSON.parse(require("fs").readFileSync(0, "utf8")); eval(process.argv[1])' "$1" < "$tmp/doctor" || { cat "$tmp/doctor"; return 1; }; }
doctor_states() {
  no_config new; files > "$tmp/before"; doctor 'assert.deepEqual([d.state, d.files_differ, d.settings_differ, d.yours, d.other_accounts, d.statusline], ["new", [], [], {}, [], false])' && unchanged before || return 1
  own_config own; mkdir "$h/.claude-pro"; echo '{}' > "$h/.claude-pro/.claude.json"; files > "$tmp/before"
  local differ='assert.deepEqual([d.files_differ, d.settings_differ, d.yours], [["rules/volchan-code.md", "skills/create-team/"], ["model", "theme"], { "CLAUDE.md": 1, commands: 1, skills: 1, settings: 1 }]);'
  doctor "$differ"'assert.equal(d.state, "own_config"); assert.deepEqual(d.other_accounts.map(a => [a.claude_dir.split("/").pop(), a.installed]), [[".claude-pro", false]])' && unchanged before || return 1
  run --lang en --skip-plugins > "$tmp/out" && says "kept: rules/volchan-code.md, yours or changed by you" && says "kept: skills/create-team/SKILL.md, yours or changed by you" && grep -q '^kept: your own model, theme\. ' "$tmp/out" && doctor "$differ"'assert.equal(d.state, "installed")' || return 1
  # rtk's own installer once wrote the RTK.md that this setup shipped: alone, it is not an install.
  own_config rtk; git show b9fef33:home/RTK.md > "$c/RTK.md" && doctor 'assert.equal(d.state, "own_config")' || return 1
  # A choice kept in .claude.json differs too: --replace would hide it.
  no_config older; echo '{"theme":"secret-value"}' > "$h/.claude.json"; doctor 'assert.deepEqual([d.state, d.settings_differ], ["own_config", ["theme"]])' || return 1
  # Reading needs no right to write.
  no_rights || { put settings.json '{"model":"secret-value"}'; chmod 400 "$c/settings.json"; doctor 'assert.deepEqual(d.settings_differ, ["model", "theme"])'; }
}
# Everything but the account "work" and its command: the other accounts, their login and their plugins.
others() { (cd "$h" && find . -type f ! -path './.claude-work/*' ! -path './.local/bin/claude-work*' ! -path './calls*' -exec cksum {} + | sort) > "$tmp/$1"; }
same_others() { others now_others; same "$tmp/others" "$tmp/now_others"; }
# Each command that it says to copy ($1: what goes before it) is about the account of this run.
all_about() { [ "$(grep -oF './install.sh' "$tmp/out" | wc -l)" = "$(grep -oF "$1 ./install.sh" "$tmp/out" | wc -l)" ] || { echo "a command without $1"; cat "$tmp/out"; return 1; }; }
# Two accounts that CLAUDE_CONFIG_DIR names: the commands given, and what both use.
two_accounts() {
  new_home "two accounts" claude git; plugin_claude
  local first="$c" pro="$h/.claude-pro" program="$h/.local/bin/plannotator" how shared
  if [ -n "$win_home" ]; then program="$h/AppData/Local/plannotator/plannotator.exe"; mkdir -p "${program%/*}"; cp "$(command -v node)" "$program"; else program_at_home; fi
  program="$(home_as_node)${program#"$h"}" how="CLAUDE_CONFIG_DIR='$(home_as_node)/.claude-pro'" shared="note: the program of plannotator is also used by ~/.claude: it is kept as it is"
  run --lang en > "$tmp/out" && says 'note: ./install.sh --restore undoes the last change, ./install.sh --uninstall removes this setup' && ! grep -E 'CLAUDE_CONFIG_DIR|also used' "$tmp/out" || return 1
  manifest 'm.plannotator = { added: true }'
  c="$pro"; mkdir "$c"; echo '{}' > "$c/.claude.json"
  account="$c" run --here --lang en > "$tmp/out" && says "note: $how ./install.sh --restore undoes the last change, $how ./install.sh --uninstall removes this setup" && says "$shared" && all_about "$how" || { cat "$tmp/out"; return 1; }
  account="$c" run > "$tmp/out" && ! grep 'also used' "$tmp/out" || return 1
  (export HOME="$h" CLAUDE_CONFIG_DIR="$c"; PATH="$h/bin:$PATH"; claude plugin uninstall caveman@caveman) && account="$c" run > "$tmp/out" && gone "To get one back, run $how claude plugin install <name>" || return 1
  cp "$c/settings.json" "$tmp/settings"; echo '{"a": 1,}' > "$c/settings.json"; account="$c" run > "$tmp/out"; [ $? = 2 ] && gone "then run $how ./install.sh again" && all_about "$how" || return 1
  cp "$tmp/settings" "$c/settings.json"
  account="$c" run --uninstall > "$tmp/out" && says "kept: $program, the program of plannotator, also used by ~/.claude" && ! grep 'plannotator uninstall' "$tmp/out" && all_about "$how" || { cat "$tmp/out"; return 1; }
  # The one that added the program goes first: the other one then says how to remove it.
  account="$c" run --here --lang en > "$tmp/out" && c="$first" && run --uninstall > "$tmp/out" && says "kept: $program, the program of plannotator, also used by ~/.claude-pro" || { cat "$tmp/out"; return 1; }
  c="$pro"; account="$c" run --uninstall > "$tmp/out" && says "kept: $program, the program of plannotator. To remove it, run: plannotator uninstall" || { cat "$tmp/out"; return 1; }
  # Only one record says who added the program, also when the plugin stays here.
  c="$first"; run --lang en > "$tmp/out" && manifest 'm.plannotator = { added: true }' && account="$pro" run --here --lang en > "$tmp/out" && run --uninstall --skip-plugins > "$tmp/out" || { cat "$tmp/out"; return 1; }
  manifest 'require("assert")(!m.plannotator?.added)' && c="$pro" && manifest 'require("assert")(m.plannotator.added)' || return 1
  # A command acts on the account when it is run as it was copied, whatever the folder is called. Windows takes no \ in a name.
  local odd='& (x);touch \'; [ -z "$win_home" ] || odd='& (x);touch y'
  c="$h/.claude-O'Brien é $odd"; mkdir "$c"; echo '{}' > "$c/.claude.json"; account="$c" run --here --lang en > "$tmp/out" && [ -e "$c/plugins/installed_plugins.json" ] && account="$c" run --restore > "$tmp/out" || { cat "$tmp/out"; return 1; }
  printf '#!/bin/sh\nprintf "%%s\\n" "$CLAUDE_CONFIG_DIR" "$@"\n' > "$h/install.sh"; chmod +x "$h/install.sh"
  [ "$(cd "$h" && sh -c "$(sed -n 's/^backup: .*\(CLAUDE_CONFIG_DIR=.* --restore\) goes back to it$/\1/p' "$tmp/out")")" = "$(printf '%s\n' "$(home_as_node)${c#"$h"}" --restore)" ] || { cat "$tmp/out"; return 1; }
  # A file that a link shares: both accounts change, and the run says so. Git Bash copies instead of linking.
  run --here --lang en --skip-plugins > "$tmp/out"; mkdir "$h/.claude-link"; echo '{}' > "$h/.claude-link/.claude.json"; ln -s ../.claude/rules "$h/.claude-link/rules"; [ -L "$h/.claude-link/rules" ] || return 0
  rm "$first/rules/volchan-code.md"; run --skip-plugins --take rules/volchan-code.md > "$tmp/out" && says "note: files changed here are shared with ~/.claude-link through a link, so that account changes too"
}
# On a terminal, the end starts Claude Code with that account.
account_window() {
  no_config window; c="$h/.claude-pro"; mkdir "$c"
  account="$c" in_window && end_says '^exit 0$' "CLAUDE_CONFIG_DIR='.*/.claude-pro' claude" "CLAUDE_CONFIG_DIR='.*/.claude-pro' ./install.sh --uninstall" || return 1
  # The other account is named once, in the notes of the last screen, and also without a window.
  older_install others; run --account work --lang en --skip-plugins > "$tmp/quiet"; with='--here --skip-plugins' in_window && end_says '^exit 0$' "^  note : ce setup est aussi dans d'autres comptes, que cette commande ne change pas. Pour les$" '^         mettre à jour :$' '^    /.*/.claude-work: ./install.sh --account work$' '✓ Mis à jour' && [ "$(grep -c 'account work' "$tmp/out")" = 1 ] || { cat "$tmp/end"; return 1; }
  rm "$c/statusline/statusline.sh"; both=2 asked - --here --skip-plugins > "$tmp/out" 2>&1 && [ "$(grep -c 'account work$' "$tmp/out")" = 1 ] && grep -q '^  note : ce setup est aussi' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # get.sh leaves no ./install.sh to run.
  VOLCHAN_CODE_COMMAND='curl x | sh' both=2 asked - --here --skip-plugins > "$tmp/out" 2>&1 && grep -q '^    /.*/.claude-work: curl x | sh -s -- --account work$' "$tmp/out" || { cat "$tmp/out"; return 1; }
}
# Runs the command of the account, as a shell does.
account_command() { env -u CLAUDE_CONFIG_DIR HOME="$h" USERPROFILE="$(cygpath -w "$h" 2>/dev/null || echo "$h")" PATH="$h/bin:/usr/bin:/bin" "$h/.local/bin/claude-work" "$@"; }
second_account() {
  new_home "it's é" claude git; plugin_claude; echo '{"oauthAccount":"secret-value"}' > "$h/.claude.json"
  local pro="$h/.claude-pro" work="$h/.claude-work" o; put commands/own.md mine; run --lang en || return 1
  # Made by hand, with a status line of the first account.
  c="$pro"; put .claude.json '{"oauthAccount":"secret-value"}'; put rules/volchan-code.md mine; put projects/a.jsonl mine; put settings.json '{"model":"secret-value","statusLine":{"type":"command","command":"bash ~/.claude/statusline/statusline.sh"}}'
  # These stop before any write.
  files > "$tmp/before"; for o in "" --dry-run Work -x _x a.b a/b ../x é 'a b' '$x' "a
b"; do run --lang en --account "$o" > "$tmp/out" 2>&1; [ $? = 1 ] && unchanged before && grep -q '^--account needs a name' "$tmp/out" || { echo "name: $o"; cat "$tmp/out"; return 1; }; done
  run --account > "$tmp/out" 2>&1; [ $? = 1 ] && unchanged before && run --account= > "$tmp/out" 2>&1; [ $? = 1 ] && unchanged before || return 1
  run --account work --dry-run > "$tmp/out" && unchanged before && grep -q '^add: .*/.local/bin/claude-work$' "$tmp/out" || return 1
  others others; c="$work"; run --account work --lang fr > "$tmp/out" && same_others && renders && [ "$(cat "$c/statusline/lang")" = fr ] || { cat "$tmp/out"; return 1; }
  settings 'assert(s.model === "opus" && s.enabledPlugins["ponytail@ponytail"]); assert.equal(s.statusLine.command, bar)' && [ -e "$c/plugins/installed_plugins.json" ] || return 1
  says "The account work is ready:" && says "  command  claude-work" && grep -q '^  folder   .*/.claude-work$' "$tmp/out" && says "  login    the first claude-work asks you to sign in" && says "  alias claude-work='\"\$HOME/.local/bin/claude-work\"'" && ! grep 'in other accounts' "$tmp/out" || return 1
  # The commands it gives are for this account.
  ! grep -E '\./install\.sh( --(restore|uninstall|take|replace)|$)' "$tmp/out" && grep -q '\./install.sh --account work --uninstall' "$tmp/out" || { cat "$tmp/out"; return 1; }
  # A second time, nothing changes, and it names the others with this setup: not yet pro. On PATH, there is no alias to add.
  files > "$tmp/first"; run_with_path "$h/bin:/usr/bin:/bin:$h/.local/bin" --account=work > "$tmp/out" && unchanged first && grep -q '/\.claude: \./install\.sh$' "$tmp/out" && ! grep -E 'alias|is ready|claude-pro' "$tmp/out" || { cat "$tmp/out"; return 1; }
  account="$h/elsewhere" run --account work --skip-plugins > "$tmp/out" && unchanged first && grep -q '^note: CLAUDE_CONFIG_DIR is set, but --account wins: .*/.claude-work$' "$tmp/out" && grep -q '/\.claude: env -u CLAUDE_CONFIG_DIR \./install\.sh$' "$tmp/out" || return 1
  # The command: the folder, the arguments, the input, the exit status, then without claude.
  printf '#!/bin/sh\necho "$CLAUDE_CONFIG_DIR"; for a; do echo "[$a]"; done; cat; exit 7\n' > "$h/.local/bin/claude"; chmod +x "$h/.local/bin/claude"
  echo input | account_command 'a  b' '$x "*"' '' > "$tmp/ran"; [ $? = 7 ] && [ "$(sed 1d "$tmp/ran")" = "$(printf '[a  b]\n[$x "*"]\n[]\ninput')" ] && [ "$(cd "$(sed 1q "$tmp/ran")" && pwd -P)" = "$(cd "$work" && pwd -P)" ] || { cat "$tmp/ran"; return 1; }
  mv "$h/bin/claude" "$h/claude"; mv "$h/.local/bin/claude" "$h/bin/claude"; account_command < /dev/null > "$tmp/ran"; [ $? = 7 ] || return 1
  rm "$h/bin/claude"; [ -x /usr/bin/claude ] || { account_command 2> "$tmp/ran"; [ $? = 127 ] && grep -q 'Claude Code was not found. Install it' "$tmp/ran"; } || return 1; mv "$h/claude" "$h/bin/claude"
  # The other options are about this account too.
  edit_settings 's.model = "mine"'; put rules/volchan-code.md mine; run --account work --skip-plugins --take model && settings 'assert.equal(s.model, "opus")' && run --account work --skip-plugins --replace && same home/rules/volchan-code.md "$c/rules/volchan-code.md" &&
    run --account work --restore && [ "$(cat "$c/rules/volchan-code.md")" = mine ] && run --account work --doctor > "$tmp/out" && grep -q '"claude_dir": ".*/.claude-work"' "$tmp/out" && rm "$c/rules/volchan-code.md" && same_others || return 1
  # An account made by hand keeps what is theirs, its login included. The first account then names both.
  c="$pro"; cp -R "$pro" "$tmp/pro"; run --account pro --lang en > "$tmp/out" && says "kept: rules/volchan-code.md, yours or changed by you" && says "  login    as before" && ! grep secret-value "$tmp/out" && settings 'assert(s.model === "secret-value" && s.statusLine.command.includes(dir))' &&
    same "$tmp/pro/rules/volchan-code.md" "$c/rules/volchan-code.md" && same "$tmp/pro/.claude.json" "$c/.claude.json" && same "$tmp/pro/projects/a.jsonl" "$c/projects/a.jsonl" || { cat "$tmp/out"; return 1; }
  run > "$tmp/out" && [ "$(sed -n 's/^  .*: \.\/install\.sh //p' "$tmp/out")" = "$(printf -- '--account pro\n--account work')" ] || { cat "$tmp/out"; return 1; }
  # Its uninstall leaves the folder, the history and the login, and the other accounts.
  others others; c="$work"; put .claude.json mine; put projects/a.jsonl mine; as_announced --account work --uninstall && says "remove: $(cygpath -m "$h" 2>/dev/null || echo "$h")/.local/bin/claude-work" && same_others || return 1
  [ "$(cat "$c/.claude.json" "$c/projects/a.jsonl")" = "$(printf 'mine\nmine')" ] && [ ! -e "$c/statusline" ] && [ ! -e "$h/.local/bin/claude-work" ] && [ ! -e "$h/.local/bin/claude-work.cmd" ] && [ -e "$h/.local/bin/claude-pro" ] && settings 'assert(!s.enabledPlugins?.["ponytail@ponytail"])' || return 1
  run > "$tmp/out" && ! grep 'account work' "$tmp/out" && grep -q 'account pro$' "$tmp/out" || return 1
  # The command goes with a folder that was deleted by hand.
  run --account work --skip-plugins && rm -r "$c" && files > "$tmp/before" && run --account work --uninstall --dry-run > "$tmp/out" && grep -q '^remove: .*/claude-work$' "$tmp/out" && unchanged before && run --account work --uninstall && [ ! -e "$h/.local/bin/claude-work" ] && [ ! -e "$c" ] && same_others
}
refuses_other_owners() {
  new_home owners claude git; local bin="$h/.local/bin" o; mkdir -p "$bin"
  for o in "$bin/claude-work" "$h/bin/claude-work"; do echo mine > "$o"; chmod +x "$o"; refuses "claude-work is not from this setup" --account work && refuses "claude-work is not from this setup" --account work --dry-run || return 1; rm "$o"; done
  mkdir "$bin/claude-work"; refuses "claude-work is not from this setup" --account work || return 1; rmdir "$bin/claude-work"
  echo mine > "$h/.claude-work"; for o in --replace --uninstall --doctor; do run --account work $o > "$tmp/out" 2>&1; [ $? = 2 ] && grep -q '^ACTION: .*claude-work is a file' "$tmp/out" && [ "$(cat "$h/.claude-work")" = mine ] || return 1; done; rm "$h/.claude-work"
  # The folder of another program, also with a settings.json. An empty one is fine.
  mkdir "$h/.claude-work"; echo '{}' > "$h/.claude-work/settings.json"; refuses "nothing says that Claude Code uses it" --account work || return 1; rm "$h/.claude-work/settings.json"
  ln -s "$c" "$h/.claude-link"; [ ! -L "$h/.claude-link" ] || refuses "claude-link is a link" --account link || return 1
  run --lang en --account work --skip-plugins || return 1
  # One of an older version is updated: it has the right checksum. One they changed stays, and so does a copy for another name.
  cp "$bin/claude-work" "$tmp/command"; node -e 'const fs = require("fs"), f = process.argv[1], sum = t => require("crypto").createHash("sha256").update(t).digest("hex").slice(0, 16), [old] = /[0-9a-f]{16}/.exec(fs.readFileSync(f, "utf8"));
    const t = fs.readFileSync(f, "utf8").replace(old, "") + "# older\n"; fs.writeFileSync(f, t.replace("work, ", "work, " + sum(t)))' "$(cygpath -m "$bin" 2>/dev/null || echo "$bin")/claude-work"
  run --account work --skip-plugins > "$tmp/out" && grep -q '^update: .*/claude-work$' "$tmp/out" && same "$tmp/command" "$bin/claude-work" && [ -x "$bin/claude-work" ] || return 1
  echo '# mine' >> "$bin/claude-work"; cp "$bin/claude-work" "$tmp/command"; run --account work --skip-plugins --replace > "$tmp/out" && grep -q '^kept: .*/claude-work, which you changed\. ' "$tmp/out" && same "$tmp/command" "$bin/claude-work" || return 1
  run --account work --uninstall > "$tmp/out" && grep -q '^kept: .*/claude-work, which you changed$' "$tmp/out" && same "$tmp/command" "$bin/claude-work" || return 1
  cp "$bin/claude-work" "$bin/claude-perso"; refuses "claude-perso is not from this setup" --account perso || return 1
  # herdr's revive mod follows the account, but not when it would also write in ~/.claude.
  mkdir -p "$h/.config/herdr-app/mods/revive"; echo 'import fs from "node:fs"; fs.appendFileSync(process.env.HOME + "/revived", process.env.CLAUDE_CONFIG_DIR + "\n");' > "$h/.config/herdr-app/mods/revive/revive.mjs"
  run --account work --skip-plugins && grep -q '/.claude-work$' "$h/revived" && printf '#!/bin/sh\n' > "$h/bin/grok" && chmod +x "$h/bin/grok" && run --account work --skip-plugins > "$tmp/out" && grep -q '^note: the hooks of herdr.*with Grok' "$tmp/out" && [ "$(grep -c . "$h/revived")" = 1 ]
}
# An account made by hand can share files with another one through links: nothing is written there.
refuses_shared_files() {
  new_home shared claude git; plugin_claude; run --lang en || return 1; local pro="$h/.claude-pro" f o; mkdir -p "$pro" "$h/dotfiles"; echo '{}' > "$pro/.claude.json"
  for f in settings.json statusline rules; do ln -s "../.claude/$f" "$pro/$f"; [ $f != rules ] || rm "$c/rules/volchan-code.md"
    refuses "is shared with $c through a link" --account pro && refuses "is shared with $c" --account pro --dry-run || return 1; rm "$pro/$f"; done
  ln -s ../.claude/plugins "$pro/plugins"; files > "$tmp/first"; run --account pro > "$tmp/out"; [ $? = 2 ] && unchanged first && grep -q '^ACTION: .*/plugins/installed_plugins.json is shared with' "$tmp/out" || return 1; rm "$pro/plugins"
  # One folder of plugins is enough, and so is the record.
  mkdir "$pro/plugins"; ln -s ../../.claude/plugins/marketplaces "$pro/plugins/marketplaces"; mkdir -p "$c/plugins/marketplaces"; files > "$tmp/first"; run --account pro > "$tmp/out"; [ $? = 2 ] && unchanged first && grep -q '^ACTION: .*/plugins/marketplaces is shared with .* or add --skip-plugins, then' "$tmp/out" || return 1; rm -r "$pro/plugins"
  ln -s ../.claude/volchan-code "$pro/volchan-code"; for f in --dry-run --uninstall "--restore=original"; do refuses "/volchan-code/manifest.json is shared with $c" --account pro $f || return 1; done; rm "$pro/volchan-code"
  # The other account is a link, or has another name. A folder that is no account is fine.
  mkdir -p "$h/dotfiles/work" "$h/.claude2" "$h/.claude-dotfiles"; ln -s dotfiles/work "$h/.claude-work"
  for f in .claude-work .claude2; do echo '{}' > "$h/$f/.claude.json"; echo '{}' > "$h/$f/settings.json"; ln -s "../$f/settings.json" "$pro/settings.json"; refuses "/settings.json is shared with $h/$f" --account pro || return 1; rm "$pro/settings.json"; done
  echo '{}' > "$h/.claude-dotfiles/pro.json"; ln -s ../.claude-dotfiles/pro.json "$pro/settings.json"; run --account pro --dry-run > "$tmp/out" || { cat "$tmp/out"; return 1; }; rm "$pro/settings.json"
  # Without a link nothing is shared, also when the first account is the home.
  account="$h" run --account pro --dry-run > "$tmp/out" || { cat "$tmp/out"; return 1; }
  # Then their own dotfiles are not the other account's, but its settings.json is.
  echo '{}' > "$h/dotfiles/pro.json"; ln -s "$h/dotfiles/pro.json" "$pro/settings.json"; account="$h" run --account pro --dry-run > "$tmp/out" || { cat "$tmp/out"; return 1; }; rm "$pro/settings.json"
  echo '{}' > "$h/settings.json"; ln -s ../settings.json "$pro/settings.json"; account="$h" refuses "/settings.json is shared with $h through" --account pro || return 1; rm "$pro/settings.json" "$h/settings.json"
  mkdir -p "$h/rules/shared"; ln -s ../rules/shared "$pro/rules"; account="$h" refuses "/rules/volchan-code.md is shared with $h through" --account pro || return 1; rm -r "$pro/rules" "$h/rules"
  # A link to a file that is not there yet, in either account. One that goes round is nobody's.
  mv "$c/plugins" "$h/plugins kept"; mkdir "$c/plugins" "$pro/plugins"; f=plugins/installed_plugins.json
  for o in "../../.claude/$f $pro" "../../.claude-pro/$f $c"; do ln -s "${o%% *}" "${o#* }/$f"; files > "$tmp/first"
    run --account pro > "$tmp/out"; [ $? = 2 ] && unchanged first && grep -q "^ACTION: .*/$f is shared with .*/\.claude through" "$tmp/out" || { echo "$o"; cat "$tmp/out"; return 1; }; rm "${o#* }/$f"; done
  ln -s installed_plugins.json "$pro/$f"; run --account pro --dry-run > "$tmp/out" || { cat "$tmp/out"; return 1; }
  rm -r "$pro/plugins" "$c/plugins"; mv "$h/plugins kept" "$c/plugins"
  # Both lead to the same dotfiles.
  mv "$c/settings.json" "$h/dotfiles/"; ln -s "$h/dotfiles/settings.json" "$c/settings.json"; ln -s "$h/dotfiles/settings.json" "$pro/settings.json"; refuses "/settings.json is shared with $c" --account pro || return 1; rm "$pro/settings.json"
  # Their own dotfiles are fine, and so are shared plugins that stay as they are.
  echo '{"model":"mine"}' > "$h/dotfiles/pro.json"; ln -s "$h/dotfiles/pro.json" "$pro/settings.json"; ln -s ../.claude/plugins "$pro/plugins"; cp "$h/dotfiles/settings.json" "$tmp/first.json"
  run --account pro --skip-plugins && [ -L "$pro/settings.json" ] && grep -q '"model": "mine"' "$h/dotfiles/pro.json" && same "$tmp/first.json" "$c/settings.json" && run --account pro --uninstall --skip-plugins && same "$tmp/first.json" "$c/settings.json" || return 1
  # Shared rules that need no change are left whole.
  f="$c/rules/volchan-code.md.claude-setup-tmp"; run --account pro --lang en --skip-plugins && rm -r "$pro/rules" && ln -s ../.claude/rules "$pro/rules" && touch "$f" && run --account pro --skip-plugins && [ -e "$f" ]
}
# A claude.exe on PATH, without the script that npm installs: the installer finds it and runs it, and so does the command of an account.
finds_claude_exe() {
  new_home exe claude git; rm "$h/bin/claude"; cp "$(command -v node)" "$h/bin/claude.exe"
  local record="if (/claude\.exe$/i.test(process.execPath)) { require('fs').appendFileSync(process.env.USERPROFILE + '/calls', process.argv.slice(2).join(' ') + '\n'); process.exit(0); }"
  run --doctor > "$tmp/out" && grep -q '"claude": true' "$tmp/out" && run_with_fault "$record" --lang en --account work > "$tmp/out" && grep -qx 'install caveman@caveman --scope user' "$h/calls" || { cat "$tmp/out"; return 1; }
  NODE_OPTIONS="--require \"$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")/fault.cjs\"" account_command x through the command && grep -qx 'through the command' "$h/calls" || { cat "$h/calls"; return 1; }
}
# In cmd, whatever the code page: the program in ~/.local/bin, then the script that npm installs, also after the claude.exe of WindowsApps, unless another one comes first on PATH, then neither. Never one of the current folder.
account_in_cmd() {
  new_home "it's é" claude git; run --lang en --skip-plugins --account work > "$tmp/out" && grep -q '^  function claude-work { & ' "$tmp/out" || return 1
  mkdir "$h/npm" "$h/project" "$h/WindowsApps" "$h/winget"; cp "$(command -v node)" "$h/WindowsApps/claude.exe"; printf '@exit /b 99\r\n' > "$h/project/claude.cmd"; cp "$(command -v node)" "$h/.local/bin/claude.exe"
  echo 'console.log(JSON.stringify([process.env.CLAUDE_CONFIG_DIR, ...process.argv.slice(2)])); process.exit(7)' > "$h/npm/probe.js"; printf '@node "%%~dp0probe.js" %%*\r\n' > "$h/npm/claude.cmd"
  h=$(cygpath -w "$h") node -e '
    const { deepEqual, match } = require("assert"), { spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), h = process.env.h;
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|claude_config_dir)$/i.test(k)));
    Object.assign(env, { USERPROFILE: h, PATH: [h + "\\WindowsApps", "", "\"" + h + "\\winget\\\"", h + "\\npm", path.dirname(process.execPath), process.env.SystemRoot + "\\System32"].join(";") });
    const run = (args, page) => spawnSync(process.env.ComSpec, ["/d", "/s", "/c", `"chcp ${page} >nul & "${h}\\.local\\bin\\claude-work.cmd" ${args}"`], { env, cwd: h + "\\project", windowsVerbatimArguments: true, encoding: "utf8" });
    // Windows can hold a program for a moment after it ran. Deleted then, it keeps its name until it is free: rename it.
    const remove = (file, left = 50) => { try { fs.renameSync(file, file + ".gone"); } catch (e) { if (!left) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); remove(file, left - 1); } };
    const text = "\"a & b\" \"(50%) é\" -p", wanted = [h + "\\.claude-work", "a & b", "(50%) é", "-p"];
    for (const args of [`"${h}\\npm\\probe.js" `, ""]) {
      for (const page of [437, 850, 1252, 65001]) { const { status, stdout, stderr } = run(args + text, page); deepEqual([status, stderr, JSON.parse(stdout || "null")], [7, "", wanted], String(page)); }
      if (args) remove(h + "\\.local\\bin\\claude.exe");
    }
    fs.copyFileSync(process.execPath, h + "\\winget\\claude.exe"); deepEqual(run("-p 1+1", 850).stdout.trim(), "2"); remove(h + "\\winget\\claude.exe");
    remove(h + "\\npm\\claude.cmd"); deepEqual(run("-p 1+1", 850).stdout.trim(), "2"); remove(h + "\\WindowsApps\\claude.exe"); const { status, stderr } = run("", 850); deepEqual(status, 127); match(stderr, /Claude Code was not found/)'
}
# The shell that the references give to copy, and the files that agent-files.sh writes, parse.
agent_tokens_parse() { node -e '
  const fs = require("fs"), dir = "home/skills/github-steering/references/";
  for (const f of fs.readdirSync(dir).filter(f => /^(agent-tokens|board)/.test(f))) for (const [, b] of fs.readFileSync(dir + f, "utf8").matchAll(/^ *```sh\n(.*?)^ *```/gms))
    require("child_process").execFileSync("sh", ["-n"], { input: b.replace(/^ {2,3}/gm, "") });' || return 1
  local h="$tmp/a home" s f; no_rights || h="$tmp/a homé"
  mkdir -p "$h/bin"; for s in gh git; do printf '#!/bin/sh\necho "$GH_TOKEN|$*"\n' > "$h/bin/$s"; chmod +x "$h/bin/$s"; done
  for s in Darwin Linux WSL; do
    agent_files "$s" && files > "$tmp/first" && agent_files "$s" && unchanged first && ! grep -rnE '<(id|board id|owner|repo-owner|D|T|gh)>' "$h/.config" || return 1
    for f in "$h"/.config/o-r-agents/bin/*; do sh -n "$f" || return 1; done
    # What the hook writes puts the wrapper first.
    node -p 'JSON.parse(require("fs").readFileSync(process.argv[1])).hooks.SessionStart[0].hooks[0].command' "$h/.config/o-r-agents/settings.local.json" > "$tmp/hook" && rm -f "$tmp/env" &&
      CLAUDE_ENV_FILE="$tmp/env" sh "$tmp/hook" && [ "$(WSLENV=mine PATH="$h/bin:/usr/bin:/bin" sh -c '. "$1"; command -v gh; echo "$WSLENV"' sh "$tmp/env")" = "$h/.config/o-r-agents/bin/gh
$([ $s != WSL ] || echo GH_CONFIG_DIR/p:GIT_CONFIG_COUNT:)mine" ] || { cat "$tmp/env"; return 1; }
    # Stopped by an error, it leaves the files of before.
    printf '#!/bin/sh\nexit 1\n' > "$h/bin/sed"; chmod +x "$h/bin/sed"; ! agent_files "$s" || return 1
    rm "$h/bin/sed" "$h"/.config/o-r-agents/bin/*.new; unchanged first || return 1
  done
  # In WSL, a folder that a link puts on the Windows side.
  for s in .config .config/o-r-agents .config/agent-tokens; do
    mkdir -p "$h/$s"; printf '#!/bin/sh\ncase $2 in */%s) echo /mnt/c/x ;; *) echo "$2" ;; esac\n' "$s" > "$h/bin/readlink"; chmod +x "$h/bin/readlink"
    ! agent_files WSL > "$tmp/out" 2>&1 && grep -q "^stop: .*$s is on the Windows side: /mnt/c/x" "$tmp/out" || { cat "$tmp/out"; return 1; }
  done; }
# With the env of the settings file, fetch and push use HTTPS, whatever url rules the person has.
agent_tokens_addresses() {
  local h="$tmp/a home" rules remote way url
  mkdir -p "$h/bin" && printf '#!/bin/sh\n' > "$h/bin/gh" && cp "$h/bin/gh" "$h/bin/git" && chmod +x "$h"/bin/* && agent_files Linux > /dev/null || return 1
  node -e 'for (const [k, v] of Object.entries(JSON.parse(require("fs").readFileSync(process.argv[1])).env)) console.log(`export ${k}=\x27${v.replaceAll("\x27", "\x27\\\x27\x27")}\x27`)' "$(home_as_node)/.config/o-r-agents/settings.local.json" > "$tmp/env" || return 1
  for rules in none insteadOf pushInsteadOf 'insteadOf pushInsteadOf'; do
    for way in git@github.com: ssh://git@github.com/; do
      : > "$tmp/global"; [ "$rules" = none ] || for url in $rules; do git config -f "$tmp/global" "url.$way.$url" https://github.com/; done
      for remote in https://github.com/ git@github.com: ssh://git@github.com/; do
        # Not `command rm`: in bash 3.2 it ends the function here, as passed.
        rm -rf "$tmp/repo" && git init -q "$tmp/repo" && git -C "$tmp/repo" remote add origin "${remote}o/r.git" || return 1
        url=$(. "$tmp/env" && export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$tmp/global" && git -C "$tmp/repo" remote get-url origin && git -C "$tmp/repo" remote get-url --push origin)
        [ "$url" = "$(printf 'https://github.com/o/r.git\nhttps://github.com/o/r.git')" ] || { echo "$rules by $way, remote $remote: $url"; return 1; }
      done
    done
  done
  # The page's own command finds the rules that would win over these, and only them.
  sed -n '/^  git config --get-regexp/,/^  ```$/p' home/skills/github-steering/references/agent-tokens.md | sed -e '/^  ```$/d' -e 's/<owner>/o/g' > "$tmp/look"
  for rules in '0 insteadOf https://github.com/' '0 insteadOf https://github.com/other/' '1 insteadOf https://github.com/o/' '1 insteadOf git@github.com:' '1 insteadOf ssh://git@github.com/' \
    '0 insteadOf git@' '1 pushInsteadOf git@github.com' '1 pushInsteadOf git@' '1 pushInsteadOf ssh://' '1 pushInsteadOf git@github.com:' '1 pushInsteadOf https://github.com/o/' \
    '0 pushInsteadOf https://github.com/' '0 pushInsteadOf git@gitlab.com:' '0 pushInsteadOf work:'; do
    way=${rules#* }; : > "$tmp/global"; git config -f "$tmp/global" "url.git@work:.${way%% *}" "${way#* }"; git config -f "$tmp/global" url.https://github.com/.insteadOf git@github.com:
    url=$(cd "$tmp/repo" && GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$tmp/global" sh "$tmp/look"); [ "$url" = "${rules%% *}" ] || { echo "a rule for ${rules#* }: $url"; return 1; }
  done; }
# agent-files.sh on the system $1, for o/r and a board token that another project has too.
agent_files() {
  printf '#!/bin/sh\necho %s\n' "${1/WSL/Linux}" > "$h/bin/uname"; chmod +x "$h/bin/uname"
  local wsl=''; [ "$1" != WSL ] || wsl=x
  WSL_DISTRO_NAME=$wsl HOME="$h" PATH="$h/bin:/usr/bin:/bin" sh home/skills/github-steering/scripts/agent-files.sh o/r shared-board
}
# The wrappers give their own token, and without it refuse, even with a login in the shell.
agent_wrappers() {
  local h="$tmp/a homé" s store gh; mkdir -p "$h/bin"; for s in gh git; do printf '#!/bin/sh\necho "$GH_TOKEN|$*"\n' > "$h/bin/$s"; done
  printf '#!/bin/sh\n[ "$1 $2 $4 $5 $6" = "find-generic-password -s -a o -w" ] && cat "$HOME/.config/agent-tokens/$3"\n' > "$h/bin/security"; chmod +x "$h"/bin/*
  store="$h/.config/agent-tokens" gh="$h/.config/o-r-agents/bin/gh"
  as() { HOME="$h" PATH="$h/bin:/usr/bin:/bin" GH_TOKEN=full "$@" 2>&1; }; refused() { local out; ! out=$(as "$@") && [[ $out == "gh: "*"no token"* ]] || { echo "not refused: $out"; return 1; }; }
  for s in Darwin Linux; do
    agent_files $s && refused "$gh" api && refused "$gh-board" api || return 1
    mkdir -p "$store"; (umask 077; echo repo > "$store/o-r-agents"; echo board > "$store/shared-board")
    [ "$(as "$gh" a 'b c')" = 'repo|a b c' ] && [ "$(as "$gh-board" a)" = 'board|a' ] || return 1
    [ $s = Darwin ] || { chmod 640 "$store/o-r-agents"; refused "$gh" api; } || return 1
    : > "$store/shared-board"; refused "$gh-board" api && rm -r "$store" || return 1
  done; }
# The first PowerShell block of the Windows page as it is, but for its three names, with a false gh.exe and a made-up token.
agent_tokens_windows() {
  h="$tmp/a homé"; mkdir -p "$h/fake" "$h/tmp"
  node -e '
    const fs = require("fs"), [home, skill] = process.argv.slice(1), page = fs.readFileSync(skill + "/references/agent-tokens-windows.md", "utf8");
    const fill = text => text.replaceAll("<id>", "o-r-agents").replaceAll("<owner>", "o").replaceAll("<S>", skill.replaceAll("/", "\\") + "\\scripts");
    const [make, store] = [...page.matchAll(/^```powershell\n(.*?)^```/gms)].map(m => fill(m[1])), [, shape] = store.split("\n");
    fs.writeFileSync(home + "/make.ps1", make);
    fs.writeFileSync(home + "/fake.ps1", `$ErrorActionPreference = "Stop"
      Add-Type -OutputAssembly "$env:USERPROFILE\\fake\\gh.exe" -OutputType ConsoleApplication -TypeDefinition @"
using System;
static class Fake { static int Main(string[] a) { Console.Write(Environment.GetEnvironmentVariable("GH_TOKEN") + "|" + string.Join("|", a)); return 7; } }
"@`);
    fs.writeFileSync(home + "/store.ps1", `$ErrorActionPreference = "Stop"
      ConvertTo-SecureString ("github_pat_" + "A" * 82) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content "$env:USERPROFILE\\.config\\o-r-agents\\repo.token"
      ${shape}`);' "$(home_as_node)" "$(cygpath -m "$(cd home/skills/github-steering && pwd)")" || return 1
  local shell d="$h/.config/o-r-agents" token; shell="$(cygpath -S)/WindowsPowerShell/v1.0/powershell.exe"; token=github_pat_$(printf 'A%.0s' $(seq 82))
  in_51() { (cd "$h" && home=$(cygpath -w "$h") && env -u PSModulePath -u GH_TOKEN USERPROFILE="$home" TEMP="$home\\tmp" TMP="$home\\tmp" PATH="$h/fake:$(cygpath -S):$(cygpath -W)" "$shell" -NoProfile -ExecutionPolicy Bypass -File "$1" </dev/null); }
  in_51 fake.ps1 && in_51 make.ps1 || return 1
  # Its settings, without a byte order mark, which JSON.parse refuses.
  node -e 'const assert = require("assert"), fs = require("fs"), [home] = process.argv.slice(1), d = home + "/.config/o-r-agents", { env, ...rest } = JSON.parse(fs.readFileSync(d + "/settings.local.json", "utf8"));
    assert.deepEqual(rest, {}); assert.equal(env.GH_CONFIG_DIR, d + "/gh"); assert.equal(env.GIT_ASKPASS, ""); assert.equal(env.GIT_CONFIG_KEY_5, "url.https://github.com/o/.pushInsteadOf"); assert.equal(env.GIT_CONFIG_VALUE_3, `!\x27${d}/bin/gh.exe\x27 auth git-credential`);
    assert(env.PATH.startsWith(d.replaceAll("/", "\\") + "\\bin;") && env.PATH.includes("\\fake;"), env.PATH); assert.match(fs.readFileSync(d + "/gh/hosts.yml", "utf8"), /^github\.com:\n    user: o\n    oauth_token: use-the-wrapper\n/)' "$(home_as_node)" || return 1
  GH_TOKEN=full "$d/bin/gh.exe" api > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q "^gh: no usable token 'repo'" "$tmp/out" && ! grep -q full "$tmp/out" || { cat "$tmp/out"; return 1; }
  in_51 store.ps1 | grep -q '^True' || { echo "the line that checks a stored token does not say True"; return 1; }
  ! grep -q github_pat "$d/repo.token" || return 1
  "$d/bin/gh.exe" pr 'a "b" & c' '' > "$tmp/out" 2>&1; [ "$? $(cat "$tmp/out")" = "7 $token|pr|a \"b\" & c|" ] || { cat "$tmp/out"; return 1; }
  ! "$d/bin/gh-board.exe" api > "$tmp/out" 2>&1 && grep -q "^gh: no usable token 'board'" "$tmp/out"
}
# GitHub writes stay behind a command the person types, and a skill folder is updated whole or not at all: each may be older or missing.
steering_apart() {
  [ "$(sed -n '2,/^---$/p' home/skills/github-steering/SKILL.md | grep -cx 'disable-model-invocation: true')" = 1 ] &&
    ! grep -rnE 'create-(team|orchestrator)/|\.\./' home/skills/github-steering && ! grep -rn 'github-steering/' home/skills/create-team home/skills/create-orchestrator
}
# The former name of the project manager stays good, with or without a prefix.
team_names() {
  local name ok; for name in project-manager orchestrator my-orchestrator my-project-manager manager; do
    mkdir -p "$tmp/$name/.claude/agents" || return 1
    printf '%s\n' '- Tracker: undecided' '## Who owns what' "| \`$name\` | - |" > "$tmp/$name/.claude/TEAM.md"
    printf '%s\n' --- "name: $name" 'description: x' --- TEAM.md > "$tmp/$name/.claude/agents/$name.md"
    ok=0; node home/skills/create-team/scripts/check-team.mjs "$tmp/$name" > "$tmp/out" || ok=1
    case "$name" in manager) [ $ok = 1 ] && grep -qF 'agents/project-manager.md: missing' "$tmp/out" ;; *) [ $ok = 0 ] ;; esac || { echo "$name"; cat "$tmp/out"; return 1; }
  done
}
# The backlog is local: in the repository of the project, git must ignore its history too. Elsewhere there is nothing to ignore.
team_backlog() {
  local d p check=home/skills/create-team/scripts/check-team.mjs history='.claude/backlog-history.md: not ignored by git'; d=$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp"); p="$d/a project"
  # $1: the folder of a team, $2: the name of its project manager.
  a_team() {
    mkdir -p "$1/.claude/agents"; printf '%s\n' '- Tracker: undecided' '## Who owns what' '| `'"$2"'` | - |' > "$1/.claude/TEAM.md"
    printf '%s\n' --- "name: $2" 'description: x' --- "$1/.claude/TEAM.md" > "$1/.claude/agents/$2.md"
  }
  a_team "$p" project-manager; a_team "$p/mine" my-project-manager; a_team "$d/outside" my-project-manager; git init -q "$d/outside"
  GIT_CEILING_DIRECTORIES="$d" node $check "$p" && git init -q "$p" || return 1
  ! node $check "$p" > "$tmp/out" && says "error: $history, add .claude/backlog*.md to .gitignore; if it is committed, run git rm --cached on it too" || return 1
  echo .claude/backlog.md > "$p/.gitignore"; ! node $check "$p" > "$tmp/out" && grep -qF "$history" "$tmp/out" || { cat "$tmp/out"; return 1; }
  # git is missing.
  env PATH="$d/none" "$(command -v node)" $check "$p" || return 1
  echo '.claude/backlog*.md' > "$p/.gitignore"; node $check "$p" && node $check "$p" "$d/outside" || return 1
  echo > "$p/.gitignore"; ! node $check "$p" "$p/mine" > "$tmp/out" && grep -qF "error: mine/$history, hide the folder" "$tmp/out" || { cat "$tmp/out"; return 1; }
  echo /mine/ >> "$p/.git/info/exclude"; node $check "$p" "$p/mine"
}
# A team outside the project: a relative path to one of its files leads nowhere.
team_apart() {
  local d f; d=$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")/"my team"; mkdir -p "$d/.claude/agents" "$tmp/project"
  printf '%s\n' '- Tracker: undecided' '## Who owns what' '| `project-manager` | - |' > "$d/.claude/TEAM.md"
  for f in TEAM backlog backlog-history; do
    printf '%s\n' --- 'name: project-manager' 'description: x' --- "$d/.claude/TEAM.md" "$d/.claude/$f.md" > "$d/.claude/agents/project-manager.md"
    node home/skills/create-team/scripts/check-team.mjs "$tmp/project" "$d" || return 1
    echo "\`.claude/$f.md\`" >> "$d/.claude/agents/project-manager.md"
    ! node home/skills/create-team/scripts/check-team.mjs "$tmp/project" "$d" > "$tmp/out" && grep -qF ".claude/$f.md: write the absolute path" "$tmp/out" || { echo "$f"; return 1; }
  done
}
# A team in the .claude/ of the project, ignored by git: a worktree does not hold it, so a relative path leads nowhere there.
team_ignored() {
  local d f check=home/skills/create-team/scripts/check-team.mjs; d=$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")/"a project"; mkdir -p "$d/.claude/agents" && git init -q "$d" || return 1
  # $1: how the agent writes the path of TEAM.md, $2: a line more in TEAM.md.
  ignored_team() {
    printf '%s\n' '- Tracker: undecided' '## Who owns what' '| `project-manager` | - |' "${2:-}" > "$d/.claude/TEAM.md"
    printf '%s\n' --- 'name: project-manager' 'description: x' --- "Read \`$1\`" > "$d/.claude/agents/project-manager.md"
  }
  for f in .gitignore .git/info/exclude; do
    echo /.claude/ > "$d/$f"; ignored_team "$d/.claude/TEAM.md"; node $check "$d" || return 1
    ignored_team .claude/TEAM.md; ! node $check "$d" > "$tmp/out" && grep -qF 'error: agents/project-manager.md: does not read ' "$tmp/out" || { echo "$f"; cat "$tmp/out"; return 1; }
    ignored_team "$d/.claude/TEAM.md" 'See `.claude/backlog.md`'; ! node $check "$d" > "$tmp/out" && grep -qF 'error: TEAM.md: .claude/backlog.md: write the absolute path' "$tmp/out" || { echo "$f"; cat "$tmp/out"; return 1; }
    echo '.claude/backlog*.md' > "$d/$f"; ignored_team .claude/TEAM.md; node $check "$d" && : > "$d/$f" || return 1
  done
}
documented_address() { local f; for f in README.md INSTALL.md CHANGELOG.md; do grep -qF "$(sed -n 's/^#   curl -fsSL \(.*\) | sh$/\1/p' get.sh)" $f && grep -qF "$(sed -n 's/^#   irm \(.*\) | iex$/\1/p' get.ps1)" $f || { echo "$f"; return 1; }; done
  grep -q 'git clone https://github.com/volchan/volchan-code.git' README.md && grep -q 'git clone https://github.com/volchan/volchan-code.git' INSTALL.md && ! grep -n '<url>' README.md INSTALL.md; }

# A repo that holds this working copy at version 9.9.9 on its main, in $tmp/repo. Its install.ps1 notes how it was started. Its files have
# the rights of those in an archive, whatever the umask of who cloned this one.
release_repo() {
  umask 022
  mkdir -p "$tmp/repo/.claude" && cp -R install.sh setup home LICENSE README.md THIRD_PARTY.md .gitattributes .gitignore "$tmp/repo" && cp .claude/release.sh "$tmp/repo/.claude" && chmod -R u=rwX,go=rX "$tmp/repo" || return 1
  printf '%s\n' '[IO.File]::WriteAllText("$env:USERPROFILE\calls.ps1", (@($args) + $env:VOLCHAN_CODE_COMMAND + $env:VOLCHAN_CODE_VERSION + $env:VOLCHAN_CODE_POWERSHELL + "$env:VOLCHAN_CODE_STARTED$env:VOLCHAN_CODE_SPEAKS$env:VOLCHAN_CODE_WITHOUT_GIT" -join "|"))' 'if ($env:TYPED) { "read " + [Console]::In.ReadToEnd().Trim() }' '"said"' '[Console]::Error.WriteLine("on stderr")' 'if ($env:CTRL_C) { . "$env:USERPROFILE\installer.ps1" }' 'exit 7' > "$tmp/repo/install.ps1"
  printf '%s\n' '# Changelog' '' '## [Unreleased]' '' '## [9.9.9] - 2027-01-02' '' '- One thing.' '' '## [9.9.8] - 2027-01-01' '' '- Another.' > "$tmp/repo/CHANGELOG.md"
  git -C "$tmp/repo" init -q && commit_all && git -C "$tmp/repo" update-ref refs/remotes/origin/main HEAD
}
commit_all() { git -C "$tmp/repo" -c core.safecrlf=false add . && git -C "$tmp/repo" -c user.name=check -c user.email=check@example.com -c commit.gpgsign=false commit -qm check; }
# The release of that repo, as the workflow makes it, in the folder $RELEASES: the stubs below give it in place of GitHub.
published() {
  export RELEASES="$tmp/releases"
  release_repo && "$tmp/repo/.claude/release.sh" v9.9.9 "$RELEASES/download/v9.9.9" && mkdir "$RELEASES/latest" && cp -R "$RELEASES/download/v9.9.9" "$RELEASES/latest/download"
}
# curl and wget as get.sh uses them. A file that is not there is a 404, and $HOME/offline no network.
serves() {
  printf '%s\n' '#!/bin/sh' 'case "$*" in *"--proto =https --proto-redir =https"*) ;; *) echo "not only HTTPS" >&2; exit 2 ;; esac' "$give" > "$h/bin/curl"
  mkdir -p "$h/tmp"; chmod +x "$h/bin/curl"
}
give='for a; do case $last in -o|-O) to=$a ;; esac; last=$a; done
echo "$last" >> "$HOME/calls.get"
[ ! -e "$HOME/offline" ] || { echo "curl: (6) Could not resolve host: github.com" >&2; exit 6; }
case $last in https://github.com/volchan/volchan-code/releases/*) file=$RELEASES/${last#*/releases/} ;; *) file="" ;; esac
[ -f "$file" ] || { echo "curl: (22) The requested URL returned error: 404" >&2; exit 22; }
cat "$file" > "$to"'
# get.sh as a person starts it: the shell $shell reads it from a pipe.
get() { cat get.sh | at_home env TMPDIR="$h/tmp" "${shell:-sh}" -s -- "$@"; }
leaves_nothing() { [ -z "$(ls -A "$h/tmp")" ] || { echo "left: $(ls -A "$h/tmp")"; return 1; }; }
one_command() {
  local shell command='curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | sh'
  published && no_config clone && (cd "$tmp/repo" && run --lang en --skip-plugins) && state clone && sed 's/clone home/command home/g' "$tmp/clone" > "$tmp/expected" || return 1
  for shell in sh $(command -v dash); do
    rm -rf "$tmp/command home"; no_config command; serves; tree start
    VOLCHAN_CODE_STARTED='./install.sh --other' VOLCHAN_CODE_SPEAKS=fr VOLCHAN_CODE_POWERSHELL=x get --lang en --skip-plugins > "$tmp/out" 2>&1 && state command && same "$tmp/expected" "$tmp/command" && leaves_nothing && says "version: 9.9.9" && says "note: $command -s -- --restore undoes the last change, $command -s -- --uninstall removes this setup" || { cat "$tmp/out"; return 1; }
    ! grep -F './install.sh' "$tmp/out" && ! grep -rE 'volchan-code\.[A-Za-z0-9]{6}/' "$c" && files > "$tmp/first" && get --skip-plugins > "$tmp/out" 2>&1 && unchanged first || return 1
    # The options come through as they are, and --version is not one of them.
    get --version v9.9.9 --take 'no such name' > "$tmp/out" 2>&1; [ $? = 1 ] && grep -q '^--take does not know "no such name"' "$tmp/out" && unchanged first || { cat "$tmp/out"; return 1; }
    get --uninstall --version=9.9.9 --skip-plugins > "$tmp/out" 2>&1 && same_tree start && leaves_nothing && grep -qF "$command -s -- --version 9.9.9 --restore brings" "$tmp/out" || { cat "$tmp/out"; return 1; }
  done
}
# Someone who installed from a clone gets the same install, with one record, and can go back.
from_clone_to_command() {
  published && no_config clone && put CLAUDE.md mine && put settings.json '{"model":"x"}' && tree start && run --lang fr --skip-plugins && state clone && serves || return 1
  get --doctor 2>/dev/null > "$tmp/doctor" && node -e 'const d = JSON.parse(require("fs").readFileSync(0, "utf8")); require("assert").deepEqual([d.version, d.installed_version, d.state, d.files_differ], ["9.9.9", process.argv[1], "installed", []])' "$(node --input-type=module -e 'console.log((await import("./setup/version.mjs")).version)')" < "$tmp/doctor" || { cat "$tmp/doctor"; return 1; }
  get --skip-plugins > "$tmp/out" 2>&1 && ! grep -E '^(add|update|replace|remove|kept): ' "$tmp/out" && same_state clone && manifest 'require("assert").equal(m.version, "9.9.9")' && [ "$(backups)" = 1 ] || { cat "$tmp/out"; return 1; }
  ! grep '^warn: version' "$tmp/out" && manifest 'm.version = "9.9.10"' || return 1
  get --skip-plugins > "$tmp/out" 2>&1 && says 'warn: version 9.9.10 was installed here, and 9.9.9 is older. If you did not ask for it, see https://github.com/volchan/volchan-code/releases' && same_state clone && manifest 'require("assert").equal(m.version, "9.9.9")' || return 1
  get --restore original --skip-plugins > "$tmp/out" 2>&1 && same_tree start && get --restore > "$tmp/out" 2>&1 && same_state clone && get --uninstall --skip-plugins > "$tmp/out" 2>&1 && same_tree start || { cat "$tmp/out"; return 1; }
}
# $1: what the error says, then the options. Nothing is written, and no installer ran.
get_fails() {
  local want=$1 rc=0; shift; files > "$tmp/before"; get "$@" > "$tmp/out" 2>&1 || rc=$?
  [ $rc = 1 ] && unchanged before && leaves_nothing && [[ "$(tail -n 1 "$tmp/out")" == "error: "*"$want"* ]] || { echo "expected: $want (exit $rc)"; cat "$tmp/out"; return 1; }
}
# An archive with one file of ours, then an entry of type $2 (0 file, 1 hard link, 2 link) named $1, and its checksum: the release is then of
# someone who can publish, or who made a mistake.
odd_archive() {
  node -e 'const fs = require("fs"), crypto = require("crypto"), [dir, odd, type] = process.argv.slice(1), file = "volchan-code-9.9.9.tar.gz";
    const entry = (name, type, text) => { const b = Buffer.alloc(512); b.write(name); b.write("0000755\0", 100); b.write("0000000\0", 108); b.write("0000000\0", 116); b.write(`${(type === "0" ? text.length : 0).toString(8).padStart(11, "0")}\0`, 124); b.write("00000000000\0", 136);
      b.write("        ", 148); b.write(type, 156); if (type !== "0") b.write(text, 157); b.write("ustar\x0000", 257); b.write(`${b.reduce((a, c) => a + c).toString(8).padStart(6, "0")}\0 `, 148); return type === "0" ? Buffer.concat([b, Buffer.from(text.padEnd(512, "\n"))]) : b; };
    const data = require("zlib").gzipSync(Buffer.concat([entry("volchan-code-9.9.9/install.sh", "0", "touch \"$HOME/ran\"\n"), ...(odd ? [entry(odd, type, "volchan-code-9.9.9/install.sh")] : []), Buffer.alloc(1024)]));
    fs.writeFileSync(`${dir}/${file}`, data); for (const at of ["download/v9.9.9", "latest/download"]) fs.writeFileSync(`${dir}/../../${at}/SHA256SUMS`, `${crypto.createHash("sha256").update(data).digest("hex")}  ${file}\n`);' "$(cygpath -m "$RELEASES" 2>/dev/null || echo "$RELEASES")/download/v9.9.9" "$@"
}
bad_downloads() {
  local bad shell archive="$tmp/releases/download/v9.9.9/volchan-code-9.9.9.tar.gz"
  no_config none; serves; export RELEASES="$tmp/none"
  for shell in sh $(command -v dash); do get_fails 'no version is published yet. Until then: git clone https://github.com/volchan/volchan-code.git' --lang en || return 1; done
  published && get_fails 'there is no version 1.2.3.' --version 1.2.3 || return 1
  for bad in '' 1.0 ../9.9.9 9.9.9/.. '9.9.9 x' $'9.9.9\n9.9.8' '$(id)' latest; do get_fails '--version needs a version, such as 0.9.0' --version "$bad" || return 1; done
  get_fails '--version needs a version' --version && touch "$h/offline" && get_fails 'Could not resolve host' --lang en && rm "$h/offline" || return 1
  # Damaged: cut, then with one more byte.
  cp "$archive" "$tmp/whole"; head -c 5000 "$tmp/whole" > "$archive"; get_fails 'its checksum is not the one of the release' --lang en || return 1
  { cat "$tmp/whole"; echo; } > "$archive"; get_fails 'its checksum is not the one of the release' --lang en || return 1
  # Not a release, or another one than the one asked for.
  mkdir "$RELEASES/download/v9.9.8"; cp "$RELEASES/latest/download/SHA256SUMS" "$RELEASES/download/v9.9.8"; get_fails 'is not the one of a release' --version 9.9.8 || return 1
  for bad in '' '<html>' "$(printf '%064d' 0)  ../../x-9.9.9.tar.gz" "$(printf '%064d' 0)  volchan-code-../../x.tar.gz" "0  volchan-code-9.9.9.tar.gz"; do printf '%s\n' "$bad" > "$RELEASES/latest/download/SHA256SUMS"; get_fails 'is not the one of a release' --lang en || return 1; done
  while read -r bad; do odd_archive ${bad% *} "${bad##* }" && get_fails 'holds something else than the files of this setup' --lang en || return 1; done <<'CASES'
volchan-code-9.9.9/link 2
volchan-code-9.9.9/hard 1
volchan-code-9.9.9/../out 0
../out 0
/tmp/out 0
other/out 0
volchan-code-9.9.90/out 0
CASES
  [ ! -e "$h/ran" ] && odd_archive "" "" && get --lang en && [ -e "$h/ran" ] && leaves_nothing
}
# Whatever the place where a download of get.sh stops, nothing runs.
cut_download() {
  # Without its last end of line, it is whole.
  local at size step=1 shell; no_config cut; printf '#!/bin/sh\ntouch "$HOME/ran"\n' > "$h/bin/curl"; cp "$h/bin/curl" "$h/bin/mktemp"; chmod +x "$h/bin/mktemp" "$h/bin/curl"
  size=$(wc -c < get.sh); no_rights && step=12
  { awk -v step=$step '{ n += length($0) + 1 } NR % step == 0 { print n }' get.sh; for at in 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19; do echo $((size - at)); done; } | grep -vxe "$((size))" -e "$((size - 1))" > "$tmp/cuts"
  for shell in sh $(command -v dash); do
    while read -r at; do head -c "$at" get.sh | HOME="$h" PATH="$h/bin:/usr/bin:/bin" "$shell" -s -- --uninstall > /dev/null 2>&1; [ ! -e "$h/ran" ] || { echo "$shell ran $at bytes of $size"; return 1; }; done < "$tmp/cuts"
  done
  HOME="$h" PATH="$h/bin:/usr/bin:/bin" sh < get.sh > /dev/null 2>&1; [ -e "$h/ran" ]
}
# Read from a pipe, with the questions on the terminal. Not when the output goes elsewhere: an agent would wait for ever.
get_on_terminal() {
  published && printf 'cat get.sh | sh -s -- "$@"\n' > "$tmp/pipe.sh" && printf 'cat get.sh | sh -s -- "$@" > "$HOME/calls.out" 2>&1\n' > "$tmp/captured.sh" || return 1
  no_config asked; serves; TMPDIR="$h/tmp" starts="bash $tmp/pipe.sh" on_terminal $'fr\n-\n-\n-' --skip-plugins > "$tmp/out" 2>&1 && grep -q '^exit 0' "$tmp/out" && leaves_nothing && state asked && no_config options && (cd "$tmp/repo" && run --skip-plugins --lang fr --claude-lang fr) && state options &&
    sed 's/options home/asked home/g' "$tmp/options" > "$tmp/expected" && same "$tmp/expected" "$tmp/asked" && grep -qF 'main/get.sh | sh -s -- --uninstall' "$tmp/out" && ! grep -F './install.sh' "$tmp/out" || { cat "$tmp/out"; return 1; }
  no_config captured; serves; starts="bash $tmp/captured.sh" on_terminal "" --skip-plugins > "$tmp/out" 2>&1; grep -q '^exit 0' "$tmp/out" && grep -q '^settings merged' "$h/calls.out" && settings 'assert(!("language" in s))' || { cat "$tmp/out" "$h/calls.out"; return 1; }
}
# Only these tools on PATH.
get_missing_tools() {
  local t; no_config bare; printf '#!/bin/sh\necho 1000\n' > "$h/bin/id"; printf '#!/bin/sh\n' > "$h/bin/apk"; cp "$h/bin/apk" "$h/bin/sudo"; chmod +x "$h/bin/id" "$h/bin/apk" "$h/bin/sudo"; rm "$h/bin/curl"
  files > "$tmp/before"; HOME="$h" PATH="$h/bin" "$(command -v sh)" < get.sh > "$tmp/out" 2>&1; [ $? = 2 ] && says "ACTION: install curl bash tar gzip coreutils (sudo apk add curl bash tar gzip coreutils), then run the same command again" && unchanged before || return 1
  # No curl, but wget.
  published && no_config wget && rm "$h/bin/curl" && mkdir "$h/tmp" && printf '%s\n' '#!/bin/sh' "$give" > "$h/bin/wget" && chmod +x "$h/bin/wget" || return 1
  for t in awk bash cat cut dirname env grep gzip head id mkdir mktemp perl readlink rm sed sh sha256sum shasum tail tar tr uname; do ! t=$(command -v "$t") || ln -sf "$t" "$h/bin/"; done
  HOME="$h" PATH="$h/bin" TMPDIR="$h/tmp" sh -s -- --lang en --skip-plugins < get.sh > "$tmp/out" 2>&1 && says "version: 9.9.9" && leaves_nothing && grep -q 'wget -qO- https://.*/get.sh | sh -s -- --uninstall removes' "$tmp/out" || { cat "$tmp/out"; return 1; }
}
# get.ps1 in the PowerShell $shell, as a person starts it. No answer of a server: a function has the name of the command that asks for one.
get_ps1() {
  cat > "$tmp/get.test.ps1" <<'PS1'
function Invoke-WebRequest([switch]$UseBasicParsing, $Uri, $OutFile, [switch]$PassThru) {
  $file = $Uri -replace '^https://github\.com/volchan/volchan-code/releases', $env:RELEASES
  & icacls.exe (Split-Path -LiteralPath $OutFile) | Out-File -Encoding ascii "$env:USERPROFILE\rights"
  if ($env:CLOSED) { throw [Net.WebException]::new('closed', [Net.WebExceptionStatus]::ConnectionClosed) }
  if (-not (Test-Path $file)) { throw ([Exception]::new('404') | Add-Member Response @{ StatusCode = 404 } -PassThru) }
  Copy-Item $file $OutFile; @{ BaseResponse = @{ ResponseUri = [uri]$env:ENDS } }
}
if ($env:CTRL_C -in 'runs', 'removes') {
  $keys = Add-Type -PassThru -Name Keys -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add); [DllImport("kernel32.dll")] public static extern bool GenerateConsoleCtrlEvent(uint key, uint group);'
  # A program can be started deaf to Ctrl-C, and those it starts too.
  $null = $keys::SetConsoleCtrlHandler([IntPtr]::Zero, $false)
  $null = [powershell]::Create().AddScript({ param($keys)
    while (-not [IO.File]::Exists("$env:USERPROFILE\first")) { [Threading.Thread]::Sleep(10) }
    $first = [IO.File]::ReadAllText("$env:USERPROFILE\first")
    while ($env:CTRL_C -eq 'removes' -and [IO.File]::Exists($first)) { [Threading.Thread]::Sleep(1) }
    $keys::GenerateConsoleCtrlEvent(0, 0) }).AddArgument($keys).BeginInvoke()
}
if ($env:PARENT) { & icacls.exe $env:TEMP /inheritance:r /grant:r "*$([Security.Principal.WindowsIdentity]::GetCurrent().User):F" $env:PARENT > $null; "parent $LASTEXITCODE" }
$text = [IO.File]::ReadAllText($env:SCRIPT)
if ($env:CUT) { $text = $text.Substring(0, $text.Length - $env:CUT) }
if ($env:LIST) { & ([scriptblock]::Create($text)) --take a,b } elseif ($env:TYPED -eq 'no') { $null | & ([scriptblock]::Create($text)) @args } elseif ($args) { & ([scriptblock]::Create($text)) @args } else { $text | iex }
"exit $LASTEXITCODE"
"names $($repo)$($version)$($env:VOLCHAN_CODE_COMMAND)$($env:VOLCHAN_CODE_POWERSHELL)"
PS1
  (home=$(cygpath -w "$h"); export USERPROFILE="$home" TEMP="$home\\tmp${sub:-}" TMP="$home\\tmp${sub:-}" VOLCHAN_CODE_STARTED=x VOLCHAN_CODE_SPEAKS=fr VOLCHAN_CODE_WITHOUT_GIT=y ENDS="${ends:-https://x/}" RELEASES; RELEASES=$(cygpath -m "$RELEASES") SCRIPT=$(cygpath -m "$PWD/${script:-get.ps1}"); export SCRIPT; "$shell" -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "$tmp/get.test.ps1")" "$@") 2>&1 | tr -d '\r' > "$tmp/out"
}
get_ps1_fails() { local want=$1; shift; get_ps1 "$@"; grep -qF "$want" "$tmp/out" && says "exit ${code:-1}" && leaves_nothing && [ ! -e "$h/calls.ps1" ] || { echo "expected: $want"; cat "$tmp/out"; return 1; }; }
windows_command() {
  local shell parent bad n command='& ([scriptblock]::Create((irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1)))'
  published && cp -R "$RELEASES" "$tmp/kept" || return 1
  for shell in powershell pwsh; do
    command -v $shell > /dev/null || continue
    rm -rf "$RELEASES"; cp -R "$tmp/kept" "$RELEASES"; no_config powershell; mkdir -p "$h/tmp"
    get_ps1; says "exit 7" && says said && says "on stderr" && says "names " && leaves_nothing && [ "$(cat "$h/calls.ps1")" = "$command||$command|" ] || { cat "$tmp/out" "$h/calls.ps1"; return 1; }
    get_ps1 --take 'a b,c' --version v9.9.9 --uninstall; says "exit 7" && [ "$(cat "$h/calls.ps1")" = "--take|a b,c|--uninstall|$command|9.9.9|$command --version 9.9.9|" ] || { cat "$tmp/out" "$h/calls.ps1"; return 1; }
    # Typed in PowerShell, a,b is a list and not a text.
    LIST=1 get_ps1; [ "$(cat "$h/calls.ps1")" = "--take|a,b|$command||$command|" ] || { cat "$tmp/out" "$h/calls.ps1"; return 1; }
    rm "$h/calls.ps1"; get_ps1_fails 'error: there is no version 1.2.3.' --version 1.2.3 && get_ps1_fails 'error: --version needs' --version '../9.9.9' && get_ps1_fails 'error: --version needs' --version && ends=http://x/ get_ps1_fails 'does not stay on HTTPS' || return 1
    # An agent puts `$null |` before it. What is typed only comes through without that.
    TYPED=yes get_ps1 --lang en <<< typed; says "read typed" && TYPED=no get_ps1 --lang en <<< typed && says "read " && rm "$h/calls.ps1" || return 1
    CLOSED=1 get_ps1_fails 'closed Or this version does not exist: see https://github.com/volchan/volchan-code/releases' --version 1.2.3 || return 1
    # Only this user has rights on its folder, whether TEMP passes on its own rights, none, for which Windows gives some by itself,
    # or those of all users (S-1-5-32-545).
    for parent in '' '*S-1-5-32-545:M' '*S-1-5-32-545:(OI)(CI)M'; do
      rm -f "$h/rights"; PARENT="$parent" MSYS2_ENV_CONV_EXCL=PARENT get_ps1; { [ -z "$parent" ] || says "parent 0"; } && says "exit 7" && leaves_nothing && [ "$(grep -c ':(' "$h/rights")" = 1 ] && grep -qF ':(OI)(CI)(F)' "$h/rights" || { echo "$shell, TEMP with ${parent:-its own rights}"; cat "$h/rights" "$tmp/out"; return 1; }
    done
    # TEMP can have signs of a pattern in its name.
    mkdir "$h/tmp/[x]"; sub='\[x]' get_ps1; says "exit 7" && rmdir "$h/tmp/[x]" && rm "$h/calls.ps1" || return 1
    # Cut anywhere, it does not even start.
    for n in 2 3 5 30 100 200 1000 3000 6000; do CUT=$n get_ps1; ! grep -E '^(said|Volchan code)' "$tmp/out" && [ ! -e "$h/calls.ps1" ] && leaves_nothing || { echo "cut by $n"; cat "$tmp/out"; return 1; }; done
    while read -r bad; do odd_archive ${bad% *} "${bad##* }" && get_ps1_fails 'holds something else than the files of this setup' || return 1; done <<'CASES'
volchan-code-9.9.9/link 2
volchan-code-9.9.9/hard 1
volchan-code-9.9.9/../out 0
other/out 0
CASES
    echo >> "$RELEASES/download/v9.9.9/volchan-code-9.9.9.tar.gz"; get_ps1_fails 'its checksum is not the one of the release' || return 1
    echo '<html>' > "$RELEASES/latest/download/SHA256SUMS"; get_ps1_fails 'is not the one of a release' && rm -r "$RELEASES/latest" && get_ps1_fails 'error: no version is published yet' || return 1
  done
}
# Ctrl-C while the installer runs, then while its folder is being removed. All that is in a console gets that key: this one has its own,
# without a window, which Node.js gives only when no output is inherited.
windows_ctrl_c() {
  local shell="$tmp/apart" when; published || return 1
  printf '%s\n' '#!/bin/sh' 'exec node -e '"'"'const { output, error } = require("child_process").spawnSync(process.env.APART, process.argv.slice(1), { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, timeout: 90000 }); process.stdout.write(Buffer.concat([...output.slice(1), Buffer.from(error ? `\nexit: ${error.code}\n` : "")]))'"'"' -- "$@"' > "$shell"; chmod +x "$shell"
  for APART in powershell pwsh; do
    command -v $APART > /dev/null || continue
    export APART; no_config "ctrl-c $APART"; mkdir -p "$h/tmp" "$h/theirs"; echo mine > "$h/theirs/file"
    # The installer leaves there many files, one that is read-only, and a link to a folder of the person.
    cat > "$h/installer.ps1" <<'PS1'
$dir = (Get-Item "$env:TEMP\volchan-code-*").FullName; $null = New-Item -ItemType Directory "$dir\0"
foreach ($i in 1000..5999) { [IO.File]::WriteAllText("$dir\0\$i", '') }
[IO.File]::SetAttributes("$dir\0\1500", 'ReadOnly'); $null = New-Item -ItemType Junction "$dir\link" -Target "$env:USERPROFILE\theirs"
[IO.File]::WriteAllText("$env:USERPROFILE\new", "$dir\0\1000"); [IO.File]::Move("$env:USERPROFILE\new", "$env:USERPROFILE\first")
if ($env:CTRL_C -eq 'runs') { Start-Sleep 60 }
PS1
    for when in never runs removes; do
      rm -f "$h/first"; CTRL_C=$when get_ps1
      # Stopped, it does not come to its last lines, nor does it wait until it is killed.
      [ -e "$h/first" ] && leaves_nothing && [ "$(cat "$h/theirs/file")" = mine ] && if [ $when = never ]; then says "exit 7"; else ! grep '^exit' "$tmp/out"; fi || { echo "$APART, Ctrl-C: $when"; cat "$tmp/out"; return 1; }
    done
  done
}
release_files() {
  local to="$tmp/made" name=volchan-code-9.9.9
  release_repo && "$tmp/repo/.claude/release.sh" v9.9.9 "$to" && tar -tzf "$to/$name.tar.gz" > "$tmp/names" || return 1
  [ -z "$(grep -vE "^$name/((setup|home)/.*|install\.(sh|ps1)|CHANGELOG\.md|LICENSE|THIRD_PARTY\.md)?$" "$tmp/names")" ] && ! grep -F .test. "$tmp/names" && [ "$(LC_ALL=C ls "$to" | tr '\n' ' ')" = "SHA256SUMS notes.md $name.tar.gz " ] || { cat "$tmp/names"; return 1; }
  # Every file that an install needs, as it is here.
  mkdir "$tmp/files" && tar -xzf "$to/$name.tar.gz" -C "$tmp/files" && (cd "$tmp/repo" && git ls-files install.sh setup home ':!*.test.mjs' | while IFS= read -r f; do same "$f" "$tmp/files/$name/$f" || exit 1; done) || return 1
  grep -qx -- '- One thing.' "$to/notes.md" && ! grep -E 'Another|^## \[|Unreleased' "$to/notes.md" && [ "$(sed -n '/^gh /,/^```/p' "$to/notes.md" | tr -s ' \\\n' ' ')" = "gh attestation verify $name.tar.gz --repo volchan/volchan-code --signer-workflow volchan/volchan-code/.github/workflows/release.yml --source-ref refs/tags/v9.9.9 --deny-self-hosted-runners \`\`\` " ] || { cat "$to/notes.md"; return 1; }
  [ "$(head -1 "$to/notes.md")" = '## Install or update' ] && grep -q '^curl .*/get\.sh | sh$' "$to/notes.md" && grep -q '^irm .*/get\.ps1 | iex$' "$to/notes.md" && ! grep 'This downloads' "$to/notes.md" || { cat "$to/notes.md"; return 1; }
  local refusal; refused() { refusal=$("$tmp/repo/.claude/release.sh" "$1" "$tmp/no" 2>&1); [ $? = 1 ] && [[ $refusal == "error: $2"* ]] && [ -z "$(ls -A "$tmp/no")" ] || { echo "expected: $2"; echo "$refusal"; return 1; }; }
  refused 9.9.9 "the tag 9.9.9 is not a version" && refused v9.9.8 "CHANGELOG.md is at 9.9.9, not at 9.9.8" && refused 'v9.9.9;id' "the tag" || return 1
  printf '## [Unreleased]\n\n- New.\n\n' | cat - "$tmp/repo/CHANGELOG.md" > "$tmp/changelog" && cp "$tmp/changelog" "$tmp/repo/CHANGELOG.md"; refused v9.9.9 "there are changes that are not committed" && commit_all && refused v9.9.9 "this commit is not on main" || return 1
  # The workflow asks it too, before it runs anything of the commit.
  local asks; asks=$(sed -n 's/^      - run: \(git merge-base .*\)/\1/p' .github/workflows/release.yml | sort -u); on_main() { (cd "$tmp/repo" && GITHUB_SHA=$(git rev-parse HEAD) sh -c "$asks"); }
  [ -n "$asks" ] && [ "$(grep -c 'release\.sh "' .github/workflows/release.yml)" = 2 ] && [ "$(grep -B 1 'release\.sh "' .github/workflows/release.yml | grep -cF -- "- run: $asks")" = 2 ] && ! on_main || { echo "release.yml does not ask first whether the commit is on main"; return 1; }
  git -C "$tmp/repo" update-ref refs/remotes/origin/main HEAD; on_main && refused v9.9.9 "CHANGELOG.md is at"
}

check "shell syntax" shell_syntax
check "node syntax" node_syntax
check "settings.json" settings_json
check "status line tests" node home/statusline/lib.test.mjs
check "status line colours and themes" node home/statusline/palette.test.mjs
check "texts in two languages" node setup/texts.test.mjs
check "picture of the first install" node setup/intro.test.mjs
check "pictures and numbers of the README" node docs/installer-images.mjs --check
check "versions, options, paths and links of the docs" node .claude/check-docs.mjs
check "web page" web_page
check "what the commands print" node setup/live.test.mjs
check "panel of the install" node setup/report.test.mjs
check "skills that could run something by themselves" node setup/plannotator.test.mjs
check "line for the PATH" node setup/startup.test.mjs
check "version of this copy" node setup/version.test.mjs
check "commands of an install without a clone" node setup/download.test.mjs
check "programs and commands of Windows" node setup/windows.test.mjs
check "status line render" render
check "quota hook tests" node home/hooks/quota-check.test.mjs
check "new version tests" node home/hooks/volchan-new-version.test.mjs
check "question of a terminal tests" node home/hooks/volchan-terminal.test.mjs
check "stdin hook tests" node home/hooks/close-stdin.test.mjs
check "notification hook tests" node home/hooks/volchan-notify.test.mjs
check "secret guard tests" node home/hooks/volchan-secret-guard.test.mjs
check "design hook tests" node home/hooks/herdr-design-gate.test.mjs
check "agent team" node home/skills/create-team/scripts/check-team.mjs .
check "names of the project manager" team_names
check "agent team outside the project" team_apart
check "agent team in .claude, ignored by git" team_ignored
check "agent team with a local backlog" team_backlog
check "github-steering stays apart" steering_apart
check "the files of the agents' tokens" agent_tokens_parse
check "the agents' tokens keep git on HTTPS" agent_tokens_addresses
if no_rights; then echo "skip  gh with the agents' tokens (Windows)"; else check "gh with the agents' tokens" agent_wrappers; fi
if [ -n "$win_home" ]; then check "gh with the agents' tokens on Windows" agent_tokens_windows; else echo "skip  gh with the agents' tokens on Windows (only there)"; fi
check "no personal data" personal_data
check "scratch install, twice" scratch_install
check "shipped settings" shipped_settings
check "install adds the settings of this setup" adds_defaults
check "uninstall takes back the effort per model of an earlier version" drops_model_effort
check "install keeps the compaction variables" keeps_compaction_variables
check "install keeps empty values" keeps_empty_values
check "install keeps ANTHROPIC_DEFAULT_MODEL" keeps_default_model
check "install keeps choices saved by an older Claude Code" keeps_older_choices
check "install keeps the person's settings" keeps_choices
check "install keeps caveman without its plugin" keeps_caveman_without_plugin
check "install updates its own status line" own_status_line_updates
check "install keeps a similar status line" keeps_similar_status_line
check "install stopped midway changes nothing" stops_without_change
check "install adds the design gate only with herdr" gate_only_with_herdr
check "an update moves the hooks and the status line to their new forms" moves_to_node
check "a status line that runs without its wrapper" line_without_wrapper
check "install tries a failed plugin again and lists it" retries_plugins
check "a reason shows no start of a password" cuts_open_addresses
check "install without network does not insist" stops_plugins_offline
check "install removes caveman's old hooks at once" removes_caveman_copies
check "install explains a missing or unreadable language" lang_errors
check "each answer of the menu does the same as the options" menu_like_options
check "the details show on the screen" details_on_screen
check "the plugins show before an install" plugins_on_screen
check "the program of plannotator comes when the person says so" plannotator_program
check "the skills of plannotator come with its program and follow its commit" plannotator_skills
if ! no_rights; then check "the line for the PATH goes in once, and only with a yes" path_line_added; check "a program that is there already gets a question for its line" path_line_alone; check "the line for the PATH stays out of the other cases" path_line_not_added; check "the line for the PATH goes in the file that the shell reads" path_line_files; check "an uninstall takes the line for the PATH out of the file of now" path_line_removed
  check "the line that asks about a new version goes in once, and only with a yes" terminal_line; check "that line leaves the startup file as it was" terminal_line_file; check "that line is for all accounts" terminal_line_accounts; else echo "skip  the lines in the startup file of zsh and bash (Windows adds none)"; fi
check "the menu makes a second account" menu_second_account
check "an update leaves alone the config without the setup" update_after_separate
check "an install beside another account is asked for" install_beside_another
check "an update from another folder leaves it alone" update_from_another_dir
check "an update names an account in upper case" names_upper_case
check "a first install with an option that decides asks nothing, nor does an output that is no terminal" no_question
check "the other modes show what they change, and ask first" asks_before_changes
check "a dry run on a terminal has the same screen" dry_run_on_screen
check "each account shows what its update changes" updates_accounts_on_screen
check "a cancelled question changes nothing" cancelled_questions
if [ -n "$has_script" ]; then check "the questions work on a real terminal" real_terminal; check "the end of an install starts the account it was for" account_window; check "the window of a first install gives the terminal back" full_window; check "the window of the other modes" other_windows; check "the end gives the command of plannotator whole" gives_plannotator_command; check "the program of plannotator can fail" plannotator_program_fails; check "the installer of plannotator cannot ask, and stops with ours" plannotator_program_in_window; check "the end asks for a new terminal after the line for the PATH" path_line_in_window; check "a terminal that opens asks about a new version" terminal_question; check "another shell reads nothing of that question" terminal_other_shell; check "an install names all that is missing" names_all_missing; else echo "skip  Ctrl-C, Ctrl-D and the questions on a real terminal (no script)"; fi
check "the language of the answers is a setting like the others" claude_language
check "doctor tells the three states apart" doctor_states
check "install runs no third-party script" no_third_party_script
check "a rename that Windows refuses for a moment" rename_again
check "install refuses a bad settings.json" refuses_bad_settings
check "install saves what it replaces" saves_replaced_files
check "install keeps a skill it does not ship here" keeps_other_showcase
check "install finds claude" finds_claude
check "install starts from another folder" starts_elsewhere
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) echo "skip  install with links and file rights, with sudo, install in WSL, Ctrl-C, no Node.js (Windows)"; check "install explains a missing drive" missing_drive; check "install finds a claude.exe without npm" finds_claude_exe; check "install says when Claude Code will not find node" node_off_path; check "the command of an account works in cmd" account_in_cmd ;; *) check "sudo is refused before any write" refuses_sudo; check "install stopped by Ctrl-C changes nothing" stops_on_ctrl_c; check "what claude finished before Ctrl-C is recorded" records_what_claude_finished; check "a signal waits for the last writes of claude" waits_for_claude_on_a_signal; check "install without a recent Node.js gives the command" asks_for_node; check "install in WSL refuses the Windows claude" refuses_windows_claude; check "install with links and file rights" links_and_rights; check "uninstall with links and a second account" uninstalls_with_links; check "a second account refuses files shared through links" refuses_shared_files ;; esac
check "every version before the manifest is known" known_files
check "update recognises older installs" updates_older_installs
check "update renames the team skill" renames_team_skill
check "the screens of an update say what stays" says_what_stays
check "update moves the instructions at once" moves_rules_at_once
check "install leaves their status line script alone" keeps_their_script
check "update keeps a changed status line whole" keeps_changed_status_line
check "install keeps the person's files" keeps_their_files
check "install keeps the person's themes" keeps_their_themes
check "a theme of this setup goes with it" leaves_our_theme
check "install tracks changed, deleted and removed files" tracks_files
check "install stays in the Claude dir" stays_in_claude_dir
check "install survives a bad manifest" survives_bad_manifest
check "dry run writes nothing" dry_run
check "install limits its backups" limits_backups
check "install says when rules load twice" notes_rules_twice
check "install stopped while writing finishes next time" finishes_next_time
check "install does not bring back deleted settings" keeps_deleted_settings
check "update brings new values where nobody changed them" updates_settings
check "install takes the settings asked for" takes_settings
check "the ask rules stop the usual forms" ask_rules
check "install adds its permission rules to theirs" adds_rules
check "update adds the permission rules" updates_to_rules
check "install has one hook per job" one_hook_per_job
check "the design hook follows herdr" hook_follows_herdr
check "update adds the quota hook, which finds node" quota_hook
check "the quota hook comes with the status line" quota_hook_needs_line
check "install has one quota hook per event" one_quota_hook
check "update adds the hook that closes stdin" stdin_hook
check "install says what the new version hook asks" new_version_hook
check "update adds the notifications, unless the person has their own" notify_hook
check "update adds the guard of the secrets" secret_guard
check "install refuses a folder that a shell would change" refuses_shell_characters
check "install leaves the tests in the repo" installs_no_test
check "install adds nothing of rtk" adds_no_rtk
check "update removes the rtk of older installs once" removes_old_rtk
check "uninstall removes the rtk of older installs" uninstalls_old_rtk
check "update keeps a changed rtk guide" keeps_changed_rtk_guide
check "install keeps the person's rtk" keeps_their_rtk
check "install ignores false claims of the manifest" ignores_false_claims
check "update keeps the settings of older installs" updates_older_settings
check "install removes old rules from copied settings" retires_copied_rules
check "install keeps the choice of plugins" keeps_plugin_choices
check "each marketplace has its commit" shipped_pins
check "update brings the plugins to their commits" updates_to_pins
check "a failure leaves the plugins as they were" keeps_plugins_on_failure
check "an older Claude Code gets no plugin without a commit" asks_for_newer_claude
check "install keeps the marketplaces of the person" keeps_their_marketplaces
check "uninstall gives the starting folder back" uninstall_gives_back
check "uninstall keeps what the person changed" uninstall_keeps_changes
check "uninstall removes an older install" uninstalls_older_installs
check "uninstall removes the plugins it added" uninstalls_plugins
check "uninstall removes the plugin that plannotator adds" uninstalls_companion
check "update and uninstall of what 0.9.0 brought" retires_from_0_9_0
check "what 0.9.0 brought, behind a link" retires_behind_links
check "both values of the plannotator port" retires_both_ports
check "what only herdr needs" only_with_herdr
check "the settings of herdr-open-url follow it" open_url_follows_herdr
check "restore goes back and forth" restores
check "the band of ponytail starts hidden" hides_band
check "the band of ponytail is hidden once for who had it" hides_their_band
check "restore goes back to an earlier install" restores_another_install
check "restore reads the backups of older versions" restores_older_backups
check "uninstall and restore finish after an error" goes_back_after_errors
check "uninstall and restore refuse other options" refuses_mixed_options
check "update moves an install with the old name" updates_old_name
check "update keeps rules changed under the old name" keeps_changed_rules
check "a rename killed midway finishes next time" finishes_the_rename
check "update of accounts with the old name" updates_old_accounts
check "install removes the temporary files of the old name" removes_old_temps
check "two folders, or a file under either name" handles_both_folders
check "update from a clone in the old folder" keeps_a_clone_there
check "update renames a link to the old folder" renames_a_link
check "a second account leaves the others alone" second_account
check "the commands and what is shared follow the account" two_accounts
check "a second account takes no name or folder of others" refuses_other_owners
check "one command installs, updates and removes" one_command
check "from a clone to the one command" from_clone_to_command
check "a bad download installs nothing" bad_downloads
check "a cut download of the script runs nothing" cut_download
if no_rights; then check "one command in PowerShell" windows_command; check "Ctrl-C leaves nothing of the one command in PowerShell" windows_ctrl_c; else check "the one command says what is missing, and takes wget" get_missing_tools; fi
[ -z "$has_script" ] || check "the one command asks on the terminal" get_on_terminal
check "files of a release" release_files
check "documented address" documented_address
check "the files for PowerShell are plain ASCII" powershell_ascii
if [ -n "$win_home" ]; then
  for shell in "$(cygpath -S)/WindowsPowerShell/v1.0/powershell.exe" "$(command -v pwsh)"; do
    [ -n "$shell" ] || { echo "skip  PowerShell 7 (not installed)"; continue; }
    check "install, update and uninstall from ${shell##*/}" installs_from_powershell "$shell"
    check "options of install.ps1 in ${shell##*/}" powershell_options "$shell"
    check "a profile asks about a new version in ${shell##*/}" powershell_terminal "$shell"
    check "commands of another Claude dir in ${shell##*/}" powershell_other_dir "$shell"
    check "install.ps1 says what is missing in ${shell##*/}" powershell_says_missing "$shell"
  done
else echo "skip  install.ps1 (only on Windows)"; fi
if command -v shellcheck >/dev/null; then check "shellcheck" shellcheck -S warning install.sh get.sh .claude/*.sh home/statusline/statusline.sh home/skills/github-steering/scripts/*.sh; else echo "skip  shellcheck (not installed)"; fi
wait
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || grep '^stopTree' "$GITHUB_STEP_SUMMARY"
# A check that was killed says nothing itself.
failed=""; for n in "${!names[@]}"; do [ -e "$all/$n.passed" ] || failed="$failed, ${names[n]}"; done
[ -z "$failed" ] || { echo "not passed: ${failed#, }"; exit 1; }
echo "all checks passed"
