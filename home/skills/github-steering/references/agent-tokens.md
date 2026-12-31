# Agents' tokens

The Claude sessions of this project use one or two tokens of the person's **own** account, with fewer rights. Commits, pull requests
and merges keep their name. Never propose another account or a GitHub App: only if the person asks for one.

1. You write a few small files outside the repository.
2. The person makes the tokens and stores them, about 10 minutes, and again every 90 days.
3. The person copies the settings file and restarts Claude Code.
4. You check that the new rights hold. 5 is how to use the board, 6 what to write down and the undo.

Read the file of the system where the sessions run, and only that one, now: its limits go with the question.

| System | File | Tried with |
|--------|------|------------|
| macOS | `agent-tokens-macos.md` | real tokens, on a public repository |
| Linux, WSL | `agent-tokens-linux.md` | made-up tokens and a false GitHub |
| Windows | `agent-tokens-windows.md` | made-up tokens, never against GitHub |

Not macOS: say that the person would be among the first with real tokens, and that part 4 is what tells.

`R` is `<owner>/<repo>`, written as in the remote's address, letter case included, `N` the project number, `<S>` the `scripts` folder
of this skill. Replace everywhere: `<id>` by `<owner>-<repo>-agents`, `<board id>` by `<id>-board`, `<D>` by the full path of
`~/.config/<id>`, `<gh>` by the full path of the real `gh`, never one under `<D>`: it would call itself for ever. A path with `'`, `"`,
`$`, `&`, `|` or a backquote, or a backslash outside Windows: stop, not supported.

Already there: `<D>` exists and `command -v gh` prints a `gh` of `<D>/bin`. `<D>` alone is unfinished: go on from part 1. A
`.claude/settings.local.json` with no `pushInsteadOf` comes from an older version: the person does part 1 again, same names, in a
terminal outside Claude, then parts 3 and 4. The tokens stay.

## Offer it only when all of this is true

- The person's own account owns `R`, not an organization nor someone else, and the board too.
- They are at ease with a terminal. A beginner: say in one line that it exists.
- The sessions run on their computer, not in the cloud or CI.
- `GH_TOKEN` and `GITHUB_TOKEN` are not set in their shell: they would win over the files below. Test it without printing them.
- This prints `0`. Else a rule of theirs, for `<owner>` or for GitHub's SSH addresses, would win over the settings below. For pushes,
  the start of such an address is enough, such as `git@`:

  ```sh
  git config --get-regexp '^url\..*insteadof$' | grep -v '^url\.https://github\.com/' | awk '
    { push = /\.pushinsteadof /; sub(/^.*insteadof /, ""); v = tolower($0); o = tolower("<owner>/"); n = length(v) }
    v ~ ("github[.]com[:/]" o) || (push || v ~ "github[.]com[:/]") &&
      (v == substr("git@github.com:" o, 1, n) || v == substr("ssh://git@github.com/" o, 1, n)) { found++ }
    END { print found + 0 }'
  ```

Which tokens:

| Board | Tokens |
|-------|--------|
| None, or synced with the issues (`board.md`) | the repository's only |
| Not synced, `R` public | the repository's and the board's |
| Not synced, `R` private | the repository's only. **Never a board token here**: it gives every item as `REDACTED`. Say that the agents will not see this board: the person moves its tickets |

Say with the question:

- It is a guard rail against mistakes, not a wall: their full login and SSH keys stay on the computer, and a program that looks for
  them finds them. The tokens can still push, merge and publish, and a workflow they push can use the repository's secrets. A GitHub
  connector or MCP server keeps its own rights. Their `url` rules still apply to other owners' repositories.
- The agents lose the repository's settings, rules, traffic, security settings and advisories, and `/github-steering` itself here.
  The person does these in their own terminal.

## 1. The files

Auto mode may refuse you the commands that change your own access: do not work around it, give them to the person.

Windows: its own file says how. macOS, Linux and WSL, with `"<board id>"` only for a board token:

```sh
sh "<S>/agent-files.sh" <owner>/<repo> "<board id>"
```

`stop:`: nothing is written, tell the person why. `Written in`: `<D>` holds `bin/gh`, which reads the token and starts the real `gh`,
`bin/gh-board`, the same for the board, `gh/`, a false login for a `gh` that misses the first, and `settings.local.json`, with which git
uses HTTPS and this token for `<owner>`'s repositories, also where their `url` rules say SSH: no other helper, no question. Neither:
run it again, that harms nothing.

`git check-ignore .claude/settings.local.json` prints nothing: add that path to `.git/info/exclude`.

## 2. The person makes the tokens

Never ask for a token in the chat, never read or print one. One that shows anywhere, chat or shell history: the person deletes it on
GitHub at once and makes another. Never `gh auth login` for them: same account, so it would replace the full login. Give the person
these steps, filled in:

1. Repository token, 90 days. "Only select repositories": `R`. Write: Contents, Issues, Pull requests, Workflows. Read: Actions, Code
   scanning alerts, Metadata. Nothing else, above all not Administration:
   `https://github.com/settings/personal-access-tokens/new?name=<repo>+agents&target_name=<owner>&expires_in=90&contents=write&pull_requests=write&issues=write&workflows=write&actions=read&security_events=read`
2. Board token, only where the table above says so: classic, since the other kind cannot reach a person's project. 90 days, `project`
   alone: `https://github.com/settings/tokens/new?scopes=project&description=<repo>+agents+board`
   It reaches **all** their boards, and those of their organizations: they may refuse it. One can serve several projects: put its
   present name in place of `<board id>`, and skip the line that stores it, which would replace it. One renewal date then, and all
   stop together.
3. Store them with the lines of the system's file, in their own terminal, outside Claude, **one line at a time**: a line pasted with
   the next one gives that one as the token.

## 3. The switch

Once every other change of this skill is done, and no agent or other session of the project runs, look at
`.claude/settings.local.json` of the main checkout. Not before: a permission that the person accepts meanwhile is written there. It exists:

- Copy it to `<D>/settings.before.json`, for the undo, unless that one is there or the file already holds an earlier setup of this skill.
- Merge what it holds into `<D>/settings.local.json`, which replaces it. `GIT_CONFIG_*` of theirs: number the new ones after, and raise
  the count. Values of an earlier setup: replaced, not added a second time.

`env` reaches a running session at once, the wrapper only a new one: in between, `gh` answers 401. So the person types this, then
restarts Claude Code at once:

```sh
mkdir -p "<main checkout>/.claude" && cp "<D>/settings.local.json" "<main checkout>/.claude/settings.local.json"
```

## 4. The checks

In the new session, and again in a subagent. Another result than the comment says: undo, part 6.

```sh
# <D>/bin/gh
command -v gh
# "Bad credentials". An answer: the full login is in use
"<gh>" api user
# 403. An answer: same
gh api repos/R/actions/permissions
# Answers
gh pr list -R R
# Only with a board token. "project" alone. Else the person deletes that token on GitHub and makes another
gh-board api -i user | grep -i '^x-oauth-scopes'
# Only "ok". Else their git configuration leads elsewhere. Never print these addresses: they can hold a token
{ git remote get-url --all origin; git remote get-url --push --all origin; git ls-remote --get-url https://github.com/R; } | while read -r u; do
  case $u in https://github.com/*) echo ok ;; *) echo undo ;; esac
done
# Nothing is sent by these two. "could not read Username"; "[new branch]": git has another login, such as ~/.netrc
git -c credential.helper= push --dry-run --no-verify origin HEAD:refs/heads/agents-check
# "[new branch]"
git push --dry-run --no-verify origin HEAD:refs/heads/agents-check
```

A synced board: set the status of one open ticket to what it is already, with the command of `board.md`. It prints that status.

Then run the project's own tests once: every git they start inherits these variables.

From now on:

- 401: an expired token, or a `gh` that missed the wrapper.
- A session started in a linked worktree reads the main checkout's `settings.local.json`. On Windows, or before Claude Code
  2.1.211, it reads the worktree's own, so the full login serves, with no error: start sessions in the main checkout, without
  `claude --worktree`.
- In these sessions nobody runs `gh auth login`, `refresh`, `switch` or `logout`, even when `gh` suggests it: they replace the full
  login or bring it back. Nor is `hosts.yml` ever deleted alone.

## 5. The board

Synced with the issues: the commands that `board.md` puts in `TEAM.md` work with the repository token. Never set the status of an
issue with a board token there: it cannot write issues, so GitHub moves the card back at once. One from an earlier setup is of no use any
more, unless agents move pull requests on the board: remove its lines from `TEAM.md`, and the person deletes it, as in steps 3 and 4 of
the undo.

The rest of this part is for a board that is not synced.

`gh project` fails with the board token, which lacks `read:org` and `read:discussion`. After the checks, use `gh-board` for
`api graphql` only. New issues come by "Auto-add to project", part 4 of the skill.

```sh
# The items and their status, with every id that the change needs
gh-board api graphql --paginate -f query='query($endCursor:String){user(login:"<owner>"){projectV2(number:N){id
  field(name:"Status"){... on ProjectV2SingleSelectField{id options{id name}}}
  items(first:100,after:$endCursor){pageInfo{hasNextPage endCursor} nodes{id
    fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}
    content{... on Issue{number title url} ... on PullRequest{number title url}}}}}}}'
# Another status for one item
gh-board api graphql -f query='mutation{updateProjectV2ItemFieldValue(input:{projectId:"<project id>",itemId:"<item id>",
  fieldId:"<field id>",value:{singleSelectOptionId:"<option id>"}}){projectV2Item{id}}}'
```

## 6. Write down

- Git section of `TEAM.md`, if any: the lead's sessions use reduced tokens (Windows: only those started in the main checkout); a
  refused `gh` or `git` call is reported, no agent looks for another credential or runs `gh auth login`, `refresh`, `switch` or
  `logout`; settings, rules and security are commands for the lead to run; with a board token, the board goes through
  `gh-board api graphql`, with the two commands above.
- Report: the renewal date, and that a new token stored with part 2 replaces the old one. An expired token fails, nothing falls
  back to the full login.
- Report the undo, in this order:
  1. In `.claude/settings.local.json`, remove this hook and these `env` keys, and put back their own values, from
     `<D>/settings.before.json` if it exists, `GIT_CONFIG_COUNT` above all: with a wrong count every git fails. Remove
     the lines from `TEAM.md`. Restart.
  2. Delete `<D>`.
  3. Delete the stored tokens, as the system's file says, the board one only if no other project uses it.
  4. Delete the same ones on GitHub: `https://github.com/settings/personal-access-tokens` and `https://github.com/settings/tokens`.
