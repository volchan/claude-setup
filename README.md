# Claude Code setup

A portable Claude Code setup for macOS, Linux and Windows: global instructions, commands, skills, hooks, a framed
status line, settings and the list of plugins. Plugins are not shipped here: the installer adds their marketplaces
and installs them from their own sources. The repo holds no personal data: every machine-specific path is resolved
at install time.

![A Claude Code session with this setup, sample data](docs/claude-code.svg)

*A Claude Code session with this setup (sample data). The framed status line under the prompt shows the account, model, permission mode and effort; the repo, branch, uncommitted files and unpushed commits; context and quota gauges colored by value with a burn-rate warning; running and finished tools, background agents still running; duration, API share, lines changed and prompt cache; mode badges and session name.*

## Install

```sh
git clone <url> ~/claude-setup
~/claude-setup/install.sh
```

On Windows, run it in Git Bash. To have an agent do it, give it this repo and say "install this setup": it follows
`INSTALL.md`.

## Contents

| Path | What |
|------|------|
| `home/CLAUDE.md`, `home/RTK.md` | Global instructions (English, Conventional Commits, DRY/SRP) and the rtk guide |
| `home/commands/` | `fix-code`, `improve-comments`, `tutor` |
| `home/skills/` | `create-orchestrator` (a team of agents for a project, new or under way), `tech-debt-audit`, `herdr-showcase` (macOS only) |
| `home/hooks/herdr-design-gate.sh` | Blocks agents asked for herdr UI work without reading herdr's `DESIGN.md` |
| `home/statusline/` | Framed status line; also writes `statusline-input.json` (with timestamps) so agents can read the quotas; `statusline-sessions/<id>.json` keeps one snapshot per session (context is per session); `refresh-usage.mjs` refreshes the quotas with one tiny Haiku request and reports the session context. `hud/` vendors claude-hud 0.1.0's transcript and config parsers (MIT) |
| `setup/settings.json` | Settings, marketplaces, plugins and plugin options |
| `setup/merge.mjs` | Merges them into `settings.json` with this machine's paths |

## Per machine

- **Status line language**: English or French labels. `./install.sh --lang en|fr` sets it; without the option the
  installer asks on a terminal, otherwise keeps the previous choice, or uses English. It is stored in
  `statusline/lang` in the Claude dir.
- **Account badge**: a Claude dir whose path contains `claude-pro` shows `Pro`, any other `Perso`.
- **herdr**: with the herdr desktop app, the installer also wires `herdr-open-url` (artifacts, plannotator) and
  the revive mod; with a `~/herdr-setup` clone, it installs `session-bar@herdr-setup`.
- **rtk**: its Bash hook is added only when `rtk` is installed.

## Update

`git pull && ./install.sh`. The installer only overwrites the files it ships and merges settings: other files and
settings of the machine are kept.

## Development

The repo has its own team of agents in `.claude/` (not installed by `install.sh`), made with the `create-orchestrator`
skill: `claude --agent orchestrator` from the root of the clone. Shared rules are in `.claude/TEAM.md`.

`.claude/check.sh` runs every check. It installs only in a temporary HOME.

## Contributing and licence

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) ·
[Code of conduct](CODE_OF_CONDUCT.md)

[MIT](LICENSE). Code from others keeps its own licence: [THIRD_PARTY.md](THIRD_PARTY.md).
