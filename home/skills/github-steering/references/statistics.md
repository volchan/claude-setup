# Traffic statistics

`R` is `<owner>/<repo>`.

A weekly job appends the Traffic numbers, which GitHub keeps 14 days, to files in `~/github-traffic/<owner>-<repo>/`. There,
`save.sh` (Windows: `save.cmd`), paths absolute, `gh`'s too, since a scheduler has a short `PATH`:

```sh
cd "<folder>" || exit 1    # save.cmd: cd /d "<folder>" || exit /b 1
"<gh>" api repos/R/traffic/views --jq ".views[]" >> views.jsonl 2>> errors.log
"<gh>" api repos/R/traffic/clones --jq ".clones[]" >> clones.jsonl 2>> errors.log
```

Schedule it Monday 12:00 as `github-traffic-<owner>-<repo>`: macOS a LaunchAgent (not cron, which cannot read the keychain), Linux
`crontab`, Windows `schtasks` (from Git Bash with `MSYS_NO_PATHCONV=1`). Run it once through the scheduler (Linux:
`env -i HOME="$HOME" sh save.sh`): within 30 seconds `views.jsonl` exists and `errors.log` is empty, else remove the job and
report the error. The command that removes it goes in the script and the report. A day appears in several runs: its last line
counts.
