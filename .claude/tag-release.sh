#!/usr/bin/env bash
# Puts the tag of the newest version of CHANGELOG.md on the last commit of main, which starts the release. For the maintainer, in a
# terminal: it asks first. The ruleset "tags creation" is off only during that call, and on again whatever happens.
# Usage: .claude/tag-release.sh [v0.9.0], where the version is only a check: it must be the newest one.
set -euo pipefail
repo=repos/volchan/volchan-code
stop() { echo "stop: $*" >&2; exit 1; }
[ -t 0 ] || stop "run it in a terminal"
[ "$(gh api $repo --jq .permissions.admin)" = true ] || stop "this gh login does not administer the repo"
sha=$(gh api $repo/commits/main --jq .sha)
changelog=$(gh api "$repo/contents/CHANGELOG.md?ref=$sha" -H 'Accept: application/vnd.github.raw+json')
version=$(sed -n 's/^## \[\([0-9][^]]*\)\] - .*/\1/p' <<<"$changelog" | sed -n 1p) tag=v$version
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$ ]] || stop "CHANGELOG.md of main has no version"
[ "${1:-$tag}" = "$tag" ] || stop "the newest version of CHANGELOG.md on main is $tag, not $1"
[ -z "$(sed -n '/^## \[Unreleased\]/,/^## \[[0-9]/p' <<<"$changelog" | sed '/^## \[/d;/^$/d')" ] || stop "entries are left under [Unreleased] on main"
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
trap 'rule active || echo "TURN IT ON BY HAND: https://github.com/volchan/volchan-code/rules/$rule" >&2' EXIT
trap 'exit 130' INT TERM HUP
rule disabled
gh api -X POST $repo/git/refs -f ref="refs/tags/$tag" -f sha="$sha" --jq '"created: \(.ref)"'
echo "Follow it: https://github.com/volchan/volchan-code/actions/workflows/release.yml"
