<!-- GitHub shows the picture of its own theme: its style hides the other `#gh-…-mode-only` link. <picture> follows the system instead,
until a script of GitHub runs, and it may not. -->
<p align="center">
<a href="docs/installer-intro.svg#gh-dark-mode-only"><img src="docs/installer-intro.svg" alt="Animated pixel art of the installer: in a room at night, a screen lists what this setup brings (a status line, 3 skills, hooks, rules and 31 plugins), then lights up the name Volchan code, a Claude Code setup, while code is written on a laptop"></a>
<a href="docs/installer-intro-light.svg#gh-light-mode-only"><img src="docs/installer-intro-light.svg" alt="Animated pixel art of the installer: in a room at night, a screen lists what this setup brings (a status line, 3 skills, hooks, rules and 31 plugins), then lights up the name Volchan code, a Claude Code setup, while code is written on a laptop"></a>
</p>

# Volchan code

A Claude Code setup for macOS, Linux and Windows: global instructions, skills, hooks, a framed
status line, colour themes, settings and the list of plugins. One of the hooks
[asks you before Claude commits a key](#commits-that-hold-a-key). Plugins are not shipped here: the installer adds their
marketplaces and installs them from their own sources. The repo holds no personal data: every machine-specific path is
resolved at install time.

**[The web page](https://volchan.github.io/volchan-code/)** shows it in short, with a session in each of its themes.

*Above, the picture of the installer in a terminal. It builds up in a few seconds on a first install, and any key skips that. Here it
builds up once, then only the laptop moves.*

<img src="docs/claude-code.svg" alt="A Claude Code session with this setup, sample data">

*A Claude Code session with this setup (sample data). The framed status line under the prompt always has 5 rows. From top to bottom: the account, model, agent of the session, permission mode, effort, thinking and fast mode, then the folder and branch; the context and the quotas of 5 hours, of the week and of a model that has its own, colored by value, with tokens and reset times; the agents that run, the tasks done and the time the prompt cache expires; the caveman and ponytail badges, and an alert when a quota will be full before its reset, is full, or paid usage credits are in use.*

## Install

On macOS, Linux, WSL and Git Bash:

```sh
curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | sh
```

In PowerShell on Windows:

```powershell
irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1 | iex
```

This downloads the last release, checks it, runs its installer and leaves no copy of it on your machine. Run it again to update. The options
go at the end, for example to uninstall:

```sh
curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | sh -s -- --uninstall
```

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1))) --uninstall
```

The installer needs git, Claude Code and Node.js 18 or newer. If one is missing, it stops, writes nothing and says what to install. In a
terminal, `install.ps1` can go on without git: most plugins then wait for the next run. With a Claude Code older than 2.1.324, it installs
all but the third-party [plugins](#plugins), and says how to get them. On Windows, the hooks need 2.1.139: an older one shows an error for
each and goes on.

On Windows, the status line and the hooks need Node.js, not Git Bash. Only the hooks of the caveman plugin do: without it, the plugin is
installed, and a `note:` says so.

To download, the command also needs bash, tar, gzip and `sha256sum` or `shasum`; on Windows, Windows 10 1803 or later. It says what is
missing. Without curl, start it with `wget -qO-` in place of `curl -fsSL`.

To have an agent do it, give it this repo and say "install this setup": it follows `INSTALL.md`.

`--version 1.3.0` takes that version instead of the last one. `--help` lists the options. `--doctor` changes nothing: it prints, as JSON, what
the installer finds on your machine and what is installed. **In the rest of this page, `./install.sh` stands for this command.**

### Check a release before you run it

The checksum protects you from a damaged download, not from someone who can write to this repo: they can change the script, or publish another
archive with its checksum. The attestation of GitHub proves that `release.yml`, as it was at that tag, made this archive from that tag. It does
not prove that the code is harmless, or that the release was not withdrawn since. To check it, and read the code before it runs, put the
[version you want](https://github.com/volchan/volchan-code/releases) in place of `1.3.0`. This needs
[GitHub CLI](https://cli.github.com) (`gh`), signed in:

```sh
mkdir volchan-code-check && cd volchan-code-check
gh release download v1.3.0 --repo volchan/volchan-code --pattern '*.tar.gz'
gh attestation verify volchan-code-1.3.0.tar.gz --repo volchan/volchan-code \
  --signer-workflow volchan/volchan-code/.github/workflows/release.yml --source-ref refs/tags/v1.3.0 --deny-self-hosted-runners &&
  tar -xzf volchan-code-1.3.0.tar.gz
```

It unpacks the files only when the check passes. Read them, then:

```sh
bash volchan-code-1.3.0/install.sh
```

### From a clone

A clone follows `main`, which can be ahead of the last release:

```sh
git clone https://github.com/volchan/volchan-code.git ~/volchan-code
~/volchan-code/install.sh
```

On Windows, in PowerShell 5.1 or 7:

```powershell
git clone https://github.com/volchan/volchan-code.git "$HOME\volchan-code"
cd "$HOME\volchan-code"
powershell -ExecutionPolicy Bypass -File install.ps1
```

In PowerShell, `./install.sh` is then `.\install.ps1` with the same options, or that last line if Windows refuses to run scripts.
PowerShell 5.1 has no `&&`: use `git pull; .\install.ps1`. In Git Bash, the commands for macOS and Linux work as they are.

You can go from the clone to the one command, and back: it is the same install, with the same backups. Nothing in it needs the clone:
you can then delete that folder, unless it is `claude-setup/` or `volchan-code/` in your Claude dir: it can also hold your backups.

### The first install

In a terminal, the first install asks three languages, English or French: its own, the one of the status line, and the one Claude
answers in, where you can type any other. Then it shows what goes into your config. Enter accepts each step, and nothing is
written before the last one. The plugins take 2 to 5 minutes: you see how many are in, and each `claude`
command with what it prints. If you already have a config, choose:

- **Merge**, also when you just press Enter: it adds what is missing and keeps everything of yours.
- **Choose**: keep yours or take this setup's, one difference at a time, with both in view.
- **Replace**: takes this setup's version of what differs, after a backup.
- **Separate**: leaves this config alone and installs in [a second account](#a-second-account).

On that screen and on the one before a new install, `d` lists every file, setting and plugin that it adds, and the commit of each source.

`←` goes back. Ctrl-C cancels: nothing is written, exit code 130. During the plugins, it stops there and says how to finish or
remove. A first install with `--lang`, `--claude-lang` and one of `--take` or `--replace` asks nothing.
Without a terminal (`./install.sh --lang en </dev/null` in a clone), it asks nothing and merges, unless
[only another account has this setup](#a-second-account).

With a screen reader, use `./install.sh --plain`: no picture and no moving text, one question per line. The installer does the same
by itself in a window under 80 columns or 24 rows. `NO_COLOR` removes the picture and the colours. Both also go for the
[other modes](#what-a-run-changes).

At the end of a first install, a short summary says what was added, how to undo it and what to do next.

<img src="docs/installer-progress.svg" alt="The installer at work, sample data: all 6 sources are downloaded and 16 of 31 plugins are installed. A list marks what is done, running and waiting, and a log shows each claude command with what it prints">

*The plugins step of a first install (sample data).*

## Contents

| Path | What |
|------|------|
| `home/rules/` | Global instructions (English in files, Conventional Commits, DRY/SRP). Claude Code loads them next to your own `CLAUDE.md` |
| `home/skills/` | `create-team` (a team of agents for a project, new or under way, for its lead or for one developer of a team), `github-steering` (GitHub board, branch protection, security settings and traffic history of a repository you lead; only you start it, with `/github-steering`), `tech-debt-audit`, `herdr-showcase` (only on macOS with herdr), `create-orchestrator` (the old name of `create-team`, only for those who had it) |
| `home/hooks/herdr-design-gate.mjs` | Blocks agents asked for herdr UI work without reading herdr's `DESIGN.md` (only with herdr) |
| `home/hooks/quota-check.mjs` | Warns when a quota or the context runs high: see [Quota warnings](#quota-warnings) (only with this status line) |
| `home/hooks/close-stdin.mjs` | Commands that Claude runs no longer wait for ever for an answer: see [Commands that ask a question](#commands-that-ask-a-question) (not on Windows) |
| `home/hooks/volchan-notify.mjs` | Tells you that Claude waits for you or has finished: see [Notifications](#notifications) |
| `home/hooks/volchan-secret-guard.mjs` | Asks you before Claude commits a key: see [Commits that hold a key](#commits-that-hold-a-key) |
| `home/hooks/volchan-new-version*.mjs` | Says when a newer version of this setup is published: see [New versions](#new-versions) |
| `home/hooks/volchan-terminal.mjs` | Asks about it when a terminal opens, if you accepted the line for it |
| `home/statusline/` | Framed status line; also writes `statusline-input.json` (with timestamps) so agents and the quota hook can read the quotas; `statusline-sessions/<id>.json` keeps one snapshot per session (context is per session); `refresh-usage.mjs` refreshes the quotas and reports the session context: it asks Claude Code, without calling a model, and sends one tiny Haiku request only if that fails. The status line and the quota hook run it in the background, at most every 5 minutes and never with Haiku, for old measures, the weekly quota of one model (for example Fable) and the paid usage credits, which Claude Code does not send it. `hud/` holds the transcript parser of claude-hud (MIT), see [THIRD_PARTY.md](THIRD_PARTY.md) |
| `home/themes/` | Fourteen colour themes for `/theme`: see [Themes](#themes) |
| `setup/settings.json` | Settings, permission rules, marketplaces and plugins, and the permission rules of older versions to remove |
| `get.sh`, `get.ps1` | Download the last release, check it and run its installer |
| `install.sh`, `install.ps1`, `setup/install.mjs` | Finds Node.js and `claude`, then installs |
| `setup/menu.mjs`, `setup/report.mjs` | The questions and the summaries, and what a person reads during and after a run |
| `setup/texts.mjs` | Those texts, in English and French |
| `setup/download.mjs`, `setup/version.mjs`, `setup/windows.mjs` | What changes when `get.sh` or `get.ps1` started the installer, the version of this copy, and what Windows needs in its own way |
| `setup/stage.mjs`, `setup/intro.mjs`, `setup/live.mjs` | The window of the installer (keys, colours), its picture, and the commands that run, with what they print |
| `setup/files.mjs`, `setup/known-files.json` | Decides which files are added, updated, kept or removed; the list recognises installs older than `manifest.json`, and the rules under their old name |
| `setup/startup.mjs`, `setup/terminal.*` | The lines for the startup file of your shell, and what the one about [new versions](#new-versions) runs |
| `setup/plannotator.mjs` | Where the CLI of [plannotator](#plugins) and its skills come from, and the check of that program |
| `setup/merge.mjs` | Merges the settings into `settings.json` with this machine's paths |

## Settings

This setup brings its maintainer's settings: Opus as the model, medium effort (Opus 5.5 and newer models keep Claude Code's
default, which is medium too), full screen, automatic theme, compaction at 400k tokens and a question before switching models on a
flagged message (a `-p` run stops there). What you already set is kept, and the installer lists what it adds, updates and keeps.

- **To refuse one**, change it or delete it in `settings.json`: updates leave it that way. The same goes for the hooks and
  the status line this setup adds. A setting the installer added and you leave alone is updated when its value changes here.
- **To take some**, name them: `./install.sh --take model,theme` replaces your value, or brings back what you deleted.
  `hooks.new-version` and `statusLine` are names too, a group such as `hooks` takes all that
  this setup sets in it, and `all` takes every setting. Add `--dry-run` to look first.

If you delete the whole `settings.json`, the next install starts again with everything.

## Themes

Type `/theme` in Claude Code: fourteen more are at the end of the list, marked `custom`.

- **Of this setup:** Synthwave, Synthwave Light and Ink.
- **Adapted from editor themes:** Atom Dark, Catppuccin Latte and Mocha, Dracula, Gruvbox, Nord, One Dark and Light, Solarized Dark and
  Light, Tokyo Night.

The status line takes the colours of the one you choose. Nothing changes until then: the theme of this setup is `auto`, or the one you already had.

<img src="docs/themes.svg" alt="The fourteen themes, each with a message, a change in a file and the status line, sample data, two a row: Synthwave and Synthwave Light, Gruvbox and Nord, Ink and Dracula, Catppuccin Mocha and Latte, One Dark and One Light, Atom Dark and Tokyo Night, Solarized Dark and Light. Synthwave Light, Ink, Catppuccin Latte, One Light and Solarized Light are for a light background">

*Each on the background it is made for. A theme does not change the background of your terminal: take a dark one on a dark background, a
light one on a light background.*

The texts have a contrast of 4.5 or more on the usual backgrounds of their kind, with 256 colours too. For that, the colours of the editor
themes are adapted, the light ones the most. Their authors and licences are in [THIRD_PARTY.md](THIRD_PARTY.md).

The files are `themes/volchan-*.json` in the Claude dir. Your own themes stay, also one with such a name. To change one of ours, copy it under
another name: the status line then takes only its `base`. A file you edit in place stays as it is, without our updates. An uninstall removes
ours. If one is chosen then, your theme from before comes back, or `dark` without one, and a `note:` says so.

## Plugins

A plugin is code from someone else that runs on your machine. The first install says how many it adds and from how many
sources, before it installs any: `setup/settings.json` names them all. Each third-party source is at a commit that this setup reviewed, in
`setup/settings.json`: what its author publishes later reaches you only when an update of this setup moves that commit. A security fix
waits for that too. `claude-plugins-official` cannot have a commit: it follows Anthropic.

- **Your choices win.** A plugin you turn off or uninstall is not installed again: `claude plugin install <name>` brings one back. A
  marketplace that you added yourself, or set to another source or commit, stays as it is, with a `kept:` line, and this setup
  adds no plugin from it.
- **caveman and ponytail** add their writing and coding rules to each session. `stop caveman` or `stop ponytail`, sent alone, turns
  one off for the session, `normal mode` both. To have them off at each start, add this to `settings.json`; `/caveman full` or `/ponytail`
  then turns one on:
  `{ "env": { "CAVEMAN_DEFAULT_MODE": "off", "PONYTAIL_DEFAULT_MODE": "off" } }`
- **i-have-adhd** shapes answers for a reader with ADHD: next action first, numbered steps. It starts when you type `/i-have-adhd`,
  and `stop adhd mode` stops it.
- **ponytail** records each session on your machine, in `~/.config/ponytail/band/`: its title or the first 60 characters of your first
  prompt, the project, the cost and the tokens. Nothing is sent unless you set a webhook. Its `ledger` option turns this off.
  An uninstall leaves the folder, and small files of caveman and ponytail in your Claude dir (`.caveman-*`, `.ponytail-active`,
  `ponytail-modes/`). An install or update hides its band above the prompt once: `/ponytail band` shows it.
- **plannotator** shows you the plans and diffs of Claude to review them. It needs its own CLI. On a terminal, a first install offers
  it: Enter runs plannotator's official installer, at the release that goes with the plugin, and checks the program against the hash in [`setup/settings.json`](setup/settings.json). It is 70 to
  110 MB to download, 200 to 225 MB on disk. In any other case, a `note:` gives the command. If the CLI came later, `./install.sh` adds
  its skills. An uninstall leaves the CLI, `plannotator uninstall` removes it.
  - On macOS and Linux the CLI goes in `~/.local/bin`. When that folder is not on your `PATH`, the question names the startup file of your
    shell, zsh or bash, and your Yes also adds one line at its end, after a backup: `export PATH="$HOME/.local/bin:$PATH" # volchan-code`. It
    works in a new terminal. For another shell, or a file that cannot take it safely (such as one that is not yours, or that ends inside a
    block or a quote), the installer gives you the line instead. When the CLI is there already, as after an uninstall, a first install asks
    about that line alone, Enter for yes. An update never adds it, so delete it if you do not want it. An uninstall
    removes that line only, and keeps it, with a `kept:` line, when you changed it, when the file cannot be changed, when another
    account with this setup or another program in `~/.local/bin` needs it, or when `--skip-plugins` leaves the plannotator plugin.
  - Six skills of plannotator come with the CLI. Claude can start five by itself: review, annotate, last, setup-goal and
    visual-explainer. Only you start compound, which reads the sessions of all your projects.
  - The CLI sends anonymous usage counts to its author, each day, and asks plannotator.ai for news: `NO_ANON_PING=1` in your environment
    stops both. It asks GitHub for a new version: `PLANNOTATOR_UPDATE_CHECK=0`. It reads a web page that you annotate through
    `r.jina.ai`: `PLANNOTATOR_JINA=0`.
  - On Windows, its installer adds the folder of the CLI to your PATH.
- **The language plugins** run a server that you install yourself: `typescript-language-server`, `pyright-langserver`, `ruby-lsp`,
  `rust-analyzer`.
- **coderabbit** (code reviews) is not installed: it sends your code to CodeRabbit once you sign in and ask for a review. If you want
  it: `claude plugin install coderabbit@claude-plugins-official`.

## Quota warnings

A hook reads what the status line measured, before each message you send and each agent Claude launches:

- **A quota at 85%, then at 95%** (5-hour, weekly, or the weekly one of the model in use): Claude gives you the value and the
  reset time, and waits for your go-ahead.
- **The context at 80%**: Claude warns you before a long task that a compaction may happen.
- **An agent on a model whose own weekly quota is that high**, for example Fable: Claude Code asks you before it starts. In auto mode,
  Claude does.

Each is said once per level and session, and a quota again after its reset. Below, the hook says nothing and
uses no tokens. It is silent in `claude -p`, and when Node.js or a measure is missing. With a status line of your own there is no
measure: the hook is not added.

**To remove it**, delete the two entries with `quota-check.mjs` under `hooks` in `settings.json`: updates leave it that way.
`./install.sh --take hooks.quota-check` brings them back.

## Commands that ask a question

A command that Claude runs can ask something that nobody sees, for example `rm` when your shell makes it `rm -i`. An agent could then
wait for ever. A hook now gives these commands an empty input, so the question ends without an answer: `rm -i` keeps the file,
without an error, so Claude can believe that it is gone. Pipes, `< file` and heredocs still work.

It does nothing for a question in a window (Touch ID, a password), nor on Windows, where the hook is not installed. If you turned on
Claude Code's PowerShell tool on macOS or Linux, its commands no longer get the variables kept in `CLAUDE_ENV_FILE`: remove the hook.

**To remove it**, delete the entry with `close-stdin.mjs` under `hooks` in `settings.json`: updates leave it that way.
`./install.sh --take hooks.close-stdin` brings it back.

## Notifications

Claude Code tells you by itself that it waits for you or has finished, but only in some terminals. A hook does it in others:

| Terminal | What you get | From |
|----------|--------------|------|
| Ghostty, Kitty, iTerm2 (once you allow its alerts) | A desktop notification | Claude Code |
| WezTerm, Warp, foot | A desktop notification | this hook |
| The terminal of VS Code 1.110 or newer | A notification in the VS Code window | this hook |
| Terminal of macOS | The bell | Claude Code when the profile in use has no audible bell, this hook when all profiles have one |
| Windows Terminal, Windows console, Git Bash, GNOME Terminal, Konsole, Alacritty, xterm, JetBrains, older VS Code | The bell: a sound, a mark or nothing, as you set that terminal | this hook |
| tmux | The bell of the terminal around it, or Claude Code's own notification with `allow-passthrough` and one of its terminals (Claude Code 2.1.326 or newer) | either one |
| Over SSH, or a terminal that it does not know | Nothing from this hook, since Claude Code can be notifying there. VS Code, foot, Alacritty and tmux work | - |

- **It waits for you**: a permission, a question or a form is open and you have typed nothing for about 6 seconds.
- **It has finished**: a minute after its answer, if you have typed nothing since and no agent still works in the background. So not for
  each short answer that you read at once, nor for each agent.

This is the timing of Claude Code. The hook says only that, in the language of the status line, and nothing of the conversation. The
notifications of Claude Code itself can show the start of an answer: `/config` turns that off. It needs Claude Code 2.1.141.

**To turn all of them off**, set this in `settings.json`, or choose it under "Local notifications" in `/config`:

```json
{ "preferredNotifChannel": "notifications_disabled" }
```

With any value but `auto`, Claude Code follows your choice and the hook stays silent: `terminal_bell` rings in every terminal, also over
SSH. The hook does not see a value given with `claude --settings`, or by your organization other than in `managed-settings.json`: there, remove it.
When you have a `Notification` hook of your own, this one is not added, and a `note:` says so.

**To remove only the hook**, delete the entry with `volchan-notify.mjs` under `hooks` in `settings.json`: updates leave it that way.
`./install.sh --take hooks.notify` brings it back.

## Commits that hold a key

Before Claude runs `git commit`, a hook reads the lines that the commit adds. If one holds a known kind of key, Claude Code asks you. It
names the file, the line and the kind of key, never its value:

```text
This commit would hold what looks like a secret:
- src/config.js:12 (GitHub key)
Say yes only for a false alarm. If not, take the secret out of the commit first.
```

Only you can say yes, in every permission mode, also when a rule allows `git commit`. With `claude -p`, where nobody can answer, the commit is
refused. Once a line is committed, it is not asked about again.

It knows private keys, and the keys of GitHub, GitLab, AWS (the access key ID), Anthropic, OpenAI, Stripe (live mode), Slack, npm, PyPI and
Hugging Face, by their fixed start. It skips examples of documentation: `ghp_xxxxxxxx`, or an AWS key ID that ends in `EXAMPLE`.

**It is a net, not a guarantee.** It does not see:

- **Other secrets:** passwords, and other keys, such as Google API keys or the secret access key of AWS. A key that is encoded or cut in
  pieces.
- **Other ways to commit:** outside Claude; by a script, a git alias or `bash -c`; by git started through its path, as `git.exe` or by
  another program; by `git merge`, `rebase`, `cherry-pick` and the like; in Claude Code's PowerShell tool on macOS or Linux.
- **Other places:** a key already in the history, in the message of the commit or in the name of a file.
- **What is known only once the command runs:** what the same command writes before it commits; a file name that only the shell can work out,
  such as `{a,b}.js`, `$(...)` or the `$f` of a loop, or that comes from `git add --pathspec-from-file`; a staged key, when a `git add` or an
  unstaging earlier in the same command does not run or fails.
- **Some files:** binary files, which include UTF-16 text and what `.gitattributes` marks `-diff` or `binary`; a new file over 10 MB that is
  added and committed in one command; on Windows, a repository that the command names by a network path (`\\server\share`).
- **Too much to read:** what it cannot read in 4 seconds or 64 MB of changes.

In doubt, it asks, and that can be a false alarm: code that only looks for the header of a private key, a file that git-crypt would encrypt,
or a file that the same command takes out of the commit in another way than `git restore --staged <file>` or `git reset <file>`.

If git or the hook fails, the commit goes on. A key that left your machine must be replaced at its issuer, also when you delete it.

**To remove it**, delete its entry under `hooks` in `settings.json`, the one with `volchan-secret-guard.mjs` (two on Windows, one for each shell): updates leave it that way.
`./install.sh --take hooks.secret-guard` brings it back.

## New versions

When a newer version is published, the status line shows `Volchan code v1.3.0 available`, or `update Volchan code` when it is narrow, and Claude Code says
so when it starts, with the command that updates this account. That message is for you: Claude does not get it. Nothing updates by
itself. Test versions are not announced.

That text of the status line is a link to the page of the release, with its notes and files: Cmd-click it on macOS, Ctrl-click elsewhere,
in a terminal that opens links. The click does not update anything.

**When a terminal opens**, it can also ask, once a day at most for all your windows and accounts:

```
Volchan code v1.3.0 is available (you have v0.11.0). Update? [y/N]
```

`y` runs the [one command](#install) for the accounts that are not up to date, and you still see its summary before any change. Enter, `n`
and Ctrl-C go on to your prompt. Another text does not run and is not lost: zsh puts it on your prompt, bash and PowerShell show it. If you
are typing already, it does not ask.

This needs one line in the startup file of your shell. The installer names the file and asks first, Enter for yes, at a first install and
once at an update. It makes a backup, and keeps your answer. Without a terminal, it adds nothing and gives you the line.

- **Where it works**: zsh and bash on macOS, Linux and WSL, and PowerShell 5.1 and 7 when you install from PowerShell. Not in Git Bash, nor
  where the PowerShell profile is signed or refused by the execution policy. bash before version 4, such as the one of macOS, shows the
  version and the command to run, without a question.
- **No delay**: a terminal reads a small file in `~/.local/share/volchan-code/`, and does not wait for the network. That folder holds what
  the line runs, for all your accounts.
- **When it stays silent**: in a script, in a shell inside another one, for a Claude folder that belongs to someone else or, on Windows, is
  outside your user folder, and for the agents that set `CLAUDECODE`, `AI_AGENT`, `AGENT`, `CODEX_CI`, `CURSOR_AGENT`, `GEMINI_CLI`,
  `OPENCODE`, `CLINE_ACTIVE` or `CI`. Another agent that opens a real terminal can get the question.
- **To remove it**, delete the line that names `terminal.sh` or `terminal.ps1` and ends with `# volchan-code`. Updates do not bring it back.
  The uninstall of your last account removes it too, unless you changed it.
- **To add it later**, put it at the end of the startup file of zsh or bash, or of the file that `$PROFILE` names in PowerShell:

```sh
[ ! -f ~/.local/share/volchan-code/terminal.sh ] || . ~/.local/share/volchan-code/terminal.sh # volchan-code
```

```powershell
try { if (Test-Path -LiteralPath "$env:USERPROFILE\.local\share\volchan-code\terminal.ps1") { . "$env:USERPROFILE\.local\share\volchan-code\terminal.ps1" } } catch {} # volchan-code
```

To know it, this setup sends a request to `https://github.com/volchan/volchan-code/releases/latest` when Claude Code starts, or when a
terminal with that line opens, at most once a day per account, in the background. It carries nothing about you, your machine or your
setup: GitHub sees your IP address, as for any download. It does not go through a proxy set in `HTTPS_PROXY`.

**To turn it off**, message, mention, question and request together, set this in `settings.json`:

```json
{ "env": { "VOLCHAN_CODE_NO_VERSION_CHECK": "1" } }
```

`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`, which turns off the optional network traffic of Claude Code, does the same. Any value counts
for both, also `0`.

To remove the message and the request, delete the entry with `volchan-new-version-notice.mjs` under `hooks`: updates leave it that way.
The status line then only knows what was found before, or by a terminal with the line above. `./install.sh --take hooks.new-version` brings
the hook back.

## Permissions

The installer adds these rules at the end of your own lists, and names those it adds:

- **Claude asks before** a force push (`git push --force`, `-f`, `+branch`), `git reset --hard`, `git clean` and `sudo`, also as
  `git -C <folder> …` except for `+branch`.
- **Claude is refused** the usual ways of reading `.env.production` and these places of your home, where keys and logins are kept:
  `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.netrc`, `~/.npmrc`, `~/.kube`, `~/.docker/config.json`, `~/.config/gh`, `~/.config/gcloud` and
  `~/.azure`. On Windows, also `~/_netrc`, and the `GitHub CLI` and `gcloud` folders of `~/AppData/Roaming`.
  Its Edit and Write tools are refused there too.

A rule you already have, in any list, stays where it is. **To remove one**, delete it from `permissions.ask` or `permissions.deny`
in `settings.json`, or in `/permissions`: updates do not bring it back, nor do `--take` and `--replace`.

An ask rule wins over an allow rule, so a run that cannot ask, such as `claude -p`, is refused these commands.

These rules stop the usual forms only: `bash -c 'git push -f'` passes, `less`, `more` and `dd` still read these files, and a search over a
whole folder still prints the `.env.production` in it. They are not a security boundary, and Claude Code's
[sandbox](https://code.claude.com/docs/en/sandboxing) is not one either: it limits what shell commands can write and reach on the
network, on macOS, Linux and WSL2, and they can still read most of your files. For a boundary, run Claude Code in a
[container or virtual machine](https://code.claude.com/docs/en/sandbox-environments).
With the sandbox on, `gh`, `npm`, `kubectl` and other programs that Claude runs in it cannot read the places above either: delete the
rule of those you need. For `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.config/gcloud` and `~/.azure`, that is not enough: the sandbox
[hides them by itself](https://code.claude.com/docs/en/sandbox-reference#credentials-hidden-by-default).

A hook that rewrites commands, such as the one of [rtk](https://github.com/rtk-ai/rtk), runs before the rules are checked, so rules
on the original command, yours too, may no longer match. With rtk, list the commands to leave alone under `[hooks]` in its
[`config.toml`](https://www.rtk-ai.app/docs/getting-started/configuration/):
`exclude_commands = ["cat", "head", "tail", "grep", "rg", "diff", "jq", "git"]`.

## Per machine

- **Status line language**: English or French labels. `./install.sh --lang en|fr` sets it. Without the option
  the installer keeps the previous choice; when there is none, a first install asks on a terminal, and it is English
  elsewhere. It is stored in `statusline/lang` in the Claude dir.
- **Status line colours**: they follow the theme of Claude Code, and the `daltonized` ones never set red against green. The [themes of
  this setup](#themes) give it their own colours. Your custom theme counts as its `base`, one from a plugin as `dark`. A theme in managed
  settings, or given on the command line, is not seen. With `auto`, Claude Code does not tell the status line what the terminal answered:
  only `COLORFGBG` does, which iTerm2 and Konsole set when they open, so a background changed later is not seen. Without it the status
  line is dark. If the colours do not suit your background, pick `light` or `dark` with `/theme`.
- **Language of the answers**: `./install.sh --claude-lang fr`, or any name such as `italian`, sets `language` in `settings.json`: Claude
  and its agents answer in it, and `/config` changes it. Files stay in English: code, comments, docs, commits. A first
  install asks on a terminal. Without a terminal or the option, your `language` stays as it is, set or not.
- **Account badge**: `~/.claude` shows `Personal` (`Perso` in French). Another Claude dir shows the name of its folder,
  without the leading dot and `claude-`: `~/.claude-work` shows `Work`.
- **herdr**: with the herdr desktop app, the installer also adds the design hook, the `herdr-showcase` skill on macOS,
  `herdr-open-url` (artifacts, which then do not open by themselves, and plannotator) and the revive mod; with a `~/herdr-setup` clone, it installs `session-bar@herdr-setup`.

## A second account

`./install.sh --account work` installs the setup, plugins included, in `~/.claude-work`, and adds the command `claude-work`,
which starts Claude Code with that folder. The first `claude-work` asks you to sign in. The others are not changed. Accounts
share only what is on the machine: the [plannotator](#plugins) CLI, the line for your `PATH` and the one that asks about [new versions](#new-versions). An uninstall keeps them while
another account needs them, and says so. The commands that the installer gives are about the account it ran for.

- **Every option works with it**: `./install.sh --account work --dry-run`, `--take`, `--restore`, `--uninstall`… Without
  `--account`, a command is about `~/.claude`, or the folder in `CLAUDE_CONFIG_DIR` when it is set; `--account` wins over it.
- **The name** is made of `a-z`, `0-9`, `-` and `_`. A `~/.claude-<name>` that you already use as an account is taken as it is:
  what is yours is kept. A link, or a folder that Claude Code never used, is refused, and so is a file that a link shares with
  another account.
- **The command** is the file `~/.local/bin/claude-work`, and `claude-work.cmd` on Windows for cmd and PowerShell. If something
  else already has that name, nothing is installed. If you change the file, it is kept. When
  `~/.local/bin` is not on your `PATH`, the installer prints the alias to add, unless you accepted [the line for plannotator](#plugins).
- **To update**, run the installer once per account, after `git pull` in a clone: it names the others that have this setup.
- **A config you left alone stays alone.** When it lacks this setup and another account has it, `./install.sh` asks: update that
  account (Enter), or install here too. Without a terminal it writes nothing, gives both commands and stops with exit code 2.
  `./install.sh --here` installs here without that question; `--take` and `--replace` do too.
- **`./install.sh --account work --uninstall`** removes the setup and the command. The folder, its history and its login stay.
  `--restore` does not bring the command back: an install does.

## What a run changes

In a terminal, an update, `--restore` and `--uninstall` have the window of the first install. They start with one screen: what is
added, updated, removed or put back, and what is kept because it is yours. An update also gives the version you have and the new
one. `d` lists every name. Nothing is written before you choose to go on; quit or Ctrl-C writes nothing, exit code 130. When there
is nothing to change, the run says so and asks nothing.

`--dry-run` has the same screen, with no way to go on. To keep it as text, with each file on a line, send it to a file:
`./install.sh --dry-run > plan.txt`. These screens never show when the output goes to a file or a pipe, nor without a terminal. In
a script, send the output of [the one command](#install) to a file. In a clone, `./install.sh </dev/null` does it too.

<img src="docs/installer-update.svg" alt="The installer before an update, sample data: the installed and the new version, what is added, updated and removed, what is kept, and the choice to update or to quit">

*The screen before an update (sample data).*

## Update

Run [the one command](#install) again, with `--account work` for [a second account](#a-second-account). In a clone, `git pull` first. Add
`--dry-run` to see [what would change](#what-a-run-changes) without writing anything.

- **Your files stay.** A file that was yours before, or that you changed, is kept, with a `kept:` line. In `statusline/`
  and in each skill, files work together: when one is kept, the others are not updated either.
- **Files you deleted stay deleted**, except in `statusline/` and `hooks/`, which `settings.json` runs.
- **Your `CLAUDE.md` is never written.** Only the one an earlier version of this setup installed, unchanged, is removed.
- **`./install.sh --take rules/volchan-code.md`** takes this setup's version of one file, or brings it back. A skill and the
  status line are taken whole: `skills/create-team`, `statusline/`. Yours is saved first.
- **`./install.sh --replace`** takes this setup's version of all these files, and its settings as `--take all` does. Your
  `CLAUDE.md`, your permissions and your other settings stay.
- **Backups** are in `volchan-code/backups/` in the Claude dir: `original/` is the state before the first install and always
  stays (an uninstall renames it `original-<date>`), then one folder per run that changed something. The 5 newest are kept.

`volchan-code/manifest.json` lists what the installer put there, and `theirs.json`, which only you can read, what was there
before. Keep both: without them, what you deleted comes back, and an update or an uninstall takes older files and settings of
this setup for yours.

## Undo and uninstall

In a terminal, both show what they are about to change, then ask. Without one, they ask nothing: add `--dry-run` to look first.

- **`./install.sh --restore`** goes back to the files and settings from before the last change, even if you edited them
  since. The current ones are saved first, so a second `--restore` undoes the first. `--restore original` goes back to before
  the first install, `--restore <id>` to a folder of `volchan-code/backups/`. Files that the undone runs added are removed,
  unless you changed them. Plugins stay as they are.
- **`./install.sh --uninstall`** removes the files, settings, hooks and plugins this setup added, and puts back what it
  replaced. What you changed since stays, with a `kept:` line. `--skip-plugins` leaves the plugins. A marketplace that another
  plugin of yours needs stays too, at the commit of this setup.
  `volchan-code/backups/` stays: delete it when you no longer need it. Until then, `--restore` brings the files and settings
  of this setup back, then an install brings the plugins.

If you first installed a version older than `--take`, nothing says whose its settings, plugins and marketplaces are: they stay,
and the output lists them. If you kept your own status line then, its hooks stay too, and are listed. An empty folder of yours
can go.

## Development

The repo has its own team of agents in `.claude/` (not installed by `install.sh`), made with the `create-team`
skill: `claude --agent project-manager` from the root of the clone, best with Opus at medium effort, high
for a large plan. Shared rules are in `.claude/TEAM.md`.

`.claude/check.sh` runs every check. It installs only in a temporary HOME.

`node docs/installer-images.mjs` draws the three pictures of the installer again from its code, the opening one dark and light. Run it when
its screens, or the number of plugins or skills, change.
`.claude/check.sh` fails when one of them, or a number in this page about what the setup holds, is out of date. It also fails when a
version, an option, a path or a link in the docs is wrong.

## Contributing and licence

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) ·
[Code of conduct](CODE_OF_CONDUCT.md)

[MIT](LICENSE). Code from others keeps its own licence: [THIRD_PARTY.md](THIRD_PARTY.md).
