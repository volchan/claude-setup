---
name: github-steering
description: "Set up on GitHub what a lead steers a repository with: board, branch protection, security settings, traffic history. Shows every change and asks before the first one. Works with or without a team made by /create-team."
argument-hint: "[owner/repo, or the folder of the team; optional]"
disable-model-invocation: true
---

# GitHub steering

Request: $ARGUMENTS

It changes a real repository with the person's token. Two rules hold until the end, after a compaction too:

- Change nothing before the person answers the question of part 2, after they saw its table. A yes given earlier, with the command
  or to another skill, is not that answer. Nobody there to answer: report the table and stop. One exception: the missing
  repository of part 0, whose own question follows the same rule.
- Do only what the table named, and write the notes asked for here in the team's files and `~/github-setup/`. Anything else
  needs its own yes.

`R` is `<owner>/<repo>`, the one the request names, else this repository's; `B` the default branch, `N` the project number, `O`
its owner (a new one: the repository's). Run from a clone of `R`: the look reads its files. Not in one: ask for its folder.

## 0. Start

`TEAM.md` is in `.claude/` of the repository, or of a folder given in the request or added to this session.

- Repository hosted elsewhere, `gh` missing or signed out: say so and stop.
- A developer (`Role: developer`), or `gh repo view R --json viewerPermission` not `ADMIN` on an existing remote: say that the
  lead decides, or which right is missing, draft the request to them, and stop.
- No `TEAM.md`, and the repository does not say who leads it: ask whether they do. No: same as a developer.
- No remote: ask whether to create the repository, showing its owner, name, and public or private (private when not said). No:
  write `- GitHub setup: declined` under `Tracker:` of `TEAM.md`, if any, and stop. Only after a yes to that question:
  `gh repo create <owner>/<name> --private --source . --remote origin` (`--public` if chosen), without `--push`. Public:
  nothing personal in committed files, and say in the report that `/create-team` adds the open-source rules to a team.
- `GitHub setup:` is `done` or `declined`: look again, and propose only what is missing.

## 1. Look

Reads only. Note what each command refuses (plan, scope, right). Parse stdout only: `2>&1` mixes `gh`'s hints into the JSON.

```sh
gh repo view R --json visibility,isEmpty,isInOrganization,defaultBranchRef,viewerSubscription
gh auth status                      # the board needs the scope "project"
# Board and planning
gh repo view R --json projectsV2    # the linked projects
gh project list --owner O
gh api graphql -f query='{repositoryOwner(login:"O"){... on ProjectV2Owner{projectV2(number:N){id public
  views(first:30){nodes{name layout filter}} workflows(first:30){nodes{name enabled}}
  field(name:"Status"){... on ProjectV2SingleSelectField{id options{id name color description}}}
  milestone:field(name:"Milestone"){... on ProjectV2FieldCommon{databaseId}}}}}}'
gh project item-list N --owner O --limit 2000 --format json --jq '.items[]|[.id,.content.url,.status]|@tsv' # 2000 lines: raise it
gh api repos/R/planning-statuses --jq '.[].name' # the native statuses of issues, 404 when none
gh api --paginate "repos/R/issues?state=all&per_page=100" --jq '.[]|select(.pull_request|not)|
  [.html_url,.state,.status.name,.user.login,.type.name,([.labels[].name]|join(","))]|@tsv'
gh api --paginate "repos/R/milestones?state=all"
# Protection
gh api --paginate repos/R/collaborators --jq '.[]|select(.permissions.push)|.login'
gh api --paginate repos/R/rulesets   # then repos/R/rulesets/<id> for each
gh api --paginate repos/R/rules/branches/B
gh api repos/R/branches/B/protection # 404 when none
git log --oneline origin/B..B        # will need a pull request
git grep -nIE 'git push|auto-commit|semantic-release' -- ':!*.md' ':!*lock*' # refused on B
gh pr list -R R --base B --state merged --limit 1 --json headRefOid --jq '.[0].headRefOid'
gh api "repos/R/commits/<sha>/check-runs?per_page=100" --jq '.check_runs[]|{context:.name,integration_id:.app.id}'
# Security
gh api repos/R --jq .security_and_analysis
gh api -i repos/R/vulnerability-alerts # 204 on, 404 off
for p in private-vulnerability-reporting immutable-releases actions/permissions code-scanning/default-setup; do gh api repos/R/$p; done
gh api repos/R/actions/permissions/selected-actions # when allowed_actions is selected
git grep -nE 'uses:' -- .github ':(glob)**/action.y*ml' | grep -vE "@[0-9a-f]{40}|uses: *[\"']?(\./|docker://)" # not pinned
```

Statistics: a job may exist under any name. Search the scheduled jobs (`~/Library/LaunchAgents`, `crontab -l`,
`schtasks /query /v /fo csv`) and the scripts they run for `traffic/`.

## 2. Ask

Show the filled table, then ask, in the person's language.

> **Set up GitHub so that you can steer R?**
>
> | Group | Already there | Would add |
> |-------|---------------|-----------|
> | Board and planning | … | … |
> | Protection of `B` | … | … |
> | Security | … | … |
> | Statistics | … | … |
> | Agents' tokens | … | only if you choose it |
>
> With the protection, you too change `B` only through a pull request with green checks. Agents act with your token, which can
> still edit the rule: this lowers the risk without removing it.
> Statistics adds a weekly job on this computer, which one command removes.
> Agents' tokens gives this project's Claude sessions one or two tokens of your own account with fewer rights, in your name.
> You make them by hand, again every 90 days.
>
> - **All that is missing** (recommended)
> - **Choose the groups**
> - **Nothing**

- "Would add" names every change: the project, the status, how many items are added or moved, from and to which status, how many
  issues get a type, the issue forms to edit, the checks to require, the CodeQL languages. A version milestone needs its own yes
  where milestones are themes: an issue holds only one.
- Under the table, name what would break: each workflow or script that pushes to `B`, and its unpushed commits, which will need a
  pull request. CodeQL adds checks to every pull request, so a script that waits for an exact number of them stops merging. Its
  first run can raise alerts on old code, at `https://github.com/R/security/code-scanning`: only those who can write see them.
- Someone in `bypass_actors`: the first sentence becomes "<who> can still skip these rules, you and your agents included. I keep
  that unless you say otherwise."
- An organization's repository, or several people who can push: say that the settings apply to them all, and recommend **Choose the
  groups**, once those who decide with the person agree. Same for a project that other repositories use.
- Board and planning: only when tickets are on GitHub, or nowhere yet. First read `${CLAUDE_SKILL_DIR}/references/board.md`: when to
  propose the sync of the board with the issues, and what the question then says.
- Statistics: only a public repository with commits, or one they ask it for.
- Agents' tokens: never part of "All that is missing", applied last. Only on a personal account. First read
  `${CLAUDE_SKILL_DIR}/references/agent-tokens.md`.
- Drop a row that does not apply or has nothing to add, and its sentences; no row left: no question, `done`. No checks to require:
  "with a pull request". Refused by the plan or the repository: "not available", with why.

## 3. Apply

- First save the present values of what will change, statuses of items and issues included, and the table with the answer, to
  `~/github-setup/<owner>-<repo>-<date>-<time>.json`. After a compaction, read it first; never take a second one for the
  original values.
- Only add or turn on. Never delete, turn off or loosen what is there.
- Read each setting back. A refusal: report its message, and go on with the rest.

### Board and planning

- Scope missing: the person runs `gh auth refresh -s project`, or skip the board.
- Project: the linked one, else the one named, or a new private one, linked to `R`.
- Status: `Backlog` (received) goes before `Todo` (accepted). A board with its own words for both: add nothing, and use its words
  below. Else send **every** option with its `id` and its own `name`, `color` and `description`: one sent without its `id` empties
  it on every item. Compare the statuses after, and set a lost one back.
- `board.md` has the commands, and the steps of the sync, which come after the items. With the sync on already, a card moved below
  changes its issue too, and `board.md` wins over this list.
- Move only issues of `R` (`content.url`), never a pull request, a draft or another repository's item:
  - `Backlog` is new: `Todo` now means accepted. Open issues there whose author cannot push move to `Backlog`. The question counts the
    person's own too: they stay, unless the answer says which move. `Backlog` was there: none moves to it from `Todo`.
  - Closed, on the board with no status or one of open work: `Done`. Another final status (Released) stays.
  - Open, with no status or off the board: `Backlog`, or with the sync what `board.md` says. `item-list` hides archived ones:
    `items(archivedStates:[ARCHIVED])`. They stay.
- Views `Now`, `Triage` and `Release`, those whose name is not taken.
- Milestone for the next version, named like the tags, unless an open one covers it.
- Open issues without a type: `gh issue edit <n> -R R --type Bug` for the label `bug`, `Feature` for `enhancement`, else `Task`.
  Add `type:` to the issue forms of `.github/ISSUE_TEMPLATE/`, without committing.

### Protection

- Nothing pushed yet (`isEmpty`): a rule would block the first push. Backlog item:
  `after the first push: /github-steering`.
- A workflow or script pushes straight to `B`: leave the `pull_request` and check rules out, backlog item, unless the person says
  to go on.
- Required checks: only jobs that report on **every** pull request, forks included; a missing one blocks the merge for ever. That
  is, workflows run by `pull_request`, with no `paths`, `paths-ignore` or `branches` filter that can skip one, and by `merge_group`
  too if `B` has a merge queue. Their `integration_id` keeps a status posted with the person's token from counting.
  None seen yet: leave that rule out, backlog item.
- A skipped job counts as passed, also one skipped because a job it `needs` failed. With a required job, require its whole
  `needs` chain, or only a last job that `needs` them all, has `if: always()` and fails on a `failure` or `cancelled` result.
- An active ruleset of the repository targets `B` alone: add the missing rules and checks to it, and leave the others as they are.
  `gh api -X PUT repos/R/rulesets/<id> --input <file>`, the file holding `name`, `target`, `enforcement`, `conditions`,
  `bypass_actors` and `rules`, whole, as read: an array sent replaces the old one. Its `bypass_actors` stay, unless
  the answer removes one.
- Else create one, without bypass: `gh api -X POST repos/R/rulesets --input <file>`. Only missing
  rules: a repeated one would cancel the bypasses of the others.

  ```json
  {"name": "default branch", "target": "branch", "enforcement": "active", "bypass_actors": [],
   "conditions": {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}},
   "rules": [{"type": "deletion"}, {"type": "non_fast_forward"},
     {"type": "pull_request", "parameters": {"required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
       "require_code_owner_review": false, "require_last_push_approval": false, "required_review_thread_resolution": false}},
     {"type": "required_status_checks", "parameters": {"strict_required_status_checks_policy": false,
       "required_status_checks": [{"context": "<name>", "integration_id": <app id>}]}}]}
  ```

- Git section of `TEAM.md`: `B` changes only through a pull request, the user's too (someone in `bypass_actors`: say so, and that
  agents never use it); no agent edits the rule; renaming a required job blocks every merge until the user changes the rule.
  Correct what says otherwise there and in the "Publishing" of the project manager (`project-manager` agent, or
  `orchestrator` in an older team).

### Security

Follow `${CLAUDE_SKILL_DIR}/references/security.md`.

### Statistics

Follow `${CLAUDE_SKILL_DIR}/references/statistics.md`.

## 4. Only the person can do these

List in the report those not done, with the link:

- `https://github.com/R`, Watch > All Activity: without it, nobody is told of a reported vulnerability (`viewerSubscription` is
  then `SUBSCRIBED`).
- `https://github.com/settings/emails`: "Keep my email addresses private" and "Block command line pushes that expose my email".
- `https://github.com/users/<login>/projects/N/workflows` (`orgs/<org>/…`): first set "Item added to project" to `Backlog`, then
  turn on "Auto-add to project" for this repository, `is:issue is:open`, and "Item closed" if it is off.

## 5. Write down

No `TEAM.md`: write nothing in a team or a backlog, the report holds it all.

- Under `- Tracker:` in `TEAM.md`, in the place of its `GitHub setup:` line if any: `- GitHub setup: done <date>`,
  `partly: <what is left>` or `declined`. What only the person can do does not count.
- New repository or project: fill its URL on the `Source of truth` and `Tracker:` lines; its name only, for a private project in a
  public repository.
- Board set up, and the project manager lacks the `Backlog` rule: add it to its Tracker section:

  > A GitHub Project with a `Backlog` status: only `Todo` is work. `Backlog` is received, `Todo` accepted. The user's reports and
  > approved batches go to `Todo`; anyone else's ticket, and what you or an agent found, to `Backlog`, until the user moves it.

## 6. Report

In the person's language: what was set and read back, what was refused and why, where the earlier values are saved, the command
that removes a scheduled job, and what only the person can do, with links. CodeQL turned on: what part 2 says it changes, with
the link to its alerts.

- Files changed in the repository are not committed. With the protection, they need a pull request.
- Nothing pushed yet: give the commands that commit and push, then `/github-steering` again for the protection.
- No team: `/create-team` makes one.
