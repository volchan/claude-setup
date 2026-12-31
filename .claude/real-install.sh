#!/usr/bin/env bash
# Installs the real Claude Code and this setup in a scratch HOME, checks them, installs again, then uninstalls the setup.
# Nobody is logged in, so what needs a session is not checked: hooks, the status line on screen, the quotas.
# For a CI machine or a container only: the real claude also uses what is outside HOME, such as SSH keys.
# Usage: CI=true .claude/real-install.sh [powershell], to run install.ps1 without Git Bash on its PATH instead of install.sh
set -euo pipefail
[ -n "${CI:-}" ] || { echo "Only for a CI machine or a container: set CI=true there." >&2; exit 2; }
cd "$(dirname "${BASH_SOURCE[0]}")/.."
unset CLAUDE_CONFIG_DIR
HOME=$(mktemp -d); export HOME DISABLE_AUTOUPDATER=1
dir="$HOME/.claude" windows=""
if command -v cygpath >/dev/null; then windows=1; USERPROFILE=$(cygpath -w "$HOME"); export USERPROFILE; dir=$(cygpath -m "$dir"); fi

install() { ./install.sh "$@" </dev/null; }
# Claude Code still finds the Git Bash of the machine: what is proven is that the installer does without.
if [ "${1:-}" = powershell ]; then
  install() { env -u HOME MSYSTEM='' PATH="$HOME/.local/bin:$(dirname "$(command -v node)"):$(cygpath -u "$PROGRAMFILES")/Git/cmd:$(cygpath -S):$(cygpath -W)" "$(cygpath -S)/WindowsPowerShell/v1.0/powershell.exe" -NoProfile -ExecutionPolicy Bypass -File install.ps1 "$@" </dev/null; }
fi

step() { printf '\n== %s\n' "$*"; }
# Checks in Node. `dir` is the Claude dir, `setup` is setup/settings.json, `shipped` the files of home/ without their tests, `input` is stdin.
verify() { node -e '
  const assert = require("assert"), fs = require("fs"), dir = process.argv[1];
  const json = f => JSON.parse(fs.readFileSync(f, "utf8")), setup = json("setup/settings.json"), input = () => json(0);
  const shipped = fs.readdirSync("home", { recursive: true }).map(f => f.replace(/\\/g, "/")).filter(f => fs.statSync("home/" + f).isFile() && !f.endsWith(".test.mjs"));
  eval(process.argv[2])' "$dir" "$1"; }
files() { (cd "$dir" && find . -type f -exec cksum {} + | sort -k 3); }

step "Claude Code, by its documented installer"
if [ -n "$windows" ]; then pwsh -NoProfile -Command 'irm https://claude.ai/install.ps1 | iex'
else curl -fsSL https://claude.ai/install.sh | bash; fi
export PATH="$HOME/.local/bin:$PATH"
claude --version

step "First install, next to a setting and a file of the person"
mkdir -p "$dir"; echo '{"permissions":{"deny":["Read(.env)"]}}' > "$dir/settings.json"; echo mine > "$dir/CLAUDE.md"
install --lang en

step "Files"
verify 'const wrong = shipped.filter(f => !(fs.existsSync(dir + "/" + f) && fs.readFileSync(dir + "/" + f).equals(fs.readFileSync("home/" + f))));
  // The skill and one hook are only for herdr, the other hook is not for Windows, and an old name is only for who had it.
  assert(!fs.existsSync(dir + "/skills/create-orchestrator"));
  assert.deepEqual(wrong.filter(f => !f.startsWith("skills/herdr-showcase/") && f !== "hooks/herdr-design-gate.mjs" && f !== "skills/create-orchestrator/SKILL.md" && !(f === "hooks/close-stdin.mjs" && process.platform === "win32")), [])
  assert.equal(fs.readFileSync(dir + "/CLAUDE.md", "utf8"), "mine\n")'

step "settings.json"
verify 'const { permissions, ...ours } = setup.settings, s = json(dir + "/settings.json");
  for (const k in ours) assert.deepEqual(s[k], ours[k], k);
  assert.deepEqual(s.permissions, { deny: ["Read(.env)", ...permissions.deny, ...(process.platform === "win32" ? setup.windows.deny : [])], ask: permissions.ask }); assert.match(s.statusLine.command, process.platform === "win32" ? /^node .*e-cadre\.mjs/ : /statusline\.sh/)'

step "Doctor"
install --doctor | tee "$HOME/doctor.json"
verify 'const d = input(); assert.equal(d.state, "installed"); assert(d.tools.claude && d.statusline && d.quota_hook); assert.equal(d.statusline_lang, "en");
  for (const k of ["missing_plugins", "files_differ", "settings_differ"]) assert.deepEqual(d[k], [], k)' < "$HOME/doctor.json"

step "Plugins that Claude Code lists"
claude plugin list --json > "$HOME/plugins.json"
# One that does not load is enabled too, with its errors.
verify 'const list = input(), on = list.filter(p => p.enabled).map(p => p.id); assert.deepEqual(setup.plugins.filter(p => !on.includes(p)), []);
  assert.deepEqual(list.filter(p => p.errors?.length).map(p => [p.id, p.errors]), [])' < "$HOME/plugins.json"

step "The program of plannotator that this setup reviewed is the one of its release"
verify 'for (const [release, all] of Object.entries(setup.plannotatorCli)) for (const [system, hash] of Object.entries(all)) console.log(`${release}/plannotator-${system}.sha256 ${hash}`)' | tr -d '\r' |
  while read -r file hash; do [ "$(curl -fsSL "https://github.com/backnotprop/plannotator/releases/download/$file" | cut -d' ' -f1)" = "$hash" ] || { echo "$file: not $hash"; exit 1; }; done

step "The skills of plannotator at the commit of this setup are all taken"
node --input-type=module -e 'const { skillFiles, skillNames } = await import("./setup/plannotator.mjs"), { files, left } = skillFiles(process.argv[1]);
  if (left.length || !skillNames.every(name => files.has(`skills/${name}/SKILL.md`))) { console.log("left out:", left); process.exit(1); }' "$dir"

step "Second install, which changes nothing"
files > "$HOME/before"
install
files > "$HOME/after"; diff "$HOME/before" "$HOME/after"

step "Uninstall, which gives back what the person had"
install --uninstall
claude plugin list --json > "$HOME/plugins.json"
verify 'const left = input().map(p => p.id); assert.deepEqual(setup.plugins.filter(p => left.includes(p)), []);
  assert.deepEqual(shipped.filter(f => fs.existsSync(dir + "/" + f)), []);
  assert.deepEqual(json(dir + "/settings.json"), { permissions: { deny: ["Read(.env)"] } });
  assert.equal(fs.readFileSync(dir + "/CLAUDE.md", "utf8"), "mine\n")' < "$HOME/plugins.json"

printf '\nall checks passed\n'
