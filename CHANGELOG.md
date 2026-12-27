# Changelog

What changes for you when you update. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow
[SemVer](https://semver.org/): `0.x` while the installer is being reworked, `1.0.0` once the one-command install is ready.

No version is released yet: you follow `main`, so `git pull && bash install.sh` gives you everything below.

## [Unreleased]

Nothing to do by hand, except on Windows if a script fails on `\r`: clone the repo again, Git does not convert files
already checked out.

### Added

- MIT licence, and credits for third-party code in `THIRD_PARTY.md`.
- `create-orchestrator` skill: sets up a team of agents for a project.
- Global instructions: a Plannotator workflow for plans and diffs, and port rules for background agents.
- Contributing guide, security policy, code of conduct and issue forms.

### Changed

- Plannotator picks a free port instead of `19432`, so two reviews no longer collide.
- Scripts and text files are checked out with LF line endings, also on Windows.

### Fixed

- On Node 18 and the first Node 20 releases, running tools and background agents show again in the status line.
- The status line's snapshots, sessions and caches can be read by their owner only.
- The status line's bottom border no longer sticks out by one character when it has nothing on its right.
