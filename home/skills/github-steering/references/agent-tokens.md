# Agents' tokens

The Claude sessions of this project use two tokens of the person's **own** account, with fewer rights. Commits, pull requests and
merges keep their name. Never propose another account or a GitHub App: only if the person asks for one.

`R` is `<owner>/<repo>`, `N` the project number. In the files, replace: `<id>` by `<owner>-<repo>-agents`, `<board id>` by
`<id>-board`, `<D>` by the full path of `~/.config/<id>`, `<gh>` by the full path of the real `gh`. `<D>` exists: already there.

## Offer it only when all of this is true

- The person's own account owns `R`, not an organization nor someone else, and the board too.
- They are at ease with a terminal. A beginner: say in one line that it exists.
- The sessions run on their computer, not in the cloud or CI. macOS: tried. Linux: written, **not tried**, say so. Windows: no.
- `GH_TOKEN` and `GITHUB_TOKEN` are not set in their shell: they would win over the files below. Test it without printing them.

Say with the question:

- It is a guard rail against mistakes, not a wall: their full login and SSH keys stay on the computer, and a program that looks for
  them finds them. The tokens can still push, merge and publish.
- The agents lose the repository's settings, rules, traffic, security settings and advisories, and `/github-steering` itself here.
  The person does these in their own terminal.
- Tried on a public repository only. In a private one, the board token may not see the issues behind the items.

## 1. The person makes the tokens

Never ask for a token in the chat, never read or print one. Never run `gh auth login` for them: same account, so it would replace
the full login. Give the person these steps, filled in:

1. Repository token, 90 days. "Only select repositories": `R`. Write: Contents, Issues, Pull requests, Workflows. Read: Actions, Code
   scanning alerts, Metadata. Nothing else, above all not Administration:
   `https://github.com/settings/personal-access-tokens/new?name=<repo>+agents&target_name=<owner>&expires_in=90&contents=write&pull_requests=write&issues=write&workflows=write&actions=read&security_events=read`
2. Board token, only with a board: classic, since the other kind cannot reach a person's project. 90 days, `project` alone:
   `https://github.com/settings/tokens/new?scopes=project&description=<repo>+agents+board`
   It reaches **all** their boards: they may refuse it. One can serve several projects: put its present name in place of `<board id>`.
   One renewal date then, and all stop together.
3. In their own terminal, outside Claude, **one line at a time**: a line pasted with the next one gives that one as the token. The
   first line of each pair stores: it asks for the value, macOS twice. The second shows only `1` for a well-formed token. `0`: the
   paste took something else along, such as the prompt character. Store it again. macOS:

   ```sh
   security add-generic-password -U -s "<id>" -a "<owner>" -w
   security find-generic-password -s "<id>" -a "<owner>" -w | grep -cE '^github_pat_[A-Za-z0-9_]{82}$'
   security add-generic-password -U -s "<board id>" -a "<owner>" -w
   security find-generic-password -s "<board id>" -a "<owner>" -w | grep -cE '^ghp_[A-Za-z0-9]{36}$'
   ```

   Linux, not tried:

   ```sh
   secret-tool store --label="<id>" service "<id>"
   secret-tool lookup service "<id>" | grep -cE '^github_pat_[A-Za-z0-9_]{82}$'
   secret-tool store --label="<board id>" service "<board id>"
   secret-tool lookup service "<board id>" | grep -cE '^ghp_[A-Za-z0-9]{36}$'
   ```

## 2. The files

Auto mode may refuse you the commands that change your own access: do not work around it, give them to the person.

`<D>/bin/gh`, executable, and a link to it: `ln -s gh "<D>/bin/gh-board"`. On Linux, the `security` line becomes
`GH_TOKEN=$(secret-tool lookup service "$item" 2>/dev/null)`.

```sh
#!/bin/sh
# gh with the reduced tokens of one project. Called as gh-board: the token for boards.
item="<id>"
[ "${0##*/}" != gh-board ] || item="<board id>"
GH_TOKEN=$(security find-generic-password -s "$item" -a "<owner>" -w 2>/dev/null)
[ -n "$GH_TOKEN" ] || { echo "gh: no token '$item' in the keychain" >&2; exit 1; }
export GH_TOKEN
exec "<gh>" "$@"
```

`<D>/gh/config.yml` and `<D>/gh/hosts.yml`: a `gh` that misses the wrapper is refused, instead of taking the full login.

```yaml
version: 1
```

```yaml
github.com:
    user: <owner>
    oauth_token: use-the-wrapper
    git_protocol: https
```

`<D>/settings.local.json`: this, merged into what `.claude/settings.local.json` of the main checkout holds now. `GIT_CONFIG_*` there
already: number these after, and raise the count. git then uses HTTPS and this token, no SSH key and no other helper.

```json
{
  "env": {
    "GH_CONFIG_DIR": "<D>/gh",
    "GIT_CONFIG_COUNT": "4",
    "GIT_CONFIG_KEY_0": "url.https://github.com/.insteadOf",
    "GIT_CONFIG_VALUE_0": "git@github.com:",
    "GIT_CONFIG_KEY_1": "url.https://github.com/.insteadOf",
    "GIT_CONFIG_VALUE_1": "ssh://git@github.com/",
    "GIT_CONFIG_KEY_2": "credential.helper",
    "GIT_CONFIG_VALUE_2": "",
    "GIT_CONFIG_KEY_3": "credential.helper",
    "GIT_CONFIG_VALUE_3": "!'<D>/bin/gh' auth git-credential"
  },
  "hooks": {
    "SessionStart": [
      {"hooks": [{"type": "command", "command": "echo 'export PATH=\"<D>/bin:$PATH\"' >> \"$CLAUDE_ENV_FILE\""}]}
    ]
  }
}
```

`git check-ignore .claude/settings.local.json` prints nothing: add that path to `.git/info/exclude`.

## 3. The switch

`env` reaches a running session at once, the hook only a new one: in between, `gh` answers 401. So, once every other change of this
skill is done and no agent or other session of the project runs, the person types this, then restarts Claude Code at once:

```sh
mkdir -p "<main checkout>/.claude" && cp "<D>/settings.local.json" "<main checkout>/.claude/settings.local.json"
```

In the new session, and again in a subagent:

| Command | Expected |
|---------|----------|
| `command -v gh` | `<D>/bin/gh`. Another path: use the full paths of `<D>/bin` |
| `git remote get-url origin`, then with `--push` | `https://github.com/…`. Else a rule of their git config or an SSH alias wins: undo |
| `"<gh>" api user` | `Bad credentials`. An answer: the full login is in use, undo |
| `gh api repos/R/actions/permissions` | 403. An answer: same |
| `gh pr list -R R`, and the board below | Answers |
| `git push --dry-run --no-verify origin HEAD:refs/heads/agents-check` | `[new branch]`, nothing is sent. `ls-remote` proves nothing on a public repository |

Then run the project's own tests once: every git they start inherits the `GIT_CONFIG_*` variables.

## 4. The board

`gh project` fails with this token, which lacks `read:org` and `read:discussion`. Use `gh-board api graphql`, and nothing else with
`gh-board`. New issues come by "Auto-add to project", part 4 of the skill.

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

## 5. Write down

- Git section of `TEAM.md`, if any: the lead's sessions use reduced tokens; a refused `gh` or `git` call is reported, no agent looks
  for another credential; settings, rules and security are commands for the lead to run; the board goes through
  `gh-board api graphql`, with the two commands above.
- Report: the renewal date, and that a new token stored with step 1 replaces the old one. An expired token fails, nothing falls
  back to the full login.
- Report the undo, in this order: take these `env` keys and this hook out of `.claude/settings.local.json`, restart, delete `<D>`, then the
  stored tokens (`security delete-generic-password -s "<id>" -a "<owner>"`, Linux `secret-tool clear service "<id>"`) and those on
  GitHub, `https://github.com/settings/personal-access-tokens` and `https://github.com/settings/tokens`. A board token that another
  project uses stays.
