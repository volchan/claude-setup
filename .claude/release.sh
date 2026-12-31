#!/usr/bin/env bash
# Makes the files of a release from the commit that is checked out: the archive, SHA256SUMS and notes.md. It publishes nothing.
# Refuses a tag that is not the version of CHANGELOG.md, and a commit that is not on main.
# Usage: .claude/release.sh v0.9.0 <folder>
set -euo pipefail
refuse() { echo "error: $*" >&2; exit 1; }
[ $# = 2 ] || refuse "usage: .claude/release.sh <tag> <folder>"
mkdir -p "$2"; tag=$1 to=$(cd "$2" && pwd)
cd "$(dirname "${BASH_SOURCE[0]}")/.."

[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] || refuse "the tag $tag is not a version, such as v0.9.0"
version=${tag#v} name="volchan-code-${tag#v}"
[ -z "$(git status --porcelain)" ] || refuse "there are changes that are not committed"
git merge-base --is-ancestor HEAD origin/main || refuse "this commit is not on main"
# "+unreleased" at the end: entries are left over the version.
is=$(node --input-type=module -e 'process.stdout.write((await import("./setup/version.mjs")).version)')
[ "$is" = "$version" ] || refuse "CHANGELOG.md is at $is, not at $version: its newest section must be ## [$version] - <date>, with nothing under [Unreleased]"

# What an install needs, and the licences that go with it.
git -c tar.umask=0022 archive --format=tar.gz --prefix="$name/" -o "$to/$name.tar.gz" HEAD \
  install.sh install.ps1 setup home CHANGELOG.md LICENSE THIRD_PARTY.md ':(exclude)*.test.mjs'
node -e 'const fs = require("fs"), [dir, file] = process.argv.slice(1), hash = require("crypto").createHash("sha256").update(fs.readFileSync(`${dir}/${file}`)).digest("hex");
  fs.writeFileSync(`${dir}/SHA256SUMS`, `${hash}  ${file}\n`)' "$(cygpath -m "$to" 2>/dev/null || echo "$to")" "$name.tar.gz"
{
  # The commands of the README take the last release: they are not for a test version.
  [[ $version == *-* ]] || { printf '## Install or update\n\n'; sed -n '/^On macOS, Linux, WSL/,/^This downloads/p' README.md | sed '$d'; }
  sed -n "/^## \[${version//./\\.}\]/,/^## \[/p" CHANGELOG.md | sed '/^## \[/d'
  # Without the last options, an attestation of any workflow, on any branch of this repo, would do.
  printf '## Check the archive\n\n```sh\ngh attestation verify %s.tar.gz --repo volchan/volchan-code \\\n  --signer-workflow volchan/volchan-code/.github/workflows/release.yml --source-ref refs/tags/%s --deny-self-hosted-runners\n```\n' "$name" "$tag"
} > "$to/notes.md"
echo "$name"
