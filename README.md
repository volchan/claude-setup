# Claude Code setup

A portable Claude Code setup for macOS, Linux and Windows: global instructions, commands, skills, hooks, a framed
status line, settings and the list of plugins. Plugins are not shipped here: the installer adds their marketplaces
and installs them from their own sources. The repo holds no personal data: every machine-specific path is resolved
at install time.

![A Claude Code session with this setup, sample data](docs/claude-code.svg)

*A Claude Code session with this setup (sample data). The framed status line under the prompt shows the account, model, permission mode and effort; the repo, branch, uncommitted files and unpushed commits; context and quota gauges colored by value with a burn-rate warning; running and finished tools, background agents still running; duration, API share, lines changed and prompt cache; mode badges and session name.*

## Install

```sh
git clone https://github.com/volchan/claude-setup.git ~/claude-setup
~/claude-setup/install.sh
```

On Windows, install [Git for Windows](https://git-scm.com), open **Git Bash** from the Start menu and run these commands
there, not in PowerShell. To have an agent do it, give it this repo and say "install this setup": it follows `INSTALL.md`.

The installer needs git, Claude Code and Node.js 18 or newer. If one is missing, it stops and says what to install.

## Contents

| Path | What |
|------|------|
| `home/rules/` | Global instructions (English, Conventional Commits, DRY/SRP) and the rtk guide (only with rtk). Claude Code loads them next to your own `CLAUDE.md` |
| `home/commands/` | `fix-code`, `improve-comments`, `tutor` |
| `home/skills/` | `create-orchestrator` (a team of agents for a project, new or under way), `tech-debt-audit`, `herdr-showcase` (macOS only) |
| `home/hooks/herdr-design-gate.sh` | Blocks agents asked for herdr UI work without reading herdr's `DESIGN.md` (only with herdr) |
| `home/statusline/` | Framed status line; also writes `statusline-input.json` (with timestamps) so agents can read the quotas; `statusline-sessions/<id>.json` keeps one snapshot per session (context is per session); `refresh-usage.mjs` refreshes the quotas with one tiny Haiku request and reports the session context. `hud/` vendors claude-hud 0.1.0's transcript and config parsers (MIT) |
| `setup/settings.json` | Settings, marketplaces and plugins, and the permission rules of older versions to remove |
| `install.sh`, `setup/install.mjs` | Finds Node.js and `claude`, then installs |
| `setup/files.mjs`, `setup/known-files.json` | Decides which files are added, updated, kept or removed; the list recognises installs older than `manifest.json` and does not change |
| `setup/merge.mjs` | Merges the settings into `settings.json` with this machine's paths |

## Settings

This setup brings its maintainer's settings: Opus as the model, high effort on Opus 5.5 and medium on older models (newer
ones keep Claude Code's default), full screen, automatic theme, dynamic workflows on, compaction at 400k tokens, a question
before switching models on a flagged message (a `-p` run stops there), no push notifications, and artifacts that do not open
by themselves. What you already set is kept, and the installer lists what it adds.

To refuse one, give it another value in `settings.json`, such as `"enableWorkflows": false`. An update adds back a setting
you delete, and `/config` may delete one to go back to Claude Code's default.

## Per machine

- **Status line language**: English or French labels. `./install.sh --lang en|fr` sets it. Without the option
  the installer keeps the previous choice; when there is none, it asks on a terminal and uses English elsewhere. It is
  stored in `statusline/lang` in the Claude dir.
- **Account badge**: a Claude dir whose path contains `claude-pro` shows `Pro`, any other `Perso`.
- **herdr**: with the herdr desktop app, the installer also adds the design hook, `herdr-open-url` (artifacts,
  plannotator) and the revive mod; with a `~/herdr-setup` clone, it installs `session-bar@herdr-setup`.
- **rtk**: its Bash hook and its guide are added only when `rtk` is installed.

## Update

`git pull && ./install.sh`. Add `--dry-run` to see what would change without writing anything.

- **Your files stay.** A file that was yours before, or that you changed, is kept, with a `kept:` line. In `statusline/`
  and in each skill, files work together: when one is kept, the others are not updated either.
- **Files you deleted stay deleted**, except in `statusline/` and `hooks/`, which `settings.json` runs.
- **Your `CLAUDE.md` is never written.** Only the one an earlier version of this setup installed, unchanged, is removed.
- **`./install.sh --replace`** takes this setup's version of all these files. It does not replace your
  `CLAUDE.md`, nor what you already set in `settings.json`, your own status line included.
- **Backups** are in `claude-setup/backups/` in the Claude dir: `original/` is the state before the first install with this
  version or a later one and always stays, then one folder per install that changed something. The 5 newest are kept. To go
  back, copy the content of a folder over the Claude dir; files that the install added stay there.

`claude-setup/manifest.json` lists what the installer put there. Keep it: without it, files you deleted come back,
and the next update keeps older files of this setup as if they were yours.

## Development

The repo has its own team of agents in `.claude/` (not installed by `install.sh`), made with the `create-orchestrator`
skill: `claude --agent orchestrator` from the root of the clone. Shared rules are in `.claude/TEAM.md`.

`.claude/check.sh` runs every check. It installs only in a temporary HOME.

## Contributing and licence

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) ·
[Code of conduct](CODE_OF_CONDUCT.md)

[MIT](LICENSE). Code from others keeps its own licence: [THIRD_PARTY.md](THIRD_PARTY.md).
