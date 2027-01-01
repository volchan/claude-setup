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

With [Task](https://taskfile.dev), `task` lists shortcuts for the usual commands, such as `task checks`.

The [web page](https://volchan.github.io/volchan-code/) is in `site/`. `node site/build.mjs <folder>` builds it, `node site/test.mjs <folder>` tests it in Chrome,
without a window (Node 22+). `.github/workflows/pages.yml` publishes it after each release, and when `site/` changes on `main`.

No dependencies, and no build step but that one. Scripts must work with macOS bash 3.2 and BSD tools; hooks run on Node.js. Code
copied or adapted from elsewhere keeps its licence and gets an entry in [THIRD_PARTY.md](THIRD_PARTY.md).

## Pull requests

- Branch from `main` and open a pull request. CI must pass, and merges are squashed.
- [Conventional Commits](https://www.conventionalcommits.org) in English, for example `fix(installer): quote the path`.
  A breaking change takes `!` and a footer saying how to migrate.
- Say what changes for someone who already installed the setup, on which systems you tested, and what you did not test.
- Correct the docs that your change makes false. The checks find a wrong version, option, path or link, not a sentence that is no longer true.
- Add an entry to [CHANGELOG.md](CHANGELOG.md) when the change is visible to them.

## Releases

For the maintainer. A merged pull request gives `CHANGELOG.md` its section `## [1.2.3] - <date>`, with nothing left under `[Unreleased]`.
In the same pull request, `node .claude/check-docs.mjs --write` puts that version in the commands of the docs: the checks fail without it.
A tag cannot be moved or deleted, so try that commit first, checked out in a clean clone:

```sh
.claude/check.sh && .claude/release.sh v1.2.3 "$(mktemp -d)"
```

Then a tag on it does the rest:

```sh
.claude/tag-release.sh # or: task tag
```

It needs `gh`, logged in as an administrator. It takes the version from `CHANGELOG.md` on `main`, stops unless the checks of that commit are
green, and asks. The ruleset `tags creation` refuses new tags from everyone: the script turns it off, creates the tag, and turns it on again
at once.

`.github/workflows/release.yml` refuses a tag that is not the version of `CHANGELOG.md` or not on `main`, runs the checks, makes the
archive with `.claude/release.sh`, and publishes it with its checksum, its attestation and the notes. `get.sh` and `get.ps1` download the last
release. They are read from `main`, so a change in them reaches everyone at once: they must work with every release.

No release is public before the last step. If a job fails for a reason outside the commit, run the failed jobs again: the draft that was left is
made again. If the commit is wrong, that version is lost: fix it on `main`, under the next version.

To withdraw a release, publish a higher version without what was wrong. Deleting it, or marking an older one as the latest, takes people back to
older files and tells nobody who already has it.

## The agent team (optional)

`.claude/` holds the agents used to maintain this repo; `install.sh` does not install it. To use them, run
`claude --agent project-manager` at the root of your clone. Their shared rules are in [`.claude/TEAM.md`](.claude/TEAM.md).
