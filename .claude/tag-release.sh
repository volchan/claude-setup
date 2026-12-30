#!/usr/bin/env bash
# Puts the tag of the newest version of CHANGELOG.md on the last commit of main, which starts the release. For the maintainer, in a
# terminal: it asks first. The ruleset "tags creation" is off only during that call: an error, Ctrl-C or a closed terminal turns it on too.
# Usage: .claude/tag-release.sh [v0.9.0], where the version is only a check: it must be the newest one.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export GH_PAGER=cat # A pager can wait for a key while the ruleset is off.
repo=repos/volchan/volchan-code
stop() { echo "stop: $*" >&2; exit 1; }
[ -t 0 ] || stop "run it in a terminal"
[ "$(gh api $repo --jq .permissions.admin)" = true ] || stop "this gh login does not administer the repo"
sha=$(gh api $repo/commits/main --jq .sha)
changelog=$(gh api "$repo/contents/CHANGELOG.md?ref=$sha" -H 'Accept: application/vnd.github.raw+json')
# Read as release.sh does, which would refuse the tag once it is there for good.
version=$(node --input-type=module -e 'import fs from "node:fs"; import { versionIn } from "./setup/version.mjs"; process.stdout.write(versionIn(fs.readFileSync(0, "utf8")))' <<<"$changelog")
[[ $version != *+unreleased ]] || stop "entries are left under [Unreleased] on main"
tag=v$version
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$ ]] || stop "the newest version of CHANGELOG.md on main is $version, not 1.2.3 or 1.2.3-rc.1"
[ "${1:-$tag}" = "$tag" ] || stop "the newest version of CHANGELOG.md on main is $tag, not $1"
if gh api "$repo/git/ref/tags/$tag" --silent 2>/dev/null; then stop "$tag is already there"; fi
checks=$(gh api "$repo/commits/$sha/check-runs?per_page=100" --jq '.check_runs[]|"\(.conclusion // .status) \(.name)"')
for name in linux macos windows; do grep -qx "success check ($name)" <<<"$checks" || stop "no green check ($name) on main yet"; done
bad=$(grep -vE '^(success|skipped|neutral) ' <<<"$checks" || :); [ -z "$bad" ] || stop "checks of main that are not green: $bad"
rule=$(gh api $repo/rulesets --jq '.[]|select(.name=="tags creation")|.id'); [ -n "$rule" ] || stop "the ruleset 'tags creation' was not found"

echo "Tag $tag on $(gh api "$repo/commits/$sha" --jq '.sha[0:7]+" "+(.commit.message|split("\n")[0])')"
echo "It publishes a public release that nobody can change or delete afterwards."
read -r -p "Type $tag to go on: " answer
[ "$answer" = "$tag" ] || stop "nothing was done"
rule() { gh api -X PUT "$repo/rulesets/$rule" -f enforcement="$1" --jq '"ruleset tags creation: \(.enforcement)"'; }
# A second Ctrl-C must not stop it.
back_on() { trap '' INT TERM HUP; rule active || stop "TURN IT ON BY HAND: https://github.com/volchan/volchan-code/rules/$rule"; }
trap back_on EXIT
trap 'exit 130' INT TERM HUP
rule disabled
gh api -X POST $repo/git/refs -f ref="refs/tags/$tag" -f sha="$sha" --jq '"created: \(.ref)"'
echo "Follow it: https://github.com/volchan/volchan-code/actions/workflows/release.yml"
