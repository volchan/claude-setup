#!/bin/sh
# Stores a token in a file that only its owner can read. The person types: store-token <item>
case $1 in
  "<id>") shape='github_pat_[A-Za-z0-9_]{82}' ;;
  "<board id>") shape='ghp_[A-Za-z0-9]{36}' ;;
  *) echo "store-token <id> or <board id>" >&2; exit 1 ;;
esac
trap 'stty echo' EXIT
trap 'exit 1' HUP INT TERM
printf 'Paste the token %s, then Enter. Nothing shows: ' "$1"
stty -echo && IFS= read -r token || exit 1
echo
printf '%s\n' "$token" | grep -qxE "$shape" || { echo 'Not that token. Nothing changed.' >&2; exit 1; }
umask 077
mkdir -p "<T>" && chmod 700 "<T>" && rm -f "<T>/$1" && printf '%s\n' "$token" > "<T>/$1" && echo Stored.
