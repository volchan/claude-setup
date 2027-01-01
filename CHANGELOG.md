# Changelog

What changes for you when you update. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow
[SemVer](https://semver.org/).

The one command of the README installs the last version. In a clone you follow `main`: `git pull && ./install.sh` also gives you what is
under Unreleased.

## [Unreleased]

### Added

- A [web page](https://volchan.github.io/volchan-code/) shows this setup: a session in each theme, the commands with a button to copy them, and
  what happens to your config. Nothing changes in what is installed.

## [1.3.0] - 2027-01-01

### Added

- Before Claude commits a private key, or a key of GitHub, AWS, Anthropic and seven others, Claude Code asks you, with the file, the line and the kind of
  key, never its value. Only you can let it through, in every permission mode, and `claude -p` refuses. An update adds it next to your own hooks. It
  is a net, not a guarantee: it does not see passwords, other kinds of keys, a key already in the history, or commits made outside Claude.
  [The README](https://github.com/volchan/volchan-code#commits-that-hold-a-key) lists the limits and how to remove it.
  ([#146](https://github.com/volchan/volchan-code/issues/146))

## [1.2.0] - 2027-01-01

### Added

- Nine more themes in `/theme`, adapted from well known editor themes: Catppuccin Mocha, Catppuccin Latte, One Dark, One Light, Atom Dark,
  Dracula, Tokyo Night, Solarized Dark and Solarized Light. The status line takes their colours too. The theme you have does not change.
  ([#162](https://github.com/volchan/volchan-code/issues/162))

### Fixed

- `/create-team` can keep the team in the `.claude/` of your project, ignored by git: you start it with `claude --agent project-manager`, and
  a team in another folder can move there. For a folder outside the repository, the question shows its path.
  ([#157](https://github.com/volchan/volchan-code/issues/157))

## [1.1.0] - 2027-01-01

### Added

- Claude tells you that it waits for you, or that it has finished, in more terminals: a notification in WezTerm, Warp, foot and the terminal of
  VS Code, and the bell in Windows Terminal, Terminal of macOS, GNOME Terminal, Konsole, tmux and others. Where Claude Code already
  notifies, nothing changes. `"preferredNotifChannel": "notifications_disabled"` in `settings.json` turns all of them off, and a value that you
  already have stays. An update adds it, unless you have a `Notification` hook of your own.
  ([#141](https://github.com/volchan/volchan-code/issues/141))
- The status line follows the theme of Claude Code. With `light`, its texts read on a white or pale background, with 256 colours too.
  The `daltonized` themes tell the levels of the gauges apart without red against green. With `dark`, nothing changes. With `auto`, which
  this setup adds, it is light only where the terminal gives its background in `COLORFGBG`, as iTerm2 and Konsole do. Elsewhere it stays
  dark: on a light background, pick a light theme with `/theme`.
  ([#142](https://github.com/volchan/volchan-code/issues/142))
- Five themes in `/theme`: Synthwave, Synthwave Light, Gruvbox, Nord and Ink. The status line takes the colours of the one you choose. The
  theme you have does not change, and your own theme files stay. An uninstall removes ours and, if one is chosen, brings back the theme you
  had before.
  ([#143](https://github.com/volchan/volchan-code/issues/143))

## [1.0.1] - 2026-12-31

### Changed

- The band of ponytail above the prompt is hidden for everyone, also if you had ponytail before this setup. The next install or update does it
  once: `/ponytail band` shows it again, and it then stays. If you have a `.ponytail-band` file, it stays as it is.

### Fixed

- A plugin or a marketplace that `claude` finishes installing just as you press Ctrl-C counts as added by this setup: `--uninstall` removes it.
- When a command stops in the middle of an address, the log of an install and the reason of a failure leave out the end of that address. The
  reason then says how the command ended.
- `/create-team` works for a project without a git remote: the project manager branches from the local main branch and merges there once
  you agree, and a local backlog is recommended. To correct a team you already have, run `/create-team` again and ask for an update.
- `/create-team` tells a new project from one under way when it has a single commit, and says that a visibility it does not know counts as
  public: nothing private in the files.
- `/github-steering`, the agents' own tokens: the check of your git rules also finds a `pushInsteadOf` for the start of GitHub's SSH
  address, such as `git@` or `ssh://`, with which a push would not use the token.
- On Windows, when the installer stops a program that it started (Ctrl-C, a time limit), it stops that program and only what this one
  started. Before, it used `taskkill /T`, which finds them by the id of their parent: Windows gives these ids again, so an older program
  could count as one of them. Without the list of the processes, it stops that program alone.

## [1.0.0] - 2026-12-31

The first stable version.

### Fixed

- Ctrl-C while a plugin or a marketplace is being installed or updated waits for `claude` to end, 2 seconds at most, before its files are
  put back: the plugins you had stay. A second Ctrl-C does not wait.
- In a terminal, the log of an install shows an address only once it is whole, without the name and password it can hold.
- `/github-steering`, the agents' own tokens: git stays on HTTPS, with the token, also when your git configuration changes
  `https://github.com/` to SSH (`insteadOf`, `pushInsteadOf`). If you already have these tokens, run part 1 of
  `skills/github-steering/references/agent-tokens.md` again in a terminal outside Claude, then ask Claude for its parts 3 and 4, which
  keep your other settings. The tokens stay.
- `/github-steering` reads every page of the rulesets, branch rules and milestones, finds the actions not pinned by SHA that a local action
  calls, and says which checks to require so that a skipped job does not hide a failed build.
- `/tech-debt-audit` comes with its MIT licence, and `pip-audit` reads the dependencies of the project, not those of the active environment.

## [0.11.0] - 2026-12-31

### Changed

- **The status line has a new design, of 5 rows instead of 7.** The colors stay the same.
  - The context and the quotas are two by two, with longer bars. With several models that have their own quota, it shows the one you use,
    else the fullest.
  - One row for what runs: the agents, the tasks done, and the time the prompt cache expires, or `cold cache` with the tokens to read again.
  - Alerts are in the bottom border: `5h full around 17:19`, a time instead of a duration, `7d full until Thu 9:00`, and the paid credits.
  - `Volchan code v0.12.0 available` is a link to the page of the release: Cmd-click on macOS, Ctrl-click elsewhere.
  - Gone: running and finished tools, finished agents, duration, API share, lines changed, counts of configuration files, session name, vim
    mode and the version of Claude Code.
- **`/create-orchestrator` is now `/create-team`, and the agent it makes is `project-manager`**: `claude --agent project-manager`.
  - If you had the old command, it still works and leads to the new one.
  - A team you already have keeps its `orchestrator` agent and command. `/create-team` offers the rename, and does it only with your yes.
  - If you changed a file of the old skill, deleted the skill, or have your own skill `create-team`, the update leaves them as they are
    and does not install the new one. `./install.sh --take skills/create-team` installs it, and saves yours first.
- A team can have an `architect`, for work that several agents share and that is hard to split. It is never in the first team proposed.
- `/create-team`: the private backlog of a new team shows what waits for you (`you — todo (choose: …)`), and can start with a
  sprint, `Sprint: <goal>`: the project manager proposes it, you approve. Finished tasks and notes go to `.claude/backlog-history.md`,
  ignored by git too. A team you already have changes only if you accept it, when you run the skill again.
  Its check of a team now gives an error when git does not ignore that file: add `.claude/backlog*.md` to `.gitignore`.

### Fixed

- On Windows, a Ctrl-C while the one command ends no longer leaves its folder `volchan-code-<id>` in your temporary folder. Those
  already there are not removed: you can delete them.
- Once herdr is gone, an update also removes the settings it had added for `herdr-open-url`: artifacts open by themselves again.
- In a terminal, the last screen of an update names your other accounts with this setup, and the command that updates each.
- In a terminal, an update, `--take` or `--restore` no longer says that a folder is removed when files stay in it.
- In a terminal, the details of an update (`d`) show long commands whole. In a narrow window, their end was cut.
- In a terminal, the screen of an uninstall no longer names `CLAUDE.md` twice.

## [0.10.0] - 2026-12-30

### Added

- When a newer version is published, the status line shows it, and Claude Code says so when it starts, with the command that
  updates your account. For this, a request goes to GitHub when Claude Code starts, at most once a day per account, in the background.
  `VOLCHAN_CODE_NO_VERSION_CHECK=1` under `env` in `settings.json` turns it off, and so does
  `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`. Nothing updates by itself.
- A terminal that opens can also ask: `Volchan code v0.11.0 is available (you have v0.10.0). Update? [y/N]`, once a day at most for all
  windows and accounts. `y` starts the update, and another text you type does not run. The bash 3.2 of macOS only shows the version and
  the command. This needs one line in the startup file of your shell, zsh, bash or PowerShell. In a terminal, a first install asks for it,
  and **your next update asks once**. Enter is yes, and a no is not asked again. Without a terminal, nothing is added and a `note:` gives
  the line. An uninstall removes it. With that line, a terminal can also send the daily request to GitHub.

### Changed

- The global instructions (`rules/volchan-code.md`) lead to less work that you did not ask for, and your project's own rules now win over
  them. If you changed this file, yours stays: `./install.sh --take rules/volchan-code.md` gives you the new one.
  - Claude writes in `progress.md`, `bug.md` and `decision.md` only when the project already has them, and is no longer told to add a
    note to `MEMORY.md` after each task: the auto memory of Claude Code does that.
  - The review loop skips a trivial change, looks at correctness first, takes a fresh agent each round and stops after 3 rounds, not 5.
    Only the main session starts it, never a subagent.
  - A small fix needs no written plan, and the Plannotator steps apply only when its command is there.
  - Before Claude says a change is done, it runs the project's check, shows the result and says what was not checked.
  - Pull requests target the default branch, not always `main`, and a comment is fine when it does not repeat the code.
- What to do about a high quota is no longer in these instructions, read in every session: the quota hook says it when it happens, with
  the command that gives the current values.
- In a terminal, an update, `--take` and `--replace` over an install, `--restore` and `--uninstall` now have the window of the first
  install, without its opening. They first show what they are about to change and what stays because it is yours, with every name on
  `d`, then ask: go on or quit. Nothing is written before. A script that runs one of them in a terminal is now asked: send
  its output to a file, or, in a clone, add `</dev/null`. Without a terminal, nothing changes.
- In a terminal, `--dry-run` has the same screen. Send its output to a file to have it as text: `./install.sh --dry-run > plan.txt`.
- When only another account has this setup, the question about it comes first, without the opening, and the language of the
  installer is asked only if you install here too.
- Claude is now refused the usual ways of reading more places where keys and logins are kept: `~/.netrc`, `~/.npmrc`, `~/.kube`,
  `~/.docker/config.json`, `~/.config/gh`, `~/.config/gcloud` and `~/.azure`; on Windows, also `~/_netrc`, and the `GitHub CLI` and
  `gcloud` folders of `~/AppData/Roaming`. **An update adds these rules for you too.** Claude's Edit and Write tools are
  refused there as well. `gh`, `npm` or `kubectl` work as before, except in Claude Code's sandbox, if you turned it on. To remove a rule,
  delete it from `permissions.deny` in `settings.json`: updates do not bring it back.
- The `herdr-showcase` skill is only installed on macOS with herdr. Without herdr, an update removes it, unless you changed it or it is
  behind a link.
- A new install no longer sets these, and your update leaves those you have:
  - `enableWorkflows` and `agentPushNotifEnabled`: Claude Code's own default applies.
  - `env.PLANNOTATOR_PORT`: plannotator chooses its port, a free one, or 19432 over SSH.
  - `env.CLAUDE_CODE_ARTIFACT_AUTO_OPEN`, except with herdr: artifacts open in your browser by themselves.

  To have Claude Code's default too, delete them from `settings.json`. `--take` no longer knows these names. An uninstall removes
  those you did not change.
- `tech-debt-audit` names the task tools that Claude Code has today.

### Removed

- **Commands `/fix-code`, `/improve-comments` and `/tutor`.** An update removes your copies, unless you changed them or they are behind a
  link: those stay, with a `kept:` line. To keep one, copy it from `home/commands/` of
  [0.9.0](https://github.com/volchan/volchan-code/tree/v0.9.0/home) to `commands/` in your Claude dir after the update.
- **Plugins `codebase-cleanup`, `claude-hud` and `coderabbit`** are no longer installed: 31 plugins instead of 34. The status line does not
  need `claude-hud`. **If you have them, they stay**, and each update says so. To remove them, with
  `claude-work` in place of `claude` for the account `work`:

  ```sh
  claude plugin uninstall codebase-cleanup@claude-code-workflows
  claude plugin uninstall claude-hud@claude-hud
  claude plugin marketplace remove claude-hud
  claude plugin uninstall coderabbit@claude-plugins-official
  ```

  For a new install that wants CodeRabbit, which sends your code to its service:
  `claude plugin install coderabbit@claude-plugins-official`.

### Fixed

- Status line: Japanese, Chinese, Korean signs and emoji in a name (session, branch, folder, tool target, agent) no longer shift
  the right border, and no sign is cut in the middle.
- Status line: a U+2028 or U+2029 character in the transcript no longer hides the tools, agents and tasks of that line (Node 26).
- Status line: usage credits stopped by a limit are said as `credits stopped`, and their amount, which can still change, has a `≈`.

## [0.9.0] - 2026-12-30

The first release that is not a test version. Where an entry says `./install.sh`, [the one command](https://github.com/volchan/volchan-code#install) does the same, with
the same options.

**Update if you installed before**: run the one command, or `git pull && ./install.sh` in your clone. It also cleans up settings of earlier
versions.

Nothing to do by hand, except in a clone on Windows if a script fails on `\r`: clone the repo again, Git does not convert files
already checked out. The one command does not need the clone.

### Added

- **One command installs this setup, updates it, restores it and removes it**, without a clone:
  `curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | sh`, or
  `irm https://raw.githubusercontent.com/volchan/volchan-code/main/get.ps1 | iex` in PowerShell. It takes the
  last release, or the one you name with `--version`, and checks its checksum. If you installed from a clone, you can switch: it is the same
  install, and you can then delete the clone, unless it is `claude-setup/` or `volchan-code/` in your Claude dir: that folder can also hold
  your backups.
- MIT licence, and credits for third-party code in `THIRD_PARTY.md`.
- `create-orchestrator` skill: sets up a team of agents for a project.
- `create-orchestrator` asks your role, lead or developer, and where its files go, in the repository or in a folder that is not
  committed. For a developer, the team works on their tickets up to the pull request and creates none by itself.
- `create-orchestrator`: a bug you report goes at once to a specialist, who fixes it if simple and otherwise writes a ticket (as
  a developer, none without your yes). For a team you already have: run `/create-orchestrator`.
- `create-orchestrator` never sets Fable as the model of an agent. The orchestrator asks before each run on Fable, and proposes it
  only to look for defects when the stakes are high.
- `create-orchestrator` uses the project's task runner. Without one, it offers `just` or `task`, installs your choice, and the team runs
  the development commands through it. For a team you already have: `/create-orchestrator add a task runner`.
- `github-steering` skill: sets up GitHub for a repository you lead (board, branch protection, security, traffic history), with
  or without a team. Only you can start it, with `/github-steering`. It looks first and changes only what you accept.
  `create-orchestrator` changes nothing on GitHub: it ends by naming that command.
- `github-steering` can give the Claude sessions of a project GitHub tokens of your own account with fewer rights, if you choose it:
  now on Linux, WSL and Windows too, tried there with made-up tokens only.
- `github-steering` proposes to sync the board with the status that GitHub now gives each issue (public preview): agents change the issue,
  the board follows, and they need no token for all your boards. You turn it on with one click. A board you already have can do it too,
  unless one of its open statuses, such as Blocked, does not exist on issues.
- `/create-orchestrator` on a team you already have lists what a newer version would add, and applies only what you accept.
- Global instructions: a Plannotator workflow for plans and diffs, and port rules for background agents.
- `./install.sh --dry-run` shows what would change and writes nothing. `--help` lists the options.
- `./install.sh --take model,theme` takes this setup's value for these settings, after a backup. `--take all` takes them all.
- In a terminal, a first install is guided, in English or French: a picture, one question at a time, how far the plugins are, with
  the commands that install them and what they print, then a short summary with what to do next. Enter accepts each step. With a config of yours,
  it merges and keeps everything of yours; you can also choose one by one, replace, or install in a second account. An update asks nothing, and neither does an
  install without a terminal. A script that runs a first install in a terminal is now asked: add `</dev/null`.
- On a terminal, a first install offers the program that the plannotator plugin needs, Yes by default: it runs plannotator's official
  installer, at the release that goes with the plugin. Six skills of plannotator come with it, and Claude can start five by itself. An
  uninstall removes the skills and leaves the program. If you already have the plugin, the program is not installed.
- When `~/.local/bin`, where that program goes, is not on your `PATH`, the same question names the startup file of your shell, zsh or bash,
  and your Yes also adds one line to it, after a backup. An uninstall removes that line and nothing else, or keeps it when `--skip-plugins` leaves the plugin.
  If you installed before, nothing is added. When the program is there already, a first install asks about that line alone.
- `./install.sh --claude-lang fr`, or any other language, sets `language` in `settings.json`: Claude and its agents answer in it. A first
  install in a terminal asks for it. If you installed before, nothing changes until you use the option. `--doctor` gives it
  as `claude_lang`.
- An install ends with the version it put there, and `--doctor` gives it as `installed_version`. `version` is the one of your copy of this
  setup. An install that goes back to an older version says so.
- `./install.sh --plain` asks and reports line by line, without a picture, for a screen reader for example.
- On a terminal, updates, `--uninstall` and `--restore` end with a short summary, in the language you chose for your first install, else
  that of your system. Warnings and errors still show in full, in English. Without a terminal, the output stays the same.
- On a terminal, an install names all that is missing at once: git, Node.js, Claude Code.
- `./install.sh --take commands/tutor.md` takes this setup's version of one file, or of a skill: `skills/create-orchestrator`.
- `./install.sh --doctor` says whether a Claude dir is new, has its own config or has this setup, and names the files and
  settings that differ, without their values.
- `./install.sh --replace` does `--take all`, and the same for the files you also have, changed or deleted. It does not replace
  your `CLAUDE.md` or your permissions.
- `./install.sh --uninstall` removes what this setup added, plugins included, and puts back what it replaced. What you changed
  stays. If you installed before, the settings, plugins and marketplaces added then stay too, and the output lists them, with
  what this setup no longer ships and what plannotator's own installer added. If an earlier version replaced your status
  line, it names the copy of `settings.json` that still has it.
- `./install.sh --restore` goes back to the files and settings from before the last change, `--restore original` to before the
  first install. A second `--restore` undoes the first.
- `./install.sh --account work` installs this setup in a second account: the folder `~/.claude-work`, and the command
  `claude-work` that starts it. Your other accounts are not changed. It works with the other options, and with a
  `~/.claude-<name>` you already use: what is yours there is kept.
- An update names the other accounts that have this setup, with the command that updates each one. The end of the first install
  in a second account gives its own.
- **On Windows, `install.ps1` installs, updates and uninstalls from PowerShell 5.1 or 7**, with the options of `install.sh`. Git Bash is no
  longer needed. If you installed from Git Bash, both do the same on the same install: use either. When git is missing, you can go on without
  it in a terminal: the plugins that need it wait for the next run. Without Git Bash, the hooks of the caveman plugin do not run, and a
  `note:` says so.
- When two accounts share the plannotator CLI, an install and an uninstall of one name the other, and the CLI is kept.
  An uninstall also names the accounts that need the line for your `PATH`.
- Without `--account`, a run that changes a file shared with another account through a link names that account.
- `./install.sh --here` installs in this config when only another account has this setup.
- Permission rules: Claude asks before a force push, `git reset --hard`, `git clean` and `sudo`, and is refused the usual ways of
  reading your SSH, AWS and GPG keys and `.env.production`. They are added to your own rules. An ask rule wins over an allow rule:
  `claude -p` is refused these commands. To remove a rule, delete it in `settings.json`: updates do not bring it back.
- The `typescript-lsp` and `pyright-lsp` plugins. They need `typescript-language-server` and `pyright-langserver` on your `PATH`.
- The first install says how many plugins it adds and from whom, and lists their names on demand.
- An install that adds ponytail hides its band above the prompt: `/ponytail band` shows it. If you already have ponytail, nothing
  changes.
- The status line shows the weekly quota of one model, for example Fable, when your plan has one. Claude Code does not send it
  to the status line, so it is asked for in the background, at most every 5 minutes, without calling a model.
- The status line shows what you spend in paid usage credits, and your monthly limit, while a quota is full and credits are on:
  `credit €42 / €120`, in red from 90% of the limit or once it is reached. The amount is asked for at most every 5 minutes.
- **A command that asks a question no longer blocks an agent for ever**, for example `rm` when your shell makes it `rm -i`. A new hook
  gives the commands Claude runs an empty input: the question ends without an answer, and `rm -i` keeps the file, without an
  error. Not on Windows, and not for a question in a window (Touch ID, a password). To remove it, delete the entry with
  `close-stdin.mjs` under `hooks` in `settings.json`: updates do not bring it back.
- `create-orchestrator`: the orchestrator now looks at an agent that seems stuck and frees it. For a team you already have: run
  `/create-orchestrator`.
- `create-orchestrator`: an agent that fails a check starts again with more effort, then on a stronger model; simple work gets medium
  effort instead of low, long work high. It starts a workflow (`ultracode`) only for work in many independent parts, once you agree.
  For a team you already have: run `/create-orchestrator`.
- The global instructions ask to remove a worktree and its local branch once its PR is merged, never with `--force`.
- Contributing guide, security policy, code of conduct and issue forms.

### Changed

- Effort is `medium` for every model: Opus 5.5 is no longer set to `high`. A `high` that an earlier version wrote stays until you
  delete it from `modelSettings` in `settings.json`, or uninstall.
- **On Windows, the status line and the hooks no longer need Git Bash**, only Node.js on your `PATH`. Without Git Bash, Claude Code uses
  PowerShell: the status line stayed empty and every agent was refused. An update puts the new commands in place of the old ones in
  `settings.json`, also where you had changed the `PATH` in one: it says so, and yours is in the backup.
- The herdr design hook is now `hooks/herdr-design-gate.mjs`, on every system, and no longer uses `jq`. It also knows `mods\`, the Windows
  spelling. An update replaces the hook and removes `herdr-design-gate.sh`. If you changed that file, the file and its hook stay:
  `./install.sh --take hooks.herdr-design-gate` takes the new one. `--doctor` no longer looks for `jq`.
- If your own status line command runs `statusline/e-cadre.mjs` with node, without `statusline.sh`, it is now 4 columns narrower:
  Claude Code was cutting its right border.
- The global instructions now say that files are written in English whatever `language` says, that Claude talks to you in that language,
  and that subagents report in it.
- **Each third-party plugin now comes from a commit that this setup reviewed.** What its author publishes later reaches you only
  when an update of this setup moves that commit. If you installed before, an update brings your plugins there once and says so:
  some can go back to a slightly older version, ponytail for example. Their options stay, one you turned off stays off, and a
  failure leaves the version you had. A marketplace that you added yourself, or set to another source or commit, stays, with a
  `kept:` line: a missing plugin of this setup is not installed from it.
- **These plugins need Claude Code 2.1.324 or newer.** With an older one, the rest is installed, your plugins stay as they are, and
  the last line asks to update Claude Code, exit code 2.
- The command that the installer gives for the plannotator CLI now names a release, and takes plannotator's installer from the
  reviewed commit. `--uninstall` also removes `plannotator-run`, a plugin that plannotator adds by itself, when plannotator came
  with this setup.
- **The project is now called Volchan code**, `volchan-code` in file names. You have nothing to do: `git pull && ./install.sh`, as
  before. The old GitHub address leads to the new one, and your clone keeps the name of its folder. In each Claude dir you update:
  - `claude-setup/` becomes `volchan-code/`, with its backups. `--restore` and `--uninstall` work with them, also before an update.
  - `rules/claude-setup.md` becomes `rules/volchan-code.md`. If you changed it, it stays under its old name, with a `kept:` line,
    and the new one is not added. If you deleted it, it stays deleted.
  - `claude-setup/` keeps its name when your clone of this setup is that folder, when you have a `volchan-code/` folder of your own there,
    or when the system refuses to rename it. A `note:` says so.
  - Do not run an older copy of this setup afterwards: it does not see the new folder, and starts another record.
- **When this config lacks the setup and another account has it**, `./install.sh` no longer goes straight to an install here. In a
  terminal it asks whether to update that account, the default, or to install here too. Without one it writes nothing, gives both
  commands and stops with exit code 2, also with `--dry-run`. A script that installs in a further config, for example with
  `CLAUDE_CONFIG_DIR`, now needs `--here`.
- **Details**, in the menu of the first install, is a short list of what each choice changes.
- On Windows, `claude-work.cmd` follows the order of your `PATH` after `~/.local/bin/claude.exe`: an old npm `claude` that comes
  later no longer wins. An update of that account brings it.
- The account badge of the status line follows the name of the Claude dir (`~/.claude-work` shows `Work`), shows `Personal`
  for `~/.claude` with English labels, and a second account keeps its snapshots and MCP count in its own folder.
- **The global instructions move from `CLAUDE.md` to `rules/volchan-code.md`**, which Claude Code loads the same way. Your
  `CLAUDE.md` is no longer written. If yours is still the one this setup installed, it is saved, then removed. If you wrote
  or changed it, it stays as it is, and a `note:` tells you when it repeats the new file. If an install replaced your own
  `CLAUDE.md`, a copy is in `volchan-code/backups/<date>/` only if that version made such backups, from
  [#36](https://github.com/volchan/volchan-code/pull/36) on. Older versions saved `settings.json` alone: they kept no copy.
- Files that are yours or that you changed are kept, with a `kept:` line; until now an update replaced them. When you
  changed a file of `statusline/` or of a skill, the other files of that folder are not updated either.
- A file of this setup you delete stays deleted, except in `statusline/` and `hooks/`. This starts with the first install
  that has this version. Files this setup no longer ships are removed if you did not change them.
- The installer checks `settings.json` and every destination before it writes anything. If one is unusable, it changes
  nothing and its last line says what to fix.
- What you already set in `settings.json` is kept, your own status line and hooks included. Links stay links, and the file
  keeps its rights.
- The model, effort, theme, full screen, workflow, notification and artifact settings of this setup are added only where
  you have none, and the installer lists what it adds. If you installed before, yours stay as they are, and an update no
  longer puts back the ones you changed.
- A setting, hook, status line or plugin of this setup that you delete does not come back. If you installed before, the next
  update adds what you had deleted one last time, because nothing was recorded yet: delete it again, and it stays that way.
- A setting that the installer adds from now on, and that you do not change, is updated when this setup changes its value.
- A plugin you turned off is no longer turned on by an update, and a marketplace that no missing plugin needs is not added.
- The hooks of this setup are recognised however they are written, also in a Claude dir you moved or copied: no more doubles.
- On a new install, compaction at 400k tokens is set with `autoCompactWindow`, so `/autocompact` works. If you installed
  before, you keep `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, which blocks that command. To get the same, delete it and
  `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` from `env` in `settings.json`, then update.
- Files the installer replaces or removes are saved first in `volchan-code/backups/` in your Claude dir: `original/` always
  stays, then the 5 newest installs that changed something. This takes the place of the
  `settings.json.bak-claude-setup-*` copies: the ones you have are left there, and so are the dated folders made before.
- A marketplace or plugin that fails is tried once more. The end of the install lists what is still missing and why, and the
  exit code is then 1 instead of 0; the rest is installed. When the network is down, it stops early.
- When Node.js is missing or older than 18, the installer gives the command that installs it on your system.
- The installer stops before it writes anything when the path of your Claude dir has a `$`, a backtick or a `"`: rename that folder.
  `--uninstall` and `--restore` still work there.
- `sudo ./install.sh` now stops before it writes anything: run it without sudo. Root without sudo, as in a container, still
  works. If you used sudo before and your files belong to root, the installer gives the `chown` command that takes them back.
- The installer now runs on Node.js, started by the same `./install.sh` with the same options.
- An install that stops while it saves or prepares files (full disk, Ctrl-C) leaves your files as they were, and says so.
- The installer no longer installs the Plannotator CLI without asking: when its plugin needs it, a `note:` gives the command.
- `claude` is found in `~/.local/bin` even when that folder is not on your `PATH` yet. In WSL, the Windows `claude` is no
  longer used: install Claude Code inside WSL. If you installed from WSL before, plugins may have gone to your Windows
  setup.
- The `claude-plugins-official` marketplace is added by the installer: older Claude Code versions do not have it, and 4
  plugins were not installed there.
- A hook now checks the quotas and the context, instead of a long rule loaded in each session. At 85% of a quota, then at 95%, Claude
  gives you the value and the reset time and waits for your go-ahead; at 80% of the context, it warns you before a long task. Before
  an agent starts on a model whose own quota is that high, such as Fable, you are asked. Below, it says nothing and uses no
  tokens. It comes with this setup's status line: with your own, it is not added. To remove it, delete the two entries with
  `quota-check.mjs` under `hooks` in `settings.json`: updates do not bring them back.
- Plannotator picks a free port instead of `19432`, so two reviews no longer collide. If `settings.json` already has
  `PLANNOTATOR_PORT`, it is kept: set it to `"0"` to get this.
- Scripts and text files are checked out with LF line endings, also on Windows.
- `/fix-code` uses your project's lint and format commands, `/tutor` answers in your language, and `/improve-comments` cleans up
  existing comments instead of adding some. `tech-debt-audit` no longer loads its install and usage notes on each run.
- From git, the status line shows only the name of the branch, no longer the number of changed files and of unpushed and unpulled
  commits. It no longer runs `git status`, so it costs less in a large repository.

### Security

Update if you installed before 2026-12-28: run the one command, or `git pull && ./install.sh` in your clone. No use of these flaws is known.

- Every system: on each render, the status line ran `git status` in your project, and the settings in the `.git` folder of a project can
  make that command start a program. A project received with its `.git` folder, in an archive for example, could so run code when you
  opened it in Claude Code. We found no way to do it with a plain `git clone`. The status line no longer runs `git status`.
- Windows: a `git.exe` placed in a project could be started instead of the real one by the status line, seen with Node.js 18. Node.js 24
  was protected by Claude Code; 20 and 22 were not tested. The installer could do the same with a program in the folder it was started
  from, with any Node.js. Both now start programs from the folder of Node.js.

### Fixed

- Status line: the caveman badge shows again with caveman 4, and follows the mode of each session.
- Status line: the ponytail badge goes when ponytail is off in the project, or its plugin is not enabled. ponytail installed
  without the plugin system, or a version that keeps no mode per project, has no badge any more.
- Status line: the savings figure after the caveman badge is gone. caveman 4 no longer updates it, so it could be old.
- The commands that the installer gives to copy act on the account it ran for, also when `CLAUDE_CONFIG_DIR` named its folder.
  They acted on `~/.claude`.
- On Windows, with a `'` in the folder that `CLAUDE_CONFIG_DIR` names, the plugins went to another folder, under `C:\c`.
- With a `'` or a `&` in the path of your home, an update replaced a hook of this setup that you had changed, and an uninstall left one
  behind.
- `--uninstall` also gives back your own file when this setup had replaced it, on `--replace`, and has stopped shipping it since.
- Status line: an agent in the background shows as running until it ends, and a finished tool no longer shows as running.
- On Windows, when another program, such as an antivirus, holds a file or a folder that the installer renames, it tries again for a
  second before it stops with `EPERM`.
- The herdr design hook is installed only with the herdr desktop app. Without it, an update removes the hook from your
  `settings.json`, and the file `hooks/herdr-design-gate.sh` if you did not change it. With herdr, an
  update leaves one entry, and a prompt about a `mods/` folder of another project is no longer blocked.
- caveman's old hook copies are removed by the install that adds its plugin, not by the next one.
- `--lang` without a value, or a language file that cannot be read, gives a clear message, and a typo at the language question
  asks again.
- Ctrl-C while the plugins install says that your files are in place and that a new run finishes.
- `--uninstall` and `--restore original` finish in a container whose image holds this setup.
- On Node 18 and the first Node 20 releases, running tools and background agents show again in the status line.
- The status line's snapshots, sessions and caches can be read by their owner only.
- The note about your own status line is no longer printed twice.
- The status line's bottom border no longer sticks out by one character when it has nothing on its right.
- The status line keeps a quota answer that it sometimes threw away, mostly on a busy Linux machine.
- The status line shows names and paths as plain text on one row, and the link of a folder works with `#`, `?` or `%` in its path.
- When an older copy of this setup ran after the new one, its unchanged `rules/claude-setup.md` is removed: Claude loaded the
  instructions twice.

### Removed

- **This setup no longer adds rtk**, its hook and its guide: independent tests show no solid saving on the bill
  ([#65](https://github.com/volchan/volchan-code/issues/65)). If you installed before, an update removes the hook and the guide it
  had added, and says so. A guide you changed stays, with a `kept:` line. An rtk you set up yourself stays, and your own hook
  comes back if this setup had replaced it. `--take hooks.rtk` and the `rtk` lines of `--doctor` are gone.
- If you installed before, this update removes the permission rules earlier versions added to your `settings.json`, and
  lists them. Claude Code may ask you again for those commands. To keep one, add it again with `/permissions`: later updates
  leave it.
- The `conductor` and `tdd-workflows` plugins are no longer installed. If you have them, they stay, and `--uninstall` still removes them. To
  remove one now: `claude plugin uninstall conductor@claude-code-workflows`.
- The tests of this setup are no longer installed. An update removes `statusline/lib.test.mjs`, unless you changed it.
- The installer no longer dismisses the workflow usage warning for you. If you installed before, delete
  `skipWorkflowUsageWarning` from `settings.json` to see it again.
- The `understand-anything` plugin is no longer installed, and ponytail's options are no longer set. To remove the plugin
  from your machine: `claude plugin uninstall understand-anything@understand-anything`, then
  `claude plugin marketplace remove understand-anything`.

## [0.9.0-rc.1] - 2026-12-29

The test version of 0.9.0. What it brought is listed under 0.9.0. Two things changed since: the effort of Opus 5.5, and a
list such as `--take model,theme` in PowerShell, which the one command refused.
