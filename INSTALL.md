# Install this setup (procedure for an agent)

You install this Claude Code setup on the person's machine. It runs with no interactive question; when the person
is needed, `install.sh` stops with exit code 2 and a last line `ACTION: …`: tell them exactly that action, wait
until they did it, then run the same command again.

On Windows, run every command below in Git Bash, not in PowerShell. It comes with Git for Windows (https://git-scm.com),
which Claude Code itself does not require but this setup does. In WSL, Node.js and Claude Code must be installed inside
WSL: the Windows ones are not used.

## 1. The repository

If it is not cloned yet: `git clone https://github.com/volchan/claude-setup.git ~/claude-setup`. Work from the root of
the clone and keep it: updates go through it (`git pull`, then install again).

## 2. Starting state

`./install.sh --doctor` prints JSON: OS, Claude dir, tools found (`git`, `claude`, `rtk`, `plannotator`, `jq`),
whether the herdr desktop app and a `~/herdr-setup` clone are present, and which plugins are missing. Without Node.js 18 or
newer it prints the `ACTION:` line instead, exit 2.

## 3. Choose the status line language

Ask the person which language the status line labels should use: English (`en`) or French (`fr`). If they do not
answer, keep the current one (`statusline_lang` from `--doctor`), or English on a new machine.

## 4. Install

First `./install.sh --lang <en|fr> --dry-run`: it writes nothing and lists what would be added, updated, replaced, removed
and kept. Tell the person which of their files and settings are kept (`kept:`).

To install in a second account, only when the person asks, add `--account <name>` to every `./install.sh` command, `--doctor`
included. It uses the folder `~/.claude-<name>` and adds the command `claude-<name>`. The name is made of `a-z`, `0-9`, `-` and
`_`. The other accounts are not changed. Relay the end of the output: the command, the sign-in, and the alias when there is one.

Then `./install.sh --lang <en|fr>`. Two options replace what is theirs, after a backup. Add one only if the person asks:

- `--take <names>`: this setup's value for these settings, also those they deleted. `model,theme`, `env.PLANNOTATOR_PORT`,
  `statusLine`, a group such as `env` or `hooks` (with rtk or herdr), or `all`. The `kept:` line gives the exact command.
  An unknown name writes nothing, exit 1, and the error lists the names.
- `--replace`: `--take all`, and the same for the files they also have, changed or deleted. Not their `CLAUDE.md`.

Then, by exit code:

- Exit 0: go on. Lines starting with `warn:`, `note:`, `kept:` or `remove:` are things to report, not failures.
- Exit 2: relay the `ACTION:` line, then run it again. Never use sudo: the installer refuses it. When Node.js
  is missing or older than 18, the line gives the command for this system when there is one: the installer never runs it.
- Exit 1: read the error; fix it if it is yours to fix (network, folder rights), otherwise report it as is.
  A line `error: the install stopped before the end, …` says whether the person's files were changed.
  A line starting with `not installed:` means that only marketplaces or plugins failed: everything else is installed. The
  lines under it give each name and its reason. The installer already tried them twice, except when the network looked
  down. Solve the reason (network, proxy, access to GitHub), then run it again.

What it does: checks `settings.json` and every destination, and stops before writing anything if one is unusable
(exit 2); copies `home/` into the Claude dir (`$CLAUDE_CONFIG_DIR` or `~/.claude`), keeping the files that are the person's or
that they changed, and never writing their `CLAUDE.md`; merges `setup/settings.json` into
`settings.json` with this machine's paths, keeping what the person set, changed or deleted (a `note:` lists the settings it
adds or updates: relay it); installs the plugins, except those the person turned off or uninstalled, from their own sources,
with the marketplaces they need; wires herdr's revive mod if the herdr
app is installed. Files it replaces or removes are saved first in `claude-setup/backups/` in the Claude dir: relay the
`backup:` line to the person.

The global instructions go in `rules/claude-setup.md`, which Claude Code loads next to `CLAUDE.md`. If a `note:` says that
the person's `CLAUDE.md` holds the same paragraphs, show them, and remove them from `CLAUDE.md` only if they agree.

`./install.sh --skip-plugins` (with `--lang`) does everything but the marketplaces and plugins.

To undo or remove it, only when the person asks. Both commands ask nothing and go neither together nor with `--take`,
`--replace` or `--lang` (exit 1). Run them with `--dry-run` first and show the person the result: it is what the run does.

- `./install.sh --restore`: files and settings as before the last change. `--restore original`: before the first install.
  `--restore <id>`: a folder of `claude-setup/backups/`; an unknown one gives exit 1 and the list. It saves the current state
  first, then replaces also what the person edited since (`replaced:` lines). Plugins are not touched.
- `./install.sh --uninstall`: removes what this setup added and puts back what it replaced. `kept:` lines say what stays,
  also what an earlier version may have added without a record: remove that only if the person agrees.
  Nothing to remove is exit 0. Exit 1 with `not removed` lists the plugins and marketplaces that are left: the rest is done.
  Solve the reason, or install `claude` when it was not found, then run it again. `--skip-plugins` leaves them on purpose.

Exit 2 is the same as above. After `error: … stopped before the end`, the same command finishes the job.

## 5. Verify

`./install.sh --doctor`: `statusline` true (false when the person kept their own), `statusline_lang` the chosen
language, `design_gate_hook` true when `herdr_app` is, `rtk_hook` true when `rtk` is installed, `missing_plugins` empty. What
the person deleted, turned off or uninstalled is not an error.

## 6. Left to the person

- Restart running Claude Code sessions.
- `rtk` missing: install it (https://github.com/rtk-ai/rtk), then run `./install.sh` again to add its hook and its guide.
- plannotator CLI missing: a `note:` gives the command. It downloads and runs plannotator's own installer: relay it, do
  not run it yourself unless the person asks.
- CodeRabbit plugin: sign in with its `/coderabbit:setup` command when first used.
