# Contributing

Bugs and ideas go to the [issues](https://github.com/volchan/volchan-code/issues); planned work is on the
[project board](https://github.com/users/volchan/projects/5). Vulnerabilities go through [SECURITY.md](SECURITY.md),
never an issue. Taking part means following the [code of conduct](CODE_OF_CONDUCT.md).

## Protect your own setup

Do not run `install.sh` against your own Claude directory to test a change: it changes files there.
`.claude/check.sh` installs into a temporary HOME. `./install.sh --doctor` and `./install.sh --dry-run` only read.

## Checks

```sh
.claude/check.sh
```

It needs bash, git and Node 18+; it also runs [shellcheck](https://www.shellcheck.net) when installed. CI runs the same
script on Linux (Ubuntu, Debian, Fedora, Arch, Alpine), macOS and Windows (Git Bash, and `install.ps1` in PowerShell 5.1 and 7). It
stubs `claude`: only CI installs the real plugins, each week and when the installer changes (`.claude/real-install.sh`).

The checks install past versions of this setup, so they need the full git history (no shallow clone).

No dependencies and no build step. Scripts must work with macOS bash 3.2 and BSD tools; hooks are POSIX `sh`. Code
copied or adapted from elsewhere keeps its licence and gets an entry in [THIRD_PARTY.md](THIRD_PARTY.md).

## Pull requests

- Branch from `main` and open a pull request. CI must pass, and merges are squashed.
- [Conventional Commits](https://www.conventionalcommits.org) in English, for example `fix(installer): quote the path`.
  A breaking change takes `!` and a footer saying how to migrate.
- Say what changes for someone who already installed the setup, on which systems you tested, and what you did not test.
- Add an entry to [CHANGELOG.md](CHANGELOG.md) when the change is visible to them.

## The agent team (optional)

`.claude/` holds the agents used to maintain this repo; `install.sh` does not install it. To use them, run
`claude --agent orchestrator` at the root of your clone. Their shared rules are in [`.claude/TEAM.md`](.claude/TEAM.md).
