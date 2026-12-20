# Install this setup (procedure for an agent)

You install this Claude Code setup on the person's machine. It runs with no interactive question; when the person
is needed, `install.sh` stops with exit code 2 and a last line `ACTION: …`: tell them exactly that action, wait
until they did it, then run the same command again.

On Windows, run every command below in Git Bash (installed with Git for Windows, which Claude Code requires).

## 1. The repository

If it is not cloned yet: `git clone <url> ~/claude-setup`. Work from the root of the clone and keep it: updates go
through it (`git pull`, then install again).

## 2. Starting state

`./install.sh --doctor` prints JSON: OS, Claude dir, tools found (`git`, `claude`, `rtk`, `plannotator`, `jq`),
whether the herdr desktop app and a `~/herdr-setup` clone are present, and which plugins are missing.

## 3. Choose the status line language

Ask the person which language the status line labels should use: English (`en`) or French (`fr`). If they do not
answer, keep the current one (`statusline_lang` from `--doctor`), or English on a new machine.

## 4. Install

`./install.sh --lang <en|fr>`

- Exit 0: go on. Lines starting with `warn:` or `note:` are things to report, not failures.
- Exit 2: relay the `ACTION:` line, then run it again.
- Exit 1: read the error; fix it if it is yours to fix (network, folder rights), otherwise report it as is.

What it does: backs up `settings.json` (`settings.json.bak-claude-setup-<date>`), copies `home/` into the Claude
dir (`$CLAUDE_CONFIG_DIR` or `~/.claude`), merges `setup/settings.json` into `settings.json` with this machine's
paths, adds the marketplaces and installs the plugins from their own sources, sets plugin options, installs the
plannotator CLI if missing (macOS, Linux), and wires herdr's revive mod if the herdr app is installed.

`./install.sh --skip-plugins` (with `--lang`) does everything but the marketplaces and plugins.

## 5. Verify

`./install.sh --doctor`: `statusline` true, `statusline_lang` the chosen language, `design_gate_hook` true, `rtk_hook` true when `rtk` is installed,
`missing_plugins` empty.

## 6. Left to the person

- Restart running Claude Code sessions.
- `rtk` missing: install it (https://github.com/rtk-ai/rtk), then run `./install.sh` again to add its hook.
- Windows, plannotator CLI missing: run its Windows installer (https://plannotator.ai).
- CodeRabbit plugin: sign in with its `/coderabbit:setup` command when first used.
