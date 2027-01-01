# Install this setup (procedure for an agent)

You install Volchan code, a Claude Code setup, on the person's machine. Without a terminal, `install.sh` asks nothing: you ask the
person, in their language, then run the command that does what they chose. When only they can act, it stops with exit code 2
and a last line `ACTION: …`: tell them exactly that action, wait until they did it, then run the same command again.

If your shell could be a terminal, add `</dev/null` to every `./install.sh` command of a clone (step 1 says what to do without one):
every mode but `--doctor` and `--help`, `--dry-run` too, would wait for an answer there. `Cancelled. Nothing was written.` (or
`Annulé. Rien n'a été écrit.`), exit 130, means that this happened and the input ended.

On Windows, in Git Bash, run the commands below as they are. In PowerShell, put the command of step 1 in place of
`./install.sh`, or `powershell -ExecutionPolicy Bypass -File install.ps1` in a clone: same options, output and exit codes. There,
`$null |` before the command stands for `</dev/null`, `$env:CLAUDE_CONFIG_DIR='<claude_dir>';` for `CLAUDE_CONFIG_DIR=<claude_dir>`
and `$env:CLAUDE_CONFIG_DIR=$null;` for `env -u CLAUDE_CONFIG_DIR`. Both last as long as the shell. Write `$HOME` for `~`. Never
`bash install.sh` in PowerShell: that `bash` can be the one of WSL. In WSL, Node.js and Claude Code must be installed inside WSL:
the Windows ones are not used.

## 1. The command

Without a clone, which is the default: in every command below, put this in place of `./install.sh`, with the same options. It runs the
installer of the last release, or of the one you name with `--version 1.2.0`, and leaves no copy of it.

- macOS, Linux, WSL, Git Bash: `curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | sh -s -- <options>`. It
  asks nothing when its output is not a terminal: if yours could be one, send the output to a file (`| cat` would hide the exit
  code). Never add `</dev/null` to it: `sh` would read that and not the script. What a command has before `./install.sh`, such as
  `CLAUDE_CONFIG_DIR=…` or `env -u CLAUDE_CONFIG_DIR`, goes before `sh`, not before `curl`: `curl … | env -u CLAUDE_CONFIG_DIR sh -s -- <options>`.
- PowerShell: `& ([scriptblock]::Create((irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1))) <options>`, then
  read `$LASTEXITCODE`.

When the script itself cannot be downloaded, nothing ran, but the exit code does not say so: usually 0 after `curl … | sh`, the one of an
earlier command in PowerShell. An error of `curl` or `irm` in the output means that: solve it (network, proxy), then run the command again.

The files named below, such as `setup/settings.json` and `home/<file>`, are then on GitHub, under the tag `v` followed by the version.

When the person has a clone, or wants one to follow `main`: `git clone https://github.com/volchan/volchan-code.git ~/volchan-code`, work from
its root, and `git pull` before each update. Both ways lead to the same install: nothing is there twice when they change.

## 2. Look

`./install.sh --doctor` only reads, and prints JSON. When something blocks it, it prints an `ACTION:` line instead, exit 2.

- `state`: `new` (no config yet), `own_config` (the person has one, without this setup) or `installed`.
- `files_differ`, `settings_differ`: what the person has and this setup too, with something else in it. A name that ends with
  `/` is a folder whose files go together. Names only: never show the values of `settings.json`, it may hold tokens.
- `yours`: how many files, settings and plugins only they have. An install leaves them alone.
- `other_accounts`: their other Claude dirs (`claude_dir`), and whether this setup is in them (`installed`).
- `version`: the one of this copy, and `installed_version` the one of the last install, or `null`. `unreleased`, or `+unreleased` at the end: changes
  that no version has yet.
- `claude_lang`: the `language` of their `settings.json`, the one Claude answers in, or `null`.
- The tools found, the status line and its language, the hooks, `herdr_app`, `herdr_setup_clone` and `missing_plugins`.

## 3. Ask, in one round

First, when `state` is not `installed` and one of the `other_accounts` is: they may have left this config alone on purpose. Ask
which they want.

- Update the account that has the setup: `./install.sh --account <name>` for `~/.claude-<name>`,
  `env -u CLAUDE_CONFIG_DIR ./install.sh` for `~/.claude`, `CLAUDE_CONFIG_DIR=<claude_dir> ./install.sh` for another folder, a
  link or a name with upper-case letters. Write every later `./install.sh` command that way too. Nothing else to ask: go on with step 4.
- Install in this config too: add `--here` to the install commands of step 4, `--dry-run` included, and go on below. A second
  account takes `--account <name>` instead: the two together give exit 1, and so does `--here` with `--restore`,
  `--uninstall` or `--doctor`.

Without `--account`, `--here`, `--take` or `--replace`, `./install.sh` then writes nothing: exit 2, and the `ACTION:` line gives
both commands. Only for an account in `~/.claude` or `~/.claude-<name>`: for another folder or a link it would install here, so ask
first.

Then, by `state`:

- `installed`: ask nothing, it is an update. Go on with `./install.sh`.
- `new`: say what it adds (global instructions, skills, colour themes, a status line, a hook that warns about high quotas, one that keeps
  commands from waiting for an answer, one that tells them that Claude waits for them or has finished, one that asks them before
  Claude commits a key, one that says when a newer version is published (it asks GitHub at most once a day),
  `missing_plugins`, and the settings, as below), then ask whether to install it and the two languages, as below.
- `own_config`: say what is only theirs, name what differs, the plugins and the settings it adds, as below. Ask for the two
  languages, and which of these they want:

| Choice | Options |
|--------|---------|
| Merge (recommended): add what is missing, keep everything of theirs | none |
| Choose: keep theirs or take the setup's, for each name that differs | `--take <names>`, those to take: `--take rules/volchan-code.md,theme` |
| Replace: take the setup's version of all that differs, after a backup | `--replace` |
| Separate: leave this config alone, install in a second account | `--account <name>`, made of `a-z`, `0-9`, `-` and `_` |
| Cancel | run nothing |

**The two languages**: suggest the one they write to you in.

- Of the status line: `--lang en` or `--lang fr`. Without it: English.
- Of Claude's answers, and of its agents: `--claude-lang en`, `fr`, or the English name of any other, such as `italian`. It sets `language`
  in `settings.json`; the files Claude writes stay in English. When `claude_lang` has a value, say it and suggest to keep it: then leave the
  option out. Without the option, nothing is set and Claude follows the language of each message.

**The plugins it adds**: `missing_plugins` names them, and `marketplaces` in `setup/settings.json` says whose they are. They are code from
other people that runs on the person's machine, each source at a commit this setup reviewed except `claude-plugins-official`, which
follows Anthropic. Say how many and from whom, and give the names if they ask. Their yes covers them. Without it: `--skip-plugins`.

**The settings it adds**: before you ask, run `./install.sh --dry-run`, with `--here` or `--account <name>` when it applies. It writes
nothing, and its line `note: settings of this setup added where you had none: …` gives each one with its value. Name them to the
person, the default model first when it is there (`model=opus`). Do the same with the line `note: permission rules added: …`: what
Claude will ask about, also when an allow rule covers it, and the files it is refused the usual ways of reading. When the first line
names `hooks.quota-check`, on an update too, say what that hook does: from 85% of a quota, Claude gives the value and waits for their
go-ahead, and they are asked before an agent starts on a model whose own quota is that high. To remove it, they delete its two
entries under `hooks` in `settings.json`. For `hooks.close-stdin`: a command that Claude runs and that asks a question gets no answer
instead of waiting for ever. It has one entry there. For `hooks.new-version`: at most once a day, a request to GitHub looks for a newer
version of this setup, and they are told when Claude Code starts. `VOLCHAN_CODE_NO_VERSION_CHECK=1` under `env` turns it off. For `hooks.notify`: a notification
or the bell of the terminal when Claude waits for them or has finished, where Claude Code sends none. `"preferredNotifChannel":
"notifications_disabled"` turns off this and those of Claude Code. For `hooks.secret-guard.bash`, and `.powershell` on Windows: before Claude commits
a line that holds a known kind of key, they are asked, and only they can allow it. It does not see every secret.

**The question when a terminal opens**: a terminal can also ask, once a day at most, whether to update to a newer version. That needs one line
in the startup file of their shell, which you never add without their yes. When an install ends with `note: to be asked about a new version when a
terminal opens, add this line to <file>:`, ask them, name that file, say that a terminal can then send the daily request to GitHub, and on a yes
add the next line of the note at its end, as it is, once for each file named. On a no, do nothing. An install without that note needs nothing:
they answered already, or their shell has no such file.

Merge is the choice to suggest, not an answer: until they say yes to one, install nothing. To show how a file differs:
`git diff --no-index <claude_dir>/<file> home/<file>`.

A second account uses the folder `~/.claude-<name>` and the command `claude-<name>`, and downloads the plugins again. The other
accounts are not changed. Add `--account <name>` to every command, starting with `--doctor`: if its `state` is `own_config`, ask
again for that folder, without Separate. At the end, relay the command, the sign-in, how to update it, and the
alias when there is one.

## 4. Install

Run the command with `--dry-run` first, for example `./install.sh --lang en --claude-lang en --take theme --dry-run`: it writes nothing and lists
what would be added, updated, replaced, removed and kept. Tell the person what is added, settings included, what is replaced and
what is kept, then run it without `--dry-run`.

`--take` also brings back what they deleted. It takes groups such as `hooks`, and `all` for every setting. An unknown
name writes nothing, exit 1, and the error lists the names. `--replace` never touches their `CLAUDE.md`. On an update, add one of
them only if the person asks. `--skip-plugins` does everything but the marketplaces and plugins.

Then, by exit code:

- Exit 0: go on. Lines starting with `warn:`, `note:`, `kept:`, `move:` or `remove:` are things to report, not failures.
- Exit 2: relay the `ACTION:` line, then run it again. When it says that the setup is in another account, ask which one they
  mean (step 3). Never use sudo: the installer refuses it. When Node.js is missing or older than 18, the line gives
  the command for this system when there is one, and `install.ps1` also gives those for git and Claude Code: the installer never runs them. When it says to update Claude Code, everything but
  the third-party plugins is installed: they need 2.1.324 or newer.
- Exit 1: read the error; fix it if it is yours to fix (network, folder rights), otherwise report it as is.
  A line `error: the install stopped before the end, …` says whether the person's files were changed.
  A line starting with `not installed:` means that only marketplaces or plugins failed: everything else is installed. The
  lines under it give each name and its reason. The installer already tried them twice, except when the network looked
  down. A plugin that could not be updated keeps the version it had. Solve the reason (network, proxy, access to GitHub), then run it again.

It checks every destination first, and writes nothing if one is unusable (exit 2). Relay the `backup:` line, which says where
the files it replaced are, and the `note:` lines that list the settings and permission rules it added or updated. To remove a
rule, the person deletes it from `permissions` in `settings.json`: it does not come back. It never writes in their `CLAUDE.md`: the
global instructions are in `rules/volchan-code.md`, which Claude Code loads next to it. If a `note:` says that `CLAUDE.md` holds
the same paragraphs, show them, and remove them only if they agree. Same when a `note:` says that Claude loads two files of `rules/`.

To undo or remove it, only when the person asks. Without a terminal, both commands ask nothing. They go neither together nor with `--take`,
`--replace`, `--lang` or `--claude-lang` (exit 1). Run them with `--dry-run` first and show the person the result: it is what the run does.

- `./install.sh --restore`: files and settings as before the last change. `--restore original`: before the first install.
  `--restore <id>`: a folder of `volchan-code/backups/`; an unknown one gives exit 1 and the list. It saves the current state
  first, then replaces also what the person edited since (`replaced:` lines). Plugins are not touched.
- `./install.sh --uninstall`: removes what this setup added and puts back what it replaced. `kept:` lines say what stays,
  also what an earlier version may have added without a record: remove that only if the person agrees. In the startup file of their
  shell, it removes only the lines of this setup: the one for the `PATH`, and the one that asks about new versions, which goes with the last
  account. `--restore original` does the same.
  Nothing to remove is exit 0. Exit 1 with `not removed` lists the plugins and marketplaces that are left: the rest is done.
  Solve the reason, or install `claude` when it was not found, then run it again. `--skip-plugins` leaves them on purpose, with the `PATH` line that the
  plannotator plugin needs.

Exit 2 is the same as above. After `error: … stopped before the end`, the same command finishes the job.

## 5. Verify

`./install.sh --doctor`: `statusline` true (false when the person kept their own), `statusline_lang` and
`claude_lang` the chosen languages, `quota_hook` true when `statusline` is, `stdin_hook` true except on Windows,
`design_gate_hook` true when `herdr_app` is, `missing_plugins` empty. What the person deleted, turned off or uninstalled is not
an error.

## 6. Left to the person

- Restart running Claude Code sessions.
- plannotator CLI missing: a `note:` gives the command. The plugin does not work without it. Ask the person first: it downloads and
  runs plannotator's own installer, 70 to 110 MB, and this CLI sends usage counts to its author, which `NO_ANON_PING=1` in their
  environment stops. After their yes, run it, then `./install.sh` again: it adds six skills of plannotator, of which Claude can start five by
  itself.
- plannotator CLI there, but `~/.local/bin` not on `PATH`: a `note:` gives the line to add to the startup file of their shell. Without a terminal
  the installer never adds it: ask the person first. A first install on a terminal asks them itself. A line without ` # volchan-code` at its end is theirs, and an uninstall leaves it.
- `typescript-lsp`, `pyright-lsp`, `ruby-lsp` and `rust-analyzer-lsp` need their language server on `PATH`, for the languages they use.
