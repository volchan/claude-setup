#!/bin/sh
# Installs Volchan code, updates it, restores or removes it, without a clone:
#   curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | sh -s -- --uninstall
# Takes --version 0.9.0, for another version than the last one, and the options of install.sh.
# It downloads a release into a temporary folder, checks it, runs its install.sh, then removes the folder.
# Exit codes: those of install.sh. 0 done, 1 error, 2 the person must act (last line starts with "ACTION:"), 130 cancelled.
set -eu

main() {
  repo=https://github.com/volchan/volchan-code
  start=https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh
  tmp="" version=""

  # Takes --version out of the options, whose order stays.
  left=$#
  while [ "$left" -gt 0 ]; do
    option=$1; shift; left=$((left - 1))
    case $option in
      --version) [ "$left" -gt 0 ] || fail "--version needs a version, such as 0.9.0"; version=$1; shift; left=$((left - 1)) ;;
      --version=*) version=${option#*=} ;;
      *) set -- "$@" "$option"; continue ;;
    esac
    version=${version#v}
    is_version "$version" || fail "--version needs a version, such as 0.9.0"
  done

  missing=""
  has curl || has wget || missing=" curl"
  for tool in bash tar gzip; do has "$tool" || missing="$missing $tool"; done
  has sha256sum || has shasum || missing="$missing coreutils"
  if [ -n "$missing" ]; then
    how=$(install_command "$missing")
    echo "ACTION: install$missing${how:+ ($how)}, then run the same command again"; exit 2
  fi

  trap '[ -z "$tmp" ] || rm -rf "$tmp"' EXIT
  trap 'exit 129' HUP; trap 'exit 130' INT; trap 'exit 143' TERM
  # Only this user can open it.
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/volchan-code.XXXXXX")

  # SHA256SUMS names the archive, so the version too: both files are then of the same release.
  if [ -n "$version" ]; then from=$repo/releases/download/v$version; else from=$repo/releases/latest/download; fi
  if ! fetch "$from/SHA256SUMS" "$tmp/SHA256SUMS"; then
    is_missing || fail "could not download $from/SHA256SUMS: $(tail -n 1 "$tmp/error")"
    [ -z "$version" ] || fail "there is no version $version. Those there are: $repo/releases"
    fail "no version is published yet. Until then: git clone $repo.git ~/volchan-code && ~/volchan-code/install.sh"
  fi
  read -r sum archive < "$tmp/SHA256SUMS" || :
  found=${archive#volchan-code-}; found=${found%.tar.gz}
  case $sum in *[!0-9a-f]*) sum="" ;; esac
  [ "${#sum}" = 64 ] && is_version "$found" && [ "$archive" = "volchan-code-$found.tar.gz" ] && [ "${version:-$found}" = "$found" ] ||
    fail "$from/SHA256SUMS is not the one of a release. Nothing was installed"

  # Not in the output: --doctor prints JSON there.
  echo "Volchan code $found: downloading" >&2
  fetch "$repo/releases/download/v$found/$archive" "$tmp/$archive" || fail "could not download $archive: $(tail -n 1 "$tmp/error")"
  [ "$(checksum "$tmp/$archive")" = "$sum" ] || fail "$archive is damaged: its checksum is not the one of the release. Nothing was installed, run the same command again"
  is_safe || fail "$archive holds something else than the files of this setup. Nothing was installed"
  mkdir "$tmp/files"
  tar -xzof "$tmp/$archive" -C "$tmp/files"

  # The installer names this command in what it says, since there is no ./install.sh to run again.
  if has curl; then VOLCHAN_CODE_COMMAND="curl -fsSL $start | sh"; else VOLCHAN_CODE_COMMAND="wget -qO- $start | sh"; fi
  VOLCHAN_CODE_VERSION=$version
  # Only the installer sets these: from elsewhere, they would change its commands and its questions.
  unset VOLCHAN_CODE_STARTED VOLCHAN_CODE_SPEAKS VOLCHAN_CODE_POWERSHELL VOLCHAN_CODE_WITHOUT_GIT
  export VOLCHAN_CODE_COMMAND VOLCHAN_CODE_VERSION
  set -- "$tmp/files/volchan-code-$found/install.sh" "$@"
  code=0
  if [ -t 0 ]; then bash "$@" || code=$?
  # The input is the pipe that brought this script: the answers come from the terminal, for a person who sees the questions there.
  elif [ -p /dev/stdin ] && [ -t 1 ] && (: < /dev/tty) 2>/dev/null; then bash "$@" < /dev/tty || code=$?
  else bash "$@" < /dev/null || code=$?; fi
  exit "$code"
}

fail() { echo "error: $*" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }
# Nothing else may go in an address, a path or a command.
is_version() {
  case $1 in *[!0-9A-Za-z.-]*) return 1 ;; esac
  printf '%s\n' "$1" | grep -Eqx '[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?'
}
# $1: the address, $2: the file. What went wrong is in $tmp/error.
fetch() {
  if has curl; then curl -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 30 --retry 2 -o "$2" "$1" 2> "$tmp/error"
  # Unlike curl, wget cannot refuse a redirection that leaves HTTPS: here, only GitHub could send one.
  else LC_ALL=C wget -T 30 -O "$2" "$1" 2> "$tmp/error"; fi
}
is_missing() { grep -qi 'error.* 404' "$tmp/error"; }
checksum() { if has sha256sum; then sha256sum < "$1"; else shasum -a 256 < "$1"; fi | cut -d ' ' -f 1; }
# Only files and folders, all of them in volchan-code-<version>/: no link, no path out of it.
is_safe() {
  tar -tzf "$tmp/$archive" > "$tmp/names" && tar -tvzf "$tmp/$archive" > "$tmp/entries" && [ -s "$tmp/names" ] || return 1
  while IFS= read -r name; do
    case "/$name/" in */../*) return 1 ;; "/volchan-code-$found/"*) ;; *) return 1 ;; esac
  done < "$tmp/names"
  # busybox shows a hard link as a file.
  while IFS= read -r entry; do
    case $entry in *' -> '* | *' link to '*) return 1 ;; [-d]*) ;; *) return 1 ;; esac
  done < "$tmp/entries"
}
# The command that installs these packages here, or nothing. It is only shown.
install_command() {
  root="sudo "
  if [ "$(id -u)" = 0 ]; then root=""; elif ! has sudo && has doas; then root="doas "; fi
  if has apt-get; then echo "${root}apt update && ${root}apt install$1"
  elif has dnf; then echo "${root}dnf install$1"
  elif has apk; then echo "${root}apk add$1"
  elif has pacman; then echo "${root}pacman -Syu$1"
  elif has zypper; then echo "${root}zypper install$1"
  fi
}

# Last, and between braces: of a download that is cut, nothing runs.
{ main "$@"; }
